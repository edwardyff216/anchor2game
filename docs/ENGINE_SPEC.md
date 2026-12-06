# 阶段 3：原生 WebGL2 引擎架构说明 (ENGINE_SPEC)

## 1. 模块划分（零外部依赖 ES Modules）
- `src/index.html`：全屏暗色容器、像素化居中 Canvas（`image-rendering: pixelated`）、极简可隐藏按键提示栏（`?clean=1` 或 `H` 键隐藏）。
- `src/engine/shaders.js`：全部 GLSL ES 3.00（`#version 300 es`）着色器源码：
  - `GEOM_VS / GEOM_FS`：批量二维像素四边形渲染至 MRT（`location 0`: Albedo，`location 1`: Emissive + Water Tag）。内置多种程序化表面模式（纯色、混凝土噪点裂纹、垂直格栅/金属纹理、水平波动、圆形光源渐变），减少顶点数量同时丰富像素细节。
  - `LIGHT_VS / LIGHT_FS`：后处理合成通道，负责深蓝环境光、最多 16 个动态点光源 + 4×4 Bayer 有序抖动、实时水洼/运河镜像波纹倒影、自发光霓虹 Bloom、雨雾纵深渐变与暗角。
  - `PRESENT_VS / PRESENT_FS`：将 `480×270` 合成 FBO 以最近邻采样无损放大到屏幕。
- `src/engine/webgl.js`：WebGL2 上下文、MRT FBO 与纹理管理、动态顶点数批处理器（支持单帧数千像素矩形在 1 次 Draw Call 内提交）及像素原语绘制封装（混凝土块、钢桁架、梯子、管道、悬链线电缆、霓虹灯管等）。
- `src/game/level.js`：按照 `DESIGN.md` 精确构建 `640×270` 赛博地下水道场景、碰撞盒、梯子、交互终端与动态光源表。
- `src/game/player.js`：60Hz 平台物理、土狼时间/跳跃缓冲、爬梯、冲刺残影、斩击光弧与 4 节点物理披风程序化像素角色绘制。
- `src/game/particles.js`：斜向像素雨丝、平台/水洼溅射水花、悬挑平台滴水、运河薄雾、冲刺残影与斩击火花。
- `src/game/audio.js`：纯 Web Audio API 合成雨声环境底噪、脚步声、梯子金属声、跳跃/落地、冲刺气浪、能量斩与终端提示音。
- `src/main.js`：主循环、输入系统、HUD 控制及调试接口 `window.__GAME_DEBUG__`。

## 2. 调试与 Critic 验收接口 (`window.__GAME_DEBUG__`)
暴露实时状态供无头浏览器测试与 Critic 验证：
- `fps`：当前实测帧率
- `drawCalls`：单帧 WebGL2 Draw Call 计数
- `lightsCount`：活跃动态光源数量
- `player`：`{ x, y, vx, vy, state, facing, onGround, onLadder }`
- `camera`：`{ x, y }`
- `terminalActive`：终端是否已激活
- `setPlayerPos(x, y)` / `triggerAction(name)`：测试辅助接口
