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
//                                               null for a card with no Save;
//                                               body.tdcBack: its Back, opened on a
//                                               screen after its first
//   TDCCard.turn(title, page, dir)              a further screen (page.tdcSave,
//                                               page.tdcBack), dir 1 on, -1 back
//                                               (and page.tdcSaveWords, Save's words
//                                               where it is not a save: Create)
//   TDCCard.swap(page)                          this screen redrawn in place
//   TDCCard.drop(old)                           a screen gone, once its dots are
//   TDCCard.dlg, TDCCard.els                    the dialog; its title, body,
//                                               status, save and back
//   TDCCard.picture(target)                     the picture screen: { body, save }
//   TDCCard.playerPicture(player, target)       the same for a player's own: the circle, or initials
//   TDCCard.name(title, o)                      the name card: one box, Enter saves
//   TDCCard.writer(area, after)                 a page's write(status, work)
//   TDCCard.call(fn, args)                      a database call that throws
//   TDCCard.lock = { line(), live }             who may only look (below)
//
// A card shown to somebody who may not change what it holds (UV, 8 Dec:
// "anyone can open the cards and see what is set, but the controls are locked
// for anyone who does not run it"). The page says who that is, once:
// lock.line() answers the line to say, or '' for whoever may change things.
// While it answers a line, every card the page opens is locked after its body
// is built: each control off (a custom part follows its element's disabled,
// tdc-controls.js), nothing in it takes a tap or the keyboard, no Save, the
// line under the title. What matches lock.live stays as it is: a row that
// only moves to another screen, which is then locked the same way. A card is
// watched while it is up, so what it draws later (a list read afterwards, a
// control switched back on) is locked too. A card that is everybody's
// (body.tdcFree: a QR, the details, a card that decides for itself who may
// change what) is left alone, and so are the screens it turns to.
const TDCCard = (() => {
	'use strict';
	let area = 'Card';
	let cardDlg = null, cardEls = null, cardSave = null, cardBack = null, cardPage = null, saving = false;   // cardPage: the screen showing
	let lock = null, lockedNow = false, cardFree = false;   // the page's lock; this card locked; this card everybody's
	const CONTROLS = 'button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';
	function lockIn(root) {
		for (const el of root.querySelectorAll(CONTROLS)) {
			if (lock.live && el.closest(lock.live)) continue;
			if ('disabled' in el) { if (!el.disabled) el.disabled = true; }
			else if (el.getAttribute('aria-disabled') !== 'true') { el.setAttribute('aria-disabled', 'true'); el.tabIndex = -1; }
		}
		if (lock.live) for (const el of root.querySelectorAll(lock.live)) if (el.dataset.cardLive === undefined) el.dataset.cardLive = '';   // credits-card.css: it still takes a tap
	}
	// After a screen is the card's: locked or not, said, and its Save gone
	function applyLock() {
		const line = lock && !cardFree ? lock.line() : '';
		lockedNow = !!line;
		cardDlg.classList.toggle('is-locked', lockedNow);
		cardEls.locked.textContent = line || '';
		cardEls.locked.hidden = !lockedNow;
		if (!lockedNow) return;
		cardSave = null;
		cardEls.save.hidden = true;
		lockIn(cardEls.body);
	}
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
			'<p class="hint mg-card-locked" hidden></p>' +
			'<div class="mg-card-body"></div><div class="status" role="status"></div>' +
			'<button type="button" class="btn btn-primary mg-card-save">Save</button>';
		document.body.appendChild(cardDlg);
		const q = (c) => cardDlg.querySelector(c);
		cardEls = { title: q('h2'), body: q('.mg-card-body'), status: q('.status'), save: q('.mg-card-save'), back: q('.mg-card-back'), locked: q('.mg-card-locked') };
		// A locked card stays locked whatever it draws afterwards
		new MutationObserver(() => { if (lockedNow) lockIn(cardEls.body); }).observe(cardEls.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
		q('.cc-icon[aria-label="Close"]').addEventListener('click', () => TDC.cardClose(cardDlg));
		cardEls.back.addEventListener('click', () => { if (cardBack) cardBack(); });
		cardDlg.addEventListener('click', (e) => { if (TDC.cardOff(cardDlg, e)) TDC.cardClose(cardDlg); });
		cardEls.save.addEventListener('click', () => {
			if (saving || !cardSave) return;   // a locked card has none (Enter in a box presses Save)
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
		cardEls.save.textContent = body.tdcSaveWords || 'Save';
		cardBack = body.tdcBack || null;   // a card opened on a later screen (a player tapped on the page, 15 Dec) goes back to its first
		cardEls.back.hidden = !cardBack;
		cardFree = !!body.tdcFree;
		applyLock();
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
		cardEls.save.textContent = page.tdcSaveWords || 'Save';
		cardBack = page.tdcBack || null;
		cardEls.back.hidden = !cardBack;
		if (page.tdcFree !== undefined) cardFree = !!page.tdcFree;   // else as the card it is a screen of
		applyLock();
		turn(page, dir, dropPage);
	}
	// This screen drawn again in place, the card's height following
	function swap(page) {
		TDC.cardResize(cardDlg, () => { cardEls.body.replaceChildren(page); cardPage = page; if (lockedNow) lockIn(cardEls.body); });
	}
	// A screen gone from the card leaves the page once nothing on it is still
	// served by the dots (a switch just changed, tdc-controls.js: Paid tapped,
	// then Save at once), or the dots lose it mid-trace and say so; until then it
	// stays, hidden
	function dropPage(old) {
		if (old.querySelector('[data-dots]:not([data-dots=""])')) { old.hidden = true; setTimeout(() => dropPage(old), 250); return; }
		old.remove();
	}
	// The picture screen's body and its Save (in-place-editing.md §2, "Picture
	// screen"), for any picture: the picture as it shows, Choose a picture
	// (Change once there is one) and Remove; the picture prepared in the
	// browser (TDC.preparePicture: 512px, re-encoded, location stripped), kept
	// on the card's Save. Moved word for word from the tournament page
	// (competition.js, pictureBody) on 8 Dec.
	//   target: { now (the picture's address, or null), bucket, owner (its
	//     folder), set(path) → the old path (it names the new one, or null),
	//     box(address) → how it is drawn, write(status, work) → the page's own
	//     write (resolves to whether it was kept), area, size (512), whole
	//     (the whole picture, not its middle square) }
	//   → { body, save }
	function picture(target) {
		ensureCard();
		const AREA = target.area || area;
		let picked = target.now, blob = null;
		const body = document.createElement('div');
		body.innerHTML = '<div class="mg-card-preview"></div><div class="mg-card-row">' +
			'<button type="button" class="btn btn-secondary btn-sm"></button>' +
			'<button type="button" class="btn btn-danger btn-sm">Remove</button></div>' +
			'<input type="file" accept="image/*" hidden>';
		const preview = body.querySelector('.mg-card-preview'), [choose, remove] = body.querySelectorAll('button');
		const file = body.querySelector('input');
		const show = () => {
			preview.replaceChildren(target.box(picked));
			choose.textContent = picked ? 'Change the picture' : 'Choose a picture';
			remove.hidden = !picked;
		};
		choose.addEventListener('click', () => file.click());
		// The dots on the button from the picture's choosing to its being shown (UV,
		// 29 Oct: never a loading message)
		file.addEventListener('change', () => TDC.busy(choose, (async () => {
			const f = file.files && file.files[0];
			file.value = '';
			if (!f) return;
			TDC.status(cardEls.status, '', '');
			try {
				const ready = await TDC.preparePicture(f, target.size || 512, AREA, cardEls.status, target.whole ? { whole: true } : undefined);
				if (!ready) return;
				blob = ready;
				picked = await new Promise((done, fail) => {
					const r = new FileReader();
					r.onload = () => done(r.result);
					r.onerror = () => fail(r.error);
					r.readAsDataURL(blob);
				});
				show();
			} catch (e) {
				TDC.error(AREA, 'the picture could not be read.', e, cardEls.status);
			}
		})(), cardEls.status));
		remove.addEventListener('click', () => { picked = null; blob = null; show(); });
		show();
		const save = () => {
			if (picked === target.now) return true;   // nothing changed
			let uploaded = null;
			return target.write(cardEls.status, async () => {
				if (blob) {
					uploaded = target.owner + '/' + crypto.randomUUID() + '.' + (blob.type === 'image/webp' ? 'webp' : 'jpg');
					const { error } = await supabaseClient.storage.from(target.bucket).upload(uploaded, blob, { contentType: blob.type, upsert: false });
					if (error) { uploaded = null; throw error; }
				}
				let old;
				try { old = await target.set(uploaded); }
				catch (e) {
					if (uploaded) await supabaseClient.storage.from(target.bucket).remove([uploaded]);   // not named, so not left behind
					throw e;
				}
				if (old) {
					const { error } = await supabaseClient.storage.from(target.bucket).remove([old]);
					if (error) console.error('[' + AREA + '] the old picture could not be deleted; it only takes up room.', error);
				}
			});
		};
		return { body, save };
	}
	// The picture screen for a player's own picture, on their profile (player.js) and
	// on Personal details (account-card.js): a circle, the photo or the initials.
	//   player: { id, avatar_path, display_name }; target: what is the caller's own
	//   (set, write, area), as picture() has them
	function playerPicture(player, target) {
		const box = (address) => {
			const pic = document.createElement('span');
			pic.className = 'mg-card-player-pic';
			if (address) { const img = document.createElement('img'); img.src = address; img.alt = ''; pic.append(img); }
			else pic.textContent = TDCParts.initials(player.display_name);
			return pic;
		};
		return picture({ now: TDC.pictureUrl('player-avatars', player.avatar_path), bucket: 'player-avatars', owner: player.id, box, ...target });
	}
	// The name card (in-place-editing.md §2, "The banner as the editor"; UV,
	// 4 Dec: "a card with just a text input and control buttons"): one box, up
	// to 120 characters, two at least; Enter saves. Opened at once, the box
	// focused. Moved from the tournament page (competition.js, nameCard) on
	// 20 Dec, so a championship's banner opens the same card (UV: "The
	// competitions page and championships page should be using the same
	// elements").
	//   name(title, { value, label (the box's aria-label), what (the thing
	//     named, for "Give the … a name first."), save(name, status) → as a
	//     card's save })
	function name(title, o) {
		const body = document.createElement('div');
		body.innerHTML = '<input type="text" id="mg-name" maxlength="120" autocomplete="off">';
		const input = body.firstChild;
		input.setAttribute('aria-label', o.label);
		input.value = o.value || '';
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		openCard(title, body, () => {
			const v = input.value.trim();
			if (v.length < 2) {
				TDC.status(cardEls.status, 'Give the ' + o.what + ' a name first.', '');
				input.focus();
				return false;
			}
			return o.save(v, cardEls.status);
		});
		input.focus();
	}
	// A page's write for a card with no page of its own behind it: the work is
	// run, a refusal said on the status given in the database's words, then the
	// page's own reading again (after). Resolves to whether it was kept.
	function writer(areaName, after) {
		return async (statusTo, run) => {
			try { await run(); }
			catch (e) { TDC.showSupabaseError(areaName, e, statusTo); return false; }
			if (after) {
				try { await after(); }
				catch (e) { TDC.error(areaName, 'the change was made, but the page could not be read again. Reload it.', e, statusTo); return false; }
			}
			return true;
		};
	}
	// A database call that throws its refusal, for a write
	async function call(fn, args) {
		const { data, error } = await supabaseClient.rpc(fn, args);
		if (error) throw error;
		return data;
	}
	return {
		set area(a) { area = a; },
		set lock(l) { lock = l; },
		get locked() { return lockedNow; },
		open: openCard,
		turn: turnCard,
		swap,
		drop: dropPage,
		close: () => { if (cardDlg) TDC.cardClose(cardDlg); },
		picture, playerPicture, name, writer, call,
		get dlg() { ensureCard(); return cardDlg; },
		get els() { ensureCard(); return cardEls; }
	};
})();
