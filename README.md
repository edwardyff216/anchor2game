# anchor2game

> **单张视觉锚点图 → 真正的 1:1 原生 WebGL2 & Godot 4 像素游戏**  
> Turn a single locked pixel-art anchor image into a live, dynamically lit Metroidvania game — zero-dependency WebGL2 prototype + byte-identical Godot 4.3–4.7 port, reusable AI agent workflow, and Python asset compiler (*NEON AQUEDUCT*).

灵感启发自 Shikhar ([`@xikhar`](https://x.com/xikhar/status/2127886539103609325)) 的 *Emberwick*（[原版 Prompt Gist](https://gist.github.com/xikhar/4ebdb9a8e5d01f2ada942dedaefcf525)），并在此基础上通过多轮实机验证、视觉 Critic 挑刺、工程重构与 Godot 4.3–4.7 1:1 移植沉淀为可直接复用的 7 阶段实战工作流。

| 锁定视觉锚点 (`refs/locked/anchor_locked.jpg`) | 实机原生 WebGL2 运行画面 (`60 FPS · 7 DC`) |
| :---: | :---: |
| ![视觉锚点](refs/locked/anchor_locked.jpg) | ![实机截图](docs/preview.png) |

---

## 核心亮点

- **零外部依赖**：纯原生 HTML5 + ES Modules + WebGL2（`#version 300 es`）+ Web Audio API，**无游戏引擎、无外部 JS 库、运行时零 `<img>` 外链**。
- **真正 1:1 资产编译（而非粗略矩形拼凑）**：通过零依赖 Python 编译器 [`tools/compile_scene.py`](tools/compile_scene.py)（macOS `sips` + Python stdlib）将锚点图拆解并 Gzip 内嵌为纯 JS 像素缓冲：
  - 去人无缝补全世界层（角色走开后**零残影**）
  - 3×3 Sobel 逐像素 2D 表面法线贴图（驱动实时方向性光照）
  - 自发光霓虹与运河/水洼反射掩码
  - 前景管道与悬垂电缆遮挡层
  - 闭合暗边感知 Flood-Fill 抠取的 `32×54` 1:1 主角贴图
- **独立游戏级实时像素渲染**：`480×270` 离屏 MRT + `GL_NEAREST` 无损放大、**1px 方向性环境边缘光（Rim Lighting）**、运河与地面水洼实时动态倒影、4×4 Bayer 有序像素抖动、整数像素微震与原生像素风 HUD。
- **防撕裂层级骨骼 + 实体三阶段战斗**：3~6px 纵向重叠切片 + `hip → neck / shoulder` 父子枢轴旋转绑定；含前景机械臂、微弯渐细等离子武士刀、10 帧渐隐 Bayer 刀光丝带、6 节点 Verlet 飘动围巾、保留按键缓冲的顿帧（Hit-stop），以及可击毁重生的 `UNIT-R4` 巡逻侦察无人机。

---

## 快速试玩

### 方式 1：浏览器原生 WebGL2 版（零依赖）
```bash
python3 -m http.server 8765 --directory src
```

浏览器打开：
- 标准模式（含开场区域标题、左上角原生像素 HUD 与单行提示栏）：`http://localhost:8765/`
- 纯净无 UI 模式：`http://localhost:8765/?clean=1`

### 方式 2：Godot 4 原生 1:1 复刻版（`godot/`）
1. 使用 **Godot 4.3–4.7** 打开/导入 [`godot/project.godot`](godot/project.godot)（完整架构映射见 [`godot/README.md`](godot/README.md)）。
2. 按 **`F5`** 直接运行（`F11` 全屏）。若更换了锚点图，运行 `python3 tools/compile_scene.py && python3 tools/export_godot_assets.py` 即可同步导出无损 PNG 资产。

### 操作按键

| 按键 | 功能 |
| :--- | :--- |
| `A` / `D` 或 `←` / `→` | 跑动 / 急转身急停（`skid`） |
| `Space`（或 `K`） | 跳跃 / 空中 **360° 团身二段跳** / 贴墙蹬墙跳 |
| `S` / `↓` | 蹲伏（碰撞箱同步矮化） |
| `S + Shift`（或蹲伏 `Space`） | 赛博滑铲（`slide`） |
| `W` / `S` | 靠近铁梯上下攀爬 |
| `Shift` | 赛博冲刺（带像素抖动残影） |
| `J`（连按 ×3） | **三段实体武士刀连斩**（青色横斩 → 品红反手上挑 → 过顶重劈） |
| 空中 `S + J` | 垂直下劈并插刀入地（水平冲击波） |
| `E` | 爬上二层 CRT 数据终端触发全息骇入与充能 |
| `M` / `H` | 静音开关 / 显隐 HUD 与提示栏 |

---

## 完整工作流与文档导航

如果你想把这套方法直接复用到自己的新游戏题材，请从 [`docs/WORKFLOW.md`](docs/WORKFLOW.md) 开始阅读：

- **[`docs/WORKFLOW.md`](docs/WORKFLOW.md)** — **完整 7 阶段可复用工作流手册**（含 WebGL2 + Godot 4/4.7 1:1 复刻 Mermaid 流程图、12 条真实避坑清单、5 套可直接复制的 Prompt 模板与多房间扩展路线）
- [`docs/STATUS.md`](docs/STATUS.md) — 全局状态追踪文件（防上下文失忆核心）
- [`docs/REVIEWS.md`](docs/REVIEWS.md) — Round 1 → Round 1.8 每轮 Specialist Critic 实机挑刺与修复复验记录
- [`docs/RESEARCH.md`](docs/RESEARCH.md) — Metroidvania 手感参数与 WebGL2 MRT 像素管线调研
- [`docs/DESIGN.md`](docs/DESIGN.md) — 色板、关卡布局与程序化角色设定
- [`docs/ENGINE_SPEC.md`](docs/ENGINE_SPEC.md) — 引擎模块架构与 `window.__GAME_DEBUG__` 说明

---

## 重新编译资产（macOS）

替换 `refs/locked/anchor_locked.jpg` 并按需调整 `tools/compile_scene.py` 中的坐标参数后运行：

```bash
python3 tools/compile_scene.py
```

脚本会重新生成 `src/game/compiled_assets.js` 以及 `/tmp/debug_bg_clean.bmp`、`/tmp/debug_char.bmp` 调试预览图供人工验收。
