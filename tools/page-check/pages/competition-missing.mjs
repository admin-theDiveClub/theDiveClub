// The tournament page's error paths: no ?c= in the address, an id no
// tournament has, and an id that is not an id. Each must say so on the page
// (TDC (Error): …, CLAUDE.md §1) and nothing else may go wrong. Signed in and
// signed out (who, for an id no tournament has, is asked to sign in: the read
// says the same for a tournament not visible to the public).

export default {
	path: '/competition/',
	db: 'local',
	as: ['director', 'signed-out'],
	allow: [
		'no tournament was given', 'no \\?c= in the address',
		'there is no such tournament', 'tdc_competition_view answered nothing',
		'the tournament could not be read', 'invalid input syntax for type uuid',
		'status of 400.*rpc/tdc_competition_view'
	],
	ready: '/no tournament was given/.test(document.getElementById("mg-status").textContent)',
	steps: (seed, visitor) => [
		{ name: 'no ?c=: said on the page', eval: '/TDC \\(Error\\): no tournament was given/.test(document.getElementById("mg-status").textContent) ? null : "nothing said"' },
		{ name: 'no ?c=: no banner', eval: 'document.getElementById("mg-sport-step").hidden ? null : "the banner shows"' },
		{ name: 'an id no tournament has', goto: '/competition/?c=00000000-0000-4000-8000-000000000000' },
		visitor === 'signed-out'
			? { name: 'asked to sign in', eval: '/Sign in to see this tournament/.test(document.getElementById("mg-status").textContent) ? null : "no sign-in asked: " + document.getElementById("mg-status").textContent' }
			: { name: 'said on the page', eval: '/TDC \\(Error\\): there is no such tournament/.test(document.getElementById("mg-status").textContent) ? null : "nothing said: " + document.getElementById("mg-status").textContent' },
		{ name: 'an id that is not an id', goto: '/competition/?c=not-an-id' },
		{ name: 'said on the page', eval: '/TDC \\(Error\\): the tournament could not be read/.test(document.getElementById("mg-status").textContent) ? null : "nothing said: " + document.getElementById("mg-status").textContent', shot: true }
	]
};
