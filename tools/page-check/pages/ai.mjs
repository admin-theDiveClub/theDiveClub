// thediveclub.org/ai, the page an AI visits (UV, 14 Dec; docs/design/
// ai-import.md §1.2): looked at signed out, and every example link on it read
// back, so each adds up and has one reading; and the scorecards say what the
// links made from them say, their own tables agreeing. All of it is in the page as it is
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
	const card = Object.fromEntries([...raw.querySelectorAll('#ai-card-event tr')].map((r) => [...r.children].map((c) => c.textContent.trim())));
	const players = rows('ai-card-players').map((r) => r[0]), matches = rows('ai-sheet-event'), won = matches.filter((r) => r[2] !== '–').length;
	if ([card.Players, card.Matches, card['With a score'], card['Still to play']].join() !== [players.length, matches.length, won, matches.length - won].join()) return 'the totals are wrong: ' + JSON.stringify(card);
	const same = links.filter((l) => l.includes('#event')).some((l) => {
		const q = new URLSearchParams(l.split('#')[1]), named = new Map(q.get('players').split(',').map((p) => p.split('.'))), ms = [...q].filter(([k]) => /^M\\d+$/.test(k));
		const who = (s) => (s[0] === 'W' ? 'winner of ' + q.get('M' + s.slice(1)).split('-').map(who).join(' and ') : named.get(s));
		return [...named.values()].join() === players.join() && ms.map(([k, v]) => { const [a, b] = v.split(':')[0].split('-').map(who), [x, y] = (v.split(':')[1] || '–-–').split('-'); return [a, x, b, y].join(); }).join(' | ') === matches.map((r) => r.slice(1).join()).join(' | ');
	});
	if (!same) return 'no example link is the tournament’s scorecard';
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
