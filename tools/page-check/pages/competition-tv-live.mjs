// The TV page when a read fails, or its sign-in goes, with nobody at it (8 Dec;
// docs/systems/competition.md, "The TV page"; UV: "the error is showing up and
// causing the entire page's formatting to change. It should be a
// pop-up-style card that goes away after 3 seconds"). Run it at a TV's shape:
//
//   node tools/page-check/check.mjs competition-tv-live --widths 1778
//
// As the director, on the seed's public tournament; nothing is written. The
// read of the tournament is failed from inside the page, as
// competition-live.mjs fails it.
//
//   - an error on the page's line: a card over the foot of the screen, the
//     side and the table exactly where they were, and no card opened;
//   - gone by itself 3 s later, the layout still as it was (the line's own
//     classes are rewritten by every message, which is what moved the page);
//   - the session taken out of the browser: the signed-out line over the
//     foot of the screen, staying, the layout as it was, no sign-in card.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const line = () => $('#mg-status').textContent;
const back = () => document.dispatchEvent(new Event('visibilitychange'));
const boxes = () => ['.tv-side', '.tv-main', '#tv-event', '#tv-how', '#tv-cloth'].map((s) => { const b = $(s).getBoundingClientRect(); return s + ' ' + [b.left, b.top, b.width, b.height].map(Math.round).join(','); }).join(' | ');
const moved = () => (boxes() === window.pc.boxes ? '' : 'the page moved: ' + window.pc.boxes + '  ->  ' + boxes());
const inScreen = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1; };
`;
// A step's failure is said in capitals: it often quotes the page's line, and in
// the page's own words it would match `allow` below and be listed as an
// expected error, not a failure (found 8 Dec)
const step = (name, body, more) => Object.assign({ name, eval: '(async () => {' + H + body + '})().then((r) => (typeof r === "string" ? r.toUpperCase() : r))' }, more || {});

export default {
	path: (seed) => '/competition/tv/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director'],
	allow: [
		'the page could not be brought up to date',
		'the sign-in this page was opened with is gone',
		// With the session gone the site's bar goes on asking and is refused
		// (not this page's to mend; competition-live.mjs)
		'status of 401 \\(Unauthorized\\).*rpc/tdc_(unseen_notification_count|shop_emails_waiting|pushes_waiting)',
		'\\[Nav\\] could not count notifications'
	],
	ready: "!!document.querySelector('.tv-event-name') && !!document.querySelector('#mg-entities .mg-entity-list')",
	steps: () => [
		step('the page’s network wrapped, the layout measured', `
			await quiet();
			await sleep(1500);   // the name and the players fitted
			const real = window.fetch.bind(window);
			window.pc = { fail: false, views: 0, boxes: boxes() };
			window.fetch = (input, init) => {
				const url = typeof input === 'string' ? input : input.url;
				if (/\\/rpc\\/tdc_competition_view/.test(url)) { window.pc.views += 1; if (window.pc.fail) return Promise.reject(new TypeError('Failed to fetch')); }
				return real(input, init);
			};
			return line() ? 'the page already says: ' + line() : null;`),
		step('a read fails twice: a card over the foot of the screen, nothing moved', `
			window.pc.fail = true;
			back();
			if (!(await until(() => /the page could not be brought up to date/.test(line()), 12000))) return 'no line: ' + (line() || 'nothing');
			window.pc.at = Date.now();
			const el = $('#mg-status'), cs = getComputedStyle(el);
			if (moved()) return moved();
			if (cs.position !== 'absolute' && cs.position !== 'fixed') return 'the line is in the page’s flow (position ' + cs.position + ')';
			if (!inScreen(el)) return 'the card is not whole on the screen';
			if (el.scrollWidth > el.clientWidth + 1) return 'the card’s words are cut';
			const bg = cs.backgroundColor;
			if (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') return 'the card has no ground: what is under it shows through';
			return $('dialog[open]') ? 'a card opened by itself' : null;`, { shot: true }),
		step('gone by itself 3 s later, nothing moved', `
			if (!(await until(() => !line(), 5000))) return 'still says: ' + line();
			const took = Date.now() - window.pc.at;
			if (took < 2400 || took > 4200) return 'it went after ' + took + ' ms, not about 3 s';
			if (getComputedStyle($('#mg-status')).display !== 'none') return 'the empty card still shows';
			return moved() || null;`, { shot: true }),
		step('the session taken out of the browser: the line over the foot, staying, no card', `
			window.pc.fail = false;
			const keys = Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k));
			if (!keys.length) return 'no session in this browser’s storage';
			for (const k of keys) localStorage.removeItem(k);
			back();
			const pill = await until(() => $('#tdc-signed-out[data-shown]'), 6000);
			if (!pill) return 'no signed-out line';
			await sleep(4000);
			if (!$('#tdc-signed-out[data-shown]')) return 'the signed-out line went away';
			if (getComputedStyle(pill).position !== 'fixed') return 'the line is in the page’s flow (position ' + getComputedStyle(pill).position + ')';
			if (!inScreen(pill)) return 'the line is not whole on the screen';
			const b = pill.getBoundingClientRect(), top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
			if (!pill.contains(top)) return 'the line is under something: ' + (top && (top.id || top.className));
			const btn = pill.querySelector('.mg-msg-row .btn'), bb = btn.getBoundingClientRect();
			if (!btn.contains(document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2))) return 'Log In cannot be pressed';
			if (moved()) return moved();
			return $('dialog[open]') ? 'a card opened by itself' : null;`, { shot: true }),
		step('no read after it', `
			const before = window.pc.views;
			back();
			await sleep(4000);
			return window.pc.views === before ? null : (window.pc.views - before) + ' reads after the sign-in went';`)
	]
};
