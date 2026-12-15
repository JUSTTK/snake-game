package models

import (
	"math/rand"
	"slices"

	"github.com/google/uuid"
)

type FoodType string

const (
	NormalFood  FoodType = "NORMAL"
	SpecialFood FoodType = "SPECIAL"
	SlowFood    FoodType = "SLOW"
	ShieldFood  FoodType = "SHIELD"
	ShrinkFood  FoodType = "SHRINK"
)

type Food struct {
	ID   string   `json:"id"`
	Pos  Point    `json:"pos"`
	Type FoodType `json:"type"`
}

func NewFood(pos Point, foodType FoodType) *Food {
	return &Food{
		ID:   uuid.New().String(),
		Pos:  pos,
		Type: foodType,
	}
}

type FoodSpawnConfig struct {
	Type        FoodType
	Weight      float32
	MinSnakeLen int
}

var FoodSpawnTable = []FoodSpawnConfig{
	{Type: NormalFood, Weight: 0.55, MinSnakeLen: 0},
	{Type: SpecialFood, Weight: 0.10, MinSnakeLen: 0},
	{Type: SlowFood, Weight: 0.12, MinSnakeLen: 4},
	{Type: ShieldFood, Weight: 0.10, MinSnakeLen: 5},
	{Type: ShrinkFood, Weight: 0.13, MinSnakeLen: 6},
}

func GenerateRandomFood(mapSize Point, occupiedPoints []Point) *Food {
	return GenerateRandomFoodWithSnakeLen(mapSize, occupiedPoints, 0)
}

func GenerateRandomFoodWithSnakeLen(mapSize Point, occupiedPoints []Point, maxSnakeLen int) *Food {
	return SpawnFood(mapSize, occupiedPoints, nil, 0, maxSnakeLen)
}

func GenerateRandomFoodAvoidProximity(mapSize Point, occupiedPoints []Point, snakeHeads []Point, minDistance int) *Food {
	return SpawnFood(mapSize, occupiedPoints, snakeHeads, minDistance, 0)
}

// SpawnFood prefers distance from heads, but never overlaps a snake or food.
// A full board has no valid spawn and returns nil.
func SpawnFood(size Point, occupied, heads []Point, minDistance, maxSnakeLen int) *Food {
	// Sparse boards usually succeed on the first try, without building a map.
try:
	for attempt := 0; attempt < 16; attempt++ {
		pos := Point{X: rand.Intn(size.X), Y: rand.Intn(size.Y)}
		if slices.Contains(occupied, pos) {
			continue
		}
		for _, head := range heads {
			dx, dy := pos.X-head.X, pos.Y-head.Y
			if dx*dx+dy*dy < minDistance*minDistance {
				continue try
			}
		}
		return NewFood(pos, pickFoodType(maxSnakeLen))
	}

	// Crowded board: relax the distance and scan from a random cell.
	taken := make(map[Point]bool, len(occupied))
	for _, p := range occupied {
		taken[p] = true
	}
	pos := Point{X: rand.Intn(size.X), Y: rand.Intn(size.Y)}
	for step := 0; step <= len(taken); step++ {
		if !taken[pos] {
			return NewFood(pos, pickFoodType(maxSnakeLen))
		}
		pos.X++
		if pos.X == size.X {
			pos.X = 0
			pos.Y = (pos.Y + 1) % size.Y
		}
	}
	return nil
}

func pickFoodType(maxSnakeLen int) FoodType {
	var totalWeight float32
	for _, cfg := range FoodSpawnTable {
		if maxSnakeLen >= cfg.MinSnakeLen || cfg.MinSnakeLen == 0 {
			totalWeight += cfg.Weight
		}
	}

	roll := rand.Float32() * totalWeight
	var cumulative float32
	for _, cfg := range FoodSpawnTable {
		if maxSnakeLen >= cfg.MinSnakeLen || cfg.MinSnakeLen == 0 {
			cumulative += cfg.Weight
			if roll <= cumulative {
				return cfg.Type
			}
		}
	}

	return NormalFood
}
