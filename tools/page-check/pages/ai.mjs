// thediveclub.org/ai, the page an AI visits (UV, 14 Dec; docs/design/
// ai-import.md §1.2): looked at signed out. The scoresheet and its link are in the page
// as it is sent, with no script (read again from the server here). That the link is the
// scoresheet and opens: tools/demo-db/test.mjs.
export default {
	path: () => '/ai/',
	as: ['signed-out'],
	ready: '!!document.querySelector(".ai-doc")',
	steps: () => [
		{ name: 'the page', expect: '.ai-doc h1', wait: 500, shot: 'full' },
		{ name: 'as it is sent', eval: `(async () => { const raw = new DOMParser().parseFromString(await (await fetch('/ai/')).text(), 'text/html'); return /^Round 1$/m.test(raw.getElementById('ai-sheet').textContent) && raw.getElementById('ai-link').textContent.startsWith('https://thediveclub.org/ai#event&') ? null : 'the scoresheet or its link is not in the page as sent'; })()` },
		{ name: 'nothing runs off the side', eval: 'document.documentElement.scrollWidth > innerWidth + 1 ? "the page is wider than the screen" : null' }
	]
};
