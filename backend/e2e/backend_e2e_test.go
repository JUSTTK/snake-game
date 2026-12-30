package e2e_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"snake-game/internal/config"
	"snake-game/internal/handlers"
	"snake-game/internal/models"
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
	return newServerWithService(t, services.NewGameService(config.Load()))
}

func newServerWithService(t *testing.T, gameService *services.GameService) *httptest.Server {
	t.Helper()
	gin.SetMode(gin.TestMode)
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
			Obstacles   []any  `json:"obstacles"`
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
	if len(state.Data.Obstacles) == 0 || !reflect.DeepEqual(state.Data.Obstacles, room["obstacles"]) {
		t.Fatal("websocket and REST create disagree on arena geometry")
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
	listedRoom, ok := rooms[0].(map[string]any)
	if !ok || !reflect.DeepEqual(listedRoom["obstacles"], room["obstacles"]) {
		t.Fatal("REST list lost arena geometry")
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

func joinPlayer(t *testing.T, server *httptest.Server, roomID, id string) *websocket.Conn {
	t.Helper()
	wsURL := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?room_id=" + roomID + "&player_id=" + id + "&player_name=" + id
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	return conn
}

func TestMultiplayerStateBroadcast(t *testing.T) {
	// Keep timer-driven movement out of this test of command broadcasts.
	t.Setenv("GAME_UPDATE_INTERVAL", "30000")
	server := newE2EServer(t)
	defer server.Close()
	var obstacles []any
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
		if obstacles == nil {
			obstacles, _ = data["obstacles"].([]any)
		}
		if len(obstacles) == 0 || !reflect.DeepEqual(obstacles, data["obstacles"]) {
			t.Fatalf("inconsistent arena in %s broadcast", gameState)
		}
	}
	a := joinPlayer(t, server, "duel", "a")
	expect(a, "WAITING", 1)
	b := joinPlayer(t, server, "duel", "b")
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

func TestMultiplayerCountdown(t *testing.T) {
	t.Setenv("GAME_UPDATE_INTERVAL", "100")
	t.Setenv("MAX_PLAYERS_PER_ROOM", "3")
	server := newE2EServer(t)
	defer server.Close()
	read := func(conn *websocket.Conn) models.Room {
		t.Helper()
		var msg struct {
			Data struct {
				models.Room
				MaxPlayers int `json:"max_players"`
			}
		}
		conn.SetReadDeadline(time.Now().Add(4 * time.Second))
		if err := conn.ReadJSON(&msg); err != nil {
			t.Fatal(err)
		}
		if msg.Data.MaxPlayers != 3 {
			t.Fatalf("wrong number of seats: %d", msg.Data.MaxPlayers)
		}
		return msg.Data.Room
	}
	a := joinPlayer(t, server, "countdown", "a")
	read(a)
	b := joinPlayer(t, server, "countdown", "b")
	start := read(a).Players[0].Body[0]
	read(b)
	if err := a.WriteJSON(handlers.WebSocketMessage{Type: "START_GAME", Data: "COUNTDOWN"}); err != nil {
		t.Fatal(err)
	}
	for _, ms := range []int{3000, 2000, 1000, 0} {
		for _, c := range []*websocket.Conn{a, b} {
			room := read(c)
			if room.GameState != models.Playing || room.CountdownMS != ms || room.Players[0].Body[0] != start {
				t.Fatalf("both players must see a stationary board at %dms, got %+v", ms, room)
			}
		}
	}
	if read(a).Players[0].Body[0] == start {
		t.Fatal("movement must start on the first normal tick")
	}
}

func TestMultiplayerObstacleImpact(t *testing.T) {
	t.Setenv("GAME_UPDATE_INTERVAL", "50")
	gs := services.NewGameService(config.Load())
	room := gs.CreateRoomWithID("impact", "impact")
	// Place a fixture immediately ahead of player A so this test needs no
	// timing-dependent turn between two ticks.
	start, dir := models.SpawnPosition(room.MapSize, 0)
	wall := start.Step(dir)
	room.Obstacles = []models.Point{wall}
	server := newServerWithService(t, gs)
	defer server.Close()
	read := func(c *websocket.Conn) models.Room {
		t.Helper()
		var msg struct {
			Type string      `json:"type"`
			Data models.Room `json:"data"`
		}
		if err := c.ReadJSON(&msg); err != nil || msg.Type != "GAME_STATE" {
			t.Fatalf("expected GAME_STATE, got %s (%v)", msg.Type, err)
		}
		return msg.Data
	}
	a := joinPlayer(t, server, "impact", "a")
	read(a)
	b := joinPlayer(t, server, "impact", "b")
	read(b)
	read(a)
	if err := a.WriteJSON(handlers.WebSocketMessage{Type: "START_GAME"}); err != nil {
		t.Fatal(err)
	}
	for _, c := range []*websocket.Conn{a, b} {
		state := read(c)
		if state.GameState == models.Playing {
			state = read(c)
		}
		p := state.GetSnake("a")
		if state.GameState != models.Finished || !slices.Equal(state.Obstacles, []models.Point{wall}) ||
			p == nil || p.Alive || p.ObstacleHit == nil || *p.ObstacleHit != wall || p.Body[0] != start {
			t.Fatalf("missing or incorrect collision broadcast: %+v, player %+v", state, p)
		}
	}
}
