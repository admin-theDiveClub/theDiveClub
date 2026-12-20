// The loader (UV, 29 Oct, items 10 and 11): a screen over every page until it
// has fully loaded, its data included, not just the HTML. Since UV's second
// look (29 Oct) it is see-through with a strong blur, not opaque. Loader A:
// the site's dots, big, in the middle of the screen, and the site icon exactly
// where the nav bar's icon sits, so as the loader fades the real one is left
// in the same spot. The screen itself is in layout.html, first in <body>, so
// it is there from the first paint; loader.css is its look.
//
//   TDCLoader.hold(promise, label)
//     how a page says "I am not ready until this settles". Every page's start
//     (its async block at the end) is wrapped in it; TDCDots.track holds what
//     it tracks, and league-nav.js the first tab's start and the tab bar.
//     Returns the promise. **Held after the screen has gone, it does not
//     bring it back** (UV, 9 Dec: the screen is for a page loading, nothing
//     else): the dots on the thing tapped, or the part loading, show that
//     wait (dots.js). A start that throws is reported ("TDC (Error): …") and
//     the page shown, held before or after
//   TDCLoader.shown()
//     the page's first content is drawn: the screen goes now, after its fonts
//     and two frames, without waiting for the holds still out, the network or
//     its pictures (UV, 20 Dec: on a page with a large load "the loader should
//     disappear when the page begins to populate", and what is still loading
//     shows its own dots). For the pages that fill in after they draw
//     (championship.js, competition.js); every other page waits for ready.
//     Holds still out carry on, and a failure among them is still said
//   TDCLoader.leaving()
//     the page is going elsewhere (TDC.requireSession sending a stranger to
//     sign in): the loader stays up until the browser has gone, rather than
//     showing a page for a moment on the way
//   TDCLoader.up  true while the screen is up. The dots' page-load queue
//     waits while it is (dots.js): its targets are under the screen
//   TDCLoader.covers(el)  true while el is under the screen (dots.js: what is
//     under it is shown, not faded in). No screen over one tab any more (UV,
//     9 Dec: the screen is for a page loading only; the tab cover of 5 Nov
//     went)
//
// Ready means, in this order: the page's own load (styles, scripts, the icon),
// its fonts, every hold settled, the network quiet (TDCNet: catches the nav's
// bell and picture, and the pages with no start of their own, sign-in for
// one), and the pictures on the page loaded; again until nothing new is held;
// then two frames, so what was drawn is painted behind the screen.
//
// The dive (UV, 3 Nov, replacing Loader A's dots): the wordmark behind, and
// the diver (scripts/dive.js, cloned from the layout's #tdc-dive-art) falling
// the screen's length into the portal at its foot. She starts only after
// GRACE, as for the dots' own page-load queue, so a page that is instant
// shows her still and fades. When the page is ready she is stopped (through
// once more, then the logo pose) as the screen fades; the fade does not wait
// for her. In both motion modes she is the loader, alone: no dots and no
// breathing ring (UV, 3 Nov: the ring is gone from the screen).
//
// The screen going up and down is said on the document as 'tdc-loader'
// ({ detail: { up } }), for the nav's diver (nav.js).
//
// Never silent (CLAUDE.md): a page still not ready after HANG is shown as it
// stands, and the line at the foot of the screen says what it was waiting
// for. If this script never runs at all, loader.css drops the screen after
// 30 s, so a broken script cannot lock the page.
//
// Needs: tdc.js (TDC.error), supabaseClient.js (TDCNet), dive.js.

const TDCLoader = (() => {
	const AREA = 'Loader';
	const GRACE = 150;     // ms, as the dots' page-load queue (dots.js)
	const HANG = 20000;    // ms, as a call with no answer (dots.js)
	const ERROR_MS = 8000;

	const box = document.getElementById('tdc-loader');
	if (box) box.dataset.state = 'up';   // the CSS fallback timer stops

	const holds = new Set();   // { promise, label } still out
	let up = !!box, away = false;
	let stage = 'the page';    // what it is waiting on, for the hang message
	let hideTimer = 0;         // hides the faded screen; stopped if it comes back

	// The diver: a copy of the layout's drawing, in the screen's stage.
	const dive = (() => {
		const stage = box && box.querySelector('.tdc-loader-dive');
		const art = document.getElementById('tdc-dive-art');
		if (!stage) return null;
		if (!art || typeof TDCDive === 'undefined') {
			console.error(`[${AREA}] the dive (dive.js, #tdc-dive-art) is not on this page, so the loading screen has no diver.`);
			return null;
		}
		const svg = art.content.querySelector('svg.dive').cloneNode(true);
		svg.removeAttribute('role');
		svg.removeAttribute('aria-label');
		stage.append(svg);
		// The scene (portal, ladder and diver) takes the screen's width over
		// the golden ratio (UV, 3 Nov: padding at the sides), within the
		// dive's own height and size limits; the wordmark is as wide as the
		// scene, times --loader-wordmark.
		const onLayout = ({ scene }) => box.style.setProperty('--loader-wordmark-width', `${scene}px`);
		return TDCDive.attach(svg, { frame: 'fit', across: 1 / 1.618, onLayout });
	})();
	const say = () => document.dispatchEvent(new CustomEvent('tdc-loader', { detail: { up } }));

	function hold(promise, label) {
		if (!box) return promise;
		// The screen has gone: it stays gone (UV, 9 Dec). A failure is still
		// said, as it was while the screen was up.
		if (!up) {
			Promise.resolve(promise).catch((err) => fail(`${label || 'the page'} could not finish loading, so it is shown as it stands.`, err));
			return promise;
		}
		const h = { promise: Promise.resolve(promise), label: label || 'the page' };
		holds.add(h);
		h.promise.then(() => holds.delete(h), (err) => {
			holds.delete(h);
			fail(`${h.label} could not finish loading, so the page is shown as it stands.`, err);
		});
		return promise;
	}

	function leaving() { away = true; }

	let drawn = null;
	const firstDraw = new Promise((r) => { drawn = r; });
	function shown() { drawn(); }

	const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
	// Pictures still loading that the page will wait for: not a lazy one,
	// which loads only when scrolled to.
	function pictures() {
		const out = [...document.images].filter((i) => !i.complete && i.loading !== 'lazy');
		return Promise.all(out.map((i) => new Promise((r) => {
			i.addEventListener('load', r, { once: true });
			i.addEventListener('error', r, { once: true });
		})));
	}

	async function ready() {
		stage = 'the page’s files';
		if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
		stage = 'its fonts';
		if (document.fonts) await document.fonts.ready;
		for (;;) {
			while (holds.size) {
				stage = null;   // what is still held, read when it is asked for (waitingFor)
				await Promise.allSettled([...holds].map((h) => h.promise));
			}
			stage = 'the network';
			if (typeof TDCNet !== 'undefined' && TDCNet.quiet) await TDCNet.quiet();
			stage = 'its pictures';
			await pictures();
			if (!holds.size) break;
		}
		await frame();
		await frame();
	}

	// What it is waiting on now, for the hang message: the holds still out
	// (not those out when the wait began, which named a page's start long
	// finished), else the stage.
	const waitingFor = () => stage || [...new Set([...holds].map((h) => h.label))].join(', ') || 'the page';

	// ─── The screen goes ───
	function hide() {
		if (!up) return;
		up = false;
		box.dataset.state = 'leaving';
		box.setAttribute('aria-busy', 'false');
		if (dive) dive.stop();
		say();
		// Hidden once it has faded; it does not come back (UV, 9 Dec).
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => { box.hidden = true; }, fadeMs() + 50);
	}

	function fadeMs() {
		const s = getComputedStyle(box).getPropertyValue('--loader-fade').trim();
		return (parseFloat(s) || 0) * (s.endsWith('ms') ? 1 : 1000);
	}

	// A failure: to the console, and on its own line at the foot of the screen
	// (the dots' look, dots.css), the page having none that every page shares.
	let errBox = null, errLine = null, errTimer = 0;
	function fail(message, detail) {
		if (!errBox) {
			errBox = document.createElement('div');
			errBox.className = 'tdc-dots-error tdc-loader-error';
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

	// The one showing of the screen: from the page opening until ready, then
	// the fade.
	function cycle() {
		const hang = setTimeout(() => {
			if (!up) return;
			fail(`the page was still loading after ${HANG / 1000} s (waiting for ${waitingFor()}), so it is shown as it stands.`);
			hide();
		}, HANG);

		// Ready, or the page's first content drawn (shown), whichever is first
		const early = firstDraw.then(async () => {
			if (document.fonts) await document.fonts.ready;
			await frame();
			await frame();
		});
		Promise.race([ready(), early]).then(() => {
			clearTimeout(hang);
			if (!away) hide();
		}, (err) => {
			clearTimeout(hang);
			fail('the loading screen could not tell when the page was ready, so the page is shown as it stands.', err);
			hide();
		});

		// The diver, once the page has not been instant.
		setTimeout(() => {
			if (up && dive) dive.start();
		}, GRACE);
	}

	if (box) cycle();

	const covers_ = () => up;

	return {
		hold,
		shown,
		leaving,
		covers: covers_,
		get up() { return up; }
	};
})();
