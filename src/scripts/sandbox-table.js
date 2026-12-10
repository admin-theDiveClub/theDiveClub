// The table's sliders (/sandbox/table/; UV, 10 Dec): a slider for each of the
// pool table's tunables (TDCPoolSim.P, pool-sim.js), changed while the table
// plays. Each shows its value, its min and max at the ends of its groove, and
// a hint of what it does over it on hover (or while a finger holds it).
// Nothing is kept: a reload brings back pool-sim.js's values.
//
// Needs: tdc.js (TDC.error), pool-sim.js; styles .ts-* in sandbox.css.
(() => {
	'use strict';
	const AREA = 'Table sliders';

	// key: TDCPoolSim.P's; the hints in plain words, as UV reads them
	const SLIDERS = [
		{ key: 'speed', label: 'Speed', min: 0.25, max: 2, step: 0.05, hint: 'Plays the whole table slower or faster. The physics stay the same.' },
		{ key: 'cs', label: 'Cloth speed', min: 0.5, max: 8, step: 0.1, hint: 'How quickly a rolling ball slows down. Higher stops the balls sooner.' },
		{ key: 'cg', label: 'Cloth grip', min: 2, max: 60, step: 1, hint: 'How quickly backspin or topspin wears off into plain rolling. Higher: screw and follow fade sooner.' },
		{ key: 'ks', label: 'Cushion speed loss', min: 0, max: 0.8, step: 0.01, hint: 'The share of a ball\'s speed lost off a cushion. Higher: balls come off the cushions slower.' },
		{ key: 'kg', label: 'Cushion grip', min: 0, max: 1, step: 0.01, hint: 'The share of a ball\'s spin a cushion takes off. Higher: less spin after a cushion.' },
		{ key: 'side', label: 'Side off cushions', min: 0, max: 1.5, step: 0.01, hint: 'How far side spin bends the angle a ball takes off a cushion.' },
		{ key: 'wyKeep', label: 'Side spin fade', min: 0, max: 0.5, step: 0.01, hint: 'How quickly side spin wears off on the cloth. Higher: it is gone sooner.' },
		{ key: 'bb', label: 'Ball to ball loss', min: 0, max: 0.5, step: 0.01, hint: 'The share of speed lost when two balls hit. Higher: the object ball goes off slower.' },
		{ key: 'sw', label: 'Swerve', min: 0, max: 0.6, step: 0.01, hint: 'How much side spin curves a ball\'s path after it hits something.' },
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
		SLIDERS.forEach((s) => {
			if (!(s.key in P)) throw new Error('the table has no setting "' + s.key + '".');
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
			grid.appendChild(cell);
		});
	} catch (e) { TDC.error(AREA, 'the sliders could not be drawn.', e, statusEl); }
})();
