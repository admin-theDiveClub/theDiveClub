// The globe on the ball (/sandbox/ball/; UV, 12 Dec: "apply the svg to the ball but
// let the ball be rotatable. This must be done without a 3d model"). A flat drawing,
// made again for each way the ball is turned: every point of the world's coasts
// (globe-land.js) is moved to where it falls on the circle, and the coasts drawn as
// lines on a 2D canvas, nothing filled in (UV: "let sea be background color and only
// outline the svg in green"). Drawn only while the ball turns.
//
// A finger or the mouse takes hold of the ball and it turns with it, in any direction;
// let go while moving, it rolls on and slows (not under less motion). The light and its
// shadows are the page's (sandbox.css, "The ball") and stay where they are as it turns.
//
// Needs: tdc.js, prefs.js (layout.html), globe-land.js.

(() => {
	const AREA = 'Ball';
	const START = { lon: 24, lat: -8 };   // what faces you first, as in UV's globe.svg
	const ROLL = 0.5;        // s: how quickly it slows once let go (to about a third)
	const ROLL_MAX = 12;     // radians a second: the fastest a flick sends it
	const FRESH = 60;        // ms: a finger that lay still this long before lifting sends it nowhere

	const statusEl = document.getElementById('ball-status');
	const ball = document.getElementById('ball');
	const canvas = ball.querySelector('canvas');
	const g = canvas.getContext('2d');
	if (!window.TDCGlobeLand || !g) { TDC.error(AREA, 'the globe could not be drawn on the ball.', !g ? 'no 2D canvas' : 'globe-land.js is not loaded', statusEl); return; }

	// ─── The coasts, as places on a ball of radius 1 (x toward 0 longitude, z to the north) ───
	const RAD = Math.PI / 180;
	const coasts = TDCGlobeLand.coasts.map((line) => {
		const n = line.length / 2, at = new Float64Array(n * 3), cut = new Uint8Array(n);
		const edge = 180 * TDCGlobeLand.grid, pole = -90 * TDCGlobeLand.grid;
		let x = 0, y = 0, was = false;
		for (let i = 0; i < n; i++) {
			x += line[i * 2]; y += line[i * 2 + 1];
			const lon = x / TDCGlobeLand.grid * RAD, lat = y / TDCGlobeLand.grid * RAD, c = Math.cos(lat);
			at[i * 3] = c * Math.cos(lon); at[i * 3 + 1] = c * Math.sin(lon); at[i * 3 + 2] = Math.sin(lat);
			// The map is cut where its left and right edges meet, and along its foot at
			// the south pole: a line from one point on the cut to the next is no coast
			const on = Math.abs(x) === edge || y === pole;
			cut[i] = on && was ? 1 : 0;
			was = on;
		}
		const first = Math.abs(line[0]) === edge || line[1] === pole;
		return { n, at, cut, shut: !(first && was) };
	});

	// ─── How it is turned: three rows, what is to your right, up, and toward you ───
	const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
	const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
	let right, up, near;
	{
		const a = START.lon * RAD, b = START.lat * RAD;
		near = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
		right = [-Math.sin(a), Math.cos(a), 0];
		up = cross(near, right);
	}
	// By spin (an axis in what you see: right, up, toward you; its length the angle)
	function turn(spin) {
		const angle = Math.hypot(spin[0], spin[1], spin[2]);
		if (!(angle > 1e-7)) return;
		const k = [spin[0] / angle, spin[1] / angle, spin[2] / angle], c = Math.cos(angle), s = Math.sin(angle), v = 1 - c;
		const m = [
			[c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * s, k[0] * k[2] * v + k[1] * s],
			[k[1] * k[0] * v + k[2] * s, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * s],
			[k[2] * k[0] * v - k[1] * s, k[2] * k[1] * v + k[0] * s, c + k[2] * k[2] * v]
		];
		const row = (r) => [0, 1, 2].map((i) => r[0] * right[i] + r[1] * up[i] + r[2] * near[i]);
		const [r, u] = [row(m[0]), row(m[1])];
		// Kept square, or thousands of small turns would slowly bend it
		right = unit(r);
		near = unit(cross(right, u));
		up = cross(near, right);
		redraw();
	}

	// ─── Drawing ───
	// A point on your side falls straight onto the circle. One on the far side is put
	// outside it, where the ball's round edge cuts it off: so a coast running over the
	// edge is simply a line leaving the circle. A line between two far points is left out.
	const LINE = 1;   // a coast's width, px
	let queued = false, side = 0;
	function draw() {
		queued = false;
		const px = Math.round(ball.clientWidth * (window.devicePixelRatio || 1));
		if (!(px > 0)) return;
		if (side !== px) { canvas.width = canvas.height = side = px; }
		const r = px / 2;
		const [a, b, c] = right, [d, e, f] = up, [h, k, l] = near;
		g.clearRect(0, 0, px, px);
		g.beginPath();
		for (const { n, at, cut, shut } of coasts) {
			let far = true;
			for (let j = 0; j <= (shut ? n : n - 1); j++) {
				const i = j % n, X = at[i * 3], Y = at[i * 3 + 1], Z = at[i * 3 + 2];
				let x = a * X + b * Y + c * Z, y = d * X + e * Y + f * Z;
				const z = h * X + k * Y + l * Z, behind = z < 0;
				if (behind) { const out = (1 - z) / Math.max(x * x + y * y, 1e-6); x *= out; y *= out; }
				if (!j || (j < n && cut[i]) || (behind && far)) g.moveTo(r + x * r, r - y * r); else g.lineTo(r + x * r, r - y * r);
				far = behind;
			}
		}
		g.lineWidth = LINE * px / ball.clientWidth;
		g.lineJoin = 'round';
		g.strokeStyle = getComputedStyle(canvas).color;
		g.stroke();
	}
	function redraw() {
		if (queued) return;
		queued = true;
		requestAnimationFrame(draw);
	}

	// ─── Turning it ───
	// Where on the ball the finger is: the spot under it, and past the edge the ball's
	// side, eased from one to the other so nothing jumps there
	function spot(e) {
		const box = ball.getBoundingClientRect(), r = box.width / 2;
		const x = (e.clientX - box.left - r) / r, y = (box.top + r - e.clientY) / r, far = x * x + y * y;
		return unit([x, y, far < 0.5 ? Math.sqrt(1 - far) : 0.5 / Math.sqrt(far)]);
	}
	let held = null, spin = [0, 0, 0], rolling = 0;
	ball.addEventListener('pointerdown', (e) => {
		if (held || (e.pointerType === 'mouse' && e.button !== 0)) return;
		held = { id: e.pointerId, at: spot(e), when: e.timeStamp };
		spin = [0, 0, 0];
		cancelAnimationFrame(rolling);
		ball.setPointerCapture(e.pointerId);
		ball.classList.add('is-held');
	});
	ball.addEventListener('pointermove', (e) => {
		if (!held || e.pointerId !== held.id) return;
		const to = spot(e), axis = cross(held.at, to), s = Math.hypot(axis[0], axis[1], axis[2]);
		const by = s > 1e-7 ? Math.atan2(s, dot(held.at, to)) / s : 0, move = axis.map((v) => v * by);
		turn(move);
		const gone = Math.max(1, e.timeStamp - held.when) / 1000, mix = Math.min(1, gone / 0.04);
		spin = spin.map((v, i) => v + (move[i] / gone - v) * mix);   // its speed, over the last few moves
		held.at = to;
		held.when = e.timeStamp;
	});
	function letGo(e) {
		if (!held || e.pointerId !== held.id) return;
		const still = e.type === 'pointercancel' || e.timeStamp - held.when > FRESH;
		held = null;
		ball.classList.remove('is-held');
		const fast = Math.hypot(spin[0], spin[1], spin[2]);
		if (still || TDCPrefs.lessMotion || fast < 0.1) return;
		if (fast > ROLL_MAX) spin = spin.map((v) => v * ROLL_MAX / fast);
		let last = performance.now();
		rolling = requestAnimationFrame(function roll(now) {
			const gone = Math.max(0, Math.min(now - last, 50)) / 1000;
			last = now;
			turn(spin.map((v) => v * gone));
			const slower = Math.exp(-gone / ROLL);
			spin = spin.map((v) => v * slower);
			if (Math.hypot(spin[0], spin[1], spin[2]) > 0.02) rolling = requestAnimationFrame(roll);
		});
	}
	ball.addEventListener('pointerup', letGo);
	ball.addEventListener('pointercancel', letGo);

	new ResizeObserver(redraw).observe(ball);
	new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
	redraw();
})();
