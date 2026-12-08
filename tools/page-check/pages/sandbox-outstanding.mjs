// /sandbox/outstanding/, the element sets still to be designed or built, as
// each looks today: 16 of them since P8 emptied the page (8 Dec;
// docs/design/new-ui.md §10). The whole page in one screenshot; signed out.

const count = `(() => {
	const ids = [...document.querySelectorAll('.os-set')].map((s) => s.id.replace('os-', ''));
	const want = 'SC1 SC4 SC5 SC6 SC7 SC8 SC9 SC10 MT1 MT10 MT11 ST14 ST15 ST16 ST17 ST18'.split(' ');
	const lost = want.filter((id) => !ids.includes(id)), extra = ids.filter((id) => !want.includes(id));
	if (lost.length || extra.length) return 'missing: ' + (lost.join(' ') || 'none') + '; not expected: ' + (extra.join(' ') || 'none');
	const w = document.documentElement;
	return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;
})()`;

export default {
	path: '/sandbox/outstanding/',
	as: ['signed-out'],
	steps: [
		{ name: 'the 16 sets that stay, nothing sideways', wait: 1500, eval: count, shot: 'full' }
	]
};
