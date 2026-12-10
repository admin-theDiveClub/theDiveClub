// PayFast's code, tested in Node: npm run test:edge (tools/edge-tests loads the TypeScript).
// The signatures here match an implementation written apart from this one (Python's quote_plus
// and md5). PayFast's own test system has not yet accepted one: its shared test merchant refuses
// its documented passphrase, so that proof waits for UV's own sandbox account (tools/pay-tunnel).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
	urlencode, md5, rand, formSignatureBase, paymentFields, formBody, onsiteUuid, urls, FIELD_ORDER,
	noticePairs, noticeSignatureBase, noticeSignatureOk, validateBody, validateUrl, fromPayFast, cents,
} from './payfast.ts';
import { NOTICE, NOTICE_BASE } from './payfast.fixtures.ts';

test('urlencode is PHP urlencode: + for a space, upper-case hex, ! * ( ) ~ \' encoded', () => {
	assert.equal(urlencode('70 credits - The Dive Club'), '70+credits+-+The+Dive+Club');
	assert.equal(urlencode("Ann's (big) win!*~"), 'Ann%27s+%28big%29+win%21%2A%7E');
	assert.equal(urlencode('https://x.org/a?b=c&d'), 'https%3A%2F%2Fx.org%2Fa%3Fb%3Dc%26d');
	assert.equal(urlencode('é'), '%C3%A9');
	assert.equal(urlencode('a_b.c-d'), 'a_b.c-d');
});

test('rand gives two decimals from whole cents, and refuses anything else', () => {
	assert.equal(rand(7000), '70.00');
	assert.equal(rand(505), '5.05');
	assert.equal(rand(1), '0.01');
	assert.throws(() => rand(70.5));
	assert.throws(() => rand(-100));
});

test('the signature base follows the documented order, leaves blanks out, passphrase last', () => {
	const base = formSignatureBase({
		amount: '70.00', merchant_key: 'k', merchant_id: '1', item_name: 'A b', name_first: '  ', email_address: ' a@b.co ',
	}, 'pass phrase');
	assert.equal(base, 'merchant_id=1&merchant_key=k&email_address=a%40b.co&amount=70.00&item_name=A+b&passphrase=pass+phrase');
	// No passphrase: nothing added
	assert.equal(formSignatureBase({ merchant_id: '1' }, null), 'merchant_id=1');
	assert.equal(formSignatureBase({ merchant_id: '1' }, ''), 'merchant_id=1');
});

test('md5 is plain hex MD5', () => {
	assert.equal(md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
});

const sample = {
	merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: 'stand-in pass',
	notifyUrl: 'https://db.example.org/functions/v1/payments/notice',
	returnUrl: 'https://example.org/shop/?topup=abc', cancelUrl: 'https://example.org/shop/?topup=abc&cancelled=1',
	paymentId: '6c1d0a9e-1111-4222-8333-944455556666', amountCents: 7000, itemName: '70 credits - The Dive Club',
	firstName: 'Ann', lastName: '', email: 'ann@example.org',
};

test('paymentFields: the fields in order, blanks left out, signed over themselves', () => {
	const f = paymentFields(sample);
	const keys = Object.keys(f);
	assert.equal(keys.at(-1), 'signature');
	assert.deepEqual(keys.slice(0, -1), FIELD_ORDER.filter((k) => keys.includes(k)));
	assert.equal(f.name_last, undefined);
	assert.equal(f.amount, '70.00');
	const { signature, ...rest } = f;
	const base = Object.entries(rest).map(([k, v]) => k + '=' + urlencode(v)).join('&') + '&passphrase=stand-in+pass';
	assert.equal(signature, createHash('md5').update(base).digest('hex'));
	// The form body is the same pairs, signature included
	assert.equal(formBody(f), base.replace('&passphrase=stand-in+pass', '') + '&signature=' + signature);
});

test('paymentFields keeps PayFast\'s 100-character limits', () => {
	const f = paymentFields({ ...sample, itemName: 'x'.repeat(150), firstName: 'y'.repeat(150) });
	assert.equal(f.item_name.length, 100);
	assert.equal(f.name_first.length, 100);
});

test('onsiteUuid reads the uuid, or says why not', () => {
	assert.deepEqual(onsiteUuid(200, '{"uuid":"2b6a6b9e-6d0d-4f0b-a1d5-3c4b5a697887"}'), { uuid: '2b6a6b9e-6d0d-4f0b-a1d5-3c4b5a697887', error: null });
	const bad = onsiteUuid(400, '{"code":400,"status":"failed","data":{"response":"Generated signature does not match submitted signature."}}');
	assert.equal(bad.uuid, null);
	assert.match(bad.error, /^PayFast answered 400: .*signature does not match/);
	assert.equal(onsiteUuid(502, '<html>Bad gateway</html>').error, 'PayFast answered 502: Bad gateway');
	// PayFast's refusal page, as the test system sent it on 10 Dec
	const page = '<!doctype html><html><head><title>PayFast - Engine</title><style>p{}</style></head><body><h1>Error: 400 Bad Request</h1>'
		+ '<p>Unfortunately we could not process your transaction. The following information provided by the seller is invalid:</p>'
		+ '<ul><li>signature: Generated signature does not match submitted signature.</li></ul><a>Go Back</a></body></html>';
	assert.equal(onsiteUuid(400, page).error, 'PayFast answered 400: signature: Generated signature does not match submitted signature.');
	assert.equal(onsiteUuid(200, '{"uuid":"not a uuid!"}').uuid, null);
});

test('the addresses: sandbox and live hosts', () => {
	assert.equal(urls('sandbox').onsite, 'https://sandbox.payfast.co.za/onsite/process');
	assert.equal(urls('live').onsite, 'https://www.payfast.co.za/onsite/process');
	assert.equal(urls('live').process, 'https://www.payfast.co.za/eng/process');
});


test('a notice is signed over its fields in the order received, empty ones included, up to signature', () => {
	const pairs = noticePairs(NOTICE);
	assert.equal(pairs[3][1], '70 credits - The Dive Club');
	assert.equal(noticeSignatureBase(pairs, 'stand-in pass'), NOTICE_BASE + '&passphrase=stand-in+pass');
	assert.equal(noticeSignatureOk(pairs, 'stand-in pass'), true);
	assert.equal(noticeSignatureOk(pairs, 'another pass'), false, 'another passphrase');
	assert.equal(noticeSignatureOk(noticePairs(NOTICE.replace('70.00', '7.00')), 'stand-in pass'), false, 'a changed amount');
	assert.equal(noticeSignatureOk(noticePairs(NOTICE.replace('&custom_str1=', '')), 'stand-in pass'), false, 'an empty field left out');
	const moved = noticePairs(NOTICE);
	[moved[0], moved[1]] = [moved[1], moved[0]];
	assert.equal(noticeSignatureOk(moved, 'stand-in pass'), false, 'the fields in another order');
	assert.equal(noticeSignatureOk(noticePairs(NOTICE_BASE), 'stand-in pass'), false, 'no signature');
	// Fields after the signature are not signed (PayFast's own code stops there)
	assert.equal(noticeSignatureOk(noticePairs(NOTICE + '&extra=1'), 'stand-in pass'), true);
	assert.equal(noticeSignatureOk(noticePairs(NOTICE.replace(/[0-9a-f]{32}$/, (h) => h.toUpperCase())), 'stand-in pass'), true, 'hex in either case');
});

test("validate is sent the signed string without the passphrase, to the mode's host", () => {
	assert.equal(validateBody(noticePairs(NOTICE)), NOTICE_BASE);
	assert.equal(validateUrl('sandbox'), 'https://sandbox.payfast.co.za/eng/query/validate');
	assert.equal(validateUrl('live'), 'https://www.payfast.co.za/eng/query/validate');
});

test("PayFast's addresses: each range's ends, and just outside them", () => {
	for (const ip of ['197.97.145.144', '197.97.145.159', '41.74.179.192', '41.74.179.223', '102.216.36.0', '102.216.36.15',
		'102.216.36.128', '102.216.36.143', '144.126.193.139', '::ffff:197.97.145.150', ' 41.74.179.200 ']) {
		assert.equal(fromPayFast(ip), true, ip);
	}
	for (const ip of ['197.97.145.143', '197.97.145.160', '41.74.179.191', '41.74.179.224', '102.216.36.16', '102.216.36.127',
		'102.216.36.144', '144.126.193.138', '144.126.193.140', '10.0.0.1', '127.0.0.1', '2001:db8::1', '197.97.145.300', '', null, undefined]) {
		assert.equal(fromPayFast(ip as string), false, String(ip));
	}
});

test("cents reads PayFast's amounts", () => {
	assert.equal(cents('70.00'), 7000);
	assert.equal(cents('-1.61'), -161);
	assert.equal(cents('68.39'), 6839);
	assert.equal(cents('70'), 7000);
	assert.equal(cents('70.5'), 7050);
	assert.equal(cents('0.07'), 7);
	assert.equal(cents(' 5.00 '), 500);
	for (const bad of ['', 'abc', '1.234', '1,00', '1e3', null, undefined]) assert.equal(cents(bad as string), null, String(bad));
});
