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
//
// Notice (PayFast's server, no login): saved first, checked here, decided once by the database;
// see "PayFast's notice" below.
//
// Check (the site owner, from the accounts card): a signed ping to PayFast's API; see "Check".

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

// ─── Check (step 3) ───
// Whoever manages the venue's payments taps Check on the account: PayFast's API is sent a ping
// signed with the account's merchant ID and passphrase; accepted, checked_at is set
// (tdc_payment_mark_checked, the service key only), which Live needs. The merchant key is never
// sent to PayFast's API: the first payment proves it (UV, 11 Dec: the R10 in Testing).
//   1. may the caller manage this venue's payments? The database says, as the caller
//      (tdc_payment_accounts), and gives the account as it is now (its updated_at);
//   2. the passphrase, with the service key;
//   3. the ping; 4. marked, unless the details were saved meanwhile.
// A refusal by PayFast changes nothing: the card shows PayFast's words.

export interface CheckDeps {
	asUser: Db;
	admin: Db;
	fetch: typeof fetch;
	allowSandbox: boolean;
	now: () => Date;
	log: (message: string, detail?: unknown) => void;
}

const PING_MS = 10000;

interface ListedAccount { id: string; updated_at: string; [key: string]: unknown }

export async function check(deps: CheckDeps, input: Record<string, unknown>): Promise<Result> {
	if (typeof input.venue_id !== 'string' || !UUID.test(input.venue_id)) return { status: 400, body: { error: 'TDC (Error): that is not a venue.' } };
	if (typeof input.account_id !== 'string' || !UUID.test(input.account_id)) return { status: 400, body: { error: 'TDC (Error): that is not a payment account.' } };

	// 1. Whether the caller may, in the database's words, and the account as it is now
	const listed = await deps.asUser.rpc('tdc_payment_accounts', { p_venue_id: input.venue_id });
	if (listed.error) return { status: 400, body: { error: listed.error.message } };
	const { may_manage: mayManage, accounts } = (listed.data ?? {}) as { may_manage?: boolean; accounts?: ListedAccount[] };
	if (!mayManage) return { status: 403, body: { error: 'Only the site owner can manage payment accounts, for now.' } };
	const listedAccount = (accounts ?? []).find((a) => a.id === input.account_id);
	if (!listedAccount) return { status: 404, body: { error: 'TDC (Error): that payment account isn\'t this venue\'s.' } };

	// 2. The passphrase (the service key)
	const read = await deps.admin.rpc('tdc_payments_account_secret', { p_account_id: input.account_id });
	if (read.error || !read.data) {
		deps.log('could not read the payment account for Check', read.error);
		return { status: 500, body: { error: 'TDC (Error): could not read the payment account.' } };
	}
	const account = read.data as Account;
	if (account.provider !== 'payfast') return { status: 400, body: { error: 'TDC (Error): Check knows only PayFast so far, not ' + account.provider + '.' } };
	if (account.mode === 'sandbox' && !deps.allowSandbox) {
		return { status: 403, body: { error: 'TDC (Error): this account is on PayFast\'s test system, which only the local copy may use.' } };
	}
	if (!account.merchant_id || !account.passphrase) return { status: 400, body: { error: 'Fill in the merchant ID and passphrase, and Save, before Check.' } };

	// 3. The ping
	const ping = payfast.apiRequest(account.mode, account.merchant_id, account.passphrase, '/ping', {}, deps.now());
	let status: number;
	let text: string;
	try {
		const res = await deps.fetch(ping.url, { method: 'GET', headers: ping.headers, signal: AbortSignal.timeout(PING_MS) });
		status = res.status;
		text = await res.text();
	} catch (err) {
		deps.log('PayFast\'s API did not answer Check', String(err));
		return { status: 502, body: { error: 'PayFast did not answer. Nothing changed; try Check again.' } };
	}
	if (status !== 200) {
		if (status !== 401) deps.log('PayFast\'s API refused Check', { status, text: text.slice(0, 300) });
		return { status: 400, body: { error: payfast.apiRefusal(status, text) + ' Nothing changed.' } };
	}

	// 4. Marked, unless the details were saved while PayFast was asked
	const marked = await deps.admin.rpc('tdc_payment_mark_checked', { p_account_id: account.id, p_updated_at: listedAccount.updated_at });
	if (marked.error) return { status: 409, body: { error: marked.error.message } };
	return { status: 200, body: { checked: true, account: marked.data } };
}

// ─── The late check (step 3) ───
// Started by a page load of anyone signed in, when the database says a read is due
// (tdc_payment_history_due; UV, 11 Dec). Here:
//   1. the accounts due, each marked read now (tdc_payment_history_claim), with the days to read;
//   2. per account, its passphrase (the service key), then PayFast's history for those days,
//      signed as Check's ping is, page by page;
//   3. the payments received handed to the database (tdc_payment_history_save), which flags each
//      that never landed, once, and tells the site owner; then notify-push sends it.
// An account that fails is logged and the rest go on; it is read again an hour later.

export interface HistoryDeps {
	admin: Db;
	fetch: typeof fetch;
	allowSandbox: boolean;
	now: () => Date;
	push: () => Promise<void>;
	log: (message: string, detail?: unknown) => void;
}

const HISTORY_MS = 15000;
const HISTORY_PAGES = 5;

interface Due { account_id: string; from: string; to: string }

export async function history(deps: HistoryDeps): Promise<Result> {
	const claimed = await deps.admin.rpc('tdc_payment_history_claim');
	if (claimed.error) {
		deps.log('could not claim the accounts whose history is due', claimed.error);
		return { status: 500, body: { error: 'TDC (Error): the late check could not start.' } };
	}
	const due = (claimed.data ?? []) as Due[];
	let flagged = 0;
	let failed = 0;
	for (const d of due) {
		try {
			flagged += await historyOf(deps, d);
		} catch (err) {
			failed++;
			deps.log('the late check could not read an account\'s history; it is read again in an hour', { account: d.account_id, error: String(err) });
		}
	}
	if (flagged) {
		try { await deps.push(); } catch (err) { deps.log('could not send the push for a missed payment (it is in the tray)', String(err)); }
	}
	return { status: 200, body: { accounts: due.length, flagged, failed } };
}

async function historyOf(deps: HistoryDeps, d: Due): Promise<number> {
	const read = await deps.admin.rpc('tdc_payments_account_secret', { p_account_id: d.account_id });
	if (read.error || !read.data) throw new Error('the account could not be read: ' + (read.error?.message ?? 'not found'));
	const account = read.data as Account;
	if (account.provider !== 'payfast') throw new Error('not a PayFast account: ' + account.provider);
	if (account.mode === 'sandbox' && !deps.allowSandbox) throw new Error('a sandbox account outside the local copy');
	if (!account.merchant_id || !account.passphrase) throw new Error('the account is missing its merchant ID or passphrase');

	const received: Omit<payfast.HistoryRow, 'type'>[] = [];
	for (let page = 0; page < HISTORY_PAGES; page++) {
		const call = payfast.apiRequest(account.mode, account.merchant_id, account.passphrase, '/transactions/history',
			{ from: d.from, to: d.to, limit: String(payfast.HISTORY_LIMIT), offset: String(page * payfast.HISTORY_LIMIT) }, deps.now());
		const res = await deps.fetch(call.url, { method: 'GET', headers: call.headers, signal: AbortSignal.timeout(HISTORY_MS) });
		const text = await res.text();
		if (res.status !== 200) throw new Error(payfast.apiRefusal(res.status, text));
		const rows = payfast.historyRows(text);
		if (rows === null) throw new Error('PayFast\'s history did not come as its CSV: ' + text.slice(0, 200));
		for (const { type, ...row } of rows) if (type === 'FUNDS_RECEIVED') received.push(row);
		if (rows.length < payfast.HISTORY_LIMIT) break;
		if (page === HISTORY_PAGES - 1) deps.log('PayFast\'s history has more rows than the late check reads', { account: d.account_id });
	}
	if (!received.length) return 0;

	const saved = await deps.admin.rpc('tdc_payment_history_save', { p_account_id: d.account_id, p_rows: received });
	if (saved.error) throw new Error('the payments could not be saved: ' + saved.error.message);
	const n = Number((saved.data as { flagged?: number })?.flagged ?? 0);
	if (n) deps.log('the late check flagged ' + n + ' payment(s) PayFast has that never landed', { account: d.account_id });
	return n;
}

// ─── PayFast's notice ───
// Saved FIRST, as it came (tdc_payment_notice_save), then checked here, then decided once by the
// database (tdc_payment_notice_decide), which lands the request through the one lander or says why
// not, and tells the site owner when something is wrong (push: notify-push sends it).
// PayFast gets 200 once the notice is saved and decided, whatever the outcome (a resend would be
// decided the same); 500 only for a fault at our end, so that PayFast sends it again.

export interface NoticeDeps {
	admin: Db;               // the service key: the notice functions and the account's passphrase
	fetch: typeof fetch;
	allowSandbox: boolean;
	push: () => Promise<void>;
	log: (message: string, detail?: unknown) => void;
}

const VALIDATE_MS = 10000;

// The address the notice came from: the first the request's headers give, in this order
export const SOURCE_HEADERS = ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'] as const;
export function sourceAddress(source: Record<string, string>): string | null {
	for (const name of SOURCE_HEADERS) {
		const value = (source[name] ?? '').split(',')[0].trim();
		if (value) return value;
	}
	return null;
}

interface Saved {
	event_id: string;
	top_up: { id: string; credits: number; pay_cents: number; status: string; online: boolean } | null;
	account_id: string | null;
}
interface Decided { outcome: string; words: string; push: boolean }

export async function notice(deps: NoticeDeps, body: string, source: Record<string, string>): Promise<Result> {
	const pairs = payfast.noticePairs(body);
	const fields: Record<string, string> = Object.fromEntries(pairs);
	// Not a notice at all (anybody can post to the address): not kept
	if (!fields.signature || !fields.m_payment_id) {
		deps.log('refused a post to the notice address that is no PayFast notice', { length: body.length, source });
		return { status: 400, body: { error: 'TDC (Error): that is not a PayFast notice.' } };
	}

	// 1. Saved first, as it came
	const saved = await deps.admin.rpc('tdc_payment_notice_save', { p_provider: 'payfast', p_body: body, p_fields: fields, p_source: source });
	if (saved.error || !saved.data) {
		deps.log('could not save a PayFast notice; PayFast will send it again', saved.error);
		return { status: 500, body: { error: 'TDC (Error): the notice could not be saved.' } };
	}
	const { event_id: eventId, top_up: topUp, account_id: accountId } = saved.data as Saved;
	const fromPayFast = payfast.fromPayFast(sourceAddress(source));

	const decide = async (checks: Record<string, boolean | null>, error: string | null): Promise<Result> => {
		const decided = await deps.admin.rpc('tdc_payment_notice_decide', { p_event_id: eventId, p_checks: checks, p_error: error });
		if (decided.error || !decided.data) {
			deps.log('could not decide a saved PayFast notice; PayFast will send it again', { event: eventId, error: decided.error });
			return { status: 500, body: { error: 'TDC (Error): the notice could not be decided.' } };
		}
		const d = decided.data as Decided;
		if (!['landed', 'repeat', 'not_paid'].includes(d.outcome)) deps.log('notice ' + d.outcome + ': ' + d.words, { event: eventId });
		if (d.push) {
			try { await deps.push(); } catch (err) { deps.log('could not send the push for a notice (it is in the tray)', String(err)); }
		}
		// Our own fault: PayFast sends it again, and that is decided as a new notice
		return error ? { status: 500, body: { error: 'TDC (Error): the notice could not be checked.' } } : { status: 200, body: { received: true } };
	};

	// No request of ours (or one paid at the club): nothing to check it against
	if (!topUp || !accountId) return decide({ source: fromPayFast }, null);

	// 2. The account, passphrase included
	const read = await deps.admin.rpc('tdc_payments_account_secret', { p_account_id: accountId });
	if (read.error || !read.data) {
		deps.log('could not read the payment account for a notice', read.error);
		return decide({}, 'the venue\'s payment account could not be read');
	}
	const account = read.data as Account;

	// 3. The checks. PayFast's validate is asked only once the others pass.
	const checks: Record<string, boolean | null> = {
		provider: account.provider === 'payfast',
		sandbox: account.mode !== 'sandbox' || deps.allowSandbox,
		signature: !!account.passphrase && payfast.noticeSignatureOk(pairs, account.passphrase),
		merchant: !!account.merchant_id && fields.merchant_id === account.merchant_id,
		source: fromPayFast,
		amount: payfast.cents(fields.amount_gross) === topUp.pay_cents,
		validate: null,
	};
	if (Object.values(checks).every((v) => v !== false)) {
		try {
			const res = await deps.fetch(payfast.validateUrl(account.mode), {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: payfast.validateBody(pairs),
				signal: AbortSignal.timeout(VALIDATE_MS),
			});
			const said = (await res.text()).trim();
			if (!res.ok) return decide(checks, `PayFast's validate answered ${res.status}`);
			checks.validate = said === 'VALID';
		} catch (err) {
			return decide(checks, 'PayFast\'s validate did not answer (' + String(err).slice(0, 120) + ')');
		}
	}

	// 4. Decided once
	return decide(checks, null);
}
