// Starting something new from a pop-up card (UV, 12 Dec; ui-list 353), for any
// page: the home page's four cards under New. TDCNewEvent.open(kind):
//
//   singles      New 1 : 1 Match: a player, by search. Create starts the match
//                (tdc_create_match, the quietest rules, as New Match with
//                nothing changed), tells them and opens the scorecard.
//   teams        New Team Match: at least one player, on your side or the
//                other. A team match with empty seats cannot be kept yet, so
//                Create opens New Match at 2 vs 2 with them in it (UV, 12 Dec).
//   tournaments  New Tournament, and leagues, New League: the name alone.
//                Create makes it as its own page's first Save would
//                (competition.js, createWith and createLeague: keep these in
//                step) and opens it.
//
// Each has Demo just before Create (UV, 12 Dec). A match's demo is a scorecard
// that keeps nothing: its sides are held in this tab and /match/?demo=1 plays
// them with no match in the database behind it (match.js). A tournament's and a
// league's are not wired yet (UV: "Add the toggles now. We will wire them
// later"): Create says so and makes nothing.
//
// What one page hands the next is kept for this tab (hand, handed):
//   demo  { home, away: [player…], rules, scheduled_at, referee }   /match/?demo=1
//   seats { home, away: [player…] }   /match/?new=team (and &demo=1): New Match
//
// Needs: tdc.js, match-settings.js, parts/common.js, parts/card.js; parts.css,
// and league.css for a person's row.
const TDCNewEvent = (() => {
	'use strict';
	const AREA = 'New event';
	const TEAM = 2;   // a side, on New Match
	const line = () => TDCCard.els.status;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

	// ─── From one page to the next, in this tab ───
	const KEY = { demo: 'tdc.match.demo', seats: 'tdc.match.seats' };
	const hand = (what, value) => sessionStorage.setItem(KEY[what], JSON.stringify(value));
	const handed = (what) => JSON.parse(sessionStorage.getItem(KEY[what]) || 'null');
	function openDemo(match) {
		hand('demo', match);
		location.href = '/match/?demo=1';
	}

	// The page sends only which match and what happened. Who to tell and what to
	// say are decided by the function from the match itself, so this cannot be
	// used to push arbitrary text at anybody. A failure is logged and ignored, as
	// the match exists either way.
	async function tellTheOpponent(matchId) {
		try {
			const { data, error } = await supabaseClient.functions.invoke('notify-card', {
				body: { match_id: matchId, kind: 'opponent_added' }
			});
			if (error) {
				console.error('[' + AREA + '] could not tell the opponent about the match.', error);
				return;
			}
			if (data && data.sent === 0) console.log('[' + AREA + '] opponent not notified: ' + (data.note || 'no devices'));
		} catch (err) {
			console.error('[' + AREA + '] could not tell the opponent about the match.', err);
		}
	}

	// ─── The parts ───
	// Demo, and what reads it
	function demoSwitch() {
		const field = node('div', 'field field-beside ne-demo'), label = node('label', null, 'Demo'), box = node('input');
		box.type = 'checkbox';
		box.id = 'ne-demo';
		label.htmlFor = box.id;
		field.append(label, box, node('div', 'hint', 'Try it out: nothing is saved.'));
		return { el: field, get on() { return box.checked; } };
	}
	// A search for somebody with an account, as New Match's
	const search = (label, taken, onPick) => TDCParts.addBox({
		id: 'ne-search', label, placeholder: 'Search by name',
		none: 'Nobody by that name. They need an account to be played against here.',
		find: async (term) => (await TDCCard.call('tdc_search_opponents', { p_query: term, p_limit: 20 })).filter((p) => !taken().has(p.id))
			.map((p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name, sub: under(p), value: p })),
		onPick, onError: (e) => TDC.showSupabaseError(AREA, e, line())
	});
	const under = (p) => (p.full_name && p.full_name !== p.display_name ? TDC.fullName(p.full_name, p.surname) : null);
	// Somebody chosen: their row and the cross that takes them out
	function row(p, out) {
		const r = node('div', 'mg-official');
		r.append(TDCParts.person(TDCParts.face(p.avatar_path, p.display_name), p.display_name, under(p)), TDCParts.cross('Take ' + p.display_name + ' out', out));
		return r;
	}
	const me = async () => {
		const session = await TDC.requireSession(AREA);
		return session ? TDC.getMyPlayer(AREA, session.user.id, line()) : null;
	};

	// ─── The four ───
	function singles() {
		const page = node('div', 'ne-page'), chosen = node('div'), demo = demoSwitch();
		let opponent = null;
		const set = (p) => TDC.cardResize(TDCCard.dlg, () => {
			opponent = p;
			TDC.status(line(), '', '');
			chosen.replaceChildren(...(p ? [row(p, () => { set(null); find.input.focus(); })] : []));
			find.el.hidden = !!p;
			find.reset();
		});
		const find = search('Player', () => new Set(), set);
		page.append(chosen, find.el, demo.el);
		page.tdcSave = async () => {
			if (!opponent) { TDC.status(line(), 'Add who you are playing first.', ''); return false; }
			const rules = Object.assign({}, TDCMatchDef.DEFAULT_RULES);
			if (demo.on) {
				const mine = await me();
				if (!mine) return false;
				openDemo({ home: [mine], away: [opponent], rules });
				return true;
			}
			const id = await TDCCard.call('tdc_create_match', { p_opponent_player_id: opponent.id, p_rules: rules, p_first_break_side: null, p_venue_id: null, p_i_am: 'home' });
			if (!id) throw new Error('the match was not created and no reason was given.');
			await tellTheOpponent(id);   // awaited: the page is about to leave
			location.href = '/match/?m=' + encodeURIComponent(id);
			return true;
		};
		return page;
	}

	const SIDES = { away: 'Opponents', home: 'Your side' }, ROOM = { away: TEAM, home: TEAM - 1 };   // you are on yours
	function teams() {
		const page = node('div', 'ne-page'), lists = node('div', 'ne-sides'), demo = demoSwitch();
		const seats = { away: [], home: [] };
		const all = () => [...seats.away, ...seats.home], full = (side) => seats[side].length >= ROOM[side];
		const find = search('Player', () => new Set(all().map((p) => p.id)), (p) => {
			const side = full(to.value) ? Object.keys(SIDES).find((s) => !full(s)) : to.value;
			seats[side].push(p);
			draw();
			if (!find.el.hidden) find.input.focus();
		});
		// Which side they are on, before the search (the add box's drop-down)
		const to = node('select'), both = node('div', 'mg-add-row');
		to.setAttribute('aria-label', 'Which side');
		for (const [side, name] of Object.entries(SIDES)) { const o = node('option', null, name); o.value = side; to.append(o); }
		find.input.replaceWith(both);
		both.append(to, find.input);
		const draw = () => TDC.cardResize(TDCCard.dlg, () => {
			TDC.status(line(), '', '');
			lists.replaceChildren(...Object.keys(SIDES).filter((s) => seats[s].length).map((s) => {
				const box = node('div');
				box.append(TDCParts.heading(SIDES[s]), ...seats[s].map((p) => row(p, () => { seats[s] = seats[s].filter((x) => x !== p); draw(); })));
				return box;
			}));
			find.el.hidden = full('away') && full('home');
			find.reset();
		});
		page.append(lists, find.el, node('p', 'ne-said', 'Add at least one player. You can add the others once you create the match.'), demo.el);
		page.tdcSave = () => {
			if (!all().length) { TDC.status(line(), 'Add at least one player first.', ''); return false; }
			hand('seats', seats);
			location.href = '/match/?new=team' + (demo.on ? '&demo=1' : '');
			return true;
		};
		return page;
	}

	// An event's name, and nothing else (UV: "No other details needed to start a new event")
	function named(what, make) {
		const page = node('div', 'ne-page'), demo = demoSwitch();
		const name = TDCParts.input('text', '', { maxlength: '120', autocomplete: 'off' });
		name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); TDCCard.els.save.click(); } });
		page.append(TDCParts.field('Event name', name, 'You can change the name later.'), demo.el);
		// For a venue's owner only, for now (UV, 27 Nov): said as it opens, not after a name is typed
		const said = () => TDC.status(line(), 'Only a venue’s owner can create a ' + what + ' for now.', '');
		demo.el.addEventListener('change', () => TDC.status(line(), '', ''));
		const may = TDC.getSession(AREA).then((s) => !!s && TDC.canCreateCompetitions(AREA, s.user.id, line()));
		page.tdcShown = () => may.then((ok) => { if (!ok && page.isConnected && !line().textContent) said(); });
		page.tdcSave = async () => {
			if (demo.on) { TDC.status(line(), 'A demo ' + what + ' can’t be made yet. Switch Demo off to create a real one.', ''); return false; }
			const typed = name.value.trim();
			if (typed.length < 2) { TDC.status(line(), 'Give the ' + what + ' a name first.', ''); name.focus(); return false; }
			if (!(await may)) { said(); return false; }
			location.href = '/competition/?c=' + encodeURIComponent(await make(typed));
			return true;
		};
		return page;
	}
	const eventRules = () => Object.assign({}, TDCMatchDef.DEFAULT_RULES, { max_match_minutes: 0 });
	const KINDS = {
		singles: ['New 1 : 1 Match', singles],
		teams: ['New Team Match', teams],
		tournaments: ['New Tournament', () => named('tournament', (name) => TDCCard.call('tdc_create_tournament', { p_name: name, p_rules: eventRules(), p_format: 'single_elimination',
			p_entry_mode: 'td_only', p_paid_confirms: true, p_progression: 'automatic', p_create_matches: 'manual', p_third_place: false, p_is_listed: false }))],
		leagues: ['New League', () => named('league', (name) => TDCCard.call('tdc_create_league_with_season', { p_name: name, p_rules: Object.assign(eventRules(), { team_size: 1 }), p_season_name: null }))]
	};
	// Signed out, the sign-in card first
	async function open(kind) {
		if (!(await TDC.requireSession(AREA))) return;
		const [title, make] = KINDS[kind];
		const page = make(), create = page.tdcSave;
		page.tdcSaveWords = 'Create';
		TDCCard.area = AREA;
		TDCCard.open(title, page, () => Promise.resolve(create()).catch((e) => { TDC.showSupabaseError(AREA, e, line()); return false; }));
		if (page.tdcShown) page.tdcShown();
	}
	return { open, openDemo, handed, tellTheOpponent };
})();
