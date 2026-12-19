// A table event's squares (a round robin, groups): each opens the match of its row and its
// column (UV, 19 Dec: a square showed another pair's score, on every table the draw had laid
// in its own order). CS=<id> is the event to open, on the local copy. No writes.
//
// The step is shared: competition-split looks at an import's tables with it.
export const squaresStep = { name: 'each square its own match', eval: `(async () => {
			const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
			const tables = [...document.querySelectorAll('table.mg-cross')];
			if (!tables.length) return 'no table';
			const all = [];
			for (const t of tables) {
				const cols = [...t.querySelectorAll('thead th')].map((th) => (th.querySelector('.mg-cross-name') || {}).textContent || '');
				for (const tr of t.querySelectorAll('tbody tr')) {
					const row = tr.querySelector('th .mg-cross-name').textContent;
					[...tr.children].forEach((td, j) => {
						const b = td.querySelector('button.mg-cross-cell');
						if (b) all.push([b, row, cols[j]]);
					});
				}
			}
			// 60 spread over every table, so a later group is looked at as well as the first
			const step = Math.max(1, Math.floor(all.length / 60)), some = all.filter((x, i) => i % step === 0).slice(0, 60);
			const wrong = [];
			for (const [b, row, col] of some) {
				b.click();
				await sleep(350);
				const text = TDCCard.dlg && TDCCard.dlg.open ? TDCCard.dlg.textContent : '';
				if (!text.includes(row) || !text.includes(col)) wrong.push(row + ' v ' + col + ' opened ' + (TDCCard.dlg.querySelector('h2, .card-title') || {}).textContent);
				TDCCard.close();
				await sleep(250);
			}
			return wrong.length ? wrong.length + ' of ' + some.length + ' wrong: ' + wrong.slice(0, 4).join('; ') : null;
		})()` };

export default {
	path: () => {
		if (!process.env.CS) throw new Error('set CS to the id of a round robin or groups event');
		return '/competition/?c=' + process.env.CS;
	},
	db: 'local',
	as: ['signed-out'],
	ready: '!!document.querySelector("table.mg-cross")',
	steps: () => [squaresStep, { name: 'the table', shot: true }]
};
