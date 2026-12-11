// Apple Pay and more on the Add credits card (UV, 11 Dec; docs/systems/payments.md, "Paying
// online"): PayFast's pop-up has no Apple Pay, so Checkout offers first, on every device, an
// Apple Pay and more row that sends the payment to PayFast's own page, which holds every way it
// offers; Card or Instant EFT (the pop-up) under it.
//   player   Checkout shows Apple Pay and more (chosen), Card or Instant EFT and Pay at the club;
//            Pay goes to PayFast's own page though PayFast gave a pop-up, and the request is kept
//            for Try again.
//   player2  Apple Pay stood in (ApplePaySession, as Safari on an iPhone): the same ways, in the
//            same order; Card or Instant EFT can be chosen.
// Handed to the page here (preload), as the local copy has no payment account and its edge
// functions are not served: paying online offered at the venue (tdc_payment_offer), and the
// payments function's answer with a pop-up's uuid. Nothing is posted to PayFast (the form's
// submit is caught) and nothing is written.

const TOP_UP = '00000000-0000-4000-8000-0000000000a1';
const preload = (seed, visitor) => `(() => {
	${visitor === 'player2' ? 'window.ApplePaySession = { canMakePayments: () => true };' : ''}
	const json = (x) => Promise.resolve(new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } }));
	const real = window.fetch.bind(window);
	window.fetch = (input, init) => {
		const url = String(input && input.url || input);
		if (url.includes('/rpc/tdc_payment_offer')) return json({ online: true, testing: false, minimum_cents: 500 });
		if (url.includes('/functions/v1/payments/start')) return json({
			top_up: { id: '${TOP_UP}', credits: 100, pay_cents: 10000, state: 'waiting', online: true },
			mode: 'live', uuid: 'page-check-uuid', onsite_error: null,
			engine: 'https://page-check.invalid/onsite/engine.js', process: 'https://page-check.invalid/eng/process',
			fields: { merchant_id: '1', amount: '100.00', signature: 'x' }
		});
		return real(input, init);
	};
	HTMLFormElement.prototype.submit = function () { window.__pcPosted = this.action; };
})();`;

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = await fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const cc = () => $('dialog.cc[open]:not(.pay-card)');
const words = (b) => b.querySelector('.cc-way-words').firstChild.textContent;
const ways = () => [...cc().querySelectorAll('.cc-way')].filter((b) => !b.hidden).map(words);
const chosen = () => { const b = cc().querySelector('.cc-way.is-on'); return b ? words(b) : ''; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const checkout = step('Checkout', `
	TDCCredits.open();
	if (!(await until(() => cc() && !cc().querySelector('.btn-primary').disabled))) return 'the Add credits card did not open with its prices';
	[...cc().querySelectorAll('button')].find((b) => b.textContent === 'Checkout').click();
	return (await until(() => cc().querySelector('.cc-pay-go') && cc().querySelector('.cc-pay-go').offsetParent)) ? null : 'Checkout did not show';`,
{ wait: 600, shot: { of: 'dialog.cc[open]' } });

export default {
	db: 'local',
	preload,
	path: () => '/',
	as: ['player', 'player2'],
	ready: 'typeof TDCCredits !== "undefined" && typeof TDCPay !== "undefined"',
	steps: (seed, visitor) => visitor === 'player' ? [
		checkout,
		step('three ways, Apple Pay and more first and chosen', `
			const w = ways().join(' / ');
			if (w !== 'Apple Pay and more / Card or Instant EFT / Pay at the club') return 'the ways read ' + w;
			if (chosen() !== 'Apple Pay and more') return 'chosen: ' + chosen();
			const go = cc().querySelector('.cc-pay-go').textContent;
			return /^Pay R/.test(go) ? null : 'the button reads ' + go;`, { wait: 300, shot: { of: 'dialog.cc[open]' } }),
		step('Pay: PayFast\'s own page, not the pop-up', `
			cc().querySelector('.cc-pay-go').click();
			if (!(await until(() => window.__pcPosted, 6000))) return 'nothing was posted to PayFast\\'s own page';
			if (window.__pcPosted !== 'https://page-check.invalid/eng/process') return 'posted to ' + window.__pcPosted;
			if ([...document.scripts].some((s) => s.src.includes('page-check.invalid'))) return 'PayFast\\'s pop-up was loaded as well';
			return sessionStorage.getItem('tdc-pay-own-page') === '${TOP_UP}' ? null : 'the request was not kept for Try again';`),
	] : [
		checkout,
		step('the same ways on an iPhone', `
			const w = ways().join(' / ');
			if (w !== 'Apple Pay and more / Card or Instant EFT / Pay at the club') return 'the ways read ' + w;
			return chosen() === 'Apple Pay and more' ? null : 'chosen: ' + chosen();`),
		step('Card or Instant EFT chosen', `
			[...cc().querySelectorAll('.cc-way')].find((b) => words(b) === 'Card or Instant EFT').click();
			await sleep(200);
			return chosen() === 'Card or Instant EFT' ? null : 'chosen: ' + chosen();`, { wait: 300, shot: { of: 'dialog.cc[open]' } }),
	],
};
