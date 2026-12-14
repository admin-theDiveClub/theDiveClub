"""Build the trim sheet and the tiling textures from patches flattened out of the photos.
Usage (Python with numpy and opencv, not Blender's): python c5_trim.py <patches folder> <textures folder>
The patches are in private-data/club-model/photo-fit/patches (cut by the patches_*.py scripts beside it). Every texture repeats without a seam.
trim.png is 2048 px = 4 m square: full-width strips, listed in STRIPS from the top with their height in metres.
c5_look.py reads the same list, so a strip can be repainted in any image editor without touching the model."""
import sys, os
import numpy as np

STRIPS = [('plaster', .40), ('skirting', .10), ('cornice', .08), ('pine', .60), ('cladding', .50), ('tread_plate', .40), ('steel_black', .15),
	('graphite', .15), ('granite', .10), ('laminate', .15), ('dark_panel', .40), ('concrete', .28), ('white', .10), ('cream_steel', .10),
	('roof_sheet', .19), ('metal', .10), ('cloth', .20)]
SIZE, PPM = 2048, 512
# the big surfaces: file, metres across
TILES = dict(brick=4.096, plaster=4.0, floor=2.42, terracotta=1.98, paving=2.0, road=2.0, cladding=2.0, tile_black=1.2, tile_grey=1.2, tread_plate=.8, charcoal=4.0)

if __name__ == '__main__':
	import cv2
	SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(5)

	def load(n, box=None, k=1.0):
		"""A patch, optionally cropped (fractions x0, y0, x1, y1) and scaled."""
		a = cv2.imread(f'{SRC}/{n}.png').astype(np.float32)
		if box: h, w = a.shape[:2]; a = a[int(box[1] * h):int(box[3] * h), int(box[0] * w):int(box[2] * w)]
		return a if k == 1 else cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)

	def flat(a, s, mean=None, gain=1.0):
		"""Take the lighting out (anything broader than s pixels), set the average colour (R, G, B 0-255)."""
		g = np.maximum(cv2.GaussianBlur(a, (0, 0), s), 4); m = a.reshape(-1, 3).mean(0)
		t = np.array(mean[::-1], np.float32) if mean else m
		return np.clip(t * (1 + (a / g - 1) * gain), 0, 255)

	def quilt(src, H, W, bs, ov, lat=None, tries=260):
		"""Lay overlapping blocks of src until H x W is full, wrapping round all four edges. lat = (dy, dx):
		blocks only move by whole steps, so brick joints keep their places."""
		out = np.zeros((H, W, 3), np.float32); done = np.zeros((H, W), np.float32); st = bs - ov
		ramp = np.minimum(np.arange(bs) + 1, np.arange(bs)[::-1] + 1) / ov; ramp = np.minimum(1, np.minimum(ramp[:, None], ramp[None]))[..., None]
		ny, nx = -(-H // st), -(-W // st)
		for i in range(ny):
			for j in range(nx):
				y, x = round(i * H / ny), round(j * W / nx); Y, X = np.ix_((y + np.arange(bs)) % H, (x + np.arange(bs)) % W)
				cur, d = out[Y, X], done[Y, X][..., None]; best = None
				for _ in range(tries):
					sy, sx = rng.integers(0, src.shape[0] - bs + 1), rng.integers(0, src.shape[1] - bs + 1)
					if lat:
						sy = round(sy - (sy - y) % lat[0]); sx = round(sx - (sx - x) % lat[1])
						if sy < 0 or sx < 0: continue
					c = src[sy:sy + bs, sx:sx + bs]; e = float((((c - cur)[::4, ::4] * d[::4, ::4]) ** 2).sum())
					if best is None or e < best[0]: best = (e, c)
				a = np.where(d > 0, ramp, 1); out[Y, X] = cur * (1 - a) + best[1] * a; done[Y, X] = 1
		return out

	def period(a, lo, hi, axis):
		g = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(float); g -= cv2.GaussianBlur(g, (0, 0), hi)
		g = g if axis == 1 else g.T; F = sum(np.abs(np.fft.rfft(r * np.hanning(len(r)), 1 << 15)) ** 2 for r in g); f = np.fft.rfftfreq(1 << 15)
		w = (f > 1 / hi) & (f < 1 / lo); return 1 / f[w][F[w].argmax()]

	def grid(a, n, joint, colour, depth=.0, offset=0):
		"""Draw tile joints: n = (rows, columns) across the square; offset shifts every second row by that part of a tile."""
		H, W = a.shape[:2]; y, x = np.mgrid[0:H, 0:W].astype(np.float32); th, tw = H / n[0], W / n[1]
		r = np.floor(y / th); xx = (x + offset * tw * (r % 2)) % W; c = np.floor(xx / tw)
		tone = (1 + rng.normal(0, depth, (n[0], n[1])))[r.astype(int) % n[0], c.astype(int) % n[1]][..., None]
		e = np.minimum(np.minimum(y % th, th - y % th), np.minimum(xx % tw, tw - xx % tw)); k = np.clip((joint - e) / 1.5 + .5, 0, 1)[..., None]
		return a * tone * (1 - k) + np.array(colour[::-1], np.float32) * k, e

	def noise(H, W, s, amp):
		n = np.fft.fft2(rng.normal(0, 1, (H, W))); fy, fx = np.fft.fftfreq(H)[:, None], np.fft.fftfreq(W)[None]
		n = np.fft.ifft2(n * np.exp(-2 * (np.pi * s) ** 2 * (fy ** 2 + fx ** 2))).real; return (n / n.std() * amp)[..., None]

	def plain(rgb, H, W, amp=.03, s=1.2, broad=.02):
		return np.array(rgb[::-1], np.float32) * (1 + noise(H, W, s, amp) + noise(H, W, 40, broad))

	def boards(H, W, rows, size, mean, spread, grey, knots, seam):
		"""Timber boards, drawn: rows of boards of random length (size: shortest, longest, px), each with its own tone and grain. The tones come from the video."""
		g = np.fft.fft2(rng.normal(0, 1, (H, W))); fy, fx = np.fft.fftfreq(H)[:, None], np.fft.fftfreq(W)[None]
		fine, broad = [(lambda n: n / n.std())(np.fft.ifft2(g * np.exp(-2 * np.pi ** 2 * ((sy * fy) ** 2 + (sx * fx) ** 2))).real) for sy, sx in ((.9, 26), (5, 70))]
		grain = 1 + .055 * fine + .05 * broad; out = np.zeros((H, W, 3), np.float32); ys = np.round(np.linspace(0, H, rows + 1)).astype(int); base = np.array(mean[::-1], np.float32)
		for y0, y1 in zip(ys, ys[1:]):
			x = x0 = int(rng.integers(0, W)); end = x0 + W
			while x < end:
				n = int(rng.integers(*size)); n = end - x if end - x - n < size[0] else n; X = np.arange(x, x + n) % W; h = y1 - y0
				dy, dx = rng.integers(0, H - h + 1), rng.integers(0, W); b = grain[dy:dy + h][:, (np.arange(n) + dx) % W][..., None]
				t = 1 + rng.normal(0, spread); c = base * t; k = rng.random() * grey; c = c * (1 - k) + c.mean() * np.array((.88, .98, 1.14)) * .80 * k; b = np.repeat(b, 3, 2) * c
				for _ in range(rng.poisson(knots * n / 512)):		# knots: dark, with the grain bending round them
					cx, cy, rr = rng.integers(0, n), rng.integers(0, h), rng.uniform(5, 13); Yk, Xk = np.mgrid[0:h, 0:n]; d = np.hypot((Xk - cx) / 1.5, Yk - cy) / rr
					b = b * (1 - (.50 * np.exp(-d ** 4) + .13 * np.exp(-((d - 1.7) / .5) ** 2) + .07 * np.exp(-((d - 2.8) / .5) ** 2))[..., None])
				b[0] *= 1 - seam; b[-1] *= 1 - seam * .6; b[:, :1] *= 1 - seam; out[y0:y1][:, X] = b; x += n
		return out

	save = lambda n, a: cv2.imwrite(f'{OUT}/{n}', np.clip(a, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
	T = {}; N = SIZE
	# brick: measure the courses and the brick length in the patch, then scale so 16 bricks and 48 courses fill the sheet
	b = load('brickN', (.0, .30, 1, .93)); cy, cx = period(b, 16, 28, 0), period(b, 52, 78, 1); print('brick', cx / 250, cy / 250)
	b = cv2.resize(b, None, fx=128 / cx, fy=(N / 48) / cy, interpolation=cv2.INTER_CUBIC); b = flat(b, 260, (158, 101, 62), 1.05)
	T['brick'] = quilt(b, N, N, 512, 110, (2 * N / 48, 128))
	# plaster: the bare wall below the windows
	p = load('plaE', (.34, .66, .84, .93), 2.56); p = flat(p, 45, (226, 218, 200), .8); T['plaster'] = quilt(p, N, N, 300, 90)
	T['charcoal'] = T['plaster'] / np.array((200, 218, 226), np.float32) * np.array((51, 50, 50), np.float32)
	# floors
	f = load('floor12', (.26, .55, .44, .70), 4.2); f = flat(f, 60, (186, 178, 164), .5); T['floor'], _ = grid(quilt(f, N, N, 220, 80) + noise(N, N, 30, 1.6), (4, 4), 1.6, (120, 113, 102), .012)
	t = load('terra11', (.06, .86, .27, .97), 3.2); t = flat(t, 60, (184, 130, 102), .5); T['terracotta'], _ = grid(quilt(t, N, N, 120, 40) + noise(N, N, 18, 3), (6, 6), 3.0, (124, 104, 90), .025)
	# pavers: each one takes its colour from the walkway in the photo
	w = load('walk', (.64, .40, .98, .92)); pal = cv2.resize(w, (60, 24), interpolation=cv2.INTER_AREA).reshape(-1, 3); pal = pal[(pal[:, 2] > 90) & (pal[:, 2] < 215)]
	def pavers(mean, herring, spread):
		u = N // 20; img = plain((255, 255, 255), N, N, .05, 1.0, .03); P = pal / pal.mean(0); ids = np.zeros((20, 20), int); k = 0
		for j in range(20):
			for i in range(20):
				if herring:
					m = (i - j) % 4
					if m == 0: ids[j, i] = ids[j, (i + 1) % 20] = k = k + 1
					elif m == 3: ids[j, i] = ids[(j + 1) % 20, i] = k = k + 1
				elif (i + j) % 2 == 0: ids[j, i] = ids[j, (i + 1) % 20] = k = k + 1
		tone = np.array(mean[::-1]) * (1 + (P[rng.integers(0, len(P), k + 1)] - 1) * spread); px = np.kron(ids, np.ones((N // 20 + 1, N // 20 + 1), int)); px = cv2.resize(px.astype(np.int32), (N, N), interpolation=cv2.INTER_NEAREST)
		edge = sum((np.roll(px, s, a) != px) for a in (0, 1) for s in (-3, -2, -1, 1, 2, 3)).astype(np.float32); edge = cv2.GaussianBlur(np.minimum(edge, 3) / 3, (0, 0), 1.6)[..., None]
		return img / 255 * tone[px] * (1 - .62 * edge)
	T['paving'] = pavers((150, 88, 66), True, .8); T['road'] = pavers((140, 104, 82), False, .6)
	# timber: the counter front and the entrance wall, drawn board by board with the video's sizes and tones
	T['cladding'] = boards(N, N, 22, (260, 1150), (172, 118, 70), .11, .55, .8, .45); pine = boards(308, N, 4, (380, 1500), (204, 150, 92), .06, .18, 1.3, .16)
	# wall tiles
	T['tile_black'], e = grid(plain((20, 20, 23), N, N, .04, 2), (12, 6), 2.0, (8, 8, 9), .06, .5); bev = np.clip(1 - np.abs(e - 14) / 5, 0, 1)[..., None]; T['tile_black'] += bev * 26
	g = load('wct', (.30, .02, .72, .42), 3.2); g = flat(g, 90, (156, 148, 134), .9); T['tile_grey'], _ = grid(quilt(g, N, N, 380, 120), (4, 2), 1.5, (120, 112, 100), .03, .5)
	# tread plate
	s = load('steel', (.02, .55, .33, .98), 5.2); s = flat(s, 70, (70, 78, 82), 1.0); T['tread_plate'] = quilt(s, N, N, 420, 130)
	for n, a in T.items(): save(n + '.jpg', a)

	# ---- the trim sheet
	d = load('spand', (.05, .12, .95, .95), 1.6); L = load('lintel', (.02, .10, .55, .80), 1.1); half = lambda n, m: cv2.resize(T[n], (round(TILES[n] * PPM),) * 2, interpolation=cv2.INTER_AREA)
	def strip(n, H):
		if n == 'plaster': return T['plaster'][:H]
		if n == 'skirting': a = plain((222, 218, 208), H, N); a[:3] = 250; a[3:7] *= .8; a[-4:] *= .55; return a
		if n == 'cornice': a = plain((224, 221, 212), H, N); r = np.linspace(0, 1, H)[:, None, None]; return a * (.80 + .2 * np.sin(r * 9) ** 2)
		if n == 'pine': return pine[:H]
		if n in ('cladding', 'tread_plate'): a = half(n, 0); return np.tile(a, (-(-H // a.shape[0]), -(-N // a.shape[1]), 1))[:H, :N]
		if n == 'steel_black': return plain((54, 58, 62), H, N, .04, 1.2, .02)
		if n == 'graphite': return plain((40, 40, 43), H, N, .05, .8, .03)
		if n == 'granite': a = plain((18, 18, 20), H, N, .25, .7); return a + (rng.random((H, N, 1)) > .996) * 70
		if n == 'laminate': return plain((26, 26, 28), H, N, .04, 1)
		if n == 'dark_panel': return quilt(flat(d, 120, (58, 57, 64), .9), H, N, min(H, 200), 60)
		if n == 'concrete': return quilt(flat(L, 40, (150, 138, 120), .9), H, N, min(H, L.shape[0] - 2, 70), 25)
		if n == 'white': return plain((236, 235, 230), H, N, .008, 2, .01)
		if n == 'cream_steel': return plain((224, 219, 203), H, N, .015, 2, .02)
		if n == 'roof_sheet': return plain((132, 124, 112), H, N, .05, 2, .08)
		if n == 'metal': return plain((178, 176, 172), H, N, .04, 1) * (1 + np.sin(np.linspace(0, 60, H))[:, None, None] * .03)
		if n == 'cloth': return plain((22, 118, 52), H, N, .08, .7, .02)
	sheet = np.zeros((N, N, 3), np.float32); y = 0
	for n, h in STRIPS:
		H = round(h * PPM); a = strip(n, H); assert a.shape[:2] == (H, N), (n, a.shape); sheet[y:y + H] = a; y += H
	assert y <= N, y; save('trim.png', sheet); print('[Club model] textures written to', OUT, 'trim height used', y)
