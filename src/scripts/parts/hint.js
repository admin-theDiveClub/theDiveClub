// The hint card (UV, 19 Dec: "if I click on a block, I should see a small
// hint-style card showing the data involved"): a tap on a mark of a drawing
// shows what it stands for in a small raised card over it, the squares'
// bubble grown (.mg-sq-bubble, UV: "We have an element (score bar input)
// where the number shows inside a card as you slide"). What was tapped stays
// lit. A tap anywhere else, Escape or a new drawing closes it; a tap on
// another mark moves it there.
//
//   TDCHint.on(el, build, label)   el: the mark (an SVG shape or an element).
//     build(ev) → { head, lines: [line], rows: [node], anchor, lit } or null
//       head: the card's heading (what the mark is: a day, a score, a game)
//       a line: a string, or [piece] where a piece is a string or
//         { text, tone: 'me' | 'them' | 'muted' } (each player in their colour)
//       rows: nodes under the lines (TDCParts.resultRow: the matches involved);
//         past MOST the rest are counted, "and 4 more"
//       anchor: what the card sits over, when not el (a picked point)
//       lit: what is lit, when not el
//     label: the mark's name for a screen reader
//   TDCHint.hit(svg, name, attrs) → an invisible shape a mark is easy to tap
//     with (a column, a row, a ring round a small dot), drawn last so it is on top
//   TDCHint.close()
//
// Needs: tdc.js (TDC.error). Styles in parts.css (.mg-hint*).

const TDCHint = (() => {
	const AREA = 'Hint';
	const MOST = 6;
	const builds = new WeakMap();
	let card = null, lit = [], from = null;

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined && text !== null) n.textContent = text;
		return n;
	};

	function on(el, build, label) {
		builds.set(el, build);
		el.classList.add('mg-hintable');
		if (label) el.setAttribute('aria-label', label);
	}

	function hit(svg, name, attrs) {
		const e = document.createElementNS('http://www.w3.org/2000/svg', name);
		for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
		e.classList.add('mg-hint-hit');
		svg.append(e);
		return e;
	}

	function line(parts) {
		const p = node('p', 'mg-hint-line');
		for (const x of [].concat(parts)) {
			if (x == null || x === '') continue;
			if (typeof x === 'string') p.append(x);
			else if (x instanceof Node) p.append(x);
			else p.append(node('b', x.tone ? 'is-' + x.tone : null, x.text));
		}
		return p;
	}

	function close() {
		if (card) card.remove();
		for (const x of lit) x.classList.remove('mg-hint-lit');
		card = null; lit = []; from = null;
	}

	// Over the mark, centred on it; under it where the top of the screen would cut it,
	// and kept inside the screen's sides
	function place(anchor) {
		const r = anchor.getBoundingClientRect();
		const gap = 8, edge = 8;
		const w = card.offsetWidth, h = card.offsetHeight;
		const top = document.querySelector('.site-nav');
		const roof = top ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
		let y = r.top - gap - h;
		const below = y < roof + edge;
		if (below) y = r.bottom + gap;
		let x = r.left + r.width / 2 - w / 2;
		x = Math.max(edge, Math.min(x, document.documentElement.clientWidth - edge - w));
		card.style.left = Math.round(x + scrollX) + 'px';
		card.style.top = Math.round(y + scrollY) + 'px';
		card.toggleAttribute('data-below', below);
	}

	function show(el, ev) {
		let what;
		try { what = builds.get(el)(ev); } catch (e) { TDC.error(AREA, 'This mark could not say what it stands for.', e); return; }
		if (!what) return;
		close();
		from = el;
		card = node('div', 'mg-hint');
		card.setAttribute('role', 'status');
		if (what.head) card.append(node('p', 'mg-hint-head', what.head));
		for (const l of what.lines || []) card.append(line(l));
		const rows = what.rows || [];
		if (rows.length) {
			const list = node('div', 'mg-hint-rows');
			list.append(...rows.slice(0, MOST));
			card.append(list);
			if (rows.length > MOST) card.append(node('p', 'mg-hint-more', 'and ' + (rows.length - MOST) + ' more'));
		}
		document.body.append(card);
		lit = [].concat(what.lit || el);
		for (const x of lit) x.classList.add('mg-hint-lit');
		place(what.anchor || el);
		card.setAttribute('data-shown', '');
	}

	document.addEventListener('click', (ev) => {
		if (card && card.contains(ev.target)) return;   // a row in it opens its match
		const el = ev.target.closest && ev.target.closest('.mg-hintable');
		if (el && builds.has(el)) {
			// The same mark again closes it, unless where on it matters (a line: a picked point)
			if (el === from && !el.hasAttribute('data-hint-point')) { close(); return; }
			show(el, ev);
			return;
		}
		if (card) close();
	});
	document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && card) close(); });
	addEventListener('resize', () => { if (card) close(); });

	return { on, hit, close };
})();
