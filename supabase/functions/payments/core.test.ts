// The payments core, tested in Node with stand-ins for the database and PayFast:
// npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, backTo, notice, check, history, sourceAddress, type StartDeps, type NoticeDeps, type CheckDeps, type HistoryDeps } from './core.ts';
import { NOTICE, NOTICE_BASE, NOTICE_PASSPHRASE } from './providers/payfast.fixtures.ts';

const TOP_UP = '11111111-2222-4333-8444-555555555555';
const VENUE = '66666666-7777-4888-8999-000000000000';
const ACCOUNT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function deps(over: Partial<StartDeps> & { db?: Record<string, unknown>; account?: Record<string, unknown>; onsite?: [number, string] | Error } = {}) {
	const calls: { who: string; fn: string; args: unknown }[] = [];
	const logged: string[] = [];
	const posted: { url: string; body: string }[] = [];
	const topUp = { id: TOP_UP, credits: 70, pay_cents: 7000, state: 'waiting', code: 'K4Q7', online: true,
		payment: { account_id: ACCOUNT, mode: 'sandbox', venue_name: 'The Dive Club', first_name: 'Ann', last_name: null } };
	const account = { id: ACCOUNT, provider: 'payfast', mode: 'sandbox', state: 'testing', merchant_id: '10000100',
		merchant_key: '46f0cd694581a', passphrase: 'stand-in', ...(over.account || {}) };
	const d: StartDeps = {
		asUser: { rpc: async (fn, args) => { calls.push({ who: 'user', fn, args }); return (over.db as never) ?? { data: topUp, error: null }; } },
		admin: { rpc: async (fn, args) => { calls.push({ who: 'admin', fn, args }); return { data: account, error: null }; } },
		fetch: (async (url: string, init: RequestInit) => {
			posted.push({ url, body: String(init.body) });
			if (over.onsite instanceof Error) throw over.onsite;
			const [status, text] = over.onsite ?? [200, '{"uuid":"2b6a6b9e-6d0d-4f0b-a1d5-3c4b5a697887"}'];
			return new Response(text, { status });
		}) as unknown as typeof fetch,
		allowSandbox: true,
		notifyUrl: 'https://db.example.org/functions/v1/payments/notice',
		log: (m) => { logged.push(m); },
		...over,
	};
	return { d, calls, logged, posted };
}
const caller = { origin: 'https://thediveclub.org', email: 'ann@example.org' };

test('start: the database makes the request as the player, the service key reads the account, Onsite gives the uuid', async () => {
	const { d, calls, posted } = deps();
	const r = await start(d, { venue_id: VENUE, credits: 70, back: '/shop/?x=1' }, caller);
	assert.equal(r.status, 200);
	assert.deepEqual(calls.map((c) => c.who + ':' + c.fn), ['user:tdc_start_online_top_up', 'admin:tdc_payments_account_secret']);
	assert.deepEqual(calls[0].args, { p_venue_id: VENUE, p_credits: 70 });
	assert.deepEqual(calls[1].args, { p_account_id: ACCOUNT });
	assert.equal(r.body.uuid, '2b6a6b9e-6d0d-4f0b-a1d5-3c4b5a697887');
	assert.equal(posted[0].url, 'https://sandbox.payfast.co.za/onsite/process');
	const f = r.body.fields as Record<string, string>;
	assert.equal(f.m_payment_id, TOP_UP);
	assert.equal(f.amount, '70.00');
	assert.equal(f.item_name, '70 credits - The Dive Club');
	assert.equal(f.notify_url, 'https://db.example.org/functions/v1/payments/notice');
	assert.equal(f.return_url, `https://thediveclub.org/shop/?x=1&topup=${TOP_UP}`);
	assert.equal(f.cancel_url, `https://thediveclub.org/shop/?x=1&topup=${TOP_UP}&paid=no`);
	assert.equal(f.email_address, 'ann@example.org');
	assert.equal(f.name_last, undefined);
	assert.ok(!JSON.stringify(r.body).includes('stand-in'), 'the passphrase never goes back to the page');
	assert.equal((r.body.top_up as Record<string, unknown>).payment, undefined, 'nor the account\'s part of the request');
	assert.equal(r.body.process, 'https://sandbox.payfast.co.za/eng/process');
});

test('start: Try again asks the database for the same request', async () => {
	const { d, calls } = deps();
	const r = await start(d, { top_up_id: TOP_UP }, caller);
	assert.equal(r.status, 200);
	assert.deepEqual(calls[0], { who: 'user', fn: 'tdc_online_top_up_again', args: { p_top_up_id: TOP_UP } });
});

test('start: the database\'s refusal goes back in its own words, and nothing else is asked', async () => {
	const { d, calls } = deps({ db: { data: null, error: { message: 'Paying online isn\'t open at this venue yet. You can still pay at the club.' } } });
	const r = await start(d, { venue_id: VENUE, credits: 70 }, caller);
	assert.equal(r.status, 400);
	assert.equal(r.body.error, 'Paying online isn\'t open at this venue yet. You can still pay at the club.');
	assert.equal(calls.length, 1);
});

test('start: PayFast\'s test system is refused unless the local copy allows it', async () => {
	const { d, posted } = deps({ allowSandbox: false });
	const r = await start(d, { venue_id: VENUE, credits: 70 }, caller);
	assert.equal(r.status, 403);
	assert.match(String(r.body.error), /test system, which only the local copy may use/);
	assert.equal(posted.length, 0);
	// A live account is fine anywhere
	const live = deps({ allowSandbox: false, account: { mode: 'live' } });
	const ok = await start(live.d, { venue_id: VENUE, credits: 70 }, caller);
	assert.equal(ok.status, 200);
	assert.equal(live.posted[0].url, 'https://www.payfast.co.za/onsite/process');
});

test('start: no pop-up (Onsite refused or silent) still answers, with the signed form for PayFast\'s own page', async () => {
	for (const onsite of [[400, '<html>signature</html>'] as [number, string], new Error('timed out')]) {
		const { d, logged } = deps({ onsite });
		const r = await start(d, { venue_id: VENUE, credits: 70 }, caller);
		assert.equal(r.status, 200);
		assert.equal(r.body.uuid, null);
		assert.ok(String(r.body.onsite_error).length > 0);
		assert.ok((r.body.fields as Record<string, string>).signature);
		assert.match(logged[0], /PayFast's own page/);
	}
});

test('start: bad input, a missing passphrase, no email', async () => {
	assert.equal((await start(deps().d, { venue_id: 'x', credits: 70 }, caller)).status, 400);
	assert.equal((await start(deps().d, { venue_id: VENUE, credits: '70' }, caller)).status, 400);
	assert.equal((await start(deps().d, { top_up_id: 'nope' }, caller)).status, 400);
	const noPass = await start(deps({ account: { passphrase: null } }).d, { venue_id: VENUE, credits: 70 }, caller);
	assert.equal(noPass.status, 500);
	const noMail = await start(deps().d, { venue_id: VENUE, credits: 70 }, { ...caller, email: null });
	assert.equal(noMail.status, 400);
	assert.match(String(noMail.body.error), /email address/);
});

test('backTo: our own site only, ?topup= set once, the hash dropped', () => {
	assert.equal(backTo('https://thediveclub.org', '/shop/#x', TOP_UP, false), `https://thediveclub.org/shop/?topup=${TOP_UP}`);
	assert.equal(backTo('https://thediveclub.org', '//evil.example/', TOP_UP, false), `https://thediveclub.org/?topup=${TOP_UP}`);
	assert.equal(backTo('https://thediveclub.org', 'https://evil.example/', TOP_UP, false), `https://thediveclub.org/?topup=${TOP_UP}`);
	assert.equal(backTo('https://thediveclub.org', '/\\evil.example', TOP_UP, false), `https://thediveclub.org/?topup=${TOP_UP}`);
	assert.equal(backTo('https://thediveclub.org', `/a/?topup=old&paid=no`, TOP_UP, true), `https://thediveclub.org/a/?topup=${TOP_UP}&paid=no`);
});

// ─── PayFast's notice ───

const FROM_PAYFAST = { 'cf-connecting-ip': '197.97.145.150', 'x-forwarded-for': '197.97.145.150, 10.0.0.1' };
const EVENT = 'eeeeeeee-0000-4000-8000-000000000001';

function noticeDeps(over: {
	saved?: unknown; saveError?: boolean; account?: Record<string, unknown> | null; decided?: Record<string, unknown>;
	validate?: [number, string] | Error; allowSandbox?: boolean; pushFails?: boolean; topUp?: Record<string, unknown> | null;
} = {}) {
	const calls: { fn: string; args: Record<string, unknown> }[] = [];
	const posted: { url: string; body: string }[] = [];
	const logged: string[] = [];
	let pushed = 0;
	const topUp = over.topUp === undefined ? { id: TOP_UP, credits: 70, pay_cents: 7000, status: 'waiting', online: true } : over.topUp;
	const saved = over.saved ?? { event_id: EVENT, top_up: topUp, account_id: topUp ? ACCOUNT : null };
	const account = over.account === undefined
		? { id: ACCOUNT, provider: 'payfast', mode: 'live', state: 'live', merchant_id: '10000100', merchant_key: '46f0cd694581a', passphrase: NOTICE_PASSPHRASE }
		: over.account;
	const d: NoticeDeps = {
		admin: { rpc: async (fn, args) => {
			calls.push({ fn, args: args ?? {} });
			if (fn === 'tdc_payment_notice_save') return over.saveError ? { data: null, error: { message: 'down' } } : { data: saved, error: null };
			if (fn === 'tdc_payments_account_secret') return account ? { data: account, error: null } : { data: null, error: { message: 'gone' } };
			if (fn === 'tdc_payment_notice_decide') return { data: over.decided ?? { outcome: 'landed', words: 'landed', push: false }, error: null };
			throw new Error('unexpected ' + fn);
		} },
		fetch: (async (url: string, init: RequestInit) => {
			posted.push({ url, body: String(init.body) });
			if (over.validate instanceof Error) throw over.validate;
			const [status, text] = over.validate ?? [200, 'VALID'];
			return new Response(text, { status });
		}) as unknown as typeof fetch,
		allowSandbox: over.allowSandbox ?? false,
		push: async () => { pushed += 1; if (over.pushFails) throw new Error('no VAPID keys'); },
		log: (m) => { logged.push(m); },
	};
	const decidedWith = () => calls.find((c) => c.fn === 'tdc_payment_notice_decide')?.args;
	return { d, calls, posted, logged, pushed: () => pushed, decidedWith };
}
const noticeFor = (body: string) => body.replace('11111111-2222-4333-8444-555555555555', TOP_UP);

test('notice: saved first as it came, the four checks pass, PayFast confirms, decided, 200', async () => {
	const { d, calls, posted, decidedWith } = noticeDeps();
	const r = await notice(d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal(r.status, 200);
	assert.deepEqual(calls.map((c) => c.fn), ['tdc_payment_notice_save', 'tdc_payments_account_secret', 'tdc_payment_notice_decide']);
	const save = calls[0].args;
	assert.equal(save.p_body, noticeFor(NOTICE), 'the body as it came');
	assert.equal((save.p_fields as Record<string, string>).pf_payment_id, '1089250');
	assert.deepEqual(save.p_source, FROM_PAYFAST);
	assert.equal(posted[0].url, 'https://www.payfast.co.za/eng/query/validate');
	assert.equal(posted[0].body, noticeFor(NOTICE_BASE), 'validate is sent the signed string, no passphrase');
	assert.deepEqual(decidedWith(), { p_event_id: EVENT, p_error: null,
		p_checks: { provider: true, sandbox: true, signature: true, merchant: true, source: true, amount: true, validate: true } });
});

test('notice: PayFast saying INVALID is a failed check, still 200', async () => {
	const { d, decidedWith } = noticeDeps({ validate: [200, 'INVALID'] });
	const r = await notice(d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal(r.status, 200);
	assert.equal((decidedWith()!.p_checks as Record<string, unknown>).validate, false);
});

test('notice: a check failing first means PayFast is not asked', async () => {
	for (const [what, body, source] of [
		['a bad signature', noticeFor(NOTICE).replace(/[0-9a-f]{32}$/, '0'.repeat(32)), FROM_PAYFAST],
		['another merchant', noticeFor(NOTICE), FROM_PAYFAST],
		['from elsewhere', noticeFor(NOTICE), { 'x-forwarded-for': '203.0.113.9' }],
	] as const) {
		const over = what === 'another merchant' ? { account: { id: ACCOUNT, provider: 'payfast', mode: 'live', merchant_id: '99999', merchant_key: 'k', passphrase: NOTICE_PASSPHRASE } } : {};
		const { d, posted, decidedWith } = noticeDeps(over);
		const r = await notice(d, body, source as Record<string, string>);
		assert.equal(r.status, 200, what);
		assert.equal(posted.length, 0, what + ': PayFast not asked');
		const checks = decidedWith()!.p_checks as Record<string, unknown>;
		assert.equal(checks.validate, null, what);
		assert.ok(Object.values(checks).includes(false), what);
	}
});

test('notice: the amount must be the request\'s', async () => {
	const { d, posted, decidedWith } = noticeDeps({ topUp: { id: TOP_UP, credits: 50, pay_cents: 5000, status: 'waiting', online: true } });
	await notice(d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal((decidedWith()!.p_checks as Record<string, unknown>).amount, false);
	assert.equal(posted.length, 0);
});

test('notice: a sandbox account\'s notice is refused unless the local settings allow it', async () => {
	const sandbox = { id: ACCOUNT, provider: 'payfast', mode: 'sandbox', merchant_id: '10000100', merchant_key: 'k', passphrase: NOTICE_PASSPHRASE };
	const off = noticeDeps({ account: sandbox });
	await notice(off.d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal((off.decidedWith()!.p_checks as Record<string, unknown>).sandbox, false);
	const on = noticeDeps({ account: sandbox, allowSandbox: true });
	await notice(on.d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal(on.posted[0].url, 'https://sandbox.payfast.co.za/eng/query/validate');
});

test('notice: no request of ours: decided on where it came from alone', async () => {
	const { d, calls, decidedWith } = noticeDeps({ topUp: null });
	const r = await notice(d, NOTICE, FROM_PAYFAST);
	assert.equal(r.status, 200);
	assert.deepEqual(calls.map((c) => c.fn), ['tdc_payment_notice_save', 'tdc_payment_notice_decide']);
	assert.deepEqual(decidedWith(), { p_event_id: EVENT, p_checks: { source: true }, p_error: null });
});

test('notice: our own faults answer 500, so PayFast sends it again', async () => {
	const unsaved = noticeDeps({ saveError: true });
	assert.equal((await notice(unsaved.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 500);
	assert.equal(unsaved.calls.length, 1, 'nothing after the failed save');

	const noAccount = noticeDeps({ account: null });
	assert.equal((await notice(noAccount.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 500);
	assert.match(String(noAccount.decidedWith()!.p_error), /payment account could not be read/);

	const silent = noticeDeps({ validate: new Error('timed out') });
	assert.equal((await notice(silent.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 500);
	assert.match(String(silent.decidedWith()!.p_error), /^PayFast's validate did not answer/);

	const down = noticeDeps({ validate: [503, 'busy'] });
	assert.equal((await notice(down.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 500);
	assert.equal(down.decidedWith()!.p_error, "PayFast's validate answered 503");
});

test('notice: the site owner\'s push is sent when the database says so; a failed push changes nothing', async () => {
	const told = noticeDeps({ decided: { outcome: 'paid_twice', words: 'Ann paid R70 again', push: true } });
	assert.equal((await notice(told.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 200);
	assert.equal(told.pushed(), 1);
	assert.ok(told.logged.some((m) => m.startsWith('notice paid_twice: Ann paid R70 again')), 'and logged');

	const quiet = noticeDeps();
	await notice(quiet.d, noticeFor(NOTICE), FROM_PAYFAST);
	assert.equal(quiet.pushed(), 0, 'a landed notice pushes nobody');

	const broken = noticeDeps({ decided: { outcome: 'failed', words: 'x', push: true }, pushFails: true });
	assert.equal((await notice(broken.d, noticeFor(NOTICE), FROM_PAYFAST)).status, 200);
	assert.ok(broken.logged.some((m) => m.startsWith('could not send the push')));
});

test('notice: a post that is no notice is not kept', async () => {
	const { d, calls } = noticeDeps();
	const r = await notice(d, 'hello=world', FROM_PAYFAST);
	assert.equal(r.status, 400);
	assert.equal(calls.length, 0);
});

test('notice: the address it came from is the first header that gives one', () => {
	assert.equal(sourceAddress({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }), '1.1.1.1');
	assert.equal(sourceAddress({ 'x-real-ip': '3.3.3.3', 'x-forwarded-for': '2.2.2.2' }), '3.3.3.3');
	assert.equal(sourceAddress({ 'x-forwarded-for': ' 2.2.2.2 , 10.0.0.1' }), '2.2.2.2');
	assert.equal(sourceAddress({}), null);
});

// ─── Check ───
const UPDATED = '2026-12-11T06:00:00.123456+00:00';
function checkDeps(over: { listed?: unknown; account?: Record<string, unknown>; ping?: [number, string] | Error; marked?: unknown; allowSandbox?: boolean } = {}) {
	const calls: { who: string; fn: string; args: unknown }[] = [];
	const asked: { url: string; headers: Record<string, string> }[] = [];
	const account = { id: ACCOUNT, venue_id: VENUE, provider: 'payfast', mode: 'live', state: 'testing', merchant_id: '10000100',
		merchant_key: '46f0cd694581a', passphrase: 'stand-in', ...(over.account || {}) };
	const d: CheckDeps = {
		asUser: { rpc: async (fn, args) => { calls.push({ who: 'user', fn, args }); return (over.listed as never) ?? { data: { may_manage: true, accounts: [{ id: ACCOUNT, updated_at: UPDATED }] }, error: null }; } },
		admin: { rpc: async (fn, args) => {
			calls.push({ who: 'admin', fn, args });
			if (fn === 'tdc_payment_mark_checked') return (over.marked as never) ?? { data: { id: ACCOUNT, checked_at: '2026-12-11T12:05:01Z' }, error: null };
			return { data: account, error: null };
		} },
		fetch: (async (url: string, init: RequestInit) => {
			asked.push({ url, headers: init.headers as Record<string, string> });
			if (over.ping instanceof Error) throw over.ping;
			const [status, text] = over.ping ?? [200, '"Payfast API"'];
			return new Response(text, { status });
		}) as unknown as typeof fetch,
		allowSandbox: over.allowSandbox ?? false,
		now: () => AT_CHECK,
		log: () => {},
	};
	return { d, calls, asked };
}
const AT_CHECK = new Date('2026-12-11T12:05:00Z');
const CHECK = { venue_id: VENUE, account_id: ACCOUNT };

test('check: the database says who may, the service key reads the passphrase, a signed ping, then marked with the account as it was read', async () => {
	const { d, calls, asked } = checkDeps();
	const r = await check(d, CHECK);
	assert.equal(r.status, 200);
	assert.equal(r.body.checked, true);
	assert.deepEqual(calls.map((c) => c.who + ':' + c.fn), ['user:tdc_payment_accounts', 'admin:tdc_payments_account_secret', 'admin:tdc_payment_mark_checked']);
	assert.deepEqual(calls[2].args, { p_account_id: ACCOUNT, p_updated_at: UPDATED });
	assert.equal(asked[0].url, 'https://api.payfast.co.za/ping');
	assert.equal(asked[0].headers['merchant-id'], '10000100');
	assert.equal(asked[0].headers.timestamp, '2026-12-11T14:05:00+02:00');
	assert.match(asked[0].headers.signature, /^[0-9a-f]{32}$/);
	assert.ok(!JSON.stringify(r.body).includes('stand-in'), 'the passphrase never goes back to the page');
});

test('check: somebody who may not manage payments is refused before the passphrase is read', async () => {
	const { d, calls, asked } = checkDeps({ listed: { data: { may_manage: false, accounts: [] }, error: null } });
	const r = await check(d, CHECK);
	assert.equal(r.status, 403);
	assert.deepEqual(calls.map((c) => c.fn), ['tdc_payment_accounts']);
	assert.equal(asked.length, 0);
	const other = checkDeps({ listed: { data: { may_manage: true, accounts: [{ id: TOP_UP, updated_at: UPDATED }] }, error: null } });
	assert.equal((await check(other.d, CHECK)).status, 404, 'an account of another venue');
	assert.equal(other.calls.length, 1);
});

test("check: PayFast's refusal goes back in words and nothing is marked", async () => {
	const { d, calls } = checkDeps({ ping: [401, '{"code":401,"status":"failed","data":{"response":"Merchant authorization failed.","message":false}}'] });
	const r = await check(d, CHECK);
	assert.equal(r.status, 400);
	assert.equal(r.body.error, 'PayFast refused the details: the merchant ID or the passphrase is wrong (Merchant authorization failed). Nothing changed.');
	assert.ok(!calls.some((c) => c.fn === 'tdc_payment_mark_checked'));
	const silent = checkDeps({ ping: new Error('timed out') });
	const s = await check(silent.d, CHECK);
	assert.equal(s.status, 502);
	assert.ok(!silent.calls.some((c) => c.fn === 'tdc_payment_mark_checked'));
});

test('check: the sandbox only where the local settings allow it, with ?testing=true', async () => {
	const refused = checkDeps({ account: { mode: 'sandbox' } });
	assert.equal((await check(refused.d, CHECK)).status, 403);
	assert.equal(refused.asked.length, 0);
	const local = checkDeps({ account: { mode: 'sandbox' }, allowSandbox: true });
	assert.equal((await check(local.d, CHECK)).status, 200);
	assert.equal(local.asked[0].url, 'https://api.payfast.co.za/ping?testing=true');
});

test('check: details saved while PayFast was asked are not marked; missing details and bad input are refused', async () => {
	const moved = checkDeps({ marked: { data: null, error: { message: 'The details were changed while Check ran. Check again.' } } });
	const r = await check(moved.d, CHECK);
	assert.equal(r.status, 409);
	assert.equal(r.body.error, 'The details were changed while Check ran. Check again.');
	const empty = checkDeps({ account: { passphrase: null } });
	assert.equal((await check(empty.d, CHECK)).status, 400);
	assert.equal(empty.asked.length, 0);
	assert.equal((await check(checkDeps().d, { venue_id: 'x', account_id: ACCOUNT })).status, 400);
	assert.equal((await check(checkDeps().d, { venue_id: VENUE })).status, 400);
});

// ─── The late check ───
const HEAD = 'Date,Type,Sign,Party,Name,Description,Currency,"Funding Type",Gross,Fee,Net,Balance,"M Payment ID","PF Payment ID"';
const line = (date: string, type: string, gross: string, ref: string, pf: string) =>
	`"${date}",${type},CREDIT,"Ann Payer","70 credits - The Dive Club",,ZAR,CC,${gross},-1.61,68.39,"1,000.00",${ref},${pf}`;
function historyDeps(over: { due?: unknown[]; claim?: unknown; account?: Record<string, unknown>; pages?: ([number, string] | Error)[]; saved?: unknown; allowSandbox?: boolean } = {}) {
	const calls: { fn: string; args: unknown }[] = [];
	const asked: { url: string; headers: Record<string, string> }[] = [];
	const logged: string[] = [];
	let pushes = 0;
	const pages = [...(over.pages ?? [[200, [HEAD, line('2026-12-11 08:10:00', 'FUNDS_RECEIVED', '70.00', TOP_UP, '3622781')].join('\n')]])];
	const d: HistoryDeps = {
		admin: { rpc: async (fn, args) => {
			calls.push({ fn, args });
			if (fn === 'tdc_payment_history_claim') return (over.claim as never) ?? { data: over.due ?? [{ account_id: ACCOUNT, from: '2026-12-10', to: '2026-12-11' }], error: null };
			if (fn === 'tdc_payment_history_save') return (over.saved as never) ?? { data: { flagged: 1, push: true }, error: null };
			return { data: { id: ACCOUNT, provider: 'payfast', mode: 'live', state: 'live', merchant_id: '10000100', merchant_key: 'k', passphrase: 'stand-in', ...(over.account || {}) }, error: null };
		} },
		fetch: (async (url: string, init: RequestInit) => {
			asked.push({ url, headers: init.headers as Record<string, string> });
			const page = pages.shift() ?? [200, HEAD];
			if (page instanceof Error) throw page;
			return new Response(page[1], { status: page[0] });
		}) as unknown as typeof fetch,
		allowSandbox: over.allowSandbox ?? false,
		now: () => AT_CHECK,
		push: async () => { pushes++; },
		log: (m) => { logged.push(m); },
	};
	return { d, calls, asked, logged, pushes: () => pushes };
}

test('history: the accounts due, their history read signed, the payments received handed to the database, then the push', async () => {
	const { d, calls, asked, pushes } = historyDeps({ pages: [[200, [HEAD,
		line('2026-12-11 08:10:00', 'FUNDS_RECEIVED', '70.00', TOP_UP, '3622781'),
		line('2026-12-11 09:00:00', 'FUNDS_WITHDRAWN', '-500.00', '', '3622790'),
		line('2026-12-11 09:30:00', 'FUNDS_RECEIVED', '20.00', 'pay_now_1', '3622799')].join('\n')]] });
	const r = await history(d);
	assert.equal(r.status, 200);
	assert.deepEqual(r.body, { accounts: 1, flagged: 1, failed: 0 });
	assert.deepEqual(calls.map((c) => c.fn), ['tdc_payment_history_claim', 'tdc_payments_account_secret', 'tdc_payment_history_save']);
	assert.equal(asked[0].url, 'https://api.payfast.co.za/transactions/history?from=2026-12-10&to=2026-12-11&limit=1000&offset=0');
	assert.match(asked[0].headers.signature, /^[0-9a-f]{32}$/);
	const rows = (calls[2].args as { p_rows: Record<string, string>[] }).p_rows;
	assert.deepEqual(rows.map((x) => x.pf_payment_id), ['3622781', '3622799'], 'payments received only, ours and not ours');
	assert.equal(rows[0].m_payment_id, TOP_UP);
	assert.equal(rows[0].date, '2026-12-11 08:10:00');
	assert.equal('type' in rows[0], false);
	assert.equal(pushes(), 1);
});

test('history: nothing due asks PayFast nothing; nothing flagged pushes nobody', async () => {
	const none = historyDeps({ due: [] });
	assert.deepEqual((await history(none.d)).body, { accounts: 0, flagged: 0, failed: 0 });
	assert.equal(none.asked.length, 0);
	const quiet = historyDeps({ saved: { data: { flagged: 0, push: false }, error: null } });
	await history(quiet.d);
	assert.equal(quiet.pushes(), 0);
	const empty = historyDeps({ pages: [[200, HEAD]] });
	await history(empty.d);
	assert.ok(!empty.calls.some((c) => c.fn === 'tdc_payment_history_save'), 'no payments: nothing to save');
});

test("history: an account PayFast refuses, or that does not answer as its CSV, is logged and the others go on", async () => {
	const two = [{ account_id: ACCOUNT, from: '2026-12-10', to: '2026-12-11' }, { account_id: VENUE, from: '2026-12-11', to: '2026-12-11' }];
	const { d, calls, logged, pushes } = historyDeps({ due: two, pages: [[401, '{"code":401,"status":"failed","data":{"response":"Merchant authorization failed.","message":false}}'],
		[200, [HEAD, line('2026-12-11 08:10:00', 'FUNDS_RECEIVED', '70.00', TOP_UP, '3622781')].join('\n')]] });
	const r = await history(d);
	assert.deepEqual(r.body, { accounts: 2, flagged: 1, failed: 1 });
	assert.ok(logged.some((m) => /read again in an hour/.test(m)));
	assert.equal(calls.filter((c) => c.fn === 'tdc_payment_history_save').length, 1);
	assert.equal(pushes(), 1);
	const odd = historyDeps({ pages: [[200, '{"code":200,"status":"success","data":{"response":true}}']] });
	assert.deepEqual((await history(odd.d)).body, { accounts: 1, flagged: 0, failed: 1 });
	const silent = historyDeps({ pages: [new Error('timed out')] });
	assert.equal((await history(silent.d)).body.failed, 1);
	const broken = historyDeps({ claim: { data: null, error: { message: 'no' } } });
	assert.equal((await history(broken.d)).status, 500);
});

test('history: the sandbox only where the local settings allow it, with ?testing=true; page by page past 1,000 rows', async () => {
	const refused = historyDeps({ account: { mode: 'sandbox' } });
	assert.equal((await history(refused.d)).body.failed, 1);
	assert.equal(refused.asked.length, 0);
	const full = [HEAD, ...Array.from({ length: 1000 }, (_, i) => line('2026-12-11 08:10:00', 'FUNDS_RECEIVED', '70.00', TOP_UP, String(5000 + i)))].join('\n');
	const local = historyDeps({ account: { mode: 'sandbox' }, allowSandbox: true, pages: [[200, full], [200, [HEAD, line('2026-12-11 08:10:00', 'FUNDS_RECEIVED', '70.00', TOP_UP, '9999')].join('\n')]] });
	await history(local.d);
	assert.equal(local.asked.length, 2);
	assert.match(local.asked[0].url, /offset=0&testing=true$/);
	assert.match(local.asked[1].url, /offset=1000&testing=true$/);
	assert.equal((local.calls.find((c) => c.fn === 'tdc_payment_history_save')!.args as { p_rows: unknown[] }).p_rows.length, 1001);
});
