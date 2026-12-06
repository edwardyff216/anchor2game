# 像素风 WebGL2 Metroidvania 开发工作流（实战验证版）

> **方法论来源**：改写并实战验证自 Shikhar (`@xikhar`) 的 *Emberwick* 开发分享（[原 X 帖子](https://x.com/xikhar/status/2127886539103609325) · [原版 Prompt Gist](https://gist.github.com/xikhar/4ebdb9a8e5d01f2ada942dedaefcf525)）。
>
> **核心结论**：想做出真正 **1:1 高完成度、零外部引擎/库、带实时动态光影与流畅动作** 的浏览器像素游戏，关键不是“手写一堆矩形去模仿参考图”，而是 **锁定单一视觉锚点 → 自建资产编译工具 → 原生 WebGL2 多通道合成 → 层级防撕裂关节与实体动作 → 浏览器实机截图 + Critic 多轮挑刺闭环**。

---

## 一、端到端工作流总览

```mermaid
flowchart TD
    P0["Phase 0：环境与视觉锚点锁定<br/>生成 main-ref/PIXELGAME.jpg → 人工确认<br/>→ 锁定 refs/locked/anchor_locked.jpg + git init"]
    P1["Phase 1 & 2：调研 + 像素坐标测绘<br/>输出 RESEARCH / DESIGN / ENGINE_SPEC<br/>用脚本量出角色/地面/梯子/光源精确坐标"]
    P3["Phase 3：自建资产编译器（真正 1:1 的核心）<br/>tools/compile_scene.py 拆解锚点图：<br/>去人背景 / Sobel法线 / 自发光+水体掩码 / 前景遮挡 / 角色抠图"]
    G1{"肉眼验收调试图<br/>无残影？轮廓干净？"}
    P4["Phase 4：零依赖原生 WebGL2 管线<br/>480×270 离屏 MRT + 1px 方向性边缘光<br/>+ 水面/水洼动态倒影 + Bloom + GL_NEAREST 放大"]
    P5["Phase 5：层级防撕裂绑定 & 实体动作<br/>3–6px 重叠切片 + 父子枢轴旋转<br/>三阶段实体武器攻击 + 刀光丝带 + 顿帧打击感"]
    P6["Phase 6：Builder ↔ Critic 实机闭环<br/>浏览器跑测 + 实机截图对比锚点图<br/>记录 REVIEWS.md → 定点修复 / 负优化 Revert"]
    MEM["跨上下文持久化<br/>更新 STATUS.md + Git Commit 基线"]

    P0 --> P1 --> P3 --> G1
    G1 -->|"有残影/漏抠：调参重编"| P3
    G1 -->|"通过"| P4 --> P5 --> P6 --> MEM
    MEM -->|"下一轮打磨 / 扩展新房间"| P6
    P6 -->|"参考不足或技术卡壳"| P1
```

### 本项目真实演进基线（Git 记录）
| 轮次 | Commit | 阶段目标 | 关键突破 |
| :--- | :--- | :--- | :--- |
| **Round 1** | `62a20d7` | 最小垂直切片跑通 | 零依赖 WebGL2 480×270 MRT + 动态点光源 + 首次 Critic 降噪修复 |
| **Round 1.5** | `e376df3` | 几何还原 + 动作扩展 | 2.5D 透视格栅桥、斜向体积光束、扩充至 12+ 种基础动作 |
| **Round 1.6** | `e17d989` | **真正 1:1 像素还原** | 编写 `tools/compile_scene.py` 资产编译器，告别“形似色块”，实现零残影去人与 Sobel 2D 法线光照 |
| **Round 1.7** | `fe0995a` | **防撕裂骨骼 + 实体攻击** | 3–6px 重叠切片 + `hip→neck/shoulder` 父子旋转绑定；三阶段前景机械臂 + 实体等离子武士刀 |
| **Round 1.8** | `58e9682` | **独立游戏级精致打磨** | 修复水体掩码 Y 轴倒置、1px 方向性边缘光、微弯刀身 + 10 帧 Bayer 刀光丝带、6 节点围巾、落地阴影、`UNIT-R4` 无人机、原生像素 HUD、分层 Web Audio |

---

## 二、标准项目目录骨架（可直接复用）

```text
<project-root>/
├── main-ref/
│   └── PIXELGAME.jpg            # 唯一视觉真理来源（Source of Truth）
├── refs/
│   ├── candidates/              # AI 生成的候选参考图备份
│   ├── locked/                  # 人工确认并锁定的参考图（多房间链式生图输入）
│   └── motion-frames/           # （可选）视频模型拆帧动作接触表
├── tools/
│   └── compile_scene.py         # 零依赖资产编译器（sips + Python stdlib）
├── docs/
│   ├── WORKFLOW.md              # 本工作流手册
│   ├── RESEARCH.md              # 玩法手感参数与 WebGL2 管线调研
│   ├── DESIGN.md                # 世界观、色板、精确像素布局与动作表
│   ├── ENGINE_SPEC.md           # 模块职责、着色器与调试接口说明
│   ├── STATUS.md                # 【防失忆核心】当前轮次、文件清单与结论
│   └── REVIEWS.md               # 每轮 Critic 视觉挑刺与修复复验记录
└── src/
    ├── index.html               # 全屏像素容器、区域标题渐隐卡片、超薄单行提示栏
    ├── main.js                  # 60Hz 固定步长主循环、输入缓冲、Hit-stop 顿帧与微震
    ├── engine/
    │   ├── shaders.js           # GLSL ES 3.00（PART / GEOM / LIGHT / PRESENT）
    │   └── webgl.js             # WebGL2 批处理、MRT FBO、枢轴旋转切片与多通道合成
    └── game/
        ├── compiled_assets.js   # 编译器生成的 Gzip Base64 纯 JS 像素缓冲（零外部图）
        ├── level.js             # 像素对齐碰撞盒、梯子、交互终端与动态光源
        ├── player.js            # 层级防撕裂骨骼、12+ 动作状态机、围巾与实体武器
        ├── drone.js             # 巡逻敌人 AI、扫描光锥、受击反馈与重生
        ├── particles.js         # 双景深雨丝、水波涟漪、蒸汽、薄雾、浮尘、星芒与碎片
        ├── hud.js               # 原生 480×270 像素风 HUD（可随 H / ?clean=1 隐藏）
        └── audio.js             # 纯 Web Audio API 分层合成音效与环境音
```

---

## 三、6 阶段详细执行 SOP

### Phase 0：环境准备与单一视觉锚点锁定
1. **工具要求**
   - Coding Agent（如 Antigravity / Claude Code / Cursor），具备终端执行、文件编辑与浏览器截图能力；
   - 生图能力：内置生图（Nano Banana / `image-generator`）或接入 `fal MCP`（`https://mcp.fal.ai/mcp-relay`，macOS 可一键 `curl -fsSL https://fal.ai/mcp/install.sh | bash`）；
   - macOS 自带 `sips` + `python3`（零第三方包即可运行资产编译器）；
   - 在项目根目录执行 `git init`（后续每轮通过验收必须 commit，改坏随时回滚）。
2. **锚点图 `main-ref/PIXELGAME.jpg` 选图 4 标准**
   - **硬朗像素质感**：清晰的低分辨率像素边缘（16:9，目标逻辑分辨率 `480×270`），避免半糊油画风；
   - **强冷暖光影对比**：例如深蓝暗部 + 青色霓虹 + 暖琥珀点光源，便于做出惊艳的水面倒影与边缘光；
   - **明确的可玩层次**：前景剪影遮挡（管道/电缆）+ 中景多高度平台（地面/桥/梯子/交互物）+ 远景纵深视差；
   - **纯净无 UI**：不能带 HUD 血条、对话框或水印。
3. **锁定动作**：人工肉眼确认满意后，复制为 `refs/locked/anchor_locked.jpg` 并写入 `docs/STATUS.md`。**未锁定锚点图前不写游戏代码。**

---

### Phase 1 & 2：调研与精确像素坐标测绘
1. 撰写简明规范：`docs/RESEARCH.md`（锁定 `60Hz` 固定步长、土狼时间 `0.10s`、跳跃缓冲 `0.10s`、可变跳高、带输入缓冲的顿帧）、`docs/DESIGN.md`、`docs/ENGINE_SPEC.md`。
2. **必须用脚本测绘精确坐标，不要肉眼估测！**
   - 用 `sips -z 270 480 -s format bmp refs/locked/anchor_locked.jpg --out /tmp/anchor_480.bmp` 导出逻辑分辨率 BMP；
   - 用 Python 打印亮度/色彩特征表，精确定位：主角包围盒与脚底 `FLOOR_Y`、二层平台 `UPPER_Y`、运河水面 `CANAL_SURFACE_Y`、梯子起止 `x/y`、灯笼/灯管/终端坐标。
   - *实战教训*：本项目肉眼初估主角 `28px` 高、二层平台 `y=112`，实际测绘主角高达 **`54px`**、二层平台在 **`y=74`**、主地面在 **`y=191`**。先测绘可避免大量返工。

---

### Phase 3：编写资产编译器（实现真正 1:1 的分水岭）
运行 [compile_scene.py](file:///Users/yu/youxi/test-metroidvania/tools/compile_scene.py)（纯 Python 标准库 + `sips`），将 `480×270` 锚点图编译为 5 份数据并 Gzip+Base64 内嵌到 [compiled_assets.js](file:///Users/yu/youxi/test-metroidvania/src/game/compiled_assets.js)（运行时用浏览器原生 `DecompressionStream('gzip')` 解压，**零 `<img>` 外链、零外部库**）：

1. **去人干净世界层（`sceneRGB`, `480×270×3`）**：将主角区域按左右干净像素列做平滑水平插值（带微弱颗粒抖动），确保主角走开后**零残影**。
2. **逐像素 2D 表面法线（`sceneNormalRG`, `480×270×2`）**：对干净背景亮度做 3×3 Sobel 梯度卷积，使动态光源能真实打亮原图中的每一条砖缝、裂纹与梯子横档。
3. **自发光与水体掩码（`sceneMetaRGBA`, `480×270×4`）**：
   - `RGB`：提取霓虹灯管/暖灯/远景招牌发光像素；
   - `A`：`255`（`1.0`）标记深水运河、`128`（`0.5`）标记湿润地面水洼、`0` 标记普通固体。
4. **前景遮挡层（`fgRGBA`, `480×270×4`）**：按角落区域提取低亮度暗色管道/电缆，渲染在主角与特效前方。
5. **1:1 抠图主角（`charRGBA`, `32×54×4` + `charEmissiveRGB`）**：
   - 使用 **闭合暗色外轮廓感知的边界 Flood-Fill**（只穿透高于暗色描边亮度的背景像素）；
   - 保护内部高亮特征像素（青色护目镜、荧光绿领口、袖口徽记）；
   - 1 轮孔洞填充 + **仅保留最大连通分量**，彻底清除外部孤立杂点。

> **强制验收门**：每次修改编译参数后，必须导出 `/tmp/debug_bg_clean.png` 与 `/tmp/debug_char.png` 并用 `read_file` **亲眼检查**：背景无残影/无重复裂缝贴图、主角兜帽/战靴无缺口、双腿之间无背景雾块残留，再进入渲染层开发。

---

### Phase 4：零依赖原生 WebGL2 多通道管线
在 `480×270` 逻辑离屏 FBO 上完成全部绘制，最后一步才用 `GL_NEAREST` 整数倍放大至屏幕（如 `1440×810`），彻底杜绝像素大小不一与亚像素抖动。每帧仅 **7 次 Draw Call**（稳定 `60 FPS`）：

1. **Pass 1a（`drawBackFn`）**：落地接触阴影（Bayer 抖动椭圆）、6 节点 Verlet 飘动后围巾、敌人扫描光锥。
2. **Pass 1b（`partProg`）**：1:1 关节切片主角与棋盘格抖动冲刺/滑铲残影；实体像素写入 `outMeta.a = 1.0` 轮廓标签。
3. **Pass 1c（`geomProg` 实体层）**：**画在角色前方**的机械臂、微弯渐细实体武器、多帧渐隐 Bayer 抖动刀光丝带、巡逻无人机、火花、星芒闪光、金属碎片、CRT 动态扫描线。
4. **Pass 1d（`geomProg` 半透层）**：仅写入 `COLOR_ATTACHMENT0`（避免冲淡 `meta.a`），绘制双景深斜雨、水面扩散涟漪、桥面蒸汽、飘移薄雾与光束浮尘。
5. **Pass 2（`LIGHT_FS` 合成）**：
   - 保留 1:1 底图作为中性基准，叠加 Sobel 法线方向性动态光增量 + 4×4 Bayer 抖动；
   - 运河与水洼区做像素级量化水平波纹偏移，并向上镜像采样 `uDynDiffuse` / `uDynMeta` 实现**角色、无人机、武器与火花的实时动态倒影**；
   - 对 `dynMeta.a > 0.7` 的实体检测 4 邻域外边界，计算 **1px 方向性环境边缘光（Rim Lighting）** 与光源色温融合；
   - 对动态自发光做紧致多抽头 Bloom；
   - 叠加 `uFgLayer` 前景管道遮挡、整数像素微震 `uShakePx` 与轻微暗角。
6. **Pass 2b（`drawHudFn`，可选）**：在 `litFbo` 之上直接绘制未受光、不随微震晃动、不被前景遮挡的原生像素风 HUD（`H` 键或 `?clean=1` 自动关闭）。
7. **Pass 3（`PRESENT_FS`）**：`GL_NEAREST` 无损贴屏。

---

### Phase 5：防撕裂关节绑定 & 实体化战斗质感
1. **零分离骨骼绑定铁律**（[player.js](file:///Users/yu/youxi/test-metroidvania/src/game/player.js)）
   - 相邻切片必须保留 **3~6px 纵向重叠**（例如 `headHood: 0..19`、`upperTorso: 15..38`、`coatTail: 32..44`、`legs: 39..54`）；
   - 所有子部件由单一根关节 `hip` 推导旋转坐标（`neck`、`shoulder` 均从 `hip` 旋转向量算出），配合 `pushPartRotated()` 实现左右翻转（`flipX`）完全对称的 2D 枢轴旋转；
   - `idle` 时全部角度归零，精确对齐原始 `32×54` 锚点像素。
2. **三阶段实体武器动画**（拒绝“只有飘在空中的特效”）
   - 每个招式拆成 **Wind-up（蓄力引刀 + 4 点居合星芒闪光）→ Strike（前冲挥臂 + 实体微弯武士刀 + 10 帧渐隐 Bayer 刀光丝带）→ Follow-through（收刀稳姿）**；
   - 前景机械臂与刀柄必须加 **1px 暗色 `#060b10` 外轮廓描边**，才能与 1:1 像素主角融为一体。
3. **打击感与反馈闭环**
   - 命中敌人时联动：**受击闪白（`0.10s`）+ 顿帧 Hit-stop（`0.04~0.085s`）+ 方向性击退 + 整数微震 + 双色火星 + 弹跳金属碎片 + 白噪扫频分层音效**；
   - 至少放 1 个可击毁且自动重生的低干扰目标（如 `UNIT-R4` 无人机），便于随时测试连招与物理反馈。
4. **进阶扩展（视频转程序化动作）**
   - 若接通 `fal MCP`，可用视频模型生成固定侧视动作短片 → `ffmpeg -i run.mp4 -vf "fps=8,scale=160:-1,tile=8x1" sheet.png` 抽接触表 → 视觉读取每帧质心/四肢角度参数，写入 `computeRig()`。

---

### Phase 6：Builder ↔ Critic 实机闭环 & 记忆纪律
每轮迭代严格执行：
1. 启动本地静态服务器：`python3 -m http.server 8765 --directory src`；
2. 用浏览器实机打开并检查 **控制台 `0` 报错、网络 `0` 失败、`FPS` / `Draw Calls`**；
3. 模拟真实键盘操作（跑、蹲、滑铲、二段跳、爬梯、三连斩、终端交互、击毁目标）并抓图；
4. **Critic 必须“睁眼看截图”**：将实机截图与 `refs/locked/anchor_locked.jpg` 并排比对，把具体像素缺陷写入 `docs/REVIEWS.md`；
5. 定点修复（若某次改动导致负优化或性能下降，立刻 `git checkout` / `git revert`）；
6. 复验通过后更新 `docs/STATUS.md`，立即执行 `git add -A && git commit` 打基线快照。

---

## 四、本次实战踩过的 7 个真实坑（避坑清单）

| # | 踩坑现象 | 根因 | 正确解法 |
| :--- | :--- | :--- | :--- |
| 1 | 场景只能“形似”，缺少原图质感与裂纹细节 | 纯手写几十个几何矩形 `pushQuad` 无法匹敌像素插画密度 | 编写资产编译器 `compile_scene.py` 拆解参考图，再赋予实时法线光照、倒影与物理 |
| 2 | 抠图时兜帽顶部被掏空 / 地面补全出现重复裂缝 | 过低亮度阈值穿透了兜帽暗边；小块平铺复制了带裂缝的混凝土 | 打印局部亮度矩阵定位暗边阈值，做轮廓感知 Flood-Fill + 最大连通分量；地面改用左右平滑插值 |
| 3 | `dash`、`slide` 等大动作时头/躯干/衣摆分离 | 切片零重叠且各自做独立 `ox/oy` 平移 | 改为 3~6px 重叠切片 + `hip→neck/shoulder` 父子关节旋转绑定 |
| 4 | 攻击像“凭空冒光弧”，缺少动作感 | 只有特效几何，没有蓄力、挥臂、实体武器与收招 | 调整渲染顺序使武器层在角色前方；补齐 1px 描边机械臂、微弯实体刀与三阶段动作曲线 |
| 5 | **运河水波和动态倒影没有出现在底部水面** | **`uSceneMeta` 纹理是 top-down 上传的，但在 `LIGHT_FS` 里错用了 bottom-up 的 `vUV`** | **所有图片上传的纹理（Albedo/Normal/Meta/FG）统一用 `topDownUV = vec2(uv.x, 1.0 - uv.y)` 采样** |
| 6 | 砍中敌人顿帧时，快速连按 `J` 偶尔吞招 | 在 `hitstopTimer > 0` 分支里误调用了 `justPressed.clear()` | 顿帧期间**保留** `justPressed` 按键缓冲，等顿帧结束立刻消费 |
| 7 | 底部 HTML 按键提示栏换行并遮住一半运河倒影 | 字体和内边距偏大、未加 `white-space: nowrap` | 压缩为约 `20px` 高的半透超薄单行栏，并提供 `H` 键与 `?clean=1` 纯净模式 |

---

## 五、可直接复制复用的 Prompt 模板

### 模板 A：开启新项目（Phase 0 锚点图）
```markdown
我们要按 `docs/WORKFLOW.md` 制作一款像素风浏览器 Metroidvania（题材：【填入你的题材，如：东方夜雨古寺 / 废土工厂】）。
第一步先不要写代码：
1. 建立标准项目目录（main-ref / refs / tools / docs / src）并执行 `git init`；
2. 生成一张 16:9 高精度像素风侧视主视觉锚点图保存到 `main-ref/PIXELGAME.jpg`（要求：硬朗低分辨率像素感、强冷暖光影对比、前中后景可读性、含主角比例参考、无任何 HUD/文字/水印）；
3. 初始化 `docs/STATUS.md`，把图片展示给我确认锁定后再进入下一步。
```

### 模板 B：1:1 编译与垂直切片（Phase 1–5）
```markdown
锚点图已确认锁定。请按 `docs/WORKFLOW.md` 执行 Phase 1–5：
1. 锁定 `refs/locked/anchor_locked.jpg`，缩放至 `480×270` 并用脚本精确测绘主角、地面、平台、梯子/机关与光源坐标，写入 `docs/RESEARCH.md` 与 `docs/DESIGN.md`；
2. 编写 `tools/compile_scene.py` 拆解出：去人干净背景、Sobel 2D 法线、自发光与水体掩码、前景遮挡层、1:1 主角抠图（Gzip 内嵌至 `src/game/compiled_assets.js`），**先输出调试图并肉眼检查无残影/无漏抠**；
3. 构建零依赖原生 WebGL2 管线（`480×270` 离屏 MRT + `GL_NEAREST` + 注意图片纹理统一用 `topDownUV` 采样 + 1px 方向性边缘光 + 水面/水洼动态倒影）；
4. 用 3~6px 重叠切片与父子关节旋转实现零分离动作与三阶段实体武器连招（带保留按键缓冲的 Hit-stop 顿帧）。
```

### 模板 C：单轮 Critic 挑刺与打磨闭环（Phase 6）
```markdown
开始新一轮【Build → Critic Review → Fix】迭代：
1. 先读取 `docs/STATUS.md` 和 `docs/REVIEWS.md`；
2. 在浏览器实机打开 `http://localhost:8765/`，确认 0 报错、0 失败请求并记录 FPS / Draw Calls，实测所有按键动作并抓图；
3. 将实机截图与 `refs/locked/anchor_locked.jpg` 并排视觉对比，列出 Top 3 具体缺陷写入 `docs/REVIEWS.md`；
4. 定点修复后重新截图复验（若负优化则 `git revert`），通过后更新 `docs/STATUS.md` 并执行 `git commit`。
```

### 模板 D：长对话压缩后恢复上下文
```markdown
请先阅读 `docs/STATUS.md`、`docs/REVIEWS.md` 和 `docs/WORKFLOW.md`，检查 `git log -n 5 --oneline`，向我确认当前基线与下一步目标后再动手修改。
```

---

## 六、后续扩展路线（Round 2+）
当需要从单房间切片扩展为完整 Metroidvania 时，直接沿用同一套流水线：
1. **多房间链式参考图**：将 `refs/locked/anchor_locked.jpg` 作为 Image-to-Image / 风格参考输入，生成东侧/上层相邻房间概念图，人工筛选锁定后放入 `refs/locked/room_02.jpg`、`room_03.jpg`；
2. **批量编译多房间**：扩展 `tools/compile_scene.py` 支持传入房间 ID 与 JSON 配置（平台/门洞/梯子/水源坐标），一键输出 `rooms/room_01.js`、`room_02.js`；
3. **房间过渡与能力锁**：在左右/上下门洞触发淡入淡出无缝切房，接入“终端解锁气密门 / 二段跳到达高台”等 Metroidvania 经典回溯循环；
4. **更多敌人与 Boss**：按同样方式从参考图抠取或程序化构建多关节敌人，复用 `hitstop`、边缘光、水面倒影与分层音效。
