// Entrants (/tournaments/manage/?t=<id>). The screen a tournament is run from.
//
// Reads with tdc_tournament_entrants, which returns names, status, paid and
// seed together — asking for each separately is a request per row on a page
// that shows thirty.
//
// Writes go through tdc_add_entrant, tdc_set_entrant, tdc_remove_entrant,
// tdc_set_seeds and the buy-ins (tdc_add_buy_in, tdc_set_buy_in_paid,
// tdc_remove_buy_in; the second buy-in, 28 Nov), and after every write the
// list is read again rather than patched here: the server decides the order, and a page that believes its own
// copy drifts from it the first time two people are adding entrants at once.
//
// Walk-ins (UV, 27 Nov): a pasted list through tdc_add_walk_in_entrants;
// Connect on a walk-in's row asks a player's account (tdc_ask_to_connect,
// tdc_cancel_connect; the waiting asks read with the list,
// tdc_tournament_connect_requests). The player answers on their profile.
//
// Seeding is always sent as the whole order, never one seed at a time. That is
// what tdc_set_seeds takes, and it is the only way the result cannot come out
// with two number fours in it.
//
// Since 5 Nov (UV) the Entrants tab of the tournament's one page
// (tournament-nav.js; _includes/tournament/entrants.html), the old address
// forwarding there. Who may enter, Paid also confirms and Visible to public
// moved to the Settings tab then (UV: each setting in one place); the link
// to share stays here; the poster's panel moved to Poster settings (24 Nov).
//
// Needs: tdc.js, tournament-nav.js.

TDCTournamentNav.panel('entrants', () => {
	const AREA = 'Entrants';

	const FORMAT = {
		single_elimination: 'Single elimination',
		double_elimination: 'Double elimination',
		round_robin: 'Round robin',
		groups_knockout: 'Groups then knockout',
		swiss: 'Swiss'
	};
	const STATUS = { interested: 'Interested', confirmed: 'Confirmed', withdrawn: 'Withdrawn' };

	const el = (id) => document.getElementById(id);
	const els = {
		name: el('en-name'), meta: el('en-meta'),
		search: el('entrant-search'), results: el('search-results'),
		walkinNames: el('walkin-names'), walkinAdd: el('walkin-add'),
		rows: el('entrant-rows'), empty: el('entrant-empty'),
		seedActions: el('seed-actions'),
		seedRandom: el('seed-random'), seedClear: el('seed-clear'),
		entrySettings: el('entry-settings'),
		entryLink: el('entry-link'), entryLinkHint: el('entry-link-hint'),
		status: el('en-status'),
		officialAdd: el('official-add'), officialSearch: el('official-search'),
		officialRole: el('official-role'), officialResults: el('official-results'),
		officialRows: el('official-rows')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'the entrants page is missing expected elements: ' + missing.join(', '));
		return;
	}

	const tournamentId = new URLSearchParams(location.search).get('t');

	// ─── State ───
	let entrants = [];
	let officials = [];
	// Each walk-in's waiting ask to an account (tdc_tournament_connect_requests),
	// by the walk-in's player id; and the walk-in whose picker is open.
	let requests = new Map();
	let connecting = null;
	// Each entrant's buy-ins after their first entry (the second buy-in,
	// 28 Nov; tdc_tournament_buy_ins), by entrant id, in order. Offered once
	// play has started, in a format anybody can be knocked out of.
	let buyIns = new Map();
	let format = null;
	let playStarted = false;
	// Only the people running the tournament get here at all now — see the
	// redirect at the bottom. Kept because every control still asks it, so
	// nothing is enabled by a re-read going wrong.
	let readOnly = false;

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	// ─── The tournament itself ───
	async function loadTournament() {
		const { data, error } = await supabaseClient
			.from('tbl_tournaments')
			.select('id, name, format, status, starts_at, max_entrants, entry_fee_credits, entry_mode, paid_confirms, is_listed')
			.eq('id', tournamentId)
			.maybeSingle();

		if (error) { TDC.showSupabaseError(AREA, error, els.status); return null; }
		if (!data) {
			TDC.error(AREA, 'no tournament with that id. Check the link.', { tournamentId }, els.status);
			return null;
		}

		els.name.textContent = data.name;
		format = data.format;

		const bits = [FORMAT[data.format] || data.format];
		if (data.starts_at) {
			const d = new Date(data.starts_at);
			if (isNaN(d)) TDC.error(AREA, 'unreadable start date: ' + data.starts_at);
			else bits.push(d.toLocaleString([], {
				weekday: 'short', day: 'numeric', month: 'short',
				hour: '2-digit', minute: '2-digit'
			}));
		}
		if (data.max_entrants) bits.push('Max ' + data.max_entrants);
		if (data.entry_fee_credits > 0) bits.push(data.entry_fee_credits + ' credits to enter');

		// Where it is played. A failure is said and the list still shows.
		const places = await supabaseClient.rpc('tdc_tournament_venue_list', { p_tournament_id: tournamentId });
		if (places.error) TDC.showSupabaseError(AREA, places.error, els.status);
		TDC.venueHeading(els.meta, bits.join(' · '), places.data);

		return data;
	}

	// ─── The list ───
	async function loadEntrants() {
		const [list, asks, buys, state] = await Promise.all([
			supabaseClient.rpc('tdc_tournament_entrants', { p_tournament_id: tournamentId }),
			supabaseClient.rpc('tdc_tournament_connect_requests', { p_tournament_id: tournamentId }),
			supabaseClient.rpc('tdc_tournament_buy_ins', { p_tournament_id: tournamentId }),
			supabaseClient.rpc('tdc_tournament_status', { p_tournament_id: tournamentId })
		]);
		if (list.error) { TDC.showSupabaseError(AREA, list.error, els.status); return false; }
		if (asks.error) { TDC.showSupabaseError(AREA, asks.error, els.status); return false; }
		if (buys.error) { TDC.showSupabaseError(AREA, buys.error, els.status); return false; }
		if (state.error) { TDC.showSupabaseError(AREA, state.error, els.status); return false; }

		entrants = list.data || [];
		requests = new Map((asks.data || []).map((r) => [r.walk_in_player_id, r]));
		buyIns = new Map();
		for (const b of buys.data || []) {
			if (!buyIns.has(b.entrant_id)) buyIns.set(b.entrant_id, []);
			buyIns.get(b.entrant_id).push(b);
		}
		// Play has started once the tournament reads In progress (a match
		// started, 28 Nov) or Complete; a buy-in before then means nothing.
		const now = (state.data || [])[0];
		playStarted = !!now && (now.status === 'in_progress' || now.status === 'complete');
		renderEntrants();
		return true;
	}

	// Withdrawn entrants keep their place in the list — a TD needs to see who
	// pulled out — but they are not in the draw and so are never seeded.
	const inTheDraw = (e) => e.status !== 'withdrawn';

	function statusCell(e) {
		const select = document.createElement('select');
		for (const [v, text] of Object.entries(STATUS)) {
			select.append(new Option(text, v, false, v === e.status));
		}
		select.dataset.entrant = e.entrant_id;
		select.dataset.action = 'status';
		select.disabled = readOnly;
		select.setAttribute('aria-label', 'Status for ' + e.display_name);
		return select;
	}

	function paidCell(e) {
		const box = document.createElement('input');
		box.type = 'checkbox';
		box.dataset.control = 'ring';   // a tick against a person, not a setting
		box.checked = !!e.paid;
		box.dataset.entrant = e.entrant_id;
		box.dataset.action = 'paid';
		box.disabled = readOnly;
		box.setAttribute('aria-label', 'Paid: ' + e.display_name);
		return box;
	}

	// When they paid. UV asked for this beside the tick, and it answers the
	// question a tick cannot: whether somebody paid at the desk this evening or
	// three weeks ago when entries opened.
	function paidWhen(e) {
		if (!e.paid_at) return '';
		const d = new Date(e.paid_at);
		if (isNaN(d)) { TDC.error(AREA, 'unreadable payment time: ' + e.paid_at); return ''; }

		const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
		const days = Math.round((midnight(new Date()) - midnight(d)) / 86400000);
		const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

		if (days === 0) return time;
		if (days === 1) return 'Yesterday ' + time;
		return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
	}

	function seedCell(e) {
		const input = document.createElement('input');
		input.type = 'number';
		input.inputMode = 'numeric';
		input.min = 1;
		input.value = e.seed == null ? '' : e.seed;
		input.placeholder = '–';
		// No width of its own: the stepper sizes it to its number (25 Nov;
		// 3.5rem made it 155px wide, crowding the status out of its line).
		input.dataset.entrant = e.entrant_id;
		input.dataset.action = 'seed';
		input.disabled = readOnly || !inTheDraw(e);
		input.setAttribute('aria-label', 'Seed for ' + e.display_name);
		return input;
	}

	// A person as the league pages draw one (league-season.js's personLink,
	// league.css's .person; UV, 25 Nov): their picture or initials, the display
	// name, and a line under it (text, or a fragment holding a full name). A
	// link to their profile when they have an account; a walk-in has no
	// profile, so stays plain (docs/ui-list.md item 2).
	function person(playerId, linked, name, avatarPath, sub) {
		const box = node(linked ? 'a' : 'span', 'person');
		if (linked) box.href = '/players/?p=' + encodeURIComponent(playerId);

		const pic = node('span', 'person-pic');
		const url = TDC.pictureUrl('player-avatars', avatarPath);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			pic.append(img);
		} else {
			pic.textContent = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		}

		const names = node('span', 'person-names');
		names.append(node('span', 'person-name', name));
		const hasSub = typeof sub === 'string' ? !!sub : !!(sub && sub.childNodes.length);
		if (hasSub) {
			const line = node('span', 'person-sub');
			line.append(sub);
			names.append(line);
		}
		box.append(pic, names);
		return box;
	}

	// One entrant, on two lines (UV, 25 Nov): the person with Remove beside
	// them, then the seed, the status and the paid tick with "Paid" and its
	// time, compact as the league's own controls (league.css's .ls-controls).
	// On a narrow phone the tick and its time drop to a line of their own.
	function row(e) {
		const card = node('div', 'ls-wait ls-ask en-row');

		// Under the name: the full name when it says more than the display
		// name (the surname lighter, TDC.fullNameOf), and Walk-in. A walk-in
		// cannot be told anything — no account, no notification — and that is
		// the thing a TD needs to know when the draw goes out.
		const sub = document.createDocumentFragment();
		const full = [e.first_name, e.last_name].map((x) => (x || '').trim()).filter(Boolean).join(' ');
		if (full && full !== e.display_name) sub.append(TDC.fullNameOf(e.first_name, e.last_name));
		if (!e.has_account) sub.append(sub.childNodes.length ? ' · Walk-in' : 'Walk-in');

		const controls = node('div', 'ls-controls');
		// Withdrawn entrants are never seeded, so they have no seed box.
		if (inTheDraw(e)) controls.append(seedCell(e));
		// The status as a league filter's pill (.drop-joined, UV, 25 Nov:
		// "more compact… look at the league pages"), the value alone in it;
		// the select's aria-label names it for a screen reader.
		const statusField = node('div', 'field drop-joined');
		statusField.append(statusCell(e));
		controls.append(statusField);

		const when = paidWhen(e);
		const paid = node('span', 'ls-paid');
		paid.append(paidCell(e), node('span', 'ls-paid-when', when ? 'Paid ' + when : 'Paid'));

		const remove = node('button', 'btn btn-danger btn-sm', 'Remove');
		remove.type = 'button';
		remove.dataset.entrant = e.entrant_id;
		remove.dataset.action = 'remove';
		remove.dataset.name = e.display_name;
		remove.disabled = readOnly;

		controls.append(paid);

		// The second buy-in (28 Nov): each one after the first entry, its
		// number, its own Paid tick and time, and × to undo one pressed by
		// mistake; then Buy in again, once play has started, for a confirmed
		// player in a format anybody can be knocked out of. Placing them on
		// the draw is the draw's own (drag their pill onto a slot).
		for (const b of buyIns.get(e.entrant_id) || []) controls.append(buyInCell(e, b));
		if (playStarted && e.status === 'confirmed' && format !== 'round_robin') {
			const again = node('button', 'btn btn-secondary btn-sm', 'Buy in again');
			again.type = 'button';
			again.dataset.action = 'buy-in';
			again.dataset.entrant = e.entrant_id;
			again.dataset.name = e.display_name;
			again.disabled = readOnly;
			controls.append(again);
		}

		// A walk-in: Connect, to ask a player's account whether this is them
		// (UV, 27 Nov), or the ask waiting with Cancel.
		const ask = e.has_account ? null : requests.get(e.player_id);
		if (!e.has_account) {
			if (ask) {
				controls.append(node('span', 'en-waiting', 'Waiting for ' + ask.account_name + ' to accept'));
				const cancel = node('button', 'btn btn-secondary btn-sm', 'Cancel');
				cancel.type = 'button';
				cancel.dataset.action = 'connect-cancel';
				cancel.dataset.request = ask.id;
				cancel.disabled = readOnly;
				controls.append(cancel);
			} else {
				const open = connecting === e.player_id;
				const connect = node('button', 'btn btn-secondary btn-sm', open ? 'Close' : 'Connect');
				connect.type = 'button';
				connect.dataset.action = 'connect';
				connect.dataset.player = e.player_id;
				connect.disabled = readOnly;
				controls.append(connect);
			}
		}

		card.append(person(e.player_id, e.has_account, e.display_name, e.avatar_path, sub), remove, controls);
		if (!e.has_account && !ask && connecting === e.player_id) card.append(connectPicker(e));
		return card;
	}

	// The buy-ins' red crosses, shown at once rather than drawn in: the list
	// is drawn again after every write (as the draw's, wakeCrosses there).
	function wakeCrosses() {
		for (const b of els.rows.querySelectorAll('.en-buyin-remove:not([data-awake])')) {
			b.dataset.awake = 'yes';
			try {
				b.tdcRing = new TDCRing.RingStatus(b.querySelector('.tdc-ring'), {
					icons: ['cross'],
					labels: { cross: b.title, empty: b.title, loading: 'Working' },
					initial: 'cross'
				});
			} catch (err) {
				TDC.error(AREA, 'a red cross could not be drawn', err);
			}
		}
	}

	// One buy-in on an entrant's row: "2nd buy-in", its Paid tick with the
	// time, and × to remove it.
	function buyInCell(e, b) {
		const cell = node('span', 'ls-paid en-buyin');
		const n = b.number;
		const suffix = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
		cell.append(node('span', 'badge', n + suffix + ' buy-in'));

		const box = document.createElement('input');
		box.type = 'checkbox';
		box.dataset.control = 'ring';
		box.checked = !!b.paid_at;
		box.dataset.buyin = b.buy_in_id;
		box.dataset.action = 'buyin-paid';
		box.disabled = readOnly;
		box.setAttribute('aria-label', 'Paid, ' + n + suffix + ' buy-in: ' + e.display_name);
		const when = paidWhen({ paid_at: b.paid_at });
		cell.append(box, node('span', 'ls-paid-when', when ? 'Paid ' + when : 'Paid'));

		// The site's red cross (UV, 26 Oct: every cross red with its cream
		// ring), as the draw's (tournament-bracket.js, wakeCrosses).
		const x = node('button', 'fx-icon fx-icon-danger en-buyin-remove');
		x.title = 'Remove the ' + n + suffix + ' buy-in';
		const face = node('span', 'tdc-ring');
		face.innerHTML = TDCRing.svg();
		x.append(face);
		x.type = 'button';
		x.dataset.action = 'buyin-remove';
		x.dataset.buyin = b.buy_in_id;
		x.dataset.name = e.display_name;
		x.dataset.number = n + suffix;
		x.disabled = readOnly;
		x.setAttribute('aria-label', 'Remove the ' + n + suffix + ' buy-in of ' + e.display_name);
		cell.append(x);
		return cell;
	}

	// ─── Connecting a walk-in ───
	// Accounts whose names fit, from the entrant search with the walk-in's
	// name to start with; another name can be typed. Choosing one asks that
	// player (tdc_ask_to_connect); they accept or decline on their profile.
	function connectPicker(e) {
		const box = node('div', 'en-connect');
		const field = node('div', 'field');
		const id = 'connect-' + e.player_id;
		const label = node('label', null, 'Which player is ' + e.display_name + '?');
		label.htmlFor = id;
		const input = document.createElement('input');
		input.type = 'search';
		input.id = id;
		input.autocomplete = 'off';
		input.value = e.display_name;
		input.dataset.action = 'connect-search';
		field.append(label, input, node('div', 'hint', 'Players with an account. They are asked, and connected once they accept.'));
		const results = node('div', 'en-connect-results');
		box.append(field, results);

		let timer = null;
		input.addEventListener('input', () => {
			clearTimeout(timer);
			timer = setTimeout(() => connectSearch(e, input.value, results), 250);
		});
		connectSearch(e, input.value, results);
		return box;
	}

	let connectRun = 0;
	async function connectSearch(e, term, results) {
		const run = ++connectRun;
		if (term.trim().length < 2) { results.replaceChildren(); return; }

		const { data, error } = await supabaseClient.rpc('tdc_search_entrants', {
			p_tournament_id: tournamentId,
			p_query: term,
			p_limit: 20
		});
		if (run !== connectRun) return;
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }

		const accounts = (data || []).filter((p) => p.has_account);
		if (!accounts.length) {
			results.replaceChildren(node('p', 'muted', 'No player with an account by that name. Try another spelling.'));
			return;
		}

		results.replaceChildren(...accounts.map((p) => {
			const b = node('button', 'result');
			b.type = 'button';
			b.append(node('span', 'result-name', p.display_name));
			const sub = [];
			if (p.full_name && p.full_name !== p.display_name) sub.push(TDC.fullName(p.full_name, p.surname));
			if (p.already_in) sub.push('Already entered');
			if (sub.length) {
				const line = node('span', 'result-sub');
				sub.forEach((bit, i) => line.append(...(i ? [' · ', bit] : [bit])));
				b.append(line);
			}
			// Already entered: the server refuses it ("Remove one of the two
			// first"), so it is shown but not offered.
			b.disabled = !!p.already_in || readOnly;
			if (!b.disabled) {
				b.addEventListener('click', async () => {
					connecting = null;
					await write('Asking ' + p.display_name, () =>
						supabaseClient.rpc('tdc_ask_to_connect', {
							p_tournament_id: tournamentId,
							p_walk_in_player_id: e.player_id,
							p_account_player_id: p.id
						}), () => p.display_name + ' has been asked whether they are the walk-in "' + e.display_name + '".');
				});
			}
			return b;
		}));
	}

	// ─── Walk-ins from a list ───
	// One name per line, sent as they are: the server keeps letters only
	// (numbers, emoji and symbols off; "4 UV420" is UV), makes each word
	// start with a capital, joins a name given twice, and says which it
	// skipped and why (migration 20261128125413).
	els.walkinAdd.addEventListener('click', async () => {
		if (readOnly) return;
		const names = els.walkinNames.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
		if (!names.length) { TDC.status(els.status, 'Type or paste at least one name, one per line.', 'error'); return; }

		const done = await write('Adding walk-ins', () =>
			supabaseClient.rpc('tdc_add_walk_in_entrants', {
				p_tournament_id: tournamentId,
				p_names: names
			}), (rows) => {
			const list = rows || [];
			const added = list.filter((r) => r.player_id).length;
			const skipped = list.filter((r) => !r.player_id);
			let said = added === 1 ? 'Added 1 walk-in.' : 'Added ' + added + ' walk-ins.';
			if (skipped.length) said += ' Skipped: ' + skipped.map((r) => r.name + ' (' + r.skipped + ')').join(', ') + '.';
			return said;
		});
		if (done) els.walkinNames.value = '';
	});

	// A section each for Confirmed, Interested and Withdrawn (UV, 25 Nov),
	// each with its count; an empty one hidden. Within a section the rows
	// keep the server's order (seed, then name).
	function renderEntrants() {
		const playing = entrants.filter(inTheDraw).length;

		els.empty.hidden = !!entrants.length;
		els.seedActions.hidden = playing < 2 || readOnly;

		for (const group of els.rows.querySelectorAll('.en-group')) {
			const these = entrants.filter((e) => e.status === group.dataset.status);
			group.hidden = !these.length;
			group.querySelector('.badge').textContent = String(these.length);
			group.querySelector('.en-list').replaceChildren(...these.map(row));
		}
		wakeCrosses();

		// A status with no section would leave somebody off the page.
		const odd = entrants.filter((e) => !STATUS[e.status]);
		if (odd.length) {
			TDC.error(AREA, 'an entrant has a status this page has no section for, so they are not shown: '
				+ odd.map((e) => e.display_name + ' (' + e.status + ')').join(', '), null, els.status);
		}
	}

	// ─────────────────────────────────────────────────────────────────
	// How people get in
	//
	// The link to share. Who may enter, Paid also confirms and Visible to
	// public were set here until 5 Nov; they are on the Settings tab now
	// (tournament-settings.js; UV: each setting in one place).
	// ─────────────────────────────────────────────────────────────────

	async function renderEntrySettings() {
		els.entrySettings.hidden = readOnly;

		// The poster, which is the one page meant to be opened by somebody who
		// is not signed in. Shared by default (UV, 28 Nov); the hint below says
		// when the TD has hidden it, rather than letting them share a link to
		// an empty page.
		const url = await TDC.shortUrl(AREA, 'tournament', tournamentId, els.status);
		if (url) els.entryLink.value = url;
	}

	els.entryLink.addEventListener('focus', () => els.entryLink.select());

	// ─────────────────────────────────────────────────────────────────
	// Whether the link opens anything yet
	//
	// The link above opens the poster, shared by default since 28 Nov (UV)
	// and hidden only on the Poster settings page (tournament-poster-settings.js),
	// so the hint says where to share it again, rather than letting a TD share
	// a link to an empty page.
	// ─────────────────────────────────────────────────────────────────

	async function loadPoster() {
		const { data, error } = await supabaseClient.rpc('tdc_tournament_poster', {
			p_tournament_id: tournamentId
		});
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
		const row = (data || [])[0];
		els.entryLinkHint.textContent = row && row.is_public
			? 'Anyone can open this. Entering needs an account with a confirmed email address.'
			: 'The poster is hidden, so only the people running this tournament can open this. Share it again in Manage › Poster settings.';
	}

	// ─────────────────────────────────────────────────────────────────
	// Who runs it
	//
	// The director is created with the tournament and cannot be removed while
	// they are the only one, so this is mostly about referees and scorers —
	// which score_entry_mode now actually depends on.
	// ─────────────────────────────────────────────────────────────────

	async function loadRoleTypes() {
		const { data, error } = await supabaseClient
			.from('tbl_competition_role_types')
			.select('key, name, rank')
			.order('rank', { ascending: false });

		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
		els.officialRole.replaceChildren(
			...(data || []).map((r) => new Option(r.name, r.key)));
		// A referee is the one somebody usually wants to add; the director
		// already exists and a scorer is the narrower case.
		const ref = (data || []).find((r) => r.key === 'referee');
		if (ref) els.officialRole.value = ref.key;
	}

	async function loadOfficials() {
		const { data, error } = await supabaseClient.rpc('tdc_competition_officials', {
			p_tournament_id: tournamentId
		});
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		officials = data || [];
		renderOfficials();
		return true;
	}

	// The same row as an entrant's (UV, 25 Nov): the person with their role
	// under the name, and Remove beside it. Officials always have an account,
	// so the name always opens the profile. tdc_competition_officials sends
	// no picture path, so it is initials for now.
	function officialRow(o) {
		const card = node('div', 'ls-wait en-row');
		card.append(person(o.player_id, true, o.display_name, null, o.role_name));
		if (!readOnly) {
			const remove = node('button', 'btn btn-danger btn-sm', 'Remove');
			remove.type = 'button';
			remove.dataset.role = o.role_id;
			remove.dataset.name = o.display_name;
			remove.dataset.what = o.role_name;
			card.append(remove);
		}
		return card;
	}

	function renderOfficials() {
		els.officialRows.hidden = !officials.length;
		els.officialRows.replaceChildren(...officials.map(officialRow));
	}

	els.officialRows.addEventListener('click', (e) => {
		const button = e.target.closest('[data-role]');
		if (!button) return;
		if (!confirm(`Remove ${button.dataset.name} as ${button.dataset.what.toLowerCase()}?`)) return;
		write('Removing', () =>
			supabaseClient.rpc('tdc_remove_competition_role', { p_role_id: button.dataset.role }));
	});

	let officialRun = 0;
	async function searchOfficials(term) {
		const run = ++officialRun;
		if (term.trim().length < 2) { els.officialResults.replaceChildren(); return; }

		// The same search the entrant list uses: it is gated on running the
		// tournament and returns every player, which is right here too —
		// an official need not be entered in the thing they are running.
		const { data, error } = await supabaseClient.rpc('tdc_search_entrants', {
			p_tournament_id: tournamentId, p_query: term, p_limit: 20
		});
		if (run !== officialRun) return;
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }

		if (!data || !data.length) {
			els.officialResults.replaceChildren(node('p', 'muted', 'Nobody by that name.'));
			return;
		}

		els.officialResults.replaceChildren(...data.map((p) => {
			const b = node('button', 'result');
			b.type = 'button';
			b.append(node('span', 'result-name', p.display_name));

			const sub = [];
			if (p.full_name && p.full_name !== p.display_name) sub.push(TDC.fullName(p.full_name, p.surname));
			// A walk-in has no account, so they cannot sign in to score
			// anything. Worth saying before somebody appoints one as a scorer.
			if (!p.has_account) sub.push('Walk-in — cannot sign in');
			const held = officials.filter((o) => o.player_id === p.id).map((o) => o.role_name);
			if (held.length) sub.push('Already ' + held.join(', ').toLowerCase());
			if (sub.length) {
				const line = node('span', 'result-sub');
				sub.forEach((bit, i) => line.append(...(i ? [' · ', bit] : [bit])));
				b.append(line);
			}

			b.disabled = !p.has_account;
			if (p.has_account) {
				b.addEventListener('click', () => addOfficial(p.id, p.display_name));
			}
			return b;
		}));
	}

	async function addOfficial(playerId, name) {
		const role = els.officialRole.value;
		const done = await write(`Adding ${name}`, () =>
			supabaseClient.rpc('tdc_add_competition_role', {
				p_tournament_id: tournamentId,
				p_player_id: playerId,
				p_role: role
			}));
		if (done) {
			els.officialSearch.value = '';
			els.officialResults.replaceChildren();
			els.officialSearch.focus();
		}
	}

	let officialTimer = null;
	els.officialSearch.addEventListener('input', () => {
		clearTimeout(officialTimer);
		const term = els.officialSearch.value;
		officialTimer = setTimeout(() => searchOfficials(term), 250);
	});

	// ─── Writing ───
	// Every write goes through here: queued, never refused (TDC.writer), the
	// list read again once a burst of clicks has saved, and nothing swallowed
	// quietly. A failed write's re-read puts the screen back to what the
	// server holds, so it no longer shows what was clicked.
	//
	// Anything that caused a notification goes out once the burst is saved
	// rather than at the next page load. Not awaited: the person is waiting
	// on the list, not on somebody else's phone buzzing.
	const { write } = TDC.writer({
		area: AREA, status: els.status,
		reload: async () => {
			const ok = await loadEntrants();
			await loadOfficials();
			return ok;
		},
		after: () => TDC.flushPushes()
	});

	async function addEntrant(playerId, name) {
		const done = await write('Adding ' + name, () =>
			supabaseClient.rpc('tdc_add_entrant', {
				p_tournament_id: tournamentId,
				p_player_id: playerId,
				p_status: 'interested'
			}));
		if (done) {
			els.search.value = '';
			els.results.replaceChildren();
			els.search.focus();
		}
	}

	// ─── Seeding ───
	// The whole order, every time. Entrants are sorted by the seed showing in
	// their box, with anybody unseeded falling to the end in name order, and
	// that sorted list becomes seeds 1..n. Two people typing "3" cannot
	// therefore produce two number threes — the second one just sorts next to
	// the first and they come out 3 and 4.
	function currentOrder() {
		const typed = new Map();
		for (const input of els.rows.querySelectorAll('[data-action="seed"]')) {
			const raw = (input.value || '').trim();
			const n = raw === '' ? null : parseInt(raw, 10);
			typed.set(input.dataset.entrant, isNaN(n) ? null : n);
		}

		return entrants
			.filter(inTheDraw)
			.map((e) => ({ id: e.entrant_id, name: e.display_name, seed: typed.get(e.entrant_id) }))
			.sort((a, b) => {
				const as = a.seed == null ? Infinity : a.seed;
				const bs = b.seed == null ? Infinity : b.seed;
				if (as !== bs) return as - bs;
				return a.name.localeCompare(b.name);
			})
			.map((x) => x.id);
	}

	async function setSeeds(order, what) {
		await write(what, () =>
			supabaseClient.rpc('tdc_set_seeds', {
				p_tournament_id: tournamentId,
				p_order: order
			}));
	}

	// Fisher-Yates. A shuffle done by sorting on Math.random() is not uniform,
	// and a draw is the one place that matters.
	function shuffled(ids) {
		const a = ids.slice();
		for (let i = a.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a;
	}

	els.seedRandom.addEventListener('click', () => {
		const ids = entrants.filter(inTheDraw).map((e) => e.entrant_id);
		if (ids.length < 2) { TDC.status(els.status, 'Two entrants are needed before there is anything to seed.', ''); return; }
		setSeeds(shuffled(ids), 'Randomising');
	});

	// An empty list is how tdc_set_seeds is told to clear them all.
	els.seedClear.addEventListener('click', () => setSeeds([], 'Clearing seeds'));

	// ─── Row actions ───
	els.rows.addEventListener('change', (e) => {
		const control = e.target.closest('[data-action]');
		if (!control) return;
		const id = control.dataset.entrant;

		if (control.dataset.action === 'status') {
			write('Saving', () => supabaseClient.rpc('tdc_set_entrant', {
				p_entrant_id: id,
				p_status: control.value
			}));
			return;
		}

		if (control.dataset.action === 'paid') {
			write('Saving', () => supabaseClient.rpc('tdc_set_entrant', {
				p_entrant_id: id,
				p_paid: control.checked
			}));
			return;
		}

		if (control.dataset.action === 'buyin-paid') {
			write('Saving', () => supabaseClient.rpc('tdc_set_buy_in_paid', {
				p_buy_in_id: control.dataset.buyin,
				p_paid: control.checked
			}));
			return;
		}

		if (control.dataset.action === 'seed') {
			setSeeds(currentOrder(), 'Reseeding');
		}
	});

	els.rows.addEventListener('click', (e) => {
		// Connect opens (or closes) the picker under that walk-in's row.
		const connect = e.target.closest('[data-action="connect"]');
		if (connect) {
			connecting = connecting === connect.dataset.player ? null : connect.dataset.player;
			renderEntrants();
			if (connecting) {
				const input = document.getElementById('connect-' + connecting);
				if (input) { input.focus(); input.select(); }
			}
			return;
		}

		const cancel = e.target.closest('[data-action="connect-cancel"]');
		if (cancel) {
			write('Cancelling', () => supabaseClient.rpc('tdc_cancel_connect', {
				p_request_id: cancel.dataset.request
			}));
			return;
		}

		// Buy in again: recorded here, placed by the director on the draw.
		const again = e.target.closest('[data-action="buy-in"]');
		if (again) {
			const who = again.dataset.name;
			write('Saving', () => supabaseClient.rpc('tdc_add_buy_in', {
				p_entrant_id: again.dataset.entrant
			}), () => who + ' has bought in again. Put them on the draw by dragging their name onto a slot in Run the draw › Bracket.');
			return;
		}

		const undo = e.target.closest('[data-action="buyin-remove"]');
		if (undo) {
			if (!confirm(`Remove ${undo.dataset.name}'s ${undo.dataset.number} buy-in?\n\nThe draw is not changed.`)) return;
			write('Removing', () => supabaseClient.rpc('tdc_remove_buy_in', {
				p_buy_in_id: undo.dataset.buyin
			}));
			return;
		}

		const button = e.target.closest('[data-action="remove"]');
		if (!button) return;

		// Removing is not withdrawing: it takes the person out of the record
		// entirely, so it is worth one question.
		if (!confirm(`Take ${button.dataset.name} out of this tournament?\n\nTo keep them on the list but out of the draw, set their status to Withdrawn instead.`)) return;

		// Someone who has played is withdrawn and kept rather than deleted
		// (B6, 27 Nov): the server decides and says which.
		const who = button.dataset.name;
		write('Removing', () => supabaseClient.rpc('tdc_remove_entrant', {
			p_entrant_id: button.dataset.entrant
		}), (res) => res === 'withdrawn'
			? who + ' has played, so they are marked Withdrawn and kept in the draw\'s history.'
			: '');
	});

	// ─── Search ───
	let searchRun = 0;
	async function search(term) {
		const run = ++searchRun;
		if (term.trim().length < 2) { els.results.replaceChildren(); return; }

		const { data, error } = await supabaseClient.rpc('tdc_search_entrants', {
			p_tournament_id: tournamentId,
			p_query: term,
			p_limit: 20
		});
		if (run !== searchRun) return;   // a later keystroke has overtaken this one
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }

		if (!data || !data.length) {
			els.results.replaceChildren(node('p', 'muted',
				'Nobody by that name. Add them as a walk-in below.'));
			return;
		}

		els.results.replaceChildren(...data.map((p) => {
			const b = node('button', 'result');
			b.type = 'button';
			b.append(node('span', 'result-name', p.display_name));

			const sub = [];
			if (p.full_name && p.full_name !== p.display_name) sub.push(TDC.fullName(p.full_name, p.surname));
			if (!p.has_account) sub.push('Walk-in');
			if (p.already_in) sub.push('Already entered');
			if (sub.length) {
				const line = node('span', 'result-sub');
				sub.forEach((bit, i) => line.append(...(i ? [' · ', bit] : [bit])));
				b.append(line);
			}

			// Somebody already in the list is shown so the TD can see they are
			// there, rather than vanishing and reading as "not found".
			b.disabled = !!p.already_in;
			if (!p.already_in) {
				b.addEventListener('click', () => addEntrant(p.id, p.display_name));
			}
			return b;
		}));
	}

	let typingTimer = null;
	els.search.addEventListener('input', () => {
		clearTimeout(typingTimer);
		const term = els.search.value;
		typingTimer = setTimeout(() => search(term), 250);
	});

	// ─── Start ───
	TDCLoader.hold((async () => {
		const session = await TDC.requireSession(AREA);
		if (!session) return;

		if (!tournamentId) {
			TDC.error(AREA, 'no tournament in the address. Open this page from the tournament list.', null, els.status);
			return;
		}

		const tournament = await loadTournament();
		if (!tournament) return;

		// Settled before anything is drawn, so the controls are never offered
		// and then taken away. tdc_may_run_tournament asks
		// private.tdc_can_run_tournament directly — the same one place the
		// writes themselves ask, so the page and the database cannot disagree.
		// Reading it out of tdc_my_tournaments instead would miss a venue's
		// staff standing in for a director who went home, because that list
		// only holds tournaments you run or are entered in.
		const { data: mayRun, error } = await supabaseClient.rpc('tdc_may_run_tournament', {
			p_tournament_id: tournamentId
		});
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }

		// This page used to render read-only for anybody signed in. It cannot
		// any more: tdc_tournament_entrants is gated as of 21 Oct, because it
		// carries payment status and the TD's private notes, so a player now
		// gets an empty list — which would read as "nobody has entered yet".
		//
		// Sending them to the draw instead, which is the tab for somebody who
		// is in the tournament rather than running it. A player only lands here
		// from an old link or a typed address: the bar offers them no Entrants
		// tab (tournament-nav.js).
		if (!mayRun) {
			readOnly = true;
			TDCTournamentNav.open('draw');
			return;
		}

		await renderEntrySettings();
		await loadPoster();

		if (!await loadEntrants()) return;
		await loadRoleTypes();
		await loadOfficials();

		els.search.focus();
	})(), 'Entrants');

	// Shown again as a tab (tournament-nav.js): read again in place.
	return {
		refresh: () => {
			if (readOnly || !tournamentId) return;
			(async () => {
				await loadTournament();
				await renderEntrySettings();
				await loadPoster();
				await loadEntrants();
				await loadOfficials();
			})().catch((err) => TDC.error(AREA, 'the entrants could not be read again.', err, els.status));
		}
	};
});
