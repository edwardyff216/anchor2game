# NEON AQUEDUCT — Godot 4 (1:1 Port)

这是 `src/` 原生 WebGL2（Round 1.8）版本的 **字节级 / 着色器级 1:1 Godot 4 复刻工程**，兼容 **Godot 4.3+ / 4.4 / 4.5 / 4.6**（默认 `GL Compatibility` 渲染器，同时兼容 `Forward+` 与 `Mobile`）。

## 如何打开与运行
1. 安装 **Godot 4.3+**（macOS 可执行 `brew install --cask godot`，或从 [godotengine.org](https://godotengine.org/download) 下载标准版）。
2. 打开 Godot 项目管理器 → 点击 **导入（Import）** → 选择本目录的 `project.godot`。
3. Godot 会按 `project.godot` 中的 `[importer_defaults]` 自动以 **无损、无 Mipmap、不改写 Alpha 边界** 的模式导入 `assets/*.png`。
4. 按 **`F5`** 直接运行（逻辑分辨率 `480×270`，默认 3× 最近邻整数放大为 `1440×810`，`F11` 可切换全屏）。

> 在 2D 编辑器打开 `scenes/main.tscn` 时，可看到 `EditorPreview` 房间预览图；展开并显示 `EditorGuides` 即可直观查看精确像素对齐的平台碰撞盒、铁梯区与 CRT 终端交互区。

## 与 WebGL2 版本的 1:1 映射关系

| WebGL2 (`src/`) | Godot 4 (`godot/`) | 说明 |
| :--- | :--- | :--- |
| `compiled_assets.js` | `assets/*.png`（由 `../tools/export_godot_assets.py` 无损导出） | 100% 字节级一致的去人背景、Sobel 2D 法线、自发光/水体掩码、前景遮挡与 `32×54` 主角 |
| `dynFbo` 双目标 MRT | `DynDiffuseVP` + `DynMetaVP` 双 `480×270` `SubViewport` | 借助 `blend_disabled` 完整保留 `A=1.0` 实体轮廓标签与 `A=0.0` 纯自发光通道 |
| `LIGHT_FS` | `shaders/composite.gdshader` | 12 盏法线动态光、1px 方向性环境边缘光、运河/水洼实时镜像倒影、10 抽头 Bloom、前景遮挡与微震 |
| `GEOM_FS` Bayer/Radial | `shaders/bayer_dither.gdshader`、`radial_bayer.gdshader` | 位运算 4×4 Bayer 有序抖动（刀光丝带、扫描光锥、接触阴影、薄雾蒸汽） |
| `player.js` | `scripts/player.gd` | 3–6px 重叠防撕裂层级骨骼、14+ 动作、6 节点 Verlet 围巾、微弯武士刀 + 10 帧刀光丝带 |
| `drone.js` | `scripts/drone.gd` | `UNIT-R4` 巡逻侦察无人机（扫描光锥、受击闪白、4 格血条、击退、碎片、4.5s 重生） |
| `particles.js` | `scripts/particles.gd` | 双景深雨丝、滴水、水波扩散涟漪、蒸汽、薄雾、光束浮尘、居合星芒与弹跳碎片 |
| `hud.js` | `scripts/hud.gd` | 原生 `480×270` 左上角像素 HUD（免疫震动与前景遮挡） |
| `audio.js` (Web Audio) | `scripts/audio_synth.gd` | 零外部音频文件，启动时预合成 16-bit PCM `AudioStreamWAV`（含无缝雨声与 58Hz 低频嗡鸣） |

## 更换锚点图后如何同步导出
在仓库根目录依次执行：
```bash
python3 tools/compile_scene.py
python3 tools/export_godot_assets.py
```
