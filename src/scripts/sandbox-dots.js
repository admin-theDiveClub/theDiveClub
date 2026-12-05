// The dots' sandbox (/sandbox/dots/): real site components that pretend to
// call the network, for studying scripts/dots.js. Every tap shows its change
// at once, as on the site (UV, 5 Dec: input reacts first), and the dots play
// until the pretend call is back. Nothing here touches the database. The
// delay is a pretend call's length, give or take a fifth.

(() => {
	const AREA = 'Sandbox dots';
	const $ = (id) => document.getElementById(id);
	const root = document.documentElement;
	const delay = $('dots-delay'), delayOut = $('dots-delay-out'), stat = $('dots-stat');
	if (typeof TDCDots === 'undefined') { TDC.error(AREA, 'dots.js is not loaded.', null, stat); return; }

	delay.addEventListener('input', () => { delayOut.textContent = (+delay.value).toFixed(1) + 's'; });
	const fakeCall = () => new Promise((resolve) => setTimeout(resolve, +delay.value * 1000 * (0.8 + Math.random() * 0.4)));

	// ─── The stage ───
	function ringOn(face, icons, initial) {
		face.classList.add('tdc-ring');
		face.innerHTML = TDCRing.svg(6);
		try {
			return new TDCRing.RingStatus(face, { icons, initial });
		} catch (err) {
			TDC.error(AREA, 'an icon could not be drawn: ' + icons.join(', '), err);
			return null;
		}
	}
	for (const b of document.querySelectorAll('[data-icon]')) ringOn(b.querySelector('.dots-face'), [b.dataset.icon], b.dataset.icon);

	// What each target changes, at the tap.
	const changes = new Map();
	const count = $('dots-count');
	let countN = +count.textContent;
	changes.set(count, () => { count.textContent = ++countN; });
	const tabs = [...document.querySelectorAll('.dots-tabs .league-nav-item')];
	for (const tab of tabs) changes.set(tab, () => { for (const x of tabs) x.toggleAttribute('aria-current', x === tab); tab.setAttribute('aria-current', 'page'); });

	// The switch: its knob is the site's own ring, a tick on and empty off.
	const sw = $('dots-switch');
	const swRing = ringOn(sw.querySelector('.tdc-ring'), ['tick'], 'empty');
	sw.style.setProperty('--p', '0');
	function slide(to) {
		const from = parseFloat(sw.style.getPropertyValue('--p')) || 0, t0 = performance.now(), ms = 350;
		const step = (now) => {
			const u = Math.min(1, (now - t0) / ms), e = u * u * (3 - 2 * u);
			sw.style.setProperty('--p', (from + (to - from) * e).toFixed(3));
			if (u < 1) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	}
	changes.set(sw, () => {
		const on = sw.getAttribute('aria-checked') !== 'true';
		sw.setAttribute('aria-checked', String(on));
		if (swRing) swRing.drawTo(on ? 'tick' : 'empty');
		slide(on ? 1 : 0);
	});

	// A tap changes the target at once, then its pretend call; tapped again
	// while the call is out, the dots wait for both.
	for (const b of document.querySelectorAll('[data-icon], .dots-count, .dots-target, .dots-tabs .league-nav-item, .dots-switch')) {
		b.addEventListener('click', () => {
			if (b.matches('.league-nav-item[aria-current]')) return;   // already the chosen tab
			const change = changes.get(b);
			if (change) change();
			TDCDots.serve(b, fakeCall());
		});
	}

	// ─── The controls ───
	const move = $('dots-move'), random = $('dots-random');
	move.innerHTML = TDCDots.cats.map(([cat, name]) => `<optgroup label="${name}">`
		+ TDCDots.scenes.filter((s) => s.cat === cat).map((s) => `<option value="${s.id}">${s.name}</option>`).join('') + '</optgroup>').join('');
	const force = () => TDCDots.force(random.checked ? null : move.value);
	move.addEventListener('change', () => { random.checked = false; force(); });
	random.addEventListener('change', force);

	// Reduced motion without changing the device's setting: data-motion on
	// the page's root, which the dots read.
	const motion = $('dots-motion'), motionNote = $('dots-motion-note'), lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
	const noteMotion = () => {
		motionNote.textContent = 'This device ' + (lessMotion.matches ? 'asks for less motion.' : 'does not ask for less motion.')
			+ ' Reduced: no dots; a tapped target breathes while it waits, and the nav\'s diver dives; things loading with the page stay hidden until they are back.';
	};
	noteMotion();
	lessMotion.addEventListener('change', noteMotion);
	motion.addEventListener('change', () => {
		if (motion.value) root.dataset.motion = motion.value;
		else delete root.dataset.motion;
	});

	const label = (el) => (el && (el.getAttribute('aria-label') || el.textContent.trim().split('\n')[0])) || 'something';
	setInterval(() => {
		const s = TDCDots.state;
		const playing = s.playing.map((p) => `${label(p.target)}: ${p.name}`).join(' · ');
		stat.textContent = (playing || (s.busy ? `${s.busy} waiting` : 'Nothing waiting')) + (s.forced ? ' (on repeat)' : '') + (s.reduced ? ' · reduced motion' : '');
	}, 150);

	// ─── Simulate page load ───
	// Everything on the stage goes back to loading, each for its own time:
	// about a quarter within 0.15 s (they should show nothing), the rest up to
	// the network delay. Each is tracked: hidden, its own dots on it, and it
	// fades in when it is back.
	const loadBtn = $('dots-load'), instant = $('dots-instant'), log = $('dots-log');
	const LOADING = [
		{ el: document.querySelector('.dots-tabs'), name: 'Tabs' },
		...[...document.querySelectorAll('.dots-tiles [data-icon]')].map((el) => ({ el, name: el.getAttribute('aria-label') })),
		{ el: count, name: 'Counter' },
		...[...document.querySelectorAll('.dots-sandbox .list-row')].flatMap((row, k) => [
			{ el: row.querySelector('.list-row-main'), name: `Row ${k + 1}` },
			{ el: row.querySelector('.list-row-actions > *'), name: k ? 'Switch' : 'Move' }
		]),
		...[...document.querySelectorAll('.dots-target')].map((el) => ({ el, name: el.textContent }))
	];
	function showLog(all) {
		log.innerHTML = '';
		for (const w of all) {
			const li = document.createElement('li');
			li.textContent = `${w.name} · ${(w.ms / 1000).toFixed(2)} s · ${!w.back ? 'loading' : w.ms < 150 ? 'instant: nothing shown' : w.dots ? 'hidden, its dots on it, faded in' : 'hidden, faded in'}`;
			log.append(li);
		}
	}
	loadBtn.addEventListener('click', () => {
		loadBtn.disabled = true;
		const all = LOADING.map((x) => ({ ...x, ms: instant.checked || Math.random() < 0.25 ? 20 + Math.random() * 110 : 150 + Math.random() * (+delay.value * 1000 - 150) }));
		let left = all.length;
		for (const w of all) {
			const call = new Promise((resolve) => setTimeout(resolve, w.ms)).then(() => {
				w.back = true; showLog(all);
				if (--left === 0) loadBtn.disabled = false;
			});
			TDCDots.track(w.el, call);
			setTimeout(() => { if (!w.back && TDCDots.state.playing.some((p) => p.target === w.el)) w.dots = true; }, 200);
		}
		showLog(all);
	});

	// ─── Failures ───
	// Each button makes one thing go wrong on the stage, at the network delay.
	// The dots should say so ("TDC (Error)", on their own line or, ticked,
	// this section's) and the target should still end right: once nothing is
	// out, the log lists anything still marked.
	const fails = [...document.querySelectorAll('[data-fail]')];
	const failStatus = $('dots-fail-status'), failLog = $('dots-fail-log'), ownLine = $('dots-own-line');
	const note = (s) => { const li = document.createElement('li'); li.textContent = s; failLog.append(li); };
	const status = () => (ownLine.checked ? failStatus : undefined);
	const tile = (icon) => document.querySelector(`.dots-tiles [data-icon="${icon}"]`);
	const [bookBtn, saveBtn] = document.querySelectorAll('.dots-target');
	let away = 0;
	function lift(el, ms) {
		const parent = el.parentNode, next = el.nextSibling;
		el.remove();
		away++;
		note(`${label(el)}: taken off the page; its dots stay where it was.`);
		setTimeout(() => { parent.insertBefore(el, next); away--; note(`${label(el)}: put back.`); }, ms);
	}
	function endCheck() {
		const t0 = performance.now();
		let quiet = 0;
		const poll = () => {
			const s = TDCDots.state, idle = s.busy === 0 && s.sets === 0 && !away && performance.now() - t0 > 500;
			quiet = idle ? quiet + 1 : 0;
			if (quiet < 6) { setTimeout(poll, 100); return; }
			const marked = [...document.querySelectorAll('[data-dots], [data-dots-load], [data-dots-calm]')];
			note(marked.length ? 'Still marked: ' + marked.map(label).join(', ') : 'All clear: nothing is left marked.');
			for (const b of fails) b.disabled = false;
		};
		poll();
	}
	const RUNS = {
		removed() {
			const b = tile('bell');
			TDCDots.serve(b, fakeCall(), { status: status() });
			setTimeout(() => lift(b, Math.max(1500, +delay.value * 1000)), 300);
		},
		throws() {
			TDCDots.serve(bookBtn, fakeCall(), { status: status(), reveal: () => { throw new Error('a reveal that throws, on purpose'); } });
		},
		hang() {
			note('Profile: its call never comes back; the dots give up on it after 20 s.');
			TDCDots.serve(tile('user'), new Promise(() => {}), { status: status() });
		},
		reject() {
			// The page reports its own call's error; the dots go as for any answer.
			const call = new Promise((ok, no) => setTimeout(() => no(new Error('TDC (Error): Save settings could not be saved (on purpose).')), +delay.value * 1000));
			TDCDots.serve(saveBtn, call, { status: status() }).catch((err) => TDC.showSupabaseError(AREA, err, failStatus));
		},
		missing() {
			const ghost = document.createElement('button');
			ghost.setAttribute('aria-label', 'A button that is not on the page');
			TDCDots.serve(ghost, fakeCall(), { status: status() });
		},
		engine() {
			if (TDCDots.state.reduced) { note('Reduced motion: the dots do not run, so there is nothing of theirs to break.'); return; }
			// Measured every frame, the button throws for a moment.
			TDCDots.serve(bookBtn, fakeCall(), { status: status() });
			setTimeout(() => { bookBtn.getBoundingClientRect = () => { throw new Error('a measurement that throws, on purpose'); }; }, 400);
			setTimeout(() => { delete bookBtn.getBoundingClientRect; }, 1500);
		}
	};
	for (const b of fails) {
		b.addEventListener('click', () => {
			for (const x of fails) x.disabled = true;
			failLog.innerHTML = '';
			TDC.status(failStatus, '', '');
			note(b.textContent + ':');
			try { RUNS[b.dataset.fail](); }
			catch (err) { TDC.error(AREA, 'the failure could not be set up.', err, failStatus); }
			endCheck();
		});
	}
})();
