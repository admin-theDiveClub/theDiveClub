// /sandbox/outstanding/, the element sets still to be designed or built, as
// each looks today: 13 of them since P8 emptied the page and P9 built tap the
// winner (8 Dec; docs/design/new-ui.md §10). A frame row of the scorecard's
// sets is drawn as that part. The whole page in one screenshot; signed out.

const count = `(() => {
	const ids = [...document.querySelectorAll('.os-set')].map((s) => s.id.replace('os-', ''));
	const want = 'SC1 SC4 SC5 SC6 SC9 SC10 MT1 MT10 ST14 ST15 ST16 ST17 ST18'.split(' ');
	const lost = want.filter((id) => !ids.includes(id)), extra = ids.filter((id) => !want.includes(id));
	if (lost.length || extra.length) return 'missing: ' + (lost.join(' ') || 'none') + '; not expected: ' + (extra.join(' ') || 'none');
	if (document.querySelector('.os-set .cs-toggles, .os-set select[data-control=tri]:not(.mg-tw-lag), .os-set .cell-menu')) return 'an L or W switch, or the menu to correct a frame, is still drawn';
	const rows = document.querySelectorAll('.os-set .cs-row.cs-frame > .mg-tw').length;
	if (rows !== 8) return rows + ' frame rows are drawn as tap the winner, not 8';
	if (/TDC (Error)/.test(document.body.textContent)) return 'an error is shown on the page';
	const w = document.documentElement;
	return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;
})()`;

export default {
	path: '/sandbox/outstanding/',
	as: ['signed-out'],
	steps: [
		{ name: 'the 13 sets that stay, nothing sideways', wait: 1500, eval: count, shot: 'full' }
	]
};
