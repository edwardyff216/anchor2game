# 项目状态追踪 (STATUS)

## 项目目标
Round 1.8（独立游戏级精致度打磨）：在 1:1 资产编译还原与层级防撕裂骨骼的基础上，补齐商业独立像素游戏级别的动态光影融合、战斗打击感、环境生命力、原生像素 HUD 与分层音频。

## 当前阶段
- **Godot 4 / 4.7 1:1 复刻与完整 7 阶段工作流归档已完成（待本机 Godot 4.7 实机运行目测）**
  - 原生 WebGL2 版（Round 1.8）：`60 FPS · 7 Draw Calls · 0 报错`（已通过浏览器实机验证）。
  - Godot 4 版（`godot/`，兼容 4.3–4.7）：通过 `tools/export_godot_assets.py` 字节级导出 6 张无损 PNG + `icon.png`，1:1 移植双 `SubViewport` MRT、6 个 `.gdshader`、9 个 GDScript 2.0 脚本与 `scenes/main.tscn`；已修复 Godot 4.7 `Image.create_empty()` 弃用问题（`8515813`）并同步至用户工程 `/Users/yu/youxi/test/`（保留 `4.7` / `Forward Plus` / `Jolt Physics` / `d3d12` 配置）。所有 PNG CRC、Shader Uniform、节点路径与语法静态检查 `0` 报错（注：当前环境未检测到 `godot` 可执行程序，尚未执行 Godot 运行时截屏）。

## 关键打磨项与模块清单
| 路径 | 状态 | 说明 |
| :--- | :--- | :--- |
| `tools/export_godot_assets.py` | 已完成 | 纯 Python 标准库将 `compiled_assets.js` 字节级导出为 6 张无损 PNG（`godot/assets/*.png`）+ `godot/icon.png` |
| `godot/` | 已完成 | 完整 Godot 4.3–4.7 1:1 复刻工程（`project.godot`、`scenes/main.tscn`、6 个 `.gdshader`、9 个 `.gd`、`godot/README.md`） |
| `docs/WORKFLOW.md` | 已更新 | 完整可复用 7 阶段工作流手册（含 Phase 7 Godot 4 / 4.7 1:1 复刻）、12 条实战避坑清单与 5 套 Prompt 模板 |
| `src/engine/shaders.js` | 已升级 | 修复 `uSceneMeta` Y 轴采样倒置（精准对齐运河与地面水洼动态倒影）；新增 1px 方向性环境边缘光、4×4 Bayer 抖动通道、远景霓虹微闪与整数像素微震 |
| `src/engine/webgl.js` | 已升级 | 4 层动态渲染管线（投影/围巾后层 → 1:1 关节主角 → 武士刀/无人机/特效前层 → 雨雾半透层）+ 独立无震动原生像素 HUD 通道 |
| `src/game/player.js` | 已升级 | 6 节点 Verlet 飘动围巾、落地接触阴影、带 1px 暗色描边的微弯渐细等离子武士刀、多帧渐隐 Bayer 抖动刀光丝带、起手居合星芒闪光、生命/耐力条与攻击判定盒 |
| `src/game/drone.js` | 新增 | `UNIT-R4` 巡逻侦察无人机（Bayer 抖动扫描光锥、警戒红眼、受击闪白、头顶像素血格、击退、顿帧打击感、金属碎片与 4.5s 重生） |
| `src/game/particles.js` | 已升级 | 双景深像素雨、运河/水洼扩散涟漪环、飘移雨雾与桥面蒸汽、光束浮尘微粒、4 点星芒闪光、弹跳金属碎片 |
| `src/game/audio.js` | 已升级 | 分层白噪扫频刀风 + 等离子共鸣、受击金属撞击、无人机爆破、水洼脚步声、地下低频环境嗡鸣、`M` 键静音 |
| `src/game/hud.js` | 新增 | 仿 Emberwick 风格原生 `480×270` 像素 HUD（菱形徽章、5 格血条、青色耐力条、三段连击指示点、终端与击毁指示灯） |
| `src/index.html` | 已升级 | 开场 `SECTOR 07 // NEON AQUEDUCT` 区域标题渐隐卡片、超薄单行不遮水面的底部按键栏 |
| `src/main.js` | 已升级 | 保留按键缓冲的顿帧（Hit-stop）系统、微震调度、`M` 静音、`H` 显隐 HUD |
