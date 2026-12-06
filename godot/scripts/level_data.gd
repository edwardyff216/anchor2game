class_name LevelData
extends RefCounted

## Exact 1:1 geometry, lighting, ladder, and CRT terminal specification matching anchor_locked.jpg.

const WORLD_W := 480
const WORLD_H := 270
const FLOOR_Y := 191.0
const UPPER_Y := 74.0
const CANAL_SURFACE_Y := 205.0
const CHAR_ORIGIN_X := 140
const CHAR_ORIGIN_Y := 138
const CHAR_W := 32
const CHAR_H := 54

const CYAN_CORE := Color("#d4ffff")
const CYAN_LINE := Color(0.22, 0.95, 1.0, 0.85)
const LED_AMBER := Color("#ffaa3b")
const LED_GREEN := Color("#55ff99")
const BADGE_BG := Color("#061018")

var terminal_active := false
var terminal_pulse := 0.0

var solids: Array[Dictionary] = [
	{"x": -16.0, "y": 0.0, "w": 50.0, "h": 270.0, "one_way": false, "material": "concrete"},
	{"x": 0.0, "y": FLOOR_Y, "w": 178.0, "h": 79.0, "one_way": false, "material": "concrete"},
	{"x": 178.0, "y": FLOOR_Y, "w": 148.0, "h": 12.0, "one_way": false, "material": "metal"},
	{"x": 326.0, "y": FLOOR_Y, "w": 154.0, "h": 79.0, "one_way": false, "material": "concrete"},
	{"x": 234.0, "y": UPPER_Y, "w": 214.0, "h": 12.0, "one_way": true, "material": "concrete"},
	{"x": 444.0, "y": 0.0, "w": 36.0, "h": UPPER_Y, "one_way": false, "material": "concrete"},
	{"x": 468.0, "y": 0.0, "w": 24.0, "h": 270.0, "one_way": false, "material": "metal"},
]

var ladder := {"x": 278.0, "y": 63.0, "w": 22.0, "h": 128.0}
var terminal := {"x": 368.0, "y": UPPER_Y, "interact_radius": 34.0}

func toggle_terminal() -> bool:
	terminal_active = not terminal_active
	terminal_pulse = 1.0
	return terminal_active

func update(dt: float) -> void:
	if terminal_pulse > 0.0:
		terminal_pulse = maxf(0.0, terminal_pulse - dt * 1.15)

func get_lantern_flicker(time: float) -> float:
	return 0.96 + sin(time * 13.0) * 0.04 + sin(time * 29.0) * 0.03

func get_lights(time: float, player) -> Array[Dictionary]:
	var flicker := get_lantern_flicker(time)
	var lights: Array[Dictionary] = [
		{
			"x": 311.0,
			"y": 112.0,
			"radius": 68.0,
			"stretch_y": 0.95,
			"color": Vector3(1.0, 0.60, 0.18),
			"intensity": (flicker - 0.92) * 3.8 + (0.15 if terminal_active else 0.0),
		},
		{
			"x": player.x + float(player.facing) * 4.0,
			"y": player.y - (24.0 if (player.crouching or player.slide_timer > 0.0) else 42.0),
			"radius": 64.0,
			"stretch_y": 1.0,
			"color": Vector3(0.22, 0.95, 1.0),
			"intensity": 0.58,
		},
	]
	if terminal_active:
		lights.append({
			"x": 368.0,
			"y": 44.0,
			"radius": 95.0,
			"stretch_y": 1.0,
			"color": Vector3(0.24, 0.98, 1.0),
			"intensity": 0.65,
		})
	if player.slash_timer > 0.0:
		var slash_col := Vector3(1.0, 0.32, 0.70) if player.combo_step == 2 else Vector3(0.35, 1.0, 1.0)
		lights.append({
			"x": player.x + float(player.facing) * 24.0,
			"y": player.y - 26.0,
			"radius": 115.0 if (player.combo_step == 3 or player.plunge_active) else 85.0,
			"stretch_y": 1.0,
			"color": slash_col,
			"intensity": 1.55 if player.combo_step == 3 else 1.15,
		})
	return lights

func draw_overlays(ci: CanvasItem, is_meta: bool, time: float, player) -> void:
	var speed := 8.0 if terminal_active else 2.5
	var scan_y := 37.0 + float(int(floorf(time * speed)) % 10)
	var em_cyan := Color(0.30, 0.95, 1.0, 0.0)
	DrawUtil.rect(ci, 358.0, scan_y, 14.0, 1.0, em_cyan if is_meta else CYAN_CORE)
	if terminal_active:
		for i in range(3):
			var w := 6.0 + float((i * 5 + int(floorf(time * 6.0))) % 8)
			DrawUtil.rect(ci, 358.0, 38.0 + float(i * 3), w, 1.0, Color(0.25, 0.95, 1.0, 0.0) if is_meta else CYAN_LINE)

	var led_col := LED_GREEN if terminal_active else LED_AMBER
	var led_em := Color(0.2, 1.0, 0.45, 0.0) if terminal_active else Color(0.9, 0.5, 0.15, 0.0)
	DrawUtil.rect(ci, 373.0, 56.0, 2.0, 2.0, led_em if is_meta else led_col)

	var dist := Vector2(player.x - terminal["x"], player.y - terminal["y"]).length()
	if dist < terminal["interact_radius"] + 10.0:
		var bob := roundf(sin(time * 5.0) * 1.5)
		var px: float = terminal["x"] - 7.0
		var py: float = 20.0 + bob
		DrawUtil.rect(ci, px, py, 14.0, 11.0, Color(0.05, 0.25, 0.35, 0.0) if is_meta else BADGE_BG)
		DrawUtil.rect(ci, px, py, 14.0, 1.0, Color(0.2, 0.9, 1.0, 0.0) if is_meta else CYAN_LINE)
		DrawUtil.rect(ci, px, py + 10.0, 14.0, 1.0, Color(0.2, 0.9, 1.0, 0.0) if is_meta else CYAN_LINE)
		var e_col := Color(0.35, 1.0, 1.0, 0.0) if is_meta else CYAN_CORE
		DrawUtil.rect(ci, px + 5.0, py + 3.0, 1.0, 5.0, e_col)
		DrawUtil.rect(ci, px + 6.0, py + 3.0, 3.0, 1.0, e_col)
		DrawUtil.rect(ci, px + 6.0, py + 5.0, 2.0, 1.0, e_col)
		DrawUtil.rect(ci, px + 6.0, py + 7.0, 3.0, 1.0, e_col)
