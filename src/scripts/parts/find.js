// Finding players and events from a pop-up card (UV, 13 Dec; docs/design/home-cue-sports.md §2),
// for the home page's cards past the table's cross, and a card in Your Feed:
// UV: "We are not linking directly to any page from here, all links will be
// through buttons on pop-ups".
//
//   TDCFind.open('players')       whom you follow, best rating first, the rating
//                                 shown; a search, a result opening the profile;
//                                 a button to the Players page
//   TDCFind.open('tournaments', sport)   those open for entries, then those running,
//   TDCFind.open('leagues', sport)       as the Competitions page draws them, of the
//                                 sport given alone (a TDCMatchDef.SPORTS key, from
//                                 the sport filling the home page; UV, 20 Dec: "when
//                                 I go into a sport, I should only see events for that
//                                 sport"); a button to that page with that sport and
//                                 kind chosen in its tree
//   TDCFind.open('officials')     asking to be a coach or an official: a button each
//                                 sends your profile to The Dive Club's owner
//                                 (tdc_ask_for_role; their page /staff/officials/)
//   TDCFind.person(p)             somebody: their picture, names, rating and the
//                                 line given, and a button to their profile.
//                                 p: { id, name, picture, line (a node, or null) }
//
// The rating is the profile's own, worked out here from their frames
// (TDCStar.rating; tdc_my_follows_frames, tdc_player_profile).
//
// Needs: tdc.js, match-settings.js, competition-settings.js, poster-words.js,
// player-star.js, parts/common.js, card.js, squares.js, event-banner.js, event-card.js; parts.css,
// league.css (a search's rows).
const TDCFind = (() => {
	'use strict';
	const AREA = 'Find';
	const line = () => TDCCard.els.status;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const profile = (id) => '/players/?p=' + encodeURIComponent(id);
	const STAR = TDCStar.defaults();
	const rating = (frames) => TDCStar.rating(TDCStar.count(frames, STAR.walkovers), STAR, TDCStar.LEAGUE_SPOKES);
	const ratingEnd = (r) => {
		const b = node('span', 'fd-rating', r.toFixed(2));
		b.title = 'Rating, out of 10';
		return b;
	};
	const go = (words, href) => { const a = node('a', 'btn btn-primary', words); a.href = href; return a; };
	// The card up with what is read still to come: the dots on its place until then
	function show(title, page, wait, fill) {
		page.tdcFree = true;
		TDCCard.area = AREA;
		TDCCard.open(title, page, null);
		TDC.busy(wait, fill().catch((e) => TDC.showSupabaseError(AREA, e, line())), line());
	}
	// What was read put in, unless the card has been closed or turned to another meanwhile
	const put = (page, fn) => { if (page.isConnected) TDC.cardResize(TDCCard.dlg, fn); };

	// ─── Players ───
	const nameSub = (p) => TDCParts.under(p);
	function players() {
		const page = node('div', 'fd-page'), list = node('div', 'fd-list'), all = go('Go to all players', '/players/');
		const search = TDCParts.addBox({
			id: 'fd-search', label: 'Find a player', placeholder: 'Search by name',
			none: 'Nobody by that name. Only players with an account can be found.',
			find: async (term) => (await TDCParts.findPeople(term))
				.map((p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name, sub: nameSub(p), value: p.id })),
			onPick: (id, b) => { TDC.busy(b, new Promise(() => {})); location.href = profile(id); },
			onError: (e) => TDC.showSupabaseError(AREA, e, line())
		});
		page.append(node('h3', 'fd-head', 'Following'), list, search.el, all);
		show('Players', page, list, async () => {
			const [who, frames] = await Promise.all([TDCCard.call('tdc_my_follows'), TDCCard.call('tdc_my_follows_frames')]);
			const of = new Map(frames.map((x) => [x.player_id, rating(x.frames)]));
			const rows = who.map((p) => Object.assign({ rating: of.get(p.player_id) }, p)).sort((a, b) => b.rating - a.rating || a.display_name.localeCompare(b.display_name));
			put(page, () => list.replaceChildren(...(rows.length
				? rows.map((p) => TDCParts.smallBanner({ href: profile(p.player_id), who: TDCParts.person(TDCParts.face(p.avatar_path, p.display_name), p.display_name, nameSub(p)), end: ratingEnd(p.rating), cls: 'fd-player' }))
				: [node('p', 'fd-none', 'You are not following anybody yet. Find a player, then tap Follow on their profile.')])));
		});
	}

	// ─── Tournaments, and leagues ───
	// Open for entries and running, in tdc_competitions_list's order: yours and every
	// public one, and signed out the public ones alone. A league on a break is running.
	// An event card for each event at the top (TDCEventCard.cards; UV, 19 Dec): a
	// tap turns to its screen, what is under it as event cards, and Back comes here.
	// Championships first; then a league or a series under Running if anything
	// under it is running, else under Open for entries
	function events(kind, title, sport) {
		const page = node('div', 'fd-page'), list = node('div', 'fd-events');
		page.append(list, go('Go to all ' + kind + 's', '/competitions/?' + (sport ? 'sport=' + encodeURIComponent(sport) + '&' : '') + 'show=' + kind));
		const back = () => TDCCard.turn(title, page, -1);
		const cards = (rows) => TDCEventCard.cards(rows, { statusEl: line(), area: AREA, back });
		show(title, page, list, async () => {
			const LIVE = ['open', 'in_progress', 'on_break'], RUNNING = ['in_progress', 'on_break'];
			const listed = (await TDCCard.call('tdc_competitions_list', { p_limit: 500 })).filter((c) => c.kind === kind && LIVE.includes(c.status) && (!sport || TDCMatchDef.sportOfDiscipline(c.discipline) === sport));
			const champs = [], running = [], open = [];
			for (const t of TDCEventCard.tops(listed)) (t.kind === 'championship' ? champs : t.rows.some((c) => RUNNING.includes(c.status)) ? running : open).push(...t.rows);
			const part = (head, rows, none) => {
				const box = node('div', 'ev-grid');
				box.append(...(rows.length ? cards(rows) : [node('p', 'fd-none ev-none', none)]));
				return [node('h3', 'fd-head', head), box];
			};
			put(page, () => list.replaceChildren(
				...(champs.length ? part('Championships', champs, '') : []),
				...part('Open for entries', open, 'No ' + kind + ' is taking entries right now.'),
				...part('Running', running, 'No ' + kind + ' is running right now.')));
		});
	}

	// ─── Somebody ───
	// As a club's pop-up (parts/venue.js): the picture, the name under it, so the
	// card's own title is for a screen reader only (venue.css)
	function person(p) {
		const page = node('div', 'venue-pop fd-person'), pic = node('div', 'fd-person-pic'), name = node('p', 'venue-pop-name', p.name), more = node('div', 'fd-person-more');
		pic.append(TDCParts.face(p.picture, p.name));
		name.setAttribute('aria-hidden', 'true');
		page.append(pic, name, more, go('Go to their profile', profile(p.id)));
		show(p.name, page, more, async () => {
			const d = await TDCCard.call('tdc_player_profile', { p_player_id: p.id });
			const said = [nameSub(d.player), 'Rating ' + rating(d.frames).toFixed(2), p.line].filter(Boolean);
			put(page, () => more.replaceChildren(...said.map((x) => { const l = node('p', 'venue-pop-line'); l.append(x); return l; })));
		});
	}

	// ─── Coaches and officials ───
	// A button each (UV, 13 Dec: "a button that sends me their profile to approve");
	// once asked, what came of it on the button, not pressed again unless the answer was no
	const ROLES = [['coach', 'a coach', 'coach'], ['official', 'an official', 'official']];
	function officials() {
		const page = node('div', 'fd-page'), asks = node('div', 'fd-list');
		page.append(node('p', 'fd-none', 'Asking sends your profile to The Dive Club, who approve coaches and officials. You are told the answer.'), asks);
		const draw = (mine) => asks.replaceChildren(...ROLES.map(([role, a, word]) => {
			const status = (mine.find((r) => r.role === role) || {}).status, done = status === 'waiting' || status === 'approved';
			const b = node('button', 'btn ' + (done ? 'btn-secondary' : 'btn-primary'), status === 'waiting' ? 'Asked to be ' + a + ' · waiting'
				: status === 'approved' ? 'You are an approved ' + word : status === 'declined' ? 'Declined: ask again to be ' + a : 'Ask to be ' + a);
			b.type = 'button';
			b.dataset.role = role;
			b.disabled = done;
			b.addEventListener('click', () => {
				b.disabled = true;
				TDC.busy(b, (async () => {
					try { await TDCCard.call('tdc_ask_for_role', { p_role: role }); draw(await TDCCard.call('tdc_my_role_requests')); } catch (e) { b.disabled = false; TDC.showSupabaseError(AREA, e, line()); }
				})(), line());
			});
			return b;
		}));
		show('Coaching and Officials', page, asks, async () => { const mine = await TDCCard.call('tdc_my_role_requests'); put(page, () => draw(mine)); });
	}

	const KINDS = { players, officials, tournaments: (sport) => events('tournament', 'Tournaments', sport), leagues: (sport) => events('league', 'Leagues', sport) };
	// Players and asking are for the signed in: the sign-in card first
	async function open(what, sport) {
		if ((what === 'players' || what === 'officials') && !(await TDC.requireSession(AREA))) return;
		KINDS[what](sport);
	}
	return { open, person };
})();
