// Squares (docs/design/new-ui.md §3.1 and §3.2; in-place-editing.md §2,
// "Squares"): a count drawn as squares, one a place. As a meter it shows a
// count against its limit; as a picker the same row sets a number, by a drag
// across it, a tap on a square, or a tap on the last filled one to step back
// one. UV, 6 Dec: while a finger is on the row the number shows in a bubble
// over the square under it; where a director sets the number, the site's
// number box stays beside the row and the two follow each other; a typed
// number the bounds cannot take turns the box red, is said why, and is put
// back when the box is left.
//
// Nothing here belongs to one page: data in, callbacks out. Load after tdc.js;
// its styles are parts.css (.mg-sq*). A number box is the site's own stepper
// (tdc-controls.js makes one of any number field).
//
//   TDCSquares.meter({ groups: [{ state, count }] | squares: [state, …],
//       words, said, onTap })                         → element
//     state: in (green, filled) · waiting (green outline) · live (yellow,
//       filled) · free (grey outline) · open (dotted: no limit) · out (faded:
//       cannot be reached) · off (grey, filled: lost)
//   TDCSquares.picker({ label, value, min, max, reach, open, state, why, box,
//       blank, most, onChange, say, id })             → { el, value, set(v) }
//     most: the most squares drawn (a number, or a function for one that
//       changes), 64 unless given; max still bounds the number, so the box may
//       take more than the squares show (the Format card's entrants: the
//       preset tapped sets the squares, up to 128, the box up to 1024; UV,
//       9 Dec)
//     blank: words for no number at all (the Format card's "No limit", UV
//       9 Dec): value null, the box empty with the words in it, every square
//       dotted as the meter draws no limit; an emptied box is null
//   TDCSquares.scores({ rule: { win_type, target }, sides: [{ name, value }, …],
//       published, award, onChange, onAward, say })   → { el, values, set({…}) }
//   TDCSquares.ladder({ label, steps: [{ key, words }], value, onChange })
//                                                     → { el, value, set(key) }
//   TDCSquares.bounds(rule, values)   the score rules alone, for a page's own check
const TDCSquares = (() => {
	'use strict';

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const STATES = ['in', 'waiting', 'live', 'free', 'open', 'out', 'off'];
	// The squares' size follows the count (new-ui.md §3.1): larger up to 16,
	// smaller to 32, smallest to 64; past 64 a thin bar and the count in words
	// (Claude's, new-ui.md §7 item 6: this one number)
	const LARGE = 16, MID = 32, MOST = 64;
	const sizeOf = (n) => (n <= LARGE ? 'is-large' : n <= MID ? 'is-mid' : 'is-small');
	const checkState = (s) => { if (!STATES.includes(s)) throw new Error('there is no square drawn for the state "' + s + '".'); return s; };
	const square = (state) => node('i', 'mg-sq-box is-' + checkState(state));

	/* ---------- The meter (§3.1) ---------- */
	function meter({ groups, squares, words, said, onTap }) {
		const list = squares ? squares.slice() : [].concat(...(groups || []).map((g) => Array(Math.max(0, g.count | 0)).fill(g.state)));
		list.forEach(checkState);
		const root = node(onTap ? 'button' : 'div', 'mg-sq mg-sq-meter');
		if (onTap) {
			// The tap is the caller's: it opens the thing counted
			root.type = 'button';
			root.dataset.noDots = '';
			root.addEventListener('click', onTap);
		}
		if (list.length > MOST) {
			// Past 64: one thin bar, each state its share of it, in the order given
			root.classList.add('is-bar');
			const bar = node('span', 'mg-sq-bar');
			const runs = [];
			for (const s of list) {
				if (runs.length && runs[runs.length - 1].state === s) runs[runs.length - 1].count++;
				else runs.push({ state: s, count: 1 });
			}
			bar.append(...runs.map((r) => { const seg = node('i', 'mg-sq-seg is-' + r.state); seg.style.flexGrow = String(r.count); return seg; }));
			root.append(bar);
		} else {
			root.classList.add(sizeOf(list.length));
			const row = node('span', 'mg-sq-row');
			row.append(...list.map(square));
			root.append(row);
		}
		const line = words != null && words !== '' ? words : list.length > MOST ? String(list.length) : '';
		if (line) root.append(node('span', 'mg-sq-words', line));
		const label = said || line || String(list.length);
		if (onTap) root.setAttribute('aria-label', label);
		else { root.setAttribute('role', 'img'); root.setAttribute('aria-label', label); }
		return root;
	}

	/* ---------- The picker (§3.2) ---------- */
	const BUBBLE_STAYS = 700;   // ms the number stays after the finger lifts, then fades
	const val = (x) => (typeof x === 'function' ? x() : x);
	function picker(opts) {
		const { label, min = 0, why, box = true, blank, most: drawn = MOST, onChange, say, id } = opts;
		const numberOf = (v) => (blank && (v == null || v === '') ? null : Number(v) || 0);
		let value = numberOf(opts.value);
		const most = () => Math.max(1, Math.min(Number(val(drawn)) || MOST, Number(val(opts.max)) || 1));   // squares drawn
		const limit = () => { const r = opts.reach == null ? Infinity : Number(val(opts.reach)); return opts.open ? r : Math.min(r, Number(val(opts.max))); };   // the most that can be set now
		const fill = () => val(opts.state) || 'in';

		const root = node('div', 'mg-sq mg-sq-pick');
		const row = node('div', 'mg-sq-row mg-sq-set');
		row.dataset.pull = 'off';
		const bubble = node('span', 'mg-sq-bubble');
		bubble.setAttribute('aria-hidden', 'true');
		root.append(row, bubble);

		// The number box: the site's stepper, the squares following it
		let input = null, wrap = null, wrong = false, told = false;
		if (box) {
			wrap = node('span', 'mg-sq-num');
			input = node('input');
			input.type = 'number';
			input.step = '1';
			input.inputMode = 'numeric';
			if (id) input.id = id;
			if (blank) input.placeholder = blank;
			input.setAttribute('aria-label', label);
			wrap.append(input);
			root.append(wrap);
			row.setAttribute('aria-hidden', 'true');   // the box is the accessible control
		} else {
			// No box: the row itself is the control, and takes the arrow keys
			row.tabIndex = 0;
			row.setAttribute('role', 'slider');
			row.setAttribute('aria-label', label);
		}

		const tell = (words) => {
			if (!say) return;
			if (words) { told = true; say(words); }
			else if (told) { told = false; say(''); }
		};
		const setWrong = (on) => {
			wrong = on;
			if (!input) return;
			wrap.classList.toggle('is-wrong', on);
			if (on) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
		};
		// Why v cannot be set, or null: a whole number, then the caller's own rule,
		// else the bounds in the label's words
		function refusal(v) {
			if (!Number.isInteger(v)) return label + ' is a whole number.';
			if (why) return why(v);
			if (v < min) return label + ': ' + min + ' at least';
			if (v > limit()) return label + ': ' + limit() + ' at most';
			return null;
		}

		function draw() {
			const n = most(), cap = limit(), kind = fill();
			root.classList.remove('is-large', 'is-mid', 'is-small');
			root.classList.add(sizeOf(n));
			if (row.children.length !== n) row.replaceChildren(...Array.from({ length: n }, () => node('i', 'mg-sq-box')));
			[...row.children].forEach((b, i) => {
				const at = i + 1;
				b.className = 'mg-sq-box is-' + (value === null ? 'open' : at <= value ? kind : at > cap ? 'out' : opts.open && at === n ? 'open' : 'free');
			});
			if (input) {
				input.min = String(min);
				if (Number.isFinite(cap)) input.max = String(Math.max(min, cap)); else input.removeAttribute('max');
				const shown = value === null ? '' : String(value);
				if (!wrong && input.value !== shown && document.activeElement !== input) input.value = shown;
			} else {
				row.setAttribute('aria-valuemin', String(min));
				row.setAttribute('aria-valuemax', String(Number.isFinite(cap) ? cap : n));
				row.setAttribute('aria-valuenow', String(value === null ? 0 : value));
			}
		}
		// A number from the squares: held inside the bounds, the box following
		function apply(n) {
			const v = Math.max(min, Math.min(limit(), n));
			if (v === value) return false;
			value = v;
			setWrong(false);
			if (input) input.value = String(v);
			draw();
			tell('');
			if (onChange) onChange(v);
			return true;
		}

		// The square under the finger (the nearest, on a row that has wrapped);
		// 0 for a finger left of the first on its own line
		function under(e) {
			const boxes = [...row.children];
			let best = 0, far = Infinity;
			boxes.forEach((b, i) => {
				const r = b.getBoundingClientRect(), d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
				if (d < far) { far = d; best = i; }
			});
			const first = boxes[0].getBoundingClientRect();
			const before = best === 0 && e.clientX < first.left - 1 && e.clientY >= first.top - first.height && e.clientY <= first.bottom + first.height;
			return { n: before ? 0 : best + 1, box: boxes[best] };
		}
		let fade = null;
		function showBubble(over, touch) {
			clearTimeout(fade);
			const a = root.getBoundingClientRect(), b = over.getBoundingClientRect();
			bubble.textContent = String(value);
			bubble.style.left = (b.left + b.width / 2 - a.left) + 'px';
			bubble.style.top = (b.top - a.top) + 'px';
			bubble.toggleAttribute('data-touch', !!touch);   // higher over a finger than over a mouse's pointer
			bubble.setAttribute('data-shown', '');
		}
		const fadeBubble = () => { clearTimeout(fade); fade = setTimeout(() => bubble.removeAttribute('data-shown'), BUBBLE_STAYS); };

		row.addEventListener('pointerdown', (e) => {
			if (e.button > 0) return;
			e.preventDefault();   // no text chosen, no focus taken from the box
			const touch = e.pointerType !== 'mouse';
			const start = under(e), was = value;
			let last = start.n, moved = false;
			const within = (n) => n >= min && n <= limit();
			if (start.n !== was && within(start.n)) apply(start.n);
			showBubble(start.box, touch);
			root.classList.add('is-setting');
			const move = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				const h = under(ev);
				if (h.n !== last) { moved = true; last = h.n; apply(h.n); }
				showBubble(h.box, touch);
			};
			const end = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', end);
				window.removeEventListener('pointercancel', end);
				root.classList.remove('is-setting');
				if (ev.type === 'pointerup') {
					const h = under(ev);
					// A tap on the last filled square steps back one
					if (!moved && was !== null && start.n === was && was > min) { apply(was - 1); showBubble(h.box, touch); }
					// A finger let go on a square that cannot be reached: said why (a tap
					// on one changes nothing; a drag onto one stopped at the most there is)
					else if (!within(h.n)) tell(refusal(h.n));
				}
				fadeBubble();
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', end);
			window.addEventListener('pointercancel', end);
		});

		if (input) {
			// Typed (or stepped): taken if the bounds can, else the box red and why said
			input.addEventListener('input', () => {
				const raw = input.value.trim();
				if (raw === '' && blank) { setWrong(false); tell(''); if (value !== null) { value = null; draw(); if (onChange) onChange(null); } return; }
				if (raw === '') { setWrong(false); return; }
				const v = Number(raw), no = refusal(v);
				if (no) { setWrong(true); tell(no); return; }
				setWrong(false);
				tell('');
				if (v !== value) { value = v; draw(); if (onChange) onChange(v); }
			});
			// Left while refused (or empty): put back. Heard on the way down, ahead of
			// the stepper's own pull into range, so it is put back, not pulled.
			root.addEventListener('change', (e) => {
				if (e.target !== input) return;
				if (wrong || (input.value.trim() === '' && !blank)) { input.value = value === null ? '' : String(value); setWrong(false); }
			}, true);
			input.addEventListener('blur', () => { if (wrong || (input.value.trim() === '' && !blank)) { input.value = value === null ? '' : String(value); setWrong(false); } });
		} else {
			row.addEventListener('keydown', (e) => {
				const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
				if (!step) return;
				e.preventDefault();
				apply(value + step);
			});
		}

		draw();
		return {
			el: root,
			get value() { return value; },
			// Set from outside (the other side changed, a re-read): no onChange
			set(v) { value = numberOf(v); setWrong(false); if (input) input.value = value === null ? '' : String(value); draw(); },
			redraw: draw
		};
	}

	/* ---------- Scores: two rows, one a side (§3.2) ----------
	   What each win condition lets a side reach, given the other side's score.
	   Race to n: n, and once one side has n the other cannot. Best of n:
	   ⌊n/2⌋+1 a side, the same way. Fixed n: the two together never pass n.
	   Timed: as race to n (with no target, no limit; Claude's). Free play: no
	   limit, always one empty square past the higher score. */
	const RULE_WORDS = { race_to: 'Race to', best_of: 'Best of', fixed_frames: 'Fixed', timed: 'Timed to', free_play: 'Free play' };
	function bounds(rule, values) {
		const type = rule.win_type, n = Number(rule.target) || 0;
		if (!RULE_WORDS[type]) throw new Error('there are no squares for the win condition "' + type + '".');
		const open = type === 'free_play' || (type === 'timed' && !n);
		const words = open ? RULE_WORDS.free_play : RULE_WORDS[type] + ' ' + n;
		const win = type === 'best_of' ? Math.floor(n / 2) + 1 : n;   // what wins, where reaching a number wins
		const shown = open ? Math.min(MOST, Math.max(values[0], values[1]) + 1) : type === 'fixed_frames' ? n : win;
		const reach = (i) => (open ? Infinity : type === 'fixed_frames' ? n - values[1 - i] : values[1 - i] >= win ? win - 1 : win);
		// Why side i cannot be at v (names: the two sides'), or null
		const why = (i, v, names) => {
			if (v < 0) return 'A score is 0 or more.';
			if (open) return null;
			if (type === 'fixed_frames') return v + values[1 - i] > n ? words + ': ' + n + ' frames in all, and ' + names[1 - i] + ' has ' + values[1 - i] : null;
			if (v > win) return words + ': ' + win + ' at most';
			if (v === win && values[1 - i] >= win) return 'Only one side can reach ' + win;
			return null;
		};
		// Who has won at these scores: 0, 1, or null (nobody yet, or level)
		const winner = () => {
			const [a, b] = values;
			if (open || type === 'fixed_frames') return a === b ? null : a > b ? 0 : 1;
			return a >= win ? 0 : b >= win ? 1 : null;
		};
		return { open, words, win, shown, reach, why, winner };
	}

	function scores(opts) {
		const { rule, onChange, onAward, say } = opts;
		const names = opts.sides.map((s) => s.name);
		const values = opts.sides.map((s) => Number(s.value) || 0);
		let published = !!opts.published, award = opts.award == null ? null : opts.award;
		const root = node('div', 'mg-sq-scores');
		const B = () => bounds(rule, values);
		// A filled square: a draft yellow; published, the winner green and the
		// loser grey (ui-list 21, 23), a level match both green (Claude's)
		const kind = (i) => {
			if (!published) return 'live';
			const w = B().winner();
			return w === null || w === i ? 'in' : 'off';
		};
		const rows = [0, 1].map((i) => {
			const side = node('div', 'mg-sq-side');
			const name = node('span', 'mg-sq-name', names[i]);
			const pick = picker({
				label: names[i],
				value: values[i],
				min: 0,
				max: () => B().shown,
				reach: () => B().reach(i),
				open: B().open,
				state: () => kind(i),
				why: (v) => B().why(i, v, names),
				id: opts.ids ? opts.ids[i] : null,
				say,
				onChange: (v) => {
					values[i] = v;
					// The other side's reach has moved; in free play both rows grow
					rows.forEach((r) => r.pick.redraw());
					if (onChange) onChange(values.slice(), i);
				}
			});
			side.append(name);
			let chip = null;
			if (onAward) {
				// W/O as a chip by each name: tapped, the walkover is theirs; again, undone
				chip = node('button', 'mg-chip', 'W/O');
				chip.type = 'button';
				chip.dataset.noDots = '';
				chip.setAttribute('aria-label', 'Walkover to ' + names[i]);
				chip.addEventListener('click', () => onAward(award === i ? null : i));
				side.append(chip);
			}
			side.append(pick.el);
			return { side, pick, chip };
		});
		function paint() {
			rows.forEach((r, i) => {
				r.side.classList.toggle('is-award', award !== null);
				r.side.classList.toggle('is-awarded', award === i);
				if (r.chip) { r.chip.classList.toggle('is-on', award === i); r.chip.setAttribute('aria-pressed', award === i ? 'true' : 'false'); }
				r.pick.redraw();
			});
		}
		root.append(...rows.map((r) => r.side));
		paint();
		return {
			el: root,
			get values() { return values.slice(); },
			// From outside: a re-read's scores, Publish, a walkover given or undone
			set(next) {
				if (next.values) next.values.forEach((v, i) => { values[i] = Number(v) || 0; });
				if ('published' in next) published = !!next.published;
				if ('award' in next) award = next.award == null ? null : next.award;
				rows.forEach((r, i) => r.pick.set(values[i]));
				paint();
			}
		};
	}

	/* ---------- The ladder (§3.8) ----------
	   Roles from the least to the most as squares, each its word under it: a tap
	   on the lowest role allowed fills it and every role above. value: that
	   lowest step's key. */
	function ladder({ label, steps, value, onChange }) {
		let at = Math.max(0, steps.findIndex((s) => s.key === value));
		const root = node('div', 'mg-sq mg-sq-ladder is-large');
		root.setAttribute('role', 'radiogroup');
		root.setAttribute('aria-label', label);
		const rungs = steps.map((s, i) => {
			const b = node('button', 'mg-sq-rung');
			b.type = 'button';
			b.dataset.key = s.key;
			b.dataset.noDots = '';
			b.setAttribute('role', 'radio');
			b.append(node('i', 'mg-sq-box'), node('span', 'mg-sq-rung-name', s.words));
			b.addEventListener('click', () => { if (i === at) return; at = i; paint(); if (onChange) onChange(steps[at].key); });
			return b;
		});
		function paint() {
			rungs.forEach((b, i) => {
				b.firstElementChild.className = 'mg-sq-box is-' + (i >= at ? 'in' : 'free');
				b.classList.toggle('is-on', i >= at);
				b.setAttribute('aria-checked', i === at ? 'true' : 'false');
				b.tabIndex = i === at ? 0 : -1;
			});
		}
		root.addEventListener('keydown', (e) => {
			const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
			if (!step) return;
			const to = at + step;
			if (to < 0 || to >= steps.length) return;
			e.preventDefault();
			rungs[to].click();
			rungs[to].focus();
		});
		root.append(...rungs);
		paint();
		return {
			el: root,
			get value() { return steps[at].key; },
			set(key) { const i = steps.findIndex((s) => s.key === key); if (i >= 0) { at = i; paint(); } }
		};
	}

	return { meter, picker, scores, ladder, bounds, STATES, MOST };
})();
