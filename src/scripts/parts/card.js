// The pop-up card (docs/design/in-place-editing.md §2, "Pop-up card"; UV, 4 Dec):
// "We will manage this through pop-up cards like we implemented for the shop":
// a tap on a part of the page raises the shop's card from the foot (.cc,
// credits-card.css; TDC.cardOpen, cardClose), with the part's name, the bar
// that closes it (nothing kept), the part's controls, a status line, and Save
// (UV: "A save button must be on each pop-up card. It should take effect as the
// button is pressed"): the change is kept and the card sinks away. One card,
// its title, controls and save changed for each part. A card that only shows
// something (the QR) has no Save, as there is nothing to keep.
//
// Moved word for word from the create sandbox (scripts/sandbox-create.js, 4 Dec,
// docs/design/competition-page.md step 1), which now calls it as every page
// does. One change: a page's save may return a promise (a write to the
// database), the card staying up until it settles, and a second press of Save
// while it runs does nothing; the sandbox's saves return at once, as before.
//
//   TDCCard.area = 'Create'                     the [Area] its errors log under
//   TDCCard.open(title, body, save)             save(): false keeps the card up;
//                                               null for a card with no Save
//   TDCCard.turn(title, page, dir)              a further screen (page.tdcSave,
//                                               page.tdcBack), dir 1 on, -1 back
//   TDCCard.swap(page)                          this screen redrawn in place
//   TDCCard.drop(old)                           a screen gone, once its dots are
//   TDCCard.dlg, TDCCard.els                    the dialog; its title, body,
//                                               status, save and back
const TDCCard = (() => {
	'use strict';
	let area = 'Card';
	let cardDlg = null, cardEls = null, cardSave = null, cardBack = null, cardPage = null, saving = false;   // cardPage: the screen showing
	function buildCard() {
		cardDlg = document.createElement('dialog');
		cardDlg.className = 'cc mg-card';
		cardDlg.setAttribute('aria-labelledby', 'mg-card-title');
		cardDlg.dataset.pull = 'off';
		// Back, on a screen after a card's first (turnCard), as the shop's sheet has it
		cardDlg.innerHTML = '<div class="cc-head"><button type="button" class="cc-icon mg-card-back" aria-label="Back" hidden>' +
			'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' +
			'<h2 id="mg-card-title" tabindex="-1" autofocus></h2>' +
			'<button type="button" class="cc-icon" aria-label="Close">✕</button></div>' +
			'<div class="mg-card-body"></div><div class="status" role="status"></div>' +
			'<button type="button" class="btn btn-primary mg-card-save">Save</button>';
		document.body.appendChild(cardDlg);
		const q = (c) => cardDlg.querySelector(c);
		cardEls = { title: q('h2'), body: q('.mg-card-body'), status: q('.status'), save: q('.mg-card-save'), back: q('.mg-card-back') };
		q('.cc-icon[aria-label="Close"]').addEventListener('click', () => TDC.cardClose(cardDlg));
		cardEls.back.addEventListener('click', () => { if (cardBack) cardBack(); });
		cardDlg.addEventListener('click', (e) => { if (e.target === cardDlg) TDC.cardClose(cardDlg); });
		cardEls.save.addEventListener('click', () => {
			if (saving) return;
			let kept;
			try { kept = cardSave(); }
			catch (e) { TDC.error(area, 'the change could not be saved.', e, cardEls.status); return; }
			if (!kept || typeof kept.then !== 'function') { if (kept !== false) TDC.cardClose(cardDlg); return; }
			saving = true;
			// The dots on Save while the write runs (the tournament page, B14)
			TDC.busy(cardEls.save, kept.then((ok) => { if (ok !== false) TDC.cardClose(cardDlg); })
				.catch((e) => TDC.error(area, 'the change could not be saved.', e, cardEls.status))
				.finally(() => { saving = false; }), cardEls.status);
		});
	}
	const ensureCard = () => { if (!cardDlg) buildCard(); };
	// title: the part's name; body: its controls; save(): keeps the change,
	// false if it could not (the card stays); null for a card with nothing to save
	function openCard(title, body, save) {
		ensureCard();
		cardEls.title.textContent = title;
		// The card before goes as a screen does (dropPage): a switch on it may
		// still be served by the dots for a save it set off (the tournament
		// page's Paid, then another card opened at once)
		for (const old of [...cardEls.body.children]) dropPage(old);
		cardEls.body.append(body);
		cardPage = body;
		TDC.status(cardEls.status, '', '');
		cardSave = save;
		cardEls.save.hidden = !save;
		cardBack = null;
		cardEls.back.hidden = true;
		TDC.cardOpen(cardDlg);
	}
	// A card with more than one screen (a list's, then a player's): each screen
	// a page of its own in the card's body, the new one sliding across as the old
	// goes (TDC.cardTurn, as the shop's sheet), dir 1 going on, -1 back. A page
	// brings its own save (page.tdcSave, Save hidden without one) and, on a screen
	// after the first, its own Back (page.tdcBack).
	function turnCard(title, page, dir) {
		const old = cardPage;
		const turn = TDC.cardTurn(cardDlg, old);
		cardEls.title.textContent = title;
		cardEls.body.append(page);
		cardPage = page;
		TDC.status(cardEls.status, '', '');
		cardSave = page.tdcSave || null;
		cardEls.save.hidden = !cardSave;
		cardBack = page.tdcBack || null;
		cardEls.back.hidden = !cardBack;
		turn(page, dir, dropPage);
	}
	// This screen drawn again in place, the card's height following
	function swap(page) {
		TDC.cardResize(cardDlg, () => { cardEls.body.replaceChildren(page); cardPage = page; });
	}
	// A screen gone from the card leaves the page once nothing on it is still
	// served by the dots (a switch just changed, tdc-controls.js: Paid tapped,
	// then Save at once), or the dots lose it mid-trace and say so; until then it
	// stays, hidden
	function dropPage(old) {
		if (old.querySelector('[data-dots]:not([data-dots=""])')) { old.hidden = true; setTimeout(() => dropPage(old), 250); return; }
		old.remove();
	}
	return {
		set area(a) { area = a; },
		open: openCard,
		turn: turnCard,
		swap,
		drop: dropPage,
		close: () => { if (cardDlg) TDC.cardClose(cardDlg); },
		get dlg() { ensureCard(); return cardDlg; },
		get els() { ensureCard(); return cardEls; }
	};
})();
