// Today's tournament page (/tournaments/bracket/) on the local copy, with the
// seeded tournament: proves the local-database switch, the seed and signing
// in, as the director, a player and signed out. Kept until the switch to
// /competition/ as the old page's behaviour to compare against.

export default {
	path: (seed) => '/tournaments/bracket/?t=' + seed.tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: "/page check|log in/i.test(document.body.innerText)",
	steps: [
		{ name: 'local database flag shown', expect: '.tdc-local-db' }
	]
};
