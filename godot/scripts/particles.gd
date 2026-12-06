class_name ParticleSim
extends RefCounted

## Exact 1:1 port of src/game/particles.js:
## Two-depth rain, exact stalactite drips, ripples, mist, steam, light motes,
## sparks, 4-point glints, bouncing metal debris, thruster & shockwave rings.

const RAIN_COL := Color(0.412, 0.604, 0.722, 0.25)
const RAIN_FAR := Color(0.294, 0.459, 0.569, 0.14)
const SPLASH_COL := Color(0.620, 0.886, 0.980, 0.65)
const DRIP_COL := Color(0.533, 0.941, 1.0, 0.88)
const DRIP_EM := Color(0.12, 0.50, 0.62, 0.0)
const RIPPLE_COL := Color(0.486, 0.863, 0.949, 0.42)
const MIST_COL := Color(0.322, 0.541, 0.659, 0.14)
const STEAM_COL := Color(0.533, 0.749, 0.839, 0.16)

const MOTE_AMBER := Color(1.0, 0.769, 0.420, 0.48)
const MOTE_CYAN := Color(0.427, 0.957, 1.0, 0.42)

const SPARK_CYAN := Color(0.28, 0.98, 1.0, 1.0)
const EM_CYAN := Color(0.28, 0.98, 1.0, 0.0)
const SPARK_MAG := Color(1.0, 0.36, 0.72, 1.0)
const EM_MAG := Color(1.0, 0.30, 0.66, 0.0)
const SPARK_AMB := Color(1.0, 0.74, 0.28, 1.0)
const EM_AMB := Color(1.0, 0.58, 0.18, 0.0)
const DEBRIS_DARK := Color("#18242f")
const DEBRIS_HI := Color("#3c576e")

var world_w: float
var world_h: float
var rain: Array[Dictionary] = []
var drips: Array[Dictionary] = []
var mist: Array[Dictionary] = []
var motes: Array[Dictionary] = []
var steam: Array[Dictionary] = []
var steam_timer := 0.0

var sparks: Array[Dictionary] = []
var splashes: Array[Dictionary] = []
var rings: Array[Dictionary] = []
var ripples: Array[Dictionary] = []
var glints: Array[Dictionary] = []
var debris: Array[Dictionary] = []

func _init(w: float, h: float) -> void:
	world_w = w
	world_h = h

	for i in range(82):
		var far := i >= 52
		rain.append({
			"x": randf() * world_w,
			"y": randf() * world_h,
			"len": (3 + randi() % 3) if far else (5 + randi() % 5),
			"speed": randf_range(115.0, 160.0) if far else randf_range(190.0, 265.0),
			"far": far,
		})

	drips = [
		{"x": 385.0, "y": 82.0, "vy": 0.0, "wait": 0.4, "max_y": LevelData.FLOOR_Y, "start_y": 82.0},
		{"x": 242.0, "y": 84.0, "vy": 0.0, "wait": 1.1, "max_y": LevelData.CANAL_SURFACE_Y + 8.0, "start_y": 84.0},
		{"x": 311.0, "y": 18.0, "vy": 0.0, "wait": 0.8, "max_y": LevelData.FLOOR_Y, "start_y": 18.0},
		{"x": 101.0, "y": 24.0, "vy": 0.0, "wait": 1.5, "max_y": LevelData.FLOOR_Y, "start_y": 24.0},
	]

	for i in range(12):
		mist.append({
			"x": randf_range(118.0, 313.0),
			"y": randf_range(162.0, 196.0),
			"w": randf_range(22.0, 50.0),
			"h": randf_range(5.0, 10.0),
			"vx": (1.0 if i % 2 == 0 else -1.0) * randf_range(4.0, 9.0),
		})

	var zones := [
		{"x0": 50.0, "x1": 112.0, "y0": 96.0, "y1": 184.0, "color": "amber", "count": 8},
		{"x0": 284.0, "x1": 334.0, "y0": 92.0, "y1": 146.0, "color": "amber", "count": 7},
		{"x0": 344.0, "x1": 452.0, "y0": 118.0, "y1": 184.0, "color": "cyan", "count": 9},
		{"x0": 338.0, "x1": 412.0, "y0": 18.0, "y1": 70.0, "color": "cyan", "count": 6},
	]
	for z in zones:
		for i in range(int(z["count"])):
			motes.append({
				"x": randf_range(z["x0"], z["x1"]),
				"y": randf_range(z["y0"], z["y1"]),
				"z": z,
				"phase": randf() * TAU,
				"vy": -randf_range(3.0, 7.0),
				"color": z["color"],
			})

func spawn_ripple(x: float, y: float, max_w: float = 14.0) -> void:
	if ripples.size() > 28:
		ripples.pop_front()
	ripples.append({"x": x, "y": y, "w": 3.0, "max_w": max_w, "life": 0.42, "max_life": 0.42})

func spawn_splash(x: float, y: float, count: int = 4) -> void:
	if y >= LevelData.FLOOR_Y - 2.0 and y <= LevelData.FLOOR_Y + 4.0 and (x < 176.0 or x > 328.0):
		spawn_ripple(x, y, randf_range(11.0, 16.0))
	elif y >= LevelData.CANAL_SURFACE_Y:
		spawn_ripple(x, y, randf_range(16.0, 24.0))
	for i in range(count):
		splashes.append({
			"x": x + randf_range(-3.0, 3.0),
			"y": y,
			"vx": randf_range(-23.0, 23.0),
			"vy": -randf_range(20.0, 50.0),
			"life": randf_range(0.18, 0.32),
		})

func spawn_sparks(x: float, y: float, dir: float, count: int = 10, palette: String = "cyan") -> void:
	for i in range(count):
		sparks.append({
			"x": x,
			"y": y,
			"vx": dir * randf_range(38.0, 158.0) + randf_range(-29.0, 29.0),
			"vy": randf_range(-54.0, 30.0),
			"life": randf_range(0.16, 0.34),
			"palette": palette,
			"gravity": 190.0 if palette == "amber" else 80.0,
		})

func spawn_glint(x: float, y: float, palette: String = "cyan") -> void:
	glints.append({"x": x, "y": y, "life": 0.11, "max_life": 0.11, "palette": palette})

func spawn_debris(x: float, y: float, count: int = 10) -> void:
	for i in range(count):
		debris.append({
			"x": x + randf_range(-4.0, 4.0),
			"y": y + randf_range(-3.0, 3.0),
			"vx": randf_range(-75.0, 75.0),
			"vy": -randf_range(60.0, 170.0),
			"size": 3.0 if randf() < 0.4 else 2.0,
			"life": randf_range(0.9, 1.5),
			"bright": i % 3 == 0,
		})

func spawn_thruster_ring(x: float, y: float) -> void:
	rings.append({"x": x, "y": y, "w": 8.0, "speed": 82.0, "life": 0.18, "max_life": 0.18})
	spawn_sparks(x, y, 0.0, 8, "cyan")

func spawn_shockwave(x: float, y: float) -> void:
	rings.append({"x": x, "y": y - 2.0, "w": 12.0, "speed": 175.0, "life": 0.24, "max_life": 0.24})
	spawn_splash(x - 8.0, y, 6)
	spawn_splash(x + 8.0, y, 6)
	spawn_ripple(x, minf(248.0, y + 14.0), 34.0)
	spawn_sparks(x, y - 4.0, -1.0, 9, "cyan")
	spawn_sparks(x, y - 4.0, 1.0, 9, "cyan")

func spawn_hack_bits(x0: float, y0: float, x1: float, y1: float) -> void:
	for i in range(4):
		var t := float(i) / 4.0
		sparks.append({
			"x": lerpf(x0, x1, t) + randf_range(-2.0, 2.0),
			"y": lerpf(y0, y1, t) + randf_range(-3.0, 3.0),
			"vx": (x1 - x0) * 1.4,
			"vy": -randf_range(14.0, 30.0),
			"life": randf_range(0.22, 0.37),
			"palette": "cyan",
			"gravity": 0.0,
		})

func update(dt: float) -> void:
	for r in rain:
		r["x"] -= r["speed"] * 0.15 * dt
		r["y"] += r["speed"] * dt
		var hit := false
		var rx: float = r["x"]
		var ry: float = r["y"]
		var far: bool = r["far"]
		if not far and ry >= LevelData.FLOOR_Y and ry <= LevelData.FLOOR_Y + 5.0 and (rx < 178.0 or rx > 326.0):
			hit = true
		elif not far and ry >= LevelData.UPPER_Y and ry <= LevelData.UPPER_Y + 4.0 and rx >= 234.0 and rx <= 448.0:
			hit = true
		elif ry >= LevelData.CANAL_SURFACE_Y + (30.0 if far else 4.0) and rx >= 176.0 and rx <= 328.0:
			hit = true
			if not far and randf() < 0.22:
				spawn_ripple(rx, LevelData.CANAL_SURFACE_Y + randf_range(6.0, 50.0), randf_range(10.0, 17.0))
		if hit and not far and randf() < 0.24:
			splashes.append({"x": rx, "y": ry - 1.0, "vx": randf_range(-10.0, 10.0), "vy": -randf_range(10.0, 22.0), "life": 0.14})
		if hit or ry > world_h:
			r["y"] = -randf() * 30.0
			r["x"] = randf() * (world_w + 40.0)

	for d in drips:
		if d["wait"] > 0.0:
			d["wait"] -= dt
		else:
			d["vy"] += 320.0 * dt
			d["y"] += d["vy"] * dt
			if d["y"] >= d["max_y"]:
				spawn_splash(d["x"], d["max_y"] - 1.0, 3)
				d["y"] = d["start_y"]
				d["vy"] = 0.0
				d["wait"] = randf_range(0.75, 2.25)

	for m in mist:
		m["x"] += m["vx"] * dt
		if m["x"] < 105.0:
			m["x"] = 320.0
		elif m["x"] > 325.0:
			m["x"] = 110.0

	for mo in motes:
		mo["phase"] += dt * 1.8
		mo["x"] += sin(mo["phase"]) * 4.0 * dt
		mo["y"] += mo["vy"] * dt
		var z: Dictionary = mo["z"]
		if mo["y"] < z["y0"]:
			mo["y"] = z["y1"]
			mo["x"] = randf_range(z["x0"], z["x1"])

	steam_timer -= dt
	if steam_timer <= 0.0:
		steam_timer = 0.42
		steam.append({
			"x": randf_range(204.0, 214.0),
			"y": 192.0,
			"vx": randf_range(-1.8, 4.2),
			"vy": -randf_range(10.0, 18.0),
			"size": 3.0,
			"life": 1.15,
			"max_life": 1.15,
		})
	for i in range(steam.size() - 1, -1, -1):
		var st := steam[i]
		st["x"] += st["vx"] * dt
		st["y"] += st["vy"] * dt
		st["size"] += dt * 3.5
		st["life"] -= dt
		if st["life"] <= 0.0:
			steam.remove_at(i)

	for i in range(splashes.size() - 1, -1, -1):
		var s := splashes[i]
		s["x"] += s["vx"] * dt
		s["y"] += s["vy"] * dt
		s["vy"] += 180.0 * dt
		s["life"] -= dt
		if s["life"] <= 0.0:
			splashes.remove_at(i)

	for i in range(sparks.size() - 1, -1, -1):
		var s := sparks[i]
		s["x"] += s["vx"] * dt
		s["y"] += s["vy"] * dt
		s["vy"] += s["gravity"] * dt
		s["life"] -= dt
		if s["life"] <= 0.0:
			sparks.remove_at(i)

	for i in range(debris.size() - 1, -1, -1):
		var db := debris[i]
		db["x"] += db["vx"] * dt
		db["y"] += db["vy"] * dt
		db["vy"] += 420.0 * dt
		if db["y"] >= LevelData.FLOOR_Y - 1.0 and (db["x"] < 178.0 or db["x"] > 326.0):
			db["y"] = LevelData.FLOOR_Y - 1.0
			db["vy"] = -db["vy"] * 0.42
			db["vx"] *= 0.72
		elif db["y"] >= LevelData.CANAL_SURFACE_Y + 8.0 and db["x"] >= 178.0 and db["x"] <= 326.0:
			spawn_ripple(db["x"], db["y"], 14.0)
			debris.remove_at(i)
			continue
		db["life"] -= dt
		if db["life"] <= 0.0:
			debris.remove_at(i)

	for i in range(rings.size() - 1, -1, -1):
		var ring := rings[i]
		ring["w"] += ring["speed"] * dt
		ring["life"] -= dt
		if ring["life"] <= 0.0:
			rings.remove_at(i)

	for i in range(ripples.size() - 1, -1, -1):
		var rp := ripples[i]
		rp["life"] -= dt
		var t: float = 1.0 - rp["life"] / rp["max_life"]
		rp["w"] = 3.0 + (rp["max_w"] - 3.0) * t
		if rp["life"] <= 0.0:
			ripples.remove_at(i)

	for i in range(glints.size() - 1, -1, -1):
		glints[i]["life"] -= dt
		if glints[i]["life"] <= 0.0:
			glints.remove_at(i)

func draw_opaque(ci: CanvasItem, is_meta: bool) -> void:
	for d in drips:
		if d["wait"] <= 0.0:
			DrawUtil.rect(ci, d["x"], d["y"], 1.0, 2.0, DRIP_EM if is_meta else DRIP_COL)

	if not is_meta:
		for db in debris:
			DrawUtil.rect(ci, db["x"], db["y"], db["size"], db["size"], DEBRIS_HI if db["bright"] else DEBRIS_DARK)

	for ring in rings:
		var rx := roundf(ring["x"] - ring["w"] * 0.5)
		var ry: float = ring["y"]
		var rw: float = ring["w"]
		DrawUtil.rect(ci, rx, ry, 3.0, 2.0, EM_CYAN if is_meta else SPARK_CYAN)
		DrawUtil.rect(ci, rx + rw - 3.0, ry, 3.0, 2.0, EM_CYAN if is_meta else SPARK_CYAN)
		DrawUtil.rect(ci, rx + 3.0, ry + 1.0, maxf(1.0, rw - 6.0), 1.0, Color(0.14, 0.58, 0.70, 0.0) if is_meta else SPARK_CYAN)

	for s in sparks:
		var pal: String = s["palette"]
		var col := SPARK_MAG if pal == "magenta" else (SPARK_AMB if pal == "amber" else SPARK_CYAN)
		var em := EM_MAG if pal == "magenta" else (EM_AMB if pal == "amber" else EM_CYAN)
		DrawUtil.rect(ci, s["x"], s["y"], 2.0, 1.0, em if is_meta else col)

	for g in glints:
		var ratio: float = g["life"] / g["max_life"]
		var arm := maxf(2.0, roundf(ratio * 8.0))
		var pal: String = g["palette"]
		var em := EM_MAG if pal == "magenta" else (EM_AMB if pal == "amber" else EM_CYAN)
		var c := em if is_meta else Color.WHITE
		var gx: float = g["x"]
		var gy: float = g["y"]
		DrawUtil.rect(ci, gx - arm, gy, arm * 2.0 + 1.0, 1.0, c)
		DrawUtil.rect(ci, gx, gy - arm, 1.0, arm * 2.0 + 1.0, c)
		DrawUtil.rect(ci, gx - 1.0, gy - 1.0, 3.0, 3.0, c)

func draw_radial_mist(ci: CanvasItem, white_tex: Texture2D) -> void:
	for m in mist:
		ci.draw_texture_rect(white_tex, Rect2(roundf(m["x"]), roundf(m["y"]), roundf(m["w"]), roundf(m["h"])), false, MIST_COL)
	for st in steam:
		var a: float = (st["life"] / st["max_life"]) * STEAM_COL.a
		var sz: float = st["size"]
		ci.draw_texture_rect(
			white_tex,
			Rect2(roundf(st["x"] - sz * 0.5), roundf(st["y"] - sz * 0.5), maxf(1.0, roundf(sz)), maxf(1.0, roundf(sz))),
			false,
			Color(STEAM_COL.r, STEAM_COL.g, STEAM_COL.b, a)
		)

func draw_translucent(ci: CanvasItem) -> void:
	for rp in ripples:
		var a: float = (rp["life"] / rp["max_life"]) * RIPPLE_COL.a
		var rw := roundf(rp["w"])
		var rx := roundf(rp["x"] - rw * 0.5)
		var ry: float = rp["y"]
		var col := Color(RIPPLE_COL.r, RIPPLE_COL.g, RIPPLE_COL.b, a)
		DrawUtil.rect(ci, rx, ry, 2.0, 1.0, col)
		DrawUtil.rect(ci, rx + rw - 2.0, ry, 2.0, 1.0, col)
		if rw > 7.0:
			DrawUtil.rect(ci, rx + 2.0, ry - 1.0, rw - 4.0, 1.0, Color(col.r, col.g, col.b, a * 0.45))

	for mo in motes:
		var pulse := 0.55 + 0.45 * sin(mo["phase"] * 2.1)
		var base := MOTE_AMBER if mo["color"] == "amber" else MOTE_CYAN
		DrawUtil.rect(ci, mo["x"], mo["y"], 1.0, 1.0, Color(base.r, base.g, base.b, base.a * pulse))

	for r in rain:
		var col := RAIN_FAR if r["far"] else RAIN_COL
		var rlen: int = r["len"]
		var i := 0
		while i < rlen:
			DrawUtil.rect(ci, r["x"] - float(i) * 0.20, r["y"] + float(i), 1.0, 2.0, col)
			i += 2

	for s in splashes:
		DrawUtil.rect(ci, s["x"], s["y"], 1.0, 1.0, SPLASH_COL)
