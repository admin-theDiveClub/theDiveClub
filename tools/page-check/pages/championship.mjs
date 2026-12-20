// A championship's page (/championship/): the banner, the tree, the standings
// and the event cards; then a season chosen in the tree, and an event card's
// pop-up: with one season (the tree has chosen one) that season's summary.
// Then the name on the banner: its card (TDCCard.name), locked for a player
// and signed out; for The Dive Club's owner (the site owner, who runs every
// championship) open, the name in its box, and Save kept with the name as it
// was, the page read again. CH=<id> looks at another championship on the
// local copy. No writes but that unchanged name.
const card = 'document.querySelector("dialog.mg-card[open]")';
const nameCard = (visitor) => [
	{ name: 'close the summary', eval: card + '?.querySelector(".cc-icon[aria-label=Close]").click()', wait: 500 },
	{ name: 'tap the name', eval: 'document.querySelector("#mg-sports .mg-sport.is-banner .mg-event").click()', wait: 600 },
	{ name: 'its name card', expect: 'dialog.mg-card[open] #mg-name', shot: true },
	visitor === 'venue-owner'
		? { name: 'open, the name in its box, kept on Save', eval: `(async () => {
			const d = ${card}, box = d.querySelector('#mg-name');
			if (d.classList.contains('is-locked')) return 'the card is locked';
			if (box.disabled || box.value !== document.getElementById('ch-title').textContent) return 'the box holds ' + JSON.stringify(box.value);
			d.querySelector('.mg-card-save').click();
			const t = Date.now();
			while (${card} && Date.now() - t < 8000) await new Promise((r) => setTimeout(r, 150));
			if (${card}) return 'the card stayed up: ' + d.querySelector('.status').textContent;
			return document.getElementById('ch-status').textContent ? 'the page says ' + document.getElementById('ch-status').textContent : null;
		})()` }
		: { name: 'locked, saying why', eval: `(() => {
			const d = ${card}, line = d.querySelector('.mg-card-locked');
			if (!d.classList.contains('is-locked')) return 'the card is not locked';
			if (line.hidden || line.textContent !== 'Only the people running this championship can change it.') return 'the line says ' + JSON.stringify(line.textContent);
			if (!d.querySelector('#mg-name').disabled) return 'the box can be typed in';
			return d.querySelector('.mg-card-save').hidden ? null : 'Save is shown';
		})()` }
];
export default {
	path: (seed) => '/championship/?c=' + (process.env.CH || seed.championship_id),
	db: 'local',
	as: ['player', 'signed-out', 'venue-owner'],
	ready: '!!document.querySelector("#ch-events .ev-card, #ch-events .mg-entity-none") || !!document.getElementById("ch-status").textContent',
	steps: (seed, visitor) => [
		{ name: 'the whole page', wait: 1200, shot: 'full' },
		{ name: 'choose the last season', eval: '[...document.querySelectorAll("#ch-tree button.mg-break")].pop().click()', wait: 300 },
		{ name: 'that season alone', expect: '#ch-tree button.mg-break.is-on', shot: 'full' },
		{ name: 'open an event', eval: 'document.querySelector("#ch-events .ev-card").click()', wait: 600 },
		{ name: 'its summary, the season alone', expect: 'dialog.mg-card[open] .ev-summary a.ev-pop-go', shot: true },
		...nameCard(visitor)
	]
};
