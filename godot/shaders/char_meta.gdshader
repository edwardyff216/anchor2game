shader_type canvas_item;
render_mode unshaded, blend_disabled;

// Writes character emissive RGB + solid silhouette tag (A = 1.0) into DynMetaVP
uniform sampler2D u_char_emissive : filter_nearest, repeat_disable;
uniform float u_emissive_boost = 1.0;

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	if (tex.a < 0.15) {
		discard;
	}
	vec3 em = texture(u_char_emissive, UV).rgb * u_emissive_boost;
	COLOR = vec4(em, 1.0);
}
