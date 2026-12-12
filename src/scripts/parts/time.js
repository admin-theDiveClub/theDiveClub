// Time, drawn (docs/design/new-ui.md rule 8, §3.3, §3.5, §3.6; in-place-
// editing.md §2): a season's nights as squares (the night strip), a day's
// hours on one bar from noon to noon (the hour bar; a morning opening at its
// far end) and a week of them at a glance (the week strip), and a first and a last night on the month calendar
// with a dot on each night between (the range calendar).
//
// Nothing here belongs to one page: data in, callbacks out. Load after tdc.js;
// its styles are parts.css (.mg-nights, .mg-hours, .mg-week, .mg-cal). Days are
// 'YYYY-MM-DD', times 'HH:MM' on the 24-hour clock, weekdays 0 (Monday) to 6.
//
//   TDCTime.nightStrip({ nights: [{ key, date, state?, skipped?, label? }],
//       chosen, onChoose(key), onOpen(key), words(night) })
//       → { el, chosen, choose(key), set(nights), nightAt(x, y), mark(key) }
//     state: played · tonight · next · later · skipped (worked out from the
//       date when not given; a night with no date is later, said by its
//       label); onOpen: a second tap on the chosen night, given
//       only for whoever runs it; nightAt and mark: for a page's own drag (a
//       match dropped on a night's square)
//   TDCTime.hourBar({ closed, stretches: [[from, to], …], onChange(value) })
//       → { el, value }      value: { closed, stretches }
//   TDCTime.weekStrip({ days: [value × 7, Monday first], onDay(i) })
//       → { el, set(days) }
//   TDCTime.rangeCalendar({ first, last, weekday, every, skipped, onChange })
//       → { el, value }      value: { first, last, weekday, every, skipped,
//                                     nights: [day, …] }  (skipped ones left out)
//   TDCTime.nightsOf(value)  the nights a range gives, skipped ones marked
//   TDCTime.markCalendar()   a month to look at, a block round the days marked
//       → { el, mark({ upcoming: [day, …], running: […], finished: […], other: […] }) }
const TDCTime = (() => {
	'use strict';

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const pad2 = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
	const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
	const weekdayOf = (d) => (d.getDay() + 6) % 7;   // Monday 0
	const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
	const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	const dayWords = (key) => dateOf(key).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

	/* ---------- The night strip (§3.3) ----------
	   A season's nights as squares in date order: played green, tonight
	   yellow, next a heavy green outline, later grey, skipped dotted. A tap
	   chooses the night, the chosen one in a cream outline; a second tap on it
	   is onOpen's (the night's card). Under the row, the chosen night in words
	   (Claude's: a square alone does not say its date). */
	const NIGHT_SQUARE = { played: 'in', tonight: 'live', next: 'next', later: 'free', skipped: 'open' };
	const NIGHT_SAID = { played: 'played', tonight: 'tonight', next: 'next', later: 'to come', skipped: 'skipped' };
	function nightStates(nights, today) {
		const now = today || keyOf(new Date());
		let next = false;
		return nights.map((n) => {
			if (n.state) {
				if (!NIGHT_SQUARE[n.state]) throw new Error('a night cannot be "' + n.state + '".');
				return n.state;
			}
			if (n.skipped) return 'skipped';
			if (!n.date) return 'later';   // a night with no date yet (a league round not dated): to come
			if (n.date < now) return 'played';
			if (n.date === now) return 'tonight';
			if (!next) { next = true; return 'next'; }
			return 'later';
		});
	}
	function nightStrip(opts) {
		const { onChoose, onOpen, words } = opts;
		let list = (opts.nights || []).slice(), pick = opts.chosen == null ? null : opts.chosen;
		const root = node('div', 'mg-sq mg-nights');
		const row = node('div', 'mg-sq-row mg-nights-row'), line = node('p', 'mg-nights-line');
		row.setAttribute('role', 'listbox');
		row.setAttribute('aria-label', 'Nights');
		root.append(row, line);
		function draw() {
			const states = nightStates(list);
			root.classList.remove('is-large', 'is-mid', 'is-small');
			root.classList.add(list.length <= 16 ? 'is-large' : list.length <= 32 ? 'is-mid' : 'is-small');
			row.replaceChildren(...list.map((n, i) => {
				const b = node('button', 'mg-night is-' + states[i] + (n.key === pick ? ' is-chosen' : ''));
				b.type = 'button';
				b.dataset.night = n.key;
				b.dataset.noDots = '';
				b.setAttribute('role', 'option');
				b.setAttribute('aria-selected', n.key === pick ? 'true' : 'false');
				b.setAttribute('aria-label', (n.date ? dayWords(n.date) : n.label || 'No date yet') + ', ' + NIGHT_SAID[states[i]]);
				b.append(node('i', 'mg-sq-box is-' + NIGHT_SQUARE[states[i]]));
				return b;
			}));
			const c = list.find((n) => n.key === pick), at = c ? list.indexOf(c) : -1;
			line.textContent = !c ? '' : words ? words(c) : (c.date ? dayWords(c.date) + (c.label ? ' · ' + c.label : '') : c.label || 'No date yet') + (states[at] === 'skipped' ? ' · skipped' : '');
		}
		row.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-night');
			if (!b) return;
			const key = b.dataset.night;
			if (key === pick) { if (onOpen) onOpen(key); return; }
			pick = key;
			draw();
			if (onChoose) onChoose(key);
		});
		draw();
		return {
			el: root,
			get chosen() { return pick; },
			choose(key) { pick = key; draw(); },
			set(nights) { list = nights.slice(); if (!list.some((n) => n.key === pick)) pick = null; draw(); },
			// For a page's own drag: the night whose square is under a point, and
			// one marked as where a drop would land (null: none)
			nightAt(x, y) {
				for (const b of row.children) { const r = b.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return b.dataset.night; }
				return null;
			},
			mark(key) { for (const b of row.children) b.classList.toggle('is-drop', key != null && b.dataset.night === String(key)); }
		};
	}

	/* ---------- The hour bar (§3.5) ----------
	   One bar from noon to noon in half-hour steps, so an evening that runs
	   past midnight (14:00 to 02:00) is one stretch: a handle at each end,
	   its time over it; ticks at 12, 18, 00, 06, 12. Closed is a choice
	   button; a second stretch can be added for split hours.
	   Hours before noon (8 Dec; UV's "go" said nothing, so the rule he gave
	   as the default, recorded as Claude's): a stretch belongs to the day it
	   opens, and a morning opening is drawn at that day's bar's far end. So
	   10:00 to 02:00 is filled from 10 at the right to the bar's end and
	   from its start to 02: the bar is a ring, each stretch [where it opens,
	   how many half-hours it runs], and the opening handle dragged past the
	   closing one lands in the morning. */
	const STEPS = 48;
	const stepOf = (time, end) => {
		const [h, m] = String(time).split(':').map(Number);
		if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) throw new Error('"' + time + '" is not a time.');
		const s = ((h + 12) % 24) * 2 + (m >= 30 ? 1 : 0);
		return end && s === 0 ? STEPS : s;
	};
	const timeOf = (step) => { const mins = (12 * 60 + step * 30) % (24 * 60); return pad2(Math.floor(mins / 60)) + ':' + pad2(mins % 60); };
	const ring = (n) => ((n % STEPS) + STEPS) % STEPS;
	// A day's hours as stretches on the ring: [[opens at, half-hours], …] in
	// the bar's order. A close at or before its opening is the next day's
	// (the same hour: the whole day round)
	function stepsOf(value) {
		if (!value || value.closed) return [];
		return (value.stretches || []).map(([from, to]) => {
			const a = stepOf(from);
			return [a, ring(stepOf(to) - a) || STEPS];
		}).sort((x, y) => x[0] - y[0]);
	}
	// Where a stretch closes on the bar: 1 to 48 (noon is the far end, never the near one)
	const closeOf = ([a, len]) => ring(a + len) || STEPS;
	// A stretch's fills: one, or two when it runs past the bar's end
	const pieces = (list) => list.flatMap(([a, len]) => (a + len <= STEPS ? [[a, a + len]] : [[a, STEPS], [0, a + len - STEPS]]));
	// Whether stretches may stand together: none over another, a half-hour between two
	function standTogether(list) {
		const taken = new Array(STEPS).fill(false);
		for (const [a, len] of list) {
			if (len < 1 || len > STEPS) return false;
			for (let i = 0; i < len; i++) { const c = ring(a + i); if (taken[c]) return false; taken[c] = true; }
		}
		return list.length < 2 || list.every(([a, len], i) => list.every((other, j) => i === j || ring(a + len) !== other[0]));
	}
	const fills = (track, list) => track.replaceChildren(...pieces(list).map(([a, b]) => {
		const f = node('i', 'mg-hours-fill');
		f.style.left = (a / STEPS * 100) + '%';
		f.style.width = ((b - a) / STEPS * 100) + '%';
		return f;
	}));
	const ticks = () => {
		const row = node('div', 'mg-hours-ticks');
		row.setAttribute('aria-hidden', 'true');
		row.append(...['12', '18', '00', '06', '12'].map((t) => node('span', null, t)));
		return row;
	};
	const DEFAULT_STRETCH = [4, 24];    // 14:00 to 02:00, an opened day's first hours
	const SECOND_STRETCH = 4;           // a second stretch starts two hours long
	function hourBar(opts) {
		const { onChange } = opts;
		let list = stepsOf(opts), closed = !!opts.closed || !list.length;
		let kept = list.length ? list.map((s) => s.slice()) : [DEFAULT_STRETCH.slice()];   // what Closed puts aside
		const root = node('div', 'mg-hours');
		const bar = node('div', 'mg-hours-bar'), track = node('div', 'mg-hours-track'), acts = node('div', 'mg-hours-acts');
		const shut = node('button', 'mg-size mg-hours-closed', 'Closed'), more = node('button', 'btn btn-secondary btn-sm mg-hours-more');
		for (const b of [shut, more]) { b.type = 'button'; b.dataset.noDots = ''; }
		bar.append(track);
		acts.append(shut, more);
		root.append(bar, ticks(), acts);
		const value = () => ({ closed, stretches: closed ? [] : list.map((s) => [timeOf(s[0]), timeOf(closeOf(s))]) });
		const changed = () => { draw(); if (onChange) onChange(value()); };
		// Where a handle stands on the bar
		const at = (i, end) => (end ? closeOf(list[i]) : list[i][0]);
		// A handle put on a step: the other end stays where it is. Refused (the
		// handle stays) where the stretch would run over another, or touch it.
		function move(i, end, step) {
			const [a, len] = list[i], close = ring(a + len);
			const next = end ? [a, ring(step - a) || STEPS] : [ring(step), ring(close - step) || STEPS];
			if (next[0] === a && next[1] === len) return false;
			const tried = list.map((s, j) => (j === i ? next : s));
			if (!standTogether(tried)) return false;
			list = tried;
			changed();
			return true;
		}
		function draw() {
			root.classList.toggle('is-closed', closed);
			root.classList.toggle('has-two', !closed && list.length > 1);
			shut.classList.toggle('is-on', closed);
			shut.setAttribute('aria-pressed', closed ? 'true' : 'false');
			more.hidden = closed;
			more.textContent = list.length > 1 ? 'Remove the second stretch' : 'Add a second stretch';
			fills(track, closed ? [] : list);
			bar.querySelectorAll('.mg-hours-handle').forEach((h) => h.remove());
			if (closed) return;
			list.forEach((s, i) => [0, 1].forEach((end) => {
				const h = node('button', 'mg-hours-handle ' + (end ? 'is-to' : 'is-from') + (i ? ' is-second' : ''));
				const here = at(i, !!end);
				h.type = 'button';
				h.dataset.noDots = '';
				h.dataset.stretch = String(i);
				h.dataset.end = String(end);
				h.dataset.pull = 'off';
				h.style.left = (here / STEPS * 100) + '%';
				h.setAttribute('role', 'slider');
				h.setAttribute('aria-label', (list.length > 1 ? (i ? 'Second stretch, ' : 'First stretch, ') : '') + (end ? 'closes' : 'opens'));
				h.setAttribute('aria-valuemin', '0');
				h.setAttribute('aria-valuemax', String(STEPS));
				h.setAttribute('aria-valuenow', String(here));
				h.setAttribute('aria-valuetext', timeOf(here));
				h.append(node('span', 'mg-hours-label', timeOf(here)));
				bar.append(h);
			}));
		}
		// A handle dragged: the half-hour under the finger. The handle is drawn
		// again at every step, so the drag is followed on the window.
		bar.addEventListener('pointerdown', (e) => {
			const h = e.target.closest('.mg-hours-handle');
			if (!h || e.button > 0) return;
			e.preventDefault();
			const i = Number(h.dataset.stretch), end = h.dataset.end === '1';
			root.classList.add('is-setting');
			const under = (ev) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(STEPS, Math.round((ev.clientX - r.left) / r.width * STEPS))); };
			const drag = (ev) => { if (ev.pointerId === e.pointerId) move(i, end, under(ev)); };
			const done = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				window.removeEventListener('pointermove', drag);
				window.removeEventListener('pointerup', done);
				window.removeEventListener('pointercancel', done);
				root.classList.remove('is-setting');
				const again = bar.querySelector('.mg-hours-handle[data-stretch="' + i + '"][data-end="' + (end ? 1 : 0) + '"]');
				if (again) again.focus({ preventScroll: true });
			};
			window.addEventListener('pointermove', drag);
			window.addEventListener('pointerup', done);
			window.addEventListener('pointercancel', done);
		});
		bar.addEventListener('keydown', (e) => {
			const h = e.target.closest('.mg-hours-handle');
			if (!h) return;
			const i = Number(h.dataset.stretch), end = h.dataset.end === '1';
			const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -STEPS, End: STEPS }[e.key];
			if (by == null) return;
			e.preventDefault();
			// Home and End: as far as the handle goes that way, a half-hour at a time
			for (let n = Math.abs(by), dir = Math.sign(by); n > 0; n--) if (!move(i, end, at(i, end) + dir)) break;
			const again = bar.querySelector('.mg-hours-handle[data-stretch="' + i + '"][data-end="' + (end ? 1 : 0) + '"]');
			if (again) again.focus({ preventScroll: true });
		});
		shut.addEventListener('click', () => {
			if (closed) { closed = false; list = kept.map((s) => s.slice()); }
			else { closed = true; kept = list.map((s) => s.slice()); list = []; }
			changed();
		});
		// A second stretch, for split hours: the one stretch split in two with an
		// hour between (Claude's), its inner handles then dragged apart; one too
		// short to split gets a second after it. Removing the second joins them
		// again, from the first's opening to the second's close.
		more.addEventListener('click', () => {
			if (list.length > 1) list = [[list[0][0], ring(list[1][0] + list[1][1] - list[0][0]) || STEPS]];
			else {
				const [a, len] = list[0], mid = Math.round(len / 2);
				if (len >= 4) list = [[a, mid - 1], [ring(a + mid + 1), len - mid - 1]];
				else list.push([ring(a + len + 1), SECOND_STRETCH]);
			}
			changed();
		});
		draw();
		return { el: root, get value() { return value(); } };
	}

	/* ---------- The week strip (§3.5) ----------
	   Seven thin bars, Monday first, a week's hours at a glance; a tap on a
	   day is onDay's (its hour bar, on a card). */
	function weekStrip(opts) {
		const { onDay } = opts;
		const root = node('div', 'mg-week');
		const rows = DAYS.map((d, i) => {
			const b = node(onDay ? 'button' : 'div', 'mg-week-day');
			if (onDay) { b.type = 'button'; b.dataset.noDots = ''; b.addEventListener('click', () => onDay(i)); }
			b.dataset.day = String(i);
			const track = node('span', 'mg-hours-track mg-week-track');
			b.append(node('span', 'mg-week-name', d), track);
			return { b, track };
		});
		const foot = node('div', 'mg-week-day mg-week-foot');
		foot.append(node('span', 'mg-week-name'), ticks());
		root.append(...rows.map((r) => r.b), foot);
		function set(days) {
			if (!Array.isArray(days) || days.length !== 7) throw new Error('a week strip takes seven days, Monday first.');
			rows.forEach((r, i) => {
				const list = stepsOf(days[i]);
				fills(r.track, list);
				r.b.classList.toggle('is-closed', !list.length);
				if (!list.length) r.track.append(node('span', 'mg-week-closed', 'Closed'));
				r.b.setAttribute('aria-label', DAY_NAMES[i] + ': ' + (list.length ? list.map((st) => timeOf(st[0]) + ' to ' + timeOf(closeOf(st))).join(' and ') : 'closed'));
			});
		}
		set(opts.days);
		return { el: root, set };
	}

	/* ---------- The range calendar (§3.6) ----------
	   The month calendar UV designed (ui-list 66, 67: a month from Monday, its
	   name between two bare arrows, every day grey, today underlined, a line
	   under the weekdays and one before Saturday) taking a first and a last
	   night, the days between faintly shaded. With a night of the week and
	   every week or every 2, a dot falls on each night; a tap on a dot skips
	   that night (struck through), a tap again brings it back.
	   Which tap does what (Claude's): the first tap is the first night, the
	   second the last; after that a tap before the first or after the last
	   moves that end, a tap on a night skips it, and the two date fields
	   under the calendar move either end anywhere. The night of the week
	   starts as the first night's. */
	const ARROW = { '-1': 'M15 5l-7 7 7 7', '1': 'M9 5l7 7-7 7' };
	const arrow = (step, label) => '<button type="button" class="cc-icon" data-step="' + step + '" aria-label="' + label + '" data-no-dots>' +
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ARROW[step] + '"/></svg></button>';
	// The nights a range gives: [{ day, skipped }], from the first such weekday
	// on or after the first night, every `every` weeks, to the last night
	function nightsOf(v) {
		if (!v.first || !v.last || v.weekday == null) return [];
		const out = [], end = dateOf(v.last), skipped = new Set(v.skipped || []);
		const d = dateOf(v.first);
		d.setDate(d.getDate() + ((v.weekday - weekdayOf(d) + 7) % 7));
		for (let guard = 0; d <= end && guard < 400; guard++) {
			const key = keyOf(d);
			out.push({ day: key, skipped: skipped.has(key) });
			d.setDate(d.getDate() + 7 * (v.every === 2 ? 2 : 1));
		}
		return out;
	}
	let calCount = 0;
	function rangeCalendar(opts) {
		const { onChange } = opts;
		const id = 'mg-range-' + (++calCount);
		const v = { first: opts.first || '', last: opts.last || '', weekday: opts.weekday == null ? null : opts.weekday, every: opts.every === 2 ? 2 : 1, skipped: (opts.skipped || []).slice() };
		const root = node('div', 'mg-range');
		root.innerHTML = '<div class="mg-cal">' +
			'<div class="mg-cal-head">' + arrow(-1, 'The month before') + '<div class="cal-month-name" aria-live="polite"></div>' + arrow(1, 'The month after') + '</div>' +
			'<table class="cal"><thead><tr>' + DAYS.map((d) => '<th scope="col">' + d + '</th>').join('') + '</tr></thead><tbody></tbody></table></div>' +
			'<div class="mg-when-row">' +
				'<div class="field"><label for="' + id + '-first">First night</label><input type="date" id="' + id + '-first"></div>' +
				'<div class="field"><label for="' + id + '-last">Last night</label><input type="date" id="' + id + '-last"></div>' +
			'</div>' +
			'<div class="mg-range-set"><div class="mg-chips mg-range-days" role="group" aria-label="Night of the week"></div>' +
			'<div class="mg-choices mg-range-every" role="group" aria-label="How often"></div></div>' +
			'<p class="mg-range-line"></p>';
		const q = (c) => root.querySelector(c);
		const monthName = q('.cal-month-name'), body = q('tbody'), firstIn = q('#' + id + '-first'), lastIn = q('#' + id + '-last');
		const daysRow = q('.mg-range-days'), everyRow = q('.mg-range-every'), line = q('.mg-range-line');
		daysRow.append(...DAYS.map((d, i) => { const b = node('button', 'mg-chip', d); b.type = 'button'; b.dataset.weekday = String(i); b.dataset.noDots = ''; b.setAttribute('aria-label', DAY_NAMES[i]); return b; }));
		everyRow.append(...[[1, 'Every week'], [2, 'Every 2 weeks']].map(([n, words]) => { const b = node('button', 'mg-size', words); b.type = 'button'; b.dataset.every = String(n); b.dataset.noDots = ''; return b; }));
		const firstOf = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
		let shown = firstOf(v.first ? dateOf(v.first) : new Date());
		const value = () => {
			const nights = nightsOf(v);
			return { first: v.first, last: v.last, weekday: v.weekday, every: v.every, skipped: nights.filter((n) => n.skipped).map((n) => n.day), nights: nights.filter((n) => !n.skipped).map((n) => n.day) };
		};
		function draw() {
			const y = shown.getFullYear(), m = shown.getMonth(), today = keyOf(new Date());
			const nights = new Map(nightsOf(v).map((n) => [n.day, n]));
			monthName.textContent = shown.toLocaleDateString([], { month: 'long', year: 'numeric' });
			const rows = [];
			let tr = document.createElement('tr');
			for (let i = weekdayOf(shown); i > 0; i--) tr.append(document.createElement('td'));
			for (let d = 1, end = new Date(y, m + 1, 0).getDate(); d <= end; d++) {
				if (tr.cells.length === 7) { rows.push(tr); tr = document.createElement('tr'); }
				const at = new Date(y, m, d), key = keyOf(at), td = document.createElement('td'), night = nights.get(key);
				const edge = key === v.first || key === v.last;
				const b = node('button', 'cal-day' + (edge ? ' on' : '') + (night ? ' is-night' : '') + (night && night.skipped ? ' is-skipped' : ''));
				b.type = 'button';
				b.dataset.day = key;
				b.dataset.noDots = '';
				b.append(node('span', 'mg-cal-num', String(d)));
				if (night) b.append(node('i', 'mg-cal-dot'));
				b.setAttribute('aria-label', at.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
					(key === v.first ? ', the first night' : key === v.last ? ', the last night' : '') + (night ? (night.skipped ? ', a night, skipped' : ', a night') : ''));
				b.setAttribute('aria-pressed', edge ? 'true' : 'false');
				if (key === today) td.classList.add('cal-today');
				if (v.first && v.last && key > v.first && key < v.last) td.classList.add('is-between');
				if (key === v.first && v.last) td.classList.add('is-first');
				if (key === v.last && v.first) td.classList.add('is-last');
				td.append(b);
				tr.append(td);
			}
			while (tr.cells.length < 7) tr.append(document.createElement('td'));
			rows.push(tr);
			body.replaceChildren(...rows);
			firstIn.value = v.first;
			lastIn.value = v.last;
			daysRow.querySelectorAll('button').forEach((b) => { const on = Number(b.dataset.weekday) === v.weekday; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
			everyRow.querySelectorAll('button').forEach((b) => { const on = Number(b.dataset.every) === v.every; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
			const all = [...nights.values()], off = all.filter((n) => n.skipped).length;
			line.textContent = !v.first ? 'Tap the first night.' : !v.last ? 'Tap the last night.' :
				(all.length - off) + (all.length - off === 1 ? ' night' : ' nights') + (off ? ' · ' + off + ' skipped' : '');
		}
		const changed = () => {
			// Only a night can be skipped: one that is no longer a night is let go
			const still = new Set(nightsOf(Object.assign({}, v, { skipped: [] })).map((n) => n.day));
			v.skipped = v.skipped.filter((k) => still.has(k));
			draw();
			if (onChange) onChange(value());
		};
		const setEnds = (a, b) => {
			if (a && b && a > b) [a, b] = [b, a];
			v.first = a;
			v.last = b;
			if (v.first && v.weekday == null) v.weekday = weekdayOf(dateOf(v.first));
		};
		root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
			shown = new Date(shown.getFullYear(), shown.getMonth() + Number(b.dataset.step), 1);
			draw();
		}));
		body.addEventListener('click', (e) => {
			const b = e.target.closest('button.cal-day');
			if (!b) return;
			const key = b.dataset.day;
			if (!v.first) setEnds(key, '');
			else if (!v.last) setEnds(v.first, key);
			else if (b.classList.contains('is-night')) v.skipped = v.skipped.includes(key) ? v.skipped.filter((k) => k !== key) : v.skipped.concat(key);
			else if (key < v.first) setEnds(key, v.last);
			else if (key > v.last) setEnds(v.first, key);
			else return;   // a day between that is not a night: nothing to do
			changed();
		});
		firstIn.addEventListener('input', () => { setEnds(firstIn.value || '', v.last); if (v.first) shown = firstOf(dateOf(v.first)); changed(); });
		lastIn.addEventListener('input', () => { setEnds(v.first, lastIn.value || ''); if (lastIn.value) shown = firstOf(dateOf(lastIn.value)); changed(); });
		daysRow.addEventListener('click', (e) => { const b = e.target.closest('button[data-weekday]'); if (!b) return; v.weekday = Number(b.dataset.weekday); changed(); });
		everyRow.addEventListener('click', (e) => { const b = e.target.closest('button[data-every]'); if (!b) return; v.every = Number(b.dataset.every); changed(); });
		draw();
		return { el: root, get value() { return value(); }, show(day) { shown = firstOf(dateOf(day)); draw(); } };
	}

	/* ---------- The marked calendar (UV, 13 Dec; ui-list 355) ----------
	   The month calendar to look at, nothing on it to tap but its arrows: the
	   number of a day with an event on it in a block, the score rows' square
	   (parts.css, .mg-sq-box), by the state of the event: running yellow, finished green, upcoming a yellow outline, any other grey, in that
	   order where a day has more than one (UV, 13 Dec). Always six weeks tall, so the
	   arrows stay under the finger from one month to the next. */
	const MARKS = [['running', 'is-live', 'an event running'], ['finished', 'is-in', 'an event finished'], ['upcoming', 'is-coming', 'an event to come'], ['other', 'is-off', 'an event']];   // the first that is on the day
	function markCalendar() {
		const root = node('div', 'mg-cal mg-cal-marked');
		root.innerHTML = '<div class="mg-cal-head">' + arrow(-1, 'The month before') + '<div class="cal-month-name" aria-live="polite"></div>' + arrow(1, 'The month after') + '</div>' +
			'<table class="cal"><thead><tr>' + DAYS.map((d) => '<th scope="col">' + d + '</th>').join('') + '</tr></thead><tbody></tbody></table>';
		const monthName = root.querySelector('.cal-month-name'), body = root.querySelector('tbody'), now = new Date();
		let shown = new Date(now.getFullYear(), now.getMonth(), 1), on = {};
		function draw() {
			const y = shown.getFullYear(), m = shown.getMonth(), today = keyOf(new Date()), cells = [], rows = [];
			monthName.textContent = shown.toLocaleDateString([], { month: 'long', year: 'numeric' });
			for (let i = weekdayOf(shown); i > 0; i--) cells.push(node('td'));
			for (let d = 1, end = new Date(y, m + 1, 0).getDate(); d <= end; d++) {
				const key = keyOf(new Date(y, m, d)), td = node('td', key === today ? 'cal-today' : ''), mark = MARKS.find(([k]) => on[k] && on[k].has(key));
				td.dataset.day = key;
				td.append(node('span', 'cal-num' + (mark ? ' mg-sq-box ' + mark[1] : ''), String(d)));
				if (mark) td.append(node('span', 'visually-hidden', ', ' + mark[2]));
				cells.push(td);
			}
			while (cells.length % 7) cells.push(node('td'));
			for (let i = 0; i < cells.length; i += 7) { const tr = node('tr'); tr.append(...cells.slice(i, i + 7)); rows.push(tr); }
			while (rows.length < 6) { const tr = node('tr'), td = node('td'); td.colSpan = 7; tr.append(td); rows.push(tr); }
			body.replaceChildren(...rows);
		}
		root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
			shown = new Date(shown.getFullYear(), shown.getMonth() + Number(b.dataset.step), 1);
			draw();
		}));
		draw();
		return { el: root, mark(days) { on = Object.fromEntries(MARKS.map(([k]) => [k, new Set(days[k] || [])])); draw(); } };
	}

	return { nightStrip, nightStates, hourBar, weekStrip, rangeCalendar, markCalendar, nightsOf, stepOf, timeOf, keyOf, dateOf, dayWords, DAYS, DAY_NAMES };
})();
