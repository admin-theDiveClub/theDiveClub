// Paying online (Payments Stage 1, 10 Dec; docs/systems/payments.md). The shared part every way of
// paying online uses: the Add credits card now; the shop's and the competition page's Pay R… at
// Stage 2 (docs/design/payments.md).
//   TDCPay.offer(venueId)                 { online, testing, minimum_cents } (tdc_payment_offer)
//   TDCPay.start({ venueId, credits, payCents, venueName, ownPage })   a new request, paid online
//                                         now; ownPage: PayFast's own page, not the pop-up (Apple
//                                         Pay and more, every way PayFast offers; UV, 11 Dec)
//   TDCPay.resume(topUp)                  an online request already made: where it stands, and
//                                         Try again (the same request) while it waits
//   TDCPay.pay(topUp, { venueName, done }) a request the database made to pay for something (Pay
//                                         in one step, Stage 2: the shop's Pay R…, an entry, a
//                                         buy-in), paid online now; done() once the card closes.
//                                         The card first offers the Add credits card's own ways
//                                         (UV, 11 Dec): Apple Pay and more, lit, which goes to
//                                         PayFast's own page, as there; Card or Instant EFT under it
// A request for something carries topUp.for (tdc_top_up_json): what it pays, and once landed
// whether it paid it ('paid') or its credits stayed on the balance ('kept', with the words why).
// The payment card (UV, 10 Dec, Q13): PayFast's Onsite pop-up opens over our page, inside a card
// that cannot be closed until the pop-up reports back, paid or closed. Where the pop-up cannot
// start (no uuid from PayFast, its engine not loading, a page not on https), PayFast's own page
// takes over and sends the player back here with ?topup=, which opens the card on that request.
// After the pop-up says paid, the card asks every few seconds until the credits have landed
// (PayFast's notice to the payments function); closing it then changes nothing, they still land.
//
// PayFast's pop-up and our cards (proved headless in Chrome and WebKit, 10 Dec): engine.js puts
// a full-screen frame on <body> (z-index 1); our cards are top-layer modals (showModal), which
// leave everything else under them and untappable, PayFast's frame included. So while PayFast's
// pop-up is up the card is shown without the modal mode (.pay-under), and the frame is raised
// over everything with the dim the card's own backdrop gave (pay.css). Moving the frame into the
// card was refused: Chrome loads PayFast's payment page a second time when it is moved.
//
// Loaded on every page by layout.html, after credits-card.js. Styles: pay.css, and the card's own
// (credits-card.css, .cc). Writes: the payments edge function (start), which asks the database as
// the signed-in player; reads tdc_my_top_up.

const TDCPay = (() => {
	const AREA = 'Pay';
	const POLL_MS = 4000;

	let dlg = null;
	let els = null;
	let topUp = null;       // the request on the card
	let venueName = '';
	let mode = null;        // the account's: 'sandbox' (PayFast's test system) or 'live'
	let view = null;        // what the card shows (show())
	let pollTimer = null;
	let landed = null;      // resolves the dots while the card waits for the credits
	let engineSrc = null;   // the engine.js loaded, sandbox's or live's
	let engineLoad = null;
	let ownPage = false;    // this payment goes to PayFast's own page, never the pop-up (Apple Pay)
	let onDone = null;      // pay(): told once the card closes, so the page reads again
	const OWN_PAGE_KEY = 'tdc-pay-own-page';   // the request sent there, so Try again after it goes there too

	function el(tag, cls, text) {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text != null) n.textContent = text;
		return n;
	}
	function rand(cents) {
		const r = cents / 100;
		return 'R' + (cents % 100 ? r.toFixed(2) : String(r));
	}
	function credits(n) { return n + (n === 1 ? ' credit' : ' credits'); }
	// What a request pays for, in a line (topUp.for)
	function forName(f) {
		if (f.kind === 'order') return 'Order ' + f.name;
		return f.name + (f.kind === 'buy_in' ? ' · 2nd buy-in' : ' · entry');
	}

	// ─── The card, built once ───
	function build() {
		dlg = el('dialog', 'cc pay-card');
		dlg.setAttribute('aria-labelledby', 'pay-title');
		const head = el('div', 'cc-head');
		const title = el('h2', null, 'Pay');
		title.id = 'pay-title';
		title.tabIndex = -1;
		title.autofocus = true;
		// The card's own Close, hidden: the bar at the top presses it (TDC.cardOpen)
		const close = el('button', 'cc-icon', '✕');
		close.type = 'button';
		close.setAttribute('aria-label', 'Close');
		head.append(title, close);
		const lines = el('div', 'cc-lines');
		const body = el('div', 'pay-body');
		const wait = el('div', 'pay-wait');
		const state = el('div', 'cc-state');
		const said = el('p', 'pay-said');
		body.append(wait, state, said);
		const again = el('button', 'btn btn-primary', 'Try again');
		again.type = 'button';
		const fresh = el('button', 'btn btn-primary', 'New amount');
		fresh.type = 'button';
		const done = el('button', 'btn btn-secondary', 'Close');
		done.type = 'button';
		const status = el('div', 'status');
		const note = el('p', 'pay-note');
		// Choosing how, before paying (pay()): Apple Pay and more first, Card or Instant EFT under it
		const [wayApple] = TDCCredits.wayButton(TDCCredits.ICON.phone, 'Apple Pay and more', 'apple');
		const [wayCard] = TDCCredits.wayButton(TDCCredits.ICON.card, 'Card or Instant EFT', 'card');
		const ways = el('div', 'cc-way-list pay-ways');
		ways.setAttribute('role', 'radiogroup');
		ways.setAttribute('aria-label', 'Pay with');
		ways.append(wayApple, wayCard);
		const go = el('button', 'btn btn-primary', 'Pay');
		go.type = 'button';
		dlg.append(head, lines, body, ways, go, again, fresh, done, status, note);
		document.body.appendChild(dlg);
		els = { title, close, lines, wait, state, said, ways, wayCard, wayApple, go, again, fresh, done, status, note };
		wayCard.addEventListener('click', () => { ownPage = false; show('choose'); });
		wayApple.addEventListener('click', () => { ownPage = true; show('choose'); });
		go.addEventListener('click', () => { if (topUp && topUp.id) begin({ top_up_id: topUp.id, back: here() }); });

		close.addEventListener('click', shut);
		done.addEventListener('click', shut);
		again.addEventListener('click', tryAgain);
		fresh.addEventListener('click', () => {
			if (topUp && topUp.for) { shut(); return; }   // for something: its own page starts a new one
			const venueId = topUp && topUp.venue_id;
			shut();
			if (typeof TDCCredits !== 'undefined') TDCCredits.open({ venueId });
		});
		// Locked: Escape (and a phone's back gesture) does nothing. Before TDC.cardOpen's own
		// listener, which closes the card.
		dlg.addEventListener('cancel', (e) => {
			if (!dlg.classList.contains('is-locked')) return;
			e.preventDefault();
			e.stopImmediatePropagation();
		});
		// A tap off the card closes it, as on the other cards, unless it is locked (TDC.cardOff)
		dlg.addEventListener('click', (e) => { if (TDC.cardOff(dlg, e) && !dlg.classList.contains('is-locked')) shut(); });
		// Closed (not swapped between modal and not, under PayFast's pop-up): stop asking
		dlg.addEventListener('close', () => { if (!dlg.open) stopWaiting(); });
	}

	// What the card shows. One place for every state, so each says the same everywhere.
	//   choose     Apple Pay and more (lit), or Card or Instant EFT, then Pay R… (pay())
	//   starting   locked, the dots: the request and PayFast's pop-up are being made
	//   paying     locked: PayFast's pop-up is up over the card
	//   leaving    locked, the dots: off to PayFast's own page
	//   checking   PayFast said paid; the dots until the credits land (the notice)
	//   paid       the credits are in
	//   not-paid   closed or cancelled at PayFast: nothing taken, Try again
	//   expired    a request past its 24 hours: a new one
	//   failed     something went wrong (the status says what): Try again
	function show(next, message) {
		view = next;
		const t = topUp;
		const locked = next === 'starting' || next === 'paying' || next === 'leaving';
		dlg.classList.toggle('is-locked', locked);
		const f = t && t.for;
		const paidIt = next === 'paid' && f && f.result === 'paid';
		if (t) {
			els.title.textContent = next !== 'paid' ? 'Pay ' + rand(t.pay_cents)
				: paidIt ? (f.kind === 'order' ? 'Order placed' : 'Paid') : 'Credits added';
			const row = el('div', 'cc-line pay-total');
			row.append(el('span', null, credits(t.credits) + (venueName ? ' · ' + venueName : '')), el('span', null, rand(t.pay_cents)));
			const rows = [row];
			if (f) {
				// What the credits pay for, above what is paid online
				const what = el('div', 'cc-line');
				what.append(el('span', null, forName(f)), el('span', null, credits(f.fee)));
				rows.unshift(what);
			}
			els.lines.replaceChildren(...rows);
		}
		els.lines.hidden = !t;
		const pill = {
			paying: ['With PayFast', 'is-waiting'],
			checking: ['Paid · waiting for PayFast to confirm', 'is-waiting'],
			paid: [paidIt ? 'Paid' : t ? 'Paid · ' + credits(t.credits) + ' added' : 'Paid', 'is-paid'],
			'not-paid': ['Not paid', 'is-over'],
			expired: ['Expired · start a new one', 'is-over'],
		}[next];
		els.state.hidden = !pill;
		if (pill) {
			els.state.textContent = pill[0];
			els.state.className = 'cc-state ' + pill[1];
		}
		els.said.textContent = {
			paying: 'Finish in PayFast\'s window.',
			checking: f ? 'It is paid the moment PayFast confirms. You can close this: it still lands.'
				: 'Your credits land the moment PayFast confirms. You can close this: they still land.',
			paid: f && f.words ? f.words : '',
			'not-paid': 'Nothing was taken.',
			expired: f ? 'Nothing was taken.' : 'Nothing was taken. Start a new one to pay.',
		}[next] || '';
		els.said.hidden = !els.said.textContent;
		els.wait.hidden = !(next === 'starting' || next === 'leaving' || next === 'checking');
		els.again.hidden = !(next === 'not-paid' || next === 'failed') || !canRetry();
		els.again.textContent = t ? 'Try again · ' + rand(t.pay_cents) : 'Try again';
		els.fresh.hidden = next !== 'expired' || !!f;
		const choosing = next === 'choose';
		els.ways.hidden = !choosing;
		els.go.hidden = !choosing;
		if (choosing) {
			for (const [b, on] of [[els.wayCard, !ownPage], [els.wayApple, ownPage]]) {
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-checked', String(on));
			}
			els.go.textContent = t ? 'Pay ' + rand(t.pay_cents) : 'Pay';
		}
		els.done.hidden = locked;
		els.done.textContent = next === 'paid' ? 'Done' : 'Close';
		els.note.textContent = (ownPage ? 'Apple Pay and more' : 'Card or Instant EFT') + ', through PayFast.' + (mode === 'sandbox' ? ' PayFast\'s test system: no money moves.' : '');
		if (next === 'failed') TDC.status(els.status, message || 'TDC (Error): the payment could not start.', 'error');
		else TDC.status(els.status, '', '');
	}

	// The dots, while the card waits for something it cannot hurry. timeout: how long before the
	// dots say it is taking too long (TDCDots; its own 20 s otherwise). PayFast's notice may take
	// minutes, so waiting for the credits passes an hour.
	const WAIT_FOR_NOTICE_MS = 60 * 60 * 1000;
	function dotsUntil(timeout) {
		if (landed) return;
		let end;
		const p = new Promise((resolve) => { end = resolve; });
		landed = end;
		if (typeof TDCDots !== 'undefined' && els.wait.isConnected) TDCDots.serve(els.wait, p, { status: els.status, timeout });
	}
	function stopDots() {
		if (landed) { landed(); landed = null; }
	}
	function stopWaiting() {
		clearTimeout(pollTimer);
		pollTimer = null;
		stopDots();
	}

	function openCard() {
		if (!dlg) build();
		if (!dlg.open) TDC.cardOpen(dlg);
	}
	function shut() {
		if (dlg && dlg.classList.contains('is-locked')) return;
		stopWaiting();
		if (dlg) TDC.cardClose(dlg);
		const d = onDone;
		onDone = null;
		if (d) d(topUp);
	}

	// ─── Starting: the payments function makes (or gives back) the request and PayFast's pop-up ───
	async function begin(body) {
		show('starting');
		dotsUntil();
		let data;
		try {
			const { data: got, error } = await supabaseClient.functions.invoke('payments/start', { body });
			if (error) {
				let said = null;
				try {
					const j = await error.context.json();
					said = j && j.error;
					if (j && j.top_up) topUp = j.top_up;
				} catch (e) { /* no words came back: said below */ }
				stopDots();
				console.error('[' + AREA + '] the payment could not start.', error);
				show('failed', said || 'TDC (Error): could not reach the payments service. Nothing was taken.');
				return;
			}
			data = got;
		} catch (err) {
			stopDots();
			TDC.error(AREA, 'the payment could not start. Nothing was taken.', err);
			show('failed', 'TDC (Error): the payment could not start. Nothing was taken.');
			return;
		}
		const isNew = !topUp || topUp.id !== data.top_up.id;
		topUp = data.top_up;
		mode = data.mode;
		if (isNew) window.dispatchEvent(new CustomEvent('tdc:credits-changed'));   // a request made: whatever lists them reads again
		if (ownPage) {
			try { sessionStorage.setItem(OWN_PAGE_KEY, topUp.id); } catch (e) { /* only Try again's way is lost */ }
			toPayFastPage(data);
			return;
		}
		if (data.uuid && location.protocol === 'https:') {
			try {
				await loadEngine(data.engine);
				stopDots();
				popUp(data);
				return;
			} catch (err) {
				console.error('[' + AREA + '] PayFast\'s pop-up did not load; using PayFast\'s own page.', err);
			}
		} else if (!data.uuid) {
			console.error('[' + AREA + '] PayFast gave no pop-up; using PayFast\'s own page.', data.onsite_error);
		}
		toPayFastPage(data);
	}

	function loadEngine(src) {
		if (engineSrc === src && engineLoad) return engineLoad;
		engineSrc = src;
		engineLoad = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = src;
			s.onload = () => (typeof window.payfast_do_onsite_payment === 'function' ? resolve() : reject(new Error('engine.js loaded without its function')));
			s.onerror = () => reject(new Error('engine.js did not load: ' + src));
			document.head.appendChild(s);
		});
		engineLoad.catch(() => { engineSrc = null; engineLoad = null; });
		return engineLoad;
	}

	// PayFast's pop-up over the card: the card leaves the modal mode while it is up (above)
	function popUp(data) {
		const y = window.scrollY;
		show('paying');
		dlg.close();
		dlg.classList.add('pay-under');
		dlg.show();
		try {
			window.payfast_do_onsite_payment({ uuid: data.uuid }, (paid) => {
				dlg.close();
				dlg.classList.remove('pay-under');
				dlg.showModal();
				window.scrollTo(0, y);   // engine.css fixes the page on a phone, which scrolls it to the top
				if (paid === true) checking();
				else show('not-paid');
			});
		} catch (err) {
			dlg.close();
			dlg.classList.remove('pay-under');
			dlg.showModal();
			console.error('[' + AREA + '] PayFast\'s pop-up did not open; using PayFast\'s own page.', err);
			toPayFastPage(data);
		}
	}

	// PayFast's own page: the same signed form, posted there. It sends the player back to this
	// page with ?topup= (paid) or ?topup=&paid=no (cancelled).
	// Back from it instead (PM4, 11 Dec: PayFast's page answered 500 and UV pressed Back), a phone
	// hands back this page whole, the card still locked in leaving: cameBack() reads the request and
	// ends on its words. So does a page that never arrives (LEAVE_MS, as nav.js waits for a page to go).
	const LEAVE_MS = 60000;
	let leaveTimer = null;
	function toPayFastPage(data) {
		show('leaving');
		stopDots();
		dotsUntil(LEAVE_MS + 5000);   // longer than LEAVE_MS: cameBack() ends the wait first, in words
		clearTimeout(leaveTimer);
		leaveTimer = setTimeout(() => {
			console.error('[' + AREA + '] PayFast\'s own page did not open in ' + LEAVE_MS / 1000 + ' s; reading the payment again.');
			cameBack();
		}, LEAVE_MS);
		const form = el('form');
		form.method = 'POST';
		form.action = data.process;
		form.hidden = true;
		for (const [name, value] of Object.entries(data.fields)) {
			const input = el('input');
			input.type = 'hidden';
			input.name = name;
			input.value = value;
			form.append(input);
		}
		document.body.append(form);
		form.submit();
	}

	// ─── After PayFast: waiting for the credits to land ───
	function checking() {
		show('checking');
		dotsUntil(WAIT_FOR_NOTICE_MS);
		clearTimeout(pollTimer);
		pollTimer = setTimeout(poll, POLL_MS);
	}
	async function poll() {
		pollTimer = null;
		if (!dlg.open || !topUp || view !== 'checking') return;
		if (document.hidden) { pollTimer = setTimeout(poll, POLL_MS); return; }
		const { data, error } = await supabaseClient.rpc('tdc_my_top_up', { p_top_up_id: topUp.id });
		if (!dlg.open || view !== 'checking') return;
		if (error) {
			TDC.showSupabaseError(AREA, error, els.status);
			pollTimer = setTimeout(poll, POLL_MS);
			return;
		}
		if (data && data.state === 'paid') {
			topUp = data;
			landedNow();
			return;
		}
		pollTimer = setTimeout(poll, POLL_MS);
	}
	function landedNow() {
		stopWaiting();
		TDC.cardResize(dlg, () => show('paid'));
		window.dispatchEvent(new CustomEvent('tdc:credits-changed'));
		TDC.flushEmails();   // the receipt, queued when the credits landed
	}

	// Try again: the same request while it waits (UV, 10 Dec); a new one only if none was made
	const canRetry = () => !!((topUp && topUp.id && topUp.state !== 'paid') || lastNew);
	function tryAgain() {
		if (topUp && topUp.id && topUp.state !== 'paid') begin({ top_up_id: topUp.id, back: here() });
		else if (lastNew) begin(lastNew);
	}
	const here = () => location.pathname + location.search;
	let lastNew = null;

	// ─── Opening ───
	function start({ venueId, credits: n, payCents, venueName: name, ownPage: page = false }) {
		topUp = payCents != null ? { id: null, credits: n, pay_cents: payCents } : null;
		venueName = name || '';
		mode = null;
		ownPage = !!page;
		onDone = null;
		lastNew = { venue_id: venueId, credits: n, back: here() };
		openCard();
		return begin(lastNew);
	}

	// An online request already made. returned: 'paid' or 'cancelled', back from PayFast's own page.
	function resume(t, { returned = null, venue = '' } = {}) {
		topUp = t;
		venueName = venue;
		mode = null;
		lastNew = null;
		let sentThere = null;
		try { sentThere = sessionStorage.getItem(OWN_PAGE_KEY); } catch (e) { /* the pop-up, then */ }
		ownPage = !!t && sentThere === t.id;
		openCard();
		stopWaiting();
		if (t.state === 'paid') show('paid');
		else if (t.state === 'expired') show('expired');
		else if (returned === 'paid') checking();
		else show('not-paid');
	}

	// A request the database made to pay for something (tdc_place_order's top_up, tdc_start_online_payment):
	// started as Try again starts one, through the payments function with its id
	function pay(t, { venueName: name = '', done = null } = {}) {
		if (!t || !t.id) {
			TDC.error(AREA, 'no payment to start.', t);
			return;
		}
		topUp = t;
		venueName = name;
		mode = null;
		ownPage = true;
		lastNew = null;
		openCard();
		stopWaiting();
		onDone = done;
		if (t.state === 'paid') { show('paid'); return; }
		if (t.state === 'expired') { show('expired'); return; }
		// The way chosen first, Apple Pay and more lit (UV, 11 Dec)
		show('choose');
	}

	function offer(venueId) {
		return supabaseClient.rpc('tdc_payment_offer', { p_venue_id: venueId });
	}

	// Back from PayFast's own page: ?topup=<id>, &paid=no when cancelled there
	async function returned() {
		const q = new URLSearchParams(location.search);
		const id = q.get('topup');
		if (!id) return;
		const cancelled = q.get('paid') === 'no';
		q.delete('topup');
		q.delete('paid');
		history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
		topUp = null;
		readBack(id, cancelled ? 'cancelled' : 'paid');
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', returned);
	else returned();

	// Back on the page while still leaving for PayFast's own page (toPayFastPage): no word from
	// PayFast, so the request as it stands: Paid, Expired, or Not paid with Try again (UV, 11 Dec)
	function cameBack() {
		clearTimeout(leaveTimer);
		leaveTimer = null;
		if (view !== 'leaving') return;
		stopDots();
		readBack(topUp && topUp.id, null, venueName);
	}
	window.addEventListener('pageshow', (e) => { if (e.persisted && view === 'leaving') cameBack(); });

	// The request read again, the card unlocked, and resume() says where it stands
	async function readBack(id, returnedAs, venue = '') {
		openCard();
		show('starting');
		dlg.classList.remove('is-locked');
		dotsUntil();
		const session = await TDC.getSession(AREA);
		if (!session) {
			stopDots();
			show('failed', 'Please sign in to see your payment.');
			return;
		}
		const { data, error } = await supabaseClient.rpc('tdc_my_top_up', { p_top_up_id: id });
		stopDots();
		if (error) { show('failed'); TDC.showSupabaseError(AREA, error, els.status); return; }
		if (!data) { show('failed', 'TDC (Error): that payment isn\'t one of yours.'); return; }
		resume(data, { returned: returnedAs, venue });
	}

	return { offer, start, resume, pay };
})();
