// The tournament page when a read fails, or its sign-in goes, while it is open
// (8 Dec; docs/systems/competition.md, "Live"). As the director, on the seed's
// empty tournament (it writes its name, on the local copy, and puts it back).
// The network is failed from inside the page: the site's one fetch is wrapped,
// so the read of the tournament (tdc_competition_view) is refused as a
// browser with no network refuses it, and every other call goes through.
//
//   - a background read that fails once: nothing on the page, the console told;
//   - failing again 5 s later: the line of its own, with the reason;
//   - the next read that works takes that line away, and never another error
//     written on the same line since;
//   - a change that is kept, then a read that fails: "the change was made, but…"
//     on the card, as before;
//   - a change the database refuses (sent as if signed out), then a read that
//     fails: the refusal on the card, and nothing anywhere says the change was
//     made;
//   - the session taken out of the browser's storage: the signed-out line once,
//     no card by itself, no read for the next 33 s (the half-minute read has
//     stopped); Log In, the card, the director signed in again, and the page
//     is back.
//
// Slow on purpose: about a minute a run (the waits are the page's own).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const line = () => $('#mg-status').textContent;
const back = () => document.dispatchEvent(new Event('visibilitychange'));   // the tab shown again: the page reads (after 1.5 s)
const MISS = /^TDC \\(Error\\): the page could not be brought up to date \\(.*Failed to fetch.*\\)\\. It shows what it last read; trying again\\.$/;
const openCard = () => $('dialog.mg-card[open]');
const closeCard = async () => { const c = openCard(); if (c) { c.querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !openCard()); await sleep(400); } };
`;
// A step's failure is said in capitals: it often quotes the page's line, and in
// the page's own words it would match `allow` below and be listed as an
// expected error, not a failure (found 8 Dec)
const step = (name, body, more) => Object.assign({ name, eval: '(async () => {' + H + body + '})().then((r) => (typeof r === "string" ? r.toUpperCase() : r))' }, more || {});

// The site's fetch wrapped (supabaseClient.js, TDCNet, calls the page's fetch
// each time), and what the console was told kept for the steps to read
const wrap = step('the page’s network and console, wrapped', `
	await quiet();
	const real = window.fetch.bind(window);
	window.pc = { fail: false, anon: false, views: 0, errors: [] };
	window.fetch = (input, init) => {
		const url = typeof input === 'string' ? input : input.url;
		if (/\\/rpc\\/tdc_competition_view/.test(url)) {
			window.pc.views += 1;
			if (window.pc.fail) return Promise.reject(new TypeError('Failed to fetch'));
		} else if (window.pc.anon && /\\/rest\\/v1\\/rpc\\//.test(url)) {
			const h = new Headers((init && init.headers) || {});
			h.set('Authorization', 'Bearer ' + SUPABASE_PUBLISHABLE_KEY);   // as a browser with no session sends it
			return real(input, Object.assign({}, init, { headers: h }));
		}
		return real(input, init);
	};
	const said = console.error.bind(console);
	console.error = (...a) => { window.pc.errors.push(a.map((x) => (x && x.message) || String(x)).join(' ')); said(...a); };
	return line() ? 'the page already says: ' + line() : null;`);

const background = [
	step('a background read fails once: nothing on the page, the console told', `
		window.pc.fail = true;
		const before = window.pc.views;
		back();
		if (!(await until(() => window.pc.views > before, 4000))) return 'the page did not read';
		await sleep(600);
		if (line()) return 'the page says, after one miss: ' + line();
		const told = window.pc.errors.filter((t) => /could not be brought up to date .*Failed to fetch.*Trying once more in 5 s/.test(t));
		return told.length === 1 ? null : 'the console was told ' + told.length + ' times: ' + JSON.stringify(window.pc.errors);`),
	step('it fails again 5 s later: the line, with the reason', `
		const before = window.pc.views, t = Date.now();
		if (!(await until(() => window.pc.views > before, 8000))) return 'no second try in 8 s';
		const took = Date.now() - t;
		if (!(await until(() => MISS.test(line()), 2000))) return 'the page says: ' + (line() || 'nothing');
		if (!$('#mg-status').classList.contains('error')) return 'the line is not an error’s';
		if (/the change was made/.test(line())) return 'it says a change was made';
		return took > 3000 ? null : 'the second try came after ' + took + ' ms, not about 5 s';`, { shot: true }),
	step('the next read that works takes the line away', `
		window.pc.fail = false;
		back();
		return (await until(() => !line(), 5000)) ? null : 'still says: ' + line();`),
	step('another error written on the line since is left alone', `
		window.pc.fail = true;
		back();
		if (!(await until(() => MISS.test(line()), 12000))) return 'no miss line: ' + (line() || 'nothing');
		TDC.error('Page check', 'another error, written by the check.', null, $('#mg-status'));
		window.pc.fail = false;
		const before = window.pc.views;
		back();
		if (!(await until(() => window.pc.views > before, 4000))) return 'the page did not read';
		await quiet();
		await sleep(500);
		const says = line();
		TDC.status($('#mg-status'), '');
		return says === 'TDC (Error): another error, written by the check.' ? null : 'the line says: ' + (says || 'nothing');`)
];

// The name's card: a change kept, a change refused
const name = (to) => `
	$('.mg-sport.is-banner .mg-event').click();
	const card = await until(openCard);
	if (!card) return 'the name’s card did not open';
	await sleep(500);
	const input = card.querySelector('#mg-name');
	const was = input.value;
	input.value = ${to};
	card.querySelector('.mg-card-save').click();`;
const writes = [
	step('a change that is kept, then a read that fails: "the change was made, but…" on the card', `
		window.pc.fail = true;
		${name("was + ' (kept)'")}
		const says = () => card.querySelector('.status').textContent;
		if (!(await until(() => /^TDC \\(Error\\): the change was made, but the tournament could not be read again, so the page may be out of date\\. Reload it\\.$/.test(says()), 8000))) return 'the card says: ' + (says() || 'nothing');
		const kept = await supabaseClient.from('tbl_tournaments').select('name').eq('id', new URLSearchParams(location.search).get('c')).maybeSingle();
		if (kept.error) return 'the name could not be read back: ' + kept.error.message;
		if (kept.data.name !== was + ' (kept)') return 'the database holds "' + kept.data.name + '"';
		if (line()) return 'the page’s own line says: ' + line();
		sessionStorage.setItem('pc.name', was);
		return null;`, { shot: true }),
	step('the card shut, the page reads again and shows the new name', `
		window.pc.fail = false;
		await closeCard();
		back();   // the line said to reload: the tab shown again reads too
		const want = sessionStorage.getItem('pc.name') + ' (kept)';
		return (await until(() => $('.mg-sport.is-banner .mg-event').textContent.includes(want), 6000)) ? null : 'the banner says ' + $('.mg-sport.is-banner .mg-event').textContent;`),
	step('a change that is refused, then a read that fails: nothing says the change was made', `
		window.pc.fail = true;
		window.pc.anon = true;
		window.pc.errors.length = 0;
		${name("was + ' (refused)'")}
		const says = () => card.querySelector('.status').textContent;
		if (!(await until(() => card.querySelector('.status').classList.contains('error') && says(), 8000))) return 'no refusal on the card';
		window.pc.anon = false;
		const refusal = says();
		await sleep(1200);
		if (/the change was made/.test(says() + ' ' + line())) return 'it says the change was made: ' + says() + ' / ' + line();
		if (says() !== refusal) return 'the refusal was written over: ' + says();
		const held = await supabaseClient.from('tbl_tournaments').select('name').eq('id', new URLSearchParams(location.search).get('c')).maybeSingle();
		if (held.error) return 'the name could not be read back: ' + held.error.message;
		if (held.data.name !== was) return 'the refused name was kept: "' + held.data.name + '"';
		if (line()) return 'the page’s line says, after one miss: ' + line();
		// The card shut: the second try, which fails too, is said as a background miss
		await closeCard();
		if (!(await until(() => MISS.test(line()), 9000))) return 'after the second miss the page says: ' + (line() || 'nothing');
		if (window.pc.errors.some((t) => /the change was made/.test(t))) return 'the console was told the change was made';
		sessionStorage.setItem('pc.refusal', refusal);
		return null;`, { shot: true }),
	step('the name put back, the line gone', `
		window.pc.fail = false;
		back();
		if (!(await until(() => !line(), 5000))) return 'still says: ' + line();
		${name("sessionStorage.getItem('pc.name')")}
		if (!(await until(() => !openCard(), 8000))) return 'the card stayed up: ' + card.querySelector('.status').textContent;
		await quiet();
		return $('.mg-sport.is-banner .mg-event').textContent.includes(sessionStorage.getItem('pc.name')) && !/\\((kept|refused)\\)/.test($('.mg-sport.is-banner .mg-event').textContent) ? null : 'the banner says ' + $('.mg-sport.is-banner .mg-event').textContent;`)
];

const signedOut = (seed) => [
	step('the session taken out of the browser: the signed-out line, and no card by itself', `
		window.pc.errors.length = 0;
		const keys = Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k));
		if (!keys.length) return 'no session in this browser’s storage';
		for (const k of keys) localStorage.removeItem(k);
		back();
		const pill = await until(() => $('#tdc-signed-out[data-shown]'), 5000);
		if (!pill) return 'no signed-out line';
		if (pill.querySelector('.mg-msg-q').textContent !== 'You’re not signed in') return 'it says: ' + pill.querySelector('.mg-msg-q').textContent;
		if (pill.querySelector('.mg-msg-hint').textContent !== 'This page has stopped updating. Log in to carry on.') return 'under it: ' + pill.querySelector('.mg-msg-hint').textContent;
		if (!pill.querySelector('.mg-msg-row .btn') || pill.querySelector('.mg-msg-row .btn').textContent !== 'Log In') return 'no Log In button';
		if ($('dialog[open]')) return 'a card opened by itself';
		if (line()) return 'the page’s line says: ' + line();
		const told = window.pc.errors.filter((t) => /the sign-in this page was opened with is gone/.test(t));
		return told.length === 1 ? null : 'the console was told ' + told.length + ' times: ' + JSON.stringify(window.pc.errors);`, { shot: true }),
	step('the page shown again twice, and 33 s: no read, one line, no card', `
		const before = window.pc.views;
		back();
		await sleep(2000);
		back();
		await sleep(33000);
		if (window.pc.views !== before) return (window.pc.views - before) + ' reads after the sign-in went';
		if ($$('#tdc-signed-out').length !== 1) return $$('#tdc-signed-out').length + ' signed-out lines';
		if ($('dialog[open]')) return 'a card opened by itself';
		if (line()) return 'the page’s line says: ' + line();
		const told = window.pc.errors.filter((t) => /the sign-in this page was opened with is gone/.test(t));
		return told.length === 1 ? null : 'the console was told ' + told.length + ' times';`),
	step('Log In opens the sign-in card', `
		$('#tdc-signed-out .mg-msg-row .btn').click();
		return (await until(() => $('dialog[open] #si-email'), 5000)) ? null : 'the sign-in card did not open';`, { shot: true }),
	step('signed in on the card: the page opens again', `
		$('#si-email').value = ${JSON.stringify(seed.director.email)};
		$('#si-password').value = ${JSON.stringify(seed.director.password)};
		$('#si-form').requestSubmit();
		await sleep(8000);
		return 'the page did not open again: ' + $('#si-status').textContent;`, { leaves: true }),
	{ name: 'the tournament drawn again', expect: '.mg-sport.is-banner .mg-qr svg' },
	step('signed in, no line, and it runs the tournament', `
		await quiet();
		const { data, error } = await supabaseClient.auth.getSession();
		if (error || !data.session) return 'nobody is signed in';
		if ($('#tdc-signed-out')) return 'the signed-out line is still there';
		if (line()) return 'the page says: ' + line();
		$('.mg-sport.is-banner .mg-event').click();
		const card = await until(openCard);
		if (!card) return 'the name’s card does not open: the director’s controls are not back';
		await closeCard();
		return null;`, { shot: true })
];

export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director'],
	allow: [
		'the page could not be brought up to date',
		'the change was made, but the tournament could not be read again',
		'another error, written by the check',
		'the sign-in this page was opened with is gone',
		// The refusal: the change sent as a browser with no session sends it
		'permission denied for function tdc_update_tournament', 'status of 401 \\(Unauthorized\\).*rpc/tdc_update_tournament',
		// With the session gone the site's bar goes on asking and is refused
		// (nav.js and the queues read the session once, as every page's script
		// does; not this page's to mend, 8 Dec)
		'status of 401 \\(Unauthorized\\).*rpc/tdc_(unseen_notification_count|shop_emails_waiting|pushes_waiting)',
		'\\[Nav\\] could not count notifications'
	],
	ready: "!!document.querySelector('.mg-sport.is-banner .mg-qr svg')",
	steps: (seed) => [wrap, ...background, ...writes, ...signedOut(seed)]
};
