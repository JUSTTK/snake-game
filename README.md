# NEON SNAKE 3D · 赛博机甲贪吃蛇

驾驶机甲蛇穿过霓虹路障。你可以在**经典生存**里填满棋盘，在**脉冲接力**里用有限的步数绕路抢分，也可以和朋友开一间 **2–4 人**的房间，看谁能活到最后。

[快速开始](#快速开始) · [单机玩法](#单机玩法) · [操作与视角](#操作与视角) · [多人对战](#多人对战) · [能量核心](#能量核心) · [部署与配置](#部署与配置) · [接口与协议](#接口与协议) · [开发与测试](#开发与测试)

![透视跟随视角下的机甲蛇与紫粉色 X 形路障，青色灯窗标出两侧的通道](docs/images/arena-perspective.png)

## 快速开始

### 先玩单机

准备好 Node.js（推荐 24.x）、npm 和支持 WebGL 的浏览器。在仓库根目录运行以下命令。

```bash
cd frontend
npm ci
npm run dev
```

打开[游戏大厅](http://localhost:5173/)。选[快速开战](http://localhost:5173/single-player?mode=classic)进入经典生存，或选[极限挑战](http://localhost:5173/single-player?mode=relay)进入脉冲接力。两种入口都能单独选难度，单机只需前端服务。第一次玩建议选「标准」，点右上角相机切到「俯视图」和「舒适模式」，按空格开始。

| 机甲基地 | 机甲工坊 |
| --- | --- |
| ![熔岩白机甲蛇与游戏入口](docs/images/lobby-lava.png) | ![在工坊中查看极光黑涂装的头甲](docs/images/lobby-aurora.png) |

### 再开一间联机房

保持前端运行，另开一个终端，从仓库根目录启动 Go 服务。项目的 [go.mod](backend/go.mod) 声明 Go 1.21，CI 使用 Go 1.23。

```bash
cd backend
go run ./cmd/server
```

[健康检查](http://localhost:8081/health)返回 `{"status":"ok"}` 后，用两个窗口打开[多人模式](http://localhost:5173/multiplayer)，按[入房步骤](#多人对战)开始。Vite 会把 `/api` 和 `/ws` 转发到 `localhost:8081`。

> 本地联机请优先用 `http://localhost:5173`。若改用 `127.0.0.1`、局域网 IP 或其他端口，请同步更新后端的 [`ALLOWED_ORIGINS`](#联机配置)。

## 单机玩法

两种玩法的棋盘都是 **20 × 20** 格，初始蛇长为 **6 节**。没有护盾时，撞到边界、路障或自己的身体都会结束本局。开局前可以切换玩法和难度，点击布局名称即可换图。暂停或结算后选「调整配置」可回到准备界面。下表列出每种组合中路障占用的格数。

| 布局 | 标准 | 困难 | 极限 |
| --- | ---: | ---: | ---: |
| 折角双墙 | 36 | 56 | 74 |
| 平行闸门 | 36 | 56 | 74 |
| 交错栏道 | 38 | 56 | 76 |

### 经典生存

吃核心得分，让蛇身占满路障以外的全部格子即可通关。三档难度的基础速度都是 **150 毫秒一格**。例如在标准「折角双墙」上，最终要占满 364 格。蛇身变长后，进窄道前先看出口，给尾巴留出移动的时间。

### 脉冲接力

在每段的步数用完前吃到核心，集齐 **12 个**即通关。核心的种类顺序固定，首段之后的位置会变化。薄荷绿的**脉冲环**是可选加分项。

![脉冲接力首段，薄荷绿的环位于直线路线上方，顶部显示剩余步数，环上方显示穿环分值](docs/images/pulse-relay.png)

标准难度第一段有 **17 步**。从开局位置算起，多走两格就能多拿 3 分。

| 走法 | 路线 | 步数 | 得分 |
| --- | --- | ---: | ---: |
| 直取核心 | 向右 5 格 | 5 | 1 |
| 先穿环再吃核心 | 向右 3 格 → 向上 1 格 → 向右 2 格 → 向下 1 格 | 7 | 4 |

**每段可用步数 = 可行路线的长度 + 额外步数**。游戏计算路线时会避开路障，并考虑蛇尾何时腾出格子。进入下一阶段后，蛇会提速，绕路的余量也随之减少。

| 阶段 | 核心顺序 | 基础用时 / 格 | 额外步数（标准 / 困难 / 极限） |
| --- | --- | ---: | ---: |
| 第 1–4 个 | 普通 → 护盾 → 普通 → 量子 | 170 毫秒 | 12 / 10 / 8 |
| 第 5–8 个 | 普通 → 减速 → 普通 → 量子 | 150 毫秒 | 10 / 8 / 6 |
| 第 9–12 个 | 缩短 → 普通 → 护盾 → 量子 | 130 毫秒 | 8 / 6 / 4 |

- **连续穿环**时，前三环依次加 3、6、9 分，此后每环加 9 分。穿环不增加蛇长，也不补充步数。跳过已有的环会中断连击。没有合适的绕路路线时，该段不生成环，连击保留。
- **最后一步吃到核心也算成功**。下一段会重新计算步数，并多留 0.3 秒观察目标。剩余步数降到 5 步及以下时，计数会变红。步数耗尽仍未吃到核心，或无法生成下一个可达的核心，本局结束。
- **护盾**可抵挡一次碰撞。触发时原地停留 0.5 秒供你转向，不扣这一步。护盾无法抵消步数耗尽。

### 最后一拐

结算时可以打开「碰撞复盘」或「路线复盘」，拖动时间轴回看最近 32 个棋盘状态。在任一位置按方向键或点方向按钮，从选中的一格重新试走一步。试走不会改变原局、成绩或成就。「轨迹热力图」覆盖整局，格子越亮，蛇头经过的次数越多。

![在最后一拐中回看撞击位置并重新选择方向](docs/images/last-turn.png)

战斗评级从 C 起算。经典生存达到 10、25、50 分，或脉冲接力收集 4、7、10 个核心，依次获得 B、A、S。通关获得 SS。

### 纪录与成就

浏览器会在 `localStorage` 保存玩法、地图、涂装、设置和 14 项成就的进度。经典生存的所有地图与难度共用最高分，大厅和分数成就也使用这个分数。脉冲接力按难度分别保存最高分，同难度的三张图共用纪录。

## 操作与视角

| 操作 | 默认方式 |
| --- | --- |
| 转向 | 方向键、`WASD` 或在棋盘上滑动。设置中可以自定义键位 |
| 单机开始、暂停、继续、再来一局 | `Space` |
| 单机打开设置或关闭当前面板 | `Esc` |
| 联机暂停、继续 | `Space`，开局和重开使用房间按钮 |
| 切换等轴、俯视和透视跟随 | 右上角相机菜单，默认键位下也可按 `1`、`2`、`3` |
| 收起或展开雷达 | 点击雷达或雷达图标。单机俯视图配合舒适模式显示完整棋盘时，雷达自动隐藏 |
| 调整透视跟随镜头 | 鼠标拖动环绕，滚轮缩放 |

单机可以提前输入两次连续转弯，蛇会逐格执行，直接掉头的输入会被忽略。切换标签页、窗口失焦、查看设置或成就时，单机自动暂停，回来后需手动继续。

| 近距离预警 | 多人对战 |
| --- | --- |
| ![前方一格的装甲路障与右侧雷达同时变红](docs/images/arena-obstacles.png) | ![两条不同队色的机甲蛇在对称路障之间移动](docs/images/multiplayer-battle.png) |

- **看全场**时用「俯视图」搭配「舒适模式」。想看清蛇头附近的通道，可以选「等轴视角」或「透视跟随」，再切到「紧跟模式」。单机核心离开画面时，屏幕边缘的箭头会指向它。
- **认路障**时看装甲顶部的紫粉色 X 和侧面的青色灯窗。灯光沿墙依次亮起，低视角下装甲会压低，碰撞范围仍是每块一格。前方三格内最近的路障会在场地和战术雷达上同步变红。单机还会提示边界和自身蛇身。
- **换涂装**可在大厅用左右箭头直接切换熔岩白、极光黑和星云紫。进入「机甲工坊」可先预览细节，再点「装备涂装」保存。涂装用于单机，联机颜色由服务器分配。

## 多人对战

1. 所有玩家打开[多人模式](http://localhost:5173/multiplayer)，填写相同的「房间 ID」、各自不同的「玩家 ID」和非空昵称，点击「接入全息战场」。首位玩家加入时会自动建房。
2. 至少 2 人到齐后，点击「开始对局」。服务器同步倒数 3 秒，期间可提前输入转向，倒数结束后蛇才会移动。默认上限为 4 人。对局开始后，包括暂停期间，新玩家都不能中途加入。
3. 躲开边界、路障和所有蛇身。两蛇迎头撞上同一格或互换头部位置时，双方都会受到致命碰撞，护盾可抵挡一次。**最后存活的玩家获胜**，无人存活则平局。
4. 蛇头处的光环标记当前视角跟随的玩家。点击存活人数可收起排行榜。被淘汰后可以点击左下角切换观战玩家。
5. 结算后点击「再来一局」，房间会轮换布局并回到等待状态。待玩家就绪，再点击「开始对局」。

默认棋盘为 **20 × 15**，三套对称布局各有 **28 格**路障。Go 服务端默认每 150 毫秒推进一次对局，统一判定碰撞、刷新核心并广播状态。前端按服务器给出的时间间隔插值显示移动。

## 能量核心

经典生存和多人对战按权重随机刷新核心，联机用房间内最长的存活蛇判断解锁条件。脉冲接力遵循[固定顺序](#脉冲接力)。除缩短核心外，每次进食都会增长一节。

| 名称 | 类型 | 单机得分 | 联机得分 | 随机刷新所需蛇长 | 效果 |
| --- | --- | ---: | ---: | ---: | --- |
| 等离子核心 | `NORMAL` | 1 | 10 | 无限制 | 普通核心 |
| 量子超晶 | `SPECIAL` | 5 | 50 | 无限制 | 高分核心 |
| 低温减速核 | `SLOW` | 2 | 20 | 4 | 单机接下来 25 步每格多用 100 毫秒，联机减速计时 30 轮，每两轮移动一次 |
| 宙斯盾矩阵 | `SHIELD` | 3 | 30 | 5 | 有效期内抵挡一次致命碰撞，单机持续 30 步，联机持续 40 轮 |
| 奇点坍缩核 | `SHRINK` | 2 | 20 | 6 | 缩短约三分之一，至少保留 3 节。单机先增长一节，再最多削减 3 节 |

## 部署与配置

### Docker Compose

在仓库根目录执行以下命令，同时启动前端和后端。

```bash
docker compose up -d --build
```

打开[游戏大厅](http://localhost/)，或直接检查[后端健康状态](http://localhost:8081/health)。Nginx 托管前端并把 `/api` 与 `/ws` 转发到 `backend:8081`。在仓库根目录执行 `docker compose down` 停止服务。

[Compose 配置](docker-compose.yml)中的 `FRONTEND_PORT` 和 `BACKEND_PORT` 分别控制宿主机端口，默认为 `80` 和 `8081`。后端容器内端口固定为 `8081`。如需传入下表中除 `SERVER_PORT`、`ALLOWED_ORIGINS` 以外的后端参数，请把它们加入 `services.backend.environment`。

### 用 Go 托管前端

在 `frontend` 目录完成 `npm ci` 和 `npm run build`，再从 `backend` 目录启动 `go run ./cmd/server`。Go 启动时检测到 `../frontend/dist/index.html` 就会托管页面和静态资源，此时可直接访问 [localhost:8081](http://localhost:8081/)。没有构建产物时，前端仍需单独启动。

### 联机配置

前端默认连接同源 `/ws`，根据页面协议选择 `ws` 或 `wss`。如需连接独立服务，在 `frontend/.env.local` 中设置 `VITE_WS_URL`，例如 `VITE_WS_URL=wss://game.example.com/ws`。修改后重启 Vite，生产环境需重新构建前端。

以下是 [Go 服务读取的环境变量](backend/internal/config/config.go)。棋盘大小、人数和移动间隔只影响联机对局。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `SERVER_PORT` | `8081` | Go 服务监听端口 |
| `GAME_UPDATE_INTERVAL` | `150` | 每轮更新间隔，单位为毫秒 |
| `MAP_WIDTH` / `MAP_HEIGHT` | `20` / `15` | 棋盘宽度与高度，单位为格 |
| `MAX_PLAYERS_PER_ROOM` | `4` | 每房间人数上限，等待界面从服务器读取 |
| `MAX_ROOMS` | `500` | 房间总数上限 |
| `MAX_CONNECTIONS` | `1000` | 总连接数上限 |
| `MAX_CONNS_PER_IP` | `20` | 单个 IP 的连接数上限 |
| `ALLOWED_ORIGINS` | 见下方 | 允许建立 WebSocket 连接的页面来源，逗号分隔 |
| `ALLOW_EMPTY_ORIGIN` | `true` | 是否允许没有 `Origin` 头的连接 |
| `TRUSTED_PROXIES` | 空 | Gin 信任的反向代理地址，逗号分隔 |

`ALLOWED_ORIGINS` 的默认值包含以下四个本地来源。

```dotenv
ALLOWED_ORIGINS=http://localhost,http://localhost:80,http://localhost:5173,http://localhost:8081
```

**局域网联机**时，在 `frontend` 目录执行 `npm run dev -- --host 0.0.0.0`。假设电脑的局域网 IP 为 `192.168.1.20`，将后端的 `ALLOWED_ORIGINS` 设为 `http://localhost:5173,http://192.168.1.20:5173` 并重启后端。其他设备访问 `http://192.168.1.20:5173/multiplayer`。换 IP 或端口时要同时更新页面地址和允许来源，来源中不带路径。

## 接口与协议

### HTTP

| 请求 | 说明 |
| --- | --- |
| `GET /health` | 返回 `{"status":"ok"}` |
| `GET /api/rooms` | `rooms` 数组只包含房间摘要，不含玩家列表 |
| `POST /api/rooms` | 提交 `{"name":"Neon"}`，成功时返回 HTTP 201，`room` 字段包含房间快照 |

通过 HTTP 创建房间时，房间名不能为空，最长 32 个字符。请求体上限为 4 KiB，每个 IP 每分钟最多提交 20 次。游戏客户端可以直接通过 WebSocket 加入或创建房间。

### WebSocket

```text
ws://localhost:8081/ws?room_id=neon&player_id=p1&player_name=Nova
```

`room_id` 与 `player_id` 各限 64 个字符，`player_name` 限 32 个字符。前端会自动附加可选的 `session_token`（最多 128 字节），同一次连接的自动重试会复用它。已成功入房的连接异常断开后，前端最多尝试重连 5 次。

每条消息是一个 JSON 对象。例如，向上转弯发送 `{"type":"MOVE","data":"UP"}`，游戏客户端发送 `{"type":"START_GAME","data":"COUNTDOWN"}` 以启用倒计时。旧客户端仍可发送 `{"type":"START_GAME"}` 直接开始。

| 方向 | `type` | `data` 或行为 |
| --- | --- | --- |
| 客户端 → 服务端 | `MOVE` | `UP`、`DOWN`、`LEFT` 或 `RIGHT` |
| 客户端 → 服务端 | `START_GAME`、`PAUSE`、`RESUME`、`RESTART_GAME` | 开始、暂停、继续、重置到等待状态 |
| 客户端 → 服务端 | `PING`、`LEAVE` | 心跳探测、离开房间 |
| 服务端 → 客户端 | `GAME_STATE` | 房间、玩家、核心、路障、地图大小和更新间隔 |
| 服务端 → 客户端 | `PONG`、`ERROR` | `"pong"` 或错误原因 |

`GAME_STATE.data` 的 `max_players` 为房间人数上限，`countdown_ms` 表示剩余倒计时毫秒数，倒计时结束后省略。`obstacles` 为路障坐标列表，`tick_interval` 为毫秒数，玩家撞上路障时可带有 `obstacle_hit` 坐标。单条入站消息上限为 4 KiB，每个连接每秒最多 25 条消息，其中 `MOVE` 最多 10 条。开始、暂停、继续和重置共用 1 秒冷却时间。

## 开发与测试

前端使用 React 18、TypeScript、Vite、Zustand、Tailwind CSS 和 Three.js（React Three Fiber / Drei）。三个视角共用一个 WebGL 画布，战术雷达使用 SVG。后端使用 Go、Gin 与 Gorilla WebSocket。

### 源码导航

| 功能 | 源码入口 |
| --- | --- |
| 大厅、路由、单机界面 | [App.tsx](frontend/src/App.tsx) · [SinglePlayerGame.tsx](frontend/src/components/SinglePlayerGame.tsx) |
| 移动与碰撞、接力寻路、地图布局 | [singlePlayer.ts](frontend/src/utils/singlePlayer.ts) · [relay.ts](frontend/src/utils/relay.ts) · [obstacles.ts](frontend/src/utils/obstacles.ts) |
| 路障造型、灯光和预警 | [barrierGeometry.ts](frontend/src/components/Game/barrierGeometry.ts) · [ArenaBarriers.tsx](frontend/src/components/Game/ArenaBarriers.tsx) · [barriers.ts](frontend/src/utils/barriers.ts) |
| 场景标记、复盘与联机界面 | [WorldLabels.tsx](frontend/src/components/Game/WorldLabels.tsx) · [SoloDebrief.tsx](frontend/src/components/Game/SoloDebrief.tsx) · [GameUI.tsx](frontend/src/components/Game/GameUI.tsx) |
| 雷达、脉冲环和屏外指引 | [TacticalRadar.tsx](frontend/src/components/Game/TacticalRadar.tsx) · [PulseRing.tsx](frontend/src/components/Game/PulseRing.tsx) · [CoreBearing.tsx](frontend/src/components/Game/CoreBearing.tsx) |
| 机甲蛇、相机和声音 | [Viper.tsx](frontend/src/components/Game/Viper.tsx) · [CameraController.tsx](frontend/src/components/Game/CameraController.tsx) · [soundManager.ts](frontend/src/services/soundManager.ts) |
| 联机客户端、服务入口与消息处理 | [api.ts](frontend/src/services/api.ts) · [main.go](backend/cmd/server/main.go) · [http_websocket.go](backend/internal/handlers/http_websocket.go) |
| 房间模拟、联机地图与蛇身状态 | [game.go](backend/internal/services/game.go) · [arena.go](backend/internal/models/arena.go) · [snake.go](backend/internal/models/snake.go) |

路障由四片切角装甲围出下沉的 X 形灯槽，侧面带护柱和散热格栅。整场装甲通过 `InstancedMesh` 批量绘制，地面光晕单独绘制。设备帧率较低时可在设置里切换到低画质，关闭场外建筑、地面光晕、残影和粒子。

### 前端检查

在 `frontend` 目录安装依赖后执行。`npm run build` 包含 TypeScript 检查和生产构建。

```bash
npm run lint
npm test
npm run build
```

[单元测试](frontend/src/test)覆盖接力寻路、步数边界、连击、转向队列、路障几何与预警等。[浏览器测试](frontend/e2e/app.spec.ts)会重新构建前端，并自动启动预览服务。首次运行前需安装 Chromium。

```bash
npx playwright install chromium
npm run test:e2e
```

已安装 Chrome 时，也可跳过 Chromium 安装，在 PowerShell 中执行 `$env:PLAYWRIGHT_CHANNEL='chrome'` 后运行 `npm run test:e2e`。

### 后端检查

在 `backend` 目录运行。`go test ./...` 包含 [HTTP 与 WebSocket 端到端测试](backend/e2e)。

```bash
go vet ./...
go test ./...
```

有 cgo 和兼容的 C 编译器时可运行竞态检测。第二条命令用于测量游戏循环和广播的耗时及内存分配。

```bash
go test -race ./...
go test -run '^$' -bench . -benchmem ./internal/services ./internal/handlers
```

[GitHub Actions](.github/workflows/ci-cd.yml) 在分支推送和 Pull Request 时运行前后端检查。分支推送通过检查后，工作流还会将镜像推送到 GHCR，并在自托管运行器上部署。

## 贡献与许可

欢迎提交 Issue 或 Pull Request。反馈对局问题时，请附上玩法、难度、布局和复现步骤。涉及画面时，请一并注明浏览器、画质和相机视角。

MIT License
