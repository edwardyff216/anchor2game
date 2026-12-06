# 项目状态追踪 (STATUS)

## 项目目标
Round 1.7（动作防分离 + 实体物理武士刀战斗）：在 1:1 编译还原的基础上，升级父子关节层级防撕裂绑定与三阶段物理武器战斗表现。

## 当前阶段
- **Round 1.7 已完成并通过浏览器复验（PASSED）**
  - `60 FPS · 5 Draw Calls · 0 报错`，彻底消除动作中身体部件分离，并实装完整的前景机械臂与三阶段物理等离子武士刀连招体系。

## 资产与模块清单
| 路径 | 状态 | 说明 |
| :--- | :--- | :--- |
| `refs/locked/anchor_locked.jpg` | 已锁定 | 1:1 视觉真理来源 |
| `tools/compile_scene.py` | 已完成 | 零依赖资产编译器 |
| `src/game/compiled_assets.js` | 已生成 | Gzip 压缩纯 JS 像素缓冲 |
| `src/engine/webgl.js` | 已升级 | 支持枢轴旋转切片 `pushPartRotated`、任意四边形与前景武器遮罩排序 |
| `src/game/player.js` | 已升级 | 3–6px 重叠防撕裂层级骨骼 + 三阶段物理武士刀连招与插地重劈 |
| `docs/REVIEWS.md` | 已完成 | Round 1 ~ 1.7 Critic 视觉与实机复验记录 |
