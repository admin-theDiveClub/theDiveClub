// A league season on the TV page (/competition/tv/?c=<season id>; docs/design/
// new-ui.md §6, P8: one follow page for both, the night strip on its side;
// docs/systems/competition.md, "The TV page"). Run it at a TV's shape:
//
//   node tools/page-check/check.mjs competition-tv-league --widths 1778
//
// On the seed's team league with a night's card (card_season_id) as its
// director and a player, and the singles league with nights (nights_season_id) by
// --as player2: the league's name across the side, the tiles, the season's
// nights as squares with one chosen and its words under them, "Scan for
// your matches" with the my-match address in the QR's place and the steps;
// on the cloth the chosen night's matches (or what the page says when the
// night has none), nothing cut and nothing scrolling sideways; no control
// for the director (seen as a player); the players' lists and the standings
// not shown. Signed out: the side, and "Sign in to see who plays whom" where
// the season has matches. Then the league's own page: its QR card carries
// the TV page's link. It changes nothing in the database.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const shown = (el) => !!el && !!el.offsetParent;
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => {' + H + body + '})()' }, extra || {});
const season = (seed, visitor) => (visitor === 'player2' ? seed.nights_season_id : seed.card_season_id);

export default {
	path: (seed, visitor) => '/competition/tv/?c=' + season(seed, visitor),
	db: 'local',
	as: ['director', 'player', 'player2', 'signed-out'],
	ready: "!!document.querySelector('.tv-event-name') && document.documentElement.dataset.tvState === 'league'",
	steps: (seed, visitor) => [
		{ name: 'the league night', wait: 1500, shot: true },
		step('nothing scrolls', `
			const d = document.documentElement;
			return d.scrollHeight <= innerHeight + 1 && d.scrollWidth <= innerWidth + 1 ? null : 'the page is ' + d.scrollWidth + ' × ' + d.scrollHeight + ' in a screen of ' + innerWidth + ' × ' + innerHeight;`),
		step('the side: the name, the tiles, the nights, what to do', `
			const name = $('.tv-event-name');
			if (!name || !name.textContent.trim()) return 'no name in the side';
			if (!$('.tv-event-pic .badge')) return 'no status badge';
			if ($$('#mg-rules .mg-rule').filter(shown).length < 3) return $$('#mg-rules .mg-rule').filter(shown).length + ' tiles shown';
			if (!shown($('#mg-nights .mg-nights-row'))) return 'the night strip is not shown';
			if (!$$('#mg-nights .mg-night').length) return 'no nights on the strip';
			if ($$('#mg-nights .mg-night.is-chosen').length !== 1) return $$('#mg-nights .mg-night.is-chosen').length + ' nights chosen';
			if (!$('#mg-nights .mg-nights-line').textContent.trim()) return 'the chosen night is not said';
			if ($('.tv-how-head').textContent !== 'Scan for your matches') return 'the side says ' + $('.tv-how-head').textContent;
			if ($$('.tv-steps li').length !== 6) return $$('.tv-steps li').length + ' steps';
			if (!(await until(() => $('.tv-qr svg')))) return 'the QR was never drawn';
			const q = $('.tv-qr').getBoundingClientRect();
			if (q.width < 120 || Math.abs(q.width - q.height) > 1) return 'the QR is ' + Math.round(q.width) + ' × ' + Math.round(q.height);
			const side = $('.tv-side').getBoundingClientRect(), how = $('.tv-how').getBoundingClientRect();
			return how.bottom <= side.bottom + 1 && how.bottom <= innerHeight ? null : 'what to do runs off the side: ' + Math.round(how.bottom) + ' past ' + Math.round(side.bottom);`),
		step('the cloth: the night’s matches, fitted; no lists, no standings', `
			if (shown($('#mg-entities'))) return 'the players are shown';
			if (!shown($('#mg-matches'))) return 'the matches’ box is not shown';
			const list = $('#mg-matches .mg-night-rounds'), none = $('#mg-matches .mg-matches-none');
			if (!list && !none) return 'neither a night nor a line saying why not';
			${visitor === 'signed-out' ? `return null;` : `
			if (!list) return null;
			const cloth = $('#tv-cloth').getBoundingClientRect();
			const cut = $$('#mg-matches .mg-side-name').filter((n) => n.scrollWidth > n.clientWidth + 1);
			if (cut.length && !$('#mg-matches').classList.contains('is-scrolling')) return cut.length + ' names cut: ' + cut[0].textContent;
			const off = $$('#mg-matches .mg-match').filter((m) => { const b = m.getBoundingClientRect(); return b.right > cloth.right + 1 || b.left < cloth.left - 1 || (!$('#mg-matches').classList.contains('is-scrolling') && b.bottom > cloth.bottom + 1); });
			return off.length ? off.length + ' matches off the cloth' : null;`}`),
		step('no control for whoever runs it', `
			const ctl = $$('.mg-add, .mg-enter-box button, #mg-seen-as:not([hidden])').filter(shown);
			return ctl.length ? ctl.length + ' controls shown: ' + ctl[0].className : null;`),
		step('another night by a tap on its square', `
			const nights = $$('#mg-nights .mg-night');
			if (nights.length < 2) return null;
			const other = nights.find((n) => !n.classList.contains('is-chosen'));
			const was = $('#mg-nights .mg-nights-line').textContent;
			other.click(); await sleep(600);
			if (!other.isConnected && !$('#mg-nights .mg-night.is-chosen')) return 'no night chosen after the tap';
			if ($('dialog[open]')) return 'a card opened on the TV';
			return $('#mg-nights .mg-nights-line').textContent !== was ? null : 'the chosen night did not change';`, { shot: true }),
		{ name: 'the old league follow address', goto: '/leagues/follow/?s=' + season(seed, visitor) },
		step('…forwards to the TV page with the id', `return (await until(() => location.pathname === '/competition/tv/' && new URLSearchParams(location.search).get('c') === '${season(seed, visitor)}' && document.documentElement.dataset.tvState === 'league')) ? null : 'at ' + location.pathname + location.search;`),
		{ name: 'the league’s own page', goto: '/competition/?c=' + season(seed, visitor) },
		{ name: 'the league’s page drawn', expect: '.mg-sport.is-banner .mg-qr svg' },
		step('its QR card carries the TV page’s link', `
			$('.mg-sport.is-banner .mg-qr').click();
			const card = await until(() => $('dialog.mg-card[open]'), 4000);
			if (!card) return 'the QR card did not open';
			const a = card.querySelector('a.mg-card-qr-tv');
			if (!a) return 'no Open the TV page on a league’s QR card';
			return a.getAttribute('href') === '/competition/tv/?c=${season(seed, visitor)}' ? null : 'it opens ' + a.getAttribute('href');`)
	]
};
