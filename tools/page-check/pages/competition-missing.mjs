// The tournament page with no tournament, and its error paths. No ?c= is a new
// tournament (B40): the banner with its labels, nothing under it, created by
// its name's Save (competition-run.mjs makes one); signed out, it asks for a
// sign-in. An id no tournament has, and an id that is not an id, must say so on
// the page (TDC (Error): …, CLAUDE.md §1) and nothing else may go wrong. Signed
// in and signed out (who, for an id no tournament has, is asked to sign in: the
// read says the same for a tournament not visible to the public).
//
// In a league's words where the page can tell it is a league (7 Dec;
// docs/design/new-ui.md §9, P3's note): a league season that is not visible to
// the public (the seed's team league) asks a stranger to sign in to see this
// league (tdc_competition_kind says which words to use and nothing else); an
// old league address says so itself (&k=league, the forwards'), so a season
// that is gone, and an id that is not one, are said as a league's.

const said = 'document.getElementById("mg-status").textContent';
// A page opened by goto has only loaded: what it says is waited for
const says = (re) => '(async () => { for (let i = 0; i < 40; i++) { if (' + re + '.test(' + said + ')) return null; await new Promise((r) => setTimeout(r, 250)); } return "says " + ' + said + '; })()';

export default {
	path: '/competition/',
	db: 'local',
	as: ['director', 'signed-out'],
	allow: [
		'there is no such tournament', 'tdc_competition_view answered nothing',
		'not a tournament’s link', '\\?c= is not an id',
		'there is no such league', 'not a league’s link'
	],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => [
		{ name: 'no ?c=: a new tournament, its labels shown', eval: '/Event name/.test(document.querySelector(".mg-sport.is-banner .mg-event").textContent) ? null : "the banner says " + document.querySelector(".mg-sport.is-banner .mg-event").textContent', shot: true },
		{ name: 'no ?c=: nothing under the banner yet', eval: 'document.getElementById("mg-entities-step").hidden && document.getElementById("mg-matches-step").hidden ? null : "the players or the draw show"' },
		visitor === 'signed-out'
			? { name: 'no ?c=: signed out, asked to sign in', eval: '/Sign in to create it/.test(document.getElementById("mg-status").textContent) ? null : "says " + document.getElementById("mg-status").textContent' }
			: { name: 'no ?c=: the name opens its card', eval: '(async () => { document.querySelector(".mg-sport.is-banner .mg-event").click(); await new Promise((r) => setTimeout(r, 500)); const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector("#mg-name")) return "no Event name card"; d.querySelector(".cc-icon[aria-label=Close]").click(); return null; })()', wait: 450 },
		{ name: 'an id no tournament has', goto: '/competition/?c=00000000-0000-4000-8000-000000000000' },
		visitor === 'signed-out'
			? { name: 'asked to sign in', eval: '/Sign in to see this tournament/.test(document.getElementById("mg-status").textContent) ? null : "no sign-in asked: " + document.getElementById("mg-status").textContent' }
			: { name: 'said on the page', eval: '/TDC \\(Error\\): there is no such tournament/.test(document.getElementById("mg-status").textContent) ? null : "nothing said: " + document.getElementById("mg-status").textContent' },
		{ name: 'an id that is not an id', goto: '/competition/?c=not-an-id' },
		{ name: 'said on the page', eval: '/TDC \\(Error\\): that is not a tournament’s link/.test(document.getElementById("mg-status").textContent) ? null : "nothing said: " + document.getElementById("mg-status").textContent', shot: true },
		// A league's words
		{ name: 'a league season not visible to the public', goto: '/competition/?c=' + seed.team_league_season_id },
		visitor === 'signed-out'
			? { name: 'a stranger is asked to sign in, to see this league', eval: says('/Sign in to see this league/'), shot: true }
			: { name: 'whoever runs it sees the league', eval: '(async () => { for (let i = 0; i < 40; i++) { const n = document.querySelector(".mg-details .mg-event"); if (n && /Page check teams/.test(n.textContent)) return null; await new Promise((r) => setTimeout(r, 250)); } return "says " + ' + said + '; })()' },
		{ name: 'an old league address, a season that is gone', goto: '/competition/?c=00000000-0000-4000-8000-000000000000&k=league' },
		visitor === 'signed-out'
			? { name: 'asked to sign in, to see this league', eval: says('/Sign in to see this league/') }
			: { name: 'said on the page, in a league’s words', eval: says('/TDC \\(Error\\): there is no such league/'), shot: true },
		{ name: 'an old league address, an id that is not an id', goto: '/competition/?c=not-an-id&k=league' },
		{ name: 'said as a league’s link', eval: says('/TDC \\(Error\\): that is not a league’s link/') }
	]
};
