package services

import (
	"slices"
	"snake-game/internal/models"
	"testing"
)

func TestObstacleImpact(t *testing.T) {
	for _, tc := range []struct {
		name      string
		shield    bool
		attackerX int
	}{
		{"fatal", false, 3},
		{"shield with head impact", true, 5},
		{"shield with tail impact", true, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gs := newTestGameService()
			defer gs.Shutdown()
			room := gs.CreateRoom(tc.name)
			room.GameState = models.Playing
			wall := models.Point{X: 6, Y: 5}
			room.Obstacles = []models.Point{wall}
			s := models.NewSnake("p", "P", models.Point{X: 5, Y: 5})
			body := slices.Clone(s.Body)
			if tc.shield {
				s.Shielded, s.ShieldTimer = true, 1
			}
			incoming := models.NewSnakeWithBody("a", "A", []models.Point{{X: tc.attackerX, Y: 4}}, models.Down)
			room.Players = []*models.Snake{
				s, incoming,
				models.NewSnake("b", "B", models.Point{X: 4, Y: 10}),
				models.NewSnake("c", "C", models.Point{X: 4, Y: 12}),
			}
			if gs.updateGameState(room.ID, nil) || incoming.Alive {
				t.Fatal("incoming snake passed through the stationary snake or ended a live match")
			}
			if s.Alive != tc.shield || s.Shielded || s.ShieldTimer != 0 || !slices.Equal(s.Body, body) ||
				s.ObstacleHit == nil || *s.ObstacleHit != wall {
				t.Fatalf("unexpected impact state: %+v", s)
			}
			snap, ok := gs.GetRoomSnapshot(room.ID)
			if !ok || !slices.Equal(snap.Obstacles, room.Obstacles) || snap.Players[0].ObstacleHit == nil ||
				*snap.Players[0].ObstacleHit != wall {
				t.Fatal("snapshot is missing arena or impact")
			}
			snap.Obstacles[0].Y = 0
			snap.Players[0].ObstacleHit.X = 0
			snap.Obstacles = append(snap.Obstacles, models.Point{})
			if !slices.Equal(snap.Players[0].Body, body) {
				t.Fatal("growing snapshot geometry overwrote a player")
			}
			if room.Obstacles[0] != wall || *s.ObstacleHit != wall {
				t.Fatal("snapshot aliases live arena")
			}
			s.ChangeDirection(models.Down)
			gs.updateGameState(room.ID, nil)
			if tc.shield {
				if s.ObstacleHit != nil || !s.Alive || s.Body[0] != body[0].Step(models.Down) {
					t.Fatalf("shield did not allow a safe turn: %+v", s)
				}
			} else if s.ObstacleHit == nil || *s.ObstacleHit != wall || !slices.Equal(s.Body, body) {
				t.Fatal("fatal impact should persist until restart")
			}
			if !gs.RestartGame(room.ID) || s.ObstacleHit != nil || !s.Alive {
				t.Fatal("restart did not clear collision state")
			}
		})
	}
}

func TestObstacleSlowAndShield(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("timers")
	room.GameState = models.Playing
	room.Obstacles = []models.Point{{X: 6, Y: 5}}
	s := models.NewSnake("p", "P", models.Point{X: 5, Y: 5})
	s.Slowed, s.SlowTimer = true, 4
	s.Shielded, s.ShieldTimer = true, 10
	room.Players = []*models.Snake{s, models.NewSnake("a", "A", models.Point{X: 4, Y: 9})}
	gs.updateGameState(room.ID, nil)
	if s.ObstacleHit != nil || !s.Shielded {
		t.Fatal("slow skip should not cause an impact")
	}
	gs.updateGameState(room.ID, nil)
	if s.ObstacleHit == nil || s.Shielded || !s.Alive || s.SlowTimer != 2 {
		t.Fatalf("expected one protected impact, got %+v", s)
	}
	gs.updateGameState(room.ID, nil)
	if s.ObstacleHit != nil || !s.Alive {
		t.Fatal("slow skip should clear shield impact")
	}
	if !gs.updateGameState(room.ID, nil) || s.Alive || s.ObstacleHit == nil || s.Body[0].X != 5 {
		t.Fatal("second impact should end match without crossing wall")
	}
}

func TestFoodAvoidsObstaclesOnCrowdedBoard(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := models.NewRoom("food", 3, 2)
	room.Obstacles = []models.Point{{X: 1}, {X: 2}, {X: 0, Y: 1}}
	room.Players = []*models.Snake{models.NewSnakeWithBody("a", "A", []models.Point{{}}, models.Right)}
	room.Foods = []*models.Food{models.NewFood(models.Point{X: 1, Y: 1}, models.NormalFood)}
	gs.generateFood(room)
	gs.generateFood(room)
	if len(room.Foods) != 2 || room.Foods[1].Pos != (models.Point{X: 2, Y: 1}) {
		t.Fatalf("food should spawn on the only free tile and then stop: %+v", room.Foods)
	}
}

func TestObstacleRestartKeepsSpawnSlots(t *testing.T) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoomWithID("restart", "restart")
	before := slices.Clone(room.Obstacles)
	first, _ := gs.AddPlayerToRoom(room.ID, "a", "A")
	second, _ := gs.AddPlayerToRoom(room.ID, "b", "B")
	gs.AddPlayerToRoom(room.ID, "c", "C")
	gs.RemoveSnakeFromRoom(room.ID, first.ID)
	if !gs.RestartGame(room.ID) || slices.Equal(room.Obstacles, before) {
		t.Fatal("restart did not rotate the layout")
	}
	joined, ok := gs.AddPlayerToRoom(room.ID, "d", "D")
	if !ok || second.Body[0] == joined.Body[0] || joined.Body[0] != first.Body[0] {
		t.Fatal("restart reused an occupied spawn slot")
	}
}
