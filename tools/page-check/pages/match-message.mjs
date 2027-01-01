// The match page's message pill (docs/systems/matches.md, "The message pill";
// docs/design/new-ui.md §3.10): the pill at the foot of the screen (above the yellow pill on the old stage, hidden since 9 Dec),
// which since 7 Dec is the shared part (parts/common.js, TDCParts.message;
// its look .mg-msg in parts.css, its place .mv-msg in match.css). The proof
// that the match page shows and works it as before: run with --still against
// the last commit's site and against this one, then compare.mjs (docs/systems/
// tests.md, "Before and after"): the pictures pixel by pixel, and the pill's
// computed styles and box, kept by each run, value by value.
//
// On the local copy, the seed's two matches (Player 01 at home to Player 02,
// breaks recorded, nobody known to break): one lagging every frame ("Who won
// the lag?"), one following a schedule ("Who breaks this frame?"). As the
// player (Player 01, who may answer) and the director (who only watches).
// The answer is for the frame alone and kept in the browser, so nothing is
// written and every run starts the same. Selectors are the pill's id and its
// children by place, so the one file reads both the old markup and the new.

const pill = 'document.getElementById("mv-msg")';
// The pill and its three parts: every computed style, and where the pill is
const styles = `(() => {
	const pill = ${pill};
	if (!pill || pill.children.length !== 3) return 'the pill does not have its three parts';
	const read = (el) => { const cs = getComputedStyle(el), o = {}; for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]); return o; };
	const r = pill.getBoundingClientRect(), n = (v) => Math.round(v * 100) / 100;
	return { words: pill.children[0].textContent, shown: pill.hasAttribute('data-shown'), box: { left: n(r.left), top: n(r.top), width: n(r.width), height: n(r.height) },
		pill: read(pill), line: read(pill.children[0]), smaller: read(pill.children[1]), buttons: read(pill.children[2]) };
})()`;
// The pill fades in: the fade is waited for, since a busy laptop once caught it half way (8 Dec)
const asked = (words) => `(async () => {
	const pill = ${pill};
	if (!pill.hasAttribute('data-shown')) return 'the pill is not shown';
	if (pill.children[0].textContent !== ${JSON.stringify(words)}) return 'the pill says "' + pill.children[0].textContent + '"';
	const cs = getComputedStyle(pill);
	for (let i = 0; i < 12 && cs.opacity !== '1'; i++) await new Promise((r) => setTimeout(r, 125));
	if (cs.visibility !== 'visible' || cs.opacity !== '1') return 'the pill is not to be seen';
	if (getComputedStyle(pill.children[1]).display !== 'none' || getComputedStyle(pill.children[2]).display !== 'none') return 'an empty smaller line or row takes room';
	// On the new stage the pill is at the foot of the screen (#mv-foot), over the table, in the middle of the page
	const r = pill.getBoundingClientRect(), foot = document.getElementById('mv-foot');
	if (!foot || !foot.contains(pill)) return 'the pill is not in the foot';
	if (r.bottom > innerHeight + 1) return 'the pill runs off the foot of the screen';
	return Math.abs((r.left + r.width / 2) - innerWidth / 2) > 1.5 ? 'the pill is not in the middle of the page' : null;
})()`;

export default {
	db: 'local',
	state: 'match-toured',   // How to score already seen, or a player's first visit lays the walk-through over the pill
	path: (seed) => '/match/?id=' + seed.match_lag_id,
	as: ['player', 'director'],
	ready: pill + ' && ' + pill + '.hasAttribute("data-shown")',
	steps: (seed, visitor) => [
		{ name: 'the lag asked on the pill', eval: asked('Who won the lag?'), shot: true },
		{ name: 'pill asking the lag', dump: styles },
		...(visitor === 'player' ? [
			{ name: 'the lag answered', eval: `(() => { const b = document.querySelector('.mv-choice[data-for=home]'); if (!b || b.disabled) return 'a player cannot answer the lag'; b.click(); return null; })()`, wait: 900 },
			{ name: 'the pill fades once answered', eval: `(() => {
				const pill = ${pill}, cs = getComputedStyle(pill);
				if (pill.hasAttribute('data-shown')) return 'the pill is still shown';
				if (pill.children[0].textContent !== 'Who won the lag?') return 'its words went before it faded';
				return cs.visibility === 'hidden' && cs.opacity === '0' && cs.pointerEvents === 'none' ? null : 'the pill did not fade out: ' + cs.visibility + ', ' + cs.opacity;
			})()`, shot: true },
			{ name: 'pill faded', dump: styles }
		] : [
			{ name: 'a watcher cannot answer', eval: `(() => { const b = document.querySelector('.mv-choice[data-for=home]'); return b && b.disabled ? null : 'a watcher\\'s ring is not shut'; })()` }
		]),
		{ name: 'the match on a schedule', goto: '/match/?id=' + seed.match_schedule_id, wait: 1200 },
		{ name: 'who breaks asked on the pill', eval: asked('Who breaks this frame?'), shot: true },
		{ name: 'pill asking who breaks', dump: styles }
	]
};
