// The tournament page's date, Win condition and Discipline cards, for before
// and after (P6): they moved into the shared part parts/rule-cards.js
// (TDCRuleCards) so the match page opens the same cards. No writes: each card
// is opened, pictured and closed. On the local copy, the seed's full
// tournament (it has a date), as the director.
const close = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 500 };
export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director'],
	ready: '!!document.querySelector(".mg-sport.is-banner") && document.querySelectorAll("#mg-rules .mg-rule").length === 4',
	steps: () => [
		{ name: 'open the date', click: '.mg-sport.is-banner .mg-when', wait: 700 },
		{ name: 'the date card', expect: 'dialog.mg-card[open] .mg-cal', shot: true },
		close,
		{ name: 'open Win condition', click: '#mg-rules .mg-rule[data-rule=win]', wait: 700 },
		{ name: 'the Win condition card', expect: 'dialog.mg-card[open] .mg-card-body', shot: true },
		close,
		{ name: 'open Discipline', click: '#mg-rules .mg-rule[data-rule=discipline]', wait: 700 },
		{ name: 'the Discipline card', expect: 'dialog.mg-card[open] .mg-card-body', shot: true },
		close
	]
};
