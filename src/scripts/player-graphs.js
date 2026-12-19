// The profile's drawings (UV, 18 Dec: "Go on your first screens on a phone";
// the design canvas "Player profile: the stats upgrade", docs/systems/players.md,
// "The profile page"): the rating's line in the hero, Where you stand, Rating over
// time and the year of nights. The star has its own file (player-star.js).
//
// Every drawing takes one or two players ("sides"), each with its tone: "me" is
// green, "them" cream (UV, 18 Dec: on Compare one graph, each player in their own
// colour, never a graph a side). What is counted comes from tdc_player_profile's
// frames through TDCStar, so a number here is the star's number.
//
// Pure drawing: data in, an element out. Styles in player.css (.pg-*).

const TDCPlayerGraphs = (() => {
	const SVG = 'http://www.w3.org/2000/svg';
	const DAY = 86400000;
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
	// A day's key in the browser's own time: frames on one evening are one night
	const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
	const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
	const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame_no - b.frame_no);

	// ─── What a tapped mark says (TDCHint, UV 19 Dec) ───
	// The page gives the rows: look.match(m, tone, frames) a match, look.tour(t, tone)
	// a tournament (TDCParts.resultRow, as the tiles' lists). The drawings here and
	// in player-stats.js name what a mark stands for and which matches it involves.
	const look = { match: null, tour: null };
	const pctOf = (a, b) => (b ? Math.round(100 * a / b) + '%' : '–');
	// A player's name in their colour, when two are drawn
	const who = (s, sides) => (sides.length > 1 ? [{ text: s.name, tone: s.tone }, ': '] : []);
	// The rows for some of a player's matches, newest first, each with its frames
	function matchRows(s, ids) {
		const want = ids instanceof Set ? ids : new Set(ids);
		return s.matches.filter((m) => want.has(m.match_id))
			.sort((a, b) => (a.played_at < b.played_at ? 1 : a.played_at > b.played_at ? -1 : 0))
			.map((m) => look.match(m, s.tone, s.frames.filter((f) => f.match_id === m.match_id).sort((a, b) => a.frame_no - b.frame_no)));
	}
	// "Tue 3 Nov 2026": en-ZA would write "03"
	const dayWords = (t) => { const d = new Date(t); return d.toLocaleDateString('en-ZA', { weekday: 'short' }) + ' ' + d.getDate() + ' ' + d.toLocaleString('en-ZA', { month: 'short' }) + ' ' + d.getFullYear(); };

	// ─── The rating, day by day ───
	// The rating after each day they played, counted from every frame up to the end
	// of that day (TDCStar.rating on TDCStar.count): never stored. It starts where a
	// new player starts, on the day of their first frame.
	function ratingSeries(frames, set, spokes) {
		const all = frames.slice().sort(byTime);
		if (!all.length) return [];
		const start = TDCStar.rating(TDCStar.count([], set.walkovers), set, spokes);
		const points = [{ t: dayStart(new Date(all[0].at).getTime()), r: start }];
		for (let i = 0; i < all.length; i++) {
			const k = dayKey(all[i].at);
			if (i + 1 < all.length && dayKey(all[i + 1].at) === k) continue;
			const t = new Date(all[i].at).getTime();
			points.push({ t, r: TDCStar.rating(TDCStar.count(all.slice(0, i + 1), set.walkovers), set, spokes) });
		}
		return points;
	}
	// The rating as it stood at a time: the last point at or before it.
	function ratingAt(points, t) {
		let r = null;
		for (const p of points) { if (p.t <= t) r = p.r; else break; }
		return r;
	}

	// ─── The hero: the rating, how it moved in 30 days, and its line ───
	// points: ratingSeries; now: the rating now (the same number as the star's).
	function heroRate(points, now, tone) {
		const box = node('div', 'pg-rate is-' + tone);
		const num = node('span', 'pg-rate-num', now.toFixed(2));
		num.title = 'Rating, out of 10, from the star';
		num.setAttribute('aria-label', 'Rating ' + now.toFixed(2) + ' out of 10');
		box.append(num);
		const end = Date.now(), from = end - 30 * DAY;
		const before = ratingAt(points, from);
		const was = before === null ? (points.length ? points[0].r : now) : before;
		const moved = Math.round((now - was) * 100) / 100;
		const said = moved > 0 ? '▲ ' + moved.toFixed(2) + ' in 30 days' : moved < 0 ? '▼ ' + (-moved).toFixed(2) + ' in 30 days' : 'level for 30 days';
		box.append(node('span', 'pg-rate-moved' + (moved > 0 ? ' is-up' : ''), said));
		// The line: where it stood 30 days ago, every day since, and now
		const pts = [{ t: from, r: was }, ...points.filter((p) => p.t > from), { t: end, r: now }];
		const lo = Math.min(...pts.map((p) => p.r)), hi = Math.max(...pts.map((p) => p.r));
		const span = Math.max(hi - lo, 0.2);
		const W = 120, H = 30;
		const X = (t) => 2 + (t - from) / (end - from) * (W - 6);
		const Y = (r) => H - 3 - (r - lo) / span * (H - 6);
		const svg = picture(W, H, 'The rating over the last 30 days', 'pg-spark');
		svg.append(svgEl('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + r1(X(p.t)) + ',' + r1(Y(p.r))).join(' '), class: 'pg-line' }));
		svg.append(svgEl('circle', { cx: r1(X(end)), cy: r1(Y(now)), r: 2.6, class: 'pg-end' }));
		box.append(svg);
		return box;
	}

	// ─── Where you stand ───
	// Each spoke of the star as a line from 0 to 100%: the field's spread (the middle
	// half a grey block, its ends a thin line, the middle player yellow), UV's
	// standard the grey mark above, and each player a dot in their colour. On the
	// right, how far up the field they are. field: tdc_player_field's spokes (sorted
	// rates, no names); null while it could not be read.
	const FEW = 5;   // fewer players than this on a spoke and there is no spread to draw
	const quantile = (list, q) => {
		const at = (list.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
		return list[lo] + (list[hi] - list[lo]) * (at - lo);
	};
	// "Top 18%": the share of the field above them, their own place counted
	const top = (list, rate) => Math.max(1, Math.ceil(100 * (list.filter((v) => v > rate + 1e-9).length + 1) / (list.length + 1)));
	function stand(sides, field, set, spokes) {
		const W = 360, row = 46, x0 = 92, x1 = 286, head = 14;
		const H = head + spokes.length * row + (sides.length > 1 ? 8 : 0);
		const svg = picture(W, H, 'Where ' + sides.map((s) => s.name).join(' and ') + ' stand against the field', 'pg-stand');
		const X = (v) => x0 + v * (x1 - x0);
		svg.append(svgEl('text', { x: x0, y: 9, class: 'pg-tick' }, '0'), svgEl('text', { x: x1, y: 9, class: 'pg-tick', 'text-anchor': 'end' }, '100%'));
		spokes.forEach((s, i) => {
			const y = head + i * row + 22;
			const list = field && field[s.key] ? field[s.key] : [];
			const lines = s.short.split(' | ');
			svg.append(svgEl('text', { x: 0, y: lines.length > 1 ? y - 3 : y + 4, class: 'pg-label' }, lines[0] + (lines.length > 1 ? ' |' : '')));
			if (lines.length > 1) svg.append(svgEl('text', { x: 0, y: y + 11, class: 'pg-label' }, lines[1]));
			svg.append(svgEl('line', { x1: x0, y1: y, x2: x1, y2: y, class: 'pg-track' }));
			if (list.length >= FEW) {
				svg.append(svgEl('line', { x1: r1(X(list[0])), y1: y, x2: r1(X(list[list.length - 1])), y2: y, class: 'pg-spread' }));
				const q1 = X(quantile(list, 0.25)), q3 = X(quantile(list, 0.75));
				svg.append(svgEl('rect', { x: r1(q1), y: y - 8, width: r1(Math.max(q3 - q1, 2)), height: 16, rx: 3, class: 'pg-mid' }));
				const md = X(quantile(list, 0.5));
				svg.append(svgEl('line', { x1: r1(md), y1: y - 11, x2: r1(md), y2: y + 11, class: 'pg-median' }));
			}
			const sx = X(set.std[s.key] / 100);
			svg.append(svgEl('path', { d: `M${r1(sx - 4.5)},${y - 18}h9l-4.5,6z`, class: 'pg-std' }));
			const rates = sides.map((side) => TDCStar.spoke(side.counts, s, set));
			// The other player's dot under, yours on top
			sides.map((side, k) => [side, rates[k]]).reverse().forEach(([side, v]) => {
				if (v) svg.append(svgEl('circle', { cx: r1(X(v.raw)), cy: y, r: 6.5, class: 'pg-dot is-' + side.tone }));
			});
			sides.forEach((side, k) => {
				const v = rates[k];
				const ty = sides.length > 1 ? y - 3 + k * 14 : y + 4;
				const words = !v ? 'no data' : list.length >= FEW ? 'top ' + top(list, v.raw) + '%' : Math.round(v.raw * 100) + '%';
				svg.append(svgEl('text', { x: W, y: ty, 'text-anchor': 'end', class: 'pg-top is-' + (v ? side.tone : 'none') }, words));
			});
			// The row says its numbers: each player's chances, the field's spread, the standard
			TDCHint.on(TDCHint.hit(svg, 'rect', { x: 0, y: y - row / 2, width: W, height: row, rx: 4 }), () => ({
				head: s.label,
				lines: [
					[{ text: s.help, tone: 'muted' }],
					...sides.map((side, k) => {
						const v = rates[k];
						return [...who(side, sides), v ? { text: Math.round(v.raw * 100) + '%', tone: side.tone } : { text: 'no data', tone: 'muted' },
							v ? ', ' + v.n + ' of ' + v.d + (list.length >= FEW ? ' · top ' + top(list, v.raw) + '%' : '') : ''];
					}),
					list.length >= FEW ? 'The field: the middle half ' + Math.round(quantile(list, 0.25) * 100) + '–' + Math.round(quantile(list, 0.75) * 100) + '%, the middle player ' + Math.round(quantile(list, 0.5) * 100) + '%, among ' + list.length
						: list.length ? 'The field: ' + list.length + ' player' + (list.length === 1 ? '' : 's') + ', too few to draw' : '',
					'The standard: ' + set.std[s.key] + '%'
				].filter((l) => l !== '')
			}), s.label);
		});
		return svg;
	}

	// ─── Rating over time ───
	// Each player's rating day by day since their first frame, one line each in their
	// colour; every calendar year a band, every tournament a ring on the line and every
	// title a trophy (events: [{ t, title, tone }]), each line's peak named, the
	// rating a new player starts at dashed (its words in the key above the picture).
	function trend(sides, events, newRating) {
		const W = 360, H = 200, x0 = 26, x1 = W - 34, y0 = 18, y1 = 168;
		const all = sides.flatMap((s) => s.points);
		const end = Date.now();
		const from = Math.min(...all.map((p) => p.t), end - 30 * DAY);
		const rs = all.map((p) => p.r).concat(newRating);
		let lo = Math.floor((Math.min(...rs) - 0.2) * 2) / 2, hi = Math.ceil((Math.max(...rs) + 0.2) * 2) / 2;
		if (hi - lo < 1) hi = lo + 1;
		const X = (t) => x0 + (t - from) / Math.max(end - from, DAY) * (x1 - x0);
		const Y = (r) => y1 - (r - lo) / (hi - lo) * (y1 - y0);
		const svg = picture(W, H, 'The rating over time: ' + sides.map((s) => s.name).join(' and '), 'pg-trend');
		// The years, each a band, the label under it where there is room
		const y = new Date(from).getFullYear(), yEnd = new Date(end).getFullYear();
		for (let year = y; year <= yEnd; year++) {
			const a = Math.max(from, new Date(year, 0, 1).getTime()), b = Math.min(end, new Date(year + 1, 0, 1).getTime());
			if ((year - y) % 2 === 1) svg.append(svgEl('rect', { x: r1(X(a)), y: y0, width: r1(X(b) - X(a)), height: y1 - y0, class: 'pg-band' }));
			if (X(b) - X(a) >= 26) svg.append(svgEl('text', { x: r1((X(a) + X(b)) / 2), y: y1 + 16, 'text-anchor': 'middle', class: 'pg-tick' }, String(year)));
		}
		for (let g = Math.ceil(lo); g <= hi; g++) {
			svg.append(svgEl('line', { x1: x0, y1: r1(Y(g)), x2: x1, y2: r1(Y(g)), class: 'pg-grid' }));
			svg.append(svgEl('text', { x: x0 - 6, y: r1(Y(g) + 3.5), 'text-anchor': 'end', class: 'pg-tick' }, String(g)));
		}
		svg.append(svgEl('line', { x1: x0, y1: r1(Y(newRating)), x2: x1, y2: r1(Y(newRating)), class: 'pg-new' }));
		for (const s of sides) {
			if (!s.points.length) continue;
			const pts = s.points.concat({ t: end, r: s.points[s.points.length - 1].r });
			svg.append(svgEl('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + r1(X(p.t)) + ',' + r1(Y(p.r))).join(' '), class: 'pg-line is-' + s.tone }));
		}
		for (const e of events) {
			const s = sides.find((x) => x.tone === e.tone);
			const r = s ? ratingAt(s.points, e.t) : null;
			if (r === null || e.t < from) continue;
			if (e.title) svg.append(trophy(X(e.t), Y(r) - 12, s.tone));
			else svg.append(svgEl('circle', { cx: r1(X(e.t)), cy: r1(Y(r)), r: 3.2, class: 'pg-event is-' + s.tone }));
		}
		// Each line's value now at its end, two kept a line apart when they are close
		const ends = sides.filter((s) => s.points.length).map((s) => ({ s, y: Y(s.points[s.points.length - 1].r) + 4 }));
		if (ends.length === 2) {
			const [a, b] = ends[0].y <= ends[1].y ? ends : [ends[1], ends[0]];
			const gap = 17 - (b.y - a.y);
			if (gap > 0) { a.y -= gap / 2; b.y += gap / 2; }
		}
		sides.forEach((s) => {
			if (!s.points.length) return;
			const last = s.points[s.points.length - 1];
			svg.append(svgEl('circle', { cx: r1(X(end)), cy: r1(Y(last.r)), r: 4, class: 'pg-end is-' + s.tone }));
			svg.append(svgEl('text', { x: W, y: r1(ends.find((e) => e.s === s).y), 'text-anchor': 'end', class: 'pg-value is-' + s.tone }, last.r.toFixed(2)));
			let peak = s.points[0];
			for (const p of s.points) if (p.r > peak.r) peak = p;
			// The peak, named where it is not where they are now
			if (peak.r - last.r >= 0.05 && peak.r > newRating) {
				svg.append(svgEl('circle', { cx: r1(X(peak.t)), cy: r1(Y(peak.r)), r: 3.2, class: 'pg-end is-' + s.tone }));
				svg.append(svgEl('text', { x: r1(Math.min(Math.max(X(peak.t), x0 + 30), x1 - 30)), y: r1(Y(peak.r) - 8), 'text-anchor': 'middle', class: 'pg-peak is-' + s.tone }, 'peak ' + peak.r.toFixed(2)));
			}
		});
		// A tap on the line (UV, 19 Dec: "clicking on the rating over time line should
		// show events in a hint with results"): the day nearest the finger, on the
		// nearer line, ringed; the card says the rating after it, how the day moved
		// it, and the day's tournaments and matches with their results.
		const area = TDCHint.hit(svg, 'rect', { x: x0 - 6, y: 0, width: W - x0 + 6, height: y1 + 4 });
		area.setAttribute('data-hint-point', '');
		const pick = svgEl('circle', { cx: -20, cy: -20, r: 5, class: 'pg-pick' });
		svg.append(pick);
		TDCHint.on(area, (ev) => {
			const ctm = svg.getScreenCTM();
			if (!ctm) return null;
			const at = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
			let best = null;
			for (const s of sides) {
				s.points.forEach((p, i) => {
					if (!i) return;   // where they started, not a day played
					const dx = X(p.t) - at.x, dy = Y(p.r) - at.y, d = dx * dx + dy * dy * 0.25;
					if (!best || d < best.d) best = { s, p, i, d };
				});
			}
			if (!best) return null;
			const { s, p, i } = best;
			pick.setAttribute('cx', r1(X(p.t)));
			pick.setAttribute('cy', r1(Y(p.r)));
			pick.setAttribute('class', 'pg-pick is-' + s.tone);
			const k = dayKey(p.t);
			const day = s.frames.filter((f) => dayKey(f.at) === k);
			const won = day.filter((f) => f.won).length;
			const moved = Math.round((p.r - s.points[i - 1].r) * 100) / 100;
			const tours = events.filter((e) => e.tone === s.tone && e.ev && dayKey(e.t) === k);
			return {
				head: dayWords(p.t),
				lines: [[...who(s, sides), { text: p.r.toFixed(2), tone: s.tone },
					' ' + (moved > 0 ? '▲ ' + moved.toFixed(2) : moved < 0 ? '▼ ' + (-moved).toFixed(2) : 'level') + ' · frames ' + won + '–' + (day.length - won)]],
				rows: [...tours.map((e) => look.tour(e.ev, s.tone)), ...matchRows(s, new Set(day.map((f) => f.match_id)))],
				anchor: pick, lit: pick
			};
		}, 'Rating over time: tap a day to see it');
		return svg;
	}
	function trophy(x, y, tone) {
		const g = svgEl('g', { transform: `translate(${r1(x)},${r1(y)})`, class: 'pg-trophy is-' + tone });
		g.append(svgEl('path', { d: 'M-5,-6h10v3a5,5 0 0 1 -10,0z M0,4v3 M-3.5,7.5h7' }));
		return g;
	}

	// ─── The year: every night of the last 26 weeks ───
	// A day a square, a week a column (Monday at the top), as the night went: more
	// frames won than lost filled in the player's colour, more lost grey, level an
	// outline in their colour, no frames a faint outline. Two players: the square
	// split, the first player's half on top.
	const WEEKS = 26;
	function nights(frames) {
		const n = new Map();
		for (const f of frames) {
			const k = dayKey(f.at);
			const d = n.get(k) || { won: 0, lost: 0 };
			if (f.won) d.won++; else d.lost++;
			n.set(k, d);
		}
		return n;
	}
	function year(sides) {
		const cell = 11, gap = 2.6, x0 = 14, y0 = 14;
		const W = x0 + WEEKS * (cell + gap), H = y0 + 7 * (cell + gap) + 2;
		const svg = picture(W, H, 'Every night of the last 26 weeks: ' + sides.map((s) => s.name).join(' and '), 'pg-year');
		const today = dayStart(Date.now());
		const monday = today - ((new Date(today).getDay() + 6) % 7) * DAY;
		const first = monday - (WEEKS - 1) * 7 * DAY;
		const maps = sides.map((s) => nights(s.frames));
		const nightsHit = [];
		['M', 'W', 'F'].forEach((d, i) => svg.append(svgEl('text', { x: 0, y: y0 + i * 2 * (cell + gap) + 8.5, class: 'pg-tick' }, d)));
		let month = -1;
		for (let w = 0; w < WEEKS; w++) {
			const x = x0 + w * (cell + gap);
			const m = new Date(first + w * 7 * DAY).getMonth();
			if (m !== month) {
				month = m;
				if (w < WEEKS - 1) svg.append(svgEl('text', { x, y: 9, class: 'pg-tick' }, new Date(first + w * 7 * DAY).toLocaleString('en-ZA', { month: 'short' })));
			}
			for (let d = 0; d < 7; d++) {
				const t = first + (w * 7 + d) * DAY;
				if (t > today) continue;
				const y = y0 + d * (cell + gap);
				const k = dayKey(t + DAY / 2);
				const h = cell / sides.length;
				const halves = sides.map((s, i) => {
					const n = maps[i].get(k);
					const state = !n ? 'none' : n.won > n.lost ? 'won' : n.won < n.lost ? 'lost' : 'level';
					const r = svgEl('rect', { x: r1(x), y: r1(y + i * h), width: cell, height: r1(h - (sides.length > 1 && i === 0 ? 0.8 : 0)), rx: 2, class: 'pg-night is-' + state + ' is-' + s.tone });
					svg.append(r);
					return r;
				});
				// A night played says how it went and its matches (UV, 19 Dec)
				if (sides.some((s, i) => maps[i].get(k))) nightsHit.push({ x, y, k, t, halves });
			}
		}
		for (const n of nightsHit) {
			const said = dayWords(n.t);
			TDCHint.on(TDCHint.hit(svg, 'rect', { x: r1(n.x - gap / 2), y: r1(n.y - gap / 2), width: r1(cell + gap), height: r1(cell + gap), rx: 3 }), () => {
				const seen = new Set();
				return {
					head: said,
					lines: sides.map((s, i) => { const v = maps[i].get(n.k); return [...who(s, sides), v ? { text: v.won + '–' + v.lost, tone: s.tone } : { text: 'not played', tone: 'muted' }, v ? ' frames' : '']; }),
					rows: sides.flatMap((s) => matchRows(s, new Set(s.frames.filter((f) => dayKey(f.at) === n.k).map((f) => f.match_id))).filter((r, j, all) => {
						const id = r.getAttribute('href') || r.textContent;
						if (seen.has(id)) return false;
						seen.add(id);
						return true;
					})),
					lit: n.halves
				};
			}, said);
		}
		return svg;
	}

	return { ratingSeries, ratingAt, heroRate, stand, trend, year, nights, dayKey, look, who, pctOf, matchRows, dayWords };
})();
