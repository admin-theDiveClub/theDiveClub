// The new parts on /sandbox/ (docs/design/new-ui.md §3, chunk P1; 7 Dec): each
// part of scripts/parts/ made for the new UI across the site, in its own card
// under the create page's, with made-up data. A look only: nothing here reads
// or writes the database, and nothing is kept. What a part would tell its
// page is said on its card's own line instead, so a tap can be seen to land.
// The pages that take each part are new-ui.md §4 to §6.
//
// Needs parts/common.js, card.js, squares.js, time.js, podium.js,
// rule-tree.js, person.js, winner.js and event-card.js, and match-settings.js.
(() => {
	'use strict';
	const AREA = 'SandboxParts';
	const host = document.getElementById('mg-parts'), pageStatus = document.getElementById('mg-parts-status');
	if (!host) { TDC.error(AREA, 'the page has no place for the new parts (#mg-parts).', null, pageStatus); return; }

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// A card of the page's width, a grey line round it: its name, where the
	// design says it, then the part, then a line for what the part says
	function card(key, title, where, build) {
		const box = node('section', 'mg-part');
		box.id = 'mg-part-' + key;
		box.setAttribute('aria-label', title);
		const said = node('div', 'status');
		said.setAttribute('role', 'status');
		said.dataset.said = '';   // TDC.status writes the line's class afresh, so it is known by this
		box.append(node('p', 'mg-part-head', title), node('p', 'muted mg-part-where', where));
		host.append(box);
		const say = (words) => TDC.status(said, words || '', '');
		try { box.append(...[].concat(build(say, box)).filter(Boolean)); }
		catch (e) { TDC.error(AREA, 'the part "' + title + '" could not be drawn.', e, said); }
		box.append(said);
	}
	const sub = (words) => node('p', 'mg-part-sub', words);
	const group = (...parts) => { const g = node('div', 'mg-part-group'); g.append(...parts); return g; };

	/* ---------- Made-up people and dates ---------- */
	const A = 'Bongani', B = 'Thandi';
	const T = TDCTime;
	const today = new Date();
	const shift = (days) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days); return T.keyOf(d); };
	const weekday = (today.getDay() + 6) % 7;
	// A season of thirteen nights on today's weekday: five played, tonight, seven to come, one of them skipped
	const season = { first: shift(-35), last: shift(49), weekday, every: 1, skipped: [shift(21)] };

	/* ---------- 3.1 Squares, as a meter ---------- */
	card('meter', 'Squares, as a meter', 'new-ui.md §3.1: places, seats, form. A tap on a row is its page’s.', (say) => {
		const places = (title, groups, words, extra) => group(sub(title), TDCSquares.meter(Object.assign({ groups, words, onTap: () => say(title + ': a tap opens what is counted.') }, extra)));
		return [
			places('Places, 16', [{ state: 'in', count: 7 }, { state: 'waiting', count: 4 }, { state: 'free', count: 5 }], '7 confirmed · 4 interested · 5 free'),
			places('Places, 32', [{ state: 'in', count: 19 }, { state: 'waiting', count: 6 }, { state: 'free', count: 7 }], '19 confirmed · 6 interested · 7 free'),
			places('Places, 64', [{ state: 'in', count: 41 }, { state: 'waiting', count: 12 }, { state: 'free', count: 11 }], '41 confirmed · 12 interested · 11 free'),
			places('Places, 96: past 64, a bar', [{ state: 'in', count: 61 }, { state: 'waiting', count: 14 }, { state: 'free', count: 21 }], '61 confirmed · 14 interested · 21 free'),
			places('No limit', [{ state: 'in', count: 9 }, { state: 'waiting', count: 2 }, { state: 'open', count: 1 }], '9 confirmed · 2 interested · no limit'),
			places('A team’s seats: five players, two reserves', [{ state: 'in', count: 4 }, { state: 'free', count: 1 }, { state: 'waiting', count: 1 }, { state: 'out', count: 1 }], '4 of 5 seats · 1 reserve'),
			group(sub('Form: the last ten frames'), TDCSquares.meter({ squares: ['in', 'in', 'off', 'in', 'off', 'off', 'in', 'in', 'in', 'off'], words: 'Won 6 of the last 10', said: 'Form: won 6 of the last 10 frames' })),
			group(sub('A match being played'), TDCSquares.meter({ groups: [{ state: 'live', count: 3 }, { state: 'free', count: 2 }], words: '3 of 5, live' }))
		];
	});

	/* ---------- 3.2 Squares, as a picker ---------- */
	card('picker', 'Squares, as a picker', 'new-ui.md §3.2: drag across, tap a square, tap the last filled one to step back. The number shows over the finger; the box beside the row follows.', (say) => {
		const RULES = [
			['race_to', 5, 'Race to 5'], ['best_of', 5, 'Best of 5'], ['fixed_frames', 6, 'Fixed 6'], ['timed', 4, 'Timed, to 4'], ['free_play', 0, 'Free play']
		];
		const chips = node('div', 'mg-chips mg-part-rules');
		chips.setAttribute('role', 'group');
		chips.setAttribute('aria-label', 'Win condition');
		const holder = node('div', 'mg-part-scores');
		const publish = node('button', 'btn btn-secondary btn-sm mg-part-publish', 'Publish');
		publish.type = 'button';
		publish.dataset.noDots = '';
		let scores = null, published = false, award = null;
		function show(i) {
			const [win_type, target, words] = RULES[i];
			published = false;
			award = null;
			publish.textContent = 'Publish';
			scores = TDCSquares.scores({
				rule: { win_type, target }, sides: [{ name: A, value: i === 2 ? 2 : 1 }, { name: B, value: 0 }], published, award, say,
				ids: ['mg-pick-score-a', 'mg-pick-score-b'],
				// A change to a published score makes it a draft again, as on a match's card
				onChange: (values) => { if (published) { published = false; publish.textContent = 'Publish'; scores.set({ published }); } say(words + ': ' + A + ' ' + values[0] + ', ' + B + ' ' + values[1]); },
				onAward: (side) => { award = side; scores.set({ award }); say(side == null ? 'The walkover undone.' : 'Walkover to ' + [A, B][side] + ': W/O to them, 0 to the other.'); }
			});
			holder.replaceChildren(scores.el);
			chips.querySelectorAll('button').forEach((b, k) => { b.classList.toggle('is-on', k === i); b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
			say('');
		}
		chips.append(...RULES.map(([type, , words], i) => {
			const b = node('button', 'mg-chip', words);
			b.type = 'button';
			b.dataset.rule = type;
			b.dataset.noDots = '';
			b.addEventListener('click', () => show(i));
			return b;
		}));
		publish.addEventListener('click', () => {
			published = !published;
			publish.textContent = published ? 'Back to a draft' : 'Publish';
			scores.set({ published });
			say(published ? 'Published: the winner green, the loser grey.' : 'A draft again: yellow.');
		});
		show(0);
		const plain = (id, label, min, max, value) => {
			const p = TDCSquares.picker({ label, min, max, value, id, say, onChange: (v) => say(label + ': ' + v) });
			return group(sub(label + ' (' + min + ' to ' + max + ')'), p.el);
		};
		const noBox = TDCSquares.picker({ label: 'Players a side', min: 1, max: 5, value: 2, box: false, say, onChange: (v) => say('Players a side: ' + v) });
		return [
			group(sub('Scores, bounded by the win condition'), chips, holder, publish),
			plain('mg-pick-meets', 'Each pair meets', 1, 4, 2),
			plain('mg-pick-nightly', 'Matches a night', 1, 3, 1),
			plain('mg-pick-reserves', 'Reserves', 0, 10, 2),
			group(sub('With no box (not set by a director): the row takes the arrow keys'), noBox.el)
		];
	});

	/* ---------- 3.6 The range calendar, and 3.3 the night strip that follows it ---------- */
	let strip = null;
	const nightsFor = (value) => T.nightsOf(value).map((n, i) => ({ key: n.day, date: n.day, skipped: n.skipped, label: 'Night ' + (i + 1) }));
	card('calendar', 'Range calendar', 'new-ui.md §3.6: a first and a last night on the month calendar, a dot on each night; a tap on a dot skips it. The night strip below follows.', (say) => {
		const cal = T.rangeCalendar(Object.assign({}, season, {
			onChange: (value) => {
				if (strip) strip.set(nightsFor(value));
				say(!value.first || !value.last ? '' : T.dayWords(value.first) + ' to ' + T.dayWords(value.last) + ': ' + value.nights.length + (value.nights.length === 1 ? ' night' : ' nights') +
					(value.skipped.length ? ', ' + value.skipped.length + ' skipped' : ''));
			}
		}));
		cal.show(shift(0));
		return cal.el;
	});

	card('nights', 'Night strip', 'new-ui.md §3.3: a season’s nights in date order. A tap chooses the night; a second tap on it opens its card; a match dragged onto a square moves to that night.', (say) => {
		strip = T.nightStrip({
			nights: nightsFor(season), chosen: shift(0),
			onChoose: (key) => say('The draw below shows ' + T.dayWords(key) + '.'),
			onOpen: (key) => say('The night’s card opens for ' + T.dayWords(key) + ' (whoever runs it).')
		});
		// A made-up match to drag onto a night: the page's own drag, the strip
		// saying which square is under the finger
		const match = node('button', 'mg-chip mg-part-drag', 'Thabo v Lerato');
		match.type = 'button';
		match.dataset.noDots = '';
		match.dataset.pull = 'off';
		match.setAttribute('aria-label', 'Thabo v Lerato: drag onto a night');
		match.addEventListener('pointerdown', (e) => {
			if (e.button > 0) return;
			e.preventDefault();
			match.classList.add('is-dragging');
			const x0 = e.clientX, y0 = e.clientY;
			const move = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				match.style.translate = (ev.clientX - x0) + 'px ' + (ev.clientY - y0) + 'px';
				strip.mark(strip.nightAt(ev.clientX, ev.clientY));
			};
			const end = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', end);
				window.removeEventListener('pointercancel', end);
				const night = ev.type === 'pointerup' ? strip.nightAt(ev.clientX, ev.clientY) : null;
				strip.mark(null);
				match.classList.remove('is-dragging');
				match.style.translate = '';
				if (night) say('Thabo v Lerato moved to ' + T.dayWords(night) + '.');
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', end);
			window.addEventListener('pointercancel', end);
		});
		return [strip.el, group(sub('A match to drag onto a night'), match)];
	});

	/* ---------- 3.4 Tap the winner (P9, 8 Dec) ---------- */
	// Its look is not settled (UV, 6 Dec: "needs some work"), so each choice is
	// a switch here: what is tapped, where the special wins are, how it is
	// cleared. The live pages draw TDCWinner.LOOK, marked "live" on its chips
	card('winner', 'Tap the winner', 'new-ui.md §3.4: a frame decided by a tap on who won it, as the yellow pill asks for the lag. The three rows of chips are its look, to try; the ones marked live are what the scorecard and a frame’s card draw today.', (say) => {
		const W = TDCWinner;
		const CHOICES = [
			['tap', 'What is tapped', { ring: 'The picture', name: 'The name', half: 'Their half' }, W.TAPS],
			['special', 'Special wins', { chips: 'Chips under the frame', hold: 'Hold the winner' }, W.SPECIALS],
			['clear', 'Clearing', { again: 'Tap the winner again', slide: 'Slide to undo' }, W.CLEARS]
		];
		const SPECIAL = { break_and_finish: ['B&F', 'break and finish'], golden_break: ['GB', 'golden break'], reverse_break_and_finish: ['rB&F', 'reverse break and finish'] };
		const look = Object.assign({}, W.LOOK);
		const frame = { value: null, special: null, lag: null }, lag = { value: null };
		const holder = node('div', 'mg-part-tw');
		const names = { home: A, away: B };
		const sidesOf = () => [{ key: 'home', name: A, pic: TDCParts.face(null, A), sub: 'H1' }, { key: 'away', name: B, pic: TDCParts.face(null, B), sub: 'A1', badge: 'Reserve' }];
		// The special wins a side may claim: the breaker's own, or the other player's off the break; none until the lag is in
		const fits = (key) => (!frame.lag ? [] : (key === frame.lag ? ['break_and_finish', 'golden_break'] : ['reverse_break_and_finish']).map((k) => ({ key: k, words: SPECIAL[k][0], said: SPECIAL[k][1] })));
		const words = Object.fromEntries(Object.entries(SPECIAL).map(([k, v]) => [k, v[0]]));
		function draw() {
			const refuse = (why) => say(why === 'slide' ? 'Tapping the winner again does nothing with this look: slide to undo.' : 'The lag can be changed to the other player, not cleared.');
			const one = W.frame({
				look, noDots: true, label: 'Frame 3', sides: sidesOf(), value: frame.value, special: frame.special, specials: fits, words,
				slideLabel: 'Slide to clear frame 3',
				lag: { key: 'sandbox-frame', value: frame.lag, asked: frame.value != null, said: (name) => name + ' broke', onChange: (key) => {
					frame.lag = key;
					// A special win that no longer fits who broke is a plain win, as on the scorecard
					if (frame.special && !fits(frame.value).some((o) => o.key === frame.special)) frame.special = null;
					say(key ? names[key] + ' broke.' : 'Nobody down as breaking.');
					draw();
				} },
				onChange: (value, special) => {
					frame.value = value;
					frame.special = special;
					say(value == null ? 'Frame 3: no winner.' : names[value] + ' won frame 3' + (special ? ', a ' + SPECIAL[special][1] + '.' : '.'));
					draw();
				},
				onRefuse: refuse
			});
			one.el.id = 'mg-tw-frame';
			const two = W.frame({
				look, noDots: true, tone: 'lag', clear: false, label: 'Lag', sides: [{ key: 'home', name: A, pic: TDCParts.face(null, A) }, { key: 'away', name: B, pic: TDCParts.face(null, B) }], value: lag.value,
				onChange: (value) => { lag.value = value; say(names[value] + ' won the lag.'); }, onRefuse: refuse
			});
			two.el.id = 'mg-tw-lag';
			const three = W.frame({ look, disabled: true, label: 'Frame 2', sides: sidesOf(), value: 'away', special: 'reverse_break_and_finish', words, lag: { key: 'sandbox-read', value: 'home' } });
			three.el.id = 'mg-tw-read';
			holder.replaceChildren(
				group(sub('A frame: the switch for who broke, a tap for who won, then the special wins that fit'), one.el),
				group(sub('A lag asked on its own: changed to the other player, never cleared'), two.el),
				group(sub('For someone who may not change it'), three.el)
			);
		}
		const switches = CHOICES.map(([key, title, said, all]) => {
			const row = node('div', 'mg-chips mg-part-looks');
			row.setAttribute('role', 'group');
			row.setAttribute('aria-label', title);
			row.append(...all.map((v) => {
				const b = node('button', 'mg-chip' + (look[key] === v ? ' is-on' : ''), said[v] + (W.LOOK[key] === v ? ' · live' : ''));
				b.type = 'button';
				b.dataset.noDots = '';
				b.dataset.look = key + ':' + v;
				b.setAttribute('aria-pressed', look[key] === v ? 'true' : 'false');
				b.addEventListener('click', () => {
					look[key] = v;
					row.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
					say(title + ': ' + said[v].toLowerCase() + '.');
					draw();
				});
				return b;
			}));
			return group(sub(title), row);
		});
		draw();
		return [...switches, holder];
	});

	/* ---------- 3.5 The hour bar and the week strip ---------- */
	card('hours', 'Hour bar and week strip', 'new-ui.md §3.5: a day’s hours on one bar from noon to noon; a week of them at a glance. A tap on a day opens its bar in a card.', (say) => {
		const open = (from, to) => ({ closed: false, stretches: [[from, to]] });
		const week = [{ closed: true, stretches: [] }, open('14:00', '00:00'), open('14:00', '00:00'), open('14:00', '00:00'), open('12:00', '02:00'), open('12:00', '02:00'),
			{ closed: false, stretches: [['12:00', '15:00'], ['18:00', '23:00']] }];
		const words = (v) => (v.closed ? 'closed' : v.stretches.map(([a, b]) => a + ' to ' + b).join(' and '));
		const strip7 = T.weekStrip({
			days: week,
			onDay: (i) => {
				let now = week[i];
				const bar = T.hourBar(Object.assign({}, week[i], { onChange: (v) => { now = v; } }));
				TDCCard.open(T.DAY_NAMES[i], bar.el, () => {
					week[i] = now;
					strip7.set(week);
					say(T.DAY_NAMES[i] + ': ' + words(now) + '.');
				});
			}
		});
		const bar = T.hourBar({ closed: false, stretches: [['14:00', '23:00']], onChange: (v) => say('A day: ' + words(v) + '.') });
		return [group(sub('The week'), strip7.el), group(sub('A day, set here on the page'), bar.el)];
	});

	/* ---------- 3.7 The podium ---------- */
	card('podium', 'Podium', 'new-ui.md §3.7: points for finishing places, for a league whose nights are tournaments.', (say) => {
		const podium = TDCPodium.build({ points: { 1: 10, 2: 7, 3: 5, 4: 3, rest: 1 }, onChange: (p) => say('1st ' + p[1] + ' · 2nd ' + p[2] + ' · 3rd ' + p[3] + ' · 4th ' + p[4] + ' · the rest ' + p.rest) });
		return podium.el;
	});

	/* ---------- 3.8 The rule tree's four more trees ---------- */
	const DR = TDCMatchDef.DEFAULT_RULES;
	const R = TDCRuleTree;
	card('tree-breaks', 'Rule tree: Breaks', 'new-ui.md §3.8, the Discipline card: Who breaks next under Record who breaks; B&F needs the breaker under B&F.', (say) => {
		const st = { track_breaks: true, break_determination: 'winner_breaks', break_finish: true, reverse_bf: true, golden_break: false, break_finish_requires_breaker: true };
		const tree = R.breaksWhole(st);
		tree.addEventListener('click', () => say('Who breaks next: ' + TDCMatchDef.BREAK_DETERMINATION[st.break_determination] + (st.track_breaks ? '' : ' (not recorded)') + '.'));
		return tree;
	});
	card('tree-timing', 'Rule tree: Timing', 'new-ui.md §3.8, the Win condition card: When time runs out under the match clock; the shot clock as built.', (say) => {
		const st = { max_match_minutes: 45, on_time_expiry: DR.on_time_expiry, shot_clock_enabled: false };
		for (const k of R.SHOT_KEYS) st[k] = DR[k];
		const tree = R.timing(st);
		const tell = () => { const no = R.timingWrong(Object.assign({}, st)); say(no || (Number(st.max_match_minutes) > 0 ? 'When time runs out: ' + TDCMatchDef.TIME_EXPIRY[st.on_time_expiry] + '.' : 'No match clock.')); };
		tree.addEventListener('click', tell);
		tree.addEventListener('input', tell);
		return tree;
	});
	card('tree-approval', 'Rule tree: Approval', 'new-ui.md §3.8, the Co-ordinators card, on a screen of its own: who enters scores, as a ladder; how a result is approved; the dispute window.', (say) => {
		const st = { referee_required: false, score_entry_mode: 'scorer', approval_mode: 'dispute_window', dispute_window_hours: 48 };
		const tree = R.approval(st);
		tree.addEventListener('click', () => say('Scores entered by: ' + TDCMatchDef.SCORE_ENTRY[st.score_entry_mode] + '. ' + TDCMatchDef.APPROVAL[st.approval_mode] +
			(st.approval_mode === 'dispute_window' || st.approval_mode === 'both' ? ' (' + st.dispute_window_hours + ' hours).' : '.')));
		return tree;
	});
	card('tree-lineups', 'Rule tree: Lineups', 'new-ui.md §3.8, the Team size card (X vs X): the lineup cutoff, frames in strict order, and Who meets whom on a screen of its own.', (say) => {
		const st = { team_size: 5, lineup_cutoff_hours: 1, strict_frame_order: false, rotation: null };
		const tree = R.lineups(st, {
			onRotation: () => TDCCard.open('Who meets whom', R.rotation(st, { onChange: () => { tree.tdcPaint(); say(Array.isArray(st.rotation) ? 'Who meets whom: your own table.' : 'Who meets whom: the standard rotation.'); } }), null)
		});
		tree.addEventListener('click', () => say('Lineup cutoff: ' + (st.lineup_cutoff_hours ? st.lineup_cutoff_hours + (st.lineup_cutoff_hours === 1 ? ' hour' : ' hours') : 'none') + '. Frames in strict order: ' + (st.strict_frame_order ? 'on' : 'off') + '.'));
		return tree;
	});

	/* ---------- 3.9 The person screen's sections by role ---------- */
	card('person', 'Person screen, sections by role', 'new-ui.md §3.9: a section for each role looking at the person. Here all three, in a league; a section shows only to whoever holds its role.', (say) => {
		const head = TDCPerson.head({ display_name: A, full_name: 'Bongani Dlamini', avatar_path: null, rating: 6.4, walk_in: false });
		const sections = TDCPerson.sections({
			director: { paid: true, moves: [{ key: 'interested', words: 'Move to Interested' }, { key: 'withdraw', words: 'Withdraw' }], league: { away_until: null, suspended: false, team: 'Cheeky Tigers' } },
			captain: { team: 'Cheeky Tigers', seat: 3, seats: 5, reserves: 2, filled: 6, captain: false },
			staff: { verified: false, credits: 120, orders: 3, linked: true }
		}, (role, action, value) => say(role[0].toUpperCase() + role.slice(1) + ': ' + action + (value === undefined ? '' : ' ' + (value ? 'on' : 'off')) + '. Its control comes with its page.'));
		for (const s of sections) s.querySelectorAll('button.btn').forEach((b) => { b.dataset.noDots = ''; });
		return [head, ...sections];
	});

	/* ---------- 3.10 The message pill ---------- */
	card('message', 'Message pill', 'new-ui.md §3.10: what a page has to tell whoever is looking, as on the match page. One line, a smaller line, buttons; nothing to say fades it out.', (say) => {
		const pill = node('div', 'mg-part-pill');
		const row = node('div', 'mg-part-row');
		const button = (words, fn) => { const b = node('button', 'btn btn-secondary btn-sm', words); b.type = 'button'; b.dataset.noDots = ''; b.addEventListener('click', fn); return b; };
		const answer = (words) => { const b = node('button', 'btn btn-secondary btn-sm', words); b.type = 'button'; b.dataset.noDots = ''; b.addEventListener('click', () => { say('“' + words + '” tapped.'); TDCParts.message(pill, null); }); return b; };
		row.append(
			button('One line', () => TDCParts.message(pill, 'Who won the lag?')),
			button('A smaller line', () => TDCParts.message(pill, 'League records found', { hint: 'Three seasons from before you had an account.' })),
			button('Buttons', () => TDCParts.message(pill, 'Is this you?', { hint: 'A walk-in called Bongani played here in March.', buttons: [answer('Yes'), answer('Not me')] })),
			button('Nothing to say', () => TDCParts.message(pill, null))
		);
		TDCParts.message(pill, 'Who won the lag?');
		return [group(pill), row];
	});

	/* ---------- A match as a row (P8, 8 Dec) ---------- */
	card('match-row', 'Match row', 'new-ui.md §6, My Matches: a match as a row in its state’s colour, the score at its end. Also the home page’s live match and a league night’s matches on the my-match page.', () => {
		const rows = node('div', 'mg-match-rows');
		const row = (state, said, name, lines, score) => TDCParts.matchRow({ state, said, name, lines, score, pic: TDCParts.face(null, name.replace(/^vs /, '')) });
		rows.append(
			row('asked', 'Waiting on you', 'vs ' + B, ['Tuesday League · Night 6', 'Confirm the score'], { mine: 7, theirs: 5 }),
			row('in_progress', 'Being played', 'vs Sipho', ['The Dive Club Open · Round 2', 'Table 3'], { mine: 2, theirs: 2 }),
			row('scheduled', 'Not started', 'vs Lerato', ['Tuesday League · Night 7', 'Tue 15 Dec, 19:00'], null),
			row('complete', 'Finished', 'vs Kagiso', ['The Dive Club Open · Round 1'], { mine: 5, theirs: 3 }),
			row('complete', 'Finished', 'vs Naledi', ['Tuesday League · Night 5'], { mine: 4, theirs: 7 }),
			row('disputed', 'Disputed', 'vs Musa', ['Tuesday League · Night 4', 'The scores do not agree'], { mine: 6, theirs: 6, mark: false }),
			row('abandoned', 'Abandoned', 'vs Zanele', ['Friendly'], { mine: 1, theirs: 0, mark: false })
		);
		return [group(rows)];
	});

	/* ---------- The event card (UV, 18 Dec; ui-list 405) ---------- */
	// Made-up events, their pictures drawn here so nothing is fetched. What
	// letting go of a hold does is a look to choose, so it is a switch here
	card('event-card', 'Event card', 'ui-list 405: a championship, a league or a tournament. Hold anywhere on a card: the line slides up and the details fill it (which details, decided later). A tap opens the event’s pop-up (what it holds, decided later).', (say) => {
		const picture = (light, dark, body) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
			'<defs><radialGradient id="g" cx="50%" cy="42%" r="72%"><stop offset="0" stop-color="' + light + '"/><stop offset="1" stop-color="' + dark + '"/></radialGradient></defs>' +
			'<rect width="400" height="400" fill="url(#g)"/>' + body + '</svg>');
		const ball = (x, y, fill, r = 17) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/><circle cx="' + (x - r / 3) + '" cy="' + (y - r / 3) + '" r="' + (r / 4) + '" fill="#fff" opacity=".55"/>';
		// A rack of balls pointing up, its apex at (x, y)
		const rack = (x, y, colours, r = 17) => {
			let out = '', n = 0;
			for (let row = 0; n < colours.length; row++) for (let i = 0; i <= row && n < colours.length; i++, n++) out += ball(x + (i - row / 2) * 2 * r, y + row * r * 1.75, colours[n], r);
			return out;
		};
		const rails = (wood) => '<rect x="10" y="10" width="380" height="380" fill="none" stroke="' + wood + '" stroke-width="22"/>' +
			[[22, 22], [378, 22], [22, 378], [378, 378], [22, 200], [378, 200]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="16" fill="#111"/>').join('');
		const POOL = ['#f5c400', '#1d4fd6', '#d62828', '#6a2c91', '#f07c00', '#0f7a3a', '#7a1f1f', '#111', '#f5c400', '#1d4fd6'];
		const pics = {
			pool: picture('#1f8f4e', '#0b4a27', rails('#5a3a1e') + rack(200, 120, POOL) + ball(200, 310, '#f4f1e8')),
			blue: picture('#2f6fd0', '#123874', rails('#2b2b2b') + rack(200, 150, POOL.slice(0, 6), 20) + ball(140, 300, '#f4f1e8', 20)),
			snooker: picture('#1c7a3c', '#0a3d1d', rails('#4a2a12') + rack(200, 110, Array(10).fill('#c1121f'), 14) + ball(200, 300, '#111', 14) + ball(120, 320, '#f5c400', 14) + ball(280, 320, '#0f7a3a', 14) + ball(200, 350, '#f4f1e8', 14)),
			padel: picture('#2a6ad8', '#163d86', '<g fill="none" stroke="#fff" stroke-width="5"><rect x="70" y="30" width="260" height="340"/><path d="M70 120H330M70 280H330M200 120V280"/></g><path d="M60 200H340" stroke="#222" stroke-width="9"/>' + ball(260, 150, '#d8f000', 11)),
			racing: picture('#4a4d52', '#1e2023', '<path d="M-20 330C120 330 120 90 260 90S420 210 420 210" fill="none" stroke="#2a2c30" stroke-width="90"/><path d="M-20 330C120 330 120 90 260 90S420 210 420 210" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="22 18"/>' +
				Array.from({ length: 16 }, (_, i) => '<rect x="' + (300 + (i % 4) * 20) + '" y="' + (20 + Math.floor(i / 4) * 20) + '" width="20" height="20" fill="' + ((i + Math.floor(i / 4)) % 2 ? '#111' : '#fff') + '"/>').join(''))
		};
		const places = (confirmed, interested, max) => TDCSquares.meter({
			groups: [{ state: 'in', count: confirmed }, { state: 'waiting', count: Math.min(interested, max - confirmed) }, { state: 'free', count: Math.max(0, max - confirmed - interested) }],
			words: confirmed + '/' + max + ' confirmed'
		});
		const EVENTS = [
			{ kind: 'tournament', name: 'The Dive Club Open', status: 'open', said: 'Taking entries', picture: pics.pool, details: ['Sat 9 Jan · 10:00', 'The Dive Club', '8-Ball · Singles · Double elimination', places(11, 3, 16)] },
			{ kind: 'league', name: 'Tuesday League', status: 'in_progress', said: 'Running', picture: pics.blue, details: ['Summer 2027', '5 Jan – 30 Mar', 'The Dive Club', '8-Ball · Teams of 5 · League', places(6, 1, 8)] },
			{ kind: 'championship', name: 'Gantry Sim Racing Championship', status: 'complete', said: 'Finished', picture: pics.racing, details: ['Season 1', '12 Jan – 6 Apr', 'The Dive Club', 'Racing · Race, points by place', places(9, 2, 12)] },
			{ kind: 'tournament', name: 'Red Ball Classic', status: 'draft', said: 'Not open yet', picture: pics.snooker, details: ['Sun 17 Jan · 12:00', 'The Dive Club', 'Snooker · Singles · Single elimination', places(5, 2, 8)] },
			{ kind: 'league', name: 'Padel Americano Ladder', status: 'open', said: 'Taking entries', picture: pics.padel, details: ['Autumn 2027', 'From 4 Feb', 'The Dive Club', 'Padel · Pairs · Americano', places(14, 0, 16)] },
			{ kind: 'tournament', name: 'Social Shootout', status: 'cancelled', said: 'Cancelled', picture: '/resources/branding/social-share.jpg', details: ['Fri 15 Jan · 19:00', 'The Dive Club', '9-Ball · Singles · Single elimination', places(3, 4, 16)] },
			{ kind: 'league', name: 'A league with no picture yet', status: 'complete', said: 'Finished', picture: null, details: ['Winter 2027', 'Taking names', 'The Dive Club', '8-Ball · Singles · League', places(2, 5, 12)] }
		];
		const look = { release: 'drop' };
		const RELEASE = [{ key: 'drop', name: 'Drops when you let go', icon: 'undo' }, { key: 'stay', name: 'Stays up until tapped', icon: 'tick' }];
		const release = TDCParts.stops({ stops: RELEASE, value: look.release, label: 'When you let go of a hold', onChange: (key) => { look.release = key; say('When you let go: ' + RELEASE.find((r) => r.key === key).name.toLowerCase() + '.'); } });
		// The event's pop-up: what it holds is decided later, so its name and a line saying so
		const popUp = (e) => {
			const body = node('div');
			body.append(node('p', 'muted', 'The ' + TDCEventCard.TYPES[e.kind].name.toLowerCase() + '’s pop-up. What it holds is decided later.'));
			TDCCard.open(e.name, body, null);
			say('Tapped: ' + e.name + '. Its pop-up opened.');
		};
		const grid = node('div', 'ev-grid');
		grid.append(...EVENTS.map((e) => TDCEventCard.make(e, { onTap: popUp, look })));
		return [group(sub('When you let go of a hold'), release.el), group(grid)];
	});

	/* ---------- The rest of the sandbox (P8, 8 Dec; new-ui.md §10) ---------- */
	const more = document.getElementById('mg-more');
	if (more) {
		more.append(
			TDCParts.smallBanner({ href: '/sandbox/kept/', state: 'complete', said: 'Kept', name: 'Kept parts', lines: ['32 sets the new design keeps as they are'] }),
			TDCParts.smallBanner({ href: '/sandbox/outstanding/', state: 'scheduled', said: 'To do', name: 'Outstanding', lines: ['13 sets still to be designed or built'] })
		);
	}
})();
