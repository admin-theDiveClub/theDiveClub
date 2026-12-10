// Staff top-ups page (/staff/top-ups/; 24 Nov; docs/design/shop.md, Stage 1). Any staff at the venue.
// A player asked for credits on the Add credits card and is paying at the bar. Staff find the request
// (the player's QR opens this page with ?code=; or the code is typed; or tapped in the Waiting list),
// see who it is and what to charge, take the money, tap Cash or Card, and confirm. The credits land at
// once (tdc_staff_confirm_top_up, which also refuses your own request and a paid, cancelled or expired
// one). A wrong confirmation is put right by an owner or admin on the player's card on the staff page
// (Add or remove credits), never undone here.
// Since 8 Dec (docs/design/new-ui.md §6) the page stays a queue and a request opens its card (the
// shared pop-up card): who it is, what to charge, Cash or Card as choice buttons, Confirm payment.
// Needs: supabaseClient.js, tdc.js, staff-common.js, parts/common.js, card.js, person.js (parts.css).

TDCLoader.hold((async () => {
	const AREA = 'StaffTopUps';

	const el = (id) => document.getElementById(id);
	const els = {
		lineEl: el('venue-line'), fieldEl: el('venue-field'), selectEl: el('venue-select'), statusEl: el('status-msg'),
		staffArea:  el('staff-area'),
		findForm:   el('find-form'),
		findCode:   el('find-code'),
		findBtn:    el('find-btn'),
		scanBtn:    el('scan-btn'),
		list:       el('waiting-list')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'top-ups page is missing expected elements: ' + missing.join(', '));
		return;
	}

	const session = await TDC.requireSession(AREA);
	if (!session) return;
	const roles = await TDCStaff.loadVenues(AREA, session.user.id, els);
	if (!roles) return;
	els.staffArea.hidden = false;
	TDCCard.area = AREA;

	const venue = () => els.selectEl.value;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	function rand(cents) {
		return 'R' + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
	}
	function ago(iso) {
		const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		const d = new Date(iso);
		return d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
	}
	// ─── The Waiting list ───
	async function loadList() {
		const { data, error } = await TDC.busy(els.list, supabaseClient.rpc('tdc_staff_top_ups', { p_venue_id: venue() }), els.statusEl);
		if (error) {
			TDC.showSupabaseError(AREA, error, els.statusEl);
			return;
		}
		const rows = data || [];
		if (!rows.length) {
			const none = document.createElement('div');
			none.className = 'muted';
			none.textContent = 'Nothing waiting.';
			els.list.replaceChildren(none);
			return;
		}
		// A row a request: who, then its code, credits and when; what to charge at its end
		els.list.replaceChildren(...rows.map((t) => {
			const words = node('span', 'staff-row-words');
			words.append(node('span', null, t.display_name), node('span', 'staff-row-sub', `${t.code} · ${t.credits} credits · ${ago(t.created_at)}`));
			const row = TDCParts.openRow(words, rand(t.pay_cents), () => show(t), 'top-up');
			row.dataset.code = t.code;
			return row;
		}));
	}

	// ─── One request, on its card ───
	// Who it is, what to charge, how they paid as choice buttons, Confirm payment. Only a
	// waiting one can be confirmed; anything else says why.
	function show(t) {
		TDC.status(els.statusEl, '', '');
		const body = node('div', 'staff-request');
		const full = [t.first_name, t.last_name].filter(Boolean).join(' ');
		const pay = node('span', 'staff-pay', rand(t.pay_cents)), code = node('span', 'staff-code', t.code);
		body.append(TDCPerson.head({ display_name: t.display_name, full_name: full, avatar_path: t.avatar_path, badge: false }),
			TDCParts.facts([['Credits', `${t.credits}` + (t.discount_pct ? ` (${t.discount_pct}% off)` : '')], ['To pay', pay], ['Code', code], ['Asked', ago(t.created_at)]]));
		// Paid online (Payments Stage 1, 10 Dec): never at the bar, so never confirmed here
		const method = { cash: 'Cash', card: 'Card', payfast: 'online, through PayFast' }[t.paid_method];
		const said = t.online && t.state !== 'paid'
			? 'This one is paid online, not at the bar: nothing to take. Their credits land when PayFast confirms.'
			: {
				paid: `Already paid${method ? ' (' + method + ')' : ''}. Nothing to do.`,
				expired: 'This request has expired. Ask them to start a new one on their phone.',
				cancelled: 'This request was cancelled. Ask them to show their newest code.'
			}[t.state];
		if (said) body.append(node('p', 'staff-said', said));
		if (t.state === 'waiting' && !t.online) {
			const confirm = node('button', 'btn btn-primary staff-confirm', `Confirm payment · ${rand(t.pay_cents)}`);
			confirm.type = 'button';
			confirm.disabled = true;
			const way = TDCParts.choices([['cash', 'Cash'], ['card', 'Card']], null, () => { confirm.disabled = false; }, 'How they paid');
			confirm.addEventListener('click', async () => {
				if (!way.value) return;
				confirm.disabled = true;
				try {
					const { data, error } = await TDC.busy(confirm, supabaseClient.rpc('tdc_staff_confirm_top_up', {
						p_venue_id: venue(), p_top_up_id: t.id, p_method: way.value
					}), TDCCard.els.status);
					if (error) {
						TDC.showSupabaseError(AREA, error, TDCCard.els.status);
						confirm.disabled = false;
						return;
					}
					TDC.flushEmails();
					TDCCard.close();
					await backToList();
					TDC.status(els.statusEl, `✓ ${t.credits} credits added for ${t.display_name}. Their balance: ${data}.`, 'success');
				} catch (err) {
					TDC.error(AREA, 'unexpected problem confirming that payment.', err, TDCCard.els.status);
					confirm.disabled = false;
				}
			});
			body.append(TDCParts.heading('How they paid'), way.el, confirm);
		}
		TDCCard.open('Top-up', body, null);
	}

	function backToList() {
		// The QR's ?code= is done with once its request has been dealt with.
		if (new URLSearchParams(location.search).has('code')) history.replaceState(null, '', location.pathname);
		return loadList();
	}

	async function find(code) {
		const clean = (code || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
		if (!clean) {
			TDC.status(els.statusEl, 'Please enter a code.', 'error');
			return;
		}
		const { data, error } = await TDC.busy(els.findBtn, supabaseClient.rpc('tdc_staff_find_top_up', { p_venue_id: venue(), p_code: clean }), els.statusEl);
		if (error) {
			TDC.showSupabaseError(AREA, error, els.statusEl);
			return;
		}
		if (!data) {
			TDC.status(els.statusEl, `No request with the code ${clean} here. Check it, or the venue.`, 'error');
			return;
		}
		els.findCode.value = '';
		show(data);
	}
	els.findForm.addEventListener('submit', (e) => {
		e.preventDefault();
		find(els.findCode.value);
	});
	// Scan: the player's QR read from inside the app (scripts/qr-scan.js); it opens
	// this page's ?code= link, or an order's on the Orders page.
	els.scanBtn.addEventListener('click', () => TDCScan.open());

	els.selectEl.addEventListener('change', () => { TDC.status(els.statusEl, '', ''); backToList(); });

	// The player's QR: /staff/top-ups/?code=7K4Q opens straight on the request.
	const fromQr = new URLSearchParams(location.search).get('code');
	await loadList();
	if (fromQr) await find(fromQr);
})(), 'StaffTopUps');
