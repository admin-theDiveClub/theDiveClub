// Demo mode (UV, 13 Dec; docs/design/home-cue-sports.md §5; scripts/demo.js), on
// the local copy, as whoever runs the event:
//   turned on from the Status card; a tournament run in it, its match made and
//   opened, a frame scored on the scorecard, back on the event; the pill on both;
//   none of it in the database; a reload ends it.
import { s } from './competition-pairs.mjs';

export default {
	db: 'local',
	state: 'match-toured',
	as: ['venue-owner'],
	path: () => '/competition/',
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: () => [
		s('a tournament', `const { data, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Demo Night', p_rules: Object.assign({}, TDCMatchDef.DEFAULT_RULES, { approval_mode: 'none' }), p_format: 'single_elimination', p_is_listed: true }); if (error) return error.message; const r = await supabaseClient.rpc('tdc_add_walk_in_entrants', { p_tournament_id: data, p_names: ['Cat', 'Dan', 'Eve', 'Fay'], p_status: 'confirmed' }); if (r.error) return r.error.message; location.replace('/competition/?c=' + data);`, { leaves: true, wait: 3000 }),
		s('the switch', `$('.mg-sport.is-banner .mg-status').click(); await until(() => $(C + '#mg-demo')); await sleep(600); $(C + '#mg-demo').scrollIntoView({ block: 'center' }); await sleep(300); return $(C + '#mg-demo').checked ? 'already on' : null;`, { shot: true }),
		s('on', `$(C + '#mg-demo').click(); await until(() => !$(C)); await sleep(500); return TDCDemo.on && $('#tdc-demo[data-shown]') ? null : 'no pill';`, { shot: true }),
		s('the draw made and started in it', `let r = await supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: cid(), p_confirmed_only: true }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_update_tournament', { p_tournament_id: cid(), p_status: 'in_progress' }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); const m = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: r.data.find((f) => f.round === 1).fixture_id }); if (m.error) return m.error.message; location.href = '/match/?m=' + m.data;`, { leaves: true, wait: 5000 }),
		s('its scorecard, a frame on it', `if (!TDCDemo.on || !$('#tdc-demo[data-shown]')) return 'the demo did not come along'; const id = new URLSearchParams(location.search).get('m'); const m = await supabaseClient.from('tbl_matches').select('card_version').eq('id', id).single(); if (m.error) return m.error.message; const r = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: 1, p_frame: { winner_side: 'home', result_event: 'win' }, p_card_version: m.data.card_version }); if (r.error) return r.error.message; const f = await supabaseClient.from('tbl_frames').select('frame_no, winner_side, tbl_frame_participants (side, player_id, play_order)').eq('match_id', id).order('frame_no'); if (f.error) return f.error.message; return f.data.length === 1 && f.data[0].winner_side === 'home' && f.data[0].tbl_frame_participants.length === 2 ? null : JSON.stringify(f.data);`, { shot: true }),
		s('none of it is in the database', `const token = (await supabaseClient.auth.getSession()).data.session.access_token; const id = new URLSearchParams(location.search).get('m'); const seen = await fetch(SUPABASE_URL + '/rest/v1/tbl_matches?select=id&id=eq.' + id, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token } }).then((r) => r.json()); return Array.isArray(seen) && !seen.length ? null : JSON.stringify(seen);`),
		s('back on the event', `history.back();`, { leaves: true, wait: 5000 }),
		s('it is as the demo left it', `if (!TDCDemo.on) return 'the demo ended'; return $$('.mg-match').length ? null : document.body.innerText.slice(0, 400);`, { shot: 'full' }),
		s('a reload', `location.reload();`, { leaves: true, wait: 4000 }),
		s('it ends it', `if (TDCDemo.on || $('#tdc-demo')) return 'the demo is still on'; const r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); return r.error ? r.error.message : r.data.length ? 'its draw is there' : null;`)
	]
};
