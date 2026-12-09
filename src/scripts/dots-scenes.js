// The dots' animations (UV, 5 Dec 2026): what three or four dots do while a
// call is out. Nothing but dots: no trails, glow, blur, lines or shapes. A
// dot may move, change size, squash and turn; its hard shadow is the
// engine's (scripts/dots.js). Pool first (UV: "focus on the pool animations
// for cuesports"), then the site's earlier moves redrawn as dots alone, then
// the animation picker's scenes that were dots alone already.
//
// A scene is { id, name, cat, note, show, loop | fade, weight, run(p, R, n) }:
//   show    seconds a round lasts
//   loop    true: it ends where it began and simply goes round again
//   fade    [in, out]: it fades in until p = in and out from p = out, and the
//           next round is drawn afresh with new random numbers
//   weight  how often the engine picks it at random (1 if not given; pool 3)
//   off     true: never picked at random (still playable by name)
//   run     p from 0 to 1 over the round, R sixteen random numbers, n the
//           rounds played. Returns up to four dots, each
//           { x, y, z, h, s, a, sx, sy, rot }:
//             x, y   on the ring's scale: its centre 0, its line 1, y down
//             z      depth, -1 behind to 1 in front: the order they are drawn
//             h      height above the page, 0 to 1, for the shadow's length
//                    (if not given, from z: (z + 1) / 2)
//             s      size; 1 is a quarter of the ring's radius across
//             a      opacity
//             sx, sy a squash along the dot's own axes, turned by rot (radians)
//
// The 3D look is the dots' own since 26 Oct: the ring is the equator of an
// invisible sphere, a dot nearer the viewer is bigger and brighter (sp), and
// the pool table is seen at a slant, far balls smaller (onTable).
//
// Needs nothing. dots.js reads TDCDotScenes.

const TDCDotScenes = (() => {
	const TAU = Math.PI * 2, PI = Math.PI;
	const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
	const lerp = (a, b, t) => a + (b - a) * t;
	const seg = (p, a, b) => clamp((p - a) / (b - a));
	const easeInOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
	const easeOut = (t) => 1 - Math.pow(1 - t, 3);
	const easeIn = (t) => t * t * t;
	const backOut = (t, s = 1.7) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
	const pulse = (t) => Math.sin(PI * clamp(t));
	const twinkle = (p, r, n = 2.5) => Math.max(0, Math.sin(TAU * (p * n + r)));
	// Organic drift that comes back to where it started when p reaches 1.
	const nzl = (p, r, k = 1) => (Math.sin(TAU * (k * p + r)) + 0.55 * Math.sin(TAU * (2 * k * p + r * 1.9) + 1) + 0.3 * Math.sin(TAU * (3 * k * p + r * 2.7) + 2)) / 1.85;

	const D = (x, y, o) => Object.assign({ x, y }, o);
	const NONE = () => D(0, 0, { a: 0 });

	// ─── The sphere ───
	const DEPTH = 1;   // how much bigger a dot in front is: 2^(DEPTH × z)
	const sp = (v, s = 1, o) => D(v[0], v[1], Object.assign({ z: v[2], s: s * Math.pow(2, DEPTH * v[2]), a: 0.75 + 0.25 * v[2] }, o));
	const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
	const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
	const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
	// Dot i's place on the ring, a quarter apart from the top, clockwise.
	const ringAng = (i, turn = 0) => -PI / 2 + i * PI / 2 + turn;
	const ring = (i, turn = 0, r = 1) => { const a = ringAng(i, turn); return [r * Math.cos(a), r * Math.sin(a), 0]; };
	const polar = (a, r = 1, z = 0) => [r * Math.cos(a), r * Math.sin(a), z];
	// The picker's sphere: turned about x, then y.
	const rot3 = (v, ax, ay) => rotY(rotX(v, ax), ay);
	const onSphere = (lat, lon, tilt = 0.4, spin = 0, r = 0.85) => {
		const v = rot3([r * Math.cos(lat) * Math.cos(lon + spin), -r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon + spin)], tilt, 0);
		return [v[0], v[1], v[2] / r];
	};
	const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((v) => v.map((c) => c / Math.sqrt(3)));

	// ─── The pool table ───
	// Table units: x along its length, -1 to 1 (across the screen); y across
	// it, -0.5 (near) to 0.5 (far); h height above the cloth. Seen from the
	// player's side at a slant, the far side smaller (TAB.persp); its corners
	// stay inside the ring. Nothing of it is drawn: the cushions and pockets
	// are felt from how the balls move.
	const TAB = { a: 0.74, b: 0.31, persp: 0.12, lift: 0.9 };
	const onTable = (x, y, h, s, o) => {
		const v = y / 0.5, k = 1 / (1 + TAB.persp * v);
		return D(x * TAB.a * k, (-v * TAB.b - h * TAB.lift) * k, Object.assign({ z: -0.5 * v + 3 * h, s: s * k * (1 + 1.5 * h), h: 0.04 + 3 * h }, o));
	};
	// The physics: a ball's radius in table units, as big as it is drawn
	// (about twice a real ball's against the table, so it reads on a small ring),
	// drag in proportion to speed and rolling friction, the cushion keeping
	// `bank` of the speed into it, a ball within `cap` of a pocket dropping.
	const PT = { r: 0.09, s: 0.52, drag: 0.6, roll: 0.25, bank: 0.78, cap: 0.14, mouth: 0.19, middle: 0.11, dt: 1 / 480, every: 4 };
	const XL = 1 - PT.r, YL = 0.5 - PT.r;
	const POCKETS = [[-1, -0.5], [0, -0.5], [1, -0.5], [-1, 0.5], [0, 0.5], [1, 0.5]];
	const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
	const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
	const mul = (a, k) => [a[0] * k, a[1] * k];
	const len = (a) => Math.hypot(a[0], a[1]);
	const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
	const turn2 = (a, t) => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)];
	const onCloth = (q) => Math.abs(q[0]) < XL - 0.02 && Math.abs(q[1]) < YL - 0.02;
	// Where the cue ball must be to send O into the pocket at P.
	const ghost = (O, P) => sub(O, mul(unit(sub(P, O)), 2 * PT.r));
	// A shot: ball i struck at time t (s) from `from` towards `to`.
	const aim = (i, t, from, to, speed, extra) => { const d = unit(sub(to, from)); return Object.assign({ i, t, v: mul(d, speed), dir: d }, extra); };
	// Where a ball at A must meet the cushion at y = yc to go on to T, the
	// cushion keeping PT.bank of the speed into it.
	const bankX = (A, T, yc) => { const dA = Math.abs(A[1] - yc), dT = Math.abs(T[1] - yc); return (PT.bank * dA * T[0] + dT * A[0]) / (PT.bank * dA + dT); };
	// How far a ball rolls from a speed (the drag and rolling above).
	const rollFrom = (v) => { const t = Math.log(1 + PT.drag * v / PT.roll) / PT.drag; return (v - PT.roll * t) / PT.drag; };
	const speedFor = (dist) => { let lo = 0, hi = 8; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (rollFrom(m) < dist) lo = m; else hi = m; } return (lo + hi) / 2; };

	// The table played out once a round: every ball's place every 1/120 s.
	// A shot may carry spin (after the cue ball's first contact it is pushed
	// along its old line: + follow, - screw back) or a script (a jump or a
	// massé: its path until it lands, then the physics takes over).
	function simulate(balls, shots, dur) {
		const B = balls.map(([x, y]) => ({ x, y, vx: 0, vy: 0, h: 0, gone: -1, px: 0, py: 0, sc: null, sk: 0, sd: null, su: 0 }));
		const frames = [], dt = PT.dt, todo = shots.slice().sort((a, b) => a.t - b.t);
		let first = true;
		for (let s = 0, n = Math.ceil(dur / dt); s <= n; s++) {
			const t = s * dt;
			while (todo.length && todo[0].t <= t) {
				const sh = todo.shift(), b = B[sh.i];
				if (sh.script) b.sc = Object.assign({ t0: t }, sh.script);
				else { b.vx = sh.v[0]; b.vy = sh.v[1]; }
				b.sk = sh.spin || 0;
			}
			for (const b of B) {
				if (b.gone >= 0) continue;
				if (b.sc) {
					const tau = t - b.sc.t0;
					if (tau < b.sc.until) { const q = b.sc.at(tau); b.x = q[0]; b.y = q[1]; b.h = q[2] || 0; continue; }
					const q = b.sc.at(b.sc.until), q0 = b.sc.at(b.sc.until - 0.004);
					b.x = q[0]; b.y = q[1]; b.h = 0; b.vx = (q[0] - q0[0]) / 0.004; b.vy = (q[1] - q0[1]) / 0.004; b.sc = null;
				}
				if (b.sd && t < b.su) { b.vx += b.sd[0] * b.sk * dt; b.vy += b.sd[1] * b.sk * dt; }
				const v = Math.hypot(b.vx, b.vy);
				if (v > 0) { const k = Math.max(0, v - (PT.drag * v + PT.roll) * dt) / v; b.vx *= k; b.vy *= k; }
				b.x += b.vx * dt; b.y += b.vy * dt;
				for (const [px, py] of POCKETS) {
					if (Math.hypot(b.x - px, b.y - py) < PT.cap) { b.gone = t; b.px = px; b.py = py; b.vx = b.vy = 0; break; }
				}
				if (b.gone >= 0) continue;
				// A pocket's mouth: a ball meeting a cushion this close to a corner,
				// or to the middle of a long cushion, drops rather than bouncing.
				if (Math.abs(b.x) > XL || Math.abs(b.y) > YL) {
					const nearCorner = (Math.abs(b.x) > XL && Math.abs(b.y) > 0.5 - PT.mouth) || (Math.abs(b.y) > YL && Math.abs(b.x) > 1 - PT.mouth), nearMiddle = Math.abs(b.y) > YL && Math.abs(b.x) < PT.middle;
					if (nearCorner || nearMiddle) {
						b.gone = t; b.px = nearMiddle ? 0 : Math.sign(b.x); b.py = 0.5 * Math.sign(b.y); b.vx = b.vy = 0;
						continue;
					}
				}
				if (b.x > XL) { b.x = XL; b.vx = -Math.abs(b.vx) * PT.bank; } else if (b.x < -XL) { b.x = -XL; b.vx = Math.abs(b.vx) * PT.bank; }
				if (b.y > YL) { b.y = YL; b.vy = -Math.abs(b.vy) * PT.bank; } else if (b.y < -YL) { b.y = -YL; b.vy = Math.abs(b.vy) * PT.bank; }
			}
			for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
				const A = B[i], C = B[j];
				if (A.gone >= 0 || C.gone >= 0 || A.sc || C.sc || A.h > PT.r || C.h > PT.r) continue;
				const dx = C.x - A.x, dy = C.y - A.y, d = Math.hypot(dx, dy);
				if (d <= 0 || d >= 2 * PT.r) continue;
				const nx = dx / d, ny = dy / d, rv = (C.vx - A.vx) * nx + (C.vy - A.vy) * ny;
				if (rv < 0) {
					if (i === 0 && first && A.sk) { first = false; A.sd = unit([A.vx, A.vy]); A.su = t + 0.4; }
					else if (i === 0) first = false;
					A.vx += rv * nx; A.vy += rv * ny; C.vx -= rv * nx; C.vy -= rv * ny;
				}
				const push = (2 * PT.r - d) / 2;
				A.x -= nx * push; A.y -= ny * push; C.x += nx * push; C.y += ny * push;
			}
			if (s % PT.every === 0) frames.push(B.map((b) => [b.x, b.y, b.h]));
		}
		return { frames, gone: B.map((b) => b.gone), pocket: B.map((b) => [b.px, b.py]) };
	}
	// The balls at time t: placed from the frames; one that dropped slides to
	// its pocket and sinks out of sight.
	function ballsAt(res, t) {
		const f = t / (PT.dt * PT.every), i0 = clamp(Math.floor(f), 0, res.frames.length - 1), i1 = Math.min(res.frames.length - 1, i0 + 1), u = clamp(f - i0);
		return res.frames[i0].map((q0, k) => {
			const q1 = res.frames[i1][k];
			let x = lerp(q0[0], q1[0], u), y = lerp(q0[1], q1[1], u), h = lerp(q0[2], q1[2], u), s = PT.s, a = 1;
			const g = res.gone[k];
			if (g >= 0 && t > g) {
				const w = clamp((t - g) / 0.28), P = res.pocket[k], m = easeOut(clamp((t - g) / 0.14));
				x = lerp(x, P[0], m); y = lerp(y, P[1], m); h = -0.05 * w; s *= 1 - 0.5 * w; a = 1 - w;
			}
			return onTable(x, y, h, s, { a });
		});
	}
	// The cue's tip, a small dot above the cloth: it addresses the ball, draws
	// back, strikes and follows through, then fades. The only anticipation a
	// shot has.
	function tipAt(t, shot, ball) {
		const T = shot.t, d = shot.dir;
		let gap = 0.08;
		if (t >= T - 0.75 && t < T - 0.25) gap = lerp(0.08, 0.3, easeInOut(seg(t, T - 0.75, T - 0.25)));
		else if (t >= T - 0.25 && t < T) gap = lerp(0.3, 0, easeIn(seg(t, T - 0.25, T)));
		else if (t >= T) gap = -0.16 * easeOut(seg(t, T, T + 0.15));
		const back = PT.r + 0.02 + gap, a = 1 - seg(t, T + 0.12, T + 0.4);
		return onTable(ball[0] - d[0] * back, ball[1] - d[1] * back, 0.1, 0.28, { a });
	}
	// A pool scene: set up from R (balls, shots, which shots show a tip, which
	// ball should drop), played once and kept. A set-up whose target misses,
	// or that pots the cue ball, is drawn again with other numbers (up to ten
	// times), so what is seen is almost always a clean shot.
	const poolKept = new Map();
	function pool(id, name, note, show, setup) {
		return {
			id, name, cat: 'pool', note, show, fade: [0.06, 0.93], weight: 3,
			run(p, R) {
				const key = id + ':' + R.slice(0, 6).join(',');
				let S = poolKept.get(key);
				if (!S) {
					for (let k = 0; k < 10; k++) {
						const r = k ? R.map((v, j) => (v + 0.618 * k * (j + 1)) % 1) : R;
						S = setup(r);
						S.res = simulate(S.balls, S.shots, show);
						const okTarget = S.target === undefined || S.res.gone[S.target] >= 0, okCue = S.cueSafe === false || S.res.gone[0] < 0;
						if (okTarget && okCue && (!S.ok || S.ok(S.res))) break;
					}
					poolKept.set(key, S);
					if (poolKept.size > 40) poolKept.delete(poolKept.keys().next().value);
				}
				const t = p * show, dots = ballsAt(S.res, t);
				for (const k of S.tips || []) dots.push(tipAt(t, S.shots[k], S.balls[S.shots[k].i]));
				return dots.slice(0, 4);
			}
		};
	}
	const side = (r) => (r > 0.5 ? 1 : -1);
	// A corner pocket at the right or left end, near or far.
	const corner = (R0, R1) => [side(R0), 0.5 * side(R1)];

	const POOL = [
		pool('pot', 'Stop shot', 'Straight in: the object ball runs into the corner and the cue ball stops dead where it struck.', 4.2, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.42 + 0.18 * R[2]), P[1] * (0.1 + 0.3 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), C = sub(G, mul(d, 0.5 + 0.2 * R[4]));
			return { balls: [C, O, [-P[0] * (0.45 + 0.3 * R[5]), -P[1] * (0.3 + 0.4 * R[6])]], shots: [aim(0, 1, C, G, 1.7)], tips: [0], target: 1 };
		}),
		pool('screw', 'Screw back', 'Backspin: the object ball drops and the cue ball spins back towards the player.', 4.2, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.42 + 0.18 * R[2]), P[1] * (0.1 + 0.3 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), C = sub(G, mul(d, 0.45 + 0.15 * R[4]));
			return { balls: [C, O, [-P[0] * (0.5 + 0.3 * R[5]), -P[1] * (0.2 + 0.4 * R[6])]], shots: [aim(0, 1, C, G, 2, { spin: -4.2 })], tips: [0], target: 1 };
		}),
		pool('follow', 'Follow through', 'Topspin: the cue ball rolls on after the object ball and stops short of the pocket.', 4.2, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.3 + 0.15 * R[2]), P[1] * (0.05 + 0.25 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), C = sub(G, mul(d, 0.4 + 0.15 * R[4]));
			return { balls: [C, O, [-P[0] * (0.55 + 0.25 * R[5]), -P[1] * (0.2 + 0.4 * R[6])]], shots: [aim(0, 1, C, G, 1.85, { spin: 1.8 })], tips: [0], target: 1 };
		}),
		pool('cut', 'Cut', 'A thin cut into the corner: the object ball goes in and the cue ball flies off at a right angle, off the cushions.', 4.4, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.4 + 0.2 * R[2]), P[1] * (0.0 + 0.35 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), cut = (0.35 + 0.35 * R[4]) * side(R[5]), C = sub(G, mul(turn2(d, cut), 0.55));
			return { balls: [C, O, [-P[0] * (0.5 + 0.3 * R[6]), P[1] * (0.4 * R[7] - 0.2)]], shots: [aim(0, 1, C, G, 2.4)], tips: [0], target: 1, ok: () => onCloth(C) };
		}),
		pool('bank', 'Bank', 'The object ball goes across to the near cushion and back into the far middle pocket.', 4.6, (R) => {
			const far = side(R[0]), P = [0, 0.5 * far], yc = -far * YL;
			const O = [side(R[1]) * (0.4 + 0.2 * R[2]), -far * (0.15 + 0.1 * R[3])];
			const B = [bankX(O, P, yc), yc], d = unit(sub(B, O)), G = ghost(O, B), C = sub(G, mul(turn2(d, (0.1 + 0.2 * R[4]) * side(R[5])), 0.3));
			return { balls: [C, O, [-O[0] * 1.3, far * 0.2]], shots: [aim(0, 1, C, G, 2.6)], tips: [0], target: 1, ok: () => onCloth(C) };
		}),
		pool('combo', 'Combination', 'The cue ball sends one ball into another, which drops in the corner.', 4.4, (R) => {
			const P = corner(R[0], R[1]), B = [P[0] * (0.55 + 0.15 * R[2]), P[1] * (0.25 + 0.2 * R[3])];
			const dB = unit(sub(P, B)), GB = ghost(B, P), A = sub(GB, mul(turn2(dB, (0.1 + 0.15 * R[4]) * side(R[5])), 0.28));
			const dA = unit(sub(GB, A)), GA = ghost(A, GB), C = sub(GA, mul(turn2(dA, (0.05 + 0.15 * R[6]) * side(R[7])), 0.38));
			return { balls: [C, A, B], shots: [aim(0, 1, C, GA, 2.4)], tips: [0], target: 2, ok: () => onCloth(C) };
		}),
		pool('cannon', 'Cannon', 'Billiards: the cue ball glances off one ball and runs on to strike the other.', 4.2, (R) => {
			const A = [0.3 * side(R[0]) * R[1], 0.2 * (R[2] - 0.5)], B = [side(R[0]) * -(0.4 + 0.3 * R[3]), 0.25 * (R[4] - 0.5)];
			// The cue ball must meet A where the line to B is square to the line to
			// A (it leaves at a right angle): on the circle with AB as diameter.
			// Of the two such places, the one that leaves the cue ball on the cloth.
			const AB = unit(sub(B, A)), dist = len(sub(B, A)), th0 = Math.acos(clamp(2 * PT.r / dist));
			const plan = (sg) => {
				const G = add(A, mul(turn2(AB, th0 * sg), 2 * PT.r)), u = unit(sub(B, G)), dA = unit(sub(A, G)), w = unit(add(dA, mul(u, 0.85)));
				return { G, C: sub(G, mul(w, 0.32)) };
			};
			let q = plan(side(R[5]));
			if (!onCloth(q.C)) q = plan(-side(R[5]));
			return { balls: [q.C, A, B], shots: [aim(0, 1, q.C, q.G, 2.6)], tips: [0], ok: (res) => onCloth(q.C) && res.gone.every((g) => g < 0) };
		}),
		pool('jump', 'Jump shot', 'A ball in the way: the cue ball hops over it, its shadow falling away beneath, and pots the ball behind.', 4.2, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.45 + 0.15 * R[2]), P[1] * (0.1 + 0.3 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), K = sub(G, mul(d, 0.36)), C = sub(G, mul(d, 0.8)), T = 0.42;
			const script = { until: T, at: (tau) => { const s = clamp(tau / T); return [lerp(C[0], G[0], s), lerp(C[1], G[1], s), 0.22 * 4 * s * (1 - s)]; } };
			return { balls: [C, K, O], shots: [{ i: 0, t: 1, dir: d, script }], tips: [0], target: 2 };
		}),
		pool('masse', 'Massé', 'A ball in the way: the cue ball curves round it and pots the ball behind.', 4.4, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.42 + 0.12 * R[2]), P[1] * (0.22 + 0.12 * R[3])];
			const d = unit(sub(P, O)), G = ghost(O, P), C = sub(G, mul(d, 0.6)), n = [-d[1], d[0]], toward = n[1] * -P[1] > 0 ? 1 : -1;
			const K = sub(add(C, mul(d, 0.3)), mul(n, 0.05 * toward));   // still in the way of the straight shot
			// A cubic curve: out to the side round the blocker, and in along the
			// line to the pocket, so it meets the object ball nearly full.
			const C1 = add(add(C, mul(d, 0.1)), mul(n, 0.62 * toward)), C2 = add(sub(G, mul(d, 0.25)), mul(n, 0.1 * toward)), T = 0.5;
			const M = add(add(mul(C, 0.125), mul(C1, 0.375)), add(mul(C2, 0.375), mul(G, 0.125)));
			const at = (tau) => {
				const q = clamp(tau / T), s = q * (1.15 - 0.15 * q), u = 1 - s;
				return add(add(mul(C, u * u * u), mul(C1, 3 * u * u * s)), add(mul(C2, 3 * u * s * s), mul(G, s * s * s)));
			};
			return { balls: [C, K, O], shots: [{ i: 0, t: 1, dir: unit(sub(C1, C)), script: { until: T, at } }], tips: [0], target: 2, ok: () => onCloth(C) && onCloth(M) };
		}),
		pool('kick', 'Kick shot', 'Snookered: the cue ball goes off the cushion first and comes back to pot the ball.', 4.6, (R) => {
			const P = corner(R[0], R[1]), O = [P[0] * (0.4 + 0.2 * R[2]), P[1] * (0.0 + 0.2 * R[3])];
			const G = ghost(O, P), C = [-P[0] * (0.7 + 0.15 * R[4]), O[1] + 0.1 * (R[5] - 0.5)], K = add(mul(C, 0.5), mul(G, 0.5));
			const yc = P[1] > 0 ? -YL : YL, B = [bankX(C, G, yc), yc];
			return { balls: [C, K, O], shots: [aim(0, 1, C, B, 3)], tips: [0], target: 2, ok: () => Math.abs(B[0]) > 0.17 };
		}),
		pool('lag', 'Lag', 'Two balls struck together to the far cushion and back: the one that stops nearer the near cushion breaks.', 5.2, (R) => {
			const C1 = [-0.8, 0.18], C2 = [-0.8, -0.18], back = (x) => (XL - C1[0]) + (XL - x);
			// The cushion keeps PT.bank of the speed: roll the first stretch, then
			// what is left; the speeds are found so each comes back to x.
			const fit = (x) => { let lo = 0.5, hi = 8; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, run = XL - C1[0]; const vAt = (v) => { let s = v, d = 0; const dt = 0.002; while (d < run && s > 0) { s = Math.max(0, s - (PT.drag * s + PT.roll) * dt); d += s * dt; } return s; }; const v = vAt(m) * PT.bank; const total = run + rollFrom(v); if (total < back(x)) lo = m; else hi = m; } return (lo + hi) / 2; };
			const v1 = fit(-0.62 - 0.2 * R[0]), v2 = fit(-0.62 - 0.2 * R[1]);
			return { balls: [C1, C2], shots: [aim(0, 1, C1, [1, C1[1]], v1), aim(1, 1.06, C2, [1, C2[1]], v2)], tips: [0, 1] };
		}),
		pool('safety', 'Safety', 'A soft touch: the cue ball rolls up and stops tucked behind a ball, the other hidden from it.', 4.4, (R) => {
			const O = [side(R[0]) * (0.55 + 0.2 * R[1]), 0.3 * (R[2] - 0.5)], K = [0.1 * (R[3] - 0.5), 0.25 * (R[4] - 0.5)];
			const u = unit(sub(K, O)), S = add(K, mul(u, 0.17)), from = (sg) => add(S, mul(turn2(u, 1.2 * sg), 0.5));
			const C = onCloth(from(side(R[5]))) ? from(side(R[5])) : from(-side(R[5]));
			return { balls: [C, K, O], shots: [aim(0, 1, C, S, speedFor(len(sub(S, C))))], tips: [0], ok: (res) => onCloth(C) && res.gone.every((g) => g < 0) };
		}),
		pool('break', 'Break', 'The cue ball smashes into a rack of three and they scatter off the cushions until they roll to rest.', 4.4, (R) => {
			const C = [-0.6, 0.08 * (R[0] - 0.5)], apex = [0.45, 0], dx = 2 * PT.r * Math.cos(PI / 6) + 0.002;
			return { balls: [C, apex, [apex[0] + dx, -PT.r - 0.001], [apex[0] + dx, PT.r + 0.001]], shots: [aim(0, 0.7, C, [apex[0], 0.03 * (R[1] - 0.5)], 3.6)], cueSafe: false };
		}),
		{
			id: 'rack', name: 'Rack', cat: 'pool', weight: 3, show: 3.8, fade: [0.06, 0.92],
			note: 'Setting up: three balls roll in to the rack on the foot spot and the cue ball comes back to the head of the table.',
			run(p, R) {
				const apex = [0.45, 0], dx = 2 * PT.r * Math.cos(PI / 6);
				const homes = [[-0.5, 0], apex, [apex[0] + dx, -PT.r], [apex[0] + dx, PT.r]];
				return homes.map((H, i) => {
					const from = [lerp(-0.85, 0.85, R[i]), side(R[i + 4]) * (0.25 + 0.15 * R[i + 8])], q = 1 - Math.pow(1 - seg(p, 0.08 + i * 0.1, 0.55 + i * 0.1), 2);
					return onTable(lerp(from[0], H[0], q), lerp(from[1], H[1], q), 0, PT.s);
				});
			}
		}
	];

	// ─── The earlier moves, as dots alone ───
	// The site's waiting moves until 5 Dec, each now one scene for all four
	// dots, with no trail, glow, blur, floor or disc drawn.
	const tangent = (v) => Math.atan2(v[1], v[0]) + PI / 2;
	const RING = [
		{ id: 'hop', name: 'Hop', note: 'Each in turn hops up off the page and lands, as the ring turns a little.', show: 2.4, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const q = seg(p, i * 0.22, i * 0.22 + 0.3), up = Math.sin(PI * q), land = q >= 1 ? Math.exp(-(p - i * 0.22 - 0.3) * 40) : 0, v = ring(i, PI / 2 * p);
				v[2] = 0.85 * up;
				return sp(v, 1, { sx: 1 + 0.35 * land, sy: 1 - 0.25 * land + 0.15 * up, rot: tangent(v) });
			});
		} },
		{ id: 'splat', name: 'Splat', note: 'Each in turn rises slowly, falls faster and faster, splats flat on the page and wobbles back to round.', show: 3, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const q = seg(p, i * 0.24, i * 0.24 + 0.2), z = q < 0.7 ? Math.sin(PI / 2 * q / 0.7) : 1 - easeIn((q - 0.7) / 0.3), tau = p - i * 0.24 - 0.2, v = ring(i);
				const w = q >= 1 ? Math.exp(-tau * 10) * Math.cos(tau * 40) : 0;
				v[2] = 0.95 * z;
				return sp(v, 1, { sx: 1 + 0.9 * w, sy: 1 - 0.5 * w, rot: tangent(v) });
			});
		} },
		{ id: 'dive', name: 'Dive', note: 'A hop, but down into the page: each in turn sinks, small, and comes back up.', show: 2.4, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const q = seg(p, i * 0.22, i * 0.22 + 0.3), v = ring(i, -PI / 2 * p);
				v[2] = -0.9 * Math.sin(PI * q);
				return sp(v);
			});
		} },
		{ id: 'over', name: 'Over and under', note: 'Opposite dots swap places through the middle, one over the top of the sphere and one underneath; then the other pair.', show: 3.2, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const pair = i % 2, q = easeInOut(seg(p, pair * 0.45, pair * 0.45 + 0.45)), a = ring(i), b = ring(i + 2), up = i < 2 ? 1 : -1;
				const w = 0.12 * up * Math.sin(PI * q);   // a little to one side, so they pass rather than meet
				return sp([lerp(a[0], b[0], q) - a[1] * w, lerp(a[1], b[1], q) + a[0] * w, 0.95 * up * Math.sin(PI * q)]);
			});
		} },
		{ id: 'tilt', name: 'Tilt', note: 'Two laps on an orbit that tips over towards you and back.', show: 4, loop: true, run(p) {
			const t = 1.1 * Math.pow(Math.sin(PI * p), 2);
			return [0, 1, 2, 3].map((i) => sp(rotZ(rotX(ring(i, 2 * TAU * easeInOut(p)), t), 0.5)));
		} },
		{ id: 'spiral', name: 'Spiral', note: 'Round and up to the top of the sphere, where they meet in front, and back down.', show: 3.6, loop: true, run(p) {
			const lat = 1.45 * Math.pow(Math.sin(PI * p), 2);
			return [0, 1, 2, 3].map((i) => { const lon = ringAng(i, 2 * TAU * p); return sp([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]); });
		} },
		{ id: 'weave', name: 'Weave', note: 'Round the ring weaving above and below the page.', show: 3, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => { const lon = ringAng(i, PI * p); return sp(polar(lon, 1 - 0.08 * (1 - Math.cos(8 * lon)), 0.7 * Math.sin(4 * lon))); });
		} },
		{ id: 'zigzag', name: 'Zigzag', note: 'Round the ring in sharp switchbacks in and out.', show: 3, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => { const lon = ringAng(i, PI * p), f = (lon * 8 / TAU) % 1, tri = 1 - Math.abs(2 * ((f + 1) % 1) - 1); return sp(polar(lon, 1 - 0.34 * tri)); });
		} },
		{ id: 'reverse', name: 'Reverse', note: 'A backpedal, then a surge forward: a quarter lap on.', show: 2.6, loop: true, run(p) {
			const turn = PI / 2 * p - 0.3 * Math.sin(TAU * p);
			return [0, 1, 2, 3].map((i) => sp(ring(i, turn), 1, { z: 0 }));
		} },
		{ id: 'wobble', name: 'Wobble', note: 'An unsteady, tipsy way round.', show: 4, loop: true, run(p, R) {
			return [0, 1, 2, 3].map((i) => sp(polar(ringAng(i, PI / 2 * p + 0.25 * nzl(p, R[i], 2)), 0.88 + 0.1 * nzl(p, R[i + 4], 3), 0.4 * nzl(p, R[i + 8], 2))));
		} },
		{ id: 'jitter', name: 'Jitter', note: 'One after another they start to shiver, charging up; then all four dash a quarter of the way round together.', show: 2.8, loop: true, run(p) {
			const dash = easeInOut(seg(p, 0.72, 0.9));
			return [0, 1, 2, 3].map((i) => {
				const shake = 0.07 * seg(p, i * 0.15, 0.72) * (1 - seg(p, 0.72, 0.76));
				return sp(polar(ringAng(i, PI / 2 * dash + shake * Math.sin(p * 400 + i)), 1 - shake * (1 + Math.cos(p * 330 + i * 2))));
			});
		} },
		{ id: 'shoot', name: 'Shoot', note: 'Each in turn pulls back and shoots a full lap round, over the others, overshoots and settles home.', show: 3.6, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const q = seg(p, i * 0.24, i * 0.24 + 0.26), back = -0.2 * pulse(seg(q, 0, 0.3)), go = q > 0.3 ? backOut(seg(q, 0.3, 1), 1.6) : 0;
				const v = polar(ringAng(i, back + TAU * go), 1);
				v[2] = 0.8 * pulse(seg(q, 0.3, 0.85));
				return sp(v);
			});
		} },
		{ id: 'settle', name: 'Settle', note: 'Easing to a stop, a breath, and away again.', show: 3.4, loop: true, run(p) {
			const g = p < 0.4 ? 0.5 * easeOut(p / 0.4) : p < 0.7 ? 0.5 : 0.5 + 0.5 * easeIn((p - 0.7) / 0.3), b = pulse(seg(p, 0.4, 0.7));
			return [0, 1, 2, 3].map((i) => sp(ring(i, PI / 2 * g), 1 + 0.35 * b));
		} },
		{ id: 'burst', name: 'Burst', note: 'They gather in the middle, crouch together, burst out across a tilted plane and settle back on the ring.', show: 2.8, loop: true, reroll: true, run(p, R) {
			const tilt = 0.5 + 0.6 * R[0], axis = TAU * R[1], gather = easeInOut(seg(p, 0, 0.3)), out = seg(p, 0.42, 0.62), flat = easeInOut(seg(p, 0.62, 1));
			const crouch = pulse(seg(p, 0.3, 0.44));
			return [0, 1, 2, 3].map((i) => {
				const home = ring(i), plane = rotZ(rotX(rotZ(home, -axis), tilt * (1 - flat)), axis);
				if (p < 0.42) return sp([home[0] * (1 - 0.95 * gather), home[1] * (1 - 0.95 * gather), 0.3 * gather], 1 - 0.25 * crouch);
				const k = (0.05 + 0.95 * backOut(out, 1.4)) * lerp(0.93, 1, flat);
				return sp([plane[0] * k, plane[1] * k, plane[2] * k]);
			});
		} },
		{ id: 'collide', name: 'Collide', note: 'Two pairs rush together across the middle, squash as they meet and bounce back.', show: 2.4, loop: true, run(p) {
			const q = p < 0.45 ? easeIn(p / 0.45) : 1 - easeOut((p - 0.45) / 0.55), meet = Math.exp(-Math.abs(p - 0.45) * 30);
			return [0, 1, 2, 3].map((i) => {
				const y = i < 2 ? -0.32 : 0.32, sx = i % 2 ? 1 : -1, X = Math.sqrt(1 - y * y);
				return sp([sx * lerp(X, PT.r + 0.05, q), y, 0.2 * Math.sin(PI * q) * (i < 2 ? 1 : -1)], 1, { sx: 1 - 0.35 * meet, sy: 1 + 0.3 * meet, rot: 0 });
			});
		} },
		{ id: 'wave', name: 'Wave', note: 'A stadium wave: each lifts off the page in turn as it passes.', show: 2.4, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => { const v = ring(i); v[2] = 0.85 * Math.pow(Math.max(0, Math.sin(TAU * (p - i / 4))), 3); return sp(v); });
		} },
		{ id: 'binary', name: 'Binary', note: 'Two pairs spinning round themselves while they circle each other.', show: 3.2, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const pair = i >> 1, c = polar(-PI / 2 + PI * p + pair * PI, 0.55), psi = 2 * TAU * p + (i % 2) * PI;
				return sp([c[0] + 0.38 * Math.cos(psi), c[1] + 0.12 * Math.sin(psi), 0.7 * Math.sin(psi)]);
			});
		} },
		{ id: 'moons', name: 'Moons', note: 'Two bigger dots circle the middle, each with a small moon that passes in front and behind.', show: 4, loop: true, run(p) {
			const hosts = [0, 1].map((k) => polar(-PI / 2 + PI * p + k * PI, 0.5));
			return [sp(hosts[0], 1.2), sp(hosts[1], 1.2)].concat([0, 1].map((k) => {
				const a = 3 * TAU * p + k * PI, m = rotX([0.38 * Math.cos(a), 0.38 * Math.sin(a), 0], 1.1);
				return sp([hosts[k][0] + m[0], hosts[k][1] + m[1], m[2] / 0.38 * 0.8], 0.6);
			}));
		} },
		{ id: 'atom', name: 'Atom', note: 'Each on its own tilted orbit, like electrons, growing as they swing towards you.', show: 4, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => sp(rotZ(rotX(polar(TAU * p * (i % 2 ? 1 : -1) + i, 0.85), 1.2), i * PI / 4)));
		} },
		{ id: 'ball', name: 'Spinning ball', note: 'Four spots on an invisible ball that spins and tumbles.', show: 5, loop: true, run(p) {
			return TETRA.map((v) => sp(rotX(rotY(v.map((c) => c * 0.8), TAU * p), 0.5 + 0.3 * Math.sin(TAU * p))));
		} },
		{ id: 'conga', name: 'Conga', note: 'Single file behind a leader: round the ring, diving through the middle twice a lap, once over and once under.', show: 3.6, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const th = -PI / 2 + TAU * (p - i * 0.06), d = Math.pow(Math.sin(th), 4);
				return sp(polar(th, 1 - 0.75 * d, 0.6 * d * Math.sign(Math.sin(th))));
			});
		} },
		{ id: 'steamroll', name: 'Steamroll', note: 'An invisible ball rolls round the ring and presses each dot flat as it goes over.', show: 3, loop: true, run(p) {
			const at = -PI / 2 + TAU * p;
			return [0, 1, 2, 3].map((i) => {
				const a = ringAng(i, PI / 4), dd = Math.atan2(Math.sin(a - at), Math.cos(a - at)), f = Math.exp(-Math.pow(dd / 0.3, 2)), v = polar(a, 1 - 0.06 * f, -0.3 * f);
				return sp(v, 1, { sx: 1 + 0.8 * f, sy: 1 - 0.6 * f, rot: tangent(v) });
			});
		} },
		{ id: 'blackhole', name: 'Black hole', note: 'They spiral into the middle, faster and faster, and vanish; then burst back out onto the ring.', show: 3.6, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const q = easeIn(seg(p, i * 0.05, 0.5 + i * 0.05)), o = seg(p, 0.72, 1), r = p < 0.72 ? 1 - q : easeOut(o), a = ringAng(i, 4 * TAU * q);
				return sp(polar(a, Math.max(0, r), -0.6 * (p < 0.72 ? q : 1 - o)), 1, { a: p < 0.72 ? 1 - seg(q, 0.85, 1) : seg(o, 0, 0.2) });
			});
		} },
		{ id: 'merge', name: 'Merge', note: 'Pairs come together into one dot, swell, and part again.', show: 3.6, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const pair = i >> 1, q = pulse(seg(p, pair * 0.5, pair * 0.5 + 0.45)), mid = ringAng(pair * 2 + 0.5), home = ring(i);
				const m = polar(mid, 0.45);
				return sp([lerp(home[0], m[0], easeInOut(q)), lerp(home[1], m[1], easeInOut(q)), 0.5 * q], 1 + 0.4 * Math.pow(q, 6));
			});
		} }
	].map((s) => Object.assign({ cat: 'ring' }, s));

	// ─── The animation picker's scenes that were dots alone ───
	// From /sandbox/animations/ before 5 Dec, on the ring's scale (the picker
	// drew a 40-unit ring in a 100-unit box), their trails and glow left out.
	function wall(o, lim) {
		const d = Math.hypot(o.x, o.y);
		if (d > lim) { const nx = o.x / d, ny = o.y / d, vn = o.vx * nx + o.vy * ny; if (vn > 0) { o.vx -= 2 * vn * nx; o.vy -= 2 * vn * ny; } o.x = nx * lim; o.y = ny * lim; }
	}
	function bump(b, r) {
		for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
			const A = b[i], B = b[j], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
			if (d > 0 && d < 2 * r) {
				const nx = dx / d, ny = dy / d, rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
				if (rv < 0) { A.vx += rv * nx; A.vy += rv * ny; B.vx -= rv * nx; B.vy -= rv * ny; }
				const push = (2 * r - d) / 2; A.x -= nx * push; A.y -= ny * push; B.x += nx * push; B.y += ny * push;
			}
		}
	}
	function ringBreak(t, R) {
		const r = 0.1125, dt = 1 / 120;
		const b = [{ x: -0.7, y: 0, vx: 1.95, vy: (R[0] - 0.5) * 0.15 }, { x: 0.25, y: 0, vx: 0, vy: 0 }, { x: 0.455, y: -0.12, vx: 0, vy: 0 }, { x: 0.455, y: 0.12, vx: 0, vy: 0 }];
		for (let s = 0, n = Math.floor(t / dt); s < n; s++) {
			for (const o of b) { o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= 1 - 0.7 * dt; o.vy *= 1 - 0.7 * dt; wall(o, 0.95 - r); }
			bump(b, r);
		}
		return b;
	}
	function gas(t, R, total) {
		const r = 0.1, dt = 1 / 120;
		const b = [0, 1, 2, 3].map((i) => ({ x: i % 2 ? 0.25 : -0.25, y: i < 2 ? -0.25 : 0.25, vx: Math.cos(R[i] * TAU), vy: Math.sin(R[i] * TAU) }));
		for (let s = 0, n = Math.floor(t / dt); s < n; s++) {
			const v = 0.2 + 2.25 * Math.sin(PI * clamp(s * dt / total));
			for (const o of b) { const l = Math.hypot(o.vx, o.vy) || 1; o.vx /= l; o.vy /= l; o.x += o.vx * v * dt; o.y += o.vy * v * dt; wall(o, 0.925 - r); }
			bump(b, r);
		}
		return b;
	}
	const PICKED = [
		{ id: 'night-sky', name: 'Night sky', note: 'Four stars in a new sky each time, twinkling as it turns slowly.', show: 5, fade: [0.12, 0.88], run(p, R) {
			const rot = 0.25 * p, c = Math.cos(rot), s = Math.sin(rot);
			return [0, 1, 2, 3].map((i) => {
				const x = -0.6 + 1.2 * R[i], y = -0.6 + 1.2 * R[i + 4], tw = Math.pow(twinkle(p, R[i + 8], 2 + i * 0.5), 2);
				return D(x * c - y * s, x * s + y * c, { s: 0.45 + 0.6 * tw, a: 0.35 + 0.65 * tw, z: 0.3 * tw });
			});
		} },
		{ id: 'fireflies', name: 'Fireflies', note: 'Four fireflies wander in the dark, each lighting up and rising at its own pace.', show: 6, loop: true, run(p, R) {
			return [0, 1, 2, 3].map((i) => {
				const on = Math.pow(Math.max(0, Math.sin(TAU * (p * (2 + (i % 2)) + R[i + 8]))), 4);
				return D(0.6 * nzl(p, R[i], 1), 0.45 * nzl(p, R[i + 4], 1), { s: 0.55 + 0.35 * on, a: 0.12 + 0.88 * on, z: 0.6 * on });
			});
		} },
		{ id: 'shooting-star', name: 'Shooting star', note: 'A quiet sky of three stars; once a round, at a new time and angle, a shooting star streaks across.', show: 4, fade: [0.05, 0.95], run(p, R) {
			const dir = R[1] > 0.5 ? 1 : -1, q = easeInOut(seg(p, 0.3 + R[2] * 0.25, 0.48 + R[2] * 0.25)), x0 = dir * -0.75, y0 = -0.7 + 0.35 * R[3], dx = dir * 1.35, dy = 0.45 + 0.3 * R[4];
			const dots = [D(x0 + dx * q, y0 + dy * q, { s: 0.9, sx: 1 + 1.6 * pulse(q), sy: 1 - 0.3 * pulse(q), rot: Math.atan2(dy, dx), a: pulse(q), z: 0.5 })];
			for (let i = 1; i < 4; i++) { const tw = twinkle(p, R[5 + i], 2.2); dots.push(D(-0.6 + 1.2 * R[8 + i], -0.5 + R[11 + i], { s: 0.4 + 0.4 * tw, a: 0.3 + 0.7 * tw })); }
			return dots;
		} },
		{ id: 'follow-through', name: 'Follow through', note: 'The leader stops dead; the ones behind carry on, overshoot and spring back, each a little later. Then the same coming home.', show: 4.4, loop: true, run(p) {
			const S = 4.4, T = p * S, dt = 1 / 120, lead = (t) => { const u = t / S; return lerp(-0.4, 0.5, easeIn(seg(u, 0, 0.12))) - 0.9 * easeIn(seg(u, 0.5, 0.62)); }, xs = [-0.4, -0.5625, -0.725, -0.8875], vs = [0, 0, 0, 0];
			for (let s = 0, n = Math.floor(T / dt); s < n; s++) { xs[0] = lead(s * dt); for (let i = 1; i < 4; i++) { const acc = 170 * (xs[i - 1] - 0.1625 - xs[i]) - 9 * vs[i]; vs[i] += acc * dt; xs[i] += vs[i] * dt; } }
			return xs.map((x, i) => D(0.62 * x + 0.12, 0, { s: [1.3, 1.05, 0.85, 0.65][i], a: [1, 0.85, 0.7, 0.55][i] }));
		} },
		{ id: 'arcs', name: 'Arcs', note: 'A juggler\'s fountain of four, high over and towards you, low back, squashing at each catch.', show: 3, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => {
				const ph = TAU * (p * 2 + i / 4), up = Math.sin(ph), c = Math.exp(-Math.abs(up) * 12);
				return D(-0.55 * Math.cos(ph), up > 0 ? 0.35 - 0.85 * up : 0.35 - 0.1 * up, { z: up > 0 ? 0.6 * up : 0, s: up > 0 ? Math.pow(2, 0.6 * up) : 1, sx: 1 + 0.3 * c, sy: 1 - 0.25 * c });
			});
		} },
		{ id: 'binary-counter', name: 'Binary counter', note: 'Four bits count from 0 to 15: big is 1, small is 0, each flip a little hop.', show: 8, loop: true, run(p) {
			const n = Math.min(15, Math.floor(p * 16)), fr = (p * 16) % 1;
			return [0, 1, 2, 3].map((i) => {
				const bit = (n >> (3 - i)) & 1, prev = (((n + 15) % 16) >> (3 - i)) & 1, hop = bit !== prev ? pulse(fr / 0.3) : 0;
				return D(-0.45 + 0.3 * i, -0.15 * hop, { s: bit ? 1.3 : 0.6, a: bit ? 1 : 0.3, z: 0.4 * hop, sy: 1 + 0.2 * hop });
			});
		} },
		{ id: 'brownian', name: 'Brownian motion', note: 'A grain of pollen jostled about by three quick molecules.', show: 6, loop: true, run(p, R) {
			const dots = [D(0.175 * nzl(p, R[0], 2), 0.175 * nzl(p, R[1], 2), { s: 1.7 })];
			for (let i = 1; i < 4; i++) { let x = 0.75 * nzl(p, R[2 * i], 5 + i), y = 0.75 * nzl(p, R[2 * i + 1], 4 + i); const d = Math.hypot(x, y); if (d > 0.825) { x *= 0.825 / d; y *= 0.825 / d; } dots.push(D(x, y, { s: 0.55, a: 0.7 })); }
			return dots;
		} },
		{ id: 'heat', name: 'Heat', note: 'A gas warms up and cools down: the dots crawl, race, then crawl again.', show: 4.4, fade: [0.04, 0.94], run(p, R) {
			const heat = Math.sin(PI * p);
			return gas(p * 4.4, R, 4.4).map((o) => D(o.x, o.y, { a: 0.5 + 0.5 * heat, s: 0.8 + 0.3 * heat, z: 0.4 * heat }));
		} },
		{ id: 'polar-satellites', name: 'Polar satellites', note: 'Each on its own orbit over the poles, crossing at the top and bottom.', show: 5, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => sp(onSphere(TAU * p + i * 0.8, i * PI / 4, 0.5, 0)));
		} },
		{ id: 'meridians', name: 'Meridians', note: 'Each goes right round the globe over both poles, one behind another.', show: 5, loop: true, run(p) {
			return [0, 1, 2, 3].map((i) => sp(onSphere(-PI / 2 + TAU * (p + i * 0.07), i * PI / 2, 0.5, TAU * p)));
		} },
		{ id: 'breathing-ball', name: 'Breathing ball', note: 'The four at the corners of a tetrahedron on a ball that turns and breathes in and out.', show: 5, loop: true, run(p) {
			const r = 0.55 + 0.25 * Math.sin(TAU * p * 2);
			return TETRA.map((v) => { const w = rot3(v.map((c) => c * r), 0.6, TAU * p); return sp([w[0], w[1], w[2] / r], 0.9); });
		} },
		{ id: 'orbiting-rings', name: 'Orbiting rings', note: 'Two pairs on crossing rings round the sphere, like a gyroscope frame.', show: 5, loop: true, run(p) {
			const at = (i, th) => { const w = rot3([0.75 * Math.cos(th), 0.75 * Math.sin(th), 0], i ? 1.2 : 0.3, i ? 0.8 : -0.6); return [w[0], w[1], w[2] / 0.75]; };
			return [0, 1, 2, 3].map((k) => sp(at(k % 2, TAU * p * (k % 2 ? 1 : -1) + (k > 1 ? PI : 0)), 0.9));
		} },
		{ id: 'ring-break', name: 'Break in the ring', note: 'A cue dot breaks a rack of three; they scatter off the ring as if it were a cushion until they come to rest.', show: 3.2, fade: [0.03, 0.92], run(p, R) {
			return ringBreak(p * 3.2, R).map((o) => D(o.x, o.y, { s: 0.9, h: 0.1 }));
		} },
		{ id: 'swarm', name: 'Swarm', note: 'All four fly free and fast, crossing and looping.', show: 4, loop: true, run(p, R) {
			return [0, 1, 2, 3].map((i) => { let x = 0.75 * nzl(p, R[i], 3), y = 0.75 * nzl(p, R[i + 4], 3); const d = Math.hypot(x, y); if (d > 0.85) { x *= 0.85 / d; y *= 0.85 / d; } return D(x, y, { z: 0.5 * nzl(p, R[i + 8], 2) }); });
		} },
		{ id: 'breathe', name: 'Breathe', note: 'They stay on the ring and only breathe.', show: 3, loop: true, run(p) {
			const b = Math.pow(Math.sin(PI * p * 2), 2);
			return [0, 1, 2, 3].map((i) => { const v = ring(i); return D(v[0], v[1], { s: 1 + 0.3 * b, a: 0.55 + 0.45 * b, z: 0.3 * b }); });
		} }
	].map((s) => Object.assign({ cat: 'picked' }, s));

	const CATS = [
		['pool', 'Pool', 'Cue sports first (UV, 5 Dec): a table seen at a slant, its cushions and pockets felt from how the balls move, never drawn. A small dot is the cue\'s tip.'],
		['ring', 'On the ring', 'The site\'s waiting moves until 5 Dec, redrawn as dots alone.'],
		['picked', 'From the picker', 'The animation picker\'s scenes that were dots alone already.']
	];

	// Out of the loop (UV, 9 Dec, by number on /sandbox/loop/: "Remove 1-14,
	// 15-17, 21, 22, 23, 24, 25, 26, 27, 29, 30, 35, 36, 37, 38, 39, 41, 42,
	// 44, 46, 49, 53"): never picked at random, still playable by name, and
	// still on the picker. Sixteen stay in the loop.
	const OFF = new Set([
		'pot', 'screw', 'follow', 'cut', 'bank', 'combo', 'cannon', 'jump', 'masse', 'kick', 'lag', 'safety', 'break', 'rack',
		'hop', 'splat', 'dive', 'weave', 'zigzag', 'reverse', 'wobble', 'jitter', 'shoot', 'settle', 'collide', 'wave',
		'conga', 'steamroll', 'blackhole', 'merge',
		'night-sky', 'shooting-star', 'follow-through', 'binary-counter', 'heat', 'breathing-ball', 'breathe'
	]);
	const list = POOL.concat(RING, PICKED);
	for (const s of list) if (OFF.has(s.id)) s.off = true;
	const unknown = [...OFF].filter((id) => !list.some((s) => s.id === id));
	if (unknown.length) console.error('[Dots] dots-scenes.js marks off animations it does not have: ' + unknown.join(', '));

	return { list, cats: CATS, NONE };
})();
