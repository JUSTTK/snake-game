package handlers

import (
	"encoding/json"
	"log"
	"net/http"
	"snake-game/internal/config"
	"snake-game/internal/models"
	"snake-game/internal/services"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

type WebSocketMessage struct {
	Type string      `json:"type"`
	Data interface{} `json:"data,omitempty"`
}

// The hot broadcast path uses a typed payload so encoding/json can reuse
// field metadata instead of allocating and sorting map keys on every tick.
type gameStatePayload struct {
	ID           string           `json:"id"`
	RoomID       string           `json:"room_id"`
	Name         string           `json:"name"`
	GameState    models.GameState `json:"game_state"`
	Players      []*models.Snake  `json:"players"`
	Foods        []*models.Food   `json:"foods"`
	Obstacles    []models.Point   `json:"obstacles"`
	MapSize      models.Point     `json:"map_size"`
	PlayerCount  int              `json:"player_count"`
	TickInterval int              `json:"tick_interval"`
}

const (
	maxMovesPerSecond   = 10
	stateChangeCooldown = 1 * time.Second
	sendBufferSize      = 32
	writeWait           = 10 * time.Second
	pongWait            = 60 * time.Second
	pingPeriod          = 30 * time.Second
	maxMessageSize      = 4096 // inbound frames larger than this are rejected (DoS guard)
	// Client-supplied identifiers are echoed in every GAME_STATE broadcast, so
	// they are capped rather than trusted.
	maxIDLen           = 64
	maxPlayerNameRunes = 32
)

type clientConn struct {
	conn             *websocket.Conn
	moveCount        int
	moveWindowStart  time.Time
	lastStateChange  time.Time
	cooldownNotified bool

	// send is a buffered channel consumed by a single writePump goroutine, so
	// writes to the underlying connection are serialized. A full buffer causes
	// a frame to be dropped rather than blocking the broadcast loop (T0-C).
	send      chan []byte
	done      chan struct{}
	closeOnce sync.Once
	roomID    string
}

func (c *clientConn) checkMoveRate() bool {
	now := time.Now()
	if now.Sub(c.moveWindowStart) >= time.Second {
		c.moveCount = 0
		c.moveWindowStart = now
	}
	if c.moveCount >= maxMovesPerSecond {
		return false
	}
	c.moveCount++
	return true
}

func (c *clientConn) checkStateChangeCooldown() bool {
	now := time.Now()
	if now.Sub(c.lastStateChange) < stateChangeCooldown {
		if !c.cooldownNotified {
			sendMessage(c, WebSocketMessage{Type: "ERROR", Data: "Please wait before changing game state"})
			c.cooldownNotified = true
		}
		return false
	}
	c.cooldownNotified = false
	c.lastStateChange = now
	return true
}

func isOriginAllowed(r *http.Request, allowedOrigins []string) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	for _, allowed := range allowedOrigins {
		if origin == allowed {
			return true
		}
	}
	return false
}

// enqueue hands a pre-marshaled message to the writePump. It is non-blocking: a
// full buffer (slow/stuck client) drops the frame instead of stalling the
// broadcast loop. The send channel is never closed, so enqueue is safe to call
// concurrently with closeClient.
func (c *clientConn) enqueue(data []byte) {
	select {
	case c.send <- data:
	default:
		log.Printf("client send buffer full, dropping message in room %s", c.roomID)
	}
}

type HTTPWebSocketHandler struct {
	gameService     *services.GameService
	roomConnections map[string][]*clientConn
	mu              sync.RWMutex
	upgrader        websocket.Upgrader
}

func NewHTTPWebSocketHandler(gameService *services.GameService, cfg *config.Config) *HTTPWebSocketHandler {
	allowedOrigins := cfg.AllowedOrigins
	handler := &HTTPWebSocketHandler{
		gameService:     gameService,
		roomConnections: make(map[string][]*clientConn),
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool {
				return isOriginAllowed(r, allowedOrigins)
			},
		},
	}

	gameService.SetStateUpdateCallback(func(roomID string) {
		handler.sendGameStateToRoom(roomID)
	})

	return handler
}

func (h *HTTPWebSocketHandler) HandleWebSocket(c *gin.Context) {
	roomID := c.Query("room_id")
	playerID := c.Query("player_id")
	playerName := c.Query("player_name")

	if roomID == "" || playerID == "" || playerName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "room_id, player_id, and player_name are required"})
		return
	}

	// All three caps count characters (runes), matching the maxLength the
	// frontend puts on its inputs, so the UI and the server agree on the limit.
	if utf8.RuneCountInString(roomID) > maxIDLen ||
		utf8.RuneCountInString(playerID) > maxIDLen ||
		utf8.RuneCountInString(playerName) > maxPlayerNameRunes {
		c.JSON(http.StatusBadRequest, gin.H{"error": "room_id and player_id must be at most 64 characters, player_name at most 32"})
		return
	}

	ws, err := h.upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("WebSocket upgrade error: %v", err)
		return
	}

	// Join the room BEFORE registering the connection so that a failed join
	// (full room / recreate failure) never leaves a stale entry in
	// roomConnections (T0-A).
	snake, success := h.gameService.AddPlayerToRoom(roomID, playerID, playerName)
	if !success {
		if _, exists := h.gameService.GetRoom(roomID); !exists {
			h.gameService.CreateRoomWithID(roomID, roomID)
			snake, success = h.gameService.AddPlayerToRoom(roomID, playerID, playerName)
		}
		if !success {
			writeDirect(ws, WebSocketMessage{Type: "ERROR", Data: "Failed to join room"})
			ws.Close()
			return
		}
	}

	client := &clientConn{
		conn:            ws,
		send:            make(chan []byte, sendBufferSize),
		done:            make(chan struct{}),
		roomID:          roomID,
		moveWindowStart: time.Now(),
	}
	h.addClient(roomID, client)
	// closeClient is deferred so EVERY return path (LEAVE, read error, panic)
	// unregisters the connection — no leak (T0-A).
	defer h.closeClient(roomID, client)
	// Remove this connection's own snake by ID, never by player_id: an abandoned
	// socket that reconnects has already replaced the snake its player_id
	// pointed at, and this cleanup can run up to pongWait later.
	defer func() {
		h.gameService.RemoveSnakeFromRoom(roomID, snake.ID)
		h.sendGameStateToRoom(roomID)
	}()

	go h.writePump(client)
	h.sendGameStateToRoom(roomID)
	h.readPump(client, roomID, snake.ID)
}

// writePump is the single writer for a client connection. It drains the send
// channel, emits periodic pings, and applies a write deadline so a stuck peer
// cannot block it forever (T0-C). Exits when done is closed, the send channel
// is drained after close, or a write fails.
func (h *HTTPWebSocketHandler) writePump(client *clientConn) {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		client.conn.Close()
	}()
	for {
		select {
		case <-client.done:
			return
		case message, ok := <-client.send:
			client.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				client.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := client.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}
		case <-ticker.C:
			client.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := client.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// readPump reads inbound messages and applies a read deadline refreshed by
// pong frames, so a silently-disconnected client is detected within pongWait
// instead of blocking forever (T0-C). Rate limiting (T0-A's sibling fix) is
// applied here.
func (h *HTTPWebSocketHandler) readPump(client *clientConn, roomID, snakeID string) {
	client.conn.SetReadLimit(maxMessageSize)
	client.conn.SetReadDeadline(time.Now().Add(pongWait))
	client.conn.SetPongHandler(func(string) error {
		client.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, data, err := client.conn.ReadMessage()
		if err != nil {
			log.Printf("WebSocket receive error: %v", err)
			return
		}

		var msg WebSocketMessage
		if err := json.Unmarshal(data, &msg); err != nil {
			log.Printf("JSON unmarshal error: %v", err)
			continue
		}

		switch msg.Type {
		case "PING":
			sendMessage(client, WebSocketMessage{Type: "PONG", Data: "pong"})
		case "MOVE":
			if !client.checkMoveRate() {
				continue
			}
			raw, ok := msg.Data.(string)
			if !ok {
				continue
			}
			direction, ok := models.ParseDirection(raw)
			if !ok {
				continue
			}
			// Deliberately no immediate broadcast: MOVE only changes the heading,
			// and the game loop broadcasts the resulting state every tick (<=150ms).
			// Echoing each MOVE would add up to 10 full-room broadcasts per second
			// per key-mashing client on top of the tick broadcast.
			h.gameService.MoveSnake(roomID, snakeID, direction)
		case "START_GAME":
			if !client.checkStateChangeCooldown() {
				continue
			}
			if h.gameService.StartGame(roomID) {
				h.sendGameStateToRoom(roomID)
			} else if room, ok := h.gameService.GetRoomSnapshot(roomID); ok && len(room.Players) < 2 {
				sendMessage(client, WebSocketMessage{Type: "ERROR", Data: "At least two players are required"})
			}
		case "RESTART_GAME":
			if !client.checkStateChangeCooldown() {
				continue
			}
			if h.gameService.RestartGame(roomID) {
				h.sendGameStateToRoom(roomID)
			}
		case "PAUSE":
			if !client.checkStateChangeCooldown() {
				continue
			}
			if h.gameService.PauseGame(roomID) {
				h.sendGameStateToRoom(roomID)
			}
		case "RESUME":
			if !client.checkStateChangeCooldown() {
				continue
			}
			if h.gameService.ResumeGame(roomID) {
				h.sendGameStateToRoom(roomID)
			}
		case "LEAVE":
			// defer handles RemoveSnakeFromRoom + state broadcast.
			return
		}
	}
}

func (h *HTTPWebSocketHandler) addClient(roomID string, client *clientConn) {
	h.mu.Lock()
	h.roomConnections[roomID] = append(h.roomConnections[roomID], client)
	h.mu.Unlock()
}

func (h *HTTPWebSocketHandler) removeClient(roomID string, client *clientConn) {
	h.mu.Lock()
	conns := h.roomConnections[roomID]
	for i, cc := range conns {
		if cc == client {
			h.roomConnections[roomID] = append(conns[:i], conns[i+1:]...)
			break
		}
	}
	if len(h.roomConnections[roomID]) == 0 {
		delete(h.roomConnections, roomID)
	}
	h.mu.Unlock()
}

// closeClient is idempotent (sync.Once) and unregisters+closes the connection.
func (h *HTTPWebSocketHandler) closeClient(roomID string, client *clientConn) {
	client.closeOnce.Do(func() {
		close(client.done)
		h.removeClient(roomID, client)
		client.conn.Close()
	})
}

// Shutdown closes every client connection so a graceful server exit does not
// leave sockets hanging. http.Server.Shutdown does not track hijacked
// connections (WebSockets), so this has to happen here.
func (h *HTTPWebSocketHandler) Shutdown() {
	type clientRef struct {
		roomID string
		client *clientConn
	}

	h.mu.RLock()
	refs := make([]clientRef, 0, len(h.roomConnections))
	for roomID, conns := range h.roomConnections {
		for _, client := range conns {
			refs = append(refs, clientRef{roomID: roomID, client: client})
		}
	}
	h.mu.RUnlock()

	// closeClient takes h.mu, so it runs after the lock above is released.
	for _, ref := range refs {
		h.closeClient(ref.roomID, ref.client)
	}
}

func (h *HTTPWebSocketHandler) sendGameStateToRoom(roomID string) {
	// Use a lock-held deep snapshot so JSON serialization does not race with
	// the game loop mutating room.Players/Foods (T0-B).
	room, exists := h.gameService.GetRoomSnapshot(roomID)
	if !exists {
		return
	}

	msg := WebSocketMessage{
		Type: "GAME_STATE",
		Data: gameStatePayload{
			ID:           room.ID,
			RoomID:       room.ID,
			Name:         room.Name,
			GameState:    room.GameState,
			Players:      room.Players,
			Foods:        room.Foods,
			Obstacles:    room.Obstacles,
			MapSize:      room.MapSize,
			PlayerCount:  len(room.Players),
			TickInterval: h.gameService.GetUpdateInterval(),
		},
	}

	data, err := json.Marshal(msg)
	if err != nil {
		log.Printf("JSON marshal error: %v", err)
		return
	}

	h.mu.RLock()
	connections := make([]*clientConn, len(h.roomConnections[roomID]))
	copy(connections, h.roomConnections[roomID])
	h.mu.RUnlock()

	// Non-blocking enqueue: a slow client cannot stall the broadcast.
	for _, client := range connections {
		client.enqueue(data)
	}
}

// sendMessage marshals and enqueues a message to a single client.
func sendMessage(client *clientConn, msg WebSocketMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		log.Printf("JSON marshal error: %v", err)
		return
	}
	client.enqueue(data)
}

// writeDirect writes a single message synchronously with a deadline. Used only
// for the pre-registration error path, where the writePump has not started yet.
func writeDirect(ws *websocket.Conn, msg WebSocketMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	ws.SetWriteDeadline(time.Now().Add(writeWait))
	if err := ws.WriteMessage(websocket.TextMessage, data); err != nil {
		log.Printf("WebSocket direct write error: %v", err)
	}
}
