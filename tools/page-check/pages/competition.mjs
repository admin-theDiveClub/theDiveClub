// The tournament page (/competition/?c=), on the local copy with the seeded
// tournament (docs/design/competition-page.md). Grows with each step.
//
// Step 1: the banner and the four tiles drawn from tdc_competition_view. The
// director sees an empty part's label (no venues, no date in the seed); a
// player does not. Everyone opens the QR's card. Signed out, the seeded
// tournament (not visible to the public) asks for a sign-in.

const visible = (sel) => '(() => { const el = document.querySelector(' + JSON.stringify(sel) + '); return !!el && el.getClientRects().length > 0; })()';
const banner = (seed) => [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900, shot: true },
	{ name: 'the tournament’s name on the banner', eval: '(() => { const t = document.querySelector(".mg-details .mg-event").textContent; return /^Page check /.test(t) ? null : "the banner says " + JSON.stringify(t); })()' },
	{ name: 'the four tiles', eval: '(() => { const n = document.querySelectorAll("#mg-rules .mg-rule").length; return n === 4 ? null : n + " tiles"; })()' },
	{ name: 'the director on the banner', eval: '(() => { const t = document.querySelector(".mg-directors").textContent; return t.includes("Page Check Director") ? null : "the officials say " + JSON.stringify(t); })()' },
	{ name: 'tap the QR', click: '.mg-sport .mg-qr', wait: 450 },
	{ name: 'the QR card shown', expect: 'dialog.mg-card[open] .mg-card-qr svg', shot: true },
	{ name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 }
];

export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: '!!document.querySelector(".mg-sport.is-banner") || /Sign in to see/.test(document.getElementById("mg-status").textContent)',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [
			{ name: 'asked to sign in', eval: '/Sign in to see this tournament/.test(document.getElementById("mg-status").textContent) ? null : "no sign-in asked"' },
			{ name: 'the sign-in card', expect: 'dialog[open]', shot: true }
		];
		if (visitor === 'director') return banner(seed).concat([
			{ name: 'an empty part’s label for the director', eval: visible('.mg-details .mg-venue') + ' ? null : "the venues line is hidden from the director"' }
		]);
		return banner(seed).concat([
			{ name: 'no empty part for a player', eval: visible('.mg-details .mg-venue') + ' ? "the empty venues line shows to a player" : null' }
		]);
	}
};
