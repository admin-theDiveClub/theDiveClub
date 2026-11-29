// A tournament's Table page (Manage › Settings › Table; 28 Nov): the columns
// of a table format's table and what ranks it, for whoever runs it (UV:
// tie-breaks are "a feature for the director"). The league's standings
// builder (league-standings-edit.js), started for the tournament, scope
// 'entrant'. Offered in Manage only for a format with a table
// (tournament-nav.js).
//
// Needs: tdc.js, tournament-nav.js, ring-status.js, league-standings-def.js,
// league-standings-edit.js.

TDCTournamentNav.panel('table-settings', () => {
	const AREA = 'Table settings';
	const tournamentId = new URLSearchParams(location.search).get('t');

	TDCLoader.hold((async () => {
		const session = await TDC.requireSession(AREA);
		if (!session) return;
		if (!tournamentId) {
			TDC.error(AREA, 'no tournament in the address. Open this page from the tournament list.', null, document.getElementById('sc-status'));
			return;
		}
		// As every Manage page: whoever may run it, asked before anything is drawn.
		const { data: may, error } = await supabaseClient.rpc('tdc_may_run_tournament', { p_tournament_id: tournamentId });
		if (error) { TDC.showSupabaseError(AREA, error, document.getElementById('sc-status')); return; }
		if (!may) { TDCTournamentNav.open('draw'); return; }
		await TDCStandingsEdit.start(null, { tournament: tournamentId });
	})(), 'Table');
});
