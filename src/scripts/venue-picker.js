// The venues a competition is played at: a search box that adds each venue as a
// pill, on the two create pages and the two Settings tabs (UV, 5 Nov; venues
// step 2). The search looks like the referee's (TDCMatchDef.playerPicker).
//
// Played at only. It gives a venue's staff no rights, but only a venue's owner or
// admin may choose it (UV, 17 Nov; reversing 5 Nov's "any open venue"), or the
// site owner, any venue (UV, 24 Nov). The search finds only what
// tdc_choosable_venues sends; private.tdc_check_venue_list asks the same
// private.tdc_can_choose_venue in the database. A venue already on the list keeps its pill and may
// be removed by anyone running the competition. The venue a competition
// BELONGS to is tbl_leagues.venue_id and tbl_tournaments.venue_id, which decide
// staff rights and are not chosen here (docs/systems/foundations.md, "Venues").
//
// A page says where to draw it, reads with load() and, on saving, calls save()
// if changed() says so. tdc_set_tournament_venues and
// tdc_set_league_season_venues take the whole list in order, and the order here
// is the order they were added.
//
// The list is short and already read, so the search filters it here with no
// call. A closed venue is not in tdc_venues, and the database lets one stay on a
// list it is already on. It keeps its pill, unnamed, because a save that left it
// out would quietly take it off.
//
// Needs: tdc.js.

const TDCVenuePicker = (() => {
	const OWNERS = {
		tournament: {
			table: 'tbl_tournament_venues', column: 'tournament_id',
			rpc: 'tdc_set_tournament_venues', arg: 'p_tournament_id'
		},
		season: {
			table: 'tbl_league_season_venues', column: 'league_season_id',
			rpc: 'tdc_set_league_season_venues', arg: 'p_league_season_id'
		}
	};

	const el = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	const place = (v) => [v.area, v.city].filter(Boolean).join(', ');

	function create(root, area, statusEl) {
		let venues = [];   // tdc_venues: every open venue, by name
		let mine = [];     // the ids of open venues this person owns or admins
		let was = [];      // the ids as read, in order, to send only a change
		let chosen = [];   // the ids chosen now, in order

		root.classList.add('player-pick', 'venue-pick');
		const pills = el('div', 'venue-pills');
		const input = el('input');
		input.type = 'search';
		input.id = root.id + '-search';
		input.autocomplete = 'off';
		input.placeholder = 'Search venues';
		const results = el('div', 'pick-results');
		root.replaceChildren(pills, input, results);

		function drawPills() {
			pills.replaceChildren(...chosen.map((id) => {
				const v = venues.find((x) => x.id === id);
				const name = v ? v.name : 'A closed venue';
				const remove = el('button', 'venue-pill-remove', '×');
				remove.type = 'button';
				remove.setAttribute('aria-label', 'Remove ' + name);
				remove.addEventListener('click', () => {
					chosen = chosen.filter((x) => x !== id);
					drawPills();
					find.run();
				});
				const pill = el('span', 'venue-pill');
				// The venue's picture before its name (UV, 24 Nov; TDC.venueMark)
				const named = el('span', 'venue-pill-name');
				named.append(TDC.venueMark(v), document.createTextNode(name));
				pill.append(named, remove);
				return pill;
			}));
		}

		// The site's one search (TDCParts.search), over the venues read
		const find = TDCParts.search({
			input, results, min: 1, wait: 0, none: 'None of your other venues is called that.',
			find: (typed) => TDCParts.matching(venues.filter((v) => mine.includes(v.id) && !chosen.includes(v.id)), typed, (v) => [v.name + ' ' + place(v)])
				.map((v) => ({ value: v })),
			bits: ({ value: v }) => {
				const named = el('span', 'result-name');
				named.append(TDC.venueMark(v), document.createTextNode(v.name));
				return place(v) ? [named, el('span', 'result-sub', place(v))] : [named];
			},
			onPick: (v) => {
				chosen = chosen.concat(v.id);
				find.reset();
				drawPills();
				input.focus();
			},
			onError: (e) => TDC.error(area, 'the search failed.', e, statusEl)
		});

		// With no owner, nothing is chosen: a competition not made yet. openOnly
		// is for a new season, which tdc_create_league_season gives the last
		// season's list less any venue since closed, so it is shown the same.
		async function load(kind, id, { openOnly = false } = {}) {
			// Both asked at once (UV, 16 Nov: as fast as it can load), read in
			// their old order.
			const o = kind ? OWNERS[kind] : null;
			const session = await TDC.getSession(area);
			if (!session) { TDC.status(statusEl, 'TDC (Error): sign in to choose venues.', 'error'); return false; }
			const [list, own, roles] = await Promise.all([
				supabaseClient.rpc('tdc_venues'),
				o ? supabaseClient.from(o.table).select('venue_id').eq(o.column, id).order('position') : null,
				// The venues this person may choose, decided in the database
				// (private.tdc_can_choose_venue): their own as owner or admin, or
				// every one for the site owner (UV, 24 Nov).
				supabaseClient.rpc('tdc_choosable_venues')
			]);
			if (list.error) { TDC.showSupabaseError(area, list.error, statusEl); return false; }
			if (roles.error) { TDC.showSupabaseError(area, roles.error, statusEl); return false; }
			venues = list.data || [];
			const choosable = roles.data || [];
			mine = choosable.filter((x) => venues.some((v) => v.id === x));

			let ids = [];
			if (kind) {
				const { data, error } = own;
				if (error) { TDC.showSupabaseError(area, error, statusEl); return false; }
				ids = (data || []).map((r) => r.venue_id);
			}
			if (openOnly) ids = ids.filter((x) => venues.some((v) => v.id === x));

			was = ids;
			chosen = ids.slice();
			find.reset();
			// The field always shows, and says so when there is nothing to find.
			input.disabled = !mine.length;
			input.placeholder = mine.length ? 'Search your venues' : 'You don\'t own or run a venue';
			drawPills();
			return true;
		}

		return {
			load,
			// The venues chosen now, { id, name } in order, and a list to show as
			// chosen, for a page that keeps them itself rather than saving them
			// (the create sandbox's pretend tournament, sandbox-create.js)
			chosen: () => chosen.map((id) => {
				const v = venues.find((x) => x.id === id);
				return { id, name: v ? v.name : 'A closed venue' };
			}),
			choose: (ids) => { chosen = ids.slice(); drawPills(); find.run(); },
			changed: () => JSON.stringify(chosen) !== JSON.stringify(was),
			// Answers { error }, as the call it makes does. The page says what
			// else was saved, and re-reads.
			save: (kind, id) => {
				const o = OWNERS[kind];
				return supabaseClient.rpc(o.rpc, { [o.arg]: id, p_venue_ids: chosen });
			}
		};
	}

	return { create };
})();
