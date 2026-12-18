// Padel won on sets (UV, 18 Dec; migration 20261218080220_padel_sets;
// docs/systems/matches.md, "Sets"). First the Win condition card's parts on
// the match page: Sets is padel's row alone, and its Sets tree shows only
// while sets are chosen. Then a padel match, the best of 3 sets to 4 games
// with a super tie-break deciding set, made in the database as Player 01
// against Player 02: the big numbers count the set's games, a set column
// joins the history as each set ends, and the one game of the super
// tie-break wins it 2–1, which the database counts the same. On the local
// copy, one width: it writes.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
const num = (side) => Number($('#mv-new-score-' + side + ' .mv-new-score-num').textContent);
const sets = () => $$('.mv-hb-col.is-set').map((c) => [...c.querySelectorAll('.mv-hb-c.is-games')].map((g) => g.textContent).join('-')).join(' ');
// One tap at a time, each waiting for the numbers it should leave
const tap = async (side, home, away) => {
	if (!(await until(() => $('#mv-new-score-' + side) && !$('#mv-new-score-' + side).disabled))) return 'the ' + side + ' score could not be tapped';
	$('#mv-new-score-' + side).click();
	return (await until(() => num('home') === home && num('away') === away)) ? null : 'after a tap for ' + side + ' the numbers are ' + num('home') + '–' + num('away') + ', not ' + home + '–' + away;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'typeof supabaseClient !== "undefined" && typeof TDCRuleCards !== "undefined"',
	steps: (seed) => [
		step('Sets is padel\'s row, its tree shown while chosen', `
			const rows = (sport) => [...TDCRuleCards.winControls({ win_type: 'race_to', target: 3, minutes: 45, sport }).body.querySelectorAll('tr[data-win]')].map((r) => r.dataset.win);
			if (!rows('padel').includes('sets')) return 'padel has no Sets row: ' + rows('padel');
			if (rows('cue_sports').includes('sets')) return 'pool has a Sets row';
			const card = (type) => TDCRuleCards.win(TDCRuleCards.settingsOf(Object.assign(TDCMatchDef.rulesFor('padel'), { win_condition_type: type, win_condition_target: 3 })));
			const tree = (c) => [...c.body.querySelectorAll('.mg-breaks')].find((b) => b.querySelector('.mg-breaks-head').textContent === 'Sets');
			const on = card('sets'), off = card('race_to');
			if (!tree(on) || tree(on).hidden) return 'no Sets tree with sets chosen';
			if (!tree(off) || !tree(off).hidden) return 'the Sets tree shows for a race';
			if (tree(TDCRuleCards.win(TDCRuleCards.settingsOf(TDCMatchDef.rulesFor('cue_sports'))))) return 'pool has a Sets tree';
			const read = on.read();
			if (!read || read.set_games !== 6 || read.deciding_set !== 'full') return 'the card keeps ' + JSON.stringify(read && { set_games: read.set_games, deciding_set: read.deciding_set });
			const kept = TDCRuleCards.rulesWith(Object.assign(TDCMatchDef.rulesFor('padel')), read);
			return kept.win_condition_type === 'sets' && kept.set_games === 6 ? null : 'the rules kept are ' + JSON.stringify(kept);`),
		step('a padel match on sets', `
			const rules = Object.assign(TDCMatchDef.rulesFor('padel'), { win_condition_type: 'sets', win_condition_target: 3, set_games: 4, deciding_set: 'super_tiebreak' });
			const id = await must(supabaseClient.rpc('tdc_create_match', { p_opponent_player_id: ${JSON.stringify(seed.players[1].player_id)}, p_rules: rules }), 'create');
			sessionStorage.setItem('pc.sets', id);
			location.assign('/match/?id=' + id + '&db=local');
			return null;`, { leaves: true }),
		step("a set's games on the buttons, a column as it ends", `
			for (const [side, h, a] of [['home', 1, 0], ['home', 2, 0], ['away', 2, 1], ['home', 3, 1]]) { const w = await tap(side, h, a); if (w) return w; }
			if (sets()) return 'a set column before any set ended: ' + sets();
			let w = await tap('home', 0, 0);
			if (w) return 'the set did not end at 4–1: ' + w;
			if (sets() !== '4-1') return 'the set column reads ' + (sets() || 'nothing') + ', not 4-1';
			for (const [h, a] of [[0, 1], [0, 2], [0, 3]]) { w = await tap('away', h, a); if (w) return w; }
			w = await tap('away', 0, 0);
			if (w) return 'the second set did not end at 0–4: ' + w;
			return sets() === '4-1 0-4' ? null : 'the set columns read ' + sets();`, { shot: true }),
		step('the super tie-break wins it 2–1', `
			$('#mv-new-score-home').click();
			if (!(await until(() => sets() === '4-1 0-4 1-0'))) return 'after the deciding game the set columns read ' + sets();
			if (!(await until(() => num('home') === 2 && num('away') === 1))) return 'the finished match shows ' + num('home') + '–' + num('away') + ', not its sets 2–1';
			if (typeof TDCNet !== 'undefined') await TDCNet.quiet();
			await sleep(1000);
			const s = await must(supabaseClient.rpc('tdc_match_score', { p_match_id: sessionStorage.getItem('pc.sets') }), 'score');
			const row = Array.isArray(s) ? s[0] : s;
			if (!row || row.home_score !== 2 || row.away_score !== 1) return 'the database counts ' + JSON.stringify(row);
			return $('#mv-new-score-home').disabled ? null : 'a game can still be tapped on a match that is won';`, { shot: true })
	]
};
