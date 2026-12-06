class_name ReconDrone
extends RefCounted

## Exact 1:1 port of src/game/drone.js (UNIT-R4 patrolling recon drone).

const OUTLINE := Color("#060b10")
const CHASSIS_DARK := Color("#141f29")
const CHASSIS_MID := Color("#243647")
const CHASSIS_HI := Color("#426078")
const EYE_AMBER := Color("#ffc466")
const EYE_AMBER_EM := Color(1.0, 0.58, 0.16, 0.0)
const EYE_ALERT := Color("#ff5978")
const EYE_ALERT_EM := Color(1.0, 0.22, 0.36, 0.0)
const THRUST_CYAN := Color("#7af6ff")
const THRUST_EM := Color(0.22, 0.92, 1.0, 0.0)
const CONE_AMBER := Color(1.0, 0.667, 0.267, 0.24)
const CONE_ALERT := Color(1.0, 0.231, 0.361, 0.30)
const HP_BG := Color(0.031, 0.063, 0.094, 0.9)
const HP_FILL := Color("#ff5268")
const HP_EM := Color(0.85, 0.18, 0.28, 0.0)

var particles: ParticleSim
var audio: AudioSynth

var x := 386.0
var y := 152.0
var base_y := 151.0
var vx := -24.0
var vy := 0.0
var w := 18.0
var h := 13.0
var facing := -1
var min_x := 258.0
var max_x := 432.0

var max_hp := 4
var hp := 4
var alive := true
var respawn_timer := 0.0
var hit_flash := 0.0
var stun_timer := 0.0
var alert := false
var last_hit_attack_id := -1
var hover_time := 0.0
var hp_show_timer := 0.0
var kills := 0

func _init(p: ParticleSim, a: AudioSynth) -> void:
	particles = p
	audio = a
	reset(386.0, 152.0)

func reset(sx: float = 456.0, sy: float = 152.0) -> void:
	x = sx
	y = sy
	vx = -24.0
	vy = 0.0
	facing = -1
	hp = max_hp
	alive = true
	respawn_timer = 0.0
	hit_flash = 0.0
	stun_timer = 0.0
	alert = false
	last_hit_attack_id = -1
	hp_show_timer = 0.0

func update(dt: float, player) -> Dictionary:
	hover_time += dt

	if not alive:
		respawn_timer -= dt
		if respawn_timer <= 0.0:
			reset(454.0, 152.0)
			particles.spawn_sparks(x, y, -1.0, 6, "cyan")
		return {"hitstop": 0.0, "shake": 0.0, "killed": false}

	if hit_flash > 0.0:
		hit_flash -= dt
	if stun_timer > 0.0:
		stun_timer -= dt
	if hp_show_timer > 0.0:
		hp_show_timer -= dt

	var dx: float = player.x - x
	var dy: float = (player.y - 26.0) - y
	var dist := sqrt(dx * dx + dy * dy)
	alert = dist < 86.0 and absf(dy) < 42.0

	if stun_timer > 0.0:
		vx *= pow(0.08, dt * 3.0)
		vy *= pow(0.08, dt * 3.0)
		x += vx * dt
		y += vy * dt
	else:
		var target_speed := signf(dx) * (-18.0 if dist < 42.0 else 16.0) if alert else float(facing) * 24.0
		vx += (target_speed - vx) * minf(1.0, dt * 3.5)
		x += vx * dt
		if x < min_x:
			x = min_x
			facing = 1
		elif x > max_x:
			x = max_x
			facing = -1
		elif alert and absf(dx) > 6.0:
			facing = 1 if dx >= 0.0 else -1
		var desired_y := base_y + sin(hover_time * 2.8) * 3.5
		y += (desired_y - y) * minf(1.0, dt * 5.0)

	x = clampf(x, 48.0, 458.0)
	y = clampf(y, 92.0, 176.0)

	if randf() < 0.14:
		particles.spawn_sparks(x + randf_range(-3.0, 3.0), y + 6.0, 0.0, 1, "cyan")

	var atk: Dictionary = player.get_attack_hitbox()
	if not atk.is_empty() and int(atk["id"]) != last_hit_attack_id:
		var hit: bool = (
			atk["x"] < x + w * 0.6
			and atk["x"] + atk["w"] > x - w * 0.6
			and atk["y"] < y + h * 0.65
			and atk["y"] + atk["h"] > y - h * 0.65
		)
		if hit:
			last_hit_attack_id = int(atk["id"])
			return take_hit(atk, player)

	return {"hitstop": 0.0, "shake": 0.0, "killed": false}

func take_hit(atk: Dictionary, player) -> Dictionary:
	var dmg: int = int(atk["damage"])
	var heavy := dmg >= 2
	hp -= dmg
	hit_flash = 0.10
	stun_timer = 0.28 if heavy else 0.18
	hp_show_timer = 2.6
	var kb_dir := float(player.facing)
	vx = kb_dir * (185.0 if heavy else 115.0)
	vy = -95.0 if bool(atk["is_uppercut"]) else -35.0

	var pal := "magenta" if bool(atk["is_magenta"]) else "cyan"
	particles.spawn_glint(x - kb_dir * 4.0, y, pal)
	particles.spawn_sparks(x, y, kb_dir, 18 if heavy else 11, pal)
	particles.spawn_sparks(x, y, -kb_dir * 0.4, 6, "amber")

	if hp <= 0:
		alive = false
		kills += 1
		respawn_timer = 4.5
		audio.play_explode()
		particles.spawn_shockwave(x, y + 4.0)
		particles.spawn_debris(x, y, 12)
		particles.spawn_sparks(x, y, 0.0, 22, "amber")
		return {"hitstop": 0.085, "shake": 0.20, "killed": true}

	audio.play_hit(heavy)
	return {"hitstop": 0.065 if heavy else 0.04, "shake": 0.14 if heavy else 0.08, "killed": false}

func get_light() -> Dictionary:
	if not alive:
		return {}
	return {
		"x": x + float(facing) * 8.0,
		"y": y + 2.0,
		"radius": 64.0 if alert else 46.0,
		"stretch_y": 0.9,
		"color": Vector3(1.0, 0.26, 0.42) if alert else Vector3(1.0, 0.62, 0.22),
		"intensity": 1.4 if hit_flash > 0.0 else (0.65 if alert else 0.38),
	}

func draw_shadow(ci: CanvasItem, white_tex: Texture2D) -> void:
	if not alive:
		return
	var height := maxf(0.0, LevelData.FLOOR_Y - y)
	var sw := maxf(6.0, roundf(16.0 - height * 0.12))
	var sa := maxf(0.14, 0.44 - height * 0.004)
	ci.draw_texture_rect(white_tex, Rect2(roundf(x - sw * 0.5), 189.0, sw, 4.0), false, Color(0.02, 0.04, 0.06, sa))

func draw_scanner_cone(ci: CanvasItem) -> void:
	if not alive:
		return
	var sweep := sin(hover_time * (5.2 if alert else 1.7)) * 6.0
	var ex := x + float(facing) * 7.0
	var ey := y + 1.0
	var tip_x := ex + float(facing) * 32.0
	var col := CONE_ALERT if alert else CONE_AMBER
	DrawUtil.poly_quad(ci, ex, ey - 1.0, tip_x, ey + 10.0 + sweep, tip_x, ey + 24.0 + sweep, ex, ey + 2.0, col)

func draw_opaque(ci: CanvasItem, is_meta: bool) -> void:
	if not alive:
		return
	var cx := roundf(x)
	var cy := roundf(y)
	var dir := float(facing)
	var flash := hit_flash > 0.0

	var tag_col := Color(0.7, 0.9, 1.0, 1.0) if flash else Color(0.0, 0.0, 0.0, 1.0)
	var c_dark := Color.WHITE if flash else CHASSIS_DARK
	var c_mid := Color.WHITE if flash else CHASSIS_MID
	var c_hi := Color.WHITE if flash else CHASSIS_HI

	# Antenna & beacon
	DrawUtil.rect(ci, cx - dir * 3.0, cy - 10.0, 1.0, 4.0, Color(0.0, 0.0, 0.0, 1.0) if is_meta else OUTLINE)
	var blink := sin(hover_time * 6.0) > 0.35
	if blink or alert:
		var bc := (EYE_ALERT_EM if alert else EYE_AMBER_EM) if is_meta else (EYE_ALERT if alert else EYE_AMBER)
		DrawUtil.rect(ci, cx - dir * 3.0, cy - 11.0, 2.0, 1.0, bc)

	# 1px dark silhouette outline (tagged A=1.0 for rim-light)
	DrawUtil.rect(ci, cx - 8.0, cy - 5.0, 16.0, 9.0, Color(0.0, 0.0, 0.0, 1.0) if is_meta else OUTLINE)
	DrawUtil.rect(ci, cx - 6.0, cy - 6.0, 12.0, 11.0, Color(0.0, 0.0, 0.0, 1.0) if is_meta else OUTLINE)

	# Armored chassis
	DrawUtil.rect(ci, cx - 7.0, cy - 4.0, 14.0, 7.0, tag_col if is_meta else c_dark)
	DrawUtil.rect(ci, cx - 5.0, cy - 5.0, 10.0, 6.0, tag_col if is_meta else c_mid)
	DrawUtil.rect(ci, cx - 4.0, cy - 5.0, 8.0, 1.0, tag_col if is_meta else c_hi)

	# Stabilizer fin
	DrawUtil.rect(ci, cx - dir * 9.0, cy - 3.0, 2.0, 4.0, tag_col if is_meta else c_dark)

	# Glowing scanner visor eye
	var eye_x := cx + (3.0 if facing > 0 else -6.0)
	DrawUtil.rect(ci, eye_x - 1.0, cy - 2.0, 5.0, 4.0, Color(0.0, 0.0, 0.0, 1.0) if is_meta else OUTLINE)
	var eye_col := (EYE_ALERT_EM if alert else EYE_AMBER_EM) if is_meta else (Color.WHITE if flash else (EYE_ALERT if alert else EYE_AMBER))
	DrawUtil.rect(ci, eye_x, cy - 1.0, 3.0, 2.0, eye_col)

	# Dual micro-thruster flames
	var flame_h := 2.0 + float(int(floorf(hover_time * 24.0)) % 2)
	var tc := THRUST_EM if is_meta else THRUST_CYAN
	DrawUtil.rect(ci, cx - 4.0, cy + 4.0, 2.0, flame_h, tc)
	DrawUtil.rect(ci, cx + 2.0, cy + 4.0, 2.0, flame_h, tc)

	# Diegetic pixel HP pips (shown after taking damage)
	if hp_show_timer > 0.0 and hp < max_hp:
		var bw := float(max_hp * 4 + 2)
		var bx := cx - roundf(bw * 0.5)
		var by := cy - 15.0
		if not is_meta:
			DrawUtil.rect(ci, bx, by, bw, 3.0, HP_BG)
		for i in range(max_hp):
			if i < hp:
				DrawUtil.rect(ci, bx + 1.0 + float(i * 4), by + 1.0, 3.0, 1.0, HP_EM if is_meta else HP_FILL)
