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
