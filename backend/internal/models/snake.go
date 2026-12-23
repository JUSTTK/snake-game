package models

import (
	"crypto/sha256"
	"crypto/subtle"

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
	ID               string    `json:"id"`
	PlayerID         string    `json:"player_id"`
	Name             string    `json:"name"`
	Body             []Point   `json:"body"`
	Direction        Direction `json:"direction"`
	Alive            bool      `json:"alive"`
	Color            string    `json:"color"`
	Score            int       `json:"score"`
	Shielded         bool      `json:"shielded"`
	ShieldTimer      int       `json:"shield_timer"`
	Slowed           bool      `json:"slowed"`
	SlowTimer        int       `json:"slow_timer"`
	ObstacleHit      *Point    `json:"obstacle_hit,omitempty"`
	targetLen        int
	turnApplied      bool
	queuedDirection  Direction
	sessionTokenHash [32]byte
	hasSessionToken  bool
}

func isOppositeDirection(a, b Direction) bool {
	return (a == Up && b == Down) ||
		(a == Down && b == Up) ||
		(a == Left && b == Right) ||
		(a == Right && b == Left)
}

// SetSessionToken binds this snake to a hashed client capability token.
// If raw is empty, a random unguessable token is generated so other clients
// cannot hijack this player's slot.
func (s *Snake) SetSessionToken(raw string) {
	if raw == "" {
		raw = uuid.New().String()
	}
	s.sessionTokenHash = sha256.Sum256([]byte(raw))
	s.hasSessionToken = true
}

// VerifySessionToken checks whether raw matches this snake's bound token in
// constant time.
func (s *Snake) VerifySessionToken(raw string) bool {
	if !s.hasSessionToken || raw == "" {
		return false
	}
	sum := sha256.Sum256([]byte(raw))
	return subtle.ConstantTimeCompare(s.sessionTokenHash[:], sum[:]) == 1
}

// HasSessionToken reports whether this snake is protected by a session token.
func (s *Snake) HasSessionToken() bool {
	return s.hasSessionToken
}

// ClearQueuedTurn discards any buffered second turn (e.g. after a shield block
// keeps the snake stationary for a tick).
func (s *Snake) ClearQueuedTurn() {
	s.turnApplied = false
	s.queuedDirection = ""
}

// WillGrow reports whether the next Move will extend Body instead of shifting
// the tail off its current cell.
func (s *Snake) WillGrow() bool {
	return s.targetLen > len(s.Body)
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
	s.ObstacleHit = nil
	s.targetLen = len(body)
	s.turnApplied = false
	s.queuedDirection = ""
}

func (p Point) Step(direction Direction) Point {
	switch direction {
	case Up:
		p.Y--
	case Down:
		p.Y++
	case Left:
		p.X--
	case Right:
		p.X++
	}
	return p
}

func (s *Snake) Move() {
	if !s.Alive {
		return
	}

	newHead := s.Body[0].Step(s.Direction)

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

	// Promote a buffered second perpendicular turn now that the head has stepped.
	s.turnApplied = false
	if s.queuedDirection != "" {
		next := s.queuedDirection
		s.queuedDirection = ""
		if !isOppositeDirection(s.Direction, next) && (len(s.Body) < 2 || s.Body[0].Step(next) != s.Body[1]) {
			s.Direction = next
			s.turnApplied = true
		}
	}

	s.TickEffects()
}

func (s *Snake) ChangeDirection(newDirection Direction) {
	if newDirection == "" || isOppositeDirection(s.Direction, newDirection) {
		return
	}

	// If the current heading has already turned this tick (or the requested
	// direction would step back onto the unmoved neck), buffer at most one
	// perpendicular follow-up turn for the next tick instead of dropping it
	// or reversing into the neck.
	if s.turnApplied || (len(s.Body) >= 2 && s.Body[0].Step(newDirection) == s.Body[1]) {
		if s.queuedDirection == "" && newDirection != s.Direction && !isOppositeDirection(s.Direction, newDirection) {
			s.queuedDirection = newDirection
		}
		return
	}

	if newDirection == s.Direction {
		return
	}

	s.Direction = newDirection
	s.turnApplied = true
	s.queuedDirection = ""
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
