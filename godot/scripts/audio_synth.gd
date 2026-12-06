class_name AudioSynth
extends Node

## Zero-dependency procedural 16-bit PCM AudioStreamWAV synthesizer (1:1 port of audio.js).
## Pre-bakes crisp sound buffers on _ready() to avoid ring-buffer crackling.

const SAMPLE_RATE := 22050
const POOL_SIZE := 10

var muted := false
var _pool: Array[AudioStreamPlayer] = []
var _pool_idx := 0
var _rain_player: AudioStreamPlayer
var _hum_player: AudioStreamPlayer
var _sfx: Dictionary = {}

func _ready() -> void:
	for i in range(POOL_SIZE):
		var p := AudioStreamPlayer.new()
		add_child(p)
		_pool.append(p)

	_bake_all()

	_rain_player = AudioStreamPlayer.new()
	_rain_player.stream = _sfx["rain"]
	_rain_player.volume_db = -18.0
	add_child(_rain_player)
	_rain_player.play()

	_hum_player = AudioStreamPlayer.new()
	_hum_player.stream = _sfx["hum"]
	_hum_player.volume_db = -26.0
	add_child(_hum_player)
	_hum_player.play()

func toggle_mute() -> bool:
	muted = not muted
	var bus := AudioServer.get_bus_index("Master")
	if bus >= 0:
		AudioServer.set_bus_mute(bus, muted)
	return muted

func _make_wav(samples: PackedFloat32Array, loop: bool = false) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in range(samples.size()):
		var v := clampf(samples[i], -1.0, 1.0)
		var s := int(roundf(v * 32767.0))
		if s < 0:
			s += 65536
		bytes[i * 2] = s & 0xFF
		bytes[i * 2 + 1] = (s >> 8) & 0xFF
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	wav.data = bytes
	if loop:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_begin = 0
		wav.loop_end = samples.size()
	return wav

func _osc_sample(wave_type: String, phase: float) -> float:
	var f := fposmod(phase, 1.0)
	match wave_type:
		"sine":
			return sin(f * TAU)
		"triangle":
			return 4.0 * absf(f - 0.5) - 1.0
		"square":
			return 1.0 if f < 0.5 else -1.0
		"saw":
			return 2.0 * f - 1.0
	return 0.0

func _synth_tone(dur: float, f0: float, f1: float, vol: float, wave_type: String, noise_vol: float = 0.0, nf0: float = 1800.0, nf1: float = 400.0) -> AudioStreamWAV:
	var count := maxi(1, int(dur * float(SAMPLE_RATE)))
	var buf := PackedFloat32Array()
	buf.resize(count)
	var phase := 0.0
	var lp := 0.0
	var hp_prev_in := 0.0
	var hp_prev_out := 0.0
	for i in range(count):
		var t := float(i) / float(count)
		var env := pow(1.0 - t, 1.8)
		var freq := f0 * pow(maxf(1.0, f1) / maxf(1.0, f0), t)
		phase += freq / float(SAMPLE_RATE)
		var sig := _osc_sample(wave_type, phase) * vol * env
		if noise_vol > 0.0:
			var n := randf() * 2.0 - 1.0
			var cf := nf0 * pow(maxf(80.0, nf1) / maxf(80.0, nf0), t)
			var alpha := clampf((TAU * cf / float(SAMPLE_RATE)) / (1.0 + TAU * cf / float(SAMPLE_RATE)), 0.01, 0.95)
			lp = lp + alpha * (n - lp)
			var hp := 0.85 * (hp_prev_out + lp - hp_prev_in)
			hp_prev_in = lp
			hp_prev_out = hp
			sig += hp * noise_vol * env
		buf[i] = sig
	return _make_wav(buf, false)

func _bake_all() -> void:
	# Seamless 2.0s rain bandpass noise loop
	var r_len := SAMPLE_RATE * 2
	var r_buf := PackedFloat32Array()
	r_buf.resize(r_len)
	var lp := 0.0
	var prev := 0.0
	for i in range(r_len):
		var n := (randf() * 2.0 - 1.0) * 0.45
		lp += 0.34 * (n - lp)
		var bp := lp - prev * 0.65
		prev = lp
		r_buf[i] = bp * 0.35
	_sfx["rain"] = _make_wav(r_buf, true)

	# Seamless 58Hz aqueduct hum (exact integer cycles for clickless loop)
	var h_len := int(roundf(float(SAMPLE_RATE) / 58.0)) * 32
	var h_buf := PackedFloat32Array()
	h_buf.resize(h_len)
	for i in range(h_len):
		h_buf[i] = sin(TAU * 32.0 * float(i) / float(h_len)) * 0.35
	_sfx["hum"] = _make_wav(h_buf, true)

	_sfx["step_concrete"] = _synth_tone(0.055, 125.0, 52.0, 0.25, "sine")
	_sfx["step_metal"] = _synth_tone(0.055, 360.0, 145.0, 0.25, "triangle")
	_sfx["step_puddle"] = _synth_tone(0.06, 125.0, 52.0, 0.22, "sine", 0.28, 2600.0, 900.0)
	_sfx["land"] = _synth_tone(0.09, 140.0, 34.0, 0.28, "sine", 0.20, 1600.0, 420.0)
	_sfx["land_heavy"] = _synth_tone(0.15, 105.0, 34.0, 0.42, "sine", 0.35, 1600.0, 420.0)
	_sfx["jump"] = _synth_tone(0.13, 160.0, 340.0, 0.30, "triangle")
	_sfx["double_jump"] = _synth_tone(0.13, 260.0, 590.0, 0.30, "sine", 0.22, 2200.0, 700.0)
	_sfx["wall_kick"] = _synth_tone(0.10, 220.0, 440.0, 0.30, "triangle")
	_sfx["dash"] = _synth_tone(0.15, 420.0, 85.0, 0.22, "triangle", 0.42, 3100.0, 620.0)
	_sfx["slide"] = _synth_tone(0.18, 240.0, 85.0, 0.22, "triangle", 0.42, 1800.0, 480.0)
	_sfx["slash1"] = _synth_tone(0.12, 560.0, 210.0, 0.22, "triangle", 0.45, 2800.0, 580.0)
	_sfx["slash2"] = _synth_tone(0.12, 720.0, 210.0, 0.22, "triangle", 0.48, 3400.0, 580.0)
	_sfx["slash3"] = _synth_tone(0.18, 390.0, 110.0, 0.28, "saw", 0.62, 2200.0, 320.0)
	_sfx["hit"] = _synth_tone(0.08, 280.0, 48.0, 0.28, "square", 0.50, 2400.0, 180.0)
	_sfx["hit_heavy"] = _synth_tone(0.14, 180.0, 48.0, 0.38, "square", 0.68, 1600.0, 180.0)
	_sfx["explode"] = _synth_tone(0.32, 140.0, 28.0, 0.45, "saw", 0.78, 1100.0, 90.0)
	_sfx["plunge"] = _synth_tone(0.24, 210.0, 38.0, 0.44, "saw", 0.62, 1400.0, 120.0)

	# 4-note rising terminal chime arpeggio
	var notes := [523.25, 659.25, 783.99, 1046.5]
	var t_len := int(0.36 * float(SAMPLE_RATE))
	var t_buf := PackedFloat32Array()
	t_buf.resize(t_len)
	for ni in range(notes.size()):
		var start_s := int(float(ni) * 0.05 * float(SAMPLE_RATE))
		var note_len := int(0.14 * float(SAMPLE_RATE))
		for k in range(note_len):
			var idx := start_s + k
			if idx >= t_len:
				break
			var env := pow(1.0 - float(k) / float(note_len), 1.6)
			t_buf[idx] += sin(TAU * notes[ni] * float(k) / float(SAMPLE_RATE)) * 0.24 * env
	_sfx["terminal"] = _make_wav(t_buf, false)

func _play(key: String, pitch: float = 1.0, vol_db: float = -6.0) -> void:
	if muted or not _sfx.has(key):
		return
	var p := _pool[_pool_idx]
	_pool_idx = (_pool_idx + 1) % POOL_SIZE
	p.stream = _sfx[key]
	p.pitch_scale = pitch
	p.volume_db = vol_db
	p.play()

func play_step(on_metal: bool = false, in_puddle: bool = false) -> void:
	var j := randf_range(0.92, 1.08)
	if on_metal:
		_play("step_metal", j, -8.0)
	elif in_puddle:
		_play("step_puddle", j, -8.0)
	else:
		_play("step_concrete", j, -9.0)

func play_land(heavy: bool = false) -> void:
	_play("land_heavy" if heavy else "land", randf_range(0.95, 1.05), -6.0)

func play_jump(is_double: bool = false) -> void:
	_play("double_jump" if is_double else "jump", 1.0, -7.0)

func play_wall_kick() -> void:
	_play("wall_kick", 1.0, -7.0)

func play_dash(is_slide: bool = false) -> void:
	_play("slide" if is_slide else "dash", 1.0, -6.0)

func play_slash(combo_step: int = 1) -> void:
	if combo_step == 3:
		_play("slash3", 1.0, -4.5)
	elif combo_step == 2:
		_play("slash2", 1.0, -5.5)
	else:
		_play("slash1", 1.0, -5.5)

func play_hit(heavy: bool = false) -> void:
	_play("hit_heavy" if heavy else "hit", randf_range(0.95, 1.06), -4.0)

func play_explode() -> void:
	_play("explode", 1.0, -3.0)

func play_plunge_slam() -> void:
	_play("plunge", 1.0, -3.5)

func play_terminal() -> void:
	_play("terminal", 1.0, -5.0)
