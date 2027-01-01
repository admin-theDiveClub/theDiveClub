// The Account card (docs/design/new-ui.md §6, "Account"; in-place-editing.md §2,
// "Account card"; 8 Dec): the private half of the old Account page
// (/accounts/profile/), on a pop-up card over any page, and since 12 Dec the
// names too (UV: no card to be found for them), with the picture over them since
// 15 Dec (the shared picture screen, as on the player's own profile).
//
//   TDCAccount.open()          the card at its list of screens
//   TDCAccount.open('id')      straight to one: details · signin · password ·
//                              devices · notifications · id · credits · redeem ·
//                              delete
//
// Opened by the profile menu's banner (nav.js), by "More options", your names
// and the verified mark on your own profile (player.js), and by the old address, which
// forwards to your profile with the card open (accounts/profile/index.html).
// Signed out, the sign-in card opens instead.
//
// Every screen but the first is the old page's section, its reads and writes unchanged
// (profile.js, profile-devices.js and push.js, which this file replaces):
//   Personal details       picture, display name, first name, surname, nationality (one Save);
//                          the page is told (tdc:details-changed)
//   Sign-in and email      the email and how you sign in; a new email (Save)
//   Password               current, new, again; the emailed code when asked
//   Where you're signed in tdc_my_sessions: a row a device, a cross signs it
//                          out; Sign out everywhere else; Log out (this device)
//   Notifications          this device on, a test; a switch a category; the
//                          shop's emails, a switch each
//   ID                     your document, masked, and who verified it; with
//                          none, one is added: the document as choice buttons,
//                          a passport's country by search (Save)
//   Credits and orders     your balance a venue, requests waiting for payment,
//                          your orders; a tap opens the Add credits card or
//                          the order card
//   Redeem a code          the venue when there are several, the code, Redeem
//   Delete my account      what goes and what stays, each line only where it applies
//                          (tdc_my_account_deletion); one red footer button, or "Sign in
//                          again to delete" after 10 minutes; refused with the reason
//                          and no button (B9; UV, 1 Jan 2027)
// Definitions keep on Save; switches, sign-outs and a redeemed code at once.
//
// On every page (layout.html), after tdc.js, ring-status.js and
// credits-card.js. The card itself is the shared one (parts/card.js) with the
// shared helpers (parts/common.js) and their styles (parts.css): a page that
// does not load them gets them here the first time the card opens, so no other
// page pays for them. The order card (shop-order.js) the same, when an order
// is opened.

const TDCAccount = (() => {
	'use strict';
	const AREA = 'Account';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	let user = null, player = null, showing = null;   // showing: the screen up now, so a change elsewhere reads it again

	// ─── What the card is built from, fetched once when a page has not got it ───
	const stamp = () => { const s = document.querySelector('script[src*="/scripts/tdc.js"]'); return s ? new URL(s.src).search : ''; };
	const loading = {};
	function script(path, here) {
		if (here()) return Promise.resolve();
		if (!loading[path]) {
			loading[path] = new Promise((done, fail) => {
				const s = document.createElement('script');
				s.src = path + stamp();
				s.onload = () => done();
				s.onerror = () => { delete loading[path]; fail(new Error(path + ' could not be loaded.')); };
				document.head.append(s);
			});
		}
		return loading[path];
	}
	function style(path) {
		if (document.querySelector('link[rel="stylesheet"][href*="' + path + '"]')) return;
		const l = document.createElement('link');
		l.rel = 'stylesheet';
		l.href = path + stamp();
		document.head.append(l);
	}
	async function ready() {
		style('/stylesheets/parts.css');
		await script('/scripts/parts/common.js', () => typeof TDCParts !== 'undefined');
		await script('/scripts/parts/card.js', () => typeof TDCCard !== 'undefined');
	}
	async function orderCard() {
		style('/stylesheets/shop-order.css');
		await script('/scripts/shop-order.js', () => typeof TDCOrder !== 'undefined');
	}

	const status = () => TDCCard.els.status;
	const say = (words, kind) => TDC.status(status(), words, kind || '');
	// What a screen holds is put in with the card's height following
	const fill = (box, ...parts) => TDC.cardResize(TDCCard.dlg, () => box.replaceChildren(...parts.filter(Boolean)));
	const credits = (n) => n + (n === 1 ? ' credit' : ' credits');
	const rand = TDC.rand;

	// ─── The card and its screens ───
	const SCREENS = {
		details: ['Personal details', detailsScreen],
		signin: ['Sign-in and email', signInScreen],
		password: ['Password', passwordScreen],
		devices: ['Where you’re signed in', devicesScreen],
		notifications: ['Notifications', notificationsScreen],
		id: ['ID', idScreen],
		credits: ['Credits and orders', creditsScreen],
		redeem: ['Redeem a code', redeemScreen],
		delete: ['Delete my account', deleteScreen]
	};
	const providers = () => (user.app_metadata && user.app_metadata.providers) || [];

	function menu() {
		const page = node('div', 'mg-account');
		page.tdcFree = true;   // the person's own, on a page that locks its cards too (a tournament they do not run)
		const rows = node('div', 'mg-account-rows');
		const row = (key, now) => TDCParts.openRow(SCREENS[key][0], now, (b) => go(key, b), key);
		rows.append(...[
			row('details', ''),
			row('signin', user.email || ''),
			providers().includes('email') ? row('password', '') : null,
			row('devices', ''),
			row('notifications', ''),
			row('id', ''),
			row('credits', ''),
			row('redeem', ''),
			row('delete', '')
		].filter(Boolean));
		// This device only (28 Nov, the device manager): supabase-js's default
		// signs out every device; the others are signed out on their screen
		const out = node('button', 'btn btn-secondary btn-sm mg-account-out', 'Log out');
		out.type = 'button';
		out.addEventListener('click', () => TDC.busy(out, logOut(), status()));
		const foot = node('div', 'mg-card-row mg-account-foot');
		foot.append(out);
		page.append(rows, foot);
		showing = null;
		return page;
	}
	async function logOut() {
		const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
		if (error) { TDC.showSupabaseError(AREA, error, status()); return; }
		location.replace('/');
	}
	// A screen: built (its reads made, the dots on the row tapped), then slid on
	async function go(key, from) {
		const [title, make] = SCREENS[key];
		const making = (async () => {
			let page;
			try { page = await make(); }
			catch (e) { TDC.error(AREA, 'that screen could not be read.', e, status()); return; }
			if (!page) return;
			page.tdcBack = () => { danger(false); TDCCard.turn('Account', menu(), -1); };
			TDCCard.turn(title, page, 1);
			danger(!!page.tdcDanger);
			showing = { key, page };
		})();
		return from ? TDC.busy(from, making, status()) : making;
	}

	// The footer button red (how-we-design.md: red is danger) while a screen asks for it
	// (page.tdcDanger), the card's own blue-green again on any other, or once it closes
	let watching = false;
	function danger(on) {
		const b = TDCCard.els.save;
		b.classList.toggle('btn-danger', on);
		b.classList.toggle('btn-primary', !on);
		if (on && !watching) {
			watching = true;
			TDCCard.dlg.addEventListener('close', () => danger(false));
		}
	}

	async function open(screen) {
		const session = await TDC.getSession(AREA);
		if (!session) {
			if (typeof TDCSignIn !== 'undefined') TDCSignIn.open();
			else TDC.error(AREA, 'sign in to open your account.');
			return;
		}
		user = session.user;
		try { await ready(); }
		catch (e) { TDC.error(AREA, 'the Account card could not be loaded. Check the connection and try again.', e); return; }
		TDCCard.area = AREA;
		TDCCard.open('Account', menu(), null);
		if (!player) player = await TDC.getMyPlayer(AREA, user.id, status());
		if (screen && SCREENS[screen] && player) await go(screen);
	}

	// ─── Personal details (UV, 12 Dec; the profile's Names card before) ───
	// Nationality, an option: the country searched for, then its name with a cross
	// to take it off.
	function nationalityField(now) {
		let code = now || null;
		const el = node('div'), chosen = node('div', 'mg-official mg-nationality');
		const search = TDCParts.addBox({
			label: 'Nationality', placeholder: 'Search for your country', none: 'No country by that name.',
			hint: 'Optional. Players see it on your profile.',
			find: async (term) => TDCCountries.find(term).slice(0, 8).map((c) => ({ name: c.name, value: c })),
			onPick: (c) => { search.reset(); TDC.cardResize(TDCCard.dlg, () => set(c.code)); }
		});
		const label = node('div', 'mg-nationality-label', 'Nationality');
		function set(to) {
			code = to;
			search.el.hidden = !!code;
			label.hidden = chosen.hidden = !code;
			chosen.replaceChildren(...(code ? [node('span', null, TDCCountries.name(code)), TDCParts.cross('Take your nationality off', () => TDC.cardResize(TDCCard.dlg, () => set(null)))] : []));
		}
		el.append(search.el, label, chosen);
		set(code);
		return { el, get value() { return code; } };
	}
	async function detailsScreen() {
		await script('/scripts/countries.js', () => typeof TDCCountries !== 'undefined');
		const { data: row, error } = await supabaseClient.from('tbl_players').select('id, avatar_path, display_name, first_name, last_name, nationality').eq('user_id', user.id).maybeSingle();
		if (error) { TDC.showSupabaseError(AREA, error, status()); return null; }
		if (!row) { TDC.error(AREA, 'no player profile found for this account.', { userId: user.id }, status()); return null; }
		const page = node('div', 'mg-account mg-entry-set');
		const display = TDCParts.input('text', row.display_name || '', { autocomplete: 'nickname', maxlength: '40' });
		const first = TDCParts.input('text', row.first_name || '', { autocomplete: 'given-name' });
		const last = TDCParts.input('text', row.last_name || '', { autocomplete: 'family-name' });
		const nationality = nationalityField(row.nationality);
		// The picture, the shared picture screen at the head of this one: a new or
		// removed picture is kept by the same Save, in the same write as the details
		const keep = async (more) => {
			const kept = { display_name: display.value.trim(), first_name: first.value.trim() || null, last_name: last.value.trim() || null, nationality: nationality.value, ...more };
			const { data, error: refused } = await supabaseClient.from('tbl_players').update(kept).eq('id', row.id).select('id');
			if (refused) throw refused;
			if (!data || data.length !== 1) throw new Error('TDC (Error): your details were not saved (no row updated).');
			window.dispatchEvent(new CustomEvent('tdc:details-changed', { detail: { ...row, ...kept } }));
		};
		const write = TDCCard.writer(AREA);
		let withPicture = false;
		const picture = TDCCard.playerPicture(row, {
			write, area: AREA,
			set: async (path) => { await keep({ avatar_path: path }); withPicture = true; return row.avatar_path || null; }
		});
		picture.body.classList.add('mg-account-pic');
		page.append(picture.body, TDCParts.field('Display name', display, 'What everybody sees beside your matches.'), TDCParts.field('First name', first),
			TDCParts.field('Surname', last, 'Your short link needs your full first name and surname.'), nationality.el);
		page.tdcSave = async () => {
			if (!display.value.trim()) { say('Display name can\'t be empty.', 'error'); return false; }
			if (!await picture.save()) return false;
			return withPicture || write(status(), () => keep());   // the picture unchanged: the details alone
		};
		return page;
	}

	// ─── Sign-in and email (AC8) ───
	const PROVIDER = { email: 'Email and password', google: 'Google' };
	async function signInScreen() {
		const page = node('div', 'mg-account mg-entry-set');
		const has = providers();
		page.append(TDCParts.facts([
			['Email', user.email || 'TDC (No Email)'],
			['Sign in with', has.length ? has.map((p) => PROVIDER[p] || p).join(', ') : 'TDC (No sign-in methods)']
		]));
		// Only an account that signs in with email and password changes its email
		// here (a Google account's is Google's)
		if (!has.includes('email')) return page;
		const email = TDCParts.input('email', '', { autocomplete: 'email', placeholder: 'you@example.com' });
		page.append(TDCParts.field('New email', email, 'A confirmation link goes to both addresses; your email changes once both are confirmed.'));
		page.tdcSave = async () => {
			const next = email.value.trim();
			if (!next || !email.checkValidity()) { say('Please enter a valid email address.', 'error'); return false; }
			if (next.toLowerCase() === (user.email || '').toLowerCase()) { say('That’s already your email address.', 'error'); return false; }
			const { error } = await supabaseClient.auth.updateUser({ email: next }, { emailRedirectTo: location.origin + '/accounts/profile/' });
			if (error) { TDC.showSupabaseError(AREA, error, status()); return false; }
			email.value = '';
			say('Check both ' + user.email + ' and ' + next + ' for a confirmation link. Your email changes once both are confirmed.', 'success');
			return false;   // the card stays, saying so
		};
		return page;
	}

	// ─── Password ───
	async function passwordScreen() {
		const page = node('div', 'mg-account mg-entry-set');
		const current = TDCParts.input('password', '', { autocomplete: 'current-password' });
		const next = TDCParts.input('password', '', { autocomplete: 'new-password' });
		const again = TDCParts.input('password', '', { autocomplete: 'new-password' });
		const code = TDCParts.input('text', '', { inputmode: 'numeric', autocomplete: 'one-time-code' });
		const codeField = TDCParts.field('Code from your email', code);
		codeField.hidden = true;
		page.append(TDCParts.field('Current password', current), TDCParts.field('New password', next, 'At least 8 characters, with letters and numbers.'),
			TDCParts.field('New password again', again), codeField);
		page.tdcSave = async () => {
			const password = next.value;
			if (!current.value) { say('Please enter your current password.', 'error'); return false; }
			if (password.length < 8 || !(/[A-Za-z]/.test(password) && /[0-9]/.test(password))) { say('New password must be at least 8 characters, with letters and numbers.', 'error'); return false; }
			if (password !== again.value) { say('The two new passwords don’t match.', 'error'); return false; }
			// If the code box is showing, the emailed code is required
			const codeNeeded = !codeField.hidden, nonce = code.value.replace(/\s/g, '');
			if (codeNeeded && !nonce) { say('Please enter the code we emailed you.', 'error'); return false; }
			const attributes = { password, currentPassword: current.value };
			if (codeNeeded) attributes.nonce = nonce;
			const { error } = await supabaseClient.auth.updateUser(attributes);
			if (error && error.code === 'reauthentication_needed') {
				// Last login was more than 24 hours ago: Supabase wants an emailed code first
				const { error: reauthErr } = await supabaseClient.auth.reauthenticate();
				if (reauthErr) { TDC.showSupabaseError(AREA, reauthErr, status()); return false; }
				TDC.cardResize(TDCCard.dlg, () => { codeField.hidden = false; });
				code.focus();
				say('For your security, we’ve emailed you a verification code. Enter it above and tap Save again.');
				return false;
			}
			if (error && error.code === 'reauthentication_not_valid') { say('That code is wrong or has expired. Check the latest email, or open this screen again for a new code.', 'error'); return false; }
			if (error) { TDC.showSupabaseError(AREA, error, status()); return false; }
			for (const i of [current, next, again, code]) i.value = '';
			TDC.cardResize(TDCCard.dlg, () => { codeField.hidden = true; });
			say('Password changed.', 'success');
			return false;   // the card stays, saying so
		};
		return page;
	}

	// ─── Where you're signed in (AC9; the device manager, 28 Nov) ───
	// The device's name from its browser's user agent. The same rules as deviceOf
	// in the edge function device-login (supabase/functions/device-login/index.ts),
	// which names the TV on the phone's Allow screen: change both together.
	function deviceOf(ua) {
		ua = ua || '';
		const tv = /SmartTV|SMART-TV|Tizen|Web0S|webOS|NetCast|BRAVIA|AFT[A-Z]|Android TV|GoogleTV|CrKey|HbbTV|Roku|PlayStation|Xbox/i.test(ua);
		const os = /iPhone/.test(ua) ? 'iPhone'
			: /iPad/.test(ua) ? 'iPad'
			: /Tizen/.test(ua) ? 'Samsung TV'
			: /Web0S|webOS|NetCast/.test(ua) ? 'LG TV'
			: /AFT[A-Z]/.test(ua) ? 'Fire TV'
			: /CrKey|GoogleTV/.test(ua) ? 'Google TV'
			: /Android/.test(ua) ? (tv ? 'Android TV' : 'Android')
			: /CrOS/.test(ua) ? 'Chromebook'
			: /Macintosh|Mac OS X/.test(ua) ? 'Mac'
			: /Windows/.test(ua) ? 'Windows'
			: /Linux/.test(ua) ? (tv ? 'a TV' : 'Linux')
			: tv ? 'a TV' : 'a device';
		const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet'
			: /EdgA|EdgiOS|Edg\//.test(ua) ? 'Edge'
			: /OPR\/|Opera/.test(ua) ? 'Opera'
			: /Firefox|FxiOS/.test(ua) ? 'Firefox'
			: /CriOS|Chrome\//.test(ua) ? 'Chrome'
			: /Safari\//.test(ua) ? 'Safari'
			: '';
		return browser ? browser + ' on ' + os : (os === 'a device' ? 'A browser' : os);
	}
	// Supabase stamps a session about once an hour while it is in use, so nothing finer than that
	const ago = (iso) => (Date.now() - new Date(iso).getTime() < 3600000 ? 'in the last hour' : TDC.when.ago(iso, { mid: true }));
	async function devicesScreen() {
		const page = node('div', 'mg-account'), list = node('div', 'mg-account-list');
		const others = node('button', 'btn btn-secondary btn-sm', 'Sign out everywhere else');
		others.type = 'button';
		const foot = node('div', 'mg-card-row mg-account-foot');
		foot.append(others);
		page.append(list, foot);
		const row = (s) => {
			const r = node('div', 'mg-account-item');
			const words = node('div', 'mg-account-words');
			const name = s.qr && s.qr.device ? s.qr.device : deviceOf(s.user_agent);
			words.append(node('span', 'mg-account-name', name));
			if (s.qr) words.append(node('span', 'mg-account-sub', 'Signed in by QR' + (s.qr.allowed_by_user_agent ? ' from ' + deviceOf(s.qr.allowed_by_user_agent) : '')));
			words.append(node('span', 'mg-account-sub', ['Signed in ' + TDC.when.date(s.created_at), s.current ? 'in use now' : 'last used ' + ago(s.last_used_at), s.ip].filter(Boolean).join(' · ')));
			r.append(words);
			if (s.current) r.append(node('span', 'mg-account-mark', 'This device'));
			else {
				r.append(TDCParts.cross('Sign out ' + name, async (b) => {
					say('');
					const { error } = await TDC.busy(b, supabaseClient.rpc('tdc_sign_out_session', { p_session_id: s.id }), status());
					if (error) { TDC.showSupabaseError(AREA, error, status()); return; }
					await read();
					say(name + ' is signed out. It may keep working until it next loads a page, and within the hour at most.', 'success');
				}));
			}
			return r;
		};
		async function read() {
			const { data, error } = await supabaseClient.rpc('tdc_my_sessions');
			if (error) { TDC.showSupabaseError(AREA, error, status()); return false; }
			const all = data || [];
			const draw = () => { list.replaceChildren(...all.map(row)); others.hidden = !all.some((s) => !s.current); };
			if (page.isConnected) TDC.cardResize(TDCCard.dlg, draw); else draw();
			return true;
		}
		others.addEventListener('click', async () => {
			say('');
			const { data, error } = await TDC.busy(others, supabaseClient.rpc('tdc_sign_out_other_sessions'), status());
			if (error) { TDC.showSupabaseError(AREA, error, status()); return; }
			await read();
			say((data === 1 ? '1 other device is' : data + ' other devices are') + ' signed out. They may keep working until they next load a page, and within the hour at most.', 'success');
		});
		return (await read()) ? page : null;
	}

	// ─── Notifications ───
	const PUSH_LABEL = { match: 'Matches', tournament: 'Tournaments', league: 'Leagues', admin: 'Account and admin', shop: 'Shop' };
	const PUSH_HINT = {
		match: 'Scorecards, results, and somebody changing a frame on your card.',
		tournament: 'Being entered or confirmed, and when your next match is ready.',
		league: 'League nights and standings.',
		admin: 'Anything about your account itself.',
		shop: 'Your order is ready to collect, or it was cancelled.'
	};
	const EMAIL_LABEL = {
		top_up_paid: 'Credits added', order_placed: 'Order placed', order_ready: 'Ready to collect',
		order_collected: 'Collected (your receipt)', order_cancelled: 'Order cancelled'
	};
	// The test's own "TDC (…)" message, when the function sent one
	async function sendTest() {
		const { data, error } = await supabaseClient.functions.invoke('send-test-notification', {
			body: { title: 'Match Starting', body: 'Your match on Table 3 starts in 10 minutes.', icon: '/resources/icons/notifications/test.png' }
		});
		if (error) {
			console.error('[' + AREA + '] the test notification could not be sent.', error);
			let message = 'TDC (Error): ' + error.message;
			try {
				if (error.context && typeof error.context.json === 'function') {
					const details = await error.context.json();
					if (details && details.error) message = details.error;
				}
			} catch (readErr) { console.error('[' + AREA + '] the error’s details could not be read.', readErr); }
			say(message, 'error');
			return;
		}
		if (data.error) { say(data.error, 'error'); return; }
		const sent = data.results.filter((r) => r.status === 'sent').length, failed = data.results.filter((r) => r.status === 'failed').length;
		say('Sent to ' + sent + ' device(s)' + (failed ? ', ' + failed + ' failed' : '') + '.');
	}
	async function notificationsScreen() {
		const [push, emails] = await Promise.all([supabaseClient.rpc('tdc_notification_prefs'), supabaseClient.rpc('tdc_email_prefs')]);
		if (push.error) { TDC.showSupabaseError(AREA, push.error, status()); return null; }
		if (emails.error) { TDC.showSupabaseError(AREA, emails.error, status()); return null; }
		const page = node('div', 'mg-account mg-entry-set');
		// This device. On an iPhone in a browser (13 Nov) the phone sends a website
		// nothing, only the installed app, so the button leads to the install steps
		const on = node('button', 'btn btn-secondary btn-sm'), test = node('button', 'btn btn-secondary btn-sm', 'Send a test');
		on.type = test.type = 'button';
		const row = node('div', 'mg-card-row');
		const needsApp = typeof TDCDevice !== 'undefined' && TDCDevice.os === 'ios' && !TDCDevice.installed;
		on.textContent = needsApp ? 'Get the app first' : 'Turn on for this device';
		on.addEventListener('click', () => {
			if (needsApp) { location.href = '/install/'; return; }
			say('');
			TDC.busy(on, TDCPush.subscribe().then((result) => say(result.message, result.ok ? 'success' : '')), status());
		});
		test.addEventListener('click', () => { say(''); TDC.busy(test, sendTest(), status()); });
		row.append(on);
		if (!needsApp) row.append(test);
		page.append(TDCParts.heading('This device'), row);
		if (needsApp) page.append(node('p', 'hint', 'On an iPhone, notifications only come to the app. Put it on your home screen, open it from there, and turn them on here.'));

		// A switch a category. They govern the push only: the notification is
		// recorded either way and waits in the bell menu. Queued, never refused
		// (TDC.writer): three switches flicked quickly save all three, in order.
		const writer = TDC.writer({ area: AREA, status: status() });
		const toggle = (id, label, checked, hint, save) => {
			const box = TDCParts.input('checkbox');
			box.id = id;
			box.checked = checked;
			box.addEventListener('change', () => writer.write('Saving', async () => {
				const res = await save(box.checked);
				// Put the switch back: leaving it where the finger left it says the setting changed when it did not
				if (res.error) box.checked = !box.checked;
				return res;
			}, () => ''));
			return TDCParts.field(label, box, hint);
		};
		page.append(TDCParts.heading('What buzzes your phone'), ...(push.data || []).map((p) => toggle('mg-account-push-' + p.category,
			PUSH_LABEL[p.category] || p.category, p.push_enabled, PUSH_HINT[p.category],
			(enabled) => supabaseClient.rpc('tdc_set_notification_pref', { p_category: p.category, p_enabled: enabled }))));
		page.append(TDCParts.heading('Emails'), emails.data.email ? node('p', 'muted', 'From the shop, to ' + emails.data.email) : '', ...(emails.data.prefs || []).map((p) => toggle('mg-account-email-' + p.kind,
			EMAIL_LABEL[p.kind] || p.kind, p.enabled, null,
			(enabled) => supabaseClient.rpc('tdc_set_email_pref', { p_kind: p.kind, p_enabled: enabled }))));
		return page;
	}

	// ─── ID (AC5) ───
	const maskValue = (i) => (i.kind === 'passport' ? i.issuing_country + ' •••••' + i.value.slice(-3) : '•••••••••• ' + i.value.slice(-3));
	// Every country by its two letters (a passport's issuing country), named by
	// the browser; the database checks the two letters whatever is picked
	let countryList = null;
	function countries() {
		if (countryList) return countryList;
		const names = new Intl.DisplayNames(['en'], { type: 'region' }), out = [], A = 65;
		for (let a = 0; a < 26; a++) for (let b = 0; b < 26; b++) {
			const code = String.fromCharCode(A + a, A + b);
			if (['EU', 'EZ', 'UN', 'ZZ', 'QO'].includes(code) || (code[0] === 'X' && code !== 'XK')) continue;
			let name;
			try { name = names.of(code); } catch { continue; }
			if (name && name !== code && !/Unknown/i.test(name)) out.push({ code, name });
		}
		countryList = out.sort((x, y) => x.name.localeCompare(y.name));
		return countryList;
	}
	async function idScreen() {
		const page = node('div', 'mg-account mg-entry-set'), box = node('div');
		page.append(box);
		let kind = 'sa_id', country = '';
		async function read(first) {
			const [ids, vers] = await Promise.all([
				supabaseClient.from('tbl_player_identifiers').select('id, kind, value, issuing_country, created_at')
					.eq('player_id', player.id).in('kind', ['sa_id', 'passport']).order('created_at'),
				supabaseClient.from('tbl_identifier_verifications').select('identifier_id, created_at, tbl_venues ( name )').is('revoked_at', null)
			]);
			if (ids.error) { TDC.error(AREA, 'could not load your ID details.', ids.error, status()); return false; }
			if (vers.error) { TDC.error(AREA, 'could not load your verifications.', vers.error, status()); return false; }
			const parts = ids.data.map((i) => {
				const r = node('div', 'mg-account-item'), words = node('div', 'mg-account-words');
				const by = vers.data.filter((v) => v.identifier_id === i.id);
				words.append(node('span', 'mg-account-sub', i.kind === 'sa_id' ? 'South African ID' : 'Passport'), node('span', 'mg-account-name mg-account-id', maskValue(i)));
				for (const v of by) words.append(node('span', 'mg-account-mark', 'Verified · ' + (v.tbl_venues && v.tbl_venues.name ? v.tbl_venues.name : 'TDC (Unknown venue)')));
				if (!by.length) words.append(node('span', 'mg-account-sub', 'Not verified. Show your ID document at the front desk to get verified.'));
				r.append(words);
				return r;
			});
			// No ID yet: one is added here
			page.tdcSave = ids.data.length ? null : save;
			if (!ids.data.length) parts.push(form());
			if (first) box.replaceChildren(...parts);
			else {
				fill(box, ...parts);
				TDCCard.els.save.hidden = !page.tdcSave;   // nothing more to keep once an ID is in
			}
			return true;
		}
		let number = null;
		function form() {
			const f = node('div', 'mg-entry-set');
			number = TDCParts.input('text', '', { autocomplete: 'off', inputmode: 'numeric' });
			const numberField = TDCParts.field('ID number', number);
			const chosen = node('p', 'mg-account-sub');
			const search = TDCParts.addBox({
				label: 'Issuing country', placeholder: 'Search for the country', none: 'No country by that name.',
				find: async (term) => TDCParts.matching(countries(), term, (c) => [c.name, c.code === term.toUpperCase() ? c.code : '']).slice(0, 8)
					.map((c) => ({ name: c.name, sub: c.code, value: c })),
				onPick: (c) => { country = c.code; chosen.textContent = c.name + ' (' + c.code + ')'; search.reset(); TDC.cardResize(TDCCard.dlg, () => {}); }
			});
			const countryField = node('div', 'mg-account-country');
			countryField.append(search.el, chosen);
			countryField.hidden = true;
			// Passport needs a country; SA ID doesn't
			const kinds = TDCParts.choices([['sa_id', 'South African ID'], ['passport', 'Passport']], kind, (k) => {
				kind = k;
				TDC.cardResize(TDCCard.dlg, () => {
					countryField.hidden = k !== 'passport';
					numberField.querySelector('label').textContent = k === 'passport' ? 'Passport number' : 'ID number';
					number.inputMode = k === 'passport' ? 'text' : 'numeric';
				});
			}, 'Document');
			f.append(TDCParts.heading('Add your ID'), kinds.el, numberField, countryField);
			return f;
		}
		async function save() {
			const value = number.value.trim();
			if (!value) { say('Please enter your ' + (kind === 'passport' ? 'passport number.' : 'ID number.'), 'error'); return false; }
			if (kind === 'passport' && !/^[A-Za-z]{2}$/.test(country)) { say('Please choose the country that issued your passport.', 'error'); return false; }
			const { data: added, error } = await supabaseClient.rpc('tdc_add_my_identifier', { p_kind: kind, p_value: value, p_issuing_country: kind === 'passport' ? country : null });
			if (error) { TDC.showSupabaseError(AREA, error, status()); return false; }
			// Nothing back: not added, and the database does not say why (audit B5,
			// 8 Dec: it used to say when a number was somebody else's)
			if (!added) { say('That could not be added. If it is already on your account there is nothing more to do; if not, please speak to staff at the front desk.', 'error'); return false; }
			await read(false);
			say('ID saved. Show your ID document at the front desk to get verified.', 'success');
			return false;   // the card stays, showing it
		}
		return (await read(true)) ? page : null;
	}

	// ─── Credits and orders ───
	// waiting: the shop's Pay R…, until its payment lands; expired (its state): not paid in 24 hours
	const ORDER_STATUS = { waiting: 'Waiting for payment', expired: 'Not paid', placed: 'Placed', preparing: 'Preparing', ready: 'Ready', collected: 'Collected', cancelled: 'Cancelled' };
	// Every active venue that sells credits (tbl_venues.sells_credits; UV, 17 Nov)
	async function sellers() {
		const { data, error } = await supabaseClient.from('tbl_venues').select('id, name, picture_path').eq('active', true).eq('sells_credits', true).order('name');
		if (error) { TDC.error(AREA, 'could not load venues.', error, status()); return null; }
		return data || [];
	}
	// The credits history (tdc_my_credit_history): a row a ledger entry, in words, its date in grey
	const history = (venueId, before) => supabaseClient.rpc('tdc_my_credit_history', { p_venue_id: venueId, p_before: before || null });
	const PAID = { payfast: 'Paid online', cash: 'Paid at the club, cash', card: 'Paid at the club, card' };
	function historyWords(r) {
		const n = r.amount > 0 ? '+' + r.amount : '−' + Math.abs(r.amount);
		const label = r.order ? 'Order ' + r.order.label : '';
		switch (r.kind) {
			case 'top_up': return n + ' · ' + (PAID[r.top_up && r.top_up.method] || 'Paid') + (r.top_up ? ' · ' + r.top_up.code : '');
			case 'code': return n + ' · Code redeemed';
			case 'adjustment': return n + ' · ' + (r.amount > 0 ? 'Added by staff' : 'Taken off by staff') + (r.reason ? ': ' + r.reason : '');
			case 'order': return n + ' · ' + label;
			case 'order_refund': return n + ' · ' + label + ' refunded' + (r.reason ? ': ' + r.reason : '');
			// A tournament paid on the site, and its refunds (Payments Stage 2; r.competition)
			case 'entry': return n + ' · Entry, ' + (r.competition ? r.competition.name : 'a tournament');
			case 'buy_in': return n + ' · Buy-in, ' + (r.competition ? r.competition.name : 'a tournament');
			case 'entry_refund': return n + ' · Entry refunded, ' + (r.competition ? r.competition.name : 'a tournament');
			case 'buy_in_refund': return n + ' · Buy-in refunded, ' + (r.competition ? r.competition.name : 'a tournament');
			default:
				TDC.error(AREA, 'a credits history entry of an unknown kind (' + r.kind + ').', null, status());
				return n + ' · TDC (Error)';
		}
	}
	function historyRows(v, data, venueName) {
		const rows = (data.rows || []).map((r) => {
			const words = node('span');
			words.append(historyWords(r));
			if (venueName) words.append(' · ', venueName.cloneNode(true));
			return TDCParts.openRow(words, TDC.when.near(r.at), null);
		});
		if (data.more && data.rows.length) {
			const last = data.rows[data.rows.length - 1].id;
			rows.push(TDCParts.openRow('Older', null, async (b) => {
				const { data: next, error } = await TDC.busy(b, history(v.id, last), status());
				if (error) { TDC.error(AREA, 'could not load your older credits history. Check the connection and try again.', error, status()); return; }
				TDC.cardResize(TDCCard.dlg, () => b.replaceWith(...historyRows(v, next, venueName)));
			}));
		}
		return rows;
	}
	async function creditsScreen() {
		const page = node('div', 'mg-account'), box = node('div');
		page.append(box);
		async function read(first) {
			const venues = await sellers();
			if (!venues) return false;
			if (!venues.length) { const none = node('p', 'muted', 'No venues yet.'); if (first) box.replaceChildren(none); else fill(box, none); return true; }
			// Every venue's balance, requests, history and orders asked at once (UV, 16 Nov)
			const [balances, topUps, histories, orders] = await Promise.all([
				Promise.all(venues.map((v) => supabaseClient.rpc('tdc_my_credit_balance', { p_venue_id: v.id }))),
				Promise.all(venues.map((v) => supabaseClient.rpc('tdc_my_top_ups', { p_venue_id: v.id }))),
				Promise.all(venues.map((v) => history(v.id))),
				Promise.all(venues.map((v) => supabaseClient.rpc('tdc_my_orders', { p_venue_id: v.id })))
			]);
			const parts = [], named = (v) => { const s = node('span', 'mg-account-venue'); s.append(TDC.venueMark(v), v.name); return s; };
			// A balance: a tap opens the Add credits card on that venue
			const rows = node('div', 'mg-account-rows');
			venues.forEach((v, i) => {
				const { data: n, error } = balances[i];
				if (error) TDC.error(AREA, 'could not load your balance at ' + v.name + '.', error, status());
				rows.append(TDCParts.openRow(named(v), error ? 'TDC (Error)' : credits(n), () => TDCCredits.open({ venueId: v.id })));
			});
			parts.push(rows);
			// A request still waiting for payment, with its code and how long it lasts
			const waiting = node('div', 'mg-account-rows');
			venues.forEach((v, i) => {
				const { data, error } = topUps[i];
				if (error) { TDC.error(AREA, 'could not load your credit requests at ' + v.name + '.', error, status()); return; }
				for (const t of (data || []).filter((r) => r.state === 'waiting')) {
					waiting.append(TDCParts.openRow(t.code + ' · ' + credits(t.credits) + ' · ' + rand(t.pay_cents),
						'until ' + TDC.when.near(t.expires_at, { mid: true }),
						() => TDCCredits.open({ topUp: t })));
				}
			});
			if (waiting.children.length) parts.push(TDCParts.heading('Waiting for payment'), waiting);
			// History: every credit in and out, newest first, 20 at a time, Older for the next 20
			// (docs/design/payments.md §10; UV, 11 Dec)
			const past = node('div', 'mg-account-rows');
			venues.forEach((v, i) => {
				const { data, error } = histories[i];
				if (error) { TDC.error(AREA, 'could not load your credits history at ' + v.name + '.', error, status()); return; }
				past.append(...historyRows(v, data, venues.length > 1 ? named(v) : null));
			});
			parts.push(TDCParts.heading('History'), past.children.length ? past : node('p', 'muted', 'No credits yet.'));
			// Orders: every open one and the last 10, newest first (tdc_my_orders)
			const mine = node('div', 'mg-account-rows');
			venues.forEach((v, i) => {
				const { data, error } = orders[i];
				if (error) { TDC.error(AREA, 'could not load your orders at ' + v.name + '.', error, status()); return; }
				for (const o of data || []) {
					const words = node('span');
					words.append(o.label + ' · ' + credits(o.total_credits) + ' · ' + TDC.when.near(o.placed_at));
					if (venues.length > 1) words.append(' · ', named(v));
					mine.append(TDCParts.openRow(words, ORDER_STATUS[o.state] || ORDER_STATUS[o.status] || 'TDC (Error)', async (b) => {
						try { await TDC.busy(b, orderCard(), status()); }
						catch (e) { TDC.error(AREA, 'the order card could not be loaded. Check the connection and try again.', e, status()); return; }
						TDCOrder.open(o);
					}));
				}
			});
			parts.push(TDCParts.heading('Orders'), mine.children.length ? mine : node('p', 'muted', 'No orders yet.'));
			if (first) box.replaceChildren(...parts); else fill(box, ...parts);
			return true;
		}
		page.tdcRead = () => read(false);
		return (await read(true)) ? page : null;
	}
	// The cards say when credits land or an order changes: the screen showing
	// them reads again (the two folded into one read)
	let reread = null;
	const changed = () => {
		clearTimeout(reread);
		reread = setTimeout(() => { if (showing && showing.page.isConnected && showing.page.tdcRead) showing.page.tdcRead(); }, 0);
	};
	window.addEventListener('tdc:credits-changed', changed);
	window.addEventListener('tdc:orders-changed', changed);

	// ─── Redeem a code ───
	async function redeemScreen() {
		const venues = await sellers();
		if (!venues) return null;
		const page = node('div', 'mg-account mg-entry-set');
		if (!venues.length) { page.append(node('p', 'muted', 'No venues yet.')); return page; }
		let venue = venues[0].id;
		if (venues.length > 1) page.append(TDCParts.choices(venues.map((v) => [v.id, v.name]), venue, (k) => { venue = k; }, 'Venue').el);
		const code = TDCParts.input('text', '', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
		const go2 = node('button', 'btn btn-primary btn-sm', 'Redeem');
		go2.type = 'button';
		const row = node('div', 'mg-card-row mg-account-foot');
		row.append(go2);
		page.append(TDCParts.field('Code', code), row);
		const redeem = async () => {
			const typed = code.value.trim();
			if (!typed) { say('Please enter a code.', 'error'); return; }
			say('');
			const { data, error } = await supabaseClient.rpc('tdc_redeem_code', { p_venue_id: venue, p_code: typed });
			if (error) { TDC.showSupabaseError(AREA, error, status()); return; }
			const got = (data || [])[0];
			code.value = '';
			say((got ? credits(got.credits_added) + ' added. You now have ' + credits(got.new_balance) + '.' : 'Credits added.'), 'success');
			window.dispatchEvent(new CustomEvent('tdc:credits-changed'));
		};
		go2.addEventListener('click', () => TDC.busy(go2, redeem(), status()));
		code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go2.click(); } });
		return page;
	}

	// ─── Delete my account (B9; designed with UV, 1 Jan 2027) ───
	// What goes on the day and what stays, a line each only where it applies, then one red
	// footer button. The request signs out every device and an email says when; signing in
	// before then cancels it. It needs a sign-in in the last 10 minutes: older, the button
	// opens the sign-in card, which comes back to this screen. Refused (an event nobody else
	// runs, a venue, an order being made, a payment going through, the site owner): the
	// reason, and no button.
	const ORDER_GOES = { placed: 'placed', waiting: 'waiting for payment' };
	async function deleteScreen() {
		const { data: d, error } = await supabaseClient.rpc('tdc_my_account_deletion');
		if (error) { TDC.showSupabaseError(AREA, error, status()); return null; }
		const page = node('div', 'mg-account');
		if (d.refused) {
			page.append(node('p', null, d.refused));
			return page;
		}
		const on = TDC.when.date(d.due_at);
		const line = (words, sub) => {
			const r = node('div', 'mg-account-item'), w = node('div', 'mg-account-words');
			w.append(node('span', 'mg-account-name', words));
			if (sub) w.append(node('span', 'mg-account-sub', sub));
			r.append(w);
			return r;
		};
		const goes = node('div', 'mg-account-list');
		goes.append(...[
			line('Your login', (d.email ? d.email + ', ' : '') + 'and how you sign in'),
			line('Your profile', 'It reads “Deleted player”, with your matches'),
			d.picture ? line('Your picture') : null,
			d.document ? line(d.document === 'passport' ? 'Your passport and where it was verified' : 'Your SA ID and where it was verified') : null,
			...d.credits.map((c) => line(credits(c.credits) + ' at ' + c.venue, 'Lost: credits are not refunded')),
			...d.orders.map((o) => line('Order ' + o.label + ' (' + (ORDER_GOES[o.status] || o.status) + ')', 'Cancelled, unless the club has started making it by then: that one can still be collected')),
			...d.events.map((e) => line(e.name, e.kind === 'league' ? 'Withdrawn from your team' : 'Marked Withdrawn; the fee is not refunded')),
			d.personal ? line('Follows, notifications and devices') : null
		].filter(Boolean));   // append(null) would write "null"
		const stays = node('div', 'mg-account-list');
		if (d.matches) {
			stays.append(line((d.frames === 1 ? '1 frame' : d.frames + ' frames') + ' in ' + (d.matches === 1 ? '1 match' : d.matches + ' matches'),
				'They are your opponents’ results too'));
		}
		stays.append(line('Your name in match histories', 'As a walk-in’s is, until you ask admin@thediveclub.org to remove it'));
		page.append(TDCParts.heading('Goes on ' + on + ', for good'), goes, TDCParts.heading('Stays'), stays,
			node('p', 'hint', 'Deleting signs you out everywhere, and an email says when it happens. Signing in before ' + on + ' cancels it.'));
		page.tdcDanger = true;
		if (!d.fresh) {
			// Older than 10 minutes: sign in again, and come back here
			page.tdcSaveWords = 'Sign in again to delete';
			page.tdcSave = () => {
				if (typeof TDCSignIn === 'undefined') { TDC.error(AREA, 'the sign-in card is missing (sign-in.js), so you can\'t sign in again here.', null, status()); return false; }
				setTimeout(() => TDCSignIn.open({ next: '/players/?me&account=delete' }), 0);
				return true;
			};
			return page;
		}
		page.tdcSaveWords = 'Delete my account';
		page.tdcSave = async () => {
			const { data: asked, error: refused } = await supabaseClient.rpc('tdc_request_account_deletion');
			if (refused) { TDC.showSupabaseError(AREA, refused, status()); return false; }
			// The server has signed out every device; this one's token lasts until it expires
			const { error: out } = await supabaseClient.auth.signOut({ scope: 'local' });
			if (out) console.error('[' + AREA + '] this device could not sign itself out after the request; the server has.', out);
			const done = node('div', 'mg-account');
			done.append(node('p', null, 'Your account will be deleted on ' + TDC.when.date(asked.due_at) + '.'),
				node('p', 'hint', 'You are signed out everywhere, and an email is on its way. Signing in before then cancels it.'));
			done.tdcSaveWords = 'Done';
			done.tdcSave = () => { location.replace('/'); return false; };
			danger(false);
			TDCCard.turn('Delete my account', done, 1);
			TDCCard.dlg.addEventListener('close', () => location.replace('/'), { once: true });
			return false;
		};
		return page;
	}

	// A deletion a sign-in just cancelled (B9): the page the person lands on says so. Asked
	// once a sign-in, in its first 10 minutes, so a page load costs nothing otherwise
	const ASKED = 'tdc.deletion-asked';   // the session last asked about
	async function cancelledNote() {
		if (typeof supabaseClient === 'undefined') return;
		const { data, error } = await supabaseClient.auth.getSession();
		if (error) { console.error('[' + AREA + '] the sign-in could not be read, so a cancelled deletion is not looked for.', error); return; }
		const s = data && data.session;
		if (!s) return;
		let claims;
		try { claims = JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }
		catch (e) { console.error('[' + AREA + '] the sign-in\'s token could not be read.', e); return; }
		const at = Math.max(0, ...(Array.isArray(claims.amr) ? claims.amr : []).map((a) => a.timestamp || 0));
		if (Date.now() / 1000 - at > 600) return;
		let asked = null;
		try { asked = localStorage.getItem(ASKED); localStorage.setItem(ASKED, claims.session_id || ''); } catch (e) { /* asked every page then: still once on the server */ }
		if (asked && asked === claims.session_id) return;
		const { data: note, error: noted } = await supabaseClient.rpc('tdc_account_deletion_cancelled');
		if (noted) { console.error('[' + AREA + '] could not look for a cancelled deletion.', noted); return; }
		if (!note) return;
		const host = document.querySelector('main') || document.body;
		const pill = node('div');
		pill.style.margin = 'var(--space-4) auto';
		const ok = node('button', 'btn btn-secondary btn-sm', 'Done');
		ok.type = 'button';
		ok.addEventListener('click', () => TDCParts.message(pill, ''));
		host.prepend(pill);
		if (typeof TDCParts === 'undefined') {
			console.error('[' + AREA + '] the message pill is missing (parts/common.js), so the line is plain.');
			pill.textContent = 'Your account won’t be deleted: you signed in, so everything stays as it was.';
			return;
		}
		TDCParts.message(pill, 'Your account won’t be deleted', { hint: 'You signed in, so everything stays as it was.', buttons: [ok] });
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cancelledNote, { once: true });
	else cancelledNote();

	// ready: the pop-up card and its styles, on a page without them (parts/sanctioned.js);
	// countries: the staff page's Verify ID searches the same list
	return { open, ready, countries };
})();
