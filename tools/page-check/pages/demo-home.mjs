// A demo made from the home page is in this browser alone (UV, 14 Dec;
// docs/design/demo-in-the-phone.md; scripts/demo-db.js), as Player 01 and signed
// out: a tournament under way made, a match of it opened and scored, back on the
// event and the score there; somebody real searched for and added, or, signed out,
// the site not searched; End the demo goes home, and so does a reload. Nothing
// leaves the phone but the search and the venues (OUT).
// (Each kind at each state, with its guide: home-demo. The switch on a real
// event: competition-demo.)
import { step } from './home-new.mjs';

// What this page has asked of the site's database, but for the site's own and the search
const OUT = `const asked = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /[/](rest|functions)[/]v1[/]/.test(n)).map((n) => n.replace(/^.*[/]v1[/]/, '').replace(/[?].*/, '')).filter((n) => !/tdc_record_device|tdc_link_my_league_records|tdc_search_referees|tdc_venues/.test(n)); if (asked.length) return 'asked of the site: ' + asked.join(', ');`;
const DONE = `while (await until(() => $('#mv-tour[data-shown]'), 1500)) { $('#mv-tour').click(); await sleep(250); }`;
const make = step('a tournament under way, made', `const off = await pop('tournaments', 'New Tournament'); if (off) return off;
	const b = (k) => $(C + '.ne-demo button[data-key=' + k + ']'); if (b('blank').disabled) b('demo').click(); b('running').click(); await sleep(300); save().click(); await sleep(6000); if (location.pathname === '/') return said();`, { leaves: true, wait: 4000 });
const atHome = step('is the home page', `return location.pathname === '/' && !TDCDemo.on && !sessionStorage.getItem('tdc.demo') ? null : 'at ' + location.href;`);

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'signed-out'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor) => [
		make,
		step('a match of it opened', `${DONE} ${OUT} const id = new URLSearchParams(location.search).get('c'), { data, error } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id }); if (error) return error.message;
			const m = data.find((f) => f.match_id && f.home_frames + f.away_frames > 0 && !f.winner_player_id) || data.find((f) => f.match_id);
			sessionStorage.setItem('pc.match', m.match_id); location.href = '/match/?m=' + m.match_id;`, { leaves: true, wait: 4000 }),
		step('a frame on it', `${DONE} if (!TDCDemo.local) return 'the demo did not come along'; const id = sessionStorage.getItem('pc.match');
			const r = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: 1, p_frame: { status: 'complete', winner_side: 'away', result_event: 'win' } }); if (r.error) return r.error.message; ${OUT}`, { shot: true }),
		{ name: 'back on the event', eval: 'history.back()', leaves: true, wait: 4000 },
		step('the frame is there', `if (!TDCDemo.local) return 'the demo ended'; const { data, error } = await supabaseClient.from('tbl_frames').select('winner_side').eq('match_id', sessionStorage.getItem('pc.match')).eq('frame_no', 1).maybeSingle();
			return error ? error.message : data && data.winner_side === 'away' ? null : 'it is not: ' + JSON.stringify(data);`),
		step('somebody searched for', `const { data, error } = await supabaseClient.rpc('tdc_search_referees', { p_query: 'Player 0', p_limit: 20 }); if (error) return error.message;
			const real = data.filter((p) => /^Player 0[2-9]$/.test(p.display_name)); if (${visitor === 'signed-out'}) return real.length ? 'signed out, the site was searched' : null; if (!real.length) return 'nobody real is found';
			const id = new URLSearchParams(location.search).get('c'); const r = await supabaseClient.rpc('tdc_add_competition_role', { p_tournament_id: id, p_player_id: real[0].id, p_role: 'director' }); if (r.error) return r.error.message;
			const o = await supabaseClient.rpc('tdc_competition_officials', { p_tournament_id: id }); return o.error ? o.error.message : JSON.stringify(o.data).includes(real[0].display_name) ? null : 'not there: ' + JSON.stringify(o.data);`),
		step('End the demo', `${OUT} $$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		atHome,
		make,
		{ name: 'a reload', eval: 'location.reload()', leaves: true, wait: 3000 },
		atHome
	]
};
