// New Team Match (UV, 13 Dec), on the local copy: from the home page's pop-up to
// the settled card.
//   Player 01    a team each, named; made with one team short; its players added on the
//                scorecard, the frames there at once; the discipline changed on More; the
//                frames scored and who plays fixed; the card submitted, settled.
//   Player 03    (on a team) sees it on their matches' list and may not change it.
import { H, step } from './home-new.mjs';

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'player3'],
	path: (seed, visitor, width, kept) => (visitor === 'player' ? '/' : '/match/?m=' + kept.team),
	ready: 'document.getElementById("home-sports") ? !!document.querySelector("#home-sports .sport-icon") : !!document.querySelector("#tc-bh .tc-bh-name")',
	steps: (seed, visitor) => {
		if (visitor !== 'player') return [
			step('the finished card', `return $('#tc-bh .badge').textContent === 'Finished' && !$('#tc-more').offsetHeight && !$('#sign-home').offsetHeight ? null : 'it says ' + $('#tc-bh .badge').textContent;`, { shot: true, wait: 800 }),
			step('it is in their list', `const { data } = await supabaseClient.rpc('tdc_my_match_list', { p_limit: 10 }); const m = data.find((x) => x.id === new URLSearchParams(location.search).get('m')); return m && m.team_match && m.kind === 'social' ? null : JSON.stringify(m);`)
		];
		return [
			step('New Team Match', `return await pop('teams', 'New Team Match');`, { shot: true }),
			step('two named teams, one short', `
				save().click(); await sleep(300); if (said() !== 'Add at least one player first.') return 'it says ' + said();
				const [h, a] = $$(C + '.ne-side-name'); type(h, 'The Breakers'); type(a, 'The Runouts');
				let off = await add('Player 02'); if (off) return off;
				const sel = $(C + 'select'); sel.value = 'home'; sel.dispatchEvent(new Event('change', { bubbles: true })); if (sel.selectedOptions[0].textContent !== 'The Breakers') return 'the search adds to ' + sel.selectedOptions[0].textContent;
				off = await add('Player 03'); if (off) return off;
				const t = $$('.ne-side').map((x) => [...x.querySelectorAll('.ne-seat-name')].map((n) => n.textContent).join(', ')).join(' | ');
				return t === 'Player 01, Player 03, Add a player | Player 02, Add a player' ? null : t;`, { shot: true }),
			step('Create', 'save().click(); await sleep(8000);', { leaves: true, wait: 2500 }),
			step('its scorecard waits for the rest', `if (!/^\\?m=/.test(location.search)) return location.href;
				return $('#tc-seats').offsetHeight && $('#home-name').textContent === 'The Breakers' && $('#away-name').textContent === 'The Runouts' ? null : 'no Add players, or the teams are ' + $('#home-name').textContent;`, { shot: true }),
			{ name: 'kept for the other', keep: 'team', from: 'new URLSearchParams(location.search).get("m")' },
			step('the rest added', `$('#tc-seats-btn').click(); if (!(await until(() => $(C + '.ne-sides')))) return 'no Who plays'; await sleep(600);
				const off = await add('Player 04'); if (off) return off; if (!/4 frames/.test($(C).textContent)) return 'it does not say 4 frames';`, { shot: true }),
			step('the frames are there', `save().click(); if (!(await until(() => !$(C) && $('#grid').offsetHeight))) return 'no frames'; await sleep(900);
				if (document.documentElement.scrollWidth > innerWidth) return 'the page scrolls sideways: ' + $$('body *').filter((n) => n.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((n) => n.id || n.className).join(', ');
				return $('#tc-seats').offsetHeight ? 'still asks for players' : null;`, { shot: 'full' }),
			step('More', `$('#tc-more').click(); await until(() => $(C + '.mg-rules')); await sleep(600); return $$(C + '.mg-rule').every((t) => t.getAttribute('aria-disabled') !== 'true') && $(C + '.btn-danger') ? null : 'a tile is off, or no Delete';`, { shot: true }),
			step('the discipline changed', `$(C + '.mg-rule[data-rule=discipline]').click(); await sleep(700); $$(C + 'button').find((b) => b.textContent.trim() === '9-Ball').click(); await sleep(300); save().click();
				if (!(await until(() => said() === 'Saved.'))) return 'it says ' + said(); const { data } = await supabaseClient.from('tbl_matches').select('rules').eq('id', new URLSearchParams(location.search).get('m')).single();
				return data.rules.discipline === '9ball' && data.rules.team_size === 2 ? null : JSON.stringify(data.rules);`),
			step('every frame scored, and who plays stays', `$(C + '.cc-icon[aria-label=Close]').click(); await sleep(600);
				const id = new URLSearchParams(location.search).get('m'); for (const n of [1, 2, 3, 4]) { const { error } = await supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: n, p_frame: { status: 'complete', winner_side: n === 4 ? 'away' : 'home', result_event: 'win' } }); if (error) return error.message; }
				if (!(await until(() => $('#sum-home-score').textContent === '3'))) return 'the score is ' + $('#sum-home-score').textContent;
				$('#tc-more').click(); await sleep(800); const off = $(C + '.mg-rule[data-rule=team]').getAttribute('aria-disabled') === 'true' ? null : 'who plays can still be changed'; $(C + '.cc-icon[aria-label=Close]').click(); await sleep(600); return off;`),
			step('submitted, and settled', `window.confirm = () => true; const b = $('#sign-home'); if (b.textContent !== 'Submit the card' || $('#sign-away').offsetHeight) return 'the button says ' + b.textContent; b.click();
				return (await until(() => $('#tc-bh .badge').textContent === 'Finished')) ? null : 'it says ' + $('#tc-bh .badge').textContent;`, { shot: 'full', wait: 800 })
		];
	}
};
