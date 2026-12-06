shader_type canvas_item;
render_mode unshaded;

// Checkerboard dithered silhouette afterimage for cyber-dash & slide
varying vec4 v_mod;

void vertex() {
	v_mod = COLOR;
}

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	if (tex.a < 0.15) {
		discard;
	}
	vec2 px = floor(FRAGCOORD.xy);
	if (mod(px.x + px.y, 2.0) < 0.5) {
		discard;
	}
	COLOR = v_mod;
}
