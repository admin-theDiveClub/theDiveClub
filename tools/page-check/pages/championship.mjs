// A championship's page (/championship/): the banner, the tree, the standings
// and the event cards; then a season chosen in the tree, and an event card's
// pop-up: its seasons as event cards, one turning to the way to its page.
// CH=<id> looks at another championship on the local copy. No writes.
export default {
	path: (seed) => '/championship/?c=' + (process.env.CH || seed.championship_id),
	db: 'local',
	as: ['player', 'signed-out'],
	ready: '!!document.querySelector("#ch-events .ev-card, #ch-events .mg-entity-none") || !!document.getElementById("ch-status").textContent',
	steps: () => [
		{ name: 'the whole page', wait: 1200, shot: 'full' },
		{ name: 'choose the last season', eval: '[...document.querySelectorAll("#ch-tree button.mg-break")].pop().click()', wait: 300 },
		{ name: 'that season alone', expect: '#ch-tree button.mg-break.is-on', shot: 'full' },
		{ name: 'open an event', eval: 'document.querySelector("#ch-events .ev-card").click()', wait: 600 },
		{ name: 'its pop-up', expect: 'dialog.mg-card[open] .ev-pop .ev-card', shot: true },
		{ name: 'a season in it', eval: 'document.querySelector("dialog.mg-card[open] .ev-pop .ev-card").click()', wait: 600 },
		{ name: 'the way to its page', expect: 'dialog.mg-card[open] .ev-pop a.ev-pop-go', shot: true }
	]
};
