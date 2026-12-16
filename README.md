<div align="center">

# NEON SNAKE 3D · 赛博机甲贪吃蛇 🐍✨

**经典玩法，全新维度。基于 React + Three.js + Go WebSocket 打造的 3D 赛博机甲贪吃蛇与多人实时竞技场。**

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-18.2-61DAFB?logo=react)](https://reactjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.160-000000?logo=three.js)](https://threejs.org/)
[![Go](https://img.shields.io/badge/Go-1.21-00ADD8?logo=go)](https://golang.org/)

<br />

<img src="docs/images/lobby-lava.png" alt="NEON SNAKE 3D 游戏大厅 — 熔岩白机甲蛇展厅" width="100%" />

*3D 机甲展厅大厅：程序化机甲蝰蛇随呼吸轻微律动，支持实时切换熔岩白、极光黑与星云紫三款涂装*

</div>

---

## 🖼️ 游戏实机预览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/lobby-aurora.png" alt="游戏大厅 — 极光黑涂装" width="100%" />
      <br />
      <strong>🎨 多涂装 3D 展厅（极光黑）</strong><br />
      <sub>大厅支持实时切换熔岩白 / 极光黑 / 星云紫，光影与主色调联动更新</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/arena-obstacles.png" alt="单机模式，前方一格的装甲路障与雷达同步亮起红色预警" width="100%" />
      <br />
      <strong>🏙️ 赛博全息竞技场 · 等轴视角</strong><br />
      <sub>黄黑装甲路障、霓虹甲板与都市天际线，战术雷达同步标出障碍和食物</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/arena-perspective.png" alt="单机模式 — 透视跟随视角与困难装甲路障" width="100%" />
      <br />
      <strong>🎥 透视跟随 · 困难障碍近景突袭</strong><br />
      <sub>贴地低角度追逐镜头，在 56 格黄黑装甲路障间穿梭直奔能量核心</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/multiplayer-battle.png" alt="多人实时联机对战 — 28 格对称路障竞技场" width="100%" />
      <br />
      <strong>⚔️ 多人 WebSocket 实时对战</strong><br />
      <sub>最多 4 人同场竞技，服务端统一下发 28 格对称路障并按局轮换，排行榜与雷达实时同步</sub>
    </td>
  </tr>
</table>

---

## 🎯 项目特色

在大厅可以 360° 氛围预览程序化机甲蛇，并为单机模式自由选择 **熔岩白**、**极光黑** 或 **星云紫** 涂装（自动持久化至 `localStorage`）；联机对局则沿用服务器分配的队色。

- **程序化机甲建模**：大厅展厅（`Showroom`）与对局竞技场共用头甲、LED 眼部灯带、可动下颌、獠牙、蛇信与分层鳞片（`Viper` / `viperGeometry`）。对局采用轻量实例化批量绘制，兼顾精致质感与流畅帧率。
- **战术装甲路障与近距预警**：单机支持 **折角双墙 / 平行闸门 / 交错栏道** 3 套对称布局与 **标准 / 困难 / 极限** 3 档障碍密度，联机由服务端统一下发 3 套 28 格对称路障并每局轮换；前方 3 格内出现路障时，3D 路障、底部提示条与战术雷达同步亮起红色预警。
- **60 FPS 连续平滑移动**：转弯沿格点路径连续插值并按局部切线顺滑偏航，支持双步转向队列防吞键；联机动画自动跟随服务端的 `tick_interval`。
- **三种视角 + 战术雷达**：**等轴视角**、**俯视图** 与 **透视跟随** 共用同一个 WebGL 画布，支持桌面端鼠标环绕/滚轮缩放，配合右侧零 WebGL 开销的 SVG **战术雷达** 实时同步蛇头、蛇身、障碍分布与能量核心坐标。
- **两种相机模式**：「舒适模式」视野开阔便于全局规划，「紧跟模式」视角紧凑沉浸感拉满。
- **多人实时对战**：基于 Go + Gorilla WebSocket 的房间制同场竞技，状态由后端权威 tick 推进（内置防双键逆行自杀、防头对头穿模、防食物饥荒与空闲房间自动回收）。
- **5 种能量核心道具**：等离子核心 / 量子超晶 / 低温减速核 / 宙斯盾矩阵 / 奇点坍缩核，按蛇身长度加权刷新，兼具得分与战术博弈。
- **护盾免死机制**：拾取宙斯盾矩阵可抵消一次致命碰撞（撞路障、撞墙、自撞、与对手相撞均生效，抵消后原地停一拍以便及时转向）。
- **复古 8-bit 音效与动态 BGM**：进食、转向、开局与结束均有 8-bit 音效反馈，对局中自动演奏 Web Audio API 实时合成的背景旋律。
- **全端操控与成就系统**：支持方向键 / `WASD` / 自定义键位与触屏滑动转向；单机模式内置 14 项成就及历史最高分统计。
- **可配置与安全加固**：地图尺寸、tick 间隔、人数上限与允许 Origin 均可环境变量配置；后端具备 CSWSH Origin 校验、消息速率限制、类型化广播载荷优化与优雅关闭。

---

## 🎮 游戏玩法

### 单机模式 🧍

一条机甲蝰蛇，一座全息天空竞技场，向极限长度与全场通关发起挑战。

开局前或本局结束后，可以选择 **标准、困难、极限** 三档难度，点击布局名称在 **折角双墙、平行闸门、交错栏道** 之间切换。难度改变障碍密度，基础移速不变。切换到「俯视图」和「舒适模式」可以预览全场。浏览器会记住选择，直接重开会保留当前布局。

**操作方式：**
- `↑` `↓` `←` `→` 或 `W` `A` `S` `D` — 改变蛇的移动方向（支持连续快速双拐输入队列，可在设置中切换/自定义键位）
- `空格键` — 启动游戏、暂停或恢复作战
- `Esc` — 打开/关闭设置、成就或指南面板
- **触屏设备** — 在 3D 棋盘区域直接滑动即可转向

**游戏规则：**
- 默认以 **6 节** 蛇身开局，吃到普通食物（等离子核心）得 **1 分** 并增长蛇身。占满障碍之外的全部格子即可达成 **全场通关**
- 吃到特殊食物（量子超晶，旋转发光的金色八面体）得 **5 分**
- 黄黑装甲路障占据固定格子。前方三格内的最近路障会在场地和雷达上变红，转向即可解除预警
- 撞到路障、边界或自己则本局结束。护盾可抵消一次碰撞，蛇会在原地停一拍，须及时转向
- 自动记录当前分数、历史最高分并解锁对应成就

### 多人模式 👥

与好友接入同一个全息房间，展开实时同屏生存与积分对决。

**玩法亮点：**
- 所有玩家共享同一个房间与地图，蛇按服务端 tick 自动持续前进，玩家只需精准控向
- 房间状态由 Go 后端权威驱动并定时广播，确保联机公平性
- 每间房由服务器统一设置对称路障。默认 20 × 15 棋盘共有三套布局，每套占 28 格，预留出生通道。重开时轮换布局，食物避开路障
- 支持最多 4 人同场（可通过 `MAX_PLAYERS_PER_ROOM` 调整）
- 头对头正面相撞或对头交换穿模均判**双双淘汰**；撞击他人蛇身同样淘汰（护盾可抵消一次）
- 对局结束后可一键「再来一局」快速重开

**怎么开始：**
1. 确保 Go 后端服务已启动（默认 `http://localhost:8081`）
2. 多个浏览器窗口分别进入「多人模式」
3. 输入相同的 `房间 ID`
4. 为每位玩家填写不同的 `玩家 ID` 和 `玩家昵称`，点击「接入全息战场」
5. 房间内至少有 **2 名玩家** 后点击「开始对局」即可开战

### 5 种能量核心道具 ⚡

| 能量核心 | 类型 | 效果 | 解锁条件（蛇长 ≥） |
|------|------|------|---------------------|
| 等离子核心 | `NORMAL` | +10 分（单机 +1），蛇身 +1 | — |
| 量子超晶 | `SPECIAL` | +50 分（单机 +5），蛇身 +1 | — |
| 低温减速核 | `SLOW` | +20 分（单机 +2），自身减速（联机隔 tick 移动）持续一段时间 | 4 |
| 宙斯盾矩阵 | `SHIELD` | +30 分（单机 +3），获得一次性致命碰撞免疫 | 5 |
| 奇点坍缩核 | `SHRINK` | +20 分（单机 +2），永久缩短蛇身（保底 3 节，不反弹） | 6 |

刷新采用加权随机算法，高级能量核心仅在蛇身达到对应长度后解锁；前后端共用同一套刷新规则，且不会生成在已占用格点上。

---

## 🎨 游戏视觉亮点

### 机甲蛇与全息竞技场

- **程序化机甲蝰蛇**：大厅沿三维 Catmull-Rom 样条曲线排布鳞片，蛇头伴随呼吸与鼠标视差自然律动；对局时沿格点路径连续采样，每节陶瓷装甲沿局部切线转向，进食触发下颌咬合动画，护盾与减速分别呈现金色能量护罩与低温蓝色光环。
- **高性能实例化渲染**：每条蛇的装甲鳞片、发光能量关节与接触阴影各自仅使用一次 `InstancedMesh` 批量绘制；场外 240 座赛博摩天楼同样共用一次实例化绘制并附带程序化点亮窗灯。
- **程序化装甲路障与动态预警着色器**：`ArenaBarriers` 结合 `barrierGeometry` 一次实例化绘制所有黄黑斜纹装甲块、侧散热栅、角灯与地面投影光晕；低视角下着色器自动压低路障高度避免遮挡后排通道；前方 3 格内最近障碍或发生撞击的障碍格会实时脉冲变红并与雷达联动。
- **GLSL 全息甲板**：自定义片元着色器清晰区分普通网格、每 5 格的分区主线与边缘警示灯带，提升空间距离判断。
- **三档画质自适应**：
  - **低画质**：关闭场外建筑、路障地面光晕、残影与粒子特效，优先极致流畅
  - **中画质**：保留赛博都市天际线与霓虹残影
  - **高画质**：完整开启粒子特效开关，设备像素比（DPR）上限控制在 `1.65`

---

## 📊 相机视角与模式详解

### 视角类型

| 视角 | 特点 |
|------|------|
| **01 等轴视角** | 经典立体斜角，兼顾全局视野与 3D 机甲细节 |
| **02 俯视图** | 舒适模式一览完整棋盘，紧跟模式聚焦蛇头周边区域 |
| **03 透视跟随** | 贴地低角度追逐视角，桌面端支持鼠标拖动环绕与滚轮缩放 |

### 相机模式

| 模式 | 特点 |
|------|------|
| **舒适模式** | 视野开阔，便于提前规划走位路线 |
| **紧跟模式** | 镜头更贴近蛇头，沉浸感与速度感更强 |

---

## 🗂️ 项目结构

```text
snake-game/
├── backend/                          # Go 后端服务
│   ├── cmd/server/
│   │   └── main.go                   # 服务入口、静态托管与优雅关闭
│   ├── e2e/
│   │   └── backend_e2e_test.go       # HTTP + WebSocket 端到端集成测试
│   ├── internal/
│   │   ├── config/                   # 环境变量配置与非法值兜底
│   │   ├── handlers/                 # HTTP / WebSocket 处理器、限流与基准测试
│   │   ├── models/                   # 蛇、房间、食物、对称障碍布局（arena.go）与刷新算法
│   │   └── services/                 # 游戏主循环、障碍/碰撞裁决、房间管理与基准测试
│   ├── go.mod                        # Go 依赖管理
│   └── Dockerfile                    # 后端镜像构建
│
├── frontend/                         # React + Three.js 前端应用
│   ├── e2e/
│   │   └── app.spec.ts               # Playwright 端到端测试
│   ├── public/sounds/                # 8-bit 复古音效文件（wav）
│   ├── src/
│   │   ├── components/
│   │   │   ├── Common/               # Arcade UI 控件、设置/成就/指南面板等
│   │   │   ├── Game/
│   │   │   │   ├── ArenaBarriers.tsx         # 实例化装甲路障与 3 格红光预警着色器
│   │   │   │   ├── barrierGeometry.ts        # 参数化倒角装甲路障几何体
│   │   │   │   ├── CameraController.tsx      # 三视角与双模式智能相机
│   │   │   │   ├── CameraModeSelector.tsx    # 舒适/紧跟模式切换
│   │   │   │   ├── CyberArenaEnvironment.tsx # 240 座实例化城市与程序化窗灯
│   │   │   │   ├── DynamicLighting.tsx       # 三点光照与程序化环境反射
│   │   │   │   ├── GameUI.tsx                # 多人实时对战界面
│   │   │   │   ├── MultiViewBoard.tsx        # 视角切换与触屏滑动控制
│   │   │   │   ├── ParticleEffect.tsx        # 进食火花与全息冲击波环
│   │   │   │   ├── Showroom.tsx              # 大厅 3D 机甲展厅
│   │   │   │   ├── SnakeTrail.tsx            # 固定对象池霓虹残影
│   │   │   │   ├── TacticalRadar.tsx         # 零 WebGL 开销 2D SVG 战术雷达
│   │   │   │   ├── ThreeJSFloor.tsx          # GLSL 全息赛博甲板与力场边墙
│   │   │   │   ├── ThreeJSFood.tsx           # 5 种能量核心 3D 模型
│   │   │   │   ├── ThreeJSGameBoard.tsx      # 主 3D 游戏画布
│   │   │   │   ├── ThreeJSSnake.tsx          # 蛇身插值、残影与状态特效
│   │   │   │   ├── Viper.tsx                 # 机甲蛇头动画与实例化鳞片
│   │   │   │   └── viperGeometry.ts          # 参数化装甲与截面几何生成
│   │   │   ├── ErrorBoundary.tsx             # 错误边界保护
│   │   │   └── SinglePlayerGame.tsx          # 单机模式主界面
│   │   ├── hooks/                    # 键盘输入等自定义 Hooks
│   │   ├── services/                 # HTTP / WebSocket 客户端与音效管理
│   │   ├── store/                    # Zustand 游戏状态与设置/成就 Store
│   │   ├── test/                     # Vitest 单元测试套件
│   │   ├── types/                    # TypeScript 类型定义
│   │   ├── utils/                    # 涂装（livery）、障碍布局（obstacles/barriers）、单机引擎与方向工具
│   │   ├── arcade.css                # 大厅与街机风格样式
│   │   ├── arena.css                 # 竞技场与 HUD 布局样式
│   │   ├── App.tsx                   # 路由、大厅展厅与联机入口
│   │   └── main.tsx                  # 应用挂载入口
│   ├── package.json
│   ├── vite.config.ts
│   ├── playwright.config.ts
│   └── Dockerfile
│
├── docs/
│   ├── images/                       # README 实机效果图
│   ├── 3d-effect-enhancement.md      # 3D 效果演进说明
│   ├── food-system-enhancement.md    # 食物系统设计文档
│   └── ui-ux-improvements.md         # UI/UX 优化记录
├── docker-compose.yml                # Docker Compose 一键编排
├── README.md                         # 项目说明（本文档）
├── STARTUP_GUIDE.md                  # 详细启动指南
└── TEST_GUIDE.md                     # 测试指南
```

---

## 🛠️ 技术栈

### 后端
| 技术 | 用途 |
|------|------|
| Go 1.21 | 核心编程语言与高并发游戏循环 |
| Gin | HTTP Web 框架与静态资源托管 |
| `github.com/gorilla/websocket` | 实时双向 WebSocket 通信 |
| Docker | 容器化构建与部署 |

### 前端
| 技术 | 用途 |
|------|------|
| React 18 + TypeScript | 组件化 UI 与类型安全 |
| Vite 4 | 极速开发构建与代理 |
| Three.js + `@react-three/fiber` + `@react-three/drei` | 3D 渲染、程序化几何与着色器 |
| Tailwind CSS + 自定义赛博 CSS | 界面样式与主题变量 |
| Zustand + React Router | 状态管理、持久化与前端路由 |
| Vitest + Playwright | 单元测试与浏览器端到端测试 |

---

## 🚀 快速开始

### 方式一：本地开发（推荐）

1. **启动 Go 后端**
```bash
cd backend
go run ./cmd/server
```
默认监听 `http://localhost:8081`（健康检查：`http://localhost:8081/health`）。

2. **启动 React 前端**
```bash
cd frontend
npm install
npm run dev -- --host
```
访问 `http://localhost:5173`：
- **单机模式**：无需后端即可直接游玩
- **多人模式**：通过 Vite 自动代理 `/api` 与 `/ws` 到 `localhost:8081`，多开窗口输入相同房间 ID 即可联机

### 方式二：Docker Compose 部署

```bash
docker-compose up --build -d
```

访问地址：
- 前端入口：http://localhost
- 后端健康检查：http://localhost:8081/health

> 前端镜像采用多阶段构建（构建阶段 `npm run build`，运行阶段 Nginx 托管）；后端在检测到 `../frontend/dist` 时也会自动托管 `/assets`、`/sounds` 与 `/static`。

---

## ⚙️ 配置（环境变量）

后端所有运行参数均提供开箱即用的默认值：

| 环境变量 | 默认值 | 说明 |
|---------|--------|------|
| `SERVER_PORT` | `8081` | 后端监听端口 |
| `GAME_UPDATE_INTERVAL` | `150` | 游戏循环 tick 间隔（毫秒） |
| `MAX_PLAYERS_PER_ROOM` | `4` | 单房间最大玩家数 |
| `MAP_WIDTH` | `20` | 地图宽度（格） |
| `MAP_HEIGHT` | `15` | 地图高度（格） |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:8081,http://localhost:80` | 允许的 WebSocket Origin（逗号分隔，CSWSH 防护） |

数值型变量若设置为 0、负数或非法字符串，会自动回落默认值并打印日志，避免进程启动异常。生产环境前端可通过 `VITE_WS_URL` 自定义 WebSocket 接入地址。

---

## 📡 API 接口

### HTTP 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/rooms` | 获取当前所有房间快照 |
| POST | `/api/rooms` | 创建新房间（等待玩家经 WebSocket 加入） |
| GET | `/health` | 服务健康检查 |

### WebSocket 连接

```text
ws://localhost:8081/ws?room_id=xxx&player_id=xxx&player_name=xxx
```

### 消息协议

**客户端 → 服务端：**
```json
{ "type": "PING" }                      // 心跳探测，服务端回复 PONG
{ "type": "MOVE", "data": "UP" }        // 改变朝向（白名单校验，不触发即时全量广播）
{ "type": "START_GAME" }                // 开始对局（需至少 2 名玩家）
{ "type": "PAUSE" }                     // 暂停对局
{ "type": "RESUME" }                    // 恢复对局
{ "type": "RESTART_GAME" }              // 重新开始
{ "type": "LEAVE" }                     // 离开房间
```

**服务端 → 客户端：**
```json
{
  "type": "GAME_STATE",
  "data": {
    "id": "neon-arena",
    "room_id": "neon-arena",
    "name": "neon-arena",
    "game_state": "PLAYING",
    "players": [...],                  // 撞击障碍时附带 obstacle_hit 坐标
    "foods": [...],
    "obstacles": [{ "x": 4, "y": 1 }], // 当前房间对称路障坐标列表
    "map_size": { "x": 20, "y": 15 },
    "player_count": 2,
    "tick_interval": 150
  }
}
{ "type": "PONG", "data": "pong" }       // 心跳响应
{ "type": "ERROR", "data": "..." }       // 错误提示（如人数不足、状态切换冷却中）
```

---

## 🔊 音效系统

音效采用 8-bit 复古风格，搭配 Web Audio API 实时合成的背景音乐：

| 音效 | 文件 | 触发条件 |
|------|------|----------|
| 开始游戏 | `game_start.wav` | 点击开始对局 |
| 普通食物 | `eat_normal.wav` | 拾取等离子核心（普通食物） |
| 特殊食物 | `eat_special.wav` | 拾取量子超晶及特殊能量核心 |
| 游戏结束 | `game_over.wav` | 碰撞淘汰 / 本局结束 |

**背景音乐：**
- 使用 Web Audio API 实时合成轻快的 8-bit 循环旋律
- 对局进行中自动播放，暂停、结束或离开房间时自动停止

---

## 🔒 安全、稳定性与性能优化

后端针对多人实时对战场景做了全面加固与热路径优化：

- **WebSocket Origin 校验**：基于 `ALLOWED_ORIGINS` 白名单防止跨站 WebSocket 劫持（CSWSH）；无 Origin 头的非浏览器客户端放行。
- **消息限流与明确反馈**：`MOVE` 每秒上限 10 次；`START/RESTART/PAUSE/RESUME` 冷却 1 秒并在冷却期内返回一次性错误提示，开局不足 2 人时也会显式告知前端。
- **类型化广播载荷与写泵隔离**：热路径使用强类型 `gameStatePayload` 减少 JSON 序列化分配；每个连接由独立 `writePump` 串行写出（30s Ping / 60s 读超时），慢客户端丢帧不阻塞房间内其他玩家。
- **幂等连接清理与循环防串扰**：所有退出路径经幂等 `closeClient` 回收并按 `snake.ID` 精准控制/清理；游戏循环校验当前注册的取消句柄，彻底杜绝暂停/重开后的旧循环误推进。
- **单趟碰撞索引与规则健壮性**：使用单趟碰撞哈希表统一裁决路障、撞墙、自撞、头对头与交换穿模；缩短道具采用独立 `targetLen` 防反弹；食物刷新统一经 `SpawnFood` 处理且避开全部路障与蛇身；前端通过 `sameBarriers` 复用未变更的障碍引用避免重复上传 GPU 实例化缓冲。
- **生产托管完善**：Go 服务端同时托管 `/assets`、`/sounds` 与 `/static`，未知 `/api/*` 路径返回 `404 JSON`。

---

## 🧪 测试与基准评估

| 层级 | 工具 | 覆盖范围 |
|------|------|----------|
| 后端单元测试 | `go test` | 蛇移动、对称障碍生成与轮换、碰撞裁决、食物避障生成、护盾/减速、房间管理、连接生命周期与限流 |
| 后端竞态检测 | `go test -race` | 并发读写、广播快照与循环关闭 |
| 后端 E2E | `go test`（`backend/e2e/`） | 真实 HTTP + WebSocket 握手、PONG、双人开局、障碍下发/轮换、暂停与离场结算 |
| 后端性能基准 | `go test -bench` | 四条 40 节蛇的移动/碰撞热路径与房间广播编码入队开销 |
| 前端单元测试 | Vitest + happy-dom | 机甲与路障几何、障碍布局与预警逻辑、相机视角、单机引擎、转向队列、存储恢复、组件渲染与 WS 生命周期 |
| 前端 E2E | Playwright | 生产构建后的完整端到端 UI 流程（含布局与难度切换、障碍碰撞与重开） |

```bash
# 后端检查、测试与竞态检测
cd backend && go vet ./... && go test ./... && go test -race ./...

# 后端性能基准（热路径与广播）
cd backend && go test -run '^$' -bench . -benchmem ./internal/services ./internal/handlers

# 前端静态检查、单元测试与生产构建
cd frontend && npm run lint && npx tsc --noEmit && npm test && npm run build
```

在 `frontend` 目录执行 `npx playwright install chromium` 后，可运行 `npm run test:e2e` 验证生产构建；如已安装 Chrome，可设置 `PLAYWRIGHT_CHANNEL=chrome` 直接使用系统浏览器。

CI（[ci-cd.yml](.github/workflows/ci-cd.yml)）在每次 push/PR 时自动执行前后端检查，通过后构建并推送 Docker 镜像至 GHCR。

---

## 🤝 贡献指南

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

---

<div align="center">

**引擎已就绪——开启你的 3D 赛博机甲贪吃蛇冒险吧！** 🐍🎮✨

</div>
