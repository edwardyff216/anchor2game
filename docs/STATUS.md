# 项目状态追踪 (STATUS)

## 项目目标
第一轮最小闭环测试：复刻 `@xikhar` 的像素类银河战士恶魔城开发工作流（题材：**赛博地下城 Cyberpunk Undercity**）。
- **核心约束**：浏览器运行、纯原生 WebGL2 渲染、零外部库、零游戏引擎、零传统静态 Sprite Sheet，所有画面元素与动态光影均程序化像素渲染。

## 当前阶段
- **Round 1 已完成并通过 Critic 复验（PASSED）**
  - 已完成视觉锚点锁定 → Research & Design 规范 → 零依赖原生 WebGL2 可玩垂直切片 → 浏览器实机跑测 → Specialist Critic 视觉对比挑刺 → 修复后复验 → Git 提交。

## 资产与文档清单
| 路径 | 状态 | 说明 |
| :--- | :--- | :--- |
| `main-ref/PIXELGAME.jpg` | 已锁定源图 | 第一轮视觉真理来源 |
| `refs/locked/anchor_locked.jpg` | 已锁定 | 锁定的视觉锚点参考图 |
| `docs/RESEARCH.md` | 已完成 | Metroidvania 手感参数与 WebGL2 MRT 像素管线调研 |
| `docs/DESIGN.md` | 已完成 | 赛博地下城色板、640×270 关卡布局与程序化角色设计 |
| `docs/ENGINE_SPEC.md` | 已完成 | 零依赖引擎模块说明与调试接口 |
| `docs/REVIEWS.md` | 已完成 | Round 1 Critic 视觉挑刺与修复后复验记录 |
| `src/` | 已验证 | 纯原生 WebGL2 游戏源码（`60 FPS`, `4 Draw Calls`, `0` 报错） |

## 下一轮可选扩展（Round 2 方向）
- 生成敌对无人机/巡逻机械的动作参考视频并拆帧编码巡逻与受击动画；
- 扩展东侧气密门之后的第二个互联房间与能力解锁门锁；
- 增加完整像素 HUD（血条/耐力槽/能力图标）。
