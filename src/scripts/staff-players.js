// The Dive Club's owner: every player on the site (/staff/players/; UV, 20 Dec: "create a
// new staff page for player management (just like event management). In this page, keep a
// section for players which may be duplicates or players who are marked as walk-ins but may
// have accounts"; "I need to be able to connect walk-ins to accounts from here").
//
// A search at the top; Check these, the pairs who may be one person, a walk-in beside an
// account first; Everyone, folded, a row each as the Events table, the search filtering it
// (UV). A pair's card: Ask them ("Is this you?", in the walk-in's latest tournament), Link
// now (the merge, asked first), Not the same person (kept: the pair never comes back).
// A walk-in dragged onto another walk-in joins them, the one dropped onto kept (UV); onto an
// account it is Link now (UV). Drag only, no "Join into" on a card (UV). The drag is the
// tournament page's (competition.js, "Dragging places on the draw"): a mouse moves 6px, a
// finger holds 350ms; a ghost follows; what it would land on is outlined green.
// Reads: tdc_owner_players, tdc_owner_player_pairs (20261220114103), the site owner alone;
// the search is the site's one (tdc_search_players). Writes: tdc_ask_to_connect,
// tdc_staff_link_account, tdc_owner_join_walk_ins, tdc_owner_not_same; after each, both
// read again.
// A deleted player (B9, 1 Jan 2027) is in Everyone as Deleted, found by the search here though
// the site's search leaves them out; their card has Remove the name (UV: the site owner, on
// request; asked first), which makes them "Deleted player" in match histories too
// (tdc_owner_remove_name).
// Needs: supabaseClient.js, tdc.js, parts/common.js, card.js (parts.css), staff.css.

TDCLoader.hold((async () => {
	const AREA = 'StaffPlayers';
	const box = document.getElementById('players'), statusEl = document.getElementById('status-msg');
	if (!box || !statusEl) {
		TDC.error(AREA, 'the page is missing its lists or its status line.');
		return;
	}
	if (!(await TDC.requireSession(AREA))) return;
	TDCCard.area = AREA;

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const some = (n, word, many) => n.toLocaleString('en-ZA') + ' ' + (n === 1 ? word : many || word + 's');
	const TYPE = { member: 'Member', walk_in: 'Walk-in', guest: 'Guest' };
	const kind = (p) => (p.deleted_at ? 'Deleted' : p.has_account ? 'Account' : TYPE[p.player_type] || p.player_type);
	const walkIn = (p) => !p.has_account && (p.player_type === 'walk_in' || p.player_type === 'guest');
	const lastPlayed = (p) => (p.last_played ? TDC.when.date(p.last_played) : '');

	let people = new Map(), pairs = [], found = null;   // found: the search's ids, or null for everybody

	// ─── The search, filtering Everyone ───
	const searchIn = TDCParts.input('search', '', { placeholder: 'Name or surname', autocomplete: 'off', enterkeyhint: 'search' });
	const searchField = TDCParts.field('Find a player', searchIn);
	const pairsBox = node('div', 'staff-pairs-box');
	const everyone = node('details', 'set-group staff-everyone');
	const everyoneHead = node('summary');
	const everyoneTitle = node('h2', null, 'Everyone');
	everyoneHead.append(everyoneTitle);
	const everyoneBody = node('div');
	everyone.append(everyoneHead, everyoneBody);
	box.replaceChildren(searchField, pairsBox, everyone);

	let searchTimer = 0, searchAsked = 0;
	searchIn.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(search, 250);
	});
	async function search() {
		const term = searchIn.value.trim(), asked = ++searchAsked;
		if (term.length < 2) { found = null; everyone.open = false; drawEveryone(); return; }
		const { data, error } = await TDC.busy(searchField, supabaseClient.rpc('tdc_search_players', { p_query: term, p_limit: 50 }), statusEl);
		if (asked !== searchAsked) return;   // a later search has started
		if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
		found = new Set((data || []).map((p) => p.id));
		// The site's search leaves deleted players out; here they are found by their names
		const words = term.toLowerCase();
		for (const p of people.values()) {
			if (p.deleted_at && [p.display_name, p.first_name, p.last_name, [p.first_name, p.last_name].filter(Boolean).join(' ')]
				.some((n) => n && n.toLowerCase().includes(words))) found.add(p.id);
		}
		everyone.open = true;
		drawEveryone();
	}

	// ─── The reads ───
	async function load() {
		const [all, close] = await TDC.busy(box, Promise.all([supabaseClient.rpc('tdc_owner_players'), supabaseClient.rpc('tdc_owner_player_pairs')]), statusEl);
		if (all.error) { TDC.showSupabaseError(AREA, all.error, statusEl); return; }
		if (close.error) { TDC.showSupabaseError(AREA, close.error, statusEl); return; }
		people = new Map((all.data || []).map((p) => [p.id, p]));
		pairs = (close.data || []).filter((r) => {
			if (people.has(r.a_id) && people.has(r.b_id)) return true;
			TDC.error(AREA, 'a pair names a player the list does not have.', r, statusEl);
			return false;
		});
		drawPairs();
		drawEveryone();
	}

	// A person as a pair shows them: picture, name, and what they are
	function personOf(p, more) {
		const el = TDCParts.person(TDCParts.face(p.avatar_path, p.display_name, { lazy: true }), p.display_name,
			TDCParts.under(p, kind(p), p.events ? some(p.events, 'event') : 'no events', more));
		el.dataset.player = p.id;
		if (walkIn(p)) el.dataset.drag = '';
		return el;
	}

	// ─── Check these ───
	function drawPairs() {
		const head = node('h2', null, 'Check these');
		if (!pairs.length) { pairsBox.replaceChildren(head, node('p', 'muted', 'Nobody looks like anybody else.')); return; }
		const list = node('div', 'staff-pairs');
		list.append(...pairs.map((r) => {
			const row = node('div', 'staff-pair');
			row.tabIndex = 0;
			row.setAttribute('role', 'button');
			const a = people.get(r.a_id), b = people.get(r.b_id);
			row.setAttribute('aria-label', a.display_name + ' and ' + b.display_name);
			row.append(personOf(a), node('span', 'staff-pair-mark', '~'), personOf(b));
			row.addEventListener('click', () => pairCard(r));
			row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pairCard(r); } });
			return row;
		}));
		pairsBox.replaceChildren(head, node('p', 'hint', 'Hold a walk-in and drop it on the same person.'), list);
	}

	// ─── Everyone: the Events table's rows and look (staff.css, .staff-events) ───
	function drawEveryone() {
		const shown = [...people.values()].filter((p) => !found || found.has(p.id));
		everyoneTitle.textContent = found ? 'Everyone · ' + some(shown.length, 'found', 'found') : 'Everyone · ' + people.size.toLocaleString('en-ZA');
		if (!shown.length) { everyoneBody.replaceChildren(node('p', 'muted', found ? 'Nobody by that name.' : 'Nobody yet.')); return; }
		const wrap = node('div', 'table-scroll'), t = node('table', 'tdc-table staff-events staff-players');
		const top = node('tr');
		top.append(node('td'), ...['Player', 'Events', 'Last played', 'Made by'].map((w) => { const h = node('th', null, w); h.scope = 'col'; return h; }));
		const thead = node('thead'), body = node('tbody');
		thead.append(top);
		body.append(...shown.map(row));
		t.append(thead, body);
		t.setAttribute('aria-label', 'Everyone');
		wrap.append(t);
		everyoneBody.replaceChildren(wrap);
	}
	function row(p) {
		const tr = node('tr');
		tr.dataset.player = p.id;
		if (walkIn(p)) tr.dataset.drag = '';
		const cell = (cls, ...parts) => { const c = node('td', cls); c.append(...parts.filter(Boolean)); return c; };
		const pic = node('span', 'staff-event-pic');
		pic.append(TDCParts.face(p.avatar_path, p.display_name, { lazy: true }));
		const name = node('button', 'staff-event-name', p.display_name);
		name.type = 'button';
		name.dataset.noDots = '';
		tr.append(
			cell('is-pic', pic),
			cell('is-name', name, node('span', 'sub', kind(p))),
			cell('is-venue', p.events ? some(p.events, 'event') : 'No events'),
			cell('is-date', lastPlayed(p) || '–'),
			cell('is-owner', p.has_account ? 'Signed up' : p.made_by || '–')
		);
		tr.addEventListener('click', () => personCard(p));
		return tr;
	}

	// ─── The cards ───
	// One side of a pair, or one person: picture, name, and what they have done
	function sideOf(p) {
		const side = node('div', 'staff-pair-side');
		const pic = node('span', 'staff-pair-pic');
		pic.append(TDCParts.face(p.avatar_path, p.display_name));
		side.append(pic, node('p', 'staff-event-title', p.display_name));
		const full = TDCParts.under(p);
		if (full) { const f = node('p', 'staff-row-sub'); f.append(full); side.append(f); }
		const lines = [kind(p) + (p.has_account ? '' : p.made_by ? ', made by ' + p.made_by : ''),
			some(p.events, 'event') + ' · ' + some(p.matches, 'match', 'matches'),
			p.last_played ? 'Last played ' + lastPlayed(p) : 'Never played'];
		for (const l of lines) side.append(node('p', 'staff-row-sub', l));
		const open = node('a', null, 'Profile');
		open.href = '/players/?p=' + encodeURIComponent(p.id);
		side.append(open);
		return side;
	}

	function pairCard(r) {
		const a = people.get(r.a_id), b = people.get(r.b_id);
		const body = node('div', 'fd-page staff-event-card staff-pair-card');
		const sides = node('div', 'staff-pair-sides');
		sides.append(sideOf(a), sideOf(b));
		body.append(sides);
		const status = () => TDCCard.els.status;
		const button = (cls, words, act) => {
			const btn = node('button', 'btn ' + cls, words);
			btn.type = 'button';
			btn.addEventListener('click', () => TDC.busy(btn, act(btn), status()));
			body.append(btn);
			return btn;
		};
		if (b.has_account) {
			// Ask them: the account is asked "Were you … in …?" (tdc_ask_to_connect needs a tournament)
			if (r.ask_in) {
				button('btn-secondary', r.asked_at ? 'Ask again' : 'Ask them', async () => {
					try { await TDCCard.call('tdc_ask_to_connect', { p_tournament_id: r.ask_in, p_walk_in_player_id: a.id, p_account_player_id: b.id }); }
					catch (err) { TDC.showSupabaseError(AREA, err, status()); return; }
					TDCCard.close();
					await load();
					TDC.status(statusEl, '✓ ' + b.display_name + ' is asked: Were you “' + a.display_name + '” in ' + r.ask_event + '?', 'success');
				});
				body.append(node('p', 'hint', r.asked_at ? 'Asked ' + TDC.when.date(r.asked_at) + ', waiting for their answer.' : 'Asks about ' + r.ask_event + '.'));
			} else body.append(node('p', 'hint', 'Nothing to ask about: the walk-in is in no tournament the account is not in too.'));
			button('btn-primary', 'Link now', async () => { if (await linkNow(a, b, status())) TDCCard.close(); });
		} else body.append(node('p', 'hint', 'To join them, drop one onto the other on the list. The one you drop onto stays.'));
		button('btn-secondary', 'Not the same person', async () => {
			try { await TDCCard.call('tdc_owner_not_same', { p_player_a: a.id, p_player_b: b.id }); }
			catch (err) { TDC.showSupabaseError(AREA, err, status()); return; }
			TDCCard.close();
			await load();
			TDC.status(statusEl, '✓ ' + a.display_name + ' and ' + b.display_name + ' are two people. They will not be offered again.', 'success');
		});
		TDCCard.open(b.has_account ? 'A walk-in and an account' : 'Two walk-ins', body, null);
	}

	function personCard(p) {
		const body = node('div', 'fd-page staff-event-card staff-pair-card');
		body.append(sideOf(p));
		if (p.deleted_at) {
			body.append(node('p', 'hint', 'Deleted ' + TDC.when.date(p.deleted_at) + '. ' + (p.display_name === 'Deleted player' && !p.first_name && !p.last_name
				? 'The name is removed from match histories.' : 'The name still shows in match histories.')));
			if (p.display_name !== 'Deleted player' || p.first_name || p.last_name) {
				const remove = node('button', 'btn btn-danger', 'Remove the name');
				remove.type = 'button';
				remove.addEventListener('click', () => TDC.busy(remove, removeName(p), TDCCard.els.status));
				body.append(remove);
			}
			TDCCard.open(kind(p), body, null);
			return;
		}
		const staff = node('a', 'btn btn-secondary', 'Open on the staff page');
		staff.href = '/staff/?p=' + encodeURIComponent(p.id);
		body.append(staff);
		TDCCard.open(kind(p), body, null);
	}

	// A deleted player's name out of match histories, on their request: asked first, naming it
	async function removeName(p) {
		if (!confirm('Remove ' + p.display_name + '’s name?\n\nEvery match, draw and scorecard of theirs shows “Deleted player” instead. It cannot be undone.')) return;
		try { await TDCCard.call('tdc_owner_remove_name', { p_player_id: p.id }); }
		catch (err) { TDC.showSupabaseError(AREA, err, TDCCard.els.status); return; }
		TDCCard.close();
		await load();
		TDC.status(statusEl, '✓ ' + p.display_name + '’s name is removed. Their matches show “Deleted player”.', 'success');
	}

	// ─── The writes a drop makes, asked first, naming both (how-we-design.md 11) ───
	async function linkNow(w, acct, where) {
		if (!confirm('Link ' + w.display_name + ' to ' + acct.display_name + '’s account?\n\n' + w.display_name + '’s ' +
			some(w.events, 'event') + ' and ' + some(w.matches, 'match', 'matches') + ' join the account, which keeps the name ' + acct.display_name + '. It cannot be undone.')) return false;
		try { await TDCCard.call('tdc_staff_link_account', { p_venue_id: null, p_walk_in_player_id: w.id, p_account_player_id: acct.id }); }
		catch (err) { TDC.showSupabaseError(AREA, err, where); return false; }
		await load();
		TDC.status(statusEl, '✓ Linked. ' + acct.display_name + '’s account now holds ' + w.display_name + '’s record.', 'success');
		return true;
	}
	async function join(from, into) {
		if (!confirm('Join ' + from.display_name + ' into ' + into.display_name + '?\n\n' + into.display_name + ' stays, and takes ' + from.display_name + '’s ' +
			some(from.events, 'event') + ' and ' + some(from.matches, 'match', 'matches') + '. ' + from.display_name + ' goes. It cannot be undone.')) return;
		try { await TDCCard.call('tdc_owner_join_walk_ins', { p_from: from.id, p_into: into.id }); }
		catch (err) { TDC.showSupabaseError(AREA, err, statusEl); return; }
		await load();
		TDC.status(statusEl, '✓ Joined. ' + into.display_name + ' now holds ' + from.display_name + '’s record.', 'success');
	}
	function dropOn(fromEl, toEl) {
		const from = people.get(fromEl.dataset.player), to = people.get(toEl.dataset.player);
		if (!from || !to || from.id === to.id) return;
		TDC.status(statusEl, '', '');
		TDC.busy(toEl, to.has_account ? linkNow(from, to, statusEl) : join(from, to), statusEl);
	}

	// ─── Dragging a walk-in onto somebody ───
	(() => {
		const DRAG_MOVE = 6, HOLD_MS = 350, HOLD_SLOP = 10, EDGE = 48, EDGE_STEP = 14;
		let drag = null, press = null, hold = null, swallow = 0;
		const sourceAt = (t) => (t && t.closest ? t.closest('#players [data-drag]') : null);
		function targetAt(x, y) {
			const hit = document.elementFromPoint(x, y);
			const el = hit && hit.closest('#players [data-player]');
			return el && el.dataset.player !== drag.row.dataset.player ? el : null;
		}
		function begin(row, x, y, touch) {
			const p = people.get(row.dataset.player);
			if (!p) return;
			const ghost = node('span', 'mg-ghost');
			ghost.append(TDCParts.face(p.avatar_path, p.display_name), p.display_name);
			document.body.append(ghost);
			drag = { row, ghost, touch, x, y, target: null, frame: 0 };
			row.classList.add('is-dragged');
			const sel = window.getSelection && window.getSelection();
			if (sel) sel.removeAllRanges();
			move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function move(x, y) {
			drag.x = x;
			drag.y = y;
			const g = drag.ghost;
			g.style.transform = 'translate(' + (drag.touch ? x - g.offsetWidth / 2 : x + 12) + 'px, ' + (drag.touch ? y - g.offsetHeight - 28 : y + 12) + 'px)';
			const t = targetAt(x, y);
			if (t === drag.target) return;
			if (drag.target) drag.target.classList.remove('is-drop');
			drag.target = t;
			if (t) t.classList.add('is-drop');
		}
		function edge() {
			if (!drag) return;
			const { x, y } = drag, maxY = document.documentElement.scrollHeight - innerHeight;
			let moved = false;
			if (y < EDGE && scrollY > 0) { window.scrollBy(0, -EDGE_STEP); moved = true; }
			else if (y > innerHeight - EDGE && scrollY < maxY) { window.scrollBy(0, EDGE_STEP); moved = true; }
			if (moved) move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function end(drop) {
			if (!drag) return;
			const d = drag;
			drag = null;
			cancelAnimationFrame(d.frame);
			d.ghost.remove();
			d.row.classList.remove('is-dragged');
			if (d.target) d.target.classList.remove('is-drop');
			swallow = Date.now();
			if (!drop || !d.target) return;
			try { dropOn(d.row, d.target); }
			catch (e) { TDC.error(AREA, 'the drop could not be made.', e, statusEl); }
		}
		const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
		box.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'touch' || e.button !== 0) return;
			const row = sourceAt(e.target);
			press = row ? { row, x: e.clientX, y: e.clientY } : null;
		});
		document.addEventListener('pointermove', (e) => {
			if (e.pointerType === 'touch') return;
			if (drag) { move(e.clientX, e.clientY); return; }
			if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_MOVE) {
				const { row } = press;
				press = null;
				begin(row, e.clientX, e.clientY, false);
			}
		});
		document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') { press = null; end(true); } });
		document.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') { press = null; end(false); } });
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape') end(false); });
		document.addEventListener('click', (e) => {
			if (Date.now() - swallow > 400) return;
			swallow = 0;
			e.preventDefault();
			e.stopPropagation();
		}, true);
		box.addEventListener('dragstart', (e) => { if (sourceAt(e.target)) e.preventDefault(); });
		box.addEventListener('touchstart', (e) => {
			cancelHold();
			if (e.touches.length !== 1) { end(false); return; }
			const row = sourceAt(e.target);
			if (!row) return;
			const t = e.touches[0];
			hold = { x: t.clientX, y: t.clientY };
			hold.timer = setTimeout(() => {
				const h = hold;
				hold = null;
				if (h) begin(row, h.x, h.y, true);
			}, HOLD_MS);
		}, { passive: true });
		box.addEventListener('touchmove', (e) => {
			const t = e.touches[0];
			if (drag) { e.preventDefault(); move(t.clientX, t.clientY); return; }
			if (hold && Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > HOLD_SLOP) cancelHold();
		}, { passive: false });
		box.addEventListener('touchend', (e) => {
			cancelHold();
			if (!drag) return;
			e.preventDefault();
			end(true);
		}, { passive: false });
		box.addEventListener('touchcancel', () => { cancelHold(); end(false); });
		document.addEventListener('contextmenu', (e) => { if (drag || hold) e.preventDefault(); });
	})();

	await load();
})(), 'StaffPlayers');
