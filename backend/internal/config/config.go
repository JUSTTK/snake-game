package config

import (
	"log"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	ServerPort         string
	GameUpdateInterval int
	MaxPlayersPerRoom  int
	MaxRooms           int
	MaxConnections     int
	MaxConnsPerIP      int
	MapWidth           int
	MapHeight          int
	AllowedOrigins     []string
	AllowEmptyOrigin   bool
	TrustedProxies     []string
}

func Load() *Config {
	return &Config{
		ServerPort:         getEnv("SERVER_PORT", "8081"),
		GameUpdateInterval: getEnvAsPositiveInt("GAME_UPDATE_INTERVAL", 150),
		MaxPlayersPerRoom:  getEnvAsPositiveInt("MAX_PLAYERS_PER_ROOM", 4),
		MaxRooms:           getEnvAsPositiveInt("MAX_ROOMS", 500),
		MaxConnections:     getEnvAsPositiveInt("MAX_CONNECTIONS", 1000),
		MaxConnsPerIP:      getEnvAsPositiveInt("MAX_CONNS_PER_IP", 20),
		MapWidth:           getEnvAsPositiveInt("MAP_WIDTH", 20),
		MapHeight:          getEnvAsPositiveInt("MAP_HEIGHT", 15),
		AllowedOrigins: getEnvAsSlice("ALLOWED_ORIGINS", []string{
			"http://localhost",
			"http://localhost:80",
			"http://localhost:5173",
			"http://localhost:8081",
		}),
		AllowEmptyOrigin: getEnvAsBool("ALLOW_EMPTY_ORIGIN", true),
		TrustedProxies:   getEnvAsOptionalSlice("TRUSTED_PROXIES"),
	}
}

func getEnv(key, defaultValue string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return defaultValue
}

func getEnvAsSlice(key string, defaultValue []string) []string {
	if value := os.Getenv(key); value != "" {
		parts := strings.Split(value, ",")
		result := make([]string, 0, len(parts))
		for _, p := range parts {
			if trimmed := strings.TrimSpace(p); trimmed != "" {
				result = append(result, trimmed)
			}
		}
		if len(result) > 0 {
			return result
		}
	}
	return defaultValue
}

func getEnvAsOptionalSlice(key string) []string {
	value := os.Getenv(key)
	if value == "" {
		return nil
	}
	parts := strings.Split(value, ",")
	result := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}

func getEnvAsBool(key string, defaultValue bool) bool {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return defaultValue
	}
	parsed, err := strconv.ParseBool(value)
	if err != nil {
		log.Printf("Invalid %s=%q, using default %v", key, value, defaultValue)
		return defaultValue
	}
	return parsed
}

// getEnvAsPositiveInt only accepts values greater than zero. Zero and negative
// values reach panics further down (time.NewTicker(0) in the game loop,
// rand.Intn(0) when spawning food), so a misconfigured environment variable
// falls back to the default with a log line instead of crashing the server.
func getEnvAsPositiveInt(key string, defaultValue int) int {
	value := os.Getenv(key)
	if value == "" {
		return defaultValue
	}
	intValue, err := strconv.Atoi(value)
	if err != nil || intValue <= 0 {
		log.Printf("Invalid %s=%q, using default %d", key, value, defaultValue)
		return defaultValue
	}
	return intValue
}