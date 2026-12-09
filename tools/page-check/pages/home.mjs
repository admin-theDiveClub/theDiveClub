// The home page (docs/design/new-ui.md §6, P8: "Home and the shell"), on the
// local copy:
//   signed-out  Get the app as a message pill on the cloth (Install, Not
//               now); Not now hides it; no glass card left.
//   player      the same pill, or their live match in its place as My
//               Matches' row; under the first screen, the person screen's
//               head (picture, rating, name) over their star.
// Nothing scrolls sideways. It changes nothing in the database.
// Both also read where a sign-in may send somebody afterwards (TDC.safeNext,
// ?next=; audit B3, 8 Dec): a page of this site, never another site, however
// the address is dressed (a backslash, a tab, two slashes).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const shown = (el) => !!el && !el.hidden && el.getBoundingClientRect().width > 0;
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	as: ['signed-out', 'player'],
	path: () => '/',
	ready: '!!document.querySelector("#hero-stage .sport-icon") && !!document.getElementById("hero-stage").heroBed',   // the pool table drawn and its cloth told to the page (pool-table.js)
	steps: (seed, visitor) => [
		{ name: 'the first screen', wait: 1500, shot: true },
		step('Get the app is a message pill, or your match is in its place', `
			if ($('.home-install-link, .home-install-icon')) return 'the old glass card is still on the page';
			const pill = $('#home-install'), live = $('#home-live');
			if (shown(live)) return live.querySelector('.mg-match-row') ? null : 'your live match is not a row';
			if (!shown(pill)) return 'neither Get the app nor a live match shows';
			if (!pill.classList.contains('mg-msg') || !pill.hasAttribute('data-shown')) return 'Get the app is not a message pill';
			const buttons = [...pill.querySelectorAll('.mg-msg-row .btn')].map((b) => b.textContent);
			// (How on an iPhone, which has no one-tap install: nav.js words the pill for the device; seen in WebKit, 8 Dec)
			if (!['Install|Not now', 'How|Not now'].includes(buttons.join('|'))) return 'its buttons are ' + buttons.join(', ');
			const b = pill.getBoundingClientRect();
			return b.left >= 0 && b.right <= innerWidth ? null : 'the pill runs off the screen';`),
		step('nothing scrolls sideways', `
			const w = document.documentElement;
			return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
		step('after a sign-in: a page of this site only', `
			const was = location.pathname + location.search + location.hash;
			const to = (next) => { history.replaceState(null, '', '/?next=' + encodeURIComponent(next)); return TDC.safeNext('/'); };
			const kept = [['/match/?id=1&frame=2#card', '/match/?id=1&frame=2#card'], ['/competition/?c=abc&k=league', '/competition/?c=abc&k=league'], ['/', '/']];
			const sent = ['https://evil.example/', '//evil.example', '/\\\\evil.example', '/\\\\/evil.example', '\\\\\\\\evil.example', '/\\t/evil.example', '/\\n/evil.example', 'javascript:alert(1)', 'match/?id=1'];
			const wrong = [];
			for (const [next, want] of kept) { const got = to(next); if (got !== want) wrong.push(JSON.stringify(next) + ' gave ' + got); }
			for (const next of sent) { const got = to(next); if (got !== '/') wrong.push(JSON.stringify(next) + ' gave ' + got); }
			history.replaceState(null, '', '/?next=');
			if (TDC.safeNext('/matches/') !== '/matches/') wrong.push('no next did not give the fallback');
			history.replaceState(null, '', was);
			return wrong.length ? wrong.join('; ') : null;`),
		step('Not now hides it', `
			const pill = $('#home-install');
			if (!shown(pill)) return null;
			[...pill.querySelectorAll('.btn')].find((b) => b.textContent === 'Not now').click(); await sleep(300);
			return shown(pill) ? 'the pill is still there' : null;`),
		...(visitor === 'player' ? [step('you over your star, under the first screen', `
			if (!(await until(() => $('#hc-star svg.star-svg, #hc-star svg')))) return 'no star drawn';
			const head = $('#hc-star .mg-player');
			if (!head) return 'the head of the person screen is not over the star';
			if (!head.querySelector('.mg-player-pic .mg-face')) return 'no picture or initials';
			if (!/^\\d+\\.\\d\\d$/.test((head.querySelector('.mg-player-badge') || {}).textContent || '')) return 'no rating on the picture';
			return head.querySelector('.mg-player-name').textContent.trim() ? null : 'no name';`, { shot: { of: '#hc-star-card' } })] : [])
	]
};
