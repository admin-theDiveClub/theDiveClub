// New Match: the match page before the match starts (/match/?new=1;
// docs/design/new-ui.md §6, 7 Dec). It was a form page, /matches/new/, which
// forwards here.
//
// Nothing is kept in the database until Start: the two sides, the rules and
// the time are held in the browser, drawn as the match page's parts are.
//   The two places   you at home, an empty place away. A tap on a side opens
//                    its card: its players as ordered rows (the six dots, the
//                    number, the player, a cross) and, while a seat is empty,
//                    the add box (a search over tdc_search_opponents). People
//                    are kept at once, as on every card.
//   The four tiles   Win condition, Discipline, Team size (1 vs 1 or 2 vs 2)
//                    and Officials (the referee, Scores and approval), each
//                    opening the competition's own card (parts/rule-cards.js)
//                    on the rules held here; kept on Save.
//   When             the date card; blank means playing now.
//   Start            on the yellow pill at the foot of the screen.
//
// Start is what the form's Start Match was, call for call: tdc_create_match
// (or tdc_create_team_match for 2 vs 2), then the time and the referee as
// second calls (a failure leaves a match that exists and can be put right on
// its page, so it is said and not treated as a failure to create), then the
// opponents are told (notify-card), then the match opens.
//
// The defaults are the quietest the ruleset allows, so someone who changes
// nothing lands on the simple card: two names, two scores, a win a side.
//
// From the home page's New Team Match (12 Dec; parts/new-event.js) the address
// says ?new=team: 2 vs 2, the players chosen there already in their seats. With
// &demo=1 Start keeps nothing in the database: it opens the demo scorecard.
//
// Needs: tdc.js, match-settings.js, parts/common.js, parts/card.js,
// parts/fields.js, parts/rule-tree.js, parts/rule-cards.js,
// parts/new-event.js. Started by
// match.js when the address says ?new (TDCNewMatch.start).

const TDCNewMatch = (() => {
	'use strict';
	const AREA = 'New match';
	const D = TDCMatchDef;

	const el = (id) => document.getElementById(id);
	const els = {
		root: el('new-match'), places: el('nm-places'), rules: el('nm-rules'), when: el('nm-when'),
		status: el('nm-status'), foot: el('nm-foot'), msg: el('nm-msg'), start: el('nm-start')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		// Only the match page holds New Match; said when it is asked for
		return { start: () => { TDC.error(AREA, 'the page is missing expected elements: ' + missing.join(', ')); return null; } };
	}

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	// ─── What is held until Start ───
	let rules = Object.assign({}, D.DEFAULT_RULES);
	let size = 1;                          // players a side: 1 or 2 (the database takes up to four)
	const SIZES = [1, 2];
	const seats = { home: [], away: [] };  // each side's players in seat order; you first at home
	let referee = null;
	let when = { date: '', time: '' };     // in the viewer's own zone
	let me = null;
	const demo = new URLSearchParams(location.search).has('demo');

	const full = (side) => seats[side].length >= size;
	const ready = () => full('home') && full('away');
	const sideTitle = (side) => (size === 1 ? (side === 'home' ? 'You' : 'Your opponent') : (side === 'home' ? 'Your side' : 'Opponents'));
	const seated = () => new Set([...seats.home, ...seats.away].map((p) => p.id));
	const cardLine = () => TDCCard.els.status;

	// The lag winner and the rest read as two names where the rules say them
	D.setSideNames(() => ({
		home: seats.home.map((p) => p.display_name).join(' & ') || 'You',
		away: seats.away.map((p) => p.display_name).join(' & ') || 'Your opponent'
	}));

	// A person as every card draws one: picture, name, the full name grey
	function person(p) {
		const who = node('span', 'person');
		const pic = node('span', 'person-pic');
		pic.append(TDCParts.face(p.avatar_path, p.display_name));
		const names = node('span', 'person-names');
		names.append(node('span', 'person-name', p.display_name));
		if (p.full_name && p.full_name !== p.display_name) {
			const sub = node('span', 'person-sub');
			sub.append(TDC.fullName(p.full_name, p.surname));
			names.append(sub);
		}
		who.append(pic, names);
		return who;
	}

	// ─── The two places ───
	// A side: its players, each a picture and name, or an empty place (a ring
	// with a plus) for each seat still to fill. A tap opens the side's card.
	// Your own side with one seat has nothing to change, so it is not pressed.
	function drawPlaces() {
		els.places.replaceChildren(...['home', 'away'].map((side) => {
			const fixed = side === 'home' && size === 1;
			const b = node(fixed ? 'div' : 'button', 'nm-place' + (full(side) ? ' is-full' : ''));
			b.dataset.side = side;
			if (!fixed) {
				b.type = 'button';
				b.dataset.noDots = '';
				b.addEventListener('click', () => sideCard(side));
			}
			b.append(node('span', 'nm-place-head', sideTitle(side)));
			for (let i = 0; i < size; i++) {
				const p = seats[side][i];
				const seat = node('span', 'nm-seat' + (p ? '' : ' is-empty'));
				if (p) seat.append(TDCParts.face(p.avatar_path, p.display_name), node('span', 'nm-seat-name', p.display_name));
				else seat.append(node('span', 'nm-seat-plus', '+'), node('span', 'nm-seat-name', size === 1 ? 'Add who you are playing' : 'Add a player'));
				b.append(seat);
			}
			if (!fixed) b.setAttribute('aria-label', sideTitle(side) + ': ' + (seats[side].map((p) => p.display_name).join(' and ') || 'nobody yet') + (full(side) ? '' : '. Add a player'));
			return b;
		}));
	}

	// A side's card: its players as ordered rows, and the add box while a seat
	// is empty. People are kept at once; the card has no Save.
	function sideCard(side) {
		TDCCard.area = AREA;
		TDCCard.open(sideTitle(side), sidePage(side), null);
	}
	function sidePage(side) {
		const page = node('div', 'nm-side');
		const members = node('div', 'mg-team-members');
		const box = node('div', 'mg-add-box');
		const field = node('div', 'field mg-add');
		const label = node('label', null, size === 1 ? 'Add who you are playing' : 'Add a player');
		label.htmlFor = 'nm-search';
		const search = node('input');
		search.type = 'search';
		search.id = 'nm-search';
		search.autocomplete = 'off';
		search.maxLength = 100;
		search.placeholder = 'Search by name';
		field.append(label, search);
		const pick = node('div', 'player-pick'), results = node('div', 'pick-results');
		pick.append(results);
		box.append(field, pick);
		page.append(members, box);

		const redraw = () => TDC.cardResize(TDCCard.dlg, drawRows);
		const move = (from, to) => {
			const list = seats[side];
			if (to < 0 || to >= list.length || to === from) return;
			list.splice(to, 0, list.splice(from, 1)[0]);
			redraw();
			drawAll();
			const handle = members.querySelectorAll('.mg-drag')[to];
			if (handle) handle.focus();
		};
		function drawRows() {
			members.replaceChildren(...seats[side].map((p, i) => {
				const row = node('div', 'mg-official mg-member');
				// One seat has no order to change, so no handle
				if (size > 1) {
					const handle = node('button', 'mg-drag');
					handle.type = 'button';
					handle.dataset.noDots = '';
					handle.innerHTML = TDCFields.DRAG_DOTS;
					handle.setAttribute('aria-label', 'Move ' + p.display_name + ': drag, or the arrow keys');
					TDCFields.dragRows(members, move, handle, row, i);
					row.append(handle, node('span', 'mg-member-number', String(i + 1)));
				}
				row.append(person(p));
				// You are in the match you start: no cross on your own row
				if (!(me && p.id === me.id)) {
					const cross = node('button', 'mg-remove');
					cross.type = 'button';
					cross.dataset.noDots = '';
					cross.setAttribute('aria-label', 'Take ' + p.display_name + ' out');
					cross.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
					cross.addEventListener('click', () => {
						seats[side] = seats[side].filter((x) => x.id !== p.id);
						TDC.status(cardLine(), '', '');
						redraw();
						drawAll();
					});
					row.append(cross);
				}
				return row;
			}));
			box.hidden = full(side);
			if (box.hidden) { search.value = ''; results.replaceChildren(); }
		}

		// The search: two letters or more; somebody already in a seat is not
		// offered again; a tap adds them at once
		let run = 0, timer = null;
		async function find(term) {
			const mine = ++run;
			const typed = term.trim();
			if (typed.length < 2) { results.replaceChildren(); return; }
			const { data, error } = await supabaseClient.rpc('tdc_search_opponents', { p_query: typed, p_limit: 20 });
			if (mine !== run) return;   // a later keystroke has overtaken this one
			if (error) { TDC.showSupabaseError(AREA, error, cardLine()); return; }
			const taken = seated();
			const found = (data || []).filter((p) => !taken.has(p.id));
			if (!found.length) {
				results.replaceChildren(node('p', 'muted', (data || []).length
					? 'Everybody by that name is already in this match.'
					: 'Nobody by that name. They need an account to be played against here.'));
				TDC.cardResize(TDCCard.dlg, () => {});
				return;
			}
			TDC.cardResize(TDCCard.dlg, () => results.replaceChildren(...found.map((p) => {
				const b = node('button', 'pick-result');
				b.type = 'button';
				b.dataset.noDots = '';
				b.append(person(p));
				b.addEventListener('click', () => {
					if (full(side)) return;
					seats[side].push(p);
					run++;
					search.value = '';
					results.replaceChildren();
					TDC.status(cardLine(), '', '');
					drawAll();
					// The side filled: the card has done its job
					if (full(side)) { TDCCard.close(); return; }
					redraw();
					search.focus();
				});
				return b;
			})));
		}
		search.addEventListener('input', () => {
			clearTimeout(timer);
			const term = search.value;
			timer = setTimeout(() => TDC.busy(search, find(term).catch((e) => TDC.error(AREA, 'the search failed.', e, cardLine()))), 250);   // on the search typed into (UV, 9 Dec)
		});
		drawRows();
		return page;
	}

	// ─── The four tiles ───
	function drawTiles() {
		const st = TDCRuleCards.settingsOf(rules);
		const win = TDCFields.winWords(st), disc = D.DISCIPLINE[st.discipline] || 'TDC (Error)';
		TDCFields.tiles(els.rules, [
			{ key: 'win', picture: TDCFields.winPicture(st), words: win,
				said: 'Win condition: ' + win + (TDCFields.NUMBERLESS[st.win_type] || !st.target ? '' : ', ' + st.target + ' frames'), open: () => ruleCard('win') },
			{ key: 'discipline', picture: TDCFields.rack(st.discipline), words: disc, said: 'Discipline: ' + disc, open: () => ruleCard('discipline') },
			{ key: 'team', picture: TDCFields.sizePicture(size), words: size + ' vs ' + size, said: 'Team size: ' + size + ' vs ' + size, open: sizeCard },
			{ key: 'officials', picture: '<span class="mg-rule-pair">' + TDCParts.ring('user') + '</span>', words: 'Officials',
				said: 'Officials: ' + (referee ? referee.display_name + ' referees' : 'no referee'), open: officialsCard }
		]);
	}

	// A card's changes laid over the rules held here
	function keep(changes) {
		if (!changes) return false;
		try { rules = TDCRuleCards.rulesWith(rules, changes); }
		catch (e) { TDC.error(AREA, 'the rules could not be put together.', e, cardLine()); return false; }
		drawAll();
		return true;
	}
	const RULE_CARD = { win: ['Win condition', 'win'], discipline: ['Discipline', 'discipline'] };
	function ruleCard(which) {
		const [title, make] = RULE_CARD[which];
		const c = TDCRuleCards[make](TDCRuleCards.settingsOf(rules));
		TDCCard.area = AREA;
		TDCCard.open(title, c.body, () => keep(c.read()));
	}

	// Team size: 1 vs 1 or 2 vs 2, two choices with their drawings. Kept on
	// Save: a smaller size lets go of the seats past it (never you).
	function sizeCard() {
		const page = node('div', 'nm-size');
		const row = node('div', 'mg-sizes');
		let chosen = size;
		const buttons = SIZES.map((n) => {
			const b = node('button', 'mg-size');
			b.type = 'button';
			b.dataset.noDots = '';
			b.innerHTML = TDCFields.sizePicture(n);
			b.append(node('span', 'mg-size-name', n + ' vs ' + n));
			b.addEventListener('click', () => { chosen = n; paint(); });
			return b;
		});
		const paint = () => buttons.forEach((b, i) => { const on = SIZES[i] === chosen; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
		paint();
		row.append(...buttons);
		page.append(row);
		TDCCard.area = AREA;
		TDCCard.open('Team size', page, () => {
			size = chosen;
			seats.home = seats.home.slice(0, size);
			seats.away = seats.away.slice(0, size);
			drawAll();
			return true;
		});
	}

	// Officials: the referee (a person, kept at once) and Scores and approval
	// (a definition, on its own screen with its Save)
	function officialsCard() {
		TDCCard.area = AREA;
		TDCCard.open('Officials', officialsPage(), null);
	}
	function officialsPage() {
		const page = node('div', 'mv-officials');
		const def = D.SETTINGS.find((d) => d.key === 'referee');
		const field = node('div', 'field');
		const label = node('label', null, def ? def.label : 'Referee');
		label.htmlFor = 'nm-referee-search';
		field.append(label, D.playerPicker({
			id: 'nm-referee-search', chosen: referee, disabled: false, status: cardLine(),
			onPick: (p) => { referee = p; drawAll(); TDCCard.swap(officialsPage()); }
		}));
		if (def && def.hint) field.append(node('div', 'hint', def.hint));
		const st = TDCRuleCards.settingsOf(rules);
		const approval = node('button', 'mg-entry mg-entry-settings');
		approval.type = 'button';
		approval.dataset.noDots = '';
		approval.append(node('span', 'person-name', 'Scores and approval'),
			node('span', 'person-sub', (D.SCORE_ENTRY[rules.score_entry_mode] || '') + (D.APPROVAL[rules.approval_mode] ? ' · ' + D.APPROVAL[rules.approval_mode] : '')));
		approval.addEventListener('click', () => {
			const c = TDCRuleCards.approval(st);
			const tree = node('div', 'mg-approval');
			tree.append(c.body);
			tree.tdcBack = () => TDCCard.turn('Officials', officialsPage(), -1);
			tree.tdcSave = () => {
				if (!keep(c.read())) return false;
				TDCCard.turn('Officials', officialsPage(), -1);
				return false;   // the card stays, on Officials
			};
			TDCCard.turn('Scores and approval', tree, 1);
		});
		page.append(field, approval);
		return page;
	}

	// ─── When ───
	const pad2 = (n) => String(n).padStart(2, '0');
	function whenAt() {
		if (!when.date) return null;
		const at = new Date(when.date + 'T' + when.time);
		return isNaN(at.getTime()) ? null : at;
	}
	function drawWhen() {
		const at = whenAt();
		const b = node('button', 'nm-when');
		b.type = 'button';
		b.dataset.noDots = '';
		b.append(node('span', 'person-name', 'When'),
			node('span', 'person-sub', at ? at.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Playing now'));
		b.addEventListener('click', whenCard);
		els.when.replaceChildren(b);
	}
	function whenCard() {
		const c = TDCRuleCards.when({ date: when.date, time: when.time });
		TDCCard.area = AREA;
		TDCCard.open('When', c.body, () => {
			const kept = c.read();
			if (!kept) return false;
			if (kept.date && !kept.time) { TDC.status(cardLine(), 'Choose the time too.', ''); return false; }
			if (kept.date && isNaN(new Date(kept.date + 'T' + kept.time).getTime())) {
				TDC.error(AREA, 'the date entered could not be read: ' + kept.date + ' ' + kept.time, null, cardLine());
				return false;
			}
			when = { date: kept.date || '', time: kept.date ? kept.time : '' };
			drawAll();
			return true;
		});
	}

	// ─── Start, on the yellow pill ───
	function drawFoot() {
		els.start.disabled = !ready();
		const missingSeats = size - seats.away.length + (size - seats.home.length);
		TDCParts.message(els.msg, ready() ? 'Ready when you are' : (size === 1 ? 'Add who you are playing' : 'Add ' + missingSeats + ' more ' + (missingSeats === 1 ? 'player' : 'players')),
			{ hint: ready() ? (demo ? 'A demo: nothing is saved.' : 'Nothing is kept until you press Start.') : 'Tap ' + (size === 1 ? 'the empty place' : 'a side') + ' to search for a player.' });
	}

	function drawAll() {
		drawPlaces();
		drawTiles();
		drawWhen();
		drawFoot();
	}

	// The dots stay on the button through every call (UV, 29 Oct: never a
	// loading message).
	els.start.addEventListener('click', () => TDC.busy(els.start, (async () => {
		if (!ready()) {
			TDC.status(els.status, size === 1 ? 'Choose who you are playing first.' : 'Fill every seat first.', '');
			return;
		}
		els.start.disabled = true;
		TDC.status(els.status, '', '');
		if (demo) {
			const at = whenAt();
			TDCNewEvent.openDemo({ home: seats.home, away: seats.away, rules, scheduled_at: at ? at.toISOString() : null, referee });
			return;
		}

		// Doubles is its own function (20261119124608): a list of players a
		// side, in seat order, you first at home.
		const { data, error } = size > 1
			? await supabaseClient.rpc('tdc_create_team_match', {
				p_home_players: seats.home.map((p) => p.id),
				p_away_players: seats.away.map((p) => p.id),
				p_rules: rules,
				p_first_break_side: null,
				p_venue_id: null
			})
			: await supabaseClient.rpc('tdc_create_match', {
				p_opponent_player_id: seats.away[0].id,
				p_rules: rules,
				p_first_break_side: null,
				p_venue_id: null,
				p_i_am: 'home'
			});
		if (error) {
			els.start.disabled = false;
			TDC.showSupabaseError(AREA, error, els.status);
			return;
		}
		if (!data) {
			els.start.disabled = false;
			TDC.error(AREA, 'the match was not created and no reason was given.', null, els.status);
			return;
		}

		// The time and the referee go in second calls: neither is part of
		// creating a match, and both can be set afterwards on its page. A
		// failure leaves a match that exists, so it is said on the match page
		// it opens (kept for it in this tab) and not treated as a failure to
		// create.
		const notKept = [];
		const at = whenAt();
		if (at) {
			const { error: timeError } = await supabaseClient.rpc('tdc_set_match_time', { p_match_id: data, p_scheduled_at: at.toISOString() });
			if (timeError) { console.error('[' + AREA + '] the match was created but the time was not saved.', timeError); notKept.push('the time'); }
		}
		if (referee) {
			const { error: refError } = await supabaseClient.rpc('tdc_set_match_referee', { p_match_id: data, p_player_id: referee.id });
			if (refError) { console.error('[' + AREA + '] the match was created but the referee was not saved.', refError); notKept.push('the referee'); }
		}
		if (notKept.length) {
			try { sessionStorage.setItem('tdc.match.notKept', JSON.stringify({ id: data, what: notKept })); }
			catch (e) { console.error('[' + AREA + '] could not keep what was not saved for the match page to say.', e); }
		}

		// Tell the opponent they are in a match. Awaited, because the page is
		// about to leave and an unfinished request goes with it; a failure is
		// logged and ignored, as the match exists either way.
		await TDCNewEvent.tellTheOpponent(data);

		location.href = '/match/?m=' + encodeURIComponent(data);
	})(), els.status));

	// ─── Start the page ───
	// Called by match.js when the address says ?new.
	let started = false;
	function start() {
		if (started) return null;
		started = true;
		els.root.hidden = false;
		document.title = 'New Match · The Dive Club';
		return (async () => {
			const session = await TDC.requireSession(AREA);
			if (!session) return;
			me = await TDC.getMyPlayer(AREA, session.user.id, els.status);
			if (!me) return;
			seats.home = [me];
			if (new URLSearchParams(location.search).get('new') === 'team') {
				size = 2;
				const given = TDCNewEvent.handed('seats');   // none in a tab the link was opened in: the seats are empty
				if (given) for (const side of ['home', 'away']) seats[side] = seats[side].concat(given[side]).slice(0, size);
			}
			drawAll();
		})();
	}

	return { start };
})();
