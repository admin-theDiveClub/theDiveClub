// The payment accounts card (Payments Stage 1, step 1; docs/design/payments.md §4;
// docs/systems/payments.md). A venue's accounts, where its online payments land: The Dive
// Club's PayFast account first. A pop-up card (TDCCard): the accounts as rows that open
// (TDCParts.openRow), each saying its state, and Add an account; an account's own screen holds
// its name, merchant ID and key, the passphrase, Sandbox or Live, whether it is the default, and
// its state, and Check with PayFast (step 3: the payments function tries the saved merchant ID and
// passphrase on PayFast's API; passed, Live can be chosen), and the notices that told the site
// owner something (the last 30 days). Kept on the card's Save (definitions keep on Save; in-place-editing.md §1), then
// the page reads itself again.
//
// Opened from a venue's page (UV, 10 Dec: the venue page, linked later from an event's entries
// pop-up, which Stage 2 adds) for whoever may manage the venue's payments: the site owner, for
// now. The database decides who may (private.tdc_can_manage_payments) and answers
// may_manage false to anybody else, so the page shows nothing to them.
//
// The passphrase is a secret (CLAUDE.md §1): typed here, sent once to tdc_set_payment_passphrase
// (into Vault), never read back. Once saved the card says "Saved" with Change.
// Sandbox (PayFast's test system) is offered only on the local copy (UV, 10 Dec: test payments only
// there); an account already on Sandbox shows it, so it can be moved to Live.
//
//   TDCPayments.read(venueId)                               → { may_manage, accounts }
//   TDCPayments.open({ venueId, accounts, accountId, after }) the card, at that account
//                                                            (accountId 'new': a new one)
//   TDCPayments.STATE                                       the states in words
//
// Needs: tdc.js, parts/common.js (TDCParts), parts/card.js (TDCCard); parts.css.

const TDCPayments = (() => {
	'use strict';
	const AREA = 'Payments';
	const STATE = { not_connected: 'Not connected', testing: 'Testing', live: 'Live', paused: 'Paused' };
	const STATE_HINT = {
		not_connected: 'Nothing is offered.',
		testing: 'Card and Instant EFT are offered only to whoever manages payments, to try it.',
		live: 'Card and Instant EFT are offered to everybody.',
		paused: 'Card and Instant EFT are hidden everywhere at this venue.'
	};
	// A notice's outcome in a word or two (docs/systems/payments.md, "PayFast's notice")
	const NOTICE = { failed: 'Failed', error: 'Not checked', paid_twice: 'Paid twice', unknown: 'Unknown payment', missed: 'Missed' };
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// The local copy (supabaseClient.js): only there is PayFast's test system offered
	const onLocalCopy = () => typeof TDC_LOCAL_DB !== 'undefined' && TDC_LOCAL_DB === true;

	async function read(venueId) {
		const { data, error } = await supabaseClient.rpc('tdc_payment_accounts', { p_venue_id: venueId });
		if (error) throw error;
		return data;
	}

	// An account's state in words, Sandbox and default after it
	function said(a) {
		return [STATE[a.state] || a.state, a.mode === 'sandbox' ? 'Sandbox' : '', a.is_default ? 'Default' : ''].filter(Boolean).join(' · ');
	}

	// ─── The list: a row an account, then Add an account ───
	function listPage(o) {
		const page = node('div', 'pay-accounts');
		const rows = o.accounts.map((a) => TDCParts.openRow(a.name, said(a), () => TDCCard.turn(a.name, accountPage(o, a), 1), 'account'));
		if (!rows.length) page.append(node('p', 'muted', 'No payment account yet.'));
		page.append(...rows);
		const add = node('button', 'btn btn-secondary btn-sm pay-add', 'Add an account');
		add.type = 'button';
		add.dataset.noDots = '';
		add.addEventListener('click', () => TDCCard.turn('New account', accountPage(o, null), 1));
		page.append(add, node('p', 'hint', 'Only the site owner sees this, for now.'));
		return page;
	}

	// ─── An account: its details, passphrase, Sandbox or Live, default and state ───
	function accountPage(o, a) {
		const page = node('div', 'mg-entry-set pay-account');
		const box = (value, attrs) => TDCParts.input('text', value || '', Object.assign({ autocomplete: 'off', spellcheck: 'false' }, attrs));
		const name = box(a ? a.name : (o.accounts.length ? '' : 'The Dive Club'), { maxlength: '60' });
		const merchantId = box(a && a.merchant_id, { inputmode: 'numeric', maxlength: '20' });
		const merchantKey = box(a && a.merchant_key, { maxlength: '64' });
		page.append(
			TDCParts.field('Name', name, 'What the club calls it, e.g. "The Dive Club" or "Sipho\'s tournaments".'),
			TDCParts.field('Merchant ID', merchantId, 'From PayFast: Settings, Developer settings.'),
			TDCParts.field('Merchant key', merchantKey, 'On the same page.')
		);

		// The passphrase: typed once, never shown again. Saved: a line with Change.
		const secret = TDCParts.input('password', '', { autocomplete: 'new-password', spellcheck: 'false', maxlength: '100' });
		const secretField = TDCParts.field('Passphrase', secret, 'Paste it from your password manager. It is kept encrypted and never shown again.');
		if (a && a.passphrase_saved) {
			const kept = node('div', 'field pay-secret');
			const line = node('div', 'pay-secret-line');
			const change = node('button', 'btn btn-secondary btn-sm', 'Change');
			change.type = 'button';
			change.dataset.noDots = '';
			line.append(node('span', null, 'Saved'), change);
			kept.append(node('label', null, 'Passphrase'), line);
			secretField.hidden = true;
			change.addEventListener('click', () => TDC.cardResize(TDCCard.dlg, () => { kept.hidden = true; secretField.hidden = false; secret.focus(); }));
			page.append(kept);
		}
		page.append(secretField);

		// Sandbox (PayFast's test system) only on the local copy, or where an account already is
		const modes = [['live', 'Live']];
		if (onLocalCopy() || (a && a.mode === 'sandbox')) modes.unshift(['sandbox', 'Sandbox']);
		const mode = TDCParts.choices(modes, a ? a.mode : (onLocalCopy() ? 'sandbox' : 'live'), null, 'Sandbox or Live');
		page.append(TDCParts.heading('PayFast'), mode.el);
		if (modes.length > 1) page.append(node('p', 'hint', 'Sandbox is PayFast\'s test system: no money moves. Offered on the local copy only.'));

		// Default: the account that takes the top-ups on the Add credits card
		let makeDefault = null;
		if (a && a.is_default) page.append(node('p', 'hint pay-default', 'The default account: it takes the top-ups on the Add credits card.'));
		else if (a || o.accounts.length) {
			const id = 'pay-default-' + (a ? a.id : 'new');
			const row = node('div', 'field field-beside');
			row.innerHTML = '<label for="' + id + '">Make this the default</label><input type="checkbox" id="' + id + '">';
			makeDefault = row.querySelector('input');
			page.append(row);
		}

		// The state (a new account starts Not connected)
		let state = null;
		if (a) {
			const stateHint = node('p', 'hint');
			state = TDCParts.choices(Object.entries(STATE), a.state, (k) => { stateHint.textContent = STATE_HINT[k]; }, 'State');
			const live = state.el.querySelector('[data-choice="live"]');
			if (live && !a.checked_at && a.state !== 'live') {
				live.disabled = true;
				live.title = 'Live is offered once the details pass Check with PayFast.';
			}
			stateHint.textContent = STATE_HINT[a.state] + (a.checked_at ? '' : ' Live is offered once the details pass Check with PayFast.');
			page.append(TDCParts.heading('State'), state.el, stateHint);

			// Check (step 3): the saved details, tried on PayFast's API by the payments function.
			// Passed, Live is offered at once (the function answers with the account as the
			// database now has it).
			const checkField = node('div', 'field pay-secret');
			const checkLine = node('div', 'pay-secret-line pay-check');
			const checkSaid = node('span');
			const checkBtn = node('button', 'btn btn-secondary btn-sm', 'Check');
			checkBtn.type = 'button';
			const showChecked = (at) => {
				checkSaid.textContent = at ? 'Passed · ' + new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not checked yet';
				checkSaid.classList.toggle('is-unchecked', !at);
			};
			showChecked(a.checked_at);
			checkLine.append(checkSaid, checkBtn);
			checkField.append(node('label', null, 'Check with PayFast'), checkLine);
			page.append(checkField, node('p', 'hint', 'Tries the saved merchant ID and passphrase on PayFast. The merchant key is proved by the first payment.'));
			const before = { name: name.value, id: merchantId.value, key: merchantKey.value, mode: mode.value };
			checkBtn.addEventListener('click', () => {
				const status = TDCCard.els.status;
				TDC.status(status, '', '');
				const changed = secret.value || name.value !== before.name || merchantId.value !== before.id || merchantKey.value !== before.key || mode.value !== before.mode;
				if (changed) { TDC.status(status, 'Save first, then Check: it tries the details as they are saved.', 'error'); return; }
				if (!a.passphrase_saved || !a.merchant_id) { TDC.status(status, 'Fill in the merchant ID and passphrase, and Save, before Check.', 'error'); return; }
				TDC.busy(checkBtn, (async () => {
					try {
						const { data, error } = await supabaseClient.functions.invoke('payments/check', { body: { venue_id: o.venueId, account_id: a.id } });
						if (error) {
							let said = null;
							try { const j = await error.context.json(); said = j && j.error; } catch (e) { /* no words came back: said below */ }
							console.error('[' + AREA + '] Check did not pass.', error);
							TDC.status(status, said || 'TDC (Error): could not reach the payments service. Nothing changed.', 'error');
							return;
						}
						a.checked_at = data.account.checked_at;
						showChecked(a.checked_at);
						const live = state.el.querySelector('[data-choice="live"]');
						if (live) { live.disabled = false; live.title = ''; }
						stateHint.textContent = STATE_HINT[state.value];
						TDC.status(status, 'PayFast accepted the details. Live can be chosen.', 'success');
					} catch (err) {
						TDC.error(AREA, 'Check could not run. Nothing changed.', err, status);
					}
				})(), status);
			});
		}

		if (a && a.notices && a.notices.length) page.append(noticesEl(o, a));

		const write = TDCCard.writer(AREA, o.after);
		page.tdcBack = () => TDCCard.turn('Payments', listPage(o), -1);
		page.tdcSave = () => {
			const status = TDCCard.els.status;
			if (!name.value.trim()) { TDC.status(status, 'Please give the account a name.', 'error'); name.focus(); return false; }
			const typed = secret.value;
			return write(status, async () => {
				// The details first (a new account is made here), then the passphrase, then the state:
				// Testing needs the passphrase saved.
				const saved = await TDCCard.call('tdc_save_payment_account', {
					p_account_id: a ? a.id : null, p_venue_id: o.venueId, p_name: name.value,
					p_mode: mode.value, p_merchant_id: merchantId.value, p_merchant_key: merchantKey.value,
					p_make_default: !!(makeDefault && makeDefault.checked)
				});
				if (typed) await TDCCard.call('tdc_set_payment_passphrase', { p_account_id: saved.id, p_passphrase: typed });
				// Only a state chosen here is sent: new details or a new passphrase take a live
				// account back to Testing by themselves, and that stands unless another was chosen
				if (state && state.value !== a.state) {
					await TDCCard.call('tdc_set_payment_state', { p_account_id: saved.id, p_state: state.value });
				}
			});
		};
		return page;
	}

	// ─── The notices that told the site owner something (step 3) ───
	// The last 30 days, newest first, a missed payment still to land first; each its time, what
	// happened and the database's words. A missed payment that can land has Land (UV, 10 Dec: the late
	// check never lands by itself): the one lander, then the notices drawn again from the account the
	// database answers with.
	function noticesEl(o, a) {
		const box = node('div', 'pay-notices');
		const draw = () => {
			box.replaceChildren(TDCParts.heading('Notices'));
			for (const n of a.notices) {
				const item = node('div', 'pay-notice');
				const when = new Date(n.received_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
				const head = node('p', 'pay-notice-head');
				head.append(node('span', null, when + ' · '), node('strong', null, NOTICE[n.outcome] || n.outcome));
				if (n.outcome === 'missed' && n.landed) head.append(node('span', 'pay-notice-landed', ' · Landed'));
				item.append(head, node('p', 'hint', n.words));
				if (n.can_land) {
					const land = node('button', 'btn btn-secondary btn-sm pay-land', 'Land');
					land.type = 'button';
					land.addEventListener('click', () => {
						const status = TDCCard.els.status;
						TDC.status(status, '', '');
						TDC.busy(land, (async () => {
							try {
								const fresh = await TDCCard.call('tdc_land_missed_payment', { p_event_id: n.id });
								a.notices = fresh.notices;
								TDC.cardResize(TDCCard.dlg, draw);
								TDC.status(status, 'Landed: the credits are in their balance.', 'success');
							} catch (e) {
								TDC.showSupabaseError(AREA, e, status);
							}
						})(), status);
					});
					item.append(land);
				}
				box.append(item);
			}
		};
		draw();
		return box;
	}

	// The card, at its list, or at one account ('new' for a new one)
	function open(o) {
		const list = listPage(o);
		TDCCard.open('Payments', list, null);
		const a = o.accountId && o.accountId !== 'new' ? o.accounts.find((x) => x.id === o.accountId) : null;
		if (a) TDCCard.turn(a.name, accountPage(o, a), 1);
		else if (o.accountId === 'new') TDCCard.turn('New account', accountPage(o, null), 1);
	}

	return { STATE, read, open, said };
})();
