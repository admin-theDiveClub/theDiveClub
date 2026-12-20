// A team round robin (UV, 20 Dec), on the local copy; CS=<id> is the event to open (an
// import of teams, such as the BSA Blackball Men's Championships). No writes.
//   player   the active switch over the table reads Order by points, and on it puts the
//            table best first, across the top as down the side; then the Player stop with
//            a team in focus: its tiles, star, players and matches, the frames tile the
//            standings' own; a tap on one of its players shows them with the team over
//            them, a tap on that the team again; a team's name on the table opens the same
//            in a pop-up, its rows live; Individual, each player's own table (tdc_tournament_players),
//            a tap on one of them showing them in the Player view.

const step = (name, body, more) => Object.assign({ name, eval: `(async () => {
	const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const until = async (f, ms = 15000) => { for (let t = 0; t < ms; t += 200) { if (f()) return true; await sleep(200); } return false; };
	${body}
})()` }, more);

export default {
	path: () => {
		if (!process.env.CS) throw new Error('set CS to the id of a team round robin');
		return '/competition/?c=' + process.env.CS;
	},
	db: 'local',
	as: ['player'],
	ready: '!!document.querySelector("table.mg-cross")',
	steps: () => [
		step('Order by points', `
			const box = $('#mg-active-view'), label = $('label[for=mg-active-view]');
			if (!label || label.textContent !== 'Order by points') return 'the switch reads ' + (label && label.textContent);
			if (!box.checked) box.click();
			await sleep(800);
			const t = $('table.mg-cross'), pts = $$('table.mg-cross tbody tr').map((tr) => Number(tr.lastElementChild.textContent));
			for (let i = 1; i < pts.length; i++) if (pts[i] > pts[i - 1]) return 'not best first: ' + pts.join(' ');
			const across = [...t.querySelectorAll('thead th .mg-cross-name')].map((x) => x.textContent), down = $$('table.mg-cross tbody th .mg-cross-name').map((x) => x.textContent);
			if (across.join('|') !== down.join('|')) return 'the top is not in the side’s order';
			const self = $$('table.mg-cross tbody tr').every((tr, i) => tr.children[i + 1] && tr.children[i + 1].classList.contains('is-self'));
			return self ? null : 'a team’s own square is off the line';`, { shot: { of: '.mg-robin' } }),
		step('a team in the Player view', `
			const stop = $('#mg-rounds-view .mg-stops-stop[data-stop=player]');
			if (!stop) return 'no Player stop';
			stop.click();
			const tab = $('#mg-entities .mg-view3-stop[data-view=standings]');
			if (tab) tab.click();
			if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length))) return 'no standings';
			const row = $$('.mg-standings-table tbody tr[data-key]')[2];
			row.click();
			if (!(await until(() => $('#mg-matches .mg-pv .mg-pv-who'), 60000))) return 'nothing of how the team played: ' + $('#mg-matches .mg-pv').textContent;
			if (!$('#mg-matches .mg-pv .mg-tiles')) return $('#mg-matches .mg-pv').textContent;
			const frames = $('#mg-matches .mg-pv .mg-tile .mg-tile-val').textContent.split('–').map(Number);
			const cells = [...row.children].map((x) => x.textContent.trim());
			if (!cells.includes(String(frames[0])) || !cells.includes(String(frames[1]))) return 'frames ' + frames.join('–') + ', the standings say ' + cells.join(' ');
			if (!$('#mg-matches .mg-pv .star-svg')) return 'no star';
			const heads = $$('#mg-matches .mg-pv > .mg-stage').map((x) => x.textContent).join(',');
			return heads === 'Players,Matches' ? null : 'its parts: ' + heads;`, { shot: 'full' }),
		step('one of its players', `
			$('#mg-matches .mg-pv > .mg-pv-matches button.mg-rrow').click();
			if (!(await until(() => $('#mg-matches .mg-pv a.mg-pv-who'), 30000))) return 'the player is not shown';
			return $('#mg-matches .mg-pv > button.mg-rrow') ? null : 'no row back to the team';`, { shot: 'full' }),
		step('back to the team', `
			$('#mg-matches .mg-pv > button.mg-rrow').click();
			return (await until(() => $('#mg-matches .mg-pv > .mg-stage') && !$('#mg-matches .mg-pv a.mg-pv-who'))) ? null : 'the team did not come back';`),
		step('a team’s name on the table: its pop-up', `
			$('#mg-rounds-view .mg-stops-stop[data-stop=draw]').click();
			if (!(await until(() => $('table.mg-cross tbody th button.mg-cross-who')))) return 'no team name to tap on the table';
			const who = $('table.mg-cross tbody th button.mg-cross-who'), name = who.textContent.trim();
			who.click();
			if (!(await until(() => TDCCard.dlg && TDCCard.dlg.open && TDCCard.dlg.querySelector('.mg-pv .mg-stage'), 60000))) return 'no pop-up with the team: ' + (TDCCard.dlg ? TDCCard.dlg.textContent.slice(0, 200) : '');
			const d = TDCCard.dlg;
			if (!d.querySelector('.mg-pv .mg-tiles') || !d.querySelector('.mg-pv .star-svg')) return 'the pop-up lacks the tiles or the star';
			if (!d.textContent.includes(name)) return 'the pop-up is not ' + name + '’s';
			d.querySelector('.mg-pv > .mg-pv-matches button.mg-rrow').click();
			if (!(await until(() => d.querySelector('.mg-pv a.mg-pv-who'), 30000))) return 'its player is not shown in the pop-up';
			if ($$('button.mg-rrow').filter((b) => d.contains(b) && b.disabled).length) return 'its rows are locked';
			d.querySelector('.mg-pv > button.mg-rrow').click();
			return (await until(() => d.querySelector('.mg-pv > .mg-stage') && !d.querySelector('.mg-pv a.mg-pv-who'))) ? null : 'the team did not come back in the pop-up';`, { shot: true }),
		step('Individual: each player', `
			if (TDCCard.dlg && TDCCard.dlg.open) TDCCard.close();
			await sleep(400);
			const stop = $('#mg-entities .mg-view3-stop[data-view=players]');
			if (!stop) return 'no Individual stop';
			if (stop.getAttribute('aria-label') !== 'Individual') return 'the stop is named ' + stop.getAttribute('aria-label');
			stop.click();
			if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length > 20))) return 'no players’ table: ' + $('#mg-entities').textContent.slice(0, 200);
			const heads = $$('.mg-standings-table thead th').map((x) => x.textContent).join('|');
			if (heads !== '#|Player|Frames Played|Frames Won|Win %') return 'its columns: ' + heads;
			const won = $$('.mg-standings-table tbody tr').map((tr) => Number(tr.children[3].textContent));
			for (let i = 1; i < won.length; i++) if (won[i] > won[i - 1]) return 'not by frames won: ' + won.slice(0, 8).join(' ');
			$('#mg-rounds-view .mg-stops-stop[data-stop=player]').click();
			$('.mg-standings-table tbody tr[data-key]').click();
			if (!(await until(() => $('#mg-matches .mg-pv a.mg-pv-who'), 30000))) return 'the player is not shown in the Player view';
			const view = $('#mg-entities .mg-view3-stop[data-view=standings]');
			return view.getAttribute('aria-label') === 'Team' ? null : 'the teams’ stop is named ' + view.getAttribute('aria-label');`, { shot: true })
	]
};
