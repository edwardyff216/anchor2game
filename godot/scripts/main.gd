extends Node2D

## Main controller for NEON AQUEDUCT (1:1 Godot 4 port of anchor2game WebGL2 Round 1.8).
## Synchronizes dual 480x270 SubViewports (Diffuse + Meta) into composite.gdshader.

const TEX_SCENE_ALBEDO := preload("res://assets/scene_albedo.png")
const TEX_SCENE_NORMAL := preload("res://assets/scene_normal.png")
const TEX_SCENE_META := preload("res://assets/scene_meta.png")
const TEX_SCENE_FG := preload("res://assets/scene_fg.png")
const TEX_CHAR_ALBEDO := preload("res://assets/char_albedo.png")
const TEX_CHAR_EMISSIVE := preload("res://assets/char_emissive.png")

const SH_COMPOSITE := preload("res://shaders/composite.gdshader")
const SH_BAYER := preload("res://shaders/bayer_dither.gdshader")
const SH_RADIAL := preload("res://shaders/radial_bayer.gdshader")
const SH_AFTERIMAGE := preload("res://shaders/afterimage_dither.gdshader")
const SH_CHAR_META := preload("res://shaders/char_meta.gdshader")
const SH_EMISSIVE_META := preload("res://shaders/emissive_meta.gdshader")

@onready var editor_preview: Sprite2D = $EditorPreview
@onready var dyn_diffuse_vp: SubViewport = $DynDiffuseVP
@onready var dyn_meta_vp: SubViewport = $DynMetaVP
@onready var composite_rect: ColorRect = $CompositeRect
@onready var audio: AudioSynth = $AudioSynth
@onready var pixel_hud: PixelHud = $HudLayer/PixelHud
@onready var area_banner: Control = $HudLayer/AreaBanner
@onready var terminal_panel: PanelContainer = $HudLayer/TerminalPanel
@onready var terminal_label: Label = $HudLayer/TerminalPanel/TerminalLabel
@onready var hint_bar: PanelContainer = $HudLayer/HintBar
@onready var stats_label: Label = $HudLayer/HintBar/HBox/StatsLabel

var level: LevelData
var particles: ParticleSim
var player: CyberPlayer
var drone: ReconDrone
var white_tex: ImageTexture

var composite_mat: ShaderMaterial
var char_meta_mat: ShaderMaterial
var _proxies: Array[DrawProxy] = []

var show_hud := true
var sim_time := 0.0
var hitstop_timer := 0.0
var shake_timer := 0.0
var shake_amp := 0.0
var term_hide_timer := 0.0
var banner_timer := 3.2
var stats_timer := 0.0

var _just_jump := false
var _just_dash := false
var _just_slash := false
var _just_interact := false

func _ready() -> void:
	if editor_preview:
		editor_preview.visible = false

	white_tex = DrawUtil.make_white_texture()
	level = LevelData.new()
	particles = ParticleSim.new(float(LevelData.WORLD_W), float(LevelData.WORLD_H))
	player = CyberPlayer.new(float(LevelData.CHAR_ORIGIN_X) + 16.0, LevelData.FLOOR_Y, audio, particles)
	drone = ReconDrone.new(particles, audio)

	_setup_viewports()
	_setup_composite_shader()
	_setup_hud()

func _make_proxy(parent: Node, mat: Material, cb: Callable) -> DrawProxy:
	var p := DrawProxy.new()
	p.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	if mat != null:
		p.material = mat
	p.draw_callback = cb
	parent.add_child(p)
	_proxies.append(p)
	return p

func _setup_viewports() -> void:
	for vp in [dyn_diffuse_vp, dyn_meta_vp]:
		vp.size = Vector2i(LevelData.WORLD_W, LevelData.WORLD_H)
		vp.transparent_bg = true
		vp.disable_3d = true
		vp.snap_2d_transforms_to_pixel = true
		vp.snap_2d_vertices_to_pixel = true
		vp.canvas_item_default_texture_filter = Viewport.DEFAULT_CANVAS_ITEM_TEXTURE_FILTER_NEAREST
		vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS

	var mat_bayer := ShaderMaterial.new()
	mat_bayer.shader = SH_BAYER
	var mat_radial := ShaderMaterial.new()
	mat_radial.shader = SH_RADIAL
	var mat_after := ShaderMaterial.new()
	mat_after.shader = SH_AFTERIMAGE

	char_meta_mat = ShaderMaterial.new()
	char_meta_mat.shader = SH_CHAR_META
	char_meta_mat.set_shader_parameter("u_char_emissive", TEX_CHAR_EMISSIVE)
	char_meta_mat.set_shader_parameter("u_emissive_boost", 1.0)

	var mat_em_solid := ShaderMaterial.new()
	mat_em_solid.shader = SH_EMISSIVE_META
	mat_em_solid.set_shader_parameter("u_use_bayer", false)

	var mat_em_bayer := ShaderMaterial.new()
	mat_em_bayer.shader = SH_EMISSIVE_META
	mat_em_bayer.set_shader_parameter("u_use_bayer", true)

	# --- DynDiffuseVP (color + alpha) ---
	_make_proxy(dyn_diffuse_vp, mat_radial, func(ci: CanvasItem) -> void:
		drone.draw_shadow(ci, white_tex)
		player.draw_shadow(ci, white_tex)
	)
	_make_proxy(dyn_diffuse_vp, mat_bayer, func(ci: CanvasItem) -> void:
		drone.draw_scanner_cone(ci)
	)
	_make_proxy(dyn_diffuse_vp, null, func(ci: CanvasItem) -> void:
		player.draw_scarf(ci)
	)
	_make_proxy(dyn_diffuse_vp, mat_after, func(ci: CanvasItem) -> void:
		player.draw_afterimages(ci, TEX_CHAR_ALBEDO, false)
	)
	_make_proxy(dyn_diffuse_vp, null, func(ci: CanvasItem) -> void:
		player.draw_parts(ci, TEX_CHAR_ALBEDO)
	)
	_make_proxy(dyn_diffuse_vp, mat_bayer, func(ci: CanvasItem) -> void:
		player.draw_smear_trail(ci, false)
	)
	_make_proxy(dyn_diffuse_vp, null, func(ci: CanvasItem) -> void:
		level.draw_overlays(ci, false, sim_time, player)
		drone.draw_opaque(ci, false)
		particles.draw_opaque(ci, false)
		player.draw_weapon_arm(ci, false)
	)
	_make_proxy(dyn_diffuse_vp, mat_radial, func(ci: CanvasItem) -> void:
		particles.draw_radial_mist(ci, white_tex)
	)
	_make_proxy(dyn_diffuse_vp, null, func(ci: CanvasItem) -> void:
		particles.draw_translucent(ci)
	)

	# --- DynMetaVP (emissive RGB + solid silhouette A = 1.0 tag) ---
	_make_proxy(dyn_meta_vp, mat_after, func(ci: CanvasItem) -> void:
		player.draw_afterimages(ci, TEX_CHAR_ALBEDO, true)
	)
	_make_proxy(dyn_meta_vp, char_meta_mat, func(ci: CanvasItem) -> void:
		player.draw_parts(ci, TEX_CHAR_ALBEDO)
	)
	_make_proxy(dyn_meta_vp, mat_em_bayer, func(ci: CanvasItem) -> void:
		player.draw_smear_trail(ci, true)
	)
	_make_proxy(dyn_meta_vp, mat_em_solid, func(ci: CanvasItem) -> void:
		level.draw_overlays(ci, true, sim_time, player)
		drone.draw_opaque(ci, true)
		particles.draw_opaque(ci, true)
		player.draw_weapon_arm(ci, true)
	)

func _setup_composite_shader() -> void:
	composite_mat = ShaderMaterial.new()
	composite_mat.shader = SH_COMPOSITE
	composite_mat.set_shader_parameter("u_scene_albedo", TEX_SCENE_ALBEDO)
	composite_mat.set_shader_parameter("u_scene_normal", TEX_SCENE_NORMAL)
	composite_mat.set_shader_parameter("u_scene_meta", TEX_SCENE_META)
	composite_mat.set_shader_parameter("u_fg_layer", TEX_SCENE_FG)
	composite_mat.set_shader_parameter("u_dyn_diffuse", dyn_diffuse_vp.get_texture())
	composite_mat.set_shader_parameter("u_dyn_meta", dyn_meta_vp.get_texture())
	composite_mat.set_shader_parameter("u_resolution", Vector2(LevelData.WORLD_W, LevelData.WORLD_H))
	composite_mat.set_shader_parameter("u_canal_surface_y", LevelData.CANAL_SURFACE_Y)
	composite_rect.material = composite_mat
	composite_rect.size = Vector2(LevelData.WORLD_W, LevelData.WORLD_H)

func _setup_hud() -> void:
	pixel_hud.player_ref = player
	pixel_hud.level_ref = level
	pixel_hud.drone_ref = drone
	terminal_panel.visible = false
	area_banner.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(area_banner, "modulate:a", 1.0, 0.7)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var kc: Key = event.keycode
		if kc == KEY_SPACE or kc == KEY_K:
			_just_jump = true
		elif kc == KEY_SHIFT:
			_just_dash = true
		elif kc == KEY_J:
			_just_slash = true
		elif kc == KEY_E:
			_just_interact = true
		elif kc == KEY_H:
			show_hud = not show_hud
			pixel_hud.visible = show_hud
			hint_bar.visible = show_hud
		elif kc == KEY_M:
			audio.toggle_mute()
		elif kc == KEY_F11:
			var mode := DisplayServer.window_get_mode()
			DisplayServer.window_set_mode(
				DisplayServer.WINDOW_MODE_WINDOWED if mode == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN
			)

func _trigger_shake(dur: float, amp: float = 2.0) -> void:
	shake_timer = maxf(shake_timer, dur)
	shake_amp = maxf(shake_amp, amp)

func _show_terminal_message(active: bool) -> void:
	if active:
		terminal_label.text = "[NODE-07 // NEON AQUEDUCT]\nAUX POWER ONLINE · VITALS RESTORED\nUNIT-R4 ACTIVE · KILLS: %d" % drone.kills
		term_hide_timer = 4.2
	else:
		terminal_label.text = "[NODE-07 // STANDBY]\nLOW-POWER MODE"
		term_hide_timer = 2.0
	terminal_panel.visible = true

func _physics_process(delta: float) -> void:
	if shake_timer > 0.0:
		shake_timer = maxf(0.0, shake_timer - delta)
		if shake_timer == 0.0:
			shake_amp = 0.0

	if banner_timer > 0.0:
		banner_timer -= delta
		if banner_timer <= 0.0:
			var tw := create_tween()
			tw.tween_property(area_banner, "modulate:a", 0.0, 0.9)

	# Preserve buffered inputs during Hit-stop freeze frames so rapid combos never drop
	if hitstop_timer > 0.0:
		hitstop_timer = maxf(0.0, hitstop_timer - delta)
		return

	sim_time += delta
	var inp := {
		"left": Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT),
		"right": Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT),
		"up": Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP),
		"down": Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN),
		"jump_held": Input.is_key_pressed(KEY_SPACE) or Input.is_key_pressed(KEY_K),
		"jump_pressed": _just_jump,
		"dash_pressed": _just_dash,
		"slash_pressed": _just_slash,
		"interact_pressed": _just_interact,
	}
	_just_jump = false
	_just_dash = false
	_just_slash = false
	_just_interact = false

	player.update(delta, inp, level)
	if player.shake_timer > 0.0:
		var amp := 2.5 if (player.state == "slash3" or player.state == "plunge_land") else 1.2
		_trigger_shake(player.shake_timer, amp)

	var combat := drone.update(delta, player)
	if float(combat["hitstop"]) > 0.0:
		hitstop_timer = float(combat["hitstop"])
	if float(combat["shake"]) > 0.0:
		_trigger_shake(float(combat["shake"]), 3.5 if bool(combat["killed"]) else 2.2)

	level.update(delta)
	particles.update(delta)

	if bool(inp["interact_pressed"]):
		var dist := Vector2(player.x - level.terminal["x"], player.y - level.terminal["y"]).length()
		if dist <= float(level.terminal["interact_radius"]) + 10.0:
			var active := level.toggle_terminal()
			player.start_hack(float(level.terminal["x"]))
			audio.play_terminal()
			_trigger_shake(0.10, 1.0)
			_show_terminal_message(active)

	if term_hide_timer > 0.0:
		term_hide_timer -= delta
		if term_hide_timer <= 0.0:
			terminal_panel.visible = false

func _process(delta: float) -> void:
	# Update emissive boost for visor blink / dash / slash
	if not player.rig.is_empty():
		char_meta_mat.set_shader_parameter("u_emissive_boost", float(player.rig["em_boost"]))

	for p in _proxies:
		p.queue_redraw()

	if show_hud:
		pixel_hud.sim_time = sim_time
		pixel_hud.queue_redraw()

	var lights := level.get_lights(sim_time, player)
	var d_light := drone.get_light()
	if not d_light.is_empty():
		lights.append(d_light)

	var count := mini(12, lights.size())
	var pos_rad: Array = []
	var col_int: Array = []
	for i in range(12):
		if i < count:
			var l: Dictionary = lights[i]
			var c: Vector3 = l["color"]
			pos_rad.append(Vector4(float(l["x"]), float(l["y"]), float(l["radius"]), float(l["stretch_y"])))
			col_int.append(Vector4(c.x, c.y, c.z, float(l["intensity"])))
		else:
			pos_rad.append(Vector4.ZERO)
			col_int.append(Vector4.ZERO)

	var shake_px := Vector2.ZERO
	if shake_timer > 0.0:
		shake_px = Vector2(
			roundf(randf_range(-1.0, 1.0) * shake_amp),
			roundf(randf_range(-1.0, 1.0) * shake_amp * 0.6)
		)

	composite_mat.set_shader_parameter("u_time", sim_time)
	composite_mat.set_shader_parameter("u_lantern_flicker", level.get_lantern_flicker(sim_time))
	composite_mat.set_shader_parameter("u_terminal_surge", level.terminal_pulse)
	composite_mat.set_shader_parameter("u_shake_px", shake_px)
	composite_mat.set_shader_parameter("u_light_count", count)
	composite_mat.set_shader_parameter("u_light_pos_radius", pos_rad)
	composite_mat.set_shader_parameter("u_light_color_intensity", col_int)

	stats_timer += delta
	if stats_timer >= 0.35:
		stats_timer = 0.0
		var mute_tag := " | MUTE" if audio.muted else ""
		stats_label.text = "%d FPS | %s%s" % [Engine.get_frames_per_second(), player.state, mute_tag]
