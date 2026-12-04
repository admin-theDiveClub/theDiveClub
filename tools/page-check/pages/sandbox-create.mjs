// The create sandbox (/sandbox/manage/create/), wired to no database: proves
// the page check itself, and is the look the real page is compared with
// (docs/design/competition-page.md). Every banner part and tile opens its card,
// and the card's bar closes it. Signed out only: the sandbox keeps its dummy
// tournament in the browser, so the Venues and Co-ordinators cards, whose
// searches read the live database, say "sign in" (expected here).

const close = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 };
// expectError: the card's own search reads the live database, which refuses
// a visitor who is not signed in, and says so (as designed)
const opens = (name, selector, shot, expectError) => [
	{ name: 'tap ' + name, click: selector, wait: 450, expectError },
	{ name: name + ' card shown', expect: 'dialog.mg-card[open] .mg-card-body', shot },
	close
];

export default {
	path: '/sandbox/manage/create/',
	as: ['signed-out'],
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'banner open', expect: '.mg-details .mg-event', wait: 900, shot: true },
		...opens('picture', '.mg-sport .mg-pic', true),
		...opens('event name', '.mg-sport .mg-event'),
		...opens('season name', '.mg-sport .mg-series'),
		...opens('date and time', '.mg-sport .mg-when', true),
		...opens('venues', '.mg-sport .mg-venue', false, true),
		...opens('co-ordinators', '.mg-sport .mg-directors', false, true),
		...opens('QR', '.mg-sport .mg-qr'),
		...opens('status', '.mg-sport .mg-status'),
		...opens('win condition tile', '#mg-rules .mg-rule:nth-of-type(1)', true),
		...opens('discipline tile', '#mg-rules .mg-rule:nth-of-type(2)'),
		...opens('format tile', '#mg-rules .mg-rule:nth-of-type(3)', true),
		...opens('team size tile', '#mg-rules .mg-rule:nth-of-type(4)')
	]
};
