// Demo mode on a real event (UV, 13 and 14 Dec; docs/design/demo-in-the-phone.md,
// step 5; scripts/demo.js), on the local copy, as whoever runs it:
//   turned on from the Status card; a tournament run in it, its match made and
//   opened, a frame scored on the scorecard, back on the event, a picture put on it;
//   the pill on both; nothing asked of the site but what is about more than the
//   event; none of it in the database; a reload of a match made in it is the real
//   event; another real event opened from it ends it, and the pill says so; a reload
//   ends it. Then a league, with somebody found on the site put in it.
import { s } from './competition-pairs.mjs';

// What this page asked of the site (a page opened in the demo: before the switch a
// page is real)
const OUT = `const asked = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /[/](rest|functions)[/]v1[/]|[/]storage[/]v1[/]object[/](?!public)/.test(n)).map((n) => n.replace(/^.*[/]v1[/]/, '').replace(/[?].*/, '')).filter((n) => !/tdc_record_device|tdc_link_my_league_records|tdc_player_profile|tdc_tournament_history|tdc_venue/.test(n)); return asked.length ? 'asked of the site: ' + asked.join(', ') : null;`;
const ON = `$('.mg-sport.is-banner .mg-status').click(); await until(() => $(C + '#mg-demo')); await sleep(600); $(C + '#mg-demo').click();
	for (let i = 0; i < 200 && $(C) && !$(C + '.status').textContent; i++) await sleep(100);
	if ($(C)) return 'the card says ' + $(C + '.status').textContent; await sleep(500); return TDCDemo.on && $('#tdc-demo[data-shown]') ? null : 'no pill';`;
// The site's own answer, whatever the demo holds
const SITE = `const site = async (what) => fetch(SUPABASE_URL + '/rest/v1/' + what, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + (await supabaseClient.auth.getSession()).data.session.access_token } }).then((r) => r.json());`;

export default {
	db: 'local',
	state: 'match-toured',
	as: ['venue-owner'],
	path: () => '/competition/',
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: () => [
		s('a tournament', `const { data, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Demo Night', p_rules: Object.assign({}, TDCMatchDef.DEFAULT_RULES, { approval_mode: 'none' }), p_format: 'single_elimination', p_is_listed: true }); if (error) return error.message; const r = await supabaseClient.rpc('tdc_add_walk_in_entrants', { p_tournament_id: data, p_names: ['Cat', 'Dan', 'Eve', 'Fay'], p_status: 'confirmed' }); if (r.error) return r.error.message; sessionStorage.setItem('pc.event', data); location.replace('/competition/?c=' + data);`, { leaves: true, wait: 3000 }),
		s('the switch', `$('.mg-sport.is-banner .mg-status').click(); await until(() => $(C + '#mg-demo')); await sleep(600); $(C + '#mg-demo').scrollIntoView({ block: 'center' }); await sleep(300); return $(C + '#mg-demo').checked ? 'already on' : null;`, { shot: true }),
		s('on', `TDCCard.close(); await sleep(700); ${ON}`, { shot: true }),
		s('the draw made and started in it', `let r = await supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: cid(), p_confirmed_only: true }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_update_tournament', { p_tournament_id: cid(), p_status: 'in_progress' }); if (r.error) return r.error.message; r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); const m = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: r.data.find((f) => f.round === 1).fixture_id }); if (m.error) return m.error.message; location.href = '/match/?m=' + m.data;`, { leaves: true, wait: 5000 }),
		s('its scorecard, a frame on it', `if (!TDCDemo.on || !$('#tdc-demo[data-shown]')) return 'the demo did not come along'; const id = new URLSearchParams(location.search).get('m'); const m = await supabaseClient.from('tbl_matches').select('card_version').eq('id', id).single(); if (m.error) return m.error.message; const r = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: 1, p_frame: { winner_side: 'home', result_event: 'win' }, p_card_version: m.data.card_version }); if (r.error) return r.error.message; const f = await supabaseClient.from('tbl_frames').select('frame_no, winner_side, tbl_frame_participants (side, player_id, play_order)').eq('match_id', id).order('frame_no'); if (f.error) return f.error.message; return f.data.length === 1 && f.data[0].winner_side === 'home' && f.data[0].tbl_frame_participants.length === 2 ? null : JSON.stringify(f.data);`, { shot: true }),
		s('nothing asked of the site there', OUT),
		s('none of it is in the database', `${SITE} const seen = await site('tbl_matches?select=id&id=eq.' + new URLSearchParams(location.search).get('m')); return Array.isArray(seen) && !seen.length ? null : JSON.stringify(seen);`),
		s('back on the event', `history.back();`, { leaves: true, wait: 5000 }),
		s('it is as the demo left it', `if (!TDCDemo.on) return 'the demo ended'; return $$('.mg-match').length ? null : document.body.innerText.slice(0, 400);`, { shot: 'full' }),
		s('a picture put on it', `$('.mg-sport.is-banner .mg-pic').click(); const file = await until(() => $(C + 'input[type=file]')); if (!file) return 'no picture card';
			const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#c0392b'; x.fillRect(0, 0, 600, 600);
			const t = new DataTransfer(); t.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'cup.png', { type: 'image/png' })); file.files = t.files; file.dispatchEvent(new Event('change')); await sleep(1500);
			$(C + '.mg-card-save').click(); await sleep(1800); const bad = $(C + '.status'); if (bad && bad.textContent.trim()) return bad.textContent.trim(); if ($(C)) { TDCCard.close(); await sleep(600); }
			const img = $('.mg-sport.is-banner .mg-pic img'); return img && /^blob:/.test(img.src) && img.naturalWidth ? null : 'the banner shows ' + (img ? img.src : 'no picture');`, { shot: true }),
		s('nothing asked of the site here', OUT),
		s('the match made in it, opened', `const r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); location.href = '/match/?m=' + r.data.find((f) => f.match_id).match_id;`, { leaves: true, wait: 4000 }),
		s('reloaded', `if (!TDCDemo.on) return 'the demo did not come along'; location.reload();`, { leaves: true, wait: 5000 }),
		s('is the real event', `return !TDCDemo.on && location.pathname === '/competition/' && cid() === sessionStorage.getItem('pc.event') ? null : 'at ' + location.href;`),
		s('on again', ON),
		s('another real event opened from it', `${SITE} const other = await site('tbl_tournaments?select=id&limit=1&id=neq.' + cid()); location.href = '/competition/?c=' + other[0].id;`, { leaves: true, wait: 4000 }),
		s('ends it, and says so', `return !TDCDemo.on && /has ended/.test(($('#tdc-demo[data-shown]') || {}).textContent) ? null : 'the pill says ' + ($('#tdc-demo') || {}).textContent;`, { shot: true }),
		s('back to it', `location.href = '/competition/?c=' + sessionStorage.getItem('pc.event');`, { leaves: true, wait: 4000 }),
		s('on a third time', ON),
		s('a reload', `location.reload();`, { leaves: true, wait: 4000 }),
		s('it ends it', `if (TDCDemo.on || $('#tdc-demo')) return 'the demo is still on'; const r = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid() }); return r.error ? r.error.message : r.data.length ? 'its draw is there' : null;`),
		s('a league they run', `const { data, error } = await supabaseClient.rpc('tdc_create_league_with_season', { p_name: 'Demo League', p_rules: Object.assign({}, TDCMatchDef.DEFAULT_RULES, { team_size: 1, approval_mode: 'none' }), p_season_name: 'One' }); if (error) return error.message; location.href = '/competition/?c=' + data;`, { leaves: true, wait: 4000 }),
		s('the switch on the league', ON, { shot: true }),
		s('somebody found on the site put in it', `const f = await supabaseClient.rpc('tdc_search_referees', { p_query: 'Player 0', p_limit: 5 }); if (f.error || !f.data.length) return 'nobody is found'; const p = f.data[0]; const r = await supabaseClient.rpc('tdc_add_league_entrant', { p_league_season_id: cid(), p_player_id: p.id, p_status: 'active' }); if (r.error) return r.error.message; const l = await supabaseClient.rpc('tdc_league_season_entrants', { p_league_season_id: cid() }); return !l.error && l.data.some((e) => e.player_id === p.id) ? null : JSON.stringify(l);`),
		s('End the demo', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 4000 }),
		s('is the real league, as it was', `if (TDCDemo.on) return 'still on'; const l = await supabaseClient.rpc('tdc_league_season_entrants', { p_league_season_id: cid() }); return !l.error && !l.data.length ? null : JSON.stringify(l);`)
	]
};
