// The match page for a singles match, for looking at and for before and after
// (docs/design/new-ui.md §6, P6): the stage with the lag asked and answered,
// the whole page under it, and the Match settings pop-up. No writes: the lag's answer is
// for the frame alone and kept in the browser. On the local copy, the seed's
// lag match (Player 01 at home to Player 02), as the player (who may score)
// and the director (who only watches).
//
// Run with --still against the last commit's site and against this one, then
// compare.mjs (docs/systems/tests.md, "Before and after"): the stage must be
// the same; what changed in P6 is under it (no notice) and in the More card.
const more = `(() => { const q = document.querySelector('#mv-new-more button'); if (!q) return 'no Match settings button under the table'; q.click(); return null; })()`;
export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_lag_id,
	as: ['player', 'director'],
	ready: 'document.getElementById("mv-msg") && document.getElementById("mv-msg").hasAttribute("data-shown")',
	steps: (seed, visitor) => [
		{ name: 'the stage, the lag asked', wait: 900, shot: true },
		...(visitor === 'player' ? [
			{ name: 'the lag answered', eval: `(() => { const b = document.getElementById('mv-new-lag'); if (!b || b.disabled) return 'a player cannot answer the lag'; b.value = 'home'; b.dispatchEvent(new Event('change', { bubbles: true })); return null; })()`, wait: 900 },
			{ name: 'the stage, ready to score', shot: true }
		] : []),
		{ name: 'the whole page', shot: 'full' },
		{ name: 'open Match settings', eval: more, wait: 700 },
		{ name: 'the Match settings pop-up', shot: true }
	]
};
