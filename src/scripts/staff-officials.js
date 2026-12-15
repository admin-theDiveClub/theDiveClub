// The Dive Club's owner: who asks to be a coach or an official (/staff/officials/; UV,
// 13 Dec: "Add a page to owners so I can see the list, click on a profile to open a
// pop-up where I can go to their profile or approve them").
// Somebody asks from Coaching and Officials on the home page (parts/find.js). A row a
// request, the waiting ones first, then who is approved, then who was declined; a row
// opens its card: who it is, what they asked, their profile, Approve and Decline. An
// answer can be changed later, and they are told each time (tdc_decide_role). Who is
// approved shows here alone for now (UV).
// Needs: supabaseClient.js, tdc.js, parts/common.js, card.js, person.js (parts.css).

TDCLoader.hold((async () => {
	const AREA = 'StaffOfficials';
	const box = document.getElementById('officials'), statusEl = document.getElementById('status-msg');
	if (!box || !statusEl) {
		TDC.error(AREA, 'the page is missing its list or its status line.');
		return;
	}
	if (!(await TDC.requireSession(AREA))) return;
	TDCCard.area = AREA;

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const ROLE = { coach: 'Coach', official: 'Official' };
	const STATE = { waiting: 'Waiting', approved: 'Approved', declined: 'Declined' };
	const day = (ts) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

	async function load() {
		const { data, error } = await TDC.busy(box, supabaseClient.rpc('tdc_role_requests'), statusEl);
		if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
		const parts = [];
		for (const state of ['waiting', 'approved', 'declined']) {
			const of = (data || []).filter((r) => r.status === state);
			if (!of.length && state !== 'waiting') continue;
			const rows = node('div', 'staff-rows');
			rows.append(...(of.length ? of.map((r) => {
				const words = node('span', 'staff-row-words');
				words.append(node('span', null, r.display_name || 'TDC (No name)'), node('span', 'staff-row-sub', ROLE[r.role] + ' · ' + day(r.decided_at || r.asked_at)));
				return TDCParts.openRow(words, '', () => show(r), 'request');
			}) : [node('p', 'muted', 'Nobody is waiting for an answer.')]));
			parts.push(node('h2', null, STATE[state]), rows);
		}
		box.replaceChildren(...parts);
	}

	// One request on its card. The answer it already has is not offered again
	function show(r) {
		const body = node('div', 'fd-page');
		const profile = node('a', 'btn btn-secondary', 'Go to their profile');
		profile.href = '/players/?p=' + encodeURIComponent(r.player_id);
		body.append(TDCPerson.head({ display_name: r.display_name, full_name: TDCParts.under(r), avatar_path: r.avatar_path, badge: false }),
			TDCParts.facts([['Asks to be', r.role === 'coach' ? 'A coach' : 'An official'], ['Asked', day(r.asked_at)],
				[STATE[r.status], r.decided_at ? day(r.decided_at) + (r.decided_by ? ' by ' + r.decided_by : '') : null]]), profile);
		const answer = (approve, words, cls) => {
			const b = node('button', 'btn ' + cls, words);
			b.type = 'button';
			b.dataset.answer = approve ? 'yes' : 'no';
			b.addEventListener('click', async () => {
				b.disabled = true;
				const { error } = await TDC.busy(b, supabaseClient.rpc('tdc_decide_role', { p_player_id: r.player_id, p_role: r.role, p_approve: approve }), TDCCard.els.status);
				if (error) { b.disabled = false; TDC.showSupabaseError(AREA, error, TDCCard.els.status); return; }
				TDCCard.close();
				await load();
				TDC.status(statusEl, '✓ ' + r.display_name + (approve ? ' is approved as ' : ' is not approved as ') + (r.role === 'coach' ? 'a coach.' : 'an official.'), 'success');
			});
			return b;
		};
		if (r.status !== 'approved') body.append(answer(true, 'Approve', 'btn-primary'));
		if (r.status !== 'declined') body.append(answer(false, r.status === 'approved' ? 'Take the approval back' : 'Decline', 'btn-danger'));
		TDCCard.open(ROLE[r.role], body, null);
	}

	await load();
})(), 'StaffOfficials');
