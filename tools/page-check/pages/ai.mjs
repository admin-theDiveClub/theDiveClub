// thediveclub.org/ai, the page an AI visits (UV, 14 Dec; docs/design/
// ai-import.md §1.2): looked at signed out, and every example link on it read
// back, so each adds up and has one reading; and the two scoresheets say what the
// links made from them say. All of it is in the page as it is
// sent, with no script (read again from the server here).
const examples = `(async () => {
	const raw = new DOMParser().parseFromString(await (await fetch('/ai/')).text(), 'text/html');
	const links = [...raw.querySelectorAll('.ai-doc pre')].map((p) => p.textContent.trim());
	if (links.length !== 4) return links.length + ' example links in the page as sent, not 4';
	for (const l of links) {
		if (!/^https:\\/\\/thediveclub\\.org\\/ai#(match|team|event)&/.test(l) || /\\s/.test(l)) return 'not a link: ' + l;
		const q = new URLSearchParams(l.split('#')[1]);
		if (l.includes('#match')) { const f = q.get('frames'), h = f.split('H').length - 1, a = f.split('A').length - 1; if (Math.max(h, a) !== Number(q.get('race')) || h + a !== f.length) return 'the match does not add up: ' + l; }
		if (l.includes('#event')) {
			const players = new Set(q.get('players').split(',').map((p) => p.split('.')[0]));
			for (const [k, v] of q) if (/^M\\d+$/.test(k)) { const m = /^(\\d+)-(W?\\d+)(?::(\\d+)-(\\d+))?$/.exec(v); if (!m || !players.has(m[1]) || (!m[2].startsWith('W') && !players.has(m[2])) || (m[3] && Math.max(m[3], m[4]) !== 4)) return 'match ' + k + ' is wrong: ' + v; }
		}
	}
	const rows = (id) => [...raw.querySelectorAll('#' + id + ' tr')].slice(1).map((r) => [...r.children].map((c) => c.textContent.trim()));
	const made = rows('ai-sheet-event').map(([no, a, x, b, y]) => 'M' + no + '=' + a.split(' ')[0] + '-' + b.replace(/^winner of match /, 'W').split(' ')[0] + (x === '–' ? '' : ':' + x + '-' + y)).join('&');
	if (!links.some((l) => l.endsWith('&' + made))) return 'no example link is the tournament’s scoresheet: ' + made;
	const frames = rows('ai-sheet-match'), said = 'frames=' + frames.map((r) => r[3][0].toUpperCase()).join('') + '&bf=' + frames.filter((r) => r[4]).map((r) => r[0]).join(',');
	return links.some((l) => l.endsWith(said)) ? null : 'no example link is the match’s scoresheet: ' + said;
})()`;
export default {
	path: () => '/ai/',
	as: ['signed-out'],
	ready: '!!document.querySelector(".ai-doc")',
	steps: () => [
		{ name: 'the page', expect: '.ai-doc h1', wait: 500, shot: 'full' },
		{ name: 'its examples add up', eval: examples },
		{ name: 'nothing runs off the side', eval: 'document.documentElement.scrollWidth > innerWidth + 1 ? "the page is wider than the screen" : null' }
	]
};
