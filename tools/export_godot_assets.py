#!/usr/bin/env python3
"""
Exports exact byte-for-byte 1:1 lossless PNG pixel textures from
src/game/compiled_assets.js into godot/assets/ using ONLY Python stdlib.
Run tools/compile_scene.py first if refs/locked/anchor_locked.jpg changes.
"""

import base64
import gzip
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMPILED_JS = os.path.join(ROOT, "src", "game", "compiled_assets.js")
GODOT_DIR = os.path.join(ROOT, "godot")
ASSETS_DIR = os.path.join(GODOT_DIR, "assets")


def write_png(path, width, height, raw_bytes, color_type):
    """Write an uncompressed-filter lossless PNG (color_type: 2=RGB, 6=RGBA)."""
    bpp = 3 if color_type == 2 else 4
    assert len(raw_bytes) == width * height * bpp, (
        f"Expected {width*height*bpp} bytes for {path}, got {len(raw_bytes)}"
    )

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    rows = bytearray()
    stride = width * bpp
    for y in range(height):
        rows.append(0)  # Filter type 0 (None)
        rows.extend(raw_bytes[y * stride : (y + 1) * stride])
    idat = zlib.compress(bytes(rows), level=9)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))


def extract_const_int(src, name):
    m = re.search(rf"export const {name}\s*=\s*(\d+);", src)
    if not m:
        raise ValueError(f"Missing constant {name} in {COMPILED_JS}")
    return int(m.group(1))


def extract_b64_gunzip(src, name):
    m = re.search(rf'const {name}\s*=\s*"([^"]+)";', src)
    if not m:
        raise ValueError(f"Missing blob {name} in {COMPILED_JS}")
    return gzip.decompress(base64.b64decode(m.group(1)))


def make_icon_png(char_rgba, cw, ch, out_path):
    """Generate a crisp 64x64 pixel-art project icon zoomed on the runner's hood/visor."""
    size = 64
    out = bytearray(size * size * 4)
    # Crop 16x16 region around the hood & glowing cyan visor (x: 8..24, y: 0..16), 4x nearest upscale
    for y in range(size):
        sy = min(ch - 1, y // 4)
        for x in range(size):
            sx = min(cw - 1, 8 + x // 4)
            si = (sy * cw + sx) * 4
            di = (y * size + x) * 4
            r, g, b, a = char_rgba[si], char_rgba[si + 1], char_rgba[si + 2], char_rgba[si + 3]
            if a < 128:
                # Deep midnight-blue background with subtle cyan border
                border = x < 2 or x >= size - 2 or y < 2 or y >= size - 2
                out[di] = 40 if border else 11
                out[di + 1] = 220 if border else 22
                out[di + 2] = 245 if border else 34
                out[di + 3] = 255
            else:
                out[di] = r
                out[di + 1] = g
                out[di + 2] = b
                out[di + 3] = 255
    write_png(out_path, size, size, out, 6)


def main():
    with open(COMPILED_JS, "r", encoding="utf-8") as f:
        src = f.read()

    sw = extract_const_int(src, "SCENE_W")
    sh = extract_const_int(src, "SCENE_H")
    cw = extract_const_int(src, "CHAR_W")
    ch = extract_const_int(src, "CHAR_H")

    scene_rgb = extract_b64_gunzip(src, "B64_SCENE_RGB")
    scene_norm_rg = extract_b64_gunzip(src, "B64_SCENE_NORMAL")
    scene_meta_rgba = extract_b64_gunzip(src, "B64_SCENE_META")
    fg_rgba = extract_b64_gunzip(src, "B64_FG_RGBA")
    char_rgba = extract_b64_gunzip(src, "B64_CHAR_RGBA")
    char_em_rgb = extract_b64_gunzip(src, "B64_CHAR_EMISSIVE")

    # Pack RG 2-channel normals into RGB PNG (R=nx, G=ny, B=255)
    scene_norm_rgb = bytearray(sw * sh * 3)
    for i in range(sw * sh):
        scene_norm_rgb[i * 3 + 0] = scene_norm_rg[i * 2 + 0]
        scene_norm_rgb[i * 3 + 1] = scene_norm_rg[i * 2 + 1]
        scene_norm_rgb[i * 3 + 2] = 255

    os.makedirs(ASSETS_DIR, exist_ok=True)
    write_png(os.path.join(ASSETS_DIR, "scene_albedo.png"), sw, sh, scene_rgb, 2)
    write_png(os.path.join(ASSETS_DIR, "scene_normal.png"), sw, sh, scene_norm_rgb, 2)
    write_png(os.path.join(ASSETS_DIR, "scene_meta.png"), sw, sh, scene_meta_rgba, 6)
    write_png(os.path.join(ASSETS_DIR, "scene_fg.png"), sw, sh, fg_rgba, 6)
    write_png(os.path.join(ASSETS_DIR, "char_albedo.png"), cw, ch, char_rgba, 6)
    write_png(os.path.join(ASSETS_DIR, "char_emissive.png"), cw, ch, char_em_rgb, 2)
    make_icon_png(char_rgba, cw, ch, os.path.join(GODOT_DIR, "icon.png"))

    for fn in sorted(os.listdir(ASSETS_DIR)):
        p = os.path.join(ASSETS_DIR, fn)
        print(f"  wrote {fn} ({os.path.getsize(p)/1024:.1f} KB)")
    print(f"  wrote icon.png ({os.path.getsize(os.path.join(GODOT_DIR, 'icon.png'))/1024:.1f} KB)")


if __name__ == "__main__":
    main()
