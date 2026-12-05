// The old draw page in the TV's frame (/tournaments/bracket/?t=…&tv=1;
// tournament-follow.js): since the switch to /competition/ (UV, 5 Dec) the
// one visit that does not forward. It stays on its address and draws.

export default {
	path: (seed) => '/tournaments/bracket/?t=' + seed.tournament_id + '&tv=1',
	db: 'local',
	as: ['director', 'signed-out'],
	// The draw (its name is the follow page's, outside the frame), or the sign-in
	ready: "/Winner of|log in/i.test(document.body.innerText)",
	steps: [
		{ name: 'a moment for a forward', wait: 1500 },
		{ name: 'not forwarded', eval:"location.pathname === '/tournaments/bracket/' ? null : 'forwarded to ' + location.href" },
		{ name: 'local database flag shown', expect: '.tdc-local-db' }
	]
};
