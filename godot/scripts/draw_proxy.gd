class_name DrawProxy
extends Node2D

## Lightweight Node2D forwarding _draw() to an external Callable for synchronized MRT passes.

var draw_callback: Callable

func _draw() -> void:
	if draw_callback.is_valid():
		draw_callback.call(self)
