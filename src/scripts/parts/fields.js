// The tiles under the banner and the drawings the new UI shows a choice by
// (docs/design/in-place-editing.md §2: "Tiles under the banner", "Picture
// choices", "Grey drawing"): a discipline's rack, a format drawn small in grey,
// a team size's picture, a win condition's figure and words, and the row of
// tiles itself. Moved word for word from the create sandbox
// (scripts/sandbox-create.js, 4 Dec, docs/design/competition-page.md step 1),
// which now calls them as every page does. Load after match-settings.js,
// competition-settings.js and parts/common.js; its styles are parts.css.
//
//   TDCFields.tiles(box, [{ key, picture, words, said, open }])   open: null for
//       someone who cannot change it (the tile shown, not pressed)
//   TDCFields.rack(discipline), formatDrawing(format), sizePicture(n),
//   winPicture(rule), winWords(rule)   rule = { win_type, target, minutes }
//   TDCFields.TYPE, typePicture(type), typeChoice(types, value, onChange)
//       a match's type: singles, doubles, scotch_doubles, team
//   TDCFields.matchDrawing({ type, size, target, state, seats, names })   a
//       scorecard drawn small, in formatDrawing's grey lines (an element)
const TDCFields = (() => {
	'use strict';

	/* ---------- The disciplines (UV, 4 Dec) ----------
	   A rack is its balls in their frame, apex up, row by row: s a ball in solid
	   green, o a ball drawn as its outline, g the ball the game is won on, grey.
	   8-ball and blackball share the fifteen-ball triangle, always as UV set it
	   (4 Dec: "for 8-ball and black-ball, the rack should always be: A / AB /
	   B8A / ABAB / BAABA", then "B on first ball"), A solid and B an outline,
	   seven of each, the 8 (the black) grey; 9-ball is its diamond, the 9 in the
	   middle; 10-ball its four-row triangle, the 10 in the middle of the third
	   row. The 9 and the 10 grey as the 8 is (Claude's, from UV's 8-ball), every
	   other ball solid (UV, 4 Dec: "For 9 and 10 ball, show all as filled dots
	   excapt the current grey dot"). */
	const RACK15 = ['o', 'so', 'ogs', 'soso', 'ossos'];
	const RACKS = {
		'8ball': { shape: 'triangle', rows: RACK15 },
		'9ball': { shape: 'diamond', rows: ['s', 'ss', 'sgs', 'ss', 's'] },
		'10ball': { shape: 'triangle', rows: ['s', 'ss', 'sgs', 'ssss'] },
		blackball: { shape: 'triangle', rows: RACK15 },
		// Snooker's reds (17 Dec), and the other sports' one ball
		snooker: { shape: 'triangle', rows: ['s', 'ss', 'sss', 'ssss', 'sssss'] },
		ten_red: { shape: 'triangle', rows: ['s', 'ss', 'sss', 'ssss'] },
		six_red: { shape: 'triangle', rows: ['s', 'ss', 'sss'] },
		padel: { shape: 'diamond', rows: ['s'] },
		ea_fc: { shape: 'diamond', rows: ['o'] },
		efootball: { shape: 'diamond', rows: ['o'] },
	};
	// In the rack's own units: a ball's radius, the distance between the centres of
	// balls side by side (a little more than touching, so each reads as a dot), how
	// far the frame stands out from the outer balls' centres, an outline ball's
	// line (its outside the size of a solid ball), and the box every rack is
	// centred in, so each discipline's balls are the same size
	const BALL_R = 1, BALL_D = 2.4, ROW_H = BALL_D * Math.sqrt(3) / 2, FRAME_OUT = 1.35, RING = 0.4, RACK_BOX = 13;
	function rackSvg(rack) {
		const balls = [];
		rack.rows.forEach((row, i) => [...row].forEach((kind, j) => balls.push({ kind, x: (j - (row.length - 1) / 2) * BALL_D, y: i * ROW_H })));
		// The frame: FRAME_OUT out from the outer balls' centres all round, so its
		// corners are rounded, each an arc round its corner ball (UV, 4 Dec: "rounded
		// corners on the rack please"). The corners' centres clockwise from the apex.
		const wide = (Math.max(...rack.rows.map((r) => r.length)) - 1) * BALL_D, last = (rack.rows.length - 1) * ROW_H;
		const pts = rack.shape === 'diamond' ? [[0, 0], [wide / 2, last / 2], [0, last], [-wide / 2, last / 2]] : [[0, 0], [wide / 2, last], [-wide / 2, last]];
		const f = (v) => String(+v.toFixed(3));
		// Each side's outward normal (clockwise on screen, y down: its direction turned a quarter left)
		const out = pts.map((a, i) => {
			const b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
			return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
		});
		const at = (p, nrm) => f(p[0] + nrm[0] * FRAME_OUT) + ' ' + f(p[1] + nrm[1] * FRAME_OUT);
		// One ball (padel's, a game's: no rack) has no sides: its frame is a ring round it
		const R = FRAME_OUT;
		const d = balls.length === 1 ? 'M' + -R + ' 0A' + R + ' ' + R + ' 0 1 1 ' + R + ' 0A' + R + ' ' + R + ' 0 1 1 ' + -R + ' 0Z'
			: pts.map((p, i) => (i ? 'L' : 'M') + at(p, out[(i + pts.length - 1) % pts.length]) +
				'A' + FRAME_OUT + ' ' + FRAME_OUT + ' 0 0 1 ' + at(p, out[i])).join('') + 'Z';
		const dy = -last / 2;   // the frame's top is the apex's arc and its foot the last row's, each FRAME_OUT out
		return '<svg class="mg-rack" viewBox="' + [-RACK_BOX / 2, -RACK_BOX / 2, RACK_BOX, RACK_BOX].join(' ') + '" aria-hidden="true" focusable="false">' +
			'<g transform="translate(0 ' + f(dy) + ')"><path class="mg-rack-frame" d="' + d + '"/>' +
			balls.map((b) => '<circle class="mg-ball is-' + b.kind + '" cx="' + f(b.x) + '" cy="' + f(b.y) + '" r="' + (b.kind === 'o' ? BALL_R - RING / 2 : BALL_R) + '"/>').join('') +
			'</g></svg>';
	}
	const rackOf = (key) => {
		if (!RACKS[key]) throw new Error('there is no rack drawn for the discipline "' + key + '".');
		return RACKS[key];
	};

	/* ---------- A format drawn small in grey (UV, 4 Dec) ----------
	   "show, in simple grey, a bracket preview view of the format (like the
	   tournament bracket or the league round-robin style tables)". The
	   preview's parts, in its own units: a match is a box, SLOT_W by SLOT_H,
	   with no line across it (UV, 4 Dec: "remove the seperators in each card on
	   format view"); SLOT_GAP between two matches in a round, ROUND_GAP between
	   rounds (where the lines from two matches meet and go on to the next), each
	   line's corners rounded by up to TURN (UV, 4 Dec: "rounded corners on
	   progression lines"). A table is a name column NAME_W wide and a square CELL
	   for each player. */
	const SLOT_W = 44, SLOT_H = 16, SLOT_GAP = 8, ROUND_GAP = 18, TURN = 4, NAME_W = 34, CELL = 13;
	const fmtN = (v) => String(+v.toFixed(2));
	const slot = (x, y) => '<rect x="' + fmtN(x) + '" y="' + fmtN(y) + '" width="' + SLOT_W + '" height="' + SLOT_H + '" rx="3"/>';
	const colX = (x0, r) => x0 + r * (SLOT_W + ROUND_GAP);
	// Lines from the matches at the left of a round (their tops at ys, in the
	// column whose right edge is at fromX) into one match at x, top y: across, down
	// or up to the meeting point halfway, then across into it, each bend rounded
	// (by less where the line moves less than two TURNs up or down)
	function feed(fromX, ys, x, y) {
		const mid = x - ROUND_GAP / 2, to = y + SLOT_H / 2;
		return '<path d="' + ys.map((t) => {
			const from = t + SLOT_H / 2, dy = to - from, s = Math.sign(dy), r = Math.min(TURN, Math.abs(dy) / 2, ROUND_GAP / 2);
			if (!s) return 'M' + fmtN(fromX) + ' ' + fmtN(from) + 'H' + fmtN(x);
			return 'M' + fmtN(fromX) + ' ' + fmtN(from) + 'H' + fmtN(mid - r) + 'Q' + fmtN(mid) + ' ' + fmtN(from) + ' ' + fmtN(mid) + ' ' + fmtN(from + s * r) +
				'V' + fmtN(to - s * r) + 'Q' + fmtN(mid) + ' ' + fmtN(to) + ' ' + fmtN(mid + r) + ' ' + fmtN(to) + 'H' + fmtN(x);
		}).join('') + '"/>';
	}
	// A knockout from n first-round matches at x0, y0: each round's match level
	// with the middle of the two it follows, the last the final. Returns its
	// drawing, its right edge and foot, and the final's top.
	function knockout(n, x0, y0) {
		let rounds = [Array.from({ length: n }, (_, i) => y0 + i * (SLOT_H + SLOT_GAP))], d = '';
		while (rounds[rounds.length - 1].length > 1) {
			const ys = rounds[rounds.length - 1], next = [];
			for (let i = 0; i < ys.length; i += 2) next.push((ys[i] + ys[i + 1]) / 2);
			rounds.push(next);
		}
		rounds.forEach((ys, r) => ys.forEach((y, i) => {
			d += slot(colX(x0, r), y);
			if (r) d += feed(colX(x0, r - 1) + SLOT_W, rounds[r - 1].slice(2 * i, 2 * i + 2), colX(x0, r), y);
		}));
		const last = rounds.length - 1;
		return { d, right: colX(x0, last) + SLOT_W, bottom: y0 + n * (SLOT_H + SLOT_GAP) - SLOT_GAP, finalX: colX(x0, last), finalY: rounds[last][0] };
	}
	// A round robin's table for n players at x0, y0, as a league's cross table:
	// a row and a column for each, the names down the left and across the top
	// (a short line for each), the squares where a player would meet themselves
	// filled
	function crossTable(n, x0, y0) {
		const w = NAME_W + n * CELL, h = (n + 1) * CELL;
		let d = '<rect x="' + fmtN(x0) + '" y="' + fmtN(y0) + '" width="' + fmtN(w) + '" height="' + fmtN(h) + '" rx="3"/><path d="';
		for (let i = 1; i <= n; i++) d += 'M' + fmtN(x0) + ' ' + fmtN(y0 + i * CELL) + 'h' + fmtN(w);
		for (let i = 0; i < n; i++) d += 'M' + fmtN(x0 + NAME_W + i * CELL) + ' ' + fmtN(y0) + 'v' + fmtN(h);
		for (let i = 1; i <= n; i++) d += 'M' + fmtN(x0 + 5) + ' ' + fmtN(y0 + (i + 0.5) * CELL) + 'h' + fmtN(NAME_W - 12);   // the names
		for (let i = 0; i < n; i++) d += 'M' + fmtN(x0 + NAME_W + i * CELL + CELL / 2) + ' ' + fmtN(y0 + 4) + 'v' + fmtN(CELL - 8);   // their numbers across the top
		d += '"/>';
		for (let i = 0; i < n; i++) d += '<rect class="is-fill" x="' + fmtN(x0 + NAME_W + i * CELL) + '" y="' + fmtN(y0 + (i + 1) * CELL) + '" width="' + CELL + '" height="' + CELL + '"/>';
		return { d, right: x0 + w, bottom: y0 + h };
	}
	// Each format small: single elimination, eight players to the final; double
	// elimination, the same with the losers' bracket under it (its first round
	// the first round's losers, then the second round's, to its final) and the
	// grand final between the two finals' winners; round robin, five players'
	// table; groups then knockout, two groups of four, then a knockout of the four
	// who come through; Swiss, four rounds of four matches, no lines between them,
	// as each round's pairs are made from the scores
	function formatSvg(key) {
		let d = '', w = 0, h = 0;
		if (key === 'single_elimination') {
			const k = knockout(4, 0, 0);
			d = k.d; w = k.right; h = k.bottom;
		} else if (key === 'double_elimination') {
			const top = knockout(4, 0, 0), ly = top.bottom + 3 * SLOT_GAP, l2 = ly + SLOT_H + SLOT_GAP;
			d = top.d;
			[ly, l2].forEach((y) => { d += slot(colX(0, 0), y) + slot(colX(0, 1), y) + feed(colX(0, 0) + SLOT_W, [y], colX(0, 1), y); });
			const l3 = (ly + l2) / 2;
			d += slot(colX(0, 2), l3) + feed(colX(0, 1) + SLOT_W, [ly, l2], colX(0, 2), l3);
			d += slot(colX(0, 3), l3) + feed(colX(0, 2) + SLOT_W, [l3], colX(0, 3), l3);
			const gf = (top.finalY + l3) / 2;
			d += slot(colX(0, 4), gf) + feed(top.finalX + SLOT_W, [top.finalY], colX(0, 4), gf) + feed(colX(0, 3) + SLOT_W, [l3], colX(0, 4), gf);
			w = colX(0, 4) + SLOT_W; h = l2 + SLOT_H;
		} else if (key === 'round_robin') {
			const t = crossTable(5, 0, 0);
			d = t.d; w = t.right; h = t.bottom;
		} else if (key === 'groups_knockout') {
			const a = crossTable(4, 0, 0), b = crossTable(4, 0, a.bottom + 2 * SLOT_GAP);
			const kh = 2 * SLOT_H + SLOT_GAP, k = knockout(2, a.right + 2 * ROUND_GAP, (b.bottom - kh) / 2);
			d = a.d + b.d + k.d; w = k.right; h = b.bottom;
		} else if (key === 'swiss') {
			for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) d += slot(colX(0, r), i * (SLOT_H + SLOT_GAP));
			w = colX(0, 3) + SLOT_W; h = 4 * (SLOT_H + SLOT_GAP) - SLOT_GAP;
		} else if (key === 'americano') {
			// Americano: rounds of two courts, each court a pair over a pair
			const court = 2 * SLOT_H + 3 * SLOT_GAP;
			for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) for (let i = 0; i < 2; i++) d += slot(colX(0, r), c * court + i * (SLOT_H + SLOT_GAP / 2));
			w = colX(0, 2) + SLOT_W; h = 2 * court - 3 * SLOT_GAP + SLOT_GAP / 2;
		} else {
			throw new Error('there is no preview drawn for the format "' + key + '".');
		}
		const pad = 2;
		return '<svg class="mg-format-preview" viewBox="' + [-pad, -pad, w + 2 * pad, h + 2 * pad].map(fmtN).join(' ') + '" role="img" aria-label="A preview of ' +
			TDCCompetitionDef.FORMAT[key].toLowerCase() + '">' + d + '</svg>';
	}

	/* ---------- A match's type (UV, 13 Dec) ----------
	   "1:1 matches can be made into a doubles match and a team match should be
	   players on a team but playing as individuals ... We need to update the
	   cards and icons to allow this". Two people for singles, two pairs for
	   doubles, the pairs with an arrow both ways under them for scotch doubles
	   (the partners take turns), two threes for a team match. */
	const TYPE = { singles: 'Singles', doubles: 'Doubles', scotch_doubles: 'Scotch Doubles', team: 'Team' };
	const head = (x, y, r) => 'M' + x + ' ' + (y - r) + 'A' + r + ' ' + r + ' 0 1 1 ' + x + ' ' + (y + r) + 'A' + r + ' ' + r + ' 0 1 1 ' + x + ' ' + (y - r);
	const pair = (y) => [32, 68].flatMap((x) => [head(x, y, 8), 'M' + (x - 16) + ' ' + (y + 27) + 'C' + (x - 16) + ' ' + (y + 16) + ' ' + (x - 8) + ' ' + (y + 12) + ' ' + x + ' ' + (y + 12) +
		'C' + (x + 8) + ' ' + (y + 12) + ' ' + (x + 16) + ' ' + (y + 16) + ' ' + (x + 16) + ' ' + (y + 27)]);
	const TYPE_WHO = {
		singles: () => TDCRing.ICONS.user.strokes,
		doubles: () => pair(42),
		scotch_doubles: () => pair(32).concat('M34 76L66 76', 'M41 69L34 76L41 83', 'M59 69L66 76L59 83'),
		team: () => TDCRing.ICONS.user.strokes.concat(head(24, 44, 7), head(76, 44, 7), 'M8 70C8 61 14 57 24 57M92 70C92 61 86 57 76 57')   // one behind each shoulder
	};
	const typePicture = (type) => {
		const who = '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + TYPE_WHO[type]().map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
		return '<span class="mg-rule-pair">' + who + '<span class="mg-rule-bar"></span>' + who + '</span>';
	};
	// The types offered, each its picture over its name, the chosen one ringed green
	function typeChoice(types, value, onChange) {
		const row = document.createElement('div');
		row.className = 'mg-sizes mg-plays mg-types';
		row.setAttribute('role', 'group');
		row.setAttribute('aria-label', 'Type of match');
		const paint = () => row.querySelectorAll('button').forEach((b) => { const on = b.dataset.type === value; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
		row.append(...types.map((type) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-size';
			b.dataset.type = type;
			b.dataset.noDots = '';
			b.innerHTML = typePicture(type) + '<span class="mg-size-name"></span>';
			b.lastElementChild.textContent = TYPE[type];
			b.addEventListener('click', () => { if (value === type) return; value = type; paint(); onChange(type); });
			return b;
		}));
		paint();
		return row;
	}

	/* ---------- A scorecard drawn small in grey (UV, 13 Dec; as the real one, 14 Dec) ----------
	   "the scorecard preview should be in the style of the actual scorecards. We
	   should show the essential elements that make up each scorecard ... including
	   text that we already know"; "In the teams one, we show the team session
	   format"; "All previews should remain in the current grey outline style and
	   should have a card around the preview". One or two a side: the match page's
	   stage (match.js, renderNewStage) without what waits on the rules, the names,
	   a square a frame needed beside each score, then a row a side of every frame.
	   A team match: its Session 1 (league-card.js, sessionBlock), everybody
	   against the player opposite, the lag's switch over the win's, the totals.
	   type; size, a team's players a side; target, frames to win; seats { home,
	   away }, the players in, each place over them empty; names { home, away },
	   a team match's teams; state, a demo's: its frames as tdc_demo_make plays
	   them, the empty places made up. → the element */
	const MOST_COLUMNS = 9;   // the frames a phone's width holds, the latest of them as on the stage
	function matchDrawing({ type, size = 1, target = 5, state = null, seats = {}, names = {} }) {
		const team = type === 'team', n = team ? size : type === 'singles' ? 1 : 2, SIDES = ['home', 'away'];
		const part = (cls, ...inside) => { const s = document.createElement('span'); s.className = cls; s.append(...inside.map((x) => (typeof x === 'number' ? String(x) : x))); return s; };
		const inSeat = (side, i) => (seats[side] || [])[i] || null;
		const nameOf = (side, i) => (inSeat(side, i) || { display_name: 'Player' }).display_name;
		const faceOf = (side, i) => {
			const p = inSeat(side, i), made = !!state && state !== 'blank';
			return part('mg-sc-face' + (p || made ? '' : ' is-empty'), p ? TDCParts.face(null, p.display_name).textContent : '');
		};
		const square = (on) => part('mg-sc-sq' + (on ? ' is-fill' : ''));
		// Who won each frame played, in order
		const all = team ? n * n : 2 * target - 2, over = state === 'completed';
		const played = over ? Math.max(1, all) : state === 'running' ? Math.max(1, team ? Math.floor(all * 2 / 5) : 2 * target - 5) : 0;
		const won = Array.from({ length: played }, (_, i) => (team ? [1, 2, 4].includes((i + 1) % 5) : i + 1 === played || i % 2 === 0) ? 'home' : 'away');
		const score = (side, frames = won) => frames.filter((w) => w === side).length;

		const card = part('mg-match-preview' + (team ? ' is-team' : ''));
		card.setAttribute('role', 'img');
		card.setAttribute('aria-label', 'A preview of the scorecard, ' + TYPE[type].toLowerCase());
		if (team) {
			const session = won.slice(0, n), flick = (letter, side) => part('mg-sc-switch', ...['home', null, 'away'].map((at) =>
				part('mg-sc-stop' + (at === side ? ' is-on' + (side ? ' is-fill' : '') : ''), at ? letter : part('mg-sc-dot'))));
			card.append(part('mg-sc-title', 'Session 1'), part('mg-sc-teams', ...SIDES.map((side) => part('mg-sc-team', names[side] || TYPE.team))));
			for (let i = 0; i < n; i++) {
				const who = (side) => part('mg-sc-who is-' + side, part('mg-sc-head', part('mg-sc-seat', (side === 'home' ? 'H' : 'A') + (i + 1)), faceOf(side, i)), part('mg-sc-name', nameOf(side, i)));
				card.append(part('mg-sc-row', who('home'), part('mg-sc-switches', flick('L', null), flick('W', session[i] || null)), who('away')));
			}
			card.append(part('mg-sc-totals', ...SIDES.map((side) => part('mg-sc-total', 'Total', part('mg-sc-figure', score(side, session))))));
			return card;
		}
		const seated = Array.from({ length: n }, (_, i) => i);
		const people = (side) => {
			const who = part('mg-sc-who', part('mg-sc-faces', ...seated.map((i) => faceOf(side, i))), ...seated.map((i) => part('mg-sc-name is-display', nameOf(side, i))));
			const p = n === 1 ? inSeat(side, 0) : null;
			if (p && p.full_name && p.full_name !== p.display_name) who.append(part('mg-sc-full', TDC.fullName(p.full_name, p.surname)));
			return who;
		};
		const t = Math.min(target, MOST_COLUMNS);   // past that the squares could not be told apart
		const scores = part('mg-sc-scores', ...SIDES.map((side) => part('mg-sc-score is-' + side,
			part('mg-sc-squares', ...Array.from({ length: t }, (_, i) => square(i < Math.round(score(side) * t / target)))),
			part('mg-sc-number' + (over && score(side) === target ? ' is-fill' : ''), score(side)))));
		scores.style.setProperty('--t', String(t));
		const slots = over ? played : 2 * target - 1, from = Math.max(0, Math.min(played + 1, slots) - MOST_COLUMNS);
		const history = part('mg-sc-history'), side3 = (cls, read) => part('mg-sc-col ' + cls, part('mg-sc-no'), part('mg-sc-cell', read('home')), part('mg-sc-time'), part('mg-sc-cell', read('away')));
		history.append(side3('is-names', (side) => seated.map((i) => nameOf(side, i)).join(' & ')));
		for (let i = from; i < Math.min(slots, from + MOST_COLUMNS); i++)
			history.append(part('mg-sc-col', part('mg-sc-no', i + 1), square(won[i] === 'home'), part('mg-sc-time', '0:00'), square(won[i] === 'away')));
		history.append(side3('is-scores', (side) => score(side)));
		card.append(part('mg-sc-people', people('home'), part('mg-sc-cross'), people('away')), scores, history);
		return card;
	}

	/* ---------- The win condition's figure (UV, 4 Dec) ----------
	   What the page's tile shows: the frames (the infinity sign for free play,
	   and for timed at 0, the clock alone), "–" for none, and under it the
	   name, a timed match's minutes after it. */
	const NUMBERLESS = { free_play: true };   // no frames to set
	const INFINITY = '<svg class="mg-win-inf" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
		'<path d="M12 12C10 9.3 8 8 6 8a4 4 0 0 0 0 8c2 0 4-1.3 6-4zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4z"/></svg>';
	const winPicture = (r) => NUMBERLESS[r.win_type] ? INFINITY : r.target ? String(r.target) :
		r.win_type === 'timed' ? INFINITY : '–';
	const winWords = (r) => (r.win_type === 'sets' ? 'Best of, in sets' : TDCMatchDef.WIN_CONDITION[r.win_type]) + (r.win_type === 'timed' ? ' · ' + r.minutes + 'm' : '');   // sets: the number over it is the sets

	// A team size's picture (UV, 4 Dec; ui-list 108): two people for one a side,
	// X:X for a team
	const sizePicture = (n) => (n === 1
		? '<span class="mg-rule-pair">' + TDCParts.ring('user') + '<span class="mg-rule-bar"></span>' + TDCParts.ring('user') + '</span>'
		: '<span class="mg-rule-number' + (n >= 10 ? ' is-wide' : '') + '">' + n + ':' + n + '</span>');

	/* ---------- The tiles (UV, 4 Dec) ----------
	   Under the banner a row of cards, each what is chosen and a tap opening its
	   pop-up card: its picture over its words (the look, a picture over its
	   words, Claude's, after the discipline cards'). picture: its drawing;
	   words: the name under it; said: what a screen reader hears; open: the tap,
	   or null where the one looking cannot change it (in-place-editing.md §3:
	   the tile looks the same, as the page is the same for everyone, but is not
	   pressed). */
	function tiles(box, list) {
		box.replaceChildren(...list.map(({ key, picture, words, said, open }) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-rule';
			b.dataset.rule = key;
			b.dataset.noDots = '';   // a tap waits on nothing
			b.innerHTML = '<span class="mg-rule-picture" aria-hidden="true">' + picture + '</span><span class="mg-rule-name" aria-hidden="true"></span>';
			b.querySelector('.mg-rule-name').textContent = words;
			b.setAttribute('aria-label', said);
			if (open) b.addEventListener('click', open);
			else { b.setAttribute('aria-disabled', 'true'); b.tabIndex = -1; }
			return b;
		}));
	}

	// An ordered row's handle: the six dots (docs/design/in-place-editing.md §2,
	// "Ordered rows"). Moved here word for word from competition.js on 7 Dec, so
	// the match page's lineup rows wear the same handle.
	const DRAG_DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';

	// A row dragged by its handle (the tournament's team screen, a league's and
	// New Match's doubles seats): the row follows the finger, the others make
	// room where it would go, and move(from, to) is told when it is let go; the
	// arrow keys move it one place. The rows are the box's .mg-member. Moved
	// here word for word from competition.js on 7 Dec.
	function dragRows(box, move, handle, row, from) {
		handle.addEventListener('pointerdown', (ev) => {
			if (ev.button > 0) return;
			ev.preventDefault();
			handle.setPointerCapture(ev.pointerId);
			const rows = [...box.querySelectorAll('.mg-member')];
			const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; });
			const y0 = ev.clientY;
			let to = from;
			row.classList.add('is-dragging');
			const follow = (e) => {
				const dy = e.clientY - y0, y = mids[from] + dy;
				row.style.transform = 'translateY(' + dy + 'px)';
				to = mids.filter((m, i) => i !== from && m < y).length;
				rows.forEach((r, i) => {
					if (i === from) return;
					const shift = i > from && i <= to ? mids[i - 1] - mids[i] : i < from && i >= to ? mids[i + 1] - mids[i] : 0;
					r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
				});
			};
			const drop = () => {
				handle.removeEventListener('pointermove', follow);
				handle.removeEventListener('pointerup', drop);
				handle.removeEventListener('pointercancel', drop);
				row.classList.remove('is-dragging');
				rows.forEach((r) => { r.style.transform = ''; });
				if (to !== from) move(from, to);
			};
			handle.addEventListener('pointermove', follow);
			handle.addEventListener('pointerup', drop);
			handle.addEventListener('pointercancel', drop);
		});
		handle.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(from, from + (e.key === 'ArrowUp' ? -1 : 1)); }
		});
	}

	return { rack: (key) => rackSvg(rackOf(key)), rackSvg, rackOf, formatDrawing: formatSvg, INFINITY, NUMBERLESS, winPicture, winWords, sizePicture, TYPE, typePicture, typeChoice, matchDrawing, tiles, DRAG_DOTS, dragRows };
})();
