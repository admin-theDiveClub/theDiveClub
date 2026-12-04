// The create sandbox under way (state sandbox-underway: 8 drawn in a single
// knockout, the quarter-finals two published, a walkover, one drafted; status
// Under way): the standings in the players' place, across the card's whole
// width (ui-list 134), the knocked out grey; a finished match's summary; the
// standings' card. Signed out; nothing reaches a database.

const close = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 };

export default {
	path: '/sandbox/manage/create/',
	as: ['signed-out'],
	state: 'sandbox-underway',
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'the standings', expect: '#mg-entities .mg-standings .mg-standings-table', wait: 600, shot: true },
		{ name: 'one table across the card', eval: '(() => { const box = document.getElementById("mg-entities"), st = document.querySelector(".mg-standings"), t = st.querySelector(".mg-standings-table"); const inner = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) - parseFloat(getComputedStyle(box).paddingRight); if (getComputedStyle(st).display !== "block") return "the standings are display " + getComputedStyle(st).display; if (getComputedStyle(st, "::before").content !== "none") return "the line down the middle is drawn"; return t.getBoundingClientRect().width >= inner * 0.95 ? null : "the table is " + Math.round(t.getBoundingClientRect().width) + "px of the card\'s " + Math.round(inner) + "px"; })()' },
		{ name: 'every player a row', eval: '(() => { const n = document.querySelectorAll(".mg-standings-table tbody tr").length; return n === 8 ? null : n + " rows"; })()' },
		{ name: 'the knocked out grey', eval: '(() => { const n = document.querySelectorAll(".mg-standings-table tbody tr.is-out").length; return n === 3 ? null : n + " rows grey, not 3"; })()' },
		{ name: 'tap a finished match', click: '#mg-matches .mg-match.has-sides', wait: 450 },
		{ name: 'its summary', expect: 'dialog.mg-card[open] .mg-mc-summary', shot: true },
		close,
		{ name: 'tap the standings’ heading', click: '.mg-standings-head', wait: 450 },
		{ name: 'the standings’ card', expect: 'dialog.mg-card[open] .mg-card-body', shot: true },
		close
	]
};
