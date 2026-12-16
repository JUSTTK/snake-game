package services

import (
	"log"
	"math/rand"
	"slices"
	"snake-game/internal/config"
	"snake-game/internal/models"
	"sync"
	"time"
)

type GameService struct {
	rooms               map[string]*models.Room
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
	MapWidth       int
	MapHeight      int
}

func NewGameService(cfg *config.Config) *GameService {
	gs := &GameService{
		rooms:              make(map[string]*models.Room),
		gameLoopCancellers: make(map[string]chan struct{}),
		tickCounts:         make(map[string]int),
		janitorStop:        make(chan struct{}),
		config: &GameConfig{
			UpdateInterval: cfg.GameUpdateInterval,
			MaxPlayers:     cfg.MaxPlayersPerRoom,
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

// Room state and its loop registration always change under roomMutex.
func (gs *GameService) stopGameLoopLocked(roomID string) {
	if cancel, exists := gs.gameLoopCancellers[roomID]; exists {
		close(cancel)
		delete(gs.gameLoopCancellers, roomID)
	}
}

func (gs *GameService) CreateRoom(name string) *models.Room {
	room := models.NewRoom(name, gs.config.MapWidth, gs.config.MapHeight)
	gs.roomMutex.Lock()
	gs.rooms[room.ID] = room
	gs.roomMutex.Unlock()
	return room
}

func (gs *GameService) CreateRoomWithID(roomID, name string) *models.Room {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	if room, exists := gs.rooms[roomID]; exists {
		return room
	}

	room := models.NewRoomWithID(roomID, name, gs.config.MapWidth, gs.config.MapHeight)
	gs.rooms[roomID] = room
	return room
}

func (gs *GameService) GetRoom(roomID string) (*models.Room, bool) {
	gs.roomMutex.RLock()
	defer gs.roomMutex.RUnlock()

	room, exists := gs.rooms[roomID]
	return room, exists
}

// GetRoomSnapshot returns a deep-copied room that is safe to read/serialize
// without holding the service lock. Call this instead of GetRoom whenever the
// caller will access room fields outside the lock — e.g. when
// JSON-marshaling for broadcasts or REST responses — to avoid slice-tearing
// races with the game loop.
func (gs *GameService) GetRoomSnapshot(roomID string) (*models.Room, bool) {
	gs.roomMutex.RLock()
	defer gs.roomMutex.RUnlock()

	room, exists := gs.rooms[roomID]
	if !exists {
		return nil, false
	}
	return cloneRoom(room), true
}

// GetRoomsSnapshot returns deep-copied snapshots of all rooms (safe to serialize).
func (gs *GameService) GetRoomsSnapshot() []*models.Room {
	gs.roomMutex.RLock()
	defer gs.roomMutex.RUnlock()

	rooms := make([]*models.Room, 0, len(gs.rooms))
	for _, room := range gs.rooms {
		rooms = append(rooms, cloneRoom(room))
	}
	return rooms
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

func (gs *GameService) AddPlayerToRoom(roomID, playerID, playerName string) (*models.Snake, bool) {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	room, exists := gs.rooms[roomID]
	if !exists {
		return nil, false
	}

	// A player_id must map to at most one snake. Without this, a reconnect (or a
	// second connection with the same id) occupies two of the room's slots and
	// later removal by player_id becomes ambiguous. Dropping the stale snake
	// first also frees its color index for reuse.
	room.RemovePlayer(playerID)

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

	if room.AddPlayer(snake, gs.config.MaxPlayers) {
		return snake, true
	}

	return nil, false
}

// RemoveSnakeFromRoom removes the one snake owned by a connection. Callers pass
// the snake ID rather than the player_id: a reconnected client has already
// replaced the snake its player_id pointed at, and the abandoned socket can
// linger up to pongWait before its read fails — removing by player_id there
// would delete the replacement instead of the abandoned snake.
func (gs *GameService) RemoveSnakeFromRoom(roomID, snakeID string) {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	if room, exists := gs.rooms[roomID]; exists {
		room.RemoveSnakeByID(snakeID)
		if len(room.Players) == 0 {
			gs.stopGameLoopLocked(roomID)
			delete(gs.rooms, roomID)
			delete(gs.tickCounts, roomID)
		} else if (room.GameState == models.Playing || room.GameState == models.Paused) && room.CheckGameOver() {
			gs.stopGameLoopLocked(roomID)
		}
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
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	removed := 0
	for roomID, room := range gs.rooms {
		if len(room.Players) == 0 && time.Since(room.UpdatedAt) > idleRoomTTL {
			gs.stopGameLoopLocked(roomID)
			delete(gs.rooms, roomID)
			delete(gs.tickCounts, roomID)
			removed++
		}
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
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	room, exists := gs.rooms[roomID]
	if !exists || room.GameState != models.Playing {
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
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	if gs.gameLoopCancellers == nil {
		return false
	}

	room, exists := gs.rooms[roomID]
	if !exists {
		log.Printf("StartGame failed: room %s not found", roomID)
		return false
	}
	if room.GameState != models.Waiting {
		log.Printf("StartGame failed: room %s is not in WAITING state, current: %s", roomID, room.GameState)
		return false
	}
	if !room.CheckAllPlayersReady() {
		log.Printf("StartGame failed: not all players ready (need at least 2 players, have %d)", len(room.Players))
		return false
	}

	room.GameState = models.Playing
	room.GameStartTime = new(time.Time)
	*room.GameStartTime = time.Now()
	if len(room.Foods) == 0 {
		gs.generateFood(room)
	}

	log.Printf("Starting game for room %s with %d players", roomID, len(room.Players))

	gs.startGameLoopLocked(roomID)
	return true
}

func (gs *GameService) startGameLoopLocked(roomID string) {
	cancel := make(chan struct{})
	gs.gameLoopCancellers[roomID] = cancel
	go gs.gameLoop(roomID, cancel)
}

func (gs *GameService) PauseGame(roomID string) bool {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	room, exists := gs.rooms[roomID]
	if !exists || room.GameState != models.Playing {
		return false
	}

	gs.stopGameLoopLocked(roomID)
	room.GameState = models.Paused
	room.UpdatedAt = time.Now()
	return true
}

func (gs *GameService) ResumeGame(roomID string) bool {
	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	room, exists := gs.rooms[roomID]
	if !exists || room.GameState != models.Paused || gs.gameLoopCancellers == nil {
		return false
	}

	room.GameState = models.Playing
	room.UpdatedAt = time.Now()

	gs.startGameLoopLocked(roomID)
	return true
}

func (gs *GameService) RestartGame(roomID string) bool {
	log.Printf("RestartGame called for room %s", roomID)

	gs.roomMutex.Lock()
	defer gs.roomMutex.Unlock()

	room, exists := gs.rooms[roomID]
	if !exists {
		log.Printf("RestartGame failed: room %s not found", roomID)
		return false
	}

	gs.stopGameLoopLocked(roomID)
	room.GameState = models.Waiting
	room.UpdatedAt = time.Now()
	room.GameStartTime = nil
	room.GameEndTime = nil
	room.Foods = make([]*models.Food, 0)
	room.RotateObstacles()
	gs.tickCounts[roomID] = 0

	for i, snake := range room.Players {
		// A disconnected player's slot can still be claimed after restart.
		slot := slices.Index(playerColors, snake.Color)
		if slot < 0 {
			slot = i
		}
		startPos, direction := models.SpawnPosition(room.MapSize, slot)
		snake.Reset(gs.buildInitialBody(startPos, direction), direction)
	}

	log.Printf("RestartGame completed for room %s", roomID)
	return true
}

func (gs *GameService) gameLoop(roomID string, cancel <-chan struct{}) {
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
				log.Printf("room %s game loop behind: tick took %v, %v since previous tick (interval %v)",
					roomID, elapsed, gap, interval)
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
	gs.roomMutex.Lock()

	room, exists := gs.rooms[roomID]
	// Ticker and cancellation can both be ready after a pause or restart.
	// Only the currently registered loop may advance or finish this round.
	if !exists || room.GameState != models.Playing || gs.gameLoopCancellers[roomID] != cancel {
		gs.roomMutex.Unlock()
		return true
	}

	gs.tickCounts[roomID]++
	tick := gs.tickCounts[roomID]
	prevHeads := make(map[string]models.Point, len(room.Players))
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
		// Solid obstacles stop the entire body. Resolve the impact together
		// with head/body collisions so a single shield covers this whole tick.
		next := snake.Body[0].Step(snake.Direction)
		if index := slices.Index(room.Obstacles, next); index >= 0 {
			snake.ObstacleHit = &room.Obstacles[index]
			continue
		}
		// A shielded snake that would step out of bounds skips the move this
		// tick and consumes its shield (one-tick grace to turn away), instead
		// of advancing into an illegal out-of-bounds cell.
		if snake.Shielded && outOfBounds(next, room.MapSize) {
			snake.Shielded = false
			snake.ShieldTimer = 0
			snake.TickEffects()
			continue
		}
		snake.Move()
	}

	gs.checkCollisionsWithPrevHeads(room, prevHeads)
	if len(room.Foods) == 0 || rand.Float32() < 0.02 {
		gs.generateFood(room)
	}

	gameOver := room.CheckGameOver()
	if gameOver {
		gs.stopGameLoopLocked(roomID)
	}
	room.UpdatedAt = time.Now()
	callback := gs.stateUpdateCallback
	gs.roomMutex.Unlock()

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
	gs.checkCollisionsWithPrevHeads(room, nil)
}

func (gs *GameService) checkCollisionsWithPrevHeads(room *models.Room, prevHeads map[string]models.Point) {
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

		if snake.ObstacleHit != nil || hits[head] || outOfBounds(head, room.MapSize) {
			snake.KillIfUnshielded()
		}
		if snake.ObstacleHit != nil {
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
				room.Foods = append(room.Foods[:i], room.Foods[i+1:]...)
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
		occupiedCount += len(snake.Body)
		maxSnakeLen = max(maxSnakeLen, len(snake.Body))
	}
	occupiedPoints := make([]models.Point, 0, occupiedCount)
	occupiedPoints = append(occupiedPoints, room.Obstacles...)
	var snakeHeads []models.Point
	for _, snake := range room.Players {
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
