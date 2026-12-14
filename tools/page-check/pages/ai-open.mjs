// A link an AI wrote, opened (scripts/ai-link.js; docs/design/ai-import.md §6), as
// Player 01 and signed out: the tournament's own page, as a demo, with its players,
// its draw and its scores; a match not played yet scored in it; End the demo goes
// home. Then one whose final has somebody its semi-final says lost: it opens, and the
// draw says so; one with a match that can't be read, which opens too (UV, 14 Dec: shown
// in the draw, not in a message); and a double elimination, refused in words on /ai.
// (What the link may say, and the draw made from it: tools/demo-db/test.mjs.)
import { step } from './home-new.mjs';

const GOOD = '#event&game=blackball&format=single&race=4&date=2026-01-31&round1=Di+4-1+Eve&round2=Ann+Botha+2-4+Di,Ben+-+Cy&round3=Di+-+?&name=Friday+Knockout';
const DIFFERS = GOOD.replace('Di+-+?', 'Ann+Botha+-+?');
const ODD = GOOD.replace('Di+4-1+Eve', 'Di+and+Eve');
const DOUBLE = GOOD.replace('format=single', 'format=double');
const OUT = `const asked = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /[/](rest|functions)[/]v1[/]/.test(n)).map((n) => n.replace(/^.*[/]v1[/]/, '').replace(/[?].*/, '')).filter((n) => !/tdc_record_device|tdc_link_my_league_records|tdc_venues/.test(n)); if (asked.length) return 'asked of the site: ' + asked.join(', ');`;

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'signed-out'],
	// The local copy asked for before the link: the check adds its own after it
	path: () => '/ai/?db=local' + GOOD,
	allow: ['the link could not be opened: A double'],
	ready: 'location.pathname === "/competition/" && !!document.querySelector("#tdc-demo") && /Friday Knockout/i.test(document.querySelector("main").innerText)',
	steps: () => [
		step('the event, as a demo', `await sleep(1500); const id = new URLSearchParams(location.search).get('c'); if (!TDCDemo.on) return 'not in a demo'; ${OUT}
			if (!/Blackball/.test(document.getElementById('mg-rules-step').innerText)) return 'the game is not blackball';
			const { data, error } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id }); if (error) return error.message;
			const drawn = data.filter((f) => f.advance_reason !== 'bye').map((f) => f.home_name + ' ' + (f.home_frames || 0) + '-' + (f.away_frames || 0) + ' ' + f.away_name).sort().join(', ');
			return drawn === 'Ann Botha 2-4 Di, Ben 0-0 Cy, Di 0-0 null, Di 4-1 Eve' ? null : 'the draw is ' + drawn;`, { shot: 'full' }),
		step('the match not played, opened', `const id = new URLSearchParams(location.search).get('c'), { data } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id });
			const f = data.find((x) => x.home_name === 'Ben' && x.away_name === 'Cy'); let m = f.match_id; if (!m) { const r = await supabaseClient.rpc('tdc_create_fixture_match', { p_fixture_id: f.fixture_id }); if (r.error) return r.error.message; m = r.data; } location.href = '/match/?m=' + m;`, { leaves: true, wait: 4000 }),
		step('its scorecard is in the demo', `if (!TDCDemo.on) return 'not in the demo'; const id = new URLSearchParams(location.search).get('m'); const r = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: 1, p_frame: { status: 'complete', winner_side: 'away', result_event: 'win' } }); return r.error ? r.error.message : null;`, { shot: true }),
		step('End the demo', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		step('is the home page', `return location.pathname === '/' && !TDCDemo.on ? null : 'at ' + location.href;`),
		step('a link that differs from its results', `location.href = '/ai/${DIFFERS}';`, { leaves: true, wait: 6000 }),
		step('opens, and the draw says where', `const pill = document.getElementById('mg-drift'); if (!TDCDemo.on || !pill || pill.hidden) return 'nothing is said at ' + location.href; return /Di in place of Ann Botha/.test(pill.innerText) ? null : 'it says ' + pill.innerText;`, { shot: true }),
		step('End that demo', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		step('a link with a match that can’t be read', `location.href = '/ai/${ODD}';`, { leaves: true, wait: 6000 }),
		step('opens, its words in the draw', `return TDCDemo.on && /Di and Eve/i.test(document.querySelector('main').innerText) ? null : 'not in the draw at ' + location.href;`, { shot: true }),
		step('End that one', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		step('a double elimination', `location.href = '/ai/${DOUBLE}';`, { leaves: true, wait: 3000 }),
		step('says so', `if (location.pathname !== '/ai/' || TDCDemo.on) return 'at ' + location.href; const words = document.getElementById('ai-said').innerText; if ($('.ai-doc').offsetHeight) return 'the page for an AI is under it';
			return words.includes('A double elimination can’t be opened from a link yet.') ? null : 'it says ' + words;`, { shot: true })
	]
};
