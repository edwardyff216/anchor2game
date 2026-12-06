# 项目状态追踪 (STATUS)

## 项目目标
Round 1.6（真正 1:1 像素还原）：复刻 `@xikhar` 提示词中“**编写工具从参考图编译资产，再赋予实时物理、法线动态光照、倒影与程序化动作**”的核心工程方法，基于原生 WebGL2 实现赛博地下城单房间可玩切片。

## 当前阶段
- **Round 1.6 已完成并通过 1:1 视觉与实机复验（PASSED）**
  - `60 FPS · 5 Draw Calls · 0 报错`，画面与 `refs/locked/anchor_locked.jpg` 实现真正 1:1 一致，同时具备完整 12+ 种 Metroidvania 动作、动态法线光照、实时水波与角色倒影、前景管道遮挡及可交互 CRT 终端。

## 资产与工具清单
| 路径 | 状态 | 说明 |
| :--- | :--- | :--- |
| `refs/locked/anchor_locked.jpg` | 已锁定 | 1:1 视觉真理来源 |
| `tools/compile_scene.py` | 已完成 | 零依赖资产编译器（去人补全、Sobel 2D 法线、自发光/水体掩码、前景遮挡、`32×54` 主角抠图） |
| `src/game/compiled_assets.js` | 已生成 | Gzip 压缩纯 JS 像素缓冲（浏览器原生 `DecompressionStream` 解压，零外部图资源） |
| `docs/REVIEWS.md` | 已完成 | Round 1 / 1.5 / 1.6 Critic 视觉挑刺与复验记录 |
| `src/` | 已验证 | 原生 WebGL2 着色器合成管线 + 分体关节化 1:1 主角 + 12+ 动作体系 |
