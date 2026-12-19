// The Dive Club's owner: every league and tournament on the site (/staff/events/; UV,
// 14 Dec: "a new page on the site for me, as owner, to manage all tournaments and leagues",
// "a clean, simple table for each. Just pic, event name, venue, date and owner in each row",
// "Clicking on an event should open up a pop-up for me to edit/control an event").
// The owner of an event is who made it, its directors in grey under them (UV). On a phone
// the venue and the owner stand under the name, the date at the row's end.
// A row opens its card: Open event (everything else is edited on its own page), Sanctioned,
// Visible to public and the status, kept on Save, and Delete, its name typed to confirm.
// One read, tdc_owner_events, which the site owner alone is given (20261214110000), and the
// pro tours' switches above it (tdc_pro_tours, tdc_set_pro_tour); the
// status and the visibility are saved by the functions the event's own page calls.
// Needs: supabaseClient.js, tdc.js, match-settings.js, competition-settings.js,
// poster-words.js, parts/common.js, card.js (parts.css).

TDCLoader.hold((async () => {
	const AREA = 'StaffEvents';
	const box = document.getElementById('events'), statusEl = document.getElementById('status-msg');
	if (!box || !statusEl) {
		TDC.error(AREA, 'the page is missing its tables or its status line.');
		return;
	}
	if (!(await TDC.requireSession(AREA))) return;
	TDCCard.area = AREA;

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const isLeague = (e) => e.kind === 'league';
	const what = (e) => (isLeague(e) ? 'league' : 'tournament');
	const some = (n, word, many) => n.toLocaleString('en-ZA') + ' ' + (n === 1 ? word : many || word + 's');

	// The statuses as the event's own page names them. Cancelled is not one to choose here:
	// cancelling gives players their payments back, so it stays on the event's own page
	const LEAGUE_WORDS = Object.fromEntries(Object.entries(TDCCompetitionDef.SEASON_STATUS).map(([k, old]) => [k, TDCMatchDef.LEAGUE_STATUS[old]]));
	const TOURNAMENT_PICK = ['draft', 'open', 'ready', 'in_progress', 'complete'];
	const statusWords = (e) => (isLeague(e) ? LEAGUE_WORDS : TDCPosterWords.STATUS)[e.status] || 'TDC (Error): ' + e.status;

	const picture = (e) => (isLeague(e) ? TDC.leaguePic(e.picture_path, '') : TDC.tournamentPic(e.picture_path, ''));
	function day(e) {
		return TDC.when.date(e.starts_at || e.starts_on);
	}

	async function load() {
		const [{ data, error }, tours] = await TDC.busy(box, Promise.all([supabaseClient.rpc('tdc_owner_events'), supabaseClient.rpc('tdc_pro_tours')]), statusEl);
		if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
		if (tours.error) { TDC.showSupabaseError(AREA, tours.error, statusEl); return; }
		// Championships first (UV, 19 Dec): a grey card each, its events' table in it,
		// newest first, and left out of Leagues and Tournaments
		const { cards, rest } = TDCParts.championshipCards(data || [], {
			of: (e) => (e.championship_id ? { id: e.championship_id, name: e.championship } : null),
			day: (e) => e.starts_at || e.starts_on,
			draw: (list) => tableOf(list[0].championship, list)
		});
		box.replaceChildren(...proTours(tours.data || []), ...(cards.length ? [node('h2', null, 'Championships'), ...cards] : []),
			...table('Leagues', rest.filter(isLeague)), ...table('Tournaments', rest.filter((e) => !isLeague(e))));
	}

	// The pro tours (docs/design/pro-events.md): a switch each, kept at once. On, the site
	// follows whatever event is on that tour, read once an hour at most for every tour together
	function proTours(tours) {
		const time = (t) => (t ? TDC.when.date(t) + ', ' + new Date(t).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' }) : '');
		return [node('h2', null, 'Pro tours'), ...tours.map((t) => {
			const i = TDCParts.input('checkbox');
			i.checked = t.is_on;
			const said = [t.competition ? 'Following ' + t.competition : t.event ? 'Following ' + t.event : t.is_on ? 'No event on yet' : '',
				t.ok_at ? 'read ' + time(t.ok_at) : '', 'from ' + t.source].filter(Boolean).join(' · ');
			const f = TDCParts.field(t.name, i, said);
			f.classList.add('field-beside');
			// A failed read on the message pill, red (new-ui.md §3.10)
			if (t.failure) { const msg = node('div', 'is-error'); TDCParts.message(msg, 'The last read failed, ' + time(t.failed_at) + '.', { hint: t.failure }); f.append(msg); }
			i.addEventListener('change', () => TDC.busy(f, (async () => {
				const { error } = await supabaseClient.rpc('tdc_set_pro_tour', { p_tour: t.id, p_on: i.checked });
				if (error) { i.checked = !i.checked; TDC.showSupabaseError(AREA, error, statusEl); return; }
				TDC.status(statusEl, '✓ ' + t.name + (i.checked ? ' is on: its next read is within the hour.' : ' is off.'), 'success');
			})(), statusEl));
			return f;
		})];
	}

	function table(heading, events) {
		const head = node('h2', null, heading);
		return [head, events.length ? tableOf(heading, events) : node('p', 'muted', 'None yet.')];
	}
	function tableOf(heading, events) {
		const wrap = node('div', 'table-scroll'), t = node('table', 'tdc-table staff-events');
		const top = node('tr');
		top.append(node('td'), ...['Event', 'Venue', 'Date', 'Owner'].map((w) => { const h = node('th', null, w); h.scope = 'col'; return h; }));
		const thead = node('thead'), body = node('tbody');
		thead.append(top);
		body.append(...events.map(row));
		t.append(thead, body);
		t.setAttribute('aria-label', heading);
		wrap.append(t);
		return wrap;
	}

	function row(e) {
		const tr = node('tr');
		tr.dataset.event = e.id;
		const cell = (cls, ...parts) => { const c = node('td', cls); c.append(...parts.filter(Boolean)); return c; };
		const pic = node('span', 'staff-event-pic');
		pic.append(picture(e));
		// The name is the button, for the keyboard; a tap anywhere on the row is the same
		const name = node('button', 'staff-event-name', e.name);
		name.type = 'button';
		name.dataset.noDots = '';
		tr.append(
			cell('is-pic', pic),
			cell('is-name', name, e.sanctioned && TDCSanctioned.mark(e.kind), e.season && e.season !== e.name ? node('span', 'sub', e.season) : null),
			cell('is-venue', TDC.venueNames(e.venues) || '–'),
			cell('is-date', day(e) || '–'),
			cell('is-owner', e.made_by || 'Nobody', (e.directors || []).length ? node('span', 'sub', (e.directors.length === 1 ? 'Director: ' : 'Directors: ') + e.directors.join(', ')) : null)
		);
		tr.addEventListener('click', () => show(e));
		return tr;
	}

	// One event on its card
	function show(e) {
		const body = node('div', 'fd-page staff-event-card');
		const head = node('div', 'staff-event-head'), pic = node('span', 'staff-event-pic');
		pic.append(picture(e));
		head.append(pic, node('p', 'staff-event-title', e.name));
		for (const line of [e.season !== e.name && e.season, [TDC.venueNames(e.venues), day(e)].filter(Boolean).join(' · ')]) if (line) head.append(node('p', 'staff-row-sub', line));
		const open = node('a', 'btn btn-secondary', 'Open event');
		open.href = '/competition/?c=' + encodeURIComponent(e.id);

		const toggle = (key, label, on, hint) => {
			const i = TDCParts.input('checkbox');
			i.checked = on;
			i.dataset.key = key;
			const f = TDCParts.field(label, i, hint);
			f.classList.add('field-beside');
			return { f, i };
		};
		const sanctioned = toggle('sanctioned', 'Sanctioned', e.sanctioned, 'This ' + what(e) + ' and every match in it. Nobody can delete them, and players cannot take back a scorecard they sent.');
		const listed = toggle('listed', 'Visible to public', e.is_listed);
		body.append(head, open, sanctioned.f, listed.f, TDCParts.heading('Status'));

		const now = isLeague(e) || e.status_manual ? e.status : 'auto';
		let pick = null;
		if (e.status === 'cancelled') body.append(node('p', 'hint', 'Cancelled. Uncancel it on the event’s own page.'));
		else {
			const options = isLeague(e) ? Object.entries(LEAGUE_WORDS) : [['auto', 'Automatic'], ...TOURNAMENT_PICK.map((k) => [k, TDCPosterWords.STATUS[k]])];
			pick = TDCParts.choices(options, now, null, 'Status');
			body.append(pick.el);
			if (now === 'auto') body.append(node('p', 'hint staff-event-now', 'Now: ' + statusWords(e) + '.'));
		}
		body.append(deletePart(e));

		TDCCard.open(isLeague(e) ? 'League' : 'Tournament', body, () => {
			const status = pick && pick.value !== now ? pick.value : null;
			const shown = listed.i.checked !== e.is_listed ? listed.i.checked : null;
			const mark = sanctioned.i.checked !== e.sanctioned ? sanctioned.i.checked : null;
			if (status == null && shown == null && mark == null) return true;   // nothing changed
			return (async () => {
				try {
					if (isLeague(e)) {
						if (status != null) await TDCCard.call('tdc_set_league_season_status', { p_league_season_id: e.id, p_status: TDCCompetitionDef.SEASON_STATUS[status] });
						if (shown != null) await TDCCard.call('tdc_update_league_season', { p_league_season_id: e.id, p_is_listed: shown });
					} else if (status != null || shown != null) {
						await TDCCard.call('tdc_update_tournament', Object.assign({ p_tournament_id: e.id },
							status === 'auto' ? { p_auto_status: true } : status != null ? { p_status: status } : {}, shown != null ? { p_is_listed: shown } : {}));
					}
					if (mark != null) await TDCCard.call('tdc_set_competition_sanctioned', { p_competition_id: e.id, p_on: mark });
				} catch (err) {
					TDC.showSupabaseError(AREA, err, TDCCard.els.status);
					await load();   // a change made before the refusal is kept: the tables say what is so
					return false;
				}
				await load();
				TDC.status(statusEl, '✓ ' + e.name + ' saved.', 'success');
				return true;
			})();
		});
	}

	// Delete, its name typed to confirm, as on a tournament's own Status card
	function deletePart(e) {
		const part = node('div', 'staff-event-delete');
		if (e.sanctioned) {
			part.append(node('p', 'hint', 'Sanctioned, so it cannot be deleted. Turn Sanctioned off and save first.'));
			return part;
		}
		// A league with other seasons keeps them: this one alone goes
		const season = isLeague(e) && e.seasons > 1;
		const b = node('button', 'btn btn-danger btn-sm', season ? 'Delete this season' : 'Delete this ' + what(e));
		b.type = 'button';
		b.dataset.act = 'delete';
		b.addEventListener('click', () => TDC.busy(b, (async () => {
			const status = TDCCard.els.status;
			const holds = e.matches ? some(e.matches, 'match', 'matches') + (e.frames ? ' and ' + some(e.frames, 'frame') : '') : '';
			const typed = prompt('Delete ' + (season ? 'the season ' + e.season + ' of ' + e.name : e.name) + '?\n\n' +
				(holds ? 'It holds ' + holds + ', which go from every player’s record. ' : '') + 'It cannot be brought back.\n\nType its name to confirm: ' + e.name);
			if (typed == null) return;
			if (typed.trim() !== e.name.trim()) { TDC.status(status, 'The name did not match, so nothing was deleted.', ''); return; }
			let files;
			try { files = await TDCCard.call(isLeague(e) ? 'tdc_delete_league_season' : 'tdc_delete_tournament', isLeague(e) ? { p_league_season_id: e.id } : { p_tournament_id: e.id }); }
			catch (err) { TDC.showSupabaseError(AREA, err, status); return; }
			await clear(isLeague(e) ? [['league-pictures', [files.picture]], ['league-documents', [files.document]], ['team-pictures', files.teams]] : [['tournament-pictures', [files]]]);
			TDCCard.close();
			await load();
			TDC.status(statusEl, '✓ ' + e.name + ' is deleted.', 'success');
		})(), TDCCard.els.status));
		part.append(b);
		return part;
	}
	// The pictures and papers of what is gone
	async function clear(list) {
		for (const [bucket, paths] of list) {
			const gone = paths.filter(Boolean);
			if (!gone.length) continue;
			const { error } = await supabaseClient.storage.from(bucket).remove(gone);
			if (error) console.error('[' + AREA + '] files of a deleted event could not be deleted from ' + bucket + '; they only take up room.', error);
		}
	}

	await load();
})(), 'StaffEvents');
