// How the clubs and the feed share the home page's pool table (UV, 15 Dec; home.js,
// share), upright and lying down: the clubs reach past the halfway line as far as they
// need and the feed leaves free; a feed that fills its half keeps it. Thirteen clubs, and:
//   signed out   the message to somebody who follows nobody
//   Player 01    two they follow: a short feed
//   Player 02    thirty: a long one
// The clubs and whom they follow are made up in the browser; the database is not changed.

const FOLLOWS = { player: 2, player2: 30 };

const preload = (seed, visitor) => `(() => {
	const real = window.fetch.bind(window), json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
	window.fetch = async (input, init) => {
		const url = String(input && input.url || input);
		if (url.includes('/rpc/tdc_venues')) {
			const all = await (await real(input, init)).json();
			return json(Array.from({ length: 13 }, (_, i) => Object.assign({}, all[i % all.length], { id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), name: 'Pool Club ' + (i + 1) })));
		}
		if (url.includes('/rpc/tdc_my_clubs')) return json([0, 1].map((i) => ({ venue_id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), tie: i ? 'plays' : 'owner' })));
		if (url.includes('/rpc/tdc_my_follows')) return json(Array.from({ length: ${FOLLOWS[visitor] || 0} }, (_, i) => ({ player_id: '00000000-0000-4000-9000-' + String(i).padStart(12, '0'), display_name: 'Followed ' + (i + 1), avatar_path: null })));
		return real(input, init);
	};
})();`;

const step = (name, body) => ({ name, eval: `(async () => {
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s) => document.querySelector(s);
	${body} })()` });
const shared = (visitor) => `
	const clubs = $('.home-clubs'), feed = $('.home-feed'), box = (el) => el.getBoundingClientRect(), half = box(clubs.parentElement).height;
	const past = box(clubs).height - half, over = clubs.scrollHeight - clubs.clientHeight, said = 'past the line by ' + past.toFixed(1) + ', ' + over + 'px of clubs out of sight';
	if (Math.abs(box(feed).top - box(clubs).bottom - 8) > 1.5) return 'the feed does not start where the clubs end: ' + said;
	if (Math.abs(box(feed).bottom - box(feed.parentElement).bottom) > 1.5) return 'the feed has left its foot';
	if (${visitor === 'player2'}) return Math.abs(past) > 0.5 ? 'a long feed did not keep its half: ' + said : feed.scrollHeight <= feed.clientHeight ? 'the feed is not long enough to tell' : null;
	if (feed.scrollHeight > feed.clientHeight + 1) return 'the clubs took room the feed needs: ' + said;
	if (past < 1 && over > 1) return 'the clubs did not reach past the line: ' + said;
	const spare = box(feed.firstElementChild).top - box(feed).top;
	return over > 1 && spare > 12 ? 'clubs are out of sight with ' + spare + 'px to spare' : null;`;

export default {
	db: 'local',
	as: ['signed-out', 'player', 'player2'],
	path: '/',
	ready: '!!document.querySelector("#home-sports .mg-sport .si-top")',
	preload,
	steps: (seed, visitor) => [
		step('the table fills the screen', `
			$('#home-sports .mg-sport').click();
			for (let n = 0; n < 60 && !($('.home-clubs .mg-small') && $('.home-feed > *')); n++) await sleep(100);
			await sleep(700); return $('.home-clubs .mg-small') && $('.home-feed > *') ? null : 'no clubs or no feed';`),
		step('shared as they need', shared(visitor)),
		{ name: 'shared', shot: true },
		{ name: 'turned on its side', window: [900, 420], wait: 900 },
		step('turned: shared as they need', shared(visitor)),
		{ name: 'turned', shot: true },
		{ name: 'turned back', window: 'back', wait: 900 },
		step('turned back: shared as they need', shared(visitor))
	]
};
