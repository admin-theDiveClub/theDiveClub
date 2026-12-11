// The Add credits card (UV, 24 Nov; docs/design/shop.md, Stage 1; canvas artboard 2).
// One card over whatever page you are on, never leaving it, in three steps:
//   1. Amount: a typed number and a slider kept in step, discount ticks lit as
//      they are passed (none while the owner has set none), the price in rand.
//   2. Checkout: the order, who it is for, the ways to pay. Card or Instant EFT
//      (PayFast) where the venue's payment account takes payments from you
//      (tdc_payment_offer; Payments Stage 1, 10 Dec), chosen first when it does:
//      Pay R… closes this card and opens the payment card (scripts/pay.js).
//      Elsewhere it says Coming soon. Apple Pay under it, on the same terms,
//      only where the device can pay with it (UV, 11 Dec): PayFast's pop-up
//      has no Apple Pay, so it goes to PayFast's own page, where it has.
//      Pay at the club always works.
//   3. The code: a 4-character code and a QR, Waiting for payment, until staff
//      confirm the money came in. The card asks every few seconds while it is
//      open and says so the moment the credits land.
// The QR is a link to /staff/top-ups/?code=…, so staff scan it with the phone's
// own camera (DECISIONS 24 Nov, "The top-up QR is a link to the staff page").
//
// Loaded on every page by layout.html; opened by the profile menu's balance
// (nav.js) and the profile's Credits section:
//   TDCCredits.open()              at the amount
//   TDCCredits.open({ topUp })     straight to that request's code (one paid
//                                  online: the payment card, TDCPay.resume)
// When a request is made and when its credits land it fires a window event,
// tdc:credits-changed, so whatever shows a balance or a request reads again. The prices and the sums are the database's
// (migration 20261124112328): the page only previews them, and the code step
// shows what the request was saved with.
// Pricing, for the venue's owner or an admin (8 Dec; docs/design/new-ui.md §6):
// a Pricing button under the amount turns the card to a fourth screen: what a
// credit costs in rand, the discount steps as ticks dragged along the slider
// (each with its percent, a cross to take it off, + to add one), and the
// slider's own range. Kept on Save by tdc_set_credit_prices, which checks all
// of it again and refuses in words; the card then reads the prices again and
// goes back to the amount. The pricing half of /staff/credits/ until then.
// Styles: stylesheets/credits-card.css; tokens --cc-* in variables.css.

const TDCCredits = (() => {
	const AREA = 'Credits';
	const POLL_MS = 4000;
	const AVATAR_BUCKET = 'player-avatars';

	let dlg = null;
	let els = null;
	let venues = [];
	let venueId = null;
	let prices = null;
	let me = null;
	let topUp = null;      // the request on the code step
	let pollTimer = null;
	let opening = 0;       // only the latest open draws
	let roles = null;      // the venues I work at and as what, read once a visit (who may set the prices)
	let draft = null;      // the pricing being changed: { tiers: [{ at, pct }] }, the rest in its boxes
	let offer = null;      // the venue's: is paying online offered to me (tdc_payment_offer), null until read
	let way = 'club';      // Checkout's chosen way: 'online', 'apple' or 'club'

	// ─── Small builders ───
	function el(tag, cls, text) {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text != null) n.textContent = text;
		return n;
	}
	const SVG_NS = 'http://www.w3.org/2000/svg';
	// A stroke icon from path strings (decoration only; the words say what it is).
	function icon(paths) {
		const s = document.createElementNS(SVG_NS, 'svg');
		s.setAttribute('viewBox', '0 0 24 24');
		s.setAttribute('fill', 'none');
		s.setAttribute('stroke', 'currentColor');
		s.setAttribute('stroke-width', '2');
		s.setAttribute('stroke-linecap', 'round');
		s.setAttribute('stroke-linejoin', 'round');
		s.setAttribute('aria-hidden', 'true');
		for (const d of paths) {
			const p = document.createElementNS(SVG_NS, 'path');
			p.setAttribute('d', d);
			s.appendChild(p);
		}
		return s;
	}
	const ICON = {
		close: ['M6 6l12 12', 'M18 6L6 18'],
		back: ['M15 5l-7 7 7 7'],
		card: ['M3 6h18v12H3z', 'M3 10h18'],
		eft: ['M4 10l8-5 8 5', 'M5 10v8', 'M19 10v8', 'M9 10v8', 'M15 10v8', 'M3 20h18'],
		club: ['M3 10l9-6 9 6v10H3z', 'M9 20v-6h6v6'],
		phone: ['M7 3h10v18H7z', 'M11 18h2'],
		scan: ['M4 9V4h5', 'M15 4h5v5', 'M20 15v5h-5', 'M9 20H4v-5', 'M9 9h2v2H9z', 'M13 13h2v2h-2z']
	};

	// The payment providers' logos (UV, 11 Dec: each payment button holds the logos of what it
	// opens), small logos under the way's words, no pill around them, none on both (UV, 11 Dec).
	// Card or Instant EFT, PayFast's pop-up: the cards and Instant EFT (UV: "just the Instant EFT
	// and card logos"). Apple Pay and more, PayFast's own page, which lists every method enabled on
	// the account: the rest of them (UV: "all the options enabled", from the account's list). Files
	// in /resources/payments/ (docs/systems/payments.md, "The ways' logos"); Instant EFT and Scan to
	// Pay drawn here (DRAWN).
	// Each logo is drawn in the site's green (the file as a mask; UV, 11 Dec: "green rather than
	// grey"), so it reads in both themes; Mastercard's file is its one-colour form. Maestro, whose
	// mark is Mastercard's shape, is drawn here: one grey circle and one green (UV, 11 Dec). Each:
	// file, name, width over height, one colour (false: the file shown as it is). A one-colour logo's
	// file is written again in credits-card.css (.cc-mark-<key>), never handed in through a variable:
	// on an iPhone that drew nothing for a frame at every step of the light.
	const MARKS = {
		visa: ['/resources/payments/visa.svg', 'Visa', 24 / 7.75, true],
		mastercard: ['/resources/payments/mastercard.svg', 'Mastercard', 32 / 20, true],
		amex: ['/resources/payments/amex.svg', 'American Express', 1, true],
		googlepay: ['/resources/payments/googlepay.svg', 'Google Pay', 24 / 9.53, true],
		samsungpay: ['/resources/payments/samsungpay.svg', 'Samsung Pay', 24 / 10.77, true],
		applepay: ['/resources/payments/applepay.svg', 'Apple Pay', 24 / 15.36, true],
		snapscan: ['/resources/payments/snapscan.svg', 'SnapScan', 144.3 / 30, true],
		zapper: ['/resources/payments/zapper.png', 'Zapper', 217 / 59, true]
	};
	const DRAWN = { eft: [ICON.eft, 'Instant EFT'], scan: [ICON.scan, 'Scan to Pay'] };
	const WAY_MARKS = {
		card: ['visa', 'mastercard', 'maestro', 'amex', 'eft'],
		apple: ['applepay', 'googlepay', 'samsungpay', 'scan', 'snapscan', 'zapper']
	};
	function marksOf(keys) {
		const box = el('span', 'cc-way-marks');
		for (const k of keys) {
			if (k === 'maestro') {
				const m = document.createElementNS(SVG_NS, 'svg');
				m.setAttribute('viewBox', '0 0 32 20');
				m.setAttribute('class', 'cc-mark cc-mark-maestro');
				m.setAttribute('role', 'img');
				m.setAttribute('aria-label', 'Maestro');
				for (const [cx, cls] of [[10, 'cc-maestro-grey'], [22, 'cc-maestro-green']]) {
					const c = document.createElementNS(SVG_NS, 'circle');
					c.setAttribute('cx', cx);
					c.setAttribute('cy', 10);
					c.setAttribute('r', 10);
					c.setAttribute('class', cls);
					m.append(c);
				}
				box.append(m);
				continue;
			}
			if (DRAWN[k]) {
				const drawn = el('span', 'cc-mark cc-mark-drawn');
				drawn.append(icon(DRAWN[k][0]), document.createTextNode(DRAWN[k][1]));
				box.append(drawn);
				continue;
			}
			const [src, name, ratio, mono] = MARKS[k];
			if (mono) {
				const m = el('span', 'cc-mark cc-mark-mono cc-mark-' + k);
				m.setAttribute('role', 'img');
				m.setAttribute('aria-label', name);
				m.style.aspectRatio = String(ratio);
				box.append(m);
				continue;
			}
			const img = el('img', 'cc-mark');
			img.src = src;
			img.alt = name;
			img.decoding = 'async';
			box.append(img);
		}
		return box;
	}
	// A way to pay, chosen as a radio button: its icon, its words (and its providers' logos under
	// them: marks, a WAY_MARKS key), a small line; the chosen one filled (UV, 11 Dec). Shared with the payment card's Apple Pay
	// and more and Card or Instant EFT (pay.js; Payments Stage 2)
	function wayButton(paths, words, marks) {
		const b = el('button', 'cc-way');
		b.type = 'button';
		b.setAttribute('role', 'radio');
		b.dataset.noDots = '';
		const small = el('small');
		const said = el('span', 'cc-way-words', words);
		if (marks) said.append(marksOf(WAY_MARKS[marks]));
		b.append(icon(paths), said, small);
		return [b, small];
	}

	function rand(cents) {
		const r = cents / 100;
		return 'R ' + (cents % 100 ? r.toFixed(2) : String(r));
	}
	function credits(n) { return n + (n === 1 ? ' credit' : ' credits'); }

	// The database's sums, previewed (tdc_top_up_quote): the biggest discount
	// whose step is reached, money off, rounded to the cent.
	function quote(n) {
		let pct = 0;
		for (const t of prices.tiers || []) if (n >= t.at) pct = Math.max(pct, t.pct);
		const gross = n * prices.cents_per_credit;
		return { pct, gross, pay: gross - Math.round(gross * pct / 100) };
	}

	// Pulled onto the slider: inside the range and on a step.
	function onSlider(n) {
		const { min_credits: min, max_credits: max, step_credits: step } = prices;
		if (!Number.isFinite(n)) return min;
		const s = Math.round((n - min) / step) * step + min;
		return Math.min(max, Math.max(min, s));
	}

	function until(iso) {
		const d = new Date(iso);
		return 'Until ' + d.toLocaleDateString(undefined, { weekday: 'short' }) + ' '
			+ d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
	}

	// ─── The card, built once ───
	function build() {
		dlg = el('dialog', 'cc');
		dlg.setAttribute('aria-labelledby', 'cc-title');
		dlg.dataset.pull = 'off';   // a drag on the card never reloads the page under it

		const head = el('div', 'cc-head');
		const back = el('button', 'cc-icon');
		back.type = 'button';
		back.setAttribute('aria-label', 'Back');
		back.append(icon(ICON.back));
		const title = el('h2', null, 'Add credits');
		title.id = 'cc-title';
		// Opening focuses the title, not Close (a ring on it) or the amount (the keyboard).
		title.tabIndex = -1;
		title.autofocus = true;
		const close = el('button', 'cc-icon');
		close.type = 'button';
		close.setAttribute('aria-label', 'Close');
		close.append(icon(ICON.close));
		head.append(back, title, close);

		// A venue to choose only once more than one sells credits.
		const venueField = el('div', 'field cc-venue');
		const venueLabel = el('label', null, 'Venue');
		venueLabel.htmlFor = 'cc-venue';
		const venueSel = el('select');
		venueSel.id = 'cc-venue';
		venueField.append(venueLabel, venueSel);

		// 1. The amount
		const amountStep = el('section');
		const amountBox = el('label', 'cc-amount');
		const amount = el('input');
		amount.type = 'number';
		amount.inputMode = 'numeric';
		amount.dataset.control = 'none';   // the big number, not a stepper
		amount.setAttribute('aria-label', 'Credits to buy');
		amountBox.append(amount, el('span', 'cc-amount-unit', 'credits'));
		const slider = el('div', 'cc-slider');
		const range = el('input', 'cc-range');
		range.type = 'range';
		range.dataset.pull = 'off';
		range.setAttribute('aria-label', 'Credits slider');
		const ticks = el('div', 'cc-ticks');
		slider.append(range, ticks);
		const sum = el('div', 'cc-sum');
		const save = el('span', 'cc-save');
		const price = el('span', 'cc-price');
		sum.append(save, price);
		const toPay = el('button', 'btn btn-primary', 'Checkout');
		toPay.type = 'button';
		const ways = el('div', 'cc-ways');
		const chip = (paths, words, on) => {
			const c = el('span', 'cc-chip' + (on ? ' is-on' : ''));
			c.append(icon(paths), words);
			return c;
		};
		const chipCard = chip(ICON.card, 'Card');
		const chipEft = chip(ICON.eft, 'Instant EFT');
		ways.append(chipCard, chipEft, chip(ICON.club, 'At the club', true));
		// For the venue's owner or an admin: the prices themselves (openPricing)
		const pricing = el('button', 'btn btn-secondary btn-sm cc-pricing-open', 'Pricing');
		pricing.type = 'button';
		pricing.dataset.noDots = '';
		pricing.hidden = true;
		amountStep.append(amountBox, slider, sum, toPay, ways, pricing);

		// 2. Checkout
		const payStep = el('section');
		const lines = el('div', 'cc-lines');
		const who = el('div', 'cc-who');
		const whoPic = el('span', 'cc-who-pic');
		const whoName = el('span', 'cc-who-name');
		// "Receipt to …" (shop Stage 5), only while the Credits added email is on.
		const whoMail = el('span', 'cc-who-mail');
		whoMail.hidden = true;
		const whoText = el('span', 'cc-who-text');
		whoText.append(whoName, whoMail);
		who.append(whoPic, whoText);
		// The ways, chosen like radio buttons (drawWays). Apple Pay and more first, on every device:
		// PayFast's own page, which holds every way it offers; Card or Instant EFT, its pop-up, under it
		// (UV, 11 Dec)
		const [wayApple, wayAppleSaid] = wayButton(ICON.phone, 'Apple Pay and more', 'apple');
		const [wayOnline, wayOnlineSaid] = wayButton(ICON.card, 'Card or Instant EFT', 'card');
		const [wayClub] = wayButton(ICON.club, 'Pay at the club');
		const wayList = el('div', 'cc-way-list');
		wayList.setAttribute('role', 'radiogroup');
		wayList.setAttribute('aria-label', 'Pay with');
		wayList.append(wayApple, wayOnline, wayClub);
		const getCode = el('button', 'btn btn-primary cc-pay-go');
		getCode.type = 'button';
		payStep.append(lines, who, el('h3', 'cc-label', 'Pay with'), wayList, getCode);

		// 3. The code
		const codeStep = el('section', 'cc-code-step');
		const codeSaid = el('p');
		const qr = el('div', 'cc-qr');
		qr.setAttribute('role', 'img');
		const code = el('div', 'cc-code');
		const state = el('div', 'cc-state');
		const untilLine = el('p', 'cc-until');
		const again = el('button', 'btn btn-primary', 'New amount');
		again.type = 'button';
		const done = el('button', 'btn btn-secondary', 'Done');
		done.type = 'button';
		codeStep.append(codeSaid, qr, code, state, untilLine, again, done);

		// 4. Pricing (owners and admins): rand per credit, the discount steps on the slider, its range
		const priceStep = el('section', 'cc-pricing');
		const numBox = (label, id, attrs) => {
			const f = el('div', 'field');
			const l = el('label', null, label);
			const i = el('input');
			i.type = 'number';
			i.id = id;
			l.htmlFor = id;
			i.dataset.control = 'none';   // plain boxes: a stepper's arrows leave no room for "1000"
			for (const [k, v] of Object.entries(attrs)) i.setAttribute(k, v);
			f.append(l, i);
			return [f, i];
		};
		const [randField, pRand] = numBox('Rand per credit', 'cc-p-rand', { min: '0.01', step: '0.01', inputmode: 'decimal' });
		const pSlider = el('div', 'cc-slider cc-p-slider');
		const pTrack = el('div', 'cc-ticks cc-p-track');
		const pEnds = el('div', 'cc-p-ends');
		pSlider.append(el('div', 'cc-p-groove'), pTrack, pEnds);
		const pTiers = el('div', 'cc-p-tiers');
		const pAdd = el('button', 'btn btn-secondary btn-sm cc-p-add', 'Add a discount step');
		pAdd.type = 'button';
		pAdd.dataset.noDots = '';
		const pRange = el('div', 'cc-p-range');
		const [minField, pMin] = numBox('Fewest', 'cc-p-min', { min: '1', step: '1', inputmode: 'numeric' });
		const [maxField, pMax] = numBox('Most', 'cc-p-max', { min: '1', step: '1', inputmode: 'numeric' });
		const [stepField, pStep] = numBox('In steps of', 'cc-p-step', { min: '1', step: '1', inputmode: 'numeric' });
		pRange.append(minField, maxField, stepField);
		const pSave = el('button', 'btn btn-primary cc-p-save', 'Save');
		pSave.type = 'button';
		priceStep.append(randField, el('h3', 'cc-label', 'Discount steps'), pSlider, pTiers, pAdd,
			el('h3', 'cc-label', 'Credits on the slider'), pRange, pSave);
		priceStep.hidden = true;

		const status = el('div', 'status');
		dlg.append(head, venueField, amountStep, payStep, codeStep, priceStep, status);
		document.body.appendChild(dlg);

		els = { back, title, close, venueField, venueSel, amountStep, amount, range, ticks, save, price, toPay, pricing, chipCard, chipEft,
			payStep, lines, whoPic, whoName, whoMail, wayOnline, wayOnlineSaid, wayApple, wayAppleSaid, wayClub, getCode, codeStep, codeSaid, qr, code, state, untilLine, again, done, status,
			priceStep, pRand, pTrack, pEnds, pTiers, pAdd, pMin, pMax, pStep, pSave };

		close.addEventListener('click', shut);
		done.addEventListener('click', shut);
		dlg.addEventListener('close', stopPoll);
		// A tap off the card closes it, as Escape does (TDC.cardOff).
		dlg.addEventListener('click', (e) => { if (TDC.cardOff(dlg, e)) shut(); });
		back.addEventListener('click', () => showStep('amount'));
		venueSel.addEventListener('change', () => chooseVenue(venueSel.value));

		amount.addEventListener('input', () => {
			if (!prices) return;
			const n = parseInt(amount.value, 10);
			if (Number.isFinite(n)) range.value = String(onSlider(n));
			drawAmount(Number.isFinite(n) ? n : null);
		});
		amount.addEventListener('change', () => { if (prices) setAmount(onSlider(parseInt(amount.value, 10))); });
		range.addEventListener('input', () => { if (prices) setAmount(parseInt(range.value, 10)); });
		toPay.addEventListener('click', () => {
			if (!prices) return;
			setAmount(onSlider(parseInt(amount.value, 10)));
			drawCheckout();
			showStep('pay');
		});
		getCode.addEventListener('click', () => (way === 'club' ? startTopUp() : payOnline(way === 'apple')));
		wayOnline.addEventListener('click', () => { if (!wayOnline.disabled) { way = 'online'; drawWays(); } });
		wayApple.addEventListener('click', () => { if (!wayApple.disabled) { way = 'apple'; drawWays(); } });
		wayClub.addEventListener('click', () => { way = 'club'; drawWays(); });
		again.addEventListener('click', () => showStep('amount'));
		pricing.addEventListener('click', openPricing);
		pAdd.addEventListener('click', addTier);
		pSave.addEventListener('click', savePricing);
		for (const box of [pMin, pMax, pStep]) box.addEventListener('input', () => drawPricing());
	}

	// The new step slides in, from the right going on, from the left going back, and the card
	// grows or shrinks to it (UV, 25 Nov; TDC.cardTurn). The slide is measured once whoever
	// called this has filled the step in (showCode fills the code after), so a microtask on.
	function showStep(step) {
		const steps = [els.amountStep, els.payStep, els.codeStep, els.priceStep];
		const old = steps.find((s) => !s.hidden) || null;
		const now = steps[['amount', 'pay', 'code', 'price'].indexOf(step)];
		const turn = TDC.cardTurn(dlg, old);
		const across = dlg.open ? Math.sign(steps.indexOf(now) - steps.indexOf(old)) : 0;   // opening: it rises, nothing slides
		els.amountStep.hidden = step !== 'amount';
		els.payStep.hidden = step !== 'pay';
		els.codeStep.hidden = step !== 'code';
		els.priceStep.hidden = step !== 'price';
		els.back.hidden = step !== 'pay' && step !== 'price';
		els.venueField.hidden = step !== 'amount' || venues.length < 2;
		els.title.textContent = step === 'amount' ? 'Add credits' : step === 'pay' ? 'Checkout' : step === 'price' ? 'Pricing' : 'Pay at the club';
		TDC.status(els.status, '', '');
		if (step !== 'code') stopPoll();
		queueMicrotask(() => turn(now, across));
	}

	// ─── 1. The amount ───
	function setAmount(n) {
		els.amount.value = String(n);
		els.range.value = String(n);
		drawAmount(n);
	}

	function drawAmount(n) {
		const ok = n != null && n >= prices.min_credits && n <= prices.max_credits
			&& (n - prices.min_credits) % prices.step_credits === 0;
		els.toPay.disabled = !ok;
		if (!ok) {
			els.price.textContent = '';
			els.save.textContent = `${prices.min_credits} to ${prices.max_credits} credits, in steps of ${prices.step_credits}`;
			drawTicks(n || 0);
			return;
		}
		const q = quote(n);
		els.price.textContent = rand(q.pay);
		const next = (prices.tiers || []).find((t) => n < t.at);
		if (q.pct) {
			els.save.textContent = `You save ${rand(q.gross - q.pay)}` + (next ? ` · ${next.at - n} more for ${next.pct}%` : '');
		} else if (next) {
			els.save.textContent = `${next.at - n} more for ${next.pct}% off`;
		} else {
			els.save.textContent = '';
		}
		drawTicks(n);
	}

	function drawTicks(n) {
		const span = prices.max_credits - prices.min_credits;
		const rows = (prices.tiers || []).map((t) => {
			const tick = el('span', 'cc-tick' + (n >= t.at ? ' is-passed' : ''));
			tick.style.left = (span ? ((t.at - prices.min_credits) / span) * 100 : 0) + '%';
			tick.append(el('b', null, t.pct + '% off'), String(t.at));
			return tick;
		});
		els.ticks.replaceChildren(...rows);
	}

	// ─── Pricing (the venue's owner or an admin) ───
	const mayPrice = () => !!(roles && roles.some((r) => r.venue_id === venueId && (r.role === 'owner' || r.role === 'admin')));
	// The slider's range as its three boxes stand, or null while they make no slider
	function draftRange() {
		const [min, max, step] = [els.pMin, els.pMax, els.pStep].map((b) => parseInt(b.value, 10));
		return [min, max, step].every(Number.isInteger) && step > 0 && max > min ? { min, max, step } : null;
	}
	const snap = (r, n) => Math.min(r.max, Math.max(r.min, Math.round((n - r.min) / r.step) * r.step + r.min));

	function openPricing() {
		if (!prices || !mayPrice()) return;
		draft = { tiers: (prices.tiers || []).map((t) => ({ at: t.at, pct: t.pct })) };
		els.pRand.value = (prices.cents_per_credit / 100).toFixed(2);
		els.pMin.value = String(prices.min_credits);
		els.pMax.value = String(prices.max_credits);
		els.pStep.value = String(prices.step_credits);
		drawPricing();
		showStep('price');
	}

	// A discount step's tick on the slider: dragged along it (the arrow keys move it a step)
	function tierHandle(t, r) {
		const h = el('button', 'cc-tick cc-p-handle');
		h.type = 'button';
		h.dataset.noDots = '';
		h.dataset.pull = 'off';
		h.setAttribute('role', 'slider');
		h.setAttribute('aria-valuemin', String(r.min));
		h.setAttribute('aria-valuemax', String(r.max));
		t.place = () => {
			const at = Math.min(r.max, Math.max(r.min, t.at));
			h.style.left = ((at - r.min) / (r.max - r.min)) * 100 + '%';
			h.replaceChildren(el('b', null, (Number.isInteger(t.pct) ? t.pct : '?') + '% off'), String(t.at));
			h.setAttribute('aria-label', 'Discount step, from ' + t.at + ' credits. Drag it along the slider');
			h.setAttribute('aria-valuenow', String(t.at));
			if (t.said) t.said.textContent = 'From ' + t.at;
		};
		t.place();
		t.handle = h;
		h.addEventListener('pointerdown', (e) => {
			if (e.button > 0) return;
			e.preventDefault();
			h.classList.add('is-dragging');
			const move = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				const box = els.pTrack.getBoundingClientRect();
				t.at = snap(r, r.min + ((ev.clientX - box.left) / box.width) * (r.max - r.min));
				t.place();
			};
			const done = (ev) => {
				if (ev.pointerId !== e.pointerId) return;
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', done);
				window.removeEventListener('pointercancel', done);
				drawPricing();
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', done);
			window.addEventListener('pointercancel', done);
		});
		h.addEventListener('keydown', (e) => {
			const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
			if (by == null) return;
			e.preventDefault();
			t.at = snap(r, t.at + by * r.step);
			drawPricing();
			if (t.handle) t.handle.focus({ preventScroll: true });
		});
		return h;
	}

	// A discount step's row under the slider: where it starts, its percent, a cross
	function tierRow(t) {
		const row = el('div', 'cc-p-tier');
		t.said = el('span', 'cc-p-from', 'From ' + t.at);
		const pct = el('input');
		pct.type = 'number';
		pct.inputMode = 'numeric';
		pct.min = '1';
		pct.max = '90';
		pct.step = '1';
		pct.dataset.control = 'none';
		pct.value = Number.isInteger(t.pct) ? String(t.pct) : '';
		pct.setAttribute('aria-label', 'Percent off');
		pct.addEventListener('input', () => {
			const n = parseInt(pct.value, 10);
			t.pct = Number.isInteger(n) ? n : null;
			if (t.place) t.place();
		});
		const cross = el('button', 'cc-icon cc-p-cross');
		cross.type = 'button';
		cross.dataset.noDots = '';
		cross.setAttribute('aria-label', 'Take this discount step off');
		cross.append(icon(ICON.close));
		cross.addEventListener('click', () => {
			draft.tiers = draft.tiers.filter((x) => x !== t);
			TDC.cardResize(dlg, drawPricing);
		});
		row.append(t.said, el('span', 'cc-p-unit', 'credits'), pct, el('span', 'cc-p-unit', '% off'), cross);
		return row;
	}

	function drawPricing() {
		const r = draftRange();
		draft.tiers.sort((a, b) => a.at - b.at);
		for (const t of draft.tiers) { t.place = null; t.handle = null; }
		els.pTiers.replaceChildren(...draft.tiers.map(tierRow));
		els.pTrack.replaceChildren(...(r ? draft.tiers.map((t) => tierHandle(t, r)) : []));
		els.pEnds.replaceChildren(el('span', null, r ? String(r.min) : ''), el('span', null, r ? String(r.max) : ''));
	}

	// A new step: halfway from the last one to the slider's end, five percent more
	function addTier() {
		const r = draftRange();
		if (!r) { TDC.status(els.status, 'Fill in the fewest and most credits and the step first.', 'error'); return; }
		TDC.status(els.status, '', '');
		const last = draft.tiers[draft.tiers.length - 1];
		draft.tiers.push({ at: snap(r, ((last ? last.at : r.min) + r.max) / 2), pct: Math.min(90, (last && Number.isInteger(last.pct) ? last.pct : 0) + 5) });
		TDC.cardResize(dlg, drawPricing);
	}

	async function savePricing() {
		const cents = Math.round(parseFloat(els.pRand.value) * 100);
		const ints = [els.pMin, els.pMax, els.pStep].map((b) => parseInt(b.value, 10));
		if (!Number.isFinite(cents) || cents < 1) { TDC.status(els.status, 'Enter what one credit costs, at least 1 cent.', 'error'); return; }
		if (!ints.every(Number.isInteger)) { TDC.status(els.status, 'Fill in the fewest and most credits and the step.', 'error'); return; }
		if (draft.tiers.some((t) => !Number.isInteger(t.pct))) { TDC.status(els.status, 'Each discount step needs a percent, or take it off.', 'error'); return; }
		const tiers = draft.tiers.map((t) => ({ at: t.at, pct: t.pct })).sort((a, b) => a.at - b.at);
		els.pSave.disabled = true;
		TDC.status(els.status, '', '');
		try {
			const { error } = await TDC.busy(els.pSave, supabaseClient.rpc('tdc_set_credit_prices', {
				p_venue_id: venueId, p_cents_per_credit: cents, p_min_credits: ints[0], p_max_credits: ints[1], p_step_credits: ints[2], p_tiers: tiers
			}), els.status);
			if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
			// Read again from the database (the card's own prices), then back to the amount
			const got = await TDC.busy(els.pSave, supabaseClient.rpc('tdc_credit_prices', { p_venue_id: venueId }), els.status);
			if (got.error) { TDC.showSupabaseError(AREA, got.error, els.status); return; }
			usePrices(got.data);
			showStep('amount');
			window.dispatchEvent(new CustomEvent('tdc:prices-changed'));
		} catch (err) {
			TDC.error(AREA, 'unexpected problem saving the pricing.', err, els.status);
		} finally {
			els.pSave.disabled = false;
		}
	}

	// ─── 2. Checkout ───
	function drawCheckout() {
		const n = parseInt(els.amount.value, 10);
		const q = quote(n);
		const line = (cls, a, b) => {
			const row = el('div', 'cc-line' + (cls ? ' ' + cls : ''));
			row.append(el('span', null, a), el('span', null, b));
			return row;
		};
		const rows = [line('', credits(n), rand(q.gross))];
		if (q.pct) rows.push(line('is-off', q.pct + '% off', '− ' + rand(q.gross - q.pay)));
		rows.push(line('is-total', 'Total', rand(q.pay)));
		els.lines.replaceChildren(...rows);
		// Apple Pay and more first, where paying online is offered and the amount reaches its minimum
		way = onlineOk(q.pay) ? 'apple' : 'club';
		drawWays();
		drawWho();
		// The dots where the receipt's address may show, while it is read (UV, 9 Dec)
		TDC.busy(els.whoMail.parentElement, drawReceiptTo());
	}

	// The online ways: offered to me here, and the amount reaches the account's minimum (R5 live)
	function onlineOk(pay) { return !!(offer && offer.online && pay >= offer.minimum_cents); }

	// The ways as radio buttons: the chosen one filled; the online ways off (and saying
	// why) where they can't be used; the button says what it does.
	function drawWays() {
		const q = quote(parseInt(els.amount.value, 10));
		const ok = onlineOk(q.pay);
		if (!ok && way !== 'club') way = 'club';
		const said = ok ? (offer.testing ? 'Testing' : '')
			: offer && offer.online ? `${rand(offer.minimum_cents)} or more` : 'Coming soon';
		for (const [b, small] of [[els.wayOnline, els.wayOnlineSaid], [els.wayApple, els.wayAppleSaid]]) {
			b.disabled = !ok;
			b.classList.toggle('is-off', !ok);
			small.textContent = said;
		}
		for (const [b, on] of [[els.wayOnline, way === 'online'], [els.wayApple, way === 'apple'], [els.wayClub, way === 'club']]) {
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-checked', String(on));
		}
		els.getCode.textContent = way === 'club' ? `Get my code · ${rand(q.pay)}` : `Pay ${rand(q.pay)}`;
	}

	// Card or Instant EFT, or Apple Pay: this card closes and the payment card takes over
	// (scripts/pay.js), which makes the request online and opens PayFast's pop-up; for Apple Pay,
	// PayFast's own page instead (its pop-up has no Apple Pay)
	async function payOnline(ownPage = false) {
		const n = parseInt(els.amount.value, 10);
		const venue = venues.find((v) => v.id === venueId);
		await shut();
		TDCPay.start({ venueId, credits: n, payCents: quote(n).pay, venueName: venue ? venue.name : '', ownPage });
	}

	// Asked each time Checkout opens, so a switch changed on the profile shows at once.
	// A failure only leaves the line off: it says nothing that matters to paying.
	async function drawReceiptTo() {
		els.whoMail.hidden = true;
		try {
			const { data, error } = await supabaseClient.rpc('tdc_email_prefs');
			if (error) { console.error('[Credits] could not read your email settings.', error); return; }
			const on = (data.prefs || []).some((p) => p.kind === 'top_up_paid' && p.enabled);
			if (on && data.email) {
				els.whoMail.textContent = 'Receipt to ' + data.email;
				els.whoMail.hidden = false;
			}
		} catch (err) {
			console.error('[Credits] could not read your email settings.', err);
		}
	}

	function drawWho() {
		if (!me) return;
		els.whoName.textContent = me.display_name;
		const url = TDC.pictureUrl(AVATAR_BUCKET, me.avatar_path);
		if (url) {
			const img = el('img');
			img.alt = '';
			img.src = url;
			img.addEventListener('error', () => els.whoPic.replaceChildren(initials(me.display_name)));
			els.whoPic.replaceChildren(img);
		} else {
			els.whoPic.replaceChildren(initials(me.display_name));
		}
	}
	// One letter per word, two at most (the profile menu's rule).
	function initials(name) {
		return (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
	}

	async function startTopUp() {
		const n = parseInt(els.amount.value, 10);
		els.getCode.disabled = true;
		try {
			const { data, error } = await TDC.busy(els.getCode,
				supabaseClient.rpc('tdc_start_top_up', { p_venue_id: venueId, p_credits: n }), els.status);
			if (error) {
				TDC.showSupabaseError(AREA, error, els.status);
				return;
			}
			showCode(data);
			window.dispatchEvent(new CustomEvent('tdc:credits-changed'));
		} catch (err) {
			TDC.error(AREA, 'could not ask for those credits.', err, els.status);
		} finally {
			els.getCode.disabled = false;
		}
	}

	// ─── 3. The code ───
	function showCode(t) {
		topUp = t;
		showStep('code');
		els.codeSaid.textContent = `Show this at the bar. Pay ${rand(t.pay_cents)}, and ${credits(t.credits)} land here.`;
		els.code.textContent = t.code;
		els.qr.setAttribute('aria-label', `QR code for ${t.code}`);
		drawState(t);      // first, so the QR's box is shown before the dots measure it
		drawQr(t.code);
	}

	function drawState(t) {
		const said = {
			waiting: 'Waiting for payment',
			paid: `Paid · ${credits(t.credits)} added`,
			expired: 'Expired · start a new one',
			cancelled: 'Cancelled · start a new one'
		}[t.state] || 'TDC (Error): unknown state';
		els.state.textContent = said;
		els.title.textContent = t.state === 'paid' ? 'Credits added' : 'Pay at the club';
		els.state.className = 'cc-state ' + (t.state === 'waiting' ? 'is-waiting' : t.state === 'paid' ? 'is-paid' : 'is-over');
		els.untilLine.textContent = t.state === 'waiting' ? `${until(t.expires_at)} · kept in your profile under Credits` : '';
		els.untilLine.hidden = t.state !== 'waiting';
		els.again.hidden = t.state !== 'expired' && t.state !== 'cancelled';
		els.qr.hidden = t.state !== 'waiting';
		els.code.hidden = t.state !== 'waiting';
		els.codeSaid.hidden = t.state !== 'waiting';
		if (t.state === 'waiting') startPoll();
		else stopPoll();
	}

	// The QR maker (node_modules/qrcode-generator, copied at build) is loaded the
	// first time a code is shown, so no other page pays for it.
	let qrLib = null;
	function loadQr() {
		if (typeof qrcode === 'function') return Promise.resolve();
		if (qrLib) return qrLib;
		const tdcScript = document.querySelector('script[src*="/scripts/tdc.js"]');
		const stamp = tdcScript ? new URL(tdcScript.src).search : '';
		qrLib = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = '/scripts/vendor/qrcode.js' + stamp;
			s.onload = () => resolve();
			s.onerror = () => { qrLib = null; reject(new Error('qrcode.js did not load')); };
			document.head.appendChild(s);
		});
		return qrLib;
	}

	async function drawQr(code) {
		els.qr.replaceChildren();
		try {
			await TDC.busy(els.qr, loadQr(), els.status);
		} catch (err) {
			TDC.error(AREA, 'the QR code could not be drawn; the code above still works.', err, els.status);
			return;
		}
		if (!topUp || topUp.code !== code) return;
		els.qr.replaceChildren(qrSvg(location.origin + '/staff/top-ups/?code=' + encodeURIComponent(code)));
	}

	// ─── The site's QR look (UV, 28 Nov; chosen on /sandbox/qr/) ───
	// Round dots, rounded corner frames, round centres, a 2-dot quiet zone, the site
	// icon at 35% of the width with the dots behind it cleared, error level H
	// (Claude raised UV's M: the icon covers about 14% of a code and M recovers
	// about 15%; H about 30%). --qr-ink on --qr-paper: dark on the table markings'
	// grey in the dark theme, grey on the cream in the light (variables.css; UV
	// swapped his inverted pick, green on dark, as some cameras cannot read that).
	// The logo is each theme's own version. Shared: the order card (shop-order.js) draws with qrSvg too. The
	// drawing is the sandbox's (scripts/sandbox-qr.js, build), with these
	// settings fixed; the box's paper is the CSS background (.cc-qr).
	// UV's final settings of 28 Nov, later: a 2-dot quiet zone and round centres.
	const QR_LOOK = {
		level: 'H',
		quiet: 2,
		dotR: 0.5,                // × a dot: round
		frameR: [2, 1.2],         // the 7-dot frame's outer and inner corners: rounded
		eyeR: 1.5,                // the 3-dot centre: round
		// The site icon, without the wordmark (UV, 28 Nov), each theme its own file:
		// drawn twice, .for-dark and .for-light (global.css shows the theme's).
		logo: { dark: '/resources/branding/logo-mark-dark.svg', light: '/resources/branding/logo-mark-light.svg' },
		logoSize: 0.35,           // of the code's width
	};

	function rr(x, y, w, h, r) {
		r = Math.min(r, w / 2, h / 2);
		const f = (v) => +v.toFixed(3);
		if (r <= 0) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;
		return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(r)}`
			+ `v${f(h - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}`
			+ `h${f(-(w - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}`
			+ `v${f(-(h - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(-r)}z`;
	}

	// The QR for link, in the site's look: a .tdc-qr box holding the code's SVG and
	// the icon over it (credits-card.css). Needs loadQr() first.
	function qrSvg(link) {
		const L = QR_LOOK;
		const q = qrcode(0, L.level);
		q.addData(link);
		q.make();
		const n = q.getModuleCount();
		const qz = L.quiet, total = n + 2 * qz;
		const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
		const side = L.logoSize * n, at = (n - side) / 2, lo = at - 0.5, hi = at + side + 0.5;
		const underLogo = (r, c) => r + 0.5 > lo && r + 0.5 < hi && c + 0.5 > lo && c + 0.5 < hi;

		let dots = '';
		for (let r = 0; r < n; r++) {
			for (let c = 0; c < n; c++) {
				if (inFinder(r, c) || underLogo(r, c)) continue;
				if (q.isDark(r, c)) dots += rr(c + qz, r + qz, 1, 1, L.dotR);
			}
		}
		let corners = '';
		for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
			const x = c + qz, y = r + qz;
			corners += rr(x, y, 7, 7, L.frameR[0]) + rr(x + 1, y + 1, 5, 5, L.frameR[1]) + rr(x + 2, y + 2, 3, 3, L.eyeR);
		}

		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
		svg.setAttribute('aria-hidden', 'true');
		const ink = (d, rule) => {
			const p = document.createElementNS(SVG_NS, 'path');
			p.setAttribute('d', d);
			p.style.fill = 'var(--qr-ink)';
			if (rule) p.setAttribute('fill-rule', rule);
			svg.appendChild(p);
		};
		ink(dots);
		ink(corners, 'evenodd');
		// The icon is an <img> laid over the code, not an <image> inside the SVG
		// (UV's iPhone, 28 Nov): WebKit drew the diver's blurred shadow (the file's
		// filter59) as a pale box round her inside an SVG <image>; as an <img>, as
		// the nav shows it, it draws cleanly. Checked in Playwright's WebKit. UV's
		// files are used as they are.
		const wrap = document.createElement('div');
		wrap.className = 'tdc-qr';
		wrap.append(svg);
		const pct = (v) => (100 * v / total).toFixed(3) + '%';
		for (const theme of ['dark', 'light']) {
			const img = document.createElement('img');
			img.className = 'tdc-qr-logo for-' + theme;
			img.src = L.logo[theme];
			img.alt = '';
			img.style.left = img.style.top = pct(at + qz);
			img.style.width = img.style.height = pct(side);
			wrap.append(img);
		}
		return wrap;
	}

	// While the code is waiting and the card is open, ask every few seconds
	// whether staff have confirmed it. Quietly: the state badge is the wait.
	function startPoll() {
		stopPoll();
		pollTimer = setTimeout(poll, POLL_MS);
	}
	function stopPoll() {
		clearTimeout(pollTimer);
		pollTimer = null;
	}
	async function poll() {
		pollTimer = null;
		if (!dlg.open || !topUp) return;
		if (document.hidden) { startPoll(); return; }
		const { data, error } = await supabaseClient.rpc('tdc_my_top_ups', { p_venue_id: topUp.venue_id });
		if (!dlg.open || !topUp) return;
		if (error) {
			TDC.showSupabaseError(AREA, error, els.status);
			startPoll();
			return;
		}
		const now = (data || []).find((r) => r.id === topUp.id);
		if (!now) {
			TDC.error(AREA, 'this request is no longer listed.', topUp, els.status);
			return;
		}
		const wasWaiting = topUp.state === 'waiting';
		topUp = now;
		TDC.cardResize(dlg, () => drawState(now));   // paid: the QR goes, and the card shrinks to it
		if (wasWaiting && now.state === 'paid') window.dispatchEvent(new CustomEvent('tdc:credits-changed'));
	}

	// ─── Opening and closing ───
	async function chooseVenue(id) {
		venueId = id;
		prices = null;
		offer = null;
		// The prices, and whether paying online is offered to me here (scripts/pay.js)
		const [got, said] = await TDC.busy(els.amountStep, Promise.all([
			supabaseClient.rpc('tdc_credit_prices', { p_venue_id: id }),
			TDCPay.offer(id)
		]), els.status);
		if (venueId !== id) return false;
		const { data, error } = got;
		if (error) {
			TDC.showSupabaseError(AREA, error, els.status);
			els.toPay.disabled = true;
			return false;
		}
		if (said.error) TDC.error(AREA, 'could not check whether you can pay online here. Pay at the club still works.', said.error, els.status);
		else offer = said.data;
		for (const c of [els.chipCard, els.chipEft]) c.classList.toggle('is-on', !!(offer && offer.online));
		usePrices(data);
		return true;
	}
	// The venue's prices, as the database gave them: the amount's range and where it starts
	function usePrices(data) {
		prices = data;
		els.amount.min = els.range.min = String(prices.min_credits);
		els.amount.max = els.range.max = String(prices.max_credits);
		els.amount.step = els.range.step = String(prices.step_credits);
		// Start on a round amount near the middle of the low end: 100 on 10 to 1,000.
		setAmount(onSlider(Math.min(prices.max_credits, Math.max(prices.min_credits, 100))));
		els.pricing.hidden = !mayPrice();
	}

	async function open(opts = {}) {
		// A request paid online has no code to show at the bar: the payment card (scripts/pay.js)
		if (opts.topUp && opts.topUp.online) {
			TDCPay.resume(opts.topUp);
			return;
		}
		if (!dlg) build();
		const mine = ++opening;
		topUp = null;
		prices = null;
		els.toPay.disabled = true;   // until the price has arrived
		els.price.textContent = '';
		els.save.textContent = '';
		els.pricing.hidden = true;
		showStep(opts.topUp ? 'code' : 'amount');
		TDC.cardOpen(dlg);

		const session = await TDC.getSession(AREA);
		if (mine !== opening) return;
		if (!session) {
			TDC.status(els.status, 'Please sign in to add credits.', 'error');
			return;
		}

		if (opts.topUp) {
			showCode(opts.topUp);
			return;
		}

		const work = Promise.all([
			supabaseClient.from('tbl_venues').select('id, name').eq('active', true).eq('sells_credits', true).order('name'),
			me ? Promise.resolve(me) : TDC.getMyPlayer(AREA, session.user.id, els.status),
			roles ? Promise.resolve({ data: roles }) : supabaseClient.from('tbl_venue_staff').select('venue_id, role').eq('user_id', session.user.id)
		]);
		const [ven, player, staff] = await TDC.busy(els.amountStep, work, els.status);
		if (mine !== opening) return;
		me = player || me;
		// Who may set the prices: failing to find out leaves the button off, and says so
		if (staff.error) TDC.error(AREA, 'could not check whether you set the prices here.', staff.error, els.status);
		else roles = staff.data || [];
		if (ven.error) {
			TDC.error(AREA, 'could not load the venues that sell credits.', ven.error, els.status);
			return;
		}
		venues = ven.data || [];
		if (!venues.length) {
			TDC.status(els.status, 'No venue sells credits online yet.', 'error');
			els.toPay.disabled = true;
			return;
		}
		els.venueSel.replaceChildren(...venues.map((v) => {
			const o = el('option', null, v.name);
			o.value = v.id;
			return o;
		}));
		const chosen = venues.some((v) => v.id === opts.venueId) ? opts.venueId : venues[0].id;
		els.venueSel.value = chosen;
		els.venueField.hidden = venues.length < 2;
		await chooseVenue(chosen);
	}

	function shut() {
		stopPoll();
		return dlg ? TDC.cardClose(dlg) : Promise.resolve();
	}

	// loadQr and qrSvg are shared with the order card (scripts/shop-order.js), so the
	// QR maker loads once and both cards draw the one look.
	return { open, close: shut, loadQr, qrSvg, wayButton, ICON };
})();
