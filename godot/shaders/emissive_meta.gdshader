shader_type canvas_item;
render_mode unshaded, blend_disabled;

// Raw write into DynMetaVP without alpha-multiplying RGB (preserves emissive when A = 0.0)
uniform bool u_use_bayer = false;

float bayer4(vec2 px) {
	int x = int(mod(px.x, 4.0));
	int y = int(mod(px.y, 4.0));
	int v = ((x ^ y) & 1) * 8 + (y & 1) * 4 + (((x ^ y) & 2) >> 1) * 2 + ((y & 2) >> 1);
	return (float(v) + 0.5) / 16.0;
}

void fragment() {
	if (u_use_bayer) {
		if (COLOR.a < bayer4(floor(FRAGCOORD.xy))) {
			discard;
		}
		COLOR = vec4(COLOR.rgb, 0.0);
	}
}
