shader_type canvas_item;
render_mode unshaded;

// 4x4 Bayer ordered pixel dithering for katana smear tails & drone scanner cones
float bayer4(vec2 px) {
	int x = int(mod(px.x, 4.0));
	int y = int(mod(px.y, 4.0));
	int v = ((x ^ y) & 1) * 8 + (y & 1) * 4 + (((x ^ y) & 2) >> 1) * 2 + ((y & 2) >> 1);
	return (float(v) + 0.5) / 16.0;
}

void fragment() {
	vec4 col = COLOR;
	if (col.a < bayer4(floor(FRAGCOORD.xy))) {
		discard;
	}
	COLOR = vec4(col.rgb, clamp(max(col.a, 0.72), 0.0, 1.0));
}
