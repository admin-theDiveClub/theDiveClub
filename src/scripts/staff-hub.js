// The staff page (/staff/; 8 Dec, docs/design/new-ui.md §6): Scan or search.
// Both land on the person's card: their picture and names, then the person
// screen's Staff section (parts/person.js), a row a tool, each opening its
// screen on the same card:
//   Verify ID               the document as choice buttons, its number typed
//                           from the document in hand, a passport's country by
//                           search (tdc_verify_identifier: staff never see the
//                           number on file)
//   Add or remove credits   the balance, Add or Remove, how many, a reason
//                           (tdc_staff_adjust_credits: owners and admins; for
//                           other staff the row shows the balance and no more)
//   Redeem a code           a cash code for this player (tdc_redeem_code)
//   Link to an account      a walk-in's record joined to an account, or from
//                           an account a walk-in record found and joined
//                           (tdc_staff_link_account)
//   Their orders            their open orders here, each opening on Orders
// A new walk-in is the search's own offer, under its results (the New walk-in
// card: tdc_create_walk_in; then their card, where the ID is verified). Redeem
// codes are generated on a card and printed from it, and an owner or admin
// voids one there. The old pages for each (Verify, Walk-in, Link, Credits,
// Codes) forward here. Orders, Top-ups and Verifications stay pages.
//
// Every write is the function the old page called, with today's permissions:
// the database decides again each time, and its refusal is said on the card.
// After every write the person is read again (CLAUDE.md §5.6).
//   /staff/?p=<player id>   opens on that person
//   /staff/?walk-in         opens the New walk-in card
//   /staff/?codes           opens the codes card
// Needs: supabaseClient.js, tdc.js, staff-common.js, parts/common.js, card.js,
// person.js (parts.css), account-card.js (the countries), qr-scan.js.

TDCLoader.hold((async () => {
	const AREA = 'Staff';
	const el = (id) => document.getElementById(id);
	const els = {
		lineEl: el('venue-line'), fieldEl: el('venue-field'), selectEl: el('venue-select'), statusEl: el('status-msg'),
		area: el('staff-area'), scan: el('staff-scan'), search: el('staff-search'), print: el('staff-print'),
		codes: el('codes-tile'), prices: el('prices-tile'), board: el('board-tile'), points: el('points-tile'), titles: el('titles-tile'), events: el('events-tile'), officials: el('officials-tile')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'the staff page is missing expected elements: ' + missing.join(', '));
		return;
	}
	const adminTiles = [...document.querySelectorAll('#staff-area .tile-admin')];

	const session = await TDC.requireSession(AREA);
	if (!session) return;
	const roles = await TDCStaff.loadVenues(AREA, session.user.id, els);
	if (!roles) return;
	els.area.hidden = false;
	TDCCard.area = AREA;

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const venue = () => els.selectEl.value;
	const roleHere = () => (roles.find((r) => r.venue_id === venue()) || {}).role;
	const adminHere = () => ['owner', 'admin'].includes(roleHere());
	const status = () => TDCCard.els.status;
	const credits = (n) => n + (n === 1 ? ' credit' : ' credits');
	const TYPE = { member: 'Member', walk_in: 'Walk-in', guest: 'Guest' };
	const COLUMNS = 'id, display_name, first_name, last_name, player_type, user_id, avatar_path';

	// ─── The tiles: what each role may open (the database checks again) ───
	const showTiles = () => {
		for (const t of adminTiles) t.hidden = !adminHere();
		els.board.hidden = roleHere() !== 'owner';
		els.points.hidden = els.board.hidden;
	};
	els.selectEl.addEventListener('change', showTiles);
	showTiles();
	// The title ladder, approving coaches and officials, and every event are the whole platform's,
	// so they follow The Dive Club's owner rather than the venue chosen above (the database decides).
	if (roles.some((r) => r.role === 'owner')) {
		const { data: canEdit, error } = await supabaseClient.rpc('tdc_can_edit_titles');
		if (error) TDC.error(AREA, 'could not check who may open Titles, Coaches and officials, and Events.', error, els.statusEl);
		else els.titles.hidden = els.officials.hidden = els.events.hidden = !canEdit;
	}
	// What a credit costs is set on the Add credits card itself (credits-card.js, Pricing)
	els.prices.addEventListener('click', (e) => { e.preventDefault(); TDCCredits.open({ venueId: venue() }); });

	// ─── Search: the add box, a new walk-in its own offer ───
	const sub = (p) => {
		const words = TDC.fullNameOf(p.first_name, p.last_name);
		words.append((words.childNodes.length ? ' · ' : '') + [TYPE[p.player_type] || p.player_type, p.user_id ? 'has an account' : 'no account'].join(' · '));
		return words;
	};
	const asRow = (p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name, sub: sub(p), value: p });
	const plus = () => { const s = node('span', 'mg-face staff-plus'); s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'; return s; };
	async function findPlayers(term, options) {
		const { data, error } = await TDCStaff.searchPlayers(term, options);
		if (error) throw error;
		return data.map(asRow);
	}
	const search = TDCParts.addBox({
		id: 'staff-player-search', label: 'Find a player', placeholder: 'Name or surname',
		find: (term) => findPlayers(term),
		offer: (typed) => ({ pic: plus(), name: 'Add “' + typed + '” as a walk-in', sub: 'Somebody with no account', value: { add: typed }, cls: 'staff-offer' }),
		onPick: (v, b) => (v.add ? walkInCard(v.add) : openPerson(v.id, b)),
		onError: (e) => TDC.error(AREA, 'the player search failed.', e, els.statusEl)
	});
	els.search.append(search.el);

	// ─── Scan: a player's link opens their card here; any other link as before ───
	const PLAYER_LINK = /^\/players\/?\?(?:[^#]*&)?p=([0-9a-f-]{36})(?:[&#]|$)/i;
	els.scan.addEventListener('click', () => TDCScan.open({
		onPath: (path) => {
			const m = PLAYER_LINK.exec(path);
			if (m) { openPerson(m[1], els.scan); return true; }
			// A short link (thediveclub.org/<code>): the database says where it goes
			if (!/^\/[A-Za-z0-9-]{1,210}\/?$/.test(path)) return false;
			TDC.busy(els.scan, (async () => {
				const { data, error } = await supabaseClient.rpc('tdc_resolve_short_code', { p_code: path.replace(/\//g, '') });
				if (error) { TDC.showSupabaseError(AREA, error, els.statusEl); return; }
				const to = data && data.path;
				const who = to ? PLAYER_LINK.exec(to) : null;
				if (who) await openPerson(who[1], els.scan);
				else if (to && to.startsWith('/') && !to.startsWith('//')) location.assign(to);
				else TDC.error(AREA, 'that code goes nowhere.', data, els.statusEl);
			})(), els.statusEl);
			return true;
		}
	}));

	// ─── The person's card ───
	let who = null;   // { player (their row), verified, balance, orders (open, here) }
	async function readPerson(id) {
		const [row, profile, balance, orders] = await Promise.all([
			supabaseClient.from('tbl_players').select(COLUMNS).eq('id', id).maybeSingle(),
			supabaseClient.rpc('tdc_player_profile', { p_player_id: id }),
			supabaseClient.rpc('tdc_staff_credit_balance', { p_venue_id: venue(), p_player_id: id }),
			supabaseClient.rpc('tdc_staff_orders', { p_venue_id: venue() })
		]);
		for (const r of [row, profile, balance, orders]) if (r.error) throw r.error;
		if (!row.data) throw new Error('that player was not found.');
		return {
			player: row.data, verified: !!(profile.data && profile.data.player && profile.data.player.verified), balance: balance.data,
			orders: ((orders.data && orders.data.orders) || []).filter((o) => o.player_id === id)
		};
	}
	function personPage() {
		const p = who.player, page = node('div', 'staff-person');
		const full = [p.first_name, p.last_name].filter(Boolean).join(' ');
		const guest = p.player_type === 'guest';   // a guest never holds credits: their host pays
		page.append(
			TDCPerson.head({ display_name: p.display_name, avatar_path: p.avatar_path, badge: false,
				full_name: [full, TYPE[p.player_type] || p.player_type, p.user_id ? 'has an account' : 'no account'].filter(Boolean).join(' · ') }),
			...TDCPerson.sections({ staff: {
				verified: who.verified,
				credits: guest ? false : who.balance, adjust: adminHere(),
				redeem: !guest,
				// Linking is an owner's or admin's (the database refuses plain staff: audit B4, 8 Dec)
				link: adminHere(),
				linked: !!p.user_id, linkWords: p.user_id ? 'Link a walk-in record' : 'Link to an account', linkNow: p.user_id ? '' : 'No account',
				orders: who.orders.length
			} }, (role, action) => SCREENS[action]())
		);
		return page;
	}
	// The person's own screen: opened (dir null), or turned back to after a tool
	function showPerson(dir, said) {
		const page = personPage();
		if (dir == null) TDCCard.open(who.player.display_name, page, null);
		else TDCCard.turn(who.player.display_name, page, dir);
		if (said) TDC.status(status(), said, 'success');
	}
	async function openPerson(id, from) {
		TDC.status(els.statusEl, '', '');
		try { who = await TDC.busy(from || els.search, readPerson(id), els.statusEl); }
		catch (e) { TDC.showSupabaseError(AREA, e, els.statusEl); return; }
		showPerson(null);
	}
	// A tool's write: the function called, a refusal said on the card; then the
	// person read again (next: whose card it now is, when a link joined two
	// records) and their screen shown with what happened. The card stays up.
	async function keep(run, said, next) {
		let answer;
		try { answer = await run(); }
		catch (e) { TDC.showSupabaseError(AREA, e, status()); return false; }
		try { who = await readPerson(next ? next(answer) : who.player.id); }
		catch (e) { TDC.error(AREA, 'the change was made, but the player could not be read again. Find them again.', e, status()); return false; }
		showPerson(-1, typeof said === 'function' ? said(answer) : said);
		return false;
	}
	// A tool's screen: its controls, Back to the person, Save
	function screen(title, page, save) {
		page.tdcBack = () => showPerson(-1);
		page.tdcSave = save;
		TDCCard.turn(title, page, 1);
	}

	// A document: its kind as choice buttons, its number, a passport's country
	// by search. none: a third choice, for a walk-in who gives no document.
	function documentPart(none) {
		let kind = none ? '' : 'sa_id', country = '';
		const number = TDCParts.input('text', '', { autocomplete: 'off', inputmode: 'numeric' });
		const numberField = TDCParts.field('ID number', number);
		const chosen = node('p', 'mg-account-sub');
		const find = TDCParts.addBox({
			label: 'Issuing country', placeholder: 'Search for the country', none: 'No country by that name.',
			find: async (term) => TDCAccount.countries().filter((c) => c.name.toLowerCase().includes(term.toLowerCase()) || c.code === term.toUpperCase()).slice(0, 8)
				.map((c) => ({ name: c.name, sub: c.code, value: c })),
			onPick: (c) => { country = c.code; chosen.textContent = c.name + ' (' + c.code + ')'; find.reset(); TDC.cardResize(TDCCard.dlg, () => {}); }
		});
		const countryField = node('div', 'mg-account-country');
		countryField.append(find.el, chosen);
		const show = () => {
			numberField.hidden = !kind;
			countryField.hidden = kind !== 'passport';
			numberField.querySelector('label').textContent = kind === 'passport' ? 'Passport number' : 'ID number';
			number.inputMode = kind === 'passport' ? 'text' : 'numeric';
		};
		const kinds = TDCParts.choices((none ? [['', 'None']] : []).concat([['sa_id', 'South African ID'], ['passport', 'Passport']]), kind,
			(k) => { kind = k; TDC.cardResize(TDCCard.dlg, show); }, 'ID document');
		show();
		const el = node('div', 'staff-document');
		el.append(kinds.el, numberField, countryField);
		// What was given, or the words of what is missing
		const read = () => {
			if (!kind) return { kind: '' };
			if (!number.value.trim()) return { error: 'Type the number from the document.' };
			if (kind === 'passport' && !country) return { error: 'Search for the passport’s issuing country and pick it.' };
			return { kind, number: number.value.trim(), country: kind === 'passport' ? country : null };
		};
		return { el, read, number };
	}

	const SCREENS = {
		verify() {
			const page = node('div', 'mg-entry-set'), doc = documentPart(false);
			page.append(node('p', 'hint', 'Type the number from the document in your hand. The database checks it against what the player gave; you never see theirs.'), doc.el);
			screen('Verify ID', page, () => {
				const d = doc.read();
				if (d.error) { TDC.status(status(), d.error, 'error'); return false; }
				return keep(() => TDCCard.call('tdc_verify_identifier', {
					p_venue_id: venue(), p_player_id: who.player.id, p_kind: d.kind, p_value_from_document: d.number, p_issuing_country: d.country
				}), who.player.display_name + ' is verified.');
			});
		},
		credits() {
			const page = node('div', 'mg-entry-set');
			// One key for this screen: trying again after a lost answer cannot adjust twice
			const key = crypto.randomUUID();
			const way = TDCParts.choices([['add', 'Add'], ['remove', 'Remove']], 'add', null, 'Add or remove');
			const amount = TDCParts.input('number', '', { min: '1', step: '1', inputmode: 'numeric' });
			const reason = TDCParts.input('text', '', { autocomplete: 'off', maxlength: '200' });
			page.append(TDCParts.facts([['Balance', credits(who.balance)]]), way.el, TDCParts.field('Credits', amount),
				TDCParts.field('Reason', reason, 'Kept with the adjustment, e.g. "Refund for a cancelled booking".'));
			screen('Add or remove credits', page, () => {
				const n = parseInt(amount.value, 10), why = reason.value.trim();
				if (!Number.isInteger(n) || n <= 0) { TDC.status(status(), 'Enter a whole number of credits, more than zero.', 'error'); return false; }
				if (why.length < 3) { TDC.status(status(), 'Give a reason for the adjustment (at least 3 characters).', 'error'); return false; }
				return keep(() => TDCCard.call('tdc_staff_adjust_credits', {
					p_venue_id: venue(), p_player_id: who.player.id, p_amount: way.value === 'remove' ? -n : n, p_reason: why, p_idempotency_key: key
				}), (balance) => credits(n) + (way.value === 'remove' ? ' removed' : ' added') + '. Balance: ' + balance + '.');
			});
		},
		redeem() {
			const page = node('div', 'mg-entry-set');
			const code = TDCParts.input('text', '', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
			page.append(TDCParts.field('Code', code, 'A printed cash code. Its credits land on ' + who.player.display_name + '’s balance here.'));
			screen('Redeem a code', page, () => {
				if (!code.value.trim()) { TDC.status(status(), 'Enter the code.', 'error'); return false; }
				return keep(() => TDCCard.call('tdc_redeem_code', { p_venue_id: venue(), p_code: code.value.trim(), p_player_id: who.player.id }),
					(rows) => { const r = (rows || [])[0]; return (r ? credits(r.credits_added) : 'Credits') + ' added. Balance: ' + (r ? r.new_balance : '?') + '.'; });
			});
		},
		// From a walk-in: the account their record joins. From an account: the
		// walk-in record that joins it. Either way one record is left, holding
		// both histories and the login; the database answers with its id (the
		// walk-in's row is the one kept), and the card turns to it.
		link() {
			const mine = who.player, fromAccount = !!mine.user_id;
			const page = node('div', 'mg-entry-set'), chosen = node('div', 'staff-chosen');
			let other = null;
			const find = TDCParts.addBox({
				label: fromAccount ? 'Their walk-in record' : 'Their account', placeholder: 'Name or surname',
				none: fromAccount ? 'No walk-in record by that name.' : 'No account by that name.',
				find: (term) => findPlayers(term, fromAccount ? { linked: false, types: ['walk_in', 'guest'] } : { linked: true }),
				onPick: (p) => {
					other = p;
					find.reset();
					TDC.cardResize(TDCCard.dlg, () => {
						const walkIn = fromAccount ? p : mine, account = fromAccount ? mine : p;
						chosen.replaceChildren(TDCParts.person(TDCParts.face(p.avatar_path, p.display_name), p.display_name, sub(p)),
							node('p', 'hint', walkIn.display_name + '’s walk-in record joins ' + account.display_name + '’s account, which keeps its matches and credits. It cannot be undone here.'));
						TDCCard.els.save.hidden = false;
					});
				},
				onError: (e) => TDC.error(AREA, 'the player search failed.', e, status())
			});
			page.append(find.el, chosen);
			screen(fromAccount ? 'Link a walk-in record' : 'Link to an account', page, () => {
				if (!other) { TDC.status(status(), 'Search for the other record and pick it.', 'error'); return false; }
				const walkIn = fromAccount ? other : mine, account = fromAccount ? mine : other;
				return keep(() => TDCCard.call('tdc_staff_link_account', { p_venue_id: venue(), p_walk_in_player_id: walkIn.id, p_account_player_id: account.id }),
					'Linked. ' + account.display_name + '’s account now holds the walk-in record.', (kept) => kept || walkIn.id);
			});
			TDCCard.els.save.hidden = true;   // until the other record is picked
		},
		orders() {
			const page = node('div', 'mg-account-rows');
			if (!who.orders.length) page.append(node('p', 'muted', 'No open orders here.'));
			for (const o of who.orders) {
				const said = { placed: 'Placed', preparing: 'Being made', ready: 'Ready' }[o.status] || o.status;
				page.append(TDCParts.openRow('Order ' + o.label, said + ' · ' + credits(o.total_credits), () => { location.assign('/staff/orders/?order=' + encodeURIComponent(o.id)); }, 'order'));
			}
			page.append(node('p', 'hint', 'Open orders at this venue. Collected and cancelled ones are not listed here.'));
			screen('Their orders', page, null);
		}
	};

	// ─── A new walk-in or guest (the search's offer) ───
	function walkInCard(typed) {
		const page = node('div', 'mg-entry-set');
		let host = null;
		const type = TDCParts.choices([['walk_in', 'Walk-in'], ['guest', 'Guest']], 'walk_in', (k) => TDC.cardResize(TDCCard.dlg, () => { hostBox.hidden = k !== 'guest'; }), 'Walk-in or guest');
		const hostBox = node('div', 'staff-host'), hostSaid = node('div', 'staff-chosen');
		const hostFind = TDCParts.addBox({
			label: 'Whose guest', placeholder: 'Name or surname',
			find: (term) => findPlayers(term),
			onPick: (p) => { host = p; hostFind.reset(); TDC.cardResize(TDCCard.dlg, () => hostSaid.replaceChildren(TDCParts.person(TDCParts.face(p.avatar_path, p.display_name), p.display_name, sub(p)))); },
			onError: (e) => TDC.error(AREA, 'the player search failed.', e, status())
		});
		hostBox.append(hostFind.el, hostSaid);
		hostBox.hidden = true;
		const display = TDCParts.input('text', typed || '', { autocomplete: 'off', maxlength: '60' });
		const first = TDCParts.input('text', '', { autocomplete: 'off' });
		const last = TDCParts.input('text', '', { autocomplete: 'off' });
		const phone = TDCParts.input('tel', '', { autocomplete: 'off' });
		const email = TDCParts.input('email', '', { autocomplete: 'off' });
		const doc = documentPart(true);
		page.append(type.el, hostBox, TDCParts.field('Display name', display), TDCParts.field('First name', first), TDCParts.field('Surname', last),
			TDCParts.heading('ID document'), doc.el, TDCParts.field('Phone', phone), TDCParts.field('Email', email));
		TDCCard.open('New walk-in', page, () => {
			const name = display.value.trim(), d = doc.read();
			if (!name) { TDC.status(status(), 'Enter a display name.', 'error'); display.focus(); return false; }
			if (type.value === 'guest' && !host) { TDC.status(status(), 'Search for whose guest this is and pick them.', 'error'); return false; }
			if (d.error) { TDC.status(status(), d.error + ' Or set the document to None.', 'error'); return false; }
			return (async () => {
				let id;
				try {
					id = await TDCCard.call('tdc_create_walk_in', {
						p_venue_id: venue(), p_display_name: name, p_first_name: first.value.trim() || null, p_last_name: last.value.trim() || null,
						p_player_type: type.value, p_guest_of_player_id: type.value === 'guest' ? host.id : null,
						p_sa_id: d.kind === 'sa_id' ? d.number : null, p_passport: d.kind === 'passport' ? d.number : null, p_passport_country: d.kind === 'passport' ? d.country : null,
						p_phone: phone.value.trim() || null, p_email: email.value.trim() || null
					});
				} catch (e) { TDC.showSupabaseError(AREA, e, status()); return false; }
				if (!id) { TDC.error(AREA, 'the player was not made (no id came back).', null, status()); return false; }
				// Their card, where the ID they gave is verified
				try { who = await readPerson(id); }
				catch (e) { TDC.error(AREA, name + ' was added, but their card could not be read. Find them by name.', e, status()); return false; }
				search.reset();
				showPerson(1, name + ' added.' + (d.kind ? ' Verify their ID now.' : ''));
				return false;
			})();
		});
	}

	// ─── Redeem codes: generated on a card and printed from it; an owner or admin voids one ───
	function codesPage() {
		const page = node('div', 'mg-entry-set');
		const each = TDCParts.input('number', '', { min: '1', step: '1', inputmode: 'numeric' });
		const count = TDCParts.input('number', '1', { min: '1', max: '200', step: '1', inputmode: 'numeric' });
		const note = TDCParts.input('text', '', { autocomplete: 'off', maxlength: '200', placeholder: 'e.g. Till printout, 25 Sep' });
		const days = TDCParts.input('number', '', { min: '1', step: '1', inputmode: 'numeric' });
		page.append(TDCParts.field('Credits each', each), TDCParts.field('How many codes', count, '1 to 200.'), TDCParts.field('Note', note),
			TDCParts.field('Expire after (days)', days, 'Left empty, they never expire.'));
		if (adminHere()) page.append(TDCParts.heading('Owner or admin'), TDCParts.openRow('Void a code', '', voidScreen, 'void'));
		page.tdcSave = () => {
			const n = parseInt(each.value, 10), q = parseInt(count.value, 10), d = days.value.trim() ? parseInt(days.value, 10) : null;
			if (!Number.isInteger(n) || n < 1) { TDC.status(status(), 'Enter how many credits each code is worth.', 'error'); return false; }
			if (!Number.isInteger(q) || q < 1 || q > 200) { TDC.status(status(), 'Enter how many codes to generate (1 to 200).', 'error'); return false; }
			if (days.value.trim() && (!Number.isInteger(d) || d < 1)) { TDC.status(status(), 'Enter a whole number of days, or leave it empty.', 'error'); return false; }
			const expires = d ? new Date(Date.now() + d * 86400000).toISOString() : null;
			return (async () => {
				let rows;
				try { rows = await TDCCard.call('tdc_generate_redeem_codes', { p_venue_id: venue(), p_credits: n, p_quantity: q, p_note: note.value.trim() || null, p_expires_at: expires }); }
				catch (e) { TDC.showSupabaseError(AREA, e, status()); return false; }
				codesMade(rows || [], n, note.value.trim(), expires);
				return false;
			})();
		};
		return page;
	}
	function codesCard() {
		const page = codesPage();
		TDCCard.open('Redeem codes', page, page.tdcSave);
	}
	// The codes just made: shown once, printed from here
	function codesMade(rows, n, note, expires) {
		const page = node('div', 'staff-codes'), list = node('div', 'code-list');
		list.append(...rows.map((r) => {
			const item = node('div', 'code-item');
			item.append(node('div', 'code-value', r.code), node('div', 'code-value-credits', credits(n)));
			return item;
		}));
		const bits = [rows.length + (rows.length === 1 ? ' code' : ' codes'), credits(n) + ' each'];
		if (expires) bits.push('expires ' + new Date(expires).toLocaleDateString());
		if (note) bits.push(note);
		page.tdcBack = () => TDCCard.turn('Redeem codes', codesPage(), -1);
		const print = node('button', 'btn btn-primary', 'Print this list');
		print.type = 'button';
		print.dataset.noDots = '';
		// The page's own print block carries the list (a pop-up card prints one screen of it at most)
		print.addEventListener('click', () => {
			els.print.replaceChildren(node('p', 'staff-print-head', bits.join(' · ')), list.cloneNode(true));
			document.documentElement.classList.add('staff-printing');
			window.addEventListener('afterprint', () => document.documentElement.classList.remove('staff-printing'), { once: true });
			window.print();
		});
		page.append(node('p', 'staff-codes-said', bits.join(' · ')),
			node('p', 'hint', 'These codes are shown once. They are not kept anywhere as plain text, so if this list is lost, its credits can no longer be redeemed.'),
			list, print);
		TDCCard.turn('New codes', page, 1);
	}
	function voidScreen() {
		const page = node('div', 'mg-entry-set');
		const code = TDCParts.input('text', '', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
		page.append(TDCParts.field('Code to void', code, 'For a code printed in error or lost before use. One already redeemed cannot be voided.'));
		page.tdcBack = () => TDCCard.turn('Redeem codes', codesPage(), -1);
		page.tdcSave = () => {
			if (!code.value.trim()) { TDC.status(status(), 'Enter the code to void.', 'error'); return false; }
			return (async () => {
				try { await TDCCard.call('tdc_void_redeem_code', { p_venue_id: venue(), p_code: code.value.trim() }); }
				catch (e) { TDC.showSupabaseError(AREA, e, status()); return false; }
				code.value = '';
				TDC.status(status(), 'Code voided.', 'success');
				return false;
			})();
		};
		TDCCard.turn('Void a code', page, 1);
	}
	els.codes.addEventListener('click', (e) => { e.preventDefault(); codesCard(); });

	// ─── Opened on something (an old page's forward, a link from another page) ───
	const asked = new URLSearchParams(location.search);
	if (asked.get('p')) await openPerson(asked.get('p'), els.search);
	else if (asked.has('walk-in')) walkInCard('');
	else if (asked.has('codes')) codesCard();
})(), 'Staff');
