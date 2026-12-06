shader_type canvas_item;
render_mode unshaded;

// Direct 1:1 port of WebGL2 Round 1.8 LIGHT_FS:
// - Integer pixel-aligned micro-shake
// - Animated pixel-quantized canal water & shallow puddle ripples
// - Amber lantern flicker & distant vertical neon sign micro-flicker
// - 12 dynamic 2D lights with Sobel 2D surface normal mapping + 4x4 Bayer dithering
// - Expanding cyan terminal power-surge scanline ring
// - Live mirrored canal water & puddle reflections of dynamic player/drone/katana/sparks
// - 1-pixel directional rim lighting & environmental color wash on solid entities
// - 10-tap dynamic emissive Bloom
// - Foreground pipe & cable occlusion + subtle vignette

uniform sampler2D u_scene_albedo : filter_nearest, repeat_disable;
uniform sampler2D u_scene_normal : filter_nearest, repeat_disable;
uniform sampler2D u_scene_meta : filter_nearest, repeat_disable;
uniform sampler2D u_fg_layer : filter_nearest, repeat_disable;
uniform sampler2D u_dyn_diffuse : filter_nearest, repeat_disable;
uniform sampler2D u_dyn_meta : filter_nearest, repeat_disable;

uniform vec2 u_resolution = vec2(480.0, 270.0);
uniform float u_time = 0.0;
uniform float u_canal_surface_y = 205.0;
uniform float u_lantern_flicker = 1.0;
uniform float u_terminal_surge = 0.0;
uniform vec2 u_shake_px = vec2(0.0, 0.0);

uniform int u_light_count = 0;
uniform vec4 u_light_pos_radius[12];
uniform vec4 u_light_color_intensity[12];

// Bitwise exact 4x4 Bayer ordered dithering matrix (GLES3 / Metal / Vulkan safe)
float bayer4(vec2 px) {
	int x = int(mod(px.x, 4.0));
	int y = int(mod(px.y, 4.0));
	int v = ((x ^ y) & 1) * 8 + (y & 1) * 4 + (((x ^ y) & 2) >> 1) * 2 + ((y & 2) >> 1);
	return (float(v) + 0.5) / 16.0;
}

void fragment() {
	// Godot 2D UV is top-down (0,0 = top-left, 1,1 = bottom-right) for both PNGs and SubViewports
	vec2 shake_uv = u_shake_px / u_resolution;
	vec2 base_uv = clamp(UV + shake_uv, vec2(0.0), vec2(0.999));
	vec2 screen_px = floor(base_uv * u_resolution);

	vec4 scene_meta = texture(u_scene_meta, base_uv);
	float surface_tag = scene_meta.a;

	// Live pixel-quantized ripple offset for deep canal water (tag=1.0) & floor puddles (tag=0.5)
	float is_canal = step(0.8, surface_tag);
	float is_puddle = step(0.25, surface_tag) * (1.0 - is_canal);
	float dy_canal = max(0.0, screen_px.y - u_canal_surface_y);
	float canal_wave = sin(screen_px.y * 0.72 + u_time * 3.1 + screen_px.x * 0.035) * 0.85
		+ sin(screen_px.y * 1.45 - u_time * 2.1 + screen_px.x * 0.07) * 0.45;
	float wave_amp = mix(0.0, clamp(dy_canal / 20.0, 0.30, 1.15), is_canal)
		+ mix(0.0, 0.38, is_puddle);
	float wave_px = floor(canal_wave * wave_amp + 0.25);
	float wave_uv = wave_px / u_resolution.x;

	vec2 sample_uv = vec2(clamp(base_uv.x + wave_uv, 0.0, 0.999), base_uv.y);
	vec3 scene_col = texture(u_scene_albedo, sample_uv).rgb;
	vec2 norm_xy = texture(u_scene_normal, sample_uv).rg * 2.0 - 1.0;
	vec3 norm3 = normalize(vec3(norm_xy, 0.62));

	// Subtle living flicker on amber cage lantern (311, 112)
	float lantern_dist = length(screen_px - vec2(311.0, 112.0));
	if (lantern_dist < 48.0) {
		float lf = 1.0 + (u_lantern_flicker - 1.0) * (1.0 - lantern_dist / 48.0) * 1.5;
		scene_col *= lf;
	}
	// Subtle micro-flicker on distant vertical neon signs in shaft
	if (screen_px.x > 144.0 && screen_px.x < 204.0 && screen_px.y > 46.0 && screen_px.y < 88.0 && length(scene_meta.rgb) > 0.3) {
		float sign_flick = 0.95 + 0.05 * sin(u_time * 7.3 + screen_px.x * 0.4) * step(0.2, sin(u_time * 1.9));
		scene_col *= sign_flick;
	}

	// Normal-mapped dynamic light deltas
	float bayer = (bayer4(screen_px) - 0.5) * 0.065;
	vec3 dyn_light = vec3(0.0);
	for (int i = 0; i < 12; i++) {
		if (i >= u_light_count) {
			break;
		}
		vec4 pr = u_light_pos_radius[i];
		vec4 ci = u_light_color_intensity[i];
		vec2 diff = pr.xy - screen_px;
		diff.y *= pr.w;
		float d = length(diff);
		if (d < pr.z) {
			float falloff = pow(1.0 - d / pr.z, 1.75);
			vec3 ldir = normalize(vec3(diff.x, -diff.y, 24.0));
			float ndotl = 0.46 + 0.54 * max(0.0, dot(norm3, ldir));
			float dithered = clamp(falloff * ndotl + bayer * smoothstep(0.05, 0.5, falloff), 0.0, 1.25);
			dyn_light += ci.rgb * (ci.w * dithered);
		}
	}

	// Expanding cyan scanline pulse ring on terminal hack
	if (u_terminal_surge > 0.01) {
		float ring_r = (1.0 - u_terminal_surge) * 230.0;
		float d_term = length(screen_px - vec2(368.0, 50.0));
		float ring_band = smoothstep(14.0, 0.0, abs(d_term - ring_r)) * u_terminal_surge;
		float scan_grid = 0.75 + 0.25 * mod(screen_px.y, 2.0);
		dyn_light += vec3(0.22, 0.96, 1.0) * ring_band * scan_grid * 1.15;
	}

	vec3 color = scene_col * (vec3(1.0) + dyn_light * 0.52) + dyn_light * 0.032;

	// Live reflections of dynamic character, drone, katana & sparks in canal water & puddles
	if (is_canal > 0.5) {
		float surf_uv = u_canal_surface_y / u_resolution.y;
		float dy = max(0.0, base_uv.y - surf_uv);
		float refl_uv_y = clamp(surf_uv - dy * 1.08 - 6.0 / u_resolution.y, 0.0, 0.999);
		vec2 refl_uv = vec2(clamp(base_uv.x + wave_uv * 1.5, 0.0, 0.999), refl_uv_y);
		vec4 r_dyn = texture(u_dyn_diffuse, refl_uv);
		vec3 r_meta = texture(u_dyn_meta, refl_uv).rgb;
		float scan = 0.70 + 0.30 * mod(screen_px.y, 2.0);
		float fade = clamp(1.0 - dy * 2.0, 0.22, 0.88);
		color = mix(color, r_dyn.rgb * vec3(0.62, 0.86, 0.98) * scan, r_dyn.a * 0.62 * fade);
		color += r_meta * scan * 1.10 * fade;
		float glint = step(0.86, sin(screen_px.x * 0.14 + screen_px.y * 0.9 + u_time * 2.6)) * dot(scene_col, vec3(0.3, 0.6, 0.1));
		color += scene_col * glint * 0.28;
	} else if (is_puddle > 0.5) {
		vec2 p_uv1 = vec2(clamp(base_uv.x + wave_uv, 0.0, 0.999), clamp(base_uv.y - 8.0 / u_resolution.y, 0.0, 0.999));
		vec2 p_uv2 = vec2(clamp(base_uv.x - wave_uv, 0.0, 0.999), clamp(base_uv.y - 22.0 / u_resolution.y, 0.0, 0.999));
		vec2 p_uv3 = vec2(clamp(base_uv.x + wave_uv * 0.5, 0.0, 0.999), clamp(base_uv.y - 38.0 / u_resolution.y, 0.0, 0.999));
		vec4 rd1 = texture(u_dyn_diffuse, p_uv1);
		vec4 rd2 = texture(u_dyn_diffuse, p_uv2);
		vec3 rm = max(max(texture(u_dyn_meta, p_uv1).rgb, texture(u_dyn_meta, p_uv2).rgb), texture(u_dyn_meta, p_uv3).rgb * 0.8);
		float r_alpha = max(rd1.a * 0.52, rd2.a * 0.34);
		vec3 r_col = rd1.a >= rd2.a ? rd1.rgb : rd2.rgb;
		color = mix(color, r_col * vec3(0.72, 0.95, 1.06), r_alpha * 0.60);
		color += rm * 0.85;
	}

	// Composite dynamic character, drone, katana, smears, sparks & rain
	vec2 texel = 1.0 / u_resolution;
	vec4 dyn_diff = texture(u_dyn_diffuse, base_uv);
	vec4 dyn_meta_sample = texture(u_dyn_meta, base_uv);
	vec3 dyn_em = dyn_meta_sample.rgb;

	vec3 shaded_dyn = dyn_diff.rgb;
	// Real-time 1-pixel directional rim lighting & environmental color wash on solid entities
	if (dyn_meta_sample.a > 0.7 && dyn_diff.a > 0.85) {
		float a_l = step(0.7, texture(u_dyn_meta, base_uv + vec2(-texel.x, 0.0)).a);
		float a_r = step(0.7, texture(u_dyn_meta, base_uv + vec2( texel.x, 0.0)).a);
		float a_u = step(0.7, texture(u_dyn_meta, base_uv + vec2(0.0, -texel.y)).a);
		float a_d = step(0.7, texture(u_dyn_meta, base_uv + vec2(0.0,  texel.y)).a);
		float is_edge = clamp(4.0 - (a_l + a_r + a_u + a_d), 0.0, 1.0);
		vec2 edge_dir = vec2(a_l - a_r, a_u - a_d);
		float edge_len = length(edge_dir);
		vec2 edge_n = edge_len > 0.01 ? (edge_dir / edge_len) : vec2(0.0);

		vec3 env_tint = vec3(1.0);
		vec3 rim_accum = vec3(0.0);

		// 1. Left doorway warm amber
		vec2 d_door = vec2(58.0, 96.0) - screen_px;
		float w_door = clamp(1.0 - length(d_door) / 115.0, 0.0, 1.0);
		env_tint += vec3(0.28, 0.14, -0.04) * (w_door * w_door);
		rim_accum += vec3(1.0, 0.68, 0.28) * w_door * max(0.0, dot(edge_n, normalize(d_door))) * 0.55;

		// 2. Ladder warm amber cage lantern
		vec2 d_lan = vec2(311.0, 112.0) - screen_px;
		float w_lan = clamp(1.0 - length(d_lan) / 96.0, 0.0, 1.0) * u_lantern_flicker;
		env_tint += vec3(0.32, 0.16, -0.05) * (w_lan * w_lan);
		rim_accum += vec3(1.0, 0.72, 0.30) * w_lan * max(0.0, dot(edge_n, normalize(d_lan))) * 0.72;

		// 3. Upper terminal room cyan tube
		vec2 d_up = vec2(366.0, 18.0) - screen_px;
		float w_up = clamp(1.0 - length(d_up) / 108.0, 0.0, 1.0);
		env_tint += vec3(-0.04, 0.18, 0.28) * (w_up * w_up);
		rim_accum += vec3(0.28, 0.96, 1.0) * w_up * max(0.0, dot(edge_n, normalize(d_up))) * 0.62;

		// 4. Lower-right neon corridor cyan pillars
		vec2 d_cor = vec2(418.0, 142.0) - screen_px;
		float w_cor = clamp(1.0 - length(d_cor) / 118.0, 0.0, 1.0);
		env_tint += vec3(-0.05, 0.18, 0.28) * (w_cor * w_cor);
		rim_accum += vec3(0.26, 0.96, 1.0) * w_cor * max(0.0, dot(edge_n, normalize(d_cor))) * 0.65;

		// 5. Dynamic slash / drone lights rim
		for (int i = 2; i < 12; i++) {
			if (i >= u_light_count) {
				break;
			}
			vec4 pr = u_light_pos_radius[i];
			vec4 ci = u_light_color_intensity[i];
			vec2 dl = pr.xy - screen_px;
			float wl = clamp(1.0 - length(dl) / max(pr.z, 1.0), 0.0, 1.0);
			if (wl > 0.01) {
				rim_accum += ci.rgb * (ci.w * wl * max(0.0, dot(edge_n, normalize(dl))) * 0.45);
			}
		}

		shaded_dyn = shaded_dyn * env_tint + rim_accum * is_edge;
	}

	color = mix(color, shaded_dyn, dyn_diff.a);

	// Tight 10-tap dynamic emissive bloom
	vec3 bloom = vec3(0.0);
	bloom += texture(u_dyn_meta, base_uv + vec2( texel.x,  0.0)).rgb * 0.22;
	bloom += texture(u_dyn_meta, base_uv + vec2(-texel.x,  0.0)).rgb * 0.22;
	bloom += texture(u_dyn_meta, base_uv + vec2( 0.0,  texel.y)).rgb * 0.22;
	bloom += texture(u_dyn_meta, base_uv + vec2( 0.0, -texel.y)).rgb * 0.22;
	bloom += texture(u_dyn_meta, base_uv + vec2( texel.x * 2.0,  texel.y * 2.0)).rgb * 0.13;
	bloom += texture(u_dyn_meta, base_uv + vec2(-texel.x * 2.0,  texel.y * 2.0)).rgb * 0.13;
	bloom += texture(u_dyn_meta, base_uv + vec2( texel.x * 2.0, -texel.y * 2.0)).rgb * 0.13;
	bloom += texture(u_dyn_meta, base_uv + vec2(-texel.x * 2.0, -texel.y * 2.0)).rgb * 0.13;
	bloom += texture(u_dyn_meta, base_uv + vec2( texel.x * 3.0,  0.0)).rgb * 0.07;
	bloom += texture(u_dyn_meta, base_uv + vec2(-texel.x * 3.0,  0.0)).rgb * 0.07;
	color += dyn_em * 0.68 + bloom * 0.46;

	// Foreground occlusion layer (dark pipes & cables cleanly in front of player)
	vec4 fg = texture(u_fg_layer, base_uv);
	color = mix(color, fg.rgb, fg.a);

	// Subtle atmospheric edge vignette
	float vig = 1.0 - smoothstep(0.58, 1.08, length(UV - 0.5) * 1.15);
	color *= mix(0.88, 1.02, vig);

	COLOR = vec4(clamp(color, 0.0, 1.0), 1.0);
}
