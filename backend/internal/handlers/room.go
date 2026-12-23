package handlers

import (
	"net/http"
	"snake-game/internal/services"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/gin-gonic/gin"
)

const (
	maxCreateRoomBodyBytes = 4096
	maxRoomCreatesPerMin   = 20
	rateLimiterMaxIPs      = 4096
)

type ipWindow struct {
	count       int
	windowStart time.Time
}

type RoomHandler struct {
	gameService *services.GameService
	mu          sync.Mutex
	createRate  map[string]*ipWindow
}

func NewRoomHandler(gameService *services.GameService) *RoomHandler {
	return &RoomHandler{
		gameService: gameService,
		createRate:  make(map[string]*ipWindow),
	}
}

func (rh *RoomHandler) allowCreateRoom(ip string) bool {
	now := time.Now()
	rh.mu.Lock()
	defer rh.mu.Unlock()

	if len(rh.createRate) > rateLimiterMaxIPs {
		for k, v := range rh.createRate {
			if now.Sub(v.windowStart) >= time.Minute {
				delete(rh.createRate, k)
			}
		}
	}

	w, ok := rh.createRate[ip]
	if !ok || now.Sub(w.windowStart) >= time.Minute {
		rh.createRate[ip] = &ipWindow{count: 1, windowStart: now}
		return true
	}
	if w.count >= maxRoomCreatesPerMin {
		return false
	}
	w.count++
	return true
}

func containsControlChars(s string) bool {
	for _, r := range s {
		if r < 0x20 || r == 0x7f || unicode.IsControl(r) {
			return true
		}
	}
	return false
}

// 获取所有房间列表（脱敏摘要，不暴露玩家内部标识）
func (rh *RoomHandler) GetRooms(c *gin.Context) {
	rooms := rh.gameService.GetRoomSummaries()
	c.JSON(http.StatusOK, gin.H{
		"rooms": rooms,
	})
}

// 创建新房间
func (rh *RoomHandler) CreateRoom(c *gin.Context) {
	if !rh.allowCreateRoom(c.ClientIP()) {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many room creation requests"})
		return
	}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxCreateRoomBodyBytes)

	var req struct {
		Name string `json:"name" binding:"required,max=32"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room request"})
		return
	}

	name := strings.TrimSpace(req.Name)
	if name == "" || containsControlChars(name) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "room name must be non-empty and contain no control characters"})
		return
	}

	room := rh.gameService.CreateRoom(name)
	if room == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "server room capacity reached"})
		return
	}

	snapshot, _ := rh.gameService.GetRoomSnapshot(room.ID)
	c.JSON(http.StatusCreated, gin.H{
		"room": snapshot,
	})
}
