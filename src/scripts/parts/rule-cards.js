// The rule cards (docs/design/in-place-editing.md §2, "Tiles under the
// banner", "Table to choose from", "Picture choices", "Month calendar";
// docs/design/new-ui.md §6): what the Win condition, Discipline and When
// cards hold, for any page that keeps match rules. Moved word for word from
// the tournament page (scripts/competition.js: winCells, winTable,
// winControls, winCard, disciplineCard, whenCard) on 7 Dec, so the match page
// opens the competition's own cards and not a second copy of them. Each takes
// the settings in the cards' own names (below) and gives back its body and a
// read(); the page opens the card (TDCCard) and keeps what read() gives.
//
//   TDCRuleCards.winControls(rule)      the table to choose from and its two
//                                       numbers: { body, onChange, now(),
//                                       read(), set(rule) }
//   TDCRuleCards.win(settings)          the whole Win condition card: the
//                                       controls, then Draws and Timing
//                                       → { body, read() }   (null: said why)
//   TDCRuleCards.discipline(settings)   the racks in their row, then Breaks
//                                       → { body, read() }
//   TDCRuleCards.when({ date, time })   the month calendar over the date and
//                                       the time → { body, read() }
//   TDCRuleCards.whenAt(iso, area, line)   the same from an instant and back to
//                                       one → { body, iso() }: null no time,
//                                       false once line() says what is missing
//   TDCRuleCards.approval(settings)     the approval tree → { body, read() }
//   TDCRuleCards.settingsOf(rules)      a ruleset (TDCMatchDef's keys) in the
//                                       cards' names
//   TDCRuleCards.rulesWith(rules, changes)   the ruleset with a card's
//                                       changes laid over it, whole
//
// The cards' names: win_type, target, minutes (the match clock of a timed
// match), discipline, track_breaks, break_finish, reverse_bf, golden_break,
// and every other rule under TDCMatchDef's own key (SAME). A message is said
// on the open card's own line (TDCCard.els.status).
//
// Load after match-settings.js, parts/card.js, parts/fields.js and
// parts/rule-tree.js; styles parts.css.
const TDCRuleCards = (() => {
	'use strict';
	const DR = TDCMatchDef.DEFAULT_RULES;
	const div = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
	const line = () => TDCCard.els.status;
	const { SHOT_KEYS, draws: levelRules, shotWrong } = TDCRuleTree;

	/* ---------- The win condition (UV, 4 Dec) ----------
	   A race to n takes n to 2n - 1 frames and is won at n; best of n,
	   floor(n / 2) + 1 to n, won at floor(n / 2) + 1; n fixed frames, all n, won
	   at floor(n / 2) + 1; timed a race to n against the clock; free play none
	   of them. The frames may be 0 (UV, 4 Dec): nothing for a race, best of or
	   fixed frames, and timed only its clock. So from 0, not the match
	   setting's 1. */
	const WIN_TARGET = TDCMatchDef.SETTINGS.find((s) => s.key === 'win_condition_target');
	const FRAMES_MIN = 0, FRAMES_MAX = WIN_TARGET.max;
	const CLOCK_SETTING = TDCMatchDef.SETTINGS.find((s) => s.key === 'max_match_minutes');
	// A timed match's clock runs at least a minute (its 0 is "no match clock");
	// 45 until another is set, from UV's table
	const CLOCK_MIN = Math.max(1, CLOCK_SETTING.min), CLOCK_MAX = CLOCK_SETTING.max, CLOCK_START = 45;
	const NUMBERLESS = TDCFields.NUMBERLESS;   // no frames to set
	const INFINITY = TDCFields.INFINITY;
	const INF_CELL = INFINITY + '<span class="visually-hidden">no limit</span>';
	const NONE_CELL = '–<span class="visually-hidden">none</span>';   // UV's X (Claude's: the dash the row used)
	const WIN_HEAD = ['Frames', 'Min', 'Max', 'Win', 'Time'];
	const half = (n) => Math.floor(n / 2) + 1;
	// One win condition's row of the table for n frames and m minutes, as HTML
	function winCells(key, n, m) {
		if (!n && key === 'timed') return [INF_CELL, NONE_CELL, INF_CELL, INF_CELL, m + 'm'];
		if (!n && key !== 'free_play') return WIN_HEAD.map(() => NONE_CELL);
		if (key === 'race_to') return [n, n, 2 * n - 1, n, NONE_CELL];
		if (key === 'best_of' || key === 'sets') return [n, half(n), n, half(n), NONE_CELL];   // sets: of sets, not frames
		if (key === 'fixed_frames') return [n, n, n, half(n), NONE_CELL];
		if (key === 'timed') return [n, NONE_CELL, 2 * n - 1, n, m + 'm'];
		if (key === 'free_play') return WIN_HEAD.map((h, i) => i ? INF_CELL : NONE_CELL);   // no frames set, so none in its column (UV, 4 Dec: "free play should not have the infinity in the frames column")
		throw new Error('there is no reckoning for the win condition "' + key + '".');
	}
	// The table, the chosen row with a green line round it, a tap on a row
	// choosing it (onPick(key)) (UV, 4 Dec: "instead of having each win type as a
	// card, just add a green outline to the row selected on the table. Keep
	// selected row text in cream"); its name a button, for the keyboard
	// sport: whose win conditions (TDCMatchDef.winConditionsOf), the one
	// chosen always among them
	function winTable(n, m, chosen, onPick, sport) {
		const offered = Object.entries(TDCMatchDef.WIN_CONDITION).filter(([key]) => key === chosen || key in TDCMatchDef.winConditionsOf({ sport }));
		const t = document.createElement('table');
		t.className = 'mg-win-table';
		t.innerHTML = '<thead><tr><td></td>' + WIN_HEAD.map((h) => '<th scope="col">' + h + '</th>').join('') + '</tr></thead><tbody>' +
			offered.map(([key, name]) => '<tr data-win="' + key + '"' + (key === chosen ? ' class="is-on"' : '') + '><th scope="row">' +
				'<button type="button" class="mg-win-pick" data-no-dots aria-pressed="' + (key === chosen) + '">' + name + '</button></th>' +
				winCells(key, n, m).map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody>';
		t.querySelectorAll('tbody tr').forEach((tr) => tr.addEventListener('click', () => onPick(tr.dataset.win)));
		return t;
	}
	// The card's controls: the table (a tap on a row chooses it), then for timed
	// the match time, then the frames, its label the chosen one's name (a race
	// to's for timed, Claude's: a timed match is a race to it), none for free
	// play; each in the site's stepper (tdc-controls.js), the table following as
	// they move. Nothing is kept until Save, as on every card. For a
	// competition's win condition and for a round's, a night's or a match's:
	// started from rule ({ win_type, target, minutes }); read() gives the rule
	// chosen, or shows why not and gives null; set(rule) puts the controls back
	// to another (Reset to default)
	function winControls(rule) {
		let chosen = rule.win_type, n = rule.target, m = rule.minutes;
		const body = div('<div class="mg-win-tablebox"></div>' +
			'<div class="field mg-win-clock"><label for="mg-win-m">' + CLOCK_SETTING.label + '</label>' +
			'<input type="number" id="mg-win-m" min="' + CLOCK_MIN + '" max="' + CLOCK_MAX + '" step="1" inputmode="numeric"></div>' +
			'<div class="field mg-win-frames"><label for="mg-win-n"></label>' +
			'<input type="number" id="mg-win-n" min="' + FRAMES_MIN + '" max="' + FRAMES_MAX + '" step="1" inputmode="numeric"></div>');
		const q = (c) => body.querySelector(c);
		const tableBox = q('.mg-win-tablebox'), clock = q('.mg-win-clock'), frames = q('.mg-win-frames');
		const nIn = q('#mg-win-n'), mIn = q('#mg-win-m');
		nIn.value = String(n);
		mIn.value = String(m);
		const whole = (input, min, max) => { const v = Number(input.value); return Number.isInteger(v) && v >= min && v <= max ? v : null; };
		const pick = (key) => { chosen = key; TDC.status(line(), '', ''); showChoice(); };
		const showTable = () => tableBox.replaceChildren(winTable(n, m, chosen, pick, rule.sport));
		// What the card holds besides (the Timing tree) follows the choice and the clock
		const api = { body, onChange: null, now: () => ({ win_type: chosen, target: n, minutes: m }) };
		const changed = () => { if (api.onChange) api.onChange(); };
		const showChoice = () => {
			clock.hidden = chosen !== 'timed';
			frames.hidden = !!NUMBERLESS[chosen];
			q('label[for="mg-win-n"]').textContent = chosen === 'sets' ? 'Best of (sets)' : TDCMatchDef.WIN_CONDITION[chosen === 'timed' ? 'race_to' : chosen];
			showTable();
			changed();
		};
		nIn.addEventListener('input', () => { const v = whole(nIn, FRAMES_MIN, FRAMES_MAX); if (v != null) { n = v; showTable(); } });
		mIn.addEventListener('input', () => { const v = whole(mIn, CLOCK_MIN, CLOCK_MAX); if (v != null) { m = v; showTable(); changed(); } });
		showChoice();
		const read = () => {
			const changes = { win_type: chosen };
			if (!NUMBERLESS[chosen]) {
				const v = whole(nIn, FRAMES_MIN, FRAMES_MAX);
				if (v == null) {
					TDC.status(line(), q('label[for="mg-win-n"]').textContent + ' is a whole number from ' + FRAMES_MIN + ' to ' + FRAMES_MAX + '.', '');
					return null;
				}
				// Sets are the best of 1, 3 or 5 (private.tdc_check_match_rules)
				if (chosen === 'sets' && ![1, 3, 5].includes(v)) {
					TDC.status(line(), 'A match on sets is the best of 1, 3 or 5 sets.', '');
					return null;
				}
				changes.target = v;
			}
			if (chosen === 'timed') {
				const v = whole(mIn, CLOCK_MIN, CLOCK_MAX);
				if (v == null) {
					TDC.status(line(), 'The match time is a whole number of minutes from ' + CLOCK_MIN + ' to ' + CLOCK_MAX + '.', '');
					return null;
				}
				changes.minutes = v;
			}
			return changes;
		};
		const set = (r) => {
			chosen = r.win_type; n = r.target; m = r.minutes;
			nIn.value = String(n);
			mIn.value = String(m);
			TDC.status(line(), '', '');
			showChoice();
		};
		return Object.assign(api, { read, set });
	}
	// The whole card: the controls, then Draws and Timing under them (UV,
	// 5 Dec). Timing whole since 7 Dec (new-ui.md §3.8, TDCRuleTree.timing): the
	// match clock over When time runs out, then the shot clock over its
	// numbers. The clock is the card's own (a timed match's minutes, over its
	// frames, as UV laid the card out on 4 Dec), so the tree's top card shows it
	// and follows it; When time runs out opens while there is a clock, as
	// TDCMatchDef shows it
	function win(ev) {
		const c = winControls(ev);
		const R = (k) => (ev[k] !== undefined ? ev[k] : DR[k]);
		const st = { draws_allowed: !!R('draws_allowed'), tiebreak_method: R('tiebreak_method'), shot_clock_enabled: !!R('shot_clock_enabled'), on_time_expiry: R('on_time_expiry') };
		for (const k of SHOT_KEYS) st[k] = R(k);
		const timing = TDCRuleTree.timing(st, { clock: () => { const now = c.now(); return now.win_type === 'timed' ? now.minutes : 0; } });
		// A sport won on sets as well (padel): the Sets tree first, shown while
		// sets are chosen, its two kept with the rest
		const sets = TDCMatchDef.sportOf(ev).sets ? { set_games: R('set_games') ?? SET_START.set_games, deciding_set: R('deciding_set') || SET_START.deciding_set } : null;
		const setTree = sets ? TDCRuleTree.sets(sets) : null;
		c.onChange = () => { if (setTree) setTree.hidden = c.now().win_type !== 'sets'; timing.tdcPaint(); };
		c.onChange();
		c.body.append(...(setTree ? [setTree] : []), levelRules(st), timing);
		return {
			body: c.body,
			read() {
				const changes = c.read();
				if (!changes) return null;
				const wrong = shotWrong(st) || (sets && TDCRuleTree.setsWrong(sets));
				if (wrong) { TDC.status(line(), wrong, ''); return null; }
				return Object.assign(changes, st, sets || {});
			}
		};
	}

	/* ---------- The disciplines (UV, 4 Dec) ----------
	   The disciplines' cards in their row, each its rack drawn over its name
	   (parts/fields.js). Each a button: tapped, it is the one chosen, with a
	   green line round it, and one the pointer is over a grey one. Under them
	   Breaks whole (new-ui.md §3.8, TDCRuleTree.breaksWhole): Who breaks next
	   under Record who breaks, B&F needs the breaker under B&F. No dots: a tap
	   waits on nothing. */
	function discipline(ev) {
		let picked = ev.discipline;
		const st = { track_breaks: !!ev.track_breaks, break_finish: !!ev.break_finish, reverse_bf: !!ev.reverse_bf, golden_break: !!ev.golden_break,
			break_determination: ev.break_determination, break_finish_requires_breaker: !!ev.break_finish_requires_breaker };
		const row = div('');
		row.className = 'mg-disciplines';
		const mark = () => row.querySelectorAll('.mg-discipline').forEach((b) => {
			const on = b.dataset.discipline === picked;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		row.append(...Object.entries(TDCMatchDef.disciplinesOf(ev)).map(([key, name]) => {
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'mg-discipline';
			card.dataset.discipline = key;
			card.dataset.noDots = '';
			card.innerHTML = TDCFields.rackSvg(TDCFields.rackOf(key)) + '<span class="mg-discipline-name"></span>';
			card.querySelector('.mg-discipline-name').textContent = name;
			card.addEventListener('click', () => { picked = key; mark(); });
			return card;
		}));
		mark();
		// A sport scored point by point (padel): its Points tree, the rule at
		// 40–40 (UV, 18 Dec: in the settings, never asked on the spot)
		if (TDCMatchDef.sportOf(ev).points) st.deuce_rule = ev.deuce_rule || SET_START.deuce_rule;
		const body = div('');
		body.append(row, ...(TDCMatchDef.isPool(ev) ? [TDCRuleTree.breaksWhole(st)] : []),
			...(TDCMatchDef.sportOf(ev).points ? [TDCRuleTree.points(st)] : []));
		return { body, read: () => Object.assign({ discipline: picked }, st) };
	}

	/* ---------- The day and the time (UV, 4 Dec) ----------
	   The month calendar (ui-list 66, 67): a month from Monday with its name
	   between two bare arrows, the chosen day green, today underlined; under it
	   the date field and the time. A time with no day is not kept. */
	const pad2 = (n) => String(n).padStart(2, '0');
	// A day as the date field holds it (YYYY-MM-DD), and back
	const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
	const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
	const ARROW = { '-1': 'M15 5l-7 7 7 7', '1': 'M9 5l7 7-7 7' };   // credits-card.js's back, and its mirror
	const arrow = (step, label) => '<button type="button" class="cc-icon" data-step="' + step + '" aria-label="' + label + '" data-no-dots>' +
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ARROW[step] + '"/></svg></button>';
	function when(ev) {
		const body = div('<div class="mg-cal">' +
			'<div class="mg-cal-head">' + arrow(-1, 'The month before') + '<div class="cal-month-name" aria-live="polite"></div>' + arrow(1, 'The month after') + '</div>' +
			'<table class="cal"><thead><tr>' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => '<th scope="col">' + d + '</th>').join('') + '</tr></thead><tbody></tbody></table></div>' +
			'<div class="mg-when-row">' +
				'<div class="field"><label for="mg-date">Date</label><input type="date" id="mg-date"></div>' +
				'<div class="field"><label for="mg-time">Time</label><input type="time" id="mg-time"></div>' +
			'</div>');
		const monthName = body.querySelector('.cal-month-name'), days = body.querySelector('tbody');
		const date = body.querySelector('#mg-date'), time = body.querySelector('#mg-time');
		let day = ev.date || '';
		const firstOf = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
		let shown = firstOf(day ? dateOf(day) : new Date());
		date.value = day;
		time.value = ev.time || '';
		function drawMonth() {
			const y = shown.getFullYear(), m = shown.getMonth(), today = keyOf(new Date());
			monthName.textContent = shown.toLocaleDateString([], { month: 'long', year: 'numeric' });
			const rows = [];
			let tr = document.createElement('tr');
			for (let i = (shown.getDay() + 6) % 7; i > 0; i--) tr.append(document.createElement('td'));
			for (let d = 1, last = new Date(y, m + 1, 0).getDate(); d <= last; d++) {
				if (tr.cells.length === 7) { rows.push(tr); tr = document.createElement('tr'); }
				const at = new Date(y, m, d), key = keyOf(at), td = document.createElement('td');
				const b = document.createElement('button');
				b.type = 'button';
				b.className = 'cal-day' + (key === day ? ' on' : '');
				b.textContent = String(d);
				b.dataset.day = key;
				b.dataset.noDots = '';   // a tap waits on nothing (tdc-controls.js)
				b.setAttribute('aria-label', at.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
				b.setAttribute('aria-pressed', key === day ? 'true' : 'false');
				if (key === today) td.className = 'cal-today';
				td.append(b);
				tr.append(td);
			}
			while (tr.cells.length < 7) tr.append(document.createElement('td'));
			rows.push(tr);
			days.replaceChildren(...rows);
		}
		body.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
			shown = new Date(shown.getFullYear(), shown.getMonth() + Number(b.dataset.step), 1);
			drawMonth();
		}));
		days.addEventListener('click', (e) => {
			const b = e.target.closest('button.cal-day');
			if (!b) return;
			day = b.dataset.day;
			date.value = day;
			TDC.status(line(), '', '');
			drawMonth();
		});
		// The date field's day, shown on the calendar (its month brought up); emptied, nothing chosen
		date.addEventListener('input', () => {
			day = date.value || '';
			if (day) shown = firstOf(dateOf(day));
			drawMonth();
		});
		drawMonth();
		return {
			body,
			read() {
				const t = time.value || '';
				if (t && !day) {
					TDC.status(line(), 'Choose the day first.', '');
					return null;
				}
				return { date: day, time: t };
			}
		};
	}

	/* ---------- Scores and approval (new-ui.md §3.8) ----------
	   The approval tree (TDCRuleTree.approval): Referee at every match, Scores
	   entered by as the ladder, Approval as four drawn choices, the dispute
	   window as chips. */
	function approval(ev) {
		const st = { referee_required: !!ev.referee_required, score_entry_mode: ev.score_entry_mode, approval_mode: ev.approval_mode, dispute_window_hours: ev.dispute_window_hours };
		return { body: TDCRuleTree.approval(st), read: () => st };
	}

	/* ---------- A ruleset in the cards' names, and back ----------
	   The cards name four switches and the win condition's three in words of
	   their own; every other rule keeps TDCMatchDef's key (SAME). */
	// A sport's own rules (TDCMatchDef.SPORTS: padel's sets and points), kept
	// under their own keys, on a ruleset only where its sport has them
	const SET_START = TDCMatchDef.SPORTS.padel.rules;
	const ownOf = (r) => TDCMatchDef.sportOf(r).own || [];
	const SAME = ['draws_allowed', 'tiebreak_method', 'shot_clock_enabled', 'shot_clock_seconds', 'shot_clock_first_shot_seconds', 'extensions_per_player', 'extension_seconds',
		'break_determination', 'break_finish_requires_breaker', 'on_time_expiry', 'referee_required', 'score_entry_mode', 'approval_mode', 'dispute_window_hours'];
	const NAMED = { track_breaks: 'track_breaks', break_finish: 'break_finish_enabled', reverse_bf: 'reverse_break_finish_enabled', golden_break: 'golden_break_enabled' };
	function settingsOf(r) {
		return Object.assign({
			sport: r.sport || DR.sport,
			discipline: r.discipline || DR.discipline, win_type: r.win_condition_type || DR.win_condition_type,
			target: Number.isInteger(r.win_condition_target) ? r.win_condition_target : DR.win_condition_target,
			minutes: r.max_match_minutes > 0 ? r.max_match_minutes : CLOCK_START
		}, Object.fromEntries(Object.entries(NAMED).map(([k, key]) => [k, !!r[key]])),
		Object.fromEntries(SAME.map((k) => [k, r[k] !== undefined ? r[k] : DR[k]])),
		Object.fromEntries(ownOf(r).filter((k) => r[k] !== undefined).map((k) => [k, r[k]])));
	}
	// A change no rule answers to is an error, never dropped (CLAUDE.md §1)
	function rulesWith(rules, changes) {
		const out = Object.assign({}, rules);
		for (const [k, v] of Object.entries(changes)) {
			if (k === 'discipline') out.discipline = v;
			else if (k === 'win_type') out.win_condition_type = v;
			else if (k === 'target') out.win_condition_target = v;
			else if (k === 'minutes') out.max_match_minutes = v;
			else if (NAMED[k]) out[NAMED[k]] = !!v;
			else if (SAME.includes(k)) out[k] = typeof DR[k] === 'boolean' ? !!v : v;
			else if (ownOf(rules).includes(k)) out[k] = v;
			else throw new Error('TDC (Error): the card changed "' + k + '", which is not a match rule, so nothing was changed.');
		}
		// The match clock is a timed match's: a win condition changed to another
		// has none. One left as it was keeps whatever clock it had, since the
		// card shows none to change
		if (!('minutes' in changes) && 'win_type' in changes && out.win_condition_type !== 'timed' && out.win_condition_type !== rules.win_condition_type) out.max_match_minutes = 0;
		return out;
	}

	// A match's time: an instant in, shown in the viewer's own clock, an instant out
	const two = (n) => String(n).padStart(2, '0');
	function whenAt(iso, area, line) {
		const d = iso ? new Date(iso) : null, ok = d && !isNaN(d.getTime());
		const c = when({ date: ok ? d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) : '', time: ok ? two(d.getHours()) + ':' + two(d.getMinutes()) : '' });
		return { body: c.body, iso() {
			const kept = c.read();
			if (!kept) return false;
			if (!kept.date) return null;
			if (!kept.time) { TDC.status(line(), 'Choose the time too.', ''); return false; }
			const at = new Date(kept.date + 'T' + kept.time);
			if (isNaN(at.getTime())) { TDC.error(area, 'the date entered could not be read: ' + kept.date + ' ' + kept.time, null, line()); return false; }
			return at.toISOString();
		} };
	}

	return {
		FRAMES_MIN, FRAMES_MAX, CLOCK_SETTING, CLOCK_MIN, CLOCK_MAX, CLOCK_START, WIN_TARGET,
		winCells, winTable, winControls, win, discipline, when, whenAt, approval, settingsOf, rulesWith, keyOf, dateOf
	};
})();
