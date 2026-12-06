#!/usr/bin/env python3
"""
Asset Compiler for NEON AQUEDUCT (True 1:1 Anchor Recreation).
Decomposes refs/locked/anchor_locked.jpg (480x270) into:
  1. Clean 1:1 World RGB (original static character cleanly inpainted)
  2. Per-pixel 2D Surface Normals RG (3x3 Sobel gradients)
  3. Scene Emissive + Water/Puddle Metadata RGBA
  4. Foreground Occlusion RGBA (pipes & hanging cables)
  5. Extracted 1:1 Cyber-Runner Sprite RGBA + Emissive RGB
Outputs gzipped base64 buffers into src/game/compiled_assets.js (zero runtime image files).
"""

import base64
import gzip
import math
import os
import struct
import subprocess
from collections import deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANCHOR_JPG = os.path.join(ROOT, "refs", "locked", "anchor_locked.jpg")
OUT_JS = os.path.join(ROOT, "src", "game", "compiled_assets.js")
TMP_BMP = "/tmp/anchor_480.bmp"

W, H = 480, 270
CHAR_X0, CHAR_Y0 = 140, 138
CHAR_W, CHAR_H = 32, 54


def load_bmp_rgb(path):
    with open(path, "rb") as f:
        data = f.read()
    offset = struct.unpack_from("<I", data, 10)[0]
    bw, bh = struct.unpack_from("<ii", data, 18)
    bpp = struct.unpack_from("<H", data, 28)[0]
    assert bw == W and abs(bh) == H and bpp == 24, f"Unexpected BMP {bw}x{bh} bpp={bpp}"
    stride = ((W * 3 + 3) // 4) * 4
    rgb = bytearray(W * H * 3)
    top_down = bh < 0
    for y in range(H):
        src_row = y if top_down else (H - 1 - y)
        row_off = offset + src_row * stride
        dst_off = y * W * 3
        for x in range(W):
            si = row_off + x * 3
            di = dst_off + x * 3
            rgb[di] = data[si + 2]
            rgb[di + 1] = data[si + 1]
            rgb[di + 2] = data[si]
    return rgb


def write_debug_bmp(path, rgba_or_rgb, w, h, channels=3):
    stride = ((w * 3 + 3) // 4) * 4
    img_size = stride * h
    file_size = 54 + img_size
    header = struct.pack(
        "<2sIHHI", b"BM", file_size, 0, 0, 54
    ) + struct.pack(
        "<IiiHHIIIIII", 40, w, -h, 1, 24, 0, img_size, 2835, 2835, 0, 0
    )
    buf = bytearray(img_size)
    for y in range(h):
        for x in range(w):
            si = (y * w + x) * channels
            di = y * stride + x * 3
            if channels == 4:
                a = rgba_or_rgb[si + 3] / 255.0
                # Checkerboard behind transparent pixels
                chk = 40 if ((x // 4 + y // 4) % 2 == 0) else 65
                r = int(rgba_or_rgb[si] * a + chk * (1 - a))
                g = int(rgba_or_rgb[si + 1] * a + chk * (1 - a))
                b = int(rgba_or_rgb[si + 2] * a + chk * (1 - a))
            else:
                r, g, b = rgba_or_rgb[si], rgba_or_rgb[si + 1], rgba_or_rgb[si + 2]
            buf[di] = b
            buf[di + 1] = g
            buf[di + 2] = r
    with open(path, "wb") as f:
        f.write(header)
        f.write(buf)


def get_rgb(buf, x, y):
    i = (y * W + x) * 3
    return buf[i], buf[i + 1], buf[i + 2]


def set_rgb(buf, x, y, r, g, b):
    i = (y * W + x) * 3
    buf[i] = max(0, min(255, int(r)))
    buf[i + 1] = max(0, min(255, int(g)))
    buf[i + 2] = max(0, min(255, int(b)))


def lum(r, g, b):
    return 0.299 * r + 0.587 * g + 0.114 * b


def main():
    subprocess.run(
        ["sips", "-z", str(H), str(W), "-s", "format", "bmp", ANCHOR_JPG, "--out", TMP_BMP],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    orig = load_bmp_rgb(TMP_BMP)
    bg_clean = bytearray(orig)

    # 1. Build clean background estimate inside character bounding box (CHAR_X0..+CHAR_W, CHAR_Y0..+CHAR_H)
    bg_est = [[(0, 0, 0) for _ in range(CHAR_W)] for _ in range(CHAR_H)]
    for ly in range(CHAR_H):
        y = CHAR_Y0 + ly
        if y < 181:
            # Interpolate across left clean columns (135..139) and right clean columns (173..177)
            l_samples = [get_rgb(orig, x, y) for x in range(135, 140)]
            r_samples = [get_rgb(orig, x, y) for x in range(173, 178)]
            lr = sum(c[0] for c in l_samples) / len(l_samples)
            lg = sum(c[1] for c in l_samples) / len(l_samples)
            lb = sum(c[2] for c in l_samples) / len(l_samples)
            rr = sum(c[0] for c in r_samples) / len(r_samples)
            rg = sum(c[1] for c in r_samples) / len(r_samples)
            rb = sum(c[2] for c in r_samples) / len(r_samples)
            for lx in range(CHAR_W):
                t = lx / (CHAR_W - 1)
                t_curved = t * t * (3 - 2 * t)
                grain = ((lx * 13 + ly * 7) % 5 - 2) * 1.1
                bg_est[ly][lx] = (
                    int(lr + (rr - lr) * t_curved + grain),
                    int(lg + (rg - lg) * t_curved + grain),
                    int(lb + (rb - lb) * t_curved + grain),
                )
        else:
            # Concrete walkway surface (y >= 181): smooth horizontal interpolation from x=136..139 to x=172..176
            l_samples = [get_rgb(orig, x, y) for x in range(136, 140)]
            r_samples = [get_rgb(orig, x, y) for x in range(172, 176)]
            lr = sum(c[0] for c in l_samples) / len(l_samples)
            lg = sum(c[1] for c in l_samples) / len(l_samples)
            lb = sum(c[2] for c in l_samples) / len(l_samples)
            rr = sum(c[0] for c in r_samples) / len(r_samples)
            rg = sum(c[1] for c in r_samples) / len(r_samples)
            rb = sum(c[2] for c in r_samples) / len(r_samples)
            for lx in range(CHAR_W):
                t = lx / (CHAR_W - 1)
                grain = ((lx * 17 + ly * 11) % 5 - 2) * 1.0
                bg_est[ly][lx] = (
                    int(lr + (rr - lr) * t + grain),
                    int(lg + (rg - lg) * t + grain),
                    int(lb + (rb - lb) * t + grain),
                )

    # 2. Extract 1:1 Cyber-Runner silhouette via outline-aware border flood-fill
    is_bg = [[False] * CHAR_W for _ in range(CHAR_H)]
    q = deque()

    def is_char_feature(r, g, b):
        # Bright cyan visor / emblem or fluorescent green collar
        if g > 135 and b > 140 and r < 140:
            return True
        if g > 130 and g > b + 15 and r < 120:
            return True
        return False

    def can_be_bg(lx, ly):
        if lx < 3 or lx > 27 or ly < 1 or ly > 52:
            return True
        if ly < 14 and (lx < 8 or lx > 24):
            return True
        if ly < 22 and lx < 6:
            return True
        if ly >= 42 and (lx < 8 or lx > 25):
            return True

        r, g, b = get_rgb(orig, CHAR_X0 + lx, CHAR_Y0 + ly)
        if is_char_feature(r, g, b):
            return False
        l = lum(r, g, b)
        if ly >= 42 and lx >= 25 and l > 44:
            return True
        # Misty blue shaft & illuminated concrete are brighter (lum > 56) than the closed dark outline (lum <= 42)
        if ly < 48 and l > 56:
            return True
        # Clear bright blue mist/floor triangle between the legs & around boots
        if ly >= 43 and l > 40 and b > r + 12:
            return True
        # Around boots at y=187..190 (ly=49..52), floor concrete has cool slate tone l > 38 and not warm boot brown
        if ly >= 49 and l > 38 and b >= r - 1:
            return True
        return False

    for lx in range(CHAR_W):
        for ly in (0, CHAR_H - 1):
            if can_be_bg(lx, ly) and not is_bg[ly][lx]:
                is_bg[ly][lx] = True
                q.append((lx, ly))
    for ly in range(CHAR_H):
        for lx in (0, CHAR_W - 1):
            if can_be_bg(lx, ly) and not is_bg[ly][lx]:
                is_bg[ly][lx] = True
                q.append((lx, ly))

    while q:
        cx, cy = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < CHAR_W and 0 <= ny < CHAR_H and not is_bg[ny][nx]:
                if can_be_bg(nx, ny):
                    is_bg[ny][nx] = True
                    q.append((nx, ny))

    # Fill tiny interior holes inside silhouette
    char_mask = [[not is_bg[ly][lx] for lx in range(CHAR_W)] for ly in range(CHAR_H)]
    for ly in range(1, CHAR_H - 1):
        for lx in range(1, CHAR_W - 1):
            if not char_mask[ly][lx]:
                neighbors = (
                    char_mask[ly - 1][lx]
                    + char_mask[ly + 1][lx]
                    + char_mask[ly][lx - 1]
                    + char_mask[ly][lx + 1]
                )
                if neighbors >= 3:
                    char_mask[ly][lx] = True

    # Keep only the largest connected component (eliminates any stray detached pixel islands)
    visited = [[False] * CHAR_W for _ in range(CHAR_H)]
    best_comp = []
    for sy in range(CHAR_H):
        for sx in range(CHAR_W):
            if char_mask[sy][sx] and not visited[sy][sx]:
                comp = []
                cq = deque([(sx, sy)])
                visited[sy][sx] = True
                while cq:
                    cx, cy = cq.popleft()
                    comp.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if 0 <= nx < CHAR_W and 0 <= ny < CHAR_H and char_mask[ny][nx] and not visited[ny][nx]:
                            visited[ny][nx] = True
                            cq.append((nx, ny))
                if len(comp) > len(best_comp):
                    best_comp = comp
    char_mask = [[False] * CHAR_W for _ in range(CHAR_H)]
    for cx, cy in best_comp:
        char_mask[cy][cx] = True

    # Build char RGBA + char Emissive RGB, and inpaint bg_clean
    char_rgba = bytearray(CHAR_W * CHAR_H * 4)
    char_emissive = bytearray(CHAR_W * CHAR_H * 3)

    for ly in range(CHAR_H):
        for lx in range(CHAR_W):
            x = CHAR_X0 + lx
            y = CHAR_Y0 + ly
            r, g, b = get_rgb(orig, x, y)
            oi = (ly * CHAR_W + lx) * 4
            ei = (ly * CHAR_W + lx) * 3
            if char_mask[ly][lx]:
                char_rgba[oi] = r
                char_rgba[oi + 1] = g
                char_rgba[oi + 2] = b
                char_rgba[oi + 3] = 255
                # Emissive parts: cyan visor/emblem + green collar
                if (g > 135 and b > 140 and r < 140) or (g > 130 and g > b + 15 and r < 120):
                    char_emissive[ei] = r
                    char_emissive[ei + 1] = g
                    char_emissive[ei + 2] = b

    # Inpaint bg_clean everywhere within dilated character mask (1px halo cleanup)
    for ly in range(CHAR_H):
        for lx in range(CHAR_W):
            near_char = char_mask[ly][lx]
            if not near_char:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = lx + dx, ly + dy
                    if 0 <= nx < CHAR_W and 0 <= ny < CHAR_H and char_mask[ny][nx]:
                        near_char = True
                        break
            if near_char:
                er, eg, eb = bg_est[ly][lx]
                set_rgb(bg_clean, CHAR_X0 + lx, CHAR_Y0 + ly, er, eg, eb)

    # 3. Compute 2D surface normals (RG) via 3x3 Sobel on bg_clean luminance
    normals_rg = bytearray(W * H * 2)
    lum_grid = [0.0] * (W * H)
    for y in range(H):
        for x in range(W):
            r, g, b = get_rgb(bg_clean, x, y)
            lum_grid[y * W + x] = lum(r, g, b) / 255.0

    for y in range(H):
        ym = max(0, y - 1)
        yp = min(H - 1, y + 1)
        for x in range(W):
            xm = max(0, x - 1)
            xp = min(W - 1, x + 1)
            tl = lum_grid[ym * W + xm]
            tc = lum_grid[ym * W + x]
            tr = lum_grid[ym * W + xp]
            ml = lum_grid[y * W + xm]
            mr = lum_grid[y * W + xp]
            bl = lum_grid[yp * W + xm]
            bc = lum_grid[yp * W + x]
            br = lum_grid[yp * W + xp]

            gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)
            gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)
            nx = max(-1.0, min(1.0, -gx * 2.4))
            ny = max(-1.0, min(1.0, -gy * 2.4))
            ni = (y * W + x) * 2
            normals_rg[ni] = int((nx * 0.5 + 0.5) * 255)
            normals_rg[ni + 1] = int((ny * 0.5 + 0.5) * 255)

    # 4. Extract Scene Emissive + Water/Puddle Metadata RGBA
    scene_meta = bytearray(W * H * 4)
    for y in range(H):
        for x in range(W):
            r, g, b = get_rgb(bg_clean, x, y)
            mi = (y * W + x) * 4

            # Emissive glow extraction (cyan neon, warm amber lamp, magenta signs)
            is_cyan = g > 155 and b > 165 and r < 165
            is_amber = r > 185 and g > 110 and b < 95
            is_magenta = r > 160 and b > 130 and g < 125
            if is_cyan or is_amber or is_magenta:
                scene_meta[mi] = r
                scene_meta[mi + 1] = g
                scene_meta[mi + 2] = b

            # Water / Puddle surface mask (A channel)
            tag = 0
            if 176 <= x <= 328 and y >= 205:
                tag = 255  # Deep subterranean canal water
            elif (182 <= y <= 195 and (52 <= x <= 174 or 328 <= x <= 468)) or (
                71 <= y <= 78 and 336 <= x <= 414
            ):
                # Wet specular puddles on concrete decks
                if (b > r + 10 and b > 65) or (g > 115 and b > 125):
                    tag = 128
            scene_meta[mi + 3] = tag

    # 5. Extract Foreground Occlusion Layer (dark framing pipes & cables)
    fg_rgba = bytearray(W * H * 4)
    for y in range(H):
        for x in range(W):
            r, g, b = get_rgb(bg_clean, x, y)
            l = lum(r, g, b)
            in_tl = x < 178 and y < 96
            in_bl = x < 136 and y >= 196
            in_br = x >= 376 and y >= 198
            if (in_tl or in_bl or in_br) and l < 24:
                fi = (y * W + x) * 4
                fg_rgba[fi] = r
                fg_rgba[fi + 1] = g
                fg_rgba[fi + 2] = b
                fg_rgba[fi + 3] = 255

    # Save debug BMPs so we can visually verify clean bg & char extraction
    write_debug_bmp("/tmp/debug_bg_clean.bmp", bg_clean, W, H, 3)
    write_debug_bmp("/tmp/debug_char.bmp", char_rgba, CHAR_W, CHAR_H, 4)

    def pack_b64(raw_bytes):
        return base64.b64encode(gzip.compress(bytes(raw_bytes), compresslevel=9)).decode("ascii")

    os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("// Auto-generated by tools/compile_scene.py from refs/locked/anchor_locked.jpg\n")
        f.write(f"export const SCENE_W = {W};\n")
        f.write(f"export const SCENE_H = {H};\n")
        f.write(f"export const CHAR_W = {CHAR_W};\n")
        f.write(f"export const CHAR_H = {CHAR_H};\n")
        f.write(f"export const CHAR_ORIGIN_X = {CHAR_X0};\n")
        f.write(f"export const CHAR_ORIGIN_Y = {CHAR_Y0};\n\n")
        f.write(f'const B64_SCENE_RGB = "{pack_b64(bg_clean)}";\n')
        f.write(f'const B64_SCENE_NORMAL = "{pack_b64(normals_rg)}";\n')
        f.write(f'const B64_SCENE_META = "{pack_b64(scene_meta)}";\n')
        f.write(f'const B64_FG_RGBA = "{pack_b64(fg_rgba)}";\n')
        f.write(f'const B64_CHAR_RGBA = "{pack_b64(char_rgba)}";\n')
        f.write(f'const B64_CHAR_EMISSIVE = "{pack_b64(char_emissive)}";\n\n')
        f.write(
            """async function gunzipB64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

export async function loadCompiledAssets() {
  const [sceneRGB, sceneNormalRG, sceneMetaRGBA, fgRGBA, charRGBA, charEmissiveRGB] =
    await Promise.all([
      gunzipB64(B64_SCENE_RGB),
      gunzipB64(B64_SCENE_NORMAL),
      gunzipB64(B64_SCENE_META),
      gunzipB64(B64_FG_RGBA),
      gunzipB64(B64_CHAR_RGBA),
      gunzipB64(B64_CHAR_EMISSIVE),
    ]);
  return {
    sceneRGB,
    sceneNormalRG,
    sceneMetaRGBA,
    fgRGBA,
    charRGBA,
    charEmissiveRGB,
  };
}
"""
        )

    size_kb = os.path.getsize(OUT_JS) / 1024.0
    fg_pixels = sum(1 for i in range(0, len(char_rgba), 4) if char_rgba[i + 3] > 0)
    print(f"Compiled {OUT_JS} ({size_kb:.1f} KB), extracted char pixels: {fg_pixels}/{CHAR_W*CHAR_H}")


if __name__ == "__main__":
    main()
