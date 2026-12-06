shader_type canvas_item;
render_mode unshaded;

// Soft radial ellipse with 4x4 Bayer dithering (contact shadows, mist wisps, bridge steam)
float bayer4(vec2 px) {
	int x = int(mod(px.x, 4.0));
	int y = int(mod(px.y, 4.0));
	int v = ((x ^ y) & 1) * 8 + (y & 1) * 4 + (((x ^ y) & 2) >> 1) * 2 + ((y & 2) >> 1);
	return (float(v) + 0.5) / 16.0;
}

void fragment() {
	vec2 d = (UV - 0.5) * 2.0;
	float r2 = dot(d, d);
	if (r2 > 1.0) {
		discard;
	}
	float fall = (1.0 - r2) * COLOR.a;
	if (fall < bayer4(floor(FRAGCOORD.xy)) * 0.45) {
		discard;
	}
	COLOR = vec4(COLOR.rgb, clamp(fall * 1.15, 0.0, 0.85));
}
