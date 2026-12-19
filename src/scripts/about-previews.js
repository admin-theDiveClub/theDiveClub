// About's moving previews (/about/; UV, 16 Dec: "Each card should hold some animation that
// uses site elements in preview style"): what each part of the site does, drawn small in
// the previews' grey outlines (parts.css, .mg-match-preview), a filled shape the one that is on.
//
//   TDCAboutPreviews.make(key)   'profiles', 'competitions', 'management' or 'payments'
//                                → the element, playing while its card is open;
//                                'clubs': the clubs UV owns, standing on the page itself;
//                                'offerings': what the company offers, the same;
//                                'team': a card a person, their picture in the drawing's place
//
// A scene is one card, or several played together, each a drawing with a heading and text on
// its right, each line of the text on a line of its own, and a link under them (CARDS; UV, 17 Dec). Every drawing is 130 wide, the star's width, so all are at
// one scale, and its box is only as tall as what is drawn, so it sits in the middle of its card.
// Each is drawn from the time alone (draw(t), t in seconds round its loop), so a frame
// missed changes nothing. With less motion (prefs.js) it stands still, at its `still`.
// Needs: competition-settings.js and parts/fields.js (Competitions: the formats' names, the
// scorecards).
const TDCAboutPreviews = (() => {
	'use strict';
	const NS = 'http://www.w3.org/2000/svg';
	const add = (to, tag, attrs, text) => {
		const e = document.createElementNS(NS, tag);
		for (const k in attrs) e.setAttribute(k, attrs[k]);
		if (/is-filled|is-player/.test(attrs.class)) e.setAttribute('fill-opacity', 0);   // until it is on
		if (text != null) e.textContent = text;
		to.append(e);
		return e;
	};
	// 0 before a, 1 after b, eased between
	const ramp = (t, a, b) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
	const mix = (a, b, k) => a + (b - a) * k;
	const place = (g, x, y, s) => g.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')' + (s == null ? '' : ' scale(' + s.toFixed(3) + ')'));
	const fill = (e, k) => e.setAttribute('fill-opacity', (0.35 * k).toFixed(3));   // the previews' own fill at its full (.is-fill)
	const fade = (e, k) => e.setAttribute('opacity', k.toFixed(3));
	// A ring as large as the profile's face, its middle at (x, 56) → the group an icon of the
	// site's (ring-status.js) is drawn in, in the icons' own 100 box
	const ringed = (to, x = 66) => {
		add(to, 'circle', { cx: x, cy: 56, r: 30 });
		return add(to, 'g', { transform: 'translate(' + (x - 45) + ' 11) scale(0.9)' });
	};
	const strokes = (to, key, from, upTo) => TDCRing.ICONS[key].strokes.slice(from, upTo).forEach((d) => add(to, 'path', { d }));
	const icon = (to, key) => strokes(ringed(to), key);   // one, still
	// One of those icons small, placed by its middle (place)
	const small = (to, key, s) => {
		const g = add(to, 'g', {});
		strokes(add(g, 'g', { transform: 'scale(' + s + ') translate(-50 -50)' }), key);
		return g;
	};
	// A finger: a ring that closes a little as it presses
	const finger = (to) => add(to, 'circle', { r: 6, class: 'is-finger' });
	// Where the finger is at t, along taps [{ x, y, at, hold, to }]: it comes to each by `at`,
	// presses, and lifts after `hold`, dragging on to `to` if it has one
	const walk = (hand, taps, t, from) => {
		let [x, y] = from, press = 0;
		taps.forEach((p) => {
			const k = ramp(t, p.at - 0.5, p.at - 0.1), hold = p.hold || 0.15;
			if (k) { x = mix(x, p.x, k); y = mix(y, p.y, k); }
			if (p.to) { const d = ramp(t, p.at + 0.1, p.at + hold); x = mix(x, p.to[0], d); y = mix(y, p.to[1], d); }
			press = Math.max(press, ramp(t, p.at - 0.1, p.at) * (1 - ramp(t, p.at + hold, p.at + hold + 0.15)));
		});
		place(hand, x, y, 1 - 0.25 * press);
	};
	// A switch, as the site's: a rounded rectangle its fill fills, its handle plain, going across
	// as it is turned on → set(k), 0 off to 1 on
	const toggle = (to, x, y) => {
		const W = 20, H = 10, K = 8;
		const track = add(to, 'rect', { x, y: y - H / 2, width: W, height: H, rx: 2.5, class: 'is-filled' });
		const knob = add(to, 'rect', { y: y - K / 2, width: K, height: K, rx: 1.5, class: 'is-paper' });
		return (k) => { fill(track, k); knob.setAttribute('x', (x + 1 + (W - K - 2) * k).toFixed(2)); };
	};
	// Several cards played together, each round its own loop; with no time each stands at its still
	const together = (cards) => ({ time: Infinity, still: null, draw(t) { cards.forEach((c) => c.draw(t == null ? c.still : t % c.time)); } });

	// ─── Notifications: the bell rings, swinging, its clapper behind it; the menu's pip comes on
	// its ring, an email lands beside it and a push drops onto a phone; then they are read ───
	function bell(svg) {
		const g = ringed(svg), body = add(g, 'g', {}), clapper = add(g, 'g', {});
		strokes(body, 'bell', 0, 3);
		strokes(clapper, 'bell', 3);
		const pip = add(svg, 'circle', { cx: (66 + 30 * Math.SQRT1_2).toFixed(2), cy: (56 - 30 * Math.SQRT1_2).toFixed(2), class: 'is-filled' });
		const mail = small(svg, 'mail', 0.45);
		add(svg, 'rect', { x: 105, y: 41, width: 18, height: 30, rx: 3 });
		const banner = add(svg, 'rect', { x: 107.5, width: 13, height: 6, rx: 1.5, class: 'is-filled' });
		fill(banner, 1);
		const RING = 0.5, swing = (u) => (u < 0 ? 0 : 22 * Math.exp(-2.4 * u) * Math.sin(4 * Math.PI * u));
		return { time: 5, still: 2.8, draw(t) {
			body.setAttribute('transform', 'rotate(' + swing(t - RING).toFixed(2) + ' 50 31)');
			clapper.setAttribute('transform', 'rotate(' + (1.4 * swing(t - RING - 0.08)).toFixed(2) + ' 50 31)');
			const read = 1 - ramp(t, 3.9, 4.4), p = ramp(t, RING + 0.1, RING + 0.4), m = ramp(t, RING + 0.3, RING + 0.7), b = ramp(t, RING + 0.6, RING + 1);
			pip.setAttribute('r', (3.5 * (1 + 0.4 * Math.sin(Math.PI * p))).toFixed(2));
			fill(pip, 2 * p);
			fade(pip, p * read);
			place(mail, 18, 52 + 4 * m);
			fade(mail, m * read);
			banner.setAttribute('y', mix(36, 44, b).toFixed(2));
			fade(banner, b * read);
		} };
	}

	// ─── Players: a match comes in as a shape growing from the star's middle, and the star moves
	// part of the way to it (UV, 17 Dec); a square of the bar fills for each match ───
	function profiles(svg, told) {
		return together([star(svg), bell(told)]);
	}
	function star(svg) {
		const CX = 150, CY = 80, R = 64, MATCHES = 12, PULL = 0.35, squares = [];
		const GROW = 0.7, HOLD = 0.2, REACT = 0.6, FADE = 0.5, EACH = GROW + HOLD + REACT + FADE + 0.2;
		const WIDE = 2 * R * Math.cos(Math.PI / 10), SQ = 7.4;   // the bar is as wide as the star
		const angle = (i) => -Math.PI / 2 + i * 2 * Math.PI / 5;
		const at = (a, r) => [CX + Math.cos(a) * r * R, CY + Math.sin(a) * r * R];
		const ring = (rs) => rs.map((r, i) => at(angle(i), r).map((v) => v.toFixed(2)).join(',')).join(' ');
		add(svg, 'polygon', { points: ring([1, 1, 1, 1, 1]), class: 'is-faint' });
		for (let i = 0; i < 5; i++) { const [x, y] = at(angle(i), 1); add(svg, 'path', { d: 'M' + CX + ' ' + CY + 'L' + x.toFixed(2) + ' ' + y.toFixed(2), class: 'is-faint' }); }
		add(svg, 'polygon', { points: ring([0.5, 0.5, 0.5, 0.5, 0.5]) });   // the standard
		const star = add(svg, 'polygon', { class: 'is-filled' });
		fill(star, 1);
		const outline = add(svg, 'polygon', {});
		// The player, at the star's middle: the profile's face, small
		const face = add(svg, 'g', { transform: 'translate(' + (CX - 66 * 0.4) + ' ' + (CY - 56 * 0.4) + ') scale(0.4)' });
		add(face, 'circle', { cx: 66, cy: 56, r: 30, class: 'is-paper' });
		add(face, 'path', { d: 'M66 40A9 9 0 1 1 66 58A9 9 0 1 1 66 40M47 77C47 66 56 63 66 63C76 63 85 66 85 77' });
		// The matches: the same twelve each time round (a seeded random, so a frame is drawn from the time alone)
		let seed = 7;
		const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
		// Some good, some bad (UV, 17 Dec): each match is near its level on every spoke, give or take
		const LEVEL = [0.82, 0.3, 0.6, 0.85, 0.25, 0.78, 0.35, 0.88, 0.55, 0.28, 0.8, 0.9];
		const games = LEVEL.map((l) => Array.from({ length: 5 }, () => Math.max(0.15, Math.min(0.97, l + 0.3 * (rand() - 0.5)))));
		// The star never goes back (UV, 17 Dec: "there is never a reason to reset the player filled
		// star"): it starts where twelve matches leave it, so each time round ends where it began
		const after = (from) => games.reduce((st, g) => st.map((v, n) => mix(v, g[n], PULL)), from);
		const stars = [after([0, 0, 0, 0, 0]).map((v) => v / (1 - Math.pow(1 - PULL, MATCHES)))];
		games.forEach((g, i) => stars.push(stars[i].map((v, n) => mix(v, g[n], PULL))));
		for (let i = 0; i < MATCHES; i++) {
			const g = add(svg, 'g', {});
			add(g, 'rect', { x: -SQ / 2, y: -SQ / 2, width: SQ, height: SQ, rx: 1, class: 'is-faint' });
			const on = add(g, 'rect', { x: -SQ / 2, y: -SQ / 2, width: SQ, height: SQ, rx: 1, class: 'is-filled' });
			fill(on, 1);
			squares.push({ x: CX - WIDE / 2 + SQ / 2 + i * (WIDE - SQ) / (MATCHES - 1), g, on });
		}
		const back = MATCHES * EACH;
		return { time: back + 1, still: 4 * EACH + GROW + HOLD + REACT, draw(t) {
			const gone = ramp(t, back, back + 0.8), n = Math.min(MATCHES - 1, Math.floor(t / EACH)), u = t - n * EACH;
			// The star: each match pulls it part of the way to its shape
			let now = stars[0];
			for (let i = 0; i < MATCHES; i++) { const k = ramp(t, i * EACH + GROW + HOLD, i * EACH + GROW + HOLD + REACT); if (k) now = stars[i].map((v, m) => mix(v, stars[i + 1][m], k)); }
			star.setAttribute('points', ring(now));
			// The match: its shape grows out from the middle
			const grown = ramp(u, 0, GROW);
			outline.setAttribute('points', ring(games[n].map((v) => v * Math.max(grown, 0.001))));
			fade(outline, t < back ? Math.min(1, u / 0.15) * (1 - ramp(u, GROW + HOLD + REACT, GROW + HOLD + REACT + FADE)) : 0);
			// The bar: a square for each match, filling as its shape grows (UV, 17 Dec)
			squares.forEach((sq, i) => {
				const k = ramp(t, i * EACH, i * EACH + GROW);
				place(sq.g, sq.x, 150, 1 + 0.25 * Math.sin(Math.PI * k));
				fade(sq.on, k * (1 - gone));
			});
		} };
	}

	// ─── Competitions (UV, 17 Dec): three cards. Formats: each format the site offers in turn,
	// its players going through. Scorecards: each kind being filled in. Standings: two players'
	// match is played and the table moves ───

	// One after another (UV, 17 Dec: "Show one animation, fade out and show the next"): each
	// item { el, still, draw } played from its start, faded in, and faded out once it reaches its
	// still; a slot of whole seconds each, so the card's loop is too. No time (t null): the first,
	// standing at its still
	function roll(items) {
		const slots = items.map((it) => Math.ceil(it.still + 0.7));
		return { time: slots.reduce((a, b) => a + b, 0), draw(t) {
			let start = 0;
			items.forEach((it, i) => {
				const u = t == null ? (i ? -1 : it.still) : t - start, on = u >= 0 && u < slots[i];
				if (on) it.draw(u);
				it.el.style.opacity = !on ? 0 : t == null ? 1 : (ramp(u, 0, 0.4) * (1 - ramp(u, it.still, it.still + 0.6))).toFixed(3);
				start += slots[i];
			});
		} };
	}

	// A knockout: its boxes, the lines between them, and its players going through: the winner of
	// each match on, a loser out or, with somewhere to go, down to it, the last winner to the
	// trophy. A box is filled while it is being played.
	//   boxes { key: [x, y] }; games [{ box, at, win: the seat that wins, to: [box, seat] or 'cup',
	//   lose: [box, seat], drop: when the loser goes (else at) }]; seeds [[box, seat, from]], from
	//   [x, y, at]: where the player waits, and when they go to their seat; cup [x, y], the
	//   trophy's middle; big, the trophy's size
	function knockout(g, { boxes, games, seeds, cup, bw = 28, bh = 14, seat = [8, 20], r = 4.5, big = 1.15 }) {
		const GO = 0.9, TURN = 3, mid = (b) => boxes[b][1] + bh / 2, seatX = (b, s) => boxes[b][0] + seat[s];
		const rects = {};
		for (const b in boxes) rects[b] = add(g, 'rect', { x: boxes[b][0], y: boxes[b][1], width: bw, height: bh, rx: 2, class: 'is-filled' });
		// The line out of a box's right edge to the next one's left, round two corners, or on to the trophy
		const link = (a, b) => {
			const x = boxes[a][0] + bw, y = mid(a), to = mid(b), m = (x + boxes[b][0]) / 2, s = Math.sign(to - y);
			return 'M' + x + ' ' + y + (s ? 'H' + (m - TURN) + 'Q' + m + ' ' + y + ' ' + m + ' ' + (y + s * TURN) + 'V' + (to - s * TURN) + 'Q' + m + ' ' + to + ' ' + (m + TURN) + ' ' + to : '') + 'H' + boxes[b][0];
		};
		const toCup = (a) => 'M' + (boxes[a][0] + bw) + ' ' + mid(a) + 'H' + (cup[0] - 9);
		games.forEach((m) => add(g, 'path', { d: m.to === 'cup' ? toCup(m.box) : link(m.box, m.to[0]) }));
		const holder = add(g, 'g', {});
		const CUP = 'M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2z';   // the site's trophy (tdc.js, shieldPic), its outline
		const trophy = add(holder, 'path', { d: CUP, class: 'is-filled' });
		// Each player's way through, a leg at a time along a track of its own
		const leg = (p, d, at) => { p.legs.push({ at, path: add(g, 'path', { d, class: 'is-track' }) }); return at + GO; };
		const players = seeds.map(([box, s, from]) => {
			const p = { box, seat: s, x: from ? from[0] : seatX(box, s), y: from ? from[1] : mid(box), legs: [], out: null, home: null, ready: 0.2 };
			if (from) p.ready = leg(p, 'M' + from[0] + ' ' + from[1] + 'L' + seatX(box, s) + ' ' + mid(box), from[2]);
			return p;
		});
		const when = {};   // each box: from when it is played (both its players in), and when it is won
		const out = (b, d) => d.replace(/^M[\d.]+ [\d.]+/, 'H' + (boxes[b][0] + bw));   // a line, from the seat
		[...games].sort((a, b) => a.at - b.at).forEach((m) => {
			const two = players.filter((p) => p.box === m.box && p.out == null && p.home == null);
			when[m.box] = [Math.max(...two.map((p) => p.ready)), m.at];
			two.forEach((p) => {
				const from = 'M' + seatX(m.box, p.seat) + ' ' + mid(m.box);
				if (p.seat === m.win && m.to === 'cup') { leg(p, from + out(m.box, toCup(m.box)) + 'L' + cup.join(' '), m.at); p.home = m.at + GO; }
				else if (p.seat === m.win) { p.ready = leg(p, from + out(m.box, link(m.box, m.to[0])) + 'H' + seatX(...m.to), m.at); [p.box, p.seat] = m.to; }
				else if (m.lose) { p.ready = leg(p, from + 'V' + mid(m.lose[0]) + 'H' + seatX(...m.lose), m.drop || m.at); [p.box, p.seat] = m.lose; }
				else p.out = m.at;
			});
		});
		players.forEach((p) => { p.el = add(g, 'circle', { r, class: 'is-player' }); p.legs.forEach((l) => { l.long = l.path.getTotalLength(); }); });
		const done = Math.max(...players.map((p) => p.home || 0)), back = done + 2;
		return { time: back + 1, still: back, draw(t) {
			const gone = ramp(t, back, back + 0.5), here = ramp(t, 0, 0.3) * (1 - gone);
			players.forEach((p) => {
				let x = p.x, y = p.y;
				for (const l of p.legs) { const k = ramp(t, l.at, l.at + GO); if (k) { const q = l.path.getPointAtLength(l.long * k); x = q.x; y = q.y; } }
				const home = p.home == null ? 0 : ramp(t, p.home - 0.25, p.home), lost = p.out == null ? 0 : ramp(t, p.out, p.out + 0.3);
				place(p.el, x, y, 1 - home);
				fill(p.el, 2 * (1 - lost));   // out: the outline alone
				fade(p.el, here * (1 - 0.5 * lost));
			});
			for (const b in when) fill(rects[b], 0.6 * ramp(t, when[b][0], when[b][0] + 0.2) * (1 - ramp(t, when[b][1], when[b][1] + 0.3)));
			fill(trophy, 2 * ramp(t, done - 0.2, done + 0.2) * (1 - gone));
			holder.setAttribute('transform', 'translate(' + cup.join(' ') + ') scale(' + (big * (1 + 0.2 * Math.sin(Math.PI * ramp(t, done - 0.2, done + 0.5)))).toFixed(3) + ') translate(-12 -12)');
		} };
	}

	// A table of n players, as the grey drawing's (fields.js, crossTable): a row each, its player
	// and a line for the name, a column each, the square where a player would meet themselves
	// filled. A result is a square in each of the two players' cells, the winner's filled.
	// results [[winner, loser, at]] → { dot(i), the middle of player i's place; draw(t) }
	function crossTable(g, n, x0, y0, NAME, CELL, results) {
		const w = NAME + n * CELL, h = (n + 1) * CELL, S = CELL * 0.46;
		let d = '';
		for (let i = 1; i <= n; i++) d += 'M' + x0 + ' ' + (y0 + i * CELL) + 'h' + w + 'M' + (x0 + CELL) + ' ' + (y0 + (i + 0.5) * CELL) + 'H' + (x0 + NAME - 4);
		for (let i = 0; i < n; i++) d += 'M' + (x0 + NAME + i * CELL) + ' ' + y0 + 'v' + h + 'M' + (x0 + NAME + (i + 0.5) * CELL) + ' ' + (y0 + CELL * 0.3) + 'v' + (CELL * 0.4);
		add(g, 'rect', { x: x0, y: y0, width: w, height: h, rx: 3 });
		add(g, 'path', { d });
		for (let i = 0; i < n; i++) fill(add(g, 'rect', { x: x0 + NAME + i * CELL, y: y0 + (i + 1) * CELL, width: CELL, height: CELL, class: 'is-filled' }), 1);
		const marks = results.flatMap(([win, lose, at]) => [[win, lose, true], [lose, win, false]].map(([row, col, won]) => {
			const m = add(g, 'g', {});
			const sq = add(m, 'rect', { x: -S / 2, y: -S / 2, width: S, height: S, rx: 1, class: won ? 'is-filled' : '' });
			if (won) fill(sq, 2);
			return { m, at, x: x0 + NAME + (col + 0.5) * CELL, y: y0 + (row + 1.5) * CELL };
		}));
		return { dot: (i) => [x0 + CELL / 2, y0 + (i + 1.5) * CELL], draw(t) {
			marks.forEach((k) => { const v = ramp(t, k.at, k.at + 0.3); place(k.m, k.x, k.y, 1 + 0.3 * Math.sin(Math.PI * v)); fade(k.m, v); });
		} };
	}

	// The formats, each drawn in its own group, its name under it. Single elimination: eight
	// players, the winner of each match on, to the trophy
	const FORMATS = {
		single_elimination: (g) => knockout(g, {
			boxes: { a: [2, 4], b: [2, 32], c: [2, 60], d: [2, 88], e: [40, 18], f: [40, 74], g: [78, 46] },
			games: [
				{ box: 'a', at: 1, win: 0, to: ['e', 0] }, { box: 'b', at: 1.7, win: 1, to: ['e', 1] },
				{ box: 'c', at: 2.4, win: 1, to: ['f', 0] }, { box: 'd', at: 3.1, win: 0, to: ['f', 1] },
				{ box: 'e', at: 4.6, win: 1, to: ['g', 0] }, { box: 'f', at: 5.4, win: 0, to: ['g', 1] },
				{ box: 'g', at: 7, win: 0, to: 'cup' }],
			seeds: ['a', 'b', 'c', 'd'].flatMap((b) => [[b, 0], [b, 1]]),
			cup: [119, 53]
		}),
		// Four players: the first round's losers drop to the losers' side together, once both
		// matches are won, so neither passes a player still sitting; the winners' final's loser
		// drops to the losers' final, and its winner, on a second life, takes the grand final
		double_elimination: (g) => knockout(g, {
			boxes: { w1: [2, 4], w2: [2, 32], wf: [40, 18], l1: [2, 66], lf: [40, 80], gf: [78, 49] },
			games: [
				{ box: 'w1', at: 1, win: 1, to: ['wf', 0], lose: ['l1', 0], drop: 1.9 },
				{ box: 'w2', at: 1.7, win: 0, to: ['wf', 1], lose: ['l1', 1], drop: 1.9 },
				{ box: 'l1', at: 3.4, win: 1, to: ['lf', 0] },
				{ box: 'wf', at: 4, win: 0, to: ['gf', 0], lose: ['lf', 1] },
				{ box: 'lf', at: 5.6, win: 0, to: ['gf', 1] },
				{ box: 'gf', at: 7.2, win: 1, to: 'cup' }],
			seeds: [['w1', 0], ['w1', 1], ['w2', 0], ['w2', 1]],
			cup: [119, 56]
		}),
		// Five players: the table fills a result at a time; the one on top stays filled
		round_robin: (g) => {
			const WON = [[0, 1], [2, 3], [0, 2], [1, 4], [3, 4], [0, 3], [2, 1], [2, 4], [0, 4], [1, 3]];
			const table = crossTable(g, 5, 15.5, 8, 34, 13, WON.map(([w, l], i) => [w, l, 0.8 + i * 0.55]));
			const dots = Array.from({ length: 5 }, () => add(g, 'circle', { r: 3.5, class: 'is-player' }));
			const done = 0.8 + WON.length * 0.55 + 0.3, back = done + 2;
			return { time: back + 1, still: back, draw(t) {
				const here = ramp(t, 0, 0.3) * (1 - ramp(t, back, back + 0.5));
				table.draw(t);
				dots.forEach((e, i) => {
					const out = i ? ramp(t, done, done + 0.3) : 0;
					place(e, ...table.dot(i), i ? 1 : 1 + 0.3 * Math.sin(Math.PI * ramp(t, done, done + 0.5)));
					fill(e, 2 * (1 - out));
					fade(e, here * (1 - 0.5 * out));
				});
			} };
		},
		// Two groups of three; the top two of each go from their place in the table to the
		// knockout, the first of one group against the second of the other
		groups_knockout: (g) => {
			const A = crossTable(g, 3, 1, 6, 22, 10, [[0, 1, 0.6], [0, 2, 1.2], [1, 2, 1.8]]);
			const B = crossTable(g, 3, 1, 60, 22, 10, [[1, 0, 0.9], [0, 2, 1.5], [1, 2, 2.1]]);
			const third = [A.dot(2), B.dot(2)].map((at) => { const e = add(g, 'circle', { r: 3, class: 'is-player' }); place(e, ...at); return e; });
			const ko = knockout(g, {
				boxes: { s1: [58, 20], s2: [58, 74], f: [88, 47] }, bw: 22, bh: 12, seat: [6, 16], r: 3, big: 0.9,
				games: [{ box: 's1', at: 4.8, win: 0, to: ['f', 0] }, { box: 's2', at: 5.5, win: 1, to: ['f', 1] }, { box: 'f', at: 7.1, win: 1, to: 'cup' }],
				seeds: [['s1', 0, [...A.dot(0), 3]], ['s1', 1, [...B.dot(0), 3.2]], ['s2', 0, [...B.dot(1), 3]], ['s2', 1, [...A.dot(1), 3.2]]],
				cup: [121, 53]
			});
			return { time: ko.time, still: ko.still, draw(t) {
				const here = ramp(t, 0, 0.3) * (1 - ramp(t, ko.still, ko.still + 0.5)), out = ramp(t, 2.6, 2.9);
				A.draw(t); B.draw(t); ko.draw(t);
				third.forEach((e) => { fill(e, 2 * (1 - out)); fade(e, here * (1 - 0.5 * out)); });
			} };
		}
	};
	function formats(svg) {
		return roll(TDCCompetitionDef.FORMAT_OFFERED.map((key) => {
			const g = add(svg, 'g', {});
			add(g, 'text', { x: 65, y: 114 }, TDCCompetitionDef.FORMAT[key]);
			return { el: g, ...FORMATS[key](g) };
		}));
	}

	// A match's scorecard, a singles one and then a team one (UV, 17 Dec: "Show each scorecard
	// that we have in rolling sequence as well and show card being filled in"): the scorecard preview itself
	// (TDCFields.matchDrawing), drawn finished and shrunk to the drawing's width (about.css), its
	// frames then filled one after another and its scores counted up, its name under it
	function scorecard(type) {
		const card = TDCFields.matchDrawing({ type, size: 3, state: 'completed' }), q = (s) => [...card.querySelectorAll(s)];
		const team = type === 'team', EACH = team ? 0.9 : 0.55, FROM = 0.6;
		// Each frame (a team's: each row's match), the side that won it, and how it shows
		const frames = team
			? q('.mg-sc-row').map((row) => {
				const stops = [...row.querySelectorAll('.mg-sc-switch')[1].children], side = stops[0].classList.contains('is-fill') ? 0 : 1;
				return { side, show(on) { ['is-on', 'is-fill'].forEach((c) => stops[2 * side].classList.toggle(c, on)); stops[1].classList.toggle('is-on', !on); } };
			})
			: q('.mg-sc-history .mg-sc-col:not(.is-names):not(.is-scores)').map((col) => {
				const sq = col.querySelectorAll('.mg-sc-sq'), side = sq[0].classList.contains('is-fill') ? 0 : 1;
				return { side, show(on) { sq[side].classList.toggle('is-fill', on); } };
			});
		const sides = ['home', 'away'].map((side, s) => ({
			squares: q('.mg-sc-score.is-' + side + ' .mg-sc-sq'), number: q('.mg-sc-number')[s],
			texts: [q('.mg-sc-number')[s], q('.mg-sc-col.is-scores .mg-sc-cell')[s], q('.mg-sc-figure')[s]].filter(Boolean)
		}));
		const shrink = document.createElement('div'), el = document.createElement('div'), name = document.createElement('span');
		shrink.className = 'about-shrink';
		shrink.append(card);
		name.className = 'about-roll-name';
		name.textContent = TDCFields.TYPE[type];
		el.append(shrink, name);
		const end = FROM + frames.length * EACH;
		return { el, still: end + 1, draw(u) {
			const n = Math.max(0, Math.min(frames.length, Math.floor((u - FROM) / EACH) + 1));
			frames.forEach((f, i) => f.show(i < n));
			sides.forEach((s, i) => {
				const score = frames.slice(0, n).filter((f) => f.side === i).length;
				s.texts.forEach((e) => { if (e.textContent !== String(score)) e.textContent = String(score); });
				s.squares.forEach((sq, k) => sq.classList.toggle('is-fill', k < score));
				if (s.number) s.number.classList.toggle('is-fill', score === s.squares.length);
			});
		} };
	}
	function scorecards(box) {
		const list = ['singles', 'team'].map(scorecard);   // doubles' cards look as singles' (UV, 17 Dec: "Just cycle between singles scorecard and team")
		box.classList.add('about-roll');
		box.append(...list.map((c) => c.el));
		// The scorecard keeps its own width, and is shrunk to the drawing's: when that width
		// changes, after the frame's resizing, so the heights set here are not a loop
		let wide = 0;
		new ResizeObserver(([seen]) => {
			if (seen.contentRect.width === wide) return;
			wide = seen.contentRect.width;
			requestAnimationFrame(() => box.querySelectorAll('.about-shrink').forEach((s) => {
				const card = s.firstElementChild, k = s.clientWidth / card.offsetWidth;
				card.style.transform = 'scale(' + k.toFixed(4) + ')';
				s.style.height = (card.offsetHeight * k).toFixed(1) + 'px';
			}));
		}).observe(box);
		return roll(list);
	}

	// A standings table, as the competition page's (UV, 17 Dec: "No lines, just a preview standing
	// table"): rank, the player, wins, frames +/-. The two players in a match each have a card
	// round their place, which fills left to right as it loads; then the winner goes up the
	// table and the loser down, and the next two are drawn. Four matches, then it starts again
	function standings(svg) {
		const RH = 20, TOP = 14, START = [[4, 6], [3, 2], [3, 1], [2, -3], [1, -6]];   // each player's wins and frames +/-
		const GAMES = [[2, 1, 3], [4, 0, 4], [3, 2, 5], [1, 0, 2]];   // winner, loser, by how many frames
		const EACH = 3.4, FROM = 0.5, FILL = [0.4, 2], MOVE = [2.1, 2.8], END = FROM + GAMES.length * EACH;
		// The table after each match, and each player's place in it
		const tables = [START];
		GAMES.forEach(([w, l, by], i) => tables.push(tables[i].map(([won, diff], p) => (p === w ? [won + 1, diff + by] : p === l ? [won, diff - by] : [won, diff]))));
		const ranks = tables.map((tb) => {
			const order = tb.map((_, p) => p).sort((a, b) => tb[b][0] - tb[a][0] || tb[b][1] - tb[a][1] || a - b), at = [];
			order.forEach((p, r) => { at[p] = r; });
			return at;
		});
		const all = add(svg, 'g', {});
		add(all, 'text', { x: 100, y: 6, class: 'is-small' }, 'W');
		add(all, 'text', { x: 120, y: 6, class: 'is-small' }, '+/-');
		START.forEach((_, r) => add(all, 'text', { x: 6, y: TOP + (r + 0.5) * RH, class: 'is-small' }, r + 1));
		const signed = (v) => (v > 0 ? '+' + v : v < 0 ? '−' + -v : '0');
		const rows = START.map((_, p) => {
			const g = add(all, 'g', {}), y = RH / 2;
			const paper = add(g, 'rect', { x: 13, y: 2, width: 116, height: RH - 4, rx: 3, class: 'is-paper' });   // over the places it passes
			const bar = add(g, 'rect', { x: 13, y: 2, height: RH - 4, rx: 3, class: 'is-filled' });
			const edge = add(g, 'rect', { x: 13, y: 2, width: 116, height: RH - 4, rx: 3 });
			const face = add(g, 'g', { transform: 'translate(' + (22 - 66 * 0.2) + ' ' + (y - 56 * 0.2) + ') scale(0.2)' });
			add(face, 'circle', { cx: 66, cy: 56, r: 30 });
			add(face, 'path', { d: 'M66 40A9 9 0 1 1 66 58A9 9 0 1 1 66 40M47 77C47 66 56 63 66 63C76 63 85 66 85 77' });
			add(g, 'text', { x: 32, y, class: 'is-small is-start' }, 'Player ' + 'ABCDE'[p]);
			return { g, paper, bar, edge, won: add(g, 'text', { x: 100, y, class: 'is-small' }), diff: add(g, 'text', { x: 120, y, class: 'is-small' }) };
		});
		let front = -1;
		const draw = (t) => {
			const n = Math.max(0, Math.min(GAMES.length - 1, Math.floor((t - FROM) / EACH))), u = t - FROM - n * EACH, [w, l] = GAMES[n];
			const after = t >= FROM && u >= FILL[1] ? n + 1 : n, k = t >= FROM ? ramp(u, MOVE[0], MOVE[1]) : 0;
			const card = t >= FROM && u < EACH ? ramp(u, 0, 0.3) * (1 - ramp(u, MOVE[1] + 0.1, MOVE[1] + 0.4)) : 0;
			const load = Math.max(0, Math.min(1, (u - FILL[0]) / (FILL[1] - FILL[0])));   // a loading bar's: even
			if (front !== n) { front = n; all.append(rows[l].g, rows[w].g); }   // the two playing go over the rest
			rows.forEach((row, p) => {
				place(row.g, 0, TOP + mix(ranks[n][p], ranks[n + 1][p], k) * RH);
				const playing = p === w || p === l;
				fade(row.edge, playing ? card : 0);
				fade(row.bar, playing ? card : 0);
				fade(row.paper, playing ? card : 0);
				fill(row.bar, 1);
				row.bar.setAttribute('width', (116 * load).toFixed(2));
				const [won, diff] = tables[after][p];
				if (row.won.textContent !== String(won)) row.won.textContent = String(won);
				if (row.diff.textContent !== signed(diff)) row.diff.textContent = signed(diff);
			});
			fade(all, ramp(t, 0, 0.4) * (1 - ramp(t, END + 1, END + 1.5)));
		};
		return { time: Math.ceil(END + 1.6), draw: (t) => draw(t == null ? FROM + FILL[1] - 0.01 : t) };   // still: the first match's cards full
	}

	function competitions(formatsSvg, scorecardsBox, standingsSvg) {
		return together([formats(formatsSvg), scorecards(scorecardsBox), standings(standingsSvg)]);
	}

	// ─── Management Tools (UV, 17 Dec): Create, Manage and Run ───
	function management(create, manage, svg) {
		return together([rulePage(create), faders(manage), tables(svg)]);
	}
	// Create: a finger turns on a switch at a time, and each writes its rule onto the page
	function rulePage(svg) {
		const g = ringed(svg, 50), LINES = [45, 53, 61], SW = [41, 56, 71], AT = [0.9, 2.1, 3.3], OFF = 5.4;
		strokes(g, 'document', 0, 2);
		const words = add(g, 'g', {}), lines = LINES.map(() => add(words, 'path', {}));
		const row = add(svg, 'g', {}), switches = SW.map((y) => toggle(row, 93, y));
		const hand = finger(svg), taps = SW.map((y, i) => ({ x: 103, y, at: AT[i] }));
		return { time: 6.5, still: 4.6, draw(t) {
			const on = t < OFF + 0.4, shown = 1 - ramp(t, OFF, OFF + 0.4) + ramp(t, 6, 6.4);   // gone, and back off
			switches.forEach((set, i) => set(on ? ramp(t, AT[i], AT[i] + 0.25) : 0));
			lines.forEach((e, i) => {
				const k = on ? ramp(t, AT[i] + 0.2, AT[i] + 0.8) : 0;
				e.setAttribute('d', 'M44 ' + LINES[i] + 'H' + (44 + 14 * k).toFixed(2));
				fade(e, Math.min(1, 10 * k));
			});
			fade(words, shown);
			fade(row, shown);
			walk(hand, taps, t, [103, 92]);
			fade(hand, ramp(t, 0.2, 0.5) * (1 - ramp(t, AT[2] + 0.4, AT[2] + 0.8)));
		} };
	}
	// Manage: a finger moves each slider's knob in turn, and back
	function faders(svg) {
		const g = ringed(svg), X = [36, 50, 64], START = [58, 40, 52], HOLD = 0.7;
		strokes(g, 'sliders', 0, 3);
		const knobs = X.map(() => add(g, 'path', { d: 'M-6 0H6' }));
		const MOVES = [[0, 58, 42, 0.9], [1, 40, 60, 2.1], [2, 52, 36, 3.3], [0, 42, 58, 4.9], [1, 60, 40, 6.1], [2, 36, 52, 7.3]];   // knob, from, to, when
		const at = (x, y) => [21 + 0.9 * x, 11 + 0.9 * y];   // the box's point in the drawing
		const hand = finger(svg), taps = MOVES.map(([k, a, b, when]) => ({ x: at(X[k], a)[0], y: at(X[k], a)[1], at: when, hold: HOLD, to: at(X[k], b) }));
		return { time: 8.8, still: 0, draw(t) {
			const y = [...START], held = [0, 0, 0];
			MOVES.forEach(([k, a, b, when]) => {
				if (t >= when) y[k] = mix(a, b, ramp(t, when + 0.1, when + HOLD));
				held[k] = Math.max(held[k], ramp(t, when - 0.1, when) * (1 - ramp(t, when + HOLD, when + HOLD + 0.15)));
			});
			knobs.forEach((e, k) => place(e, X[k], y[k], 1 + 0.2 * held[k]));
			walk(hand, taps, t, at(50, 80));
			fade(hand, ramp(t, 0.2, 0.5) * (1 - ramp(t, 7.3 + HOLD + 0.2, 7.3 + HOLD + 0.6)));
		} };
	}
	// Run: the matches waiting dragged onto the tables as they come free
	function tables(svg) {
		const TX = [21, 65, 109], TY = 35, TW = 32, TH = 58, DROP = TY + 6, QY = 88, STEP = 44;   // the next three matches wait under the tables
		const tables = TX.map((x, i) => {
			const bed = add(svg, 'rect', { x: x - TW / 2, y: TY - TH / 2, width: TW, height: TH, rx: 3, class: 'is-filled' });
			for (const px of [-1, 1]) for (const py of [-1, 0, 1]) add(svg, 'circle', { cx: x + px * TW / 2, cy: TY + py * TH / 2, r: 2.5, class: 'is-pocket' });
			add(svg, 'text', { x, y: TY - 13 }, i + 1);
			return bed;
		});
		// Each match: when it is picked up, its table, when it ends
		const PLAY = [[0.8, 0, 6.4], [2.2, 1, 4.6], [3.6, 2, 8.2], [5, 1, 9.6], [6.8, 0, 10], [8.6, 2, 10.4]], DRAG = 0.8;
		const matches = PLAY.map(([go, table, end]) => {
			const el = add(svg, 'g', { class: 'is-card' });
			add(el, 'rect', { x: -13, y: -7.5, width: 26, height: 15, rx: 2, class: 'is-paper' });
			for (const cx of [-6.5, 6.5]) fill(add(el, 'circle', { cx, cy: 0, r: 3.2, class: 'is-filled' }), 1);
			add(el, 'path', { d: 'M0 -3V3' });
			return { el, go, table, end };
		});
		const hand = finger(svg), back = 10.9;
		return { time: back + 0.7, still: 4.4, draw(t) {
			const here = ramp(t, 0, 0.4);
			const at = matches.map((m, i) => {
				const left = matches.slice(0, i).reduce((n, o) => n + ramp(t, o.go + 0.2, o.go + DRAG), 0), k = ramp(t, m.go, m.go + DRAG);
				const held = ramp(t, m.go - 0.15, m.go) * (1 - ramp(t, m.go + DRAG, m.go + DRAG + 0.15));
				const x = mix(TX[0] + (i - left) * STEP, TX[m.table], k), y = mix(QY, DROP, k);
				place(m.el, x, y, 1 + 0.12 * held);
				fade(m.el, here * (1 - ramp(i - left, 2, 3)) * (1 - ramp(t, m.end, m.end + 0.4)));
				return [x, y];
			});
			tables.forEach((bed, n) => fill(bed, Math.max(...matches.filter((m) => m.table === n).map((m) => ramp(t, m.go + DRAG, m.go + DRAG + 0.2) * (1 - ramp(t, m.end, m.end + 0.4))))));
			// The finger goes to the front of the queue, carries the match and goes back for the next
			let x = TX[0] + 23, y = QY - 20, press = 0;
			matches.forEach((m, i) => {
				const to = ramp(t, m.go - 0.6, m.go - 0.15);
				if (to) { x = mix(x, at[i][0], to); y = mix(y, at[i][1], to); press = ramp(t, m.go - 0.15, m.go) * (1 - ramp(t, m.go + DRAG, m.go + DRAG + 0.15)); }
				if (t > m.go + DRAG) { x = TX[m.table]; y = DROP; }
			});
			const end = matches[matches.length - 1].go + DRAG;
			place(hand, x, y, 1 - 0.25 * press);
			fade(hand, ramp(t, 0.1, 0.4) * (1 - ramp(t, end + 0.2, end + 0.6)));
		} };
	}

	// ─── Shop: what is tapped drops into the bag, which counts it ───
	function shop(svg) {
		const X = [21, 65, 109], Y = 21, BX = 65, BY = 86, EACH = 1.6, SMALL = 0.62, BAG = 0.8;
		const DRAW = [   // a coffee, a shirt, a ball: each about 40 across, round 0 0
			['M-15 -9H11V6A9 9 0 0 1 2 15H-6A9 9 0 0 1 -15 6ZM11 -5H14A5 5 0 0 1 14 7H10.5', 'M-8 -20C-11 -17 -5 -16 -8 -13M3 -20C0 -17 6 -16 3 -13'],
			['M-7 -17L-20 -9L-14 1L-10 -2V18H10V-2L14 1L20 -9L7 -17C5 -11 -5 -11 -7 -17Z'],
			['M0 -17A17 17 0 1 1 0 17A17 17 0 1 1 0 -17Z', 'M0 -8A8 8 0 1 1 0 8A8 8 0 1 1 0 -8Z']
		];
		const thing = (i, cls) => { const g = add(svg, 'g', { class: cls }); DRAW[i].forEach((d) => add(g, 'path', { d })); if (i === 2) add(g, 'text', { x: 0, y: 0.5, class: 'is-small' }, 8); return g; };
		const shelf = X.map((x, i) => {
			const card = add(svg, 'rect', { x: x - 19, y: Y - 19, width: 38, height: 38, rx: 3, class: 'is-filled' });
			place(thing(i, ''), x, Y, SMALL);
			return card;
		});
		const flying = X.map((x, i) => thing(i, ''));
		const bag = add(svg, 'g', {});
		const body = add(bag, 'path', { d: 'M-25 -15H25L30 28H-30Z', class: 'is-paper' });
		const full = add(bag, 'path', { d: 'M-25 -15H25L30 28H-30Z', class: 'is-filled' });
		add(bag, 'path', { d: 'M-13 -6V-20A13 13 0 0 1 13 -20V-6' });
		const count = add(bag, 'text', { x: 0, y: 11 });
		const tick = add(bag, 'path', { d: 'M-9 10L-3 16L10 2', class: 'is-tick', pathLength: 1 });
		const hand = finger(svg), tap = X.map((x, i) => 0.9 + i * EACH), paid = 0.9 + 3 * EACH, back = paid + 2;
		return { time: back + 0.8, still: back, draw(t) {
			const gone = ramp(t, back, back + 0.5);
			let n = 0, bump = 0;
			X.forEach((x, i) => {
				const k = ramp(t, tap[i] + 0.1, tap[i] + 0.9), on = t > tap[i] + 0.1 && k < 1;
				fill(shelf[i], ramp(t, tap[i] - 0.1, tap[i]) * (1 - ramp(t, tap[i] + 0.2, tap[i] + 0.6)));
				place(flying[i], mix(x, BX, k), mix(Y, BY - 3, k) - 14 * Math.sin(Math.PI * k), SMALL * (1 - 0.5 * k));
				fade(flying[i], on ? 1 : 0);
				if (k === 1) n++;
				bump += Math.sin(Math.PI * ramp(t, tap[i] + 0.8, tap[i] + 1.15));
			});
			const ok = ramp(t, paid, paid + 0.4);
			place(bag, BX, BY, BAG * (1 + 0.1 * bump));
			fill(full, ok * (1 - gone));
			if (count.textContent !== String(n)) count.textContent = String(n);
			fade(count, (1 - ramp(t, paid - 0.15, paid)) * ramp(t, 0.1, 0.4));
			tick.setAttribute('stroke-dashoffset', (1 - ok).toFixed(3));
			fade(tick, ok ? 1 - gone : 0);
			let x = X[0] - 12, y = Y + 38, press = 0;
			X.forEach((to, i) => {
				const k = ramp(t, tap[i] - 0.6, tap[i] - 0.1);
				x = mix(x, to + 8, k); y = mix(y, Y + 9, k);
				press += ramp(t, tap[i] - 0.1, tap[i]) * (1 - ramp(t, tap[i] + 0.05, tap[i] + 0.25));
			});
			place(hand, x, y, 1 - 0.3 * press);
			fade(hand, ramp(t, 0.1, 0.4) * (1 - ramp(t, tap[2] + 0.3, tap[2] + 0.7)));
		} };
	}

	// ─── Payments (UV, 17 Dec: the Shop tile renamed): Payments, Events and Shop ───
	function payments(pay, events, svg) {
		return together([gateway(pay), prizes(events), shop(svg)]);
	}
	// Payments: the globe turns; a card goes into it, the site's dots play in its ring, and the
	// tick appears there, as a ring shows a thing saved (ring-status.js)
	function gateway(svg) {
		const g = ringed(svg), globe = add(g, 'g', {}), L = 6;
		add(globe, 'circle', { cx: 50, cy: 50, r: 18 });
		add(globe, 'path', { d: 'M32 50L68 50' });
		const meridians = Array.from({ length: 6 }, () => add(globe, 'path', {}));
		const tick = add(g, 'g', {});
		strokes(tick, 'tick');
		const dots = [0, 1, 2].map(() => add(g, 'circle', { class: 'is-player' }));
		const card = add(svg, 'g', {});
		add(card, 'rect', { x: -11, y: -7, width: 22, height: 14, rx: 2, class: 'is-paper' });
		add(card, 'path', { d: 'M-11 -2.5H11M-7 3H-1' });   // its stripe and its number
		return { time: L, still: 0, draw(t) {
			// A meridian every sixth of a turn, those on the front drawn; a third of a turn a loop
			const turn = 2 * Math.PI / 3 * t / L;
			meridians.forEach((e, k) => {
				const a = turn + k * Math.PI / 3, rx = 18 * Math.abs(Math.sin(a));
				e.setAttribute('d', rx < 0.05 ? 'M50 32V68' : 'M50 32A' + rx.toFixed(2) + ' 18 0 0 ' + (Math.sin(a) > 0 ? 1 : 0) + ' 50 68');
				fade(e, Math.cos(a) > 0 ? 1 : 0);
			});
			const there = ramp(t, 0.6, 1.4);
			place(card, t < 5 ? mix(14, 40, there) : 14, 56);
			fade(card, 1 - ramp(t, 1.1, 1.4) + ramp(t, 5, 5.6));
			fade(globe, 1 - ramp(t, 1.3, 1.6) + ramp(t, 4.4, 4.8));
			const busy = ramp(t, 1.5, 1.7) * (1 - ramp(t, 2.5, 2.7));
			dots.forEach((e, i) => {
				const a = 2 * Math.PI * i / 3 + 5 * t;
				place(e, 50 + 9 * Math.cos(a), 50 + 4 * Math.sin(a), 1);
				e.setAttribute('r', (2.6 + 0.9 * Math.sin(a)).toFixed(2));   // nearer the front, bigger
				fill(e, 2);
				fade(e, busy);
			});
			const ok = ramp(t, 2.6, 2.8);
			tick.setAttribute('transform', 'translate(50 50) scale(' + (0.8 + 0.2 * ok).toFixed(3) + ') translate(-50 -50)');
			fade(tick, ok * (1 - ramp(t, 4.2, 4.5)));
		} };
	}
	// Events: the split bar fills as the entries pay and the podium rises with it; then a finger
	// moves its handles, and each place's step is as tall as its share (the prize cards, prize.js)
	function prizes(svg) {
		const g = ringed(svg), BX = 40, BW = 52, BY = 93, BH = 8, HOLD = 0.7, ENTRIES = 8;
		add(g, 'path', { d: 'M26 70L74 70' });
		const STEPS = [[30, 42, 1], [42, 58, 0], [58, 70, 2]];   // left, right, the place it is for
		const steps = STEPS.map(([a, b]) => { const e = add(g, 'rect', { x: a, width: b - a, class: 'is-filled' }); fill(e, 1); return e; });
		add(svg, 'rect', { x: BX, y: BY, width: BW, height: BH, rx: 2 });
		const pot = add(svg, 'rect', { x: BX, y: BY, height: BH, rx: 2, class: 'is-filled' });
		fill(pot, 1);
		const handles = [0, 1].map(() => add(svg, 'rect', { y: BY - 1.5, width: 4, height: BH + 3, rx: 1, class: 'is-paper' }));
		// handle, from, to, when: the first handle carries the second, which keeps its share of the rest
		const MOVES = [[0, 0.5, 0.6, 3.4], [1, 0.84, 0.9, 4.6], [0, 0.6, 0.5, 5.8], [1, 0.875, 0.8, 7]];
		const hand = finger(svg), y = BY + BH / 2, taps = MOVES.map(([, a, b, when]) => ({ x: BX + BW * a, y, at: when, hold: HOLD, to: [BX + BW * b, y] }));
		return { time: 10, still: 3, draw(t) {
			let paid = 0;
			for (let i = 0; i < ENTRIES; i++) paid += ramp(t, 0.5 + 0.25 * i, 0.65 + 0.25 * i) / ENTRIES;
			paid *= 1 - ramp(t, 8.6, 9.3);
			const p = [0.5, 0.8];
			MOVES.forEach(([h, a, b, when]) => {
				if (t < when) return;
				const d = ramp(t, when + 0.1, when + HOLD);
				if (h) p[1] = mix(a, b, d);
				else { const share = (p[1] - p[0]) / (1 - p[0]); p[0] = mix(a, b, d); p[1] = p[0] + share * (1 - p[0]); }
			});
			pot.setAttribute('width', (BW * paid).toFixed(2));
			const shares = [p[0], p[1] - p[0], 1 - p[1]];
			steps.forEach((e, i) => { const h = 56 * paid * shares[STEPS[i][2]]; e.setAttribute('y', (70 - h).toFixed(2)); e.setAttribute('height', h.toFixed(2)); });
			const shown = ramp(t, 2.6, 2.9) * (1 - ramp(t, 8.3, 8.6));
			handles.forEach((e, i) => { e.setAttribute('x', (BX + BW * p[i] - 2).toFixed(2)); fade(e, shown); });
			walk(hand, taps, t, [BX + BW / 2, BY + 8]);
			fade(hand, ramp(t, 3, 3.3) * (1 - ramp(t, 7 + HOLD + 0.2, 7 + HOLD + 0.6)));
		} };
	}

	// ─── Our Clubs: a pin, still (UV, 17 Dec: "Location Icon")
	function clubs(...pins) {
		pins.forEach((svg) => icon(svg, 'pin'));
		return { time: 1, still: 0, draw() {} };
	}
	// ─── Our Offerings: a page, still
	function offerings(svg) {
		icon(svg, 'document');
		return { time: 1, still: 0, draw() {} };
	}
	// ─── Our Team: each person's picture, the site's own (TDCParts.face), as large as a ring
	function team(...boxes) {
		boxes.forEach((box, i) => { box.classList.add('about-face'); box.append(TDCParts.face(CARDS.team[i].picture, CARDS.team[i].heading)); });
		return { time: 1, still: 0, draw() {} };
	}
	const SCENES = { profiles, competitions, management, payments, clubs, offerings, team };
	// Each scene's cards: the part of the drawing one shows, its heading and text, and its links,
	// [words, where]. The words are UV's. Each card's last link, All features, opens its part of
	// /features/, every feature line by line (UV, 19 Dec; _data/features.js)
	const CARDS = {
		profiles: [
			{ view: '85 12 130 146', said: 'A player’s star changing as their matches come in', heading: 'Profile', lines: ['Rich Player Profiles', 'Ratings and Performance tracking', 'Connect and Compare with other players'], links: [['Your Profile', '/players/?me'], ['Player Search', '/players/'], ['All features', '/features/#players']] },
			{ view: '1 20 130 72', said: 'A bell ringing; an email and a phone’s notification come in', heading: 'Notifications', lines: ['Email & Push Notifications', 'Customized notifications for matches, events and updates'], links: [['Notification Settings', '/players/?me&account=notifications'], ['All features', '/features/#notifications']] }
		],
		competitions: [
			{ view: '0 0 130 122', said: 'Each format in turn: players going through a bracket, or a table filling with results', heading: 'Formats', lines: ['Single Elimination', 'Double Elimination: Plate & Double Life', 'Round Robin', 'Groups then Knockout'], links: [['Tournaments', '/competitions/?show=tournament'], ['All features', '/features/#tournaments']] },
			{ html: true, said: 'A singles scorecard and a team one in turn, each being filled in', heading: 'Scorecards', lines: ['1 vs 1', 'Team Vs Team', 'Doubles & Scotch Doubles'], links: [['Start a Match', '/match/?new=1'], ['All features', '/features/#scoring']] },
			{ view: '0 0 130 116', said: 'A standings table: two players play, and they move up and down it', heading: 'Standings', lines: ['Customizable Standings', 'Live Updates'], links: [['Leagues', '/competitions/?show=league'], ['All features', '/features/#leagues']] }
		],
		management: [
			{ view: '1 20 130 72', said: 'Switches turned on, each writing a rule onto a page', heading: 'Create', lines: ['Custom Rule-sets', 'Customizable Scorecards', 'Customizable tournaments and leagues'], links: [['New Tournament', '/competition/'], ['New League', '/competition/?new=league'], ['All features', '/features/#rules']] },
			{ view: '1 20 130 72', said: 'Sliders being moved', heading: 'Manage', lines: ['Entries', 'Payments', 'Access Control'], links: [['Leagues and Tournaments', '/competitions/'], ['All features', '/features/#entries']] },
			{ view: '0 0 130 100', said: 'Matches being put on tables as they come free', heading: 'Run', lines: ['Custom score input', 'Optional Automatic management'], links: [['My Matches', '/matches/'], ['All features', '/features/#running']] }
		],
		payments: [
			{ view: '1 20 130 72', said: 'A card going into a turning globe, and a tick', heading: 'Payments', lines: ['Integrated payment solutions for your own gateways'], links: [['Contact Us', '/contact/'], ['All features', '/features/#payments']] },
			{ view: '1 20 130 88', said: 'A prize fund filling, shared out between a podium’s places', heading: 'Events', lines: ['Manage payments', 'Custom Prize setup'], links: [['New Tournament', '/competition/'], ['All features', '/features/#payments']] },
			{ view: '0 0 130 112', said: 'Products being put in a bag', heading: 'Shop', lines: ['Shop The Dive Club’s Store for bookings and sales', 'Payment Gateway: Payfast'], links: [['Visit the Shop', '/shop/'], ['All features', '/features/#shop']] }
		],
		// A card a club UV owns, typed in here for now (UV, 17 Dec: "we can fill in the clubs details manually")
		clubs: [
			{ view: '1 20 130 72', said: 'A pin', heading: 'C5, The Gantry', lines: ['C5, The Gantry, Lonehill, Fourways, Johannesburg, 2191', '4 Pool Tables'], links: [['Owner Profile', '/players/?p=aa123efa-e5af-427e-b993-c5fa91fae4e8']] }
		],
		// A card a person who works for The Dive Club, typed in here for now (UV, 17 Dec): their display
		// name, full name and role, their profile's picture (player-avatars), and their skills, which make
		// Our Offerings
		team: [
			{ html: true, said: 'UV’s picture', heading: 'UV', lines: ['Yuvan Naidoo', 'Founder and Owner'],
				skills: ['App & Software Development', 'Web Design', 'Game Design', 'Data Visualization', 'Art', 'Maths', 'Tournament and League Co-ordination'], links: [['Book a Demo or Training', '/contact/']], picture: 'aa123efa-e5af-427e-b993-c5fa91fae4e8/cdac36f2-e10e-4c80-bbd8-634c3baa5f84.jpg' }
		],
		// What the company offers: the whole team's skills together, each once (UV, 17 Dec: "Our offerings
		// should be based on the combined skill-set of all of the team"), so a new person's come with them
		offerings: [
			{ view: '1 20 130 72', said: 'A page', heading: 'The Dive Club', lines: null, links: [] }
		]
	};
	CARDS.offerings[0].lines = [...new Set(CARDS.team.flatMap((person) => person.skills))];
	const device = window.matchMedia('(prefers-reduced-motion: reduce)');
	const still = () => { const m = document.documentElement.dataset.motion; return m === 'reduce' ? true : m === 'full' ? false : device.matches; };

	function make(key) {
		if (!SCENES[key]) throw new Error('there is no preview called "' + key + '".');
		const box = document.createElement('div');
		box.className = 'about-previews';
		const scene = SCENES[key](...CARDS[key].map((c) => {
			const card = document.createElement('div');
			card.className = 'mg-match-preview about-preview';
			// The drawing: an svg, or a box for a drawing made of the site's own parts (the scorecards)
			const svg = c.html ? card.appendChild(document.createElement('div')) : add(card, 'svg', { viewBox: c.view });
			if (c.html) svg.className = 'about-drawing';
			svg.setAttribute('role', 'img');
			svg.setAttribute('aria-label', c.said);
			const words = document.createElement('div'), heading = document.createElement('h3'), text = document.createElement('ul');
			words.className = 'about-words';
			heading.textContent = c.heading;
			text.append(...c.lines.map((line) => { const li = document.createElement('li'); li.textContent = line; return li; }));
			// Its links, side by side, each to the part of the site the card is about (UV, 17 Dec)
			const links = document.createElement('div');
			links.className = 'about-links';
			links.append(...(c.links || []).map(([name, href]) => { const a = document.createElement('a'); a.textContent = name; a.href = href; return a; }));
			words.append(heading, text, links);
			card.append(words);
			box.append(card);
			return svg;
		}));
		let from = null;
		scene.draw(still() ? scene.still : 0);
		// Plays while its card is up: the card puts it on the page, and closing it or
		// opening another stops it
		(function step() {
			requestAnimationFrame((now) => {
				if (box.isConnected) {
					if (!box.closest('dialog[open]')) return;
					if (from == null) from = now;
					scene.draw(still() ? scene.still : ((now - from) / 1000) % scene.time);
				} else if (from != null) return;
				step();
			});
		})();
		return box;
	}
	return { make };
})();
