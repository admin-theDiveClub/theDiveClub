// The shop's Pay R… (Payments Stage 2, pay in one step; docs/systems/payments.md, "Paying for an
// order"): short of credits, where the club takes payments online, the checkout's button reads
// Pay R… for what is short, with what comes from the credits under it, and no Add credits.
//   player   a cola (20 credits) in the cart with 5 credits: Pay R15, "5 from your credits.";
//            Pay R15 places the order as 'online' and opens the payment card on its top-up; with
//            Card or Instant EFT chosen there (Apple Pay and more is lit first), it goes on to PayFast (its own page here: localhost is not https). Then the payment card
//            paid for the order (Order placed, its words), and the order card waiting for its
//            payment (Waiting for payment, Try again · R15, Cancel order, no QR). The cola is
//            taken out of the cart again at the end.
// Handed to the page here (preload), as the local copy has no payment account and its edge
// functions are not served: the balance (5), paying online offered, tdc_place_order's answer (an
// order waiting, never written) and the payments function's answer (its pop-up is not used on http). Nothing is
// posted to PayFast (the form's submit is caught).

const ORDER = '00000000-0000-4000-8000-0000000000b1';
const TOP_UP = '00000000-0000-4000-8000-0000000000b2';
const preload = () => `(() => {
	const topUp = { id: '${TOP_UP}', credits: 15, pay_cents: 1500, state: 'waiting', online: true, venue_id: null,
		for: { kind: 'order', order_id: '${ORDER}', name: 'D7', fee: 20, result: null, words: null } };
	const order = { id: '${ORDER}', venue_name: 'The Dive Club', venue_picture_path: null, label: 'D7', status: 'waiting', state: 'waiting',
		pay_with: 'credits', paid_at: null, total_credits: 20, cents_per_credit: 100, pay_cents: 2000, collect_by: null, cancelled_at: null,
		placed_at: new Date().toISOString(), can_cancel: true, top_up: topUp,
		lines: [{ product_id: null, name: 'Page check cola', price_credits: 20, qty: 1, collect: 'bar' }] };
	window.__pcOrder = order;
	const json = (x) => Promise.resolve(new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } }));
	const real = window.fetch.bind(window);
	window.fetch = (input, init) => {
		const url = String(input && input.url || input);
		if (url.includes('/rpc/tdc_my_credit_balance')) return json(5);
		if (url.includes('/rpc/tdc_payment_offer')) return json({ online: true, testing: false, minimum_cents: 500 });
		if (url.includes('/rpc/tdc_place_order')) { window.__pcPlaced = JSON.parse(init.body); return json(order); }
		if (url.includes('/rpc/tdc_my_order')) return json(order);
		if (url.includes('/functions/v1/payments/start')) { window.__pcStart = JSON.parse(init.body); return json({
			top_up: topUp, mode: 'live', uuid: 'page-check-uuid', onsite_error: null,
			engine: 'https://page-check.invalid/onsite/engine.js', process: 'https://page-check.invalid/eng/process',
			fields: { merchant_id: '1', amount: '15.00', signature: 'x' }
		}); }
		return real(input, init);
	};
	HTMLFormElement.prototype.submit = function () { window.__pcPosted = this.action; };
})();`;

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = await fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const sheet = () => $('dialog.shop-sheet[open]');
const cart = () => $('dialog.shop-cart[open]');
const payCard = () => $('dialog.pay-card[open]');
const orderCard = () => $('dialog.shop-order[open]');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	preload,
	path: '/shop/',
	as: ['player'],
	ready: 'document.querySelectorAll("#shop-cats > *").length > 0 && typeof TDCPay !== "undefined" && typeof TDCOrder !== "undefined"',
	steps: () => [
		step('a cola into the cart', `
			// A category of one product opens on the product itself
			let found = false;
			for (const c of [...document.querySelectorAll('#shop-cats .shop-cat')].filter((x) => x.querySelector('.shop-cat-name'))) {
				c.click();
				if (!(await until(sheet, 3000))) return 'the sheet did not open';
				await sleep(700);
				const item = [...sheet().querySelectorAll('.shop-item')].find((i) => /Page check cola/.test(i.textContent));
				if (item) { item.click(); await sleep(800); }
				if (sheet().querySelector('.shop-prod-go') && /Page check cola/.test(sheet().textContent)) { found = true; break; }
				sheet().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600);
			}
			if (!found) return 'no Page check cola in any category';
			sheet().querySelector('.shop-prod-go').click(); await quiet();
			if (!(await until(() => !$('#shop-cartbar').hidden, 5000))) return 'the cart bar did not show';
			if (sheet()) { sheet().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600); }
			return null;`),
		step('short of credits: Pay R15, 5 from your credits', `
			$('#shop-cartbar').click();
			if (!(await until(() => cart() && /^Pay R/.test(cart().querySelector('.btn-primary:not([hidden])') ? [...cart().querySelectorAll('.btn-primary')].pop().textContent : ''), 6000))) {
				return 'the button reads ' + (cart() ? [...cart().querySelectorAll('.btn-primary')].pop().textContent : 'nothing (no cart)');
			}
			const go = [...cart().querySelectorAll('.btn-primary')].pop();
			if (go.textContent !== 'Pay R15') return 'the button reads ' + go.textContent;
			if (go.disabled) return 'Pay R15 is not pressable';
			const said = cart().querySelector('.shop-pay-said').textContent;
			if (said !== '5 from your credits.') return 'the note reads ' + said;
			return cart().querySelector('.shop-add-credits').hidden ? null : 'Add credits is still offered';`, { wait: 600, shot: { of: 'dialog.shop-cart[open]' } }),
		step('Pay R15: placed online, the payment card on its top-up', `
			[...cart().querySelectorAll('.btn-primary')].pop().click();
			if (!(await until(() => window.__pcPlaced, 5000))) return 'tdc_place_order was not called';
			if (window.__pcPlaced.p_pay_with !== 'online') return 'placed as ' + window.__pcPlaced.p_pay_with;
			// The payment card asks the way first (Apple Pay and more lit): Card or Instant EFT, the pop-up
			const pc = await until(() => payCard() && payCard().querySelector('.pay-ways:not([hidden])'), 5000);
			if (!pc) return 'the payment card did not offer its ways';
			if (window.__pcStart) return 'it started before a way was chosen';
			[...payCard().querySelectorAll('.pay-ways .cc-way')].find((b) => b.querySelector('.cc-way-words').firstChild.textContent === 'Card or Instant EFT').click();
			await sleep(200);
			[...payCard().querySelectorAll('button.btn-primary')].find((b) => !b.hidden).click();
			if (!(await until(() => window.__pcStart, 5000))) return 'the payment did not start';
			if (window.__pcStart.top_up_id !== '${TOP_UP}') return 'started ' + JSON.stringify(window.__pcStart);
			if (!(await until(() => window.__pcPosted, 5000))) return 'nothing went to PayFast';
			if (!(await until(() => !cart(), 3000))) return 'the cart is still open';
			const lines = [...payCard().querySelectorAll('.cc-line')].map((l) => l.textContent).join(' / ');
			return lines === 'Order D720 credits / 15 credits · The Dive ClubR15' ? null : 'the card\\'s lines read ' + lines;`, { wait: 400, shot: { of: 'dialog.pay-card[open]' } }),
		step('paid: Order placed, with its words', `
			payCard().classList.remove('is-locked');
			const o = window.__pcOrder;
			TDCPay.resume(Object.assign({}, o.top_up, { state: 'paid', for: Object.assign({}, o.top_up.for, { result: 'paid', words: 'Order D7 placed: 20 credits. Show it when you collect.' }) }), { venue: 'The Dive Club' });
			await sleep(400);
			const t = payCard().querySelector('h2').textContent, pill = payCard().querySelector('.cc-state').textContent, said = payCard().querySelector('.pay-said').textContent;
			if (t !== 'Order placed') return 'the title reads ' + t;
			if (pill !== 'Paid') return 'the pill reads ' + pill;
			return /Order D7 placed/.test(said) ? null : 'the words read ' + said;`, { wait: 400, shot: { of: 'dialog.pay-card[open]' } }),
		step('the order card waiting for its payment', `
			[...payCard().querySelectorAll('button')].find((b) => b.textContent === 'Done').click();
			await sleep(600);
			TDCOrder.open(window.__pcOrder);
			if (!(await until(orderCard, 3000))) return 'the order card did not open';
			await sleep(500);
			const pill = orderCard().querySelector('.so-state').textContent;
			if (pill !== 'Waiting for payment') return 'the pill reads ' + pill;
			const buttons = [...orderCard().querySelectorAll('button.btn')].filter((b) => !b.hidden).map((b) => b.textContent).join(' / ');
			if (buttons !== 'Try again · R15 / Cancel order / Done') return 'the buttons read ' + buttons;
			if (!orderCard().querySelector('.so-qr').hidden) return 'a QR shows for an order staff cannot see yet';
			return orderCard().querySelector('.so-steps').hidden ? null : 'the steps show';`, { wait: 400, shot: { of: 'dialog.shop-order[open]' } }),
		step('the cola out of the cart again', `
			[...orderCard().querySelectorAll('button')].find((b) => b.textContent === 'Done').click(); await sleep(600);
			$('#shop-cartbar').click(); await sleep(900);
			if (!cart()) return 'the cart did not open';
			cart().querySelector('.shop-step').click(); await quiet();
			if (!(await until(() => $('#shop-cartbar').hidden, 5000))) return 'the cart still holds something';
			cart().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600); return null;`),
	],
};
