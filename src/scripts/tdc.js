// Shared helpers for The Dive Club pages.
// Loaded on every page by layout.html, after supabaseClient.js.

const TDC = (() => {

	// Unexpected problem: log it, and show "TDC (Error): …" on the page if a target is given.
	function error(area, message, detail, targetEl) {
		console.error(`[${area}] ${message}`, detail ?? '');
		if (targetEl) {
			targetEl.textContent = `TDC (Error): ${message}`;
			targetEl.className = 'status error';
		}
	}

	// Normal message for the person using the page. type: 'success', 'error' or '' (neutral).
	function status(targetEl, message, type) {
		if (!targetEl) {
			console.error('[TDC] status() called without a target element for message:', message);
			return;
		}
		targetEl.textContent = message;
		targetEl.className = 'status' + (type ? ' ' + type : '');
	}

	// A screen left on its own (UV, 2 Dec, the tournament follow page on a TV:
	// "We need to make sure errors hide quicker for the TV view only"): every
	// error line under root (a .status.error, as error() and status() draw
	// it) clears itself ms after it appears, the console keeping the error.
	// A new message in the same line starts the wait again. Called only by a
	// TV's pages (tournament-follow.js, tournament-bracket.js with &tv=1).
	function fadeErrors(root, ms) {
		const timers = new WeakMap();   // line -> { text, timer }
		const check = () => {
			for (const el of root.querySelectorAll('.status.error')) {
				const text = el.textContent;
				const was = timers.get(el);
				if (was && was.text === text) continue;
				if (was) clearTimeout(was.timer);
				timers.set(el, {
					text,
					timer: setTimeout(() => {
						timers.delete(el);
						if (el.classList.contains('error') && el.textContent === text) {
							el.textContent = '';
							el.classList.remove('error');
						}
					}, ms)
				});
			}
		};
		new MutationObserver(check).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
		check();
	}

	// Error from a Supabase call. Database functions already return messages written for people,
	// and unexpected ones already start with "TDC (Error)", so the message is shown as-is.
	function showSupabaseError(area, err, targetEl) {
		console.error(`[${area}]`, err);
		const message = err && err.message ? err.message : 'TDC (Error): unknown problem, see console.';
		status(targetEl, message, 'error');
	}

	// Current session, or null. A failure to check is reported, never hidden.
	async function getSession(area) {
		const { data, error: err } = await supabaseClient.auth.getSession();
		if (err) {
			error(area, 'could not check login status.', err);
			return null;
		}
		return data.session;
	}

	// For pages (and taps) that need a login: the sign-in card over this page
	// (UV, 28 Nov; sign-in.js), which reloads it once signed in. Until 28 Nov
	// this sent the visitor to /accounts/ and back.
	async function requireSession(area) {
		const session = await getSession(area);
		if (!session) {
			signInHere();
			return null;
		}
		return session;
	}

	// The card, and if it is closed without signing in, one line at the top of
	// the page to open it again. Nothing on the page is hidden: a public league
	// tab asks for a sign-in only on a tap.
	function signInHere() {
		if (typeof TDCSignIn === 'undefined') {
			error('SignIn', 'the sign-in card is missing (sign-in.js); going to the login page.');
			location.replace('/accounts/?next=' + encodeURIComponent(location.pathname + location.search));
			return;
		}
		TDCSignIn.open({ onClose() { signedOutLine(); } });
	}

	// That line by itself, the card not opened: for a page somebody is watching
	// that finds its sign-in gone (8 Dec, the tournament page and its TV page:
	// a card must not rise over a screen nobody is touching). Log In opens the
	// card. hint: a smaller line under it, what the page has stopped doing.
	function signedOutLine(hint) {
		if (document.getElementById('tdc-signed-out')) return;
		// A message pill since 8 Dec (parts/common.js, on every page; new-ui.md §10 AC3)
		const host = document.querySelector('main') || document.body;
		const note = document.createElement('div');
		note.id = 'tdc-signed-out';
		note.className = 'tdc-signed-out';
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'btn btn-primary btn-sm';
		btn.textContent = 'Log In';
		btn.addEventListener('click', signInHere);   // the card; closed again, this line is here already
		host.prepend(note);
		if (typeof TDCParts === 'undefined') { error('SignIn', 'the message pill is missing (parts/common.js), so the line is plain.'); note.append('You’re not signed in. ' + (hint ? hint + ' ' : ''), btn); return; }
		TDCParts.message(note, 'You’re not signed in', { hint: hint || '', buttons: [btn] });
	}

	// Only allow redirects to pages on this site (stops "?next=https://evil.site" tricks).
	function safeNext(fallback = '/') {
		const next = new URLSearchParams(location.search).get('next');
		if (!next) return fallback;
		// Read as the browser will read it, and kept only when it stays on this
		// site (audit B3, 8 Dec). The text alone is not enough: "/\evil.example"
		// begins with one slash and is "//evil.example" to a browser, another
		// site, and a tab or a line break inside it is dropped the same way.
		try {
			const to = new URL(next, location.origin);
			if (to.origin === location.origin && next.startsWith('/')) return to.pathname + to.search + to.hash;
		} catch (e) { /* not an address at all: the fallback */ }
		return fallback;
	}

	// The logged-in person's player row.
	async function getMyPlayer(area, userId, targetEl) {
		const { data, error: err } = await supabaseClient
			.from('tbl_players')
			.select('id, display_name, first_name, last_name, player_type, avatar_path')
			.eq('user_id', userId)
			.maybeSingle();

		if (err) {
			error(area, 'could not load your player profile.', err, targetEl);
			return null;
		}
		if (!data) {
			error(area, 'no player profile found for this account.', { userId }, targetEl);
			return null;
		}
		return data;
	}

	// Anybody signed in may run tournaments and leagues, three unfinished at once
	// (UV, 14 Dec); a venue's owner as many as they like. The database counts
	// them and refuses (private.tdc_check_event_limit, 20261214071500): this is
	// the same sentence beforehand, or '' when they may make another. A failure
	// to ask is shown and stops nobody, as the database still decides.
	async function eventLimit(area, targetEl) {
		const { data, error: err } = await supabaseClient.rpc('tdc_event_limit');
		if (err) {
			error(area, 'could not check how many events you are running.', err, targetEl);
			return '';
		}
		return data || '';
	}

	// Send any notification pushes that are waiting.
	//
	// Notification rows are written inside the database — by the function or
	// trigger that owns the moment — so the page that caused them does not
	// know how many were written or to whom, and cannot compose them. All it
	// can do is say "something happened, go and look". That is this.
	//
	// Cheap to call and safe to call often: it asks for a count first and
	// does nothing at all in the common case, which is that nothing is
	// waiting. Never awaited by anything that matters and never surfaced to
	// the person — a push that does not go out costs the push and nothing
	// else, because the notification is already recorded and will be in
	// their tray. Failures go to the console and no further.
	async function flushPushes() {
		// The shop's receipt emails ride on the same sweep (shop Stage 5): every page that
		// sends pushes sends waiting emails too. Never awaited, as the pushes aren't. So does the
		// payments late check (Payments step 3).
		flushEmails();
		flushPaymentHistory();
		try {
			const { data: waiting, error } = await supabaseClient.rpc('tdc_pushes_waiting');
			if (error || !(waiting > 0)) return;

			// Up to three rounds. One sweep takes a fixed batch, and a round
			// of a tournament can tell sixteen people at once; the cap stops
			// a backlog turning one page load into a long run of requests.
			for (let i = 0; i < 3; i++) {
				const { data, error: sendError } = await supabaseClient.functions.invoke('notify-push');
				if (sendError) { console.error('[Push] could not send notifications.', sendError); return; }
				if (!data || !data.more) return;
			}
		} catch (e) {
			console.error('[Push] could not send notifications.', e);
		}
	}

	// Send any shop receipt emails that are waiting (send-shop-emails; migration
	// shop_receipt_emails). The same shape as the pushes: a count first, nothing in the
	// common case, and the edge function is told nothing. A missed sweep leaves the email
	// waiting for the next one (it is skipped after a day). Console only, never the page.
	async function flushEmails() {
		try {
			const { data: waiting, error } = await supabaseClient.rpc('tdc_shop_emails_waiting');
			if (error || !(waiting > 0)) return;
			for (let i = 0; i < 3; i++) {
				const { data, error: sendError } = await supabaseClient.functions.invoke('send-shop-emails');
				if (sendError) { console.error('[Email] could not send receipt emails.', sendError); return; }
				if (!data || !data.more) return;
			}
		} catch (e) {
			console.error('[Email] could not send receipt emails.', e);
		}
	}

	// The payments late check (Payments step 3; docs/systems/payments.md, "The late check"):
	// PayFast's own record of what was paid, read for any payment that never landed. UV, 11 Dec:
	// set off by page loads of anyone signed in, as the pushes and emails are. The database says
	// whether a read is due (an online payment still waiting, not read in the last hour); nothing
	// is asked in the common case, and the function is told nothing. Console only, never the page.
	async function flushPaymentHistory() {
		try {
			const { data: { session } } = await supabaseClient.auth.getSession();
			if (!session) return;
			const { data: due, error } = await supabaseClient.rpc('tdc_payment_history_due');
			if (error || !(due > 0)) return;
			const { error: readError } = await supabaseClient.functions.invoke('payments/history', { body: {} });
			if (readError) console.error('[Payments] the late check could not run.', readError);
		} catch (e) {
			console.error('[Payments] the late check could not run.', e);
		}
	}

	// ─── Saving: one queue, nothing turned away ───
	// A click is never refused because an earlier save is still going (UV,
	// 24 Oct). Every save on a page waits its turn in this one queue and runs
	// in the order it was made, never two at once, so two saves cannot race
	// and finish the wrong way round. That race is why pages used to have a
	// "busy" flag that dropped the second click, without saying so.
	let writeTail = Promise.resolve();
	function queued(task) {
		const run = writeTail.then(task);
		writeTail = run.catch(() => {});
		return run;
	}

	// A page's saves. Each goes into the queue; the page is read again once,
	// when the last save of a burst has finished, so quick clicks do not
	// flicker back while the others are still saving (and a ring stays
	// orbiting until then). A failed save does not stop the rest: the errors
	// are kept and shown after that re-read, so it cannot wipe them, and the
	// re-read shows what the database actually holds.
	//
	//   const { write } = TDC.writer({ area, status: el, reload, after });
	//   const ok = await write('Saving', () => supabaseClient.rpc(...), done);
	//     reload  async, read the page again; returns true / false
	//     after   once a burst has saved and been read again (pushes)
	//     done    (data) => the message for success, optional
	//   ok is true when this save worked and the re-read after it did.
	//
	// A big action (generate the fixtures, redraw, save the settings) passes
	// { single: key }: pressing it again while it is still waiting or running
	// joins the first press rather than doing it twice. Nothing is refused;
	// the second press simply is the first. The key says what counts as the
	// same press ('generate', or 'start-' + a fixture's id); true means the
	// action's own words.
	//
	// The dots (scripts/dots.js): { dots: el } gives this save to the dots,
	// which play on el until the burst has saved and been read again (a save
	// that failed ends them too; the page's own message says why, on its
	// status line, which the dots also use for their own failures). follow
	// goes to TDCDots.serve as it is: the element standing for el once the
	// page has been drawn again. A custom control (tdc-controls.js) gives
	// itself to the dots by asking writeSince() after a change.
	let writes = 0;          // saves asked for on this page, every writer
	let lastWrite = null;    // the latest: { saved, status }
	// Asked by whoever shows the save with the dots (a control, a button):
	// marked claimed, so the writer does not also give it to them.
	function writeSince(n) {
		if (writes <= n) return null;
		lastWrite.claimed = true;
		return lastWrite;
	}

	// ─── Working, shown by the dots (UV, 29 Oct) ───
	// Never a loading message ("Saving…", "Checking…"): busy(el, work,
	// statusEl) puts the site's dots on el for as long as work (a promise)
	// takes, and returns it. el is what was used: the button pressed, the
	// control changed, the section loading. A failure still goes on
	// statusEl, as the dots' own failures do.
	// Where the dots sit while a folding group loads (UV, 29 Oct): in its
	// heading, at the right, in the site's green, not round the whole group.
	// A small invisible spot (.group-dots, dots.css), made once per heading.
	function groupDots(summary) {
		if (!summary) return null;
		let spot = summary.querySelector(':scope > .group-dots');
		if (!spot) {
			spot = document.createElement('span');
			spot.className = 'group-dots';
			spot.setAttribute('aria-hidden', 'true');
			summary.append(spot);
		}
		return spot;
	}

	// Where the dots sit while a section of the page is still loading once the
	// loading screen has gone (UV, 20 Dec: "let dots show on elements which
	// are still loading"): at its top right, a folding group's size, taking
	// no room, so nothing moves. A small invisible spot (.section-dots,
	// dots.css), made once per section; give it to busy.
	function sectionDots(section) {
		if (!section) return null;
		let spot = section.querySelector(':scope > .section-dots');
		if (!spot) {
			spot = document.createElement('span');
			spot.className = 'section-dots';
			spot.setAttribute('aria-hidden', 'true');
			section.append(spot);
		}
		return spot;
	}

	// ─── Reads started early (UV, 16 Nov: every page as fast as it can load) ───
	// A page starts the reads it is going to need all at once, so they travel to
	// the server together instead of one after another (each trip is about a
	// quarter of a second from Johannesburg). Each loader then takes its own with
	// TDC.read when it gets there, in the order it always has, so what is drawn,
	// and when, is unchanged; only the waiting overlaps. A read nobody started,
	// or one started more than EARLY_MS ago, is made there and then, so a stale
	// answer is never used.
	//   TDC.readEarly(key, make)  start make() now (a supabase call)
	//   TDC.read(key, make)       the early one if there is a fresh one, else make()
	const early = new Map();
	const EARLY_MS = 10000;
	function readEarly(key, make) {
		early.set(key, { at: Date.now(), p: Promise.resolve(make()) });
	}
	function read(key, make) {
		const got = early.get(key);
		early.delete(key);
		if (got && Date.now() - got.at < EARLY_MS) return got.p;
		return make();
	}

	// ─── What was tapped (UV, 8 Dec: the dots go on "the element they just
	// interacted with") ───
	// The last thing tapped, clicked or pressed with a key, kept so that a
	// save can be shown on it however it was made: TDC.writer's own (below),
	// a button or any other tapped part (tdc-controls.js), a page's call made
	// a moment later (TDC.tapped()). The part is the nearest button, link,
	// field or role round what the finger met, else the nearest thing round
	// it that shows a pointer and is marked as a part (an id, a data-
	// attribute, a tab stop: a match on the draw, a table, a night), else the
	// outermost thing showing a pointer (the pointer is inherited, so the
	// nearest would be a word inside it), else what it met.
	const TAP_PART = 'button, a, [role="button"], [role="radio"], [role="slider"], [role="switch"], input, select, textarea, label, summary, [data-tap]';
	const TAP_MS = 1500;   // how long a tap stands for "what was just used"
	let tapEl = null, tapOn = null, tapAt = 0, tapX = 0, tapY = 0, tapIn = null;   // tapOn: what the finger met itself
	function tapPart(t) {
		if (!(t instanceof Element)) return null;
		const part = t.closest(TAP_PART);
		if (part) return part;
		let el = t, top = null;
		while (el && el !== document.body && el !== document.documentElement) {
			if (getComputedStyle(el).cursor === 'pointer') {
				if (el.id || el.hasAttribute('tabindex') || Object.keys(el.dataset).length) return el;
				top = el;
			} else if (top) break;
			el = el.parentElement;
		}
		return top || t;
	}
	function noteTap(e) {
		const part = tapPart(e.target);
		if (!part) return;
		tapEl = part; tapOn = e.target; tapAt = performance.now(); tapIn = part.closest('dialog');
		if (e.clientX !== undefined) { tapX = e.clientX; tapY = e.clientY; }
	}
	document.addEventListener('pointerdown', noteTap, true);
	document.addEventListener('click', noteTap, true);
	document.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		const el = document.activeElement;
		if (el && el !== document.body) { tapEl = tapOn = el; tapAt = performance.now(); tapIn = el.closest('dialog'); const b = el.getBoundingClientRect(); tapX = b.left + b.width / 2; tapY = b.top + b.height / 2; }
	}, true);
	// What was tapped in the last within ms, or null. A page that has drawn
	// it again since gives the part now drawn where the finger was, in the
	// same card if it was in one (a card that has closed: nothing, rather
	// than whatever is under the finger on the page).
	function tapped(within = TAP_MS) {
		if (!tapEl || performance.now() - tapAt > within) return null;
		if (tapEl.isConnected) return tapEl;
		const now = tapPart(document.elementFromPoint(tapX, tapY));
		if (!now || now === document.body) return null;
		if (tapIn && !(tapIn.open && tapIn.contains(now))) return null;
		return now;
	}

	function busy(el, work, statusEl) {
		const p = Promise.resolve(work);
		if (el && el.isConnected && typeof TDCDots !== 'undefined') {
			TDCDots.serve(el, p, { status: statusEl || undefined, leaves: true });
		}
		return p;
	}

	function writer({ area, status: statusEl, reload, after }) {
		let pending = 0;
		let errors = [];
		let message = '';
		let batch = null;
		const singles = new Map();   // what -> the press already in hand

		async function finish(b) {
			let ok = true;
			try { ok = reload ? (await reload()) !== false : true; }
			catch (err) { ok = false; error(area, 'could not read the page again after saving.', err, statusEl); }
			if (errors.length) {
				showSupabaseError(area, errors[errors.length - 1], statusEl);
				if (errors.length > 1 && statusEl) {
					statusEl.textContent = `${errors.length} changes were not saved. The last: ` + statusEl.textContent;
				}
			} else if (ok) {
				status(statusEl, message, message ? 'success' : '');
			}
			errors = [];
			message = '';
			if (after) after();
			b.resolve(ok);
		}

		function write(what, fn, done, opts) {
			if (opts && opts.single) {
				const key = opts.single === true ? what : opts.single;
				if (singles.has(key)) return singles.get(key);
				const first = write(what, fn, done, Object.assign({}, opts, { single: null }));
				singles.set(key, first);
				first.finally(() => singles.delete(key));
				return first;
			}
			if (!batch) {
				let resolve;
				batch = { promise: new Promise((r) => { resolve = r; }), resolve: (v) => resolve(v) };
			}
			const b = batch;
			pending++;
			let failed = false;
			queued(async () => {
				// No "Saving…" line (UV, 29 Oct: never a loading message): the
				// dots on what was used show it (below, and tdc-controls.js).
				let res;
				try { res = (await fn()) || {}; } catch (err) { res = { error: err }; }
				if (res.error) { failed = true; errors.push(res.error); }
				else if (done) message = done(res.data) || '';
			}).finally(() => {
				pending--;
				if (pending) return;
				batch = null;
				queued(() => finish(b));
			});
			const result = b.promise.then((ok) => ok && !failed);
			// For the dots: rejects when this save, or the re-read after it,
			// did not work. Handled here as well, so nobody waiting is no error.
			const saved = result.then((ok) => { if (!ok) throw new Error(what + ': not saved.'); });
			saved.catch(() => {});
			writes++;
			const mine = lastWrite = { saved, status: statusEl };
			if (opts && opts.dots && typeof TDCDots !== 'undefined') {
				TDCDots.serve(opts.dots, saved, { status: statusEl, follow: opts.follow, leaves: opts.leaves });
			} else {
				// Nobody gave this save to the dots by the time the page's
				// handler is done (a control or a button takes it through
				// writeSince): they go to whatever was used, the thing just
				// tapped (an iPhone focuses no tapped button or part), else the
				// focused element, so no save goes unseen. After the buttons
				// and controls have had their turn (they ask a tick after the
				// page's handler).
				const used = tapped() || document.activeElement;
				setTimeout(() => {
					if (mine.claimed || typeof TDCDots === 'undefined') return;
					const el = used && used !== document.body && used.isConnected ? used : null;
					if (el && !el.closest('[data-dots]')) TDCDots.serve(el, saved, { status: statusEl, leaves: true });
					else if (!el) console.error('[Dots] a save had nothing to show it on:', statusEl);
				}, 30);
			}
			return result;
		}

		return { write, get pending() { return pending; } };
	}

	// ─── A picture for upload ───
	// A profile picture or a league's: the middle square, shrunk to size px,
	// re-encoded as WebP (JPEG where the browser cannot). Re-encoding drops
	// the EXIF block, and with it a phone photo's GPS position. Returns a
	// Blob, or null having said why (a HEIC the browser cannot read is the
	// likely failure). Shared by the profile page and league settings.
	// whole: keep the whole picture, its longer side shrunk to size, rather
	// than the middle square (a venue's, UV 17 Nov: shown in full).
	// quality: the encoder's, 0.85 unless asked (a wallpaper's, 0.9: shown on a TV).
	async function preparePicture(file, size, area, statusEl, { whole = false, quality = 0.85 } = {}) {
		let bitmap;
		try {
			// from-image so a photo taken sideways is not saved sideways.
			bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		} catch (err) {
			error(area, 'that image could not be read. Try a JPEG or PNG.', err, statusEl);
			return null;
		}

		const side = Math.min(bitmap.width, bitmap.height);
		// Whole: never enlarged, so a small picture is not blurred up to size.
		const scale = whole ? Math.min(1, size / Math.max(bitmap.width, bitmap.height)) : 1;
		const canvas = document.createElement('canvas');
		canvas.width = whole ? Math.max(1, Math.round(bitmap.width * scale)) : size;
		canvas.height = whole ? Math.max(1, Math.round(bitmap.height * scale)) : size;
		const ctx = canvas.getContext('2d');
		if (!ctx) {
			error(area, 'this browser would not give us a canvas to resize the picture.', null, statusEl);
			return null;
		}
		if (whole) {
			ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		} else {
			ctx.drawImage(bitmap,
				(bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side,
				0, 0, size, size);
		}
		if (bitmap.close) bitmap.close();

		// toBlob quietly falls back to PNG for a type it does not know, so the
		// type is checked rather than trusted.
		for (const type of ['image/webp', 'image/jpeg']) {
			const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
			if (blob && blob.type === type) return blob;
		}
		error(area, 'the picture could not be prepared for upload.', null, statusEl);
		return null;
	}

	// The address of a picture in a public bucket (player-avatars,
	// league-pictures), or null for none.
	function pictureUrl(bucket, path) {
		if (!path) return null;
		return supabaseClient.storage.from(bucket).getPublicUrl(path).data.publicUrl;
	}

	// ─── A full name: the surname in a lower weight (UV, 12 Nov) ───
	// Wherever a player's first name and surname are shown, the surname is
	// drawn at 400 (.tdc-surname, global.css) and the first name keeps the
	// weight of whatever holds it. A display name is never split: it is the
	// player's own choice, often a nickname. The surname comes on its own
	// (migration surnames_apart, or the row's last_name), because a first
	// name can have a space in it ("Mary Anne Smith").
	//
	//   TDC.fullName(full, surname)     a DocumentFragment to append
	//   TDC.fullNameOf(first, last)     the same, from the two names
	//
	// Both strings are built from the same row, so the surname always ends
	// the full name; if it ever does not, that is reported and the name is
	// drawn whole.
	function fullName(full, surname) {
		const out = document.createDocumentFragment();
		const text = (full || '').trim();
		const last = (surname || '').trim();
		if (!text) return out;
		if (!last) { out.append(text); return out; }
		if (!text.endsWith(last)) {
			console.error('[Names] the surname does not end the full name, so it is drawn whole.', { full, surname });
			out.append(text);
			return out;
		}
		const first = text.slice(0, text.length - last.length);
		const s = document.createElement('span');
		s.className = 'tdc-surname';
		s.textContent = last;
		if (first) out.append(first);
		out.append(s);
		return out;
	}
	function fullNameOf(first, last) {
		return fullName([first, last].map((x) => (x || '').trim()).filter(Boolean).join(' '), last);
	}

	// ─── A player's picture opens their profile (UV, 5 Nov) ───
	// Wherever a player's picture (or initials) is shown, a tap on it opens
	// /players/?p=<id>. The picture is marked, not wrapped in a link: it often
	// sits inside something tappable already (a draw card opening its match, a
	// match row that is itself a link, a seat that opens a picker), and a link
	// inside a link or a button is not allowed. One listener for the page, on
	// the document's capture phase, takes the tap before anything round the
	// picture hears it. Ctrl, Cmd or the middle button opens a new tab, as a
	// link would. Returns the element.
	function profilePic(el, playerId) {
		if (!el || !playerId) return el;
		el.classList.add('pic-link');
		el.dataset.profile = playerId;
		el.setAttribute('role', 'link');
		el.tabIndex = 0;
		if (!el.title) el.title = 'Open their profile';
		return el;
	}
	const profileHref = (id) => '/players/?p=' + encodeURIComponent(id);
	function openProfile(e) {
		const pic = e.target.closest && e.target.closest('.pic-link[data-profile]');
		if (!pic) return;
		if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
		if (e.type === 'auxclick' && e.button !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		const href = profileHref(pic.dataset.profile);
		if (e.ctrlKey || e.metaKey || e.type === 'auxclick') window.open(href, '_blank', 'noopener');
		else location.href = href;
	}
	document.addEventListener('click', openProfile, true);
	document.addEventListener('auxclick', openProfile, true);
	document.addEventListener('keydown', openProfile, true);

	// ─── A drag on a floating menu stays in the menu (UV, 30 Nov) ───
	// A panel marked data-scroll-hold (Manage's menu on the league and
	// tournament bars) scrolls itself under a finger, and the page behind it
	// never moves: the menus shut on a page scroll, and a phone hands a drag
	// on to the page whenever the menu fits on the screen or has reached its
	// end (overscroll-behavior only holds it while the menu overflows), so a
	// scroll on a long menu shut it. Mark the panel with data-pull="off" too,
	// so a pull at the top of the page does not start a reload there.
	let holdEl = null, holdY = 0;
	document.addEventListener('touchstart', (e) => {
		holdEl = e.touches.length === 1 && e.target.closest ? e.target.closest('[data-scroll-hold]') : null;
		if (holdEl) holdY = e.touches[0].clientY;
	}, { passive: true });
	document.addEventListener('touchmove', (e) => {
		if (!holdEl || !e.cancelable) return;
		const y = e.touches[0].clientY;
		const dy = y - holdY;   // positive: the finger moves down, the menu scrolls towards its top
		holdY = y;
		const el = holdEl;
		const atTop = el.scrollTop <= 0;
		const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
		if ((atTop && atEnd) || (dy > 0 && atTop) || (dy < 0 && atEnd)) e.preventDefault();
	}, { passive: false });

	// The venues a competition or match is played at, as every read gives them:
	// [{ id, name }] in the director's order (migration 20261105203829; UV, 5 Nov:
	// every name, and a name opens the venue's page). On a card that is itself a
	// link only the words can go, since a link cannot hold a link.
	function venueNames(list) {
		return (list || []).map((v) => v.name).join(', ');
	}

	// A venue's picture before its name, wherever a venue is shown (UV, 24 Nov;
	// docs/ui-list.md item 11): a small block the height of the text (UV, 13 Dec;
	// design.css, "A club's picture"); the map pin when it has none, as the venue card shows.
	// From picture_path in every venue list (migration 20261124190347). A
	// picture that will not load falls back to the pin and says so.
	function venuePin() {
		const NS = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('aria-hidden', 'true');
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.style.strokeWidth = 'var(--icon-line)';
		for (const d of ['M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z', 'M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z']) {
			const path = document.createElementNS(NS, 'path');
			path.setAttribute('d', d);
			path.setAttribute('vector-effect', 'non-scaling-stroke');
			svg.append(path);
		}
		return svg;
	}
	function venueMark(v) {
		const box = document.createElement('span');
		box.className = 'venue-mark';
		box.setAttribute('aria-hidden', 'true');
		const url = v && v.picture_path ? pictureUrl('venue-pictures', v.picture_path) : null;
		if (!url) { box.classList.add('is-pin'); box.append(venuePin()); return box; }
		const img = document.createElement('img');
		img.alt = '';
		img.loading = 'lazy';
		img.onerror = () => {
			console.error('[Venues] a venue\'s picture could not be loaded, showing the pin.', url);
			box.classList.add('is-pin');
			img.replaceWith(venuePin());
		};
		img.src = url;
		box.append(img);
		return box;
	}

	function venueLink(v) {
		const a = document.createElement('a');
		a.href = '/venues/?v=' + encodeURIComponent(v.id);
		a.className = 'venue-named';
		a.append(venueMark(v), document.createTextNode(v.name));
		return a;
	}

	// The same without the link, for a card that is itself a link (a link cannot
	// hold a link): every venue, picture and name, comma between.
	function venueTags(list) {
		const frag = document.createDocumentFragment();
		(list || []).forEach((v, i) => {
			if (i) frag.append(', ');
			const s = document.createElement('span');
			s.className = 'venue-named';
			s.append(venueMark(v), document.createTextNode(v.name));
			frag.append(s);
		});
		return frag;
	}

	// A heading's line under its title: what it already says, then the venues on
	// a line of their own. With neither, the line is hidden.
	function venueHeading(el, text, list) {
		const venues = list || [];
		el.replaceChildren();
		if (text) el.append(text);
		if (text && venues.length) el.append(document.createElement('br'));
		venues.forEach((v, i) => {
			if (i) el.append(', ');
			el.append(venueLink(v));
		});
		el.hidden = !text && !venues.length;
	}

	// A banner's fact (.jumbo-fact): every venue on a line of its own. With none,
	// null: the row is left out (UV, 5 Nov).
	function venueFact(list) {
		const venues = list || [];
		if (!venues.length) return null;
		const row = document.createElement('div');
		row.className = 'jumbo-fact';
		const dt = document.createElement('dt');
		dt.textContent = venues.length === 1 ? 'Venue' : 'Venues';
		const dd = document.createElement('dd');
		for (const v of venues) {
			const line = venueLink(v);
			line.classList.add('jumbo-venue');
			dd.append(line);
		}
		row.append(dt, dd);
		return row;
	}

	// ─── A league's and a team's picture, in its own shape (UV, 9 Nov) ───
	// A league's is a shield, a team's a hexagon, each set into the page: the
	// shadow is the rest of the page's shape, blurred, lying over the picture
	// and moved by the light (design.css, .tdc-shade). An inset box-shadow
	// could only follow a rounded rectangle. The paths are in a 100 box; the
	// shield fills its box, which is narrower than it is tall (UV, 9 Nov).
	const SHAPES = {
		shield: 'M50 0C61 9 79 14 97 14Q100 14 100 17V50C100 76 76 92 50 100C24 92 0 76 0 50V17Q0 14 3 14C21 14 39 9 50 0Z',
		hexagon: 'M46 4Q50 2 54 4L90 24Q94 26 94 31V69Q94 74 90 76L54 96Q50 98 46 96L10 76Q6 74 6 69V31Q6 26 10 24Z'
	};
	function shapeClip(kind) {
		const id = 'tdc-clip-' + kind;
		if (document.getElementById(id)) return id;
		let defs = document.getElementById('tdc-clips');
		if (!defs) {
			defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			defs.id = 'tdc-clips';
			defs.setAttribute('aria-hidden', 'true');
			defs.setAttribute('width', '0');
			defs.setAttribute('height', '0');
			defs.style.position = 'absolute';
			document.body.append(defs);
		}
		defs.insertAdjacentHTML('beforeend', `<clipPath id="${id}" clipPathUnits="objectBoundingBox"><path transform="scale(0.01)" d="${SHAPES[kind]}"/></clipPath>`);
		return id;
	}
	function shaped(kind, content) {
		const box = document.createElement('span');
		box.className = 'tdc-shaped tdc-shaped-' + kind;
		box.style.clipPath = `url(#${shapeClip(kind)})`;
		box.append(content);
		for (const side of ['dark', 'lit']) {
			box.insertAdjacentHTML('beforeend', `<svg class="tdc-shade tdc-shade-${side}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path fill-rule="evenodd" d="M-60-60H160V160H-60Z${SHAPES[kind]}"/></svg>`);
		}
		return box;
	}

	// The tournament a match is on the draw of, for its scorecard: { tournamentId,
	// name, picture, round } or null where it is on none; an error is thrown for
	// the caller to show. The round as the draw says it (tournament-bracket.js,
	// roundNames and fixtureName: keep the two in step): walking down from the
	// last main round, one match is the Final, two the Semi-finals, four the
	// Quarter-finals, then Last 16, Last 32 and on; once the halving breaks,
	// "Round n" (UV, 5 Nov; the match page's, and the team scorecard's since 13 Dec)
	async function tournamentOfMatch(matchId) {
		const { data: f, error } = await supabaseClient
			.from('tbl_tournament_fixtures')
			.select('tournament_id, bracket, round, position, tbl_tournaments(name, picture_path)')
			.eq('match_id', matchId)
			.maybeSingle();
		if (error) throw error;
		if (!f) return null;
		let round = null;
		if (f.bracket === 'third_place') round = 'Third place';
		else if (f.bracket === 'plate') {   // named as the draw names it (competition.js, plateOf; 17 Dec)
			const { data: plate, error: plateError } = await supabaseClient
				.from('tbl_tournament_fixtures')
				.select('round')
				.eq('tournament_id', f.tournament_id)
				.eq('bracket', 'plate');
			if (plateError) throw plateError;
			round = f.round === Math.max(...plate.map((x) => x.round)) ? 'Plate final' : 'Plate R' + f.round + ' · Match ' + f.position;
		} else if (f.bracket !== 'main') round = f.bracket.replace(/_/g, ' ') + ' · Match ' + f.position;
		else {
			const { data: main, error: mainError } = await supabaseClient
				.from('tbl_tournament_fixtures')
				.select('round')
				.eq('tournament_id', f.tournament_id)
				.eq('bracket', 'main');
			if (mainError) throw mainError;
			const LADDER = { 1: 'Final', 2: 'Semi-finals', 4: 'Quarter-finals' };
			const last = Math.max(...main.map((x) => x.round));
			let name = null;
			for (let r = last, expect = 1; r >= f.round; r--, expect *= 2) {
				if (main.filter((x) => x.round === r).length !== expect) break;
				if (r === f.round) name = { long: LADDER[expect] || 'Last ' + expect * 2, one: expect === 1 };
			}
			round = name && name.one ? name.long : (name ? name.long : 'Round ' + f.round) + ' · Match ' + f.position;
		}
		const t = f.tbl_tournaments;
		return { tournamentId: f.tournament_id, name: t ? t.name : 'TDC (Error)', picture: (t && t.picture_path) || null, round };
	}

	// What goes inside a league's picture box: its own picture (league-pictures,
	// tbl_leagues.picture_path), or the empty shield with a trophy in it.
	// A tournament's the same (UV, 24 Nov: "same as leagues"), from
	// tournament-pictures (tbl_tournaments.picture_path).
	function leaguePic(path, alt) { return shieldPic('league-pictures', path, alt); }
	function tournamentPic(path, alt) { return shieldPic('tournament-pictures', path, alt); }
	function shieldPic(bucket, path, alt) {
		const url = pictureUrl(bucket, path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = alt || '';
			img.loading = 'lazy';
			return shaped('shield', img);
		}
		const NS = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('aria-hidden', 'true');
		const trophy = document.createElementNS(NS, 'path');
		trophy.setAttribute('fill', 'currentColor');
		trophy.setAttribute('d', 'M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z');
		svg.append(trophy);
		return shaped('shield', svg);
	}

	// What goes inside a team's .team-pic: its own picture (team-pictures,
	// tbl_teams.picture_path; 29 Oct), or the shield it had until it had one,
	// in the team's hexagon (UV, 9 Nov).
	// Shared by the season, fixtures and card pages.
	function teamPic(path) {
		const url = pictureUrl('team-pictures', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			return shaped('hexagon', img);
		}
		const NS = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('aria-hidden', 'true');
		const shield = document.createElementNS(NS, 'path');
		shield.setAttribute('d', 'M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6z');
		shield.setAttribute('fill', 'none');
		shield.setAttribute('stroke', 'currentColor');
		shield.style.strokeWidth = 'var(--icon-line)';   // as a ring's line, at any size (UV, 5 Nov)
		shield.setAttribute('vector-effect', 'non-scaling-stroke');
		shield.setAttribute('stroke-linejoin', 'round');
		svg.append(shield);
		return shaped('hexagon', svg);
	}

	// A singles league's player in a team's place (19 Nov): their own photo, or
	// their initials, in a circle (UV). Goes in the same .team-pic box as teamPic.
	const playerTeamPic = (path, name) => TDCParts.face(path, name, { cls: 'team-face', lazy: true });

	// ─── Text that changed, faded (UV, 29 Oct) ───
	// A page that draws itself again with data it has re-read (a live update,
	// a tab shown again) shows what moved: before drawing it takes
	// liveSnapshot(root), the text of every [data-live] element by its key,
	// and after drawing liveFade(root, snap) fades each one whose text changed
	// out with its old value and in with its new, in --live-fade. For elements
	// holding text alone; the first draw (no snapshot) fades nothing, nor does
	// anything the dots are serving. With reduced motion the new text simply
	// shows. Its inline style goes with the text (the match score's centring
	// is set there for its digits), so the old value fades out as it stood.
	function liveSnapshot(root) {
		const snap = new Map();
		if (root) for (const el of root.querySelectorAll('[data-live]')) snap.set(el.dataset.live, { text: el.textContent, style: el.getAttribute('style') });
		return snap;
	}
	function setStyle(el, style) {
		if (style === null) el.removeAttribute('style');
		else el.setAttribute('style', style);
	}
	function liveFade(root, snap) {
		if (!root || !snap || !snap.size) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const ms = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--live-fade')) || 0.5) * 1000;
		for (const el of root.querySelectorAll('[data-live]')) {
			const old = snap.get(el.dataset.live);
			const was = old && old.text;
			const now = el.textContent, nowStyle = el.getAttribute('style');
			if (old === undefined || was === now || el.children.length) continue;
			// This one's change is a tap's own, shown at once and with the dots
			// on it: a fade on top would fight them.
			if (el.closest('[data-dots]')) continue;
			el.textContent = was;
			setStyle(el, old.style);
			const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms / 2, easing: 'ease-in' });
			const swap = () => {
				// Drawn again meanwhile: what the page put there stands.
				if (el.textContent !== was) return;
				el.textContent = now;
				setStyle(el, nowStyle);
				el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms / 2, easing: 'ease-out' });
			};
			out.finished.then(swap, swap);
		}
	}

	// A short link as an address to show (UV, 9 Nov). Read each time, unlike
	// shareButton's: a director can change the code on another tab of the page.
	// A page may start it early with TDC.readEarly(shortKey(kind, id), shortRead(kind, id)).
	const shortKey = (kind, id) => 'short:' + kind + ':' + id;
	const shortRead = (kind, id) => () => supabaseClient.rpc('tdc_short_link', { p_kind: kind, p_id: id });
	async function shortUrl(area, kind, id, statusEl) {
		const { data, error: err } = await read(shortKey(kind, id), shortRead(kind, id));
		if (err) { showSupabaseError(area, err, statusEl); return null; }
		return TDCDemo.link(location.origin + '/' + data.code);
	}

	// ─── A Share button (short links, UV 9 Nov) ───
	// Open to anyone who can see the page. A phone only shares from inside the
	// tap itself, so the link is read first and the button waits for it. Read
	// once per page: a match's ⋯ menu is drawn again each time it opens.
	const shortLinks = new Map();

	// longUrl: what to share when this has no code, as a player with no surname.
	// Resolves to the link read, or nothing if it could not be.
	function shareButton(button, kind, id, { area, status: statusEl, title, longUrl }) {
		button.disabled = true;
		const key = kind + '|' + id;
		if (!shortLinks.has(key)) {
			shortLinks.set(key, Promise.resolve(supabaseClient.rpc('tdc_short_link', { p_kind: kind, p_id: id })));
			// The dots on Share while its link is read (UV, 9 Dec: on the part
			// of a card that is loading), once the page has put it on the screen
			const reading = shortLinks.get(key);
			let back = false;
			reading.then(() => { back = true; }, () => { back = true; });
			requestAnimationFrame(() => {
				if (!back && button.isConnected && typeof TDCDots !== 'undefined') TDCDots.serve(button, reading, { status: statusEl });
			});
		}
		return shortLinks.get(key).then(({ data, error: err }) => {
			if (err) {
				shortLinks.delete(key);
				showSupabaseError(area, err, statusEl);
				return null;
			}
			const url = TDCDemo.link(data.code ? location.origin + '/' + data.code : longUrl);
			button.disabled = false;
			button.addEventListener('click', async () => {
				try {
					if (navigator.share) { await navigator.share({ title: (TDCDemo.on ? 'Demo: ' : '') + title(), url }); return; }
					await navigator.clipboard.writeText(url);
					status(statusEl, 'Link copied: ' + url.replace(/^https?:\/\//, ''), 'success');
				} catch (e) {
					if (e && e.name === 'AbortError') return;   // the share sheet closed
					error(area, 'the link could not be shared or copied.', e, statusEl);
				}
			});
			return data;
		});
	}

	// ─── A team name on one line, running sideways when too long (UV, 16 Nov) ───
	// Never broken inside a word: the name stays on one line, and one too long
	// for its room runs sideways and back, as the Season tab's cards and the
	// players' fixtures do (UV, 10-11 Nov). Puts text into el (or keeps el's
	// own) inside a .lj-run and watches both: the room changes with the screen
	// and the words when the display font arrives. Styles: .tdc-run, design.css.
	const runRoom = typeof ResizeObserver === 'undefined' ? null
		: new ResizeObserver((seen) => seen.forEach((e) => fitRun(e.target.closest('.tdc-run'))));
	function fitRun(el) {
		if (!el || !el.clientWidth || !el.firstChild) return;
		const over = el.firstChild.offsetWidth - el.clientWidth;
		el.classList.toggle('is-long', over > 1);
		el.style.setProperty('--run', -Math.max(over, 0) + 'px');
		el.style.setProperty('--run-time', (3 + Math.max(over, 0) / 25).toFixed(1) + 's');
	}
	function runName(el, text) {
		const words = text === undefined ? el.textContent : (text || '');
		const inner = document.createElement('span');
		inner.className = 'lj-run';
		inner.textContent = words;
		el.classList.add('tdc-run');
		el.title = words;
		el.replaceChildren(inner);
		if (runRoom) { runRoom.observe(el); runRoom.observe(inner); }
		fitRun(el);
		return el;
	}
	// The same, wrapping between words (UV, 16 Nov, the scorecard's banner: "you
	// may still word-wrap but do not break words"). Each word is its own run, so
	// the name takes as many lines as it needs and a word too long for the room
	// alone runs sideways and back. Styles: .tdc-wrap, design.css.
	function runWords(el, text) {
		const words = (text === undefined ? el.textContent : (text || '')).trim().split(/\s+/).filter(Boolean);
		el.classList.remove('tdc-run', 'is-long');
		el.classList.add('tdc-wrap');
		el.title = words.join(' ');
		const parts = [];
		words.forEach((w, i) => {
			if (i) parts.push(' ');
			const word = document.createElement('span');
			word.className = 'tdc-run';
			const inner = document.createElement('span');
			inner.className = 'lj-run';
			inner.textContent = w;
			word.append(inner);
			parts.push(word);
		});
		el.replaceChildren(...parts);
		for (const word of el.children) {
			if (runRoom) { runRoom.observe(word); runRoom.observe(word.firstChild); }
			fitRun(word);
		}
		return el;
	}
	// A league tab's heading line (UV, 17 Nov on Standings; 18 Nov, Fixtures the
	// same): the league · the season · the venue on one line, short separators
	// between them, running sideways and back when too long (runName's run,
	// holding these parts in place of a name). The league in the display face,
	// the season cream, the venue its green link. The league's picture before
	// its name (UV, 18 Nov): its shield, or the empty one (leaguePic). Styles:
	// h1.sd-line, league.css.
	function leagueLine(el, { picture, league, season, venues }) {
		const node = (cls, text) => {
			const s = document.createElement('span');
			s.className = cls;
			if (text !== undefined) s.textContent = text;
			return s;
		};
		const pic = node('sd-l-pic');
		pic.setAttribute('aria-hidden', 'true');
		pic.append(leaguePic(picture));
		const parts = [pic, node('sd-l-league', league)];
		const sep = () => { const s = node('sd-l-sep'); s.setAttribute('aria-hidden', 'true'); return s; };
		if (season) parts.push(sep(), node('sd-l-season', season));
		if ((venues || []).length) {
			const where = node('sd-l-venue');
			venues.forEach((v, i) => { if (i) where.append(', '); where.append(venueLink(v)); });
			parts.push(sep(), where);
		}
		runName(el, '');
		el.firstChild.replaceChildren(...parts);
		el.title = [league, season, ...(venues || []).map((v) => v.name)].filter(Boolean).join(' · ');
		return el;
	}

	if (document.fonts) {
		const refitRuns =() => document.querySelectorAll('.tdc-run').forEach(fitRun);
		document.fonts.ready.then(refitRuns);
		document.fonts.addEventListener('loadingdone', refitRuns);
	}

	// Reload onto the current deploy (17 Nov; moved here from nav.js's Reload
	// button so the pull down at the top, pull-refresh.js, does the same).
	// Asks the service worker to look for a new version first, so a stale
	// install gets the latest files rather than redrawing the old ones. Never
	// allowed to hold the reload up: a slow or missing worker must not leave
	// somebody waiting on a page that never goes.
	async function freshReload() {
		try {
			if ('serviceWorker' in navigator) {
				const reg = await Promise.race([
					navigator.serviceWorker.getRegistration(),
					new Promise((done) => setTimeout(() => done(null), 1500))
				]);
				if (reg) await Promise.race([
					reg.update(),
					new Promise((done) => setTimeout(done, 1500))
				]);
			}
		} catch (err) {
			console.error('[Reload] could not check for a new version before reloading.', err);
		}
		location.reload();
	}

	// ─── Dates and times, in three lengths (UV, 15 Dec: "go with all your recommendations") ───
	// Every date on the site is written here, so one day reads the same everywhere and the
	// phone's own language changes nothing. Given a Date, a time, or a day as "2026-12-17".
	//   near(d)   a row or a card: Today 19:00, Tomorrow 19:00, Yesterday 19:00, within a
	//             week Thu 19:00, else 17 Dec. { time: false } the day alone, { mid: true }
	//             inside a sentence (today 19:00)
	//   day(d)    a match's or a night's day, with its weekday: Thu 17 Dec
	//   full(d)   said in full, in Details: Thursday, 17 December 2026
	//   date(d)   the day and month alone, beside a time or in a range: 17 Dec. { year:
	//             false } never its year (the banner: UV, 4 Dec)
	//   time(d)   19:00;  month(d)   Dec 2026
	//   ago(d)    how long since: Just now, 7 min ago, An hour ago, 3 hours ago, Yesterday,
	//             3 days ago, then 17 Dec. { mid: true } inside a sentence
	// The year only where it is not this one, but in full and month. A calendar's own
	// headings are its own (parts/time.js)
	const when = (() => {
		const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
		const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
		const made = (write) => (value, options = {}) => {
			if (value == null || value === '') return '';
			const d = value instanceof Date ? value : new Date(/^\d{4}-\d\d-\d\d$/.test(value) ? value + 'T00:00:00' : value);
			if (isNaN(d)) { error('Dates', 'unreadable date: ' + value); return ''; }
			return write(d, options);
		};
		const month = (d) => MONTHS[d.getMonth()].slice(0, 3), weekday = (d) => DAYS[d.getDay()].slice(0, 3);
		const time = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
		const date = (d, { year = true } = {}) => d.getDate() + ' ' + month(d) + (year && d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
		const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
		return {
			near: made((d, o) => {
				const away = Math.round((midnight(d) - midnight(new Date())) / 86400000);
				if (Math.abs(away) > 6) return date(d);
				const word = { 0: 'Today', 1: 'Tomorrow', '-1': 'Yesterday' }[away];
				return (!word ? weekday(d) : o.mid ? word.toLowerCase() : word) + (o.time === false ? '' : ' ' + time(d));
			}),
			day: made((d) => weekday(d) + ' ' + date(d)),
			full: made((d) => DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear()),
			ago: made((d, o) => {
				const mins = Math.round((Date.now() - d.getTime()) / 60000), hrs = Math.round(mins / 60), days = Math.round(hrs / 24);
				const said = mins < 1 ? 'Just now' : mins < 60 ? mins + ' min ago' : hrs < 24 ? (hrs === 1 ? 'An hour ago' : hrs + ' hours ago')
					: days === 1 ? 'Yesterday' : days < 7 ? days + ' days ago' : date(d);
				return o.mid && /^[JAY]/.test(said) ? said[0].toLowerCase() + said.slice(1) : said;
			}),
			date: made(date), time: made(time), month: made((d) => month(d) + ' ' + d.getFullYear())
		};
	})();

	// Money, from cents: R50, R12.50 (UV, 15 Dec: one way on every page)
	const rand = (cents) => 'R' + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

	// ─── A card over the page (.cc, credits-card.css; UV, 25 Nov) ───
	// It rises from the foot as it opens and sinks as it closes (Escape and a phone's back
	// gesture too); between its screens the new one slides across, in from the right going on
	// and from the left going back, while the card grows or shrinks to it; and when what is on
	// it changes in place (a line taken out of the cart), it grows or shrinks to that.
	// The product sheet, the cart and the Add credits card use these:
	//   cardOpen(dlg)                    shows it, rising (or rising again if it was sinking)
	//   cardLit(dlg)                     what was just tapped highlighted until dlg closes (cardOpen calls it)
	//   cardClose(dlg)                   sinks and closes it; answers once closed
	//   const turn = cardTurn(dlg, old)  before changing screens: where the card and the old
	//   turn(now, dir, gone)             screen stand; after: slide old out and now in, dir 1
	//                                    going on, -1 back, 0 not at all; gone(old) once old
	//                                    has left (remove it), never if old is now
	//   cardResize(dlg, change)          change() redraws the card; its height follows
	// Times --cc-rise and --cc-turn (variables.css). With less motion, all of it simply happens.
	const CARD_EASE = 'cubic-bezier(0.2, 0.7, 0.3, 1)';
	function cardMs(dlg, token) {
		const less = typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (less) return 0;
		const v = getComputedStyle(dlg).getPropertyValue(token).trim();
		const n = parseFloat(v);
		return isNaN(n) ? 0 : v.endsWith('ms') ? n : n * 1000;
	}
	// The dim round the card fades with it, where the browser can animate it.
	function cardDim(dlg, from, to, opts) {
		try { return dlg.animate([{ opacity: from }, { opacity: to }], Object.assign({ pseudoElement: '::backdrop' }, opts)); }
		catch (err) { return null; }
	}
	// How far down it starts and ends: just under the bottom of the screen.
	const cardBelow = (dlg) => Math.max(0, window.innerHeight - dlg.getBoundingClientRect().top);

	// Close is a bar across the top of every card (UV, 4 Dec: "Replace the cross for
	// closing cards with a horizontal bar at the top of the card"; .cc-grab,
	// credits-card.css). A tap closes; so does pulling the card down by it past a
	// quarter of its height (at most 120px), and short of that it springs back.
	// Either way the bar presses the card's own Close (hidden, in its head), so a
	// card that does more on closing still does; a card with none simply closes.
	// A card that redraws itself whole (the bracket's) gets the bar back at once.
	// A tap off the card closes it; a tap on the card's own empty space does not
	// (UV, 10 Dec). Both reach the dialog itself, so where the tap fell decides.
	function cardOff(dlg, e) {
		if (e.target !== dlg) return false;
		const r = dlg.getBoundingClientRect();
		return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
	}

	function cardGrab(dlg) {
		const grab = document.createElement('button');
		grab.type = 'button';
		grab.className = 'cc-grab';
		grab.setAttribute('aria-label', 'Close');
		grab.dataset.noDots = '';
		const shut = () => {
			const own = [...dlg.querySelectorAll('.cc-head > .cc-icon[aria-label="Close"]')].find((b) => !b.closest('[hidden]'));
			if (own) own.click(); else cardClose(dlg);
		};
		// How far a pull must go to close, and the card back in its place from dy
		// down when it is let go short of that
		const far = () => Math.min(120, dlg.offsetHeight / 4);
		const back = (dy) => {
			dlg.style.transform = '';
			const ms = cardMs(dlg, '--cc-rise');
			if (ms) dlg.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: ms / 2, easing: CARD_EASE });
		};
		let drag = null;   // { id, y, dy } while a finger or the mouse holds the bar
		let dragged = false;
		grab.addEventListener('pointerdown', (e) => {
			if (e.button || dlg.tdcSink) return;
			drag = { id: e.pointerId, y: e.clientY, dy: 0 };
			dragged = false;
			grab.setPointerCapture(e.pointerId);
		});
		grab.addEventListener('pointermove', (e) => {
			if (!drag || e.pointerId !== drag.id) return;
			drag.dy = Math.max(0, e.clientY - drag.y);
			if (drag.dy > 4) dragged = true;
			if (dragged) dlg.style.transform = `translateY(${drag.dy}px)`;
		});
		const let_go = (e) => {
			if (!drag || e.pointerId !== drag.id) return;
			const { dy } = drag;
			drag = null;
			if (!dragged) return;   // a tap: the click that follows closes
			if (e.type === 'pointerup' && dy > far()) { shut(); return; }
			back(dy);
		};
		grab.addEventListener('pointerup', let_go);
		grab.addEventListener('pointercancel', let_go);
		grab.addEventListener('click', (e) => {
			if (dragged) { dragged = false; e.preventDefault(); return; }   // a pull already decided
			shut();
		});
		// The same pull from anywhere on the card once it is at its top (UV, 8 Dec:
		// "when i reach the top of the card and i scroll down further, i should be
		// dragging the card toward closed and then the card should close"). A
		// finger that scrolls the card to its top and keeps going down, or goes
		// down on a card that does not scroll, takes the card with it; let go
		// past the bar's distance it closes, short of it it springs back. Not
		// from a control that takes its own drags (its touch-action), a text box,
		// or a list inside the card that is itself scrolled down. A finger only:
		// the mouse has the bar.
		const takesDrag = (t) => {
			for (let n = t instanceof Element ? t : null; n && n !== dlg; n = n.parentElement) {
				if (n === grab || n.matches('textarea, select, input[type="range"], [contenteditable=""], [contenteditable="true"]')) return true;
				const cs = getComputedStyle(n), ta = cs.touchAction;
				if (ta !== 'auto' && ta !== 'manipulation' && !ta.includes('pan-y')) return true;
				if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1 && n.scrollTop > 0) return true;
			}
			return false;
		};
		let pull = null;   // { x, y, on, dy } while a finger is on the card; on once it is pulling it
		dlg.addEventListener('touchstart', (e) => {
			pull = null;
			if (e.touches.length !== 1 || dlg.tdcSink || dlg.tdcTurn || takesDrag(e.target)) return;
			pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, dy: 0 };
		}, { passive: true });
		dlg.addEventListener('touchmove', (e) => {
			if (!pull) return;
			if (e.touches.length !== 1) { if (pull.on) back(pull.dy); pull = null; return; }
			const t = e.touches[0];
			if (!pull.on) {
				// Still scrolling its content: the pull is measured from where the top is reached
				if (dlg.scrollTop > 0) { pull.x = t.clientX; pull.y = t.clientY; return; }
				const dx = t.clientX - pull.x, dy = t.clientY - pull.y;
				if (dy < -4 || (Math.abs(dx) > 8 && Math.abs(dx) > dy)) { pull = null; return; }   // up, or more sideways than down: not a pull
				if (dy < 6) return;
				pull.on = true;
				pull.y = t.clientY;
			}
			if (e.cancelable) e.preventDefault();   // the card moves; nothing scrolls or bounces under the finger
			pull.dy = Math.max(0, t.clientY - pull.y);
			dlg.style.transform = `translateY(${pull.dy}px)`;
		}, { passive: false });
		const pullEnd = (e) => {
			if (!pull) return;
			const { on, dy } = pull;
			pull = null;
			if (!on) return;
			if (e.type === 'touchend' && dy > far()) { shut(); return; }
			back(dy);
		};
		dlg.addEventListener('touchend', pullEnd);
		dlg.addEventListener('touchcancel', pullEnd);
		dlg.prepend(grab);
		new MutationObserver(() => {
			if (grab.parentNode !== dlg || dlg.firstElementChild !== grab) dlg.prepend(grab);
		}).observe(dlg, { childList: true });
	}

	// The part a card is opened from stays in sight (UV, 4 Dec: "when the card
	// goes away, the element they first clicked on is visible on the screen.
	// Preferably just above where the top of the card was but when the card
	// fills the screen ... at top of page, just below nav bar"). The last tap
	// outside a card is noted (capture, so before the part's own handler opens
	// the card); as a card rises the page scrolls under it so the part sits just
	// above the card's top edge, or, with no room there, just under the nav. A
	// part already in sight above the card is left where it is (Claude's), and a
	// card opened more than 4s after any tap (not opened by it) moves nothing.
	// The keyboard on a phone (UV, 10 Dec: "On mobile, the pop-up card headers
	// are being cut off at the top"). A card is placed in the window
	// (position: fixed), and the keyboard does not shrink the window: it covers
	// the window's foot, and iOS slides what is shown down the page to keep the
	// field being typed in above it, taking the card's top, its title, off the
	// screen. So while part of the window is out of sight (the visual viewport
	// smaller than the window, or moved down it), the card's room is only the
	// part in sight: --vv-top and --vv-bottom on <html>, read by .cc
	// (credits-card.css), and .has-keyboard while something covers the foot.
	// Not while zoomed in with two fingers: what is out of sight then is the
	// zoom's. Without a keyboard both are 0 and nothing moves.
	(function keepCardsInSight() {
		const vv = window.visualViewport;
		if (!vv) return;
		const root = document.documentElement;
		const set = () => {
			const zoomed = vv.scale > 1.01;
			const px = (n) => (zoomed || n < 2 ? 0 : Math.round(n));   // a pixel or so of rounding is nothing
			const top = px(vv.offsetTop);
			const bottom = px(window.innerHeight - vv.offsetTop - vv.height);
			root.style.setProperty('--vv-top', top + 'px');
			root.style.setProperty('--vv-bottom', bottom + 'px');
			root.classList.toggle('has-keyboard', bottom > 100);   // a keyboard is over 200px; a toolbar settling is not one
		};
		vv.addEventListener('resize', set);
		vv.addEventListener('scroll', set);
		set();
	})();
	let cardFrom = null;   // { el, at }
	document.addEventListener('click', (e) => {
		const t = e.target instanceof Element ? e.target : null;
		if (!t || t.closest('dialog')) return;
		cardFrom = { el: t.closest('button, a, label, select, input, [role="button"], [tabindex]') || t, at: Date.now() };
	}, true);
	function cardKeepInView(dlg, from) {
		if (!dlg.open || dlg.tdcSink) return;
		if (!from || Date.now() - from.at > 4000 || !from.el.isConnected) return;
		const r = from.el.getBoundingClientRect();
		if (!r.width && !r.height) return;
		const gap = 8;
		const nav = document.querySelector('.site-nav');
		const top = (nav ? nav.offsetHeight : 0) + gap;   // its height kept clear even while it is slid away
		const rising = new DOMMatrix(getComputedStyle(dlg).transform).m42;   // where it is in its rise, taken out: its top as it will stand
		const edge = dlg.getBoundingClientRect().top - rising - gap;
		let dy;
		if (r.height <= edge - top) {
			if (r.top >= top && r.bottom <= edge) return;
			dy = r.bottom - edge;
		} else {
			dy = r.top - top;
		}
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		window.scrollBy({ top: dy, behavior: still ? 'auto' : 'smooth' });
	}

	// What opened a pop-up is highlighted while it is up (UV, 14 Dec: "If I click on an
	// element and it opens a pop-up, it must be highlighted while the pop-up is opened";
	// "Each element should use it's color"): filled with its own colour, that of its edge,
	// or of its words with no edge (design.css, [data-lit]). One filled already, or a large
	// part with others of its own in it, has a ring in that colour instead. A part may name
	// its colour in --pop-colour (a club on the home page). cardOpen calls this.
	// Nothing for a pop-up no tap opened, nor for a tap inside it. A page drawn again meanwhile has the part found again: by its id
	// or data- attributes, else, having none, by its place; not found, nothing is lit
	// rather than another's.
	// An event's banner hears every tap on it itself, so its parts that each open a card are named
	const LIT_BANNER = '.mg-sport.is-banner :is(.mg-status, .mg-sanction, .mg-pic, .mg-event, .mg-series, .mg-when, .mg-venue, .mg-directors, .mg-qr, .mg-code)';
	const LIT_OUT = 400;   // ms: as long as it takes to fade out (design.css, --lit-fade), and a little
	const LIT_MS = 4000;   // as the page's scroll to it (cardKeepInView)
	// A colour as [r, g, b, alpha], 0 to 1: rgb(), or color(srgb …) where it was mixed
	function litRgb(colour) {
		const n = (colour.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number), by = colour.startsWith('color(') ? 1 : 255;
		return n.length < 3 ? [0, 0, 0, 0] : [n[0] / by, n[1] / by, n[2] / by, n[3] === undefined ? 1 : n[3]];
	}
	const litLight = (c) => { const [r, g, b] = litRgb(c).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
	const litApart = (a, b) => { const x = litLight(a), y = litLight(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
	// The colour of the first words or drawing in a part with no edge, as it is seen
	function litInk(el) {
		const walk = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
		for (let n = walk.nextNode(); n; n = walk.nextNode()) {
			if (n.nodeType === Node.TEXT_NODE) {
				if (n.data.trim() && n.parentElement.offsetWidth > 1) return getComputedStyle(n.parentElement).color;   // 1px wide: a screen reader's alone
			} else if (n instanceof SVGGeometryElement) {
				const s = getComputedStyle(n), drawn = [s.stroke, s.fill].find((c) => c.includes('(') && litRgb(c)[3] > 0.5);
				if (drawn) return drawn;
			}
		}
		return getComputedStyle(el).color;
	}
	function litLook(el) {
		const s = getComputedStyle(el), probe = document.createElement('i');
		const own = s.getPropertyValue('--pop-colour').trim();
		el.append(probe);
		const said = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
		const base = said('var(--bg-base)'), words = said('var(--text-primary)'), named = own && said(own);
		probe.remove();
		const there = (c) => litRgb(c)[3] > 0.5, filled = there(s.backgroundColor) && litApart(s.backgroundColor, base) > 1.2;
		const edge = ['Top', 'Right', 'Bottom', 'Left'].every((side) => parseFloat(s['border' + side + 'Width']) > 0) && there(s.borderTopColor);
		const colour = named || (filled ? s.backgroundColor : edge ? s.borderTopColor : litInk(el));
		const large = el.querySelector(TAP_PART + ', [tabindex]') || el.getBoundingClientRect().height > innerHeight * 0.4;
		return { how: large || (filled && !named) ? 'ring' : edge || named ? 'fill' : 'words', colour, on: litApart(colour, base) > litApart(colour, words) ? base : words };
	}
	// What a part is told from others by, its passing marks (the dots', this one's) left out
	const litName = (el) => JSON.stringify([el.tagName, el.id, ...Object.entries(el.dataset).filter(([k]) => !/^(dots|lit)$/.test(k))]);
	function cardLit(dlg) {
		let el = tapped(LIT_MS);
		if (el && tapOn.isConnected) el = tapOn.closest(LIT_BANNER) || el;
		if (el instanceof SVGElement) el = el.ownerSVGElement || el;
		if (!el || dlg.contains(el) || el.contains(dlg) || !(el.matches(TAP_PART) || getComputedStyle(el).cursor === 'pointer')) return;
		cardUnlit(dlg);
		litClear(el);   // tapped again while it fades: its own look is what is read
		const look = litLook(el), name = litName(el), marked = !!el.id || Object.keys(el.dataset).some((k) => k !== 'dots'), cls = el.classList[0];
		const root = el.parentElement.closest('[id]'), path = [];
		for (let e = el; e !== (root || document.body); e = e.parentElement) path.unshift([...e.parentElement.children].indexOf(e));
		const again = () => {
			const from = root ? document.getElementById(root.id) : document.body;
			if (!from) return null;
			const like = (e) => !!e && e.classList[0] === cls && litName(e) === name;
			const placed = path.reduce((e, i) => e && e.children[i], from);
			if (like(placed)) return placed;
			const all = marked ? [...from.querySelectorAll(el.tagName)].filter(like) : [];
			return all.length === 1 ? all[0] : null;
		};
		const put = (e) => { e.dataset.lit = look.how; e.style.setProperty('--lit', look.colour); e.style.setProperty('--lit-on', look.on); };
		const lit = dlg.tdcLit = { el };
		put(el);
		lit.watch = new MutationObserver(() => {
			if (lit.el.isConnected) return;
			const now = again();
			if (now) put(lit.el = now);
		});
		lit.watch.observe(document.body, { childList: true, subtree: true });
		if (dlg.tdcLitEnds) return;
		dlg.tdcLitEnds = true;
		dlg.addEventListener('close', () => { if (!dlg.open) cardUnlit(dlg); });   // open: it only changed mode (pay.js)
	}
	function cardUnlit(dlg) {
		const lit = dlg.tdcLit;
		if (!lit) return;
		dlg.tdcLit = null;
		lit.watch.disconnect();
		const el = lit.el;
		el.dataset.lit += '-off';   // it fades (UV, 14 Dec)
		setTimeout(() => { if (/-off$/.test(el.dataset.lit)) litClear(el); }, LIT_OUT);
	}
	function litClear(el) {
		delete el.dataset.lit;
		el.style.removeProperty('--lit');
		el.style.removeProperty('--lit-on');
		if (!el.getAttribute('style')) el.removeAttribute('style');
	}

	function cardOpen(dlg) {
		cardLit(dlg);
		if (!dlg.tdcCard) {
			dlg.tdcCard = true;
			dlg.dataset.pull = 'off';   // a pull down inside a card is the card's (cardGrab), never the page's reload (pull-refresh.js)
			dlg.addEventListener('cancel', (e) => { e.preventDefault(); cardClose(dlg); });
			cardGrab(dlg);
		}
		dlg.style.transform = '';
		const sinking = dlg.tdcSink;
		if (sinking) {
			// Opened again while it sinks: it rises again.
			dlg.tdcSink = null;
			for (const a of sinking) if (a) a.cancel();
		} else if (dlg.open) {
			return;
		} else {
			dlg.showModal();
			const from = cardFrom;
			cardFrom = null;
			requestAnimationFrame(() => cardKeepInView(dlg, from));   // measured once its controls have settled (a drop-down or stepper made up)
		}
		const ms = cardMs(dlg, '--cc-rise');
		if (!ms) return;
		dlg.animate([{ transform: `translateY(${cardBelow(dlg)}px)` }, { transform: 'none' }], { duration: ms, easing: CARD_EASE });
		cardDim(dlg, 0, 1, { duration: ms, easing: 'ease-out' });
	}

	function cardClose(dlg) {
		if (!dlg.open) return Promise.resolve();
		if (dlg.tdcSink) return dlg.tdcSinkDone;
		if (dlg.tdcTurn) dlg.tdcTurn();
		// From wherever a pull on the bar left it (cardGrab), else from its place.
		const from = dlg.style.transform || 'none';
		dlg.style.transform = '';
		const ms = cardMs(dlg, '--cc-rise');
		if (!ms) { dlg.close(); return Promise.resolve(); }
		const opts = { duration: ms, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' };
		const sink = dlg.animate([{ transform: from }, { transform: `translateY(${cardBelow(dlg)}px)` }], opts);
		const anims = dlg.tdcSink = [sink, cardDim(dlg, 1, 0, opts)];
		return dlg.tdcSinkDone = sink.finished.then(() => {
			if (dlg.tdcSink !== anims) return;   // opened again meanwhile
			dlg.tdcSink = null;
			dlg.close();
			for (const a of anims) if (a) a.cancel();
		}, () => {});
	}

	function cardTurn(dlg, old) {
		if (dlg.tdcTurn) dlg.tdcTurn();   // a turn still under way ends where it was going
		const ms = cardMs(dlg, '--cc-turn');
		const from = dlg.offsetHeight;
		const dr = dlg.getBoundingClientRect();
		const r = old ? old.getBoundingClientRect() : null;
		return (now, dir, gone) => {
			if (!old || old === now) return;
			if (!ms || !dir || !dlg.open || dlg.tdcSink) { if (gone) gone(old); return; }
			// The old screen stays where it stood, out of the flow, while it slides away.
			const was = { hidden: old.hidden, style: old.getAttribute('style') };
			old.hidden = false;
			old.inert = true;
			Object.assign(old.style, {
				position: 'absolute', top: (r.top - dr.top) + 'px', left: (r.left - dr.left) + 'px',
				width: r.width + 'px', margin: '0', pointerEvents: 'none'
			});
			dlg.scrollTop = 0;
			dlg.style.boxSizing = 'border-box';
			const to = dlg.offsetHeight;
			const across = dlg.clientWidth;
			dlg.style.overflow = 'hidden';   // both screens are cut off at the card's edge
			const ease = { duration: ms, easing: CARD_EASE };
			const anims = [
				old.animate([{ transform: 'none' }, { transform: `translateX(${-dir * across}px)` }], ease),
				now.animate([{ transform: `translateX(${dir * across}px)` }, { transform: 'none' }], ease)
			];
			if (to !== from) anims.push(dlg.animate([{ height: from + 'px' }, { height: to + 'px' }], ease));
			let over = false;
			const end = () => {
				if (over) return;
				over = true;
				if (dlg.tdcTurn === end) dlg.tdcTurn = null;
				for (const a of anims) a.cancel();
				old.hidden = was.hidden;
				old.inert = false;
				if (was.style === null) old.removeAttribute('style');
				else old.setAttribute('style', was.style);
				dlg.style.overflow = '';
				dlg.style.boxSizing = '';
				if (gone) gone(old);
			};
			dlg.tdcTurn = end;
			anims[0].finished.then(end, () => {});
		};
	}

	function cardResize(dlg, change) {
		if (!dlg || !dlg.open || dlg.tdcTurn || dlg.tdcSink) { change(); return; }
		const ms = cardMs(dlg, '--cc-turn');
		const from = dlg.offsetHeight;   // mid-way, if it was already growing
		if (dlg.tdcResize) { dlg.tdcResize.cancel(); dlg.tdcResize = null; }
		change();
		if (!ms) return;
		cardGrow(dlg, from, ms);
	}
	// The card's height moved from `from` to what its content now takes. Content
	// that changes while it moves (a part read in a moment later, a picture
	// loaded) sends it on from where it is to the new height, rather than
	// leaving it pinned to the old one and snapping when it ends (UV, 9 Dec:
	// "Every time the pop-up cards recieve a change, they seem to resize and
	// spring back. They should not do this.")
	function cardGrow(dlg, from, ms) {
		dlg.style.boxSizing = 'border-box';
		const to = dlg.offsetHeight;
		if (to === from) { dlg.style.boxSizing = ''; dlg.style.overflow = ''; return; }
		dlg.style.overflow = 'hidden';
		const a = dlg.tdcResize = dlg.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: ms, easing: CARD_EASE });
		// The card's children take their height from their content, never from
		// the card's (a block that scrolls), so they move only when it changes
		const kids = [...dlg.children], tall = new Map(kids.map((k) => [k, k.offsetHeight]));
		const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
			if (dlg.tdcResize !== a || kids.every((k) => k.offsetHeight === tall.get(k))) return;
			const at = dlg.offsetHeight;   // where it has got to
			watch.disconnect();
			a.cancel();
			dlg.tdcResize = null;
			cardGrow(dlg, at, ms);
		}) : null;
		if (watch) kids.forEach((k) => watch.observe(k));
		const end = () => {
			if (watch) watch.disconnect();
			if (dlg.tdcResize !== a) return;
			dlg.tdcResize = null;
			dlg.style.overflow = '';
			dlg.style.boxSizing = '';
		};
		a.finished.then(end, end);
	}

	return { shortUrl, shareButton, error, status, fadeErrors, freshReload, when, rand, showSupabaseError, getSession, requireSession, signedOutLine, safeNext, getMyPlayer, eventLimit, flushPushes, flushEmails, queued, writer, readEarly, read, shortKey, shortRead,
		get writes() { return writes; }, writeSince, tapped, tapPart, busy, groupDots, sectionDots, preparePicture, pictureUrl, profilePic, fullName, fullNameOf, tournamentOfMatch, leaguePic, tournamentPic, shieldPic, teamPic, playerTeamPic, SHAPES, shaped, venueNames, venueLink, venueTags, venueMark, venueHeading, venueFact, liveSnapshot, liveFade, runName, runWords, leagueLine,
		cardOpen, cardOff, cardClose, cardTurn, cardResize };
})();