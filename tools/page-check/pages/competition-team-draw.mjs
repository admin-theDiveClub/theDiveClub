// Teams in a tournament (UV, 13 Dec; docs/design/home-cue-sports.md, step 6), on
// the local copy.
//   venue-owner  Team size 2 vs 2, Singles: the Win condition tile says the frames it
//                makes, its card why; two teams entered, the draw filled, the match
//                started from its card, which opens the team scorecard; the walk-ins'
//                lineup locked there.
//   Player 01    (a captain) gets to the same scorecard, locks theirs, the frames are
//                there and the card is theirs to submit alone.
//   signed out   reads the tournament.
import { s } from './competition-pairs.mjs';

export default {
	db: 'local',
	state: 'match-toured',
	as: ['venue-owner', 'player', 'signed-out'],
	path: (seed, visitor, width, kept) => (visitor === 'venue-owner' ? '/competition/' : '/competition/?c=' + kept.teams),
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [
			s('the teams by name', `const t = document.body.innerText; return t.includes('The Jets') && t.includes('Fixed frames') ? null : 'they are not on the page';`)
		];
		if (visitor === 'player') return [
			s('their match', `location.href = '/competition/my-match/?c=' + cid();`, { leaves: true, wait: 6000 }),
			s('the lineup to set', `const lock = document.getElementById('lock-btn') || $$('button').find((b) => /Lock the lineup/.test(b.textContent)); return lock && !lock.hidden ? null : 'no Lock the lineup: ' + document.body.innerText.slice(0, 300);`, { shot: 'full' }),
			s('locked: the frames', `window.confirm = () => true; $$('button').find((b) => /Lock the lineup/.test(b.textContent)).click(); await sleep(4000); const t = document.body.innerText; return /0 of 4 played|Submit the card|Session 1/i.test(t) ? null : t.slice(0, 400);`, { shot: 'full' })
		];
		return [
			s('a new tournament', `const { data, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Teams Night', p_rules: Object.assign({}, TDCMatchDef.DEFAULT_RULES, { approval_mode: 'none' }), p_format: 'single_elimination', p_is_listed: true }); if (error) return error.message; location.replace('/competition/?c=' + data);`, { leaves: true, wait: 3000 }),
			{ name: 'kept for the others', keep: 'teams', from: 'new URLSearchParams(location.search).get("c")' },
			s('Team size: 2 vs 2, Singles', `$('.mg-rule[data-rule=team]').click(); await until(() => $(C + '[data-size=team]')); await sleep(500); $(C + '[data-size=team]').click(); await sleep(300); $(C + '[data-play=singles]').click(); await sleep(300); save().click(); return (await until(() => !$(C))) && (await until(() => /Fixed frames/.test($('.mg-rule[data-rule=win]').textContent))) ? null : 'the win condition says ' + $('.mg-rule[data-rule=win]').textContent;`),
			s('its win condition', `$('.mg-rule[data-rule=win]').click(); await until(() => $(C + '.mg-every-frame')); await sleep(600); return /is 4 frames/.test($(C + '.mg-every-frame').textContent) ? null : $(C).textContent;`, { shot: true }),
			s('two teams', `await shut(); const r = await supabaseClient.rpc('tdc_add_walk_in_entrants', { p_tournament_id: cid(), p_names: ['Cat', 'Dan'], p_status: "interested" }); if (r.error) return r.error.message; location.reload();`, { leaves: true, wait: 3000 }),
			s('their players', `const off = (await side('The Sharks', ['Player 01', 'Player 02', 'Player 03'].slice(0, 2))) || (await side('The Jets', ['Cat', 'Dan'])); if (off) return off; return null;`, { shot: true }),
			s('a captain, the draw and its match', `const a = await supabaseClient.rpc('tdc_tournament_sides', { p_tournament_id: cid() }); if (a.error) return a.error.message; const sharks = a.data.find((x) => x.members.some((m) => m.display_name === 'Player 01')); let r = await supabaseClient.rpc('tdc_set_side_captain', { p_entry_id: sharks.entrant_id, p_player_id: sharks.members.find((m) => m.display_name === 'Player 01').player_id, p_on: true }); if (r.error) return r.error.message;
				r = await supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: cid(), p_confirmed_only: true }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_update_tournament', { p_tournament_id: cid(), p_status: 'in_progress' }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); const m = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: r.data[0].fixture_id }); if (m.error) return m.error.message; location.reload();`, { leaves: true, wait: 4000 }),
			s('its match card', `const b = $$('.mg-match').find((x) => /Sharks/.test(x.textContent)); if (!b) return 'no match box'; b.click(); await until(() => $(C + '.mg-mc')); await sleep(900); return $$(C + 'a, dialog.mg-card[open] button').some((x) => /Open the scorecard/.test(x.textContent)) && !$(C + '#mg-mc-lag') ? null : $(C).textContent;`, { shot: true }),
			s('its scorecard', `const a = $$(C + 'a, dialog.mg-card[open] button').find((x) => /Open the scorecard/.test(x.textContent)); a.click();`, { leaves: true, wait: 6000 }),
			s('the other team’s lineup', `const pick = $$('select').find((x) => [...x.options].some((o) => /The Jets/.test(o.textContent))); if (!pick) return 'no choice of side: ' + document.body.innerText.slice(0, 300); pick.value = [...pick.options].find((o) => /The Jets/.test(o.textContent)).value; pick.dispatchEvent(new Event('change', { bubbles: true })); await sleep(800);`, { shot: 'full' }),
			s('locked', `window.confirm = () => true; $$('button').find((b) => /Lock the lineup/.test(b.textContent)).click(); await sleep(3000); return /Waiting on The Sharks|\\(locked\\)/.test(document.body.textContent) ? null : 'not locked';`)
		];
	}
};
