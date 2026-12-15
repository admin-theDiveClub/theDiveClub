// The sport icons (UV, 3 Dec): one line drawing for each sport, for the Manage
// page's first step (Sport, then discipline, then format: DECISIONS 3 Dec) and
// anywhere else a sport is named. Drawn as inline SVG so they take the site's
// colours from the theme (sport-icons.css): the edge (a table's cushions, a court's
// glass, a track) in the primary colour and the markings in the muted grey, as the
// hero's table draws them (UV, 13 Nov). Upright, 1px lines (UV, 12 Dec: a card's, and as sharp: "Sharp lines" below) and 3px dots (UV, 3 Dec), and never
// a logo (UV, 3 Dec); lines keep their width at any size, so the icons match
// however large they are drawn.
//
//   TDCSportIcons.svg(key, { tight, turn })  the icon as an SVG string; tight:
//                                 its box the drawing's own size rather than the
//                                 icon's square, turn 90 lying down (the
//                                 tournament page's tables, UV 5 Dec)
//   TDCSportIcons.play(svgEl, statusEl, { shadows, awake, dots })  sets a drawn icon moving
//                                 (below, "The moving icons"), casting shadows if
//                                 asked (below, "Shadows"); awake: it does not
//                                 sleep when the page is left untouched (a TV's
//                                 table, pool-table.js); dots: the pool table's
//                                 balls as plain dots, as snooker's; returns { stop }
//   TDCSportIcons.shape(svgEl, { turn, width, height, stretch, across })  lays
//                                 a drawn icon out in a box (px) at its icon's
//                                 scale, turned (degrees clockwise: 0 upright, 90
//                                 lying), stretched along and across to fill the
//                                 box, or by stretch and across if given; returns
//                                 { stretch, across }. With no box, back to the
//                                 icon. An icon becomes a banner this way (UV,
//                                 3 Dec; below, "Stretched")
//   TDCSportIcons.measure(svgEl, turn, stretch, across)  { px, thin, wide, tall,
//                                 inset }: the icon's size, how tall it is lying
//                                 down at that scale, the box it needs turned and
//                                 stretched so, and how far in from that box's
//                                 edge (px, along and across) the inner space
//                                 starts: the bed, the court, the infield; and
//                                 round, the radius (px) of that space's rounded
//                                 ends past it (the infield's bends), 0 if square
//   TDCSportIcons.zones(svgEl)    where a table's baulk area and bed, or a padel
//                                 court's service boxes, are now, in px (Zones)
//   TDCSportIcons.foot(svgEl)     how far (px) from its middle to the line at its foot,
//                                 lying down: what a name painted on it stands over
//   TDCSportIcons.recolour()      the balls read their colours again, after a
//                                 page set its own on the table's parent (the
//                                 wallpaper's, pool-table.js)
//   TDCSportIcons.keys            the icons' keys, in order
//   TDCSportIcons.label(key)      a sport's name
//
// Where the shapes come from:
//   cue_sports  the hero's table (hero.js) at its default bed, 9 x 18 balls: the
//               same pockets, jaws and middle-pocket bevels, a little fewer points
//               round each hole. UV's markings, as hero.js draws them: the baulk
//               line a fifth of the length from the baulk cushion (the foot),
//               broken round three dots, and the cross for the black a fifth from
//               the top
//   snooker     the same table, with a snooker table's markings (UV, 3 Dec) to a
//               full-size table's proportions (3569 x 1778 mm): the baulk line
//               737 mm from the baulk cushion, the D of radius 292 mm, and the six
//               spots: yellow, brown and green on the baulk line, blue in the
//               middle, pink halfway to the top cushion, black 324 mm from it
//   racing      an oval track (UV, 3 Dec, in place of Spa): two straights joined
//               by half circles, twice as long overall as it is wide, like the
//               table and the court; its outer and inner edges, each a fence
//               standing up (UV, 11 Dec), and the start line across the middle of
//               the left straight; beside that straight, in the infield, the pit
//               lane (UV, 11 Dec): the pit wall, and the inner edge painted there
//   soccer      a 105 x 68 m field (UV, 11 Dec): its outline and the goals (7.32
//               m wide, a net 3 m deep behind each goal line; each end, the goal
//               and its markings, 1.4 times its size: SOC_END, the penalty area
//               1.2: SOC_BOX; the corner arcs 4 m, SOC_CORNER) in the primary
//               colour, the goals standing up; the markings grey: the halfway
//               line, the centre circle (9.15 m) and spot, each penalty area
//               (16.5 x 40.32 m) and goal area (5.5 x 18.32 m), penalty spot (11 m)
//               and arc, and the corner arcs (1 m)
//   padel       a 20 x 10 m court. Its walls (UV, 3 Dec): the glass in the primary
//               colour, the mesh cage grey. The glass is each back wall and the
//               first 4 m of each side wall from it (a 2 m panel and the lower 2 m
//               step), the cage the middle 12 m of each side. Its markings: the
//               net, the service lines 6.95 m each side of it, and the centre
//               service line, running 20 cm past each service line
const TDCSportIcons = (() => {
	'use strict';

	// The hero's bed edge, clockwise from the top-left corner pocket, in balls:
	// x across the table, y along it (the baulk end is +y, the foot)
	const BED = [
		[-9,-16.727], [-9.636,-17.364], [-9.779,-17.55], [-9.869,-17.767], [-9.9,-18], [-9.869,-18.233],
		[-9.779,-18.45], [-9.636,-18.636], [-9.45,-18.779], [-9.233,-18.869], [-9,-18.9], [-8.767,-18.869],
		[-8.55,-18.779], [-8.364,-18.636], [-7.727,-18], [7.727,-18], [8.364,-18.636], [8.55,-18.779],
		[8.767,-18.869], [9,-18.9], [9.233,-18.869], [9.45,-18.779], [9.636,-18.636], [9.779,-18.45],
		[9.869,-18.233], [9.9,-18], [9.869,-17.767], [9.779,-17.55], [9.636,-17.364], [9,-16.727], [9,-1.45],
		[9.5,-0.95], [9.8,-0.95], [10.046,-0.918], [10.275,-0.823], [10.472,-0.672], [10.623,-0.475],
		[10.718,-0.246], [10.75,0], [10.718,0.246], [10.623,0.475], [10.472,0.672], [10.275,0.823], [10.046,0.918],
		[9.8,0.95], [9.5,0.95], [9,1.45], [9,16.727], [9.636,17.364], [9.779,17.55], [9.869,17.767], [9.9,18],
		[9.869,18.233], [9.779,18.45], [9.636,18.636], [9.45,18.779], [9.233,18.869], [9,18.9], [8.767,18.869],
		[8.55,18.779], [8.364,18.636], [7.727,18], [-7.727,18], [-8.364,18.636], [-8.55,18.779], [-8.767,18.869],
		[-9,18.9], [-9.233,18.869], [-9.45,18.779], [-9.636,18.636], [-9.779,18.45], [-9.869,18.233], [-9.9,18],
		[-9.869,17.767], [-9.779,17.55], [-9.636,17.364], [-9,16.727], [-9,1.45], [-9.5,0.95], [-9.8,0.95],
		[-10.046,0.918], [-10.275,0.823], [-10.472,0.672], [-10.623,0.475], [-10.718,0.246], [-10.75,0],
		[-10.718,-0.246], [-10.623,-0.475], [-10.472,-0.672], [-10.275,-0.823], [-10.046,-0.918], [-9.8,-0.95],
		[-9.5,-0.95], [-9,-1.45]
	];
	const HX = 9, HZ = 18;   // the bed's half-width and half-length, in balls

	// UV's markings (hero.js: BAULK_DOTS, BAULK_GAP, CROSS_LONG, CROSS_SHORT)
	const BAULK_Z = HZ - HZ * 2 / 5;
	const BAULK_DOTS = [-2.5, 0, 2.5], BAULK_GAP = 0.45, CROSS_LONG = 1.15, CROSS_SHORT = 0.68;
	// A snooker table's, in the hero's balls (the bed is 2 x HX across, 2 x HZ along)
	const SN_BAULK = HZ - 2 * HZ * 737 / 3569;
	const SN_D = 2 * HX * 292 / 1778;
	const SN_BLACK = -HZ + 2 * HZ * 324 / 3569;
	// The oval: its outer half circles' radius (half its width), half a straight's
	// length (as long as the radius, so it is twice as long as it is wide), and the
	// track's width. The padel court's half-width and half-length, in metres
	const OVAL_R = 10, OVAL_L = 10, OVAL_W = 3.2;
	// The pit lane (UV, 11 Dec): its width, two thirds of the track's, and how far
	// along the start straight its way in and its way out curve
	const PIT_W = 2.2, PIT_IN = 4;
	// The soccer field's half-width and half-length, in metres. Each end, the goal
	// and its markings, drawn SOC_END times its real size (UV, 11 Dec: "let the
	// goal and markings on either end of the field be bigger"): half a goal's
	// width, the net's depth behind the goal line (3 m, UV 11 Dec: "a bit
	// deeper"; 2 m at first) and the crossbar's height, at that size
	// The penalty area alone smaller, SOC_BOX (UV, 11 Dec: "let the penalty areas
	// be smaller but keep the 11 yard box the same"): the goal area, the penalty
	// spot and its arc stay at SOC_END
	const SOC_W = 34, SOC_L = 52.5, SOC_END = 1.4, SOC_BOX = 1.2;
	// SOC_BACK: the net's frame at the back, lower than the crossbar, so the goal
	// seen from the side has four sides (UV, 11 Dec: "a 4 sided shape, not a
	// triangle")
	const SOC_GOAL = 3.66 * SOC_END, SOC_DEPTH = 3 * SOC_END, SOC_BAR = 2.44 * SOC_END, SOC_BACK = 1 * SOC_END;
	const SOC_CORNER = 4;   // the corner arcs' radius, drawn to be seen (3 m, then "slightly bigger", UV 11 Dec)
	const COURT_W = 5, COURT_L = 10;

	// inner: the half-sizes (across, along) of the space inside each, unstretched:
	// the bed inside the cushions, the court inside its walls, the infield between
	// the straights. A banner's details go there (Stretched, below). round: the inner space goes on past its ends in half circles of this radius
	// (the infield inside the bends), which a page may reach into (measure)
	const SPORTS = {
		cue_sports: { label: 'Cue sports', draw: cueSports, inner: [HX, HZ] },
		snooker: { label: 'Snooker', draw: snooker, inner: [HX, HZ] },
		padel: { label: 'Padel', draw: padel, inner: [COURT_W, COURT_L] },
		// soccer's details between the penalty areas
		soccer: { label: 'Soccer', draw: soccer, inner: [SOC_W, SOC_L - 16.5 * SOC_BOX] },
		// racing's infield less the pit lane's width, on both sides so the details stay centred
		racing: { label: 'Racing', draw: racing, inner: [OVAL_R - OVAL_W - PIT_W, OVAL_L], round: OVAL_R - OVAL_W - PIT_W },   // last (UV, 3 Dec)
	};

	// full (12 Dec, UV: an icon filling the screen "should keep the pocket size from when
	// collapsed", the track "similar width"): stretched to its box at a scale that does
	// not change, so the pockets and the track keep their size, and what would be lost at
	// it grows: the D and the pool table's cross as the table widens, the track's bends
	// with the whole oval.
	// Each draw(e, f, full) returns its parts (x right, y down), each a list of lines
	// ({ pts, closed }): edge in the primary colour; cage and marks grey; and dots
	// as points. e stretches the long side (y) by that much, f the short side (x)
	// (Stretched, below): 0 and 0 is the icon.
	// A table stretched: the corner pockets go out with the ends and the sides, the
	// middle pockets go out with the sides, and the cushions between grow; each
	// marking keeps its size and moves to its place on the bigger bed (k along, kx
	// across)
	const stretchBed = (e, f) => BED.map(([x, y]) => [
		Math.abs(x) > HX / 2 ? x + Math.sign(x) * f / 2 : x,
		Math.abs(y) > HZ / 2 ? y + Math.sign(y) * e / 2 : y]);
	// The pockets' holes (UV, 3 Dec: "the pocket hole", grey with the markings):
	// each a whole circle, grey on the ground, fading with the markings; the edge,
	// cushions and pockets alike, stays one line in the primary colour ("the whole
	// table edge should be the same color") and stands over them, so a hole shows
	// across its pocket's mouth. The holes are hero.js's: a corner's on the bed's
	// corner, r 0.9; a middle's just out from the side, r 0.95.
	const HOLES = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ sx, sy, x: sx * HX, y: sy * HZ, r: 0.9 }))
		.concat([-1, 1].map((sx) => ({ sx, sy: 0, x: sx * (HX + 0.8), y: 0, r: 0.95 })));
	const holes = (e, f) => HOLES.map((h) => {
		const cx = h.x + h.sx * f / 2, cy = h.y + h.sy * e / 2, pts = [];
		for (let k = 0; k < 32; k++) pts.push([cx + h.r * Math.cos(k * Math.PI / 16), cy + h.r * Math.sin(k * Math.PI / 16)]);
		return { pts, closed: true, hole: true };   // si-hole: a page that leaves the markings out keeps the holes (pool-table.js)
	});
	// The D and the cross: as much as the table is wider; a number for full keeps the cross at
	// that size (UV, 12 Dec: "keep the cross the same size as before card is expanded")
	const grown = (f, full) => (full ? 1 + f / 2 / HX : 1);
	const crossAt = (f, full) => (typeof full === 'number' ? full : grown(f, full));
	function cueSports(e, f, full) {
		const k = 1 + e / 2 / HZ, kx = 1 + f / 2 / HX, hx = HX + f / 2, bz = BAULK_Z * k, marks = [], g = crossAt(f, full);
		const dots = BAULK_DOTS.map((x) => x * kx);
		let from = -hx;
		dots.forEach((x) => { marks.push({ pts: [[from, bz], [x - BAULK_GAP, bz]] }); from = x + BAULK_GAP; });
		marks.push({ pts: [[from, bz], [hx, bz]] });
		marks.push({ pts: [[0, -bz - CROSS_LONG * g], [0, -bz + CROSS_LONG * g]] });
		marks.push({ pts: [[-CROSS_SHORT * g, -bz], [CROSS_SHORT * g, -bz]] });
		return { edge: [{ pts: stretchBed(e, f), closed: true }], marks: marks.concat(holes(e, f)), dots: dots.map((x) => [x, bz]) };
	}
	// The D keeps its size, and the spots on it with it, but filling the screen (full)
	function snooker(e, f, full) {
		const k = 1 + e / 2 / HZ, hx = HX + f / 2, sb = SN_BAULK * k, D = SN_D * grown(f, full);
		// The D: a half circle on the baulk line, bowed toward the baulk cushion
		const d = [];
		for (let i = 0; i <= 72; i++) {
			const t = Math.PI * i / 72;
			d.push([-D * Math.cos(t), sb + D * Math.sin(t)]);
		}
		return {
			edge: [{ pts: stretchBed(e, f), closed: true }],
			marks: [{ pts: [[-hx, sb], [hx, sb]] }, { pts: d }].concat(holes(e, f)),
			dots: [[D, sb], [0, sb], [-D, sb], [0, 0], [0, -HZ / 2 * k], [0, SN_BLACK * k]],
		};
	}
	// (Every curve in these drawings is in short enough pieces to read as one when it
	// fills a computer's screen, since 12 Dec: three times as many as an icon needs)
	// One edge of the oval, half a straight L long and a straight a long across
	// each end: from the top of the left straight round the top end left to right
	// (a quarter bend, the straight across, a quarter bend), down the right
	// straight, round the bottom end right to left, to the foot of the left
	// straight; closed, up the left straight to where it began
	function ovalRing(r, L, a) {
		const pts = [];
		const bend = (cx, cy, from) => { for (let i = 0; i <= 36; i++) { const t = from + Math.PI / 2 * i / 36; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } };
		bend(-a, -L, Math.PI); bend(a, -L, -Math.PI / 2); bend(a, L, 0); bend(-a, L, Math.PI / 2);
		return pts;
	}
	// The pit wall (UV, 11 Dec): on the infield side of the start straight (the
	// left), PIT_W in from the track's inner edge, leaving it at the top of the
	// straight and meeting it again at the foot, each in a curve PIT_IN long
	function pitWall(R, L, a) {
		const rin = R - OVAL_W, pts = [];
		const x = (u) => -a - (rin - PIT_W * u * u * (3 - 2 * u));
		for (let i = 0; i <= 30; i++) pts.push([x(i / 30), -L + PIT_IN * i / 30]);
		for (let i = 30; i >= 0; i--) pts.push([x(i / 30), L - PIT_IN * i / 30]);
		return pts;
	}
	// The oval stretched: longer straights, the same bends; wider, a straight
	// across each end between its two quarter bends (a = half of it). The inner
	// edge beside the pit lane is painted, not a wall (UV, 11 Dec: open to the pit
	// lane), so it is a marking there
	// The oval's bends (R), half its straights (L) and half the straight across each end (a)
	function oval(e, f, full) {
		if (!full) return { R: OVAL_R, L: OVAL_L + e / 2, a: f / 2 };
		const w = OVAL_R + f / 2, l = OVAL_L + OVAL_R + e / 2, R = OVAL_R * Math.min(w / OVAL_R, l / (OVAL_L + OVAL_R));
		return { R, L: l - R, a: w - R };
	}
	function racing(e, f, full) {
		const { R, L, a } = oval(e, f, full), W = OVAL_W;
		const inner = ovalRing(R - W, L, a);   // the top of the left straight round to its foot
		return {
			edge: [{ pts: ovalRing(R, L, a), closed: true }, { pts: inner }, { pts: pitWall(R, L, a) }],
			marks: [{ pts: [[-R - a, 0], [-(R - W) - a, 0]] }, { pts: [inner[inner.length - 1], inner[0]] }],
		};
	}
	// The field stretched: longer or wider, every marking its own size, the
	// penalty areas and goals out with the goal lines, the centre circle in the
	// middle
	function soccer(e, f) {
		const L = SOC_L + e / 2, W = SOC_W + f / 2, G = SOC_GOAL, D = SOC_DEPTH, k = SOC_END;
		const arc = (cx, cy, r, from, to, k) => { const pts = []; for (let i = 0; i <= k; i++) { const a = from + (to - from) * i / k; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return pts; };
		const marks = [{ pts: [[-W, 0], [W, 0]] }, { pts: arc(0, 0, 9.15, 0, 2 * Math.PI, 144), closed: true }];
		// Where the penalty arc leaves the area: the area's line past the spot, over the arc's radius
		const th = Math.asin(Math.min(1, (16.5 * SOC_BOX - 11 * SOC_END) / (9.15 * SOC_END)));
		[-1, 1].forEach((s) => {
			const y = s * L, i = -s;   // i: into the field
			// The penalty area at SOC_BOX; the goal area and the penalty arc at SOC_END
			const b = SOC_BOX;
			marks.push({ pts: [[-20.16 * b, y], [-20.16 * b, y + i * 16.5 * b], [20.16 * b, y + i * 16.5 * b], [20.16 * b, y]] });
			marks.push({ pts: [[-9.16 * k, y], [-9.16 * k, y + i * 5.5 * k], [9.16 * k, y + i * 5.5 * k], [9.16 * k, y]] });
			marks.push({ pts: i > 0 ? arc(0, y + i * 11 * k, 9.15 * k, th, Math.PI - th, 48) : arc(0, y + i * 11 * k, 9.15 * k, Math.PI + th, 2 * Math.PI - th, 48) });
			// The corner arcs, SOC_CORNER across rather than a real 1 m, which was too
			// small to see (UV, 11 Dec: "Add the corner markings to the field")
			[-1, 1].forEach((sx) => {
				const ax = sx > 0 ? Math.PI : 0, ay = i > 0 ? Math.PI / 2 : -Math.PI / 2;
				let d = ay - ax;
				if (d > Math.PI) d -= 2 * Math.PI;
				if (d < -Math.PI) d += 2 * Math.PI;
				marks.push({ pts: arc(sx * W, y, SOC_CORNER, ax, ax + d, 24) });
			});
		});
		return {
			edge: [{ pts: [[-W, -L], [W, -L], [W, L], [-W, L]], closed: true }]
				.concat([-1, 1].map((s) => ({ pts: [[-G, s * L], [-G, s * (L + D)], [G, s * (L + D)], [G, s * L]] }))),
			marks,
			dots: [[0, 0], [0, -(L - 11 * k)], [0, L - 11 * k]],
		};
	}
	// The court stretched: the glass keeps its 4 m at each end, the cage between
	// grows, and the service lines move out with the length; wider, the back glass
	// and every line across grow
	function padel(e, f) {
		// G: where the side glass ends, 4 m from the back wall; S: the service
		// lines; C: the centre line's ends
		const W = COURT_W + f / 2, L = COURT_L + e / 2, G = L - 4, S = 6.95 * L / COURT_L, C = S + 0.2;
		return {
			edge: [{ pts: [[-W, -G], [-W, -L], [W, -L], [W, -G]] }, { pts: [[-W, G], [-W, L], [W, L], [W, G]] }],
			cage: [{ pts: [[-W, -G], [-W, G]] }, { pts: [[W, -G], [W, G]] }],
			marks: [
				{ pts: [[-W, 0], [W, 0]] },
				{ pts: [[-W, -S], [W, -S]] }, { pts: [[-W, S], [W, S]] },
				{ pts: [[0, -C], [0, C]] },
			],
		};
	}

	const n = (v) => Math.round(v * 1000) / 1000;
	const pathData = (s) => s.pts.map((p, i) => (i ? 'L' : 'M') + n(p[0]) + ' ' + n(p[1])).join('') + (s.closed ? 'Z' : '');

	// The drawing's own size, unstretched: across (w) and along (h, the long
	// side), the padding round it for the lines' round ends, S, the square it
	// sits in as an icon, and how far in from the box's edge the inner space
	// starts, across (inA) and along (inL), which stretching does not change
	const sizes = {};
	function size(key) {
		if (sizes[key]) return sizes[key];
		const part = SPORTS[key].draw(0, 0);
		let w = 0, h = 0;
		(part.edge || []).concat(part.cage || [], part.marks || []).forEach((l) => l.pts.forEach((p) => {
			w = Math.max(w, 2 * Math.abs(p[0])); h = Math.max(h, 2 * Math.abs(p[1]));
		}));
		const pad = 0.04 * Math.max(w, h), [ix, iy] = SPORTS[key].inner;
		return (sizes[key] = { w, h, pad, S: Math.max(w, h) + 2 * pad, inA: w / 2 - ix + pad, inL: h / 2 - iy + pad });
	}
	/* ---------- Sharp lines (UV, 12 Dec: the lines "do not look like the outlines on
	   the cards. they look kind of blurry") ----------
	   A card's border is drawn on whole pixels of the screen; a line of a drawing falls
	   where its lengths put it, and between two pixels it is smeared over both. So a line
	   is as thick as a browser draws a 1px border on this screen (whole pixels, rounded
	   down: --si-line, sport-icons.css), and as a drawing is laid out (lay) each straight
	   line along or across the screen is moved, by half a pixel at most, onto whole ones. */
	const density = () => window.devicePixelRatio || 1;
	const linePx = () => Math.max(1, Math.floor(density() + 0.01));   // a line's thickness, in the screen's pixels
	// Where a line at v goes, across (0) and along (1), in a box w by h (the drawing's
	// units, ppu px each) turned upright or lying; null part-way round, where none is straight
	function snapper(w, h, turn, ppu) {
		if (!ppu || (turn !== 0 && turn !== 90)) return null;
		const k = ppu * density(), odd = linePx() % 2;
		const to = (side, sign) => (v) => {
			const at = (side / 2 + sign * v) * k;
			return sign * ((odd ? Math.floor(at) + 0.5 : Math.round(at)) / k - side / 2);
		};
		return turn ? [to(h, 1), to(w, -1)] : [to(w, 1), to(h, 1)];
	}
	// The straight lines go to their pixels, and everything between two of them keeps its
	// place between them, so the curves still meet the lines and the dots still lie on them
	function sharpen(part, snap) {
		const lines = [].concat(part.edge || [], part.cage || [], part.marks || []), points = lines.flatMap((l) => l.pts).concat(part.dots || []);
		[0, 1].forEach((i) => {
			const found = [];
			lines.forEach((l) => l.pts.forEach((p, j) => {
				const q = l.pts[j + 1] || (l.closed ? l.pts[0] : null);
				if (q && Math.abs(p[i] - q[i]) < 1e-6) found.push(p[i]);
			}));
			const at = found.sort((a, b) => a - b).filter((v, j) => !j || v - found[j - 1] > 1e-6), by = at.map((v) => snap[i](v) - v);
			if (!at.length) return;
			const moved = points.map((p) => {
				const j = at.findIndex((v) => v >= p[i] - 1e-6);
				if (j <= 0) return p[i] + by[j ? at.length - 1 : 0];
				return p[i] + by[j - 1] + (by[j] - by[j - 1]) * Math.min(1, (p[i] - at[j - 1]) / (at[j] - at[j - 1]));
			});
			points.forEach((p, j) => { p[i] = moved[j]; });
		});
	}
	// Another screen, or the page zoomed: the lines' thickness and places again
	let dense = 0;
	function screenChanged() {
		if (dense === density()) return;
		dense = density();
		document.documentElement.style.setProperty('--si-line', linePx() / dense + 'px');
		live.forEach((s) => { if (laidAs.has(s.svg)) lay(s.svg, ...laidAs.get(s.svg)); });
	}

	// The drawing in two: what lies on the ground (the markings, the spots) and
	// what stands up (a table's cushions, a court's glass and cage, the track's
	// fences), so shadows can fall between them: over the markings, under the walls
	function paths(key, e, f, full, snap) {
		const part = SPORTS[key].draw(e || 0, f || 0, full);
		if (snap) sharpen(part, snap);
		let floor = '', raised = '';
		(part.marks || []).forEach((l) => { floor += '<path class="si-mark' + (l.hole ? ' si-hole' : '') + '" d="' + pathData(l) + '"/>'; });
		(part.dots || []).forEach((p) => { floor += '<path class="si-dot" d="M' + n(p[0]) + ' ' + n(p[1]) + 'h0"/>'; });
		(part.cage || []).forEach((l) => { raised += '<path class="si-cage" d="' + pathData(l) + '"/>'; });
		(part.edge || []).forEach((l) => { raised += '<path class="si-edge" d="' + pathData(l) + '"/>'; });
		return { floor, raised };
	}

	// Every drawing is centred on 0, 0: the box is a square round it, turned and
	// stretched in place (shape). si-body is what turns; the two si-draw groups
	// (the ground, then what stands up) are redrawn when stretched; any shadows go
	// between them, and the moving dots in si-body after them, over the lines
	function svg(key, o) {
		if (!SPORTS[key]) throw new Error('there is no sport icon "' + key + '".');
		const z = size(key), S = z.S, p = paths(key, 0, 0);
		const lying = !!(o && o.turn === 90), tight = !!(o && o.tight);
		const W = tight ? (lying ? z.h : z.w) + 2 * z.pad : S, H = tight ? (lying ? z.w : z.h) + 2 * z.pad : S;
		return '<svg class="sport-icon" data-sport="' + key + '" viewBox="' + [-W / 2, -H / 2, W, H].map(n).join(' ') +
			'" aria-hidden="true" focusable="false"><g class="si-body"' + (lying ? ' transform="rotate(90)"' : '') + '><g class="si-draw si-floor">' + p.floor +
			'</g><g class="si-draw si-raised">' + p.raised + '</g></g></svg>';
	}

	// Lifted (UV, 3 Dec: on the Manage page's banner "everything that isn't on the
	// ground should sit above the content", the QR and words included): what
	// stands up, the shadows and the moving dots (UV: the shadows over everything
	// on the ground, the dots on top of all) are drawn instead into a second, see-through
	// drawing laid exactly over the icon, so a page can put its own content between
	// the two: the ground and the shadows under it, the rest over it. lift(svgEl,
	// parent) adds that layer as parent's last child (parent positioned, the icon
	// at its top-left; by default the icon's own parent) and returns it; called
	// before play(), so the dots are made in it. shape() and less motion keep both
	// layers in step.
	const topOf = new WeakMap();
	const layers = (svgEl) => (topOf.has(svgEl) ? [svgEl, topOf.get(svgEl)] : [svgEl]);
	const setStill = (svgEl, on) => layers(svgEl).concat(ballsOf.has(svgEl) ? [ballsOf.get(svgEl)] : []).forEach((el) => el.classList.toggle('si-still', on));
	function lift(svgEl, parent) {
		if (topOf.has(svgEl)) return topOf.get(svgEl);
		const top = document.createElementNS(NS, 'svg');
		top.setAttribute('class', 'sport-icon si-top');
		top.dataset.sport = svgEl.dataset.sport;
		top.setAttribute('viewBox', svgEl.getAttribute('viewBox'));
		top.setAttribute('aria-hidden', 'true');
		top.setAttribute('focusable', 'false');
		top.style.width = svgEl.style.width;
		top.style.height = svgEl.style.height;
		const body = svgEl.querySelector('.si-body'), upper = document.createElementNS(NS, 'g');
		upper.setAttribute('class', 'si-body');
		if (body.hasAttribute('transform')) upper.setAttribute('transform', body.getAttribute('transform'));
		// What stands up, and any dots already made (play() called first)
		upper.appendChild(body.querySelector('.si-raised'));
		[...body.children].filter((el) => el.classList.contains('si-live')).forEach((el) => upper.appendChild(el));
		top.appendChild(upper);
		topOf.set(svgEl, top);
		setStill(svgEl, svgEl.classList.contains('si-still'));
		(parent || svgEl.parentNode).appendChild(top);
		if (ballsOf.has(svgEl)) top.after(ballsOf.get(svgEl));   // the pool table's balls over it (poolScene)
		return top;
	}

	/* ---------- The moving icons (UV, 3 Dec) ----------
	   Dots only, 6px (UV, 3 Dec: 1.5x the 4px they were), in the site's colours: no trails, and shadows only where the
	   page asks for them (below, "Shadows"). Green is the
	   primary colour; cream is the text colour (UV: "cream instead of white"), as
	   the hero's cue ball, so in the light theme it is the dark text on the cream.
	   - Cue sports: the hero's table, played by the hero's rules and drawn as
	     its balls are, at their real size (below, "The pool table"); or, where
	     the page asks for dots (play's dots, the home page and the Manage sandbox:
	     UV, 11 Dec, "all 4 animations need to use the same ... styled like the
	     snooker animation"), the same play drawn as dots, one ball green and one
	     yellow (UV, 11 Dec), a potted ball back once everything has stopped
	   - Snooker: six yellow colours, one on each spot, and three green balls
	     anywhere (UV, 11 Dec: "let the balls on the spots be yellow and add in 3
	     green balls"), and the cream cue ball, by the hero's physics, spin and
	     shot picker (pool-sim.js; UV, 12 Dec), every ball of the colour on
	     considered for the shot, and left for any of the colour after it. Once
	     everything stops, a potted ball comes back: the cue ball in hand in the D
	     (just clear of the colours on its line; behind the line if the D has no
	     room), a yellow on its own spot, else a free one, a green anywhere (UV:
	     "yellows spawn on spots, greens, randomly"). The shot is at a green, then
	     after a green potted at any yellow, then a green again (UV: "Sink one
	     green then any yellow is the new rule and then a green again"); a shot
	     that pots nothing it was on starts again at a green.
	     Both tables' balls are, in the physics, the size the 6px dots look, so
	     they touch where they look to touch
	   - Padel: doubles, a green pair and a yellow pair, each player keeping to his
	     side of his half (UV, 11 Dec; anywhere on it, UV 3 Dec, when one a side),
	     and a cream ball (UV, 11 Dec) hit to either of the other pair, his partner
	     covering the other side: volleyed at the net, or bouncing once
	     on the far side first. After the bounce it may come off the glass, never
	     the cage (UV, 3 Dec): a side glass beside the back wall, the back glass
	     past the player, or both; beside the cage it keeps a metre off the wall.
	     The ball grows as it rises and shrinks as it falls (UV: "use dot sizes
	     for 3d effect")
	   - Soccer: two sides, green and yellow, each a keeper and two players, with a
	     cream ball (UV, 11 Dec). The side with the ball passes and shoots at the
	     other's goal; the other closes it down, tackles and marks, and a won ball
	     turns the play round; each keeper saves about half the
	     shots that reach him, holding it and kicking it long, or the ball coming
	     off him. Shots hard or placed, some from range with a lot of height, and a
	     fair few wide; out over the goal line being attacked, a corner, crossed
	     high into the box. The ball has a height: most passes low, a quarter lofted, the
	     keepers' kicks high, some shots rising and some over the bar; it grows a
	     little as it rises, and its shadow moves off it A goal or a ball off the field: it shrinks away, as a potted ball,
	     and comes back on the centre spot, and play goes on
	   - Racing: a green, a grey and a cream dot (three, as the others; UV; the grey
	     kept when the others took snooker's dots, UV 11 Dec) lapping
	     the oval anticlockwise, strung out round it, racing harder when close
	     (UV, 11 Dec), one pulling out to pass the dot ahead and back in once clear
	     (UV, 3 Dec), their speeds drifting so the order changes; now and then one
	     makes a pit stop (UV, 11 Dec)
	   One loop for every moving icon. It plays only while an icon is on screen and
	   the app is in front with focus (TDCPrefs.awake, as the hero), and sleeps
	   after two minutes untouched until the next touch, key or scroll (ui.md, the
	   battery measures). Paused, a scene picks up where it was.
	   Under less motion (TDCPrefs.lessMotion, else the device's setting) an icon
	   is the still drawing alone, its dots hidden (UV, 3 Dec: the still icons are
	   for reduced animations). Switching it either way takes effect at once, as
	   the banner table does (the page's data-motion, the device's setting). */
	const BALL_PX = 6;   // the moving dots' size, as sport-icons.css draws them
	// The largest a pool or snooker dot may be to the table, its radius in balls: on an
	// icon 200px long a 6px dot is about this; a small icon's would not go in a pocket
	const DOT_R = 0.6;
	const NS = 'http://www.w3.org/2000/svg';
	function dotEl(svgEl, cls) {
		const el = document.createElementNS(NS, 'path');
		el.setAttribute('class', cls + ' si-live');   // si-live: hidden under less motion
		const host = topOf.get(svgEl) || svgEl;        // over the page's content when lifted (lift)
		((host.querySelector && host.querySelector('.si-body')) || host).appendChild(el);
		return el;
	}
	const put = (el, x, y) => el.setAttribute('d', 'M' + n(x) + ' ' + n(y) + 'h0');
	const rand = (a, b) => a + Math.random() * (b - a);

	// Pool and snooker as dots (12 Dec, UV: "use the same physics as the pool hero
	// animation but in the same aesthetic as it is now. shot selection, etc should be
	// the same"): played by pool-sim.js, as the pool table below is; only the dots,
	// where snooker's balls are set out and what each of its shots is at are here.
	// Until then they had a simpler table of their own (one speed lost a second, no
	// spin, the first straight pot that would go)
	function cueScene(svgEl, isSnooker) {
		if (typeof TDCPoolSim === 'undefined') throw new Error('the pool and snooker tables need scripts/pool-sim.js, loaded before this.');
		// Snooker: six yellow colours, one on each spot (UV, 11 Dec: "let there be six
		// balls (all spots occupied ..."; "let the balls on the spots be yellow"),
		// then three greens (UV: "add in 3 green balls"); the pool table one green and
		// one yellow (UV, 11 Dec)
		const cols = isSnooker ? Array(6).fill('yellow').concat(Array(3).fill('green')) : ['green', 'yellow'];
		const numbers = (col) => cols.flatMap((c, i) => (c === col ? [i + 1] : []));   // the sim's numbers: 0 is the cue ball
		// The colour the next shot is at: a green, then after a green potted a yellow,
		// then a green (UV, 11 Dec: "Sink one green then any yellow is the new rule and
		// then a green again obviously")
		let onCol = 'green', k = 1, D = SN_D, pace = 1;
		const other = (col) => (col === 'green' ? 'yellow' : 'green');
		// Snooker's six colour spots, where they are on the table as drawn (snooker())
		const spots = () => [[D, SN_BAULK * k], [0, SN_BAULK * k], [-D, SN_BAULK * k], [0, 0], [0, -HZ / 2 * k], [0, SN_BLACK * k]];
		// A potted ball is back once everything has stopped: a yellow on its own spot,
		// else a free one at random (UV, 3 Dec; not in snooker's order, UV 11 Dec); a
		// green anywhere (UV, 11 Dec: "yellows spawn on spots, greens, randomly"); the
		// cue ball in the D just clear of the colours on its line, else, with no room
		// there, anywhere behind the line
		function place(b, i, free) {
			const r = sim ? sim.R : DOT_R, hx = sim ? sim.HX : HX, hz = sim ? sim.HZ : HZ;
			if (i === 0) {
				for (let n = 0; n < 150; n++) {
					const a = Math.random() * Math.PI, d = Math.random() * (D - r), x = d * Math.cos(a), z = SN_BAULK * k + d * Math.sin(a);
					if (free(x, z, 2.2 * r)) return [x, z];
				}
				for (let n = 0; n < 50; n++) {
					const x = rand(-hx + 2, hx - 2), z = rand(SN_BAULK * k + 1, hz - 1.5);
					if (free(x, z, 3 * r)) return [x, z];
				}
				return null;
			}
			if (cols[i - 1] === 'green') return null;
			const all = spots(), open = free(...all[i - 1], 3 * r) ? [all[i - 1]] : all.filter(([x, z]) => free(x, z, 3 * r));
			return open.length ? open[Math.floor(Math.random() * open.length)] : null;
		}
		let sim = null;
		sim = TDCPoolSim.create(HX, HZ, Object.assign({ objs: cols.length, rest: true }, isSnooker ? {
			place,
			on: () => numbers(onCol),
			after: () => numbers(other(onCol)),
			// Potted the colour on (and not the cue ball): the other colour next; else a green again
			settled: (down) => { onCol = onCol === 'green' && !down.includes(0) && down.some((i) => cols[i - 1] === 'green') ? 'yellow' : 'green'; },
		} : {}));
		sim.size(DOT_R);
		// A potted ball falls into its pocket before it is gone (UV, 3 Dec: "balls
		// should fall into pockets before dissappearing"): over FALL seconds it slides
		// to the hole's middle and shrinks away, out of play from the moment it drops
		const FALL = 0.3;
		const dots = sim.balls.map((b, i) => ({ el: dotEl(svgEl, i === 0 ? 'si-cream' : cols[i - 1] === 'green' ? 'si-ball' : 'si-yellow'), was: b.state, fall: null }));
		return {
			// The balls the size they are drawn, so they touch where they look to
			resize(ppu) { sim.size(Math.max(0.35, Math.min(DOT_R, BALL_PX / 2 / ppu))); },
			// A longer or wider table: the ends, the sides and their pockets go out, and
			// the balls with them. Filling the screen it is played quicker, by the square
			// root of how much longer it is, so a shot takes
			// about as long as on the icon
			stretch(e, f, full) {
				k = 1 + e / 2 / HZ;
				D = SN_D * grown(f, full);
				pace = full ? Math.sqrt(Math.max(1, k)) : 1;
				sim.table(HX + f / 2, HZ + e / 2, true);
				dots.forEach((d) => { d.fall = null; });   // one falling when the table changes is simply gone
			},
			step(dt) {
				dt *= TDCPoolSim.P.speed * pace;   // as the pool table's
				dots.forEach((d) => { if (d.fall && (d.fall.t += dt) >= FALL) d.fall = null; });
				sim.tick(dt);
				sim.balls.forEach((b, i) => {
					const d = dots[i];
					if (d.was === 'play' && b.state !== 'play' && b.pk) d.fall = { t: 0, x0: b.x, y0: b.z, p: b.pk };
					d.was = b.state;
				});
			},
			draw() {
				sim.balls.forEach((b, i) => {
					const { el, fall: f } = dots[i], on = b.state === 'play';
					el.style.display = on || f ? '' : 'none';
					if (on) {
						el.style.strokeWidth = '';
						put(el, b.x, b.z);
					} else if (f) {
						// Falling: to the hole's middle, quickly at first, shrinking as it goes
						const u = Math.min(1, f.t / FALL), e = 1 - (1 - u) * (1 - u);
						put(el, f.x0 + (f.p.x - f.x0) * e, f.y0 + (f.p.z - f.y0) * e);
						el.style.strokeWidth = n(BALL_PX * (1 - u)) + 'px';
					}
				});
			},
			// Each ball's shadow, on the cloth from its foot (Shadows, below)
			casts: () => sim.balls.map((b) => ({ x: b.x, y: b.z, from: 0, to: CAST.ball, w: BALL_PX, on: b.state === 'play' })),
		};
	}

	/* ---------- The pool table (UV, 3 Dec) ----------
	   Played by the hero's rules (UV: "Use the same rules for play and table
	   physics that we used for the hero and banner animations"): pool-sim.js, the
	   hero's model, plays the table; this draws it. The balls at their real size
	   against the pockets (UV: "let the dots be adjusted to the pocket sizes we
	   have (real proportions)"), a ball's width to the hero's 1.8-ball corner mouth,
	   and drawn as the hero draws them ("styled like the hero animation"): each
	   painted pixel by pixel from its rotation, so it turns as it rolls ("show the
	   spin as they move"). The cue ball see-through with the hero's six yellow
	   spots (UV, 4 Dec: "White ball in antimation should be transparent with
	   yellow spots"); one green ball with the stripe, one green with the stripe
	   cut out, the rest of each see-through. Not the hero's glow or soft shadow
	   under a ball (UV: "Do not implement the trails or glow or blur
	   underneath"); a ball casts the icons' hard shadow (Shadows, below). The
	   hero's trails after all (UV, 4 Dec: "add in the trails to the balls but
	   don't undraw, just fade the lines away as a whole before shooting again"):
	   its lines, kept whole, all fading together over the wait before the next
	   shot and cleared when it is played. A potted ball falls through its
	   hole, fading, and a new one drops in from above the camera, as on the hero.
	   The balls are drawn on a canvas laid over the icon (and over its lifted
	   layer), the icon's size and place, its pixels the screen's. */
	const CAM_D = 46;                  // hero.js: the camera's height over the cloth, in balls
	const SPOT_R = 0.28, BAND = 0.40;  // hero.js: a spot's angular radius, half the stripe's angular width
	const TRAIL_MAX = 600, TRAIL_STEP = 0.06;   // hero.js: a trail's most points, and the least way between two
	const ballsOf = new WeakMap();
	const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
	function randomQuat() {
		const u1 = Math.random(), u2 = Math.random() * Math.PI * 2, u3 = Math.random() * Math.PI * 2;
		const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
		return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
	}
	function qMul(a, b) {
		return [
			a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
			a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
			a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
			a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
		];
	}
	// Any CSS colour as [r, g, b, a] (hero.js, rgba): the browser resolves it, a pixel
	// reads it. Resolved inside within, so a page's own colours set round the table
	// (the wallpaper's) reach the balls as they reach the drawing
	let probe = null, paints = 0;
	function rgba(cssValue, within) {
		if (!probe) { probe = document.createElement('canvas'); probe.width = probe.height = 1; }
		const el = document.createElement('span');
		el.style.color = cssValue;
		el.style.display = 'none';
		(within || document.body).appendChild(el);
		const c = getComputedStyle(el).color;
		el.remove();
		const g = probe.getContext('2d', { willReadFrequently: true });
		g.clearRect(0, 0, 1, 1);
		g.fillStyle = '#000';
		g.fillStyle = c;
		g.fillRect(0, 0, 1, 1);
		const d = g.getImageData(0, 0, 1, 1).data;
		return [d[0], d[1], d[2], d[3] / 255];
	}
	function poolScene(svgEl) {
		if (typeof TDCPoolSim === 'undefined') throw new Error('the pool table needs scripts/pool-sim.js, loaded before this.');
		const sim = TDCPoolSim.create(HX, HZ), R = sim.R;
		const cv = document.createElement('canvas');
		cv.className = 'si-balls';
		cv.setAttribute('aria-hidden', 'true');
		(topOf.get(svgEl) || svgEl).after(cv);   // over the lifted layer, when there is one (lift moves it there after)
		ballsOf.set(svgEl, cv);
		const ctx = cv.getContext('2d');
		// Each ball's look: the hero's three (spots, stripe, solid), its rotation, and
		// the small canvas it is painted on, again only when it has turned or changed size
		const looks = sim.balls.map((b, i) => {
			const c = document.createElement('canvas');
			return { kind: ['spots', 'stripe', 'solid'][i], q: randomQuat(), was: b.state, c, g: c.getContext('2d'), size: 0, trail: [] };
		});
		let colours = null, theme = null, painted = 0, ppu = 1, placed = '', shotsSeen = sim.shots;
		function readColours() {
			theme = document.documentElement.dataset.theme || '';
			painted = paints;
			const at = cv.parentNode;
			colours = { yellow: rgba('var(--color-warning)', at), green: rgba('var(--color-primary)', at), grey: rgba('var(--text-muted)', at) };
		}
		// hero.js, spin: the rotation from the slip (wx = -sz / R, wz = sx / R) and side
		// spin about the vertical, composed in world space
		function spin(b, l, dt) {
			const wx = -b.sz / R, wv = b.wy, wz = b.sx / R;
			const mag = Math.sqrt(wx * wx + wv * wv + wz * wz);
			if (mag < 1e-3) return;
			const h = mag * dt / 2, s = Math.sin(h) / mag;
			const q = qMul([wx * s, wv * s, wz * s, Math.cos(h)], l.q);
			const m = Math.hypot(q[0], q[1], q[2], q[3]);
			l.q = [q[0] / m, q[1] / m, q[2] / m, q[3] / m];
		}
		// hero.js, paintBall, its features only: rp, the radius in the canvas's pixels;
		// c and sn, the table's turn on the screen, so the ball is seen as the table is
		function paint(l, rp, c, sn) {
			const size = Math.ceil(rp * 2) + 4;
			if (l.size === size && l.prp === rp && l.pq === l.q && l.pc === c && l.ps === sn && l.pk === colours) return;
			if (l.size !== size) { l.c.width = l.c.height = size; l.size = size; l.data = l.g.createImageData(size, size); }
			const d = l.data.data, half = size / 2;
			// The world to the ball's own frame: the rotation of its conjugate
			const x = -l.q[0], y = -l.q[1], z = -l.q[2], w = l.q[3];
			const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
			const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
			const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
			const fc = l.kind === 'spots' ? colours.yellow : colours.green;
			for (let j = 0; j < size; j++) {
				const v = (j + 0.5 - half) / rp;
				for (let i = 0; i < size; i++) {
					const u = (i + 0.5 - half) / rp, o = (j * size + i) * 4, d2 = u * u + v * v;
					const cov = clamp01((1 - Math.sqrt(d2)) * rp + 0.5);
					if (cov <= 0) { d[o + 3] = 0; continue; }
					const up = Math.sqrt(Math.max(0, 1 - d2)), ew = 1 / (rp * Math.max(up, 0.2));   // ew: a pixel, as an angle on the ball
					// The surface's normal on the table (up is +y), the screen turned back to it
					const nx = u * c + v * sn, ny = up, nz = -u * sn + v * c;
					const bx = m00 * nx + m01 * ny + m02 * nz, by = m10 * nx + m11 * ny + m12 * nz, bz = m20 * nx + m21 * ny + m22 * nz;
					let f;
					if (l.kind === 'spots') {
						// The nearest of the six spots: only one axis can be 0.85 or more
						f = 0;
						const axis = Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz));
						if (axis >= 0.85) f = clamp01((SPOT_R - Math.acos(Math.min(1, axis))) / ew + 0.5);
					} else {
						const lat = Math.asin(Math.max(-1, Math.min(1, by)));
						f = clamp01((BAND - Math.abs(lat)) / ew + 0.5);
						if (l.kind === 'solid') f = 1 - f;
					}
					d[o] = fc[0]; d[o + 1] = fc[1]; d[o + 2] = fc[2];
					d[o + 3] = 255 * cov * f * fc[3];
				}
			}
			l.g.putImageData(l.data, 0, 0);
			l.prp = rp; l.pq = l.q; l.pc = c; l.ps = sn; l.pk = colours;
		}
		// The canvas over the icon, its size and place (its parent's own coordinates)
		function place(box) {
			const op = cv.offsetParent;
			let ox = -window.scrollX, oy = -window.scrollY;
			if (op && op !== document.body) {
				const o = op.getBoundingClientRect();
				ox = o.left + op.clientLeft - op.scrollLeft; oy = o.top + op.clientTop - op.scrollTop;
			}
			const dpr = Math.min(window.devicePixelRatio || 1, 3);
			const key = [box.left - ox, box.top - oy, box.width, box.height, dpr].map(n).join();
			if (key === placed) return dpr;
			placed = key;
			Object.assign(cv.style, { left: n(box.left - ox) + 'px', top: n(box.top - oy) + 'px', width: n(box.width) + 'px', height: n(box.height) + 'px' });
			cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
			return dpr;
		}
		const ORDER = ['drop', 'play', 'fall'];   // hero.js: into the pockets first, then on the cloth, then dropping in
		return {
			resize(p) { ppu = p; },
			// A longer or wider table: the ends, the sides and their pockets go out, and the
			// balls with them
			stretch(e, f) {
				const bx = (HX + f / 2) / sim.HX, bz = (HZ + e / 2) / sim.HZ;
				sim.table(HX + f / 2, HZ + e / 2, true);
				looks.forEach((l) => l.trail.forEach((p) => { if (p) { p[0] *= bx; p[1] *= bz; } }));   // the trails go out with the balls
			},
			step(dt) {
				dt *= TDCPoolSim.P.speed;   // the table played slower or faster (/sandbox/table/), the balls' turning with it
				sim.tick(dt);
				if (sim.shots !== shotsSeen) { shotsSeen = sim.shots; looks.forEach((l) => { l.trail = []; }); }   // a new shot: the old lines gone
				sim.balls.forEach((b, i) => {
					const l = looks[i];
					if (l.was === 'gone' && b.state === 'fall') { l.q = randomQuat(); l.trail.push(null); }   // a new ball (hero.js), its line not joined to the old one
					l.was = b.state;
					spin(b, l, dt);
					// hero.js, trailPush: where a ball on the cloth or going down a pocket has been
					if ((b.state === 'play' || b.state === 'drop') && (Math.abs(b.vx) > 0.004 || Math.abs(b.vz) > 0.004)) {
						const T = l.trail, last = T[T.length - 1];
						if (last && Math.hypot(b.x - last[0], b.z - last[1]) < TRAIL_STEP) return;
						T.push([b.x, b.z]);
						if (T.length > TRAIL_MAX) T.shift();
					}
				});
			},
			draw() {
				if (!cv.offsetParent && cv.style.left) return;   // hidden (less motion)
				const box = svgEl.getBoundingClientRect(), vb = svgEl.viewBox.baseVal;
				if (!box.width || !vb.width) return;
				if (!colours || painted !== paints || theme !== (document.documentElement.dataset.theme || '')) readColours();
				const dpr = place(box), k0 = box.width / vb.width * dpr;   // the canvas's pixels to one of the table's balls
				const t = (turnOf.get(svgEl) || 0) * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t);
				const at = (x, y) => [(x * c - y * sn - vb.x) * k0, (x * sn + y * c - vb.y) * k0];
				const mid = at(0, 0);
				ctx.clearRect(0, 0, cv.width, cv.height);
				// The trails (hero.js, drawTrails): 0.67 of a marking's line, so thinner (UV,
				// 4 Dec: "trail lines should be thinner than table markings"), the cue ball's
				// grey (UV, 4 Dec: "use grey for the cue ball trail") and the others' green,
				// nothing drawn where a ball is; whole, fading together (sim.fade)
				const fade = sim.fade;
				if (fade > 0) {
					ctx.save();
					ctx.beginPath();
					ctx.rect(0, 0, cv.width, cv.height);
					sim.balls.forEach((b) => {
						if (b.state !== 'play' && b.state !== 'fall') return;
						const k = CAM_D / (CAM_D - b.y), p0 = at(b.x, b.z);
						ctx.moveTo(mid[0] + (p0[0] - mid[0]) * k + R * k0 * k, mid[1] + (p0[1] - mid[1]) * k);
						ctx.arc(mid[0] + (p0[0] - mid[0]) * k, mid[1] + (p0[1] - mid[1]) * k, R * k0 * k, 0, Math.PI * 2);
					});
					ctx.clip('evenodd');
					ctx.lineJoin = 'round'; ctx.lineCap = 'round';
					ctx.lineWidth = 0.67 * linePx();
					looks.forEach((l) => {
						if (l.trail.length < 2) return;
						const col = l.kind === 'spots' ? colours.grey : colours.green, a = (l.kind === 'spots' ? 0.6 : 0.5) * col[3] * fade;
						ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')';
						ctx.beginPath();
						let pen = false;
						l.trail.forEach((pt) => {
							if (!pt) { pen = false; return; }
							const q = at(pt[0], pt[1]);
							if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
						});
						ctx.stroke();
					});
					ctx.restore();
				}
				ORDER.forEach((state) => sim.balls.forEach((b, i) => {
					if (b.state !== state) return;
					const l = looks[i];
					// hero.js, drawBall: nearer the camera, larger and further out; fading into
					// the void below the pocket, appearing at once from above
					const k = CAM_D / (CAM_D - b.y), p0 = at(b.x, b.z), p = [mid[0] + (p0[0] - mid[0]) * k, mid[1] + (p0[1] - mid[1]) * k];
					const under = b.y < 0;
					paint(l, R * k0 * k, c, sn);
					ctx.save();
					ctx.globalAlpha = under ? clamp01(1 - b.y / sim.VOID_Y) : clamp01((sim.DROP_H - b.y) / 3);
					// Through the hole: the table hides whatever is not over it
					if (under && b.pk) { const h = at(b.pk.x, b.pk.z); ctx.beginPath(); ctx.arc(h[0], h[1], b.pk.r * k0, 0, Math.PI * 2); ctx.clip(); }
					ctx.drawImage(l.c, p[0] - l.size / 2, p[1] - l.size / 2);
					ctx.restore();
				}));
			},
			// Each ball's shadow on the cloth from its foot, as wide as the ball; one
			// dropping in casts it further off the higher it is (Shadows, below)
			casts: () => sim.balls.map((b) => {
				const h = b.state === 'fall' ? b.y * CAST.ball / R : 0;
				return { x: b.x, y: b.z, from: h, to: h + CAST.ball, w: 2 * R * ppu, on: b.state === 'play' || b.state === 'fall' };
			}),
		};
	}

	function padelScene(svgEl) {
		// Across, from the court's half-width (wider when stretched): A, as far out as
		// the ball goes; CLEAR, how far in it keeps beside the cage, a metre off the
		// wall, so it never even runs along the cage; CORNER, how far out a player may
		// meet it in the back corners, by the glass; kx, how much wider than a real court
		let A, CLEAR, CORNER, kx;
		const width = (w) => { A = w - 0.4; CLEAR = 0.85 * A; CORNER = 0.92 * A; kx = w / COURT_W; };
		width(COURT_W);
		// The court's half-length L, longer when stretched (stretch); B, as deep as the
		// ball goes, off the back glass; CAGE, where a side wall stops being the cage and
		// becomes glass, 4 m from the back: the ball comes off the glass, never the cage
		// (UV, 3 Dec); k, how much longer than a real court. Stretched, the rally keeps
		// its pace: the ball and the players are quicker by however much it has grown
		let L, B, CAGE, k;
		const length = (l) => { L = l; B = L - 0.4; CAGE = L - 4; k = L / COURT_L; };
		length(COURT_L);
		const pace = () => Math.max(k, kx);
		const V = 5.5;                    // how fast a player moves, m/s
		// Doubles (UV, 11 Dec: "two players on each side"): a green pair and a yellow
		// pair, the ball cream (UV, 11 Dec). d is the half, -1 or 1; lane, his side of
		// it, -1 or 1, where he keeps (UV, 3 Dec: anywhere on their own half, then)
		const players = [-1, 1].flatMap((d) => [-1, 1].map((lane) => ({ d, lane, x: lane * 0.45 * A, y: d * 7.6, gx: lane * 0.45 * A, gy: d * 7.6, el: dotEl(svgEl, d < 0 ? 'si-ball' : 'si-yellow') })));
		const ball = { x: 0, y: 7.6, h: 1, el: dotEl(svgEl, 'si-cream') };
		// by: who hits the next shot
		let by = players[2], shot = null;
		// Off a wall at ±w: a straight line folded back into the court
		const fold = (w, v) => { const p = 4 * w; let m = ((v + w) % p + p) % p; if (m > 2 * w) m = p - m; return m - w; };
		// Beside the cage, the ball is never near a side wall
		function clear(c) {
			for (let i = 0; i <= 40; i++) {
				const s = i / 40;
				if (Math.abs(fold(B, c.y0 + (c.yu - c.y0) * s)) < CAGE && Math.abs(fold(A, c.x0 + (c.xu - c.x0) * s)) > CLEAR) return false;
			}
			return true;
		}
		// Each shot's power (UV, 3 Dec: "vary the power on the paddle shots", then "a
		// bit more range ... allow a few fast shots"): soft, a slower, higher ball,
		// 3 in 10; medium, 45 in 100; hard, quicker and flatter, 17 in 100; fast, 8 in
		// 100. Its pace is multiplied by it and its arc divided by it.
		const power = () => {
			const r = Math.random();
			return r < 0.3 ? rand(0.6, 0.85) : r < 0.75 ? rand(0.9, 1.2) : r < 0.92 ? rand(1.3, 1.7) : rand(1.9, 2.4);
		};
		// How the ball slows on its way (UV, 3 Dec: "let the ball slow down more
		// naturally"): off the racket quickest, losing pace through the air, DRAG
		// making it e^DRAG (about 2.2) times slower at the end than at the start; u,
		// the share of the shot's time gone, to the share of its way
		const DRAG = 0.8;
		const along = (u) => (1 - Math.exp(-DRAG * u)) / (1 - Math.exp(-DRAG));
		// A shot from player a to where player b will meet it (px, py), or null if
		// that one will not do. f is where along the way it bounces; 0 is a volley.
		function pick(a, b) {
			const d = b.d, r = Math.random(), volley = r < 0.18;
			// The way there: straight (always, for a volley), or after its bounce off a
			// side glass, the back glass or both
			const w = volley ? 0 : Math.random();
			const side = (w > 0.4 && w < 0.7) || w > 0.9, back = w >= 0.7;
			// A side glass alone is aimed across, at the glass away from a: the strip of
			// glass is behind the cage, so the ball meets it only coming in steeply on its
			// way to the back, and b meets it deep, near that wall
			const sx = a.x > 0.3 ? -1 : a.x < -0.3 ? 1 : Math.random() < 0.5 ? -1 : 1;
			const glassOnly = side && !back;
			// Where b meets it: at the net (a volley), mid-court or deep
			const depth = volley ? rand(1.5, 4) * k : glassOnly ? L - rand(0.8, 2.2) : r < 0.42 ? rand(4, 6.5) * k : L - rand(1, 3.5);
			const px = glassOnly ? sx * rand(0.6, 0.92) * A : rand(-1, 1) * (depth >= CAGE ? CORNER : CLEAR), py = d * depth;
			const c = { x0: a.x, y0: a.y, xu: side ? sx * 2 * A - px : px, yu: back ? d * 2 * B - py : py, px, py };
			let wall = 1;   // where along the way it first meets a wall
			if (side) wall = Math.min(wall, (sx * A - c.x0) / (c.xu - c.x0));
			if (back) wall = Math.min(wall, (d * B - c.y0) / (c.yu - c.y0));
			if (volley) c.f = 0;
			else {
				// It bounces at least 2.5 m past the net, before any wall and before b
				const lo = (d * 2.5 * k - c.y0) / (c.yu - c.y0), hi = wall - 0.06;
				if (!(lo < hi)) return null;
				c.f = rand(lo, hi);
			}
			// A shot's time end to end (slowed, UV 3 Dec), longer the further it goes,
			// shorter the harder it is hit
			c.power = power();
			c.T = rand(1.35, 1.8) * Math.hypot(c.xu - c.x0, c.yu - c.y0) / (15.2 * pace() * c.power);
			if (Math.hypot(px - b.x, py - b.y) > V * pace() * c.T * 0.9) return null;   // b gets there in time
			return clear(c) ? c : null;
		}
		function hit() {
			const a = by, them = players.filter((p) => p.d !== a.d);
			let c = null, b = them[0];
			// To either of the other pair, on his side of the court
			for (let i = 0; i < 20 && !c; i++) {
				b = them[Math.floor(Math.random() * 2)];
				c = pick(a, b);
				if (c && c.px * b.lane < -0.25 * A) c = null;
			}
			// Else straight to where b stands: always clear of the cage, and b is there
			if (!c) {
				const px = Math.max(-CLEAR, Math.min(CLEAR, b.x)), py = b.y, lo = (b.d * 2.5 * k - a.y) / (py - a.y);
				c = { x0: a.x, y0: a.y, xu: px, yu: py, px, py, f: Math.abs(py) < 4 * k || !(lo < 0.94) ? 0 : rand(lo, 0.94) };
				c.T = rand(1.35, 1.8) * Math.hypot(px - a.x, py - a.y) / (15.2 * pace());
			}
			const pw = c.power || 1;   // the fallback straight to b is a medium one
			// The arc's top before power: 1.4 to 3.4 m (UV, 3 Dec: "allow ball to go to
			// higher max height"; it was 2.4), a soft lob up to about 5.7 m
			shot = Object.assign(c, { t: 0, H1: rand(1.4, 3.4) / pw, H2: rand(0.8, 1.3) / pw, Hv: rand(0.3, 0.9) / pw });
			b.gx = c.px; b.gy = c.py;
			// His partner covers the other side, as deep as he is
			const mate = them.find((p) => p !== b);
			mate.gx = mate.lane * rand(0.3, 0.65) * A;
			mate.gy = b.d * (Math.abs(c.py) < 5 * k ? rand(2.5, 4) * k : L - rand(1.5, 3.5));
			// a gets ready again on his side: usually near the back, now and then up at the net
			a.gx = a.lane * rand(0.15, 0.6) * A;
			a.gy = a.d * (Math.random() < 0.3 ? rand(2.5, 4) * k : L - rand(1.2, 3.5));
			by = b;
		}
		return {
			// A longer or wider court: everything on it moves out in step
			stretch(e, f) {
				const nl = COURT_L + e / 2, nw = COURT_W + f / 2, by = nl / L, bx = nw / (A + 0.4);
				players.forEach((p) => { p.y *= by; p.gy *= by; p.x *= bx; p.gx *= bx; });
				ball.y *= by; ball.x *= bx;
				if (shot) { shot.y0 *= by; shot.yu *= by; shot.py *= by; shot.x0 *= bx; shot.xu *= bx; shot.px *= bx; }
				length(nl); width(nw);
			},
			step(dt) {
				if (!shot) hit();
				shot.t += dt;
				const u = shot.T > 0 ? Math.min(1, shot.t / shot.T) : 1;   // a shot of no length is there at once
				const s = u >= 1 ? 1 : along(u);
				ball.x = fold(A, shot.x0 + (shot.xu - shot.x0) * s);
				ball.y = fold(B, shot.y0 + (shot.yu - shot.y0) * s);
				if (!shot.f) ball.h = 0.9 * (1 - s) + s + 4 * shot.Hv * s * (1 - s);   // a volley, in the air all the way
				else if (s < shot.f) { const u = s / shot.f; ball.h = 0.9 * (1 - u) + 4 * shot.H1 * u * (1 - u); }
				else { const u = (s - shot.f) / (1 - shot.f); ball.h = shot.H2 * Math.sin(Math.PI * u * 0.75); }
				players.forEach((p) => {
					const dx = p.gx - p.x, dy = p.gy - p.y, dist = Math.hypot(dx, dy), m = V * pace() * dt;
					if (dist <= m) { p.x = p.gx; p.y = p.gy; } else { p.x += dx / dist * m; p.y += dy / dist * m; }
				});
				if (s >= 1) shot = null;
			},
			draw() {
				players.forEach((p) => put(p.el, p.x, p.y));
				put(ball.el, ball.x, ball.y);
				// 3px on the ground, growing a little as it rises (0.5px a metre), to about
				// 5.8px at the top of a soft lob (UV, 3 Dec: it grew to about 5.5px, "a bit extreme ...
				// almost looks like it's flying higher than it is"); left at 3px when every
				// other dot grew 1.5x ("leave the paddle ball only the same size as before")
				ball.el.style.strokeWidth = n(3 + 0.5 * Math.max(0, ball.h)) + 'px';
			},
			// The players' shadows from their feet, as tall as a player; the ball's
			// (UV, 3 Dec: it "will cast shadow differently") is apart from it, as big
			// as the ball on the ground, further off the higher it is, and meets it
			// where it bounces (Shadows, below)
			casts: () => players.map((p) => ({ x: p.x, y: p.y, from: 0, to: PLAYER_M * CAST.metre, w: BALL_PX }))
				.concat([{ x: ball.x, y: ball.y, from: Math.max(0, ball.h) * CAST.metre, to: Math.max(0, ball.h) * CAST.metre, w: 3 }]),
		};
	}

	function racingScene(svgEl) {
		const W = OVAL_W;
		// The bends' radius, half a straight, longer when stretched, and half the straight across each
		// end, there when it is wider (racing()); a longer lap takes longer (LAP0)
		let R = OVAL_R, L = OVAL_L, a = 0;
		// A point a fraction p of a lap round a lane, o in from the outer edge (less than 0), from the start line
		// on the left straight, anticlockwise: down the left, round the bottom, up the
		// right, round the top. The lap is measured on the middle lane and laid across
		// the others (the same distance on a straight, the same angle on a bend), so
		// dots with the same p sit level across the track
		let r0 = R - W / 2, q = Math.PI * r0 / 2;   // a quarter bend
		function at(o, p) {
			const r = R + o;
			let s = (((p % 1) + 1) % 1) * (4 * L + 4 * q + 4 * a);
			if (s < L) return [-a - r, s];
			s -= L;
			if (s < q) { const th = Math.PI - s / r0; return [-a + r * Math.cos(th), L + r * Math.sin(th)]; }
			s -= q;
			if (s < 2 * a) return [-a + s, L + r];
			s -= 2 * a;
			if (s < q) { const th = Math.PI / 2 - s / r0; return [a + r * Math.cos(th), L + r * Math.sin(th)]; }
			s -= q;
			if (s < 2 * L) return [a + r, L - s];
			s -= 2 * L;
			if (s < q) { const th = -s / r0; return [a + r * Math.cos(th), -L + r * Math.sin(th)]; }
			s -= q;
			if (s < 2 * a) return [a - s, -L - r];
			s -= 2 * a;
			if (s < q) { const th = -Math.PI / 2 - s / r0; return [-a + r * Math.cos(th), -L + r * Math.sin(th)]; }
			s -= q;
			return [-a - r, -L + s];
		}
		const lap = () => 4 * L + 4 * q + 4 * a;   // a lap of the middle lane, in the track's units
		// The icon's lap. A longer one (a banner, stretched) takes longer, by the square
		// root of how much longer it is (UV, 11 Dec: "racing needs to be a bit slower
		// when expanded"; it took as long, so the dots raced round it far quicker)
		const LAP0 = lap();
		// Three dots as the other moving icons, green, grey and cream, on the racing
		// line (the middle of the track), each at its own pace, so they string out
		// round the track (UV, 11 Dec: "the races should be allowed to stretch out
		// over the track"; in single file, held together, from 3 Dec). Each wants its
		// own speed, round a lap in about 4.5 s, drifting on two waves of its own, a
		// slow one (±15%) and a quicker one (±8%). Two within NEAR of each other both
		// race HARD (UV: "Only when dots are near each other, they race a bit
		// harder"). One that is quicker and close behind another pulls out to the
		// outside lane to pass, and comes back in once clear; stuck behind with the
		// outside lane taken, it follows at the speed of the dot ahead.
		// Now and then (every 8 to 16 s, never while one is in) a dot is called into
		// the pits (UV, 11 Dec): at the top of the start straight it curves into the
		// pit lane, slows to the lane's limit, stops at its box for STOP s, and rejoins
		// at the foot, a little quicker for FRESH s after ("a slight boost coming out")
		const LINE = -W / 2, OUT = LINE + 1;   // the racing line and the overtaking lane
		const PIT = -W - PIT_W / 2;   // the pit lane's middle
		const GAP = 1.5;                 // nose to tail in one lane, no closer
		const LOOK = 3;                  // closer than this and quicker, it pulls out
		const SIDE = 2.6;                // how fast it moves across, a second
		const REST = 5;                  // seconds after a pass before it tries another
		const NEAR = 5, HARD = 1.08;     // this close (the track's units), this much quicker
		const LIMIT = 0.45, STOP = 1.2;  // the pit lane's speed, as a share of its own; the stop, in s
		const FRESH = 5, FRESH_UP = 0.1; // out of the pits: this many seconds, up to this much quicker
		const cars = [['si-ball', 17, 5.3], ['si-yellow', 21, 6.1], ['si-cream', 19, 4.7]].map(([cls, p1, p2], i) =>
			({ p: -i * 0.035, r: LINE, to: LINE, v: 0, rest: 0, el: dotEl(svgEl, cls), p1, p2, f1: rand(0, 6.3), f2: rand(0, 6.3), pit: null, called: false, fresh: 0 }));
		let t = 0, nextPit = rand(8, 16);
		const wants = (c) => (1 + 0.15 * Math.sin(2 * Math.PI * t / c.p1 + c.f1) + 0.08 * Math.sin(2 * Math.PI * t / c.p2 + c.f2)) / 4.5;
		const inLane = (c, r) => Math.abs(c.r - r) < 0.9;   // within a dot of that lane
		// How far o is ahead of c round the lap (behind if less than 0), as one may
		// now be a lap or more ahead of another
		const gapTo = (o, c, len) => { let g = (((o.p - c.p) % 1) + 1) % 1; if (g > 0.5) g -= 1; return g * len; };
		// Where a dot is on the start straight, from -L at its top to L at its foot, or null elsewhere
		const onStraight = (c, len) => { const s = (((c.p % 1) + 1) % 1) * len; return s >= len - L ? s - len : s < L ? s : null; };
		const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
		return {
			stretch(e, f, full) { ({ R, L, a } = oval(e, f, full)); r0 = R - W / 2; q = Math.PI * r0 / 2; },
			step(dt) {
				t += dt;
				const len = lap();
				if ((nextPit -= dt) <= 0) {
					nextPit = rand(8, 16);
					const free = cars.filter((c) => !c.pit && c.to === LINE && inLane(c, LINE));
					if (free.length && !cars.some((c) => c.pit || c.called)) free[Math.floor(Math.random() * free.length)].called = true;
				}
				cars.forEach((c) => {
					c.v = wants(c);
					if (!c.pit && cars.some((o) => o !== c && !o.pit && Math.abs(gapTo(o, c, len)) < NEAR)) c.v *= HARD;
					if (c.fresh > 0) { c.v *= 1 + FRESH_UP * c.fresh / FRESH; c.fresh = Math.max(0, c.fresh - dt); }
				});
				// From the front back, so the dot ahead's speed is settled before the one
				// behind is held to it
				[...cars].sort((x, y) => y.p - x.p).forEach((c) => {
					if (c.pit) return;
					// The nearest dot ahead in its lane, and how far (the track's units)
					let ahead = null, d = Infinity;
					cars.forEach((o) => {
						const g = gapTo(o, c, len);
						if (o !== c && inLane(o, c.r) && g > 0 && g < d) { d = g; ahead = o; }
					});
					// The outside lane taken: anyone in it or on the way to it, from just
					// ahead to well behind, as one coming up it may be quicker
					const taken = cars.some((o) => o !== c && (o.to === OUT || inLane(o, OUT)) &&
						gapTo(o, c, len) < GAP && gapTo(o, c, len) > -(LOOK + GAP));
					// Out to pass: clearly quicker, close, a while since its last pass, the
					// outside lane free, and not called in
					c.rest -= dt;
					if (c.to === LINE && ahead && d < LOOK && c.v > ahead.v * 1.1 && c.rest <= 0 && !taken && !c.called) c.to = OUT;
					// Back in once clear of the racing line: well ahead of whoever it passed,
					// and nobody close in front
					else if (c.to === OUT && !cars.some((o) => o !== c && inLane(o, LINE) && gapTo(o, c, len) > -GAP && gapTo(o, c, len) < 2 * GAP)) { c.to = LINE; c.rest = REST; }
					// Close behind in one lane: no quicker than the dot ahead, and dropping
					// back if nearer than the gap
					if (ahead && d < 1.6 * GAP) c.v = Math.min(c.v, ahead.v * (d < GAP ? 0.9 : 1));
				});
				// The pits: in at the top of the start straight when called (on the racing
				// line; else the next lap), across into the lane and back out over PIT_IN
				// at each end, the lane's limit in it, and the stop at its box
				cars.forEach((c) => {
					const y = onStraight(c, len);
					if (c.called && !c.pit && y != null && y < -L + 1.5 && c.to === LINE && inLane(c, LINE)) {
						c.called = false;
						c.pit = { box: rand(-L + PIT_IN + 1, L - PIT_IN - 1), wait: STOP };
					}
					if (!c.pit) return;
					if (y == null) { c.pit = null; c.r = c.to = LINE; c.fresh = FRESH; c.rest = REST; return; }
					const u = Math.min(ease((y + L) / PIT_IN), ease((L - y) / PIT_IN));   // 0 at either end, 1 along the lane
					c.r = c.to = LINE + (PIT - LINE) * u;
					c.v *= 1 + (LIMIT - 1) * u;
					if (c.pit.wait > 0 && y >= c.pit.box) { c.v = 0; c.pit.wait -= dt; }
				});
				const slower = Math.sqrt(LAP0 / len);
				cars.forEach((c) => {
					c.p += c.v * slower * dt;
					if (c.pit) return;
					const m = SIDE * dt;
					c.r = Math.abs(c.to - c.r) <= m ? c.to : c.r + Math.sign(c.to - c.r) * m;
				});
			},
			draw() { cars.forEach((c) => { const pt = at(c.r, c.p); put(c.el, pt[0], pt[1]); }); },
			// Only the dots cast shadows here (UV, 3 Dec), on the track from each foot
			casts: () => cars.map((c) => { const pt = at(c.r, c.p); return { x: pt[0], y: pt[1], from: 0, to: CAST.car, w: BALL_PX }; }),
		};
	}

	// Soccer (UV, 11 Dec), in metres, played at PACE times real speed so the icon
	// is lively (2.5, UV 11 Dec: "1.25x speed it is now"). Two sides (UV, 11 Dec:
	// "one keeper and two players per side. one side in green and the other in
	// yellow"): green attacks the bottom goal and keeps the top, yellow the other
	// way round. The side with the ball attacks. The player on it dribbles toward
	// the goal, cutting across to a new line every second or so, then shoots once
	// within SHOOT of it, at a point between the posts with an aim's error, so some
	// go wide, or now and then from range; else passes to his teammate, into the
	// space he is running into (a through ball, a switch, a cross). The teammate
	// makes runs (UV, 11 Dec: "move around a bit more (switching positions on the
	// field, more extravagent attacking"): a new spot every 1 to 3 s, anywhere
	// across and up to well ahead of the ball, into the box when the ball is near
	// the goal, and sprints there. The other side defends: the one nearer the ball
	// closes it down for a tackle, the other marks the runner, goal-side. A loose
	// ball is chased by the nearest of each side (the one it was passed to, for the
	// side that played it), and whoever takes it has it for his side, which then
	// attacks the other way. A keeper in each goal keeps to his line, following the
	// ball across; the one whose goal is attacked comes out (below).
	function soccerScene(svgEl) {
		let L = SOC_L, W = SOC_W;
		const PACE = 2.5;
		// m/s: the players near a sprinter's top speed (UV, 11 Dec: "Let players run
		// with higher top speed", 9.5, then "that's too fast"), the keepers slower
		const RUN = 8.5, DRIBBLE = 7, KEEP_RUN = 6;
		const DECEL = 4.5;                          // m/s², the ball slowing on the grass
		const CONTROL = 1.2;                        // m: this close, a player takes a ball no quicker than TAKE
		const TAKE = 24;
		const SHOOT = 24;                           // m from the goal: near enough to shoot
		// The keeper's chance (half, then 0.4: UV, 11 Dec, "no goals being scored"),
		// his reach (m), and the quickest loose ball he claims (m/s)
		const SAVE = 0.4, REACH = 1.6, CLAIM = 12;
		const FALL = 0.3, GONE = 0.8;               // s: the ball shrinking away, and the wait before it is back
		// The ball in the air (UV, 11 Dec: "Let the players play a high ball
		// occasionally which will show in the shadow. Maybe allow variation in height
		// on all passes"): gravity, a little slowing in the air, a bounce keeping
		// BOUNCE of its upward pace and 80% of its way, and LOFT of passes lofted
		const G = 9.8, AIR = 0.3, BOUNCE = 0.45, LOFT = 0.25;
		const CHEST = 1.2;                          // m: a ball higher than this is not taken
		const BOX_D = 16.5 * SOC_BOX, BOX_W = 20.16 * SOC_BOX;   // m: the penalty area's depth and half its width
		const RUSH = 8;                             // m/s: a keeper coming out
		// The defending, eased (UV, 11 Dec: "let defending be less effective (no
		// goals being scored)")
		const TACKLE = 0.15, BEATEN = 1.5;          // a tackle's chance, and how long the loser of one stands (s)
		const INTERCEPT = 0.25;                     // the other side's ball reaching a defender, taken
		// Spread out (UV, 11 Dec: "players seem to be moving in pairs a lot, let them
		// spread out a bit (less effective defending)"): a marker a third of the way
		// from his man back to the goal, at least MARK off him, a step behind (SAG of
		// his pace); the one nearer the ball tight on it only within PRESS of the
		// goal, else HOLD off it
		const MARK = 6, SAG = 0.85, PRESS = 30, HOLD = 7;
		const clampIn = (v, m) => Math.max(-m, Math.min(m, v));
		const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
		const nearest = (list, x, y) => list.reduce((a, p) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(a.x - x, a.y - y) ? p : a), list[0]);
		// The sides: green attacking the bottom goal (1), yellow the top (-1)
		const SIDES = [{ att: 1, cls: 'si-ball' }, { att: -1, cls: 'si-yellow' }];
		const sideOf = (end) => (SIDES[0].att === end ? 0 : 1);   // the side attacking an end
		// tx, ty: where he is running to, picked again when runT is up; cut: the line
		// across the field a dribbler is cutting to, picked again when cutT is up;
		// tried: his one tackle on this run with the ball; beatT: standing, beaten;
		// pace: his own top speed, a share of RUN and DRIBBLE (UV, 11 Dec: "some
		// individual variation in speed when they are running"); effort: how hard he
		// makes his run off the ball, picked with it. Each side one quicker and one
		// slower, so neither is the faster side (UV, 11 Dec: "equal chances both ways")
		const paces = () => (Math.random() < 0.5 ? [rand(0.85, 0.97), rand(0.98, 1.1)] : [rand(0.98, 1.1), rand(0.85, 0.97)]);
		const players = [0, 1].flatMap((side) => { const pc = paces(); return [-1, 1].map((k, slot) => ({ side, slot, x: k * 10, y: -SIDES[side].att * 8, tx: k * 10, ty: 0, runT: 0, cut: 0, cutT: 0, tried: false, beatT: 0, pace: pc[slot], effort: 1, moved: -1, el: dotEl(svgEl, SIDES[side].cls) })); });
		const mates = (side) => players.filter((p) => p.side === side);
		// s: his goal's end, -1 the top, 1 the bottom
		const keepers = [0, 1].map((side) => ({ side, s: -SIDES[side].att, x: 0, y: -SIDES[side].att * (SOC_L - 1.5), el: dotEl(svgEl, SIDES[side].cls) }));
		// tried: the keepers and defenders who have had their one try at the ball
		// since its last kick; held: the keeper holding it, until heldT is up; dead:
		// a restart, the ball for poss's side only until one of them takes it
		// h, vh: its height (m) and upward pace. Cream (UV, 11 Dec: "let the soccer
		// ball be cream")
		const ball = { x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, state: 'play', t: 0, goal: false, tried: [], held: null, heldT: 0, dead: true, next: 0, el: dotEl(svgEl, 'si-cream') };
		// poss: the side with the ball, or the last to play it; dir: the end it attacks
		let poss = 0, dir = 1, owner = null, hold = 0, receiver = null, kicker = null, kickT = 0, t = 0, steps = 0;
		// m: the ball at a player's feet, edge to edge with his dot (UV, 11 Dec: "let
		// the ball sit edge to edge with the player dot rather than the ball on top"),
		// a dot's width in the icon's metres (resize)
		let touch = 1.8;
		// The ball at p's feet, r (touch, unless given) from him toward (x, y), inside
		// the lines
		function atFeet(p, x, y, r = touch) {
			const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1;
			ball.x = clampIn(p.x + dx / d * r, W - 0.1); ball.y = clampIn(p.y + dy / d * r, L - 0.1);
		}
		const setPoss = (side) => { poss = side; dir = SIDES[side].att; };
		// Now and then a burst (UV, 11 Dec: "occasionally, give boosts to players so
		// they can make faster runs"): about once every BURST_EVERY seconds of play, a
		// player BOOST times as quick for 1 to 2 s
		const BOOST = 1.25, BURST_EVERY = 8;
		const SWING = 4;   // rad/s: how quickly the ball at a player's feet comes round to his way of going
		// At his own pace (a keeper as given), and a player once a step: the ball
		// changing sides mid-step could have him move again in his new part
		function moveTo(p, x, y, speed, dt) {
			if (p.moved !== undefined) { if (p.moved === steps) return; p.moved = steps; }
			const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), m = speed * (p.pace || 1) * (p.boostT > 0 ? BOOST : 1) * dt;
			if (d <= m) { p.x = x; p.y = y; } else { p.x += dx / d * m; p.y += dy / d * m; }
			// hx, hy: which way he went, at the step he last moved (wentAt)
			if (d > 1e-6 && m > 0) { p.hx = dx / d; p.hy = dy / d; p.wentAt = steps; }
		}
		// After a goal, back to the kick-off at once, a quick glide rather than a run,
		// so it reads as the reset (UV, 11 Dec: "after a goal, let players return to a
		// kick-off position (quick move rather than player speed to indicate reset)"):
		// RESET of the way left each second of play (8, then UV: "too fast 0.5x
		// current please"), there before the ball is back: after a goal it is gone
		// AFTER_GOAL longer
		const RESET = 4, AFTER_GOAL = 0.8;
		function glide(p, x, y, dt) {
			if (p.moved !== undefined) { if (p.moved === steps) return; p.moved = steps; }
			const k = 1 - Math.exp(-RESET * dt);
			p.x += (x - p.x) * k; p.y += (y - p.y) * k;
		}
		function kick(tx, ty, v, vh) {
			const dx = tx - ball.x, dy = ty - ball.y, d = Math.hypot(dx, dy) || 1;
			ball.vx = dx / d * v; ball.vy = dy / d * v; ball.vh = vh || 0;
			if (owner) ball.last = owner.side;   // last: the side that touched it last
			kicker = owner; kickT = 0.35; owner = null; ball.tried = [];
		}
		// A lofted ball's pace along the ground, so its first bounce is most of the
		// way to where it is aimed
		const loftPace = (d, vh, lo, hi) => Math.max(lo, Math.min(hi, 0.85 * d / (2 * vh / G)));
		// The ball taken: his side has it and attacks; near the goal he shoots first
		// time, else a look up first
		function take(p) {
			owner = p; setPoss(p.side); receiver = null; ball.dead = false; ball.last = p.side;
			// The ball's way round him and how far from him, from where it reached him
			// (one dropping on him from the air may be closer than the edge)
			p.ba = Math.atan2(ball.y - p.y, ball.x - p.x); p.br = Math.hypot(ball.x - p.x, ball.y - p.y);
			const close = Math.hypot(p.x, dir * L - p.y) < SHOOT, open = mates(1 - p.side).every((d) => dist(d, p) > 10);
			// Open, he runs with it (UV, 11 Dec: "pass to open player and let them run")
			hold = ball.cross ? rand(0.3, 0.6) : close ? rand(0.15, 0.4) : open ? rand(1.2, 2.4) : rand(0.4, 1.4);
			p.press = false;
			ball.vx = ball.vy = ball.vh = 0; ball.h = 0; p.cutT = 0;
			players.forEach((q) => { q.tried = false; });
		}
		// A new run: anywhere across and from just behind the ball to well ahead of
		// it, into the box when the ball is near the goal, clear of his teammate and
		// of the defenders, into space
		function newRun(p) {
			const other = players.find((o) => o.side === p.side && o !== p), box = dir * ball.y > L - 32 && Math.random() < 0.6;
			for (let i = 0; i < 10; i++) {
				const x = box ? rand(-18, 18) : rand(-W + 4, W - 4);
				const y = box ? dir * (L - rand(6, 16)) : clampIn(ball.y + dir * rand(-4, 30), L - 5);
				if (i === 9 || (Math.hypot(other.tx - x, other.ty - y) > 12 && Math.hypot(other.x - x, other.y - y) > 8 && mates(1 - p.side).every((d) => Math.hypot(d.x - x, d.y - y) > 7))) { p.tx = x; p.ty = y; break; }
			}
			p.runT = rand(1, 3); p.effort = rand(0.8, 1);   // a jog to a sprint
		}
		// A defender goal-side of a man (or a point), MARK off him toward the goal
		// his side keeps (gy)
		function goalSide(p, x, y, gap, speed, dt) {
			const gy = dir * L, bx = 0 - x, by = gy - y, bl = Math.hypot(bx, by) || 1, g = Math.min(gap, bl * 0.5);
			moveTo(p, clampIn(x + bx / bl * g, W), clampIn(y + by / bl * g, L - 0.5), speed, dt);
		}
		// Out over a goal line, not in: off the side attacking that end (a shot
		// missed, a pass too long), a goal kick, the ball set down on the edge of the
		// goal area for the keeper to kick out (UV, 11 Dec: "if shot is missed, then
		// setup a goal kick out to the field"); off the side defending it (the keeper's
		// deflection), a corner (UV, 11 Dec: "spawn on a corner when ball goes out").
		// A goal: the side that let it in kicks off. Out anywhere else: the other
		// side, from the centre spot
		function out() {
			const end = Math.sign(ball.y) || 1, overLine = Math.abs(ball.y) > L && !ball.goal;
			const missed = overLine && ball.last === sideOf(end);
			ball.goalKick = missed ? [Math.sign(ball.x || 1) * rand(1.5, 5), end * (L - 5.5 * SOC_END)] : null;
			ball.corner = overLine && !missed ? [Math.sign(ball.x || 1) * (W - 0.6), end * (L - 0.6)] : null;
			ball.next = ball.goal ? 1 - sideOf(end) : ball.corner ? sideOf(end) : missed ? 1 - sideOf(end) : 1 - poss;
			const at = ball.corner || [0, 0];
			ball.taker = nearest(mates(ball.next), at[0], at[1]);   // chosen once, so the two never swap on the way
			ball.state = 'fall'; ball.t = 0; ball.vx = ball.vy = ball.vh = 0; ball.held = null; owner = null; receiver = null;
		}
		function restart() {
			const c = ball.corner, g = ball.goalKick, at = c || g || [0, 0];
			Object.assign(ball, { x: at[0], y: at[1], h: 0, vx: 0, vy: 0, vh: 0, state: 'play', goal: false, tried: [], held: null, corner: null, goalKick: null, cross: !!c, dead: !g, kickFrom: g });
			owner = null; receiver = null; setPoss(ball.next);
			// A goal kick: the keeper's, up to the ball and then out
			if (g) { ball.held = keepers.find((k) => k.side === ball.next); ball.heldT = rand(0.3, 0.6); }
		}
		return {
			resize(ppu) { touch = BALL_PX / ppu; },
			stretch(e, f) {
				const nL = SOC_L + e / 2, nW = SOC_W + f / 2, by = nL / L, bx = nW / W;
				players.concat(keepers, [ball]).forEach((p) => { p.x *= bx; p.y *= by; });
				L = nL; W = nW;
			},
			step(dt) {
				// Quicker as the field grows (UV, 11 Dec: "players speed should be increased
				// as field size increases"; by as much, then by its square root, "too fast":
				// a wide banner's field is 3 to 4 times as long, each metre drawn bigger), by
				// its fourth root, and the whole game with them, so the ball keeps to the
				// players' pace (UV: "ball speed should be proportional to player speed")
				dt *= PACE * Math.pow(Math.max(L / SOC_L, W / SOC_W), 0.25); t += dt; steps++;
				if (ball.state === 'fall' && (ball.t += dt) >= FALL) { ball.state = 'gone'; ball.t = 0; }
				else if (ball.state === 'gone' && (ball.t += dt) >= GONE + (ball.goal ? AFTER_GOAL : 0)) restart();
				players.forEach((p) => {
					p.beatT -= dt;
					if ((p.boostT = (p.boostT || 0) - dt) <= 0 && Math.random() < dt / BURST_EVERY) p.boostT = rand(1, 2);
				});
				// Each keeper on his line, across with the ball; the one whose goal is
				// attacked comes out (UV, 11 Dec: "let the keepers come out of the 11 yard
				// box when defending"): off his line toward the ball, a quarter of the way to
				// it, up to 12 m out; out for a loose ball coming down in his area that he is
				// nearer than the attackers, to claim it; at the feet of one running at him
				// in his area, who has to shoot at once
				keepers.forEach((k) => {
					if (ball.held === k) return;
					if (ball.state !== 'play' && ball.goal) { glide(k, 0, k.s * (L - 1.2), dt); return; }
					if (ball.state !== 'play' || k.s !== dir) { moveTo(k, ball.state === 'play' ? clampIn(ball.x * 0.12, SOC_GOAL - 0.8) : 0, k.s * (L - 1.2), KEEP_RUN, dt); return; }
					// on: a spot kept in front of his line
					const gk = k.s * L, inBox = (x, y) => Math.abs(x) < BOX_W && k.s * y > L - BOX_D, on = (y) => k.s * Math.min(L - 0.5, k.s * y);
					const lead = ball.h > CHEST || ball.vh > 0 ? (ball.vh + Math.sqrt(ball.vh * ball.vh + 2 * G * ball.h)) / G : 0.3;
					const lx = clampIn(ball.x + ball.vx * lead, W), ly = clampIn(ball.y + ball.vy * lead, L);
					const dk = Math.hypot(k.x - lx, k.y - ly);
					if (!owner && !ball.held && !ball.dead && inBox(lx, ly) && mates(poss).every((p) => Math.hypot(p.x - lx, p.y - ly) > dk)) moveTo(k, lx, on(ly), RUSH, dt);
					else if (owner && inBox(ball.x, ball.y)) {
						const bx = ball.x, by = ball.y - gk, bl = Math.hypot(bx, by) || 1;
						moveTo(k, ball.x - bx / bl * 1.5, on(ball.y - by / bl * 1.5), RUSH, dt);
						if (Math.hypot(k.x - ball.x, k.y - ball.y) < 3 && !ball.cross) hold = Math.min(hold, 0);
					} else {
						const bx = ball.x, by = ball.y - gk, bl = Math.hypot(bx, by) || 1, o = Math.max(1.2, Math.min(bl / 4, 12));
						moveTo(k, bx / bl * o, on(gk + by / bl * o), KEEP_RUN, dt);
					}
				});
				if (ball.state !== 'play') {
					// While the ball comes back: for a corner, one of the side taking it to
					// the flag and the other into the box, the defenders in the box; for a
					// kick-off, the side taking it at the spot and the others in their own
					// halves. A new run each once play goes on
					const s = ball.next, ds = SIDES[s].att, c = ball.corner;
					const by = ball.taker, mate = mates(s).find((p) => p !== by);
					// After a goal they glide there; else they run
					const go = (p, x, y) => (ball.goal ? glide(p, x, y, dt) : moveTo(p, x, y, RUN, dt));
					if (ball.goalKick) {
						// A goal kick: the keeper's side out wide in their own half, the other
						// side back off the box
						const e = Math.sign(ball.goalKick[1]);
						mates(s).forEach((p) => go(p, p.slot ? 16 : -16, e * (L - 30)));
						mates(1 - s).forEach((p) => go(p, p.slot ? 9 : -9, e * (L - 42)));
					} else if (c) {
						go(by, c[0], c[1]);
						go(mate, -Math.sign(c[0]) * 6, ds * (L - 12));
						mates(1 - s).forEach((p) => go(p, p.slot ? -Math.sign(c[0]) * 4 : 0, ds * (L - (p.slot ? 9 : 6))));
					} else {
						go(by, 0, -ds * 1.5);
						go(mate, by.slot ? 12 : -12, -ds * 6);
						mates(1 - s).forEach((p) => go(p, p.slot ? 9 : -9, ds * 12));
					}
					players.forEach((p) => { p.runT = 0; p.beatT = 0; });
					return;
				}
				kickT -= dt;
				const gy = dir * L;
				const chasers = [];
				if (ball.held) {
					// In the keeper's hands, then kicked long, upfield into the other half,
					// for his side
					const k = ball.held, from = ball.kickFrom;
					// A goal kick: the ball where it was set down, he up to it from behind;
					// else in his hands, at his feet toward the field
					if (from) { ball.x = from[0]; ball.y = from[1]; ball.h = 0; moveTo(k, from[0], from[1] + k.s * touch, KEEP_RUN, dt); }
					else { atFeet(k, 0, 0); ball.h = 1; }
					ball.vh = 0;
					if ((ball.heldT -= dt) <= 0 && (!from || Math.hypot(k.x - from[0], k.y - from[1] - k.s * touch) < 0.2)) {
						ball.kickFrom = null; ball.h = 0; ball.last = k.side;
						// Kicked long and high
						ball.held = null; setPoss(k.side);
						const tx = rand(-W + 8, W - 8), ty = -k.s * rand(0, 25), d = Math.hypot(tx - ball.x, ty - ball.y) || 1, vh = rand(8, 12), v = loftPace(d, vh, 12, 32);
						ball.vx = (tx - ball.x) / d * v; ball.vy = (ty - ball.y) / d * v; ball.vh = vh;
						ball.tried = [k]; kicker = null; receiver = null;
					}
				} else if (owner) {
					const p = owner;
					const range = Math.hypot(p.x, gy - p.y);
					// His line with the ball: straight at the goal or at an angle across it
					// (UV, 11 Dec: "players should run at angles with ball to attack as well
					// as stright ahead"), up to about 55° either way, picked again every 0.6
					// to 1.4 s; turning in off a touchline; within 30 m, at the goal, give or
					// take 30°. cut: the angle off straight ahead
					if ((p.cutT -= dt) <= 0) {
						const toGoal = Math.atan2(-p.x, dir * (gy - p.y));
						p.cut = range < 30 ? toGoal + rand(-0.5, 0.5) : rand(-0.95, 0.95);
						if (Math.abs(p.x) > W - 10 && Math.sign(p.cut) === Math.sign(p.x)) p.cut = -p.cut * 0.6;
						p.cutT = rand(0.6, 1.4);
					}
					// Space in front (no defender within 10 m ahead of him): he attacks it,
					// and keeps going until one closes or he is in range (UV, 11 Dec: "when
					// player has ball and space is opened in front, they should attack")
					const space = !ball.cross && !p.press && range > SHOOT && mates(1 - p.side).every((d) => dir * (d.y - p.y) < -2 || dist(d, p) > 10);
					const a = space ? p.cut * 0.5 : p.cut;   // in space, more directly
					if (!ball.cross) moveTo(p, clampIn(p.x + Math.sin(a) * 10, W - 4), clampIn(p.y + dir * Math.cos(a) * 10, L - 1), DRIBBLE, dt);   // a corner taker stays on it
					// The ball at his feet the way he is going (UV, 11 Dec: "ball should be
					// attached to direction of movement"); standing (a corner), toward the goal
					// swinging round to it, and out to the edge of his dot, over a moment
					// rather than in a jump
					const want = p.wentAt === steps ? Math.atan2(p.hy, p.hx) : Math.atan2(gy - p.y, -p.x), ease = 1 - Math.exp(-10 * dt);
					if (p.ba === undefined) { p.ba = want; p.br = touch; }
					// no quicker than SWING radians a second of play
					const turn = Math.atan2(Math.sin(want - p.ba), Math.cos(want - p.ba)) * ease;
					p.ba += Math.max(-SWING * dt, Math.min(SWING * dt, turn));
					p.br += (touch - p.br) * ease;
					atFeet(p, p.x + Math.cos(p.ba), p.y + Math.sin(p.ba), p.br);
					ball.h = 0; ball.vh = 0;
					if (space) hold = Math.max(hold, 0.2);
					// Both defenders closing in and his teammate free: the ball to him at once
					// (UV, 11 Dec: "two defenders approaching, pass to open player")
					const mate = players.find((o) => o.side === p.side && o !== p);
					if (!ball.cross && !p.press && mates(1 - p.side).every((d) => dist(d, p) < 9) && mates(1 - p.side).every((d) => dist(d, mate) > 6)) { p.press = true; hold = 0; }
					if ((hold -= dt) <= 0) {
						// Aimed between the posts, off by up to 6 m, so a fair few go wide
						// (UV, 11 Dec: "Let them also miss")
						const aim = (err) => rand(-SOC_GOAL + 0.6, SOC_GOAL - 0.6) + (rand(-1, 1) + rand(-1, 1)) * err;
						if (range < (p.press ? 12 : SHOOT) && !ball.cross) {
							// Hard or now and then placed, softer (UV: "also allow lower power
							// shots"); mostly low, some rising, and some of those over the bar
							kick(aim(3), gy, Math.random() < 0.33 ? rand(16, 22) : rand(26, 34), Math.random() < 0.3 ? rand(4, 10) : rand(0, 1));
						} else if (range < 40 && !ball.cross && !p.press && Math.random() < 0.25) {
							// From range, at random, with a lot of height (UV, 11 Dec: "allow
							// long-range shots as well. At random", "With a lot of height")
							kick(aim(4), gy, rand(24, 34), rand(6, 12));
						} else {
							const q = players.find((o) => o.side === p.side && o !== p);
							// Into his path, where he will be when it gets there: along his run at
							// his speed, for the ball's time on the way (worked out twice, the time
							// from the last guess). Now and then lofted, to land near him; else along
							// the ground, a little off it, arriving at about 10 m/s. A corner is
							// always crossed high
							const lofted = ball.cross || Math.random() < LOFT, vh = ball.cross ? rand(6, 9) : rand(5, 9);
							const rx = q.tx - q.x, ry = q.ty - q.y, rl = Math.hypot(rx, ry) || 1, qv = RUN * q.effort * q.pace;
							let tx = q.x, ty = q.y, d = 0, v = 0;
							for (let i = 0; i < 2; i++) {
								d = Math.hypot(tx - ball.x, ty - ball.y);
								v = lofted ? loftPace(d, vh, 10, 30) : Math.min(30, Math.sqrt(100 + 2 * DECEL * d));
								const time = lofted ? 2 * vh / G : 2 * d / (v + Math.sqrt(Math.max(0, v * v - 2 * DECEL * d)) || 1), m = Math.min(rl, qv * time);
								tx = clampIn(q.x + rx / rl * m, W - 3); ty = clampIn(q.y + ry / rl * m, L - 3);
							}
							d = Math.hypot(tx - ball.x, ty - ball.y);
							if (lofted) kick(tx, ty, loftPace(d, vh, 10, 30), vh);
							else kick(tx, ty, Math.min(30, Math.sqrt(100 + 2 * DECEL * d)), rand(0, 1.5));
							receiver = q;
						}
						ball.cross = false;
					}
				} else {
					// In the air it falls and barely slows; landing, it bounces lower each
					// time, then rolls
					const up = ball.h > 0 || ball.vh > 0, sp = Math.hypot(ball.vx, ball.vy);
					if (sp > 0) { const k = Math.max(0, sp - (up ? AIR : DECEL) * dt) / sp; ball.vx *= k; ball.vy *= k; }
					ball.x += ball.vx * dt; ball.y += ball.vy * dt;
					if (up) {
						ball.vh -= G * dt; ball.h += ball.vh * dt;
						if (ball.h <= 0) {
							ball.h = 0;
							if (ball.vh < -2) { ball.vh = -ball.vh * BOUNCE; ball.vx *= 0.8; ball.vy *= 0.8; } else ball.vh = 0;
						}
					}
					// A keeper: a loose ball in his area within his reach, below the bar and
					// not too quick, claimed. A ball coming at his goal within his reach,
					// saved about half the time (one try each a kick). Saved, half the time
					// he holds it and kicks it out; else it comes off him (UV, 11 Dec: "they
					// should kick it out or the shot shot be deflected off the keeper"):
					// turned about the line from him to the ball, a little off true, losing a
					// third of its pace or more, and never on toward his goal
					keepers.forEach((k) => {
						if (!ball.held && !ball.dead && k.s === dir && !ball.tried.includes(k) && Math.abs(ball.x) < BOX_W && k.s * ball.y > L - BOX_D && ball.h < SOC_BAR && Math.hypot(ball.x - k.x, ball.y - k.y) < REACH && Math.hypot(ball.vx, ball.vy) < CLAIM) {
							ball.tried.push(k); ball.held = k; ball.heldT = rand(0.5, 0.9); ball.vx = ball.vy = ball.vh = 0; receiver = null; return;
						}
						if (ball.held || ball.tried.includes(k) || ball.vy * k.s <= 0 || ball.h > SOC_BAR + 0.4 || Math.hypot(ball.x - k.x, ball.y - k.y) >= REACH) return;
						ball.tried.push(k);
						if (Math.random() >= SAVE) return;
						if (Math.random() < 0.5) { ball.held = k; ball.heldT = rand(0.5, 0.9); ball.vx = ball.vy = 0; receiver = null; return; }
						// Off him any way at all (UV, 11 Dec: "let goalkeeper deflect in any
						// direction"), sideways, back out or wide for a corner, only never on into
						// his own net; a third to a half of its pace gone, popping up
						const sp = Math.hypot(ball.vx, ball.vy) * rand(0.5, 0.7);
						let rx = 0, ry = 0;
						for (let i = 0; i < 12; i++) {
							const a = rand(0, 2 * Math.PI);
							rx = Math.cos(a) * sp; ry = Math.sin(a) * sp;
							const into = ry * k.s > 0 && Math.abs(ball.x + rx / ry * (k.s * L - ball.y)) < SOC_GOAL + 0.5;
							if (!into) break;
							ry = -ry;
						}
						ball.vx = rx; ball.vy = ry; ball.vh = rand(1, 4); receiver = null; ball.last = k.side;
					});
					// Over a goal line between the posts and under the bar: a goal, on into
					// the net; else over a line: out. Either way it shrinks away and comes back
					if (!ball.goal && Math.abs(ball.y) > L && Math.abs(ball.x) < SOC_GOAL && ball.h < SOC_BAR) ball.goal = true;
					if (ball.goal) {
						ball.x = clampIn(ball.x, SOC_GOAL - 0.4);
						ball.h = Math.min(ball.h, SOC_BAR - 0.2);
						if (Math.abs(ball.y) > L + SOC_DEPTH - 0.4 || Math.hypot(ball.vx, ball.vy) < 0.5) { ball.y = clampIn(ball.y, L + SOC_DEPTH - 0.4); out(); }
					} else if (Math.abs(ball.y) > L || Math.abs(ball.x) > W) out();
					else if (!ball.held) {
						// Each side's nearest after it (the one it was passed to, for the side
						// that played it; at a restart, only the side taking it), to where a
						// high ball comes down, else a little ahead of it. A ball slow enough
						// is taken; a quicker one passing a defender, half the time
						const lead = ball.h > CHEST || ball.vh > 0 ? (ball.vh + Math.sqrt(ball.vh * ball.vh + 2 * G * ball.h)) / G : Math.min(0.6, Math.hypot(ball.vx, ball.vy) / 20);
						const lx = clampIn(ball.x + ball.vx * lead, W), ly = clampIn(ball.y + ball.vy * lead, L);
						for (const side of [poss, 1 - poss]) {
							if (ball.dead && side !== poss) continue;
							const free = mates(side).filter((p) => !(p === kicker && kickT > 0) && p.beatT <= 0);
							if (!free.length) continue;
							const c = side === poss && receiver && free.includes(receiver) ? receiver : nearest(free, ball.x, ball.y);
							chasers.push(c);
							moveTo(c, lx, ly, RUN, dt);
							// Reached at the edge of his dot, not on top of it (UV, 11 Dec: "player
							// should recieve ball at edge of dot rather than recieving on top of dot
							// and then jumping to edge")
							if (owner || dist(c, ball) >= Math.max(CONTROL, touch * 1.15) || ball.h >= CHEST) continue;
							if (side === poss) { if (Math.hypot(ball.vx, ball.vy) < TAKE) take(c); }
							else if (Math.hypot(ball.vx, ball.vy) < 4) take(c);   // a dead ball, his
							else if (!ball.tried.includes(c)) { ball.tried.push(c); if (Math.random() < INTERCEPT) take(c); }
						}
					}
				}
				// The side without the ball: the one nearer it closes down the one with it,
				// goal-side, for one tackle (won, the ball is his side's; lost, he stands a
				// moment); at a corner he waits in the box. The other marks the runner,
				// goal-side
				if (ball.state === 'play' && !ball.held) {
					const defs = mates(1 - poss).filter((p) => !chasers.includes(p) && p.beatT <= 0);
					const press = owner && !ball.cross ? nearest(defs, ball.x, ball.y) : null;
					defs.forEach((p) => {
						if (p === press) {
							goalSide(p, ball.x, ball.y, Math.hypot(ball.x, dir * L - ball.y) < PRESS ? 0.8 : HOLD, RUN, dt);
							if (!p.tried && dist(p, ball) < 1.3) {
								p.tried = true;
								if (Math.random() < TACKLE) { const was = owner; take(p); was.beatT = BEATEN; } else p.beatT = BEATEN;
							}
						} else {
							const man = nearest(mates(poss).filter((q) => q !== owner), p.x, p.y) || owner;
							if (ball.cross && p.slot === 0) moveTo(p, 0, dir * (L - 6), RUN, dt);
							else goalSide(p, man.x, man.y, Math.max(MARK, Math.hypot(man.x, dir * L - man.y) / 3), RUN * SAG, dt);
						}
					});
				}
				// The side with the ball: the one off it on his run, sprinting
				mates(poss).filter((p) => p !== owner && !chasers.includes(p) && p.beatT <= 0).forEach((p) => {
					if ((p.runT -= dt) <= 0) newRun(p);
					moveTo(p, p.tx, p.ty, RUN * p.effort, dt);
				});
			},
			draw() {
				players.concat(keepers).forEach((p) => put(p.el, p.x, p.y));
				ball.el.style.display = ball.state === 'gone' ? 'none' : '';
				// Shrinking away; else a little bigger the higher it is
				ball.el.style.strokeWidth = ball.state === 'fall' ? n(BALL_PX * (1 - Math.min(1, ball.t / FALL))) + 'px' : ball.h > 0.05 ? n(BALL_PX + 0.35 * ball.h) + 'px' : '';
				put(ball.el, ball.x, ball.y);
			},
			// The players and keepers from their feet, as tall as a player; the ball on the grass
			casts: () => players.concat(keepers).map((p) => ({ x: p.x, y: p.y, from: 0, to: PLAYER_M * CAST.metre, w: BALL_PX }))
				// The ball's apart from it the higher it is, as padel's
				.concat([{ x: ball.x, y: ball.y, from: ball.h * CAST.metre, to: ball.h * CAST.metre + CAST.ball, w: BALL_PX, on: ball.state === 'play' }]),
		};
	}

	const SCENES = {
		cue_sports: poolScene,
		snooker: (el) => cueScene(el, true),
		padel: padelScene,
		soccer: soccerScene,
		racing: racingScene,
	};
	const AREA = 'Sport icons';
	const live = new Set(), sceneOf = new WeakMap();
	const SLEEP = 120000;
	let raf = 0, last = 0, touched = performance.now(), seenBy = null, sizedBy = null;
	const awake = () => typeof TDCPrefs === 'undefined' || TDCPrefs.awake;
	const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
	const lessMotion = () => typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : !!(reduceQuery && reduceQuery.matches);
	// awake (play's option): a scene on a screen nobody touches, a TV's, keeps the loop going
	const wanted = () => awake() && !lessMotion() && [...live].some((s) => s.seen) &&
		(performance.now() - touched < SLEEP || [...live].some((s) => s.seen && s.awake));
	function run() {
		if (raf || !wanted()) return;
		last = performance.now();
		raf = requestAnimationFrame(frame);
	}
	function frame(now) {
		raf = 0;
		if (!wanted()) return;
		// Never below 0: a frame's time is when the frame began, so the first frame
		// after run() (called from a tap, say) can be stamped before it, and a padel
		// player standing on its spot then moved by 0 / 0 and was lost for good
		const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
		last = now;
		live.forEach((s) => {
			if (!s.seen) return;
			try { s.step(dt); s.draw(); } catch (e) { live.delete(s); TDC.error(AREA, 'a moving sport icon stopped.', e, s.statusEl); }
		});
		raf = requestAnimationFrame(frame);
	}
	['pointerdown', 'keydown', 'scroll', 'wheel'].forEach((ev) =>
		window.addEventListener(ev, () => { touched = performance.now(); run(); }, { passive: true }));
	if (typeof TDCPrefs !== 'undefined') TDCPrefs.onAwake((on) => { if (on) run(); });
	// Less motion: each icon still, its dots hidden; off again, moving from where it was
	function motionChanged() {
		const still = lessMotion();
		live.forEach((s) => setStill(s.svg, still));
		if (!still) run();
	}
	if (typeof MutationObserver !== 'undefined' && typeof document.documentElement !== 'undefined') {
		new MutationObserver(motionChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
	}
	if (reduceQuery && reduceQuery.addEventListener) reduceQuery.addEventListener('change', motionChanged);
	// The icon's pixels to one of its own units (ppu): for a scene whose dots must
	// touch, and for its shadows, which are measured in pixels
	function scale(s) {
		if (!s) return;
		const vb = s.svg.viewBox.baseVal, box = s.svg.getBoundingClientRect();
		// No size either way (hidden, or a window with none): the scale it had stands
		if (!(vb.width > 0) || !(vb.height > 0) || !(box.width > 0) || !(box.height > 0)) return;
		s.ppu = Math.min(box.width / vb.width, box.height / vb.height);
		if (s.resize) s.resize(s.ppu);
		if (s.shade) cast(s);
	}

	/* ---------- Shadows (UV's test, 3 Dec) ----------
	   Hard shadows, cast away from the page's light (page-light.js moves it round
	   the screen; its shadow, --nm-x and --nm-y, is 10 to 20px), by what stands up
	   only, each as long as it is high (UV: "only cast shadows based on actual
	   height"): a share of the page's shadow for each (CAST). Lines on the ground
	   cast nothing.
	   - A table: the cushions, onto the cloth only, and each ball on the cloth.
	     A cushion's nose stands a little higher than a ball's middle (36 and 28.5
	     mm), so its shadow is a little longer
	   - Padel: the walls by their heights, inside the court and out: the glass
	     has the cage above it (UV, 3 Dec), so the back wall and each side's first
	     2 m panel stand 4 m (3 m of glass, 1 m of cage), the lower 2 m step 3 m
	     (2 m and 1 m), and the cage between 3 m, with a 2 m doorway in each side
	     at the net, the cage over it casting from 2 m up where its shadow falls
	     into the court, solid where it falls outside (UV, 11 Dec). The net,
	     0.9 m (UV), its shadow edged so it shows end-on (si-cast-net); walls,
	     cage and net all cast twice as far (COURT_TALL, UV, 11 Dec). The
	     players, 1.8 m, from their feet; the ball apart from itself, further off
	     the higher it is (UV: "move away from the ball as the ball rises")
	   - Soccer: the goals, each shaped as a goal, the crossbar's height at the
	     goal line sloping to the net's lower frame at the back (UV, 11 Dec:
	     "shadows for goals", "the slanted goal shape", "4 sided"); the players and keepers as padel's, the ball as a
	     table's
	   - Racing: both edges of the track, each a fence (UV, 11 Dec: "like the
	     nascar fence"), but for the inner edge beside the pit lane, painted there;
	     the pit wall, as tall as the inner wall along a straight; and the dots. Like padel's walls, taller at the ends
	     ("some variation around the two side ends"): the outer fence the back
	     glass's height round each bend and for FENCE.run into each straight, the
	     cage's along the straights; the inner wall half as tall, stepping the same
	     way
	   No shadow goes past the icon's edge: it may run into the margin round the
	   drawing and stops there (UV, 3 Dec), a table's at the cloth's edge; the
	   track's, the field's and the court's are not stopped at all (UV, 11 Dec),
	   the track's outer fence's and the court's walls' falling outside them.
	   One flat colour for every shadow (sport-icons.css, .si-shade), so where two
	   meet they do not darken. Drawn again when the light moves, and each dot's
	   with the dot. */
	const CAST = { cushion: 0.2, pocket: 0.2, ball: 0.16, metre: 0.13, car: 0.14 };   // pocket: its rim over the hole's floor
	// How low the light is: every shadow this much longer (UV, 3 Dec: "cast a bit
	// further, like the light source is a bit lower", then "a bit further than now")
	const LOW = 2;
	// Padel, in metres: the glass, its lower step, the cage above the glass, the
	// cage alone, the net, a player
	const GLASS_M = 3, STEP_M = 2, OVER_M = 1, CAGE_M = 3, NET_M = 0.9, PLAYER_M = 1.8;
	// The doorway in each side's cage, at the net: its width and its height (m)
	const DOOR_W = 2, DOOR_M = 2;
	// The court's walls, cage and net cast as if twice their height (UV, 11 Dec:
	// "double the height on the paddle court shadows so they cast further"); the
	// players and ball as they are, and racing's fences, though set from these
	// heights, unchanged
	const COURT_TALL = 2;
	// A corner flag (soccer): its pole's height, and its flag's height and length (m)
	const FLAG_M = 3.5, FLAG_H = 1.1, FLAG_W = 1.6;
	// Racing's fences, as shares of the page's shadow (the outer as tall as padel's
	// back glass at the ends and its cage along the straights; the inner half
	// that), and run, how far the ends' height goes on into each straight (the
	// track's units, a padel side's 2 m panel)
	const FENCE = { outEnd: (GLASS_M + OVER_M) * CAST.metre, outSide: CAGE_M * CAST.metre, inEnd: (GLASS_M + OVER_M) * CAST.metre / 2, inSide: CAGE_M * CAST.metre / 2, run: 2 };
	let light = [0, 10], lightBy = null, uid = 0;
	function readLight() {
		const cs = getComputedStyle(document.documentElement);
		const x = parseFloat(cs.getPropertyValue('--nm-x')), y = parseFloat(cs.getPropertyValue('--nm-y'));
		const was = light;
		light = [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 10];
		return was[0] !== light[0] || was[1] !== light[1];
	}
	// page-light.js writes the shadow on <html> (only when it has changed)
	function watchLight() {
		if (lightBy || typeof MutationObserver === 'undefined') return;
		readLight();
		lightBy = new MutationObserver(() => {
			if (!readLight()) return;
			live.forEach((s) => {
				if (!s.shade) return;
				try { cast(s); s.draw(); } catch (e) { live.delete(s); TDC.error(AREA, 'a sport icon\'s shadow could not be drawn.', e, s.statusEl); }
			});
		});
		lightBy.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
	}
	// The outline round a set of points (a convex hull, Andrew's monotone chain)
	function hull(pts) {
		const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
		const half = (list) => {
			const h = [];
			list.forEach((q) => { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); });
			h.pop();
			return h;
		};
		return half(p).concat(half(p.slice().reverse()));
	}
	const area = (pts) => pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
	// What stands still and casts, stretched by e and f, its shadow o (the icon's
	// units) for each share of the page's: { d, rule, clip, net }, or null. edge:
	// half the net shadow's edging (sport-icons.css, 4px), in the icon's units
	// Each pocket's shadow, in its hole only (UV, 3 Dec: "let the pockets cast
	// shadows into the holes only"): the hole less the hole moved along the shadow
	// by the rim's height (CAST.pocket), a crescent on the side toward the light.
	// Two circles of radius r, centres d apart: the hole's arc beyond the moved one
	// (from a + al round to a - al, al where they cross), then the moved one's arc
	// back inside the hole
	function holeShadows(e, f, o) {
		const dx = o[0] * CAST.pocket, dy = o[1] * CAST.pocket, dist = Math.hypot(dx, dy);
		if (dist < 1e-6) return '';
		const a = Math.atan2(dy, dx);
		return HOLES.map((h) => {
			const r = h.r, cx = h.x + h.sx * f / 2, cy = h.y + h.sy * e / 2, pts = [];
			const at = (x, y, t) => [x + r * Math.cos(t), y + r * Math.sin(t)];
			if (dist >= 2 * r) { for (let k = 0; k < 32; k++) pts.push(at(cx, cy, k * Math.PI / 16)); return pathData({ pts, closed: true }); }
			const al = Math.acos(dist / (2 * r));
			for (let k = 0; k <= 24; k++) pts.push(at(cx, cy, a + al + (2 * Math.PI - 2 * al) * k / 24));
			for (let k = 0; k <= 24; k++) pts.push(at(cx + dx, cy + dy, a + Math.PI + al - 2 * al * k / 24));
			return pathData({ pts, closed: true });
		}).join('');
	}
	function fixedShadow(key, e, f, full, o, edge) {
		const off = (p, h) => [p[0] + o[0] * h, p[1] + o[1] * h];
		if (key === 'cue_sports' || key === 'snooker') {
			// The cloth a cushion shades: the bed, less the bed moved along the shadow
			// by the cushion's height. (A pocket stands lower than a cushion, and is
			// part of the bed as drawn, so the mouths cast nothing.)
			const bed = stretchBed(e, f);
			return {
				d: 'M-1000 -1000H1000V1000H-1000Z' + pathData({ pts: bed.map((p) => off(p, CAST.cushion)), closed: true }),
				rule: 'evenodd',
				clip: pathData({ pts: bed, closed: true }),
				holes: holeShadows(e, f, o),
			};
		}
		if (key === 'padel') {
			// Each wall a line at its height, the cage above the glass counted: the
			// back glass, the side glass's 2 m panel and its lower 2 m step at each
			// end, and the cage between
			const W = COURT_W + f / 2, L = COURT_L + e / 2, G = L - 4, walls = [];
			[-1, 1].forEach((sy) => {
				walls.push([[-W, sy * L], [W, sy * L], GLASS_M + OVER_M]);
				[-1, 1].forEach((sx) => {
					walls.push([[sx * W, sy * L], [sx * W, sy * (L - 2)], GLASS_M + OVER_M]);
					walls.push([[sx * W, sy * (L - 2)], [sx * W, sy * G], STEP_M + OVER_M]);
				});
			});
			// The cage, with one doorway in each side, at the net (UV, 11 Dec: "the
			// space that usually exists for entering and exiting the court", "one
			// opening and its height is inbetween the net and the cage"): DOOR_W wide,
			// whatever the stretch, DOOR_M high, the cage above it casting from that
			// height up, so the light comes through under it, on both sides of the
			// wall (UV, 11 Dec: "opening is on both sides")
			const D = DOOR_W / 2;
			[-1, 1].forEach((sx) => {
				walls.push([[sx * W, -G], [sx * W, -D], CAGE_M], [[sx * W, D], [sx * W, G], CAGE_M]);
				walls.push([[sx * W, -D], [sx * W, D], CAGE_M, DOOR_M]);
			});
			// Each one's shadow, the line moved along the shadow by its foot's height
			// (the ground's, but over a doorway) and by its top's; all drawn the same
			// way round, so where two overlap they fill as one. COURT_TALL: cast further
			const band = ([a, b, m, lo = 0]) => {
				const k = CAST.metre * COURT_TALL;
				const pts = [off(a, lo * k), off(b, lo * k), off(b, m * k), off(a, m * k)];
				return pathData({ pts: area(pts) < 0 ? pts.reverse() : pts, closed: true });
			};
			// The net's stops its edging short of the side walls, so none shows outside.
			// Not stopped at the icon's edge, as the track's and the field's are not
			// (UV, 11 Dec: "fix the clipping": the cage's shadow past a doorway was cut
			// off there, the gap reading as a hole)
			return { d: walls.map(band).join(''), rule: 'nonzero', net: band([[-W + edge, 0], [W - edge, 0], NET_M]), clip: 'M-1000 -1000H1000V1000H-1000Z' };
		}
		if (key === 'soccer') {
			// Each goal as a goal is shaped (UV, 11 Dec: "the slanted goal shape rather
			// than just a box"): the posts and crossbar standing at the goal line, the
			// net sloping from the crossbar down to its frame at the back, SOC_BACK high
			// ("a 4 sided shape, not a triangle"). Its shadow is the outline round its
			// feet and its two top edges moved along the shadow. Not stopped at the
			// icon's edge, as the track's are not (UV, 11 Dec)
			const L = SOC_L + e / 2, G = SOC_GOAL, D = SOC_DEPTH, h = SOC_BAR * CAST.metre, hb = SOC_BACK * CAST.metre;
			const d = [-1, 1].map((s) => {
				const front = [[-G, s * L], [G, s * L]], back = [[-G, s * (L + D)], [G, s * (L + D)]];
				return pathData({ pts: hull(front.concat(back, front.map((p) => off(p, h)), back.map((p) => off(p, hb)))), closed: true });
			}).join('');
			// The corner flags, as shadows only (UV, 11 Dec: "add the corner flags as
			// shadows only"): each pole a strip a little over a pixel wide from its foot
			// along the shadow, FLAG_M high (taller than real, so it reads, as the ends
			// are bigger), and near its top a flag, FLAG_W out across the shadow, to the
			// side away from the field (along the goal line it lay along the pole and
			// was lost). Each turned the same way round, so where pole and flag meet
			// they are one shadow
			const W = SOC_W + f / 2, ol = Math.hypot(o[0], o[1]) || 1, nx = -o[1] / ol * edge * 0.3, ny = o[0] / ol * edge * 0.3;
			const same = (pts) => (pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? pts.reverse() : pts);
			const flags = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => {
				const c = [sx * W, sy * L], top = FLAG_M * CAST.metre, low = (FLAG_M - FLAG_H) * CAST.metre, mid = (FLAG_M - FLAG_H / 2) * CAST.metre;
				const pole = [[c[0] - nx, c[1] - ny], [c[0] + nx, c[1] + ny], off([c[0] + nx, c[1] + ny], top), off([c[0] - nx, c[1] - ny], top)];
				const ax = -o[1] / ol, ay = o[0] / ol, out = ax * c[0] + ay * c[1] > 0 ? 1 : -1;
				const flag = [off(c, top), off(c, low), off([c[0] + out * ax * FLAG_W, c[1] + out * ay * FLAG_W], mid)];
				return pathData({ pts: same(pole), closed: true }) + pathData({ pts: same(flag), closed: true });
			})).join('');
			return { d: d + flags, rule: 'nonzero', clip: 'M-1000 -1000H1000V1000H-1000Z' };
		}
		if (key === 'racing') {
			// Each fence as racing() draws it, piece by piece, each piece at its
			// height (a share of the page's shadow): a straight up the side (x the same
			// at both ends) at the ends' height for FENCE.run from each end and the
			// side's between; the bends, and the piece across an end when stretched
			// wider, at the ends'
			const { R, L, a } = oval(e, f, full), pieces = [];
			const fence = (pts, closed, end, side) => {
				pts.forEach((p, i) => {
					if (!closed && i === pts.length - 1) return;
					const q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
					if (len < 1e-6) return;
					if (Math.abs(q[0] - p[0]) > 1e-6 || len <= 2 * FENCE.run) { pieces.push([p, q, end]); return; }
					const k = FENCE.run / len, at = (u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
					pieces.push([p, at(k), end], [at(k), at(1 - k), side], [at(1 - k), q, end]);
				});
			};
			fence(ovalRing(R, L, a), true, FENCE.outEnd, FENCE.outSide);
			// The inner wall, open beside the pit lane (painted there), and the pit wall
			// at the inner wall's height along a straight
			fence(ovalRing(R - OVAL_W, L, a), false, FENCE.inEnd, FENCE.inSide);
			const pit = pitWall(R, L, a);
			pit.slice(1).forEach((q, i) => pieces.push([pit[i], q, FENCE.inSide]));
			const band = ([p, q, h]) => {
				const pts = [p, q, off(q, h), off(p, h)];
				return pathData({ pts: area(pts) < 0 ? pts.reverse() : pts, closed: true });
			};
			// Not stopped at the icon's edge: the outer fence's shadow falls past it
			// (UV, 11 Dec: "shadows are being clipped for the track where it is cast
			// off the outer edge of the track")
			return { d: pieces.map(band).join(''), rule: 'nonzero', clip: 'M-1000 -1000H1000V1000H-1000Z' };
		}
		return null;
	}
	// The shadow layer, between the ground and what stands up, and clipped: on a
	// table to the cloth, otherwise to the icon's edge, so a shadow can run into
	// the margin round the drawing and no further (UV, 3 Dec); a sport that gives
	// its own clip (fixedShadow) is clipped by that instead
	function shadeFor(s) {
		// Lifted, the still shadows (cushions, walls, net, pockets) go up too, under
		// what stands up but over everything on the ground, a page's content
		// included (UV, 3 Dec: "shadows should be above everything on ground")
		const svgEl = s.svg, key = svgEl.dataset.sport, top = topOf.get(svgEl);
		const body = (top || svgEl).querySelector('.si-body');
		const g = document.createElementNS(NS, 'g');
		g.setAttribute('class', 'si-shade');
		body.insertBefore(g, body.querySelector('.si-raised'));
		const fixed = document.createElementNS(NS, 'path');
		fixed.setAttribute('class', 'si-cast');
		g.appendChild(fixed);
		let net = null, holePath = null;
		if (key === 'cue_sports' || key === 'snooker') {
			holePath = document.createElementNS(NS, 'path');   // the pockets' shadows, in their holes
			holePath.setAttribute('class', 'si-cast');
			g.appendChild(holePath);
		}
		if (key === 'padel') {
			net = document.createElementNS(NS, 'path');
			net.setAttribute('class', 'si-cast si-cast-net');
			g.appendChild(net);
		}
		const defs = document.createElementNS(NS, 'defs'), cp = document.createElementNS(NS, 'clipPath');
		cp.id = 'si-clip-' + (++uid);
		const clip = document.createElementNS(NS, 'path');
		cp.appendChild(clip);
		defs.appendChild(cp);
		svgEl.insertBefore(defs, svgEl.firstChild);
		g.setAttribute('clip-path', 'url(#' + cp.id + ')');
		// Lifted, the moving dots' shadows go higher still, over what stands up and
		// just under the dots (UV, 3 Dec: "the dots animations should always be on
		// top of everything in the banner")
		let dg = g;
		if (top) {
			const upper = top.querySelector('.si-body');
			dg = document.createElementNS(NS, 'g');
			dg.setAttribute('class', 'si-shade');
			dg.setAttribute('clip-path', 'url(#' + cp.id + ')');
			upper.insertBefore(dg, upper.querySelector('.si-raised').nextSibling);
		}
		s.shade = { g, dg, fixed, clip, net, holes: holePath, dots: [], o: [0, 0] };
	}
	// The light's shadow in the icon's own units (turned with it), the still
	// shadows for it, and the clip: the icon's edge (its viewBox) turned back into
	// the drawing's own units, where the shadows are drawn
	function cast(s) {
		const t = (s.turn || 0) * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t), ppu = (s.ppu || 1) / LOW;
		const local = (x, y) => [x * c + y * sn, -x * sn + y * c];
		const o = s.shade.o = local(light[0] / ppu, light[1] / ppu);
		const [e, f, full] = drawnAt.get(s.svg) || [0, 0, false], fx = fixedShadow(s.svg.dataset.sport, e, f, full, o, 2 / (s.ppu || 1));
		const vb = s.svg.viewBox.baseVal, x1 = vb.x + vb.width, y1 = vb.y + vb.height;
		const edge = [[vb.x, vb.y], [x1, vb.y], [x1, y1], [vb.x, y1]].map((p) => local(p[0], p[1]));
		s.shade.clip.setAttribute('d', fx && fx.clip ? fx.clip : pathData({ pts: edge, closed: true }));
		if (!fx) return;
		s.shade.fixed.setAttribute('d', fx.d);
		s.shade.fixed.setAttribute('fill-rule', fx.rule);
		if (s.shade.net) s.shade.net.setAttribute('d', fx.net);
		if (s.shade.holes) s.shade.holes.setAttribute('d', fx.holes || '');
	}
	// Each dot's shadow: from its point moved by its height `from` to by `to`
	// (the same for something in the air), as wide as w px. Hidden under less
	// motion with the dots (si-live)
	function castDots(s) {
		const { dg, dots, o } = s.shade;
		s.casts().forEach((k, i) => {
			let el = dots[i];
			if (!el) {
				el = dots[i] = document.createElementNS(NS, 'path');
				el.setAttribute('class', 'si-cast-dot si-live');
				dg.appendChild(el);
			}
			el.style.display = k.on === false ? 'none' : '';
			if (k.on === false) return;
			el.setAttribute('d', 'M' + n(k.x + o[0] * k.from) + ' ' + n(k.y + o[1] * k.from) + 'L' + n(k.x + o[0] * k.to) + ' ' + n(k.y + o[1] * k.to));
			el.style.strokeWidth = k.w + 'px';
		});
	}

	function play(svgEl, statusEl, opts) {
		// dots: the pool table's balls as plain dots (The moving icons)
		const make = opts && opts.dots && svgEl.dataset.sport === 'cue_sports' ? (el) => cueScene(el, false) : SCENES[svgEl.dataset.sport];
		if (!make) throw new Error('there is no moving icon for "' + svgEl.dataset.sport + '".');
		const s = make(svgEl);
		Object.assign(s, { svg: svgEl, statusEl, seen: true, awake: !!(opts && opts.awake) });
		const was = drawnAt.get(svgEl);   // drawn stretched already: the scene too
		if (was && s.stretch) s.stretch(...was);
		if (opts && opts.shadows) {
			shadeFor(s);
			const draw = s.draw;
			s.draw = () => { draw(); castDots(s); };
			watchLight();
		}
		sceneOf.set(svgEl, s);
		live.add(s);
		if (typeof IntersectionObserver !== 'undefined') {
			seenBy = seenBy || new IntersectionObserver((es) => {
				es.forEach((e) => { const sc = sceneOf.get(e.target); if (sc) sc.seen = e.isIntersecting; });
				run();
			});
			seenBy.observe(svgEl);
		}
		if (typeof ResizeObserver !== 'undefined') {
			sizedBy = sizedBy || new ResizeObserver((es) => es.forEach((e) => scale(sceneOf.get(e.target))));
			sizedBy.observe(svgEl);
		}
		scale(s);
		s.draw();
		setStill(svgEl, lessMotion());
		run();
		return {
			stop() {
				live.delete(s);
				if (seenBy) seenBy.unobserve(svgEl);
				if (sizedBy) sizedBy.unobserve(svgEl);
			},
		};
	}

	/* ---------- Stretched (UV, 3 Dec: an icon becomes a banner) ----------
	   An icon turned on its side and stretched to fill a box, at the scale it has
	   as an icon, so its lines and dots stay the size they were: the long side
	   grows (draw(e) above), and the short side too (f) when the box is taller
	   than the drawing lying down, so a banner can be as tall as what it holds
	   and every icon the same size (UV, 3 Dec); a moving icon's scene stretches
	   with it. Either stretch can be given, so a page can grow it frame by frame
	   (UV, 3 Dec: the resize animated, not jumping at the end); measure() says
	   the box that needs, and how far in the inner space starts. */
	const iconPx = new WeakMap(), drawnAt = new WeakMap(), turnOf = new WeakMap(), laidAs = new WeakMap(), drawnAs = new WeakMap();
	// An icon with no size (hidden, or the window itself with none: a desktop
	// window being restored is 1px wide for a moment) measures 0 and is not
	// kept, so it is measured again once it has one (8 Dec, STATUS TP1: kept,
	// the 0 made every later layout 0 / 0)
	function measure(svgEl, turn, stretch, across) {
		if (!iconPx.has(svgEl)) {
			const high = svgEl.getBoundingClientRect().height;
			if (high > 0) iconPx.set(svgEl, high);
		}
		const px = iconPx.get(svgEl) || 0, z = size(svgEl.dataset.sport), a = (turn || 0) * Math.PI / 180;
		const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)), long = z.h + (stretch || 0), thick = z.w + (across || 0);
		return {
			px,
			thin: px * (z.w + 2 * z.pad) / z.S,
			wide: px * (long * sn + thick * c + 2 * z.pad) / z.S,
			tall: px * (long * c + thick * sn + 2 * z.pad) / z.S,
			pad: px * z.pad / z.S,
			unit: px / z.S,   // one of the drawing's units
			inset: { along: px * z.inL / z.S, across: px * z.inA / z.S, round: px * (SPORTS[svgEl.dataset.sport].round || 0) / z.S },
		};
	}
	function shape(svgEl, box) {
		const key = svgEl.dataset.sport, z = size(key);
		if (!box) {
			// Back to the icon, at the size the stylesheet gives it
			layers(svgEl).forEach((el) => { el.style.width = el.style.height = ''; });
			lay(svgEl, key, z.S, z.S, 0, 0, 0);
			iconPx.delete(svgEl);
			return { stretch: 0, across: 0 };
		}
		// px: drawn larger than the icon, its markings with it (the home page's full screen,
		// 12 Dec: the court and the field); without it, at the icon's own scale. full: the
		// home page's tables and its track filling the screen (SPORTS, full); a table may
		// then be shorter than its drawing, to fit. pad: the margin round it, in px, where
		// it is not to go with the scale
		const ppu = (box.px || measure(svgEl).px) / z.S, turn = box.turn || 0, a = turn * Math.PI / 180;
		// Nothing to lay out into: an icon or a box with no size. The drawing is
		// left as it is and says so (unsized), for its page to lay it out again
		// once there is room; laid out here, its lengths were 0 / 0 and the
		// moving scene never recovered (STATUS TP1, found at 1280px)
		if (!(ppu > 0) || !(box.width > 0) || !(box.height > 0)) {
			const was = drawnAt.get(svgEl) || [0, 0];
			return { stretch: was[0], across: was[1], unsized: true };
		}
		const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
		// The box inside its padding, in the drawing's units
		const pad = box.pad == null ? z.pad : box.pad / ppu, least = box.full ? -Infinity : 0;
		const w = box.width / ppu - 2 * pad, h = box.height / ppu - 2 * pad;
		let f = box.across;
		if (f == null) {
			// Lying or upright, as wide as the box's other side; part-way round, as it is
			const side = c < 1e-6 ? h : sn < 1e-6 ? w : null;
			f = side == null ? 0 : Math.max(least, side - z.w);
		}
		let e = box.stretch;
		if (e == null) {
			// The longest the drawing can be, turned so, and still fit the box
			const long = Math.min(sn > 1e-6 ? (w - (z.w + f) * c) / sn : Infinity, c > 1e-6 ? (h - (z.w + f) * sn) / c : Infinity);
			e = Math.max(least, long - z.h);
		}
		// Whole pixels of the screen: a browser stretches a drawing whose box is not (Sharp lines)
		const [wide, tall] = [box.width, box.height].map((v) => Math.round(v * density()) / density());
		layers(svgEl).forEach((el) => { el.style.width = wide + 'px'; el.style.height = tall + 'px'; });
		lay(svgEl, key, wide / ppu, tall / ppu, turn, e, f, box.full || false, ppu);
		return { stretch: e, across: f, cross: crossAt(f, box.full) };
	}
	// ppu: px to one of the drawing's units, for its lines (Sharp lines); none for the icon
	function lay(svgEl, key, w, h, turn, e, f, full = false, ppu = 0) {
		turnOf.set(svgEl, turn);
		const args = [key, w, h, turn, e, f, full, ppu], as = args.concat(density()).join();
		laidAs.set(svgEl, args);
		layers(svgEl).forEach((el) => {
			el.setAttribute('viewBox', [-w / 2, -h / 2, w, h].map(n).join(' '));
			const body = el.querySelector('.si-body');
			if (turn) body.setAttribute('transform', 'rotate(' + n(turn) + ')'); else body.removeAttribute('transform');
		});
		const was = drawnAt.get(svgEl) || [0, 0, false];
		const other = was[0] !== e || was[1] !== f || was[2] !== full;
		if (other || drawnAs.get(svgEl) !== as) {
			const p = paths(key, e, f, full, snapper(w, h, turn, ppu));
			svgEl.querySelector('.si-floor').innerHTML = p.floor;
			(topOf.get(svgEl) || svgEl).querySelector('.si-raised').innerHTML = p.raised;
			drawnAt.set(svgEl, [e, f, full]);
			drawnAs.set(svgEl, as);
			const s = sceneOf.get(svgEl);
			if (other && s && s.stretch) s.stretch(e, f, full);
		}
		const s = sceneOf.get(svgEl);
		if (s) { s.turn = turn; scale(s); s.draw(); }
	}

	/* ---------- Zones (UV, 3 Dec: a banner's details placed by the markings) ----------
	   zones(svg): where the parts of the drawing are, as it is laid out now, in px
	   from the icon's top-left (its box, unscaled), each { left, top, right,
	   bottom, width, height }: a table's baulk area (from the baulk cushion to the
	   baulk line, between the side cushions) and the bed beyond it (from the baulk
	   line to the top cushion); a padel court's four service boxes (between the
	   net, the centre line and a service line, out to a side wall), in reading
	   order: top-left, top-right, bottom-left, bottom-right. Worked out from the
	   same lengths as the drawing, so they follow it when it is stretched. null
	   for a sport with none (racing). */
	function zones(svgEl) {
		const key = svgEl.dataset.sport, [e, f] = drawnAt.get(svgEl) || [0, 0];
		const vb = svgEl.viewBox.baseVal, px = parseFloat(svgEl.style.width) || svgEl.getBoundingClientRect().width;
		const ppu = px / (vb.width || 1), t = (turnOf.get(svgEl) || 0) * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t);
		const at = ([x, y]) => [(x * c - y * sn - vb.x) * ppu, (x * sn + y * c - vb.y) * ppu];
		const rect = (x0, y0, x1, y1) => {
			const a = at([x0, y0]), b = at([x1, y1]);
			const r = { left: Math.min(a[0], b[0]), top: Math.min(a[1], b[1]), right: Math.max(a[0], b[0]), bottom: Math.max(a[1], b[1]) };
			return Object.assign(r, { width: r.right - r.left, height: r.bottom - r.top });
		};
		if (key === 'cue_sports' || key === 'snooker') {
			const k = 1 + e / 2 / HZ, hx = HX + f / 2, hz = HZ + e / 2, bz = (key === 'snooker' ? SN_BAULK : BAULK_Z) * k;
			return { baulk: rect(-hx, bz, hx, hz), bed: rect(-hx, -hz, hx, bz) };
		}
		if (key === 'padel') {
			const W = COURT_W + f / 2, S = 6.95 * (COURT_L + e / 2) / COURT_L;
			const boxes = [[-W, -S, 0, 0], [0, -S, W, 0], [-W, 0, 0, S], [0, 0, W, S]].map((b) => rect(...b));
			return { boxes: boxes.sort((a, b) => (Math.abs(a.top - b.top) > 1 ? a.top - b.top : a.left - b.left)) };
		}
		return null;
	}
	// The line at the foot of a drawing lying down (UV, 15 Dec: a sport's name on its
	// ground): a table's cushion, the court's wall, the touch line, the track's inner edge
	const FOOT = { cue_sports: HX, snooker: HX, padel: COURT_W, soccer: SOC_W, racing: OVAL_R - OVAL_W };
	const foot = (svgEl) => (FOOT[svgEl.dataset.sport] + (drawnAt.get(svgEl) || [0, 0])[1] / 2) * parseFloat(svgEl.style.width) / svgEl.viewBox.baseVal.width;

	screenChanged();
	window.addEventListener('resize', screenChanged);

	return {
		svg,
		lift,
		zones,
		foot,
		play,
		shape,
		measure,
		recolour: () => { paints++; },
		ball: BALL_PX, pocket: 2 * HOLES[0].r,   // a dot's width in px; a corner pocket's, in the drawing's units
		keys: Object.keys(SPORTS),
		label: (key) => (SPORTS[key] ? SPORTS[key].label : ''),
	};
})();
