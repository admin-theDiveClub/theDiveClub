// The create sandbox with players entered (state sandbox-entries: 8 confirmed,
// every third paid, 2 interested, 1 withdrawn; no draw): the two lists, a
// list's card, the compact view. Signed out; nothing reaches a database.

const close = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 };
const count = (list, n) => '(() => { const t = document.querySelector(".mg-entity-list[data-list=' + list + '] .mg-entity-count").textContent; return t === "' + n + '" ? null : "' + list + ' counts " + t; })()';

export default {
	path: '/sandbox/manage/create/',
	as: ['signed-out'],
	state: 'sandbox-entries',
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'the two lists', expect: '#mg-entities .mg-entity-sides .mg-entity-list', wait: 600, shot: true },
		{ name: 'eight confirmed', eval: count('confirmed', 8) },
		{ name: 'two interested', eval: count('interested', 2) },
		{ name: 'the withdrawn on neither', eval: '/Karen/.test(document.getElementById("mg-entities").textContent) ? "the withdrawn player shows" : null' },
		{ name: 'tap the Confirmed list', click: '.mg-entity-list[data-list=confirmed] .mg-entity-open', wait: 450 },
		{ name: 'its card', expect: 'dialog.mg-card[open] .mg-card-body', shot: true },
		close,
		{ name: 'compact view', click: '#mg-compact', wait: 600 },
		{ name: 'the lists compact', eval: 'document.getElementById("mg-entities").classList.contains("is-compact") ? null : "not compact"', shot: true },
		{ name: 'back to the lists', click: '#mg-compact', wait: 600 }
	]
};
