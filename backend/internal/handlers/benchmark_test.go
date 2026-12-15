package handlers

import (
	"snake-game/internal/config"
	"snake-game/internal/services"
	"testing"
)

func BenchmarkStateBroadcast(b *testing.B) {
	cfg := config.Load()
	gs := services.NewGameService(cfg)
	defer gs.Shutdown()
	h := NewHTTPWebSocketHandler(gs, cfg)
	room := gs.CreateRoom("benchmark")
	for _, id := range []string{"a", "b", "c", "d"} {
		gs.AddPlayerToRoom(room.ID, id, id)
		h.addClient(room.ID, &clientConn{send: make(chan []byte, 1)})
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		h.sendGameStateToRoom(room.ID)
		for _, client := range h.roomConnections[room.ID] {
			<-client.send
		}
	}
}
