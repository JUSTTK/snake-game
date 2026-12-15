package models

import (
	"log"

	"github.com/google/uuid"
)

type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type Direction string

const (
	Up    Direction = "UP"
	Down  Direction = "DOWN"
	Left  Direction = "LEFT"
	Right Direction = "RIGHT"
)

type Snake struct {
	ID          string    `json:"id"`
	PlayerID    string    `json:"player_id"`
	Name        string    `json:"name"`
	Body        []Point   `json:"body"`
	Direction   Direction `json:"direction"`
	Alive       bool      `json:"alive"`
	Color       string    `json:"color"`
	Score       int       `json:"score"`
	Shielded    bool      `json:"shielded"`
	ShieldTimer int       `json:"shield_timer"`
	Slowed      bool      `json:"slowed"`
	SlowTimer   int       `json:"slow_timer"`
	targetLen   int
}

// ParseDirection validates a direction string sent by a client. Unknown values
// must be rejected before reaching ChangeDirection: ChangeDirection treats any
// non-opposite value as valid, and Move has no default case, so an invalid
// direction leaves the head in place and trips self-collision on the next tick.
func ParseDirection(s string) (Direction, bool) {
	switch Direction(s) {
	case Up, Down, Left, Right:
		return Direction(s), true
	}
	return "", false
}

func NewSnake(playerID, name string, startPos Point) *Snake {
	body := []Point{startPos, {X: startPos.X - 1, Y: startPos.Y}, {X: startPos.X - 2, Y: startPos.Y}}
	return &Snake{
		ID:        uuid.New().String(),
		PlayerID:  playerID,
		Name:      name,
		Body:      body,
		Direction: Right,
		Alive:     true,
		Color:     "#00f5a0",
		Score:     0,
		targetLen: len(body),
	}
}

func NewSnakeWithBody(playerID, name string, body []Point, direction Direction) *Snake {
	return &Snake{
		ID:        uuid.New().String(),
		PlayerID:  playerID,
		Name:      name,
		Body:      body,
		Direction: direction,
		Alive:     true,
		Color:     "#00f5a0",
		Score:     0,
		targetLen: len(body),
	}
}

// Reset restores the snake to a fresh round state, clearing score and active effects.
func (s *Snake) Reset(body []Point, direction Direction) {
	s.Body = body
	s.Direction = direction
	s.Alive = true
	s.Score = 0
	s.Shielded = false
	s.ShieldTimer = 0
	s.Slowed = false
	s.SlowTimer = 0
	s.targetLen = len(body)
}

func (s *Snake) Move() {
	if !s.Alive {
		log.Printf("Snake %s is not alive, skipping move", s.ID)
		return
	}

	head := s.Body[0]
	newHead := Point{X: head.X, Y: head.Y}

	switch s.Direction {
	case Up:
		newHead.Y--
	case Down:
		newHead.Y++
	case Left:
		newHead.X--
	case Right:
		newHead.X++
	}

	if s.targetLen <= 0 {
		s.targetLen = len(s.Body)
	}

	// Reuse the backing array between growth steps. Go's copy handles the
	// overlapping ranges, dropping the old tail unless the snake just grew.
	if len(s.Body) < s.targetLen {
		s.Body = append(s.Body, Point{})
	}
	copy(s.Body[1:], s.Body)
	s.Body[0] = newHead

	s.TickEffects()
}

func (s *Snake) ChangeDirection(newDirection Direction) {
	if !((s.Direction == Up && newDirection != Down) ||
		(s.Direction == Down && newDirection != Up) ||
		(s.Direction == Left && newDirection != Right) ||
		(s.Direction == Right && newDirection != Left)) {
		return
	}

	// Prevent double-turn 180-degree suicide within a single tick:
	// reject any heading that steps directly back onto the neck segment.
	if len(s.Body) >= 2 {
		next := s.Body[0]
		switch newDirection {
		case Up:
			next.Y--
		case Down:
			next.Y++
		case Left:
			next.X--
		case Right:
			next.X++
		}
		if next == s.Body[1] {
			return
		}
	}

	s.Direction = newDirection
}

func (s *Snake) CheckSelfCollision() bool {
	if len(s.Body) <= 1 {
		return false
	}
	head := s.Body[0]
	for i := 1; i < len(s.Body); i++ {
		if head == s.Body[i] {
			return true
		}
	}
	return false
}

func (s *Snake) Grow() {
	s.Score += 10
	if s.targetLen <= 0 {
		s.targetLen = len(s.Body)
	}
	s.targetLen++
}

func (s *Snake) GrowWithFood(foodType FoodType) {
	if s.targetLen <= 0 {
		s.targetLen = len(s.Body)
	}
	switch foodType {
	case NormalFood:
		s.Score += 10
		s.targetLen++
	case SpecialFood:
		s.Score += 50
		s.targetLen++
	case SlowFood:
		s.Score += 20
		s.Slowed = true
		s.SlowTimer = 30
		s.targetLen++
	case ShieldFood:
		s.Score += 30
		s.Shielded = true
		s.ShieldTimer = 40
		s.targetLen++
	case ShrinkFood:
		s.Score += 20
		s.Shrink()
	}
}

func (s *Snake) Shrink() {
	if len(s.Body) > 3 {
		removeCount := len(s.Body) / 3
		if removeCount < 1 {
			removeCount = 1
		}
		if len(s.Body)-removeCount < 3 {
			removeCount = len(s.Body) - 3
		}
		if removeCount > 0 {
			s.Body = s.Body[:len(s.Body)-removeCount]
		}
	}
	s.targetLen = len(s.Body)
}

func (s *Snake) TickEffects() {
	if s.ShieldTimer > 0 {
		s.ShieldTimer--
		if s.ShieldTimer <= 0 {
			s.Shielded = false
		}
	}
	if s.SlowTimer > 0 {
		s.SlowTimer--
		if s.SlowTimer <= 0 {
			s.Slowed = false
		}
	}
}

func (s *Snake) KillIfUnshielded() bool {
	if s.Shielded {
		s.Shielded = false
		s.ShieldTimer = 0
		return false
	}
	s.Alive = false
	return true
}
