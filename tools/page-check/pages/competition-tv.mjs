// The tournament's TV page (/competition/tv/?c=; docs/systems/competition.md,
// "The TV page"; UV, 7 Dec): the tournament page laid out for a TV, drawn by
// competition.js from the live database. Run it at a TV's shape:
//
//   node tools/page-check/check.mjs competition-tv --widths 1778
//
// (1778 × 1000, sixteen to nine; the page is not laid out for a phone.)
//
// Before play, on the seed's public tournament (full_tournament_id), as its
// director, a player and signed out: the event's name across the side, the
// tiles, what to do with its QR drawn, the players on the cloth with their
// places, the draw not shown; nothing scrolls and nothing takes a tap; the
// director is shown no control (seen as a player, whoever is signed in).
//
// Then, as the director only (it writes, on the local copy: a new tournament
// each run, "Check TV …", eight of the seed's players, its draw made and one
// match started): the TV turns to the draw, "Scan for your match" and the
// my-match address in the QR's place; the draw fitted to the cloth, every
// player's name whole, one match being played; Active only, the one thing
// that takes a tap, packs the draw, the gaps between its cards all alike, and
// its switch is not cut by the draw's box.
//
// Last, the tournament page itself: its QR card carries the TV page's link,
// and the director's own page still has its controls (the TV keeps its own
// settings, never the tournament page's).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const shown = (el) => !!el && !!el.offsetParent;
const at = (el) => { const b = el.getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); };
const rpc = async (fn, args) => { const { data, error } = await supabaseClient.rpc(fn, args); if (error) throw new Error(fn + ': ' + error.message); return data; };
`;
const step = (name, body) => ({ name, eval: '(async () => {' + H + body + '})()' });

// Nothing scrolls, and the side is drawn: the name, the status, the tiles, the QR
const side = () => [
	step('nothing scrolls', `
		const d = document.documentElement;
		return d.scrollHeight <= innerHeight + 1 && d.scrollWidth <= innerWidth + 1 ? null : 'the page is ' + d.scrollWidth + ' × ' + d.scrollHeight + ' in a screen of ' + innerWidth + ' × ' + innerHeight;`),
	step('the name across the side, the tournament page’s own', `
		const name = $('.tv-event-name');
		if (!name || !name.textContent.trim()) return 'no name in the side';
		if (name.textContent !== $('#cp-title').textContent) return 'the side says "' + name.textContent + '", the page "' + $('#cp-title').textContent + '"';
		if (name.scrollWidth > name.clientWidth + 1) return 'the name is cut';
		const side = $('.tv-side').getBoundingClientRect(), b = name.getBoundingClientRect();
		return b.width > side.width * 0.9 ? null : 'the name’s line is ' + Math.round(b.width) + 'px of the side’s ' + Math.round(side.width);`),
	step('the status, the four tiles and the QR', `
		if (!$('.tv-event-pic .badge')) return 'no status badge';
		if ($$('#mg-rules .mg-rule').filter(shown).length !== 4) return $$('#mg-rules .mg-rule').filter(shown).length + ' tiles shown, not 4';
		if (!(await until(() => $('.tv-qr svg')))) return 'the QR was never drawn';
		const q = $('.tv-qr').getBoundingClientRect();
		return q.width >= 200 && Math.abs(q.width - q.height) < 1 ? null : 'the QR is ' + Math.round(q.width) + ' × ' + Math.round(q.height);`),
	step('the banner, the pills and the nights are not shown', `
		for (const s of ['#mg-sport-step', '#mg-seen-as', '#mg-notes', '#mg-nights-step']) {
			const el = $(s);
			if (!el) return s + ' is not on the page (the tournament page’s script draws into it)';
			const b = el.getBoundingClientRect();
			if (shown(el) && getComputedStyle(el).visibility !== 'hidden' && b.right > 0 && b.width > 0) return s + ' shows on the TV';
		}
		return null;`)
];

const before = (seed, visitor) => [
	{ name: 'the side drawn', expect: '.tv-event-name' },
	...side(),
	step('before play: the players on the cloth, the draw not shown', `
		if (document.documentElement.dataset.tvState !== 'entries') return 'the TV’s state is ' + document.documentElement.dataset.tvState;
		if (!shown($('#mg-entities'))) return 'the players are not shown';
		if (shown($('#mg-matches'))) return 'the draw shows before play';
		const names = $$('#mg-entities .mg-entity-list[data-list=confirmed] tbody tr:not(.mg-entity-none)').length;
		if (names < 4) return names + ' confirmed players shown, not 4';
		if (!$('#mg-entities .mg-places')) return 'no places over the players';
		const cloth = $('#tv-cloth').getBoundingClientRect();
		const out = $$('#mg-entities tr').filter(shown).find((r) => { const b = r.getBoundingClientRect(); return b.bottom > cloth.bottom + 1 || b.right > cloth.right + 1; });
		return out ? 'a player runs off the cloth: ' + out.textContent.trim() : null;`),
	step('what to do says what a scan does', `
		const head = $('.tv-how-head').textContent;
		if (!['Scan to enter', 'Scan for the tournament'].includes(head)) return 'before play the card says "' + head + '"';
		const code = $('.tv-link b');
		return code && /^T-/.test(code.textContent) ? null : 'no short link typed under the QR';`),
	step('nothing takes a tap, and nobody is shown a control', `
		for (const s of ['#mg-rules .mg-rule', '#mg-entities .mg-places', '#mg-entities .mg-entity-list', '.tv-event-name']) {
			const el = $(s);
			if (!el) return 'no ' + s;
			const hit = at(el);
			if (hit && $('#tv').contains(hit)) return 'a tap on ' + s + ' reaches ' + (hit.className || hit.tagName);
		}
		if ($$('.mg-entity-paid, .mg-enter, .mg-view3').some(shown)) return 'a control or a Paid tick shows';
		return $('dialog[open]') ? 'a card is open' : null;`),
	{ name: 'before play', shot: true }
];

const underWay = (seed) => [
	step('a tournament made, its draw made and a match started (the local copy)', `
		const id = await rpc('tdc_create_tournament', { p_name: 'Check TV ' + new Date().toISOString().slice(0, 19).replace('T', ' '), p_rules: TDCMatchDef.DEFAULT_RULES, p_is_listed: true });
		for (const p of ${JSON.stringify(seed.players.slice(0, 8).map((p) => p.player_id))}) await rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: p, p_status: 'confirmed' });
		await rpc('tdc_generate_draw', { p_tournament_id: id, p_confirmed_only: true, p_replace: true });
		await rpc('tdc_resolve_draw', { p_tournament_id: id });
		let rows = await rpc('tdc_tournament_draw', { p_tournament_id: id });
		const ready = rows.find((f) => f.home_entrant_id && f.away_entrant_id && !f.match_id && !f.is_bye);
		if (!ready) return 'no match of the new draw is ready to start';
		await rpc('tdc_create_fixture_match', { p_fixture_id: ready.fixture_id });
		sessionStorage.setItem('pc.tv', id);
		location.assign('/competition/tv/?c=' + id);
		return null;`),
	{ name: 'a moment for the new page', wait: 2500 },
	{ name: 'under way: the draw', expect: 'html[data-tv-state="play"] #mg-matches .mg-match.has-sides' },
	...side(),
	step('under way: the draw fitted to the cloth, every player’s name whole', `
		const d = $('#mg-matches');
		if (!(await until(() => d.style.getPropertyValue('--tv-fs')))) return 'the draw was never fitted';
		await sleep(800);
		if (shown($('#mg-entities'))) return 'the players still show under way';
		const cloth = $('#tv-cloth').getBoundingClientRect();
		const cards = $$('#mg-matches .mg-match').filter(shown);
		if (cards.length < 7) return cards.length + ' matches drawn, not the 7 of a draw of 8';
		const out = cards.find((c) => { const b = c.getBoundingClientRect(); return b.top < cloth.top - 1 || b.bottom > cloth.bottom + 1 || b.left < cloth.left - 1 || b.right > cloth.right + 1; });
		if (out) return 'a match is off the cloth: ' + out.textContent.trim().slice(0, 40);
		const cut = $$('#mg-matches .mg-side[data-key] .mg-side-name').filter((n) => n.scrollWidth > n.clientWidth + 1);
		if (cut.length) return 'a player’s name is cut: ' + cut[0].textContent;
		if (parseFloat(d.style.getPropertyValue('--tv-fs')) < 16) return 'the cards’ text is ' + d.style.getPropertyValue('--tv-fs') + ' for a draw of 8';
		return $$('#mg-matches .mg-match.is-live').length >= 1 ? null : 'no match shows as being played';`),
	step('under way: scan for your match', `
		const head = $('.tv-how-head').textContent;
		if (head !== 'Scan for your match') return 'the card says "' + head + '"';
		if ($('.tv-how').dataset.tone !== 'live') return 'the card is not in the playing colour';
		if ($$('.tv-steps li').length !== 2) return $$('.tv-steps li').length + ' steps, not 2';
		return $('.tv-how-note') ? null : 'no line for someone not playing';`),
	step('Active only is the one thing that takes a tap, and is not cut', `
		const bar = $('#mg-matches .mg-matches-bar'), box = $('#mg-active-view');
		if (!bar || !box) return 'no Active only switch on the draw';
		const hit = at(bar);
		if (!hit || !bar.contains(hit)) return 'a tap on the switch reaches ' + (hit ? hit.className || hit.tagName : 'nothing');
		const card = $('#mg-matches .mg-match');
		if ($('#tv').contains(at(card))) return 'a tap on a match reaches the page';
		if (getComputedStyle($('#mg-matches')).overflow !== 'visible') return 'the draw’s box cuts what reaches past it: overflow ' + getComputedStyle($('#mg-matches')).overflow;
		const d = $('#mg-matches').getBoundingClientRect(), b = bar.getBoundingClientRect();
		if (Math.abs(b.right - d.right) > 1 || Math.abs(b.top - d.top) > 1) return 'the switch is not at the draw’s top right';
		const heads = $$('#mg-matches .mg-round-head').filter(shown).map((h) => { const r = document.createRange(); r.selectNodeContents(h); return r.getBoundingClientRect(); });
		return heads.some((h) => h.right > b.left && h.bottom > b.top && h.top < b.bottom) ? 'a round’s name runs under the switch' : null;`),
	{ name: 'under way', shot: true },
	step('Active only packs the draw, every gap alike', `
		$('#mg-active-view').click();
		if (!(await until(() => $('#mg-matches .mg-bracket.is-packed')))) return 'Active only did not pack the draw';
		await sleep(1200);
		for (const col of $$('#mg-matches .mg-bracket.is-packed > .mg-round')) {
			const m = [...col.querySelectorAll('.mg-slot')].filter(shown).map((s) => s.querySelector('.mg-match').getBoundingClientRect()).sort((a, b) => a.top - b.top);
			const gaps = m.slice(1).map((b, i) => Math.round(b.top - m[i].bottom));
			if (gaps.some((g) => g < 1)) return 'two cards touch: gaps ' + gaps.join(', ');
		}
		const first = $$('#mg-matches .mg-bracket.is-packed > .mg-round').map((col) => [...col.querySelectorAll('.mg-slot')].filter(shown).map((s) => s.querySelector('.mg-match').getBoundingClientRect()).sort((a, b) => a.top - b.top)).filter((m) => m.length > 2)[0];
		if (first) {
			const gaps = first.slice(1).map((b, i) => Math.round(b.top - first[i].bottom));
			if (Math.max(...gaps) - Math.min(...gaps) > 1) return 'the first round’s gaps differ: ' + gaps.join(', ');
		}
		const d = document.documentElement;
		return d.scrollHeight <= innerHeight + 1 ? null : 'the packed draw scrolls';`),
	{ name: 'active only', shot: true },
	step('back to the whole draw', `$('#mg-active-view').click(); await sleep(600); return $('#mg-matches .mg-bracket.is-packed') ? 'still packed' : null;`),
	step('to the tournament page', `location.assign('/competition/?c=' + sessionStorage.getItem('pc.tv')); return null;`),
	{ name: 'a moment for the page', wait: 2500 },
	{ name: 'the tournament page', expect: '.mg-sport.is-banner .mg-qr svg' },
	step('the director’s own page keeps its controls', `
		await quiet();
		if (shown($('#mg-seen-as'))) return 'the tournament page is seen as a player: the TV’s setting reached it';
		$('#mg-rules .mg-rule[data-rule=win]').click();
		await sleep(600);
		const card = $('dialog.mg-card[open]');
		if (!card) return 'the Win condition tile opens nothing for the director';
		card.querySelector('.cc-icon[aria-label=Close]').click();
		await sleep(500);
		return null;`)
];

// The tournament page's QR card: the TV page's link under the code
const qrCard = (id) => [
	step('the QR card opens the TV page', `
		const qr = await until(() => $('.mg-sport.is-banner .mg-qr'));
		if (!qr) return 'no QR on the banner';
		await quiet();
		qr.click();
		const card = await until(() => $('dialog.mg-card[open]'));
		if (!card) return 'the QR’s card did not open';
		if (!card.querySelector('.mg-card-qr svg')) return 'no code on the QR card';
		const tv = card.querySelector('a.mg-card-qr-tv');
		if (!tv) return 'no TV page link on the QR card';
		const want = '/competition/tv/?c=' + ${id};
		if (new URL(tv.href).pathname + new URL(tv.href).search !== want) return 'the link goes to ' + tv.href;
		const b = tv.getBoundingClientRect(), c = card.getBoundingClientRect();
		return b.width > 0 && b.left >= c.left && b.right <= c.right ? null : 'the link is not inside the card';`),
	{ name: 'the QR card', shot: true }
];

export default {
	path: (seed) => '/competition/tv/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: "!!document.querySelector('.tv-event-name') && !!document.querySelector('#mg-entities .mg-entity-list')",
	steps: (seed, visitor) => [
		...before(seed, visitor),
		...(visitor === 'director' ? [...underWay(seed), ...qrCard("sessionStorage.getItem('pc.tv')")]
			: [{ name: 'the tournament page', goto: '/competition/?c=' + seed.full_tournament_id }, { name: 'the tournament page drawn', expect: '.mg-sport.is-banner .mg-qr svg' },
				...qrCard(JSON.stringify(seed.full_tournament_id))])
	]
};
