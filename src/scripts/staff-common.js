// Shared helpers for staff pages (/staff/...).
// Needs: supabaseClient.js, tdc.js (loaded by layout.html). Load before the page's own script.

const TDCStaff = (() => {

	// Venues where the logged-in person is staff. Fills the <select>, shows the picker only for 2+ venues,
	// and keeps lineEl updated ("Working at X as role."). Returns the roles, or null (and shows why) if none.
	async function loadVenues(area, userId, els) {
		const { selectEl, fieldEl, lineEl, statusEl } = els;

		const { data: roles, error } = await supabaseClient
			.from('tbl_venue_staff')
			.select('venue_id, role, tbl_venues ( name )')
			.eq('user_id', userId);

		if (error) {
			TDC.error(area, 'could not check your staff role.', error, statusEl);
			return null;
		}
		if (!roles || roles.length === 0) {
			TDC.status(statusEl, 'This page is for venue staff only.', 'error');
			return null;
		}

		const venueName = (r) => (r.tbl_venues && r.tbl_venues.name) || 'TDC (Unknown venue)';
		for (const r of roles) {
			const opt = document.createElement('option');
			opt.value = r.venue_id;
			opt.textContent = `${venueName(r)} (${r.role})`;
			selectEl.appendChild(opt);
		}
		fieldEl.hidden = roles.length < 2;

		const updateLine = () => {
			const r = roles.find((x) => x.venue_id === selectEl.value);
			lineEl.textContent = r ? `Working at ${venueName(r)} as ${r.role}.` : 'TDC (Error): no venue selected.';
		};
		selectEl.addEventListener('change', updateLine);
		updateLine();
		return roles;
	}

	// Search players by name (tdc_search_players: as typed, or the close ones when nobody is).
	// options.linked: true = only players with an account, false = only players without one, undefined = all.
	// options.types: limit to these player types, e.g. ['walk_in', 'guest'].
	async function searchPlayers(text, options = {}) {
		const { data, error } = await supabaseClient.rpc('tdc_search_players', { p_query: text, p_limit: 10,
			p_linked: options.linked === undefined ? null : options.linked, p_types: options.types || null });
		return { data: data || [], error };
	}

	const typeLabels = { member: 'member', walk_in: 'walk-in', guest: 'guest' };

	// "Display name" plus a line like "Walter Kerr · walk-in · no account".
	// sub is a DocumentFragment, the surname lighter (UV, 12 Nov): put it in
	// with replaceChildren, not textContent.
	function playerLabel(p) {
		const rest = [typeLabels[p.player_type] || p.player_type, p.user_id ? 'has account' : 'no account'].filter(Boolean).join(' · ');
		const sub = TDC.fullNameOf(p.first_name, p.last_name);
		sub.append((sub.childNodes.length ? ' · ' : '') + rest);
		return { name: p.display_name, sub };
	}

	return { loadVenues, searchPlayers, playerLabel };
})();
