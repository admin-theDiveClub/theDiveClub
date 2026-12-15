// A tournament's words for its formats and its statuses (UV, 24 Nov), shared by
// every page that says one, so no two call the same thing by two names. Named
// for the poster they were first written for, whose page is gone (15 Dec).

const TDCPosterWords = (() => {
	const FORMAT = {
		single_elimination: 'Single elimination',
		double_elimination: 'Double elimination',
		round_robin: 'Round robin',
		groups_knockout: 'Groups then knockout',
		swiss: 'Swiss'
	};
	const STATUS = {
		draft: 'Not open yet',
		open: 'Open for entries',
		// The draw is filled and no round is started (UV, 10 Dec); Running
		// is UV's word for it once a round is started (Under way until 10 Dec)
		ready: 'Ready to start',
		in_progress: 'Running',
		complete: 'Finished',
		cancelled: 'Cancelled'
	};

	return { FORMAT, STATUS };
})();
