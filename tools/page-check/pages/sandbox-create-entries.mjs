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
		{ name: 'Entries named under the switch', eval: '(() => { const n = document.querySelector("#mg-entities .mg-view3-name"); return n && n.textContent === "Entries" ? null : "the switch says " + (n && n.textContent); })()' },
		{ name: 'Players', click: '#mg-entities .mg-view3-stop[data-view=players]', wait: 600 },
		{ name: 'the players in columns', eval: '(() => { const n = document.querySelectorAll("#mg-entities .mg-standings-list > li[data-key]").length; return n === 8 && document.querySelector("#mg-entities .mg-view3-name").textContent === "Players" ? null : n + " players listed"; })()', shot: true },
		{ name: 'back to Entries', click: '#mg-entities .mg-view3-stop[data-view=entries]', wait: 600 },
		{ name: 'active only', click: '#mg-active-players', wait: 600 },
		{ name: 'Confirmed alone', eval: '(() => { const lists = [...document.querySelectorAll("#mg-entities .mg-entity-list")].map((l) => l.dataset.list); return lists.join() === "confirmed" ? null : "the lists are " + lists.join(); })()', shot: true },
		{ name: 'active only off', click: '#mg-active-players', wait: 600 },
		{ name: 'both lists again', eval: '(() => document.querySelectorAll("#mg-entities .mg-entity-list").length === 2 ? null : "not both lists")()' }
	]
};
