class_name PixelHud
extends Node2D

## Exact 1:1 port of src/game/hud.js (native 480x270 top-left Emberwick-style pixel HUD).

const BG := Color(0.024, 0.051, 0.078, 0.84)
const BORDER_DARK := Color(0.075, 0.133, 0.188, 0.95)
const BORDER_HI := Color(0.239, 0.384, 0.471, 0.95)
const CREST_CYAN := Color(0.157, 0.941, 1.0, 0.95)
const CREST_CORE := Color("#c8ffff")
const CREST_GREEN := Color("#40f59b")

const HP_EMPTY := Color(0.110, 0.078, 0.110, 0.9)
const HP_FILL := Color("#e8405a")
const HP_HI := Color("#ff99aa")

const EN_EMPTY := Color(0.051, 0.110, 0.149, 0.9)
const EN_FILL := Color("#24e8ff")
const EN_HI := Color("#b8ffff")

const PIP_OFF := Color(0.078, 0.137, 0.188, 0.85)
const PIP_CYAN := Color("#28f0ff")
const PIP_MAG := Color("#ff489c")
const PIP_WHITE := Color("#ecffff")
const NODE_ON := Color("#40f59b")
const KILL_AMBER := Color(1.0, 0.667, 0.267, 0.95)

var player_ref
var level_ref: LevelData
var drone_ref: ReconDrone
var sim_time := 0.0

func _draw() -> void:
	if player_ref == null or level_ref == null or drone_ref == null:
		return
	var ox := 11.0
	var oy := 10.0

	# Backing plate under bars
	DrawUtil.rect(self, ox + 12.0, oy + 2.0, 56.0, 12.0, BG)
	DrawUtil.rect(self, ox + 12.0, oy + 1.0, 56.0, 1.0, BORDER_DARK)
	DrawUtil.rect(self, ox + 12.0, oy + 14.0, 56.0, 1.0, BORDER_DARK)
	DrawUtil.rect(self, ox + 68.0, oy + 2.0, 1.0, 12.0, BORDER_DARK)

	# Diamond cyber-crest emblem (15x15 native pixel art)
	var cx := ox + 7.0
	var cy := oy + 7.0
	for dy in range(-7, 8):
		var hw := float(7 - absi(dy))
		var fy := cy + float(dy)
		DrawUtil.rect(self, cx - hw, fy, hw * 2.0 + 1.0, 1.0, BG)
		var b_col := BORDER_HI if dy <= 0 else BORDER_DARK
		DrawUtil.rect(self, cx - hw, fy, 1.0, 1.0, b_col)
		DrawUtil.rect(self, cx + hw, fy, 1.0, 1.0, b_col)

	var pulse: bool = level_ref.terminal_active or player_ref.slash_timer > 0.0 or sin(sim_time * 3.0) > 0.2
	DrawUtil.rect(self, cx - 2.0, cy - 2.0, 5.0, 5.0, BORDER_DARK)
	DrawUtil.rect(self, cx - 1.0, cy - 2.0, 3.0, 5.0, CREST_CYAN)
	DrawUtil.rect(self, cx - 2.0, cy - 1.0, 5.0, 3.0, CREST_CYAN)
	DrawUtil.rect(self, cx - 1.0, cy - 1.0, 3.0, 3.0, CREST_CORE if pulse else CREST_CYAN)
	if level_ref.terminal_active:
		DrawUtil.rect(self, cx, cy, 1.0, 1.0, CREST_GREEN)

	# Segmented HP bar (5 blocks)
	var bx := ox + 17.0
	var by := oy + 4.0
	for i in range(int(player_ref.max_hp)):
		var sx := bx + float(i * 10)
		DrawUtil.rect(self, sx, by, 8.0, 4.0, HP_EMPTY)
		if i < int(player_ref.hp):
			DrawUtil.rect(self, sx, by, 8.0, 4.0, HP_FILL)
			DrawUtil.rect(self, sx, by, 8.0, 1.0, HP_HI)

	# Stamina / Dash Energy bar
	var ey := oy + 10.0
	var max_w := 48.0
	var fill_w := roundf((player_ref.energy / player_ref.max_energy) * max_w)
	DrawUtil.rect(self, bx, ey, max_w, 2.0, EN_EMPTY)
	if fill_w > 0.0:
		DrawUtil.rect(self, bx, ey, fill_w, 2.0, EN_FILL)
		DrawUtil.rect(self, bx, ey, fill_w, 1.0, EN_HI)

	# 3-hit combo pips + relay green LED + drone kill amber dots
	var py := oy + 16.0
	for i in range(1, 4):
		var active: bool = player_ref.combo_step >= i and (player_ref.slash_timer > 0.0 or player_ref.combo_window > 0.0)
		var col := PIP_OFF
		if active:
			col = PIP_CYAN if i == 1 else (PIP_MAG if i == 2 else PIP_WHITE)
		DrawUtil.rect(self, bx + float((i - 1) * 7), py, 5.0, 2.0, col)

	DrawUtil.rect(self, bx + 26.0, py, 2.0, 2.0, NODE_ON if level_ref.terminal_active else PIP_OFF)

	var shown_kills := mini(5, drone_ref.kills)
	for i in range(shown_kills):
		DrawUtil.rect(self, bx + 32.0 + float(i * 3), py, 2.0, 2.0, KILL_AMBER)
