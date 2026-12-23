package services

import (
	"snake-game/internal/config"
	"snake-game/internal/models"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func newTestGameService() *GameService {
	return NewGameService(config.Load())
}

func TestNewGameService(t *testing.T) {
	gs := NewGameService(config.Load())
	if gs == nil {
		t.Fatal("expected non-nil GameService")
	}
	if gs.config.UpdateInterval != 150 {
		t.Errorf("expected UpdateInterval 150, got %d", gs.config.UpdateInterval)
	}
	if gs.config.MaxPlayers != 4 {
		t.Errorf("expected MaxPlayers 4, got %d", gs.config.MaxPlayers)
	}
}

func TestGameService_CreateRoom(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test-room")
	if room == nil {
		t.Fatal("expected non-nil room")
	}
	if room.Name != "test-room" {
		t.Errorf("expected name 'test-room', got '%s'", room.Name)
	}

	found, exists := gs.GetRoom(room.ID)
	if !exists {
		t.Error("expected room to exist after creation")
	}
	if found.ID != room.ID {
		t.Errorf("expected room ID %s, got %s", room.ID, found.ID)
	}
}

func TestGameService_CreateRoomWithID(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoomWithID("custom-id", "my-room")
	if room.ID != "custom-id" {
		t.Errorf("expected ID 'custom-id', got '%s'", room.ID)
	}

	sameRoom := gs.CreateRoomWithID("custom-id", "another-name")
	if sameRoom.ID != room.ID {
		t.Error("expected same room returned for duplicate ID")
	}
}

func TestGameService_GetRoom_NotFound(t *testing.T) {
	gs := newTestGameService()
	_, exists := gs.GetRoom("nonexistent")
	if exists {
		t.Error("expected room not to exist")
	}
}

func TestGameService_AddPlayerToRoom(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")

	snake, ok := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	if !ok {
		t.Fatal("expected AddPlayerToRoom to succeed")
	}
	if snake.PlayerID != "p1" {
		t.Errorf("expected PlayerID 'p1', got '%s'", snake.PlayerID)
	}
	if snake.Color != "#4ade80" {
		t.Errorf("expected first player color '#4ade80', got '%s'", snake.Color)
	}
}

func TestGameService_AddPlayerToRoom_DifferentColors(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")

	colors := []string{}
	for i := 0; i < 4; i++ {
		pid := string(rune('1' + i))
		snake, ok := gs.AddPlayerToRoom(room.ID, "p"+pid, "Player "+pid)
		if !ok {
			t.Fatalf("expected AddPlayerToRoom %d to succeed", i)
		}
		colors = append(colors, snake.Color)
	}

	if colors[0] == colors[1] {
		t.Errorf("expected different colors for different players, got %s and %s", colors[0], colors[1])
	}
	if colors[0] != "#4ade80" || colors[1] != "#38bdf8" || colors[2] != "#f472b6" || colors[3] != "#facc15" {
		t.Errorf("expected specific colors, got %v", colors)
	}
}

func TestGameService_AddPlayerToRoom_RoomFull(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")

	for i := 0; i < 4; i++ {
		pid := string(rune('1' + i))
		gs.AddPlayerToRoom(room.ID, "p"+pid, "Player "+pid)
	}

	_, ok := gs.AddPlayerToRoom(room.ID, "p5", "Player 5")
	if ok {
		t.Error("expected AddPlayerToRoom to fail when room is full")
	}
}

func TestGameService_AddPlayerToRoom_RoomNotFound(t *testing.T) {
	gs := newTestGameService()
	_, ok := gs.AddPlayerToRoom("nonexistent", "p1", "Player 1")
	if ok {
		t.Error("expected AddPlayerToRoom to fail for nonexistent room")
	}
}

func TestGameService_RemoveSnakeFromRoom(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	_, _ = gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	p2, _ := gs.AddPlayerToRoom(room.ID, "p2", "Player 2")

	gs.RemoveSnakeFromRoom(room.ID, p2.ID)

	found, exists := gs.GetRoom(room.ID)
	if !exists {
		t.Error("expected room to still exist with 1 player")
	}
	if found.GetPlayerCount() != 1 {
		t.Errorf("expected 1 player, got %d", found.GetPlayerCount())
	}
	if found.GetSnake("p1") == nil {
		t.Error("expected p1 to remain in the room")
	}
}

func TestGameService_RemoveSnakeFromRoom_EmptyRoomCleanup(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	p1, _ := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")

	gs.RemoveSnakeFromRoom(room.ID, p1.ID)

	_, exists := gs.GetRoom(room.ID)
	if exists {
		t.Error("expected empty room to be deleted")
	}
}

// A reconnect replaces the snake its player_id pointed at; the abandoned
// connection's cleanup must remove only its own snake, never the replacement.
func TestGameService_RemoveSnakeFromRoom_KeepsReplacementSnake(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	stale, _ := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	replacement, ok := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	if !ok {
		t.Fatal("expected reconnect to succeed")
	}
	if replacement.ID == stale.ID {
		t.Fatal("expected reconnect to create a new snake")
	}

	gs.RemoveSnakeFromRoom(room.ID, stale.ID)

	found, exists := gs.GetRoom(room.ID)
	if !exists {
		t.Fatal("expected room to survive cleanup of a replaced snake")
	}
	if found.GetSnake("p1") == nil {
		t.Error("expected the replacement snake to survive the abandoned connection's cleanup")
	}
	if found.GetPlayerCount() != 1 {
		t.Errorf("expected 1 player, got %d", found.GetPlayerCount())
	}
}

func TestGameService_AddPlayerToRoom_ReplacesSamePlayerID(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")

	// Same player_id joins again (reconnect / second connection).
	snake, ok := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	if !ok {
		t.Fatal("expected re-join to succeed")
	}

	found, _ := gs.GetRoom(room.ID)
	if found.GetPlayerCount() != 2 {
		t.Errorf("expected 2 players (no duplicate), got %d", found.GetPlayerCount())
	}
	// The stale snake is gone, so GetSnake resolves to the new one.
	if found.GetSnake("p1").ID != snake.ID {
		t.Error("expected GetSnake to resolve to the replacement snake")
	}
}

func TestGameService_Shutdown(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)

	gs.Shutdown()

	gs.roomMutex.RLock()
	remaining := len(gs.gameLoopCancellers)
	gs.roomMutex.RUnlock()
	if remaining != 0 {
		t.Errorf("expected all game loops stopped, got %d remaining", remaining)
	}

	// Idempotent: a second call (e.g. a repeated signal) must not panic.
	gs.Shutdown()
	if gs.RestartGame(room.ID) && gs.StartGame(room.ID) {
		t.Fatal("shutdown allowed a new game loop")
	}
}

func TestGameLoopDiscardStaleTickAfterResume(t *testing.T) {
	cfg := config.Load()
	cfg.GameUpdateInterval = 60000 // manually dispatch a single tick
	gs := NewGameService(cfg)
	defer gs.Shutdown()
	room := gs.CreateRoom("stale-tick")
	a, _ := gs.AddPlayerToRoom(room.ID, "a", "A")
	b, _ := gs.AddPlayerToRoom(room.ID, "b", "B")
	if !gs.StartGame(room.ID) {
		t.Fatal("game did not start")
	}
	stale := gs.gameLoopCancellers[room.ID]
	if !gs.PauseGame(room.ID) || !gs.ResumeGame(room.ID) {
		t.Fatal("pause and resume failed")
	}
	current := gs.gameLoopCancellers[room.ID]
	head := a.Body[0]
	if !gs.updateGameState(room.ID, stale) || a.Body[0] != head || gs.tickCounts[room.ID] != 0 {
		t.Fatal("stale loop advanced the game")
	}
	if gs.updateGameState(room.ID, current) || a.Body[0] == head || gs.tickCounts[room.ID] != 1 {
		t.Fatal("current loop did not advance exactly once")
	}
	gs.PauseGame(room.ID)
	gs.RemoveSnakeFromRoom(room.ID, b.ID)
	if room.GameState != models.Finished || gs.ResumeGame(room.ID) {
		t.Fatal("paused room should finish when the opponent leaves")
	}
}

func TestGameService_MoveSnake(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)

	result := gs.MoveSnake(room.ID, "p1", models.Up)
	if !result {
		t.Error("expected MoveSnake to succeed during playing state")
	}

	found, _ := gs.GetRoomSnapshot(room.ID)
	snake := found.GetSnake("p1")
	if snake.Direction != models.Up {
		t.Errorf("expected direction UP, got %s", snake.Direction)
	}
}

func TestGameService_MoveSnake_NotPlaying(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")

	result := gs.MoveSnake(room.ID, "p1", models.Up)
	if result {
		t.Error("expected MoveSnake to fail when game is not playing")
	}
}

func TestGameService_MoveSnake_UnknownPlayer(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)

	result := gs.MoveSnake(room.ID, "unknown", models.Up)
	if result {
		t.Error("expected MoveSnake to fail for unknown player")
	}
}

func TestGameService_StartGame(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")

	result := gs.StartGame(room.ID)
	if !result {
		t.Error("expected StartGame to succeed with 2 players")
	}

	found, _ := gs.GetRoomSnapshot(room.ID)
	if found.GameState != models.Playing {
		t.Errorf("expected game state PLAYING, got %s", found.GameState)
	}

	gs.Shutdown()
}

func TestGameService_StartGame_NotEnoughPlayers(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")

	result := gs.StartGame(room.ID)
	if result {
		t.Error("expected StartGame to fail with only 1 player")
	}
}

func TestGameService_StartGame_AlreadyPlaying(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)
	defer gs.Shutdown()

	result := gs.StartGame(room.ID)
	if result {
		t.Error("expected StartGame to fail when already playing")
	}
}

func TestGameService_PauseGame(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)

	result := gs.PauseGame(room.ID)
	if !result {
		t.Error("expected PauseGame to succeed")
	}

	found, _ := gs.GetRoom(room.ID)
	if found.GameState != models.Paused {
		t.Errorf("expected game state PAUSED, got %s", found.GameState)
	}
}

func TestGameService_ResumeGame(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)
	gs.PauseGame(room.ID)

	result := gs.ResumeGame(room.ID)
	if !result {
		t.Error("expected ResumeGame to succeed")
	}

	found, _ := gs.GetRoomSnapshot(room.ID)
	if found.GameState != models.Playing {
		t.Errorf("expected game state PLAYING, got %s", found.GameState)
	}

	gs.Shutdown()
}

func TestGameService_RestartGame(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)
	defer gs.Shutdown()

	result := gs.RestartGame(room.ID)
	if !result {
		t.Error("expected RestartGame to succeed")
	}

	found, _ := gs.GetRoom(room.ID)
	if found.GameState != models.Waiting {
		t.Errorf("expected game state WAITING, got %s", found.GameState)
	}
	for _, snake := range found.Players {
		if !snake.Alive {
			t.Error("expected snake to be alive after restart")
		}
		if snake.Score != 0 {
			t.Errorf("expected score 0 after restart, got %d", snake.Score)
		}
	}
}

func TestGameService_RestartGame_RoomNotFound(t *testing.T) {
	gs := newTestGameService()
	result := gs.RestartGame("nonexistent")
	if result {
		t.Error("expected RestartGame to fail for nonexistent room")
	}
}

func TestGameService_GetRooms(t *testing.T) {
	gs := newTestGameService()
	gs.CreateRoom("room1")
	gs.CreateRoom("room2")

	rooms := gs.GetRoomsSnapshot()
	if len(rooms) != 2 {
		t.Errorf("expected 2 rooms, got %d", len(rooms))
	}
}

func TestGameService_SweepIdleRooms(t *testing.T) {
	gs := newTestGameService()

	// Empty room that was just created — must survive the sweep.
	fresh := gs.CreateRoom("fresh")

	// Empty room idle beyond the TTL — must be removed.
	stale := gs.CreateRoom("stale")
	gs.roomMutex.RLock()
	gs.rooms[stale.ID].UpdatedAt = time.Now().Add(-2 * idleRoomTTL)
	gs.roomMutex.RUnlock()

	// Room with players, even if idle — must survive the sweep.
	occupied := gs.CreateRoom("occupied")
	gs.AddPlayerToRoom(occupied.ID, "p1", "Player 1")
	gs.roomMutex.RLock()
	gs.rooms[occupied.ID].UpdatedAt = time.Now().Add(-2 * idleRoomTTL)
	gs.roomMutex.RUnlock()

	removed := gs.SweepIdleRooms()
	if removed != 1 {
		t.Errorf("expected 1 room removed, got %d", removed)
	}
	if _, exists := gs.GetRoom(stale.ID); exists {
		t.Error("expected stale room to be removed")
	}
	if _, exists := gs.GetRoom(fresh.ID); !exists {
		t.Error("expected fresh room to be kept")
	}
	if _, exists := gs.GetRoom(occupied.ID); !exists {
		t.Error("expected occupied room to be kept")
	}
}

func TestGameService_SetStateUpdateCallback(t *testing.T) {
	gs := newTestGameService()
	var called atomic.Bool
	gs.SetStateUpdateCallback(func(roomID string) {
		called.Store(true)
	})

	room := gs.CreateRoom("test")
	gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	gs.StartGame(room.ID)

	time.Sleep(300 * time.Millisecond)
	gs.Shutdown()

	if !called.Load() {
		t.Error("expected state update callback to be called during game loop")
	}
}

func TestGameService_ConcurrentAccess(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("test")

	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			pid := string(rune('0' + idx%4))
			gs.AddPlayerToRoom(room.ID, "p"+pid, "Player")
		}(i)
	}
	wg.Wait()

	found, exists := gs.GetRoom(room.ID)
	if !exists {
		t.Error("expected room to exist after concurrent access")
	}
	if found.GetPlayerCount() > 4 {
		t.Errorf("expected at most 4 players, got %d", found.GetPlayerCount())
	}
}

func TestGameService_findStartPosition(t *testing.T) {
	gs := newTestGameService()

	pos0, dir0 := gs.findStartPosition(0)
	if pos0.X != 5 || pos0.Y != 7 {
		t.Errorf("expected player 0 start (5,7), got (%d,%d)", pos0.X, pos0.Y)
	}
	if dir0 != models.Right {
		t.Errorf("expected direction RIGHT, got %s", dir0)
	}

	pos1, dir1 := gs.findStartPosition(1)
	if pos1.X != 15 || pos1.Y != 7 {
		t.Errorf("expected player 1 start (15,7), got (%d,%d)", pos1.X, pos1.Y)
	}
	if dir1 != models.Left {
		t.Errorf("expected direction LEFT, got %s", dir1)
	}
}

func TestGameService_buildInitialBody(t *testing.T) {
	gs := newTestGameService()

	body := gs.buildInitialBody(models.Point{X: 10, Y: 10}, models.Right)
	if len(body) != 3 {
		t.Errorf("expected body length 3, got %d", len(body))
	}
	if body[0].X != 10 || body[1].X != 9 || body[2].X != 8 {
		t.Errorf("expected body X sequence 10,9,8, got %d,%d,%d", body[0].X, body[1].X, body[2].X)
	}

	bodyUp := gs.buildInitialBody(models.Point{X: 10, Y: 10}, models.Up)
	if bodyUp[0].Y != 10 || bodyUp[1].Y != 11 || bodyUp[2].Y != 12 {
		t.Errorf("expected body Y sequence 10,11,12, got %d,%d,%d", bodyUp[0].Y, bodyUp[1].Y, bodyUp[2].Y)
	}
}

// T0-D: a snake head landing on another snake's body segment must die (no pass-through).
func TestGameService_CheckCollisions_BodyCollision(t *testing.T) {
	gs := newTestGameService()
	room := models.NewRoom("t", 20, 15)
	snakeA := models.NewSnakeWithBody("a", "A", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	// B's head sits on A's neck (A.Body[1] = (4,5)).
	snakeB := models.NewSnakeWithBody("b", "B", []models.Point{{X: 4, Y: 5}, {X: 4, Y: 6}, {X: 4, Y: 7}}, models.Up)
	room.AddPlayer(snakeA, 4)
	room.AddPlayer(snakeB, 4)

	gs.checkCollisions(room)

	if !snakeA.Alive {
		t.Error("expected snake A to survive (B ran into A's body)")
	}
	if snakeB.Alive {
		t.Error("expected snake B to die from hitting A's body")
	}
}

// T0-E: head-to-head collision must kill both snakes.
func TestGameService_CheckCollisions_HeadToHead(t *testing.T) {
	gs := newTestGameService()
	room := models.NewRoom("t", 20, 15)
	snakeA := models.NewSnakeWithBody("a", "A", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	snakeB := models.NewSnakeWithBody("b", "B", []models.Point{{X: 5, Y: 5}, {X: 6, Y: 5}, {X: 7, Y: 5}}, models.Left)
	room.AddPlayer(snakeA, 4)
	room.AddPlayer(snakeB, 4)

	gs.checkCollisions(room)

	if snakeA.Alive {
		t.Error("expected snake A to die in head-to-head collision")
	}
	if snakeB.Alive {
		t.Error("expected snake B to die in head-to-head collision")
	}
}

// T0-D/E: two snakes running parallel without overlap must both survive.
func TestGameService_CheckCollisions_NoCollision(t *testing.T) {
	gs := newTestGameService()
	room := models.NewRoom("t", 20, 15)
	snakeA := models.NewSnakeWithBody("a", "A", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	snakeB := models.NewSnakeWithBody("b", "B", []models.Point{{X: 5, Y: 8}, {X: 4, Y: 8}, {X: 3, Y: 8}}, models.Right)
	room.AddPlayer(snakeA, 4)
	room.AddPlayer(snakeB, 4)

	gs.checkCollisions(room)

	if !snakeA.Alive || !snakeB.Alive {
		t.Error("expected both snakes to survive when not colliding")
	}
}

// T0-F: a shielded snake stepping into a wall skips the move, consumes the shield,
// stays in-bounds and alive; on the next tick (shield gone) it dies.
func TestGameService_ShieldWallSkip(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("t")
	// Snake at the right edge facing the wall.
	snake := models.NewSnakeWithBody("a", "A", []models.Point{{X: 19, Y: 5}, {X: 18, Y: 5}, {X: 17, Y: 5}}, models.Right)
	snake.Shielded = true
	snake.ShieldTimer = 40
	// Bystander so CheckGameOver does not end the game on the first tick.
	bystander := models.NewSnakeWithBody("b", "B", []models.Point{{X: 5, Y: 10}, {X: 4, Y: 10}, {X: 3, Y: 10}}, models.Right)
	room.Players = []*models.Snake{snake, bystander}
	room.GameState = models.Playing

	gs.updateGameState(room.ID, nil)

	if !snake.Alive {
		t.Fatal("expected shielded snake to survive a wall step")
	}
	if snake.Shielded {
		t.Error("expected shield to be consumed by the wall step")
	}
	head := snake.Body[0]
	if head.X < 0 || head.X >= room.MapSize.X || head.Y < 0 || head.Y >= room.MapSize.Y {
		t.Errorf("expected head to remain in-bounds, got (%d,%d)", head.X, head.Y)
	}
	if head.X != 19 {
		t.Errorf("expected head to stay at edge x=19, got x=%d", head.X)
	}

	// Next tick: shield gone, stepping into the wall kills the snake.
	gs.updateGameState(room.ID, nil)
	if snake.Alive {
		t.Error("expected snake to die on the second wall step (shield already consumed)")
	}

	gs.Shutdown()
}

// T0-G: a slowed snake moves only on even ticks; its SlowTimer ticks down every tick.
func TestGameService_SlowFoodEffect(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("t")
	snake := models.NewSnakeWithBody("a", "A", []models.Point{{X: 10, Y: 10}, {X: 9, Y: 10}, {X: 8, Y: 10}}, models.Right)
	snake.Slowed = true
	snake.SlowTimer = 30
	bystander := models.NewSnakeWithBody("b", "B", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	room.Players = []*models.Snake{snake, bystander}
	room.GameState = models.Playing

	headBefore := snake.Body[0]

	// First updateGameState: tickCount becomes 1 (odd) -> slowed snake skips Move.
	gs.updateGameState(room.ID, nil)
	if snake.Body[0] != headBefore {
		t.Errorf("expected slowed snake to not move on odd tick, head moved to (%d,%d)",
			snake.Body[0].X, snake.Body[0].Y)
	}
	if snake.SlowTimer != 29 {
		t.Errorf("expected SlowTimer to decrement to 29, got %d", snake.SlowTimer)
	}

	// Second updateGameState: tickCount becomes 2 (even) -> slowed snake moves.
	gs.updateGameState(room.ID, nil)
	if snake.Body[0].X != headBefore.X+1 {
		t.Errorf("expected slowed snake to move on even tick, head x=%d", snake.Body[0].X)
	}

	gs.Shutdown()
}


func TestRestartGame_ClearsEffectsAndResetsLength(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("restart-effects")
	s1, _ := gs.AddPlayerToRoom(room.ID, "p1", "P1")
	_, _ = gs.AddPlayerToRoom(room.ID, "p2", "P2")

	s1.Shielded = true
	s1.ShieldTimer = 25
	s1.Slowed = true
	s1.SlowTimer = 15
	s1.Score = 50

	if !gs.RestartGame(room.ID) {
		t.Fatal("expected RestartGame to succeed")
	}

	if s1.Shielded || s1.ShieldTimer != 0 || s1.Slowed || s1.SlowTimer != 0 {
		t.Errorf("expected effects cleared after restart, got shielded=%v/%d slowed=%v/%d",
			s1.Shielded, s1.ShieldTimer, s1.Slowed, s1.SlowTimer)
	}
}

func TestAddPlayerToRoom_AvoidsDuplicateColorAfterLeave(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("color-slot")
	s1, ok1 := gs.AddPlayerToRoom(room.ID, "p1", "P1")
	s2, ok2 := gs.AddPlayerToRoom(room.ID, "p2", "P2")
	if !ok1 || !ok2 {
		t.Fatal("expected both players to join")
	}

	gs.RemoveSnakeFromRoom(room.ID, s1.ID)
	s3, ok3 := gs.AddPlayerToRoom(room.ID, "p3", "P3")
	if !ok3 {
		t.Fatal("expected p3 to join")
	}
	if s3.Color == s2.Color {
		t.Errorf("expected p3 to reuse freed color instead of colliding with p2 (%s)", s2.Color)
	}
}

func TestUpdateGameState_ReplenishesEmptyFood(t *testing.T) {
	gs := newTestGameService()
	room := gs.CreateRoom("food-replenish")
	s1 := models.NewSnakeWithBody("p1", "P1", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	s2 := models.NewSnakeWithBody("p2", "P2", []models.Point{{X: 15, Y: 10}, {X: 16, Y: 10}, {X: 17, Y: 10}}, models.Left)
	room.Players = []*models.Snake{s1, s2}
	room.Foods = []*models.Food{models.NewFood(models.Point{X: 6, Y: 5}, models.NormalFood)}
	room.GameState = models.Playing

	gs.updateGameState(room.ID, nil)

	if len(room.Foods) == 0 {
		t.Error("expected arena to immediately replenish food when the last food is eaten")
	}
}

func TestUpdateGameState_SimultaneousImpacts(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("contacts")
	room.GameState = models.Playing
	a := models.NewSnakeWithBody("a", "A", []models.Point{{X: 3, Y: 3}}, models.Right)
	b := models.NewSnakeWithBody("b", "B", []models.Point{{X: 4, Y: 3}}, models.Left)
	b.Shielded, b.ShieldTimer = true, 10
	// C crashes into the wall, D hits C's body. Both impacts must count.
	c := models.NewSnake("c", "C", models.Point{X: 19, Y: 6})
	d := models.NewSnakeWithBody("d", "D", []models.Point{{X: 19, Y: 5}}, models.Down)
	room.Players = []*models.Snake{a, b, c, d}
	gs.updateGameState(room.ID, nil)
	if a.Alive || !b.Alive || b.Shielded || c.Alive || d.Alive {
		t.Fatalf("expected only the shielded snake to survive, got %v", room.GetAlivePlayers())
	}
}

func TestUpdateGameState_SnapshotRetainsPreviousBody(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("grow")
	s, _ := gs.AddPlayerToRoom(room.ID, "p1", "Player 1")
	gs.AddPlayerToRoom(room.ID, "p2", "Player 2")
	room.GameState = models.Playing
	s.Grow()
	old, _ := gs.GetRoomSnapshot(room.ID)
	oldHead, oldTail := s.Body[0], s.Body[2]
	gs.updateGameState(room.ID, nil)
	if len(s.Body) != 4 || s.Body[1] != oldHead || s.Body[3] != oldTail {
		t.Fatalf("growth failed to retain the tail: %v", s.Body)
	}
	gs.updateGameState(room.ID, nil)
	if old.Players[0].Body[0] != oldHead || old.Players[0].Body[2] != oldTail {
		t.Fatal("movement modified a published room snapshot")
	}
}

func TestGameService_ShieldWallAndEnemySimultaneousImpact(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("shield-wall-and-enemy")
	room.GameState = models.Playing
	room.SetObstacles(nil)

	// Shielded snake faces the right wall while an unshielded enemy drives into its head.
	shielded := models.NewSnakeWithBody("a", "A", []models.Point{{X: 19, Y: 5}, {X: 18, Y: 5}, {X: 17, Y: 5}}, models.Right)
	shielded.Shielded = true
	shielded.ShieldTimer = 10
	attacker := models.NewSnakeWithBody("b", "B", []models.Point{{X: 19, Y: 4}, {X: 19, Y: 3}, {X: 19, Y: 2}}, models.Down)
	bystander := models.NewSnakeWithBody("c", "C", []models.Point{{X: 5, Y: 10}, {X: 4, Y: 10}, {X: 3, Y: 10}}, models.Right)
	room.Players = []*models.Snake{shielded, attacker, bystander}

	gs.updateGameState(room.ID, nil)

	if !shielded.Alive || shielded.Shielded {
		t.Fatalf("expected single shield to cover both wall and enemy impact, got alive=%v shielded=%v", shielded.Alive, shielded.Shielded)
	}
	if attacker.Alive {
		t.Error("expected unshielded attacker to die on impact")
	}
}

func TestGameService_ShieldedBodyCollisionDoesNotClipThrough(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("shield-no-clip")
	room.GameState = models.Playing
	room.SetObstacles(nil)

	// Shielded snake steps right toward wallSnake's neck at (6,5) which stays occupied.
	shielded := models.NewSnakeWithBody("a", "A", []models.Point{{X: 5, Y: 5}, {X: 4, Y: 5}, {X: 3, Y: 5}}, models.Right)
	shielded.Shielded = true
	shielded.ShieldTimer = 10
	wallSnake := models.NewSnakeWithBody("b", "B", []models.Point{{X: 6, Y: 4}, {X: 6, Y: 5}, {X: 6, Y: 6}, {X: 6, Y: 7}}, models.Up)
	room.Players = []*models.Snake{shielded, wallSnake}

	gs.updateGameState(room.ID, nil)

	if !shielded.Alive || shielded.Shielded {
		t.Fatalf("expected shielded snake to survive with shield consumed, got alive=%v shielded=%v", shielded.Alive, shielded.Shielded)
	}
	if shielded.Body[0] != (models.Point{X: 5, Y: 5}) {
		t.Errorf("expected shielded snake to stop at (5,5) without clipping into opponent body, got %v", shielded.Body[0])
	}
}

func TestGameService_GenerateFoodIgnoresDeadSnakes(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := models.NewRoom("dead-food", 2, 1)
	room.SetObstacles(nil)
	alive := models.NewSnakeWithBody("a", "A", []models.Point{{X: 0, Y: 0}}, models.Right)
	dead := models.NewSnakeWithBody("b", "B", []models.Point{{X: 1, Y: 0}}, models.Left)
	dead.Alive = false
	room.Players = []*models.Snake{alive, dead}

	gs.generateFood(room)

	if len(room.Foods) != 1 || room.Foods[0].Pos != (models.Point{X: 1, Y: 0}) {
		t.Fatalf("expected food to spawn on dead snake tile (1,0), got %+v", room.Foods)
	}
}
