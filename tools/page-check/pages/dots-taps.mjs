// The dots on what was tapped (UV, 8 and 9 Dec; ui-list 195; docs/systems/
// dots.md): wherever a tap waits on the network, the dots play on the thing
// tapped, inside a button's edges, inside anything typed into (a search, a
// number box) and the score squares (UV, 9 Dec), on the part of a card
// that is loading; on the match page on the score, never on the info ring.
// No icon draws itself stroke by stroke anywhere (a stepper's chevrons and a
// switch's icon fade). Each call is slowed in the page (its fetch held 3 s)
// so the dots can be seen; each is pictured dark, then light.
//
//   director  on the seed's first tournament (not public): the Status card's
//             loading part; the Co-ordinators search, Add and a cross (Player
//             03 added, then taken off again); a match started, a score typed
//             (on its number box) and a square tapped (on that square; UV,
//             9 Dec), then put back to not started as competition-locked-
//             match does, so the tournament is as the seed made it; the
//             Format card's stepper (chevrons fading, nothing saved); the
//             Season name card's switch (nothing saved).
//   player    New Match: the opponent search; the match started (a new one
//             each run), a frame given (the score), a frame abandoned from
//             Match settings (its button, under the table).
import { H, js as base } from './competition-locked.mjs';

const SLOW = 3000, SLOW_MATCH = 1200;
// The watch: every set of dots seen, where it plays against its target, and
// anything drawn stroke by stroke. Put on again after the page moves.
const W = `
const SLOW = location.pathname.startsWith('/match') ? ${SLOW_MATCH} : ${SLOW};
if (!window.__dl) {
	window.__dl = { sets: [], drawn: [], faded: [] };
	window.__seen = new WeakSet();
	const desc = (el) => el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '') : 'nothing';
	window.__desc = desc;
	setInterval(() => {
		if (typeof TDCDots === 'undefined') return;
		for (const p of TDCDots.state.playing) {
			if (__seen.has(p.target) || !p.at) continue;
			__seen.add(p.target);
			// beside a row of parts (the squares): beside the parts, as dots.js measures
			let b = p.target.getBoundingClientRect();
			if (p.beside && p.target.children.length && !p.target.matches('input, textarea')) {
				const qs = [...p.target.children].map((c) => c.getBoundingClientRect()).filter((q) => q.width || q.height);
				if (qs.length) b = { left: Math.min(...qs.map((q) => q.left)), right: Math.max(...qs.map((q) => q.right)), top: Math.min(...qs.map((q) => q.top)), bottom: Math.max(...qs.map((q) => q.bottom)) };
			}
			const card = p.target.closest('dialog[open]');
			const layerOk = card ? !![...card.children].find((c) => c.classList.contains('tdc-dots') && c.querySelector('.tdc-dots-set')) : true;
			__dl.sets.push({ el: p.target, desc: desc(p.target), at: p.at, box: { l: b.left, r: b.right, t: b.top, b: b.bottom }, beside: p.beside, layerOk });
		}
		for (const a of document.getAnimations()) {
			const t = a.effect && a.effect.target;
			let frames = []; try { frames = a.effect.getKeyframes(); } catch (e) {}
			if (a.transitionProperty === 'stroke-dashoffset' || frames.some((k) => 'strokeDashoffset' in k || 'stroke-dashoffset' in k)) __dl.drawn.push(desc(t));
			if (t && t.closest && t.closest('.tdc-chevron') && frames.some((k) => 'opacity' in k)) __dl.faded.push(desc(t));
		}
	}, 30);
	const f = window.fetch;
	window.__slow = 0;
	window.fetch = async (...a) => { const u = String((a[0] && a[0].url) || a[0]); if (window.__slow && /:54321\\//.test(u)) await new Promise((r) => setTimeout(r, window.__slow)); return f.apply(window, a); };
}
// A tap with its calls slowed: the dots must show on want, placed as kind
// ('inside' or 'beside'); returns at once, the dots still playing, for the
// pictures. settle() after.
const probe = async (what, act, want, kind) => {
	window.__slow = SLOW;
	window.__seen = new WeakSet();
	const from = __dl.sets.length;
	const bad = await act();
	if (bad) return what + ': ' + bad;
	const got = await until(() => __dl.sets.slice(from).find((x) => x.el.matches(want)), 5000);
	if (!got) return what + ': no dots on ' + want + '; dots on: ' + (__dl.sets.slice(from).map((x) => x.desc).join(', ') || 'nothing');
	const others = __dl.sets.slice(from).filter((x) => x !== got && !x.el.matches('.tdc-card-spot'));
	if (others.length) return what + ': dots on ' + others.map((x) => x.desc).join(', ') + ' as well';
	if (!got.layerOk) return what + ': the dots are behind the card (no layer in it)';
	const { at, box } = got;
	if (kind === 'inside') {
		if (got.beside) return what + ': the dots are beside, not inside';
		if (at.cx < box.l || at.cx > box.r || at.cy < box.t || at.cy > box.b) return what + ': the dots play outside it';
		if (at.r > Math.min(box.r - box.l, box.b - box.t) / 2 + 0.5) return what + ': the dots reach past its edges (' + at.r.toFixed(1) + 'px)';
	} else {
		if (!got.beside) return what + ': the dots are on it, not beside';
		if ((at.cx >= box.l && at.cx <= box.r) || at.cy < box.t || at.cy > box.b) return what + ': the dots are not beside it';
		if (at.cx + at.r > document.documentElement.clientWidth || at.cx - at.r < 0) return what + ': the dots go off the screen';
	}
	// The pictures are taken while the call is still out: the check waits for
	// the network to be quiet before each one, so it is told it is, until settle()
	await sleep(350);
	if (!window.__quiet) { window.__quiet = TDCNet.quiet; TDCNet.quiet = () => Promise.resolve(); }
	return null;
};
const settle = async () => { if (window.__quiet) { TDCNet.quiet = window.__quiet; window.__quiet = null; } await quiet(); window.__slow = 0; await sleep(400); };
// A button on the card by its words, wherever the card puts it
const actAny = (words) => card() && [...card().querySelectorAll('button, [role=button]')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const theme = (t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
`;
const js = (body) => base(W + body);
// Pictured dark (the step itself), then light, the dots still playing; then back
const both = (name, body) => [
	{ name, eval: js(body), shot: true },
	{ name: name + ' (light)', eval: js('theme("light"); await sleep(150); return null;'), shot: true },
	{ name: name + ': back', eval: js('theme(null); await settle(); return null;') }
];
// The tournament's first match, back to not started (competition-locked-match)
const SEL = '#mg-matches .mg-match.has-sides:not(.is-bye)';
const BACK = `const SEL = ${JSON.stringify(SEL)};
	for (let n = 0; n < 6; n++) {
		if (!card()) { $(SEL).click(); await until(card); await quiet(); }
		if (actAny('Start match')) { await close(); return null; }
		const b = actAny('Undo the walkover') || actAny('W/O to') || actAny('Clear result');
		if (!b) { const t = card().textContent; await close(); return 'nothing on the card to put the match back with: ' + t.slice(0, 160); }
		b.click();
		if (!(await until(() => !b.isConnected, 15000))) { const t = b.textContent; await close(); return t + ' did nothing'; }
		await quiet();
	}
	await close();
	return 'the match is not back to not started';`;
const official = (name) => `[...document.querySelectorAll('dialog.mg-card[open] .mg-official')].find((r) => r.querySelector('.person-name') && r.querySelector('.person-name').textContent === ${JSON.stringify(name)})`;
const nothingDrawn = { name: 'nothing drew itself stroke by stroke', eval: js(`return __dl.drawn.length ? 'drawn stroke by stroke: ' + [...new Set(__dl.drawn)].join(', ') : null;`) };

const director = () => [
	{ name: 'run it (a switch left on by another check)', eval: js('return await seeAs(false);') },
	{ name: 'not started to begin with (a run stopped half way)', eval: js(BACK) },
	// A card that loads a part of itself: the dots on that part
	...both('the Status card: the dots on the part loading', `return await probe('the Status card', async () => { $('.mg-sport .mg-status').click(); return (await until(card)) ? null : 'no card'; }, '.tdc-wait-spot', 'inside');`),
	{ name: 'the Status card: closed', eval: js('await close(); return null;') },
	// Typed into and a button: inside (UV, 9 Dec)
	{ name: 'open Co-ordinators', eval: js(`$('.mg-sport .mg-directors').click(); await until(card); await quiet(); return $('#mg-official-search') ? null : 'no search on the card';`) },
	...both('the search: the dots on it', `return await probe('the search', async () => { const s = $('#mg-official-search'); s.focus(); s.value = 'Player 03'; s.dispatchEvent(new Event('input', { bubbles: true })); return null; }, '#mg-official-search', 'inside');`),
	{ name: 'choose Player 03', eval: js(`const b = await until(() => [...card().querySelectorAll('.pick-result')].find((r) => r.querySelector('.result-name').textContent === 'Player 03')); if (!b) return 'Player 03 not found'; b.click(); await sleep(200); return null;`) },
	...both('Add: the dots inside it', `return await probe('Add', async () => { const b = card().querySelector('.mg-add-go'); if (!b || b.disabled) return 'Add is off'; b.click(); return null; }, '.mg-add-go', 'inside');`),
	{ name: 'Player 03 is on', eval: js(`return (await until(() => ${official('Player 03')})) ? null : 'Player 03 is not among the co-ordinators';`) },
	...both('a cross: the dots inside it', `return await probe('the cross', async () => { const r = ${official('Player 03')}; const x = r && r.querySelector('.mg-remove'); if (!x) return 'no cross'; x.click(); return null; }, '.mg-remove', 'inside');`),
	{ name: 'Player 03 is off again', eval: js(`const gone = await until(() => !(${official('Player 03')})); await close(); return gone ? null : 'Player 03 is still a co-ordinator';`) },
	// The director's scores: on the squares
	{ name: 'start the match', eval: js(`$(${JSON.stringify(SEL)}).click(); await until(card); await quiet();
		const start = actAny('Start match'); if (!start) { await close(); return 'no Start match on the card'; }
		start.click(); return (await until(() => card() && $('#mg-mc-home'), 12000)) ? (await quiet(), null) : 'no score boxes after Start match';`) },
	...both('a score typed: the dots on its number box', `return await probe('the score', async () => { const box = $('#mg-mc-home'); box.focus(); box.value = box.value === '1' ? '2' : '1'; box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true })); return null; }, '#mg-mc-home', 'inside');`),
	// A square tapped: the dots on that square (UV, 9 Dec)
	...both('a square tapped: the dots on it', `return await probe('the square', async () => {
		document.activeElement && document.activeElement.blur();
		const row = $('#mg-mc-home').closest('.mg-sq-pick').querySelector('.mg-sq-row'), sq = row && row.children[2];
		if (!sq) return 'no third square';
		sq.scrollIntoView({ block: 'center' }); await sleep(100);
		const b = sq.getBoundingClientRect(), p = { bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerId: 7, pointerType: 'touch', button: 0, buttons: 1, isPrimary: true };
		window.__sq = sq;
		row.dispatchEvent(new PointerEvent('pointerdown', p)); window.dispatchEvent(new PointerEvent('pointerup', { ...p, buttons: 0 }));
		return null; }, '.mg-sq-box', 'inside').then((bad) => bad || (__dl.sets.filter((x) => x.el.matches('.mg-sq-box')).pop().el === window.__sq ? null : 'the dots are on another square'));`),
	{ name: 'the match put back to not started', eval: js(BACK) },
	// The stepper's chevrons fade (nothing saved)
	{ name: 'the Format card’s chevrons fade', eval: js(`$('#mg-rules .mg-rule[data-rule=format]').click(); await until(card); await quiet();
		const st = card().querySelector('.tdc-stepper'); if (!st) { await close(); return 'no stepper on the Format card'; }
		const [down, up] = st.querySelectorAll('.tdc-chevron');
		for (let i = 0; i < 40 && !down.classList.contains('is-going') && down.getClientRects().length; i++) { down.click(); await sleep(60); }
		await sleep(400); up.click(); await sleep(150);
		return __dl.faded.length ? null : 'no chevron faded';`), shot: true },
	{ name: 'the Format card: closed unsaved', eval: js('await close(); return null;') },
	// A switch's icon simply appears (nothing saved)
	{ name: 'the Season name card’s switch', eval: js(`$('.mg-sport .mg-series').click(); await until(card); await quiet();
		const sw = card().querySelector('#mg-recurring'); if (!sw) { await close(); return 'no switch'; }
		(sw.closest('.tdc-switch') || sw).click(); await sleep(120);
		return null;`), shot: true },
	{ name: 'the switch (light)', eval: js('theme("light"); await sleep(150); return null;'), shot: true },
	{ name: 'the Season name card: closed unsaved', eval: js('theme(null); await close(); return null;') },
	nothingDrawn
];

const player = () => [
	{ name: 'tap the empty place', eval: js(`$('#nm-places .nm-place[data-side=away]').click(); return (await until(() => $('dialog.mg-card[open] #nm-search'))) ? null : 'no search card';`) },
	...both('the opponent search: the dots on it', `return await probe('the search', async () => { const s = $('#nm-search'); s.focus(); s.value = 'Player 02'; s.dispatchEvent(new Event('input', { bubbles: true })); return null; }, '#nm-search', 'inside');`),
	{ name: 'tap Player 02', eval: js(`const b = await until(() => [...document.querySelectorAll('dialog.mg-card[open] .pick-result')].find((r) => r.querySelector('.person-name').textContent === 'Player 02')); if (!b) return 'Player 02 is not among the results'; b.click(); await sleep(700); return null;`) },
	nothingDrawn,
	{ name: 'Start', eval: 'document.getElementById("nm-start").click()', leaves: true },
	{ name: 'on the stage', expect: '#mv-new-score-home', wait: 1500 },
	{ name: 'the lag, if asked', eval: js(`for (let i = 0; i < 15; i++) { const lag = $('#mv-new-lag'); if (lag && !lag.disabled && lag.value === '' && $('.mv-new-lag-label').textContent === 'Lag') { lag.value = 'home'; lag.dispatchEvent(new Event('change', { bubbles: true })); await sleep(500); await quiet(); return null; } if ($('#mv-new-score-home') && !$('#mv-new-score-home').disabled) return null; await sleep(200); } return 'neither the lag nor the score to tap';`) },
	...both('a frame given: the dots on the score, not the ring', `return await probe('the frame', async () => { const hit = await until(() => $('#mv-new-score-home') && !$('#mv-new-score-home').disabled && $('#mv-new-score-home')); if (!hit) return 'no frame could be given'; hit.click(); return null; }, '#mv-new-score-home', 'inside');`),
	{ name: 'open Match settings', eval: js(`const q = $('#mv-new-more button'); if (!q) return 'no Match settings under the table'; q.click(); return (await until(() => $('dialog.mg-card[open] [data-act=abandon]'))) ? null : 'no Abandon frame on Match settings';`) },
	...both('a frame abandoned: the dots on Match settings', `return await probe('Abandon frame', async () => { $('dialog.mg-card[open] [data-act=abandon]').click(); return null; }, '#mv-new-more button', 'inside');`),
	nothingDrawn
];

export default {
	db: 'local',
	as: ['director', 'player'],
	state: 'match-toured',
	dialogs: true,   // Clear result and Undo the walkover ask first; the check answers yes
	path: (seed, visitor) => (visitor === 'player' ? '/matches/new/' : '/competition/?c=' + seed.tournament_id),
	ready: 'location.pathname.startsWith("/match") ? !!document.querySelector("#nm-places .nm-place[data-side=away]") : (!!document.querySelector(".mg-sport.is-banner") && !!document.querySelector("#mg-matches .mg-match.has-sides"))',
	steps: (seed, visitor) => (visitor === 'player' ? player() : director())
};
