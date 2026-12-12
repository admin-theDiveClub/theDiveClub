// The light (UV, 7 Nov, the site's design): on every page but the match page it moves
// freely all round the screen, in a band just outside it, and never comes inside. Its
// place is a share of the way round the screen (round, clockwise from the top left
// corner) and a share of the way out across the band (out), each eased from one random
// point to the next, round the short way, so no move can cross the screen. Its glow is
// off (design.css): it is seen only in what it casts. The shadow falls straight away
// from it and is longer the nearer it is: twice --page-inset-offset at the screen's
// edge, once at the band's outer edge. A value is written only when it has changed:
// each write restyles every element on the page (the offset is inherited from <html>)
// and repaints every shadow. The match page keeps the drift below, for the stage.
//
// The light on the match page (UV, 29 Oct): the green glow above every page drifts, slowly,
// from one random point to the next, and the shadow round the screen's edges
// is cast by it, as if the page were set into the phone and lit from above:
// the frame's lip nearest the light shades the top edge and the side the
// light is on. global.css draws both (body::before, body::after); this only moves
// them, through four properties on <html>:
//
//   --page-light-x   the light's distance right of the screen's centre (px)
//   --page-light-y   its distance above the top of the screen (px)
//   --page-shadow-x, --page-shadow-y   the shadow's offset (away from the light,
//                    which puts the shadow on the edges nearest it)
//
// Each move takes --page-glow-move, eased in and out, so the light comes to
// rest at every point before the next is picked. Points stay within
// --page-glow-drift-x (a share of the screen's width either side of the
// centre) and --page-glow-drift-y (px either side of --page-glow-rise), and
// the light never comes below the top of the screen. The tokens are read again
// at every move, so a change on /sandbox/ takes hold at the next one.
//
// The shadow is pushed --page-inset-offset along the line from the light to
// the screen's centre: with the light so far up that is nearly straight down,
// so its sideways part is multiplied by --page-inset-lean to be seen at all.
//
// Loaded in <head>, after the stylesheets, so the first paint already has the
// light where it is. Its place is kept for the session (sessionStorage), so
// moving between pages carries on the drift rather than jumping. Written
// every STEP ms, not on every frame (3 Nov: battery), so little runs between
// writes: a timer sleeps until just before the step, then the write waits
// for the screen's own next frame (requestAnimationFrame), so every step is
// the same number of frames apart (UV, 11 Dec: a 40 ms timer landed 2 or 3
// frames apart at 60 Hz, 4 or 5 at 120 Hz, and read as a stutter). On a page
// so full that a write takes long, the steps come further apart, evenly, so the
// light never takes more than a SHARE of the time (pace, below). With
// reduced motion the light rests at the centre: the device's setting, unless
// the profile menu's toggle or the phone saving power has put its own on
// <html> (data-motion, prefs.js).
//
// It also rests where it is once nobody has touched the page for REST ms
// (UV, 3 Nov: a phone left open on the table at the bar redrew the screen 15
// times a second for nothing), and drifts on from there at the next touch,
// key, scroll or wheel, or when the page is shown again. It slows to that rest
// and picks up speed from any stop over EASE ms, never halting dead or starting
// at full speed (UV, 12 Dec). Nothing runs while the page is hidden.
(function () {
	'use strict';
	// 30 a second: every second frame at 60 Hz, every fourth at 120 (UV, 9 Dec: "a bit
	// smoother"; 66 ms, 15 a second, showed as a stutter; 40 ms, on a timer, 11 Dec)
	var STEP = 1000 / 30;
	var EARLY = 12;      // the timer wakes this long before the step; the frame does the rest
	var SLACK = 4;       // a frame this much short of STEP still takes the step
	var REST = 30000;
	var EASE = 900;      // from still to full speed, and to a rest, ms
	var SHARE = 1 / 3;   // the most of the time its writes may take
	var SLOWEST = 100;   // the furthest apart two steps get, ms
	var ORBIT = !/^\/match\/?$/.test(location.pathname);
	var KEY = ORBIT ? 'tdc.light.orbit' : 'tdc.light';
	var BAND = 300;       // the orbit's band: its width, px
	var SPEED = 120;      // how fast it travels, px a second
	var SHORTEST = 4000;  // the least one move takes, ms
	var shownX = '', shownY = '', shownLX = '', shownLY = '';
	// In use (UV, 16 Nov): while a finger or button is down, and for SETTLE ms
	// after the last scroll, the light holds, so a tap or a scroll never waits
	// on the whole page being restyled for a shadow.
	var SETTLE = 400;
	var pressed = new Set(), usedUntil = 0;
	var root = document.documentElement;
	var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	var cfg, from, to, done, dur, last = 0, running = false;
	var speed = 0;       // 0 still, 1 its full speed
	var pace = STEP, cost = 0;   // ms between steps on this page, and what a write takes
	var timer = null, frame = null, lastFrame = 0, touched = performance.now(), resting = false;

	function read() {
		var cs = getComputedStyle(root);
		function n(name, fallback) {
			var v = parseFloat(cs.getPropertyValue(name));
			return isFinite(v) ? v : fallback;
		}
		var move = cs.getPropertyValue('--page-glow-move').trim();
		cfg = {
			rise: n('--page-glow-rise', 760),
			driftX: n('--page-glow-drift-x', 0.25),
			driftY: n('--page-glow-drift-y', 100),
			move: Math.max(1000, /ms$/.test(move) ? parseFloat(move) : n('--page-glow-move', 30) * 1000),
			offset: n('--page-inset-offset', 30),
			lean: n('--page-inset-lean', 4)
		};
	}

	function pick() {
		if (ORBIT) return { round: Math.random(), out: Math.random() };
		return {
			x: (Math.random() * 2 - 1) * cfg.driftX * window.innerWidth,
			y: (Math.random() * 2 - 1) * cfg.driftY
		};
	}

	function shortWay(a, b) { return ((b - a + 1.5) % 1) - 0.5; }   // -0.5 to 0.5, the wrap taken

	// How long the next move takes.
	function moveTime() {
		if (!ORBIT) return cfg.move;
		var far = Math.abs(shortWay(from.round, to.round)) * 2 * (window.innerWidth + window.innerHeight);
		return Math.max(SHORTEST, far / SPEED * 1000);
	}

	// Screen coordinates of a place on the orbit: the screen's edge pushed out by depth,
	// walked clockwise from its top left corner.
	function locate(round, depth) {
		var w = window.innerWidth + 2 * depth, h = window.innerHeight + 2 * depth;
		var along = (((round % 1) + 1) % 1) * 2 * (w + h);
		if (along < w) return { x: -depth + along, y: -depth };
		along -= w;
		if (along < h) return { x: w - depth, y: -depth + along };
		along -= h;
		if (along < w) return { x: w - depth - along, y: h - depth };
		along -= w;
		return { x: -depth, y: h - depth - along };
	}

	function writeShadow(x, y) {
		if (x !== shownX) root.style.setProperty('--page-shadow-x', shownX = x);
		if (y !== shownY) root.style.setProperty('--page-shadow-y', shownY = y);
	}

	// A sixteenth of one of the screen's own pixels (UV, 12 Dec: "its very clear how
	// not-smooth it is"): finer than the eye can tell on an edge, so a shadow glides,
	// its edge shading from one pixel into the next. Whole screen pixels (11 Dec) made
	// it stand still and jump: on a laptop it moved in 4 frames of 100, up to a quarter
	// of a second apart, and sideways and down at different moments. Coarser shares of
	// a pixel shimmer (tenths of a CSS pixel, 17 Nov, are a third of a phone's). The
	// match page's drift is some thirty times slower and its stage dear to repaint:
	// quarters there. (Safari draws a set-in shadow at whole screen pixels whatever
	// it is given.)
	var PARTS = ORBIT ? 16 : 4;
	function px(v) {
		var d = (window.devicePixelRatio || 1) * PARTS;
		return (Math.round(v * d) / d).toFixed(4) + 'px';
	}

	function putOrbit(p) {
		// At rest (less motion): straight down.
		if (p.round === undefined) { writeShadow('0px', px(cfg.offset)); return; }
		var at = locate(p.round, p.out * BAND);
		var vx = window.innerWidth / 2 - at.x, vy = window.innerHeight / 2 - at.y;
		var len = Math.hypot(vx, vy) || 1;
		var shadow = cfg.offset * (2 - p.out);
		writeShadow(px(vx / len * shadow), px(vy / len * shadow));
	}

	// p: the light's place, x from the centre and y from the rise
	function put(p) {
		if (ORBIT) { putOrbit(p); return; }
		var lx = p.x, ly = Math.max(0, cfg.rise + p.y);
		var vx = -lx, vy = window.innerHeight / 2 + ly;   // light to the screen's centre
		var len = Math.hypot(vx, vy) || 1;
		var x = px(lx), y = px(ly);
		if (x !== shownLX) root.style.setProperty('--page-light-x', shownLX = x);
		if (y !== shownLY) root.style.setProperty('--page-light-y', shownLY = y);
		// An inset shadow lies on the side opposite its offset, so an offset
		// pointing away from the light puts it on the edges nearest the light,
		// as the screen's frame would, set into the phone and lit from above
		writeShadow(px(vx / len * cfg.offset * cfg.lean), px(vy / len * cfg.offset));
	}

	function at() {
		var t = Math.min(1, done / dur);
		var e = 0.5 - 0.5 * Math.cos(Math.PI * t);
		if (ORBIT) return { round: from.round + shortWay(from.round, to.round) * e, out: from.out + (to.out - from.out) * e };
		return { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
	}

	// The light holds while the loading screen (loader.js) is up or the dots
	// (dots.js) are playing anywhere on the page (UV, 30 Oct). Every move of
	// the light repaints whatever is cast by it, and on the match page that
	// is the stage's shadows and filters (and the loading screen's blur over
	// them): on a phone it took frames from the dots, which crawled, first on
	// the loading screen and then on the cream ring. Nothing is seen moving
	// through the blur, and the drift is too slow to miss for a moment.
	// Before loader.js has run, the screen is up if it is on the page and not
	// hidden.
	function hold() {
		if (pressed.size || performance.now() < usedUntil) return true;   // somebody using the page (UV, 16 Nov)
		if (performance.now() < (window.TDCLightHeldUntil || 0)) return true;   // a dropdown moving (tdc-controls.js)
		if (typeof TDCDots !== 'undefined' && TDCDots.playing) return true;
		if (typeof TDCLoader !== 'undefined') return TDCLoader.up;
		var box = document.querySelector('.tdc-loader');
		return !!box && !box.hidden;
	}

	// The next step: the timer sleeps until just before it, then each frame is
	// asked until one is STEP after the last write's, so the writes sit on the
	// screen's frames, evenly
	function schedule() {
		timer = setTimeout(function () {
			timer = null;
			frame = requestAnimationFrame(onFrame);
		}, pace - EARLY);
	}
	function onFrame(ts) {
		frame = null;
		if (ts - lastFrame < pace - SLACK) { frame = requestAnimationFrame(onFrame); return; }
		lastFrame = ts;
		tick(ts);
	}
	function stop() {
		clearTimeout(timer);
		cancelAnimationFrame(frame);
		timer = frame = null;
	}

	// What a write takes here, the page's restyle with it (asking for a size makes it
	// happen now instead of at the end of the same frame), and so how far apart the
	// steps are. Eased, so one slow write does not change the beat.
	function write() {
		var x = shownX, y = shownY, t = performance.now();
		put(at());
		if (x === shownX && y === shownY) return;
		void root.offsetWidth;
		cost += (performance.now() - t - cost) * 0.1;
		pace = Math.min(SLOWEST, Math.max(STEP, cost / SHARE));
	}

	// now: the frame's own time, so each move is as long as the time between frames
	function tick(now) {
		if (!running || document.hidden) return;
		var gone = Math.max(0, Math.min(now - last, pace * 2));
		// Nobody has touched the page for REST: it slows to a stop, then no timer
		// until somebody does
		var tired = performance.now() - touched >= REST;
		if (tired && speed === 0) { resting = true; return; }
		schedule();
		last = now;
		// Held, it stops at once, to leave the page free, and carries on from where it
		// was once let go
		if (hold()) { speed = 0; return; }
		speed = Math.max(0, Math.min(1, speed + (tired ? -gone : gone) / EASE));
		// Time counts only while the page is shown, a step at most two, so a page
		// brought back from the background carries on where it was
		done += gone * speed * speed * (3 - 2 * speed);
		if (done >= dur) {
			from = to;
			read();
			to = pick();
			done = 0;
			dur = moveTime();
		}
		write();
	}

	// The timer, if it should be running and is not
	function go() {
		if (!running || timer || frame || resting || document.hidden) return;
		last = lastFrame = performance.now();
		speed = 0;
		schedule();
	}

	function start() {
		if (running) return;
		running = true;
		touched = performance.now();
		resting = false;
		go();
	}

	function still() {
		running = false;
		stop();
		read();
		put({ x: 0, y: 0 });
	}

	read();
	try {
		var kept = JSON.parse(sessionStorage.getItem(KEY) || 'null');
		if (kept && kept.from && kept.to && isFinite(kept.done) && kept.dur > 0) {
			from = kept.from; to = kept.to; done = kept.done; dur = kept.dur;
		}
	} catch (e) {
		console.warn('[Light] Could not read its place; it starts afresh.', e);
	}
	if (!from) {
		from = pick(); to = pick(); done = 0; dur = moveTime();
	}

	window.addEventListener('pagehide', function () {
		try {
			sessionStorage.setItem(KEY, JSON.stringify({ from: from, to: to, done: done, dur: dur }));
		} catch (e) {
			console.warn('[Light] Could not keep its place for the next page.', e);
		}
	});
	window.addEventListener('resize', function () { if (!running) put({ x: 0, y: 0 }); });

	// Somebody is there: the rest starts again, and a resting light drifts on
	function wake() {
		touched = performance.now();
		if (resting) { resting = false; go(); }
	}
	['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
		window.addEventListener(type, wake, { passive: true, capture: true });
	});
	document.addEventListener('scroll', wake, { passive: true, capture: true });

	// In use: a finger or button down holds the light until it lifts; a scroll
	// or wheel holds it until SETTLE after the last one. Leaving the page lets
	// go of any press it never heard lift.
	function used() { usedUntil = performance.now() + SETTLE; }
	window.addEventListener('pointerdown', function (e) { pressed.add(e.pointerId); }, { passive: true, capture: true });
	['pointerup', 'pointercancel'].forEach(function (type) {
		window.addEventListener(type, function (e) { pressed.delete(e.pointerId); used(); }, { passive: true, capture: true });
	});
	window.addEventListener('wheel', used, { passive: true, capture: true });
	document.addEventListener('scroll', used, { passive: true, capture: true });
	window.addEventListener('blur', function () { pressed.clear(); });
	document.addEventListener('visibilitychange', function () { if (document.hidden) pressed.clear(); });
	document.addEventListener('visibilitychange', function () {
		if (document.hidden) { stop(); return; }
		wake();
		go();
	});

	// data-motion="reduce" or "full" overrides the device, as in dots.js
	function isCalm() {
		var m = root.dataset.motion;
		return m === 'reduce' || (m !== 'full' && calm.matches);
	}
	function motionChanged() { if (isCalm()) still(); else start(); }
	calm.addEventListener('change', motionChanged);
	new MutationObserver(motionChanged).observe(root, { attributes: true, attributeFilter: ['data-motion'] });

	if (isCalm()) still();
	else { put(at()); start(); }
})();
