// The payments core, tested in Node with stand-ins for the database and PayFast:
// npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, backTo, type StartDeps } from './core.ts';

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
