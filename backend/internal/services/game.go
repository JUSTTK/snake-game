package services

import (
	"errors"
	"log/slog"
	"math/rand"
	"slices"
	"snake-game/internal/config"
	"snake-game/internal/models"
	"sync"
	"time"

	"github.com/google/uuid"
)

var (
	ErrRoomNotFound     = errors.New("Room not found")
	ErrRoomFull         = errors.New("Failed to join room")
	ErrRoomLimitReached = errors.New("Server room limit reached")
	ErrGameInProgress   = errors.New("Game already in progress")
	ErrPlayerIDInUse    = errors.New("Player ID is already in use")
)

// RoomSummary is the sanitized projection returned by GET /api/rooms so public
// room listings never leak internal snake IDs or player IDs.
type RoomSummary struct {
	ID          string           `json:"id"`
	Name        string           `json:"name"`
	GameState   models.GameState `json:"game_state"`
	PlayerCount int              `json:"player_count"`
	Obstacles   []models.Point   `json:"obstacles"`
	MapSize     models.Point     `json:"map_size"`
	CreatedAt   time.Time        `json:"created_at"`
	UpdatedAt   time.Time        `json:"updated_at"`
}

// Lock hierarchy: a per-room lock (roomLocks[id]) may acquire roomMutex, but
// roomMutex must NEVER be held while acquiring a per-room lock. This keeps all
// cross-room ticks, moves and snapshots lock-free with respect to each other
// while remaining mathematically deadlock-free.
type GameService struct {
	rooms               map[string]*models.Room
	roomLocks           map[string]*sync.RWMutex
	roomMutex           sync.RWMutex
	config              *GameConfig
	stateUpdateCallback func(roomID string)
	gameLoopCancellers  map[string]chan struct{}
	// tickCounts is a per-room tick counter. Slowed snakes move every other
	// tick based on their own room's parity — a shared counter would break
	// that parity once multiple rooms tick concurrently.
	tickCounts  map[string]int
	janitorStop chan struct{}
}

type GameConfig struct {
	UpdateInterval int
	MaxPlayers     int
	MaxRooms       int
	MapWidth       int
	MapHeight      int
}

func NewGameService(cfg *config.Config) *GameService {
	maxRooms := cfg.MaxRooms
	if maxRooms <= 0 {
		maxRooms = 500
	}
	gs := &GameService{
		rooms:              make(map[string]*models.Room),
		roomLocks:          make(map[string]*sync.RWMutex),
		gameLoopCancellers: make(map[string]chan struct{}),
		tickCounts:         make(map[string]int),
		janitorStop:        make(chan struct{}),
		config: &GameConfig{
			UpdateInterval: cfg.GameUpdateInterval,
			MaxPlayers:     cfg.MaxPlayersPerRoom,
			MaxRooms:       maxRooms,
			MapWidth:       cfg.MapWidth,
			MapHeight:      cfg.MapHeight,
		},
	}
	go gs.runRoomJanitor()
	return gs
}

func (gs *GameService) SetStateUpdateCallback(callback func(roomID string)) {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()
	gs.stateUpdateCallback = callback
}

func (gs *GameService) GetUpdateInterval() int {
	return gs.config.UpdateInterval
}

func (gs *GameService) GetMaxPlayers() int {
	return gs.config.MaxPlayers
}

func (gs *GameService) getRoomAndLock(roomID string) (*models.Room, *sync.RWMutex, bool) {
	gs.roomMutex.RLock()
	room, exists := gs.rooms[roomID]
	rmu := gs.roomLocks[roomID]
	gs.roomMutex.RUnlock()
	if !exists || rmu == nil {
		return nil, nil, false
	}
	return room, rmu, true
}

func (gs *GameService) isActiveRoom(roomID string, room *models.Room) bool {
	gs.roomMutex.RLock()
	current := gs.rooms[roomID]
	gs.roomMutex.RUnlock()
	return current == room
}

// Room loop registration always changes under roomMutex.
func (gs *GameService) stopGameLoopLocked(roomID string) {
	if cancel, exists := gs.gameLoopCancellers[roomID]; exists {
		close(cancel)
		delete(gs.gameLoopCancellers, roomID)
	}
}

func (gs *GameService) CreateRoom(name string) *models.Room {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	if len(gs.rooms) >= gs.config.MaxRooms {
		return nil
	}

	room := models.NewRoom(name, gs.config.MapWidth, gs.config.MapHeight)
	gs.rooms[room.ID] = room
	gs.roomLocks[room.ID] = &sync.RWMutex{}
	return room
}

func (gs *GameService) CreateRoomWithID(roomID, name string) *models.Room {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	if room, exists := gs.rooms[roomID]; exists {
		return room
	}
	if len(gs.rooms) >= gs.config.MaxRooms {
		return nil
	}

	room := models.NewRoomWithID(roomID, name, gs.config.MapWidth, gs.config.MapHeight)
	gs.rooms[roomID] = room
	gs.roomLocks[roomID] = &sync.RWMutex{}
	return room
}

func (gs *GameService) GetRoom(roomID string) (*models.Room, bool) {
	gs.roomMutex.RLock()
	defer gs.roomMutex.RUnlock()

	room, exists := gs.rooms[roomID]
	return room, exists
}

// GetRoomSnapshot returns a deep-copied room that is safe to read/serialize
// without holding any lock. Call this instead of GetRoom whenever the caller
// accesses room fields outside the lock.
func (gs *GameService) GetRoomSnapshot(roomID string) (*models.Room, bool) {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return nil, false
	}

	rmu.RLock()
	defer rmu.RUnlock()
	if !gs.isActiveRoom(roomID, room) {
		return nil, false
	}
	return cloneRoom(room), true
}

// GetRoomsSnapshot returns deep-copied snapshots of all rooms (safe to serialize).
func (gs *GameService) GetRoomsSnapshot() []*models.Room {
	type entry struct {
		room *models.Room
		rmu  *sync.RWMutex
	}
	gs.roomMutex.RLock()
	entries := make([]entry, 0, len(gs.rooms))
	for id, room := range gs.rooms {
		entries = append(entries, entry{room: room, rmu: gs.roomLocks[id]})
	}
	gs.roomMutex.RUnlock()

	rooms := make([]*models.Room, 0, len(entries))
	for _, e := range entries {
		e.rmu.RLock()
		if gs.isActiveRoom(e.room.ID, e.room) {
			rooms = append(rooms, cloneRoom(e.room))
		}
		e.rmu.RUnlock()
	}
	return rooms
}

// GetRoomSummaries returns sanitized summaries of all rooms without exposing
// player identifiers or internal snake IDs.
func (gs *GameService) GetRoomSummaries() []RoomSummary {
	type entry struct {
		room *models.Room
		rmu  *sync.RWMutex
	}
	gs.roomMutex.RLock()
	entries := make([]entry, 0, len(gs.rooms))
	for id, room := range gs.rooms {
		entries = append(entries, entry{room: room, rmu: gs.roomLocks[id]})
	}
	gs.roomMutex.RUnlock()

	summaries := make([]RoomSummary, 0, len(entries))
	for _, e := range entries {
		e.rmu.RLock()
		if gs.isActiveRoom(e.room.ID, e.room) {
			obs := make([]models.Point, len(e.room.Obstacles))
			copy(obs, e.room.Obstacles)
			summaries = append(summaries, RoomSummary{
				ID:          e.room.ID,
				Name:        e.room.Name,
				GameState:   e.room.GameState,
				PlayerCount: len(e.room.Players),
				Obstacles:   obs,
				MapSize:     e.room.MapSize,
				CreatedAt:   e.room.CreatedAt,
				UpdatedAt:   e.room.UpdatedAt,
			})
		}
		e.rmu.RUnlock()
	}
	return summaries
}

func cloneRoom(room *models.Room) *models.Room {
	clone := *room
	// Share one allocation across all coordinate slices in this snapshot.
	// Cap each slice at its length so appending cannot overwrite a neighbor.
	count := len(room.Obstacles)
	for _, s := range room.Players {
		count += len(s.Body)
	}
	points := make([]models.Point, 0, count)
	copyPoints := func(src []models.Point) []models.Point {
		start := len(points)
		points = append(points, src...)
		return points[start:len(points):len(points)]
	}
	clone.Obstacles = copyPoints(room.Obstacles)
	players := make([]models.Snake, len(room.Players))
	clone.Players = make([]*models.Snake, len(room.Players))
	for i, s := range room.Players {
		sc := &players[i]
		*sc = *s
		if s.ObstacleHit != nil {
			hit := *s.ObstacleHit
			sc.ObstacleHit = &hit
		}
		sc.Body = copyPoints(s.Body)
		clone.Players[i] = sc
	}
	foods := make([]models.Food, len(room.Foods))
	clone.Foods = make([]*models.Food, len(room.Foods))
	for i, f := range room.Foods {
		foods[i] = *f
		clone.Foods[i] = &foods[i]
	}
	return &clone
}

var playerColors = []string{"#4ade80", "#38bdf8", "#f472b6", "#facc15"}

// JoinOrCreateRoom atomically ensures the room exists (respecting MaxRooms)
// and admits the player while enforcing session-token ownership and preventing
// mid-game spawns or dead-snake resurrections.
func (gs *GameService) JoinOrCreateRoom(roomID, playerID, playerName, sessionToken string) (*models.Snake, error) {
	for attempt := 0; attempt < 3; attempt++ {
		gs.roomMutex.Lock()
		room, exists := gs.rooms[roomID]
		rmu := gs.roomLocks[roomID]
		if !exists {
			if len(gs.rooms) >= gs.config.MaxRooms {
				gs.roomMutex.Unlock()
				return nil, ErrRoomLimitReached
			}
			room = models.NewRoomWithID(roomID, roomID, gs.config.MapWidth, gs.config.MapHeight)
			rmu = &sync.RWMutex{}
			gs.rooms[roomID] = room
			gs.roomLocks[roomID] = rmu
		}
		gs.roomMutex.Unlock()

		rmu.Lock()
		if !gs.isActiveRoom(roomID, room) {
			rmu.Unlock()
			continue
		}
		snake, err := gs.admitPlayerLocked(room, playerID, playerName, sessionToken, true)
		rmu.Unlock()
		return snake, err
	}
	return nil, ErrRoomNotFound
}

// AddPlayerToRoom admits a player into an existing room. Internal/unit callers
// without session tokens can still add/replace untokenized snakes in WAITING.
func (gs *GameService) AddPlayerToRoom(roomID, playerID, playerName string) (*models.Snake, bool) {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return nil, false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) {
		return nil, false
	}

	snake, err := gs.admitPlayerLocked(room, playerID, playerName, "", false)
	if err != nil {
		return nil, false
	}
	return snake, true
}

func (gs *GameService) admitPlayerLocked(
	room *models.Room,
	playerID, playerName, sessionToken string,
	bindToken bool,
) (*models.Snake, error) {
	existing := room.GetSnake(playerID)

	if existing != nil {
		if existing.HasSessionToken() && !existing.VerifySessionToken(sessionToken) {
			return nil, ErrPlayerIDInUse
		}

		// During an active/paused match, an authorized reconnect re-attaches to
		// the existing snake without resetting its position, score or life state
		// (preventing dead-snake resurrection or mid-match teleportation).
		if room.GameState == models.Playing || room.GameState == models.Paused {
			if !existing.HasSessionToken() {
				return nil, ErrGameInProgress
			}
			existing.ID = uuid.New().String()
			existing.Name = playerName
			room.UpdatedAt = time.Now()
			return existing, nil
		}

		room.RemovePlayer(playerID)
	} else if room.GameState == models.Playing || room.GameState == models.Paused {
		return nil, ErrGameInProgress
	}

	// Pick the first unused color/spawn slot so a player leaving and another
	// joining never collides with an existing player's color or spawn point.
	usedColors := make(map[string]bool, len(room.Players))
	for _, p := range room.Players {
		usedColors[p.Color] = true
	}
	slotIndex := len(room.Players)
	for i, c := range playerColors {
		if !usedColors[c] {
			slotIndex = i
			break
		}
	}

	startPos, direction := gs.findStartPosition(slotIndex)
	body := gs.buildInitialBody(startPos, direction)
	snake := models.NewSnakeWithBody(playerID, playerName, body, direction)
	snake.Color = playerColors[slotIndex%len(playerColors)]
	if bindToken {
		snake.SetSessionToken(sessionToken)
	}

	if room.AddPlayer(snake, gs.config.MaxPlayers) {
		return snake, nil
	}

	return nil, ErrRoomFull
}

// RemoveSnakeFromRoom removes the one snake owned by a connection. Callers pass
// the snake ID rather than the player_id: a reconnected client has already
// replaced the snake its player_id pointed at, and the abandoned socket can
// linger up to pongWait before its read fails — removing by player_id there
// would delete the replacement instead of the abandoned snake.
func (gs *GameService) RemoveSnakeFromRoom(roomID, snakeID string) {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) {
		return
	}

	room.RemoveSnakeByID(snakeID)
	if len(room.Players) == 0 {
		gs.roomMutex.Lock()
		if gs.rooms[roomID] == room {
			gs.stopGameLoopLocked(roomID)
			delete(gs.rooms, roomID)
			delete(gs.roomLocks, roomID)
			delete(gs.tickCounts, roomID)
		}
		gs.roomMutex.Unlock()
	} else if (room.GameState == models.Playing || room.GameState == models.Paused) && room.CheckGameOver() {
		gs.roomMutex.Lock()
		if gs.rooms[roomID] == room {
			gs.stopGameLoopLocked(roomID)
		}
		gs.roomMutex.Unlock()
	}
}

const (
	// idleRoomTTL is how long a room with no players is kept before the
	// janitor removes it. REST-created rooms that nobody ever joins via
	// WebSocket would otherwise leak.
	idleRoomTTL     = 10 * time.Minute
	roomSweepPeriod = 1 * time.Minute
)

// runRoomJanitor periodically sweeps rooms that have been empty for longer
// than idleRoomTTL. Runs for the lifetime of the service.
func (gs *GameService) runRoomJanitor() {
	ticker := time.NewTicker(roomSweepPeriod)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			gs.SweepIdleRooms()
		case <-gs.janitorStop:
			return
		}
	}
}

// SweepIdleRooms deletes rooms with no players whose last update is older
// than idleRoomTTL. Returns the number of rooms removed.
func (gs *GameService) SweepIdleRooms() int {
	type entry struct {
		id   string
		room *models.Room
		rmu  *sync.RWMutex
	}
	gs.roomMutex.RLock()
	entries := make([]entry, 0, len(gs.rooms))
	for roomID, room := range gs.rooms {
		entries = append(entries, entry{id: roomID, room: room, rmu: gs.roomLocks[roomID]})
	}
	gs.roomMutex.RUnlock()

	removed := 0
	for _, e := range entries {
		e.rmu.Lock()
		if len(e.room.Players) == 0 && time.Since(e.room.UpdatedAt) > idleRoomTTL {
			gs.roomMutex.Lock()
			if gs.rooms[e.id] == e.room {
				gs.stopGameLoopLocked(e.id)
				delete(gs.rooms, e.id)
				delete(gs.roomLocks, e.id)
				delete(gs.tickCounts, e.id)
				removed++
			}
			gs.roomMutex.Unlock()
		}
		e.rmu.Unlock()
	}
	return removed
}

// Shutdown stops the janitor and every running game loop. Safe to call more
// than once. Rooms are intentionally left in the map: the process is exiting.
func (gs *GameService) Shutdown() {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()
	if gs.gameLoopCancellers == nil {
		return
	}
	close(gs.janitorStop)
	for _, cancel := range gs.gameLoopCancellers {
		close(cancel)
	}
	gs.gameLoopCancellers = nil
}

func (gs *GameService) MoveSnake(roomID, playerID string, direction models.Direction) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) || room.GameState != models.Playing {
		return false
	}

	snake := room.GetSnakeByID(playerID)
	if snake == nil {
		snake = room.GetSnake(playerID)
	}
	if snake == nil || !snake.Alive {
		return false
	}

	// Multiplayer uses an auto-running loop. MOVE only changes heading.
	snake.ChangeDirection(direction)
	room.UpdatedAt = time.Now()
	return true
}

func (gs *GameService) StartGame(roomID string) bool {
	return gs.startGameInternal(roomID, "", false)
}

func (gs *GameService) StartGameBy(roomID, snakeID string, withCountdown bool) bool {
	return gs.startGameInternal(roomID, snakeID, withCountdown)
}

func (gs *GameService) startGameInternal(roomID, actorSnakeID string, withCountdown bool) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		slog.Warn("StartGame failed: room not found", "room_id", roomID)
		return false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) {
		return false
	}
	if actorSnakeID != "" && room.GetSnakeByID(actorSnakeID) == nil {
		return false
	}
	if room.GameState != models.Waiting {
		slog.Debug("StartGame ignored: room not waiting", "room_id", roomID, "state", room.GameState)
		return false
	}
	if !room.CheckAllPlayersReady() {
		slog.Debug("StartGame ignored: not enough players", "room_id", roomID, "players", len(room.Players))
		return false
	}

	gs.roomMutex.Lock()
	if gs.gameLoopCancellers == nil || gs.rooms[roomID] != room {
		gs.roomMutex.Unlock()
		return false
	}
	room.GameState = models.Playing
	if withCountdown {
		room.CountdownMS = 3000
	}
	room.GameStartTime = new(time.Time)
	*room.GameStartTime = time.Now()
	if len(room.Foods) == 0 {
		gs.generateFood(room)
	}
	gs.startGameLoopLocked(room)
	gs.roomMutex.Unlock()

	slog.Info("Starting game", "room_id", roomID, "players", len(room.Players))
	return true
}

func (gs *GameService) startGameLoopLocked(room *models.Room) {
	cancel := make(chan struct{})
	gs.gameLoopCancellers[room.ID] = cancel
	go gs.gameLoop(room.ID, cancel, room.CountdownMS)
}

func (gs *GameService) PauseGame(roomID string) bool {
	return gs.pauseGameInternal(roomID, "")
}

func (gs *GameService) PauseGameBy(roomID, snakeID string) bool {
	return gs.pauseGameInternal(roomID, snakeID)
}

func (gs *GameService) pauseGameInternal(roomID, actorSnakeID string) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) || room.GameState != models.Playing {
		return false
	}
	if actorSnakeID != "" {
		actor := room.GetSnakeByID(actorSnakeID)
		if actor == nil || !actor.Alive {
			return false
		}
	}

	gs.roomMutex.Lock()
	gs.stopGameLoopLocked(roomID)
	gs.roomMutex.Unlock()

	room.GameState = models.Paused
	room.UpdatedAt = time.Now()
	return true
}

func (gs *GameService) ResumeGame(roomID string) bool {
	return gs.resumeGameInternal(roomID, "")
}

func (gs *GameService) ResumeGameBy(roomID, snakeID string) bool {
	return gs.resumeGameInternal(roomID, snakeID)
}

func (gs *GameService) resumeGameInternal(roomID, actorSnakeID string) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) || room.GameState != models.Paused {
		return false
	}
	if actorSnakeID != "" {
		actor := room.GetSnakeByID(actorSnakeID)
		if actor == nil || !actor.Alive {
			return false
		}
	}

	gs.roomMutex.Lock()
	if gs.gameLoopCancellers == nil || gs.rooms[roomID] != room {
		gs.roomMutex.Unlock()
		return false
	}
	room.GameState = models.Playing
	room.UpdatedAt = time.Now()
	gs.startGameLoopLocked(room)
	gs.roomMutex.Unlock()
	return true
}

func (gs *GameService) RestartGame(roomID string) bool {
	return gs.restartGameInternal(roomID, "")
}

func (gs *GameService) RestartGameBy(roomID, snakeID string) bool {
	return gs.restartGameInternal(roomID, snakeID)
}

func (gs *GameService) restartGameInternal(roomID, actorSnakeID string) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		slog.Warn("RestartGame failed: room not found", "room_id", roomID)
		return false
	}

	rmu.Lock()
	defer rmu.Unlock()
	if !gs.isActiveRoom(roomID, room) {
		return false
	}
	if actorSnakeID != "" {
		actor := room.GetSnakeByID(actorSnakeID)
		if actor == nil {
			return false
		}
		// Eliminated players cannot interrupt an ongoing match; once finished
		// or waiting, any seated member may reset the room.
		if (room.GameState == models.Playing || room.GameState == models.Paused) && !actor.Alive {
			return false
		}
	}

	gs.roomMutex.Lock()
	gs.stopGameLoopLocked(roomID)
	gs.tickCounts[roomID] = 0
	gs.roomMutex.Unlock()

	room.GameState = models.Waiting
	room.CountdownMS = 0
	room.UpdatedAt = time.Now()
	room.GameStartTime = nil
	room.GameEndTime = nil
	room.Foods = make([]*models.Food, 0)
	room.RotateObstacles()

	for i, snake := range room.Players {
		// A disconnected player's slot can still be claimed after restart.
		slot := slices.Index(playerColors, snake.Color)
		if slot < 0 {
			slot = i
		}
		startPos, direction := models.SpawnPosition(room.MapSize, slot)
		snake.Reset(gs.buildInitialBody(startPos, direction), direction)
	}

	slog.Info("RestartGame completed", "room_id", roomID)
	return true
}

func (gs *GameService) gameLoop(roomID string, cancel <-chan struct{}, countdownMS int) {
	// Count down on server time even when the movement interval is customized.
	// The regular first tick follows GO by a full movement interval.
	for ; countdownMS > 0; countdownMS -= 1000 {
		select {
		case <-cancel:
			return
		case <-time.After(time.Second):
			if gs.updateGameState(roomID, cancel) {
				return
			}
		}
	}
	interval := time.Duration(gs.config.UpdateInterval) * time.Millisecond
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	lastTick := time.Now()
	var lastWarn time.Time
	for {
		select {
		case <-ticker.C:
			start := time.Now()
			// A time.Ticker drops ticks when the receiver falls behind, so a gap
			// wider than one interval means this room is missing simulation
			// ticks — slowed-snake parity and the effect timers drift with it.
			gap := start.Sub(lastTick)
			lastTick = start

			gameOver := gs.updateGameState(roomID, cancel)
			elapsed := time.Since(start)

			if (elapsed > interval || gap > 2*interval) && time.Since(lastWarn) > 5*time.Second {
				lastWarn = time.Now()
				slog.Warn("room game loop behind",
					"room_id", roomID, "elapsed", elapsed, "gap", gap, "interval", interval)
			}

			if gameOver {
				return
			}
		case <-cancel:
			return
		}
	}
}

func (gs *GameService) updateGameState(roomID string, cancel <-chan struct{}) bool {
	room, rmu, exists := gs.getRoomAndLock(roomID)
	if !exists {
		return true
	}

	rmu.Lock()
	gs.roomMutex.Lock()
	// Ticker and cancellation can both be ready after a pause or restart.
	// Only the currently registered loop may advance or finish this round.
	if gs.rooms[roomID] != room || room.GameState != models.Playing || gs.gameLoopCancellers[roomID] != cancel {
		gs.roomMutex.Unlock()
		rmu.Unlock()
		return true
	}
	callback := gs.stateUpdateCallback
	if room.CountdownMS > 0 {
		// A countdown accepts queued turns but consumes no movement or effects.
		gs.roomMutex.Unlock()
		room.CountdownMS -= 1000
		rmu.Unlock()
		if callback != nil {
			callback(roomID)
		}
		return false
	}
	gs.tickCounts[roomID]++
	tick := gs.tickCounts[roomID]
	gs.roomMutex.Unlock()

	prevHeads := make(map[string]models.Point, len(room.Players))
	willMove := make(map[string]bool, len(room.Players))
	var shieldBlocked map[string]bool
	var extraHits map[string]bool
	hasShieldedMover := false

	// Phase 1: determine each living snake's intended step, stopping before
	// obstacles and shielded wall impacts without consuming shields early.
	for _, snake := range room.Players {
		if !snake.Alive || len(snake.Body) == 0 {
			continue
		}
		snake.ObstacleHit = nil
		prevHeads[snake.ID] = snake.Body[0]
		// Slowed snakes move every other tick; still tick their effect timers.
		if snake.Slowed && tick%2 == 1 {
			snake.TickEffects()
			continue
		}
		next := snake.Body[0].Step(snake.Direction)
		if index := room.ObstacleAt(next); index >= 0 {
			snake.ObstacleHit = &room.Obstacles[index]
			continue
		}
		// Keep a shielded snake in-bounds and resolve the shield consumption
		// together with all other collisions in checkCollisionsFull
		// so a single shield covers the entire tick.
		if snake.Shielded && outOfBounds(next, room.MapSize) {
			if shieldBlocked == nil {
				shieldBlocked = make(map[string]bool, 1)
			}
			shieldBlocked[snake.ID] = true
			continue
		}
		willMove[snake.ID] = true
		if snake.Shielded {
			hasShieldedMover = true
		}
	}

	// Phase 2: only allocate body occupancy maps when at least one moving snake
	// is shielded, preventing clip-through on body or head-to-head impacts.
	if hasShieldedMover {
		occupiedAfterMove := make(map[models.Point]bool, len(room.Players)*4)
		for _, snake := range room.Players {
			if !snake.Alive || len(snake.Body) == 0 {
				continue
			}
			keepEnd := len(snake.Body)
			if willMove[snake.ID] && !snake.WillGrow() && keepEnd > 0 {
				keepEnd--
			}
			for i := 0; i < keepEnd; i++ {
				occupiedAfterMove[snake.Body[i]] = true
			}
		}

		for _, snake := range room.Players {
			if !snake.Alive || !snake.Shielded || !willMove[snake.ID] {
				continue
			}
			next := snake.Body[0].Step(snake.Direction)
			blocked := occupiedAfterMove[next]
			if !blocked {
				for _, other := range room.Players {
					if other == snake || !other.Alive || len(other.Body) == 0 || !willMove[other.ID] {
						continue
					}
					otherNext := other.Body[0].Step(other.Direction)
					if otherNext == next {
						blocked = true
						if extraHits == nil {
							extraHits = make(map[string]bool, 1)
						}
						extraHits[other.ID] = true
					}
					if next == prevHeads[other.ID] && otherNext == prevHeads[snake.ID] {
						blocked = true
						if extraHits == nil {
							extraHits = make(map[string]bool, 1)
						}
						extraHits[other.ID] = true
					}
				}
			}
			if blocked {
				willMove[snake.ID] = false
				if shieldBlocked == nil {
					shieldBlocked = make(map[string]bool, 1)
				}
				shieldBlocked[snake.ID] = true
			}
		}
	}

	for _, snake := range room.Players {
		if willMove[snake.ID] {
			snake.Move()
		}
	}

	gs.checkCollisionsFull(room, prevHeads, shieldBlocked, extraHits)
	if len(room.Foods) == 0 || rand.Float32() < 0.02 {
		gs.generateFood(room)
	}

	gameOver := room.CheckGameOver()
	if gameOver {
		gs.roomMutex.Lock()
		if gs.rooms[roomID] == room && gs.gameLoopCancellers[roomID] == cancel {
			gs.stopGameLoopLocked(roomID)
		}
		gs.roomMutex.Unlock()
	}
	room.UpdatedAt = time.Now()
	rmu.Unlock()

	// Broadcast after unlocking so the callback can safely read room state.
	if callback != nil {
		callback(roomID)
	}

	return gameOver
}

func outOfBounds(head, mapSize models.Point) bool {
	return head.X < 0 || head.X >= mapSize.X || head.Y < 0 || head.Y >= mapSize.Y
}

func (gs *GameService) checkCollisions(room *models.Room) {
	gs.checkCollisionsFull(room, nil, nil, nil)
}

func (gs *GameService) checkCollisionsWithPrevHeads(room *models.Room, prevHeads map[string]models.Point) {
	gs.checkCollisionsFull(room, prevHeads, nil, nil)
}

func (gs *GameService) checkCollisionsFull(
	room *models.Room,
	prevHeads map[string]models.Point,
	shieldBlocked map[string]bool,
	extraHits map[string]bool,
) {
	// Index heads only. A value of true marks a collision at that cell.
	// Keep all snakes alive until every impact for the tick is known.
	hits := make(map[models.Point]bool, len(room.Players))
	for _, snake := range room.Players {
		if !snake.Alive || len(snake.Body) == 0 {
			continue
		}
		head := snake.Body[0]
		_, duplicate := hits[head]
		hits[head] = duplicate
	}
	for _, snake := range room.Players {
		if !snake.Alive || len(snake.Body) == 0 {
			continue
		}
		for _, segment := range snake.Body[1:] {
			if _, isHead := hits[segment]; isHead {
				hits[segment] = true
			}
		}
	}

	// Detect head-to-head position swaps (two snakes stepping through each other
	// on the same tick, which would otherwise miss when length == 1).
	if len(prevHeads) >= 2 {
		for i := 0; i < len(room.Players); i++ {
			a := room.Players[i]
			if !a.Alive || len(a.Body) == 0 {
				continue
			}
			prevA, okA := prevHeads[a.ID]
			if !okA {
				continue
			}
			for j := i + 1; j < len(room.Players); j++ {
				b := room.Players[j]
				if !b.Alive || len(b.Body) == 0 {
					continue
				}
				prevB, okB := prevHeads[b.ID]
				if !okB {
					continue
				}
				if a.Body[0] == prevB && b.Body[0] == prevA {
					hits[a.Body[0]] = true
					hits[b.Body[0]] = true
				}
			}
		}
	}

	for _, snake := range room.Players {
		if !snake.Alive || len(snake.Body) == 0 {
			continue
		}
		head := snake.Body[0]
		blocked := snake.ObstacleHit != nil || shieldBlocked[snake.ID]

		if blocked || hits[head] || extraHits[snake.ID] || outOfBounds(head, room.MapSize) {
			snake.KillIfUnshielded()
		}
		if blocked {
			snake.ClearQueuedTurn()
			snake.TickEffects()
		}
	}

	// Only living snakes may eat.
	for _, snake := range room.Players {
		if !snake.Alive || len(snake.Body) == 0 {
			continue
		}

		for i, food := range room.Foods {
			if snake.Body[0] == food.Pos {
				snake.GrowWithFood(food.Type)
				copy(room.Foods[i:], room.Foods[i+1:])
				room.Foods[len(room.Foods)-1] = nil
				room.Foods = room.Foods[:len(room.Foods)-1]
				break
			}
		}
	}
}

func (gs *GameService) generateFood(room *models.Room) {
	if len(room.Foods) >= 10 {
		return
	}

	occupiedCount := len(room.Foods) + len(room.Obstacles)
	maxSnakeLen := 0
	for _, snake := range room.Players {
		if !snake.Alive {
			continue
		}
		occupiedCount += len(snake.Body)
		maxSnakeLen = max(maxSnakeLen, len(snake.Body))
	}
	occupiedPoints := make([]models.Point, 0, occupiedCount)
	occupiedPoints = append(occupiedPoints, room.Obstacles...)
	var snakeHeads []models.Point
	for _, snake := range room.Players {
		if !snake.Alive {
			continue
		}
		occupiedPoints = append(occupiedPoints, snake.Body...)
		if maxSnakeLen < 5 && len(snake.Body) > 0 {
			snakeHeads = append(snakeHeads, snake.Body[0])
		}
	}
	for _, food := range room.Foods {
		occupiedPoints = append(occupiedPoints, food.Pos)
	}

	if food := models.SpawnFood(room.MapSize, occupiedPoints, snakeHeads, 3, maxSnakeLen); food != nil {
		room.Foods = append(room.Foods, food)
	}
}

func (gs *GameService) buildInitialBody(startPos models.Point, direction models.Direction) []models.Point {
	switch direction {
	case models.Right:
		return []models.Point{
			startPos,
			{X: startPos.X - 1, Y: startPos.Y},
			{X: startPos.X - 2, Y: startPos.Y},
		}
	case models.Left:
		return []models.Point{
			startPos,
			{X: startPos.X + 1, Y: startPos.Y},
			{X: startPos.X + 2, Y: startPos.Y},
		}
	case models.Up:
		return []models.Point{
			startPos,
			{X: startPos.X, Y: startPos.Y + 1},
			{X: startPos.X, Y: startPos.Y + 2},
		}
	default:
		return []models.Point{
			startPos,
			{X: startPos.X, Y: startPos.Y - 1},
			{X: startPos.X, Y: startPos.Y - 2},
		}
	}
}

func (gs *GameService) findStartPosition(playerIndex int) (models.Point, models.Direction) {
	return models.SpawnPosition(models.Point{X: gs.config.MapWidth, Y: gs.config.MapHeight}, min(playerIndex, 3))
}
