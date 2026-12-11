// Paying online, rehearsed headless without the tunnel (Payments Stage 1, 10 Dec; README.md).
//
//   node tools/pay-tunnel/check.mjs [--engine chrome|webkit|both]
//
// The page is opened at a stand-in tunnel address (https://pay-check.trycloudflare.com), so it is
// on https and the site's local-database switch answers as in a real session; the browser's
// requests to that address are sent to the proxy (proxy.mjs), so the site, the local Supabase
// and the local payments function (npx supabase functions serve, with PAYMENTS_ALLOW_SANDBOX=1)
// answer them. PayFast's real test-system engine.js loads; only PayFast's payment page inside its
// frame is a stand-in with Pay and Close, answering as PayFast's does. As PayFast's shared test
// merchant gives no pop-up (its passphrase is not the one its docs give), the pop-up runs are
// handed a stand-in uuid; the runs for PayFast's own page use what the function really answered.
// The credits land as PayFast's notice lands them once the payments function's checks pass: the
// notice saved and decided in the local database (the checks themselves are tested by
// npm run test:edge; a real notice needs a test session through the tunnel).
//
// Needs: npx supabase start, node tools/page-check/seed.mjs, the functions served with the
// local settings. Screenshots: private-data/page-check/pay/. Stops everything it starts.

import { chromium, webkit } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, serveSite, readSeed, localEnv } from '../page-check/lib.mjs';
import { startProxy } from './proxy.mjs';

const ORIGIN = 'https://pay-check.trycloudflare.com';
const STORAGE_KEY = 'sb-pay-check-auth-token';   // supabase-js: sb-<the database host's first label>-auth-token
const FAKE_UUID = '0f0f0f0f-0000-4000-8000-00000000c0de';
const SHOTS = join(OUT, 'pay');
const CHROME = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
	.map((d) => join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((f) => existsSync(f));
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const engines = { chrome: [['chrome', chromium]], webkit: [['webkit', webkit]], both: [['chrome', chromium], ['webkit', webkit]] }[arg('engine', 'both')];

// PayFast's payment page, in the pop-up's frame: a stand-in that answers as PayFast's does
const STAND_IN = `<!doctype html><html><body style="margin:0;display:grid;place-items:center;height:100vh;font:16px system-ui;background:transparent">
<div style="background:#fff;color:#111;padding:24px;border-radius:12px;width:240px;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.4)">
<p style="margin:0 0 16px">PayFast (stand-in)</p><button id="pf-pay" style="font-size:16px;padding:8px 20px">Pay</button>
<button id="pf-close" style="font-size:16px;padding:8px 20px">Close</button></div>
<script>
const send = (v) => parent.postMessage({ requestFunction: 'payfast_close_payment_popup', requestData: v }, '*');
document.getElementById('pf-pay').onclick = () => send(true);
document.getElementById('pf-close').onclick = () => send(false);
</script></body></html>`;

const seed = readSeed();
const env = localEnv();
const psql = (sql) => execFileSync('docker', ['exec', '-i', 'supabase_db_theDiveClub', 'psql', '-U', 'postgres', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'],
	{ input: sql, encoding: 'utf8' }).trim();

// PayFast's notice for a request, as the payments function hands it to the database once its
// checks pass (a stand-in body; a PayFast payment id of its own each time)
let notices = 0;
function landByNotice(topUpId) {
	const pf = 'check-' + Date.now() + '-' + (++notices);
	const fields = JSON.stringify({ m_payment_id: topUpId, pf_payment_id: pf, payment_status: 'COMPLETE', amount_gross: '70.00', signature: 'stand-in' });
	const checks = '{"signature": true, "merchant": true, "source": true, "amount": true, "validate": true}';
	return psql(`set role service_role;
select public.tdc_payment_notice_decide(((public.tdc_payment_notice_save('payfast', 'check.mjs stand-in notice', '${fields}', '{}'))->>'event_id')::uuid, '${checks}')->>'outcome';`).split(/\r?\n/).pop();
}

async function session(who) {
	const res = await fetch(env.url + '/auth/v1/token?grant_type=password', {
		method: 'POST', headers: { apikey: env.publishable, 'Content-Type': 'application/json' },
		body: JSON.stringify({ email: who.email, password: who.password }),
	});
	const s = await res.json();
	if (!res.ok) throw new Error('sign-in failed for ' + who.email + ': ' + JSON.stringify(s));
	return s;
}
async function rpc(s, fn, args) {
	const res = await fetch(env.url + '/rest/v1/rpc/' + fn, {
		method: 'POST', headers: { apikey: env.publishable, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
		body: JSON.stringify(args),
	});
	const body = await res.json();
	if (!res.ok) throw new Error(fn + ' refused: ' + JSON.stringify(body));
	return body;
}

const problems = [];
const expect = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) problems.push(what); };

mkdirSync(SHOTS, { recursive: true });
const site = await serveSite();
const proxy = await startProxy({ site: site.url, port: 0 });
const browsers = [];
try {
	// The Dive Club's account on PayFast's test system, in Testing: Pay for its site owner only.
	// The details are PayFast's shared test merchant, published in its developer docs; not ours.
	const owner = await session(seed.venue_owner);
	const player = await session(seed.players[2]);
	const accounts = await rpc(owner, 'tdc_payment_accounts', { p_venue_id: seed.venue_id });
	const acct = accounts.accounts.find((a) => a.is_default);
	await rpc(owner, 'tdc_save_payment_account', { p_account_id: acct.id, p_venue_id: null, p_name: acct.name, p_mode: 'sandbox', p_merchant_id: '10000100', p_merchant_key: '46f0cd694581a', p_make_default: false });
	if (!acct.passphrase_saved) await rpc(owner, 'tdc_set_payment_passphrase', { p_account_id: acct.id, p_passphrase: 'jt7NOE43FZPn' });
	await rpc(owner, 'tdc_set_payment_state', { p_account_id: acct.id, p_state: 'testing' });

	for (const [name, type] of engines) {
		console.log('\n' + name);
		const browser = await type.launch(name === 'chrome' ? { executablePath: CHROME, headless: true } : { headless: true });
		browsers.push(browser);

		async function page(who, { popUp = false, payfastPage = null } = {}) {
			const context = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, hasTouch: true });
			await context.addInitScript(({ origin, key, value }) => {
				if (location.origin === origin) { try { localStorage.setItem(key, value); } catch (e) { /* none */ } }
			}, { origin: ORIGIN, key: STORAGE_KEY, value: JSON.stringify(who) });
			const starts = [];
			await context.route(ORIGIN + '/**', async (route) => {
				const u = new URL(route.request().url());
				const response = await route.fetch({ url: proxy.url + u.pathname + u.search });
				if (u.pathname === '/functions/v1/payments/start') {
					const body = await response.json();
					starts.push({ asked: JSON.parse(route.request().postData() || '{}'), body });
					if (popUp && response.status() === 200) body.uuid = FAKE_UUID;
					return route.fulfill({ response, json: body });
				}
				return route.fulfill({ response });
			});
			await context.route('https://sandbox.payfast.co.za/eng/process/payment/**', (route) => route.fulfill({ contentType: 'text/html', body: STAND_IN }));
			// PayFast's own page: straight back, paid (return_url) or cancelled (cancel_url), as PayFast sends the player
			await context.route('https://sandbox.payfast.co.za/eng/process', (route) => {
				// PayFast's page never arriving: a 204 keeps the browser on our page as it left it, which is
				// also the page a phone hands back whole on Back (headless WebKit keeps no page on Back)
				if (payfastPage === 'never') return route.fulfill({ status: 204 });
				const form = new URLSearchParams(route.request().postData() || '');
				// A page that goes on at once (a 302 here would be followed outside the stand-in address's routing)
				const to = JSON.stringify(form.get(payfastPage === 'cancel' ? 'cancel_url' : 'return_url'));
				return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script>location.replace(' + to + ')</script>' });
			});
			const p = await context.newPage();
			const errors = [];
			// Not ours: the live updates (no websockets through the stand-in address), the local push and
			// email functions (no keys on this laptop), PayFast's engine's own unload listener. And the
			// line pay.js logs, as it should, when PayFast gives no pop-up (the runs for PayFast's page)
			const NOT_OURS = /realtime|websocket|\[Push\] could not send|\[Email\] could not send|unload is not allowed|Failed to load resource|\[Pay\] PayFast gave no pop-up|\[Pay\] PayFast's own page did not open in 60 s/i;
			p.on('console', (m) => { if (m.type() === 'error' && !NOT_OURS.test(m.text())) errors.push(m.text()); });
			p.on('response', (r) => { if (r.status() >= 500 && !/notify-push|send-shop-emails/.test(r.url())) errors.push(r.status() + ' ' + r.url()); });
			p.on('pageerror', (e) => errors.push(String(e)));
			await p.goto(ORIGIN + '/shop/');
			await p.waitForFunction(() => typeof TDCCredits !== 'undefined' && typeof TDCPay !== 'undefined');
			return { context, p, errors, starts };
		}
		const shot = (p, file) => p.screenshot({ path: join(SHOTS, `${name}-${file}.png`) });
		async function checkout(p) {
			await p.evaluate((venueId) => TDCCredits.open({ venueId }), seed.venue_id);
			await p.waitForFunction(() => { const b = [...document.querySelectorAll('dialog.cc')].find((d) => d.open && !d.classList.contains('pay-card')); return b && !b.querySelector('.cc-range').disabled && b.querySelector('.cc-price').textContent; });
			await p.evaluate(() => { const d = [...document.querySelectorAll('dialog.cc')].find((x) => x.open); const a = d.querySelector('input[type=number]'); a.value = '70'; a.dispatchEvent(new Event('change')); });
			await p.click('dialog.cc[open] .btn-primary:has-text("Checkout")');
			await p.waitForTimeout(700);
		}
		const payCard = (p) => p.evaluate(() => {
			const d = document.querySelector('dialog.pay-card');
			if (!d) return null;
			const shown = (sel) => { const e = d.querySelector(sel); return e && !e.hidden ? e.textContent : null; };
			return { open: d.open, modal: d.matches(':modal'), locked: d.classList.contains('is-locked'), title: shown('h2'), state: shown('.cc-state'),
				said: shown('.pay-said'), closeShown: !d.querySelector('.btn-secondary').hidden, again:[...d.querySelectorAll('.btn-primary')].filter((b) => !b.hidden).map((b) => b.textContent), status: d.querySelector('.status').textContent };
		});
		const waitFor = async (p, test, ms = 15000) => { const end = Date.now() + ms; let c; while (Date.now() < end) { c = await payCard(p); if (c && test(c)) return c; await p.waitForTimeout(250); } return c; };

		// A. A player while the account is in Testing: Card or Instant EFT says Coming soon
		{
			const { context, p, errors } = await page(player);
			await checkout(p);
			const ways = await p.evaluate(() => [...document.querySelectorAll('dialog.cc[open] .cc-way')].map((b) => ({ text: b.textContent, on: b.classList.contains('is-on'), off: b.disabled })));
			expect(ways[0].off && /Coming soon/.test(ways[0].text) && ways[1].on, 'a player: Card or Instant EFT off (Coming soon), Pay at the club chosen');
			const said = await p.textContent('dialog.cc[open] .cc-pay-go');
			expect(said.replace(/\s/g, ' ') === 'Get my code · R 70', 'the button gets a code (' + JSON.stringify(said) + ')');
			await shot(p, 'a-player-checkout');
			expect(!errors.length, 'no errors: ' + errors.join(' | '));
			await context.close();
		}

		// B. The site owner: Pay, PayFast's pop-up over the locked card, Close, Try again, Pay, the credits land
		{
			const { context, p, errors, starts } = await page(owner, { popUp: true });
			await checkout(p);
			const ways = await p.evaluate(() => [...document.querySelectorAll('dialog.cc[open] .cc-way')].map((b) => ({ text: b.textContent, on: b.classList.contains('is-on') })));
			expect(ways[0].on && /Testing/.test(ways[0].text), 'the site owner: Card or Instant EFT chosen first, marked Testing');
			const said = await p.textContent('dialog.cc[open] .cc-pay-go');
			expect(said.replace(/\s/g, ' ') === 'Pay R 70', 'the button pays R70 (' + JSON.stringify(said) + ')');
			await shot(p, 'b-owner-checkout');
			await p.click('dialog.cc[open] .cc-pay-go');
			const frame = await p.waitForSelector('#payfast_compact_engine_iframe', { timeout: 20000 }).catch(() => null);
			expect(!!frame, 'PayFast\'s real engine opened its frame');
			await p.waitForTimeout(1200);
			let c = await payCard(p);
			expect(c && c.open && !c.modal && c.locked && c.state === 'With PayFast', 'under it, the payment card: open, not modal, locked, "With PayFast"');
			expect(await p.evaluate(() => { const e = document.elementFromPoint(210, 430); return e && e.id === 'payfast_compact_engine_iframe'; }), 'PayFast\'s frame is on top where a finger taps');
			await shot(p, 'b-owner-popup');
			const pf = p.frames().find((f) => f.url().includes('/eng/process/payment/'));
			await pf.click('#pf-close');
			c = await waitFor(p, (x) => x.state === 'Not paid');
			expect(c.modal && !c.locked && c.said === 'Nothing was taken.' && /^Try again · R70$/.test(c.again[0] || ''), 'closed at PayFast: the card modal again, "Not paid", Nothing was taken, Try again · R70');
			expect(!(await p.$('#payfast_div_container')), 'PayFast\'s frame is gone');
			await shot(p, 'b-owner-not-paid');
			const id = starts[0].body.top_up.id;
			await p.click('dialog.pay-card .btn-primary:has-text("Try again")');
			await p.waitForSelector('#payfast_compact_engine_iframe', { timeout: 20000 });
			expect(starts.length === 2 && starts[1].asked.top_up_id === id && starts[1].body.top_up.id === id, 'Try again starts the same request');
			await p.waitForTimeout(800);
			await p.frames().find((f) => f.url().includes('/eng/process/payment/')).click('#pf-pay');
			c = await waitFor(p, (x) => x.state && x.state.startsWith('Paid · waiting'));
			expect(c.modal && !c.locked, 'paid at PayFast: "Paid · waiting for PayFast to confirm", the card can close');
			await p.waitForTimeout(700);   // the dots drawn
			expect(await p.evaluate(() => document.querySelector('dialog.pay-card .pay-wait').dataset.dots === 'busy'), 'its dots play while it waits');
			await shot(p, 'b-owner-checking');
			expect(landByNotice(id) === 'landed', "PayFast's notice, its checks passed, is decided: landed");
			c = await waitFor(p, (x) => x.state === 'Paid · 70 credits added', 10000);
			expect(c.state === 'Paid · 70 credits added' && c.title === 'Credits added', 'the notice lands it: "Paid · 70 credits added"');
			await shot(p, 'b-owner-paid');
			expect(!errors.length, 'no errors: ' + errors.join(' | '));
			await context.close();
		}

		// C. PayFast's own page (no pop-up): cancelled there, back to Not paid; paid there, back to waiting, then landed
		for (const how of ['cancel', 'return']) {
			const { context, p, errors, starts } = await page(owner, { payfastPage: how });
			await checkout(p);
			await Promise.all([p.waitForURL(/topup=/, { timeout: 20000 }), p.click('dialog.cc[open] .cc-pay-go')]);
			expect(starts[0] && starts[0].body.uuid === null && starts[0].body.fields && starts[0].body.fields.signature, 'no pop-up from PayFast: the signed form went to PayFast\'s own page');
			await p.waitForFunction(() => typeof TDCPay !== 'undefined');
			const c = await waitFor(p, (x) => x.state != null);
			const back = new URL(p.url());
			expect(!back.searchParams.has('topup'), 'back on the page, ?topup= taken off the address');
			if (how === 'cancel') {
				expect(c.state === 'Not paid' && /^Try again/.test(c.again[0] || ''), 'cancelled at PayFast: the card opens on Not paid, with Try again');
				await shot(p, 'c-page-cancelled');
			} else {
				expect(c.state && c.state.startsWith('Paid · waiting'), 'paid at PayFast: the card opens waiting for PayFast to confirm');
				expect(landByNotice(starts[0].body.top_up.id) === 'landed', "PayFast's notice is decided: landed");
				const d = await waitFor(p, (x) => x.state === 'Paid · 70 credits added', 10000);
				expect(d.state === 'Paid · 70 credits added', 'then lands');
				await shot(p, 'c-page-paid');
			}
			expect(!errors.length, 'no errors: ' + errors.join(' | '));
			await context.close();
		}

		// D. PayFast's own page fails (PM4, 11 Dec): Back hands the page back whole, or it never leaves;
		// either way the card ends on Not paid, unlocked, with Close
		{
			const { context, p, errors, starts } = await page(owner, { payfastPage: 'never' });
			await checkout(p);
			await p.click('dialog.cc[open] .cc-pay-go');
			let c = await waitFor(p, (x) => x.locked && x.state == null && starts.length === 1);
			await p.waitForTimeout(1500);
			c = await payCard(p);
			expect(c.locked && !c.closeShown, 'leaving for PayFast\'s own page: the card locked, the dots, no Close');
			await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
			c = await waitFor(p, (x) => x.state === 'Not paid', 10000);
			expect(c.state === 'Not paid' && !c.locked && c.closeShown && c.said === 'Nothing was taken.' && /^Try again · R70$/.test(c.again[0] || '') && !c.status,
				'Back to the page kept whole: "Not paid", Nothing was taken, Try again · R70, Close (' + JSON.stringify(c) + ')');
			await shot(p, 'd-back-not-paid');
			const id = starts[0].body.top_up.id;
			await p.click('dialog.pay-card .btn-primary:has-text("Try again")');
			await waitFor(p, (x) => x.locked && starts.length === 2);
			expect(starts[1] && starts[1].asked.top_up_id === id && starts[1].body.top_up.id === id, 'Try again starts the same request');
			c = await waitFor(p, (x) => x.state === 'Not paid', 70000);
			expect(c.state === 'Not paid' && !c.locked && c.closeShown && !c.status, 'PayFast\'s page never arrives: after 60 s the card ends on "Not paid", with Close');
			expect(!errors.length, 'no errors: ' + errors.join(' | '));
			await context.close();
		}
		await browser.close();
	}
} catch (err) {
	problems.push('stopped: ' + (err && err.stack || err));
	console.error(err);
} finally {
	for (const b of browsers) await b.close().catch(() => {});
	await proxy.close();
	await site.close();
}
console.log(problems.length ? `\nFAILED: ${problems.length} problem(s).` : '\nPASSED. Screenshots: ' + SHOTS);
process.exit(problems.length ? 1 : 0);
