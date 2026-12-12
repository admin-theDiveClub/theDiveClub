// The home page (UV, 12 Dec): the moving sport icons of /sandbox/manage/, as they
// are when that page opens. The drawing, the movement and the shadows are
// sport-icons.js's, played with the sandbox's own options; what is here is the row:
// every icon lying on its side, all as tall as the tallest, 200px long (parts.css,
// .mg-step), or as long as the page is wide on a phone held upright.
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
//
// Once the pool table fills the screen, a card for each kind of event fades in on its
// cloth (UV, 12 Dec: "cards for each type of scorecard and event that we have"; "the
// cards should be 'on the cloth', under the animation"), drawn as the competition
// page's four tiles (parts.css, .mg-rule), in the table's baulk: a row, or on a table
// lying down a column (UV, 12 Dec). What stands up and the balls (the icon's
// lifted layer) are held over them meanwhile. They open nothing yet (UV: "You do not
// need to wire them up yet"); the other sports' come later (CARDS). The upper of the two
// large cards lists the affiliate clubs (UV, 12 Dec; drawClubs), each opening its page;
// its footer button, Add your club (UV), opens nothing yet either. At the table's far end,
// past the cross, four more: Players, Tournaments, Leagues, Coaching and Officials (UV, 12 Dec).
(() => {
	'use strict';
	const AREA = 'Home';
	const TIME = 800;   // ms, as the sandbox's banner
	const TABLES = ['cue_sports', 'snooker'], TRACK = 'racing';   // stretched, never grown
	const POCKET = 2;   // a pocket's width, in balls (UV, 12 Dec)
	const statusEl = document.getElementById('home-status');
	const step = document.getElementById('home-step');
	const list = document.getElementById('home-sports');
	const room = document.getElementById('home-room');
	const cards = document.getElementById('home-cards');
	const over = document.getElementById('home-over');   // what lies over the cards
	const portrait = matchMedia('(orientation: portrait) and (max-width: 36rem)');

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
		if (portrait.matches) step.style.setProperty('--si-size', list.clientWidth + 'px');
		else step.style.removeProperty('--si-size');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		const height = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
		svgs.forEach((svg) => {
			const m = TDCSportIcons.measure(svg), table = TABLES.includes(svg.dataset.sport);
			const box = { turn: 90, full: table, px: table ? tablePx(m) : m.px, pad: m.pad, width: m.px, height };
			iconOf.set(svg, Object.assign(box, TDCSportIcons.shape(svg, box)));
		});
		if (full) {
			hold();
			show(filled(full.svg), middle());
			if (CARDS[full.svg.dataset.sport]) fitCards();
		}
	}

	// ─── One, filling the screen ───

	// Each sport's cards, by its icon's key: { key, words, picture }, a
	// <br> where the words break in a narrow card (home.css). The bracket and the
	// shield are what tournaments and leagues wear on the Matches page
	const versus = (who) => '<span class="mg-rule-pair">' + who + '<span class="mg-rule-bar"></span>' + who + '</span>';
	const TEAM = '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +   // the site's person, one behind each shoulder
		TDCRing.ICONS.user.strokes.concat('M24 37A7 7 0 1 1 24 51A7 7 0 1 1 24 37M76 37A7 7 0 1 1 76 51A7 7 0 1 1 76 37', 'M8 70C8 61 14 57 24 57M92 70C92 61 86 57 76 57')
			.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
	const WHISTLE = '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="M40 40L74 40L74 51L55 51A16 16 0 1 1 40 40"/><path d="M40 51A5 5 0 1 1 40 61A5 5 0 1 1 40 51"/><path d="M50 33L50 27M60 33L63 28M40 33L37 28"/></svg>';
	const CARDS = {
		cue_sports: [
			{ key: 'singles', words: 'New 1 : 1 <br>Match', picture: versus(TDCParts.ring('user')) },
			{ key: 'teams', words: 'New Team <br>Match', picture: versus(TEAM) },
			{ key: 'tournaments', words: 'Run a <br>Tournament', picture: TDCParts.ring('bracket') },
			{ key: 'leagues', words: 'Run a <br>League', picture: TDCParts.ring('shield') }
		]
	};
	// The four at the far end
	const FAR = [
		{ key: 'find-players', words: 'Players', picture: TDCParts.ring('user') },
		{ key: 'find-tournaments', words: 'Tournaments', picture: TDCParts.ring('bracket') },
		{ key: 'find-leagues', words: 'Leagues', picture: TDCParts.ring('shield') },
		{ key: 'find-officials', words: 'Coaching and Officials', picture: WHISTLE }
	];
	const card = (c) => '<button type="button" class="mg-rule" data-card="' + c.key + '" aria-disabled="true" data-no-dots>' +
		'<span class="mg-rule-picture" aria-hidden="true">' + c.picture + '</span><span class="mg-rule-name">' + c.words + '</span></button>';
	// They open nothing yet, so a screen reader hears them as not available
	function showCards(sport) {
		if (!CARDS[sport]) return;
		cards.innerHTML = '<h2 class="home-cards-head">New</h2>' + CARDS[sport].map(card).join('') +
			'<div class="home-half"><h2 class="home-cards-head">Clubs</h2><div class="home-clubs" data-pull="off"></div>' +
			'<button type="button" class="home-half-foot" aria-disabled="true" data-no-dots>Add your club</button></div>' +
			'<div class="home-half"></div>' +   // a card in each half, the second empty so far
			'<div class="home-far">' + FAR.map(card).join('') + '</div>';
		drawClubs();
		over.append(TDCSportIcons.lift(full.svg));   // out of its button, or the cards could only lie over or under all of it
		fitCards();
		cards.classList.add('is-shown');
	}
	// Every affiliate club in the upper large card (UV, 12 Dec: "add cards for each affiliate
	// club. The cards will be Venue pic | Name"; "a single column, full width cards"): the
	// small banner of the Affiliate Clubs page, its picture and name alone, filled (UV). Asked for as the table starts to grow, so they are there with the rest
	let clubs = null;
	const askClubs = () => { clubs = supabaseClient.rpc('tdc_venues').then(({ data, error }) => { if (error) throw error; return data || []; }); clubs.catch(() => {}); };   // a failure is told by drawClubs
	async function drawClubs() {
		const box = cards.querySelector('.home-clubs');
		try {
			const all = await TDC.busy(box, clubs, statusEl);
			box.replaceChildren(...all.map((v) => TDCParts.smallBanner({ href: '/venues/?v=' + encodeURIComponent(v.id), pic: TDC.venueMark(v), name: v.name })));
		} catch (e) { TDC.showSupabaseError(AREA, e, statusEl); }
	}
	// In the baulk (UV, 12 Dec), up to its line, the first of the table's marks, and as far
	// from it as from each other (UV: "normal padding"): upright under it, lying down
	// beside it. The rest is home.css's. The last mark is one of the cross's two lines, and
	// both have their middle there
	function fitCards() {
		const marks = [...full.svg.querySelectorAll('.si-mark:not(.si-hole)')].map((m) => centre(m.getBoundingClientRect()));
		const r = room.getBoundingClientRect(), column = r.width >= r.height;   // as filled turns it
		cards.classList.toggle('is-column', column);
		cards.style.width = cards.style.height = cards.style.top = '';
		const at = cards.getBoundingClientRect(), gap = parseFloat(getComputedStyle(cards).rowGap);
		if (column) cards.style.width = marks[0][0] - gap - at.left + 'px';
		else {
			// Its foot from the room as it is measured, as the table's is: a phone's WebKit can lay the two out a few px apart
			const foot = r.bottom - (parseFloat(getComputedStyle(cards).bottom) - parseFloat(getComputedStyle(room).bottom)), top = marks[0][1] + gap;
			Object.assign(cards.style, { top: top + 'px', height: foot - top + 'px' });
		}
		fitHalves(marks[0], marks[marks.length - 1], gap, column);
		fitFar(marks[marks.length - 1], gap, column);
	}
	// Placed within the cards, from and to
	function place(el, x, y) {
		const at = cards.getBoundingClientRect();
		Object.assign(el.style, { left: x[0] - at.left + 'px', top: y[0] - at.top + 'px', width: x[1] - x[0] + 'px', height: y[1] - y[0] + 'px' });
	}
	// A card each side of the table's halfway line, between its line and its cross (UV, 12
	// Dec): upright, one over the other, as wide as the row; lying down, one in the top
	// half and one in the bottom, as tall together as the column
	function fitHalves(line, cross, gap, column) {
		const at = cards.getBoundingClientRect(), half = middle()[1];
		const x = column ? [line[0] + gap, cross[0] - gap] : [at.left, at.right];
		const y = column ? [at.top, at.bottom] : [cross[1] + gap, line[1] - gap];
		[[y[0], half - gap / 2], [half + gap / 2, y[1]]].forEach((part, i) => place(cards.querySelectorAll('.home-half')[i], x, part));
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
		const box = { turn, full: table || track, px, pad: m.pad, width: r.width + 2 * m.pad, height: r.height + 2 * m.pad };
		return Object.assign(box, TDCSportIcons.shape(svg, box));
	}
	// From one box and place to another, its own box always just what it needs
	const move = (a, b, from, to) => tween(TIME, (t) => {
		const box = { full: a.full || b.full, pad: a.pad };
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
	}

	async function open(btn) {
		const svg = btn.querySelector('.sport-icon:not(.si-top)'), from = centre(btn.getBoundingClientRect()), icon = iconOf.get(svg);
		const ms = lessMotion() ? 0 : TIME;
		full = { btn, svg, frame: btn.querySelector('.mg-frame'), rest: rest(btn) };
		full.rest = full.rest.filter((el) => !el.inert);   // the menus shut off the screen are already
		full.rest.forEach((el) => { el.inert = true; });
		full.fades = full.rest.map((el) => el.animate({ opacity: 0 }, { duration: ms, easing: 'ease', fill: 'both' }));
		if (CARDS[svg.dataset.sport]) askClubs();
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
		const { btn, svg, fades } = full, icon = iconOf.get(svg), home = centre(btn.getBoundingClientRect()), from = middle();
		if (!lessMotion()) {
			const now = filled(svg);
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
		frame.append(...over.children);   // the lifted layer back in its button
		fades.forEach((a) => a.cancel());
		others.forEach((el) => { el.inert = false; });
		still(false);
		btn.classList.remove('is-full');
		btn.setAttribute('aria-expanded', 'false');
		btn.style.width = btn.style.height = frame.style.left = frame.style.top = '';
		full = null;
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
			', fill the screen" data-no-dots><span class="mg-frame">' + TDCSportIcons.svg(key) + '</span></button>').join('');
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
		portrait.addEventListener('change', relay);
		list.addEventListener('click', (e) => {
			const btn = e.target.closest('.mg-sport');
			if (btn) act(() => (full ? close() : open(btn)));
		});
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && full) act(close); });
	} catch (e) {
		TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
	}
})();
