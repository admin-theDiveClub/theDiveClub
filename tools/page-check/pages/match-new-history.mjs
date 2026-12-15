// The new stage's history block and stars (UV, 9 Dec; match.js,
// newHistoryBlock, paintNewStars) with frames played. The local copy holds no
// match under way with frames, so the seed's lag match is handed six frames in
// the browser (preload: its read of tbl_frames answered here) and every write
// the page tries is refused before it leaves, so nothing is saved.
//
//   Over each frame its number; the break words above the top row and below
//   the bottom one only where recorded; the frame's time between the rows, no
//   wider than a square; each player's frames won at the end; the names and
//   scores staying put while the frames scroll sideways, kept at the latest.
//   A tap on a frame opens its card. Under each player their star, its rating
//   in the middle (signed in: the player).
const at = (min) => new Date(Date.UTC(2026, 11, 9, 18, min)).toISOString();
const FRAMES = [
	['home', 'home', 'in', 0, 6], ['away', 'away', 'dry', 8, 13], ['home', 'away', 'scratch', 14, 22],
	['away', 'home', null, 23, 27], ['home', 'home', 'foul', 28, 35], ['away', 'away', 'in', 36, 41]
].map(([breaker, winner, outcome, from, to], i) => ({
	id: '00000000-0000-4000-8000-00000000000' + (i + 1), frame_no: i + 1,
	break_side: breaker, break_side_manual: true, break_player_id: null, break_outcome: outcome,
	winner_side: winner, result_event: 'win', status: 'complete', referee_player_id: null,
	rack_started_at: at(from), started_at: at(from + 1), ended_at: at(to), paused_seconds: 0,
	tbl_frame_participants: []
}));
// competition: the match read answered as part of one (competition_id set),
// for match-new-competition.mjs
export const makePreload = (competition) => (seed) => `(() => {
	const id = ${JSON.stringify(seed.match_lag_id)}, rows = ${JSON.stringify(FRAMES)}, competition = ${competition ? 'true' : 'false'};
	const real = window.fetch.bind(window);
	window.fetch = (input, init) => {
		const url = String(input && input.url || input), method = String(init && init.method || (input && input.method) || 'GET').toUpperCase();
		if (url.includes('/rest/v1/tbl_frames') && url.includes(id) && method === 'GET')
			return Promise.resolve(new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } }));
		if (competition && url.includes('/rest/v1/tbl_matches') && url.includes(id) && method === 'GET')
			return real(input, init).then((r) => r.json()).then((m) => {
				const put = (x) => Object.assign(x, { competition_id: '00000000-0000-4000-8000-0000000000c0' });
				return new Response(JSON.stringify(Array.isArray(m) ? m.map(put) : put(m)), { status: 200, headers: { 'Content-Type': 'application/json' } });
			});
		// Nothing saved: a write to a table, or a call that changes something, refused here
		if (url.includes('/rest/v1/') && (method !== 'GET' && !url.includes('/rpc/') || /\\/rpc\\/tdc_(record_frame|remove_frame|update_match|set_match|delete_match|set_frame|submit|agree|undo)/.test(url)))
			return Promise.resolve(new Response(JSON.stringify({ message: 'refused by the page check' }), { status: 400, headers: { 'Content-Type': 'application/json' } }));
		return real(input, init);
	};
})();`;
const preload = makePreload(false);
const block = `(() => {
	const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
	const cols = $$('#mv-new-history .mv-hb-col');
	if (cols.length < 7) return cols.length + ' frame columns';
	const nos = cols.map((c) => c.querySelector('.is-no').textContent);
	if (nos.slice(0, 7).join(',') !== '1,2,3,4,5,6,7') return 'the frame numbers read ' + nos.join(',');
	// Breaks: frame 1 home In (above), frame 2 away Dry (below), frame 4 away none
	const brk = (i, k) => cols[i].querySelectorAll('.is-brk')[k].textContent;
	if (brk(0, 0) !== 'In' || brk(0, 1) !== '') return 'frame 1 break words: ' + brk(0, 0) + ' / ' + brk(0, 1);
	if (brk(1, 1) !== 'Dry' || brk(1, 0) !== '') return 'frame 2 break words: ' + brk(1, 0) + ' / ' + brk(1, 1);
	if (brk(3, 0) + brk(3, 1) !== '') return 'frame 4 has break words with nothing recorded';
	// Times: frame 1 five minutes, no wider than a square
	const t = cols[0].querySelector('.is-time'), sq = cols[0].querySelector('.mg-sq-box');
	if (t.textContent !== '5:00') return 'frame 1 time reads ' + t.textContent;
	if (t.scrollWidth > sq.getBoundingClientRect().width + 0.5) return 'the time is wider than a square';
	// Scores at the end: home won 1, 4, 5; away 2, 3, 6
	const sc = $$('.mv-hb-scores .is-score').map((x) => x.textContent).join(':');
	if (sc !== '3:3') return 'the scores at the end read ' + sc;
	// The squares: frame 1 home green, away grey; the breaker's outline
	if (!cols[0].querySelectorAll('.mg-sq-box')[0].matches('.is-in.is-broke')) return 'frame 1: the home square is not green with the break outline';
	if (!cols[0].querySelectorAll('.mg-sq-box')[1].matches('.is-off')) return 'frame 1: the away square is not grey';
	// Frames tap, the ones to come do not
	if (cols[0].tagName !== 'BUTTON' || cols[6].tagName === 'BUTTON') return 'the wrong columns can be tapped';
	return null;
})()`;
const frozen = `(async () => {
	const s = document.querySelector('.mv-hb-scroll'), names = document.querySelector('.mv-hb-names').getBoundingClientRect(), scores = document.querySelector('.mv-hb-scores').getBoundingClientRect();
	const latest = document.querySelectorAll('.mv-hb-col')[6].getBoundingClientRect(), box = s.getBoundingClientRect();
	if (s.scrollWidth > s.clientWidth + 1) {
		if (latest.right > box.right + 1 || latest.left < box.left - 1) return 'the frame in play is scrolled out of sight';
		s.scrollLeft = 0; await new Promise((r) => setTimeout(r, 100));
		const n2 = document.querySelector('.mv-hb-names').getBoundingClientRect(), s2 = document.querySelector('.mv-hb-scores').getBoundingClientRect();
		if (Math.abs(n2.left - names.left) > 0.5 || Math.abs(s2.left - scores.left) > 0.5) return 'the names or scores moved with the frames';
	}
	return null;
})()`;
export default {
	db: 'local',
	state: 'match-toured',
	preload,
	path: (seed) => '/match/?id=' + seed.match_lag_id,
	as: ['player'],
	ready: 'document.querySelectorAll("#mv-new-history .mv-hb-col").length > 6',
	steps: () => [
		{ name: 'the history block: numbers, breaks, times, scores', eval: block, wait: 800 },
		{ name: 'the names and scores stay put, the frame in play in sight', eval: frozen },
		{ name: 'each player\'s star, its rating in the middle', eval: `(() => {
			const stars = [...document.querySelectorAll('#mv-new-scores .mv-new-star')];
			if (stars.length !== 2) return stars.length + ' stars';
			const [a0, a1] = stars.map((s) => s.getBoundingClientRect());
			if (Math.abs(a0.top - a1.top) > 0.5 || Math.abs(a0.height - a1.height) > 0.5) return 'the two stars are not level';
			for (const s of stars) {
				if (!s.querySelector('svg')) return 'a star is not drawn';
				const r = s.querySelector('.mv-new-star-rating');
				if (!r || !/^\\d+\\.\\d\\d$/.test(r.textContent)) return 'a star has no rating in it';
				const a = s.getBoundingClientRect(), b = r.getBoundingClientRect();
				if (Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) > 1 || Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 1) return 'the rating is not in the middle of its star';
			}
			return null;
		})()`, wait: 1500 },
		{ name: 'with frames', shot: true },
		{ name: 'with frames, the whole page', shot: 'full' },
		// The table fits the screen; its content scrolls inside (UV, 9 Dec)
		{ name: 'the table fits the screen, its content scrolling inside', eval: `(() => {
			const t = document.getElementById('mv-new-scores').getBoundingClientRect(), sc = document.getElementById('mv-new-scroll');
			if (t.bottom > innerHeight + 1) return 'the table runs ' + Math.round(t.bottom - innerHeight) + 'px past the screen';
			const se = document.scrollingElement;
			if (se.scrollHeight > innerHeight + 1) return 'the page scrolls ' + (se.scrollHeight - innerHeight) + 'px';
			if (sc.scrollHeight <= sc.clientHeight + 10) return 'nothing scrolls inside the table';
			return null;
		})()` },
		// How to score (UV, 9 Dec: "Select Lag Winner, Tap score to update, Slide to undo, Submit at the end")
		{ name: 'How to score from the menu', eval: 'document.dispatchEvent(new CustomEvent("tdc-howto")), null' },
		{ name: 'How to score: Select the lag winner', eval: `(() => { const t = document.getElementById('mv-tour'); if (!t.hasAttribute('data-shown')) return 'the walk-through is not up'; const q = document.getElementById('mv-tour-q').textContent; return q === "Select the lag winner" ? null : 'it says ' + q; })()`, wait: 700, shot: true },
		{ name: 'a tap moves on', click: '#mv-tour' },
		{ name: 'How to score: Tap a score to update it', eval: `(() => { const t = document.getElementById('mv-tour'); if (!t.hasAttribute('data-shown')) return 'the walk-through is not up'; const q = document.getElementById('mv-tour-q').textContent; return q === "Tap a score to update it" ? null : 'it says ' + q; })()`, wait: 700, shot: true },
		{ name: 'a tap moves on', click: '#mv-tour' },
		{ name: 'How to score: Slide to undo', eval: `(() => { const t = document.getElementById('mv-tour'); if (!t.hasAttribute('data-shown')) return 'the walk-through is not up'; const q = document.getElementById('mv-tour-q').textContent; return q === "Slide to undo" ? null : 'it says ' + q; })()`, wait: 700, shot: true },
		{ name: 'a tap moves on', click: '#mv-tour' },
		{ name: 'How to score: Submit at the end', eval: `(() => { const t = document.getElementById('mv-tour'); if (!t.hasAttribute('data-shown')) return 'the walk-through is not up'; const q = document.getElementById('mv-tour-q').textContent; return q === "Submit at the end" ? null : 'it says ' + q; })()`, wait: 700, shot: true },
		{ name: 'a tap moves on', click: '#mv-tour' },
		{ name: 'the last tap closes it', eval: 'document.getElementById("mv-tour").hasAttribute("data-shown") ? "the walk-through is still up" : null', wait: 400 },
		{ name: 'the timing and stats cards, folded to start', eval: '[...document.querySelectorAll("#mv-new-panels > details")].some((d) => d.open) ? "a card is open to start" : (document.getElementById("time-panel").scrollIntoView({ block: "center" }), null)', wait: 300, shot: true },
		{ name: 'both opened by a tap on their heading', eval: 'document.getElementById("time-panel").scrollIntoView({ block: "start" }), document.querySelectorAll("#mv-new-panels > details > summary").forEach((s) => s.click()), null', wait: 2500 },
		// The graph draws its lines in once it is seen (drawScoreGraph): on screen now
		{ name: 'the graph has its lines', eval: '(() => { const g = document.getElementById("live-graph"); return g.sgSeen && g.sgShownX > 30 ? null : "the graph has not drawn its lines in"; })()' },
		{ name: 'the timing card, open', eval: '[...document.querySelectorAll("#mv-new-panels > details")].every((d) => d.open) ? null : "a card did not open"', shot: true },
		{ name: 'scrolled to the stats card', eval: 'document.getElementById("stats-panel").scrollIntoView({ block: "start" }), null', wait: 300 },
		{ name: 'the stats card, open', shot: true },
		{ name: 'the scorecard: the last card in the table, Submit filled, Delete match on a social match', eval: `(() => {
			const p = document.getElementById('card-panel');
			if (!p || p.hidden || p.parentElement.id !== 'mv-new-panels' || p.nextElementSibling) return 'the scorecard is not the last card in the table';
			const b = [...p.querySelectorAll('button')], sub = b.find((x) => /^Submit/.test(x.textContent));
			if (!sub) return 'no Submit button';
			const cs = getComputedStyle(sub);
			if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent' || cs.boxShadow === 'none') return 'Submit is not filled and set in';
			if (!b.some((x) => x.textContent === 'Delete match')) return 'no Delete match on a social match';
			if (document.querySelector('.below #card-panel')) return 'the scorecard is still below the table';
			p.scrollIntoView({ block: 'center' });
			return null;
		})()`, wait: 300, shot: true },
		// Match settings, filled yellow, over Timing (UV, 15 Dec)
		{ name: 'Match settings, filled, over Timing', eval: `(() => { const m = document.getElementById('mv-new-more'), b = m && m.querySelector('button'); if (!b || b.textContent !== 'Match settings') return 'no Match settings button'; if (m.nextElementSibling.id !== 'time-panel') return 'it is not over Timing'; if (getComputedStyle(b).backgroundColor === 'rgba(0, 0, 0, 0)') return 'it is not filled'; m.scrollIntoView({ block: 'center' }); return null; })()`, wait: 300, shot: true },
		{ name: 'a tap on Match settings', click: '#mv-new-more button', wait: 600 },
		{ name: 'the Match settings card', eval: `(() => { const d = document.querySelector('dialog.mg-card[open]'); return d && /Match settings/.test(d.textContent) && d.querySelector('.mv-more-card') ? null : 'the Match settings card did not open'; })()`, shot: true },
		{ name: 'put away', eval: 'document.querySelector("dialog.mg-card[open]").close(), null', wait: 400 },
		{ name: 'a tap on frame 3', click: '#mv-new-history .mv-hb-col[data-no="3"]', wait: 600 },
		{ name: 'frame 3\'s card', expect: 'dialog.mg-card[open] .mv-frame-card', shot: true }
	]
};
