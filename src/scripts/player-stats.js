// The profile's sections past Overview's first drawings (UV, 18 Dec: "Add all
// the other visualizations you suggested for player profile to the appropriate
// places"; the design canvas "Player profile: the stats upgrade", boards 06 and
// 08 to 19; docs/systems/players.md, "The profile page"):
//
//   Overview    streaks      the last 120 frames, won above the line, lost below
//   Break       breakSplit   frames won on their break, on the opponent's, lags won
//               breakGoes    in, dry, scratch or foul, and the frames won after each
//   Pressure    winFrom      every score of their race, and how often they won from it
//               scorelines   how their matches of that race finished
//               through      frames won by their number in the match
//   Opponents   rivals       the people they play most
//               beatBetter   each opponent by rating, against what the ratings expected
//   Events      tournaments  how far they went in each
//               leagueNights each team night's frames, and the team's result
//   Game        games        each game, and each length of race
//               clubs        each club they played at
//               tableTime    how long their frames take
//
// As player-graphs.js: one or two players ("sides"), each in their tone, "me"
// green and "them" cream, every drawing once with both on it (UV, 18 Dec). Pure
// drawing: data in, an element out, or null when there is nothing to draw (the
// page says so). Styles in player.css (.ps-*).

const TDCPlayerStats = (() => {
	const SVG = 'http://www.w3.org/2000/svg';
	const svgEl = (name, attrs, text) => {
		const e = document.createElementNS(SVG, name);
		for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
		if (text !== undefined) e.textContent = text;
		return e;
	};
	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined && text !== null) n.textContent = text;
		return n;
	};
	const r1 = (n) => Math.round(n * 10) / 10;
	const picture = (w, h, label, cls) => svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'pg-svg ' + (cls || ''), role: 'img', 'aria-label': label });
	const pct = (a, b) => (b ? Math.round(100 * a / b) : null);
	const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame_no - b.frame_no);
	const names = (sides) => sides.map((s) => s.name).join(' and ');
	// A mark's name for a screen reader; a tap shows its card (TDCHint, UV 19 Dec)
	const titled = (el, text) => { el.setAttribute('aria-label', text); return el; };
	const { who, matchRows, look, dayWords } = TDCPlayerGraphs;
	const hint = TDCHint.on, hit = TDCHint.hit;
	const ofIds = (list) => new Set(list.map((x) => x.match_id));
	const quantile = (list, q) => {
		const s = list.slice().sort((a, b) => a - b);
		const at = (s.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
		return s[lo] + (s[hi] - s[lo]) * (at - lo);
	};
	// A frame played, not a director's entered score: only those have an order, a
	// break and a length.
	const played = (frames) => frames.filter((f) => !f.entered);
	// Each match's own frames, in the order played
	function framesByMatch(frames) {
		const m = new Map();
		for (const f of frames) { if (!m.has(f.match_id)) m.set(f.match_id, []); m.get(f.match_id).push(f); }
		for (const list of m.values()) list.sort((a, b) => a.frame_no - b.frame_no);
		return m;
	}

	// ─── 06 Streaks ───
	// The last 120 frames in one strip, oldest on the left: won above the line in
	// their colour, lost below in grey. The best run of frames won, the worst of
	// frames lost and the one they are on are marked. Two players: two strips.
	const STRIP = 120;
	function runs(list) {
		let best = null, worst = null, i = 0;
		while (i < list.length) {
			let j = i;
			while (j + 1 < list.length && list[j + 1].won === list[i].won) j++;
			const r = { from: i, to: j, n: j - i + 1 };
			if (list[i].won) { if (!best || r.n >= best.n) best = r; } else if (!worst || r.n >= worst.n) worst = r;
			i = j + 1;
		}
		const last = list.length - 1;
		let now = null;
		if (last >= 0 && list[last].won) { let k = last; while (k > 0 && list[k - 1].won) k--; now = { from: k, to: last, n: last - k + 1 }; }
		return { best, worst, now };
	}
	function streaks(sides) {
		const lists = sides.map((s) => s.frames.slice().sort(byTime).slice(-STRIP));
		if (!lists.some((l) => l.length)) return null;
		const W = 360, pad = 2, bar = 15, named = sides.length > 1 ? 13 : 0, block = named + 22 + bar * 2 + 22;
		const n = Math.max(...lists.map((l) => l.length));
		const w = (W - 2 * pad) / Math.max(n, 30);
		const H = block * sides.length + 14;
		const svg = picture(W, H, 'The last ' + n + ' frames, won above the line and lost below: ' + names(sides), 'ps-streaks');
		const strips = [];
		sides.forEach((s, k) => {
			const list = lists[k];
			const top = k * block + named;
			if (named) svg.append(svgEl('text', { x: 0, y: top - 2, class: 'pg-label is-' + s.tone + ' ps-name' }, s.name));
			const mid = top + 22 + bar;
			svg.append(svgEl('line', { x1: 0, y1: mid, x2: W, y2: mid, class: 'pg-grid' }));
			if (!list.length) { svg.append(svgEl('text', { x: W / 2, y: mid + 4, 'text-anchor': 'middle', class: 'pg-tick' }, 'No finished frames yet.')); return; }
			const X = (i) => W - pad - (list.length - i) * w;
			const bars = list.map((f, i) => {
				const b = svgEl('rect', { x: r1(X(i) + w * 0.14), y: f.won ? mid - bar - 1 : mid + 1, width: r1(w * 0.72), height: bar, rx: 0.8, class: f.won ? 'ps-won is-' + s.tone : 'ps-lost' });
				svg.append(b);
				return b;
			});
			// A tap on the strip: the frame nearest the finger, and its match
			strips.push({ s, list, bars, X, y: mid - bar - 4, h: bar * 2 + 8 });
			const { best, worst, now } = runs(list);
			const bracket = (r, above, words, anchor) => {
				const a = X(r.from) + w * 0.14, b = X(r.to) + w * 0.86, y = above ? mid - bar - 5 : mid + bar + 5, d = above ? 4 : -4;
				svg.append(svgEl('path', { d: `M${r1(a)},${y + d}V${y}H${r1(b)}V${y + d}`, class: 'ps-bracket' + (above ? ' is-' + s.tone : '') }));
				const tx = anchor === 'end' ? W : anchor === 'start' ? 0 : Math.min(Math.max((a + b) / 2, 34), W - 34);
				svg.append(svgEl('text', { x: r1(tx), y: above ? y - 4 : y + 12, 'text-anchor': anchor || 'middle', class: above ? 'ps-run is-' + s.tone : 'pg-tick' }, words));
			};
			const same = best && now && best.to === now.to;
			if (best && best.n > 1) bracket(best, true, same ? 'best run ' + best.n + ', now' : 'best run ' + best.n, null);
			if (now && !same) {
				const clash = best && best.n > 1 && Math.abs((X(best.from) + X(best.to)) / 2 - X(now.to)) < 80;
				bracket(now, true, 'now ' + now.n, clash ? 'end' : null);
			}
			if (worst && worst.n > 1) bracket(worst, false, 'worst ' + worst.n, null);
		});
		for (const st of strips) {
			const area = hit(svg, 'rect', { x: 0, y: st.y, width: W, height: st.h });
			area.setAttribute('data-hint-point', '');
			hint(area, (ev) => {
				const ctm = svg.getScreenCTM();
				if (!ctm) return null;
				const x = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse()).x;
				let i = Math.round((x - W + pad) / w + st.list.length - 0.5);
				i = Math.max(0, Math.min(st.list.length - 1, i));
				const f = st.list[i];
				return {
					head: dayWords(f.at),
					lines: [[...who(st.s, sides), f.won ? { text: 'Won', tone: st.s.tone } : { text: 'Lost', tone: 'muted' },
						' frame ' + f.frame_no + (f.broke ? ', broke' : '') + (f.opponent ? ' · vs ' + f.opponent : '') + ' · ' + (st.list.length - i) + ' frames ago']],
					rows: matchRows(st.s, [f.match_id]),
					anchor: st.bars[i], lit: st.bars[i]
				};
			}, st.s.name + ': tap a frame to see it');
		}
		svg.append(svgEl('text', { x: 0, y: H - 2, class: 'pg-tick' }, '← ' + n + ' frames ago'));
		svg.append(svgEl('text', { x: W, y: H - 2, 'text-anchor': 'end', class: 'pg-tick' }, 'latest →'));
		return svg;
	}

	// ─── 08 Break split ───
	// The three numbers the break decides, each a line from 0 to 100%: frames won
	// on their own break, on the opponent's, and lags won. The field's middle
	// player is the yellow mark, the standard the grey one, the player a dot (one
	// player: a line from the field to them). Under it, the break's edge: own
	// break less the opponent's, theirs and the field's.
	const BREAK_ROWS = [
		{ key: 'own', words: 'On their own break' },
		{ key: 'their', words: 'On the opponent’s break' },
		{ key: 'lag', words: 'Lags won' }
	];
	function breakSplit(sides, field, set) {
		const spokes = BREAK_ROWS.map((r) => Object.assign({}, TDCStar.LEAGUE_SPOKES.find((s) => s.key === r.key), r));
		const rates = sides.map((s) => spokes.map((sp) => TDCStar.spoke(s.counts, sp, set)));
		if (!rates.some((r) => r.some(Boolean))) return null;
		const W = 360, x0 = 4, x1 = 300, row = 50;
		const H = spokes.length * row + 4;
		const X = (v) => x0 + v * (x1 - x0);
		const med = (key) => (field && field[key] && field[key].length >= 5 ? quantile(field[key], 0.5) : null);
		const svg = picture(W, H, 'Frames won on their own break, on the opponent’s break, and lags won: ' + names(sides), 'ps-split');
		spokes.forEach((sp, i) => {
			const y = i * row + 34;
			svg.append(svgEl('text', { x: x0, y: y - 14, class: 'pg-label' }, sp.words));
			svg.append(svgEl('line', { x1: x0, y1: y, x2: x1, y2: y, class: 'pg-track' }));
			const sx = X(set.std[sp.key] / 100);
			svg.append(svgEl('path', { d: `M${r1(sx)},${y + 6}l4.5,6h-9z`, class: 'pg-std' }));
			const m = med(sp.key);
			if (sides.length === 1 && m !== null && rates[0][i]) {
				svg.append(svgEl('line', { x1: r1(X(m)), y1: y, x2: r1(X(rates[0][i].raw)), y2: y, class: 'ps-gap is-' + sides[0].tone }));
			}
			if (m !== null) svg.append(svgEl('line', { x1: r1(X(m)), y1: y - 9, x2: r1(X(m)), y2: y + 9, class: 'pg-median' }));
			sides.map((s, k) => [s, rates[k][i]]).reverse().forEach(([s, v]) => {
				if (v) svg.append(titled(svgEl('circle', { cx: r1(X(v.raw)), cy: y, r: 6.5, class: 'pg-dot is-' + s.tone }), s.name + ': ' + Math.round(v.raw * 100) + '%'));
			});
			sides.forEach((s, k) => {
				const v = rates[k][i];
				const ty = sides.length > 1 ? y - 3 + k * 14 : y + 4;
				svg.append(svgEl('text', { x: W, y: ty, 'text-anchor': 'end', class: 'pg-top is-' + (v ? s.tone : 'none') }, v ? Math.round(v.raw * 100) + '%' : 'no data'));
			});
			hint(hit(svg, 'rect', { x: 0, y: y - 26, width: W, height: row, rx: 4 }), () => ({
				head: sp.words,
				lines: [
					[{ text: sp.help, tone: 'muted' }],
					...sides.map((s, k) => { const v = rates[k][i]; return [...who(s, sides), v ? { text: Math.round(v.raw * 100) + '%', tone: s.tone } : { text: 'no data', tone: 'muted' }, v ? ', ' + v.n + ' of ' + v.d : '']; }),
					m !== null ? 'The field’s middle player: ' + Math.round(m * 100) + '%' : '',
					'The standard: ' + set.std[sp.key] + '%'
				].filter((l) => l !== '')
			}), sp.words);
		});
		const box = node('div', 'ps-block');
		box.append(svg);
		// The edge: own break less the opponent's, in points
		const edge = (own, their) => (own && their ? Math.round((own.raw - their.raw) * 100) : null);
		const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
		const fieldEdge = med('own') !== null && med('their') !== null ? Math.round((med('own') - med('their')) * 100) : null;
		const line = node('p', 'ps-line');
		const edges = sides.map((s, k) => edge(rates[k][0], rates[k][1]));
		if (edges.some((e) => e !== null)) {
			line.append('Break edge: ');
			sides.forEach((s, k) => {
				if (k) line.append(' | ');
				line.append(node('b', 'is-' + s.tone, edges[k] === null ? '–' : sign(edges[k]) + ' points'));
			});
			if (fieldEdge !== null) line.append(' (the field: ' + sign(fieldEdge) + ')');
			box.append(line);
		}
		return box;
	}

	// ─── 09 How the break goes ───
	// Their own breaks with how it went recorded: in, dry, scratch or foul, and
	// how often they won the frame after each, under the table it is played on.
	const OUTCOMES = [
		{ key: 'in', name: 'In' }, { key: 'dry', name: 'Dry' }, { key: 'scratch', name: 'Scratch' }, { key: 'foul', name: 'Foul' }
	];
	function breakOutcomes(frames) {
		const c = { n: 0 };
		for (const o of OUTCOMES) c[o.key] = { n: 0, won: 0 };
		for (const f of frames) {
			if (f.broke !== true || !f.break_outcome || !c[f.break_outcome]) continue;
			c.n++;
			c[f.break_outcome].n++;
			if (f.won) c[f.break_outcome].won++;
		}
		return c;
	}
	function table(tone) {
		const W = 360, H = 150;
		const svg = picture(W, H, 'The break, drawn on the table', 'ps-table');
		svg.append(svgEl('rect', { x: 6, y: 6, width: W - 12, height: H - 12, rx: 14, class: 'ps-rail' }));
		svg.append(svgEl('rect', { x: 20, y: 20, width: W - 40, height: H - 40, rx: 4, class: 'ps-cloth' }));
		svg.append(svgEl('line', { x1: 100, y1: 20, x2: 100, y2: H - 20, class: 'ps-cloth' }));
		for (const [x, y] of [[20, 20], [W / 2, 14], [W - 20, 20], [20, H - 20], [W / 2, H - 14], [W - 20, H - 20]]) svg.append(svgEl('circle', { cx: x, cy: y, r: 9, class: 'ps-pocket' }));
		const cy = H / 2, apex = 262, d = 9.2;
		svg.append(svgEl('line', { x1: 82, y1: cy, x2: apex - 8, y2: cy, class: 'ps-aim' }));
		svg.append(svgEl('path', { d: `M${apex + 4 * d * 0.87},${cy - 20} Q${W - 52},${cy - 44} ${W - 24},${24}`, class: 'ps-spread is-' + tone }));
		svg.append(svgEl('path', { d: `M${apex + 4 * d * 0.87},${cy + 20} Q${W - 52},${cy + 44} ${W - 24},${H - 24}`, class: 'ps-spread is-' + tone }));
		for (let col = 0; col < 5; col++) {
			for (let k = 0; k <= col; k++) {
				const x = apex + col * d * 0.87, y = cy + (k - col / 2) * d;
				svg.append(svgEl('circle', { cx: r1(x), cy: r1(y), r: 4.4, class: col === 2 && k === 1 ? 'ps-ball is-eight' : 'ps-ball' }));
			}
		}
		svg.append(svgEl('circle', { cx: 76, cy, r: 5.5, class: 'ps-cue' }));
		return svg;
	}
	function breakGoes(sides) {
		const cs = sides.map((s) => breakOutcomes(s.frames));
		if (!cs.some((c) => c.n)) return null;
		const box = node('div', 'ps-block');
		box.append(table(sides[0].tone));
		// A bar a player: each outcome its share of their breaks
		sides.forEach((s, k) => {
			const c = cs[k];
			const W = 360, H = sides.length > 1 ? 30 : 18;
			const svg = picture(W, H, s.name + ': how the break went', 'ps-bar');
			const y = sides.length > 1 ? 12 : 0;
			if (sides.length > 1) svg.append(svgEl('text', { x: 0, y: 9, class: 'pg-label is-' + s.tone + ' ps-name' }, s.name));
			if (!c.n) svg.append(svgEl('text', { x: 0, y: y + 13, class: 'pg-tick' }, 'No breaks with how they went.'));
			let x = 0;
			for (const o of OUTCOMES) {
				const w = c.n ? c[o.key].n / c.n * W : 0;
				if (w > 0) {
					const seg = titled(svgEl('rect', { x: r1(x), y, width: r1(Math.max(w - 2, 1)), height: 18, rx: 3, class: 'ps-out is-' + o.key + ' is-' + s.tone }), o.name + ': ' + pct(c[o.key].n, c.n) + '%');
					svg.append(seg);
					const v = c[o.key];
					hint(seg, () => ({ head: 'Break: ' + o.name, lines: [
						[...who(s, sides), { text: pct(v.n, c.n) + '%', tone: s.tone }, ' of their breaks, ' + v.n + ' of ' + c.n],
						'Frames won after it: ' + v.won + ' of ' + v.n + (v.n ? ' (' + pct(v.won, v.n) + '%)' : '')
					] }));
				}
				x += w;
			}
			box.append(svg);
		});
		// What each outcome means for the frame: its share, and frames won after it
		const t = node('table', 'ps-outcomes');
		const body = node('tbody');
		for (const o of OUTCOMES) {
			const tr = node('tr');
			const th = node('th');
			th.append(node('i', 'ps-key is-' + o.key + ' is-' + sides[0].tone), o.name);
			tr.append(th);
			sides.forEach((s, k) => {
				const c = cs[k], v = c[o.key];
				const td = node('td');
				td.append(node('b', 'is-' + s.tone, c.n ? pct(v.n, c.n) + '%' : '–'), node('span', 'muted', v.n ? 'won after ' + pct(v.won, v.n) + '%' : ''));
				tr.append(td);
			});
			body.append(tr);
		}
		t.append(body);
		box.append(t);
		const said = sides.map((s, k) => cs[k].n + ' break' + (cs[k].n === 1 ? '' : 's') + (sides.length > 1 ? ' (' + s.name + ')' : '')).join(', ');
		box.append(node('p', 'muted pp-sub', 'From ' + said + ' with how it went recorded. A league scorecard records who broke, not how it went.'));
		return box;
	}

	// ─── 10 Win from here ───
	// Every score of their race, and how often they went on to win from it: from
	// their own frames in order, in singles matches of that race. The race drawn is
	// the one they play most. Two players: each square split, the left player's
	// half on the left.
	function raceOf(sides) {
		const n = {};
		for (const s of sides) for (const m of s.matches) if (m.race_to && !m.team_match) n[m.race_to] = (n[m.race_to] || 0) + 1;
		const top = Object.keys(n).sort((a, b) => n[b] - n[a] || a - b)[0];
		return top ? Number(top) : null;
	}
	function fromHere(s, race) {
		const seen = [], won = [], ids = [];
		for (let a = 0; a < race; a++) { seen.push(new Array(race).fill(0)); won.push(new Array(race).fill(0)); ids.push(Array.from({ length: race }, () => [])); }
		const frames = framesByMatch(played(s.frames));
		let hill = { n: 0, won: 0 }, back = { n: 0, won: 0 }, count = 0;
		for (const m of s.matches) {
			if (m.race_to !== race || m.team_match) continue;
			const list = frames.get(m.match_id);
			if (!list || !list.length) continue;
			const mine = list.filter((f) => f.won).length, theirs = list.length - mine;
			if (Math.max(mine, theirs) !== race) continue;   // a race not played out
			const win = mine > theirs;
			count++;
			let a = 0, b = 0, down = false;
			for (const f of list) {
				if (!ids[a][b].includes(m.match_id)) { seen[a][b]++; ids[a][b].push(m.match_id); if (win) won[a][b]++; }
				if (b - a >= 2) down = true;
				if (f.won) a++; else b++;
			}
			if (a >= race - 1 && b >= race - 1) { hill.n++; if (win) hill.won++; }
			if (down) { back.n++; if (win) back.won++; }
		}
		return { seen, won, ids, hill, back, count };
	}
	function winFrom(sides, race) {
		if (!race || race < 2 || race > 9) return null;
		const gs = sides.map((s) => fromHere(s, race));
		if (!gs.some((g) => g.count)) return null;
		const W = 360, x0 = 30, y0 = 30, size = Math.min(52, (W - x0 - 4) / race), gap = 4;
		const H = y0 + race * size + 4;
		const svg = picture(W, H, 'How often ' + names(sides) + ' won a race to ' + race + ' from each score', 'ps-from');
		svg.append(svgEl('text', { x: x0 + race * size / 2, y: 9, 'text-anchor': 'middle', class: 'pg-tick' }, 'Opponent’s score'));
		const yl = svgEl('text', { x: 0, y: 0, 'text-anchor': 'middle', class: 'pg-tick', transform: `translate(8,${y0 + race * size / 2}) rotate(-90)` }, 'Their score');
		svg.append(yl);
		for (let i = 0; i < race; i++) {
			svg.append(svgEl('text', { x: r1(x0 + i * size + (size - gap) / 2), y: y0 - 6, 'text-anchor': 'middle', class: 'pg-tick' }, String(i)));
			svg.append(svgEl('text', { x: x0 - 6, y: r1(y0 + i * size + (size - gap) / 2 + 3.5), 'text-anchor': 'end', class: 'pg-tick' }, String(i)));
		}
		const part = (size - gap) / sides.length;
		for (let a = 0; a < race; a++) {
			for (let b = 0; b < race; b++) {
				const x = x0 + b * size, y = y0 + a * size;
				sides.forEach((s, k) => {
					const g = gs[k], n = g.seen[a][b], p = pct(g.won[a][b], n);
					const rect = svgEl('rect', { x: r1(x + k * part), y, width: r1(part - (sides.length > 1 && k === 0 ? 1 : 0)), height: size - gap, rx: 4,
						class: n ? 'ps-heat is-' + s.tone : 'ps-heat is-none', 'fill-opacity': n ? r1(0.12 + 0.88 * p / 100) : null });
					svg.append(titled(rect, (sides.length > 1 ? s.name + ', ' : '') + a + '–' + b + ': ' + (n ? g.won[a][b] + ' of ' + n + ' won' : 'never at this score')));
					hint(rect, () => ({ head: 'From ' + a + '–' + b + ', race to ' + race,
						lines: [[...who(s, sides), n ? { text: p + '%', tone: s.tone } : { text: 'never at this score', tone: 'muted' }, n ? ', ' + g.won[a][b] + ' of ' + n + ' matches won from here' : '']],
						rows: matchRows(s, g.ids[a][b]) }));
					if (n) svg.append(svgEl('text', { x: r1(x + k * part + part / 2), y: r1(y + (size - gap) / 2 + (sides.length > 1 ? 3.5 : 4.5)), 'text-anchor': 'middle',
						class: 'ps-heat-num' + (p >= 55 ? ' is-on' : '') + (sides.length > 1 ? ' is-small' : '') }, String(p)));
				});
				if (a === race - 1 && b === race - 1) svg.append(svgEl('rect', { x: x - 1.5, y: y - 1.5, width: size - gap + 3, height: size - gap + 3, rx: 5, class: 'ps-hill' }));
			}
		}
		const box = node('div', 'ps-block');
		box.append(svg);
		const facts = node('p', 'ps-line');
		const said = (g) => g.n ? g.won + ' of ' + g.n + ' won' : 'none yet';
		facts.append(node('span', 'muted', 'Hill-hill: '));
		sides.forEach((s, k) => { if (k) facts.append(' | '); facts.append(node('b', 'is-' + s.tone, said(gs[k].hill))); });
		facts.append(node('span', 'muted', ' · From 2 or more down: '));
		sides.forEach((s, k) => { if (k) facts.append(' | '); facts.append(node('b', 'is-' + s.tone, said(gs[k].back))); });
		box.append(facts);
		return box;
	}

	// ─── 11 Scorelines ───
	// How their matches of that race finished, a bar a score: wins above the line,
	// the closest in the middle, losses below. Two players: two bars a score.
	function scorelines(sides, race) {
		if (!race) return null;
		const cats = [];
		for (let k = 0; k < race; k++) cats.push({ mine: race, theirs: k });
		for (let k = race - 1; k >= 0; k--) cats.push({ mine: k, theirs: race });
		const counts = sides.map((s) => cats.map((c) => s.matches.filter((m) => m.race_to === race && !m.team_match && m.status === 'complete'
			&& Number(m.mine) === c.mine && Number(m.theirs) === c.theirs).length));
		const most = Math.max(0, ...counts.flat());
		if (!most) return null;
		const lostMost = Math.max(0, ...counts.flatMap((c) => c.slice(race)));
		const W = 360, mid = 92, h = 74, step = W / cats.length, H = mid + lostMost / most * h + 30;
		const svg = picture(W, H, 'How ' + names(sides) + ' finished their races to ' + race, 'ps-scores');
		svg.append(svgEl('line', { x1: 0, y1: mid, x2: W, y2: mid, class: 'pg-grid' }));
		const bw = (step - 6) / sides.length;
		cats.forEach((c, i) => {
			const win = c.mine > c.theirs;
			sides.forEach((s, k) => {
				const n = counts[k][i], len = n / most * h, x = i * step + 3 + k * bw;
				if (n) {
					svg.append(titled(svgEl('rect', { x: r1(x), y: r1(win ? mid - len : mid + 1), width: r1(bw - 1), height: r1(Math.max(len, 1)), rx: 2,
						class: win ? 'ps-won is-' + s.tone : sides.length > 1 ? 'ps-lost-of is-' + s.tone : 'ps-lost' }), (sides.length > 1 ? s.name + ', ' : '') + c.mine + ' : ' + c.theirs + ': ' + n));
					svg.append(svgEl('text', { x: r1(x + (bw - 1) / 2), y: r1(win ? mid - len - 4 : mid + len + 12), 'text-anchor': 'middle', class: win ? 'ps-count is-' + s.tone : 'pg-tick' }, String(n)));
				}
			});
			svg.append(svgEl('text', { x: r1(i * step + step / 2), y: win ? mid + 12 : mid - 5, 'text-anchor': 'middle', class: 'pg-tick' }, c.mine + '–' + c.theirs));
			if (counts.some((x) => x[i])) {
				const of = (s) => s.matches.filter((m) => m.race_to === race && !m.team_match && m.status === 'complete' && Number(m.mine) === c.mine && Number(m.theirs) === c.theirs);
				hint(hit(svg, 'rect', { x: r1(i * step), y: 0, width: r1(step), height: H, rx: 3 }), () => ({
					head: (win ? 'Won ' : 'Lost ') + c.mine + ' : ' + c.theirs,
					lines: sides.map((s, k) => [...who(s, sides), { text: String(counts[k][i]), tone: counts[k][i] ? s.tone : 'muted' }, counts[k][i] === 1 ? ' match' : ' matches']),
					rows: sides.flatMap((s) => matchRows(s, ofIds(of(s))))
				}), c.mine + '–' + c.theirs);
			}
		});
		return svg;
	}

	// ─── 12 Through the match ───
	// The share of frames won by their number in the match, in singles matches
	// (a team night's frame number is the night's): a quick starter rises on the
	// left, a strong finisher on the right. A number is drawn where 5 frames or
	// more were played at it. The dashed line is their own average.
	function throughOf(s) {
		const at = [];
		const teams = new Set(s.matches.filter((m) => m.team_match).map((m) => m.match_id));
		for (const f of played(s.frames)) {
			if (teams.has(f.match_id) || !f.frame_no) continue;
			const k = f.frame_no;
			at[k] = at[k] || { n: 0, won: 0 };
			at[k].n++;
			if (f.won) at[k].won++;
		}
		const pts = [];
		for (let k = 1; k < at.length && k <= 15; k++) if (at[k] && at[k].n >= 5) pts.push({ k, p: 100 * at[k].won / at[k].n, n: at[k].n });
		const all = pts.reduce((a, x) => a + x.n, 0);
		return { pts, avg: all ? pts.reduce((a, x) => a + x.p * x.n, 0) / all : null };
	}
	function through(sides) {
		const ts = sides.map(throughOf);
		const maxK = Math.max(0, ...ts.flatMap((t) => t.pts.map((p) => p.k)));
		if (maxK < 2) return null;
		const ps = ts.flatMap((t) => t.pts.map((p) => p.p));
		let lo = Math.floor((Math.min(...ps) - 5) / 10) * 10, hi = Math.ceil((Math.max(...ps) + 5) / 10) * 10;
		lo = Math.max(0, lo); hi = Math.min(100, Math.max(hi, lo + 20));
		const W = 360, H = 170, x0 = 26, x1 = W - 8, y0 = 10, y1 = 140;
		const X = (k) => x0 + (k - 1) / Math.max(maxK - 1, 1) * (x1 - x0);
		const Y = (p) => y1 - (p - lo) / (hi - lo) * (y1 - y0);
		const svg = picture(W, H, 'Frames won by their number in the match: ' + names(sides), 'ps-through');
		for (let g = lo; g <= hi; g += 10) {
			svg.append(svgEl('line', { x1: x0, y1: r1(Y(g)), x2: x1, y2: r1(Y(g)), class: 'pg-grid' }));
			svg.append(svgEl('text', { x: x0 - 6, y: r1(Y(g) + 3.5), 'text-anchor': 'end', class: 'pg-tick' }, String(g)));
		}
		for (let k = 1; k <= maxK; k++) svg.append(svgEl('text', { x: r1(X(k)), y: y1 + 14, 'text-anchor': 'middle', class: 'pg-tick' }, String(k)));
		svg.append(svgEl('text', { x: r1((x0 + x1) / 2), y: H - 2, 'text-anchor': 'middle', class: 'pg-tick' }, 'frame of the match · % won'));
		sides.forEach((s, i) => {
			const t = ts[i];
			if (t.avg !== null) {
				svg.append(svgEl('line', { x1: x0, y1: r1(Y(t.avg)), x2: x1, y2: r1(Y(t.avg)), class: 'ps-avg is-' + s.tone }));
				svg.append(svgEl('text', { x: i ? x1 : x0 + 4, y: r1(Y(t.avg) + (i ? 12 : -4)), 'text-anchor': i ? 'end' : 'start', class: 'ps-avg-said is-' + s.tone }, (sides.length > 1 ? s.name + ' ' : 'their ') + 'average ' + Math.round(t.avg)));
			}
			if (!t.pts.length) return;
			svg.append(svgEl('path', { d: t.pts.map((p, j) => (j ? 'L' : 'M') + r1(X(p.k)) + ',' + r1(Y(p.p))).join(' '), class: 'pg-line is-' + s.tone }));
			for (const p of t.pts) svg.append(titled(svgEl('circle', { cx: r1(X(p.k)), cy: r1(Y(p.p)), r: 3.4, class: 'pg-end is-' + s.tone }), (sides.length > 1 ? s.name + ', ' : '') + 'frame ' + p.k + ': ' + Math.round(p.p) + '% of ' + p.n));
		});
		const step = (x1 - x0) / Math.max(maxK - 1, 1);
		for (let k = 1; k <= maxK; k++) {
			const at = ts.map((t) => t.pts.find((p) => p.k === k) || null);
			if (!at.some(Boolean)) continue;
			hint(hit(svg, 'rect', { x: r1(X(k) - step / 2), y: y0 - 6, width: r1(step), height: y1 - y0 + 12, rx: 3 }), () => ({
				head: 'Frame ' + k + ' of the match',
				lines: sides.map((s, i) => {
					const p = at[i];
					return [...who(s, sides), p ? { text: Math.round(p.p) + '%', tone: s.tone } : { text: 'too few', tone: 'muted' }, p ? ' won, of ' + p.n + ' frames' : ''];
				})
			}), 'Frame ' + k);
		}
		return svg;
	}

	// ─── 13 Rivals ───
	// The people they have played most frames against, frames lost to the left and
	// won to the right; the nemesis (the lowest share won, 6 frames or more, under
	// half) and the favourite (the highest, over half) named. A row opens head to
	// head with them (hrefFor). Two players: the opponents they have both played, a
	// pair of bars each.
	function opponentsOf(s) {
		const m = new Map();
		for (const f of s.frames) {
			if (!f.opponent_id) continue;
			const o = m.get(f.opponent_id) || { id: f.opponent_id, name: f.opponent || 'TDC (Error)', won: 0, lost: 0 };
			if (f.won) o.won++; else o.lost++;
			m.set(f.opponent_id, o);
		}
		return m;
	}
	function rivals(sides, hrefFor) {
		const maps = sides.map(opponentsOf);
		const ids = sides.map((s) => s.p.player.player_id);
		let rows;
		if (sides.length === 1) rows = [...maps[0].values()].map((o) => ({ id: o.id, name: o.name, of: [o] }));
		else rows = [...maps[0].values()].filter((o) => maps[1].has(o.id) && !ids.includes(o.id)).map((o) => ({ id: o.id, name: o.name, of: [o, maps[1].get(o.id)] }));
		rows = rows.sort((a, b) => b.of.reduce((x, o) => x + o.won + o.lost, 0) - a.of.reduce((x, o) => x + o.won + o.lost, 0)).slice(0, 6);
		if (!rows.length) return null;
		const most = Math.max(...rows.flatMap((r) => r.of.map((o) => Math.max(o.won, o.lost))));
		let nem = null, fav = null;
		if (sides.length === 1) {
			const share = (r) => r.of[0].won / (r.of[0].won + r.of[0].lost);
			const enough = rows.filter((r) => r.of[0].won + r.of[0].lost >= 6);
			for (const r of enough) {
				if (share(r) < 0.5 && (!nem || share(r) < share(nem))) nem = r;
				if (share(r) > 0.5 && (!fav || share(r) > share(fav))) fav = r;
			}
		}
		const box = node('div', 'ps-rivals' + (sides.length > 1 ? ' is-two' : ''));
		const head = node('div', 'ps-rival ps-rival-head');
		head.append(node('span'), node('span', 'muted ps-rl', 'lost'), node('span', 'ps-rw', 'won'), node('span'));
		box.append(head);
		for (const r of rows) {
			const a = node('a', 'ps-rival');
			a.href = hrefFor(r.id);
			a.append(node('b', 'ps-rival-name', r.name));
			const lost = node('span', 'ps-rl'), won = node('span', 'ps-rw'), said = node('span', 'ps-rival-said');
			r.of.forEach((o, k) => {
				const tone = sides[k].tone;
				const lb = node('i', 'ps-rbar is-lost'); lb.style.width = (o.lost / most * 100) + '%';
				const wb = node('i', 'ps-rbar is-' + tone); wb.style.width = (o.won / most * 100) + '%';
				lost.append(lb); won.append(wb);
				said.append(node('span', 'is-' + tone, o.won + '–' + o.lost));
			});
			if (r === nem) said.append(node('span', 'muted ps-tag', 'nemesis'));
			if (r === fav) said.append(node('span', 'ps-tag is-' + sides[0].tone, 'favourite'));
			a.setAttribute('aria-label', r.name + ': ' + r.of.map((o, k) => (sides.length > 1 ? sides[k].name + ' ' : '') + o.won + ' won, ' + o.lost + ' lost').join('; ') + '. Opens head to head.');
			a.append(lost, won, said);
			box.append(a);
		}
		return box;
	}

	// ─── 14 Beating better players ───
	// Each opponent of 3 frames or more a dot: their rating now across, the share of
	// frames won against them up, its size the frames. The dashed line is what the
	// two ratings expect (expect); above it they beat the odds, in their colour,
	// below it grey. Under it, the frames won more (or fewer) than expected.
	// rateFor(side) gives each opponent's rating now (a Map), from
	// tdc_player_opponents through the star's own rating.
	const SCALE = 1;   // Claude's: one rating point either way is a frame won 73% of the time
	const expect = (mine, theirs) => 1 / (1 + Math.exp((theirs - mine) / SCALE));
	function beatBetter(sides, rateFor, ratingOf) {
		const sets = sides.map((s) => {
			const rates = rateFor(s);
			const R = ratingOf(s);
			const dots = [...opponentsOf(s).values()].filter((o) => o.won + o.lost >= 3 && rates && rates.has(o.id))
				.map((o) => ({ id: o.id, name: o.name, n: o.won + o.lost, won: o.won, x: rates.get(o.id), y: 100 * o.won / (o.won + o.lost) }));
			const more = dots.reduce((a, d) => a + d.won - d.n * expect(R, d.x), 0);
			return { s, R, dots, more };
		});
		if (!sets.some((t) => t.dots.length)) return null;
		const xs = sets.flatMap((t) => t.dots.map((d) => d.x).concat(t.R));
		const lo = Math.floor(Math.min(...xs) - 0.3), hi = Math.ceil(Math.max(...xs) + 0.3);
		const W = 360, H = 230, x0 = 26, x1 = W - 8, y0 = 14, y1 = 196;
		const X = (v) => x0 + (v - lo) / Math.max(hi - lo, 1) * (x1 - x0);
		const Y = (p) => y1 - p / 100 * (y1 - y0);
		const svg = picture(W, H, 'Frames won against each opponent by the opponent’s rating: ' + names(sides), 'ps-beat');
		for (const g of [25, 50, 75]) {
			svg.append(svgEl('line', { x1: x0, y1: r1(Y(g)), x2: x1, y2: r1(Y(g)), class: 'pg-grid' }));
			svg.append(svgEl('text', { x: x0 - 6, y: r1(Y(g) + 3.5), 'text-anchor': 'end', class: 'pg-tick' }, String(g)));
		}
		for (let v = lo; v <= hi; v++) svg.append(svgEl('text', { x: r1(X(v)), y: y1 + 14, 'text-anchor': 'middle', class: 'pg-tick' }, String(v)));
		svg.append(svgEl('text', { x: r1((x0 + x1) / 2), y: H - 2, 'text-anchor': 'middle', class: 'pg-tick' }, 'opponent’s rating · % of frames won'));
		const most = Math.max(...sets.flatMap((t) => t.dots.map((d) => d.n)));
		sets.forEach((t, i) => {
			const { s, R } = t;
			const curve = [];
			for (let k = 0; k <= 40; k++) { const v = lo + (hi - lo) * k / 40; curve.push((k ? 'L' : 'M') + r1(X(v)) + ',' + r1(Y(100 * expect(R, v)))); }
			svg.append(svgEl('path', { d: curve.join(' '), class: 'ps-expect is-' + s.tone }));
			svg.append(svgEl('line', { x1: r1(X(R)), y1: y0, x2: r1(X(R)), y2: y1, class: 'ps-me is-' + s.tone }));
			svg.append(svgEl('text', { x: r1(X(R) + (X(R) > x1 - 70 ? -4 : 4)), y: y0 + 8 + i * 13, 'text-anchor': X(R) > x1 - 70 ? 'end' : 'start', class: 'ps-me-said is-' + s.tone }, s.name + ', ' + R.toFixed(2)));
		});
		const dots = [];
		sets.forEach((t) => {
			for (const d of t.dots.sort((a, b) => b.n - a.n)) {
				const above = d.y >= 100 * expect(t.R, d.x);
				const r = 3 + 9 * Math.sqrt(d.n / most);
				const dot = titled(svgEl('circle', { cx: r1(X(d.x)), cy: r1(Y(d.y)), r: r1(r),
					class: 'ps-opp ' + (above ? 'is-above is-' + t.s.tone : sides.length > 1 ? 'is-below is-' + t.s.tone : 'is-below') }),
				(sides.length > 1 ? t.s.name + ' vs ' : '') + d.name + ' (' + d.x.toFixed(2) + '): ' + d.won + ' of ' + d.n + ' frames won');
				svg.append(dot);
				dots.push({ t, d, dot, r });
			}
		});
		// Each dot easy to tap, the smallest on top: its opponent, and the matches against them
		for (const { t, d, dot, r } of dots.slice().sort((a, b) => b.r - a.r)) {
			hint(hit(svg, 'circle', { cx: dot.getAttribute('cx'), cy: dot.getAttribute('cy'), r: r1(Math.max(r, 9)) }), () => ({
				head: (sides.length > 1 ? t.s.name + ' vs ' : 'vs ') + d.name,
				lines: [
					['Their rating now: ' + d.x.toFixed(2)],
					[{ text: d.won + ' of ' + d.n, tone: t.s.tone }, ' frames won · the ratings expected ' + (d.n * expect(t.R, d.x)).toFixed(1)]
				],
				rows: matchRows(t.s, ofIds(t.s.frames.filter((f) => f.opponent_id === d.id))),
				lit: dot
			}), d.name);
		}
		const box = node('div', 'ps-block');
		box.append(svg);
		const line = node('p', 'ps-line');
		sets.forEach((t, k) => {
			if (k) line.append(' | ');
			if (!t.dots.length) { line.append(node('b', 'muted', '–')); return; }
			const n = Math.round(t.more * 10) / 10;
			line.append(node('b', 'is-' + t.s.tone, (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1)));
		});
		line.append(' frames more than the ratings expected');
		box.append(line);
		return box;
	}

	// ─── 15 Tournaments ───
	// Each tournament a column of squares, oldest on the left, as far as they went:
	// played, last 16, quarter-final, semi-final, final, won. A title's column is
	// full in their colour with a trophy over it, the others in a paler one. From
	// tdc_player_events' places; the last 18 with a place. Two players: each
	// player's columns in their colour, in one row of time.
	const REACH = ['Played', 'Last 16', 'QF', 'SF', 'Final', 'Won'];
	const reach = (place) => (place === 1 ? 5 : place === 2 ? 4 : place <= 4 ? 3 : place <= 8 ? 2 : place <= 16 ? 1 : 0);
	function tournaments(sides, eventsFor) {
		const cols = sides.flatMap((s) => (eventsFor(s) || []).filter((t) => t.place).map((t) => ({ s, t, at: new Date(t.at).getTime(), r: reach(t.place) })))
			.sort((a, b) => a.at - b.at).slice(-18);
		if (!cols.length) return null;
		const W = 360, gap = 3, cell = Math.min(24, (W - 52) / cols.length - gap);
		const x0 = Math.max(52, (W - cols.length * (cell + gap)) / 2 + 20), top = 22, H = top + 6 * (cell + gap) + 28;
		const svg = picture(W, H, 'How far ' + names(sides) + ' went in each tournament', 'ps-tours');
		REACH.forEach((name, i) => svg.append(svgEl('text', { x: x0 - 6, y: r1(top + (5 - i) * (cell + gap) + cell / 2 + 3.5), 'text-anchor': 'end', class: 'pg-tick' }, name)));
		let month = -1, year = -1;
		cols.forEach((c, i) => {
			const x = x0 + i * (cell + gap);
			const title = c.r === 5;
			for (let k = 0; k <= 5; k++) {
				const y = top + (5 - k) * (cell + gap);
				svg.append(titled(svgEl('rect', { x: r1(x), y: r1(y), width: r1(cell), height: r1(cell), rx: 2.5,
					class: k > c.r ? 'ps-slot' : title ? 'ps-won is-' + c.s.tone : 'ps-reach is-' + c.s.tone }), (sides.length > 1 ? c.s.name + ', ' : '') + c.t.name + ': ' + REACH[c.r]));
			}
			hint(hit(svg, 'rect', { x: r1(x - gap / 2), y: 0, width: r1(cell + gap), height: top + 6 * (cell + gap), rx: 3 }), () => ({
				head: c.t.name,
				lines: [[...who(c.s, sides), { text: REACH[c.r] === 'Played' ? 'Played' : REACH[c.r] === 'Won' ? 'Won it' : 'Reached the ' + (REACH[c.r] === 'Final' ? 'final' : REACH[c.r]), tone: c.s.tone }, ' · ' + dayWords(c.at)]],
				rows: look.tour ? [look.tour(c.t, c.s.tone)] : []
			}), c.t.name);
			if (title) {
				const g = svgEl('g', { transform: `translate(${r1(x + cell / 2)},${top - 10})`, class: 'pg-trophy is-' + c.s.tone });
				g.append(svgEl('path', { d: 'M-5,-6h10v3a5,5 0 0 1 -10,0z M0,4v3 M-3.5,7.5h7' }));
				svg.append(g);
			}
			const d = new Date(c.at);
			if (d.getMonth() !== month || d.getFullYear() !== year) {
				svg.append(svgEl('text', { x: r1(x + cell / 2), y: top + 6 * (cell + gap) + 9, 'text-anchor': 'middle', class: 'pg-tick' }, d.toLocaleString('en-ZA', { month: 'narrow' })));
				if (d.getFullYear() !== year) svg.append(svgEl('text', { x: r1(x), y: top + 6 * (cell + gap) + 23, class: 'pg-tick' }, String(d.getFullYear())));
				month = d.getMonth(); year = d.getFullYear();
			}
		});
		return svg;
	}

	// ─── 16 League nights ───
	// Each finished team night of theirs a column, oldest on the left, the last 12:
	// their frames won that night filled in their colour, lost grey, and under it
	// the team's hexagon, filled when the team won the night. Two players: a strip
	// each.
	function nightsOf(s) {
		const frames = framesByMatch(s.frames);
		return s.matches.filter((m) => m.team_match && m.status === 'complete' && frames.has(m.match_id))
			.map((m) => ({ m, at: new Date(m.played_at).getTime(), list: frames.get(m.match_id), team: Number(m.mine) > Number(m.theirs) }))
			.sort((a, b) => a.at - b.at).slice(-12);
	}
	function hexagon(cx, cy, r) {
		const p = [];
		for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k - Math.PI / 2; p.push(r1(cx + r * Math.cos(a)) + ',' + r1(cy + r * Math.sin(a))); }
		return 'M' + p.join('L') + 'z';
	}
	function leagueNights(sides) {
		const all = sides.map(nightsOf);
		if (!all.some((n) => n.length)) return null;
		const box = node('div', 'ps-block');
		sides.forEach((s, k) => {
			const ns = all[k];
			if (sides.length > 1) box.append(node('p', 'ps-name-line is-' + s.tone, s.name));
			if (!ns.length) { box.append(node('p', 'muted pp-sub', 'No finished league nights yet.')); return; }
			const most = Math.max(5, ...ns.map((n) => n.list.length));
			const W = 360, cell = 20, gap = 4, step = Math.min(30, W / 12), H = most * (cell + gap) + 40;
			const svg = picture(W, H, s.name + '’s last ' + ns.length + ' league nights', 'ps-nights');
			ns.forEach((n, i) => {
				const x = i * step + (step - cell) / 2;
				const won = n.list.filter((f) => f.won).length;
				for (let j = 0; j < most; j++) {
					const y = (most - 1 - j) * (cell + gap);
					const cls = j < won ? 'ps-won is-' + s.tone : j < n.list.length ? 'ps-lost' : 'ps-slot';
					svg.append(titled(svgEl('rect', { x: r1(x), y, width: cell, height: cell, rx: 3, class: cls }),
						TDC.when.near(n.m.played_at, { time: false }) + ' vs ' + n.m.opponent + ': ' + won + ' of ' + n.list.length + ' frames won; the team ' + (n.team ? 'won' : Number(n.m.mine) < Number(n.m.theirs) ? 'lost' : 'drew') + ' ' + n.m.mine + '–' + n.m.theirs));
				}
				const hy = most * (cell + gap) + 8;
				svg.append(svgEl('path', { d: hexagon(x + cell / 2, hy, 7.5), class: 'ps-hex' + (n.team ? ' is-won is-' + s.tone : '') }));
				hint(hit(svg, 'rect', { x: r1(x - (step - cell) / 2), y: 0, width: r1(step), height: H, rx: 3 }), () => ({
					head: dayWords(n.at),
					lines: [[{ text: won + ' of ' + n.list.length, tone: s.tone }, ' frames won · the team ' + (n.team ? 'won ' : Number(n.m.mine) < Number(n.m.theirs) ? 'lost ' : 'drew ') + n.m.mine + '–' + n.m.theirs]],
					rows: matchRows(s, [n.m.match_id])
				}), dayWords(n.at));
				svg.append(svgEl('text', { x: r1(x + cell / 2), y: hy + 24, 'text-anchor': 'middle', class: 'pg-tick' }, String(new Date(n.at).getDate())));
			});
			box.append(svg);
		});
		return box;
	}
	// How they do from each place in their side's order: frames won from each, a
	// tile a place (the page draws the tiles). [{ place, vals: [{ won, n }] }]
	function places(sides) {
		const rows = new Map();
		sides.forEach((s, k) => {
			const pos = new Map(s.matches.filter((m) => m.team_match && m.position).map((m) => [m.match_id, m.position]));
			for (const f of s.frames) {
				const p = pos.get(f.match_id);
				if (!p) continue;
				if (!rows.has(p)) rows.set(p, sides.map(() => ({ won: 0, n: 0 })));
				rows.get(p)[k].n++;
				if (f.won) rows.get(p)[k].won++;
			}
		});
		return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([place, vals]) => ({ place, vals }));
	}

	// ─── 17 Games and formats ───
	// Frames won in each game, against the standard (the grey mark), each bar as
	// solid as its frames are many (as many as the star's, TDCStar's solid). Then matches
	// won by the length of the race: who gets better the longer it goes.
	function games(sides, label, std, solid) {
		const keys = new Map();
		sides.forEach((s, k) => {
			const disc = new Map(s.matches.map((m) => [m.match_id, m.discipline]));
			for (const f of s.frames) {
				const d = disc.get(f.match_id);
				if (!d) continue;
				if (!keys.has(d)) keys.set(d, sides.map(() => ({ won: 0, n: 0 })));
				keys.get(d)[k].n++;
				if (f.won) keys.get(d)[k].won++;
			}
		});
		if (!keys.size) return null;
		const rows = [...keys.entries()].sort((a, b) => b[1].reduce((x, v) => x + v.n, 0) - a[1].reduce((x, v) => x + v.n, 0));
		const W = 360, x0 = 96, x1 = 300, bh = sides.length > 1 ? 9 : 14, row = sides.length > 1 ? 40 : 36;
		const H = rows.length * row;
		const svg = picture(W, H, 'Frames won in each game: ' + names(sides), 'ps-games');
		const X = (p) => x0 + p * (x1 - x0);
		rows.forEach(([d, vals], i) => {
			const y = i * row + 8;
			svg.append(svgEl('text', { x: 0, y: y + 9, class: 'pg-label' }, label(d)));
			svg.append(svgEl('text', { x: 0, y: y + 22, class: 'pg-tick' }, vals.map((v) => v.n).join(' | ') + ' frames'));
			svg.append(svgEl('rect', { x: x0, y, width: x1 - x0, height: sides.length * (bh + 2), rx: 3, class: 'ps-slot' }));
			vals.forEach((v, k) => {
				if (!v.n) return;
				svg.append(titled(svgEl('rect', { x: x0, y: y + k * (bh + 2), width: r1(Math.max(X(v.won / v.n) - x0, 1)), height: bh, rx: 3,
					class: 'ps-won is-' + sides[k].tone, 'fill-opacity': r1(0.35 + 0.65 * Math.min(v.n / solid, 1)) }), (sides.length > 1 ? sides[k].name + ', ' : '') + label(d) + ': ' + v.won + ' of ' + v.n));
				svg.append(svgEl('text', { x: W, y: y + k * (bh + 2) + bh - 1, 'text-anchor': 'end', class: 'pg-top is-' + sides[k].tone }, pct(v.won, v.n) + '%'));
			});
			svg.append(svgEl('line', { x1: r1(X(std / 100)), y1: y - 3, x2: r1(X(std / 100)), y2: y + sides.length * (bh + 2) + 1, class: 'ps-std' }));
			hint(hit(svg, 'rect', { x: 0, y: i * row, width: W, height: row, rx: 3 }), () => ({
				head: label(d),
				lines: [...vals.map((v, k) => [...who(sides[k], sides), v.n ? { text: pct(v.won, v.n) + '%', tone: sides[k].tone } : { text: 'not played', tone: 'muted' }, v.n ? ', ' + v.won + ' of ' + v.n + ' frames won' : '']),
					'The standard: ' + std + '%']
			}), label(d));
		});
		return svg;
	}
	const LENGTHS = [
		{ name: 'to 3 or less', test: (n) => n <= 3 },
		{ name: 'to 4–6', test: (n) => n >= 4 && n <= 6 },
		{ name: 'to 7 or more', test: (n) => n >= 7 }
	];
	function lengths(sides) {
		const vals = LENGTHS.map((l) => sides.map((s) => {
			const ms = s.matches.filter((m) => m.race_to && !m.team_match && m.status === 'complete' && l.test(m.race_to));
			return { n: ms.length, won: ms.filter((m) => Number(m.mine) > Number(m.theirs)).length, ms };
		}));
		const shown = LENGTHS.map((l, i) => ({ l, v: vals[i] })).filter((x) => x.v.some((v) => v.n));
		if (!shown.length) return null;
		const W = 360, H = 96, base = 68, h = 48, step = W / shown.length, bw = (step - 12) / sides.length;
		const svg = picture(W, H, 'Matches won by the length of the race: ' + names(sides), 'ps-lengths');
		shown.forEach(({ l, v }, i) => {
			v.forEach((x, k) => {
				if (!x.n) return;
				const p = x.won / x.n, len = Math.max(p * h, 2), bx = i * step + 6 + k * bw;
				svg.append(titled(svgEl('rect', { x: r1(bx), y: r1(base - len), width: r1(bw - 2), height: r1(len), rx: 3, class: 'ps-won is-' + sides[k].tone, 'fill-opacity': r1(0.4 + 0.6 * p) }),
					(sides.length > 1 ? sides[k].name + ', ' : '') + 'races ' + l.name + ': ' + x.won + ' of ' + x.n + ' matches won'));
				svg.append(svgEl('text', { x: r1(bx + (bw - 2) / 2), y: r1(base - len - 4), 'text-anchor': 'middle', class: 'ps-count is-' + sides[k].tone }, Math.round(p * 100) + '%'));
			});
			svg.append(svgEl('text', { x: r1(i * step + step / 2), y: base + 14, 'text-anchor': 'middle', class: 'pg-tick' }, l.name));
			svg.append(svgEl('text', { x: r1(i * step + step / 2), y: base + 26, 'text-anchor': 'middle', class: 'pg-tick' }, v.map((x) => x.n).join(' | ') + (v.every((x) => x.n === 1) ? ' match' : ' matches')));
			hint(hit(svg, 'rect', { x: r1(i * step), y: 0, width: r1(step), height: H, rx: 3 }), () => ({
				head: 'Races ' + l.name,
				lines: v.map((x, k) => [...who(sides[k], sides), { text: x.won + ' of ' + x.n, tone: x.n ? sides[k].tone : 'muted' }, ' matches won']),
				rows: sides.flatMap((s, k) => matchRows(s, ofIds(v[k].ms)))
			}), 'Races ' + l.name);
		});
		return svg;
	}

	// ─── 18 Where they play ───
	// Each club they have played at, with their frames there and the share won; the
	// one they play at most is filled, theirs. A league with several venues names
	// no one club, so its nights are left out here. Two players: a bar each.
	function clubs(sides) {
		const m = new Map();
		sides.forEach((s, k) => {
			const where = new Map(s.matches.filter((x) => x.venues && x.venues.length === 1).map((x) => [x.match_id, x.venues[0]]));
			for (const f of s.frames) {
				const v = where.get(f.match_id);
				if (!v) continue;
				if (!m.has(v.id)) m.set(v.id, { v, of: sides.map(() => ({ won: 0, n: 0, ids: new Set() })) });
				m.get(v.id).of[k].ids.add(f.match_id);
				m.get(v.id).of[k].n++;
				if (f.won) m.get(v.id).of[k].won++;
			}
		});
		if (!m.size) return null;
		const rows = [...m.values()].sort((a, b) => b.of.reduce((x, o) => x + o.n, 0) - a.of.reduce((x, o) => x + o.n, 0)).slice(0, 6);
		const homes = sides.map((s, k) => rows.reduce((best, r) => (r.of[k].n > (best ? best.of[k].n : 0) ? r : best), null));
		const box = node('div', 'ps-clubs' + (sides.length > 1 ? ' is-two' : ''));
		for (const r of rows) {
			const row = node('div', 'ps-club');
			const mark = node('span', 'ps-club-mark');
			const home = sides.map((s, k) => homes[k] === r);
			if (home.some(Boolean)) mark.classList.add('is-home', 'is-' + sides[home.indexOf(true)].tone);
			const words = node('span', 'ps-club-words');
			words.append(node('b', null, r.v.name), node('span', 'muted', r.of.map((o) => o.n).join(' | ') + ' frames' + (home.some(Boolean) && sides.length === 1 ? ' · home' : '')));
			const bars = node('span', 'ps-club-bars');
			const vals = node('span', 'ps-club-vals');
			r.of.forEach((o, k) => {
				const track = node('i', 'ps-club-track');
				const bar = node('i', 'ps-club-bar is-' + sides[k].tone);
				bar.style.width = (o.n ? 100 * o.won / o.n : 0) + '%';
				track.append(bar);
				bars.append(track);
				vals.append(node('b', 'is-' + sides[k].tone, o.n ? pct(o.won, o.n) + '%' : '–'));
			});
			row.append(mark, words, bars, vals);
			hint(row, () => ({
				head: r.v.name,
				lines: r.of.map((o, k) => [...who(sides[k], sides), o.n ? { text: pct(o.won, o.n) + '%', tone: sides[k].tone } : { text: 'not played here', tone: 'muted' }, o.n ? ', ' + o.won + ' of ' + o.n + ' frames won' : '']),
				rows: sides.flatMap((s, k) => matchRows(s, r.of[k].ids))
			}), r.v.name);
			box.append(row);
		}
		return box;
	}
	// League nights at home and away: their frames won with their team at home or
	// away. [{ name, vals: [{ won, n }] }]
	function homeAway(sides) {
		const rows = [{ name: 'Home', side: 'home' }, { name: 'Away', side: 'away' }].map((r) => ({ name: r.name, vals: sides.map((s) => {
			const ids = new Set(s.matches.filter((m) => m.team_match && m.status === 'complete' && m.my_side === r.side).map((m) => m.match_id));
			const fs = s.frames.filter((f) => ids.has(f.match_id));
			return { n: fs.length, won: fs.filter((f) => f.won).length };
		}) }));
		return rows.some((r) => r.vals.some((v) => v.n)) ? rows : null;
	}

	// ─── 19 Time at the table ───
	// How long their frames take, in 3-minute steps, each bar its frames with the
	// share they won in their colour; their middle length dashed and the field's
	// yellow. Only frames scored live have a length. A frame's time is both
	// players': "wins the quick ones" is fair, "plays slowly" is not.
	const BIN = 3, BINS = 10;
	function tableTime(sides, fieldSecs) {
		const lens = sides.map((s) => played(s.frames).filter((f) => f.secs > 0));
		if (!lens.some((l) => l.length >= 3)) return null;
		const bins = lens.map((l) => {
			const b = [];
			for (let i = 0; i < BINS; i++) b.push({ n: 0, won: 0 });
			for (const f of l) { const i = Math.min(BINS - 1, Math.floor(f.secs / 60 / BIN)); b[i].n++; if (f.won) b[i].won++; }
			return b;
		});
		const most = Math.max(...bins.flat().map((b) => b.n));
		const W = 360, H = 150, x0 = 4, x1 = W - 4, base = 118, h = 96;
		const step = (x1 - x0) / BINS, bw = (step - 4) / sides.length;
		const X = (mins) => x0 + Math.min(mins / BIN, BINS) * step;
		const svg = picture(W, H, 'How long ' + names(sides) + '’s frames take', 'ps-time');
		bins.forEach((b, k) => b.forEach((x, i) => {
			if (!x.n) return;
			const bx = x0 + i * step + 2 + k * bw, len = x.n / most * h, wl = x.won / most * h;
			svg.append(titled(svgEl('rect', { x: r1(bx), y: r1(base - len), width: r1(bw - 1), height: r1(len), rx: 2, class: 'ps-lost' }),
				(sides.length > 1 ? sides[k].name + ', ' : '') + (i === BINS - 1 ? i * BIN + ' minutes or more' : i * BIN + '–' + (i + 1) * BIN + ' minutes') + ': ' + x.won + ' of ' + x.n + ' won'));
			if (wl) svg.append(svgEl('rect', { x: r1(bx), y: r1(base - wl), width: r1(bw - 1), height: r1(wl), rx: 2, class: 'ps-won is-' + sides[k].tone }));
		}));
		for (let i = 0; i < BINS; i++) {
			if (!bins.some((b) => b[i].n)) continue;
			const said = i === BINS - 1 ? i * BIN + ' minutes or more' : i * BIN + '–' + (i + 1) * BIN + ' minutes';
			hint(hit(svg, 'rect', { x: r1(x0 + i * step), y: 0, width: r1(step), height: base + 2, rx: 3 }), () => ({
				head: 'Frames of ' + said,
				lines: bins.map((b, k) => [...who(sides[k], sides), { text: b[i].won + ' of ' + b[i].n, tone: b[i].n ? sides[k].tone : 'muted' }, ' won'])
			}), said);
		}
		svg.append(svgEl('line', { x1: x0, y1: base, x2: x1, y2: base, class: 'pg-grid' }));
		for (let i = 0; i < BINS; i += 1) svg.append(svgEl('text', { x: r1(x0 + i * step), y: base + 13, 'text-anchor': i ? 'middle' : 'start', class: 'pg-tick' }, String(i * BIN)));
		svg.append(svgEl('text', { x: x1, y: H - 2, 'text-anchor': 'end', class: 'pg-tick' }, 'minutes a frame'));
		const mids = lens.map((l) => (l.length ? quantile(l.map((f) => f.secs / 60), 0.5) : null));
		let labelY = 8;
		mids.forEach((m, k) => {
			if (m === null) return;
			svg.append(svgEl('line', { x1: r1(X(m)), y1: 4, x2: r1(X(m)), y2: base, class: 'ps-avg is-' + sides[k].tone }));
			svg.append(svgEl('text', { x: r1(X(m) + 3), y: labelY, class: 'ps-avg-said is-' + sides[k].tone }, (sides.length > 1 ? sides[k].name : 'theirs') + ' ' + m.toFixed(1)));
			labelY += 12;
		});
		if (fieldSecs) {
			const f = fieldSecs / 60;
			svg.append(svgEl('line', { x1: r1(X(f)), y1: 4, x2: r1(X(f)), y2: base, class: 'pg-median ps-field' }));
			svg.append(svgEl('text', { x: r1(X(f) + 3), y: labelY, class: 'ps-field-said' }, 'the field ' + f.toFixed(1)));
		}
		const box = node('div', 'ps-block');
		box.append(svg);
		// The quick ones and the slow ones: their quicker half of frames against the slower
		const line = node('p', 'ps-line');
		line.append('Won ');
		sides.forEach((s, k) => {
			const l = lens[k], m = mids[k];
			if (k) line.append(' | ');
			if (m === null || l.length < 4) { line.append(node('b', 'muted', '–')); return; }
			const quick = l.filter((f) => f.secs / 60 <= m), slow = l.filter((f) => f.secs / 60 > m);
			line.append(node('b', 'is-' + s.tone, pct(quick.filter((f) => f.won).length, quick.length) + '% of the quicker half, ' + pct(slow.filter((f) => f.won).length, slow.length) + '% of the slower'));
		});
		box.append(line);
		return box;
	}
	// The facts under it, a player each: frames with a length, their middle length
	// in minutes, and frames ended after 22:00 and before 04:00 by the phone's
	// clock with the share won. [{ n, mid, late: { won, n } }]
	function timeFacts(sides) {
		return sides.map((s) => {
			const l = played(s.frames).filter((f) => f.secs > 0);
			const late = played(s.frames).filter((f) => { const h = new Date(f.at).getHours(); return h >= 22 || h < 4; });
			return { n: l.length, mid: l.length ? quantile(l.map((f) => f.secs / 60), 0.5) : null, late: { n: late.length, won: late.filter((f) => f.won).length } };
		});
	}

	return { streaks, breakSplit, breakGoes, raceOf, winFrom, scorelines, through, rivals, beatBetter, tournaments, leagueNights, places, games, lengths, clubs, homeAway, tableTime, timeFacts, expect };
})();
