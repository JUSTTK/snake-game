package models

import (
	"slices"
	"testing"
)

func TestObstacleRotation(t *testing.T) {
	room := NewRoom("arena", 20, 15)
	var layouts [][]Point
	for i := 0; i < arenaLayouts; i++ {
		if len(room.Obstacles) != 28 {
			t.Fatalf("layout %d has %d obstacles: %v", i, len(room.Obstacles), room.Obstacles)
		}
		for _, previous := range layouts {
			if slices.Equal(previous, room.Obstacles) {
				t.Fatalf("repeated layout %d", i)
			}
		}
		layouts = append(layouts, room.Obstacles)
		room.RotateObstacles()
	}
	if !slices.Equal(room.Obstacles, layouts[0]) {
		t.Fatal("rotation did not return to the opening layout")
	}
}

func TestArenaPaths(t *testing.T) {
	for w := 1; w <= 36; w++ {
		for h := 1; h <= 28; h++ {
			for i := 0; i < arenaLayouts; i++ {
				checkArena(t, Point{w, h}, i)
			}
		}
	}
}

func checkArena(t *testing.T, size Point, layout int) {
	t.Helper()
	walls := arenaObstacles(size, layout)
	if walls == nil {
		t.Fatalf("size %v layout %d would serialize as null", size, layout)
	}
	w, h := size.X, size.Y
	solid := make([]bool, w*h)
	for _, p := range walls {
		if p.X < 1 || p.X >= w-1 || p.Y < 1 || p.Y >= h-1 || solid[p.Y*w+p.X] ||
			!slices.Contains(walls, Point{w - 1 - p.X, h - 1 - p.Y}) {
			t.Fatalf("size %v layout %d has invalid, duplicate or unpaired obstacle %v", size, layout, p)
		}
		solid[p.Y*w+p.X] = true
	}
	for slot := 0; slot < 4; slot++ {
		head, dir := SpawnPosition(size, slot)
		for step := -2; step <= 4; step++ {
			dx := step
			if dir == Left {
				dx = -step
			}
			for dy := -1; dy <= 1; dy++ {
				p := Point{head.X + dx, head.Y + dy}
				if slices.Contains(walls, p) {
					t.Fatalf("size %v layout %d blocks spawn %d at %v", size, layout, slot, p)
				}
			}
		}
	}
	// Flood-fill from the open perimeter. Every possible food tile must
	// be reachable and allow a non-reversing exit on a snake-sized board.
	seen := make([]bool, len(solid))
	queue := make([]Point, 1, w*h)
	seen[0] = true
	for i := 0; i < len(queue); i++ {
		exits := 0
		for _, dir := range [...]Direction{Up, Right, Down, Left} {
			p := queue[i].Step(dir)
			if p.X < 0 || p.X >= w || p.Y < 0 || p.Y >= h || solid[p.Y*w+p.X] {
				continue
			}
			exits++
			if !seen[p.Y*w+p.X] {
				seen[p.Y*w+p.X] = true
				queue = append(queue, p)
			}
		}
		if w > 1 && h > 1 && exits < 2 {
			t.Fatalf("size %v layout %d has a dead end at %v", size, layout, queue[i])
		}
	}
	if len(queue)+len(walls) != w*h {
		t.Fatalf("size %v layout %d has an unreachable pocket", size, layout)
	}
}
