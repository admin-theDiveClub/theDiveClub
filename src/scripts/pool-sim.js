// The pool table's play, without the drawing (UV, 3 Dec: "Use the same rules for
// play and table physics that we used for the hero and banner animations on the
// site but keep the current aesthetic"): hero.js's table, physics, pockets and
// shot picker, copied from it, for a page that draws a table its own way. The
// sport icons' pool table (sport-icons.js) is drawn from it, as dots.
//
//   const sim = TDCPoolSim.create(hx, hz)   a table of bed half-width hx and
//                                           half-length hz, in balls, its three
//                                           balls set out
//   sim.tick(dt)                            the table dt seconds on: rolling, or
//                                           working out and playing the next shot
//   sim.table(hx, hz, carry)                a new size of bed under the balls;
//                                           carry: each ball goes out with the
//                                           bed (a table being stretched)
//   sim.HX, sim.HZ                          the bed's half-width and half-length now
//   sim.size(r)                             the balls' radius, for a page that draws
//                                           them another size than the table's own (the
//                                           sport icons' dots), so they touch where they
//                                           look to
//   sim.balls                               the cue ball, then the two object
//                                           balls: { x, z, y, state, pk, bounced }
//   sim.R, sim.VOID_Y, sim.DROP_H           a ball's radius, how deep a potted
//                                           ball falls before it is gone, how high
//                                           a new one drops from
//   sim.shots                               how many shots have been played (a
//                                           page clears its trails when it changes)
//   sim.fade                                1 while the balls move, falling to 0
//                                           over the wait before the next shot, as
//                                           the hero's trails fade (trailFade)
//   TDCPoolSim.P                            the tunables, one set read by every
//                                           table on the page as it plays: a change
//                                           takes at once (/sandbox/table/'s sliders)
//
// create's third argument, for a table played by the same physics and the same
// shot picker but set out another way (12 Dec, the sport icons' dots, UV: "use the
// same physics as the pool hero animation but in the same aesthetic as it is now"):
//   objs       how many object balls (2)
//   rest       true: a potted ball waits, gone, until everything has stopped, then
//              REST seconds later comes back on the cloth at once, not dropped in
//   place(b, i, free)  where ball i (0 the cue ball) goes, [x, z] or null for
//              anywhere clear; free(x, z, gap) whether a spot is clear (with rest)
//   on()       which object balls the shot may be at, by number; after() those the
//              one after it will be at (snooker's). Left out, the hero's rule: the
//              two balls by turns, each kept until it goes down
//   settled(potted)  everything has stopped: which balls went down, by number
//
// The units are the hero's: 1 is a ball's diameter. x is across the table, z
// along it (the baulk end +z), y up from the cloth. A ball's state: play (on the
// cloth), drop (falling through a pocket, pk), gone (a moment before it comes
// back), fall (dropping back onto the table from above, bounced once it has
// touched the cloth). What is left out of hero.js is the drawing: the trails,
// the balls' rotation, the shot's words, the sliders. Since 8 Dec this is the
// table every page plays (pool-table.js); hero.js and banner-table.js, the two
// copies that drew it themselves, are deleted (UV, 9 Dec: "All should be using
// one source"), so the table's rules are changed here only.
const TDCPoolSim = (function () {
	'use strict';

	/* ---------- the tunables (UV's: 2 Dec, then side, kgTB and tbFade on 10 Dec) ---------- */
	// Shared by every table, so the sliders on /sandbox/table/ (UV, 10 Dec) change
	// them while the tables play. speed: how fast the table is played, 1 as it is
	// (sport-icons.js, poolScene, scales its time by it). tbFade: how fast the
	// cloth takes topspin and backspin off a sliding ball, as a share of the
	// grip's own rate (1: as the grip alone gives; UV, 10 Dec). kg: the share of
	// side spin a cushion takes off; kgTB: of topspin and backspin (UV, 10 Dec;
	// kg took both before). hardCut: degrees; a straight pot cut thinner than this is
	// hard, and only then (or with no straight pot) may a double be played (UV, 10 Dec)
	var P = { cs: 2, cg: 20, ks: 0.5, kg: 0.7, kgTB: 0.85, bb: 0.1, sw: 0.1, side: 0.3, wyKeep: 0.1, tbFade: 2.7, hardCut: 50, speed: 1 };

	function create(hx0, hz0, opts) {
		opts = opts || {};
		/* ---------- table geometry (hero.js) ---------- */
		var R = 0.5;                    // ball radius
		var HX = 9, HZ = 18;            // half-width, half-length of the bed
		var LX, LZ;                     // ball-CENTRE limits at the cushions
		var D2 = R * 2;                 // contact distance between two balls
		var CW = 2.0;                   // rail width (cushion and wood, as on a real table)
		var OX, OZ;                     // the table's outer edge (not drawn): past it a ball is lost
		// The pockets, from a real English 7ft table: the mouth between the cushions'
		// noses 1.8 balls at a corner and 1.9 at the middle; the cushion cut back there
		// into two short straight jaws that lead to the hole, which lies behind the mouth,
		// a middle's coming only MID_LIP into the bed (hero.js)
		var CM = 1.8, MM = 1.9, MID_LIP = 0.15;
		// The knuckle: a straight bevel at each middle pocket, half a ball back along the
		// cushion and the jaw (hero.js)
		var BEVEL = 0.5;
		var GRAV = 26, STOPV = 0.22, PMIN = 5, PMAX = 80;
		var SWERVE_FADE = 2;   // balls a second: slower than this, swerve fades with the speed
		// A ball potted falls into the void; a new one drops from above (hero.js)
		var EDGE = 1.1;        // wider than a ball's radius and than a corner's hole reaches into the bed
		var DROP_H = 40, VOID_Y = -5, FALL_G = 120, BOUNCE = 0.35, SETTLE = 3;

		function corner(sx, sz) {
			var ix = -sx / Math.SQRT2, iz = -sz / Math.SQRT2, A = CM / Math.SQRT2;
			return mkPocket(true, sx * HX, sz * HZ, CM / 2, ix, iz,
				[sx * (HX - A), sz * HZ], [sx * HX, sz * (HZ - A)]);
		}
		function middle(sx) {
			var r = MM / 2;
			return mkPocket(false, sx * (HX + r - MID_LIP), 0, r, -sx, 0,
				[sx * HX, -MM / 2], [sx * HX, MM / 2], [0, -1], [0, 1]);
		}
		// a1, a2: a middle pocket's jaws' way along their cushion, away from the mouth
		function mkPocket(isCorner, x, z, r, ix, iz, j1, j2, a1, a2) {
			var pk = { corner: isCorner, x: x, z: z, r: r, ix: ix, iz: iz };
			pk.mx = (j1[0] + j2[0]) / 2; pk.mz = (j1[1] + j2[1]) / 2;
			pk.jaws = [j1, j2].map(function (J, n) {
				var t = (x - J[0]) * -ix + (z - J[1]) * -iz;
				var j = { J: J, T: [J[0] - ix * t, J[1] - iz * t] };
				if (!isCorner) {
					var a = n ? a2 : a1;
					j.P = [J[0] + a[0] * BEVEL, J[1] + a[1] * BEVEL]; j.Q = [J[0] - ix * BEVEL, J[1] - iz * BEVEL];
				}
				return j;
			});
			pk.segs = [];
			pk.jaws.forEach(function (j) {
				if (isCorner) pk.segs.push({ J: j.J, T: j.T });
				else pk.segs.push({ J: j.Q, T: j.T }, { J: j.P, T: j.Q });
			});
			pk.ax = pk.mx - ix * 0.3; pk.az = pk.mz - iz * 0.3;   // just inside the mouth
			pk.take = isCorner ? 40 : 35;                         // the widest angle it takes, from straight in
			return pk;
		}
		var pockets, JAWS;
		var CA = CM / Math.SQRT2;
		function mouthOnLong(z) { return z < -HZ + CA || z > HZ - CA || Math.abs(z) < MM / 2 + BEVEL; }
		function mouthOnShort(x) { return x < -HX + CA || x > HX - CA; }

		function setTable(hx, hz) {
			HX = hx; HZ = hz;
			LX = HX - R; LZ = HZ - R;
			OX = HX + CW; OZ = HZ + CW;
			// Clockwise from the top left
			pockets = [corner(-1, -1), corner(1, -1), middle(1), corner(1, 1), corner(-1, 1), middle(-1)];
			JAWS = [];
			pockets.forEach(function (pk) { pk.segs.forEach(function (j) { JAWS.push(j); }); });
		}
		setTable(hx0, hz0);

		var MISS = 0;   // the share of shots meant to miss: none (UV, 14 Nov)

		/* ---------- the balls ---------- */
		function mkBall(kind) {
			return { kind: kind, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, sx: 0, sz: 0, wy: 0, hit: false, state: 'play', pk: null, t: 0, bounced: false };
		}
		var cue = mkBall('cue');
		var objs = [];
		for (var oi = 0; oi < (opts.objs || 2); oi++) objs.push(mkBall('obj'));
		var balls = [cue].concat(objs);

		function clearOf(x, z, skip) {
			for (var i = 0; i < balls.length; i++) {
				var o = balls[i];
				if (o === skip || o.state !== 'play') continue;
				if (Math.hypot(o.x - x, o.z - z) < D2 * 1.2) return false;
			}
			return true;
		}
		function inPocket(x, z) {
			for (var p = 0; p < pockets.length; p++) {
				if (Math.hypot(x - pockets[p].x, z - pockets[p].z) < pockets[p].r) return pockets[p];
			}
			return null;
		}
		function nearMouth(x, z, pad) {
			for (var p = 0; p < pockets.length; p++) {
				if (Math.hypot(x - pockets[p].mx, z - pockets[p].mz) < 1 + pad) return true;
			}
			return false;
		}
		if (opts.rest) { balls.forEach(function (b) { b.state = 'gone'; }); setOut(); }
		else balls.forEach(function (b) {
			var x, z, n = 0;
			do { x = (Math.random() * 2 - 1) * (LX - 1.5); z = (Math.random() * 2 - 1) * (LZ - 1.5); n++; }
			while ((!clearOf(x, z, b) || nearMouth(x, z, 1)) && n < 80);
			b.x = x; b.z = z;
		});

		// Potted balls back on the cloth, the object balls first, then the cue ball
		// round them (rest)
		function setOut() {
			objs.concat([cue]).forEach(function (b) {
				if (b.state !== 'gone') return;
				var free = function (x, z, gap) {
					return balls.every(function (o) { return o === b || o.state !== 'play' || Math.hypot(o.x - x, o.z - z) >= gap; });
				};
				var at = opts.place ? opts.place(b, balls.indexOf(b), free) : null;
				for (var n = 0; !at && n < 80; n++) {
					var x = (Math.random() * 2 - 1) * (LX - 1.5), z = (Math.random() * 2 - 1) * (LZ - 1.5);
					if (free(x, z, D2 * 1.2) && !nearMouth(x, z, 1)) at = [x, z];
				}
				if (!at) return;   // nowhere clear: gone still, and tried again next time
				b.x = at[0]; b.z = at[1]; b.y = 0;
				b.vx = b.vz = b.vy = b.sx = b.sz = b.wy = 0;
				b.state = 'play'; b.hit = false; b.pk = null;
			});
		}

		function moving() {
			for (var i = 0; i < balls.length; i++) {
				var b = balls[i];
				if (b.state !== 'play' || Math.abs(b.vx) > 0.004 || Math.abs(b.vz) > 0.004) return true;
			}
			return false;
		}

		/* ---------- physics (hero.js) ---------- */
		function cushion(b, nx, nz) {
			b.hit = true;
			var e = 1 - P.ks, tx = -nz, tz = nx, keep = 1 - P.kg;
			var vn = b.vx * nx + b.vz * nz, vt = b.vx * tx + b.vz * tz;
			vn = -vn * e;
			vt -= P.side * keep * R * b.wy;
			b.vx = vn * nx + vt * tx; b.vz = vn * nz + vt * tz;
			b.wy *= keep;
			b.sx *= 1 - P.kgTB; b.sz *= 1 - P.kgTB;
		}

		function jaw(b, j) {
			var ex = j.T[0] - j.J[0], ez = j.T[1] - j.J[1], L2 = ex * ex + ez * ez;
			var t = Math.max(0, Math.min(1, ((b.x - j.J[0]) * ex + (b.z - j.J[1]) * ez) / L2));
			var qx = j.J[0] + ex * t, qz = j.J[1] + ez * t;
			var dx = b.x - qx, dz = b.z - qz, d = Math.hypot(dx, dz);
			if (d >= R || d === 0) return;
			var nx = dx / d, nz = dz / d;
			b.x = qx + nx * R; b.z = qz + nz * R;
			if (b.vx * nx + b.vz * nz < 0) cushion(b, nx, nz);
		}
		function nearestPocket(b) {
			var best = pockets[0], bd = Infinity;
			pockets.forEach(function (pk) { var d = Math.hypot(b.x - pk.x, b.z - pk.z); if (d < bd) { bd = d; best = pk; } });
			return best;
		}

		function step(dt) {
			var i, b;
			for (i = 0; i < balls.length; i++) {
				b = balls[i];
				if (b.state !== 'play') { if (!SIM) pocketStep(b, dt); continue; }

				var sp = Math.hypot(b.vx, b.vz);
				if (!b.hit) {
					// Before its first contact the cloth damps speed only (UV's rule in the game)
					if (sp > 0) {
						var ns = sp - P.cs * dt;
						if (ns < STOPV) { b.vx = 0; b.vz = 0; } else { b.vx = b.vx / sp * ns; b.vz = b.vz / sp * ns; }
					}
				} else {
					var ux = b.vx + b.sx, uz = b.vz + b.sz, un = Math.hypot(ux, uz);
					if (un > 0.02) {
						var nx = ux / un, nz = uz / un, a = P.cg;
						b.vx -= a * nx * dt; b.vz -= a * nz * dt;
						b.sx -= 2.5 * a * P.tbFade * nx * dt; b.sz -= 2.5 * a * P.tbFade * nz * dt;
						if ((b.vx + b.sx) * nx + (b.vz + b.sz) * nz < 0) { b.sx = -b.vx; b.sz = -b.vz; }
					} else {
						sp = Math.hypot(b.vx, b.vz);
						if (sp > 0) {
							var n2 = sp - P.cs * dt;
							if (n2 < STOPV) { b.vx = 0; b.vz = 0; } else { b.vx = b.vx / sp * n2; b.vz = b.vz / sp * n2; }
						}
						b.sx = -b.vx; b.sz = -b.vz;
					}
					// Swerve from side spin, after contact only
					sp = Math.hypot(b.vx, b.vz);
					if (sp > 0.05 && Math.abs(b.wy) > 0.01) {
						var px = b.vz / sp, pz = -b.vx / sp, fade = Math.min(1, sp / SWERVE_FADE);
						b.vx += P.sw * b.wy * fade * px * dt; b.vz += P.sw * b.wy * fade * pz * dt;
					}
					b.wy *= Math.exp(-(P.cg * P.wyKeep) * dt);
				}

				b.x += b.vx * dt; b.z += b.vz * dt;

				// Nothing to meet but another ball, away from the edges: the holes and the
				// jaws all lie within EDGE of the cushions' line
				if (Math.abs(b.x) < HX - EDGE && Math.abs(b.z) < HZ - EDGE) continue;

				// Pockets before cushions: a ball drops once its centre is over the hole
				var pk = inPocket(b.x, b.z);
				if (pk) { potted(b, pk); continue; }
				if (Math.abs(b.x) > OX || Math.abs(b.z) > OZ) { potted(b, nearestPocket(b)); continue; }

				// The cushions, only where they are: not across a pocket's mouth
				if (!mouthOnLong(b.z)) {
					if (b.x < -LX) { b.x = -LX; cushion(b, 1, 0); } else if (b.x > LX) { b.x = LX; cushion(b, -1, 0); }
				}
				if (!mouthOnShort(b.x)) {
					if (b.z < -LZ) { b.z = -LZ; cushion(b, 0, 1); } else if (b.z > LZ) { b.z = LZ; cushion(b, 0, -1); }
				}
				for (var jw = 0; jw < JAWS.length; jw++) jaw(b, JAWS[jw]);
			}

			// Ball to ball, repeated until nothing overlaps
			for (var it = 0; it < 4; it++) {
				var any = false;
				for (var a1 = 0; a1 < balls.length; a1++) {
					for (var k = a1 + 1; k < balls.length; k++) {
						var A = balls[a1], B = balls[k];
						if (A.state !== 'play' || B.state !== 'play') continue;
						var dx = B.x - A.x, dz = B.z - A.z;
						if (dx >= D2 || dx <= -D2 || dz >= D2 || dz <= -D2) continue;
						var d = Math.hypot(dx, dz);
						if (!(d > 0 && d < D2)) continue;
						any = true;
						var cx2 = dx / d, cz2 = dz / d, ov = (D2 - d) / 2;
						A.x -= cx2 * ov; A.z -= cz2 * ov; B.x += cx2 * ov; B.z += cz2 * ov;
						var rv = (B.vx - A.vx) * cx2 + (B.vz - A.vz) * cz2;
						if (rv < 0) {
							var j = -rv * (1 - P.bb);
							A.vx -= j * cx2; A.vz -= j * cz2; B.vx += j * cx2; B.vz += j * cz2;
							A.hit = true; B.hit = true;
							// Object balls pick up no spin from contact; the cue ball keeps its own
							if (B !== cue) { B.sx = 0; B.sz = 0; B.wy = 0; }
							if (A !== cue) { A.sx = 0; A.sz = 0; A.wy = 0; }
						}
					}
				}
				if (!any) break;
			}
		}

		/* ---------- the pocket: into the void, and a new ball from above ---------- */
		function potted(b, pk) {
			b.state = 'drop'; b.pk = pk; b.vy = 0;
		}

		function pocketStep(b, dt) {
			var pk = b.pk;
			if (b.state === 'drop') {
				b.vy -= GRAV * dt;
				b.y += b.vy * dt;
				var k = Math.exp(-6 * dt);
				b.vx *= k; b.vz *= k;
				b.x += b.vx * dt; b.z += b.vz * dt;
				var dx = b.x - pk.x, dz = b.z - pk.z, d = Math.hypot(dx, dz), lim = Math.max(0.15, pk.r - R * 0.8);
				if (d > lim) { b.x = pk.x + dx / d * lim; b.z = pk.z + dz / d * lim; }
				if (b.y <= VOID_Y) {
					b.state = 'gone';
					if (opts.rest) return;   // until everything stops (tick)
					b.t = 0.3 + Math.random() * 0.5;   // a moment before the new one
				}
				return;
			}
			if (b.state === 'gone') {
				if (opts.rest) return;
				b.t -= dt;
				if (b.t > 0) return;
				// A clear place on the table, away from the pockets
				for (var tries = 0; tries < 40; tries++) {
					var x = (Math.random() * 2 - 1) * (LX - 1.5), z = (Math.random() * 2 - 1) * (LZ - 1.5);
					if (!clearOf(x, z, b) || nearMouth(x, z, 1)) continue;
					b.state = 'fall';
					b.x = x; b.z = z; b.y = DROP_H;
					b.vx = b.vz = b.vy = b.sx = b.sz = b.wy = 0;
					b.hit = false; b.pk = null; b.bounced = false;
					return;
				}
				b.t = 0.3;   // nowhere clear: try again shortly
				return;
			}
			if (b.state === 'fall') {
				b.vy -= FALL_G * dt;
				b.y += b.vy * dt;
				b.x = Math.max(-LX, Math.min(LX, b.x + b.vx * dt));
				b.z = Math.max(-LZ, Math.min(LZ, b.z + b.vz * dt));
				if (b.y <= 0) {
					b.y = 0;
					if (-b.vy < SETTLE) {
						b.vy = 0; b.state = 'play'; b.hit = true;
						b.sx = -b.vx; b.sz = -b.vz;
					} else {
						b.vy = -b.vy * BOUNCE;
						if (!b.bounced) {
							b.bounced = true;
							var da = Math.random() * Math.PI * 2, dv = 0.6 + Math.random() * 1.4;
							b.vx = Math.cos(da) * dv; b.vz = Math.sin(da) * dv;
							b.sx = -b.vx; b.sz = -b.vz;   // rolling as it drifts
						}
					}
				}
			}
		}

		/* ---------- the shot picker (hero.js) ---------- */
		var stillFor = 0, nextWait = 1.2, busyFor = 0, shots = 0;
		var target = null;   // the ball being played, kept until it goes down
		function rad(deg) { return deg * Math.PI / 180; }
		function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }
		function pathClear(ax, az, bx, bz, skip) {
			var dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
			for (var i = 0; i < balls.length; i++) {
				var o = balls[i];
				if (skip.indexOf(o) >= 0 || o.state !== 'play') continue;
				var t = (o.x - ax) * ux + (o.z - az) * uz;
				if (t < 0 || t > L + R) continue;
				if (Math.abs((o.x - ax) * uz - (o.z - az) * ux) < D2) return false;
			}
			return true;
		}

		function potsOn(obj, fx, fz) {
			var out = [];
			pockets.forEach(function (pk) {
				var px = pk.ax - obj.x, pz = pk.az - obj.z, dOP = Math.hypot(px, pz);
				if (dOP < 0.5) return;
				var ux = px / dOP, uz = pz / dOP;
				if (-(ux * pk.ix + uz * pk.iz) < Math.cos(rad(pk.take))) return;
				var gx = obj.x - ux * D2, gz = obj.z - uz * D2;   // the ghost ball
				if (Math.abs(gx) > LX || Math.abs(gz) > LZ) return;
				var cx2 = gx - fx, cz2 = gz - fz, dCG = Math.hypot(cx2, cz2);
				if (dCG < 0.4) return;
				var ax = cx2 / dCG, az = cz2 / dCG, cut = ax * ux + az * uz;
				if (cut < Math.cos(rad(72))) return;
				if (!pathClear(fx, fz, gx, gz, [cue, obj])) return;
				if (!pathClear(obj.x, obj.z, pk.ax, pk.az, [cue, obj])) return;
				var score = cut * cut / (1 + 0.05 * (dOP + dCG));
				out.push({ obj: obj, pk: pk, ax: ax, az: az, cut: cut, dOP: dOP, dCG: dCG, score: score });
			});
			return out;
		}

		var BANK_WEIGHT = 0.7;
		function doublesOn(obj, fx, fz) {
			var out = [], e = Math.max(0.05, 1 - P.ks);
			[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (n) {
				var side = !!n[0], s = n[0] || n[1], lim = side ? LX : LZ;
				var a = lim - (side ? obj.x : obj.z) * s;
				if (a < 0.3) return;
				pockets.forEach(function (pk) {
					var b = lim - (side ? pk.ax : pk.az) * s;
					if (b < 1) return;   // a pocket on this cushion
					var f = a / (a + b / e);
					var bx = side ? lim * s : obj.x + (pk.ax - obj.x) * f;
					var bz = side ? obj.z + (pk.az - obj.z) * f : lim * s;
					var along = side ? bz : bx, mouth = side ? mouthOnLong : mouthOnShort;
					if (mouth(along - 0.5) || mouth(along + 0.5)) return;   // no cushion there
					var d1 = Math.hypot(bx - obj.x, bz - obj.z), d2 = Math.hypot(pk.ax - bx, pk.az - bz);
					if (d1 < 0.5 || d2 < 0.5) return;
					var ux = (bx - obj.x) / d1, uz = (bz - obj.z) / d1, vx = (pk.ax - bx) / d2, vz = (pk.az - bz) / d2;
					if (-(vx * pk.ix + vz * pk.iz) < Math.cos(rad(pk.take))) return;
					var gx = obj.x - ux * D2, gz = obj.z - uz * D2;   // the ghost ball
					if (Math.abs(gx) > LX || Math.abs(gz) > LZ) return;
					var cx2 = gx - fx, cz2 = gz - fz, dCG = Math.hypot(cx2, cz2);
					if (dCG < 0.4) return;
					var ax = cx2 / dCG, az = cz2 / dCG, cut = ax * ux + az * uz;
					if (cut < Math.cos(rad(72))) return;
					if (!pathClear(fx, fz, gx, gz, [cue, obj])) return;
					if (!pathClear(obj.x, obj.z, bx, bz, [cue, obj])) return;
					if (!pathClear(bx, bz, pk.ax, pk.az, [cue, obj])) return;
					var into = Math.abs(side ? ux : uz), k = Math.sqrt(1 - into * into + e * e * into * into);
					var score = BANK_WEIGHT * cut * cut / (1 + 0.05 * (d1 + d2 + dCG));
					out.push({ obj: obj, pk: pk, ax: ax, az: az, cut: cut, dOP: d2, d1: d1, k: k, dCG: dCG, score: score, bank: true });
				});
			});
			return out;
		}

		var BANK2_WEIGHT = 0.5;
		function doubles2On(obj, fx, fz) {
			var out = [], e = Math.max(0.05, 1 - P.ks);
			[[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) {
				var sx = c[0], sz = c[1];
				var a = LX - obj.x * sx, b = LZ - obj.z * sz;
				if (a < 0.3 || b < 0.3) return;
				pockets.forEach(function (pk) {
					var A = LX - pk.ax * sx, B = LZ - pk.az * sz;
					if (A < 1 && B < 1) return;   // the corner's own pocket
					var r = (A + e * a) / (B + e * b), n = Math.hypot(r, 1), ux = r / n, uz = 1 / n;   // towards the corner
					var p1, p2, k1, sideFirst = a < r * b;
					if (sideFirst) {
						p1 = [LX, LZ - b + uz * a / ux];
						p2 = [LX - e * ux * (b / uz - a / ux), LZ];
						k1 = Math.sqrt(uz * uz + e * e * ux * ux);
					} else {
						p1 = [LX - a + ux * b / uz, LZ];
						p2 = [LX, LZ - e * uz * (a / ux - b / uz)];
						k1 = Math.sqrt(ux * ux + e * e * uz * uz);
					}
					if (p2[0] < -LX || p2[1] < -LZ) return;   // across the table before the second cushion
					var b1x = p1[0] * sx, b1z = p1[1] * sz, b2x = p2[0] * sx, b2z = p2[1] * sz;   // back to the table's frame
					if (sideFirst ? (mouthOnLong(b1z - 0.5) || mouthOnLong(b1z + 0.5) || mouthOnShort(b2x - 0.5) || mouthOnShort(b2x + 0.5))
						: (mouthOnShort(b1x - 0.5) || mouthOnShort(b1x + 0.5) || mouthOnLong(b2z - 0.5) || mouthOnLong(b2z + 0.5))) return;
					var d1 = Math.hypot(b1x - obj.x, b1z - obj.z), d2 = Math.hypot(b2x - b1x, b2z - b1z), d3 = Math.hypot(pk.ax - b2x, pk.az - b2z);
					if (d1 < 0.5 || d2 < 0.5 || d3 < 0.5) return;
					var wx = ux * sx, wz = uz * sz;   // the first leg's way, in the table's frame
					var vx = (pk.ax - b2x) / d3, vz = (pk.az - b2z) / d3;
					if (vx * wx + vz * wz > -0.98) return;   // the pocket is not on the parallel line back
					if (-(vx * pk.ix + vz * pk.iz) < Math.cos(rad(pk.take))) return;
					var gx = obj.x - wx * D2, gz = obj.z - wz * D2;   // the ghost ball
					if (Math.abs(gx) > LX || Math.abs(gz) > LZ) return;
					var cx2 = gx - fx, cz2 = gz - fz, dCG = Math.hypot(cx2, cz2);
					if (dCG < 0.4) return;
					var ax = cx2 / dCG, az = cz2 / dCG, cut = ax * wx + az * wz;
					if (cut < Math.cos(rad(72))) return;
					if (!pathClear(fx, fz, gx, gz, [cue, obj])) return;
					if (!pathClear(obj.x, obj.z, b1x, b1z, [cue, obj])) return;
					if (!pathClear(b1x, b1z, b2x, b2z, [cue, obj])) return;
					if (!pathClear(b2x, b2z, pk.ax, pk.az, [cue, obj])) return;
					var score = BANK2_WEIGHT * cut * cut / (1 + 0.05 * (d1 + d2 + d3 + dCG));
					out.push({ obj: obj, pk: pk, ax: ax, az: az, cut: cut, dOP: d3, d2: d2, k2: e / k1, d1: d1, k: k1, dCG: dCG, score: score, bank: true, rails: 2 });
				});
			});
			return out;
		}

		var KICK_WEIGHT = 0.5, KICK2_WEIGHT = 0.35;
		function routesTo(fx, fz, gx, gz, obj) {
			var out = [], e = Math.max(0.05, 1 - P.ks);
			function route(pts, keeps) {
				var legs = [], len = 0, n = pts.length;
				for (var i = 0; i + 1 < n; i++) {
					var d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
					if (d < 0.5) return;
					if (!pathClear(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], i + 2 === n ? [cue, obj] : [cue])) return;
					legs.push(d); len += d;
				}
				out.push({ ax: (pts[1][0] - pts[0][0]) / legs[0], az: (pts[1][1] - pts[0][1]) / legs[0],
					vx: (pts[n - 1][0] - pts[n - 2][0]) / legs[n - 2], vz: (pts[n - 1][1] - pts[n - 2][1]) / legs[n - 2],
					legs: legs, keeps: keeps, len: len, rails: n - 2 });
			}
			// One cushion
			[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (nn) {
				var side = !!nn[0], s = nn[0] || nn[1], lim = side ? LX : LZ;
				var a = lim - (side ? fx : fz) * s, b = lim - (side ? gx : gz) * s;
				if (a < 0.3 || b < 0.3) return;
				var f = a / (a + b / e);
				var bx = side ? lim * s : fx + (gx - fx) * f, bz = side ? fz + (gz - fz) * f : lim * s;
				var along = side ? bz : bx, mouth = side ? mouthOnLong : mouthOnShort;
				if (mouth(along - 0.5) || mouth(along + 0.5)) return;   // no cushion there
				var d1 = Math.hypot(bx - fx, bz - fz) || 1, into = Math.abs(side ? (bx - fx) / d1 : (bz - fz) / d1);
				route([[fx, fz], [bx, bz], [gx, gz]], [Math.sqrt(1 - into * into + e * e * into * into)]);
			});
			// Two cushions meeting at a corner (as doubles2On)
			[[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) {
				var sx = c[0], sz = c[1];
				var a = LX - fx * sx, b = LZ - fz * sz, A = LX - gx * sx, B = LZ - gz * sz;
				if (a < 0.3 || b < 0.3 || A < 0.3 || B < 0.3) return;
				var r = (A + e * a) / (B + e * b), n = Math.hypot(r, 1), ux = r / n, uz = 1 / n;   // towards the corner
				var p1, p2, k1, sideFirst = a < r * b;
				if (sideFirst) {
					p1 = [LX, LZ - b + uz * a / ux];
					p2 = [LX - e * ux * (b / uz - a / ux), LZ];
					k1 = Math.sqrt(uz * uz + e * e * ux * ux);
				} else {
					p1 = [LX - a + ux * b / uz, LZ];
					p2 = [LX, LZ - e * uz * (a / ux - b / uz)];
					k1 = Math.sqrt(ux * ux + e * e * uz * uz);
				}
				if (p2[0] < -LX || p2[1] < -LZ) return;   // across the table before the second cushion
				var b1x = p1[0] * sx, b1z = p1[1] * sz, b2x = p2[0] * sx, b2z = p2[1] * sz;
				if (sideFirst ? (mouthOnLong(b1z - 0.5) || mouthOnLong(b1z + 0.5) || mouthOnShort(b2x - 0.5) || mouthOnShort(b2x + 0.5))
					: (mouthOnShort(b1x - 0.5) || mouthOnShort(b1x + 0.5) || mouthOnLong(b2z - 0.5) || mouthOnLong(b2z + 0.5))) return;
				var d3 = Math.hypot(gx - b2x, gz - b2z) || 1;
				if (((gx - b2x) * ux * sx + (gz - b2z) * uz * sz) / d3 > -0.98) return;   // the point is not on the parallel line back
				route([[fx, fz], [b1x, b1z], [b2x, b2z], [gx, gz]], [k1, e / k1]);
			});
			return out;
		}
		function kicksOn(obj, fx, fz) {
			var out = [];
			pockets.forEach(function (pk) {
				var px = pk.ax - obj.x, pz = pk.az - obj.z, dOP = Math.hypot(px, pz);
				if (dOP < 0.5) return;
				var ux = px / dOP, uz = pz / dOP;
				if (-(ux * pk.ix + uz * pk.iz) < Math.cos(rad(pk.take))) return;
				var gx = obj.x - ux * D2, gz = obj.z - uz * D2;   // the ghost ball
				if (Math.abs(gx) > LX || Math.abs(gz) > LZ) return;
				if (!pathClear(obj.x, obj.z, pk.ax, pk.az, [cue, obj])) return;
				routesTo(fx, fz, gx, gz, obj).forEach(function (rt) {
					var cut = rt.vx * ux + rt.vz * uz;
					if (cut < Math.cos(rad(72))) return;
					var score = (rt.rails === 2 ? KICK2_WEIGHT : KICK_WEIGHT) * cut * cut / (1 + 0.05 * (dOP + rt.len));
					out.push({ obj: obj, pk: pk, ax: rt.ax, az: rt.az, cut: cut, dOP: dOP, dCG: rt.legs[rt.legs.length - 1], kick: rt, score: score });
				});
			});
			return out;
		}
		function kickToHit(obj) {
			var rts = routesTo(cue.x, cue.z, obj.x, obj.z, obj);
			if (!rts.length) return null;
			var rt = pick(rts, function (o) { return (o.rails === 2 ? 0.5 : 1) / (1 + 0.05 * o.len); });
			return { obj: obj, pk: null, ax: rt.ax, az: rt.az, cut: 0.5, dOP: 8, dCG: rt.legs[rt.legs.length - 1], kick: rt };
		}

		// The next shot's lines (UV, 10 Dec: "deciding the next shot based on a line to
		// a pocket rather than a specific spot for the white ball"): for every pocket the
		// other ball can go into, the line back from the ball, away from that pocket, from
		// just behind it (D2 + LINE_ROOM, room for the cue ball) to the cushion. A shot is
		// judged by how near the cue ball stops to the nearest of them, anywhere along it,
		// with its way to the ball clear (lineErr). Until 10 Dec it was one spot, 4 balls
		// back on the line to one pocket chosen beforehand
		var LINE_ROOM = 0.5, NO_LINE = 20;
		function lineTo(B, pk) {
			var dx = pk.ax - B.x, dz = pk.az - B.z, d = Math.hypot(dx, dz) || 1;
			return { pk: pk, ux: dx / d, uz: dz / d, d: d };
		}
		function nextLines(B, skip) {
			return pockets.map(function (pk) {
				var L = lineTo(B, pk);
				if (L.d < 0.5) return null;
				if (-(L.ux * pk.ix + L.uz * pk.iz) < Math.cos(rad(pk.take))) return null;
				if (!pathClear(B.x, B.z, pk.ax, pk.az, skip)) return null;
				// From just behind the ball, back along the line to the cushion
				var sx = B.x - L.ux * (D2 + LINE_ROOM), sz = B.z - L.uz * (D2 + LINE_ROOM), wx = -L.ux, wz = -L.uz, t = Infinity;
				if (wx > 0) t = Math.min(t, (LX - sx) / wx); else if (wx < 0) t = Math.min(t, (-LX - sx) / wx);
				if (wz > 0) t = Math.min(t, (LZ - sz) / wz); else if (wz < 0) t = Math.min(t, (-LZ - sz) / wz);
				if (!(t > 0)) return null;   // no room behind the ball on this line
				L.sx = sx; L.sz = sz; L.ex = sx + wx * t; L.ez = sz + wz * t;
				return L;
			}).filter(Boolean);
		}
		// How far the cue ball is from the nearest of the other ball's lines, in balls
		function lineErr(B) {
			var lines = nextLines(B, [cue, B]);
			if (!lines.length || !pathClear(cue.x, cue.z, B.x, B.z, [cue, B])) return NO_LINE;
			var best = Infinity;
			lines.forEach(function (L) {
				var ex = L.ex - L.sx, ez = L.ez - L.sz, l2 = ex * ex + ez * ez;
				var t = l2 ? Math.max(0, Math.min(1, ((cue.x - L.sx) * ex + (cue.z - L.sz) * ez) / l2)) : 0;
				best = Math.min(best, Math.hypot(cue.x - (L.sx + ex * t), cue.z - (L.sz + ez * t)));
			});
			return best;
		}

		function paceFor(plan, arrive) {
			var need = arrive * arrive + 2 * P.cs * (plan.dOP + 0.8);   // on into the hole
			if (plan.rails === 2) need = need / (plan.k2 * plan.k2) + 2 * P.cs * plan.d2;
			if (plan.bank) need = need / (plan.k * plan.k) + 2 * P.cs * plan.d1;
			var v0 = 7 / 5 * Math.sqrt(need);
			var vc = v0 / (Math.max(0.25, plan.cut) * (1 - P.bb));
			if (plan.kick) {
				var cn = vc * vc, L = plan.kick.legs, K = plan.kick.keeps;
				for (var i = L.length - 1; i >= 0; i--) { cn += 2 * P.cs * L[i]; if (i > 0) cn /= K[i - 1] * K[i - 1]; }
				return Math.sqrt(cn);
			}
			return Math.sqrt(vc * vc + 2 * P.cs * plan.dCG);
		}
		function strike(c, ax, az, power, tipX, tipY) {
			power = Math.max(PMIN, Math.min(PMAX, power));
			c.vx = ax * power; c.vz = az * power;
			c.sx = -2.5 * tipY * power * ax; c.sz = -2.5 * tipY * power * az;
			c.wy = 2.5 * tipX * power / R;
			c.hit = false;
		}

		// The shot played out on a copy of the table, stepping exactly as the table does
		var SIM = false;
		function simulate(plan, power, tipX, tipY, others, next) {
			var keep = { balls: balls, cue: cue, objs: objs };
			var copy = balls.map(function (b) {
				return { x: b.x, z: b.z, y: 0, vx: 0, vz: 0, vy: 0, sx: 0, sz: 0, wy: 0, hit: false,
					state: b.state === 'play' ? 'play' : 'away', pk: null };
			});
			var res = { potted: false, scratch: false, err: 0 };
			balls = copy; cue = copy[0]; objs = copy.slice(1); SIM = true;
			try {
				strike(cue, plan.ax, plan.az, power, tipX, tipY);
				for (var t = 0; t < 10; t += STEP) {
					step(STEP);
					var still = copy.every(function (b) { return b.state !== 'play' || (Math.abs(b.vx) <= 0.004 && Math.abs(b.vz) <= 0.004); });
					if (still) break;
				}
				res.potted = copy[keep.balls.indexOf(plan.obj)].state === 'drop';
				res.scratch = cue.state === 'drop';
				var left = others.map(function (o) { return copy[keep.balls.indexOf(o)]; }).filter(function (o) { return o.state === 'play'; });
				if (res.scratch) res.err = Infinity;
				else if (next && left.length) res.err = left.reduce(function (m, o) { return Math.min(m, lineErr(o)); }, Infinity);
				else res.err = 5;   // nothing to play for
			} finally {
				balls = keep.balls; cue = keep.cue; objs = keep.objs; SIM = false;
			}
			return res;
		}
		function pick(list, weight) {
			var sum = list.reduce(function (s, o) { return s + weight(o); }, 0), r = Math.random() * sum;
			for (var i = 0; i < list.length; i++) { r -= weight(list[i]); if (r <= 0) return list[i]; }
			return list[list.length - 1];
		}

		// Working out the next shot while the balls are still: a few tries on the copy
		// each frame, so the page never stalls (hero.js)
		var planning = null, PLAN_MS = 5, PLAN_WIDE = 48, PLAN_NEAR = 24;
		function randomTry(plan) {
			return { plan: plan, tipY: Math.random() * 1.6 - 0.8, tipX: !plan.kick && Math.random() < 0.4 ? Math.random() - 0.5 : 0, arrive: 1 + Math.random() * 8 };
		}
		function startPlanning() {
			var inPlay = function (o) { return o && o.state === 'play'; }, numbered = function (i) { return balls[i]; };
			var on, others;   // the balls this shot may be at, and those the one after will be
			if (opts.on) {
				if (!inPlay(cue)) return null;
				on = opts.on().map(numbered).filter(inPlay);
				if (!on.length) on = objs.filter(inPlay);
				if (!on.length) return null;
				others = opts.after().map(numbered).filter(inPlay);
			} else {
				if (!inPlay(target)) {
					var up = objs.filter(inPlay);
					if (!up.length) return null;
					target = up[0];
				}
				on = [target];
				others = objs.filter(function (o) { return o !== target; }).slice(0, 1);
			}
			var next = others.some(function (o) { return inPlay(o) && nextLines(o, on.length === 1 ? [cue, o, on[0]] : [cue, o]).length > 0; });   // a next shot to play for
			var seen = on.filter(function (o) { return pathClear(cue.x, cue.z, o.x, o.z, [cue, o]); });
			var blocked = !seen.length;
			var each = function (find) { return on.reduce(function (out, o) { return out.concat(find(o, cue.x, cue.z)); }, []); };
			// A double only to get out of a problem: no easy straight pot, as every pocket's
			// way is blocked, no pocket takes the ball, or every cut is thinner than
			// P.hardCut (UV, 10 Dec: "doubles should only be selected when another shot is
			// blocked. Not just by choice", "for getting out of a problem (like where a ball
			// cannot be cut in easily)")
			var pots = each(potsOn), easy = Math.cos(rad(P.hardCut));
			var stuck = !pots.some(function (p) { return p.cut >= easy; });
			var all = pots.concat(stuck ? each(doublesOn).concat(each(doubles2On)) : [], blocked ? each(kicksOn) : []);
			var options = all.slice().sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
			var queue = [];
			for (var i = 0; options.length && i < PLAN_WIDE; i++) queue.push(randomTry(options[i % options.length]));
			// The ball to hit when nothing goes: one the cue ball can see, if it can see any
			var hit = seen.length ? seen : on;
			return { target: hit.length > 1 ? hit[Math.floor(Math.random() * hit.length)] : hit[0], others: others, next: next, options: options, queue: queue, tried: [], round: 0, all: all, blocked: blocked };
		}
		function planStep(pl) {
			var t0 = performance.now();
			while (pl.queue.length && performance.now() - t0 < PLAN_MS) {
				var q = pl.queue.shift(), power = paceFor(q.plan, q.arrive);
				var r = simulate(q.plan, power, q.tipX, q.tipY, pl.others, pl.next);
				if (r.potted && !r.scratch) pl.tried.push({ plan: q.plan, power: power, tipX: q.tipX, tipY: q.tipY, arrive: q.arrive, err: r.err });
			}
			if (!pl.queue.length && pl.round < 2) {
				pl.round++;
				var best = pl.tried.reduce(function (m, o) { return !m || o.err < m.err ? o : m; }, null);
				if (!best && pl.round === 1) {
					for (var j = 0; pl.all.length && j < PLAN_WIDE; j++) pl.queue.push(randomTry(pl.all[j % pl.all.length]));
				} else if (best && pl.next) {
					var w = pl.round === 1 ? 1 : 0.4;
					for (var i = 0; i < PLAN_NEAR; i++) {
						pl.queue.push({ plan: best.plan,
							tipY: Math.max(-0.8, Math.min(0.8, best.tipY + (Math.random() - 0.5) * 0.3 * w)),
							tipX: best.tipX + (Math.random() - 0.5) * 0.2 * w,
							arrive: Math.max(0.5, best.arrive * (1 + (Math.random() - 0.5) * 0.4 * w)) });
					}
				}
			}
			return !pl.queue.length;
		}

		function shoot(pl) {
			var options = pl.options, tried = pl.tried;
			var plan, power, tipX, tipY;
			if (tried.length) {
				var c = pick(tried, function (o) { return Math.exp(-2 * o.err); });
				plan = c.plan; power = c.power; tipX = c.tipX; tipY = c.tipY;
			} else if (options.length) {
				var r0 = randomTry(pick(options, function (o) { return o.score; }));
				plan = r0.plan; power = paceFor(plan, r0.arrive); tipX = r0.tipX; tipY = r0.tipY;
			} else if (pl.blocked && (plan = kickToHit(pl.target))) {
				power = paceFor(plan, 3);
				tipY = (Math.random() * 2 - 1) * 0.5; tipX = 0;
			} else {
				// No pot on: a thin hit on the ball, to move things on
				var fx = pl.target.x - cue.x, fz = pl.target.z - cue.z, f = Math.hypot(fx, fz) || 1;
				var off = (Math.random() < 0.5 ? -1 : 1) * Math.asin(Math.min(0.9, (0.3 + Math.random() * 0.5) * D2 / f));
				var co = Math.cos(off), so = Math.sin(off);
				plan = { obj: pl.target, pk: null, ax: (fx * co - fz * so) / f, az: (fx * so + fz * co) / f, cut: 0.5, dOP: 8, dCG: f };
				power = paceFor(plan, 3);
				tipY = (Math.random() * 2 - 1) * 0.5; tipX = 0;
			}

			// Aim: a little error always, a lot when it is meant to miss
			var miss = plan.pk && Math.random() < MISS;
			var err = miss ? (Math.random() < 0.5 ? -1 : 1) * rad(1.5 + Math.random() * 3) : gauss() * rad(0.05);
			var ce = Math.cos(err), se = Math.sin(err);
			strike(cue, plan.ax * ce - plan.az * se, plan.ax * se + plan.az * ce, power, tipX, tipY);
			objs.forEach(function (o) { o.hit = false; o.sx = 0; o.sz = 0; o.wy = 0; });
			shots++;
			target = pl.others[0] || pl.target;   // the next shot plays the other ball (the hero's rule)
		}

		/* ---------- the loop (hero.js) ---------- */
		// Fixed steps of STEP, however fast the screen draws, so the copy used to plan a
		// shot plays out the same
		var STEP = 1 / 480, acc = 0;
		// rest: balls are down and the others have stopped: said once (settled), then
		// after REST seconds they come back
		var REST = 0.8, restFor = 0, said = true;
		function resting(dt) {
			var down = [], still = balls.every(function (b, i) {
				if (b.state === 'gone') { down.push(i); return true; }
				return b.state === 'play' && Math.abs(b.vx) <= 0.004 && Math.abs(b.vz) <= 0.004;
			});
			if (!still) { restFor = 0; said = false; return false; }
			if (!said) { said = true; if (opts.settled) opts.settled(down); }
			if (!down.length) return false;
			restFor += dt;
			if (restFor >= REST) { restFor = 0; setOut(); }
			return true;
		}
		function tick(dt) {
			acc = Math.min(acc + dt, 0.1);
			while (acc >= STEP) { step(STEP); acc -= STEP; }
			// The next shot once everything has stopped, after a random pause. A shot that
			// never settles (it should not) is stopped after 30 s
			if (opts.rest && resting(dt)) {
				stillFor = 0;
				planning = null;
			} else if (moving()) {
				stillFor = 0;
				planning = null;
				busyFor += dt;
				if (busyFor > 30) balls.forEach(function (b) { if (b.state === 'play') { b.vx = b.vz = b.sx = b.sz = b.wy = 0; } });
			} else {
				busyFor = 0;
				stillFor += dt;
				if (!planning) planning = startPlanning();
				var ready = planning ? planStep(planning) : false;
				if (stillFor > nextWait && ready) {
					shoot(planning);
					planning = null; stillFor = 0; nextWait = 1 + Math.random() * 1.4;
				}
			}
		}

		// A new size of bed under the balls (hero.js, newTable): any ball now past a
		// cushion comes back inside it, and the next shot is worked out again. carry: each
		// ball first goes out with the bed, as a table being stretched carries them; a
		// ball in a pocket stays in that pocket, wherever it has gone
		function table(hx, hz, carry) {
			var bx = hx / HX, bz = hz / HZ, was = pockets;
			setTable(hx, hz);
			balls.forEach(function (b) {
				if (b.pk) {
					var pk = pockets[was.indexOf(b.pk)];
					b.x += pk.x - b.pk.x; b.z += pk.z - b.pk.z; b.pk = pk;
					return;
				}
				if (carry) { b.x *= bx; b.z *= bz; }
				if (b.state !== 'play' && b.state !== 'fall') return;
				b.x = Math.max(-LX, Math.min(LX, b.x));
				b.z = Math.max(-LZ, Math.min(LZ, b.z));
			});
			planning = null;
		}

		// The balls another size: the cushions meet them where they look to
		function size(r) {
			if (r === R) return;
			R = r; D2 = R * 2;
			table(HX, HZ, false);
		}

		return {
			tick: tick,
			table: table,
			size: size,
			get balls() { return balls; },
			get shots() { return shots; },
			get fade() { return Math.max(0, Math.min(1, 1 - stillFor / (nextWait * 0.85))); },
			get HX() { return HX; },
			get HZ() { return HZ; },
			get R() { return R; },
			VOID_Y: VOID_Y, DROP_H: DROP_H,
		};
	}

	return { create: create, P: P };
})();
