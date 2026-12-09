// A frame's card on the tournament page (UV, 9 Dec: "for directors, clicking on
// a frame in match history (on competition page should allow you to set the
// properties of the frame (just like the pop-up in the match page)"). On the
// seed's first tournament, as its director: the first match started, three
// frames played (home, away, home: tdc_record_frame, as the match page keeps
// them; breaks recorded on it, Player 01 winning the lag, so who broke
// alternates), then its card: the history's squares buttons; a tap on frame
// 2's turns the card to "Frame 2", the match page's frame card (parts/
// frame-card.js), live; Player 01 tapped as its winner and In as its break,
// each kept (read back from tbl_frames) and the card drawn again from what
// was read; Back, and the history shows frame 2 Player 01's. Seen as a player,
// the squares are not buttons. Then the match put back to not started (Clear
// result, a walkover and its undo, as competition-locked-match does), so the
// tournament is as the seed made it for the other checks.
import { js as base } from './competition-locked.mjs';
import { BACK } from './competition-locked-match.mjs';

const js = (body) => base("const SEL = '#mg-matches .mg-match.has-sides:not(.is-bye)'; " + `
const CID = new URLSearchParams(location.search).get('c');
const matchId = async () => { const { data, error } = await supabaseClient.from('tbl_matches').select('id').eq('competition_id', CID).order('created_at', { ascending: false }).limit(1); if (error) throw error; return data[0] && data[0].id; };
const frame = async (id, no) => { const { data, error } = await supabaseClient.from('tbl_frames').select('winner_side, result_event, break_outcome, status').eq('match_id', id).eq('frame_no', no).single(); if (error) throw error; return data; };
const hist = () => card() && card().querySelector('.mg-mc-hcard');
const turned = (title) => card() && card().querySelector('h2') && card().querySelector('h2').textContent.trim().toLowerCase() === title.toLowerCase();
` + body);

export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director'],
	dialogs: true,   // Clear result and Undo the walkover ask first; the check answers yes
	ready: '!!document.querySelector(".mg-sport.is-banner") && !!document.querySelector("#mg-matches .mg-match.has-sides")',
	steps: () => [
		{ name: 'run it (a switch left on by another check)', eval: js('return await seeAs(false);') },
		{ name: 'not started to begin with (a run stopped half way)', eval: js(BACK) },
		{ name: 'the director starts the first match; three frames are played', eval: js(`$(SEL).click(); await until(card); await quiet();
			const start = actButton('Start match'); if (!start || start.disabled) { const t = card().textContent; await close(); return 'no Start match on the card: ' + t.slice(0, 120); }
			start.click();
			if (!(await until(() => card() && $('#mg-mc-home'), 12000))) return 'no score boxes after Start match';
			await quiet(); await close();
			const id = await matchId(); if (!id) return 'no match made';
			// Breaks recorded on this match (the seed's tournament does not), Player 01 winning the lag
			const m = await supabaseClient.from('tbl_matches').select('rules').eq('id', id).single(); if (m.error) return m.error.message;
			const s = await supabaseClient.rpc('tdc_update_match_settings', { p_match_id: id, p_rules: { ...m.data.rules, track_breaks: true, break_finish_enabled: true }, p_first_break_side: 'home' });
			if (s.error) return 'breaks could not be turned on: ' + s.error.message;
			for (const [no, side] of [[1, 'home'], [2, 'away'], [3, 'home']]) {
				const { error } = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: no, p_frame: { winner_side: side, result_event: 'win', status: 'complete' } });
				if (error) return 'frame ' + no + ' was not kept: ' + error.message;
			}
			return null;`) },
		{ name: 'its card: the history\’s played squares are buttons', eval: js(`$(SEL).click(); await until(card); await quiet();
			if (!(await until(hist, 8000))) { await close(); return 'no history on the card'; }
			const btns = [...hist().querySelectorAll('.mg-sq-box[data-no][role=button]')];
			if (btns.length !== 6) { await close(); return btns.length + ' square buttons, not 6 (3 frames, 2 rows)'; }
			const rows = [...hist().querySelectorAll('.mg-sq-meter')];
			if (rows.some((r) => r.getAttribute('role') !== 'group')) { await close(); return 'a row is still one picture'; }
			if (getComputedStyle(btns[0]).cursor !== 'pointer') { await close(); return 'a square shows no pointer'; }
			return null;`), shot: true },
		{ name: 'a tap on frame 2: its card, live', eval: js(`const b = hist().querySelector('.mg-sq-box[data-no="2"]'); b.click();
			if (!(await until(() => turned('Frame 2') && card().querySelector('.mv-frame-card'), 8000))) { const t = card() ? card().querySelector('h2').textContent : 'none'; return 'the card did not turn to Frame 2: ' + t; }
			await quiet();
			const fc = card().querySelector('.mv-frame-card');
			const wins = [...fc.querySelectorAll('.mv-frame-win')];
			if (wins.length !== 2) return wins.length + ' winner cards';
			if (!wins[1].classList.contains('is-on') || wins[0].classList.contains('is-on')) return 'frame 2 is not shown as Player 02\\'s';
			if (wins.some((w) => w.disabled)) return 'a winner card is off';
			if (fc.classList.contains('is-locked')) return 'the card is locked';
			return null;`), wait: 400, shot: true },
		{ name: 'Player 01 tapped as frame 2\’s winner: kept, the card drawn again', eval: js(`const fc = card().querySelector('.mv-frame-card');
			fc.querySelectorAll('.mv-frame-win')[0].click();
			const ok = await until(() => { const c = card() && card().querySelector('.mv-frame-card'); return c && c.querySelectorAll('.mv-frame-win')[0].classList.contains('is-on'); }, 10000);
			await quiet();
			const f = await frame(await matchId(), 2);
			if (f.winner_side !== 'home') return 'frame 2 kept as won by ' + f.winner_side;
			return ok ? null : 'the card does not show Player 01 as the winner';`) },
		{ name: 'In tapped as frame 2\’s break: kept', eval: js(`const fc = card().querySelector('.mv-frame-card');
			const inB = [...fc.querySelectorAll('.mv-frame-outcomes .mg-break')].find((b) => b.textContent.trim() === 'In');
			if (!inB) return 'no In on the card (breaks not tracked?)';
			if (inB.disabled) return 'In is off';
			inB.click();
			const ok = await until(() => { const c = card() && card().querySelector('.mv-frame-card'); const x = c && [...c.querySelectorAll('.mv-frame-outcomes .mg-break')].find((b) => b.textContent.trim() === 'In'); return x && x.classList.contains('is-on'); }, 10000);
			await quiet();
			const f = await frame(await matchId(), 2);
			if (f.break_outcome !== 'in') return 'frame 2 kept its break as ' + f.break_outcome;
			return ok ? null : 'the card does not show In';`), wait: 400, shot: true },
		{ name: 'Back: the match\’s card, frame 2 now Player 01\’s', eval: js(`card().querySelector('.mg-card-back').click();
			if (!(await until(() => hist() && !card().querySelector('.mv-frame-card'), 8000))) return 'not back on the match card';
			await quiet(); await sleep(600);
			const home = hist().querySelectorAll('.mg-sq-meter')[0].querySelectorAll('.mg-sq-box')[1];
			return home && home.classList.contains('is-in') ? null : 'frame 2 is not green on Player 01\\'s row';`), shot: true },
		{ name: 'closed', eval: js('await close(); return null;') },
		{ name: 'seen as a player', eval: js('return await seeAs(true);') },
		{ name: 'as a player, the squares are not buttons', eval: js(`$(SEL).click(); await until(card); await quiet();
			if (!(await until(hist, 8000))) { await close(); return 'no history on the card'; }
			const n = hist().querySelectorAll('.mg-sq-box[data-no]').length; await close();
			return n ? n + ' squares are buttons for a player' : null;`) },
		{ name: 'run again', eval: js('return await seeAs(false);') },
		{ name: 'the match put back to not started', eval: js(BACK) }
	]
};
