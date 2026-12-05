// The tournament page whole, as the director sees it, for looking at (a full
// shot, the Run the draw card and a match's card); no writes.
export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director'],
	ready: '!!document.querySelector(".mg-sport.is-banner") && !!document.querySelector("#mg-matches .mg-match")',
	steps: () => [
		{ name: 'the whole page', wait: 1500, shot: 'full' },
		{ name: 'open Run the draw', eval: 'document.getElementById("mg-matches").click()', wait: 600 },
		{ name: 'the run card', expect: 'dialog.mg-card[open] .mg-run-actions', shot: true },
		{ name: 'close', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 },
		{ name: 'open a match', click: '#mg-matches .mg-match.has-sides', wait: 600 },
		{ name: 'the match card', expect: 'dialog.mg-card[open] .mg-mc', shot: true }
	]
};
