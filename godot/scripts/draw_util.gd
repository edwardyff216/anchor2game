class_name DrawUtil
extends RefCounted

## Safe integer-snapped pixel-art drawing primitives matching WebGL2 batcher behavior.
## Splits quads into two non-degenerate triangles so Godot never warns on thin/twisted smears.

static func safe_tri(ci: CanvasItem, p0: Vector2, p1: Vector2, p2: Vector2, col: Color) -> void:
	var cross := (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x)
	if absf(cross) < 0.05:
		return
	var pts := PackedVector2Array([p0, p1, p2])
	ci.draw_colored_polygon(pts, col)

static func poly_quad(ci: CanvasItem, x0: float, y0: float, x1: float, y1: float, x2: float, y2: float, x3: float, y3: float, col: Color) -> void:
	var p0 := Vector2(roundf(x0), roundf(y0))
	var p1 := Vector2(roundf(x1), roundf(y1))
	var p2 := Vector2(roundf(x2), roundf(y2))
	var p3 := Vector2(roundf(x3), roundf(y3))
	safe_tri(ci, p0, p1, p3, col)
	safe_tri(ci, p3, p1, p2, col)

static func rect(ci: CanvasItem, x: float, y: float, w: float, h: float, col: Color) -> void:
	var x0 := roundf(x)
	var y0 := roundf(y)
	var x1 := roundf(x + w)
	var y1 := roundf(y + h)
	if x1 <= x0 or y1 <= y0:
		return
	ci.draw_rect(Rect2(x0, y0, x1 - x0, y1 - y0), col, true)

static func capsule(ci: CanvasItem, x0: float, y0: float, x1: float, y1: float, hw: float, col: Color) -> void:
	var dx := x1 - x0
	var dy := y1 - y0
	var length := sqrt(dx * dx + dy * dy)
	if length < 0.01:
		return
	var nx := (-dy / length) * hw
	var ny := (dx / length) * hw
	poly_quad(ci, x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, col)

static func tapered_seg(ci: CanvasItem, x0: float, y0: float, x1: float, y1: float, hw0: float, hw1: float, col: Color) -> void:
	var dx := x1 - x0
	var dy := y1 - y0
	var length := sqrt(dx * dx + dy * dy)
	if length < 0.01:
		return
	var nx := -dy / length
	var ny := dx / length
	poly_quad(
		ci,
		x0 + nx * hw0, y0 + ny * hw0,
		x1 + nx * hw1, y1 + ny * hw1,
		x1 - nx * hw1, y1 - ny * hw1,
		x0 - nx * hw0, y0 - ny * hw0,
		col
	)

static func make_white_texture() -> ImageTexture:
	var img := Image.create_empty(1, 1, false, Image.FORMAT_RGBA8)
	img.set_pixel(0, 0, Color.WHITE)
	return ImageTexture.create_from_image(img)
