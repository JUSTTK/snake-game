# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A 3D snake game with single-player and WebSocket-based multiplayer modes. The backend is Go (Gin + gorilla/websocket), the frontend is React 18 + TypeScript + Three.js (via @react-three/fiber + @react-three/drei). State management uses Zustand, styling uses Tailwind CSS, and the build tool is Vite.

## Common Commands

### Backend (Go)

```bash
cd backend
go run ./cmd/server                    # Start backend on :8081
go build ./...                         # Compile check all packages
go test ./...                          # Run all Go tests
go test ./internal/models/ -v -run TestSnake_Move  # Run a single test
```

Go environment variables for China-based development:
```bash
set GOCACHE=d:\code\cc_test\.gocache
set GOMODCACHE=d:\code\cc_test\.gomodcache
set GOPROXY=https://goproxy.cn,direct
```

### Frontend (React + Vite)

```bash
cd frontend
npm install                            # Install dependencies
npm run dev -- --host                  # Dev server (proxies /api and /ws to localhost:8081)
npm run build                          # Type-check (tsc) + production build
npm run lint                           # ESLint
npm test                               # Run Vitest unit tests (happy-dom env)
npm run test:watch                     # Vitest in watch mode
npm run test:e2e                       # Build then run Playwright e2e tests
```

### Docker

```bash
docker-compose up --build -d           # Full stack: frontend on :80, backend on :8081
```

## Architecture

### Backend (`backend/`)

- **Entry point:** `cmd/server/main.go` — creates `GameService`, wires HTTP + WebSocket handlers via Gin, optionally serves frontend `dist/` as static files.
- **Models:** `internal/models/` — `Snake`, `Food`, `Room`, `Point`, and `Direction` types. Room holds players, foods, game state (WAITING/PLAYING/PAUSED/FINISHED), and collision/death logic.
- **Game service:** `internal/services/game.go` — owns all rooms, manages game loop (150ms tick), collision detection, food generation (weighted random with 5 food types), and player start positions.
- **Handlers:** `internal/handlers/` — REST endpoints (`room.go` for room CRUD) and WebSocket handler (`http_websocket.go`). WebSocket messages use JSON `{type, data}` protocol. On `MOVE`, the server changes the snake's heading; the game loop auto-advances all snakes each tick. `GAME_STATE` broadcasts to all connections in the room on every state change.
- **Tests:** Unit tests in `internal/models/`, `internal/services/`, `internal/handlers/`. E2E test in `backend/e2e/backend_e2e_test.go` (starts real server, connects via WebSocket).

### Frontend (`frontend/src/`)

- **Routing (React Router):** `/` → mode selection, `/single-player` → `SinglePlayerGame`, `/multiplayer` → login form, `/game` → `GameUI` (multiplayer board). All routes are lazy-loaded.
- **Single-player:** `SinglePlayerGame.tsx` — self-contained game loop using `setInterval` (with `snakeRef`/`foodRef`/`scoreRef` mirrors so `setInterval` never tears down on food collection), no backend. Manages snake, food, score, high score, achievements, and all 5 food types locally.
- **Multiplayer:** `store/gameStore.ts` (Zustand) connects via `services/api.ts` (WebSocket wrapper with auto-reconnect, heartbeat/ping-pong, exponential backoff up to 5 attempts). `GameUI.tsx` renders the 3D board, live shield/slow buff badges, and control panel.
- **3D rendering:** `MultiViewBoard.tsx` renders a **single dedicated WebGL `<Canvas>`** (`ThreeJSGameBoard.tsx`) paired with a zero-WebGL 2D SVG `TacticalRadar.tsx` and instant camera-preset cards (eliminating 4-canvas GPU contention). `ThreeJSSnake.tsx` renders cyber-mecha snakes with 60 FPS continuous visual interpolation synced to `room.tick_interval`. `ThreeJSFood.tsx` renders 5 sci-fi energy core artifacts with ground projection rings. `ThreeJSFloor.tsx` renders a single-draw GLSL holographic stadium deck, forcefield walls, mid-wall gates, and 4 corner reactor towers. `CyberArenaEnvironment.tsx` renders an `InstancedMesh` cyberpunk skyline, orbital rings, bridges, and rising data streams. `CameraController.tsx` provides 3 view modes (isometric/top/perspective) with 2 camera modes (tight/comfort). `DynamicLighting.tsx` provides procedural `<Environment>`/`<Lightformer>` reflections and leak-free 3-point lighting.
- **State:** `store/gameStore.ts` — multiplayer WebSocket state. `store/settingsStore.ts` — theme, key bindings, graphics quality, sound/music, achievements (persisted to localStorage).
- **Sound:** `services/soundManager.ts` — Web Audio API with 8-bit WAV samples (eat, game over, start) and synthesized background music.
- **Types:** `types/game.ts` — shared TypeScript types matching Go model JSON shapes.

### Key Design Decisions

- **Multiplayer movement & rules:** Each keypress sends a `MOVE` message that changes direction only; `ChangeDirection` rejects any heading that steps directly onto `Body[1]` (preventing within-tick double-turn 180° suicide). The server game loop advances all snakes each tick (150ms) and broadcasts `GAME_STATE` with `id`, `name`, and `tick_interval` for frontend 60 FPS interpolation. `Snake` tracks an explicit `targetLen` so `ShrinkFood` does not regrow on subsequent moves, `RestartGame` clears active shield/slow buffs via `Snake.Reset`, and `AddPlayerToRoom` reuses freed color/spawn slots.
- **Food system:** 5 types (NORMAL, SPECIAL, SLOW, SHIELD, SHRINK) with weighted spawn probabilities gated by snake length. Both frontend single-player and backend game service implement identical food-spawning logic; backend immediately replenishes food if `len(room.Foods) == 0`.
- **Collision:** Snakes die on wall hit, self-collision, head-to-head collision, or same-tick head-swap pass-through. Shield food provides one-time death immunity. The game ends when ≤1 player remains alive.
- **Static hosting:** `cmd/server/main.go` serves Vite's `/assets` and `/static` bundles when `frontend/dist/` is present, and returns `404 JSON` for unknown `/api/*` paths.
- **WebSocket reconnect:** Exponential backoff (1s base, up to 5 attempts). Heartbeat PING every 30s with 35s timeout. Supports both text and Blob message frames.
- **Camera:** 3 view modes × 2 camera modes = 6 configurations. Camera uses exponential smoothing (lerp) each frame with different damping factors per mode. The camera anticipates movement direction and adjusts FOV based on snake length.
- **Vite proxy:** Dev server proxies `/api` → `http://localhost:8081` and `/ws` → `ws://localhost:8081`. Production uses `VITE_WS_URL` env var for WebSocket URL resolution.

### Test Environment

- **Frontend unit tests:** Vitest with `happy-dom` environment, setup file at `src/test/setup.ts`. Tests cover store logic, type guards, and component rendering.
- **Frontend e2e:** Playwright tests build the app first (`npm run build`), then run against the built output. Located in `frontend/e2e/`.
- **Backend tests:** Standard `go test`. Models tested for snake movement, food generation, collision. E2E test spins up a real HTTP server and tests WebSocket flow.

### Enhanced 3D Effects (`frontend/src/components/Game/`)

Several advanced visual components augment the base 3D rendering:
- **`CyberArenaEnvironment.tsx`** — `InstancedMesh` cyberpunk skyline (96 skyscrapers + neon crowns), dual rotating orbital rings, under-deck anti-gravity reactor, cyber-bridges, sky-banners, and rising neon data streams.
- **`TacticalRadar.tsx`** — zero-WebGL 2D SVG cyber tactical minimap displaying live snake paths, food blips, and grid coordinates.
- **`ParticleEffect.tsx`** — additive spark bursts + expanding floor holographic shockwave rings automatically triggered on food collection and impact.
- **`SnakeTrail.tsx`** — fixed-pool, leak-free Tron-style neon floor afterimage (`SnakeTrail`) and under-body glow (`SnakeGlowTrail`).
- **`DynamicLighting.tsx`** — procedural `<Environment>`/`<Lightformer>` studio neon reflections + leak-free adaptive 3-point lighting that follows the focus snake.
- **`Audio3D.tsx`** — standalone spatial audio utility (removed from `ThreeJSGameBoard` hot path to avoid per-tick `AudioContext` creation stalls; `soundManager` handles all game audio).
- **`ThreeJSGameBoardEnhanced.tsx`** — alternate enhanced board variant.

### Batch Scripts (Windows)

- `start-dev.bat` — sets Go env vars, `go mod tidy`, starts backend + frontend together.
- `run-server.bat` — `go mod tidy`, compiles `server.exe`, runs it.
- `run-frontend.bat` — starts Vite dev server only.
- `start-prod.bat` — runs `docker-compose up --build -d` (note: the script's printed port 8080 is outdated; actual backend is on 8081).

# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.