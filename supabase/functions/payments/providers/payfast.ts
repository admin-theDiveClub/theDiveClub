// PayFast: everything about PayFast and nothing else (Payments Stage 1; docs/systems/payments.md).
// Pure: no Deno, no network, no database, so it runs and is tested in Node as it is
// (node --test supabase/functions/payments/). node:crypto gives MD5 in Node and on Supabase's
// edge runtime alike; the Web Crypto API has no MD5.
//
// From PayFast's developer docs (read 10 Dec):
//   - The payment form's signature: its fields in the documented order (FIELD_ORDER), blank ones
//     left out, each value trimmed and url-encoded as PHP's urlencode does (spaces as +, the hex
//     upper case), joined with &, then &passphrase=… last, then MD5.
//   - Onsite (Beta): the same signed fields POSTed to /onsite/process answer { uuid }; the page then
//     calls engine.js's window.payfast_do_onsite_payment({ uuid }, callback). With a callback, the
//     return and cancel addresses are not used; PayFast's own page (the fallback) uses them.
//   - The smallest live payment is R5.

import { createHash } from 'node:crypto';

export type Mode = 'sandbox' | 'live';

const HOST: Record<Mode, string> = { sandbox: 'sandbox.payfast.co.za', live: 'www.payfast.co.za' };

export const urls = (mode: Mode) => ({
	// PayFast's own page (the form posts here): the fallback
	process: `https://${HOST[mode]}/eng/process`,
	// Onsite: the signed fields here answer the pop-up's uuid
	onsite: `https://${HOST[mode]}/onsite/process`,
	// The page loads this for the pop-up
	engine: `https://${HOST[mode]}/onsite/engine.js`,
});

// The smallest payment PayFast takes on a live account, in cents
export const LIVE_MINIMUM_CENTS = 500;

// The payment form's fields in PayFast's documented order (the signature follows it, not the
// alphabet). Only those this site sends, and those between them, are listed.
export const FIELD_ORDER = [
	'merchant_id', 'merchant_key', 'return_url', 'cancel_url', 'notify_url',
	'name_first', 'name_last', 'email_address', 'cell_number',
	'm_payment_id', 'amount', 'item_name', 'item_description',
	'custom_int1', 'custom_int2', 'custom_int3', 'custom_int4', 'custom_int5',
	'custom_str1', 'custom_str2', 'custom_str3', 'custom_str4', 'custom_str5',
	'email_confirmation', 'confirmation_address', 'payment_method',
] as const;
export type Field = typeof FIELD_ORDER[number];

// PHP's urlencode, which PayFast's signatures are made with: every character but letters, digits
// and - _ . becomes %XX (upper case), a space becomes +. encodeURIComponent leaves ! ' ( ) * ~ as
// they are, so those are encoded here too.
export function urlencode(value: string): string {
	return encodeURIComponent(value)
		.replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
		.replace(/%20/g, '+');
}

export function md5(text: string): string {
	return createHash('md5').update(text, 'utf8').digest('hex');
}

// Rand from cents, as PayFast wants an amount: "70.00"
export function rand(cents: number): string {
	if (!Number.isInteger(cents) || cents < 0) throw new Error('TDC (Error): an amount must be whole cents, not ' + cents);
	return (cents / 100).toFixed(2);
}

// The string the form's signature is the MD5 of: the fields in FIELD_ORDER, blank ones left out,
// then the passphrase. Exported for the tests.
export function formSignatureBase(fields: Partial<Record<Field, string>>, passphrase: string | null): string {
	const parts: string[] = [];
	for (const key of FIELD_ORDER) {
		const value = fields[key];
		if (value == null) continue;
		const trimmed = String(value).trim();
		if (trimmed === '') continue;
		parts.push(key + '=' + urlencode(trimmed));
	}
	if (passphrase && passphrase.trim() !== '') parts.push('passphrase=' + urlencode(passphrase.trim()));
	return parts.join('&');
}

export interface Payment {
	merchantId: string;
	merchantKey: string;
	passphrase: string;
	notifyUrl: string;
	returnUrl: string;
	cancelUrl: string;
	paymentId: string;      // our m_payment_id: the top-up's id
	amountCents: number;
	itemName: string;       // "70 credits - The Dive Club"
	firstName?: string | null;
	lastName?: string | null;
	email?: string | null;
}

// The signed fields, in order, as both Onsite and PayFast's own page take them. An object's own
// keys keep the order they were added in, so Object.entries gives FIELD_ORDER back.
export function paymentFields(p: Payment): Record<string, string> {
	const fields: Partial<Record<Field, string>> = {
		merchant_id: p.merchantId,
		merchant_key: p.merchantKey,
		return_url: p.returnUrl,
		cancel_url: p.cancelUrl,
		notify_url: p.notifyUrl,
		name_first: (p.firstName || '').slice(0, 100),
		name_last: (p.lastName || '').slice(0, 100),
		email_address: (p.email || '').slice(0, 100),
		m_payment_id: p.paymentId,
		amount: rand(p.amountCents),
		item_name: p.itemName.slice(0, 100),
	};
	const out: Record<string, string> = {};
	for (const key of FIELD_ORDER) {
		const value = fields[key];
		if (value != null && String(value).trim() !== '') out[key] = String(value).trim();
	}
	out.signature = md5(formSignatureBase(out as Partial<Record<Field, string>>, p.passphrase));
	return out;
}

// The fields as a form body (application/x-www-form-urlencoded), for /onsite/process
export function formBody(fields: Record<string, string>): string {
	return Object.entries(fields).map(([k, v]) => k + '=' + urlencode(v)).join('&');
}

// Onsite's answer: the pop-up's uuid, or why not, in PayFast's words where it gave any
export function onsiteUuid(status: number, text: string): { uuid: string | null; error: string | null } {
	let body: unknown = null;
	try { body = JSON.parse(text); } catch { /* not JSON: said below */ }
	const uuid = body && typeof body === 'object' ? (body as Record<string, unknown>).uuid : null;
	if (status >= 200 && status < 300 && typeof uuid === 'string' && /^[0-9a-f-]{20,64}$/i.test(uuid)) return { uuid, error: null };
	const said = body && typeof body === 'object'
		? [(body as Record<string, unknown>).message, (body as Record<string, unknown>).data, (body as Record<string, unknown>).error]
			.map((x) => (typeof x === 'string' ? x : x ? JSON.stringify(x) : '')).filter(Boolean).join(' ')
		: pageWords(text);
	return { uuid: null, error: `PayFast answered ${status}${said ? ': ' + said : ''}` };
}

// PayFast answers a refused form with an HTML page ("…the seller is invalid: signature: Generated
// signature does not match…"): its words, without the page round them
export function pageWords(text: string): string {
	const plain = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
	const invalid = plain.match(/is invalid:\s*(.*?)\s*(Go Back|$)/i);
	return (invalid ? invalid[1] : plain).slice(0, 300);
}

// ─── PayFast's notice (its ITN) ───
// From PayFast's developer docs (read 10 Dec): PayFast POSTs a form to notify_url (m_payment_id,
// pf_payment_id, payment_status COMPLETE or CANCELLED, amount_gross, amount_fee (negative),
// amount_net, the payer's names and email, merchant_id, …, signature) and wants 200; without it, it
// sends again at once, after 10 minutes, then at longer gaps (the test system sends once). Four
// checks before anything lands:
//   1. the signature: the fields IN THE ORDER RECEIVED, empty ones included, up to signature, each
//      url-encoded as PHP does, then &passphrase=…, MD5 (unlike the form's, which leaves blanks out);
//   2. it came from PayFast: its addresses (NOTICE_RANGES, as PayFast lists them);
//   3. the amount is the request's;
//   4. PayFast confirms it: the same string without the passphrase POSTed to /eng/query/validate
//      answers VALID.

// PayFast's addresses: the ranges its developer docs list; the 21 it added on moving to AWS in 2025
// (support.payfast.help, "Whitelisting IP addresses": 3.163.232.237 to 3.163.252.237, the third number
// counting up); and 13.245.74.88, which no PayFast page lists but which sent The Dive Club's first live
// notice (11 Dec, cf-connecting-ip; signature and amount right). The WooCommerce PayFast plugin accepts
// the same set, which PayFast confirmed to it on a support ticket (its pull request 471, Oct 2026).
export const NOTICE_RANGES = ['197.97.145.144/28', '41.74.179.192/27', '102.216.36.0/28', '102.216.36.128/28', '144.126.193.139/32',
	...Array.from({ length: 21 }, (_, i) => '3.163.' + (232 + i) + '.237/32'), '13.245.74.88/32'];

// The notice's fields in the order they came. URLSearchParams decodes as PHP's $_POST does (+ as a
// space), so re-encoding gives back what PayFast signed.
export function noticePairs(body: string): [string, string][] {
	return [...new URLSearchParams(body)];
}

// The string the notice's signature is the MD5 of (passphrase null: what validate is sent)
export function noticeSignatureBase(pairs: [string, string][], passphrase: string | null): string {
	const parts: string[] = [];
	for (const [key, value] of pairs) {
		if (key === 'signature') break;
		parts.push(key + '=' + urlencode(value));
	}
	if (passphrase && passphrase.trim() !== '') parts.push('passphrase=' + urlencode(passphrase.trim()));
	return parts.join('&');
}

export function noticeSignatureOk(pairs: [string, string][], passphrase: string): boolean {
	const sent = pairs.find(([key]) => key === 'signature')?.[1] ?? '';
	return /^[0-9a-f]{32}$/i.test(sent) && md5(noticeSignatureBase(pairs, passphrase)) === sent.toLowerCase();
}

// Where validate is asked, and what it is sent
export const validateUrl = (mode: Mode) => `https://${HOST[mode]}/eng/query/validate`;
export const validateBody = (pairs: [string, string][]) => noticeSignatureBase(pairs, null);

function ipv4(address: string): number | null {
	const m = address.trim().replace(/^::ffff:/i, '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!m) return null;
	const parts = m.slice(1).map(Number);
	if (parts.some((p) => p > 255)) return null;
	return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

// Whether an address is one of PayFast's
export function fromPayFast(address: string | null | undefined): boolean {
	const ip = address ? ipv4(address) : null;
	if (ip == null) return false;
	return NOTICE_RANGES.some((range) => {
		const [base, bits] = range.split('/');
		const start = ipv4(base)!;
		const size = 2 ** (32 - Number(bits));
		return ip >= start && ip < start + size;
	});
}

// PayFast's amount ("70.00", "-1.61") as cents; null for anything else
export function cents(text: string | null | undefined): number | null {
	const t = (text ?? '').trim();
	if (!/^-?\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
	const [whole, part = ''] = t.replace('-', '').split('.');
	const value = Number(whole) * 100 + Number((part + '00').slice(0, 2));
	return t.startsWith('-') ? -value : value;
}

// ─── PayFast's API (Check; the history in step 3's late check) ───
// From PayFast's API docs (developers.payfast.co.za/api, read 11 Dec):
//   - One address, https://api.payfast.co.za; the sandbox is the same address with ?testing=true.
//   - Every call carries four headers: merchant-id, version (v1), timestamp (ISO-8601,
//     2026-12-11T14:05:00+02:00) and signature.
//   - The signature is NOT the payment form's: every variable sent (the headers, the query and
//     the body) and the passphrase, sorted by name ALPHABETICALLY, the passphrase sorted in among
//     them as "passphrase"; blank ones left out; each value url-encoded as PHP does; joined with
//     &; MD5, lower case. "testing" is left out of it. (PayFast's own PHP code sorts the same way.
//     The docs' Node example adds the passphrase last instead, against their own words.)
//   - GET /ping answers 200 ("Payfast API" live, "API V1" on the sandbox) when the merchant ID and
//     signature are accepted, 401 "Merchant authorization failed." when not (tried 11 Dec).
//   - Errors come as { code, status, data: { response, message } }; 429 is PayFast's limit on
//     signed calls.

export const API = 'https://api.payfast.co.za';

// The time as PayFast's API wants it, in South African time: 2026-12-11T14:05:00+02:00
export function apiTimestamp(now: Date): string {
	return new Date(now.getTime() + 2 * 3600e3).toISOString().slice(0, 19) + '+02:00';
}

// The string the API's signature is the MD5 of (exported for the tests)
export function apiSignatureBase(vars: Record<string, string>, passphrase: string | null): string {
	const all: Record<string, string> = { ...vars };
	delete all.signature;
	delete all.testing;
	if (passphrase && passphrase.trim() !== '') all.passphrase = passphrase.trim();
	return Object.keys(all).sort()
		.filter((key) => all[key] != null && String(all[key]).trim() !== '')
		.map((key) => key + '=' + urlencode(String(all[key]).trim()))
		.join('&');
}

// A signed GET to PayFast's API: its address (?testing=true on the sandbox) and its headers
export function apiRequest(mode: Mode, merchantId: string, passphrase: string, path: string,
	query: Record<string, string>, now: Date): { url: string; headers: Record<string, string> } {
	const headers: Record<string, string> = { 'merchant-id': merchantId, version: 'v1', timestamp: apiTimestamp(now) };
	headers.signature = md5(apiSignatureBase({ ...headers, ...query }, passphrase));
	const search = new URLSearchParams(query);
	if (mode === 'sandbox') search.set('testing', 'true');
	const qs = search.toString();
	return { url: API + path + (qs ? '?' + qs : ''), headers };
}

// Why PayFast's API refused, in its words where it gave any, and in ours for the usual ones
export function apiRefusal(status: number, text: string): string {
	let said = '';
	try {
		const body = JSON.parse(text);
		const data = body && typeof body === 'object' ? body.data : null;
		said = [data && data.response, data && data.message, body && body.status]
			.find((x) => typeof x === 'string' && x !== '' && x !== 'failed') || '';
	} catch { said = pageWords(text); }
	said = said.trim().replace(/[.\s]+$/, '');
	if (status === 401) return 'PayFast refused the details: the merchant ID or the passphrase is wrong' + (said ? ' (' + said + ')' : '') + '.';
	if (status === 429) return 'PayFast asks us to wait a few minutes before asking again' + (said ? ' (' + said + ')' : '') + '.';
	return `PayFast answered ${status}${said ? ': ' + said : ''}.`;
}

// ─── PayFast's transaction history (the late check) ───
// GET /transactions/history?from=YYYY-MM-DD&to=YYYY-MM-DD (limit, default and most 1000; offset),
// signed as above. The docs say it answers CSV ("a comma-separated values (CSV) of required
// transactions"), headed: Date, Type, Sign, Party, Name, Description, Currency, "Funding Type",
// Gross, Fee, Net, Balance, "M Payment ID", "PF Payment ID", custom fields. A payment received is
// Type FUNDS_RECEIVED. The docs show the CSV inside { "response": … }, so either is read.

export const HISTORY_LIMIT = 1000;

export interface HistoryRow {
	body: string;            // the line as it came
	date: string;            // "2026-12-11 20:10:00", South African time
	type: string;
	party: string;           // the payer
	name: string;            // the item's name ("70 credits - The Dive Club")
	amount_gross: string;
	amount_fee: string;
	amount_net: string;
	m_payment_id: string;    // ours: the top-up's id
	pf_payment_id: string;
}

// CSV as RFC 4180 has it: commas, quotes doubled inside quotes, line breaks inside quotes
function csvRecords(text: string): { fields: string[]; line: string }[] {
	const out: { fields: string[]; line: string }[] = [];
	let fields: string[] = [], field = '', quoted = false, start = 0;
	for (let i = 0; i <= text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
			else if (c === '"') quoted = false;
			else if (c === undefined) { fields.push(field); out.push({ fields, line: text.slice(start, i) }); }
			else field += c;
		} else if (c === '"' && field === '') quoted = true;
		else if (c === ',') { fields.push(field); field = ''; }
		else if (c === '\n' || c === '\r' || c === undefined) {
			fields.push(field);
			if (fields.length > 1 || fields[0] !== '') out.push({ fields, line: text.slice(start, i) });
			if (c === '\r' && text[i + 1] === '\n') i++;
			fields = []; field = ''; start = i + 1;
		} else field += c;
	}
	return out;
}

// The history's CSV, from the body as PayFast answered it
export function historyText(body: string): string {
	try {
		const j = JSON.parse(body);
		if (typeof j === 'string') return j;
		const inner = j && (typeof j.response === 'string' ? j.response : j.data && typeof j.data.response === 'string' ? j.data.response : null);
		if (inner != null) return inner;
	} catch { /* not JSON: the CSV itself */ }
	return body;
}

// Every row, by the header's names; null when the header is not PayFast's (so nothing is guessed)
export function historyRows(body: string): HistoryRow[] | null {
	const records = csvRecords(historyText(body).trim());
	if (!records.length) return [];
	const head = records[0].fields.map((h) => h.trim().toLowerCase());
	const at = (name: string) => head.indexOf(name);
	const col = { date: at('date'), type: at('type'), party: at('party'), name: at('name'), gross: at('gross'), fee: at('fee'),
		net: at('net'), m: at('m payment id'), pf: at('pf payment id') };
	if (col.date < 0 || col.type < 0 || col.gross < 0 || col.m < 0 || col.pf < 0) return null;
	const get = (f: string[], i: number) => (i < 0 ? '' : (f[i] ?? '').trim());
	return records.slice(1).map(({ fields: f, line }) => ({
		body: line, date: get(f, col.date), type: get(f, col.type), party: get(f, col.party), name: get(f, col.name),
		amount_gross: get(f, col.gross), amount_fee: get(f, col.fee), amount_net: get(f, col.net),
		m_payment_id: get(f, col.m), pf_payment_id: get(f, col.pf),
	}));
}
