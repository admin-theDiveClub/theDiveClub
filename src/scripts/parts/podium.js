// The podium (docs/design/new-ui.md §3.7; in-place-editing.md §2): points for
// finishing places drawn as steps, 2nd, 1st and 3rd as a podium stands (the
// winner's step the tallest, in the middle), then 4th and "the rest" lower
// beside them, each step holding the site's stepper for its points. For the
// Standings card of a league whose nights are tournaments.
//
// Nothing here belongs to one page: data in, a callback out. Load after
// tdc.js; its styles are parts.css (.mg-podium*). The number boxes are the
// site's own steppers (tdc-controls.js makes one of any number field).
//
//   TDCPodium.build({ points: { 1: 10, 2: 7, 3: 5, 4: 3, rest: 1 }, min, max,
//       onChange(points) })   → { el, points, wrong() }
//     wrong(): why the points cannot be kept (a number not whole or out of
//       range), or null
const TDCPodium = (() => {
	'use strict';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// The steps as they stand, left to right, and each one's name
	const ORDER = ['2', '1', '3', '4', 'rest'];
	const NAME = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', rest: 'The rest' };
	const SAID = { 1: 'Points for first place', 2: 'Points for second place', 3: 'Points for third place', 4: 'Points for fourth place', rest: 'Points for every other place' };
	let count = 0;
	function build({ points, min = 0, max = 100, onChange }) {
		const id = 'mg-podium-' + (++count);
		const now = {};
		const root = node('div', 'mg-podium');
		root.setAttribute('role', 'group');
		root.setAttribute('aria-label', 'Points for finishing places');
		const inputs = {};
		root.append(...ORDER.map((place) => {
			if (points[place] == null) throw new Error('the podium has no points for ' + NAME[place] + '.');
			now[place] = Number(points[place]);
			const step = node('div', 'mg-podium-step is-' + place);
			const label = node('label', 'mg-podium-name', NAME[place]);
			label.htmlFor = id + '-' + place;
			const input = node('input');
			input.type = 'number';
			input.id = id + '-' + place;
			input.min = String(min);
			input.max = String(max);
			input.step = '1';
			input.inputMode = 'numeric';
			input.value = String(now[place]);
			input.dataset.place = place;
			input.setAttribute('aria-label', SAID[place]);
			// On change too: the site's stepper pulls a typed number into range as
			// it is committed (tdc-controls.js), with no input event of its own
			const read = () => {
				const v = Number(input.value);
				if (input.value.trim() === '' || !Number.isInteger(v) || v < min || v > max) return;   // said on Save (wrong)
				if (now[place] === v) return;
				now[place] = v;
				if (onChange) onChange(Object.assign({}, now));
			};
			input.addEventListener('input', read);
			input.addEventListener('change', read);
			inputs[place] = input;
			const block = node('div', 'mg-podium-block');
			block.append(input);
			step.append(label, block);
			return step;
		}));
		return {
			el: root,
			get points() { return Object.assign({}, now); },
			wrong() {
				for (const place of ORDER) {
					const raw = inputs[place].value.trim(), v = Number(raw);
					if (raw === '' || !Number.isInteger(v) || v < min || v > max) return SAID[place] + ' is a whole number from ' + min + ' to ' + max + '.';
				}
				return null;
			}
		};
	}
	return { build, ORDER, NAME };
})();
