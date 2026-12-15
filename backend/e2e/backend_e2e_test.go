package e2e_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"snake-game/internal/config"
	"snake-game/internal/handlers"
	"snake-game/internal/services"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

type apiResponse map[string]interface{}

func newE2EServer(t *testing.T) *httptest.Server {
	t.Helper()

	gin.SetMode(gin.TestMode)
	gameService := services.NewGameService(config.Load())
	roomHandler := handlers.NewRoomHandler(gameService)
	webSocketHandler := handlers.NewHTTPWebSocketHandler(gameService, config.Load())
	t.Cleanup(gameService.Shutdown)
	t.Cleanup(webSocketHandler.Shutdown)

	router := gin.New()
	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	rooms := router.Group("/api/rooms")
	{
		rooms.GET("", roomHandler.GetRooms)
		rooms.POST("", roomHandler.CreateRoom)
	}
	router.GET("/ws", webSocketHandler.HandleWebSocket)

	return httptest.NewServer(router)
}

func decodeJSON(t *testing.T, resp *http.Response) apiResponse {
	t.Helper()
	defer resp.Body.Close()

	var body apiResponse
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("failed to decode response JSON: %v", err)
	}
	return body
}

func TestBackendE2EHealthAndRoomLifecycle(t *testing.T) {
	server := newE2EServer(t)
	defer server.Close()

	resp, err := http.Get(server.URL + "/health")
	if err != nil {
		t.Fatalf("health request failed: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected health status 200, got %d", resp.StatusCode)
	}
	health := decodeJSON(t, resp)
	if health["status"] != "ok" {
		t.Fatalf("expected health status ok, got %v", health["status"])
	}

	createBody := bytes.NewBufferString(`{"name":"e2e-room"}`)
	resp, err = http.Post(server.URL+"/api/rooms", "application/json", createBody)
	if err != nil {
		t.Fatalf("create room request failed: %v", err)
	}
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("expected create room status 201, got %d", resp.StatusCode)
	}
	created := decodeJSON(t, resp)
	room, ok := created["room"].(map[string]interface{})
	if !ok {
		t.Fatalf("expected room object in response, got %v", created["room"])
	}
	roomID, ok := room["id"].(string)
	if !ok || roomID == "" {
		t.Fatalf("expected room id in response, got %v", room["id"])
	}

	// Players join over the WebSocket. The REST join endpoint was removed: it
	// added a snake with no connection behind it, which leaked the room forever.
	wsURL := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws"
	query := url.Values{}
	query.Set("room_id", roomID)
	query.Set("player_id", "player-1")
	query.Set("player_name", "E2E Player")

	conn, _, err := websocket.DefaultDialer.Dial(wsURL+"?"+query.Encode(), nil)
	if err != nil {
		t.Fatalf("websocket dial failed: %v", err)
	}
	defer conn.Close()

	if err := conn.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("failed to set websocket read deadline: %v", err)
	}
	var state struct {
		Type string `json:"type"`
		Data struct {
			RoomID      string `json:"room_id"`
			PlayerCount int    `json:"player_count"`
		} `json:"data"`
	}
	if err := conn.ReadJSON(&state); err != nil {
		t.Fatalf("failed to read initial websocket message: %v", err)
	}
	if state.Type != "GAME_STATE" {
		t.Fatalf("expected initial GAME_STATE message, got %s", state.Type)
	}
	if state.Data.PlayerCount != 1 {
		t.Fatalf("expected 1 player in room %s, got %d", roomID, state.Data.PlayerCount)
	}
	if state.Data.RoomID != roomID {
		t.Fatalf("expected room id %s, got %s", roomID, state.Data.RoomID)
	}

	if err := conn.WriteJSON(handlers.WebSocketMessage{Type: "START_GAME"}); err != nil {
		t.Fatal(err)
	}
	var rejection handlers.WebSocketMessage
	if err := conn.ReadJSON(&rejection); err != nil || rejection.Type != "ERROR" || rejection.Data != "At least two players are required" {
		t.Fatalf("expected missing opponent notification, got %+v (%v)", rejection, err)
	}

	resp, err = http.Get(server.URL + "/api/rooms")
	if err != nil {
		t.Fatalf("list rooms request failed: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected list rooms status 200, got %d", resp.StatusCode)
	}
	listed := decodeJSON(t, resp)
	rooms, ok := listed["rooms"].([]interface{})
	if !ok || len(rooms) != 1 {
		t.Fatalf("expected one room in list response, got %v", listed["rooms"])
	}
}

func TestBackendE2EWebSocketValidationAndPing(t *testing.T) {
	server := newE2EServer(t)
	defer server.Close()

	resp, err := http.Get(server.URL + "/ws")
	if err != nil {
		t.Fatalf("websocket validation request failed: %v", err)
	}
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected missing websocket query status 400, got %d", resp.StatusCode)
	}
	_ = decodeJSON(t, resp)

	wsURL := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws"
	query := url.Values{}
	query.Set("room_id", "e2e-ws-room")
	query.Set("player_id", "player-1")
	query.Set("player_name", "E2E Player")

	conn, _, err := websocket.DefaultDialer.Dial(wsURL+"?"+query.Encode(), nil)
	if err != nil {
		t.Fatalf("websocket dial failed: %v", err)
	}
	defer conn.Close()

	if err := conn.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("failed to set websocket read deadline: %v", err)
	}
	var initial handlers.WebSocketMessage
	if err := conn.ReadJSON(&initial); err != nil {
		t.Fatalf("failed to read initial websocket message: %v", err)
	}
	if initial.Type != "GAME_STATE" {
		t.Fatalf("expected initial GAME_STATE message, got %s", initial.Type)
	}

	if err := conn.WriteJSON(handlers.WebSocketMessage{Type: "PING"}); err != nil {
		t.Fatalf("failed to send websocket ping: %v", err)
	}

	if err := conn.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("failed to set websocket read deadline: %v", err)
	}
	var pong handlers.WebSocketMessage
	if err := conn.ReadJSON(&pong); err != nil {
		t.Fatalf("failed to read websocket pong: %v", err)
	}
	if pong.Type != "PONG" || pong.Data != "pong" {
		t.Fatalf("expected PONG response, got type=%s data=%v", pong.Type, pong.Data)
	}
}

func TestMultiplayerStateBroadcast(t *testing.T) {
	// Keep timer-driven movement out of this test of command broadcasts.
	t.Setenv("GAME_UPDATE_INTERVAL", "30000")
	server := newE2EServer(t)
	defer server.Close()
	join := func(id string) *websocket.Conn {
		t.Helper()
		wsURL := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?room_id=duel&player_id=" + id + "&player_name=" + id
		conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { conn.Close() })
		return conn
	}
	expect := func(conn *websocket.Conn, gameState string, count int) {
		t.Helper()
		conn.SetReadDeadline(time.Now().Add(3 * time.Second))
		var msg handlers.WebSocketMessage
		if err := conn.ReadJSON(&msg); err != nil {
			t.Fatal(err)
		}
		data, ok := msg.Data.(map[string]any)
		if !ok || msg.Type != "GAME_STATE" || data["id"] != "duel" || data["room_id"] != "duel" ||
			data["name"] != "duel" || data["tick_interval"] != float64(30000) || data["game_state"] != gameState ||
			data["player_count"] != float64(count) || data["foods"] == nil || data["map_size"] == nil {
			t.Fatalf("unexpected %s broadcast: %+v", gameState, msg)
		}
		players, ok := data["players"].([]any)
		if !ok || len(players) != count {
			t.Fatalf("expected %d players, got %+v", count, data["players"])
		}
	}
	a := join("a")
	expect(a, "WAITING", 1)
	b := join("b")
	expect(a, "WAITING", 2)
	expect(b, "WAITING", 2)
	if err := a.WriteJSON(handlers.WebSocketMessage{Type: "START_GAME"}); err != nil {
		t.Fatal(err)
	}
	expect(a, "PLAYING", 2)
	expect(b, "PLAYING", 2)
	if err := b.WriteJSON(handlers.WebSocketMessage{Type: "PAUSE"}); err != nil {
		t.Fatal(err)
	}
	expect(a, "PAUSED", 2)
	expect(b, "PAUSED", 2)
	if err := b.WriteJSON(handlers.WebSocketMessage{Type: "LEAVE"}); err != nil {
		t.Fatal(err)
	}
	expect(a, "FINISHED", 1)
}
