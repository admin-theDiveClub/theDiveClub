// A link an AI wrote, opened (scripts/ai-link.js; docs/design/ai-import.md §6), as
// Player 01 and signed out: the tournament's own page, as a demo, with its players,
// its draw and its scores; a match not played yet scored in it; End the demo goes
// home. Then a link that does not add up, which says so on /ai.
// (What the link may say, and the draw made from it: tools/demo-db/test.mjs.)
import { step } from './home-new.mjs';

const GOOD = '#event&name=Friday+Knockout&format=single&race=4&date=2026-01-31&players=1.Ann+Botha,2.Ben,3.Cy,4.Di,5.Eve&M1=4-5:4-1&M2=1-4:2-4&M3=2-3&M4=4-W3';
const BAD = GOOD.replace('M2=1-4', 'M2=1-5');
const OUT = `const asked = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /[/](rest|functions)[/]v1[/]/.test(n)).map((n) => n.replace(/^.*[/]v1[/]/, '').replace(/[?].*/, '')).filter((n) => !/tdc_record_device|tdc_link_my_league_records|tdc_venues/.test(n)); if (asked.length) return 'asked of the site: ' + asked.join(', ');`;

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'signed-out'],
	// The local copy asked for before the link: the check adds its own after it
	path: () => '/ai/?db=local' + GOOD,
	allow: ['the link could not be opened: Eve'],
	ready: 'location.pathname === "/competition/" && !!document.querySelector("#tdc-demo") && /Friday Knockout/i.test(document.querySelector("main").innerText)',
	steps: () => [
		step('the event, as a demo', `await sleep(1500); const id = new URLSearchParams(location.search).get('c'); if (!TDCDemo.on) return 'not in a demo'; ${OUT}
			const { data, error } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id }); if (error) return error.message;
			const drawn = data.filter((f) => f.advance_reason !== 'bye').map((f) => f.home_name + ' ' + (f.home_frames || 0) + '-' + (f.away_frames || 0) + ' ' + f.away_name).sort().join(', ');
			return drawn === 'Ann Botha 2-4 Di, Ben 0-0 Cy, Di 0-0 null, Di 4-1 Eve' ? null : 'the draw is ' + drawn;`, { shot: 'full' }),
		step('the match not played, opened', `const id = new URLSearchParams(location.search).get('c'), { data } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id });
			const f = data.find((x) => x.home_name === 'Ben' && x.away_name === 'Cy'); let m = f.match_id; if (!m) { const r = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: f.fixture_id }); if (r.error) return r.error.message; m = r.data; } location.href = '/match/?m=' + m;`, { leaves: true, wait: 4000 }),
		step('its scorecard is in the demo', `if (!TDCDemo.on) return 'not in the demo'; const id = new URLSearchParams(location.search).get('m'); const r = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: 1, p_frame: { status: 'complete', winner_side: 'away', result_event: 'win' } }); return r.error ? r.error.message : null;`, { shot: true }),
		step('End the demo', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		step('is the home page', `return location.pathname === '/' && !TDCDemo.on ? null : 'at ' + location.href;`),
		step('a link that does not add up', `location.href = '/ai/${BAD}';`, { leaves: true, wait: 3000 }),
		step('says so', `if (location.pathname !== '/ai/' || TDCDemo.on) return 'at ' + location.href; const words = document.getElementById('ai-said').innerText; if ($('.ai-doc').offsetHeight) return 'the page for an AI is under it';
			return words.includes('Eve is in Ann Botha v Eve after losing Di v Eve.') ? null : 'it says ' + words;`, { shot: true })
	]
};
