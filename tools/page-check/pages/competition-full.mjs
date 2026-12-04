// The tournament page with every part of the banner filled, on a tournament
// visible to the public (the seed's full_tournament_id: a date and time a week
// on, The Dive Club and Basil's, a referee, recurring, four confirmed). As the
// director, a player and signed out: the same banner for all three, a stranger
// included, since it is public.

const text = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ').textContent';
const has = (sel, want, what) => '(() => { const t = ' + text(sel) + '; return ' + JSON.stringify(want) + '.every((w) => t.includes(w)) ? null : ' + JSON.stringify(what) + ' + " says " + JSON.stringify(t); })()';

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: [
		{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900, shot: true },
		{ name: 'the name', eval: has('.mg-details .mg-event', ['Page check full'], 'the name') },
		{ name: 'the series line', eval: has('.mg-details .mg-series', ['Recurring'], 'the series line') },
		{ name: 'the date and time', eval: '(() => { const t = ' + text('.mg-details .mg-when') + '; return /\\d+ \\w+ · 19:00/.test(t) ? null : "the date line says " + JSON.stringify(t); })()' },
		{ name: 'the venues, in order', eval: has('.mg-details .mg-venue', ['The Dive Club, Basil’s Billiards Pool Lounge'.replace('’', "'")], 'the venues line') },
		{ name: 'the director and the referee', eval: has('.mg-details .mg-directors', ['Page Check Director', 'Director', 'Player 16', 'Referee'], 'the officials') },
		{ name: 'the status', eval: has('.mg-details .mg-status', ['Open for entries'], 'the status badge') },
		{ name: 'tap the QR', click: '.mg-sport .mg-qr', wait: 450 },
		{ name: 'the QR card shown', expect: 'dialog.mg-card[open] .mg-card-qr svg' },
		{ name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 },
		{ name: 'a tap elsewhere opens nothing', click: '.mg-sport .mg-event', wait: 450 },
		{ name: 'no card open', eval: 'document.querySelector("dialog.mg-card[open]") ? "a card opened on the name, which has no card yet" : null' }
	]
};
