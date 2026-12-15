// Pairs in a tournament (UV, 13 Dec; docs/design/home-cue-sports.md, step 5), on
// the local copy.
//   venue-owner  Team size made 2 vs 2, Scotch Doubles; a player added
//                waits, Interested; walk-ins pasted; a pair made by its players alone
//                and one with a name; players put on, in another order, a captain; the
//                draw filled and started; the bracket and the standings by the pairs.
//   Player 01    (on a pair) is told so, and opens their match: two a side.
//   signed out   reads the pairs by name.
import { step } from './home-new.mjs';

export const helpers = `
const kindTo = (v) => { const s = $('#mg-entry-kind'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
const shut = async () => { const c = $(C + '.cc-icon[aria-label=Close]'); if (c) { c.click(); await sleep(700); } };
const openList = async (status) => { await shut(); $('.mg-entity-list[data-list=' + status + '] .mg-entity-open').click(); await until(() => $(C + '.mg-add-box')); await sleep(600); };
const onto = async (name) => { type($('#mg-member-search'), name); const hit = await until(() => $$(C + '.pick-result').find((r) => r.querySelector('.person-name').textContent === name)); if (!hit) return name + ' is not among the results'; const n = $$(C + '.mg-member').length; hit.click(); if (!(await until(() => $$(C + '.mg-member').length === n + 1))) return name + ' was not put on: ' + said(); await sleep(500); return null; };
const side = async (name, people) => { await openList('confirmed'); kindTo('team'); await sleep(300); if (name) type($('#mg-entry-search'), name); await sleep(300); (await until(() => $$(C + '.pick-result')[0])).click(); if (!(await until(() => $('#mg-member-search')))) return 'no screen for ' + (name || people[0]) + ': ' + said(); await sleep(700); for (const p of people) { const off = await onto(p); if (off) return off; } const yes = $$(C + '.mg-player-actions button').find((b) => /Move to Confirmed/.test(b.textContent)); if (!yes) return 'no Move to Confirmed'; yes.click(); return (await until(() => /moved to Confirmed/.test(said()))) ? null : 'not confirmed: ' + said(); };
const members = () => $$(C + '.mg-member').map((m) => m.querySelector('.person-name').textContent).join(', ');
const cid = () => new URLSearchParams(location.search).get('c');
`;
export const s = (name, body, extra) => step(name, helpers + body, extra);

export default {
	db: 'local',
	state: 'match-toured',
	as: ['venue-owner', 'player', 'signed-out'],
	path: (seed, visitor, width, kept) => (visitor === 'venue-owner' ? '/competition/' : '/competition/?c=' + kept.pairs),
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [
			s('the pairs by name', `const t = document.body.innerText; return t.includes('The Sharks') && t.includes('Player 02 & Player 01') ? null : 'they are not on the page';`, { shot: 'full' })
		];
		if (visitor === 'player') return [
			s('told which pair they are on', `const l = $$('.mg-enter-line').map((x) => x.textContent).join(' '); return /You are on Player 02 & Player 01\\./.test(l) && !$$('.mg-enter').some((b) => /Withdraw|interested/.test(b.textContent)) ? null : 'it says ' + l;`),
			s('their match', `location.href = '/competition/my-match/?c=' + cid();`, { leaves: true, wait: 5000 }),
			s('two a side', `const n = $$('.mv-new-name-line').map((x) => x.textContent); return n.length === 4 ? null : n.join(' | ') || 'no names';`, { shot: true })
		];
		return [
			s('a new tournament', `const { data, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Pairs Night', p_rules: TDCMatchDef.DEFAULT_RULES, p_format: 'single_elimination', p_entry_mode: 'interested', p_is_listed: true }); if (error) return error.message; location.replace('/competition/?c=' + data);`, { leaves: true, wait: 3000 }),
			{ name: 'kept for the others', keep: 'pairs', from: 'new URLSearchParams(location.search).get("c")' },
			s('Team size: 2 vs 2, Scotch Doubles', `$('.mg-rule[data-rule=team]').click(); await until(() => $(C + '[data-size=team]')); await sleep(500); $(C + '[data-size=team]').click(); await sleep(300); $(C + '[data-play=scotch_doubles]').click(); await sleep(300);`, { shot: true }),
			s('saved', `save().click(); return (await until(() => !$(C))) && (await until(() => /2 vs 2/.test($('.mg-rule[data-rule=team]').textContent))) ? null : 'it says ' + said();`),
			s('a player waits for a pair', `await openList('confirmed'); if ($('#mg-entry-kind').options[1].textContent !== 'Pair') return 'it offers ' + $('#mg-entry-kind').options[1].textContent;
				type($('#mg-entry-search'), 'Player 01'); const hit = await until(() => $$(C + '.pick-result').find((r) => /Player 01/.test(r.textContent))); if (!hit) return 'no Player 01'; hit.click();
				return (await until(() => $$(C + '.mg-entry-line').some((l) => /Player 01/.test(l.textContent) && /Waiting for a pair/.test(l.textContent)))) ? null : 'it says ' + said();`, { shot: true }),
			s('walk-ins pasted', `await openList('interested'); type($('#mg-entry-paste'), 'Cat\\nDan\\nFay\\nGus\\nHal\\nIda'); $(C + '.mg-paste .mg-add-go').click(); return (await until(() => /Added 6/.test(said()))) ? null : 'it says ' + said();`, { shot: true }),
			s('a pair by its players', `const off = await side('', ['Player 01', 'Player 02']); if (off) return off; const h = $('dialog.mg-card[open] h2').textContent; return h === 'Player 01 & Player 02' ? null : 'it is called ' + h;`, { shot: true }),
			s('the second put first, and a captain', `$$(C + '.mg-drag')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); if (!(await until(() => members() === 'Player 02, Player 01'))) return members() + ': ' + said(); await sleep(500);
				$$(C + '.mg-captain input')[0].click(); return (await until(() => /is a captain/.test(said()))) ? null : 'it says ' + said();`, { shot: true }),
			s('three more, one with a name', `const off = (await side('The Sharks', ['Cat', 'Dan'])) || (await side('', ['Fay', 'Gus'])) || (await side('', ['Hal', 'Ida'])); if (off) return off; await openList('confirmed');`, { shot: true }),
			s('the page', `await shut(); return $$('.mg-entity-list[data-list=confirmed] tbody tr').length === 4 && /The Sharks/.test(document.body.innerText) ? null : 'four pairs are not on the list';`, { shot: 'full' }),
			s('the draw, started', `let r = await supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: cid(), p_confirmed_only: true }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() });
				for (const f of r.data.filter((x) => x.round === 1)) { const m = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: f.fixture_id }); if (m.error) return m.error.message; } location.reload();`, { leaves: true, wait: 4000 }),
			s('the bracket by the pairs', `return /The Sharks/.test(document.body.innerText) ? null : 'no Sharks';`, { shot: 'full' })
		];
	}
};
