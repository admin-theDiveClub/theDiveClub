// The table's sliders (/sandbox/table/; UV, 10 Dec): a slider for each of the
// pool table's tunables (TDCPoolSim.P, pool-sim.js), changed while the table
// plays, in a card for what it acts on (UV: "balls, cushions, cloth, shot"). Each shows its value, its min and max at the ends of its groove, and
// a hint of what it does over it on hover (or while a finger holds it).
// Nothing is kept: a reload brings back pool-sim.js's values.
//
// Needs: tdc.js (TDC.error), pool-sim.js; styles .ts-* in sandbox.css.
(() => {
	'use strict';
	const AREA = 'Table sliders';

	// The cards, in UV's order
	const GROUPS = [
		{ key: 'balls', name: 'Balls' },
		{ key: 'cushions', name: 'Cushions' },
		{ key: 'cloth', name: 'Cloth' },
		{ key: 'shot', name: 'Shot' },
	];
	// key: TDCPoolSim.P's; group: its card; the hints in plain words, as UV reads them
	const SLIDERS = [
		{ key: 'hardCut', group: 'shot', label: 'Hard cut from', min: 20, max: 72, step: 1, hint: 'Degrees. A straight pot cut thinner than this counts as hard: only then, or when no straight pot is on, may a double be played.' },
		{ key: 'speed', group: 'shot', label: 'Speed', min: 0.25, max: 2, step: 0.05, hint: 'Plays the whole table slower or faster. The physics stay the same.' },
		{ key: 'cs', group: 'cloth', label: 'Cloth speed', min: 0.5, max: 8, step: 0.1, hint: 'How quickly a rolling ball slows down. Higher stops the balls sooner.' },
		{ key: 'cg', group: 'cloth', label: 'Cloth grip', min: 2, max: 60, step: 1, hint: 'How hard the cloth grips a sliding ball: it slows it and wears its spin off. Higher: a struck ball rolls naturally sooner.' },
		{ key: 'tbFade', group: 'cloth', label: 'Top and bottom fade', min: 0.2, max: 3, step: 0.05, hint: 'How quickly topspin and backspin wear off on the cloth, on top of the grip. Higher: screw and follow fade sooner.' },
		{ key: 'ks', group: 'cushions', label: 'Cushion speed loss', min: 0, max: 0.8, step: 0.01, hint: 'The share of a ball\'s speed lost off a cushion. Higher: balls come off the cushions slower.' },
		{ key: 'kg', group: 'cushions', label: 'Cushion grip', min: 0, max: 1, step: 0.01, hint: 'The share of a ball\'s side spin a cushion takes off. Higher: less side spin after a cushion.' },
		{ key: 'kgTB', group: 'cushions', label: 'Top and bottom fade', min: 0, max: 1, step: 0.01, hint: 'The share of a ball\'s topspin and backspin a cushion takes off. Higher: less screw or follow after a cushion.' },
		{ key: 'side', group: 'cushions', label: 'Side off cushions', min: 0, max: 1.5, step: 0.01, hint: 'How far side spin bends the angle a ball takes off a cushion.' },
		{ key: 'wyKeep', group: 'cloth', label: 'Side spin fade', min: 0, max: 0.5, step: 0.01, hint: 'How quickly side spin wears off on the cloth. Higher: it is gone sooner.' },
		{ key: 'bb', group: 'balls', label: 'Ball to ball loss', min: 0, max: 0.5, step: 0.01, hint: 'The share of speed lost when two balls hit. Higher: the object ball goes off slower.' },
		{ key: 'sw', group: 'balls', label: 'Swerve', min: 0, max: 0.6, step: 0.01, hint: 'How much side spin curves a ball\'s path after it hits something.' },
	];

	const grid = document.getElementById('ts-grid');
	const statusEl = document.getElementById('hero-status');
	try {
		if (typeof TDCPoolSim === 'undefined' || !TDCPoolSim.P) throw new Error('the page needs scripts/pool-sim.js, loaded before this.');
		const P = TDCPoolSim.P;
		const places = (step) => (String(step).split('.')[1] || '').length;
		const el = (tag, cls, text) => {
			const e = document.createElement(tag);
			if (cls) e.className = cls;
			if (text != null) e.textContent = text;
			return e;
		};
		const cards = {};
		GROUPS.forEach((g) => {
			const card = el('section', 'ts-card');
			card.setAttribute('aria-label', g.name);
			const list = el('div', 'ts-sliders');
			card.append(el('h2', 'ts-card-name', g.name), list);
			grid.appendChild(card);
			cards[g.key] = list;
		});
		SLIDERS.forEach((s) => {
			if (!(s.key in P)) throw new Error('the table has no setting "' + s.key + '".');
			if (!cards[s.group]) throw new Error('the slider ' + s.key + ' has no card "' + s.group + '".');
			const id = 'ts-' + s.key, dp = places(s.step), show = (v) => Number(v).toFixed(dp);
			const cell = el('div', 'ts-cell');
			const head = el('div', 'ts-head');
			const label = el('label', 'ts-label', s.label);
			label.htmlFor = id;
			const out = el('output', 'ts-value', show(P[s.key]));
			out.htmlFor = id;
			head.append(label, out);
			const input = el('input', 'ts-range');
			Object.assign(input, { type: 'range', id, min: s.min, max: s.max, step: s.step, value: P[s.key] });
			input.dataset.control = 'none';
			const hintId = id + '-hint';
			input.setAttribute('aria-describedby', hintId);
			// The groove filled with green up to the handle
			const fill = () => input.style.setProperty('--ts-at', ((input.value - s.min) / (s.max - s.min) * 100) + '%');
			fill();
			input.addEventListener('input', () => {
				const v = parseFloat(input.value);
				if (!Number.isFinite(v)) return;
				P[s.key] = v;
				out.textContent = show(v);
				fill();
			});
			// A finger holding the slider shows its hint, as a pointer over it does
			input.addEventListener('pointerdown', () => cell.classList.add('is-held'));
			const letGo = () => cell.classList.remove('is-held');
			['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => input.addEventListener(ev, letGo));
			const ends = el('div', 'ts-ends');
			ends.append(el('span', null, show(s.min)), el('span', null, show(s.max)));
			const hint = el('div', 'ts-hint', s.hint);
			hint.id = hintId;
			hint.setAttribute('role', 'tooltip');
			cell.append(hint, head, input, ends);
			cards[s.group].appendChild(cell);
		});
	} catch (e) { TDC.error(AREA, 'the sliders could not be drawn.', e, statusEl); }

	// The handle under the table (UV, 10 Dec: "Add a handle to the bottom of the
	// table (only) so I can stretch the table to different sizes"): dragged, or
	// its arrow keys, it sets the stage's height; the table fills the stage
	// (pool-table.js lays it out again as the stage changes), upright once it
	// is taller than wide. Not kept.
	try {
		const stage = document.getElementById('hero-stage'), handle = document.getElementById('ts-handle');
		if (!stage || !handle) throw new Error('the page has no table stage or no handle.');
		const MIN = 120, KEY_STEP = 16;
		const most = () => Math.round(stage.clientWidth * 2.2);
		const setHeight = (h) => {
			h = Math.round(Math.max(MIN, Math.min(most(), h)));
			stage.style.aspectRatio = 'auto';
			stage.style.height = h + 'px';
			handle.setAttribute('aria-valuenow', String(h));
			handle.setAttribute('aria-valuemax', String(most()));
		};
		handle.setAttribute('aria-valuemin', String(MIN));
		let from = null;
		handle.addEventListener('pointerdown', (e) => {
			if (e.button) return;
			e.preventDefault();
			from = { y: e.clientY, h: stage.getBoundingClientRect().height };
			handle.classList.add('is-dragging');
			try { handle.setPointerCapture(e.pointerId); } catch (err) { /* a pointer already gone: the drag still follows it over the handle */ }
		});
		handle.addEventListener('pointermove', (e) => { if (from) setHeight(from.h + e.clientY - from.y); });
		const end = () => { from = null; handle.classList.remove('is-dragging'); };
		['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => handle.addEventListener(ev, end));
		handle.addEventListener('keydown', (e) => {
			const by = { ArrowDown: KEY_STEP, ArrowUp: -KEY_STEP, PageDown: KEY_STEP * 5, PageUp: -KEY_STEP * 5 }[e.key];
			if (!by) return;
			e.preventDefault();
			setHeight(stage.getBoundingClientRect().height + by);
		});
	} catch (e) { TDC.error(AREA, 'the table\'s handle could not be set up.', e, statusEl); }
})();
