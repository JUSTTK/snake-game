package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"snake-game/internal/config"
	"snake-game/internal/handlers"
	"snake-game/internal/services"
	"strings"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
)

func securityHeadersMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Next()
	}
}

func setupFrontendRoutes(r *gin.Engine) {
	distPath := filepath.Clean("../frontend/dist")
	indexPath := filepath.Join(distPath, "index.html")

	if _, err := os.Stat(indexPath); err != nil {
		slog.Info("Frontend dist not found; running API/WebSocket only", "path", indexPath)
		r.GET("/", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{
				"service": "snake-game-backend",
				"status":  "ok",
			})
		})
		return
	}

	r.Static("/assets", filepath.Join(distPath, "assets"))
	r.Static("/sounds", filepath.Join(distPath, "sounds"))
	r.Static("/static", distPath)
	r.StaticFile("/", indexPath)
	r.NoRoute(func(c *gin.Context) {
		if strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "endpoint not found"})
			return
		}
		c.File(indexPath)
	})
}

func main() {
	// 加载配置
	cfg := config.Load()

	// 创建游戏服务
	gameService := services.NewGameService(cfg)

	// 创建处理器
	roomHandler := handlers.NewRoomHandler(gameService)
	webSocketHandler := handlers.NewHTTPWebSocketHandler(gameService, cfg)

	// 设置Gin路由
	r := gin.Default()
	if err := r.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		slog.Error("Failed to configure trusted proxies", "err", err)
		os.Exit(1)
	}
	r.Use(securityHeadersMiddleware())

	// 静态文件服务
	setupFrontendRoutes(r)

	// HTTP路由
	rooms := r.Group("/api/rooms")
	{
		rooms.GET("", roomHandler.GetRooms)
		rooms.POST("", roomHandler.CreateRoom)
	}

	// WebSocket路由
	r.GET("/ws", webSocketHandler.HandleWebSocket)

	// 健康检查
	r.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{"status": "ok"})
	})

	srv := &http.Server{
		Addr:              ":" + cfg.ServerPort,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 16, // 64 KiB
	}

	// 监听中断信号，收到后优雅退出
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		slog.Info("Server starting", "port", cfg.ServerPort)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("Server error", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	slog.Info("Shutting down")

	// 先关闭 WebSocket 与游戏循环，否则 Shutdown 会一直等长连接
	webSocketHandler.Shutdown()
	gameService.Shutdown()

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		slog.Error("Graceful shutdown failed", "err", err)
	}
}
