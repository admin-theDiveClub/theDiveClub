// A team night played through on the match page (docs/design/new-ui.md §6,
// P6): the night's scorecard, which was /leagues/card/ and is now /match/?m=
// for a team match. On the local copy, the seed's card league: Cue Tips
// (Players 01 to 04, Player 01 captain) at home to Pocket Aces (Players 06 to
// 09, Player 06 captain), teams of three. One story across the visitors, in
// this order, each step doing its part only if it is still to do, so a second
// width (or a second run) checks what the first left:
//   player6     the away captain, by the OLD address (it forwards): the lineup
//               as ordered rows with the positions as squares, the home side
//               face down, a player moved by the handle's arrow key, Lock on
//               the yellow pill. The home side stays face down.
//   player      the home captain: the away side face down though it is locked
//               (the blind exchange), Lock; both lineups open; every frame
//               given on the sessions' W switches; Sign on the yellow pill.
//   director    runs the league: signs for the away side on the yellow pill;
//               the card is agreed; Head to head / By session on the icon
//               switch; the changelog folded.
//   player2     plays for the home side: reads the finished card.
//   player12    in neither team: reads it.
//   signed out  is asked to sign in.
// The page's own questions (Lock this lineup? Sign this card?) are answered yes.

const sleepJs = 'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));';
const onCard = { name: 'the scorecard on the match page', eval: `location.pathname === '/match/' && !document.getElementById('team-card').hidden && document.getElementById('match-page').hidden ? null : 'the card is not shown on /match/: ' + location.pathname`, wait: 800 };
// A captain setting their own side: the new drawing, then a move by the arrow key
const setting = (side) => `(async () => {
	${sleepJs}
	const lock = document.getElementById('lock-btn');
	if (lock.hidden) return null;   // locked on an earlier run
	if (document.getElementById('tc-foot').hidden) return 'Lock is not on the yellow pill';
	if (!document.getElementById('tc-msg').hasAttribute('data-shown')) return 'no message over the yellow pill';
	let box = document.querySelector('.lu-team.is-managing');
	if (!box || box.dataset.side !== '${side}') return 'not setting the ${side} side';
	if (box.querySelectorAll('.tc-drag:not(:disabled)').length < 3) return 'the rows have no handles';
	if (box.querySelectorAll('tr.lu-order-row .tc-sq').length < 3) return 'the positions are not squares';
	if (!box.querySelector('.tc-meter .mg-sq-meter')) return 'no squares meter over the lineup';
	if (box.querySelector('.lu-move')) return 'the arrows pill is still drawn';
	const other = document.querySelector('.lu-team:not(.is-managing)');
	if (!other.classList.contains('is-facedown')) return 'the other side is not face down';
	if ([...other.querySelectorAll('.lu-row-sc .sd-name')].some((td) => td.textContent.trim() !== '–')) return 'a name shows on the face-down side';
	const first = box.querySelector('tr.lu-order-row').dataset.player;
	const h = box.querySelectorAll('.tc-drag:not(:disabled)')[1];
	h.focus();
	h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
	await sleep(500);
	box = document.querySelector('.lu-team.is-managing');
	return box.querySelector('tr.lu-order-row').dataset.player !== first ? null : 'the arrow key did not move the player';
})()`;
const lockIt = `(() => { const b = document.getElementById('lock-btn'); if (!b.hidden) b.click(); return null; })()`;
// Every frame without a result given to the home side, on its W switch
const play = `(async () => {
	${sleepJs}
	const todo = () => { const seen = new Set(); return [...document.querySelectorAll('select[data-action=win][data-frame]')].filter((s) => !s.disabled && !s.value && !seen.has(s.dataset.frame) && seen.add(s.dataset.frame)); };
	for (let i = 0; i < 40; i++) {
		const next = todo()[0];
		if (!next) break;
		next.value = 'home';
		next.dispatchEvent(new Event('change', { bubbles: true }));
		await sleep(900);
	}
	await sleep(1500);
	return todo().length ? todo().length + ' frames still have no result' : null;
})()`;
const sign = (side) => `(() => { const b = document.getElementById('sign-${side}'); if (b.hidden) return null; if (document.getElementById('tc-foot').hidden || !b.closest('.tc-pill')) return 'Sign is not on the yellow pill'; b.click(); return null; })()`;
const reads = [
	onCard,
	{ name: 'the card read by somebody who cannot change it', eval: `(() => {
		if (!document.getElementById('tc-foot').hidden) return 'the yellow pill is offered';
		if (document.getElementById('sign-panel').hidden) return 'the result is not shown';
		return document.getElementById('sum-home-score').textContent === '9' ? null : 'the home score says ' + document.getElementById('sum-home-score').textContent;
	})()`, wait: 600, shot: 'full' }
];

export default {
	db: 'local',
	dialogs: true,
	as: ['player6', 'player', 'director', 'player2', 'player12', 'signed-out'],
	path: (seed, visitor) => (visitor === 'player6' ? '/leagues/card/?m=' : '/match/?m=') + seed.card_match_id,
	ready: '!document.getElementById("match-notice").hidden || (!document.getElementById("team-card").hidden && (!document.getElementById("lineups").hidden || !document.getElementById("sign-panel").hidden))',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [{ name: 'asked to sign in', eval: '/Please sign in/.test(document.getElementById("match-notice").textContent) ? null : "no sign-in asked"', shot: true }];
		if (visitor === 'player6') return [
			{ name: 'the old address forwards', eval: `location.pathname === '/match/' && new URLSearchParams(location.search).get('m') === ${JSON.stringify(seed.card_match_id)} ? null : 'the card is at ' + location.pathname + location.search` },
			onCard,
			{ name: 'the away lineup being set', eval: setting('away'), shot: 'full' },
			{ name: 'Lock on the yellow pill', eval: lockIt, wait: 2500 },
			{ name: 'locked, the home side still face down', eval: `(() => {
				if (!document.getElementById('lock-btn').hidden) return 'Lock is still offered';
				if (document.getElementById('lineups').hidden) return null;   // the home side locked too, on an earlier run
				const home = document.querySelector('.lu-team[data-side=home]');
				return home.classList.contains('is-facedown') ? null : 'the home side is not face down';
			})()`, shot: 'full' }
		];
		if (visitor === 'player') return [
			onCard,
			{ name: 'the away side locked and face down', eval: `(() => {
				if (document.getElementById('lineups').hidden) return null;   // both locked on an earlier run
				const away = document.querySelector('.lu-team[data-side=away]');
				if (!away.classList.contains('is-facedown')) return 'the locked away side is not face down';
				return /Locked/.test(away.querySelector('.lu-state').textContent) ? null : 'the away side does not say it is locked';
			})()` },
			{ name: 'the home lineup being set', eval: setting('home'), shot: 'full' },
			{ name: 'Lock on the yellow pill', eval: lockIt, wait: 3000 },
			{ name: 'both lineups open', eval: `document.getElementById('lineups').hidden && !document.getElementById('sign-panel').hidden ? null : 'the lineups did not give way to the scorecard'`, shot: 'full' },
			{ name: 'every frame to the home side', eval: play, wait: 800 },
			{ name: 'the score counted', eval: `document.getElementById('sum-home-score').textContent === '9' ? null : 'the home score says ' + document.getElementById('sum-home-score').textContent`, shot: 'full' },
			{ name: 'Sign on the yellow pill', eval: sign('home'), wait: 2500 },
			{ name: 'signed for home', eval: `document.getElementById('sign-home').hidden ? null : 'Sign for home is still offered'`, shot: 'full' }
		];
		if (visitor === 'director') return [
			onCard,
			{ name: 'the director signs for away', eval: sign('away'), wait: 2500 },
			{ name: 'the card agreed', eval: `(() => {
				if (!document.getElementById('sign-away').hidden || !document.getElementById('sign-home').hidden) return 'a signature is still offered';
				return document.getElementById('tc-foot').hidden ? null : 'the yellow pill stays with nothing to press';
			})()`, shot: 'full' },
			{ name: 'Head to head on the icon switch', eval: `(() => {
				const pick = document.getElementById('player-view-pick');
				if (!pick || document.querySelector('#player-views .cp-view')) return 'the views are not an icon switch';
				if (pick.checked) pick.click();
				return document.getElementById('h2h-view').hidden || document.getElementById('player-view-name').textContent !== 'Head to head' ? 'Head to head is not shown' : null;
			})()`, shot: { of: '.sf-frames' } },
			{ name: 'By session on the icon switch', eval: `(() => { document.getElementById('player-view-pick').click(); return !document.getElementById('session-view').hidden && document.getElementById('h2h-view').hidden && document.getElementById('player-view-name').textContent === 'By session' ? null : 'By session is not shown'; })()`, wait: 400, shot: { of: '.sf-frames' } },
			{ name: 'back to Head to head', eval: `(() => { document.getElementById('player-view-pick').click(); return document.getElementById('h2h-view').hidden ? 'Head to head did not come back' : null; })()` },
			{ name: 'the changelog folded', eval: `document.getElementById('changed-since').open ? 'the changelog is open' : null` },
			{ name: 'the league’s name leads back to the league', eval: `(() => { const a = document.querySelector('#card-line a.tc-league-link'); return a && /^\\/competition\\/\\?c=[0-9a-f-]{36}&k=league$/.test(a.getAttribute('href')) ? null : 'no link to the league over the banner'; })()` }
		];
		return reads;
	}
};
