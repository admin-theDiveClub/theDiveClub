// The old tournament page's address (/tournaments/bracket/) since the switch
// to /competition/ (UV, 5 Dec): it forwards with the tournament's id, the tab
// dropped and &mode=rounds kept (the draw opening on Rounds), as the director,
// a player and signed out.
// tournament-tv.mjs checks the one use left, the TV's frame (&tv=1).

const onNewPage = "location.pathname === '/competition/' && (!!document.querySelector('.mg-sport.is-banner') || /Sign in to see/.test((document.getElementById('mg-status') || {}).textContent || ''))";

export default {
	path: (seed) => '/tournaments/bracket/?t=' + seed.tournament_id + '&tab=entrants&mode=rounds',
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: onNewPage,
	steps: (seed, visitor) => [
		{ name: 'forwarded with the id and Rounds', eval: '(() => location.search === ' + JSON.stringify('?c=' + seed.tournament_id + '&mode=rounds') + ' ? null : "landed on " + location.href)()' },
		{ name: 'local database flag shown', expect: '.tdc-local-db' }
	].concat(visitor === 'signed-out' ? [] : [
		{ name: 'the draw on Rounds', eval: '(() => { const b = document.querySelector("#mg-rounds-view .mg-stops-stop[data-stop=rounds]"); return !b ? "no Rounds stop" : b.getAttribute("aria-checked") === "true" ? null : "the bracket shows"; })()' }
	])
};
