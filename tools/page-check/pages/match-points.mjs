// Padel's points and who serves (UV, 18 Dec; migration
// 20261218083812_padel_points; docs/systems/matches.md, "Points"). First the
// Discipline card's parts: padel's Points tree, the rule at 40–40, kept as a
// rule; pool has none. Then a padel match made in the database as Player 01
// against Player 02, the best of 3 sets: who serves set from the serve card,
// a game played point by point through deuce and advantage, its points kept
// on the match as they are played and on the game's frame once won, the
// serve and the ends moving on, a point in play kept through a reload, and
// the slide undoing the last point. On the local copy, one width: it writes.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
const said = () => $('#mv-new-point-home').textContent + '/' + $('#mv-new-point-away').textContent;
const serve = () => $('.mv-new-serve').textContent;
const id = () => sessionStorage.getItem('pc.points');
const stored = async () => (await must(supabaseClient.from('tbl_matches').select('points_in_play').eq('id', id()).maybeSingle(), 'read')).points_in_play;
// A point to side, waiting for the points it should leave on the cards
const point = async (side, want) => {
	if (!(await until(() => $('#mv-new-point-' + side) && !$('#mv-new-point-' + side).disabled))) return 'the ' + side + ' point could not be tapped';
	$('#mv-new-point-' + side).click();
	return (await until(() => said() === want)) ? null : 'after a point to ' + side + ' the cards read ' + said() + ', not ' + want;
};
const settle = async () => { if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(800); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'typeof supabaseClient !== "undefined" && typeof TDCRuleCards !== "undefined"',
	steps: (seed) => [
		step('the rule at 40–40 is on padel\'s Discipline card', `
			const tree = (sport) => [...TDCRuleCards.discipline(TDCRuleCards.settingsOf(TDCMatchDef.rulesFor(sport))).body.querySelectorAll('.mg-breaks')]
				.find((b) => b.querySelector('.mg-breaks-head').textContent === 'Points');
			if (tree('cue_sports')) return 'pool has a Points tree';
			const c = TDCRuleCards.discipline(TDCRuleCards.settingsOf(TDCMatchDef.rulesFor('padel')));
			const t = [...c.body.querySelectorAll('.mg-breaks')].find((b) => b.querySelector('.mg-breaks-head').textContent === 'Points');
			if (!t) return 'padel has no Points tree';
			const on = () => [...t.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.textContent).join();
			if (on() !== 'Advantage') return 'the rule chosen to start is ' + on();
			[...t.querySelectorAll('button')].find((b) => b.textContent === 'Golden point').click();
			const read = c.read();
			if (read.deuce_rule !== 'golden_point') return 'the card keeps ' + read.deuce_rule;
			const kept = TDCRuleCards.rulesWith(TDCMatchDef.rulesFor('padel'), read);
			return kept.deuce_rule === 'golden_point' ? null : 'the rules kept have ' + kept.deuce_rule;`),
		step('a padel match on sets', `
			const rules = Object.assign(TDCMatchDef.rulesFor('padel'), { win_condition_type: 'sets', win_condition_target: 3 });
			const m = await must(supabaseClient.rpc('tdc_create_match', { p_opponent_player_id: ${JSON.stringify(seed.players[1].player_id)}, p_rules: rules }), 'create');
			sessionStorage.setItem('pc.points', m);
			location.assign('/match/?id=' + m + '&db=local');
			return null;`, { leaves: true }),
		step('who serves, set from the serve card', `
			if (!(await until(() => $('.mv-new-serve')))) return 'no serve card';
			if (!/not set/.test(serve())) return 'the serve card reads ' + serve() + ' before anybody is set to serve';
			if (said() !== '0/0') return 'the point cards read ' + said();
			$('.mv-new-serve').click();
			const first = await until(() => [...document.querySelectorAll('dialog[open] .mv-more-lag button')].find((b) => b.textContent !== 'None'));
			if (!first) return 'the Serving card has no players to choose';
			const name = first.textContent;
			first.click();
			if (!(await until(() => serve().includes(name + ' serves from the right')))) return 'the serve card reads ' + serve();
			document.querySelector('dialog[open]').close();
			await settle();
			return null;`, { shot: true }),
		step('a game through deuce and advantage', `
			for (const [side, want] of [['home', '15/0'], ['away', '15/15'], ['away', '15/30'], ['away', '15/40'], ['home', '30/40'], ['home', '40/40']]) {
				const w = await point(side, want); if (w) return w;
			}
			if (!/Deuce/.test(serve())) return 'at 40–40 the serve card reads ' + serve();
			await settle();
			if (await stored() !== 'haaahh') return 'the match keeps ' + (await stored()) + ' as the game in play';
			for (const [side, want] of [['home', 'AD/40'], ['away', '40/40'], ['home', 'AD/40']]) { const w = await point(side, want); if (w) return w; }
			$('#mv-new-point-home').click();
			if (!(await until(() => said() === '0/0' && $('#mv-new-score-home .mv-new-score-num').textContent === '1'))) return 'the game was not won: the cards read ' + said();
			await settle();
			const f = await must(supabaseClient.from('tbl_frames').select('points, winner_side').eq('match_id', id()).eq('frame_no', 1).maybeSingle(), 'frame');
			if (!f || f.points !== 'haaahhhahh' || f.winner_side !== 'home') return 'game 1 is kept as ' + JSON.stringify(f);
			return /serves from the right/.test(serve()) && /Change ends/.test(serve()) && !serve().includes($('.mv-new-player .mv-new-name').textContent + ' serves')
				? null : 'after game 1 the serve card reads ' + serve();`, { shot: true }),
		step('a point in play kept through a reload', `
			const w = await point('away', '0/15');
			if (w) return w;
			await settle();
			if (await stored() !== 'a') return 'the match keeps ' + (await stored());
			location.reload();
			return null;`, { leaves: true }),
		step('the slide undoes the last point', `
			if (!(await until(() => $('#mv-new-point-away') && said() === '0/15'))) return 'after a reload the point cards read ' + ($('#mv-new-point-away') ? said() : 'nothing');
			const s = $('#undo-slide');
			if (s.dataset.label !== 'Slide to undo the last point') return 'the slide reads ' + s.dataset.label;
			s.value = s.min;
			s.dispatchEvent(new Event('change'));
			if (!(await until(() => said() === '0/0'))) return 'after the slide the cards read ' + said();
			await settle();
			if (await stored() !== null) return 'the match still keeps ' + (await stored());
			return $('#mv-new-score-home .mv-new-score-num').textContent === '1' ? null : 'the slide took the game as well';`, { shot: true })
	]
};
