// /sandbox/, the new design as it stands, drawn by the create sandbox's own
// script over a copy of its boxes: proves a change to the shared parts left it
// as it was. Signed out; the page only shows. Then the window with no room
// for a moment (1px by 1px, as a desktop window being restored) and back: the
// pool table is as it was and nothing is laid out at no size (docs/STATUS.md
// §1a TP1, fixed 8 Dec: the table's lengths were 0 / 0 from then on, and the
// balls and cue gone).

export default {
	path: '/sandbox/',
	as: ['signed-out'],
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'banner open', expect: '.mg-details .mg-event', wait: 900, shot: true },
		{ name: 'the table as drawn', eval: `(() => { window.pcTable = document.querySelector('.mg-sport .sport-icon').getAttribute('viewBox'); return /^[-0-9. ]+$/.test(window.pcTable) ? null : 'the table is drawn at ' + window.pcTable; })()` },
		{ name: 'the window with no room', window: [1, 1], wait: 600 },
		{ name: 'and back', window: 'back', wait: 1500 },
		{ name: 'the table as it was', eval: `(async () => {
			const now = document.querySelector('.mg-sport .sport-icon').getAttribute('viewBox');
			if (now !== window.pcTable) return 'the table was drawn at ' + window.pcTable + ' and is now at ' + now;
			const bad = [...document.querySelectorAll('.mg-sport svg [d], .mg-sport svg[viewBox]')].filter((el) => /NaN|Infinity/.test((el.getAttribute('d') || '') + (el.getAttribute('viewBox') || '')));
			return bad.length ? bad.length + ' part(s) of the table have no place' : null; })()`, shot: true }
	]
};
