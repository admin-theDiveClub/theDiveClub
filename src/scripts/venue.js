// A venue's page (UV, 5 Nov): where it is, its tables and hours, how to reach it,
// and every league and tournament tied to it. At /venues/?v=<venue id>.
//
// Two calls, both open to somebody signed out: tdc_venue and
// tdc_venue_competitions. Only what the venue has filled in is shown.
//
// Restyled 17 Nov (UV) in the Season tab's language: the banner with the
// venue's picture, its area, whether it is open now (worked out from the hours
// in the venue's own timezone), Maps, Call, WhatsApp and Email as the corner's icons in a
// row under the names, and every detail with grey lines between them, Who runs it last (the
// owner for everybody; admins and staff only signed in, as tdc_venue decides).
// Follow stands first in that row (UV, 12 Dec), as on a player's profile: private, a tick once
// you follow, and signed out a tap asks for a sign-in.
// Website and the socials are words in a Links cell. Leagues and tournaments
// are the Leagues page's tiles, a tournament with a trophy where a league has
// its shield.
//
// Whoever may edit the venue (tdc_venue's i_manage: its owner or admin, or the
// site owner) changes it in place since 8 Dec (docs/design/new-ui.md §6;
// in-place-editing.md §2; the Settings tab and venue-settings.js went): a tap
// on a part opens its pop-up card, each kept on Save and the page read again:
//   the picture            the shared picture screen (the whole picture)
//   the names              Where: address, area, city, the Maps link
//   About                  the few lines about it
//   a day of the week      that day's hours on the hour bar (TDCTime.hourBar);
//                          the week for everybody is the week strip. A morning
//                          opening is drawn at its day's bar's far end.
//   the hours' note, the tables' note     a line of words each
//   an icon in the row     that contact or link (Maps, Call, WhatsApp, Email,
//                          Website, Instagram, Facebook): all seven for the
//                          manager, the unset ones faint
// The tables are a row of the small table outlines: + adds one and a tap on the
// last takes one off, each kept at once (a list). tdc_update_venue takes the
// whole form, so each card sends every detail as it stands with its own
// changed; a day's hours go with the rest of the week (tdc_set_venue_hours).
// For everybody the banner's empty space opens Details: every fact in words.
// Leagues, tournaments and the clubs in the list are small banners.
// "Who runs it" is read only: nothing sets a venue's staff from the site.
// Payments (10 Dec; Payments Stage 1, docs/systems/payments.md): the venue's
// payment accounts as rows after Tables, only for whoever may manage them (the
// site owner, for now; tdc_payment_accounts answers may_manage, read only signed
// in); a tap opens the Payments card (parts/payments.js).
//
// A league opens its season page and a tournament its poster until it starts,
// then its draw, as on the two lists. Both of those but the poster ask a
// stranger to sign in.
//
// Needs: tdc.js, match-settings.js, ring-status.js, sport-icons.js, and the
// shared parts: parts/common.js, card.js, time.js, payments.js (parts.css).

(() => {
	const AREA = 'Venue';
	const D = TDCMatchDef;

	const el = (id) => document.getElementById(id);
	const els = {
		list: el('list'), search: el('venue-search'), cards: el('venue-list'), none: el('venue-none'),
		nothing: el('nothing'), venue: el('venue'),
		hero: el('v-hero'), names: el('v-names'), tablesBox: el('v-tables-box'), tables: el('v-tables'), tablesNote: el('v-tables-note'), corner: el('v-corner'), pic: el('v-pic'), name: el('v-name'), place: el('v-place'), open: el('v-open'),
		facts: el('v-facts'), aboutBox: el('v-about-box'), about: el('v-about'),
		hoursBox: el('v-hours-box'), hours: el('v-hours'), hoursNote: el('v-hours-note'),
		leagues: el('v-leagues'), leagueCount: el('v-league-count'),
		tournaments: el('v-tournaments'), tournamentCount: el('v-tournament-count'),
		paymentsBox: el('v-payments-box'), payments: el('v-payments'),
		status: el('page-status')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'the venue page is missing expected elements: ' + missing.join(', '));
		return;
	}
	TDCCard.area = AREA;

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	const FORMAT = {
		single_elimination: 'Single elimination',
		double_elimination: 'Double elimination',
		round_robin: 'Round robin',
		groups_knockout: 'Groups then knockout',
		swiss: 'Swiss'
	};
	const STATUS = {
		draft: 'Draft',
		open: 'Open for entries',
		ready: 'Ready to start',
		in_progress: 'Running',
		complete: 'Finished',
		cancelled: 'Cancelled'
	};
	const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	const ROLE = { owner: 'Owner', admin: 'Admin', staff: 'Staff' };

	const day = (iso) => {
		const d = new Date(iso);
		if (isNaN(d)) { TDC.error(AREA, 'unreadable date: ' + iso); return ''; }
		return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
	};
	const plural = (n, one, many) => (n === 1 ? '1 ' + one : (n || 0) + ' ' + (many || one + 's'));

	function pin() {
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

	// A tournament's tile wears a trophy where a league's has its shield (UV, 17 Nov).
	function trophy() {
		const NS = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('aria-hidden', 'true');
		const path = document.createElementNS(NS, 'path');
		path.setAttribute('fill', 'currentColor');
		path.setAttribute('d', 'M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z');
		svg.append(path);
		return svg;
	}

	// A person: picture, name and role, one link to their profile, as the
	// Season tab's Who runs it (league-season.js).
	function avatar(path, name) {
		const box = node('span', 'person-pic');
		const url = TDC.pictureUrl('player-avatars', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			box.append(img);
		} else {
			box.textContent = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		}
		return box;
	}
	function personLink(p) {
		const a = node('a', 'person');
		a.href = '/players/?p=' + encodeURIComponent(p.player_id);
		const names = node('span', 'person-names');
		names.append(node('span', 'person-name', p.display_name), node('span', 'person-sub', ROLE[p.role] || p.role));
		a.append(avatar(p.avatar_path, p.display_name), names);
		return a;
	}

	// ─── Open now ───
	// From the hours, in the venue's own timezone, so somebody abroad reads the
	// club's clock. A closing time earlier than the opening time is the next
	// morning, so yesterday's late hours can still be open. Null with no hours.
	const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
	function clockAt(tz) {
		let parts;
		try {
			parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
				.formatToParts(new Date());
		} catch (err) {
			TDC.error(AREA, 'the venue’s timezone is not one this browser knows: ' + tz, err, els.status);
			return null;
		}
		const get = (type) => (parts.find((p) => p.type === type) || {}).value;
		const dayNo = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
		if (!dayNo) { TDC.error(AREA, 'could not read the day of the week at the venue.', parts, els.status); return null; }
		return { day: dayNo, at: Number(get('hour')) * 60 + Number(get('minute')) };
	}
	function openState(hours, tz) {
		if (!hours.length) return null;
		const now = clockAt(tz);
		if (!now) return null;
		const on = (d) => hours.filter((h) => h.day === d);
		const yesterday = now.day === 1 ? 7 : now.day - 1;
		for (const h of on(now.day)) {
			const o = minutes(h.opens);
			const c = minutes(h.closes);
			if ((c > o && now.at >= o && now.at < c) || (c < o && now.at >= o)) return { open: true, text: 'Open now · until ' + h.closes };
		}
		for (const h of on(yesterday)) {
			if (minutes(h.closes) < minutes(h.opens) && now.at < minutes(h.closes)) return { open: true, text: 'Open now · until ' + h.closes };
		}
		const later = on(now.day).filter((h) => minutes(h.opens) > now.at);
		if (later.length) return { open: false, text: 'Closed · opens at ' + later[0].opens };
		for (let i = 1; i <= 7; i++) {
			const d = ((now.day - 1 + i) % 7) + 1;
			const next = on(d);
			if (next.length) {
				const when = i === 1 ? 'tomorrow' : DAYS[d - 1];
				return { open: false, text: 'Closed · opens ' + when + ' at ' + next[0].opens };
			}
		}
		return null;
	}

	// ─── The banner ───
	function iconLink(icon, label, href) {
		const a = node('a', 'lj-icon');
		a.href = href;
		a.title = label;
		a.setAttribute('aria-label', label);
		if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener'; }
		const face = node('span', 'tdc-ring');
		a.append(face);
		// Shown already drawn: a page load draws nothing in (UV, 16 Nov).
		try {
			face.innerHTML = TDCRing.svg();
			a.tdcRing = new TDCRing.RingStatus(face, {
				icons: [icon],
				labels: { [icon]: label, empty: label, loading: 'Working' },
				initial: icon
			});
		} catch (err) {
			TDC.error(AREA, 'an icon could not be drawn: ' + icon, err, els.status);
		}
		return a;
	}

	// ─── Changed in place (8 Dec) ───
	let venue = null;      // tdc_venue, as last read
	let manages = false;   // i_manage: the owner, an admin, or the site owner
	// Every write is followed by the page's own reading again (load)
	const write = TDCCard.writer(AREA, () => load());
	const cardStatus = () => TDCCard.els.status;
	// tdc_update_venue takes the whole form (a blank clears): every detail as it
	// stands, with the card's own changed
	const DETAILS = [['description', 'p_description'], ['address', 'p_address'], ['area', 'p_area'], ['city', 'p_city'], ['maps_url', 'p_maps_url'],
		['table_note', 'p_table_note'], ['phone', 'p_phone'], ['whatsapp', 'p_whatsapp'], ['email', 'p_email'], ['website_url', 'p_website_url'],
		['instagram_url', 'p_instagram_url'], ['facebook_url', 'p_facebook_url'], ['hours_note', 'p_hours_note']];
	function saveDetails(changed, statusTo) {
		const args = { p_venue_id: venue.id, p_table_count: 'table_count' in changed ? changed.table_count : (venue.table_count == null ? null : venue.table_count) };
		for (const [key, param] of DETAILS) args[param] = (key in changed ? changed[key] : venue[key]) || null;
		return write(statusTo, () => TDCCard.call('tdc_update_venue', args));
	}
	// A card of text fields: [[key, label, { type, max, hint, placeholder, rows }], …], kept on Save
	function fieldsCard(title, fields, extra) {
		const body = node('div', 'mg-entry-set');
		const boxes = fields.map(([key, label, o = {}]) => {
			let box;
			if (o.rows) { box = document.createElement('textarea'); box.rows = o.rows; box.value = venue[key] || ''; }
			else box = TDCParts.input(o.type || 'text', venue[key] || '', { autocomplete: 'off' });
			if (o.max) box.maxLength = o.max;
			if (o.placeholder) box.placeholder = o.placeholder;
			body.append(TDCParts.field(label, box, o.hint));
			return [key, box];
		});
		if (extra) body.append(extra);
		TDCCard.open(title, body, () => {
			const changed = {};
			for (const [key, box] of boxes) {
				if (!box.checkValidity()) { TDC.status(cardStatus(), 'That is not written as it should be: ' + box.validationMessage, 'error'); box.focus(); return false; }
				changed[key] = box.value.trim();
			}
			return saveDetails(changed, cardStatus());
		});
	}
	const whereCard = () => fieldsCard('Where', [
		['address', 'Address', { max: 200, hint: 'The street address without the area or city, e.g. "C5, The Gantry".' }],
		['area', 'Area', { max: 100, hint: 'The part of town, e.g. "Lonehill, Fourways".' }],
		['city', 'City', { max: 100 }],
		['maps_url', 'Maps link', { type: 'url', max: 500, placeholder: 'https://', hint: 'From Google Maps: Share, then Copy link. The pin opens it.' }]
	]);
	const aboutCard = () => fieldsCard('About', [['description', 'About the venue', { rows: 4, max: 500, hint: 'A few lines for the venue\'s page. 500 characters at most.' }]]);
	// The picture, shown in full (the whole picture, not its middle square)
	function pictureCard() {
		const shown = (address) => {
			const box = node('span', 'venue-card-shown');
			if (address) { const img = document.createElement('img'); img.src = address; img.alt = ''; box.append(img); }
			else box.append(pin());
			return box;
		};
		const { body, save } = TDCCard.picture({
			now: TDC.pictureUrl('venue-pictures', venue.picture_path), bucket: 'venue-pictures', owner: venue.id, whole: true, box: shown, write, area: AREA,
			set: (path) => TDCCard.call('tdc_set_venue_picture', { p_venue_id: venue.id, p_path: path })
		});
		TDCCard.open('Picture', body, save);
	}

	// ─── Contact and links: a row of icons ───
	// The database accepts only https for the addresses, so each is safe to draw
	// as a link. A number is a link only when it can be dialled as written; a
	// WhatsApp link needs the country code, so one without is left as words (on
	// the Details card).
	const CONTACTS = [
		{ key: 'maps_url', icon: 'pin', label: 'Open in Maps', name: 'Maps link', type: 'url', max: 500, placeholder: 'https://', hint: 'From Google Maps: Share, then Copy link.', href: (x) => x },
		{ key: 'phone', icon: 'phone', label: 'Call', name: 'Phone', type: 'tel', max: 21, hint: 'Digits and spaces, with a leading + if you like.', href: (x) => 'tel:' + x.replace(/ /g, '') },
		{ key: 'whatsapp', icon: 'chat', label: 'WhatsApp', name: 'WhatsApp', type: 'tel', max: 21, hint: 'With the country code, e.g. +27 82 123 4567, or a chat cannot be opened.', href: (x) => (x.startsWith('+') ? 'https://wa.me/' + x.replace(/[+ ]/g, '') : null) },
		{ key: 'email', icon: 'mail', label: 'Email', name: 'Email', type: 'email', max: 200, href: (x) => 'mailto:' + x },
		{ key: 'website_url', icon: 'globe', label: 'Website', name: 'Website', type: 'url', max: 500, placeholder: 'https://', href: (x) => x },
		{ key: 'instagram_url', icon: 'instagram', label: 'Instagram', name: 'Instagram', type: 'url', max: 500, placeholder: 'https://', href: (x) => x },
		{ key: 'facebook_url', icon: 'facebook', label: 'Facebook', name: 'Facebook', type: 'url', max: 500, placeholder: 'https://', href: (x) => x }
	];
	// An icon as a button, for whoever manages the venue: its card
	function iconButton(c, set) {
		const b = node('button', 'lj-icon venue-icon' + (set ? '' : ' is-unset'));
		b.type = 'button';
		b.dataset.contact = c.key;
		b.dataset.noDots = '';
		b.title = c.name + (set ? '' : ': not set');
		b.setAttribute('aria-label', c.name + (set ? '. Change it' : ', not set. Add it'));
		const face = node('span', 'tdc-ring');
		b.append(face);
		try {
			face.innerHTML = TDCRing.svg();
			b.tdcRing = new TDCRing.RingStatus(face, { icons: [c.icon], labels: { [c.icon]: c.name, empty: c.name, loading: 'Working' }, initial: c.icon });
		} catch (err) {
			TDC.error(AREA, 'an icon could not be drawn: ' + c.icon, err, els.status);
		}
		b.addEventListener('click', () => contactCard(c));
		return b;
	}
	function contactCard(c) {
		const href = venue[c.key] ? c.href(venue[c.key]) : null;
		let open = null;
		if (href) {
			open = node('div', 'mg-card-row venue-card-open');
			const a = node('a', 'btn btn-secondary btn-sm', c.label);
			a.href = href;
			if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener'; }
			open.append(a);
		}
		fieldsCard(c.name, [[c.key, c.name, { type: c.type, max: c.max, placeholder: c.placeholder, hint: c.hint }]], open);
	}
	function renderCorner(v) {
		const icons = [followButton(v)];
		for (const c of CONTACTS) {
			const href = v[c.key] ? c.href(v[c.key]) : null;
			if (manages) icons.push(iconButton(c, !!v[c.key]));
			else if (href) icons.push(iconLink(c.icon, c.label, href));
		}
		els.corner.replaceChildren(...icons);
		els.corner.hidden = false;
	}
	// ─── Follow (UV, 12 Dec), as a player's (player.js) ───
	let iFollow = false, canFollow = true;   // tdc_i_follow_club: private to the person looking
	function followButton(v) {
		const icon = iFollow ? 'tick' : 'follow', label = iFollow ? 'Following ' + v.name + '. Tap to stop' : 'Follow ' + v.name;
		const b = node('button', 'lj-icon venue-follow'), face = node('span', 'tdc-ring');
		b.type = 'button';
		b.title = label;
		b.setAttribute('aria-label', label);
		b.setAttribute('aria-pressed', String(iFollow));
		b.disabled = !canFollow;
		b.append(face);
		try {
			face.innerHTML = TDCRing.svg();
			b.tdcRing = new TDCRing.RingStatus(face, { icons: [icon], labels: { [icon]: label, empty: label, loading: 'Working' }, initial: icon });
		} catch (err) {
			TDC.error(AREA, 'an icon could not be drawn: ' + icon, err, els.status);
		}
		b.addEventListener('click', async () => {
			if (!(await TDC.requireSession(AREA))) return;
			const follow = !iFollow;
			followWriter.write(follow ? 'Following' : 'Stopping', () => supabaseClient.rpc('tdc_set_follow_club', { p_venue_id: venue.id, p_follow: follow }), () => '', { single: 'follow', dots: b });
		});
		return b;
	}
	async function readFollow() {
		const { data, error } = await supabaseClient.rpc('tdc_i_follow_club', { p_venue_id: venue.id });
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		iFollow = data;
		renderCorner(venue);
		return true;
	}
	const followWriter = TDC.writer({ area: AREA, status: els.status, reload: readFollow });

	function fact(label, ...content) {
		const row = node('div', 'jumbo-fact');
		const dd = node('dd');
		dd.append(...content);
		row.append(node('dt', null, label), dd);
		return row;
	}

	// The week in words, a line a day (the Details card; the page draws the strip)
	const weekWords = (v) => DAYS.map((name, i) => {
		const today = (v.hours || []).filter((h) => h.day === i + 1);
		return name.slice(0, 3) + ' ' + (today.length ? today.map((h) => h.opens + ' – ' + h.closes).join(', ') : 'closed');
	});
	// Details, for everybody: every fact in words (the banner's own facts until 8 Dec)
	function detailsCard() {
		const v = venue, lines = (list) => { const box = node('span', 'venue-lines'); box.append(...list.map((t) => node('span', null, t))); return box; };
		const link = (href) => { const a = node('a', null, href.replace(/^https:\/\//, '')); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
		TDCCard.open(v.name, TDCParts.facts([
			['Address', [v.address, [v.area, v.city].filter(Boolean).join(', ')].filter(Boolean).join(', ')],
			['Tables', v.table_count != null || v.table_note ? [v.table_count != null ? String(v.table_count) : '', v.table_note].filter(Boolean).join(' · ') : null],
			['Hours', (v.hours || []).length ? lines(weekWords(v).concat(v.hours_note ? [v.hours_note] : [])) : v.hours_note],
			['Phone', v.phone], ['WhatsApp', v.whatsapp],
			['Email', v.email ? TDC.runName(node('span'), v.email) : null],
			['Website', v.website_url ? link(v.website_url) : null],
			['Instagram', v.instagram_url ? link(v.instagram_url) : null],
			['Facebook', v.facebook_url ? link(v.facebook_url) : null]
		]), null);
	}

	function renderBanner(v) {
		document.title = v.name + ' — The Dive Club';
		els.name.textContent = v.name;
		els.place.textContent = [v.area, v.city].filter(Boolean).join(', ') || (manages ? 'Add where it is' : '');
		els.place.hidden = !els.place.textContent;

		const picture = TDC.pictureUrl('venue-pictures', v.picture_path);
		if (picture) {
			const img = document.createElement('img');
			img.src = picture;
			img.alt = '';
			els.pic.replaceChildren(img);
		} else {
			els.pic.replaceChildren(pin());
		}
		// For whoever manages it the picture and the names are buttons (their cards)
		for (const [part, label] of [[els.pic, 'Change the picture'], [els.names, 'Change where it is']]) {
			part.classList.toggle('venue-tap', manages);
			if (manages) { part.setAttribute('role', 'button'); part.tabIndex = 0; part.setAttribute('aria-label', label); }
			else { part.removeAttribute('role'); part.removeAttribute('tabindex'); part.removeAttribute('aria-label'); }
		}

		// The status strip says whether it is open: green open, grey closed.
		const state = openState(v.hours || [], v.timezone);
		els.open.hidden = !state;
		els.open.textContent = state ? state.text : '';
		els.open.classList.toggle('is-open', !!(state && state.open));
		els.hero.classList.toggle('venue-is-open', !!(state && state.open));
		els.hero.classList.toggle('venue-is-closed', !!(state && !state.open));

		renderCorner(v);

		const facts = [];
		if (v.address) facts.push(fact('Address', v.address));

		// Who runs it: the owner for everybody, the rest for somebody signed in.
		// Not .lj-people: the Season tab's lines key on it and expect its badges row.
		const people = node('div', 'jumbo-fact venue-people');
		const list = node('dd');
		const who = v.people || [];
		if (who.length) list.append(...who.map(personLink));
		else list.textContent = 'Nobody is listed yet.';
		people.append(node('dt', null, 'Who runs it'), list);
		facts.push(people);

		els.facts.replaceChildren(...facts);
	}

	// About: its lines; for whoever manages it a button (its card), shown empty too
	function renderAbout(v) {
		els.aboutBox.hidden = !v.description && !manages;
		els.about.textContent = v.description || 'Add a few lines about the venue.';
		els.about.classList.toggle('is-empty', !v.description);
		els.aboutBox.classList.toggle('venue-tap', manages);
		if (manages) { els.aboutBox.setAttribute('role', 'button'); els.aboutBox.tabIndex = 0; els.aboutBox.setAttribute('aria-label', 'Change the lines about the venue'); }
	}

	// ─── Hours: the week strip, and a day on the hour bar ───
	// Seven thin bars, Monday first (TDCTime.weekStrip), today's name in green.
	// A day with no row is closed. With no hours at all nothing is known, which
	// is not the same as closed all week, so nobody but its manager sees a strip.
	const dayValue = (v, i) => {
		const rows = (v.hours || []).filter((h) => h.day === i + 1);
		return { closed: !rows.length, stretches: rows.map((h) => [h.opens, h.closes]) };
	};
	function hoursCard(i) {
		let value = dayValue(venue, i);
		const bar = TDCTime.hourBar(Object.assign({}, value, { onChange: (now) => { value = now; } }));
		TDCCard.open(DAYS[i], bar.el, () => {
			// The whole week goes: the other days as they stand, this one from the bar
			const week = (venue.hours || []).filter((h) => h.day !== i + 1).map((h) => ({ day: h.day, opens: h.opens, closes: h.closes }))
				.concat(value.closed ? [] : value.stretches.map(([opens, closes]) => ({ day: i + 1, opens, closes })));
			return write(cardStatus(), () => TDCCard.call('tdc_set_venue_hours', { p_venue_id: venue.id, p_hours: week }));
		});
	}
	const noteCard = (key, title, label, hint) => fieldsCard(title, [[key, label, { max: 200, hint }]]);
	// A line of words under a part; for whoever manages it a button, shown empty too
	function renderNote(box, text, empty, on) {
		box.hidden = !text && !manages;
		box.textContent = text || empty;
		box.classList.toggle('is-empty', !text);
		box.classList.toggle('venue-tap', manages);
		box.onclick = manages ? on : null;
		if (manages) { box.setAttribute('role', 'button'); box.tabIndex = 0; }
	}
	function renderHours(v) {
		const hours = v.hours || [];
		els.hoursBox.hidden = !hours.length && !v.hours_note && !manages;
		const show = hours.length || manages;
		if (show) {
			let strip;
			try { strip = TDCTime.weekStrip({ days: DAYS.map((_, i) => dayValue(v, i)), onDay: manages ? hoursCard : null }); }
			catch (err) { TDC.error(AREA, 'the hours could not be drawn.', err, els.status); return; }
			const now = hours.length ? clockAt(v.timezone) : null;
			if (now) strip.el.querySelector('[data-day="' + (now.day - 1) + '"]').classList.add('is-today');
			els.hours.replaceChildren(strip.el);
		}
		els.hours.hidden = !show;
		renderNote(els.hoursNote, v.hours_note, 'Add a note about the hours.', () => noteCard('hours_note', 'Hours note', 'Note about the hours', 'Anything the times cannot say, e.g. "Closed on public holidays".'));
	}

	// ─── Tables: a row of the small table outlines ───
	// One outline a table, numbered (the tournament page's .mg-table-box). For
	// whoever manages the venue a + after the last adds one and a tap on the last
	// takes it off, each kept at once (a list, not a definition).
	const MOST_TABLES = 200;   // as tdc_update_venue allows
	function renderTables(v) {
		const n = v.table_count == null ? 0 : v.table_count;
		els.tablesBox.hidden = v.table_count == null && !v.table_note && !manages;
		const row = node('div', 'mg-tables-row venue-tables-row');
		for (let i = 1; i <= n; i++) {
			const last = manages && i === n;
			const b = node(last ? 'button' : 'span', 'mg-table-box');
			const felt = node('span', 'mg-table-felt');
			felt.innerHTML = TDCSportIcons.svg('cue_sports', { tight: true });
			felt.append(node('span', 'mg-table-no', String(i)));
			b.append(felt);
			if (last) {
				b.type = 'button';
				b.dataset.act = 'less';
				b.setAttribute('aria-label', 'Table ' + i + '. Take it off');
				b.title = 'Take this table off';
				b.addEventListener('click', () => TDC.busy(b, saveDetails({ table_count: n - 1 }, els.status), els.status));
			}
			row.append(b);
		}
		if (manages && n < MOST_TABLES) {
			const add = node('button', 'mg-table-box venue-table-add');
			add.type = 'button';
			add.dataset.act = 'more';
			add.setAttribute('aria-label', 'Add a table');
			add.title = 'Add a table';
			add.innerHTML = '<span class="mg-table-felt venue-table-plus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>';
			add.addEventListener('click', () => TDC.busy(add, saveDetails({ table_count: n + 1 }, els.status), els.status));
			row.append(add);
		}
		row.setAttribute('aria-label', n === 1 ? '1 table' : n + ' tables');
		els.tables.replaceChildren(row);
		els.tables.hidden = !row.children.length;
		renderNote(els.tablesNote, v.table_note, 'Add a line about the tables.', () => noteCard('table_note', 'Tables note', 'About the tables', 'What they are, in words, e.g. "6 x 9ft, 1 snooker".'));
	}

	// ─── Payments: the venue's payment accounts (Payments Stage 1, 10 Dec) ───
	// Only for whoever may manage them (the site owner, for now; the database answers
	// may_manage). A row an account, its state beside it; a tap opens the Payments card
	// (parts/payments.js) at that account, kept on its Save and the page read again.
	let pay = null;   // tdc_payment_accounts, as last read; null signed out
	function renderPayments() {
		const show = !!(pay && pay.may_manage);
		els.paymentsBox.hidden = !show;
		if (!show) { els.payments.replaceChildren(); return; }
		const open = (accountId) => TDCPayments.open({ venueId: venue.id, accounts: pay.accounts, accountId, after: () => load() });
		const rows = pay.accounts.map((a) => TDCParts.openRow(a.name, TDCPayments.said(a), () => open(a.id), 'account'));
		if (!rows.length) rows.push(TDCParts.openRow('Add an account', 'None yet', () => open('new'), 'account'));
		els.payments.replaceChildren(...rows);
	}

	// The taps on the banner: the picture and the names for whoever manages it;
	// its empty space, Details, for everybody
	const pressed = (e) => e.type === 'click' || ((e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), true));
	for (const type of ['click', 'keydown']) {
		els.pic.addEventListener(type, (e) => { if (venue && manages && pressed(e)) { e.stopPropagation(); pictureCard(); } });
		els.names.addEventListener(type, (e) => {
			if (!venue || !manages || e.target.closest('a, button') || !pressed(e)) return;
			e.stopPropagation();
			whereCard();
		});
		els.aboutBox.addEventListener(type, (e) => { if (venue && manages && pressed(e)) aboutCard(); });
	}
	for (const note of [els.hoursNote, els.tablesNote]) note.addEventListener('keydown', (e) => { if (note.onclick && pressed(e)) note.onclick(); });
	els.hero.addEventListener('click', (e) => {
		if (!venue || e.target.closest('a, button, [role="button"], canvas')) return;
		detailsCard();
	});

	// ─── Leagues and tournaments: small banners (8 Dec; the Leagues page's tiles until then) ───
	// The picture, the name, grey lines under it, the state the colour of its
	// outline as on every page (TDCParts.eventState: running green, finished
	// grey, every other status yellow).

	function leagueTile(l) {
		const game = [D.DISCIPLINE[l.discipline] || l.discipline];
		if (l.team_size === 1) game.push('Singles');
		else if (l.team_size) game.push('Teams of ' + l.team_size);
		return TDCParts.smallBanner({
			href: '/competition/?c=' + encodeURIComponent(l.league_season_id),   // the league's page (7 Dec)
			pic: TDC.leaguePic(l.picture_path), name: l.league_name,
			lines: [l.season_name && l.season_name !== l.league_name ? l.season_name : '', game.filter(Boolean).join(' · '),
				[l.starts_on ? 'From ' + day(l.starts_on) : '', plural(l.players, 'player')].filter(Boolean).join(' · ')],
			state: TDCParts.eventState(l.status), said: D.LEAGUE_STATUS[l.status] || l.status
		});
	}

	function tournamentTile(t) {
		const entrants = t.max_entrants != null ? t.entrants + ' of ' + t.max_entrants + ' entered' : plural(t.entrants, 'entrant');
		return TDCParts.smallBanner({
			href: '/competition/?c=' + encodeURIComponent(t.id),   // the tournament page (UV, 5 Dec)
			pic: trophy(), name: t.name,
			lines: [FORMAT[t.format] || t.format, [t.starts_at ? day(t.starts_at) : '', entrants].filter(Boolean).join(' · ')],
			state: TDCParts.eventState(t.status), said: STATUS[t.status] || t.status
		});
	}

	function renderList(box, count, items, make, none) {
		box.classList.toggle('is-empty', !items.length);
		box.replaceChildren(...(items.length ? items.map(make) : [node('p', 'muted', none)]));
		count.hidden = !items.length;
		count.textContent = String(items.length);
	}

	// ─── Reading ───
	// After every save the page reads everything again (CLAUDE.md §5.6) and
	// draws itself from what came back.
	const venueId = new URLSearchParams(location.search).get('v');

	// ─── Every venue: the Affiliate Clubs list (UV, 17 Nov) ───
	// /venues/ with no venue named. A small banner each since 8 Dec (the Leagues
	// page's wide cards until then): outlined green open, grey closed; the
	// picture whole; name, area and city, address, Open now; then how many
	// leagues and tournaments are listed there, the tables and the phone. The
	// search filters in the browser.
	function venuePic(path) {
		const box = node('span', 'venue-card-pic');
		const url = TDC.pictureUrl('venue-pictures', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			box.append(img);
		} else {
			box.append(pin());
		}
		return box;
	}

	function venueCard(v) {
		const state = openState(v.hours || [], v.timezone);
		const details = [];
		if (v.league_count) details.push(plural(v.league_count, 'league'));
		if (v.tournament_count) details.push(plural(v.tournament_count, 'tournament'));
		if (v.table_count != null) details.push(plural(v.table_count, 'table'));
		if (v.phone) details.push(v.phone);
		const open = state ? node('span', 'venue-open' + (state.open ? ' is-open' : ''), state.text) : null;
		return TDCParts.smallBanner({
			href: '/venues/?v=' + encodeURIComponent(v.id), pic: venuePic(v.picture_path), name: v.name, cls: 'venue-card',
			lines: [[v.area, v.city].filter(Boolean).join(', '), v.address, open, details.join(' · '), v.table_note],
			state: state ? (state.open ? 'in' : 'off') : null, said: state ? (state.open ? 'Open' : 'Closed') : null
		});
	}

	let venues = [];
	function renderVenues() {
		const term = els.search.value.trim().toLowerCase();
		const shown = venues.filter((v) => !term || [v.name, v.area, v.city].some((s) => s && s.toLowerCase().includes(term)));
		els.cards.replaceChildren(...shown.map(venueCard));
		els.none.hidden = shown.length > 0;
		els.none.textContent = venues.length ? 'No club matches that.' : 'No clubs are on the platform yet.';
	}
	els.search.addEventListener('input', renderVenues);

	async function loadList() {
		document.title = 'Affiliate Clubs — The Dive Club';
		const { data, error } = await supabaseClient.rpc('tdc_venues');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
		venues = data || [];
		renderVenues();
		els.list.hidden = false;
	}

	async function load() {
		if (!venueId) { await loadList(); return; }

		// The payment accounts are asked for only signed in (the database answers whether they are yours)
		const session = await TDC.getSession(AREA);
		const [venueRead, comps, payRead, followRead] = await Promise.all([
			supabaseClient.rpc('tdc_venue', { p_venue_id: venueId }),
			supabaseClient.rpc('tdc_venue_competitions', { p_venue_id: venueId }),
			session ? TDCPayments.read(venueId).then((data) => ({ data }), (error) => ({ error })) : Promise.resolve({ data: null }),
			session ? supabaseClient.rpc('tdc_i_follow_club', { p_venue_id: venueId }) : Promise.resolve({ data: false })
		]);
		if (venueRead.error) { TDC.showSupabaseError(AREA, venueRead.error, els.status); return; }
		if (comps.error) { TDC.showSupabaseError(AREA, comps.error, els.status); return; }
		if (!venueRead.data) { els.nothing.hidden = false; return; }
		// A failed read of the accounts leaves their box off and says so; the rest of the page stands
		if (payRead.error) TDC.showSupabaseError('Payments', payRead.error, els.status);
		pay = payRead.error ? null : payRead.data;
		// Nor does Follow: shut off while it cannot say whether you do
		if (followRead.error) TDC.showSupabaseError(AREA, followRead.error, els.status);
		canFollow = !followRead.error;
		iFollow = followRead.data === true;

		const v = venueRead.data;
		const first = !shownOnce;
		venueNow(v);
		renderBanner(v);
		renderAbout(v);
		renderHours(v);
		renderTables(v);
		renderPayments();
		renderList(els.leagues, els.leagueCount, comps.data.leagues, leagueTile, 'No leagues listed here yet.');
		renderList(els.tournaments, els.tournamentCount, comps.data.tournaments, tournamentTile, 'No tournaments listed here yet.');
		els.venue.hidden = false;
		shownOnce = true;
		// What can be tapped, shown once to whoever manages it (in-place-editing.md §2)
		if (first && manages) TDCParts.cueTaps([els.pic, els.names, els.aboutBox, els.hours, els.tables].concat(els.paymentsBox.hidden ? [] : [els.payments]), 'venue');
	}
	let shownOnce = false;
	function venueNow(v) { venue = v; manages = v.i_manage === true; }

	TDCLoader.hold(load(), 'Venue');
})();
