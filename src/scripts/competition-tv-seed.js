// The tournament's TV page, before the tournament page's script runs
// (/competition/tv/; UV, 7 Dec; docs/systems/competition.md, "The TV page").
// The TV is drawn by competition.js as the tournament page is, so this sets
// that script up for a screen nobody touches:
//
//   - What a visitor likes to look at is kept in the browser by the
//     tournament page (tdc.competition.*: Rounds or the bracket, the players'
//     view, Active only, See it as a player). The TV keeps its own
//     (tdc.competition-tv.*), so a director's phone or laptop that also shows
//     the TV page keeps its own tournament page as it was, and the TV never
//     opens on Rounds because somebody chose it elsewhere.
//   - Always seen as a player (the Status card's switch, competition.js,
//     asPlayer): whoever runs it gets no controls, no Paid, nobody withdrawn
//     and no empty part's label, and the page writes nothing: it does not
//     bring the draw up to date itself (tdc_resolve_draw is whoever runs it's,
//     from their own page), it shows what is there.
//   - Always the bracket, never Rounds; the two lists before play, never the
//     grid or the standings; everybody on the lists. Active only is the one
//     choice left to the TV, kept as last set on it. A league season: always
//     the chosen night's matches, never the season's cross table.
//
// Load before competition.js.
(() => {
	'use strict';
	const FROM = 'tdc.competition.', TO = 'tdc.competition-tv.';
	const own = (k) => (typeof k === 'string' && k.startsWith(FROM) ? TO + k.slice(FROM.length) : k);
	for (const fn of ['getItem', 'setItem', 'removeItem']) {
		const was = Storage.prototype[fn];
		Storage.prototype[fn] = function (k, ...rest) { return was.call(this, own(k), ...rest); };
	}
	// The TV's sizes from the first paint; tv-live: the real page (competition-tv.js keeps the screen awake)
	document.documentElement.classList.add('tv-on', 'tv-live');
	// &tables=1: the tables' card under the draw (off without it)
	if (new URLSearchParams(location.search).get('tables') === '1') document.documentElement.classList.add('tv-tables');
	try {
		localStorage.setItem(FROM + 'as-player', '1');
		localStorage.setItem(FROM + 'rounds', '0');
		localStorage.setItem(FROM + 'view', 'entries');
		localStorage.setItem(FROM + 'active-players', '0');
		localStorage.setItem(FROM + 'league-cross', '0');   // a league: the night's matches, never the season's cross table
		localStorage.removeItem(FROM + 'enter');   // nobody enters from a TV
	} catch (e) {
		console.error('[TV page] the TV’s own settings could not be kept in this browser, so the page may open as this browser last saw a tournament (Rounds, or with a director’s controls).', e);
	}
})();
