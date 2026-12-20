// The rule tree (docs/design/in-place-editing.md §2, "Rule tree"; UV, 5 Dec:
// "In the discipline pop-up we are going to include the match rules"; "Same
// thing for draws and the options that go with it. And same for the timing";
// "Move draws and timing to the win condition card"): settings drawn as the
// bracket is, a card on top, under it cards each joined to it by a line of its
// own; grey at first, a card on green and its line with it (GB in the site's
// yellow), the lower cards faded until the top one lets them play, so the
// drawing says "turn this on to turn those on". Kept on its card's Save.
//
// Moved from the create sandbox and the tournament page (scripts/
// sandbox-create.js, scripts/competition.js; 7 Dec, docs/design/new-ui.md
// §3.8), which both held the same copy and now draw it from here: tree,
// button, paint, and the three trees of 5 Dec (breaks, draws, shot,
// shotWrong). They draw what they drew. Three things became pieces the new
// trees share: the lines from a card to its row (fanSvg), a number's card
// (numberCard), and the whole-number check (numbersWrong). One change in
// paint: a card that is not a button shuts the buttons inside it as well as
// its number box, so a card may hold choices (a number's card as before).
//
//   Breaks (UV): Record who breaks over B&F, rB&F and GB; they go off with
//     it; B&F on turns rB&F on (UV); GB plays only with B&F, as TDCMatchDef
//     has it, so GB on turns B&F on and B&F off takes GB off (Claude's)
//   Draws: Draws allowed over the three ways a level match is settled, grey
//     and faded while draws are off, one chosen once they are on (UV, 5 Dec:
//     "Sudden death frame should be grey if draws allowed is off"; note
//     TDCMatchDef applies "If level" when draws are off); Draws allowed open
//     in every format (UV, 5 Dec: "remove the lock on draws allowed"), the
//     database turning draws off on a knockout match itself when it is made
//   Timing: the Shot clock over its four numbers, each a box on its card,
//     open while it is on
//
// Four more trees (new-ui.md §3.8), drawn here and on /sandbox/; their
// settings are wired by the pages that keep them (the tournament page, then
// the league's). Each takes st, the card's draft of the settings under their
// TDCMatchDef keys, changes it as it is tapped, and is read on Save:
//   breaksWhole(st)   Breaks with Who breaks next as choice buttons under
//                     Record who breaks, and B&F needs the breaker under B&F
//   timing(st, { clock })   Timing with the match clock over When time runs
//                     out, then the shot clock over its numbers. clock: for a
//                     card that sets the match clock with a control of its own
//                     (the tournament page's Win condition card, where a timed
//                     match's minutes sit over its frames): () => the minutes
//                     now, 0 for none; the top card then shows them and is not
//                     a box, and the page calls the tree's tdcPaint() when
//                     they change
//   approval(st)      Referee at every match, Scores entered by as a ladder of
//                     squares, Approval as four drawn choices, the dispute
//                     window as chips while the approval has one (a window
//                     kept as another number of hours is a chip of its own)
//   lineups(st, { onRotation })   the lineup cutoff as chips, Frames in strict
//                     order, and Who meets whom, which opens its own screen
//   rotation(st, { onChange })    that screen: the rotation grid, two cells
//                     in a session tapped to swap them
//
// Load after match-settings.js (and parts/squares.js for approval); its styles
// are parts.css (.mg-breaks, .mg-break*).
const TDCRuleTree = (() => {
	'use strict';
	const div = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	const SHOT_KEYS = ['shot_clock_seconds', 'shot_clock_first_shot_seconds', 'extensions_per_player', 'extension_seconds'];
	// The lines from a card to the cards under it, one each, to the middle of each one's column.
	// at: { i, n }, the lines start from the middle of column i of a row of n
	// above (the Format card: a format's own cards under it, UV 9 Dec), not
	// from the middle of the card. ends: where each line ends, out of 300,
	// for columns of different widths (branches)
	function fanSvg(lows, at, ends) {
		const n = lows.length;
		const paths = lows.map((c, i) => {
			const e = ends ? ends[i] : 300 * (2 * i + 1) / (2 * n), s = at ? 300 * (2 * at.i + 1) / (2 * at.n) : 150 + (i - (n - 1) / 2) * 40;
			return bend(c, s, e);
		}).join('');
		return '<svg class="mg-break-lines" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">' + paths + '</svg>';
	}
	// One line, from s across the top to e across the foot (out of 300): down, across and
	// down again, its corners rounded; it carries its card's key
	function bend(c, s, e) {
		const t = e > s ? 6 : -6;
		const d = Math.abs(e - s) < 1 ? 'M' + s + ' 0V40' : 'M' + s + ' 0V14Q' + s + ' 20 ' + (s + t) + ' 20H' + (e - t) + 'Q' + e + ' 20 ' + e + ' 26V40';
		return '<path data-key="' + c.dataset.key + '"' + (c.classList.contains('is-gold') ? ' class="is-gold"' : '') + ' d="' + d + '"/>';
	}
	// A line straight down from the middle of each card of a row to the card under them all
	// (the list of events, UV 20 Dec: "use one connector between each of the top cards and the
	// event selection card rather than meeting in the middle first")
	function dropsSvg(tops) {
		const n = tops.length;
		return '<svg class="mg-break-lines" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">' +
			tops.map((c, i) => bend(c, 300 * (2 * i + 1) / (2 * n), 300 * (2 * i + 1) / (2 * n))).join('') + '</svg>';
	}
	function ruleTree(head, top, lows) {
		const n = lows.length;
		const box = div('<p class="mg-add-head mg-breaks-head"></p>' + fanSvg(lows) + '<div class="mg-break-row"></div>');
		box.className = 'mg-breaks';
		box.querySelector('.mg-breaks-head').textContent = head;
		top.classList.add('mg-break-top');
		box.querySelector('.mg-breaks-head').after(top);
		const row = box.querySelector('.mg-break-row');
		row.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)';
		row.append(...lows);
		return box;
	}
	function treeButton(key, words, said, gold) {
		const b = node('button', 'mg-break' + (gold ? ' is-gold' : ''), words);
		b.type = 'button';
		b.dataset.key = key;
		b.dataset.noDots = '';   // a tap waits on nothing: kept on Save
		if (said) b.setAttribute('aria-label', said);
		return b;
	}
	// Each card and line on or off (isOn), each card open or faded (open)
	function treePaint(box, isOn, open) {
		box.querySelectorAll('.mg-break[data-key]').forEach((b) => {
			const k = b.dataset.key, on = isOn(k), can = open(k);
			b.classList.toggle('is-on', on);
			if (b.tagName === 'BUTTON') { b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.disabled = !can; }
			else { b.classList.toggle('is-shut', !can); b.querySelectorAll('input, button:not(.tdc-chevron)').forEach((c) => { c.disabled = !can; }); }   // a stepper's own arrows follow its box (tdc-controls.js)
		});
		box.querySelectorAll('.mg-break-lines path').forEach((p) => p.classList.toggle('is-on', isOn(p.dataset.key)));
	}
	function breakRules(st) {
		const box = ruleTree('Breaks', treeButton('track_breaks', 'Record who breaks'),
			[treeButton('break_finish', 'B&F', 'Break & finish'), treeButton('reverse_bf', 'rB&F', 'Reverse break & finish'), treeButton('golden_break', 'GB', 'Golden break', true)]);
		const paint = () => treePaint(box, (k) => !!st[k], (k) => k === 'track_breaks' || st.track_breaks);
		box.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			const k = b.dataset.key, on = !st[k];
			st[k] = on;
			if (k === 'track_breaks' && !on) st.break_finish = st.reverse_bf = st.golden_break = false;
			if (k === 'break_finish' && on) st.reverse_bf = true;
			if (k === 'break_finish' && !on) st.golden_break = false;
			if (k === 'golden_break' && on) st.break_finish = st.reverse_bf = true;
			paint();
		});
		paint();
		return box;
	}
	function levelRules(st) {
		const ways = Object.entries(TDCMatchDef.TIEBREAK || {});
		const box = ruleTree('Draws', treeButton('draws_allowed', 'Draws allowed'),
			ways.map(([value, words]) => treeButton('tb:' + value, words, 'If level: ' + words)));
		const isOn = (k) => (k === 'draws_allowed' ? !!st.draws_allowed : !!st.draws_allowed && k === 'tb:' + st.tiebreak_method);
		const paint = () => treePaint(box, isOn, (k) => k === 'draws_allowed' || !!st.draws_allowed);
		box.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			if (b.dataset.key === 'draws_allowed') st.draws_allowed = !st.draws_allowed;
			else st.tiebreak_method = b.dataset.key.slice(3);
			paint();
		});
		paint();
		return box;
	}
	// A number on its own card: its name over its box, kept in st as it is typed
	function numberCard(st, k) {
		const d = TDCMatchDef.SETTINGS.find((x) => x.key === k), card = div('<label class="mg-break mg-break-num"><span class="mg-break-num-name"></span><input type="number" inputmode="numeric" step="1"></label>').firstElementChild;
		card.dataset.key = k;
		card.querySelector('.mg-break-num-name').textContent = d.label;
		const input = card.querySelector('input');
		input.min = d.min;
		input.max = d.max;
		input.value = st[k];
		input.addEventListener('input', () => { st[k] = input.value; });
		return card;
	}
	function shotRules(st) {
		const lows = SHOT_KEYS.map((k) => numberCard(st, k));
		const box = ruleTree('Timing', treeButton('shot_clock_enabled', 'Shot clock'), lows);
		const paint = () => treePaint(box, () => !!st.shot_clock_enabled, (k) => k === 'shot_clock_enabled' || st.shot_clock_enabled);
		box.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			st.shot_clock_enabled = !st.shot_clock_enabled;
			paint();
		});
		paint();
		return box;
	}
	// Numbers whole and in range, as TDCMatchDef has them; null when so
	function numbersWrong(st, keys) {
		for (const k of keys) {
			const d = TDCMatchDef.SETTINGS.find((x) => x.key === k), v = Number(st[k]);
			if (!(Number.isInteger(v) && v >= d.min && v <= d.max)) return d.label + ' is a whole number from ' + d.min + ' to ' + d.max + '.';
			st[k] = v;
		}
		return null;
	}
	// The shot clock's numbers whole and in range, as TDCMatchDef has them; null when so
	const shotWrong = (st) => numbersWrong(st, SHOT_KEYS);

	/* ---------- Four more trees (new-ui.md §3.8, 7 Dec) ----------
	   A tree of more than two levels is its parts down the card (levels): a
	   top card half the width; a wide card the whole width, under a line of
	   its own, holding a choice (choice buttons, chips, a ladder); a row of
	   cards, a line to each. A card under one card of a row stands in that
	   card's column (under). The look of a wide card between the top and its
	   row is Claude's: UV has the trees to look at on /sandbox/. A row may
	   stand first with no line over it (bare: the Format card's formats, a
	   row of choices on top), or take its lines from one card of the row over
	   it (from: { i, n }, column i of n). */
	const stemSvg = (key) => '<svg class="mg-break-lines mg-break-stem" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path data-key="' + key + '" d="M150 0V40"/></svg>';
	function levels(head, parts) {
		const box = div('<p class="mg-add-head mg-breaks-head"></p>');
		box.className = 'mg-breaks';
		box.firstElementChild.textContent = head;
		for (const p of parts) {
			if (p.top) { p.top.classList.add('mg-break-top'); box.append(p.top); }
			else if (p.wide) { box.insertAdjacentHTML('beforeend', stemSvg(p.wide.dataset.key)); box.append(p.wide); }
			else if (p.row) {
				if (!p.bare) box.insertAdjacentHTML('beforeend', fanSvg(p.row, p.from));
				const row = node('div', 'mg-break-row');
				row.style.gridTemplateColumns = 'repeat(' + p.row.length + ', 1fr)';
				row.append(...p.row);
				box.append(row);
			}
		}
		return box;
	}
	// A card of a row with another under it, in its column, a line between
	function under(card, low) {
		const col = node('div', 'mg-break-col');
		col.dataset.key = card.dataset.key;
		if (card.classList.contains('is-gold')) col.classList.add('is-gold');
		col.append(card);
		col.insertAdjacentHTML('beforeend', stemSvg(low.dataset.key));
		col.append(low);
		return col;
	}
	// Three levels, each card with its own under it (the championship's page,
	// UV 19 Dec: "a tree of connected cards"): the top card, a row of cards
	// under it, and under each of those a row of its own. groups: [{ card,
	// lows: [card] }]. Each column is as wide as the cards under it, so every
	// line meets the middle of its card; past what fits, the page scrolls the
	// tree sideways (.mg-branches-scroll), each card at least --branch-min wide
	function branches(top, groups) {
		const box = node('div', 'mg-breaks mg-branches');
		const width = (g) => Math.max(1, g.lows.length);
		const total = groups.reduce((n, g) => n + width(g), 0);
		box.style.setProperty('--branches', String(total));
		top.classList.add('mg-break-top');
		box.append(top);
		if (!groups.length) return box;
		let at = 0;
		const ends = groups.map((g) => { const mid = 300 * (at + width(g) / 2) / total; at += width(g); return mid; });
		box.insertAdjacentHTML('beforeend', fanSvg(groups.map((g) => g.card), null, ends));
		const row = node('div', 'mg-break-row');
		row.style.gridTemplateColumns = groups.map((g) => width(g) + 'fr').join(' ');
		row.append(...groups.map((g) => {
			const col = node('div', 'mg-break-col');
			col.dataset.key = g.card.dataset.key;
			col.append(g.card);
			if (g.lows.length) {
				col.insertAdjacentHTML('beforeend', fanSvg(g.lows));
				const lows = node('div', 'mg-break-row');
				lows.style.gridTemplateColumns = 'repeat(' + g.lows.length + ', 1fr)';
				lows.append(...g.lows);
				col.append(lows);
			}
			return col;
		}));
		box.append(row);
		return box;
	}
	// A wide card: its name in grey over what it holds; with no name, what it
	// holds alone (the list of events' groups, UV 20 Dec: "No headings on the cards")
	function wideCard(key, name, body) {
		const card = node('div', 'mg-break mg-break-wide');
		card.dataset.key = key;
		if (name) card.append(node('span', 'mg-break-num-name', name));
		card.append(body);
		return card;
	}
	// One of several, as choice buttons (words with no box, the chosen one a
	// green line round it) or as chips (small, each in its own grey line)
	function choices(options, chips) {
		const row = node('div', chips ? 'mg-chips' : 'mg-choices');
		row.append(...options.map(([value, words, said]) => {
			const b = node('button', chips ? 'mg-chip' : 'mg-size', words);
			b.type = 'button';
			b.dataset.value = String(value);
			b.dataset.noDots = '';
			if (said) b.setAttribute('aria-label', said);
			return b;
		}));
		return row;
	}
	const markChoice = (row, value) => row.querySelectorAll('button[data-value]').forEach((b) => {
		const on = b.dataset.value === String(value);
		b.classList.toggle('is-on', on);
		b.setAttribute('aria-pressed', on ? 'true' : 'false');
	});
	const chosen = (e, row) => { const b = e.target.closest('button[data-value]'); return b && row.contains(b) && !b.disabled ? b.dataset.value : null; };

	// Breaks, whole: Record who breaks; under it Who breaks next, one chosen;
	// then B&F (B&F needs the breaker under it), rB&F and GB, as breakRules.
	// st: track_breaks, break_determination, break_finish, reverse_bf,
	// golden_break, break_finish_requires_breaker
	function breaksWhole(st) {
		const next = choices(Object.entries(TDCMatchDef.BREAK_DETERMINATION));
		const needs = treeButton('break_finish_requires_breaker', 'Needs the breaker', 'Break & finish needs the breaker');
		const box = levels('Breaks', [
			{ top: treeButton('track_breaks', 'Record who breaks') },
			{ wide: wideCard('break_determination', 'Who breaks next', next) },
			{ row: [under(treeButton('break_finish', 'B&F', 'Break & finish'), needs), treeButton('reverse_bf', 'rB&F', 'Reverse break & finish'), treeButton('golden_break', 'GB', 'Golden break', true)] }
		]);
		const isOn = (k) => (k === 'break_determination' ? !!st.track_breaks : k === 'break_finish_requires_breaker' ? !!st.break_finish && !!st.break_finish_requires_breaker : !!st[k]);
		const open = (k) => k === 'track_breaks' || (k === 'break_finish_requires_breaker' ? !!st.track_breaks && !!st.break_finish : !!st.track_breaks);
		const paint = () => { treePaint(box, isOn, open); markChoice(next, st.break_determination); };
		box.addEventListener('click', (e) => {
			const pick = chosen(e, next);
			if (pick) { st.break_determination = pick; paint(); return; }
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			const k = b.dataset.key, on = !st[k];
			st[k] = on;
			if (k === 'track_breaks' && !on) st.break_finish = st.reverse_bf = st.golden_break = false;
			if (k === 'break_finish' && on) st.reverse_bf = true;
			if (k === 'break_finish' && !on) st.golden_break = false;
			if (k === 'golden_break' && on) st.break_finish = st.reverse_bf = true;
			paint();
		});
		paint();
		return box;
	}

	// Timing, whole: the match clock's minutes over When time runs out (one
	// chosen, open while there is a clock: TDCMatchDef shows it when
	// max_match_minutes > 0), then the shot clock over its numbers, as
	// shotRules. st: max_match_minutes, on_time_expiry, shot_clock_enabled and
	// the shot clock's four numbers
	const CLOCK_KEYS = ['max_match_minutes'];
	function timing(st, { clock: outside } = {}) {
		// The match clock: its own number box; or, where the card sets it with a
		// control of its own (outside), a card that only shows it, as the
		// Lineups tree's team size
		let clock;
		if (outside) {
			clock = node('div', 'mg-break');
			clock.dataset.key = 'max_match_minutes';
		} else {
			clock = numberCard(st, 'max_match_minutes');
			clock.querySelector('.mg-break-num-name').textContent = 'Match clock (minutes)';
		}
		const box = levels('Timing', [
			{ top: clock },
			{ row: Object.entries(TDCMatchDef.TIME_EXPIRY).map(([value, words]) => treeButton('te:' + value, words, 'When time runs out: ' + words)) },
			{ top: treeButton('shot_clock_enabled', 'Shot clock') },
			{ row: SHOT_KEYS.map((k) => numberCard(st, k)) }
		]);
		const minutes = () => Number(outside ? outside() : st.max_match_minutes) || 0;
		const timed = () => minutes() > 0;
		const isOn = (k) => (k === 'max_match_minutes' ? timed() : k.startsWith('te:') ? timed() && k === 'te:' + st.on_time_expiry : !!st.shot_clock_enabled);
		const open = (k) => k === 'max_match_minutes' || k === 'shot_clock_enabled' || (k.startsWith('te:') ? timed() : !!st.shot_clock_enabled);
		const paint = () => {
			if (outside) clock.textContent = timed() ? 'Match clock · ' + minutes() + 'm' : 'No match clock';
			treePaint(box, isOn, open);
		};
		if (!outside) clock.querySelector('input').addEventListener('input', paint);
		box.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			if (b.dataset.key === 'shot_clock_enabled') st.shot_clock_enabled = !st.shot_clock_enabled;
			else st.on_time_expiry = b.dataset.key.slice(3);
			paint();
		});
		paint();
		return Object.assign(box, { tdcPaint: paint });
	}
	const timingWrong = (st) => numbersWrong(st, CLOCK_KEYS) || (st.shot_clock_enabled ? shotWrong(st) : null);

	// Approval (the Co-ordinators card, on a screen of its own): Referee at
	// every match; Scores entered by as a ladder, the lowest role allowed and
	// every role above it filled; Approval, one of four, each drawn; the
	// dispute window as chips, open while the approval has a window. The cards'
	// words are the design's short ones; a screen reader hears TDCMatchDef's.
	// st: referee_required, score_entry_mode, approval_mode, dispute_window_hours
	const LADDER = [['players', 'Players'], ['scorer', 'Scorer'], ['referee', 'Referee'], ['td_only', 'Director']];
	const APPROVAL_WORDS = { none: 'No approval', dispute_window: 'Open to dispute, then locked', coordinator_approval: 'Co-ordinator approves', both: 'Window, then co-ordinator' };
	const WINDOW_CHIPS = [[1, '1h', '1 hour'], [12, '12h', '12 hours'], [24, '24h', '24 hours'], [48, '48h', '48 hours'], [168, '7 days']];
	// Each approval drawn in an icon's line: a tick; a clock then a lock; a
	// person with a tick; a clock then a person
	const ICON = {
		tick: 'M5 12.5l4.5 4.5L19 7.5',
		clock: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
		lock: 'M7.5 11V8.5a4.5 4.5 0 0 1 9 0V11M6 11h12v9H6z',
		person: 'M12 11.5a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
		then: 'M3 12h8M8 8.5l3.5 3.5L8 15.5'
	};
	const APPROVAL_ICONS = { none: ['tick'], dispute_window: ['clock', 'then', 'lock'], coordinator_approval: ['person', 'tick'], both: ['clock', 'then', 'person'] };
	const drawing = (names) => '<svg class="mg-break-drawing" viewBox="0 0 ' + (names.length * 24 - (names.includes('then') ? 10 : 0)) + ' 24" aria-hidden="true" focusable="false">' +
		names.reduce((acc, name) => {
			const wide = name === 'then' ? 14 : 24;
			acc.d += '<path transform="translate(' + acc.x + ' 0)" d="' + ICON[name] + '" vector-effect="non-scaling-stroke"/>';
			acc.x += wide;
			return acc;
		}, { d: '', x: 0 }).d + '</svg>';
	function approval(st) {
		if (typeof TDCSquares === 'undefined') throw new Error('the approval tree needs the squares (parts/squares.js) loaded before it.');
		const steps = LADDER.map(([key, words]) => ({ key, words }));
		const ladder = TDCSquares.ladder({ label: 'Scores entered by', steps, value: st.score_entry_mode, onChange: (key) => { st.score_entry_mode = key; } });
		// A window kept as another number of hours (the setting takes any whole
		// number up to 336) is a chip of its own, in its place among them, so what
		// is kept always shows and is never changed by opening the card (Claude's,
		// 7 Dec: new-ui.md §9, P1's question for P2)
		const chips = WINDOW_CHIPS.slice(), kept = Number(st.dispute_window_hours);
		if (Number.isInteger(kept) && kept >= 0 && !chips.some(([h]) => h === kept)) {
			chips.push([kept, kept >= 72 && kept % 24 === 0 ? (kept / 24) + ' days' : kept + 'h', kept === 1 ? '1 hour' : kept + ' hours']);
			chips.sort((a, b) => a[0] - b[0]);
		}
		const windows = choices(chips, true);
		const box = levels('Approval', [
			{ top: treeButton('referee_required', 'Referee at every match', 'Referee required') },
			{ wide: wideCard('score_entry_mode', 'Scores entered by', ladder.el) },
			{ row: Object.keys(TDCMatchDef.APPROVAL).map((mode) => {
				if (!APPROVAL_WORDS[mode]) throw new Error('there is no drawing for the approval "' + mode + '".');
				const b = treeButton('ap:' + mode, '', 'Approval: ' + TDCMatchDef.APPROVAL[mode]);
				b.classList.add('mg-break-drawn');
				b.innerHTML = drawing(APPROVAL_ICONS[mode]);
				b.append(node('span', 'mg-break-words', APPROVAL_WORDS[mode]));
				return b;
			}) },
			{ wide: wideCard('dispute_window_hours', 'Dispute window', windows) }
		]);
		const hasWindow = () => st.approval_mode === 'dispute_window' || st.approval_mode === 'both';
		const isOn = (k) => (k === 'referee_required' ? !!st.referee_required : k === 'score_entry_mode' ? true : k === 'dispute_window_hours' ? hasWindow() : k === 'ap:' + st.approval_mode);
		const open = (k) => k !== 'dispute_window_hours' || hasWindow();
		const paint = () => { treePaint(box, isOn, open); markChoice(windows, st.dispute_window_hours); };
		box.addEventListener('click', (e) => {
			const hours = chosen(e, windows);
			if (hours) { st.dispute_window_hours = Number(hours); paint(); return; }
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			if (b.dataset.key === 'referee_required') st.referee_required = !st.referee_required;
			else st.approval_mode = b.dataset.key.slice(3);
			paint();
		});
		paint();
		return box;
	}

	// Lineups (the Team size card, X vs X): the team size over the lineup
	// cutoff as chips, then Frames in strict order and Who meets whom, which
	// opens its own screen (onRotation). All faded at 1 vs 1, as TDCMatchDef
	// shows them. The cutoff is whole hours (lineup_cutoff_hours), so the chips
	// are none, 1 h, 2 h and 1 day; a league keeping another number of hours
	// has it as a chip of its own, as the dispute window does (approval).
	// st: team_size, lineup_cutoff_hours, strict_frame_order, rotation
	const CUTOFF_CHIPS = [[0, 'none', 'No cutoff'], [1, '1 h', '1 hour'], [2, '2 h', '2 hours'], [24, '1 day']];
	function lineups(st, { onRotation } = {}) {
		const kept = Number(st.lineup_cutoff_hours) || 0;
		const cutoff = choices(CUTOFF_CHIPS.some(([v]) => v === kept) ? CUTOFF_CHIPS
			: CUTOFF_CHIPS.concat([[kept, kept + ' h', kept + ' hours']]).sort((a, b) => a[0] - b[0]), true);
		const size = node('div', 'mg-break');
		size.dataset.key = 'team_size';
		const box = levels('Lineups', [
			{ top: size },
			{ wide: wideCard('lineup_cutoff_hours', 'Lineup cutoff', cutoff) },
			{ row: [treeButton('strict_frame_order', 'Frames in strict order'), treeButton('rotation', 'Who meets whom')] }
		]);
		const team = () => Number(st.team_size) >= 2;
		const isOn = (k) => (k === 'team_size' ? team() : k === 'lineup_cutoff_hours' ? team() && Number(st.lineup_cutoff_hours) > 0 : k === 'rotation' ? team() && Array.isArray(st.rotation) : team() && !!st[k]);
		const open = (k) => k === 'team_size' || team();
		const paint = () => {
			size.textContent = st.team_size + ' vs ' + st.team_size;
			treePaint(box, isOn, open);
			markChoice(cutoff, st.lineup_cutoff_hours);
		};
		box.addEventListener('click', (e) => {
			const hours = chosen(e, cutoff);
			if (hours != null) { st.lineup_cutoff_hours = Number(hours); paint(); return; }
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			if (b.dataset.key === 'rotation') { if (onRotation) onRotation(); return; }
			st.strict_frame_order = !st.strict_frame_order;
			paint();
		});
		paint();
		return Object.assign(box, { tdcPaint: paint });
	}

	// Who meets whom, on a screen of its own: a row a session, a column a home
	// position, each cell the away position it meets (TDCMatchDef.rotationGrid;
	// null is the standard rotation, the away side moving up one a session). A
	// tap on two cells of one session swaps them, so nobody is in a session
	// twice; session 1 is the captains' own order and stays. Pairs met more
	// than once are said, not refused (UV, 23 Oct). A table kept with its own
	// frame order (rows of [home, away] pairs) keeps that order through a swap.
	function rotation(st, { onChange } = {}) {
		const n = Number(st.team_size) || 0;
		const page = node('div', 'mg-rot');
		const table = node('table', 'mg-rot-grid'), note = node('p', 'muted mg-rot-note'), reset = node('button', 'btn btn-secondary btn-sm mg-rot-reset', 'The standard rotation');
		reset.type = 'button';
		reset.dataset.noDots = '';
		let held = null;   // [session, home] of the first cell tapped
		function draw() {
			const grid = TDCMatchDef.rotationGrid(st);
			const head = '<thead><tr><th scope="col"><span class="visually-hidden">Session</span></th>' + grid.map((_, h) => '<th scope="col">Home ' + (h + 1) + '</th>').join('') + '</tr></thead>';
			table.innerHTML = head + '<tbody></tbody>';
			const body = table.querySelector('tbody');
			grid.forEach((row, s) => {
				const tr = document.createElement('tr');
				const th = node('th', null, 'Session ' + (s + 1));
				th.scope = 'row';
				tr.append(th);
				row.forEach((away, h) => {
					const td = document.createElement('td');
					if (s === 0) td.textContent = String(away);
					else {
						const b = node('button', 'mg-rot-cell' + (held && held[0] === s && held[1] === h ? ' is-on' : ''), String(away));
						b.type = 'button';
						b.dataset.noDots = '';
						b.dataset.session = String(s + 1);
						b.dataset.home = String(h + 1);
						b.setAttribute('aria-label', 'Session ' + (s + 1) + ': home ' + (h + 1) + ' meets away ' + away);
						b.setAttribute('aria-pressed', held && held[0] === s && held[1] === h ? 'true' : 'false');
						td.append(b);
					}
					tr.append(td);
				});
				body.append(tr);
			});
			const repeats = TDCMatchDef.rotationRepeats(grid);
			note.textContent = (Array.isArray(st.rotation) ? 'Your own table. ' : 'The standard rotation. ') + 'Tap two in a session to swap them.' +
				(repeats.length ? ' ' + repeats.length + (repeats.length === 1 ? ' pair meets' : ' pairs meet') + ' more than once.' : '');
			reset.hidden = !Array.isArray(st.rotation);
		}
		table.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-rot-cell');
			if (!b) return;
			const s = Number(b.dataset.session) - 1, h = Number(b.dataset.home) - 1;
			if (!held || held[0] !== s) held = [s, h];
			else if (held[1] === h) held = null;
			else {
				const frames = TDCMatchDef.rotationFrames(st);
				const one = frames[s].find((f) => f.h === held[1] + 1), other = frames[s].find((f) => f.h === h + 1);
				[one.a, other.a] = [other.a, one.a];
				st.rotation = TDCMatchDef.storeRotation(frames);
				held = null;
				if (onChange) onChange();
			}
			draw();
		});
		reset.addEventListener('click', () => { st.rotation = null; held = null; draw(); if (onChange) onChange(); });
		if (n < 2) page.append(node('p', 'muted', 'Who meets whom is for teams: set the team size to 2 or more.'));
		else { page.append(table, note, reset); draw(); }
		return page;
	}

	// Sets, padel's (UV, 18 Dec): Games a set on top, the deciding set under
	// it, a full set or a super tie-break, one chosen. Drawn by the Win
	// condition card while the match is won on sets. st: set_games, deciding_set
	const SET_KEYS = ['set_games', 'deciding_set'];
	function setRules(st) {
		const decide = choices(Object.entries(TDCMatchDef.DECIDING_SET).map(([value, words]) => [value, words, 'Deciding set: ' + words]));
		const box = levels('Sets', [{ top: numberCard(st, 'set_games') }, { wide: wideCard('deciding_set', 'Deciding set', decide) }]);
		const paint = () => { treePaint(box, () => true, () => true); markChoice(decide, st.deciding_set); };
		box.addEventListener('click', (e) => {
			const pick = chosen(e, decide);
			if (pick) { st.deciding_set = pick; paint(); }
		});
		paint();
		return box;
	}
	// Games a set whole and in range, as TDCMatchDef has it; null when so
	const setsWrong = (st) => numbersWrong(st, ['set_games']);

	// Points, padel's (UV, 18 Dec): at 40–40 advantage, golden point or star
	// point, one chosen. Drawn by the Discipline card where the sport keeps
	// its points (TDCMatchDef.SPORTS). st: deuce_rule
	function pointRules(st) {
		const pick = choices(Object.entries(TDCMatchDef.DEUCE_RULE).map(([value, words]) => [value, words, 'At 40–40: ' + words]));
		const box = levels('Points', [{ row: [wideCard('deuce_rule', 'At 40–40', pick)], bare: true }]);
		const paint = () => { treePaint(box, () => true, () => true); markChoice(pick, st.deuce_rule); };
		box.addEventListener('click', (e) => {
			const v = chosen(e, pick);
			if (v) { st.deuce_rule = v; paint(); }
		});
		paint();
		return box;
	}

	return {
		SHOT_KEYS, tree: ruleTree, button: treeButton, paint: treePaint, fan: fanSvg, breaks: breakRules, draws: levelRules, shot: shotRules, shotWrong,
		levels, under, branches, wide: wideCard, drops: dropsSvg, choices, breaksWhole, timing, timingWrong, approval, lineups, rotation, SET_KEYS, sets: setRules, setsWrong, points: pointRules
	};
})();
