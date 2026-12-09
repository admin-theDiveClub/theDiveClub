// A player's card on the match page (UV, 9 Dec: "clicking on a player's name
// or pic should open a pop-up with their rating, star and basic profile
// details. A button should be present to take you to their full profile";
// match.js, openPlayerCard). The seed's finished singles match, as Player 01,
// once the stars are read: a tap on Player 02's name opens their card, the
// person screen's head with the rating on its rim (the stage's star's), the
// star, the profile's facts (Teams, Status, Member since) and Full profile to
// /players/?p=<their id>; a tap on Player 01's picture opens theirs; Enter on
// the picture does too. Nothing is written.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(120); } return null; };
const card = () => $('dialog.mg-card[open]');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !card()); await sleep(300); };
const side = (k) => document.querySelectorAll('.mv-new-player')[k];
// What is wrong with the player's card that is up, for the player whose star is on side k
const checkCard = (k, name) => {
	const c = card(); if (!c) return 'no card opened';
	const one = c.querySelector('.mv-player-card .mv-player'); if (!one) return 'not a player card';
	if (c.querySelector('h2').textContent.trim().toLowerCase() !== name.toLowerCase()) return 'the card is titled ' + c.querySelector('h2').textContent;
	const head = one.querySelector('.mg-player'); if (!head) return 'no head';
	if (head.querySelector('.mg-player-name').textContent !== name) return 'the head names ' + head.querySelector('.mg-player-name').textContent;
	const star = side(k).querySelector('.mv-new-star'), rating = star.querySelector('.mv-new-star-rating').textContent;
	const badge = head.querySelector('.mg-player-badge'); if (!badge || badge.textContent !== rating) return 'the rating on the rim is ' + (badge ? badge.textContent : 'missing') + ', the stage says ' + rating;
	if (!one.querySelector('.mv-player-star svg')) return 'no star';
	const dts = [...one.querySelectorAll('.mg-facts dt')].map((d) => d.textContent);
	for (const w of ['Teams', 'Status', 'Member since']) if (!dts.includes(w)) return 'no ' + w + ' (facts: ' + dts.join(', ') + ')';
	const go = one.querySelector('a.mv-player-go');
	if (!go || go.textContent !== 'Full profile') return 'no Full profile';
	if (go.getAttribute('href') !== '/players/?p=' + star.dataset.id) return 'Full profile goes to ' + go.getAttribute('href');
	return null;
};
`;
const step = (name, body, more) => Object.assign({ name, eval: '(async () => {' + H + body + '})()' }, more || {});

export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'document.querySelectorAll(".mv-new-star svg").length === 2',
	steps: () => [
		step('the picture and names show they can be tapped', `
			const t = side(1).querySelector('.mv-new-name');
			if (!t.matches('.mv-new-who-tap[role=button]')) return 'the name is not a button';
			if (getComputedStyle(t).cursor !== 'pointer') return 'the name shows no pointer';
			if (!side(0).querySelector('.mg-sq-face').matches('[role=button][tabindex="0"]')) return 'the picture is not a keyboard stop';
			return null;`),
		step('a tap on Player 02’s name: their card', `
			side(1).querySelector('.mv-new-name').click();
			if (!(await until(() => card() && card().querySelector('.mv-player .mg-facts')))) return card() ? 'the facts never came' : 'no card opened';
			return checkCard(1, 'Player 02');`, { wait: 500, shot: true }),
		step('closed', 'await close(); return null;'),
		step('a tap on Player 01’s picture: theirs', `
			side(0).querySelector('.mg-sq-face').click();
			if (!(await until(() => card() && card().querySelector('.mv-player .mg-facts')))) return 'no card with facts';
			const bad = checkCard(0, 'Player 01'); await close(); return bad;`),
		step('Enter on the picture opens it too', `
			const f = side(0).querySelector('.mg-sq-face'); f.focus();
			f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			const ok = await until(() => card() && card().querySelector('.mv-player'));
			await close(); return ok ? null : 'Enter opened nothing';`)
	]
};
