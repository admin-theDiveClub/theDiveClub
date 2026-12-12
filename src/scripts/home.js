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
		if (full) { hold(); show(filled(full.svg), middle()); }
	}

	// ─── One, filling the screen ───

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
		Object.assign(full.frame.style, { left: at[0] - box.width / 2 + 'px', top: at[1] - box.height / 2 + 'px' });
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
			all.push(...[...el.parentElement.children].filter((o) => o !== el && o !== room && !o.matches('script, template, style, dialog, .tdc-loader, .status')));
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
	}
	async function close() {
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
