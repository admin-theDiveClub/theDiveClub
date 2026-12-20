// The home page (UV, 12 Dec): the moving sport icons of /sandbox/manage/, as they
// are when that page opens. The drawing, the movement and the shadows are
// sport-icons.js's, played with the sandbox's own options; what is here is the row:
// every icon lying on its side, all as tall as the tallest, as long as fills the row.
// Where five to a row would be under LEAST they split into more rows, evenly (UV, 15 Dec:
// "always be in a row and should split into multiple rows evenly"): 3 and 2, then 2, 2
// and 1, then one each, as on a phone held upright.
// Each has its sport's name painted on its ground (UV, 15 Dec: "in grey, like table
// markings"), under the shadows and the dots, gone while it fills the screen (home.css).
//
// A tap on one fills the screen with it (UV, 12 Dec: "the animation stretches to
// fill the screen", turning upright as it goes where the screen is taller than it is
// wide: "let the rotate and scale happen at the same time"), and the game plays on.
// The court and the field grow until one side meets the screen's, then the other is
// stretched to meet it; the tables and the track are stretched alone, so their
// pockets and its width stay as they are in the row (UV, 12 Dec). A table's scale
// is set by its balls, in the row as well (UV: "let the pockets be proportional to the
// ball size", "go with 2x ball size"): a ball is always the same size, so a pocket is too. Everything else on the page
// fades away, and nothing scrolls. Another tap, or Escape, puts it back the same
// way. Its lines and dots stay the thickness they are. At once under less motion.
// A finger pulls it down to close too, as it does a pop-up card (UV, 15 Dec: "swipe down
// to close, like pop-ups"), everything on the table coming with it (pulled).
//
// Once the pool table fills the screen, a card for each kind of event fades in on its
// cloth (UV, 12 Dec: "cards for each type of scorecard and event that we have"; "the
// cards should be 'on the cloth', under the animation"), drawn as the competition
// page's four tiles (parts.css, .mg-rule), in the table's baulk: a row, or on a table
// lying down a column (UV, 12 Dec). What stands up and the balls (the icon's
// lifted layer) are held over them meanwhile. Each opens its pop-up (UV, 12 Dec;
// parts/new-event.js); the other sports' come later (CARDS). Between them the table is
// empty: the affiliate clubs in its upper half were taken off (UV, 18 Dec: "The affiliate
// clubs no longer apply directly in each sport"), then the feed in its lower (UV, 18 Dec).
// At the table's far end, past the cross, four more: Players, Tournaments, Leagues, Coaching and Officials (UV, 12 Dec),
// each opening a pop-up (parts/find.js). No card links straight to a page (UV, 13 Dec).
(() => {
	'use strict';
	// Every load starts at the top (UV, 14 Dec): the browser would put back where it was
	// scrolled to on a reload or a Back, and a page kept whole (pageshow) is as it was left
	history.scrollRestoration = 'manual';
	const toTop = () => scrollTo({ top: 0, left: 0, behavior: 'instant' });
	toTop();
	addEventListener('pageshow', (e) => { if (e.persisted) toTop(); });
	const AREA = 'Home';
	const TIME = 800;   // ms, as the sandbox's banner
	const TABLES = ['cue_sports', 'snooker'], TRACK = 'racing';   // stretched, never grown
	const LEAST = 200;   // px, an icon's length before the row is split
	const POCKET = 2;   // a pocket's width, in balls (UV, 12 Dec)
	const statusEl = document.getElementById('home-status');
	const step = document.getElementById('home-step');
	const list = document.getElementById('home-sports');
	const room = document.getElementById('home-room');
	const cards = document.getElementById('home-cards');
	const over = document.getElementById('home-over');   // what lies over the cards

	const lessMotion = () => (typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches);
	const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
	const lerp = (a, b, t) => a + (b - a) * t;
	// fn(eased 0..1) each frame for ms
	const tween = (ms, fn) => new Promise((done, fail) => {
		const t0 = performance.now();
		const tick = (now) => {
			try {
				const t = Math.max(0, Math.min(1, (now - t0) / ms));
				fn(ease(t));
				if (t < 1) requestAnimationFrame(tick); else done();
			} catch (e) { fail(e); }
		};
		requestAnimationFrame(tick);
	});

	let svgs = [];
	const iconOf = new WeakMap();   // each icon's box in the row: { turn, full, px, pad, width, height, stretch, across }
	let full = null;                // the one filling the screen: { btn, svg, frame, rest, fades }
	let busy = false, stale = false;

	// A table's scale: a corner pocket POCKET times as wide as a ball is drawn
	const tablePx = (m) => m.px * POCKET * TDCSportIcons.ball / (TDCSportIcons.pocket * m.unit);
	// Each stood upright at its size to be measured, then all laid down at the
	// tallest one's height
	function lay() {
		const gap = parseFloat(getComputedStyle(list).columnGap);
		let rows = 0, each, size;
		do {
			each = Math.ceil(svgs.length / ++rows);
			size = Math.floor((list.clientWidth + gap) / each - gap);
		} while (size < LEAST && each > 1);
		step.style.setProperty('--si-size', size + 'px');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		const height = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
		svgs.forEach((svg) => {
			const m = TDCSportIcons.measure(svg), table = TABLES.includes(svg.dataset.sport);
			const box = { turn: 90, full: table, px: table ? tablePx(m) : m.px, pad: m.pad, width: m.px, height };
			iconOf.set(svg, Object.assign(box, TDCSportIcons.shape(svg, box)));
			svg.parentElement.querySelector('.home-name').style.bottom = parseFloat(svg.style.height) / 2 - TDCSportIcons.foot(svg) + 'px';
		});
		if (full) {
			pulled(0);
			hold();
			show(filled(full.svg), middle());
			if (CARDS[full.svg.dataset.sport]) fitCards();
		}
	}

	// ─── One, filling the screen ───

	// Each sport's cards, by its icon's key: { key (TDCNewEvent's), words, picture }, a
	// <br> where the words break in a narrow card (home.css). The bracket and the
	// shield are what tournaments and leagues wear on the Matches page
	const WHISTLE = '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="M40 40L74 40L74 51L55 51A16 16 0 1 1 40 40"/><path d="M40 51A5 5 0 1 1 40 61A5 5 0 1 1 40 51"/><path d="M50 33L50 27M60 33L63 28M40 33L37 28"/></svg>';
	// The same four for every sport with rules (17 Dec: snooker, padel and soccer),
	// each pop-up starting from its sport's (TDCNewEvent.open, TDCMatchDef.rulesFor)
	const FOUR = [
		{ key: 'singles', words: 'New 1 : 1 <br>Match', picture: TDCFields.typePicture('singles') },
		{ key: 'teams', words: 'New Team <br>Match', picture: TDCFields.typePicture('team') },
		{ key: 'tournaments', words: 'Run a <br>Tournament', picture: TDCParts.ring('bracket') },
		{ key: 'leagues', words: 'Run a <br>League', picture: TDCParts.ring('shield') }
	];
	const CARDS = Object.fromEntries(Object.keys(TDCMatchDef.SPORTS).map((sport) => [sport, FOUR]));
	// The four at the far end
	const FAR = [
		{ key: 'find-players', words: 'Players', picture: TDCParts.ring('user') },
		{ key: 'find-tournaments', words: 'Tournaments', picture: TDCParts.ring('bracket') },
		{ key: 'find-leagues', words: 'Leagues', picture: TDCParts.ring('shield') },
		{ key: 'find-officials', words: 'Coaching and Officials', picture: WHISTLE }
	];
	const card = (c) => '<button type="button" class="mg-rule" data-card="' + c.key + '" aria-haspopup="dialog" data-no-dots>' +
		'<span class="mg-rule-picture" aria-hidden="true">' + c.picture + '</span><span class="mg-rule-name">' + c.words + '</span></button>';
	// No headings over them (UV, 14 Dec); each part is named for a screen reader
	function showCards(sport) {
		if (!CARDS[sport]) return;
		const part = (cls, name, inside) => '<div class="' + cls + '" role="group" aria-label="' + name + '">' + inside + '</div>';
		cards.innerHTML = CARDS[sport].map(card).join('') +
			part('home-far', TDCSportIcons.label(sport), FAR.map(card).join(''));
		over.append(TDCSportIcons.lift(full.svg));   // out of its button, or the cards could only lie over or under all of it
		fitCards();
		cards.classList.add('is-shown');
	}
	// In the baulk (UV, 12 Dec), up to its line, the first of the table's marks, and as far
	// from it as from each other (UV: "normal padding"): upright under it, lying down
	// beside it. The rest is home.css's. The last mark is one of the cross's two lines, and
	// both have their middle there
	function fitCards() {
		const r = room.getBoundingClientRect(), column = r.width >= r.height;   // as filled turns it
		// Pool's table has the baulk line and the spot the cards are fitted to. Another sport's
		// drawing has its own lines (a net, a halfway line, snooker's D): its cards go where
		// pool's would, the line a quarter of the way from the near end and the spot a quarter
		// from the far (Claude's, 17 Dec, for UV to look at). Snooker's baulk four go to its own
		// baulk line (UV, 18 Dec, a drawing), clear of the D (clearD)
		const sport = full.svg.dataset.sport, pool = sport === 'cue_sports', d = full.svg.getBoundingClientRect(), [cx, cy] = centre(d);
		const lines = [...full.svg.querySelectorAll('.si-mark:not(.si-hole)')];   // snooker's: the baulk line, the D
		const quarters = column ? [[d.left + d.width / 4, cy], [d.right - d.width / 4, cy]] : [[cx, d.bottom - d.height / 4], [cx, d.top + d.height / 4]];
		const marks = pool ? lines.map((m) => centre(m.getBoundingClientRect())) : sport === 'snooker' ? [centre(lines[0].getBoundingClientRect()), quarters[1]] : quarters;
		cards.classList.toggle('is-column', column);
		cards.style.width = cards.style.height = cards.style.top = cards.style.left = '';
		for (const c of cards.querySelectorAll('.mg-rule.is-cut')) {
			c.classList.remove('is-cut', 'is-cut2');
			c.style.clipPath = c.style.paddingLeft = c.style.paddingRight = c.style.paddingTop = c.style.paddingBottom = '';
			c.querySelector('.mg-rule-picture').removeAttribute('style');
		}
		cards.classList.remove('is-free');
		for (const c of cards.querySelectorAll('.mg-rule')) c.style.left = c.style.top = c.style.width = c.style.height = '';
		const at = cards.getBoundingClientRect(), gap = parseFloat(getComputedStyle(cards).rowGap);
		if (sport === 'padel') return fitCourt(column, gap);
		if (sport === 'soccer') return fitField(column, gap);
		if (column) cards.style.width = marks[0][0] - gap - at.left + 'px';
		else {
			// Its foot from the room as it is measured, as the table's is: a phone's WebKit can lay the two out a few px apart
			const foot = r.bottom - (parseFloat(getComputedStyle(cards).bottom) - parseFloat(getComputedStyle(room).bottom)), top = marks[0][1] + gap;
			Object.assign(cards.style, { top: top + 'px', height: foot - top + 'px' });
		}
		if (sport === 'snooker') clearD(marks[0], lines[1].getBoundingClientRect(), column, gap);
		fitFar(marks[marks.length - 1], gap, column);
	}
	// Snooker's D left clear (UV, 18 Dec, a drawing): a card it reaches into is cut round it,
	// as far from it as the cards are from each other, the cut edged as the card is (home.css,
	// .is-cut), and its icon and words in what is left: upright under the D (UV, 18 Dec: a tick);
	// lying down its words in the largest box the D leaves, at the others' size, and its icon in
	// the strip beside the D under or over them (UV, 18 Dec: "Text looks good here. Add the
	// icons", a drawing). The D is a half circle on the baulk line, bowed toward the baulk
	// cushion; the cut is a whole circle, the half past the line being off the card
	function clearD([x, y], dBox, column, gap) {
		const r = (column ? dBox.width : dBox.height) + gap;
		for (const c of cards.querySelectorAll(':scope > .mg-rule')) {
			const k = c.getBoundingClientRect();
			if (!cut(c, [{ x, y, r }]).length) continue;
			if (!column) { c.style.paddingTop = Math.max(0, y + r - k.top) + 'px'; continue; }
			// Lying down, the words in the largest box from the card's corner away from the D to a
			// point on its cut
			const up = k.top + k.height / 2 < y;
			let best = { area: -1 };
			for (let deg = 1; deg < 90; deg++) {
				const t = deg * Math.PI / 180, px = Math.min(k.right, x - r * Math.cos(t)), py = y + (up ? -1 : 1) * r * Math.sin(t);
				const w = px - k.left, h = up ? Math.min(py, k.bottom) - k.top : k.bottom - Math.max(py, k.top);
				if (w > 0 && h > 0 && w * h > best.area) best = { area: w * h, w, h };
			}
			if (best.area < 0) continue;
			c.style.paddingRight = k.width - best.w + 'px';
			c.style[up ? 'paddingBottom' : 'paddingTop'] = k.height - best.h + 'px';
			// The icon in the strip between the card's side and the D, past the words; none where
			// that is too small for one
			const pic = c.querySelector('.mg-rule-picture'), w = Math.min(x - r, k.right) - k.left, h = k.height - best.h;
			if (w < 24 || h < 24) { pic.style.display = 'none'; continue; }
			Object.assign(pic.style, { left: -c.clientLeft + 'px', top: (up ? best.h : 0) - c.clientTop + 'px', width: w + 'px', height: h + 'px' });
		}
	}
	// A card cut round the circles given ({ x, y, r }, px on the screen) that reach into it, the
	// cut edged as the card is (home.css, .is-cut: the first circle's edge, .is-cut2 the second's).
	// The circles it meets, back
	function cut(c, circles) {
		const k = c.getBoundingClientRect(), o = 4;   // o: the focus ring's room past the card
		const met = circles.filter(({ x, y, r }) => Math.hypot(Math.max(k.left, Math.min(x, k.right)) - x, Math.max(k.top, Math.min(y, k.bottom)) - y) < r).slice(0, 2);
		if (!met.length) return met;
		const ring = ({ x, y, r }) => { const ox = x - k.left, oy = y - k.top; return 'M' + (ox - r) + ' ' + oy + 'A' + r + ' ' + r + ' 0 1 0 ' + (ox + r) + ' ' + oy + 'A' + r + ' ' + r + ' 0 1 0 ' + (ox - r) + ' ' + oy + 'Z'; };
		c.style.clipPath = 'path(evenodd, "M' + -o + ' ' + -o + 'H' + (k.width + o) + 'V' + (k.height + o) + 'H' + -o + 'Z' + met.map(ring).join('') + '")';
		met.forEach(({ x, y, r }, i) => {
			const v = i ? '--e-' : '--d-';
			c.classList.add(i ? 'is-cut2' : 'is-cut');
			c.style.setProperty(v + 'x', x - k.left - c.clientLeft + 'px');
			c.style.setProperty(v + 'y', y - k.top - c.clientTop + 'px');
			c.style.setProperty(v + 'r', r + 'px');
		});
		return met;
	}
	// A cut card's icon and words in the squarest box from its corner farthest from the circle to a
	// point on the cut, so the icon keeps room over the words (Claude's)
	function clearOf(c, { x, y, r }) {
		const k = c.getBoundingClientRect(), sx = k.left + k.width / 2 < x ? -1 : 1, sy = k.top + k.height / 2 < y ? -1 : 1;
		const cx = sx < 0 ? k.left : k.right, cy = sy < 0 ? k.top : k.bottom;   // the far corner
		let best = { side: 0 };
		for (let deg = 1; deg < 90; deg++) {
			const t = deg * Math.PI / 180, px = x + sx * r * Math.cos(t), py = y + sy * r * Math.sin(t);
			const w = Math.abs(cx - Math.max(k.left, Math.min(k.right, px))), h = Math.abs(cy - Math.max(k.top, Math.min(k.bottom, py)));
			if (Math.min(w, h) > best.side) best = { side: Math.min(w, h), w, h };
		}
		if (!best.side) return;
		c.style[sx < 0 ? 'paddingRight' : 'paddingLeft'] = k.width - best.w + 'px';
		c.style[sy < 0 ? 'paddingBottom' : 'paddingTop'] = k.height - best.h + 'px';
	}
	// Soccer's in the field's four corners, clear of the penalty areas and the centre circle
	// (UV, 18 Dec, a drawing of the field lying down): in each half, from the goal line to the
	// halfway line, two cards along each touchline past the penalty area; the baulk's four in
	// the near half, the far end's in the far half, in reading order, as far from every line
	// and from each other as the cards are apart. Upright (UV, 18 Dec, a drawing) four in each
	// half, two by two, from the halfway line to the penalty area and touchline to touchline, cut
	// round the centre circle and the penalty arc; lying down, round the corner arcs (UV, 18 Dec,
	// a drawing). The field's marks: the halfway line, the centre
	// circle, then each end's penalty area, goal area and arc (sport-icons.js, soccer)
	function fitField(column, gap) {
		const m = [...full.svg.querySelectorAll('.si-mark')].map((e) => e.getBoundingClientRect()), half = m[0], r = room.getBoundingClientRect();
		const ends = [[m[2], m[4]], [m[7], m[9]]].sort(([a], [b]) => (column ? a.left - b.left : b.top - a.top));   // the near one first
		const areas = ends.map(([a]) => a), mid = centre(half)[column ? 0 : 1], far = cards.querySelector('.home-far');
		// The circles: the centre circle, and each penalty arc's, from its chord and how far it stands out
		const ring = m[1], circles = [{ x: centre(ring)[0], y: centre(ring)[1], r: ring.width / 2 + gap }];
		ends.forEach(([area, arc], i) => {
			const c = (column ? arc.height : arc.width) / 2, s = column ? arc.width : arc.height, R = (c * c + s * s) / (2 * s);
			const toward = column ? (i ? -1 : 1) : (i ? 1 : -1);   // the way the arc bows, toward the halfway line
			const [ax, ay] = centre(arc);
			circles.push(column ? { x: (toward > 0 ? arc.right : arc.left) - toward * R, y: ay, r: R + gap } : { x: ax, y: (toward > 0 ? arc.bottom : arc.top) - toward * R, r: R + gap });
			// The corner arcs, about the field's corners at this end (UV, 18 Dec, a drawing)
			const goal = column ? (i ? area.right : area.left) : (i ? area.top : area.bottom), corner = m[5].width + gap;
			for (const side of column ? [half.top, half.bottom] : [half.left, half.right]) circles.push(column ? { x: goal, y: side, r: corner } : { x: side, y: goal, r: corner });
		});
		cards.classList.add('is-free');
		Object.assign(cards.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
		place(far, [r.left, r.right], [r.top, r.bottom]);
		const split = ([a, b]) => [[a, (a + b - gap) / 2], [(a + b + gap) / 2, b]];
		areas.forEach((pa, i) => {
			const holder = i ? far : cards, own = holder.getBoundingClientRect(), list = holder.querySelectorAll(':scope > .mg-rule');
			let spots;
			if (column) {
				const along = i ? [mid + gap, pa.right - gap] : [pa.left + gap, mid - gap];
				const sides = [[half.top + gap, pa.top - gap], [pa.bottom + gap, half.bottom - gap]];
				spots = sides.flatMap((y) => split(along).map((x) => [x, y]));
			} else {
				const rows = split(i ? [pa.bottom + gap, mid - gap] : [mid + gap, pa.top - gap]), across = split([half.left + gap, half.right - gap]);
				spots = rows.flatMap((y) => across.map((x) => [x, y]));
			}
			spots.forEach(([x, y], j) => {
				if (!list[j]) return;
				place(list[j], x, y, own);
				const met = cut(list[j], circles);
				if (met.length) clearOf(list[j], met[0]);
			});
		});
	}
	// Padel's in the service boxes (UV, 18 Dec, a drawing: "keep the buttons as is but let them
	// be in the quadrants"), next to the net and not by the glass: the baulk's four between the
	// near service line and the net, the far end's between the net and the far service line,
	// as far from each line as from each other. Lying down, a column each side of the net;
	// upright, a row each side. The court's first three marks are the net and the two service
	// lines (sport-icons.js, padel)
	function fitCourt(column, gap) {
		const along = (m) => centre(m.getBoundingClientRect())[column ? 0 : 1];
		const [net, ...service] = [...full.svg.querySelectorAll('.si-mark')].slice(0, 3).map(along);
		const near = column ? Math.min(...service) : Math.max(...service), far = column ? Math.max(...service) : Math.min(...service);
		if (column) Object.assign(cards.style, { left: near + gap + 'px', width: net - near - 2 * gap + 'px' });
		else Object.assign(cards.style, { top: net + gap + 'px', height: near - net - 2 * gap + 'px' });
		const at = cards.getBoundingClientRect();
		place(cards.querySelector('.home-far'), column ? [net + gap, far - gap] : [at.left, at.right], column ? [at.top, at.bottom] : [far + gap, net - gap]);
	}
	// Placed within the cards, or within what is given, from and to
	function place(el, x, y, at = cards.getBoundingClientRect()) {
		Object.assign(el.style, { left: x[0] - at.left + 'px', top: y[0] - at.top + 'px', width: x[1] - x[0] + 'px', height: y[1] - y[0] + 'px' });
	}
	// The far end's four (UV, 12 Dec), from the cross to the cushion, as far from that as the
	// baulk's are: upright a row across the top, lying down a column down the right. The cross's
	// own arm runs between the middle two
	function fitFar(cross, gap, column) {
		const at = cards.getBoundingClientRect(), r = room.getBoundingClientRect();
		const off = column ? at.left - r.left : parseFloat(getComputedStyle(cards).bottom) - parseFloat(getComputedStyle(room).bottom);
		place(cards.querySelector('.home-far'), column ? [cross[0] + gap, r.right - off] : [at.left, at.right], column ? [at.top, at.bottom] : [r.top + off, cross[1] - gap]);
	}
	const hideCards = () => cards.classList.remove('is-shown');

	const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2];
	const middle = () => centre(room.getBoundingClientRect());
	// The button keeps its icon's size while its drawing is away
	function hold() {
		const icon = iconOf.get(full.svg);
		Object.assign(full.btn.style, { width: icon.width + 'px', height: icon.height + 'px' });
	}
	// The drawing as given, its middle at the point given
	function show(box, at) {
		TDCSportIcons.shape(full.svg, box);
		for (const el of [full.frame, over]) Object.assign(el.style, { left: at[0] - box.width / 2 + 'px', top: at[1] - box.height / 2 + 'px' });
	}
	// The box that fills the room: the drawing's lines at its edges (the margin
	// round every drawing hangs over), as large as fits, then stretched the rest
	function filled(svg) {
		const r = room.getBoundingClientRect(), turn = r.height > r.width ? 0 : 90;
		const m = TDCSportIcons.measure(svg, turn), table = TABLES.includes(svg.dataset.sport), track = svg.dataset.sport === TRACK;
		const px = table ? tablePx(m) : track ? m.px : m.px * Math.min(r.width / (m.wide - 2 * m.pad), r.height / (m.tall - 2 * m.pad));
		// The pool table's cross as it is in the row (UV, 12 Dec)
		const box = { turn, full: svg.dataset.sport === 'cue_sports' ? iconOf.get(svg).cross : table || track, px, pad: m.pad, width: r.width + 2 * m.pad, height: r.height + 2 * m.pad };
		return Object.assign(box, TDCSportIcons.shape(svg, box));
	}
	// From one box and place to another, its own box always just what it needs
	const move = (a, b, from, to) => tween(TIME, (t) => {
		const box = { full: a.full && b.full === true ? a.full : b.full || a.full, pad: a.pad };
		for (const k of ['turn', 'px', 'stretch', 'across']) box[k] = lerp(a[k], b[k], t);
		const m = TDCSportIcons.measure(full.svg, box.turn, box.stretch, box.across);
		box.width = (m.wide - 2 * m.pad) * box.px / m.px + 2 * m.pad;
		box.height = (m.tall - 2 * m.pad) * box.px / m.px + 2 * m.pad;
		show(box, [lerp(from[0], to[0], t), lerp(from[1], to[1], t)]);
	});
	// All of the page but the icon: what stands beside it, and beside each thing it is in
	function rest(btn) {
		const all = [];
		for (let el = btn; el !== document.body; el = el.parentElement) {
			all.push(...[...el.parentElement.children].filter((o) => o !== el && o !== room && o !== cards && o !== over && !o.matches('script, template, style, dialog, .tdc-loader, .status')));
		}
		return all;
	}
	// No scrolling, and the page no wider for its scroll bar going
	function still(on) {
		const root = document.documentElement, bar = innerWidth - root.clientWidth;
		root.style.overflow = on ? 'hidden' : '';
		document.body.style.paddingRight = on && bar ? bar + 'px' : '';
		if (on) document.body.dataset.pull = 'off'; else delete document.body.dataset.pull;   // a pull down is the animation's, not the page's reload (pull-refresh.js)
	}
	// The drawing, what is lifted off it and the cards, all dy px down under the finger
	let down = 0;
	const parts = () => [full.frame, over, cards];
	function pulled(dy) {
		down = Math.round(dy);   // whole pixels, or its lines blur
		parts().forEach((el) => { el.style.translate = down ? '0 ' + down + 'px' : ''; });
	}
	// Let go too soon: back in its place, as a pop-up springs back (tdc.js, cardGrab)
	async function back() {
		const from = '0 ' + down + 'px', ms = lessMotion() ? 0 : parseFloat(getComputedStyle(cards).getPropertyValue('--cc-rise')) * 1000 / 2;
		pulled(0);
		await Promise.all(parts().map((el) => el.animate([{ translate: from }, { translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }).finished));
	}

	// The sport filling the screen is in the address, as a tab is (UV, 20 Dec: "treat it like
	// being on a tab (going back a page to homepage means we should reopen on the sport that
	// was selected)"): /?sport=<key> while it is open, / once it is put back
	function address(key) {
		const url = new URL(location.href);
		if (key) url.searchParams.set('sport', key); else url.searchParams.delete('sport');
		history.replaceState(history.state, '', url);
	}
	// at once: with no movement, as a tab is there when you come back to it
	async function open(btn, atOnce) {
		const svg = btn.querySelector('.sport-icon:not(.si-top)'), from = centre(btn.getBoundingClientRect()), icon = iconOf.get(svg);
		const ms = atOnce || lessMotion() ? 0 : TIME;
		address(svg.dataset.sport);
		full = { btn, svg, frame: btn.querySelector('.mg-frame'), rest: rest(btn) };
		full.rest = full.rest.filter((el) => !el.inert);   // the menus shut off the screen are already
		full.rest.forEach((el) => { el.inert = true; });
		full.fades = full.rest.map((el) => el.animate({ opacity: 0 }, { duration: ms, easing: 'ease', fill: 'both' }));
		hold();
		still(true);
		btn.classList.add('is-full');
		btn.setAttribute('aria-expanded', 'true');
		const to = middle(), end = filled(svg);
		if (ms) {
			show(icon, from);
			await move(icon, end, from, to);
		}
		show(end, to);
		showCards(svg.dataset.sport);
	}
	async function close() {
		hideCards();
		// The page goes with it (UV, 14 Dec): its place in the row brought to the middle of the
		// screen while nothing else is seen, so it shrinks to what is looked at; and the keyboard's focus
		full.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
		full.btn.focus({ preventScroll: true });
		const { btn, svg, fades } = full, icon = iconOf.get(svg), home = centre(btn.getBoundingClientRect()), from = middle();
		from[1] += down;   // from where a pull left it; the cards fade there
		for (const el of [full.frame, over]) el.style.translate = '';
		const now = filled(svg);
		show(now, from);
		if (!lessMotion()) {
			fades.forEach((a) => a.reverse());
			await move(now, icon, from, home);
		}
		TDCSportIcons.shape(svg, icon);
		end();
	}
	// The page as it was
	function end() {
		const { btn, frame, rest: others, fades } = full;
		hideCards();
		pulled(0);
		frame.append(...over.children);   // the lifted layer back in its button
		fades.forEach((a) => a.cancel());
		others.forEach((el) => { el.inert = false; });
		still(false);
		btn.classList.remove('is-full');
		btn.setAttribute('aria-expanded', 'false');
		btn.style.width = btn.style.height = frame.style.left = frame.style.top = '';
		full = null;
		address(null);
	}
	async function act(fn) {
		if (busy) return;
		busy = true;
		try { await fn(); } catch (e) {
			if (full) end();
			stale = true;   // laid out again, from nothing
			TDC.error(AREA, 'the animation could not fill the screen.', e, statusEl);
		}
		busy = false;
		if (stale) relay();
	}

	// Laid again when the page's width changes or the screen does (a phone turned),
	// a frame later, out of the observer's own call; one on its way is let arrive first
	function relay() {
		if (busy) { stale = true; return; }
		stale = false;
		requestAnimationFrame(() => {
			if (busy) { stale = true; return; }
			try { lay(); } catch (e) { TDC.error(AREA, 'the sport icons could not be laid out.', e, statusEl); }
		});
	}

	try {
		// data-no-dots: a tap here waits on nothing
		list.innerHTML = TDCSportIcons.keys.map((key) => '<button type="button" class="mg-sport" aria-expanded="false" aria-label="' + TDCSportIcons.label(key) +
			', fill the screen" data-no-dots><span class="mg-frame"><span class="home-name">' + TDCSportIcons.label(key) + '</span>' + TDCSportIcons.svg(key) + '</span></button>').join('');
		svgs = [...list.querySelectorAll('.sport-icon')];
		svgs.forEach((svg) => {
			TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
			TDCSportIcons.play(svg, statusEl, { shadows: true, dots: true });
		});
		lay();
		let seen = list.clientWidth;
		new ResizeObserver(() => {
			if (list.clientWidth === seen) return;
			seen = list.clientWidth;
			relay();
		}).observe(list);
		new ResizeObserver(() => { if (full) relay(); }).observe(room);
		list.addEventListener('click', (e) => {
			const btn = e.target.closest('.mg-sport');
			if (btn) act(() => (full ? close() : open(btn)));
		});
		cards.addEventListener('click', (e) => {
			const b = e.target.closest('.mg-rule[aria-haspopup]'), key = b && b.dataset.card;
			if (b) (key.startsWith('find-') ? TDCFind.open(key.slice(5), full.svg.dataset.sport) : TDCNewEvent.open(key, full.svg.dataset.sport)).catch((err) => TDC.error(AREA, 'the pop-up could not be opened.', err, statusEl));
			else if (full && !e.target.closest('button')) act(close);   // room between the cards is the table's (UV, 14 Dec: "clicking anywhere on the table that isn't an element should close that table")
		});
		// The pull down to close, by the pop-up cards' rules (tdc.js, cardGrab): from anywhere
		// on the screen; past the same distance it closes
		let pull = null;   // { x, y, on } while a finger is down; on once it is pulling
		const letGo = (e) => {
			const on = pull && pull.on;
			pull = null;
			if (!on || !full || busy) return;
			act(e.type === 'touchend' && down > Math.min(120, room.offsetHeight / 4) ? close : back);
		};
		document.addEventListener('touchstart', (e) => {
			letGo(e);   // a second finger: the pull is over
			if (!full || busy || e.touches.length !== 1 || document.querySelector('dialog[open]')) return;
			pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false };
			// Heard on what is touched
			for (const end of ['touchend', 'touchcancel']) e.target.addEventListener(end, letGo);
		}, { passive: true });
		document.addEventListener('touchmove', (e) => {
			if (!pull) return;
			if (!full || busy) { pull = null; return; }
			const t = e.touches[0];
			if (!pull.on) {
				const dx = t.clientX - pull.x, dy = t.clientY - pull.y;
				if (dy < -4 || (Math.abs(dx) > 8 && Math.abs(dx) > dy)) { pull = null; return; }   // up, or more sideways than down
				if (dy < 6) return;
				pull.on = true;
				pull.y = t.clientY;
			}
			if (e.cancelable) e.preventDefault();   // nothing scrolls or bounces under the finger
			pulled(Math.max(0, t.clientY - pull.y));
		}, { passive: false });
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && full && !document.querySelector('dialog[open]')) act(close); });   // with a pop-up up, Escape is the pop-up's
		// /?sport=key opens it once the row is laid: from the menu (UV, 17 Dec; nav.js) as a
		// tap on it would; come back to by Back, or a reload, at once, as a tab is (UV, 20 Dec)
		const asked = new URLSearchParams(location.search).get('sport');
		if (asked) {
			const btn = TDCSportIcons.keys.includes(asked) && svgs.find((svg) => svg.dataset.sport === asked);
			const back = ['back_forward', 'reload'].includes((performance.getEntriesByType('navigation')[0] || {}).type);
			if (btn) requestAnimationFrame(() => act(() => open(btn.closest('.mg-sport'), back)));
			else {
				address(null);
				TDC.error(AREA, 'there is no sport called “' + asked + '”.', new Error('?sport=' + asked), statusEl);
			}
		}
	} catch (e) {
		TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
	}
})();
