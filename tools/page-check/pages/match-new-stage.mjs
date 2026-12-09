// The match page's new stage (UV, 9 Dec; match.js, renderNewStage): the
// competition page's match card re-imagined on the pool table. On the local
// copy, the seed's lag match (lagged every frame, no frames yet) and its
// schedule match, as the player. No writes: the lag on a lag-every-frame
// match is the frame's draft only, and no break result or score is tapped.
//
//   The old stage hidden; the names at the top, the display name in the
//   display face and the full name under it; the scores not typed in or
//   tapped on their squares; the message pill at the foot; the baulk line's
//   dots in the middle of their gaps; the panels below as they were.
//   Before the lag: its switch can be set, every other button shown and
//   greyed, no line drawn. After it: "Break", the lines drawn, the break's
//   results pressable, the score cards green; a tap on the card opens the
//   pop-up card to change it.
const check = `(() => {
	const $ = (s) => document.querySelector(s);
	if (!$('#mv-stage').hidden) return 'the old stage is shown';
	const scores = $('#mv-new-scores .mg-sq-scores');
	if (!scores) return 'no scores card';
	const names = [...document.querySelectorAll('#mv-new-scores .mv-new-name')];
	if (names.length !== 2 || names.some((n) => !n.textContent)) return 'the top of the table does not name both sides';
	if (names.some((n) => !/Rushford/.test(getComputedStyle(n).fontFamily))) return 'a display name is not in the display face';
	const boxes = [...scores.querySelectorAll('.mg-sq-side input')];
	if (boxes.length !== 2 || boxes.some((x) => !x.disabled)) return 'a number box can still be typed in';
	if ([...scores.querySelectorAll('.mg-sq-side')].some((x) => getComputedStyle(x).pointerEvents !== 'none')) return 'a side of the scores still takes a tap';
	if (!$('#mv-foot #mv-msg')) return 'the message pill is not at the foot';
	if (!$('.banner-wrap > #mv-new-scores .mg-sq-scores') || !$('.banner-wrap:has(> #mv-new-scores) > .sport-icon.pt-table')) return 'the scores card is not on the pool table';
	const bl = $('.mv-new-baulk');
	if (!bl || !/22\\.22/.test(getComputedStyle(bl).backgroundImage)) return 'the baulk line dots are not at the middle of their gaps';
	// The frame history table below is gone; Timing (the graph in it) and Stats in cards in the table, open (UV, 9 Dec)
	if ($('#history-panel')) return 'the old frame history table is still on the page';
	if (!$('#mv-new-scores #mv-new-panels > details#time-panel:not([open]) #live-graph + #time-body')) return 'Timing and its graph are not one card in the table, folded to start';
	if (!$('#mv-new-panels > #stats-panel #stats-grid')) return 'Stats is not a card in the table';
	return null;
})()`;
// Before the lag is set: the switch free, the break and special wins greyed, the scores free, no line
const before = `(() => {
	const $ = (s) => document.querySelector(s);
	const lag = $('#mv-new-lag');
	if (!lag) return 'no lag switch';
	if (lag.disabled) return 'the player cannot set the lag';
	if ($('.mv-new-lag-label').textContent !== 'Lag') return 'the card says ' + $('.mv-new-lag-label').textContent;
	const on = [...document.querySelectorAll('#mv-new-scores button.mg-break')].filter((b) => !b.disabled);
	if (on.length) return on.length + ' buttons pressable before the lag';
	// The scores need no lag (UV, 9 Dec)
	if ([...document.querySelectorAll('#mv-new-scores .mv-new-score')].some((b) => b.disabled)) return 'a score cannot be given before the lag';
	const all = document.querySelectorAll('#mv-new-scores .mv-new-outcomes button, #mv-new-scores .mv-new-special, #mv-new-scores .mv-new-score');
	if (all.length < 4 + 2) return 'only ' + all.length + ' buttons shown';
	if (document.querySelectorAll('.mv-new-wires path').length) return 'lines drawn before the lag';
	return null;
})()`;
// The scores (UV, 9 Dec): as much room above as below, each score card as
// wide as the room between the bars and as tall as them
const gaps = `(() => {
	const r = (x) => (typeof x === 'string' ? document.querySelector(x) : x).getBoundingClientRect();
	const grid = document.querySelector('#mv-new-scores .mg-sq-scores');
	const above = r(grid).top - r(grid.previousElementSibling).bottom, below = r('.mv-new-baulk').top - r(grid).bottom;
	if (Math.abs(above - below) > 2) return 'the room above the scores is ' + Math.round(above) + 'px, below ' + Math.round(below) + 'px';
	const bars = r(grid.querySelector('.mg-sq-set'));
	for (const side of ['home', 'away']) {
		const b = r('#mv-new-score-' + side);
		if (Math.abs(b.top - bars.top) > 1.5 || Math.abs(b.bottom - bars.bottom) > 1.5) return 'the ' + side + ' score card is not as tall as the bars';
	}
	const h = r('#mv-new-score-home'), a = r('#mv-new-score-away'), lb = r(grid.querySelectorAll('.mg-sq-set')[0]), rb = r(grid.querySelectorAll('.mg-sq-set')[1]);
	const room = rb.left - lb.right, used = a.right - h.left;
	if (used < room - 2 * parseFloat(getComputedStyle(grid).columnGap) - 2) return 'the score cards use ' + Math.round(used) + 'px of ' + Math.round(room) + 'px';
	// The number as big as the card holds, two figures still inside it
	// (tried with 10 in the box, then put back; nothing is saved)
	const num = document.querySelector('#mv-new-score-home .mv-new-score-num'), was = num.textContent;
	const big = r(num).height / h.height;
	num.textContent = '10';
	num.dataset.figures = '2';
	const wide = r(num).width, inside = num.getBoundingClientRect().right <= h.right - 4 && num.getBoundingClientRect().left >= h.left + 4;
	num.textContent = was;
	num.dataset.figures = String(was.length);
	if (big < 0.75 && wide < h.width * 0.8) return 'the number fills ' + Math.round(big * 100) + '% of its card';
	if (!inside) return 'two figures run past the edge of the score card';
	return null;
})()`;
const setLag = `(() => { const s = document.getElementById('mv-new-lag'); s.value = 'home'; s.dispatchEvent(new Event('change', { bubbles: true })); return null; })()`;
const after = `(() => {
	const $ = (s) => document.querySelector(s);
	if ($('.mv-new-lag-label').textContent !== 'Break') return 'the card still says ' + $('.mv-new-lag-label').textContent;
	if (!$('.mv-new-lagcard[role=button]')) return 'the lag card cannot be tapped';
	const paths = document.querySelectorAll('.mv-new-wires path');
	if (!paths.length) return 'no lines drawn';
	if (!document.querySelectorAll('.mv-new-wires path.is-on').length) return 'no line lit';
	// One line from card to card: lag to the break, the break (or each side's
	// special wins) to each score; the break in yellow
	const sets = document.querySelectorAll('.mv-new-specials .mv-new-set').length;
	if (paths.length !== 1 + sets + 2) return paths.length + ' lines for ' + sets + ' sets of special wins';
	const out = $('.mv-new-outcomes.mv-new-set');
	if (!out) return 'no card round the break';
	const yellow = getComputedStyle(document.body).getPropertyValue('--color-warning').trim();
	const probe = document.createElement('i'); probe.style.color = yellow; document.body.append(probe);
	const yc = getComputedStyle(probe).color; probe.remove();
	if (getComputedStyle(out).borderTopColor !== yc) return 'the break card is not yellow';
	if (getComputedStyle(document.querySelector('.mv-new-wires path.is-yellow')).stroke !== yc) return 'the line into the break is not yellow';
	const outs = [...document.querySelectorAll('.mv-new-outcomes button')];
	if (outs.some((b) => b.disabled)) return 'a break result cannot be pressed';
	const sc = $('#mv-new-score-home');
	if (sc.disabled) return 'the score card cannot be pressed';
	if (getComputedStyle(sc).backgroundColor === 'rgba(0, 0, 0, 0)') return 'the score card is not filled';
	// Set in, its number casting a shadow on it
	if (!/inset/.test(getComputedStyle(sc).boxShadow)) return 'the score card has no inside shadow';
	if (getComputedStyle(sc.querySelector('.mv-new-score-num')).textShadow === 'none') return 'the score casts no shadow';
	// The line into the break leaves the lag card by its edge on the breaker's side (home: left)
	const lc = $('.mv-new-lagcard').getBoundingClientRect(), y = document.querySelector('.mv-new-wires path.is-yellow').getBoundingClientRect();
	if (Math.abs(y.right - lc.left) > 1.5) return 'the line into the break does not leave on the breaker’s side';
	return null;
})()`;
// The lines follow the cards when something above them changes size after
// they were drawn (UV, 9 Dec: "connector lines are broken"): the stars, the
// names' faces or a picture arriving late move the cards inside a table that
// keeps its size. The names' block is grown 40px, then put back
const grow = `(() => { document.querySelector('#mv-new-scores .mv-new-bed > :not(.mv-new-wires)').style.paddingBottom = '40px'; return null; })()`;
const follow = `(() => {
	const lc = document.querySelector('.mv-new-lagcard').getBoundingClientRect(), out = document.querySelector('.mv-new-outcomes').getBoundingClientRect();
	const y = document.querySelector('.mv-new-wires path.is-yellow').getBoundingClientRect();
	document.querySelector('#mv-new-scores .mv-new-bed > :not(.mv-new-wires)').style.paddingBottom = '';
	if (Math.abs(y.top - (lc.top + lc.height / 2)) > 1.5) return 'the line into the break starts ' + Math.round(y.top - lc.top - lc.height / 2) + 'px off the lag card’s middle';
	if (Math.abs(y.bottom - out.top) > 1.5) return 'the line into the break ends ' + Math.round(y.bottom - out.top) + 'px off the break’s card';
	return null;
})()`;
export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_lag_id,
	as: ['player'],
	ready: 'document.querySelector("#mv-new-scores .mg-sq-scores")',
	steps: (seed) => [
		{ name: 'the new stage drawn, its squares locked', eval: check, wait: 600 },
		{ name: 'before the lag: only its switch pressable, no line', eval: before },
		{ name: 'the scores: the room round them, their cards', eval: gaps },
		{ name: 'the lag match, before the lag', shot: true },
		{ name: 'the lag set', eval: setLag, wait: 600 },
		{ name: 'after the lag: Break, the lines, the buttons', eval: after },
		{ name: 'the names’ block grows', eval: grow, wait: 400 },
		{ name: 'the lines follow the cards', eval: follow, wait: 400 },
		{ name: 'a tap on the squares reaches the score card round them', eval: `(() => {
			const sq = document.querySelector('#mv-new-scores .mg-sq-set').getBoundingClientRect();
			const at = document.elementFromPoint(sq.left + sq.width / 2, sq.top + sq.height / 2);
			return at && at.matches('.mv-new-scoreset.is-home') ? null : 'a tap there lands on ' + (at ? at.className : 'nothing');
		})()` },
		{ name: 'the undo slide under the history bars (shown for the picture, no frame yet)', eval: `(() => {
			const u = document.getElementById('undo-row');
			if (u.parentElement.id !== 'mv-new-scroll' || u.previousElementSibling.id !== 'mv-new-history') return 'the undo slide is not under the history bars';
			u.hidden = false; return null;
		})()`, wait: 300 },
		{ name: 'the lag match, after the lag', shot: true },
		{ name: 'the undo slide put away again', eval: 'document.getElementById("undo-row").hidden = true, null' },
		{ name: 'the lag match, the whole page', shot: 'full' },
		{ name: 'the light theme', eval: 'document.documentElement.dataset.theme = "light", null', wait: 400, shot: true },
		{ name: 'back to dark', eval: 'delete document.documentElement.dataset.theme, null' },
		{ name: 'a tap on the lag card', click: '.mv-new-lagcard', wait: 600 },
		{ name: 'its pop-up card', expect: 'dialog.mg-card[open]', shot: true },
		{ name: 'the schedule match', goto: '/match/?id=' + seed.match_schedule_id },
		{ name: 'its new stage drawn', eval: check, wait: 900 },
		{ name: 'the schedule match', shot: true },
		{ name: 'a finished match', goto: '/match/?id=' + seed.match_done_id, wait: 1500 },
		{ name: 'frames played', shot: true }
	]
};
