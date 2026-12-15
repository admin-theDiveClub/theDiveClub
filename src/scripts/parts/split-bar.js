// The split bar (docs/design/in-place-editing.md §2, "Split bar"; UV, 15 Dec): one whole shared
// out in order, 0 to 100, along a single bar as tall as a toggle, with measurement lines across its
// top and a toggle's handle between each two parts. A handle moves between the one before it and the
// end of the bar: the parts above it stay, those below keep their proportion (UV, 15 Dec). Drag it and
// the bar expands to that stretch, so the same finger moves it finely; let go and it is the whole again.
//
// Nothing here belongs to one page: data in, callbacks out. Its styles are parts.css (.mg-split*).
//
//   TDCSplitBar.make({ read, onMove })   → { el, draw() }
//     read: () => [{ name, share, step, words }, …] as they stand, the shares adding up to 100.
//       step: what its share goes up and down by, and the least it can be.
//       words: what the bubble over the handle says of it ('Winner 60%')
//     onMove(shares): every part's share as it now is. The caller keeps them, then draw()
const TDCSplitBar = (() => {
	'use strict';
	const node = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
	const START = 3;           // px a press moves sideways before it is a drag
	const EXPAND = 200;        // ms the bar takes to expand, and to go back
	const BUBBLE_STAYS = 700;  // ms the words stay after the finger lifts, as over the squares
	const still = () => (typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches);
	const round = (x) => Math.round(x * 100) / 100;

	function make({ read, onMove }) {
		const root = node('div', 'mg-split'), bar = node('div', 'mg-split-bar'), bubble = node('span', 'mg-sq-bubble');
		const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		const [ones, fives, tens] = [1, 5, 10].map(() => lines.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path')));
		lines.setAttribute('aria-hidden', 'true');
		bubble.setAttribute('aria-hidden', 'true');
		root.dataset.pull = 'off';
		bar.append(lines);
		root.append(bar, bubble);

		let parts = [], ends = [], handles = [];
		let view = [0, 100];   // the stretch of the whole the bar shows
		const size = () => ({ w: bar.clientWidth, k: bar.clientHeight });   // a handle is as wide as the bar is tall, and stays inside it
		const at = (v) => (v - view[0]) / (view[1] - view[0]);
		// Handle i stands at the end of part i, and goes from the handle before it to the end
		const between = (i) => [i ? ends[i - 1] : 0, 100];

		function rule() {
			const { w, k } = size();
			if (!w) return;   // not on the page yet: drawn once it has a width
			const gap = (w - k) / (view[1] - view[0]);   // px a 1%
			const path = (list, tall) => list.map((v) => 'M' + (Math.round(k / 2 + (v - view[0]) * gap) + 0.5) + ' 0V' + (k * tall)).join('');
			const seen = Array.from({ length: 101 }, (_, v) => v).filter((v) => v >= view[0] - 10 && v <= view[1] + 10);
			tens.setAttribute('d', path(seen.filter((v) => v % 10 === 0), 0.5));
			fives.setAttribute('d', path(seen.filter((v) => v % 10 === 5), 0.35));
			// A line each 1% comes in as there is room for it
			const room = Math.max(0, Math.min(1, (gap - 4) / 3));
			ones.setAttribute('d', room ? path(seen.filter((v) => v % 5), 0.2) : '');
			ones.style.opacity = String(room);
		}
		function place() {
			handles.forEach((h, i) => h.style.setProperty('--at', String(at(ends[i]))));
			rule();
		}
		function draw() {
			parts = read();
			let sum = 0;
			ends = parts.map((p) => (sum = round(sum + p.share)));
			while (handles.length > Math.max(0, parts.length - 1)) handles.pop().remove();
			while (handles.length < parts.length - 1) {
				const h = node('button', 'mg-split-handle');
				h.type = 'button';
				h.dataset.noDots = '';
				h.setAttribute('role', 'slider');
				handles.push(h);
				bar.append(h);
			}
			handles.forEach((h, i) => {
				const [lo, hi] = between(i);
				h.setAttribute('aria-label', parts[i].name + ' and ' + parts[i + 1].name);
				h.setAttribute('aria-valuemin', String(lo));
				h.setAttribute('aria-valuemax', String(hi));
				h.setAttribute('aria-valuenow', String(ends[i]));
				h.setAttribute('aria-valuetext', say(i));
			});
			place();
		}
		const say = (i) => parts[i].words + ' · ' + parts[i + 1].words;

		// Handle i to v, from the shares as it was taken hold of: those above stay, part i takes what it
		// is given, and those below keep their proportion to each other, each a step at the least
		function move(i, v, from) {
			const lo = i ? ends[i - 1] : 0, below = parts.slice(i + 1), step = Math.max(parts[i].step, below[0].step), least = below.reduce((t, p) => t + p.step, 0);
			const most = Math.floor((100 - lo - parts[i].step) / step + 1e-9) * step;
			if (most < least) return;   // no room to give either way
			const left = Math.max(least, Math.min(most, Math.round((100 - v) / step) * step)), was = from.slice(i + 1), sum = was.reduce((t, x) => t + x, 0);
			// Rounded to their steps from the last up; the first of them has what is left over
			const to = below.map((p, n) => Math.max(p.step, Math.round((sum ? left * was[n] / sum : left / below.length) / p.step) * p.step));
			const first = () => left - to.slice(1).reduce((t, x) => t + x, 0);
			while (first() < below[0].step) {
				let n = 1;
				for (let k = 2; k < to.length; k++) if (to[k] - below[k].step > to[n] - below[n].step) n = k;
				to[n] -= below[n].step;
			}
			to[0] = first();
			const shares = parts.map((p, n) => round(n < i ? p.share : n === i ? 100 - lo - left : to[n - i - 1]));
			if (shares.some((x, n) => x !== parts[n].share)) onMove(shares);
		}
		const shares = () => parts.map((p) => p.share);

		let run = 0;
		function expand(to) {
			cancelAnimationFrame(run);
			const from = view.slice(), began = performance.now(), ms = still() ? 0 : EXPAND;
			const step = (now) => {
				const t = ms ? Math.max(0, Math.min(1, (now - began) / ms)) : 1, e = 1 - (1 - t) ** 3;
				view = t === 1 ? to.slice() : from.map((f, n) => f + (to[n] - f) * e);
				place();
				if (bubble.hasAttribute('data-shown') && held !== null) tell(held);
				if (t < 1) run = requestAnimationFrame(step);
			};
			step(began);
		}

		// What the two parts are now, over the handle, never past the bar's ends
		let held = null, fade = null, touch = false;
		function tell(i) {
			clearTimeout(fade);
			bubble.textContent = say(i);
			bubble.toggleAttribute('data-touch', touch);
			const { w, k } = size(), half = bubble.offsetWidth / 2;
			bubble.style.left = Math.max(half, Math.min(w - half, k / 2 + at(ends[i]) * (w - k))) + 'px';
			bubble.style.top = bar.offsetTop + 'px';
			bubble.setAttribute('data-shown', '');
		}

		root.addEventListener('pointerdown', (e) => {
			if (e.button > 0 || !handles.length || handles[0].disabled || held !== null) return;
			e.preventDefault();   // no text chosen, no focus taken from a box
			const { w, k } = size(), left = k / 2, right = w - k / 2, x0 = e.clientX - bar.getBoundingClientRect().left;
			// The nearest handle, wherever on the bar the finger is
			const far = handles.map((h, i) => Math.abs(left + at(ends[i]) * (right - left) - x0)), i = far.indexOf(Math.min(...far));
			let zoom = null, h0 = 0;
			const before = shares();
			held = i;
			touch = e.pointerType !== 'mouse';
			handles[i].classList.add('is-held');
			tell(i);
			const pull = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				const dx = ev.clientX - e.clientX;
				if (!zoom) {
					if (Math.abs(dx) < START) return;
					zoom = between(i);
					h0 = left + (ends[i] - zoom[0]) / (zoom[1] - zoom[0]) * (right - left);   // where the handle stands once the bar has expanded
					expand(zoom);
				}
				// The handle goes as far as the finger does, and faster only where the finger would
				// run out of bar first: both reach the end together
				const on = dx > 0, finger = Math.max(1, on ? right - x0 : x0 - left), handle = on ? right - h0 : h0 - left, gone = Math.abs(dx);
				const t = Math.min(1, gone / finger), went = handle <= finger ? Math.min(handle, gone) : finger * t + (handle - finger) * t ** 3;
				move(i, zoom[0] + (h0 + (on ? went : -went) - left) / (right - left) * (zoom[1] - zoom[0]), before);
				tell(i);
			};
			const end = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				window.removeEventListener('pointermove', pull);
				window.removeEventListener('pointerup', end);
				window.removeEventListener('pointercancel', end);
				handles.forEach((h) => h.classList.remove('is-held'));
				if (zoom) expand([0, 100]);
				fade = setTimeout(() => bubble.removeAttribute('data-shown'), BUBBLE_STAYS);
				held = null;
			};
			window.addEventListener('pointermove', pull);
			window.addEventListener('pointerup', end);
			window.addEventListener('pointercancel', end);
		});
		let keys = null;
		bar.addEventListener('keydown', (e) => {
			const i = handles.indexOf(e.target), way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
			if (i < 0 || !way) return;
			e.preventDefault();
			// Presses one after another are one pull, so going back finds the shares it began with
			if (!keys || keys.i !== i || keys.now !== String(shares())) keys = { i, from: shares() };
			move(i, ends[i] + way * Math.max(parts[i].step, parts[i + 1].step), keys.from);
			keys.now = String(shares());
		});
		new ResizeObserver(rule).observe(bar);
		draw();
		return { el: root, draw };
	}

	return { make };
})();
