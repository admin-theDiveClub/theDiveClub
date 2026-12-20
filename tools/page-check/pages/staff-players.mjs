// The owner's players page (UV, 20 Dec; /staff/players/, staff-players.js, tdc_owner_players,
// tdc_owner_player_pairs):
//   venue-owner  The Dive Club's owner: its tile; walk-ins made to look like somebody (one like
//                an account, two pairs of walk-ins, each run's own word in their names); Check
//                these; a walk-in and an account's card (Link now, Not the same person; nothing
//                to ask about); a pair set aside, gone; one walk-in dragged onto the other, the
//                one dropped onto kept; the search opening Everyone; a person's card
//   player       told the page is not theirs
// It links no account (the seed's accounts are kept between runs): Link now is tested in the
// database (219_owner_players).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const ids = () => JSON.parse(sessionStorage.getItem('pp') || '{}');
const pairOf = (id) => $('#players .staff-pair [data-player="' + id + '"]');
const open = async (id) => { const p = await until(() => pairOf(id)); if (!p) return 'no pair for ' + id; p.closest('.staff-pair').click(); return (await until(() => $(C + '.staff-pair-sides'))) ? (await sleep(600), null) : 'no card'; };
const close = async () => { $(C + '.cc-icon[aria-label=Close]').click(); await until(() => !$(C)); await sleep(300); };
const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const pointer = (type, el, at) => (el || document).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0, clientX: at.x, clientY: at.y }));
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
export default {
	db: 'local',
	dialogs: true,
	as: ['venue-owner', 'player'],
	path: (seed, visitor) => visitor === 'player' ? '/matches/' : '/staff/',
	ready: '!!document.querySelector("main")',
	steps: (seed, visitor) => {
		if (visitor === 'player') return [{ name: 'the page refuses', goto: '/staff/players/', expect: '#status-msg.error', expectError: true }];
		const like = seed.players[6];
		return [
			step('its tile', `const t = await until(() => { const x = $('#players-tile'); return x && !x.hidden && x; }); return t ? null : 'no tile';`),
			step('walk-ins made to look like somebody', `
				const word = 'Pc' + Date.now().toString(36).replace(/[0-9]/g, (d) => 'abcdefghij'[d]);
				const make = async (name) => { const { data, error } = await supabaseClient.rpc('tdc_create_walk_in', { p_venue_id: '${seed.venue_id}', p_display_name: name }); if (error) throw new Error(error.message); return data; };
				sessionStorage.setItem('pp', JSON.stringify({ word, like: await make(${JSON.stringify(like.display_name)}),
					from: await make('Orrin Delph ' + word), into: await make('Orrin Delph ' + word),
					a: await make('Hesk Varlo ' + word), b: await make('hesk varlo ' + word) }));
				return null;`),
			{ name: 'the page', goto: '/staff/players/', expect: '#players .staff-pair', shot: 'full' },
			step('Check these: a walk-in beside an account first', `
				const { like, from, into } = ids();
				if (!pairOf(like) || !pairOf(from) || !pairOf(into)) return 'a pair is missing';
				const first = $('#players .staff-pair');
				return /Account/.test(first.innerText) ? ($('#players').scrollWidth <= $('#players').clientWidth + 1 ? null : 'wider than the page') : 'the first pair has no account: ' + first.innerText;`),
			step('a walk-in and an account’s card', `
				const no = await open(ids().like); if (no) return no;
				const words = $$(C + '.fd-page .btn').map((b) => b.textContent).join();
				if (words !== 'Link now,Not the same person') return words;
				return /Nothing to ask about/.test($(C + '.fd-page').innerText) ? null : 'no word on asking';`, { shot: true }),
			step('a pair set aside', `
				await close();
				const no = await open(ids().a); if (no) return no;
				[...$$(C + '.fd-page .btn')].find((b) => b.textContent === 'Not the same person').click();
				if (!(await until(() => !$(C) && !pairOf(ids().a)))) return 'the pair is still there';
				return /two people/.test($('#status-msg').textContent) ? null : $('#status-msg').textContent;`),
			step('one walk-in dropped onto the other', `
				const { from, into } = ids();
				const src = pairOf(from), dst = pairOf(into);
				src.scrollIntoView({ block: 'center' }); await sleep(200);
				const a = centre(src), b = centre(dst);
				pointer('pointerdown', src, a);
				pointer('pointermove', document, { x: a.x + 10, y: a.y + 10 });
				pointer('pointermove', document, b);
				if (!dst.classList.contains('is-drop')) return 'the place to drop is not outlined';
				pointer('pointerup', document, b);
				if (!(await until(() => /Joined/.test($('#status-msg').textContent)))) return 'not joined: ' + $('#status-msg').textContent;
				const { data, error } = await supabaseClient.rpc('tdc_owner_players'); if (error) return error.message;
				const has = (id) => data.some((p) => p.id === id);
				return !has(from) && has(into) ? null : 'from ' + has(from) + ', into ' + has(into);`, { shot: true }),
			step('the search opens Everyone', `
				const i = $('#players input[type=search]'); i.value = 'Orrin Delph ' + ids().word; i.dispatchEvent(new Event('input', { bubbles: true }));
				const rows = await until(() => $('#players details.staff-everyone[open]') && $$('#players .staff-players tbody tr').length === 1 && $$('#players .staff-players tbody tr'));
				return rows ? null : 'Everyone: ' + $$('#players .staff-players tbody tr').length + ' rows';`, { shot: 'full' }),
			step('a person’s card', `
				$('#players .staff-players tbody tr .is-venue').click();
				if (!(await until(() => $(C + '.staff-pair-side')))) return 'no card'; await sleep(600);
				return $(C + 'a.btn').getAttribute('href') === '/staff/?p=' + ids().into ? null : $(C + 'a.btn').href;`, { shot: true })
		];
	}
};
