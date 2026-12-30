package models

import (
	"github.com/google/uuid"
	"time"
)

type GameState string

const (
	Waiting  GameState = "WAITING"
	Playing  GameState = "PLAYING"
	Paused   GameState = "PAUSED"
	Finished GameState = "FINISHED"
)

type Room struct {
	ID              string    `json:"id"`
	Name            string    `json:"name"`
	GameState       GameState `json:"game_state"`
	CountdownMS     int       `json:"countdown_ms,omitempty"`
	Players         []*Snake  `json:"players"`
	Foods           []*Food   `json:"foods"`
	Obstacles       []Point   `json:"obstacles"`
	obstacleLayout  int
	obstacleIndex   map[Point]int
	obstacleHeadPtr *Point
	obstacleLen     int
	obstacleFirst   Point
	obstacleLast    Point
	MapSize         Point      `json:"map_size"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
	GameStartTime   *time.Time `json:"game_start_time"`
	GameEndTime     *time.Time `json:"game_end_time"`
}

func NewRoom(name string, mapWidth, mapHeight int) *Room {
	size := Point{X: mapWidth, Y: mapHeight}
	room := &Room{
		ID:        uuid.New().String(),
		Name:      name,
		GameState: Waiting,
		Players:   make([]*Snake, 0),
		Foods:     make([]*Food, 0),
		MapSize:   size,
		Obstacles: arenaObstacles(size, 0),
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	room.rebuildObstacleIndex()
	return room
}

func (r *Room) rebuildObstacleIndex() {
	n := len(r.Obstacles)
	if n == 0 {
		r.obstacleIndex = nil
		r.obstacleHeadPtr = nil
		r.obstacleLen = 0
		r.obstacleFirst = Point{}
		r.obstacleLast = Point{}
		return
	}
	idx := make(map[Point]int, n)
	for i, p := range r.Obstacles {
		idx[p] = i
	}
	r.obstacleIndex = idx
	r.obstacleHeadPtr = &r.Obstacles[0]
	r.obstacleLen = n
	r.obstacleFirst = r.Obstacles[0]
	r.obstacleLast = r.Obstacles[n-1]
}

// ObstacleAt returns the index of p in r.Obstacles in O(1), lazily refreshing
// the lookup index if r.Obstacles was replaced or mutated in place.
func (r *Room) ObstacleAt(p Point) int {
	n := len(r.Obstacles)
	if n == 0 {
		return -1
	}
	if r.obstacleIndex == nil ||
		r.obstacleLen != n ||
		r.obstacleHeadPtr != &r.Obstacles[0] ||
		r.obstacleFirst != r.Obstacles[0] ||
		r.obstacleLast != r.Obstacles[n-1] {
		r.rebuildObstacleIndex()
	}
	if i, ok := r.obstacleIndex[p]; ok {
		return i
	}
	return -1
}

// SetObstacles replaces the obstacle slice and immediately refreshes the O(1) index.
func (r *Room) SetObstacles(obstacles []Point) {
	r.Obstacles = obstacles
	r.rebuildObstacleIndex()
}

func NewRoomWithID(id, name string, mapWidth, mapHeight int) *Room {
	room := NewRoom(name, mapWidth, mapHeight)
	room.ID = id
	return room
}

func (r *Room) AddPlayer(snake *Snake, maxPlayers int) bool {
	if len(r.Players) >= maxPlayers {
		return false
	}

	r.Players = append(r.Players, snake)
	r.UpdatedAt = time.Now()
	return true
}

func (r *Room) RemovePlayer(playerID string) {
	for i, player := range r.Players {
		if player.PlayerID == playerID {
			copy(r.Players[i:], r.Players[i+1:])
			r.Players[len(r.Players)-1] = nil
			r.Players = r.Players[:len(r.Players)-1]
			r.UpdatedAt = time.Now()
			return
		}
	}
}

// RemoveSnakeByID removes the snake with the given snake ID. Disconnect cleanup
// uses this instead of RemovePlayer: a reconnected client has already replaced
// the snake its player_id pointed at, so removing by player_id would delete the
// replacement.
func (r *Room) RemoveSnakeByID(snakeID string) {
	for i, player := range r.Players {
		if player.ID == snakeID {
			copy(r.Players[i:], r.Players[i+1:])
			r.Players[len(r.Players)-1] = nil
			r.Players = r.Players[:len(r.Players)-1]
			r.UpdatedAt = time.Now()
			return
		}
	}
}

func (r *Room) GetSnake(playerID string) *Snake {
	for _, player := range r.Players {
		if player.PlayerID == playerID {
			return player
		}
	}
	return nil
}

func (r *Room) GetSnakeByID(snakeID string) *Snake {
	for _, player := range r.Players {
		if player.ID == snakeID {
			return player
		}
	}
	return nil
}

func (r *Room) GetPlayerCount() int {
	return len(r.Players)
}

func (r *Room) CheckAllPlayersReady() bool {
	if len(r.Players) < 2 {
		return false
	}
	for _, player := range r.Players {
		if !player.Alive {
			return false
		}
	}
	return true
}

func (r *Room) GetAlivePlayers() []*Snake {
	alive := make([]*Snake, 0)
	for _, player := range r.Players {
		if player.Alive {
			alive = append(alive, player)
		}
	}
	return alive
}

func (r *Room) CheckGameOver() bool {
	alive := 0
	for _, player := range r.Players {
		if player.Alive {
			alive++
			if alive > 1 {
				return false
			}
		}
	}
	r.GameState = Finished
	r.CountdownMS = 0
	now := time.Now()
	r.GameEndTime = &now
	return true
}
