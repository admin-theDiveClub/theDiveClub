// The match page on a tournament or league match (UV, 9 Dec: "Delete match
// should not be enabled for tournament or league matches"; match.js,
// offerDelete). No singles competition match is seeded, so the lag match is
// answered as one in the browser (match-new-history.mjs, makePreload: its
// competition_id set, its frames handed over, every write refused). The
// database would still let this player delete it, since it is really social:
// the page alone keeps the button away.
import { makePreload } from './match-new-history.mjs';
export default {
	db: 'local',
	state: 'match-toured',
	preload: makePreload(true),
	path: (seed) => '/match/?id=' + seed.match_lag_id,
	as: ['player'],
	ready: 'document.querySelectorAll("#mv-new-history .mv-hb-col").length > 6 && !document.getElementById("card-panel").hidden',
	steps: () => [
		{ name: 'the scorecard without Delete match', eval: `(() => {
			const b = [...document.querySelectorAll('#card-panel button, #result-actions button')];
			if (!b.some((x) => /^Submit/.test(x.textContent))) return 'no Submit button';
			if (b.some((x) => /delete/i.test(x.textContent))) return 'Delete match is offered on a competition match';
			document.getElementById('card-panel').scrollIntoView({ block: 'center' });
			return null;
		})()`, wait: 800 },
		{ name: 'the scorecard, scrolled to', shot: true }
	]
};
