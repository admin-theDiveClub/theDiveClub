// The dots: the site's loading motion (UV, 26 Oct; rebuilt 5 Dec 2026).
// Three or four dots appear on whatever was tapped the moment it is tapped,
// play an animation while its call is out, and are gone when the call is
// back. Nothing travels between targets and nothing is traced: the tapped
// thing has already shown its change (UV, 5 Dec: "all input should react
// first and then complete the network call"), so the dots only say that the
// network is still being asked. Just dots, each casting the page's hard
// shadow; no trails, glow, blur or anything drawn. The animations are
// scripts/dots-scenes.js; how it all works is docs/systems/dots.md.
//
//   TDCDots.serve(el, promise, { reveal, status, timeout, follow, line, fake, move, from, end })
//     el       the target. A ring icon (anything holding a .tdc-ring) plays
//              inside its ring; anything else inside its own edges, on a
//              ring from its shorter side (UV, 9 Dec: "For buttons, etc.,
//              the dots should sit inside the boundaries"), a field, a
//              search, a stepper and the score squares too (UV, 9 Dec,
//              later: "Where we show dots next to elements, show them on
//              the elements themselves")
//     promise  the call. The dots go when it settles, either way
//     reveal   called when it settles (either way), to put what the database
//              holds on the page; the page has already shown the change
//     status   the page's status line, where a failure of the dots is shown
//              ("TDC (Error): …"); without one, a line at the foot of the screen
//     timeout  how long the call may go unanswered (ms; HANG if not given)
//     follow   for a page that draws itself again while the call is out:
//              returns the element now standing for the target, and the dots
//              carry on there. Without it they stay where the target was
//     line     the target is itself a ring drawn by its border: the dots play
//              inside the middle of that border
//     fake     a ring from its shorter side even if it holds ring icons
//     beside   true: small beside the target instead of on it (nothing
//              asks for it since UV put every field's dots on it, 9 Dec)
//     move     an animation's id, or a category ('pool'), for this serve alone
//     from     'centre': the dots open out of the target's middle
//     end      'gather': when the call is back they gather into its middle
//   A target already served is not served twice: the dots wait for every
//   call. Returns the promise.
//   TDCDots.track(el, promise, { reveal, status })
//     something loading with the page: nothing for GRACE ms, so an instant
//     load shows nothing; then it is hidden (data-dots-load) and its own dots
//     play on it until it is back, when it fades in. Under the loading screen
//     or a tab's cover, no dots, and it is shown at once.
//   TDCDots.scenes, TDCDots.cats, TDCDots.names (the ids picked at random),
//   TDCDots.force(id | null)  every animation, and one to play on repeat
//   TDCDots.state, TDCDots.playing  for the sandbox and the light
//     (page-light.js)
//
// A target is data-dots="busy" while its call is out and "revealing" while
// its dots leave (--dots-out); then the attribute goes. With reduced motion
// there are no dots: a tapped target breathes (data-dots-calm, dots.css).
// The nav's icon no longer dives meanwhile (UV, 9 Dec: the diver is the
// page's loading screen only).
//
// Failures are never silent: each goes to the console with [Dots] and onto
// the page as "TDC (Error): …". A call with no answer after HANG is reported
// and its dots go; an animation that throws is reported once and left out;
// the dots throwing in a frame are reported, hidden, and every target is put
// right.
//
// Needs: tdc.js (TDC.error), dots-scenes.js (TDCDotScenes). Its look is
// stylesheets/dots.css; its sizes and times are tokens (--dots-*).

const TDCDots = (() => {
	const AREA = 'Dots';
	const BASE = 10;          // a dot's drawn size in px, before its scale (dots.css)
	const GRACE = 150;        // ms before something loading with the page shows anything
	const HANG = 20000;       // ms a call may go unanswered (UV, 26 Oct)
	const ERROR_MS = 6000;    // ms the dots' own error line shows
	const BLEND = 320;        // ms one animation takes to hand the dots to the next
	const OPEN = 420;         // ms: from 'centre'
	const GATHER = 450;       // ms: end 'gather'
	const MIN_PX = 2;         // no dot smaller than this on the screen

	const lib = typeof TDCDotScenes !== 'undefined' ? TDCDotScenes : null;
	const SCENES = lib ? lib.list : [];
	const byId = new Map(SCENES.map((s) => [s.id, s]));
	const broken = new Set();   // animations that threw: left out from then on

	const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
	const lerp = (a, b, t) => a + (b - a) * t;
	const ease = (t) => t * t * (3 - 2 * t);
	const rnd = () => Array.from({ length: 16 }, Math.random);
	const covered = (el) => typeof TDCLoader !== 'undefined' && TDCLoader.covers(el);

	// ─── Tokens ───
	// Read when a set starts, so the sandbox's sliders apply to the next tap.
	function tokens() {
		const cs = getComputedStyle(document.documentElement);
		const num = (n, d) => { const v = parseFloat(cs.getPropertyValue(n)); return isNaN(v) ? d : v; };
		const ms = (n, d) => { const v = cs.getPropertyValue(n).trim(); if (!v) return d; const f = parseFloat(v); return isNaN(f) ? d : (v.endsWith('ms') ? f : f * 1000); };
		return {
			beside: num('--dots-beside', 20), size: num('--dots-size', 0.25), min: num('--dots-size-min', 4), max: num('--dots-size-max', 14),
			inMs: ms('--dots-in', 150), outMs: ms('--dots-out', 250), near: num('--dots-shadow-near', 0.15), far: num('--dots-shadow-far', 0.5)
		};
	}

	// ─── Reduced motion ───
	// The device's setting, unless the page's root says otherwise
	// (data-motion="reduce" or "full": the profile menu and the sandbox).
	const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
	const reduced = () => { const m = document.documentElement.dataset.motion; return m === 'reduce' ? true : m === 'full' ? false : lessMotion.matches; };
	let calm = reduced();

	// ─── Failures ───
	let errBox = null, errLine = null, errTimer = 0;
	function nameOf(el) {
		if (!el || !el.getAttribute) return 'something';
		let s = el.getAttribute('aria-label');
		if (!s) {
			const parts = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim()) parts.push(n.data.trim());
			s = parts.join(' ').replace(/\s+/g, ' ');
		}
		return s ? (s.length > 40 ? s.slice(0, 40) + '…' : s) : el.tagName.toLowerCase();
	}
	function fail(opts, message, detail) {
		const where = opts && opts.status;
		if (where) { TDC.error(AREA, message, detail, where); return; }
		if (!errBox) {
			errBox = document.createElement('div');
			errBox.className = 'tdc-dots-error';
			errLine = document.createElement('div');
			errLine.setAttribute('role', 'status');
			errBox.append(errLine);
			document.body.append(errBox);
		}
		TDC.error(AREA, message, detail, errLine);
		errBox.dataset.shown = '';
		clearTimeout(errTimer);
		errTimer = setTimeout(() => { delete errBox.dataset.shown; }, ERROR_MS);
	}
	if (!lib) console.error('[Dots] dots-scenes.js is not loaded, so the dots have nothing to play.');

	// ─── Records ───
	// One per target with a call out: how many calls, and its set of dots.
	const records = new Map();
	const sets = new Set();
	let forced = null, forcedV = 0;

	const serve = (el, promise, opts = {}) => enlist(el, promise, opts, false);
	const track = (el, promise, opts = {}) => {
		if (typeof TDCLoader !== 'undefined') TDCLoader.hold(promise, nameOf(el));
		return enlist(el, promise, opts, true);
	};

	function runReveal(opts, el) {
		if (!opts || typeof opts.reveal !== 'function') return;
		try { opts.reveal(); } catch (err) { fail(opts, `showing what ${nameOf(el)} saved went wrong.`, err); }
	}

	function enlist(el, promise, opts, load) {
		const p = Promise.resolve(promise);
		if (!el || !el.isConnected) {
			fail(opts, `asked to ${load ? 'track' : 'serve'} ${el ? nameOf(el) : 'nothing'}, which is not on the page.`, el);
			p.then(() => runReveal(opts, el), () => runReveal(opts, el));
			return promise;
		}
		cornerToo(el, p, opts, load);
		let r = records.get(el);
		if (r && r.leaving) { finishNow(r); r = null; }
		if (!r) {
			r = { el, opts, out: 0, load, set: null, leaving: false, timer: 0, at: performance.now() };
			records.set(el, r);
			el.dataset.dots = 'busy';
			if (load) r.timer = setTimeout(() => { r.timer = 0; if (r.out > 0 && !r.leaving) { r.el.dataset.dotsLoad = ''; show(r); } }, GRACE);
			else show(r);
		} else {
			r.opts = Object.assign({}, r.opts, opts);
			if (!load && r.load) { r.load = false; clearTimeout(r.timer); delete r.el.dataset.dotsLoad; show(r); }
		}
		r.out++;
		let done = false;
		const hang = setTimeout(() => {
			if (done) return;
			done = true;
			fail(opts, `the call for ${nameOf(r.el)} had no answer for ${Math.round((opts.timeout || HANG) / 1000)} s.`);
			settle(r);
		}, opts.timeout || HANG);
		const back = () => {
			if (done) { runReveal(opts, r.el); return; }   // answered after the hang: shown plainly
			done = true;
			clearTimeout(hang);
			runReveal(opts, r.el);
			settle(r);
		};
		p.then(back, back);
		return promise;
	}

	// On a pop-up card, the card's top right too, for as long as anything on it
	// waits (UV, 9 Dec: "On pop-up cards only, if a card is busy with a network
	// call (any element on the card), then show the dots animation in top right
	// of the card as well as on the element in the card"): a spot over the right
	// end of the card's head (.tdc-card-spot, dots.css), served each call, so
	// its dots wait for every one
	function cornerToo(el, p, opts, load) {
		if (el.classList.contains('tdc-card-spot')) return;
		const card = el.closest('dialog.cc[open]'), head = card && card.querySelector('.cc-head');
		if (!head) return;
		let spot = head.querySelector(':scope > .tdc-card-spot');
		if (!spot) {
			spot = document.createElement('span');
			spot.className = 'tdc-card-spot';
			spot.setAttribute('aria-hidden', 'true');
			head.append(spot);
		}
		enlist(spot, p, { status: opts.status, timeout: opts.timeout }, load);
	}

	// Its dots come (or, with less motion, it breathes). Not under the loading
	// screen or a tab's cover: what is there is not seen.
	function show(r) {
		if (r.set || covered(r.el)) return;
		if (calm) { if (!r.load) r.el.dataset.dotsCalm = ''; return; }
		makeSet(r);
	}

	function settle(r) {
		r.out = Math.max(0, r.out - 1);
		if (r.out > 0) return;
		// The page may have drawn the target again meanwhile (follow).
		if (!r.el.isConnected) refollow(r);
		clearTimeout(r.timer);
		const el = r.el;
		if (el.dataset.dotsCalm !== undefined) calmOff(el);
		if (r.load && covered(el)) { finishNow(r); return; }
		r.leaving = true;
		el.dataset.dots = 'revealing';
		const T = r.set ? r.set.T : tokens();
		const ms = r.set && r.set.gather ? GATHER : T.outMs;
		if (r.set) r.set.leaveT0 = performance.now();
		r.timer = setTimeout(() => finishNow(r), ms);
	}
	function finishNow(r) {
		clearTimeout(r.timer);
		if (r.set) dropSet(r.set);
		const el = r.el;
		if (records.get(el) === r) records.delete(el);
		delete el.dataset.dots;
		delete el.dataset.dotsLoad;
		delete el.dataset.dotsCalm;
	}

	// A target the page has drawn again: the element now standing for it.
	function refollow(r) {
		const f = r.opts && r.opts.follow;
		if (typeof f !== 'function') return null;
		let nu = null;
		try { nu = f(); } catch (err) { fail(r.opts, `finding ${nameOf(r.el)} again went wrong.`, err); }
		if (!nu || !nu.isConnected || nu === r.el) return null;
		const was = r.el;
		records.delete(was);
		const other = records.get(nu);
		if (other && other !== r) { other.out += r.out; r.out = 0; if (r.set) dropSet(r.set); return null; }
		r.el = nu;
		records.set(nu, r);
		nu.dataset.dots = was.dataset.dots || 'busy';
		if (was.dataset.dotsLoad !== undefined) nu.dataset.dotsLoad = '';
		if (was.dataset.dotsCalm !== undefined) nu.dataset.dotsCalm = '';
		delete was.dataset.dots; delete was.dataset.dotsLoad; delete was.dataset.dotsCalm;
		if (r.set) { r.set.circle = null; }
		return nu;
	}

	// The calm pulse taken off from wherever it has the target, not snapped.
	function calmOff(el) {
		const from = parseFloat(getComputedStyle(el).opacity);
		delete el.dataset.dotsCalm;
		if (!isNaN(from) && from < 0.99 && el.animate) el.animate([{ opacity: from, offset: 0 }], { duration: tokens().outMs, easing: 'ease-out' });
	}

	// ─── The layer and the sets ───
	// One layer on the page, and one in each pop-up card a target is in: a
	// card is a modal <dialog>, in the browser's top layer, over anything the
	// page has, so the page's layer would be hidden behind it. The card's is
	// kept its last child, over what the card has drawn since.
	let layer = null;
	const newLayer = () => {
		const l = document.createElement('div');
		l.className = 'tdc-dots';
		l.setAttribute('aria-hidden', 'true');
		return l;
	};
	function ensureLayer(el) {
		const card = el && el.closest ? el.closest('dialog[open]') : null;
		if (card) {
			if (!card.tdcDots || card.tdcDots.parentElement !== card) card.tdcDots = newLayer();
			if (card.lastElementChild !== card.tdcDots) card.append(card.tdcDots);
			return card.tdcDots;
		}
		if (layer && layer.isConnected) return layer;
		layer = newLayer();
		document.body.append(layer);
		return layer;
	}

	// Which animation: forced (the picker, the pull), then the serve's own
	// move (an id, or a category), then one at random by weight, never the
	// one just played when there is a choice.
	function pick(r, prevId) {
		const want = forced || (r.opts && r.opts.move);
		if (want && byId.has(want) && !broken.has(want)) return byId.get(want);
		let pool = SCENES.filter((s) => !s.off && !broken.has(s.id));
		if (want) {
			const inCat = pool.filter((s) => s.cat === want);
			if (inCat.length) pool = inCat;
			else if (!r.saidMove) { r.saidMove = true; fail(r.opts, `there is no animation called "${want}".`); }
		}
		if (pool.length > 1 && prevId) pool = pool.filter((s) => s.id !== prevId);
		if (!pool.length) return null;
		let total = 0;
		for (const s of pool) total += s.weight || 1;
		let x = Math.random() * total;
		for (const s of pool) { x -= s.weight || 1; if (x <= 0) return s; }
		return pool[pool.length - 1];
	}

	const centre = () => [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, h: 0.5, s: 0.3, a: 0, sx: 1, sy: 1, rot: 0 }));

	function makeSet(r) {
		const scene = pick(r, null);
		if (!scene) return;
		const g = document.createElement('div');
		g.className = 'tdc-dots-set';
		const shadows = [], dots = [];
		for (let i = 0; i < 4; i++) { const s = document.createElement('span'); s.className = 'tdc-dot-shadow'; shadows.push(s); g.append(s); }
		for (let i = 0; i < 4; i++) { const d = document.createElement('span'); d.className = 'tdc-dot'; dots.push(d); g.append(d); }
		ensureLayer(r.el).append(g);
		const now = performance.now();
		const set = {
			r, g, dots, shadows, T: tokens(), scene, R: rnd(), n: 0, cycleT0: now, t0: now, forcedV,
			from: null, fromT0: 0, fromMs: BLEND, leaveT0: null, gather: r.opts.end === 'gather',
			ring: null, circle: null, last: null, border: 0, beside: !r.opts.line && besideOf(r.el, r.opts)
		};
		if (r.opts.from === 'centre') { set.from = centre(); set.fromT0 = now; set.fromMs = OPEN; }
		if (r.opts.line) set.border = parseFloat(getComputedStyle(r.el).borderTopWidth) || 0;
		const colour = colourOf(r.el, r.opts);
		for (const d of dots) d.style.background = colour;
		r.set = set;
		sets.add(set);
		wake();
	}
	function dropSet(set) {
		sets.delete(set);
		set.g.remove();
		if (set.r.set === set) set.r.set = null;
	}

	// ─── Colour ───
	// The line the dots play on (a ring icon's ring, a border drawn as a
	// ring); on anything filled, its words' colour, which stands out on it;
	// else its border, else its text.
	function rgbA(c) { const n = (c.match(/[\d.]+/g) || []).map(Number); return n.length > 3 ? n[3] : 1; }
	const seen = (c) => c && c !== 'transparent' && rgbA(c) > 0.05;
	function ringCircle(el) {
		if (el.matches && el.matches('.tdc-ring')) return el.querySelector('circle.ring');
		return el.querySelector && el.querySelector('.tdc-ring circle.ring');
	}
	function colourOf(el, opts) {
		const circle = !opts.fake && !opts.line && ringCircle(el);
		if (circle) { const st = getComputedStyle(circle).stroke; if (seen(st)) return st; }
		const cs = getComputedStyle(el);
		if (opts.line) return seen(cs.borderTopColor) ? cs.borderTopColor : cs.color;
		if (seen(cs.backgroundColor)) return cs.color;
		if (parseFloat(cs.borderTopWidth) > 0 && seen(cs.borderTopColor)) return cs.borderTopColor;
		return cs.color;
	}

	// ─── Where the ring is ───
	// Measured every frame, so scrolling or a layout change never strands
	// the dots. A target that has gone keeps its last place (or is followed).
	// Every target keeps its dots inside its own edges, a field, a search, a
	// stepper and the score squares too (UV, 9 Dec: "Where we show dots next
	// to elements, show them on the elements themselves"; small beside them
	// earlier that day): the ring is drawn in from the shorter side by a front dot's
	// half width (FRONT: an animation's nearest dot is at most about this many
	// times its size), so no dot crosses the edge. Beside it only when a serve
	// asks (opts.beside), which nothing does now.
	const BESIDE_GAP = 6;     // px between a target and its dots, beside it
	const FRONT = 1.5;
	const besideOf = (el, o) => o.beside === true;
	// The ring that keeps every dot inside a circle of radius R
	function inside(R, T) {
		const dot = clamp((R / (1 + T.size * FRONT / 2)) * T.size, T.min, T.max);
		return Math.max(2, R - dot * FRONT / 2);
	}
	// What a thing beside which the dots sit spans: its own box, or for one
	// holding a row of parts (the score squares), the parts, so the dots sit
	// just after the last square rather than past the row's empty end.
	function contentBox(el) {
		const own = el.getBoundingClientRect();
		if (!el.children.length || el.matches('input, textarea')) return own;
		let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
		for (const c of el.children) {
			const q = c.getBoundingClientRect();
			if (!q.width && !q.height) continue;
			l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top); b = Math.max(b, q.bottom);
		}
		return l === Infinity ? own : { left: l, right: r, top: t, bottom: b, width: r - l, height: b - t };
	}

	function measure(set) {
		const r = set.r;
		if (!r.el.isConnected && !refollow(r)) return set.ring;
		const el = r.el, o = r.opts;
		if (o.line) {
			const b = el.getBoundingClientRect();
			if (!b.width && !b.height) return set.ring;
			return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: Math.max(2, Math.min(b.width, b.height) / 2 - set.border / 2) };
		}
		if (set.beside) {
			const b = contentBox(el);
			if (!b.width && !b.height) return set.ring;
			const half = Math.min(b.height || set.T.beside, set.T.beside) / 2;
			let cx = b.right + BESIDE_GAP + half;
			if (cx + half > document.documentElement.clientWidth - 2) cx = b.left - BESIDE_GAP - half;
			return { cx, cy: b.top + b.height / 2, r: inside(half, set.T) };
		}
		// A switch: on its knob, followed as it slides (UV, 9 Dec: "show the
		// dots on the toggle handle rather than just above the toggle area")
		const knob = !o.fake && el.querySelector && el.querySelector('.tdc-switch-knob, .tdc-tri-knob');
		if (knob) {
			const k = knob.getBoundingClientRect();
			if (k.width) return { cx: k.left + k.width / 2, cy: k.top + k.height / 2, r: inside(Math.min(k.width, k.height) / 2, set.T) };   // inside its edges, as a button's
		}
		if (!o.fake) {
			if (!set.circle || !set.circle.isConnected) set.circle = ringCircle(el) || null;
			if (set.circle) {
				const b = set.circle.getBoundingClientRect();
				if (b.width) return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: b.width / 2 };
			}
		}
		const b = el.getBoundingClientRect();
		if (!b.width && !b.height) return set.ring;
		return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: inside(Math.min(b.width, b.height) / 2, set.T) };
	}

	// ─── The pose ───
	function norm(d, prev) {
		const o = d || prev || { x: 0, y: 0, a: 0 };
		const z = o.z === undefined ? 0 : o.z;
		return {
			x: o.x || 0, y: o.y || 0, z, h: o.h === undefined ? clamp((z + 1) / 2) : clamp(o.h),
			s: o.s === undefined ? 1 : o.s, a: d ? (o.a === undefined ? 1 : clamp(o.a)) : 0,
			sx: o.sx === undefined ? 1 : o.sx, sy: o.sy === undefined ? 1 : o.sy, rot: o.rot || 0
		};
	}
	const mixDot = (A, B, u) => ({
		x: lerp(A.x, B.x, u), y: lerp(A.y, B.y, u), z: lerp(A.z, B.z, u), h: lerp(A.h, B.h, u), s: lerp(A.s, B.s, u),
		a: lerp(A.a, B.a, u), sx: lerp(A.sx, B.sx, u), sy: lerp(A.sy, B.sy, u), rot: lerp(A.rot, B.rot, u)
	});
	function nextRound(set, now) {
		const r = set.r, again = forced || (r.opts.move && byId.has(r.opts.move));
		set.n++;
		if (!again) {
			const nu = pick(r, set.scene.id);
			if (nu && nu !== set.scene) { set.from = set.last; set.fromT0 = now; set.fromMs = BLEND; set.scene = nu; set.n = 0; }
			set.R = rnd();
		} else if (set.scene.fade || set.scene.reroll) set.R = rnd();
		set.cycleT0 = now;
	}
	function poseOf(set, now) {
		if (set.forcedV !== forcedV) {
			set.forcedV = forcedV;
			const nu = pick(set.r, null);
			if (nu) { set.from = set.last; set.fromT0 = now; set.fromMs = BLEND; set.scene = nu; set.n = 0; set.R = rnd(); set.cycleT0 = now; }
		}
		let sc = set.scene;
		if ((now - set.cycleT0) / 1000 >= sc.show) { nextRound(set, now); sc = set.scene; }
		const p = clamp((now - set.cycleT0) / 1000 / sc.show);
		let raw;
		try { raw = sc.run(p, set.R, set.n); } catch (err) {
			broken.add(sc.id);
			fail(set.r.opts, `the "${sc.name}" animation went wrong, so it is left out.`, err);
			const nu = pick(set.r, sc.id);
			if (nu) { set.scene = nu; set.cycleT0 = now; set.n = 0; }
			raw = set.last || centre();
		}
		const env = sc.fade ? clamp(p / sc.fade[0]) * clamp((1 - p) / (1 - sc.fade[1])) : 1;
		let out = [0, 1, 2, 3].map((i) => norm(raw[i], raw[i - 1] || raw[0]));
		if (env < 1) for (const d of out) d.a *= env;
		if (set.from) {
			const u = (now - set.fromT0) / set.fromMs;
			if (u >= 1) set.from = null;
			else { const e = ease(clamp(u)); out = out.map((d, i) => mixDot(set.from[i], d, e)); }
		}
		set.last = out;
		if (set.gather && set.leaveT0 !== null) {
			const e = ease(clamp((now - set.leaveT0) / GATHER)), c = centre()[0];
			out = out.map((d) => Object.assign(mixDot(d, c, e), { a: d.a }));
		}
		return out;
	}

	// ─── Drawing ───
	// Each dot a span moved by transform and opacity only, drawn front to
	// back by depth; under it, its hard shadow, pushed along the page's light
	// (--nm-x / --nm-y, page-light.js) by --dots-shadow-near (on the page) to
	// --dots-shadow-far (at the top of its sphere): the higher, the further.
	function draw(set, ring, pose, now) {
		const T = set.T;
		const inA = ease(clamp((now - set.t0) / T.inMs));
		const outU = set.leaveT0 === null ? 0 : clamp((now - set.leaveT0) / (set.gather ? GATHER : T.outMs));
		const alpha = inA * (1 - ease(outU)), grow = lerp(0.6, 1, inA) * lerp(1, 0.5, set.gather ? 0 : ease(outU));
		const base = clamp(ring.r * T.size, T.min, T.max);
		const order = pose.map((d, i) => i).sort((a, b) => pose[a].z - pose[b].z);
		// Where its layer is: the page's at the screen's corner; a card's
		// there too, unless the card is moved (rising, or dragged down), which
		// carries its layer with it
		const box = set.g.parentElement, o = box && box !== layer ? box.getBoundingClientRect() : null;
		const ox = o ? o.left : 0, oy = o ? o.top : 0;
		for (let k = 0; k < 4; k++) {
			const i = order[k], d = pose[i], dot = set.dots[i], sh = set.shadows[i];
			const px = Math.max(MIN_PX, base * d.s * grow), sc = px / BASE;
			const x = ring.cx + d.x * ring.r - BASE / 2 - ox, y = ring.cy + d.y * ring.r - BASE / 2 - oy;
			const a = clamp(d.a * alpha);
			const shape = `rotate(${d.rot.toFixed(3)}rad) scale(${(sc * d.sx).toFixed(3)},${(sc * d.sy).toFixed(3)})`;
			const at = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
			const lift = (T.near + (T.far - T.near) * d.h).toFixed(3);
			dot.style.transform = at + ' ' + shape;
			dot.style.opacity = a.toFixed(3);
			dot.style.zIndex = String(k + 1);
			sh.style.transform = `${at} translate(calc(var(--nm-x) * ${lift}),calc(var(--nm-y) * ${lift})) ${shape}`;
			sh.style.opacity = a.toFixed(3);
		}
	}

	// ─── The loop ───
	// One requestAnimationFrame for every set. It stops when there are none,
	// so an idle page costs nothing.
	let running = false;
	function wake() {
		if (running) return;
		running = true;
		requestAnimationFrame(frame);
	}
	function frame(now) {
		try {
			for (const set of [...sets]) {
				if (set.leaveT0 !== null && now - set.leaveT0 >= (set.gather ? GATHER : set.T.outMs)) { dropSet(set); continue; }
				const ring = measure(set);
				if (!ring) continue;
				set.ring = ring;
				draw(set, ring, poseOf(set, now), now);
			}
		} catch (err) {
			recover(err);
		}
		if (sets.size) requestAnimationFrame(frame);
		else running = false;
	}
	// The dots threw: reported, every set hidden; the targets end as their
	// calls come back, without dots, and the next tap starts afresh.
	function recover(err) {
		fail(null, 'the dots went wrong, so they are hidden until the next tap.', err);
		for (const set of [...sets]) dropSet(set);
	}

	// ─── Motion switched ───
	function motionChanged() {
		const now = reduced();
		if (now === calm) return;
		calm = now;
		for (const r of records.values()) {
			if (r.leaving || r.out <= 0) continue;
			if (calm) { if (r.set) dropSet(r.set); if (!r.load) r.el.dataset.dotsCalm = ''; }
			else { if (r.el.dataset.dotsCalm !== undefined) calmOff(r.el); if (!r.load || r.el.dataset.dotsLoad !== undefined) show(r); }
		}
	}
	lessMotion.addEventListener('change', motionChanged);
	new MutationObserver(motionChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });

	// The loading screen gone (loader.js, 'tdc-loader'): anything served or
	// loading under it that is still waiting gets its dots now.
	document.addEventListener('tdc-loader', () => {
		if (covered(null)) return;
		for (const r of records.values()) {
			if (r.leaving || r.out <= 0 || r.set) continue;
			if (!r.load || r.el.dataset.dotsLoad !== undefined) show(r);
		}
	});

	return {
		serve,
		track,
		scenes: SCENES.map((s) => ({ id: s.id, name: s.name, cat: s.cat, note: s.note, show: s.show, off: !!s.off, weight: s.weight || 1 })),
		cats: lib ? lib.cats : [],
		get names() { return SCENES.filter((s) => !s.off && !broken.has(s.id)).map((s) => s.id); },
		// True while the loop runs; page-light.js holds the light meanwhile
		// (UV, 30 Oct), so its repaints never take frames from the dots.
		get playing() { return running; },
		// An animation to play on repeat everywhere, or null for random.
		force(id) {
			if (id !== null && !byId.has(id)) { fail(null, `there is no animation called "${id}".`); return; }
			if (id === forced) return;
			forced = id;
			forcedV++;
		},
		get state() {
			return {
				busy: records.size, sets: sets.size, forced, reduced: calm,
				playing: [...sets].map((s) => ({ target: s.r.el, scene: s.scene.id, name: s.scene.name, at: s.ring, beside: s.beside }))
			};
		}
	};
})();
