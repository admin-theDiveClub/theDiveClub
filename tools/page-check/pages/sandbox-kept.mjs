// /sandbox/kept/, the parts the new design keeps as they are (8 Dec;
// docs/design/new-ui.md §10, the 32 sets marked "new look only", moved off
// the outstanding page by P8). The whole page in one screenshot; signed out.

const count = `(() => {
	const n = document.querySelectorAll('.os-set').length;
	if (n !== 32) return n + ' sets, not 32';
	const frames = [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('src'));
	const bad = frames.filter((s) => !s.startsWith('/sandbox/kept/'));
	if (bad.length) return 'a frame is not under /sandbox/kept/: ' + bad.join(', ');
	const w = document.documentElement;
	return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;
})()`;

export default {
	path: '/sandbox/kept/',
	// The page shows the shop's error line as one of its sets, on purpose
	// (_includes/sandbox-kept/shared.html: a cart that could not change)
	allow: ['could not change your cart'],
	as: ['signed-out'],
	steps: [
		{ name: 'the 32 kept sets, their frames here, nothing sideways', wait: 1500, eval: count, shot: 'full' }
	]
};
