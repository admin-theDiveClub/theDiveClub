// The tournament page with every part of the banner filled, on a tournament
// visible to the public (the seed's full_tournament_id: a date and time a week
// on, The Dive Club and Basil's, a referee, recurring, four confirmed). As the
// director, a player and signed out: the same banner for all three, a stranger
// included, since it is public. Then who may change what (Q1, DECISIONS 4
// Dec): the director's tap on the name opens its card; anyone else's opens
// nothing, nor does a tile, and a match opens only its summary, with no
// director's buttons. Everyone sees the players and the draw.

const text = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ').textContent';
const has = (sel, want, what) => '(() => { const t = ' + text(sel) + '; return ' + JSON.stringify(want) + '.every((w) => t.includes(w)) ? null : ' + JSON.stringify(what) + ' + " says " + JSON.stringify(t); })()';

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => [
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
		{ name: 'a tap on the name', click: '.mg-sport .mg-event', wait: 450 },
		visitor === 'director'
			? { name: 'its card for the director', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector("#mg-name")) return "no Event name card"; d.querySelector(".cc-icon[aria-label=Close]").click(); return null; })()', wait: 450 }
			: { name: 'nothing for anyone else', eval: 'document.querySelector("dialog.mg-card[open]") ? "a card opened on the name" : null' },
		{ name: 'the players shown', eval: '(() => { const n = document.querySelectorAll("#mg-entities .mg-entity-list[data-list=confirmed] .mg-entity-display").length; return n >= 4 ? null : n + " confirmed shown"; })()' },
		{ name: 'the draw shown', eval: '(() => { const n = document.querySelectorAll("#mg-matches .mg-match.has-sides").length; return n >= 2 ? null : n + " matches drawn"; })()', shot: 'full' },
		{ name: 'a tap on a tile', click: '#mg-rules .mg-rule[data-rule=format]', wait: 450 },
		visitor === 'director'
			? { name: 'the format card for the director', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector("#mg-format-select")) return "no Format card"; d.querySelector(".cc-icon[aria-label=Close]").click(); return null; })()', wait: 450 }
			: { name: 'no tile card for anyone else', eval: 'document.querySelector("dialog.mg-card[open]") ? "a tile opened its card" : null' },
		{ name: 'a tap on a match', click: '#mg-matches .mg-match.has-sides', wait: 600 },
		visitor === 'director'
			? { name: 'the match card with its buttons', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector(".mg-mc")) return "no match card"; const b = d.querySelector(".mg-run-actions button"); d.querySelector(".cc-icon[aria-label=Close]").click(); return b ? null : "no buttons for the director"; })()', wait: 450 }
			: { name: 'the match card, no buttons', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector(".mg-mc")) return "no match card"; const b = d.querySelector(".mg-run-actions button, input"); d.querySelector(".cc-icon[aria-label=Close]").click(); return b ? "a director’s control showed: " + b.textContent : null; })()', wait: 450 }
	]
};
