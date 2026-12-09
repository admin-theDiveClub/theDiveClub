// A changed result moves the draw on (UV, 9 Dec, Q29: "I changed the winner of
// first round … Victor should now be through"; DECISIONS 9 Dec). On the
// seed's first tournament (sixteen confirmed, its draw made), as its director,
// the first three matches of the first round:
//   Matches 1 and 2 published to their first players: both into the first
//     match of the next round, which starts.
//   Match 3 published to its first player, then changed to its second and
//     published again: the next round's place put right at once, nothing
//     asked (no match there yet), said on the card's line.
//   Match 1 changed while the match it feeds is under way: asked first, the
//     names said; answered no, the draw is left and the pill under the banner
//     says "The draw has moved on" with the change named.
//   Match 1's new winner dragged onto the place they should be in: asked, then
//     put right; the pill goes.
//   Match 1 changed back, answered no again: Update the draw on the pill puts
//     it right, said on the pill at the foot of the screen, Done clears it.
// Then the three matches put back to not started (Clear result), so the
// tournament is as the seed made it for the other checks.
import { H, js as base } from './competition-locked.mjs';
const MORE = `
const $$ = (s) => [...document.querySelectorAll(s)];
// The first round's key and the next's (k4 and k3 for sixteen)
const ROUNDS = () => { const n = Math.max(...$$('#mg-matches .mg-side[data-mk^="k"]').map((x) => Number(x.dataset.mk.slice(1).split('-')[0]))); return ['k' + n, 'k' + (n - 1)]; };
const row = (mk, slot) => $('#mg-matches .mg-side[data-mk="' + mk + '"][data-slot="' + slot + '"]');
const nameAt = (mk, slot) => { const r = row(mk, slot); const n = r && r.querySelector('.mg-side-name'); return r && r.dataset.key && n ? n.textContent.trim() : ''; };
const said = () => (card() ? (card().querySelector('.status') || {}).textContent || '' : '');
const asked = () => JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
const answer = (yes) => { if (yes) sessionStorage.removeItem('pc.confirm'); else sessionStorage.setItem('pc.confirm', 'no'); };
const pill = () => { const p = $('#mg-drift'); return p && !p.hidden && p.hasAttribute('data-shown') ? p : null; };
const foot = () => { const p = $('#mg-draw-said'); return p && !p.hidden && p.hasAttribute('data-shown') ? p : null; };
const open = async (mk) => { const r = row(mk, 0); if (!r) return 'no match ' + mk + ' on the draw'; r.closest('.mg-match').click(); if (!(await until(card, 6000))) return 'no card for ' + mk; await quiet(); return null; };
// What wins a match on its card: a race to n, n; best of n, a majority
const wins = () => { const t = (card().querySelector('.mg-entry-settings .person-sub') || {}).textContent || ''; const m = t.match(/(Race to|Best of)\\s+(\\d+)/i); if (!m) return 0; const n = Number(m[2]); return /best/i.test(m[1]) ? Math.floor(n / 2) + 1 : n; };
const put = (id, v) => { const el = card().querySelector('#' + id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
// The open card's match started if it is not, scored, published
const result = async (mk, homeWins) => {
	let e = await open(mk); if (e) return e;
	const start = actButton('Start match');
	if (start && !start.disabled) { start.click(); if (!(await until(() => card() && card().querySelector('#mg-mc-home'), 12000))) return mk + ': no score boxes after Start match: ' + said(); await quiet(); }
	const n = wins(); if (!n) return mk + ': no win condition on the card';
	if (homeWins) { put('mg-mc-away', 0); put('mg-mc-home', n); } else { put('mg-mc-home', 0); put('mg-mc-away', n); }   // the loser first: one side only may reach n
	await sleep(900); await quiet();
	const pub = actButton('Publish');
	if (!pub || pub.disabled) return mk + ': Publish is not open after ' + (homeWins ? n + '-0' : '0-' + n) + ': ' + said();
	pub.click();
	if (!(await until(() => card() && actButton('Publish') && actButton('Publish').disabled, 15000))) return mk + ': not published: ' + said();
	await quiet();
	return null;
};
// A match back to not started, by its card's own buttons (as competition-locked-match)
const back = async (mk) => {
	let cleared = false;   // Clear result once (a published result off), then a walkover and its undo take the match off and back
	for (let n = 0; n < 6; n++) {
		if (!card()) { const e = await open(mk); if (e) return e; }
		const live = (w) => { const b = actButton(w) || [...card().querySelectorAll('.mg-mc-hang button')].find((x) => x.textContent.trim().startsWith(w)); return b && !b.disabled ? b : null; };
		if (live('Start match')) { await close(); return null; }
		const b = card().querySelector('.mg-mc-hang button.is-on') || (!cleared && live('Clear result')) || live('W/O to') || live('Clear result');
		if (b && /^Clear result/.test(b.textContent.trim())) cleared = true;
		if (!b) { const t = card().textContent; await close(); return mk + ': nothing on the card to put it back with: ' + t.slice(0, 160); }
		const state = () => card() ? [...card().querySelectorAll('button.mg-mc-act')].map((x) => x.dataset.key + (x.disabled ? '-' : '+') + (x.classList.contains('is-on') ? '*' : '')).join() : '';
		const was = state();
		b.click();
		if (!(await until(() => state() !== was, 15000))) { const t = b.textContent; await close(); return mk + ': ' + t + ' did nothing'; }
		await quiet();
	}
	await close();
	return mk + ' is not back to not started';
};
// A place dragged onto another, as a mouse does it (the draw's own drag: 6px, then the place under the pointer)
const drag = async (fromAt, toAt) => {
	await quiet();   // a live read redraws the draw: each place is found again when it is used
	const from = fromAt();
	from.scrollIntoView({ block: 'center', inline: 'center' }); await sleep(300);
	let a = from.getBoundingClientRect();
	const at = (el, x, y, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
	at(from, a.left + a.width / 2, a.top + a.height / 2, 'pointerdown');
	at(document, a.left + a.width / 2 + 10, a.top + a.height / 2 + 10, 'pointermove');
	toAt().scrollIntoView({ block: 'center', inline: 'center' }); await sleep(300);
	const to = toAt(), b = to.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
	at(document, x, y, 'pointermove');
	await sleep(100);
	const under = document.elementFromPoint(x, y);
	// What the drop met, for a failure's words
	const seen = 'dragging ' + !!$('.mg-ghost') + ', over ' + (under ? under.className : 'nothing') + ', the place marked ' + to.classList.contains('is-drop') + ' at ' + Math.round(x) + ',' + Math.round(y);
	at(document, x, y, 'pointerup');
	return seen;
};
`;
const js = (body) => base(MORE + body);
const PUT_BACK = `const [R1] = ROUNDS(); answer(true); for (const i of [0, 1, 2]) { const e = await back(R1 + '-' + i); if (e) return e; } return null;`;
export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director'],
	dialogs: true,   // the draw's questions answered: yes, or no while pc.confirm is 'no'
	ready: '!!document.querySelector(".mg-sport.is-banner") && !!document.querySelector("#mg-matches .mg-match.has-sides")',
	steps: () => [
		{ name: 'run it (a switch left on by another check)', eval: js('return await seeAs(false);') },
		{ name: 'the first three matches not started (a run stopped half way)', eval: js(PUT_BACK) },
		{ name: 'matches 1 and 2 to their first players: both go through', eval: js(`const [R1, R2] = ROUNDS();
			const h1 = nameAt(R1 + '-0', 0), h2 = nameAt(R1 + '-1', 0); if (!h1 || !h2) return 'the first matches have no players';
			let e = await result(R1 + '-0', true); if (e) return e; await close();
			e = await result(R1 + '-1', true); if (e) return e; await close();
			if (!(await until(() => nameAt(R2 + '-0', 0) === h1 && nameAt(R2 + '-0', 1) === h2, 10000))) return 'the next round shows ' + nameAt(R2 + '-0', 0) + ' and ' + nameAt(R2 + '-0', 1) + ', not ' + h1 + ' and ' + h2;
			await quiet();
			return pill() ? 'the pill says the draw moved on when it has not: ' + pill().textContent : null;`) },
		{ name: 'match 3 changed before its next match is made: put right at once, nothing asked', eval: js(`const [R1, R2] = ROUNDS();
			const h3 = nameAt(R1 + '-2', 0), a3 = nameAt(R1 + '-2', 1);
			let e = await result(R1 + '-2', true); if (e) return e; await close();
			if (!(await until(() => nameAt(R2 + '-1', 0) === h3, 10000))) return h3 + ' did not go through: ' + nameAt(R2 + '-1', 0);
			const before = asked().length;
			e = await result(R1 + '-2', false); if (e) return e;
			const line = said(); await close();
			if (!(await until(() => nameAt(R2 + '-1', 0) === a3, 10000))) return 'the next round still shows ' + nameAt(R2 + '-1', 0) + ', not ' + a3;
			if (asked().length !== before) return 'something was asked: ' + asked().slice(before).join(' | ');
			if (!/The draw has moved on/.test(line) || line.indexOf(a3) < 0) return 'the card did not say it: ' + JSON.stringify(line);
			await quiet();
			return pill() ? 'the pill is shown after the draw was put right' : null;`), shot: true },
		{ name: 'match 1 changed while its next match is under way: asked, answered no, the pill', eval: js(`const [R1, R2] = ROUNDS();
			const h1 = nameAt(R1 + '-0', 0), a1 = nameAt(R1 + '-0', 1);
			const before = asked().length;
			answer(false);
			const e = await result(R1 + '-0', false); answer(true); if (e) return e; await close();
			const q = asked().slice(before).find((x) => /The draw has moved on/.test(x));
			if (!q) return 'nothing was asked: ' + asked().slice(before).join(' | ');
			if (q.indexOf(a1 + ' in place of ' + h1) < 0 || !/already started/.test(q)) return 'the question does not name them: ' + q;
			if (nameAt(R2 + '-0', 0) !== h1) return 'answered no, the draw changed anyway: ' + nameAt(R2 + '-0', 0);
			const p = await until(pill, 8000);
			if (!p) return 'no pill saying the draw moved on';
			const t = p.textContent;
			if (!/The draw has moved on/.test(t) || t.indexOf(a1 + ' in place of ' + h1) < 0 || !/Update the draw/.test(t)) return 'the pill says ' + JSON.stringify(t);
			p.scrollIntoView({ block: 'center' }); await sleep(400);
			return null;`), shot: true },
		{ name: 'the new winner dragged onto their place: asked, put right, the pill gone', eval: js(`const [R1, R2] = ROUNDS();
			const a1 = nameAt(R1 + '-0', 1), before = asked().length;
			const seen = await drag(() => row(R1 + '-0', 1), () => row(R2 + '-0', 0));
			if (!(await until(() => nameAt(R2 + '-0', 0) === a1, 12000))) return 'the drop changed nothing: ' + nameAt(R2 + '-0', 0) + '; asked: ' + asked().slice(before).join(' | ') + '; said: ' + ((foot() || {}).textContent || '') + '; ' + seen;
			if (!asked().slice(before).some((x) => /The draw has moved on/.test(x))) return 'the drop asked nothing first';
			await quiet();
			if (await until(() => !pill(), 6000) === null) return 'the pill is still shown';
			return null;`) },
		{ name: 'match 1 changed back, answered no: Update the draw on the pill', eval: js(`const [R1, R2] = ROUNDS();
			const h1 = nameAt(R1 + '-0', 0);
			// The match it feeds started again first (the drop took the last one off the draw), so the change is asked
			let e = await open(R2 + '-0'); if (e) return e;
			const start = actButton('Start match'); if (start && !start.disabled) { start.click(); await until(() => card() && actButton('Start match') && actButton('Start match').disabled, 12000); await quiet(); }
			await close();
			answer(false);
			e = await result(R1 + '-0', true); answer(true); if (e) return e; await close();
			const p = await until(pill, 8000); if (!p) return 'no pill; the next round shows ' + nameAt(R2 + '-0', 0) + ' v ' + nameAt(R2 + '-0', 1) + '; asked: ' + asked().slice(-2).join(' | ').slice(0, 300) + '; card said: ' + said();
			const go = [...p.querySelectorAll('button')].find((b) => /Update the draw/.test(b.textContent)); if (!go) return 'no Update the draw on the pill';
			go.click(); await quiet();
			if (!(await until(() => nameAt(R2 + '-0', 0) === h1, 12000))) return 'Update the draw changed nothing: ' + nameAt(R2 + '-0', 0) + '; ' + ((foot() || {}).textContent || '');
			const f = await until(foot, 6000);
			if (!f || !/The draw has moved on/.test(f.textContent)) return 'the foot of the screen does not say it: ' + (f ? f.textContent : 'no pill');
			const r = f.getBoundingClientRect();
			if (r.bottom > innerHeight || r.top < innerHeight / 2) return 'the pill is not at the foot of the screen: ' + Math.round(r.top) + '-' + Math.round(r.bottom) + ' of ' + innerHeight;
			if (await until(() => !pill(), 6000) === null) return 'the pill under the banner is still shown';
			return null;`), shot: true },
		{ name: 'the foot of the screen in the light theme', eval: js(`document.documentElement.dataset.theme = 'light'; await sleep(400); return foot() ? null : 'gone';`), shot: true },
		{ name: 'Done clears the foot of the screen', eval: js(`delete document.documentElement.dataset.theme;
const f = $('#mg-draw-said'); const done = f && [...f.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Done'); if (!done) return 'no Done';
			done.click(); return (await until(() => !foot(), 3000)) ? null : 'still shown';`) },
		{ name: 'the three matches put back to not started', eval: js(PUT_BACK) }
	]
};
