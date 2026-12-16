package services

import (
	"snake-game/internal/models"
	"testing"
)

// Four snakes circle separate 20x3 lanes. The food cap keeps this focused
// on simulation (movement and collision resolution), without networking.
func BenchmarkSimulationTick(b *testing.B) {
	gs := newTestGameService()
	defer gs.Shutdown()
	room := gs.CreateRoom("benchmark")
	room.GameState = models.Playing
	room.MapSize = models.Point{X: 20, Y: 15}
	// Keep the standard obstacle count without crossing the benchmark lanes.
	room.Obstacles = room.Obstacles[:0]
	for x := 0; x < 14; x++ {
		room.Obstacles = append(room.Obstacles, models.Point{X: x, Y: 12}, models.Point{X: x, Y: 13})
	}
	for i, id := range []string{"a", "b", "c", "d"} {
		y := i * 3
		body := []models.Point{{X: 0, Y: y}, {X: 0, Y: y + 1}}
		for x := 0; x < 20; x++ {
			body = append(body, models.Point{X: x, Y: y + 2})
		}
		body = append(body, models.Point{X: 19, Y: y + 1})
		for x := 19; x >= 3; x-- {
			body = append(body, models.Point{X: x, Y: y})
		}
		room.AddPlayer(models.NewSnakeWithBody(id, id, body, models.Right), 4)
	}
	for x := 0; x < 10; x++ {
		room.Foods = append(room.Foods, models.NewFood(models.Point{X: x, Y: 14}, models.NormalFood))
	}

	b.ReportAllocs()
	b.ResetTimer()
	for tick := 0; tick < b.N; tick++ {
		var dir models.Direction
		switch tick % 42 {
		case 0:
			dir = models.Right
		case 19:
			dir = models.Down
		case 21:
			dir = models.Left
		case 40:
			dir = models.Up
		}
		if dir != "" {
			for _, snake := range room.Players {
				snake.ChangeDirection(dir)
			}
		}
		if gs.updateGameState(room.ID, nil) {
			b.Fatal("unexpected collision")
		}
	}
}
