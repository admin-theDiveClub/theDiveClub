// The payments core: what each route does, whatever the provider (Payments Stage 1;
// docs/systems/payments.md). Pure: the database clients, fetch and the settings are handed in by
// index.ts, so this runs and is tested in Node (npm run test:edge) as it is.
//
// Start (one call from the phone, UV, 10 Dec):
//   1. the request is made, or given back for Try again, by the database AS THE SIGNED-IN PLAYER
//      (tdc_start_online_top_up / tdc_online_top_up_again), which decides who may pay, what it
//      costs and which account takes it;
//   2. the account's details, passphrase included, are read with the service key
//      (tdc_payments_account_secret), the one way the passphrase leaves Vault;
//   3. PayFast's form is signed here and sent to Onsite for the pop-up's uuid.
// The page gets the uuid, and the signed form for PayFast's own page should the pop-up not start.
// The signature is no secret (every PayFast form carries one); the passphrase never leaves.

import * as payfast from './providers/payfast.ts';

export interface DbError { message: string; code?: string }
export interface Db {
	rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: DbError | null }>;
}

export interface StartDeps {
	asUser: Db;              // the caller's own login: the database decides what they may do
	admin: Db;               // the service key: only for the account's passphrase
	fetch: typeof fetch;
	allowSandbox: boolean;   // PayFast's test system: the local copy only (PAYMENTS_ALLOW_SANDBOX=1)
	notifyUrl: string;       // where PayFast sends its notice: …/functions/v1/payments/notice
	log: (message: string, detail?: unknown) => void;
}

export interface Caller {
	origin: string;          // the page's own site, already checked by index.ts
	email: string | null;    // the login's email: Onsite refuses a payment without one
}

export interface Result { status: number; body: Record<string, unknown> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ONSITE_MS = 10000;

interface OnlineTopUp {
	id: string;
	credits: number;
	pay_cents: number;
	state: string;
	payment: { account_id: string; mode: string; venue_name: string; first_name: string | null; last_name: string | null };
	[key: string]: unknown;
}

interface Account {
	id: string;
	provider: string;
	mode: payfast.Mode;
	state: string;
	merchant_id: string | null;
	merchant_key: string | null;
	passphrase: string | null;
}

// Where PayFast's own page sends the player back to: the page they paid from, on our own site,
// with ?topup= so it opens the card on that request (and &paid=no from Cancel).
export function backTo(origin: string, back: unknown, topUpId: string, cancelled: boolean): string {
	const path = typeof back === 'string' && back.startsWith('/') && !back.startsWith('//') && !back.includes('\\') ? back : '/';
	let url = new URL(path, origin);
	if (url.origin !== origin) url = new URL('/', origin);
	url.searchParams.delete('topup');
	url.searchParams.delete('paid');
	url.searchParams.set('topup', topUpId);
	if (cancelled) url.searchParams.set('paid', 'no');
	url.hash = '';
	return url.toString();
}

export async function start(deps: StartDeps, input: Record<string, unknown>, caller: Caller): Promise<Result> {
	// 1. The request, as the signed-in player
	let asked;
	if (input.top_up_id != null) {
		if (typeof input.top_up_id !== 'string' || !UUID.test(input.top_up_id)) return { status: 400, body: { error: 'TDC (Error): that is not a top-up.' } };
		asked = await deps.asUser.rpc('tdc_online_top_up_again', { p_top_up_id: input.top_up_id });
	} else {
		if (typeof input.venue_id !== 'string' || !UUID.test(input.venue_id)) return { status: 400, body: { error: 'TDC (Error): that is not a venue.' } };
		if (!Number.isInteger(input.credits)) return { status: 400, body: { error: 'Please choose how many credits.' } };
		asked = await deps.asUser.rpc('tdc_start_online_top_up', { p_venue_id: input.venue_id, p_credits: input.credits });
	}
	// The database's own words: who may, the amount, the account's state
	if (asked.error) return { status: 400, body: { error: asked.error.message } };
	const topUp = asked.data as OnlineTopUp;
	if (!topUp || !topUp.payment || !topUp.payment.account_id) {
		deps.log('the database gave a request without its account', topUp);
		return { status: 500, body: { error: 'TDC (Error): the request came back without its payment account.' } };
	}
	const { payment, ...shown } = topUp;

	// 2. The account, passphrase included (the service key)
	const read = await deps.admin.rpc('tdc_payments_account_secret', { p_account_id: payment.account_id });
	if (read.error || !read.data) {
		deps.log('could not read the payment account', read.error);
		return { status: 500, body: { error: 'TDC (Error): could not read the venue\'s payment account.', top_up: shown } };
	}
	const account = read.data as Account;
	if (account.provider !== 'payfast') {
		return { status: 500, body: { error: 'TDC (Error): this site pays only through PayFast so far, not ' + account.provider + '.', top_up: shown } };
	}
	if (account.mode === 'sandbox' && !deps.allowSandbox) {
		deps.log('refused a payment on PayFast\'s test system outside the local copy', { account: account.id });
		return { status: 403, body: { error: 'TDC (Error): this account is on PayFast\'s test system, which only the local copy may use.', top_up: shown } };
	}
	if (!account.merchant_id || !account.merchant_key || !account.passphrase) {
		return { status: 500, body: { error: 'TDC (Error): the venue\'s payment account is missing its details.', top_up: shown } };
	}
	if (!caller.email) {
		return { status: 400, body: { error: 'PayFast needs an email address, and your account has none. Add one on your profile, then try again.', top_up: shown } };
	}

	// 3. PayFast's form, signed, and the pop-up's uuid
	const fields = payfast.paymentFields({
		merchantId: account.merchant_id,
		merchantKey: account.merchant_key,
		passphrase: account.passphrase,
		notifyUrl: deps.notifyUrl,
		returnUrl: backTo(caller.origin, input.back, topUp.id, false),
		cancelUrl: backTo(caller.origin, input.back, topUp.id, true),
		paymentId: topUp.id,
		amountCents: topUp.pay_cents,
		itemName: `${topUp.credits} credits - ${payment.venue_name}`,
		firstName: payment.first_name,
		lastName: payment.last_name,
		email: caller.email,
	});
	const where = payfast.urls(account.mode);
	let uuid: string | null = null;
	let onsiteError: string | null = null;
	try {
		const res = await deps.fetch(where.onsite, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: payfast.formBody(fields),
			signal: AbortSignal.timeout(ONSITE_MS),
		});
		({ uuid, error: onsiteError } = payfast.onsiteUuid(res.status, await res.text()));
	} catch (err) {
		onsiteError = 'PayFast did not answer: ' + String(err);
	}
	// No pop-up: the page sends the player to PayFast's own page with the same signed form
	if (!uuid) deps.log('Onsite gave no pop-up; the page will use PayFast\'s own page', { top_up: topUp.id, error: onsiteError });

	return {
		status: 200,
		body: {
			top_up: shown,
			mode: account.mode,
			uuid,
			onsite_error: onsiteError,
			engine: where.engine,
			process: where.process,
			fields,
		},
	};
}
