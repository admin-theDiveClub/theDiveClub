// The home page's four cards under New (UV, 12 Dec; parts/new-event.js), on the local
// copy: each opens its pop-up, Demo just before Create.
//   Player 01    New 1 : 1 Match: Create with nobody is refused in words; a player
//                searched for, taken out, put back; made scotch doubles and back, the
//                preview following; you taken out, and put back by your own name; with
//                Demo on, the scorecard with nothing behind it: two frames, the rules changed, nothing in the
//                database. New Team Match: one player each side, New Match at 2 vs 2
//                with them in it. New Tournament: said at once that only an owner may.
//                Then a match between two others, made for real: you referee it, change
//                it to doubles with yourself in, and delete it.
//   venue-owner  A tournament and a league: Demo on makes nothing, then each is made
//                by its name alone and opens its page.
//   signed out   is asked to sign in, not given a pop-up.
import { give } from './match-singles.mjs';

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const said = () => $(C + '.status').textContent.trim();
const save = () => $(C + '.mg-card-save');
const sides = () => $$('.ne-side').map((x) => x.querySelector('.ne-side-head').textContent + ': ' + [...x.querySelectorAll('.ne-seat-name')].map((n) => n.textContent).join(', ')).join(' | ');
const out = (who) => $(C + '.mg-remove[aria-label="Take ' + who + ' out"]').click();
const demo = (on) => { const b = $('#ne-demo'); if (b.checked !== on) b.click(); };
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const add = async (name) => { type($('#ne-search'), name); const hit = await until(() => $$(C + '.pick-result').find((r) => r.querySelector('.person-name').textContent === name)); if (!hit) return name + ' is not among the results'; hit.click(); await sleep(500); return null; };
const table = async () => { if ($('.mg-sport.is-full')) return; (await until(() => $('#home-sports .mg-sport .si-top') && $('#home-sports .mg-sport'))).click(); await until(() => $('#home-cards.is-shown')); await sleep(600); };
const pop = async (key, title) => { await table(); $('[data-card=' + key + ']').click(); if (!(await until(() => $(C) && save() && save().textContent === 'Create'))) return 'no pop-up for ' + key; await sleep(600);
	if ($('dialog.mg-card h2').textContent !== title) return 'it is called ' + $('dialog.mg-card h2').textContent;
	const d = $('.ne-demo').getBoundingClientRect(), s = save().getBoundingClientRect();
	return d.bottom <= s.top && $('.ne-page').lastElementChild.classList.contains('ne-demo') ? null : 'Demo is not just before Create'; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const home = { name: 'back to the home page', eval: 'void (location.href = "/")', leaves: true, wait: 900 };

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'venue-owner', 'signed-out'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor, width) => {
		if (visitor === 'signed-out') return [
			step('asked to sign in', `await table(); $('[data-card=singles]').click(); await until(() => $('dialog.si[open]')); return $('dialog.si[open]') && !$('dialog.mg-card[open]') ? null : 'no sign-in card';`, { shot: true })
		];
		if (visitor === 'venue-owner') return [
			...[['tournaments', 'New Tournament', 'tournament'], ['leagues', 'New League', 'league']].flatMap(([key, title, what]) => [
				step(title, `return await pop('${key}', '${title}');`, { shot: true }),
				step(title + ': a name is needed, and a demo makes nothing', `
					save().click(); await sleep(400); if (said() !== 'Give the ${what} a name first.') return 'it says ' + said();
					type($(C + 'input[type=text]'), 'Pop-up ${what} ${width} ' + Date.now()); demo(true); await sleep(300); save().click(); await sleep(400);
					if (!/demo ${what} can’t be made yet/.test(said()) || location.pathname !== '/') return 'it says ' + said();
					demo(false); await sleep(300);`, { shot: true }),
				step(title + ': Create', 'save().click(); await sleep(8000);', { leaves: true, wait: 2500 }),
				step('its page opens', `const t = document.title + ' ' + document.body.innerText; return location.pathname === '/competition/' && t.includes('Pop-up ${what} ${width}') ? null : 'at ' + location.href;`, { shot: true }),
				home
			])
		];
		return [
			step('New 1 : 1 Match', `window.matchesWere = 0; return await pop('singles', 'New 1 : 1 Match');`, { shot: true }),
			step('with nobody, Create says so; Escape closes the pop-up alone', `
				save().click(); await sleep(300); if (said() !== 'Add who you are playing first.') return 'it says ' + said();
				$(C).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(300);
				return $('.mg-sport.is-full') ? null : 'Escape put the table away under the pop-up';`),
			step('a player added, taken out, added again', `
				let off = await add('Player 02'); if (off) return off;
				if (sides() !== 'You: Player 01 | Your opponent: Player 02' || $(C + '.mg-add-box').offsetHeight) return 'Player 02 is not in, or the search is still there: ' + sides();
				out('Player 02'); await sleep(500); if (sides() !== 'You: Player 01 | Your opponent: Add a player' || !$(C + '.mg-add-box').offsetHeight) return 'Player 02 was not taken out: ' + sides();
				off = await add('Player 02'); if (off) return off;`, { shot: true }),
			step('made scotch doubles, and back', `
				const p = () => $(C + '.mg-match-preview').getAttribute('aria-label') + ' ' + $$(C + '.mg-match-preview rect:not(.is-fill)').length + ' ' + $$(C + '.mg-match-preview rect.is-fill').length;
				if (p() !== 'A preview of the scorecard, singles 12 2') return 'the preview is ' + p();
				$(C + '[data-type=scotch_doubles]').click(); await sleep(600);
				if (sides() !== 'Your side: Player 01, Add a player | Opponents: Player 02, Add a player' || p() !== 'A preview of the scorecard, scotch doubles 14 2') return sides() + ' ' + p();
				save().click(); await sleep(300); if (said() !== 'Fill every place first.') return 'it says ' + said();
				window.scotch = true;`, { shot: true }),
			step('singles again', `$(C + '[data-type=singles]').click(); await sleep(600); return sides() === 'You: Player 01 | Your opponent: Player 02' ? null : sides();`),
			step('you taken out, and somebody else in your place', `
				out('yourself'); await sleep(500); if (sides() !== 'Home: Add a player | Away: Player 02' || !/you will referee/.test($('.ne-page').textContent)) return 'you were not taken out: ' + sides();
				const off = await add('Player 03'); if (off) return off; return sides() === 'Home: Player 03 | Away: Player 02' ? null : sides();`, { shot: true }),
			step('and back in, by your own name', `
				out('Player 03'); await sleep(500); const off = await add('Player 01'); if (off) return off;
				demo(true); await sleep(400); return sides() === 'You: Player 01 | Your opponent: Player 02' ? null : sides();`),
			step('Create with Demo on', `const { count } = await supabaseClient.from('tbl_matches').select('id', { count: 'exact', head: true }); sessionStorage.setItem('check.count', count); save().click(); await sleep(8000);`, { leaves: true, wait: 2000 }),
			step('the demo scorecard says it is one', `return location.search === '?demo=1' && $('#mv-banner').offsetHeight && /Demo.*Nothing is saved/s.test($('#mv-banner').textContent) ? null : location.href + ' ' + $('#mv-banner').textContent;`, { shot: true }),
			{ name: 'a frame to you', eval: give('home'), wait: 900 },
			{ name: 'a frame to them', eval: give('away'), wait: 900 },
			step('it counts them', `const s = $('#mv-score-home').textContent + ':' + $('#mv-score-away').textContent; return s === '1:1' ? null : 'the score is ' + s;`, { shot: true }),
			step('the rules change, and there is nothing to share', `
				$('#mv-new-more button').click(); await sleep(700);
				if ($$(C + 'button').some((b) => b.textContent.trim() === 'Share')) return 'a demo offers Share';
				$(C + '.mg-rule[data-rule=discipline]').click(); await sleep(700);
				const b = $$(C + '.mg-discipline')[1] || $$(C + '.mg-size')[1]; if (!b) return 'no disciplines'; b.click(); await sleep(200); save().click(); await sleep(900);
				return /^Changed/.test(said()) ? null : 'it says ' + said();`, { shot: true }),
			step('nothing was kept', `const { count } = await supabaseClient.from('tbl_matches').select('id', { count: 'exact', head: true }); return String(count) === sessionStorage.getItem('check.count') ? null : 'there were ' + sessionStorage.getItem('check.count') + ' matches and are ' + count;`),
			step('played to the end', `
				$(C + '.cc-icon[aria-label=Close]').click(); await sleep(600);
				for (let i = 0; i < 4; i++) { const r = await (${give('home')}); if (r) return r; await sleep(900); }
				const s = $('#mv-score-home').textContent + ':' + $('#mv-score-away').textContent; if (s !== '5:1') return 'the score is ' + s;
				return $('#overlay').hidden ? null : 'it asks for the card';`, { shot: true }),
			home,
			step('New Team Match', `return await pop('teams', 'New Team Match');`, { shot: true }),
			step('one on each side', `
				save().click(); await sleep(300); if (said() !== 'Add at least one player first.') return 'it says ' + said();
				let off = await add('Player 02'); if (off) return off;
				const sel = $(C + 'select'); sel.value = 'home'; sel.dispatchEvent(new Event('change', { bubbles: true }));
				off = await add('Player 03'); if (off) return off;
				const t = sides(); if (t !== 'Your side: Player 01, Player 03 | Opponents: Player 02, Add a player') return 'the sides say ' + t;
				const [a, b] = $$('.ne-side').map((x) => x.getBoundingClientRect()); return a.top === b.top && a.height === b.height && a.right < b.left ? null : 'the two are not in a row';`, { shot: true }),
			step('Create opens New Match', 'save().click(); await sleep(8000);', { leaves: true, wait: 1800 }),
			step('at 2 vs 2 with them in it', `
				const of = (s) => $$('#nm-places .nm-place[data-side=' + s + '] .nm-seat-name').map((n) => n.textContent).join(', ');
				return of('home') === 'Player 01, Player 03' && of('away') === 'Player 02, Add a player' && $('#nm-start').disabled ? null : of('home') + ' v ' + of('away');`, { shot: true }),
			home,
			step('New Tournament, for somebody who owns no venue', `
				const off = await pop('tournaments', 'New Tournament'); if (off) return off;
				return await until(() => said() === 'Only a venue’s owner can create a tournament for now.') ? null : 'it says ' + said();`, { shot: true }),
			step('a real match, without you', `$(C + '.cc-icon[aria-label=Close]').click(); await sleep(600); let off = await pop('singles', 'New 1 : 1 Match') || await add('Player 02'); if (off) return off; out('yourself'); await sleep(500); off = await add('Player 03'); if (off) return off; save().click(); await sleep(8000);`, { leaves: true, wait: 2000 }),
			step('its scorecard opens, saved, and you may do everything', `if (!/^\\?m=/.test(location.search) || $('#mv-banner').offsetHeight) return location.href;
				const id = new URLSearchParams(location.search).get('m'); for (const f of ['edit', 'change', 'delete']) { const { data } = await supabaseClient.rpc('tdc_may_' + f + '_match', { p_match_id: id }); if (data !== true) return 'you may not ' + f + ' it'; }
				const { data: m } = await supabaseClient.from('tbl_matches').select('referee_player_id').eq('id', id).single(); return m.referee_player_id ? null : 'you do not referee it';`, { shot: true }),
			step('made doubles on the scorecard, with you in', `
				$('#mv-new-more button').click(); await sleep(700); $(C + '.mg-rule[data-rule=team]').click(); await sleep(700);
				$(C + '[data-type=doubles]').click(); await sleep(600); let off = await add('Player 01'); if (off) return off; off = await add('Player 04'); if (off) return off;
				if (!/^(Home|Your side|Opponents)/.test(sides())) return sides(); window.shown = sides(); return null;`, { shot: true }),
			step('and kept', `save().click(); if (!(await until(() => said() === 'Saved.'))) return 'it says ' + said(); await sleep(400);
				const t = $(C + '.mg-rule[data-rule=team]').textContent; if (t !== 'Doubles') return 'the tile says ' + t;
				const id = new URLSearchParams(location.search).get('m'); const { data } = await supabaseClient.from('tbl_matches').select('side_size, play, referee_player_id').eq('id', id).single();
				return data.side_size === 2 && data.play === 'together' && !data.referee_player_id ? null : JSON.stringify(data);`, { shot: true }),
			step('a frame, and who plays stays', `$(C + '.cc-icon[aria-label=Close]').click(); await sleep(600); const r = await (${give('home')}); if (r) return r; await sleep(1500); $('#mv-new-more button').click(); await sleep(700);
				const off = $(C + '.mg-rule[data-rule=team]').getAttribute('aria-disabled') === 'true' ? null : 'who plays can still be changed';
				await supabaseClient.rpc('tdc_delete_match', { p_match_id: new URLSearchParams(location.search).get('m') }); return off;`)
		];
	}
};
