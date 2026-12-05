// Your match in a tournament (/tournaments/my-match/?t=<id>), where the follow
// page's QR sends players once play has started (UV, 28 Nov; "their current
// match on this draw; otherwise the draw").
//
// Reads the draw (tdc_tournament_draw, any signed-in player) and the signed-in
// person's player row and the records they play as (tdc_my_tournament_players:
// their own and any team they are linked to), then leaves at once: to the match being played or
// waiting for them, the latest round first, or to the draw.
//
// Needs: tdc.js.

(() => {
	const AREA = 'My match';
	const status = document.getElementById('page-status');
	const tournamentId = new URLSearchParams(location.search).get('t');
	const drawUrl = '/competition/?c=' + encodeURIComponent(tournamentId || '');   // the tournament page (UV, 5 Dec)
	// Anyone signed out or not in this tournament: the draw on Rounds (UV, 2 Dec:
	// "Let the QR code take you to the rounds view instead of bracket when you
	// are not in the tournament or signed in"). Until then a signed-out scan
	// was asked to sign in.
	const roundsUrl = drawUrl + '&mode=rounds';
	const leave = (url) => {
		if (typeof TDCLoader !== 'undefined') TDCLoader.leaving();
		location.replace(url);
	};

	TDCLoader.hold((async () => {
		if (!tournamentId) {
			TDC.error(AREA, 'no tournament in the address. Scan the code on the screen again.', null, status);
			return;
		}
		const session = await TDC.getSession(AREA);
		if (!session) { leave(roundsUrl); return; }

		const me = await TDC.getMyPlayer(AREA, session.user.id, status);
		if (!me) return;

		const { data, error } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: tournamentId });
		if (error) { TDC.showSupabaseError(AREA, error, status); return; }

		// Who this person plays as here: their own record, and any team record
		// they are linked to (a scotch doubles pair, UV 2 Dec).
		const sides = await supabaseClient.rpc('tdc_my_tournament_players', { p_tournament_id: tournamentId });
		if (sides.error) { TDC.showSupabaseError(AREA, sides.error, status); return; }
		const mine = new Set([me.id, ...(sides.data || [])]);
		const isMine = (f) => mine.has(f.home_player_id) || mine.has(f.away_player_id);

		// Not on the draw at all: Rounds.
		if (!(data || []).some(isMine)) { leave(roundsUrl); return; }

		// A match that exists and is not over, with one of them in it.
		const open = (data || []).filter((f) => f.match_id
			&& f.match_status !== 'complete' && f.match_status !== 'abandoned' && isMine(f))
			.sort((a, b) => b.round - a.round);

		leave(open.length ? '/match/?id=' + encodeURIComponent(open[0].match_id) : drawUrl);
	})(), 'Your match');
})();
