// Owners/admins: review and revoke ID verifications done at their venue (/staff/verifications/).
// Revoking keeps the record, marked as revoked with a reason.
// Since 8 Dec (docs/design/new-ui.md §6): a row a verification, Active only a switch (on as the
// page opens; off, the revoked ones show too), and a row opens its card: its facts, and for one
// still standing a reason and Revoke.
// Needs: supabaseClient.js, tdc.js, staff-common.js, parts/common.js, card.js (parts.css).

TDCLoader.hold((async () => {
	const AREA = 'StaffVerifications';
	const el = (id) => document.getElementById(id);
	const els = {
		lineEl: el('venue-line'), fieldEl: el('venue-field'), selectEl: el('venue-select'), statusEl: el('status-msg'),
		staffArea: el('staff-area'), filter: el('filter'), list: el('list')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'verifications page is missing expected elements: ' + missing.join(', '));
		return;
	}

	const session = await TDC.requireSession(AREA);
	if (!session) return;
	const roles = await TDCStaff.loadVenues(AREA, session.user.id, els);
	if (!roles) return;

	const role = () => (roles.find((r) => r.venue_id === els.selectEl.value) || {}).role;
	els.staffArea.hidden = false;

	const kindLabel = { sa_id: 'SA ID', passport: 'Passport' };
	const when = (ts) => new Date(ts).toLocaleString();

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	TDCCard.area = AREA;

	async function load() {
		els.list.replaceChildren();
		if (!['owner', 'admin'].includes(role())) {
			TDC.status(els.statusEl, 'Only owners and admins can review verifications.', 'error');
			return;
		}
		const { data, error } = await TDC.busy(els.list, supabaseClient.rpc('tdc_list_venue_verifications', { p_venue_id: els.selectEl.value }), els.statusEl);
		if (error) {
			TDC.showSupabaseError(AREA, error, els.statusEl);
			return;
		}
		const rows = (data || []).filter((v) => !els.filter.checked || !v.revoked_at);
		if (rows.length === 0) {
			els.list.append(node('p', 'muted', els.filter.checked ? 'No active verifications.' : 'No verifications yet.'));
			return;
		}
		// Their pictures and full names are not in that read
		const ids = [...new Set(rows.map((v) => v.player_id))], pics = new Map();
		try {
			const [people] = await TDC.busy(els.list, Promise.all([supabaseClient.from('tbl_players').select('id, avatar_path').in('id', ids), TDCParts.readNames(ids)]), els.statusEl);
			if (people.error) throw people.error;
			for (const p of people.data) pics.set(p.id, p.avatar_path);
		} catch (e) { TDC.error(AREA, 'the players’ pictures and full names could not be read.', e, els.statusEl); }
		els.list.replaceChildren(...rows.map((v) => {
			const name = v.player_name || 'TDC (No name)';
			const who = TDCParts.person(TDCParts.face(pics.get(v.player_id), name, { lazy: true }), name,
				TDCParts.under({ player_id: v.player_id, display_name: name }, `${kindLabel[v.document_kind] || v.document_kind} ${v.document_hint}`, when(v.verified_at)));
			const row = TDCParts.openRow(who, v.revoked_at ? 'Revoked' : 'Active', () => show(v), 'verification');
			row.classList.toggle('is-revoked', !!v.revoked_at);
			return row;
		}));
	}

	// One verification on its card: its facts; one still standing can be revoked, with a reason
	function show(v) {
		const body = node('div', 'mg-entry-set');
		body.append(TDCParts.facts([
			['Document', `${kindLabel[v.document_kind] || v.document_kind} ${v.document_hint}`],
			['Verified by', v.verified_by_name], ['Verified', when(v.verified_at)],
			['Revoked by', v.revoked_at ? (v.revoked_by_name || 'TDC (Unknown staff)') : null],
			['Revoked', v.revoked_at ? when(v.revoked_at) : null],
			['Reason', v.revoked_at ? v.revoke_reason : null]
		]));
		if (!v.revoked_at) {
			const reason = TDCParts.input('text', '', { maxlength: '200', autocomplete: 'off' });
			const btn = node('button', 'btn btn-danger btn-sm staff-revoke', 'Revoke');
			btn.type = 'button';
			btn.addEventListener('click', async () => {
				if (!reason.value.trim()) {
					TDC.status(TDCCard.els.status, 'Please give a reason for revoking.', 'error');
					reason.focus();
					return;
				}
				btn.disabled = true;
				const { error: revErr } = await TDC.busy(btn, supabaseClient.rpc('tdc_revoke_verification', {
					p_verification_id: v.verification_id,
					p_reason: reason.value.trim()
				}), TDCCard.els.status);
				if (revErr) {
					btn.disabled = false;
					TDC.showSupabaseError(AREA, revErr, TDCCard.els.status);
					return;
				}
				TDCCard.close();
				await load();
				TDC.status(els.statusEl, `✓ Verification for ${v.player_name} revoked.`, 'success');
			});
			body.append(TDCParts.field('Reason for revoking', reason), btn);
		}
		TDCCard.open(v.player_name || 'Verification', body, null);
	}

	els.filter.addEventListener('change', () => { TDC.status(els.statusEl, '', ''); load(); });
	els.selectEl.addEventListener('change', () => { TDC.status(els.statusEl, '', ''); load(); });
	await load();
})(), 'StaffVerifications');
