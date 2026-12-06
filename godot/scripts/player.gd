class_name CyberPlayer
extends RefCounted

## Exact 1:1 port of Round 1.8 src/game/player.js:
## - 3-6px overlapping anatomical slices + parent-child hierarchical zero-tear pivot rig
## - 14+ Metroidvania states (idle/blink, run, skid, crouch, slide, jump, 360 double_jump,
##   fall, land, wall_slide + wall-jump, climb, dash, 3-hit combo, air_slash, plunge, plunge_land, hack)
## - 6-node Verlet trailing scarf + grounded Bayer contact shadow
## - Outlined articulated cyber-arm + curved tapered plasma katana + 10-frame fading smear ribbon

const OUTLINE := Color("#060b10")
const ARM_DARK := Color("#131d26")
const ARM_MID := Color("#213241")
const ARM_HI := Color("#344e63")
const ARM_CUFF := Color("#28f0ff")
const ARM_CUFF_EM := Color(0.24, 0.94, 1.0, 0.0)
const HAND_COL := Color("#b88970")

const SCARF_DARK := Color("#111a22")
const SCARF_MID := Color("#1d2d3b")
const SCARF_RIM := Color("#2d485d")

const HILT_DARK := Color("#0f161e")
const GUARD_COL := Color("#58788f")
const BLADE_CORE := Color("#f0ffff")
const BLADE_CYAN := Color("#28f0ff")
const BLADE_CYAN_EM := Vector3(0.38, 1.0, 1.0)
const SMEAR_CYAN_HI := Color("#94fbff")
const SMEAR_CYAN_MID := Color("#20e8ff")
const SMEAR_CYAN_TAIL := Color("#0f7c9e")

const BLADE_MAG_CORE := Color("#ffeaf7")
const BLADE_MAG := Color("#ff3d96")
const BLADE_MAG_EM := Vector3(1.0, 0.30, 0.68)
const SMEAR_MAG_HI := Color("#ff9fd1")
const SMEAR_MAG_MID := Color("#ff3d96")
const SMEAR_MAG_TAIL := Color("#8c1b54")

const PARTS := {
	"head_hood": {"sx": 0.0, "sy": 0.0, "sw": 32.0, "sh": 19.0, "lx": -16.0, "ly": -16.0},
	"upper_torso": {"sx": 0.0, "sy": 15.0, "sw": 32.0, "sh": 23.0, "lx": -16.0, "ly": -22.0},
	"coat_tail": {"sx": 0.0, "sy": 32.0, "sw": 32.0, "sh": 12.0, "lx": -16.0, "ly": -5.0},
	"left_leg": {"sx": 6.0, "sy": 39.0, "sw": 11.0, "sh": 15.0, "lx": -10.0, "ly": 2.0},
	"right_leg": {"sx": 17.0, "sy": 39.0, "sw": 12.0, "sh": 15.0, "lx": 1.0, "ly": 2.0},
}

var x := 156.0
var y := 191.0
var vx := 0.0
var vy := 0.0
var w := 14.0
var h := 50.0
var facing := 1

var max_hp := 5
var hp := 5
var max_energy := 100.0
var energy := 100.0

var on_ground := true
var on_metal := false
var on_ladder := false
var wall_slide_dir := 0
var wall_jump_lock := 0.0

var coyote_timer := 0.0
var jump_buffer := 0.0
var double_jump_available := true
var double_jump_anim_timer := 0.0

var crouching := false
var slide_timer := 0.0
var skid_timer := 0.0
var land_timer := 0.0
var hard_land := false

var dash_timer := 0.0
var dash_cooldown := 0.0
var afterimage_timer := 0.0

var slash_timer := 0.0
var slash_duration := 0.24
var slash_cooldown := 0.0
var combo_step := 0
var combo_window := 0.0
var attack_id := 0
var air_slash := false
var plunge_active := false
var plunge_land_timer := 0.0
var glint_fired := false

var hack_timer := 0.0
var hack_target_x := 156.0

var anim_time := 0.0
var step_accum := 0.0
var state := "idle"
var shake_timer := 0.0

var audio: AudioSynth
var particles: ParticleSim
var afterimages: Array[Dictionary] = []
var blade_trail: Array[Dictionary] = []
var scarf: Array[Vector2] = []
var rig: Dictionary = {}

func _init(sx: float, sy: float, a: AudioSynth, p: ParticleSim) -> void:
	x = sx
	y = sy
	hack_target_x = sx
	audio = a
	particles = p
	for i in range(6):
		scarf.append(Vector2(x - 4.0 - float(i) * 1.2, y - 37.0 + float(i) * 2.2))
	rig = compute_rig()

static func _ease_out_cubic(t: float) -> float:
	var u := 1.0 - clampf(t, 0.0, 1.0)
	return 1.0 - u * u * u

static func _rect_overlap(ax: float, ay: float, aw: float, ah: float, bx: float, by: float, bw: float, bh: float) -> bool:
	return ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by

func in_puddle_zone() -> bool:
	if not on_ground or on_metal:
		return false
	if absf(y - LevelData.FLOOR_Y) <= 2.0:
		return (x >= 68.0 and x <= 145.0) or (x >= 334.0 and x <= 452.0)
	if absf(y - LevelData.UPPER_Y) <= 2.0:
		return x >= 342.0 and x <= 406.0
	return false

func restore_vitals() -> void:
	hp = max_hp
	energy = max_energy

func start_hack(target_x: float) -> void:
	facing = 1 if target_x >= x else -1
	hack_target_x = target_x
	hack_timer = 0.65
	vx = 0.0
	restore_vitals()

func get_attack_hitbox() -> Dictionary:
	if plunge_active:
		return {
			"id": attack_id,
			"x": x - 14.0,
			"y": y - 16.0,
			"w": 28.0,
			"h": 32.0,
			"damage": 2,
			"is_magenta": false,
			"is_uppercut": false,
		}
	if rig.is_empty() or not bool(rig["is_strike"]) or slash_timer <= 0.0:
		return {}
	var reach := 46.0 if combo_step == 3 else 38.0
	var hx := (x - 4.0) if facing > 0 else (x - reach + 4.0)
	return {
		"id": attack_id,
		"x": hx,
		"y": y - (56.0 if combo_step == 2 else 48.0),
		"w": reach,
		"h": 50.0 if combo_step == 2 else 42.0,
		"damage": 2 if combo_step == 3 else 1,
		"is_magenta": combo_step == 2,
		"is_uppercut": combo_step == 2,
	}

func update(dt: float, inp: Dictionary, level: LevelData) -> void:
	anim_time += dt
	if dash_timer <= 0.0 and slide_timer <= 0.0:
		energy = minf(max_energy, energy + dt * 36.0)

	if dash_cooldown > 0.0:
		dash_cooldown -= dt
	if slash_cooldown > 0.0:
		slash_cooldown -= dt
	if slash_timer > 0.0:
		slash_timer -= dt
	if combo_window > 0.0:
		combo_window -= dt
	elif slash_timer <= 0.0:
		combo_step = 0
	if shake_timer > 0.0:
		shake_timer -= dt
	if skid_timer > 0.0:
		skid_timer -= dt
	if land_timer > 0.0:
		land_timer -= dt
	if plunge_land_timer > 0.0:
		plunge_land_timer -= dt
	if double_jump_anim_timer > 0.0:
		double_jump_anim_timer -= dt
	if wall_jump_lock > 0.0:
		wall_jump_lock -= dt

	if hack_timer > 0.0:
		hack_timer -= dt
		if randf() < 0.45:
			particles.spawn_hack_bits(x + float(facing) * 12.0, y - 38.0, hack_target_x, y - 30.0)

	for i in range(afterimages.size() - 1, -1, -1):
		afterimages[i]["life"] -= dt
		if afterimages[i]["life"] <= 0.0:
			afterimages.remove_at(i)

	for i in range(blade_trail.size() - 1, -1, -1):
		blade_trail[i]["life"] -= dt
		if blade_trail[i]["life"] <= 0.0:
			blade_trail.remove_at(i)

	var left_h: bool = inp["left"]
	var right_h: bool = inp["right"]
	var up_h: bool = inp["up"]
	var down_h: bool = inp["down"]
	var jump_h: bool = inp["jump_held"]
	var jump_p: bool = inp["jump_pressed"]
	var dash_p: bool = inp["dash_pressed"]
	var slash_p: bool = inp["slash_pressed"]

	var move_dir := 0 if wall_jump_lock > 0.0 else ((1 if right_h else 0) - (1 if left_h else 0))

	if on_ground and dash_timer <= 0.0 and slide_timer <= 0.0 and slash_timer <= 0.0 and move_dir != 0 and move_dir != facing and absf(vx) > 75.0:
		skid_timer = 0.12
		particles.spawn_splash(x, y, 4)

	if move_dir != 0 and dash_timer <= 0.0 and slide_timer <= 0.0 and slash_timer <= 0.0:
		facing = move_dir

	if jump_p:
		jump_buffer = 0.10
	elif jump_buffer > 0.0:
		jump_buffer -= dt

	if on_ground:
		coyote_timer = 0.10
		double_jump_available = true
	elif coyote_timer > 0.0:
		coyote_timer -= dt

	var lad := level.ladder
	var touching_ladder := _rect_overlap(x - 5.0, y - h, 10.0, h, lad["x"], lad["y"], lad["w"], lad["h"])
	if touching_ladder and (up_h or (not on_ground and down_h)):
		if not on_ladder:
			on_ladder = true
			plunge_active = false
			double_jump_available = true
			vx = 0.0
			vy = 0.0
	if not touching_ladder:
		on_ladder = false

	crouching = on_ground and not on_ladder and down_h and slide_timer <= 0.0 and dash_timer <= 0.0 and slash_timer <= 0.0

	# Cyber-slide vs Standing Dash
	if (dash_p or (crouching and jump_p)) and dash_cooldown <= 0.0 and slide_timer <= 0.0 and dash_timer <= 0.0 and energy >= 18.0:
		slash_timer = 0.0
		energy = maxf(0.0, energy - 28.0)
		if crouching:
			slide_timer = 0.26
			dash_cooldown = 0.36
			jump_buffer = 0.0
			afterimage_timer = 0.0
			vx = float(facing) * 275.0
			vy = 0.0
			audio.play_dash(true)
			particles.spawn_splash(x, y, 7)
			particles.spawn_sparks(x, y - 6.0, float(-facing), 7, "cyan")
		else:
			on_ladder = false
			plunge_active = false
			dash_timer = 0.14
			dash_cooldown = 0.40
			afterimage_timer = 0.0
			vy = 0.0
			vx = float(facing) * 312.0
			audio.play_dash(false)
			particles.spawn_sparks(x, y - 24.0, float(-facing), 8, "cyan")

	# 3-phase physical cyber-katana attacks
	if slash_p and slash_cooldown <= 0.0 and not on_ladder:
		attack_id += 1
		glint_fired = false
		blade_trail.clear()
		if not on_ground and down_h and not plunge_active:
			plunge_active = true
			air_slash = false
			dash_timer = 0.0
			vy = 365.0
			vx *= 0.25
			slash_duration = 0.32
			slash_timer = 0.32
			slash_cooldown = 0.26
			audio.play_slash(2)
		elif not on_ground:
			air_slash = true
			combo_step = 1
			slash_duration = 0.23
			slash_timer = 0.23
			slash_cooldown = 0.23
			vy = minf(vy, 22.0)
			audio.play_slash(1)
			particles.spawn_sparks(x + float(facing) * 24.0, y - 28.0, float(facing), 8, "cyan")
		else:
			air_slash = false
			combo_step = (combo_step % 3) + 1
			slash_duration = 0.35 if combo_step == 3 else (0.26 if combo_step == 2 else 0.25)
			slash_timer = slash_duration
			combo_window = slash_duration + 0.34
			slash_cooldown = 0.35 if combo_step == 3 else 0.19
			shake_timer = 0.13 if combo_step == 3 else 0.05
			energy = maxf(0.0, energy - (16.0 if combo_step == 3 else 6.0))
			vx = float(facing) * (132.0 if combo_step == 3 else 74.0)
			audio.play_slash(combo_step)
			var pal := "magenta" if combo_step == 2 else "cyan"
			particles.spawn_sparks(x + float(facing) * 26.0, y - 26.0, float(facing), 16 if combo_step == 3 else 9, pal)

	h = 30.0 if (crouching or slide_timer > 0.0 or plunge_land_timer > 0.0) else 50.0

	if dash_timer > 0.0:
		dash_timer -= dt
		afterimage_timer -= dt
		if afterimage_timer <= 0.0:
			afterimages.append({"x": x, "y": y, "facing": facing, "angle": 0.28, "crouch": false, "life": 0.20, "max_life": 0.20})
			afterimage_timer = 0.032
	elif slide_timer > 0.0:
		slide_timer -= dt
		vx *= pow(0.25, dt * 2.4)
		vy += 780.0 * dt
		afterimage_timer -= dt
		if afterimage_timer <= 0.0:
			afterimages.append({"x": x, "y": y, "facing": facing, "angle": -0.78, "crouch": true, "life": 0.18, "max_life": 0.18})
			particles.spawn_splash(x, y, 3)
			afterimage_timer = 0.042
	elif on_ladder:
		var climb_dir := (1 if down_h else 0) - (1 if up_h else 0)
		vy = float(climb_dir) * 102.0
		vx = float(move_dir) * 55.0
		if move_dir == 0:
			var lad_center: float = lad["x"] + lad["w"] * 0.5
			x += (lad_center - x) * minf(1.0, dt * 12.0)
		if jump_buffer > 0.0:
			on_ladder = false
			vy = -265.0
			jump_buffer = 0.0
			double_jump_available = true
			audio.play_jump(false)
	else:
		var max_speed := 0.0 if (crouching or plunge_land_timer > 0.0) else 128.0
		var accel := 1050.0 if on_ground else 720.0
		var decel := 1280.0 if on_ground else 460.0
		if move_dir != 0 and not crouching and slash_timer <= 0.0 and plunge_land_timer <= 0.0:
			vx += float(move_dir) * accel * dt
			if absf(vx) > max_speed:
				vx = signf(vx) * max_speed
		else:
			var drop := decel * dt
			if absf(vx) <= drop:
				vx = 0.0
			else:
				vx -= signf(vx) * drop

		if not plunge_active:
			vy += 780.0 * dt
			if wall_slide_dir != 0 and vy > 48.0:
				vy = 48.0
				if randf() < 0.28:
					particles.spawn_sparks(x + float(wall_slide_dir) * 7.0, y - 26.0, float(-wall_slide_dir), 1, "amber")
			elif vy > 360.0:
				vy = 360.0

		if jump_buffer > 0.0:
			if coyote_timer > 0.0:
				vy = -295.0
				on_ground = false
				coyote_timer = 0.0
				jump_buffer = 0.0
				audio.play_jump(false)
				particles.spawn_splash(x, y, 5)
			elif wall_slide_dir != 0:
				vx = float(-wall_slide_dir) * 190.0
				vy = -275.0
				facing = -wall_slide_dir
				wall_jump_lock = 0.12
				wall_slide_dir = 0
				jump_buffer = 0.0
				double_jump_available = true
				audio.play_wall_kick()
				particles.spawn_sparks(x, y - 24.0, float(facing), 7, "cyan")
			elif double_jump_available:
				double_jump_available = false
				double_jump_anim_timer = 0.28
				plunge_active = false
				vy = -265.0
				jump_buffer = 0.0
				audio.play_jump(true)
				particles.spawn_thruster_ring(x, y - 3.0)

		if not jump_h and vy < -80.0 and double_jump_anim_timer <= 0.0:
			vy *= 0.58

	# Move & collide X
	x += vx * dt
	wall_slide_dir = 0
	for s in level.solids:
		if bool(s["one_way"]):
			continue
		var sx: float = s["x"]
		var sy: float = s["y"]
		var sw: float = s["w"]
		var sh: float = s["h"]
		if _rect_overlap(x - w * 0.5, y - h, w, h, sx, sy, sw, sh):
			if vx > 0.0:
				x = sx - w * 0.5
				if not on_ground and right_h and vy > 0.0:
					wall_slide_dir = 1
			elif vx < 0.0:
				x = sx + sw + w * 0.5
				if not on_ground and left_h and vy > 0.0:
					wall_slide_dir = -1
			vx = 0.0
		elif not on_ground and vy > 0.0:
			if right_h and absf((x + w * 0.5) - sx) <= 1.5 and y > sy + 4.0 and y - h < sy + sh:
				wall_slide_dir = 1
			elif left_h and absf((x - w * 0.5) - (sx + sw)) <= 1.5 and y > sy + 4.0 and y - h < sy + sh:
				wall_slide_dir = -1

	# Move & collide Y
	var prev_y := y
	var pre_landing_vy := vy
	var was_on_ground := on_ground
	y += vy * dt
	on_ground = false
	on_metal = false

	for s in level.solids:
		var sx: float = s["x"]
		var sy: float = s["y"]
		var sw: float = s["w"]
		var sh: float = s["h"]
		if bool(s["one_way"]):
			if on_ladder or vy < 0.0 or (down_h and on_ground):
				continue
			if prev_y <= sy + 4.0 and y >= sy and x + w * 0.5 > sx and x - w * 0.5 < sx + sw:
				y = sy
				vy = 0.0
				on_ground = true
				on_metal = String(s["material"]) == "metal"
			continue
		if _rect_overlap(x - w * 0.5, y - h, w, h, sx, sy, sw, sh):
			if vy > 0.0:
				y = sy
				vy = 0.0
				on_ground = true
				on_metal = String(s["material"]) == "metal"
			elif vy < 0.0:
				y = sy + sh + h
				vy = 0.0

	if not was_on_ground and on_ground:
		if plunge_active:
			plunge_active = false
			slash_timer = 0.0
			plunge_land_timer = 0.24
			land_timer = 0.24
			hard_land = true
			shake_timer = 0.16
			audio.play_plunge_slam()
			particles.spawn_shockwave(x, y)
		else:
			hard_land = pre_landing_vy > 260.0
			land_timer = 0.12 if hard_land else 0.08
			audio.play_land(hard_land)
			particles.spawn_splash(x, y, 7 if hard_land else 4)

	if on_ground and absf(vx) > 25.0 and slide_timer <= 0.0:
		step_accum += absf(vx) * dt
		if step_accum >= 29.0:
			step_accum = 0.0
			var puddle := in_puddle_zone()
			audio.play_step(on_metal, puddle)
			if puddle:
				particles.spawn_splash(x, y, 3)
	else:
		step_accum = 20.0

	if plunge_active:
		state = "plunge"
	elif plunge_land_timer > 0.0:
		state = "plunge_land"
	elif slash_timer > 0.0:
		state = "air_slash" if air_slash else ("slash%d" % maxi(1, combo_step))
	elif slide_timer > 0.0:
		state = "slide"
	elif dash_timer > 0.0:
		state = "dash"
	elif hack_timer > 0.0 and on_ground and absf(vx) < 10.0:
		state = "hack"
	elif on_ladder:
		state = "climb"
	elif wall_slide_dir != 0:
		state = "wall_slide"
	elif not on_ground:
		state = "double_jump" if double_jump_anim_timer > 0.0 else ("jump" if vy < 0.0 else "fall")
	elif crouching:
		state = "crouch"
	elif land_timer > 0.0:
		state = "land"
	elif skid_timer > 0.0:
		state = "skid"
	elif absf(vx) > 15.0:
		state = "run"
	else:
		state = "idle"

	rig = compute_rig()

	# Record persistent 10-frame (0.16s) curved blade smear ribbon during strike frames
	if bool(rig["has_weapon"]):
		var geom := compute_weapon_geom(rig)
		if bool(rig["is_windup"]) and not glint_fired:
			glint_fired = true
			particles.spawn_glint(geom["guard_x"], geom["guard_y"], "magenta" if bool(rig["is_magenta"]) else "cyan")
		if bool(rig["is_strike"]):
			blade_trail.append({
				"gx": geom["guard_x"],
				"gy": geom["guard_y"],
				"mx": geom["mid_x"],
				"my": geom["mid_y"],
				"tx": geom["tip_x"],
				"ty": geom["tip_y"],
				"is_magenta": bool(rig["is_magenta"]),
				"life": 0.16,
				"max_life": 0.16,
			})
			if blade_trail.size() > 10:
				blade_trail.pop_front()

	# Update 6-node Verlet trailing scarf
	scarf[0] = Vector2(float(rig["neck_x"]) - float(facing) * 5.0, float(rig["neck_y"]) + 1.0)
	var moving_fast := absf(vx) > 30.0 or not on_ground or slash_timer > 0.0
	for i in range(1, scarf.size()):
		var prev := scarf[i - 1]
		var cur := scarf[i]
		var drag_x := -float(facing) * (4.2 if (state == "dash" or state == "slide") else (2.6 if moving_fast else 0.65))
		var lift_y := -1.4 if vy > 80.0 else (2.8 if vy < -80.0 else (0.9 if moving_fast else 2.3))
		var flutter := sin(anim_time * (11.0 if moving_fast else 3.2) - float(i) * 0.9) * (0.9 if moving_fast else 0.25)
		var k := minf(1.0, dt * 18.0)
		scarf[i] = Vector2(
			cur.x + (prev.x + drag_x - cur.x) * k,
			cur.y + (prev.y + lift_y + flutter - cur.y) * k
		)

func compute_rig() -> Dictionary:
	var dir := float(facing)
	var hip_x := x
	var hip_y := y - 16.0

	var whole_body_angle := 0.0
	var torso_angle := 0.0
	var head_angle := 0.0
	var tail_angle := 0.0
	var leg_l_angle := 0.0
	var leg_r_angle := 0.0
	var em_boost := 1.0

	var has_weapon := false
	var is_windup := false
	var is_strike := false
	var is_magenta := false
	var arm_angle := 0.35
	var blade_angle := 0.25
	var blade_length := 27.0

	var run_phase := fposmod(anim_time * 13.0, TAU)

	match state:
		"idle":
			hip_y += 1.0 if sin(anim_time * 2.4) > 0.65 else 0.0
			tail_angle = sin(anim_time * 2.0) * 0.03
			var blink_cycle := fposmod(anim_time, 4.6)
			em_boost = 0.35 if blink_cycle > 4.42 else (0.96 + sin(anim_time * 3.0) * 0.12)
		"run":
			var s := sin(run_phase)
			hip_y += absf(s) * -2.0
			torso_angle = 0.14
			head_angle = 0.06
			tail_angle = -0.18 + sin(run_phase * 2.0) * 0.06
			leg_l_angle = s * 0.44
			leg_r_angle = -s * 0.44
		"skid":
			hip_y += 2.0
			torso_angle = -0.22
			head_angle = -0.14
			tail_angle = 0.12
			leg_l_angle = -0.26
			leg_r_angle = 0.34
		"crouch":
			hip_y += 10.0
			torso_angle = 0.26
			head_angle = 0.05
			tail_angle = 0.18
			leg_l_angle = 0.35
			leg_r_angle = -0.35
		"slide":
			hip_y += 7.0
			whole_body_angle = -0.78
			leg_l_angle = -0.28
			leg_r_angle = 0.42
			tail_angle = -0.15
		"jump":
			hip_y -= 1.0
			torso_angle = 0.08
			leg_l_angle = 0.26
			leg_r_angle = -0.32
			tail_angle = -0.18
		"double_jump":
			var p := 1.0 - double_jump_anim_timer / 0.28
			whole_body_angle = p * TAU
			torso_angle = 0.25
			leg_l_angle = 0.42
			leg_r_angle = -0.36
			em_boost = 1.4
		"fall":
			torso_angle = -0.06
			leg_l_angle = 0.18
			leg_r_angle = -0.22
			tail_angle = -0.28
		"land":
			hip_y += 6.0 if hard_land else 3.0
			torso_angle = 0.22 if hard_land else 0.12
			leg_l_angle = 0.28
			leg_r_angle = -0.28
		"wall_slide":
			torso_angle = -0.10
			leg_l_angle = 0.28
			leg_r_angle = -0.16
			tail_angle = -0.20
		"climb":
			var cs := sin(anim_time * 11.0) if absf(vy) > 5.0 else 0.0
			hip_y += absf(cs) * -1.0
			leg_l_angle = cs * 0.26
			leg_r_angle = -cs * 0.26
		"dash":
			hip_y += 3.0
			torso_angle = 0.32
			head_angle = 0.14
			tail_angle = -0.36
			leg_l_angle = 0.38
			leg_r_angle = -0.38
			em_boost = 1.45
		"hack":
			torso_angle = 0.10
			head_angle = 0.05
			em_boost = 1.65
		"plunge":
			has_weapon = true
			torso_angle = 0.24
			head_angle = 0.12
			leg_l_angle = 0.20
			leg_r_angle = -0.18
			tail_angle = -0.35
			arm_angle = 1.38
			blade_angle = 1.57
			blade_length = 29.0
			is_strike = true
			em_boost = 1.5
		"plunge_land":
			has_weapon = true
			hip_y += 10.0
			torso_angle = 0.34
			head_angle = 0.18
			leg_l_angle = 0.40
			leg_r_angle = -0.36
			arm_angle = 1.10
			blade_angle = 1.57
			blade_length = 26.0
			em_boost = 1.3
		"slash1", "air_slash":
			has_weapon = true
			var p := 1.0 - slash_timer / slash_duration
			em_boost = 1.38
			if p < 0.24:
				is_windup = true
				var t := p / 0.24
				torso_angle = lerpf(0.0, -0.22, t)
				head_angle = lerpf(0.0, -0.10, t)
				leg_l_angle = -0.18 * t
				leg_r_angle = 0.24 * t
				arm_angle = lerpf(-0.35, -2.35, t)
				blade_angle = arm_angle - 0.35
			elif p < 0.62:
				is_strike = true
				var t := _ease_out_cubic((p - 0.24) / 0.38)
				torso_angle = lerpf(-0.22, 0.35, t)
				head_angle = lerpf(-0.10, 0.16, t)
				leg_l_angle = lerpf(-0.18, 0.38, t)
				leg_r_angle = lerpf(0.24, -0.34, t)
				tail_angle = -0.28
				arm_angle = lerpf(-2.35, 0.26, t)
				blade_angle = arm_angle + 0.16
			else:
				var t := (p - 0.62) / 0.38
				torso_angle = lerpf(0.35, 0.08, t)
				head_angle = lerpf(0.16, 0.04, t)
				leg_l_angle = lerpf(0.38, 0.10, t)
				leg_r_angle = lerpf(-0.34, -0.10, t)
				arm_angle = lerpf(0.26, 0.56, t)
				blade_angle = arm_angle + 0.20
		"slash2":
			has_weapon = true
			is_magenta = true
			var p := 1.0 - slash_timer / slash_duration
			em_boost = 1.48
			if p < 0.22:
				is_windup = true
				var t := p / 0.22
				hip_y += 4.0 * t
				torso_angle = lerpf(0.08, 0.28, t)
				leg_l_angle = 0.25 * t
				leg_r_angle = -0.25 * t
				arm_angle = lerpf(0.55, 1.48, t)
				blade_angle = arm_angle + 0.22
			elif p < 0.62:
				is_strike = true
				var t := _ease_out_cubic((p - 0.22) / 0.40)
				hip_y += lerpf(4.0, -2.0, t)
				torso_angle = lerpf(0.28, -0.24, t)
				head_angle = lerpf(0.10, -0.12, t)
				leg_l_angle = lerpf(0.25, -0.22, t)
				leg_r_angle = lerpf(-0.25, 0.26, t)
				arm_angle = lerpf(1.48, -1.62, t)
				blade_angle = arm_angle - 0.16
			else:
				var t := (p - 0.62) / 0.38
				torso_angle = lerpf(-0.24, 0.0, t)
				arm_angle = lerpf(-1.62, -1.15, t)
				blade_angle = arm_angle - 0.15
		"slash3":
			has_weapon = true
			blade_length = 34.0
			var p := 1.0 - slash_timer / slash_duration
			em_boost = 1.65
			if p < 0.25:
				is_windup = true
				var t := p / 0.25
				hip_y += 1.0 * t
				torso_angle = lerpf(0.0, -0.32, t)
				head_angle = lerpf(0.0, -0.16, t)
				leg_l_angle = -0.26 * t
				leg_r_angle = 0.30 * t
				arm_angle = lerpf(-1.15, -2.52, t)
				blade_angle = arm_angle - 0.32
			elif p < 0.60:
				is_strike = true
				var t := _ease_out_cubic((p - 0.25) / 0.35)
				hip_y += lerpf(1.0, 5.0, t)
				torso_angle = lerpf(-0.32, 0.48, t)
				head_angle = lerpf(-0.16, 0.22, t)
				leg_l_angle = lerpf(-0.26, 0.46, t)
				leg_r_angle = lerpf(0.30, -0.42, t)
				tail_angle = -0.36
				arm_angle = lerpf(-2.52, 0.56, t)
				blade_angle = arm_angle + 0.14
			else:
				var t := (p - 0.60) / 0.40
				hip_y += lerpf(5.0, 3.0, t)
				torso_angle = lerpf(0.48, 0.22, t)
				leg_l_angle = lerpf(0.46, 0.26, t)
				leg_r_angle = lerpf(-0.42, -0.22, t)
				arm_angle = lerpf(0.56, 0.74, t)
				blade_angle = arm_angle + 0.16

	var total_torso := torso_angle + whole_body_angle
	var total_head := head_angle + total_torso
	var total_tail := tail_angle + whole_body_angle
	var total_leg_l := leg_l_angle + whole_body_angle
	var total_leg_r := leg_r_angle + whole_body_angle

	var neck_x := hip_x + dir * 21.0 * sin(total_torso)
	var neck_y := hip_y - 21.0 * cos(total_torso)
	var sh_x := hip_x + dir * (2.0 * cos(total_torso) + 17.0 * sin(total_torso))
	var sh_y := hip_y + 2.0 * sin(total_torso) - 17.0 * cos(total_torso)

	return {
		"hip_x": hip_x, "hip_y": hip_y,
		"neck_x": neck_x, "neck_y": neck_y,
		"sh_x": sh_x, "sh_y": sh_y,
		"total_torso": total_torso,
		"total_head": total_head,
		"total_tail": total_tail,
		"total_leg_l": total_leg_l,
		"total_leg_r": total_leg_r,
		"em_boost": em_boost,
		"has_weapon": has_weapon,
		"is_windup": is_windup,
		"is_strike": is_strike,
		"is_magenta": is_magenta,
		"arm_angle": arm_angle,
		"blade_angle": blade_angle,
		"blade_length": blade_length,
	}

func compute_weapon_geom(r: Dictionary) -> Dictionary:
	var dir := float(facing)
	var arm_a: float = r["arm_angle"]
	var blade_a: float = r["blade_angle"]
	var blade_len: float = r["blade_length"]
	var sh_x: float = r["sh_x"]
	var sh_y: float = r["sh_y"]

	var elbow_ang := arm_a + 0.24
	var fore_ang := arm_a - 0.14
	var elbow_x := sh_x + dir * cos(elbow_ang) * 7.5
	var elbow_y := sh_y + sin(elbow_ang) * 7.5
	var hand_x := elbow_x + dir * cos(fore_ang) * 7.5
	var hand_y := elbow_y + sin(fore_ang) * 7.5

	var bx := dir * cos(blade_a)
	var by := sin(blade_a)
	var curve_sign := 1.0 if bool(r["is_magenta"]) else -1.0
	var nx := -by * curve_sign
	var ny := bx * curve_sign

	var hilt_x := hand_x - bx * 6.0
	var hilt_y := hand_y - by * 6.0
	var guard_x := hand_x + bx * 2.0
	var guard_y := hand_y + by * 2.0
	var mid_x := guard_x + bx * (blade_len * 0.56) + nx * 1.4
	var mid_y := guard_y + by * (blade_len * 0.56) + ny * 1.4
	var tip_x := guard_x + bx * blade_len + nx * 3.2
	var tip_y := guard_y + by * blade_len + ny * 3.2

	return {
		"elbow_x": elbow_x, "elbow_y": elbow_y,
		"hand_x": hand_x, "hand_y": hand_y,
		"fore_ang": fore_ang, "bx": bx, "by": by,
		"hilt_x": hilt_x, "hilt_y": hilt_y,
		"guard_x": guard_x, "guard_y": guard_y,
		"mid_x": mid_x, "mid_y": mid_y,
		"tip_x": tip_x, "tip_y": tip_y,
	}

func draw_shadow(ci: CanvasItem, white_tex: Texture2D) -> void:
	var shadow_y := LevelData.UPPER_Y if (x >= 234.0 and x <= 448.0 and y <= LevelData.UPPER_Y + 4.0) else LevelData.FLOOR_Y
	var height_above := maxf(0.0, shadow_y - y)
	if height_above < 110.0:
		var sc := maxf(0.35, 1.0 - height_above / 120.0)
		var sw := roundf((28.0 if state == "slide" else 20.0) * sc)
		ci.draw_texture_rect(
			white_tex,
			Rect2(roundf(x - sw * 0.5), shadow_y - 2.0, sw, 5.0),
			false,
			Color(0.02, 0.04, 0.06, 0.56 * sc)
		)

func draw_scarf(ci: CanvasItem) -> void:
	if state == "idle" or state == "climb":
		return
	for i in range(scarf.size() - 1):
		var a := scarf[i]
		var b := scarf[i + 1]
		var hw := maxf(1.0, 2.5 - float(i) * 0.32)
		DrawUtil.capsule(ci, a.x, a.y, b.x, b.y, hw + 0.8, OUTLINE)
		DrawUtil.capsule(ci, a.x, a.y, b.x, b.y, hw, SCARF_MID if i % 2 == 0 else SCARF_DARK)
		if i >= 2:
			DrawUtil.capsule(ci, a.x, a.y - hw * 0.5, b.x, b.y - hw * 0.5, 0.55, SCARF_RIM)

static func _draw_part_rotated(ci: CanvasItem, tex: Texture2D, pivot_x: float, pivot_y: float, part: Dictionary, angle_rad: float, flip_x: bool, tint: Color) -> void:
	var ang := -angle_rad if flip_x else angle_rad
	var sx_scale := -1.0 if flip_x else 1.0
	ci.draw_set_transform(Vector2(roundf(pivot_x), roundf(pivot_y)), ang, Vector2(sx_scale, 1.0))
	var dst := Rect2(part["lx"], part["ly"], part["sw"], part["sh"])
	var src := Rect2(part["sx"], part["sy"], part["sw"], part["sh"])
	ci.draw_texture_rect_region(tex, dst, src, tint)

func draw_afterimages(ci: CanvasItem, char_tex: Texture2D, is_meta: bool) -> void:
	for a in afterimages:
		var ahx := roundf(a["x"])
		var ahy := roundf(a["y"] - (9.0 if bool(a["crouch"]) else 16.0))
		var af: bool = int(a["facing"]) < 0
		var ratio: float = a["life"] / a["max_life"]
		var tint := Color(0.08, 0.40, 0.45, ratio * 0.45) if is_meta else Color(0.16, 0.88, 1.0, ratio * 0.72)
		var ang: float = a["angle"]
		var nx := ahx + float(a["facing"]) * 21.0 * sin(ang)
		var ny := ahy - 21.0 * cos(ang)
		_draw_part_rotated(ci, char_tex, ahx, ahy, PARTS["coat_tail"], ang, af, tint)
		_draw_part_rotated(ci, char_tex, ahx, ahy, PARTS["upper_torso"], ang, af, tint)
		_draw_part_rotated(ci, char_tex, nx, ny, PARTS["head_hood"], ang, af, tint)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func draw_parts(ci: CanvasItem, char_tex: Texture2D) -> void:
	var flip_x := facing < 0
	var r := rig
	var hx: float = r["hip_x"]
	var hy: float = r["hip_y"]
	var nx: float = r["neck_x"]
	var ny: float = r["neck_y"]
	_draw_part_rotated(ci, char_tex, hx, hy, PARTS["left_leg"], r["total_leg_l"], flip_x, Color.WHITE)
	_draw_part_rotated(ci, char_tex, hx, hy, PARTS["right_leg"], r["total_leg_r"], flip_x, Color.WHITE)
	_draw_part_rotated(ci, char_tex, hx, hy, PARTS["coat_tail"], r["total_tail"], flip_x, Color.WHITE)
	_draw_part_rotated(ci, char_tex, hx, hy, PARTS["upper_torso"], r["total_torso"], flip_x, Color.WHITE)
	_draw_part_rotated(ci, char_tex, nx, ny, PARTS["head_hood"], r["total_head"], flip_x, Color.WHITE)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func draw_smear_trail(ci: CanvasItem, is_meta: bool) -> void:
	if blade_trail.size() < 2:
		return
	var seg_count := blade_trail.size() - 1
	for i in range(seg_count):
		var a := blade_trail[i]
		var b := blade_trail[i + 1]
		var age_ratio: float = (float(i + 1) / float(seg_count)) * (float(b["life"]) / float(b["max_life"]))
		var is_mag: bool = b["is_magenta"]
		var base_col := (
			(SMEAR_MAG_HI if age_ratio > 0.65 else (SMEAR_MAG_MID if age_ratio > 0.35 else SMEAR_MAG_TAIL))
			if is_mag else
			(SMEAR_CYAN_HI if age_ratio > 0.65 else (SMEAR_CYAN_MID if age_ratio > 0.35 else SMEAR_CYAN_TAIL))
		)
		var em_vec := BLADE_MAG_EM if is_mag else BLADE_CYAN_EM
		var outer_a := minf(1.0, age_ratio * 1.15)
		var outer_col := Color(em_vec.x * age_ratio * 0.8, em_vec.y * age_ratio * 0.8, em_vec.z * age_ratio * 0.8, outer_a) if is_meta else Color(base_col.r, base_col.g, base_col.b, outer_a)
		DrawUtil.poly_quad(ci, a["mx"], a["my"], a["tx"], a["ty"], b["tx"], b["ty"], b["mx"], b["my"], outer_col)
		if age_ratio > 0.4:
			var inner_a := age_ratio * 0.55
			var inner_col := Color(em_vec.x * age_ratio * 0.36, em_vec.y * age_ratio * 0.36, em_vec.z * age_ratio * 0.36, inner_a) if is_meta else Color(base_col.r, base_col.g, base_col.b, inner_a)
			DrawUtil.poly_quad(
				ci,
				lerpf(a["gx"], a["mx"], 0.45), lerpf(a["gy"], a["my"], 0.45), a["mx"], a["my"],
				b["mx"], b["my"], lerpf(b["gx"], b["mx"], 0.45), lerpf(b["gy"], b["my"], 0.45),
				inner_col
			)

func draw_weapon_arm(ci: CanvasItem, is_meta: bool) -> void:
	var r := rig
	var dir := float(facing)
	var sh_x: float = r["sh_x"]
	var sh_y: float = r["sh_y"]
	var solid_tag := Color(0.0, 0.0, 0.0, 1.0)

	if state == "hack":
		var ex := sh_x + dir * 7.0
		var ey := sh_y - 2.0
		var hx := ex + dir * 7.0
		var hy := ey - 3.0
		if is_meta:
			DrawUtil.capsule(ci, sh_x, sh_y, ex, ey, 2.8, solid_tag)
			DrawUtil.capsule(ci, ex, ey, hx, hy, 2.5, solid_tag)
			DrawUtil.capsule(ci, hx - dir * 2.0, hy + 0.5, hx, hy, 1.5, ARM_CUFF_EM)
		else:
			DrawUtil.capsule(ci, sh_x, sh_y, ex, ey, 2.8, OUTLINE)
			DrawUtil.capsule(ci, ex, ey, hx, hy, 2.5, OUTLINE)
			DrawUtil.capsule(ci, sh_x, sh_y, ex, ey, 1.9, ARM_MID)
			DrawUtil.capsule(ci, ex, ey, hx, hy, 1.6, ARM_DARK)
			DrawUtil.capsule(ci, hx - dir * 2.0, hy + 0.5, hx, hy, 1.5, ARM_CUFF)
			DrawUtil.rect(ci, hx, hy - 1.0, 2.0, 2.0, HAND_COL)
		return

	if state == "wall_slide":
		var w_dir := float(wall_slide_dir if wall_slide_dir != 0 else facing)
		var hx := sh_x + w_dir * 8.0
		var hy := sh_y - 7.0
		if is_meta:
			DrawUtil.capsule(ci, sh_x, sh_y, hx, hy, 2.5, solid_tag)
		else:
			DrawUtil.capsule(ci, sh_x, sh_y, hx, hy, 2.5, OUTLINE)
			DrawUtil.capsule(ci, sh_x, sh_y, hx, hy, 1.6, ARM_MID)
			DrawUtil.rect(ci, hx - 1.0, hy - 1.0, 2.0, 2.0, HAND_COL)
		return

	if not bool(r["has_weapon"]):
		return

	var g := compute_weapon_geom(r)
	var heavy := state == "slash3"
	var is_mag: bool = r["is_magenta"]
	var edge_col := BLADE_MAG if is_mag else BLADE_CYAN
	var core_col := BLADE_MAG_CORE if is_mag else BLADE_CORE
	var em_v := BLADE_MAG_EM if is_mag else BLADE_CYAN_EM
	var em_col := Color(em_v.x, em_v.y, em_v.z, 0.0)

	var base_w := 2.4 if heavy else 1.7
	var mid_w := 1.8 if heavy else 1.25
	var gxn: float = -g["by"] * 3.1
	var gyn: float = g["bx"] * 3.1

	if is_meta:
		DrawUtil.tapered_seg(ci, g["guard_x"], g["guard_y"], g["mid_x"], g["mid_y"], base_w, mid_w, em_col)
		DrawUtil.tapered_seg(ci, g["mid_x"], g["mid_y"], g["tip_x"], g["tip_y"], mid_w, 0.35, em_col)
		DrawUtil.capsule(ci, sh_x, sh_y, g["elbow_x"], g["elbow_y"], 2.8, solid_tag)
		DrawUtil.capsule(ci, g["elbow_x"], g["elbow_y"], g["hand_x"], g["hand_y"], 2.5, solid_tag)
		DrawUtil.capsule(
			ci,
			g["hand_x"] - dir * cos(g["fore_ang"]) * 2.6,
			g["hand_y"] - sin(g["fore_ang"]) * 2.6,
			g["hand_x"], g["hand_y"],
			1.55, ARM_CUFF_EM
		)
	else:
		DrawUtil.capsule(ci, g["hilt_x"], g["hilt_y"], g["guard_x"], g["guard_y"], 2.0, OUTLINE)
		DrawUtil.capsule(ci, g["hilt_x"], g["hilt_y"], g["guard_x"], g["guard_y"], 1.1, HILT_DARK)

		DrawUtil.tapered_seg(ci, g["guard_x"], g["guard_y"], g["mid_x"], g["mid_y"], base_w, mid_w, edge_col)
		DrawUtil.tapered_seg(ci, g["mid_x"], g["mid_y"], g["tip_x"], g["tip_y"], mid_w, 0.35, edge_col)
		DrawUtil.tapered_seg(ci, g["guard_x"] + g["bx"], g["guard_y"] + g["by"], g["mid_x"], g["mid_y"], base_w * 0.45, mid_w * 0.4, core_col)
		DrawUtil.tapered_seg(ci, g["mid_x"], g["mid_y"], g["tip_x"] - g["bx"] * 0.5, g["tip_y"] - g["by"] * 0.5, mid_w * 0.4, 0.2, core_col)

		DrawUtil.capsule(ci, g["guard_x"] - gxn, g["guard_y"] - gyn, g["guard_x"] + gxn, g["guard_y"] + gyn, 1.6, OUTLINE)
		DrawUtil.capsule(ci, g["guard_x"] - gxn, g["guard_y"] - gyn, g["guard_x"] + gxn, g["guard_y"] + gyn, 0.9, GUARD_COL)

		DrawUtil.capsule(ci, sh_x, sh_y, g["elbow_x"], g["elbow_y"], 2.8, OUTLINE)
		DrawUtil.capsule(ci, g["elbow_x"], g["elbow_y"], g["hand_x"], g["hand_y"], 2.5, OUTLINE)
		DrawUtil.capsule(ci, sh_x, sh_y, g["elbow_x"], g["elbow_y"], 1.9, ARM_MID)
		DrawUtil.capsule(ci, sh_x, sh_y - 1.0, g["elbow_x"], g["elbow_y"] - 1.0, 0.65, ARM_HI)
		DrawUtil.capsule(ci, g["elbow_x"], g["elbow_y"], g["hand_x"], g["hand_y"], 1.65, ARM_DARK)
		DrawUtil.capsule(
			ci,
			g["hand_x"] - dir * cos(g["fore_ang"]) * 2.6,
			g["hand_y"] - sin(g["fore_ang"]) * 2.6,
			g["hand_x"], g["hand_y"],
			1.55, ARM_CUFF
		)
		DrawUtil.rect(ci, g["hand_x"] - 1.0, g["hand_y"] - 1.0, 3.0, 3.0, HAND_COL)
