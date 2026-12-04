// The create sandbox loading a real tournament in place of its dummy
// (/sandbox/manage/create/?from=<id>; UV, 4 Dec: Kat's 34K comp), here the
// seed's filled tournament on the local copy, read as its director: its name,
// date, venues, officials, players and first round, and the address losing
// ?from=. Read only: nothing is written back (the database's tests prove
// nothing changes; this proves what shows). Signed out, the sign-in card.

const text = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ').textContent';
const has = (sel, want, what) => '(() => { const t = ' + text(sel) + '; return ' + JSON.stringify(want) + '.every((w) => t.includes(w)) ? null : ' + JSON.stringify(what) + ' + " says " + JSON.stringify(t); })()';

export default {
	path: (seed) => '/sandbox/manage/create/?from=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'signed-out'],
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true" || !!document.querySelector("dialog[open]")',
	steps: (seed, visitor) => visitor === 'signed-out' ? [
		{ name: 'the sign-in card', expect: 'dialog[open]', shot: true }
	] : [
		{ name: 'loaded, said so', eval: '/Loaded “Page check full/.test(document.getElementById("mg-status").textContent) ? null : "the status says " + JSON.stringify(document.getElementById("mg-status").textContent)' },
		{ name: 'the address lost ?from=', eval: 'location.search.includes("from=") ? "still " + location.search : null' },
		{ name: 'the banner', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 600, shot: true },
		{ name: 'its name', eval: has('.mg-details .mg-event', ['Page check full'], 'the name') },
		{ name: 'its venues', eval: has('.mg-details .mg-venue', ['The Dive Club', 'Basil'], 'the venues line') },
		{ name: 'who runs it', eval: has('.mg-details .mg-directors', ['Page Check Director', 'Player 16'], 'the officials') },
		{ name: 'four confirmed', eval: '(() => { const t = document.querySelector(".mg-entity-list[data-list=confirmed] .mg-entity-count").textContent; return t === "4" ? null : "confirmed counts " + t; })()' },
		{ name: 'its draw: names in the first round', eval: '(() => { const t = document.getElementById("mg-matches").textContent; return /Player 0[1-4]/.test(t) ? null : "no player in the draw: " + t.slice(0, 120); })()' },
		{ name: 'kept: a reload shows it again', goto: '/sandbox/manage/create/' },
		{ name: 'still the real one', eval: has('.mg-details .mg-event', ['Page check full'], 'after a reload the name') }
	]
};
