package models

// SpawnPosition also defines the launch lanes reserved when building the arena.
func SpawnPosition(size Point, slot int) (Point, Direction) {
	switch slot {
	case 1:
		return Point{3 * size.X / 4, size.Y / 2}, Left
	case 2:
		return Point{size.X / 4, size.Y / 4}, Right
	case 3:
		return Point{3 * size.X / 4, 3 * size.Y / 4}, Left
	default:
		return Point{size.X / 4, size.Y / 2}, Right
	}
}

const arenaLayouts = 3

func (r *Room) RotateObstacles() {
	r.obstacleLayout = (r.obstacleLayout + 1) % arenaLayouts
	r.SetObstacles(arenaObstacles(r.MapSize, r.obstacleLayout))
}

// Each cluster has a counterpart across the center. On smaller boards we
// discard a whole pair if either half would obstruct a lane or another wall.
func arenaObstacles(size Point, layout int) []Point {
	if size.X < 12 || size.Y < 10 {
		return []Point{}
	}
	w, h := size.X, size.Y
	q, c, r := w/4, w/2, 3*w/4
	t, m := h/4, h/2
	var clusters [][]Point
	switch layout {
	case 1:
		clusters = [][]Point{
			{{q + 2, t - 2}, {q + 3, t - 2}, {q + 4, t - 2}},
			{{1, m - 3}, {1, m - 2}},
			{{q - 1, m - 2}, {q, m - 2}},
			{{c + 1, t}, {c + 1, t + 1}, {c + 1, t + 2}, {c, t + 2}},
			{{w - 4, t + 1}, {w - 4, t + 2}, {w - 3, t + 2}},
		}
	case 2:
		clusters = [][]Point{
			{{q - 2, t - 2}, {q - 1, t - 2}, {q, t - 2}},
			{{1, m - 1}, {1, m}},
			{{q + 2, m - 2}, {q + 3, m - 2}},
			{{c + 1, t - 1}, {c + 2, t - 1}, {c + 3, t - 1}, {c + 3, t}},
			{{r, m - 2}, {r + 1, m - 2}},
			{{w - 3, t - 1}},
		}
	default:
		clusters = [][]Point{
			{{q - 1, t - 2}, {q, t - 2}, {q + 1, t - 2}},
			{{1, m - 2}, {1, m - 1}, {1, m}},
			{{c - 3, m - 2}, {c - 2, m - 2}, {c - 1, m - 2}},
			{{r - 3, t - 1}, {r - 2, t - 1}, {r - 3, t}, {r - 3, t + 1}},
			{{w - 3, t}},
		}
	}

	walls := make([]Point, 0, 28)
nextPair:
	for _, cluster := range clusters {
		start := len(walls)
		for copyIndex := 0; copyIndex < 2; copyIndex++ {
			prior := walls
			for _, p := range cluster {
				if copyIndex == 1 {
					p = Point{w - 1 - p.X, h - 1 - p.Y}
				}
				if !wallFits(size, p, prior) {
					walls = walls[:start]
					continue nextPair
				}
				walls = append(walls, p)
			}
		}
	}
	return walls
}

func wallFits(size, p Point, prior []Point) bool {
	// Keep the perimeter open and a full cell between clusters, even diagonally.
	if p.X < 1 || p.X >= size.X-1 || p.Y < 1 || p.Y >= size.Y-1 {
		return false
	}
	for _, wall := range prior {
		if p.X >= wall.X-1 && p.X <= wall.X+1 && p.Y >= wall.Y-1 && p.Y <= wall.Y+1 {
			return false
		}
	}
	for slot := 0; slot < 4; slot++ {
		head, direction := SpawnPosition(size, slot)
		forward := p.X - head.X
		if direction == Left {
			forward = -forward
		}
		// Reserve the initial body, four moves ahead and both escape lanes.
		if forward >= -2 && forward <= 4 && p.Y >= head.Y-1 && p.Y <= head.Y+1 {
			return false
		}
	}
	return true
}
