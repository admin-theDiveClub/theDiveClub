// Create Event's sandbox (/sandbox/manage/create/, UV 3 Dec): a look only, wired
// to nothing. A copy of the Manage page's script (sandbox-manage.js) with the
// pool table only (UV, 3 Dec: "Copy over the pool table only"): its icon, no
// name under it (the button carries it for screen readers), moving
// (TDCSportIcons.play; still under less motion), lying on its side. Tapped, it
// stretches into a banner the width of the page and moves to the top as the
// banner's details fade in, its moving dots playing on; tapped again it goes
// back the same way. Under less motion it changes at once. Its markings, spots
// and pocket holes stay sharp and at full strength in the banner (UV, 3 Dec:
// "Remove the blur from the table markings and set markings to 100% opacity"),
// so the Manage page's blur (BLUR, FADED, addBlur, marks) is not copied. The
// other sports' layouts (layPadel, and fitDetails for racing) came with the copy
// and are not used.
//
// The banner's details are the same for every sport (UV, 3 Dec): the event's
// picture, its name, the series, the venue, the directors and the event's QR,
// each a placeholder for now (an icon for a picture). They sit inside the
// cushions, the court's walls or the track, and the banner is as tall as they
// need, everything left-aligned and the QR at the right: on a narrow banner
// (portrait, a phone held upright) the picture beside the name, the rest under
// it; on a wide one (landscape) the picture filling its own column, the name,
// series, venue and directors in one column beside it. The page's own styles,
// the icons' size (their length) included, are at the end of sandbox.css.
//
// Creating and editing a tournament (UV, 4 Dec): on one page, the director
// editing it as everyone else sees it, each part in a pop-up card (below, "The
// pop-up cards"). The banner opens expanded and stays so (UV, 4 Dec: "start with
// the banner in expanded view. Don't worry about the collapsed view for now"), so
// a tap on a part of it opens that part's card; folding it back (toIcon) is left
// in, unused. What it shows is a dummy tournament kept in this browser (below,
// "The dummy tournament"). Every part has its card (UV, 4 Dec: "Add in the
// pop-ups and controls for all the elements in the banner"): the picture, the
// name, the series, the venues, Who runs it, and the QR shown large.
(() => {
	'use strict';
	const AREA = 'Create';
	const statusEl = document.getElementById('mg-status');
	const list = document.getElementById('mg-sports');
	const TIME = 800;   // the stretch and the move together, in ms
	const GAP = 12;     // px between the details and the cushions, walls or track
	const WIDE = 480;   // px: details this wide or wider sit in a row (landscape)
	// UV's test (3 Dec): hard shadows, cast by what stands up in each icon (a
	// table's cushions and balls, a court's glass, cage, players and ball, the
	// racing dots) away from the page's light (sport-icons.js, "Shadows").
	// false takes them off.
	const SHADOWS = true;
	// The event's QR goes to the site's home for now, a placeholder link (its
	// follow page once there is a real tournament)
	const QR_LINK = location.origin + '/';

	// A placeholder picture (UV, 3 Dec: "use an icon as placeholder"): one of the
	// site's icons (ring-status.js), drawn still, with no ring round it (UV, 3 Dec).
	const ring = (icon) => '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
		TDCRing.ICONS[icon].strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
	// The event's placeholder picture: the site's trophy (UV, 3 Dec: "use a trophy
	// instead of the generic image icon", "use the trophy from the site"), the empty
	// shield a tournament with no picture shows (TDC.tournamentPic), put into each
	// .mg-pic once the icons are drawn
	const details = () =>
		'<span class="mg-details" aria-hidden="true" hidden>' +
			'<span class="mg-head">' +
				'<span class="mg-id"><span class="mg-pic"></span><span class="mg-event">Event name</span></span>' +
				'<span class="mg-series">Season name</span>' +   // as LABEL, below: drawDetails writes them
				'<span class="mg-when">Date and time</span>' +
				'<span class="mg-venue">Venues</span>' +
				'<span class="mg-directors">' +
					'<span class="mg-person">' + ring('user') +
						'<span class="mg-person-text"><span class="mg-person-name">Name</span><span class="mg-person-role">Director</span></span></span>' +
				'</span>' +
			'</span>' +
			'<span class="mg-qr"></span>' +
		'</span>';
	// data-no-dots: a tap here waits on nothing, so no dots dimming the icon
	// (tdc-controls.js gives every other button them; UV, 3 Dec: "remove the fade")
	const icons = () => ['cue_sports'].map((key) =>
		'<button type="button" class="mg-sport" aria-pressed="false" aria-label="' + TDCSportIcons.label(key) + '" data-no-dots><span class="mg-frame">' +
		TDCSportIcons.svg(key) + details() + '</span></button>').join('');

	/* ---------- The dummy tournament (UV, 4 Dec) ----------
	   "For now, make a dummy tournament so we can actually fill it in on the fly":
	   what the banner shows, kept in this browser (localStorage) so a reload keeps
	   it; nothing goes to the database. picture: the prepared picture as a data:
	   URL, or null for the trophy; name: its name, '' until given; season: the
	   season's name, '' until given; recurring: Settings' Recurring; date: the day
	   it is played, YYYY-MM-DD in this browser's time, '' until given; time: when
	   it starts that day, HH:MM, '' when not given; discipline: the discipline
	   chosen, a TDCMatchDef.DISCIPLINE key, the site's default (DEFAULT_RULES,
	   8-ball) until another is; win_type: how a match is won, a
	   TDCMatchDef.WIN_CONDITION key; race_to: the race's number; frames: best of's
	   and fixed frames' number, the two always the race's length (linkWin), from
	   the site's default (DEFAULT_RULES: race to 5, so 9); format: the format, a FORMAT key, single
	   elimination until another is; venues: [{ id, name }] in the order added; officials:
	   [{ player_id, display_name, avatar_path, full_name, role, role_name, rank }],
	   Who runs it. The people and venues are real ones, found by the site's own
	   searches; only the tournament is pretend. */
	const STORE = 'tdc.sandbox.create';
	const DR = TDCMatchDef.DEFAULT_RULES;   // a race (race to 5)
	const event = { picture: null, name: '', season: '', recurring: false, date: '', time: '', discipline: DR.discipline,
		win_type: DR.win_condition_type, race_to: DR.win_condition_target, frames: 2 * DR.win_condition_target - 1,
		format: 'single_elimination', venues: [], officials: [] };
	try { Object.assign(event, JSON.parse(localStorage.getItem(STORE) || '{}')); }
	catch (e) { TDC.error(AREA, 'the dummy tournament kept in this browser could not be read, so it starts empty.', e, statusEl); }
	function keep(statusTo) {
		try { localStorage.setItem(STORE, JSON.stringify(event)); return true; }
		catch (e) { TDC.error(AREA, 'the dummy tournament could not be kept in this browser.', e, statusTo); return false; }
	}
	// The event's picture in its shield: the trophy when it has none, as a
	// tournament's (TDC.tournamentPic)
	function picBox(picture, alt) {
		if (!picture) return TDC.tournamentPic(null);
		const img = document.createElement('img');
		img.src = picture;
		img.alt = alt || '';
		return TDC.shaped('shield', img);
	}
	const drawPic = () => list.querySelectorAll('.mg-pic').forEach((box) => box.replaceChildren(picBox(event.picture)));
	// The banner's words from the tournament, each part's placeholder while it has
	// none (UV, 3 Dec), then the banner laid out again for their new size.
	// Officials as Who runs it ranks them, the director first.
	const byRank = (rows) => rows.slice().sort((a, b) => (b.rank || 0) - (a.rank || 0));
	// A role's name as this page shows it: the database's, but Director for its
	// "Tournament director" (UV, 4 Dec: "Just keep "Director" instead of
	// tournament director"); tbl_competition_role_types itself is unchanged.
	const ROLE_NAME = { director: 'Director' };
	const roleName = (o) => ROLE_NAME[o.role] || o.role_name;
	// What each role may do, for the Co-ordinators card (whoCard): a row a power,
	// a column a role; 2 always, 1 when Scores entered by lets them, 0 never.
	const ROLE_POWERS = [
		['Settings, entrants, draw and tables', 2, 0, 0],
		['Co-ordinators', 2, 0, 0],
		['Publish or set a result', 2, 0, 0],
		['Enter and correct scores', 2, 1, 1]
	];
	const DOT = ['<span class="visually-hidden">No</span>',
		'<span class="mg-dot is-some" role="img" aria-label="When Scores entered by lets them"></span>',
		'<span class="mg-dot" role="img" aria-label="Yes"></span>'];
	const ROLE_TABLE = '<table class="mg-roles"><thead><tr><td></td><th scope="col">Director</th><th scope="col">Referee</th><th scope="col">Scorer</th></tr></thead><tbody>' +
		ROLE_POWERS.map(([what, ...can]) => '<tr><th scope="row">' + what + '</th>' + can.map((c) => '<td>' + DOT[c] + '</td>').join('') + '</tr>').join('') +
		'</tbody></table><p class="hint mg-roles-key"><span class="mg-dot is-some" aria-hidden="true"></span> when Scores entered by lets them. Nobody changes a frame someone senior entered.</p>';
	function face(path, name) {
		const box = document.createElement('span');
		box.className = 'mg-face';
		const url = TDC.pictureUrl('player-avatars', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			box.append(img);
		} else {
			box.textContent = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		}
		return box;
	}
	function bannerPerson(o) {
		const p = document.createElement('span');
		p.className = 'mg-person';
		const text = document.createElement('span');
		text.className = 'mg-person-text';
		const name = document.createElement('span');
		name.className = 'mg-person-name';
		name.textContent = o.display_name;
		const role = document.createElement('span');
		role.className = 'mg-person-role';
		role.textContent = roleName(o);
		text.append(name, role);
		p.append(face(o.avatar_path, o.display_name), text);
		return p;
	}
	// The banner's labels, shown while a part is empty, and the titles of the parts'
	// cards (UV, 4 Dec: "The text we put on the labels on the sandbox page should
	// also be the pop-up card headings"; then: "Series" -> Season Name, "Venue" ->
	// Venues, "Directors"(pop-up) -> "Co-ordinators"). The picture and the QR have
	// no label, so their cards keep their own titles; the officials' card is
	// Co-ordinators, the banner's placeholder person still Name over Director.
	const LABEL = { event: 'Event name', series: 'Season name', when: 'Date and time', venue: 'Venues', person: 'Name', role: 'Director', officials: 'Co-ordinators', win: 'Win condition' };   // win: the win condition's card, titled as its section (Claude's)
	const PLACEHOLDER_PERSON = '<span class="mg-person">' + ring('user') +
		'<span class="mg-person-text"><span class="mg-person-name">' + LABEL.person + '</span><span class="mg-person-role">' + LABEL.role + '</span></span></span>';
	let relayBanner = () => {};   // set once the banner is drawn
	// Before the date and time a clock, drawn as the site's venue pin is
	// (tdc.js, venuePin: a 24 box, an icon's line); before the venues the site's
	// mark before a venue's name (TDC.venueMark, its pin), each in its line's
	// colour: the pin green, the clock grey (UV, 4 Dec: "add a location icon
	// before the venue name (in green) like we have on the venue pages. Add a
	// clock icon before date and time"; then "icon for date and time should be
	// in grey, like the text"). Each held in one piece with the words after it
	// (marked): the first word of the venues, the day of the date (a word joiner
	// did not hold in WebKit).
	const CLOCK = ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'];
	function clockMark() {
		const box = document.createElement('span');
		box.className = 'mg-mark';
		box.setAttribute('aria-hidden', 'true');
		box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="stroke-width: var(--icon-line)">' +
			CLOCK.map((d) => '<path d="' + d + '" vector-effect="non-scaling-stroke"/>').join('') + '</svg>';
		return box;
	}
	const whole = (...parts) => { const el = document.createElement('span'); el.className = 'mg-whole'; el.append(...parts); return el; };
	// mark, then lead in one piece with it, then the rest; given a line of words
	// alone, its first word is the lead
	function marked(mark, lead, rest) {
		if (rest == null) {
			const at = lead.indexOf(' ');
			if (at > 0) { rest = [lead.slice(at)]; lead = lead.slice(0, at); }
		}
		return [whole(mark, lead)].concat(rest || []);
	}
	// A day as the date field holds it (YYYY-MM-DD, this browser's time), and back
	const pad2 = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
	const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
	// The banner's date and time: the day of the month and the month short, no
	// weekday and no year (UV, 4 Dec: "remove the day ("Sat") and year from
	// date"), and the time on the 24-hour clock, as the poster does
	// (tournament-poster.js): "12 Dec · 19:00". The day (with the
	// clock and the dot after it) and the time each in one piece (.mg-whole), so a
	// narrow banner moves the time to the next line rather than breaking the day
	// (Claude's, for a phone: the QR beside it left only a word's width)
	function whenLine() {
		const d = event.date ? dateOf(event.date) : null;
		if (!d || isNaN(d)) return marked(clockMark(), LABEL.when);
		const day = d.toLocaleDateString([], { day: 'numeric', month: 'short' });
		return event.time ? marked(clockMark(), day + ' ·', [' ', whole(event.time)]) : marked(clockMark(), day, []);
	}
	function drawDetails() {
		list.querySelectorAll('.mg-details').forEach((det) => {
			const q = (c) => det.querySelector(c);
			q('.mg-event').textContent = event.name || LABEL.event;
			q('.mg-series').textContent = event.season || (event.recurring ? 'Recurring' : LABEL.series);
			q('.mg-when').replaceChildren(...whenLine());
			q('.mg-venue').replaceChildren(...marked(TDC.venueMark(null), event.venues.length ? event.venues.map((v) => v.name).join(', ') : LABEL.venue));
			const dirs = q('.mg-directors');
			if (event.officials.length) dirs.replaceChildren(...byRank(event.officials).map(bannerPerson));
			else dirs.innerHTML = PLACEHOLDER_PERSON;
		});
		relayBanner();
	}
	// A card's change onto the tournament, kept and shown; false (the card stays
	// up) if it could not be kept
	function commit(changes, statusTo) {
		const was = Object.assign({}, event);
		Object.assign(event, changes);
		if (!keep(statusTo)) { Object.assign(event, was); return false; }
		drawPic();
		drawDetails();
		return true;
	}

	/* ---------- The pop-up cards (UV, 4 Dec) ----------
	   "We will manage this through pop-up cards like we implemented for the
	   shop": a tap on a part of the banner raises the shop's card from the foot
	   (.cc, credits-card.css; TDC.cardOpen, cardClose), with the part's name,
	   close (✕: nothing kept), the part's controls, and Save (UV: "A save button
	   must be on each pop-up card. It should take effect as the button is
	   pressed"): the change goes onto the tournament and the banner, and the card
	   sinks away. One card, its title, controls and save changed for each part.
	   A card that only shows something (the QR) has no Save, as there is nothing
	   to keep. */
	let cardDlg = null, cardEls = null, cardSave = null;
	function buildCard() {
		cardDlg = document.createElement('dialog');
		cardDlg.className = 'cc mg-card';
		cardDlg.setAttribute('aria-labelledby', 'mg-card-title');
		cardDlg.dataset.pull = 'off';
		cardDlg.innerHTML = '<div class="cc-head"><h2 id="mg-card-title" tabindex="-1" autofocus></h2>' +
			'<button type="button" class="cc-icon" aria-label="Close">✕</button></div>' +
			'<div class="mg-card-body"></div><div class="status" role="status"></div>' +
			'<button type="button" class="btn btn-primary mg-card-save">Save</button>';
		document.body.appendChild(cardDlg);
		const q = (c) => cardDlg.querySelector(c);
		cardEls = { title: q('h2'), body: q('.mg-card-body'), status: q('.status'), save: q('.mg-card-save') };
		q('.cc-icon').addEventListener('click', () => TDC.cardClose(cardDlg));
		cardDlg.addEventListener('click', (e) => { if (e.target === cardDlg) TDC.cardClose(cardDlg); });
		cardEls.save.addEventListener('click', () => {
			try { if (cardSave() !== false) TDC.cardClose(cardDlg); }
			catch (e) { TDC.error(AREA, 'the change could not be saved.', e, cardEls.status); }
		});
	}
	const ensureCard = () => { if (!cardDlg) buildCard(); };
	// title: the part's name; body: its controls; save(): puts the change on the
	// tournament and the banner, false if it could not (the card stays); null
	// for a card with nothing to save
	function openCard(title, body, save) {
		ensureCard();
		cardEls.title.textContent = title;
		cardEls.body.replaceChildren(body);
		TDC.status(cardEls.status, '', '');
		cardSave = save;
		cardEls.save.hidden = !save;
		TDC.cardOpen(cardDlg);
	}
	// The picture (UV, 4 Dec: "click on event image to slide a pop-up card up with
	// all controls for picture"; "Let's just get the controls that we have in the
	// site currently applied to this new system"): Settings' (tournament-settings.js,
	// _includes/tournament/settings.html): the picture as it shows, Choose a
	// picture (Change the picture once there is one) and Remove, the picture
	// prepared the same way (square, 512px, re-encoded, its location data gone).
	// Remove asks nothing, as nothing changes until Save.
	function pictureCard() {
		let picked = event.picture;
		const body = document.createElement('div');
		body.innerHTML = '<div class="mg-card-preview"></div><div class="mg-card-row">' +
			'<button type="button" class="btn btn-secondary btn-sm"></button>' +
			'<button type="button" class="btn btn-danger btn-sm">Remove</button></div>' +
			'<input type="file" accept="image/*" hidden>';
		const preview = body.querySelector('.mg-card-preview'), [choose, remove] = body.querySelectorAll('button');
		const file = body.querySelector('input');
		const show = () => {
			preview.replaceChildren(picBox(picked, 'The tournament’s picture'));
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
				const blob = await TDC.preparePicture(f, 512, AREA, cardEls.status);
				if (!blob) return;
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
		remove.addEventListener('click', () => { picked = null; show(); });
		show();
		openCard('Picture', body, () => {
			const was = event.picture;
			event.picture = picked;
			if (!keep(cardEls.status)) { event.picture = was; return false; }
			drawPic();
		});
	}
	const div = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
	// Save pressed while the card's list is still being read, or could not be
	function notReady(what) {
		TDC.status(cardEls.status, 'TDC (Error): ' + what + ' have not been read, so there is nothing to save yet.', 'error');
		return false;
	}
	// The name (UV, 4 Dec: "a card with just a text input and control buttons"):
	// Settings' Name, up to 120 characters, and its rule, two at least. Enter saves.
	function nameCard() {
		const body = div('<input type="text" id="mg-name" maxlength="120" autocomplete="off" aria-label="The tournament’s name">');
		const input = body.querySelector('input');
		input.value = event.name;
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		openCard(LABEL.event, body, () => {
			const name = input.value.trim();
			if (name.length < 2) {
				TDC.status(cardEls.status, 'Give the tournament a name first.', '');
				input.focus();
				return false;
			}
			return commit({ name }, cardEls.status);
		});
		input.focus();
	}
	// The season: its name, typed as the event's is, then the site's one control
	// for a series, Settings' Recurring, with its words (UV, 4 Dec: "Season name
	// should have a text input for name and then the recurring toggle"). The name
	// may stay empty. The banner shows the name, or Recurring when it is on and
	// there is none.
	function seriesCard() {
		const body = div('<div class="field"><input type="text" id="mg-season" maxlength="120" autocomplete="off" aria-label="The season’s name"></div>' +
			'<div class="field"><label for="mg-recurring">Recurring</label><input type="checkbox" id="mg-recurring">' +
			'<div class="hint">A tournament played again and again, such as every Friday. Manage › Next tournament makes the next one with every setting carried over and nobody entered, and History shows the earlier ones.</div></div>');
		const input = body.querySelector('#mg-season');
		const box = body.querySelector('#mg-recurring');
		input.value = event.season || '';
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		box.checked = !!event.recurring;
		openCard(LABEL.series, body, () => commit({ season: input.value.trim(), recurring: box.checked }, cardEls.status));
		input.focus();
	}
	// The date and time (UV, 4 Dec: "Add a text element to the banner for date and
	// time. Clicking should bring up a card with a calender, date selector and
	// time input"): a month of the site's calendar (league.css, .cal: a week from
	// Monday, today underlined), the card's round buttons either side of its name
	// for the month before and after, the day tapped chosen (lit as the fixtures
	// planner's chosen night); under it the day in the browser's own date field
	// (the site keeps dates native, tdc-controls.js) and the time, side by side.
	// The calendar and the date field follow each other. Any day may be chosen,
	// a past one too (an event entered afterwards). The time may stay empty; a
	// time with no day is not kept. Save keeps them.
	const ARROW = { '-1': 'M15 5l-7 7 7 7', '1': 'M9 5l7 7-7 7' };   // credits-card.js's back, and its mirror
	const arrow = (step, label) => '<button type="button" class="cc-icon" data-step="' + step + '" aria-label="' + label + '" data-no-dots>' +
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ARROW[step] + '"/></svg></button>';
	function whenCard() {
		const body = div('<div class="mg-cal">' +
			'<div class="mg-cal-head">' + arrow(-1, 'The month before') + '<div class="cal-month-name" aria-live="polite"></div>' + arrow(1, 'The month after') + '</div>' +
			'<table class="cal"><thead><tr>' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => '<th scope="col">' + d + '</th>').join('') + '</tr></thead><tbody></tbody></table></div>' +
			'<div class="mg-when-row">' +
				'<div class="field"><label for="mg-date">Date</label><input type="date" id="mg-date"></div>' +
				'<div class="field"><label for="mg-time">Time</label><input type="time" id="mg-time"></div>' +
			'</div>');
		const monthName = body.querySelector('.cal-month-name'), days = body.querySelector('tbody');
		const date = body.querySelector('#mg-date'), time = body.querySelector('#mg-time');
		let day = event.date || '';
		const firstOf = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
		let shown = firstOf(day ? dateOf(day) : new Date());
		date.value = day;
		time.value = event.time || '';
		function drawMonth() {
			const y = shown.getFullYear(), m = shown.getMonth(), today = keyOf(new Date());
			monthName.textContent = shown.toLocaleDateString([], { month: 'long', year: 'numeric' });
			const rows = [];
			let tr = document.createElement('tr');
			for (let i = (shown.getDay() + 6) % 7; i > 0; i--) tr.append(document.createElement('td'));
			for (let d = 1, last = new Date(y, m + 1, 0).getDate(); d <= last; d++) {
				if (tr.cells.length === 7) { rows.push(tr); tr = document.createElement('tr'); }
				const at = new Date(y, m, d), key = keyOf(at), td = document.createElement('td');
				const b = document.createElement('button');
				b.type = 'button';
				b.className = 'cal-day' + (key === day ? ' on' : '');
				b.textContent = String(d);
				b.dataset.day = key;
				b.dataset.noDots = '';   // a tap waits on nothing (tdc-controls.js)
				b.setAttribute('aria-label', at.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
				b.setAttribute('aria-pressed', key === day ? 'true' : 'false');
				if (key === today) td.className = 'cal-today';
				td.append(b);
				tr.append(td);
			}
			while (tr.cells.length < 7) tr.append(document.createElement('td'));
			rows.push(tr);
			days.replaceChildren(...rows);
		}
		body.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
			shown = new Date(shown.getFullYear(), shown.getMonth() + Number(b.dataset.step), 1);
			drawMonth();
		}));
		days.addEventListener('click', (e) => {
			const b = e.target.closest('button.cal-day');
			if (!b) return;
			day = b.dataset.day;
			date.value = day;
			TDC.status(cardEls.status, '', '');
			drawMonth();
		});
		// The date field's day, shown on the calendar (its month brought up); emptied, nothing chosen
		date.addEventListener('input', () => {
			day = date.value || '';
			if (day) shown = firstOf(dateOf(day));
			drawMonth();
		});
		drawMonth();
		openCard(LABEL.when, body, () => {
			const t = time.value || '';
			if (t && !day) {
				TDC.status(cardEls.status, 'Choose the day first.', '');
				return false;
			}
			return commit({ date: day, time: t }, cardEls.status);
		});
	}
	// The venues: Settings' Venues (TDCVenuePicker), the search over the venues
	// you own or run, each a pill; the banner lists them as the poster does. Its
	// label is for screen readers only, as the card's title says it already.
	function venueCard() {
		ensureCard();
		const body = div('<div class="field"><label for="mg-venues-search" class="visually-hidden">' + LABEL.venue + '</label><div id="mg-venues"></div>' +
			'<div class="hint">Where it is played: as many as you like, or none, from the venues you own or run. Listing a venue gives its staff no say in the tournament.</div></div>');
		const root = body.querySelector('#mg-venues');
		const picker = TDCVenuePicker.create(root, AREA, cardEls.status);
		let ready = false;
		openCard(LABEL.venue, body, () => ready ? commit({ venues: picker.chosen() }, cardEls.status) : notReady('the venues'));
		TDC.busy(root, picker.load().then((ok) => {
			if (!ok) return;
			picker.choose(event.venues.map((v) => v.id));
			ready = true;
		}).catch((e) => TDC.error(AREA, 'the venues could not be read.', e, cardEls.status)), cardEls.status);
	}
	// Co-ordinators (UV, 4 Dec: "click on director to bring up card to add
	// directors"): the Manage tab's parts (tournament-manage.js, Who runs it), the
	// role from tbl_competition_role_types and the search for someone with an
	// account (tdc_search_referees: an official needs one to sign in). Laid out as
	// UV asked (4 Dec): everyone on it now, in groups by role (the highest first),
	// a line between the groups, each with a red cross to take them off; then the
	// role and the search in one row, the role with no title of its own, Add
	// under them, the card's width as its buttons are (Claude's, for room), the
	// whole of adding inside a grey line, its title grey (UV, 4 Dec); and
	// no Save, as each Add and each cross is kept as it is pressed ("every add and
	// remove should be saved as its done"). A result in the search chooses the
	// person, shown in the search; Add puts them on in the role chosen. The role
	// starts on director while there is none, then referee, as Manage's does once
	// the director exists.
	function whoCard() {
		ensureCard();
		const body = div('<div class="mg-officials" hidden></div><div class="mg-add-box">' +
			'<div class="field mg-add"><label for="mg-official-search">Add an official</label>' +
			'<div class="mg-add-row"><select id="mg-official-role" aria-label="Role"></select>' +
			'<input type="search" id="mg-official-search" autocomplete="off" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div>' +   // under the search, over the table
			// What each role may do, in place of how to search (UV, 4 Dec: "something
			// about roles and permissions so user understands what each is allowed to
			// do"; then "Instead, show a table with neat dots"), as the database
			// decides it: the director runs the tournament
			// (private.tdc_can_run_tournament, rank 100); a referee (50) and a scorer
			// (30) score as far as Scores entered by lets their rank, appoint nobody
			// and override nothing, and none may change a frame someone senior last
			// touched (private.tdc_frame_rank_guard; docs/systems/tournaments.md, "Who
			// may enter scores"). A dot: always; a ring: when Scores entered by lets
			// them; nothing: never.
			ROLE_TABLE +
			'</div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const list = body.querySelector('.mg-officials'), roleSel = body.querySelector('select');
		const search = body.querySelector('input'), results = body.querySelector('.pick-results');
		const add = body.querySelector('.mg-add-go');
		const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
		let roles = [], ready = false, chosen = null;   // chosen: the person picked from the search
		const pickRole = () => { roleSel.value = event.officials.some((o) => o.role === 'director') ? 'referee' : 'director'; };   // the drop-down follows (tdc-controls.js, onPropSet)
		const canAdd = () => { add.disabled = !(ready && chosen); };
		function drawList() {
			const groups = [];
			for (const o of byRank(event.officials)) {
				let g = groups.find((x) => x.role === o.role);
				if (!g) groups.push(g = { role: o.role, people: [] });
				g.people.push(o);
			}
			list.hidden = !groups.length;
			list.replaceChildren(...groups.map((g) => {
				const group = node('div', 'mg-official-group');
				group.append(...g.people.map((o) => {
					const row = node('div', 'mg-official');
					const who = node('span', 'person');
					const pic = node('span', 'person-pic');
					const url = TDC.pictureUrl('player-avatars', o.avatar_path);
					if (url) { const img = node('img'); img.src = url; img.alt = ''; pic.append(img); }
					else pic.textContent = (o.display_name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
					const names = node('span', 'person-names');
					names.append(node('span', 'person-name', o.display_name), node('span', 'person-sub', roleName(o)));
					who.append(pic, names);
					const remove = node('button', 'mg-remove');
					remove.type = 'button';
					remove.setAttribute('aria-label', 'Take ' + o.display_name + ' off as ' + (roleName(o) || '').toLowerCase());
					remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
					remove.addEventListener('click', () => {
						if (!commit({ officials: event.officials.filter((x) => x !== o) }, cardEls.status)) return;
						TDC.status(cardEls.status, '', '');
						drawList();
						pickRole();
					});
					row.append(who, remove);
					return row;
				}));
				return group;
			}));
		}
		let run = 0, timer = null;
		async function find(term) {
			const mine = ++run;
			if (term.trim().length < 2) { results.replaceChildren(); return; }
			const { data, error } = await supabaseClient.rpc('tdc_search_referees', { p_query: term, p_limit: 20 });
			if (mine !== run) return;   // a later keystroke has overtaken this one
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			if (!data || !data.length) { results.replaceChildren(node('p', 'muted', 'Nobody by that name. An official needs an account.')); return; }
			results.replaceChildren(...data.map((p) => {
				const b = node('button', 'pick-result');
				b.type = 'button';
				b.append(node('span', 'result-name', p.display_name));
				const sub = [];
				if (p.full_name && p.full_name !== p.display_name) sub.push(p.full_name);
				const held = event.officials.filter((o) => o.player_id === p.id).map(roleName);
				if (held.length) sub.push('Already ' + held.join(', ').toLowerCase());
				if (sub.length) b.append(node('span', 'result-sub', sub.join(' · ')));
				b.addEventListener('click', () => {
					chosen = p;
					search.value = p.display_name;
					results.replaceChildren();
					canAdd();
					add.focus();
				});
				return b;
			}));
		}
		search.addEventListener('input', () => {
			chosen = null;   // typing again starts a new search
			canAdd();
			clearTimeout(timer);
			const term = search.value;
			timer = setTimeout(() => TDC.busy(results, find(term).catch((e) => TDC.error(AREA, 'the search failed.', e, cardEls.status)), cardEls.status), 250);
		});
		add.addEventListener('click', () => {
			const r = roles.find((x) => x.key === roleSel.value);
			if (!ready) { notReady('the roles'); return; }
			if (!chosen) { TDC.status(cardEls.status, 'Search for someone and choose them first.', ''); return; }
			if (!r) { TDC.status(cardEls.status, 'TDC (Error): choose a role first.', 'error'); return; }
			if (event.officials.some((o) => o.player_id === chosen.id && o.role === r.key)) {
				TDC.status(cardEls.status, chosen.display_name + ' is already ' + r.name.toLowerCase() + '.', '');
				return;
			}
			const p = chosen;
			const officials = event.officials.concat({ player_id: p.id, display_name: p.display_name, avatar_path: p.avatar_path || null,
				full_name: p.full_name || null, role: r.key, role_name: r.name, rank: r.rank });
			if (!commit({ officials }, cardEls.status)) return;
			TDC.status(cardEls.status, '', '');
			chosen = null;
			search.value = '';
			canAdd();
			drawList();
			pickRole();
			search.focus();
		});
		drawList();
		openCard(LABEL.officials, body, null);
		TDC.busy(body.querySelector('.mg-add-row'), (async () => {
			const { data, error } = await supabaseClient.from('tbl_competition_role_types').select('key, name, rank').order('rank', { ascending: false });
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			roles = (data || []).map((r) => Object.assign({}, r, { name: ROLE_NAME[r.key] || r.name }));
			roleSel.replaceChildren(...roles.map((r) => new Option(r.name, r.key)));
			pickRole();
			ready = true;
			canAdd();
		})().catch((e) => TDC.error(AREA, 'the roles could not be read.', e, cardEls.status)), cardEls.status);
	}
	// The QR (UV, 4 Dec: "QR code should just bring up the QR code so user can
	// show to someone else", "QR should pop-up on a card like the other
	// settings"): the banner's code, as large as the card, and nothing to save
	function qrCard() {
		const body = div('');
		body.className = 'mg-card-qr';
		body.append(TDCCredits.qrSvg(QR_LINK));
		openCard('QR code', body, null);
	}

	/* ---------- The win condition (UV, 4 Dec) ----------
	   "above the discipline section, add a section for win condition. It should
	   look something like: Race to | Best Of | Fixed Frames | Timed | Free Play /
	   5 | 9 | 9 | - | (infinity icon). a grey outline should be around selected
	   format and clicking on any number should open a pop-up card with controls
	   to change numbers and see effect on other formats": the site's win
	   conditions (TDCMatchDef.WIN_CONDITION, their names and order) in a row, each
	   its name over its number, timed a dash and free play the infinity sign; the
	   chosen one has a grey line round it. A tap on a name chooses it, kept at
	   once (as a discipline is); a tap on a dash or the infinity sign too, as
	   there is no number to change. A tap on a number opens the card for it
	   (winCard). The numbers move together, as a match's length: race to n can
	   take 2n - 1 frames, so it is best of 2n - 1 or that many fixed frames, and N
	   frames are won at floor(N / 2) + 1 (docs/systems/matches.md, "matchWinner()
	   and matchOver()"). Within the target's own limits (TDCMatchDef.SETTINGS,
	   win_condition_target, 1 to 50): a race to at most 25, so 49 frames. */
	const WIN_TARGET = TDCMatchDef.SETTINGS.find((s) => s.key === 'win_condition_target');
	const RACE_MAX = Math.floor((WIN_TARGET.max + 1) / 2), FRAMES_MAX = 2 * RACE_MAX - 1;
	const WIN_NUMBERED = { race_to: [WIN_TARGET.min, RACE_MAX], best_of: [WIN_TARGET.min, FRAMES_MAX], fixed_frames: [WIN_TARGET.min, FRAMES_MAX] };
	const winNumbers = (w) => ({ race_to: w.race_to, best_of: w.frames, fixed_frames: w.frames });
	// One number set, the others following it
	const linkWin = (key, n) => (key === 'race_to' ? { race_to: n, frames: 2 * n - 1 } : { race_to: Math.floor(n / 2) + 1, frames: n });
	const INFINITY = '<svg class="mg-win-inf" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
		'<path d="M12 12C10 9.3 8 8 6 8a4 4 0 0 0 0 8c2 0 4-1.3 6-4zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4z"/></svg>';
	// The row: w the numbers ({ race_to, frames }), chosen the win condition with
	// the line round it; on the page (onName, onValue given) each name and value
	// a button, in the card words only
	function winRow(w, chosen, onName, onValue) {
		const live = !!onName, nums = winNumbers(w);
		const row = document.createElement('div');
		row.className = 'mg-win-row';
		row.append(...Object.entries(TDCMatchDef.WIN_CONDITION).map(([key, name]) => {
			const col = document.createElement('div');
			col.className = 'mg-win' + (key === chosen ? ' is-on' : '');
			col.dataset.win = key;
			const nameEl = document.createElement(live ? 'button' : 'span');
			nameEl.className = 'mg-win-name';
			nameEl.textContent = name;
			const valueEl = document.createElement(live ? 'button' : 'span');
			valueEl.className = 'mg-win-value';
			if (key in nums) valueEl.textContent = String(nums[key]);
			else if (key === 'free_play') valueEl.innerHTML = INFINITY + '<span class="visually-hidden">no end</span>';
			else valueEl.innerHTML = '–<span class="visually-hidden">no number</span>';
			if (live) {
				[nameEl, valueEl].forEach((b) => { b.type = 'button'; b.dataset.noDots = ''; });   // a tap waits on nothing (tdc-controls.js)
				nameEl.setAttribute('aria-pressed', key === chosen ? 'true' : 'false');
				nameEl.addEventListener('click', () => onName(key));
				if (key in nums) {
					valueEl.setAttribute('aria-label', 'Change ' + name.toLowerCase() + ' (' + nums[key] + ')');
					valueEl.addEventListener('click', () => onValue(key));
				} else {
					valueEl.setAttribute('aria-label', 'Choose ' + name.toLowerCase());
					valueEl.addEventListener('click', () => onName(key));
				}
			}
			col.append(nameEl, valueEl);
			return col;
		}));
		return row;
	}
	function drawWins() {
		const box = document.getElementById('mg-wins');
		if (!TDCMatchDef.WIN_CONDITION[event.win_type]) event.win_type = DR.win_condition_type;   // one kept from an earlier look of the page
		const choose = (key) => {
			if (key === event.win_type) return;
			const was = event.win_type;
			event.win_type = key;
			if (!keep(statusEl)) event.win_type = was;
			drawWins();
		};
		box.replaceChildren(winRow(event, event.win_type, choose, winCard));
	}
	// The card for one number (UV, 4 Dec: "controls to change numbers and see
	// effect on other formats"): the row again, its numbers following as the
	// number is changed, then that number in the site's stepper (tdc-controls.js:
	// a number field becomes one), within its limits. Save keeps them all; which
	// win condition is chosen is not changed here.
	function winCard(key) {
		const [min, max] = WIN_NUMBERED[key];
		const name = TDCMatchDef.WIN_CONDITION[key];
		let w = { race_to: event.race_to, frames: event.frames };
		const body = div('<div class="mg-win-preview"></div><div class="field"><label for="mg-win-n">' + name + '</label>' +
			'<input type="number" id="mg-win-n" min="' + min + '" max="' + max + '" step="1" inputmode="numeric"></div>');
		const preview = body.querySelector('.mg-win-preview'), input = body.querySelector('input');
		input.value = String(winNumbers(w)[key]);
		const read = () => {
			const n = Number(input.value);
			return Number.isInteger(n) && n >= min && n <= max ? n : null;
		};
		const show = () => preview.replaceChildren(winRow(w, event.win_type));
		input.addEventListener('input', () => {
			const n = read();
			if (n == null) return;
			w = linkWin(key, n);
			TDC.status(cardEls.status, '', '');
			show();
		});
		show();
		openCard(LABEL.win, body, () => {
			if (read() == null) {
				TDC.status(cardEls.status, name + ' is a whole number from ' + min + ' to ' + max + '.', '');
				return false;
			}
			if (!commit(linkWin(key, read()), cardEls.status)) return false;
			drawWins();
		});
	}

	/* ---------- The disciplines (UV, 4 Dec) ----------
	   "below the stage, create a "card" with no outline. On the card, an icon:
	   triangle with 15 dots for balls (half in solid green, half as dot outlines,
	   8-ball as grey dot. Below, a text for name. Then, create cards for each
	   discipline and let all discipline cards sit in a row. 9-ball and 10 ball
	   have different racks to 8-ball and black-ball": a card for each of the
	   site's disciplines (TDCMatchDef.DISCIPLINE: its names and its order), all in
	   one row under the banner, each its rack drawn over its name. A rack is its
	   balls in their frame, apex up, row by row: s a ball in solid green, o a ball
	   drawn as its outline, g the ball the game is won on, grey. 8-ball and
	   blackball share the fifteen-ball triangle, always as UV set it (4 Dec: "for
	   8-ball and black-ball, the rack should always be: A / AB / B8A / ABAB /
	   BAABA", then "B on first ball"), A solid and B an outline, seven of each,
	   the 8 (the black) grey; 9-ball is its
	   diamond, the 9 in the middle; 10-ball its four-row triangle, the 10 in the
	   middle of the third row. The 9 and the 10 grey as the 8 is (Claude's, from
	   UV's 8-ball), every other ball solid (UV, 4 Dec: "For 9 and 10 ball, show
	   all as filled dots excapt the current grey dot"). Nothing happens on a tap
	   yet. */
	const RACK15 = ['o', 'so', 'ogs', 'soso', 'ossos'];
	const RACKS = {
		'8ball': { shape: 'triangle', rows: RACK15 },
		'9ball': { shape: 'diamond', rows: ['s', 'ss', 'sgs', 'ss', 's'] },
		'10ball': { shape: 'triangle', rows: ['s', 'ss', 'sgs', 'ssss'] },
		blackball: { shape: 'triangle', rows: RACK15 },
	};
	// In the rack's own units: a ball's radius, the distance between the centres of
	// balls side by side (a little more than touching, so each reads as a dot), how
	// far the frame stands out from the outer balls' centres, an outline ball's
	// line (its outside the size of a solid ball), and the box every rack is
	// centred in, so each discipline's balls are the same size
	const BALL_R = 1, BALL_D = 2.4, ROW_H = BALL_D * Math.sqrt(3) / 2, FRAME_OUT = 1.35, RING = 0.4, RACK_BOX = 13;
	function rackSvg(rack) {
		const balls = [];
		rack.rows.forEach((row, i) => [...row].forEach((kind, j) => balls.push({ kind, x: (j - (row.length - 1) / 2) * BALL_D, y: i * ROW_H })));
		// The frame: FRAME_OUT out from the outer balls' centres all round, so its
		// corners are rounded, each an arc round its corner ball (UV, 4 Dec: "rounded
		// corners on the rack please"). The corners' centres clockwise from the apex.
		const wide = (Math.max(...rack.rows.map((r) => r.length)) - 1) * BALL_D, last = (rack.rows.length - 1) * ROW_H;
		const pts = rack.shape === 'diamond' ? [[0, 0], [wide / 2, last / 2], [0, last], [-wide / 2, last / 2]] : [[0, 0], [wide / 2, last], [-wide / 2, last]];
		const f = (v) => String(+v.toFixed(3));
		// Each side's outward normal (clockwise on screen, y down: its direction turned a quarter left)
		const out = pts.map((a, i) => {
			const b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
			return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
		});
		const at = (p, nrm) => f(p[0] + nrm[0] * FRAME_OUT) + ' ' + f(p[1] + nrm[1] * FRAME_OUT);
		const d = pts.map((p, i) => (i ? 'L' : 'M') + at(p, out[(i + pts.length - 1) % pts.length]) +
			'A' + FRAME_OUT + ' ' + FRAME_OUT + ' 0 0 1 ' + at(p, out[i])).join('') + 'Z';
		const dy = -last / 2;   // the frame's top is the apex's arc and its foot the last row's, each FRAME_OUT out
		return '<svg class="mg-rack" viewBox="' + [-RACK_BOX / 2, -RACK_BOX / 2, RACK_BOX, RACK_BOX].join(' ') + '" aria-hidden="true" focusable="false">' +
			'<g transform="translate(0 ' + f(dy) + ')"><path class="mg-rack-frame" d="' + d + '"/>' +
			balls.map((b) => '<circle class="mg-ball is-' + b.kind + '" cx="' + f(b.x) + '" cy="' + f(b.y) + '" r="' + (b.kind === 'o' ? BALL_R - RING / 2 : BALL_R) + '"/>').join('') +
			'</g></svg>';
	}
	// Each card a button: tapped, its discipline is the tournament's, kept at once
	// with nothing to save; the chosen one has a green line round it, and one the
	// pointer is over a grey one (UV, 4 Dec: "Add a green outline to the selected
	// discipline (8-ball by default) and use a grey outline for hover"). No dots:
	// a tap waits on nothing.
	function drawDisciplines() {
		const row = document.getElementById('mg-disciplines');
		const mark = () => row.querySelectorAll('.mg-discipline').forEach((b) => {
			const on = b.dataset.discipline === event.discipline;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		row.replaceChildren(...Object.entries(TDCMatchDef.DISCIPLINE).map(([key, name]) => {
			const rack = RACKS[key];
			if (!rack) throw new Error('there is no rack drawn for the discipline "' + key + '".');
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'mg-discipline';
			card.dataset.discipline = key;
			card.dataset.noDots = '';
			card.innerHTML = rackSvg(rack) + '<span class="mg-discipline-name"></span>';
			card.querySelector('.mg-discipline-name').textContent = name;
			card.addEventListener('click', () => {
				if (event.discipline === key) return;
				const was = event.discipline;
				event.discipline = key;
				if (!keep(statusEl)) event.discipline = was;
				mark();
			});
			return card;
		}));
		mark();
	}

	/* ---------- The format (UV, 4 Dec) ----------
	   "below the discipline cards, create a full-width card which will be for the
	   format. top right in the card: a drop down to select format. In the main
	   part of the card, show, in simple grey, a bracket preview view of the format
	   (like the tournament bracket or the league round-robin style tables)": the
	   card the page's width with a grey line round it (as the Co-ordinators
	   card's adding; Claude's), the format at its top right in the site's
	   drop-down, and under it the format drawn small, grey lines only (formatSvg).
	   The formats are a tournament's, named as the new tournament page names them
	   (tournament-new.js, FORMAT; the site keeps no one list of them yet), single
	   elimination first, its club-night default. A choice is kept at once. */
	const FORMAT = {
		single_elimination: 'Single elimination',
		double_elimination: 'Double elimination',
		round_robin: 'Round robin',
		groups_knockout: 'Groups then knockout',
		swiss: 'Swiss'
	};
	// The preview's parts, in its own units: a match is a box, SLOT_W by SLOT_H,
	// with no line across it (UV, 4 Dec: "remove the seperators in each card on
	// format view"); SLOT_GAP between two matches in a round, ROUND_GAP between
	// rounds (where the lines from two matches meet and go on to the next), each
	// line's corners rounded by up to TURN (UV, 4 Dec: "rounded corners on
	// progression lines"). A table is a name column NAME_W wide and a square CELL
	// for each player.
	const SLOT_W = 44, SLOT_H = 16, SLOT_GAP = 8, ROUND_GAP = 18, TURN = 4, NAME_W = 34, CELL = 13;
	const fmtN = (v) => String(+v.toFixed(2));
	const slot = (x, y) => '<rect x="' + fmtN(x) + '" y="' + fmtN(y) + '" width="' + SLOT_W + '" height="' + SLOT_H + '" rx="3"/>';
	const colX = (x0, r) => x0 + r * (SLOT_W + ROUND_GAP);
	// Lines from the matches at the left of a round (their tops at ys, in the
	// column whose right edge is at fromX) into one match at x, top y: across, down
	// or up to the meeting point halfway, then across into it, each bend rounded
	// (by less where the line moves less than two TURNs up or down)
	function feed(fromX, ys, x, y) {
		const mid = x - ROUND_GAP / 2, to = y + SLOT_H / 2;
		return '<path d="' + ys.map((t) => {
			const from = t + SLOT_H / 2, dy = to - from, s = Math.sign(dy), r = Math.min(TURN, Math.abs(dy) / 2, ROUND_GAP / 2);
			if (!s) return 'M' + fmtN(fromX) + ' ' + fmtN(from) + 'H' + fmtN(x);
			return 'M' + fmtN(fromX) + ' ' + fmtN(from) + 'H' + fmtN(mid - r) + 'Q' + fmtN(mid) + ' ' + fmtN(from) + ' ' + fmtN(mid) + ' ' + fmtN(from + s * r) +
				'V' + fmtN(to - s * r) + 'Q' + fmtN(mid) + ' ' + fmtN(to) + ' ' + fmtN(mid + r) + ' ' + fmtN(to) + 'H' + fmtN(x);
		}).join('') + '"/>';
	}
	// A knockout from n first-round matches at x0, y0: each round's match level
	// with the middle of the two it follows, the last the final. Returns its
	// drawing, its right edge and foot, and the final's top.
	function knockout(n, x0, y0) {
		let rounds = [Array.from({ length: n }, (_, i) => y0 + i * (SLOT_H + SLOT_GAP))], d = '';
		while (rounds[rounds.length - 1].length > 1) {
			const ys = rounds[rounds.length - 1], next = [];
			for (let i = 0; i < ys.length; i += 2) next.push((ys[i] + ys[i + 1]) / 2);
			rounds.push(next);
		}
		rounds.forEach((ys, r) => ys.forEach((y, i) => {
			d += slot(colX(x0, r), y);
			if (r) d += feed(colX(x0, r - 1) + SLOT_W, rounds[r - 1].slice(2 * i, 2 * i + 2), colX(x0, r), y);
		}));
		const last = rounds.length - 1;
		return { d, right: colX(x0, last) + SLOT_W, bottom: y0 + n * (SLOT_H + SLOT_GAP) - SLOT_GAP, finalX: colX(x0, last), finalY: rounds[last][0] };
	}
	// A round robin's table for n players at x0, y0, as a league's cross table:
	// a row and a column for each, the names down the left and across the top
	// (a short line for each), the squares where a player would meet themselves
	// filled
	function crossTable(n, x0, y0) {
		const w = NAME_W + n * CELL, h = (n + 1) * CELL;
		let d = '<rect x="' + fmtN(x0) + '" y="' + fmtN(y0) + '" width="' + fmtN(w) + '" height="' + fmtN(h) + '" rx="3"/><path d="';
		for (let i = 1; i <= n; i++) d += 'M' + fmtN(x0) + ' ' + fmtN(y0 + i * CELL) + 'h' + fmtN(w);
		for (let i = 0; i < n; i++) d += 'M' + fmtN(x0 + NAME_W + i * CELL) + ' ' + fmtN(y0) + 'v' + fmtN(h);
		for (let i = 1; i <= n; i++) d += 'M' + fmtN(x0 + 5) + ' ' + fmtN(y0 + (i + 0.5) * CELL) + 'h' + fmtN(NAME_W - 12);   // the names
		for (let i = 0; i < n; i++) d += 'M' + fmtN(x0 + NAME_W + i * CELL + CELL / 2) + ' ' + fmtN(y0 + 4) + 'v' + fmtN(CELL - 8);   // their numbers across the top
		d += '"/>';
		for (let i = 0; i < n; i++) d += '<rect class="is-fill" x="' + fmtN(x0 + NAME_W + i * CELL) + '" y="' + fmtN(y0 + (i + 1) * CELL) + '" width="' + CELL + '" height="' + CELL + '"/>';
		return { d, right: x0 + w, bottom: y0 + h };
	}
	// Each format small: single elimination, eight players to the final; double
	// elimination, the same with the losers' bracket under it (its first round
	// the first round's losers, then the second round's, to its final) and the
	// grand final between the two finals' winners; round robin, five players'
	// table; groups then knockout, two groups of four, then a knockout of the four
	// who come through; Swiss, four rounds of four matches, no lines between them,
	// as each round's pairs are made from the scores
	function formatSvg(key) {
		let d = '', w = 0, h = 0;
		if (key === 'single_elimination') {
			const k = knockout(4, 0, 0);
			d = k.d; w = k.right; h = k.bottom;
		} else if (key === 'double_elimination') {
			const top = knockout(4, 0, 0), ly = top.bottom + 3 * SLOT_GAP, l2 = ly + SLOT_H + SLOT_GAP;
			d = top.d;
			[ly, l2].forEach((y) => { d += slot(colX(0, 0), y) + slot(colX(0, 1), y) + feed(colX(0, 0) + SLOT_W, [y], colX(0, 1), y); });
			const l3 = (ly + l2) / 2;
			d += slot(colX(0, 2), l3) + feed(colX(0, 1) + SLOT_W, [ly, l2], colX(0, 2), l3);
			d += slot(colX(0, 3), l3) + feed(colX(0, 2) + SLOT_W, [l3], colX(0, 3), l3);
			const gf = (top.finalY + l3) / 2;
			d += slot(colX(0, 4), gf) + feed(top.finalX + SLOT_W, [top.finalY], colX(0, 4), gf) + feed(colX(0, 3) + SLOT_W, [l3], colX(0, 4), gf);
			w = colX(0, 4) + SLOT_W; h = l2 + SLOT_H;
		} else if (key === 'round_robin') {
			const t = crossTable(5, 0, 0);
			d = t.d; w = t.right; h = t.bottom;
		} else if (key === 'groups_knockout') {
			const a = crossTable(4, 0, 0), b = crossTable(4, 0, a.bottom + 2 * SLOT_GAP);
			const kh = 2 * SLOT_H + SLOT_GAP, k = knockout(2, a.right + 2 * ROUND_GAP, (b.bottom - kh) / 2);
			d = a.d + b.d + k.d; w = k.right; h = b.bottom;
		} else if (key === 'swiss') {
			for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) d += slot(colX(0, r), i * (SLOT_H + SLOT_GAP));
			w = colX(0, 3) + SLOT_W; h = 4 * (SLOT_H + SLOT_GAP) - SLOT_GAP;
		} else {
			throw new Error('there is no preview drawn for the format "' + key + '".');
		}
		const pad = 2;
		return '<svg class="mg-format-preview" viewBox="' + [-pad, -pad, w + 2 * pad, h + 2 * pad].map(fmtN).join(' ') + '" role="img" aria-label="A preview of ' +
			FORMAT[key].toLowerCase() + '">' + d + '</svg>';
	}
	function drawFormat() {
		const card = document.getElementById('mg-format');
		if (!FORMAT[event.format]) event.format = 'single_elimination';   // one kept from an earlier look of the page
		card.innerHTML = '<div class="mg-format-head"><div class="mg-format-pick"><select id="mg-format-select" aria-label="Format"></select></div></div>' +
			'<div class="mg-format-body"></div>';
		const select = card.querySelector('select'), body = card.querySelector('.mg-format-body');
		select.append(...Object.entries(FORMAT).map(([key, name]) => new Option(name, key, false, key === event.format)));
		const show = () => { body.innerHTML = formatSvg(event.format); };
		select.addEventListener('change', () => {
			if (!FORMAT[select.value] || select.value === event.format) return;
			const was = event.format;
			event.format = select.value;
			if (!keep(statusEl)) { event.format = was; select.value = was; }
			try { show(); }
			catch (e) { TDC.error(AREA, 'the format\'s preview could not be drawn.', e, statusEl); }
		});
		show();
	}

	const lessMotion = () => typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;
	const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
	// fn(eased 0..1) each frame for ms
	function tween(ms, fn) {
		return new Promise((done, fail) => {
			const t0 = performance.now();
			const tick = (now) => {
				try {
					const t = Math.min(1, (now - t0) / ms);
					fn(ease(t));
					if (t < 1) requestAnimationFrame(tick); else done();
				} catch (e) { fail(e); }
			};
			requestAnimationFrame(tick);
		});
	}
	const lerp = (a, b, t) => a + (b - a) * t;
	const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2];

	let open = null, busy = false, iconH = 0;
	const others = (btn) => [...list.children].filter((el) => el !== btn);
	const parts = (btn) => ({ svg: btn.querySelector('.sport-icon'), det: btn.querySelector('.mg-details') });
	// Each icon's box lying down: its length the icon's size, its height the
	// tallest drawing's (every icon the same size), with the stretch that fills
	// it; its lines shown, no details
	const iconOf = new WeakMap();
	// The icons' length: on a phone held upright the card's width (UV, 3 Dec: "let
	// the icons fill the width of the card"), each the same shape, only larger;
	// otherwise the stylesheet's 200px, so a tall window on a computer keeps them
	// the size they are elsewhere (UV, 3 Dec: "similar size on desktop and mobile").
	// A phone: up to 36rem wide, design.css's phone width. Each is stood upright at that size to be measured, then
	// all laid down at the tallest one's height.
	const step = document.getElementById('mg-sport-step');
	// On a desktop (DESK, below) the table is drawn at a phone's scale, an icon
	// as long as a phone's card is wide, since the banner is drawn at its icon's
	// scale and the 200px one left its pockets and balls small (UV, 4 Dec:
	// "Pockets on the table are too small on desktop. Let them be bigger and so
	// balls bigger as well")
	const portrait = matchMedia('(orientation: portrait) and (max-width: 36rem)');
	const DESK_ICON = '22rem';
	const iconSize = () => portrait.matches ? list.clientWidth + 'px' : DESK.matches ? DESK_ICON : '';
	function layIcons(svgs) {
		const size = iconSize();
		if (size) step.style.setProperty('--si-size', size);
		else step.style.removeProperty('--si-size');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		iconH = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
		svgs.forEach(layIcon);
	}
	function layIcon(svg) {
		const box = { turn: 90, width: TDCSportIcons.measure(svg).px, height: iconH, marks: 0, detail: 0 };
		iconOf.set(svg, Object.assign(box, TDCSportIcons.shape(svg, box)));
	}
	// Where the inner space has rounded ends (the racetrack's infield inside its
	// bends), the details reach INTO of the way into them (UV, 3 Dec: the
	// racetrack's spacing on a phone, where the straight alone left the name a
	// letter wide): xw wider, and xh taller so their corners clear the curve
	const INTO = 0.8;
	const reach = (m) => ({ xw: 2 * INTO * m.inset.round, xh: 2 * m.inset.round * (1 - Math.sqrt(1 - INTO * INTO)) });
	// How close the QR comes to the cushions or walls, in px: as close as the words
	// (UV, 3 Dec: "margin around qr should be same as content"; earlier 4px)
	const QR_EDGE = GAP;
	const SHIELD = 0.88;   // a shield's width to its height (design.css, .tdc-shaped-shield)
	// The smallest a padel banner's QR may be, in px: its box grows to hold it, as
	// a QR sized only by the words beside it was too small to scan (36px wide)
	const QR_MIN = 96;
	// The details laid out for width dw. The picture: wide, filling its column, as
	// tall as the name, series, venue and directors (UV, 3 Dec); narrow, one line of
	// the name tall (trimmed to its capitals), so the row is no taller than the
	// name, one line and not both when it wraps, or a taller picture narrows the
	// name, which wraps again. Narrow, the picture and name are a row of their
	// own, centred over the rest (UV, 3 Dec: "center event name above content").
	// The QR (UV, 3 Dec: "should try to fill space available. minimal margin"):
	// held at the details' right, out of their flow, as large as the space allows:
	// up to QR_EDGE from the cushions or walls at the right and, wide, above and
	// below (narrow, below the name and down to the bottom), the same margin as the words, but never so wide that
	// a word beside it must break, and never making the banner taller than the
	// words alone would. Inside rounded ends (the racetrack) it keeps within the
	// details' own box, clear of the curve. Measured three times, since the
	// picture and the QR narrow the lines and the name may then wrap. Offsets, not
	// the screen box, so the details' scale does not count.
	function fitDetails(det, dw, m, x) {
		const wide = det.classList.contains('is-wide'), q$ = (c) => det.querySelector(c);
		const head = q$('.mg-head'), id = q$('.mg-id'), top = q$('.mg-event'), series = q$('.mg-series'), last = q$('.mg-directors');
		// The gap between the words and the QR, the same as its margin from the
		// cushions or walls (UV, 3 Dec: "margin on left and right of qr should be same")
		const colGap = QR_EDGE, rowGap = parseFloat(getComputedStyle(head).rowGap) || 0;
		const out = m.inset.round ? 0 : GAP - QR_EDGE;
		const floor = iconH - 2 * (m.inset.across + GAP) - x.xh;   // the details' height the smallest banner leaves
		['--mg-pic', '--mg-qr', '--mg-qr-room', '--mg-qr-top'].forEach((k) => det.style.removeProperty(k));
		det.style.setProperty('--mg-qr-out', out + 'px');
		det.style.minHeight = '';
		top.style.width = '';
		top.style.whiteSpace = 'nowrap';
		const line = top.offsetHeight;
		top.style.whiteSpace = '';
		// Narrow, the picture as tall as the name's letters themselves (UV, 3 Dec:
		// "make frame and icon bigger on mobile. Same height as event name"), lifted
		// level with them, so the row is no taller than the name
		const fcs = getComputedStyle(top), ctx = document.createElement('canvas').getContext('2d');
		ctx.font = fcs.fontWeight + ' ' + fcs.fontSize + ' ' + fcs.fontFamily;
		const gm = ctx.measureText(top.textContent || 'E');
		// The shield's shoulders (tdc.js, SHAPES.shield: 14 of its 100) are level with
		// the letters' tops and its point with their foot; its peak rises above them
		const SHOULDER = 0.14;
		const glyphs = gm.actualBoundingBoxAscent + gm.actualBoundingBoxDescent, letters = glyphs / (1 - SHOULDER);
		const lift = Math.max(0, gm.actualBoundingBoxAscent - line) + letters * SHOULDER;
		det.style.setProperty('--mg-pic-lift', wide ? '0px' : lift + 'px');
		// Each element at its narrowest, not stretched to fill (the words' column grows into the row)
		const narrowest = (els) => Math.max(...els.map((el) => {
			el.style.flex = 'none';
			el.style.width = 'min-content';
			const w = el.offsetWidth;
			el.style.width = el.style.flex = '';
			return w;
		}));
		for (let i = 0; i < 3; i++) {
			det.style.setProperty('--mg-pic', (wide ? last.offsetTop + last.offsetHeight - top.offsetTop : letters) + 'px');
			// Narrow, the name's box only as wide as its longest line, so a name that
			// wraps stays beside its picture, the pair centred (a wrapped box keeps
			// the whole width otherwise). Lines measured on screen, scale taken out.
			top.style.width = '';
			if (!wide) {
				const r = document.createRange(), scale = parseFloat(det.style.getPropertyValue('--mg-detail-scale')) || 1;
				r.selectNodeContents(top);
				top.style.width = Math.ceil(Math.max(...[...r.getClientRects()].map((x) => x.width)) / scale) + 'px';
			}
			let q;
			if (wide) {
				const least = narrowest([head]) - (parseFloat(getComputedStyle(head).paddingRight) || 0), hh = head.offsetHeight;
				q = Math.min(dw - least - colGap + out, m.inset.round ? hh : Math.max(hh, floor) + 2 * out);
			} else {
				const least = narrowest([series, q$('.mg-when'), q$('.mg-venue'), last]), colH = last.offsetTop + last.offsetHeight - series.offsetTop;
				q = Math.min(dw - least - colGap + out, m.inset.round ? colH : Math.max(colH, floor - id.offsetHeight - rowGap) + out);
				det.style.setProperty('--mg-qr-top', series.offsetTop + 'px');
			}
			q = Math.max(0, q);
			det.style.setProperty('--mg-qr', q + 'px');
			det.style.setProperty('--mg-qr-room', Math.max(0, q + colGap - out) + 'px');
			// The details as tall as the QR needs, so the directors (at their foot) end level with it
			det.style.minHeight = (wide ? q - 2 * out : series.offsetTop + q - out) + 'px';
		}
	}
	// The banner's box: the width of the list, and as tall as the details need
	// inside the drawing (never less than an icon); the lines faded, the details shown.
	// dw, dh: the details' own size, laid out for that width
	// Pool, snooker and padel place their details by the markings (UV, 3 Dec), each
	// part in its own area (TDCSportIcons.zones); racing keeps the details in one
	// block (fitDetails)
	const ZONED = { cue_sports: layTable, snooker: layTable, padel: layPadel };
	// el at left, top (px, in the details' box) and, given, width and height
	function put(el, left, top, width, height) {
		el.style.left = left + 'px';
		el.style.top = top + 'px';
		if (width != null) el.style.width = Math.max(0, width) + 'px';
		if (height != null) el.style.height = Math.max(0, height) + 'px';
	}
	const PLACED = ['.mg-head', '.mg-id', '.mg-pic', '.mg-event', '.mg-series', '.mg-when', '.mg-venue', '.mg-directors', '.mg-qr'];
	function unplace(det) {
		PLACED.forEach((c) => { const el = det.querySelector(c); ['left', 'top', 'width', 'height', 'minHeight'].forEach((k) => { el.style[k] = ''; }); });
		['--mg-pic', '--mg-pic-lift', '--mg-qr-room', '--mg-qr-top', '--mg-qr-out'].forEach((k) => det.style.removeProperty(k));
	}
	// Each part at its narrowest, not stretched to fill
	function narrowest(els) {
		return Math.max(...els.map((el) => {
			el.style.flex = 'none';
			const w0 = el.style.width;
			el.style.width = 'min-content';
			const w = el.offsetWidth;
			el.style.width = w0;
			el.style.flex = '';
			return w;
		}));
	}
	// A table (UV, 3 Dec): the picture filling the baulk area; beside it, from the
	// baulk line, the name across to the far end of the banner (UV, 3 Dec: "let
	// event name span to the right end of the banner and let the QR code fit
	// below"), and under it the series, venue and directors on the left (the
	// directors at the foot) and the QR on the right, as large as the space under
	// the name allows, never under QR_MIN and never so wide that a word beside it
	// must break; each GAP from the cushions, the baulk line and each other.
	// Returns how much taller the bed must be to hold it all (or, below 0, how
	// much it has to spare).
	// On a desktop (the site's 992px, ui.md's 1:10:1 rule) the QR stands beside
	// the name too, filling the column's height from cushion to cushion as the
	// picture and the words do (UV, 4 Dec: "On desktop, let QR code fill the
	// column height"), and the name keeps out of its room (.is-qr-full)
	const DESK = matchMedia('(min-width: 992px)');
	function layTable(det, z) {
		const q$ = (c) => det.querySelector(c), head = q$('.mg-head'), id = q$('.mg-id'), pic = q$('.mg-pic'), qr = q$('.mg-qr');
		const b = z.baulk, bed = z.bed, room = bed.height - 2 * GAP, left = bed.left + GAP, right = bed.right - GAP;
		const rowGap = parseFloat(getComputedStyle(head).rowGap) || 0;
		const full = DESK.matches;
		det.classList.toggle('is-qr-full', full);
		head.style.height = '';
		det.style.setProperty('--mg-qr-room', '0px');
		put(head, left, bed.top + GAP, right - left);
		const nameH = id.offsetHeight, under = full ? 0 : nameH + rowGap;   // how far below the name's top the QR starts
		// Beside the name, the name's longest word must fit beside it as well
		const least = narrowest([q$('.mg-series'), q$('.mg-when'), q$('.mg-venue'), q$('.mg-directors')].concat(full ? [id] : []));
		const qs = Math.max(0, Math.min(Math.max(room - under, QR_MIN), right - left - least - GAP));
		det.style.setProperty('--mg-qr', qs + 'px');
		det.style.setProperty('--mg-qr-room', (qs ? qs + GAP : 0) + 'px');
		put(qr, right - qs, bed.top + GAP + under);
		const textH = head.offsetHeight, need = Math.max(textH, under + qs);
		head.style.height = Math.max(need, room) + 'px';
		// The picture as large as the baulk area allows, in its middle; held in the
		// words' box, so placed from it
		const ph = Math.max(0, Math.min(b.height - 2 * GAP, (b.width - 2 * GAP) / SHIELD));
		put(pic, b.left + (b.width - ph * SHIELD) / 2 - left, b.top + (b.height - ph) / 2 - (bed.top + GAP), ph * SHIELD, ph);
		return need - room;
	}
	// A padel court (UV, 3 Dec): one part in each service box, in reading order:
	// 1 the picture and name, 2 the series, date and venue, 3 the directors, 4 the QR,
	// each GAP inside its box's lines, the words left-aligned and the box's part
	// in its middle top to bottom, the QR as large as its box allows and never
	// under QR_MIN. Returns how much taller a box must be to hold its part (below
	// 0, how much it has to spare).
	function layPadel(det, z) {
		const q$ = (c) => det.querySelector(c), [b1, b2, b3, b4] = z.boxes;
		const id = q$('.mg-id'), pic = q$('.mg-pic'), series = q$('.mg-series'), when = q$('.mg-when'), venue = q$('.mg-venue'), dirs = q$('.mg-directors'), qr = q$('.mg-qr');
		const room = Math.min(b1.height, b2.height, b3.height, b4.height) - 2 * GAP, middle = (bx, h) => bx.top + (bx.height - h) / 2;
		// 1: the picture as tall as the name's letters, as on a phone, beside the name
		const event = q$('.mg-event');
		event.style.whiteSpace = 'nowrap';
		const line = event.offsetHeight;
		event.style.whiteSpace = '';
		put(pic, 0, 0, line * SHIELD, line);
		put(id, b1.left + GAP, 0, b1.width - 2 * GAP);
		const h1 = id.offsetHeight;
		id.style.top = middle(b1, h1) + 'px';
		// 2: the series, the date and time, and the venue, one over the next
		const stack = [series, when, venue];
		stack.forEach((el) => put(el, b2.left + GAP, 0, b2.width - 2 * GAP));
		const gap = parseFloat(getComputedStyle(q$('.mg-head')).rowGap) || 0;
		const h2 = stack.reduce((h, el) => h + el.offsetHeight, 0) + gap * (stack.length - 1);
		stack.reduce((y, el) => { el.style.top = y + 'px'; return y + el.offsetHeight + gap; }, middle(b2, h2));
		// 3: the directors
		put(dirs, b3.left + GAP, 0, b3.width - 2 * GAP);
		const h3 = dirs.offsetHeight;
		dirs.style.top = middle(b3, h3) + 'px';
		// 4: the QR, as large as the box allows
		const qs = Math.max(0, Math.min(b4.width, b4.height) - 2 * GAP);
		det.style.setProperty('--mg-qr', qs + 'px');
		put(qr, b4.left + (b4.width - qs) / 2, middle(b4, qs));
		return Math.max(h1, h2, h3, QR_MIN) - room;
	}
	// A zoned banner's box: the width of the list, and tall enough that every
	// area holds its part (a table's bed grows as the banner does, a padel box by
	// half as much), never less than an icon. The details' box is the banner's
	// own, so each part sits where its area is.
	function zonedBox(svg, det, lay) {
		const width = list.clientWidth, perPx = lay === layPadel ? 0.5 : 1;
		det.classList.add('is-zoned');
		det.classList.toggle('is-padel', lay === layPadel);
		det.classList.remove('is-wide');
		unplace(det);
		det.style.width = width + 'px';
		let height = iconH;
		for (let i = 0; i < 4; i++) {
			TDCSportIcons.shape(svg, { turn: 90, width, height });
			const more = lay(det, TDCSportIcons.zones(svg));
			const next = Math.max(iconH, height + more / perPx);
			if (Math.abs(next - height) < 0.5) break;
			height = next;
		}
		det.style.height = height + 'px';
		return { turn: 90, width, height, marks: 1, detail: 1, dw: width, dh: height, zoned: true };
	}
	function bannerBox(svg, det) {
		if (ZONED[svg.dataset.sport]) return zonedBox(svg, det, ZONED[svg.dataset.sport]);
		const m = TDCSportIcons.measure(svg), width = list.clientWidth, x = reach(m);
		const dw = Math.max(0, width - 2 * (m.inset.along + GAP) + x.xw);
		det.classList.toggle('is-wide', dw >= WIDE);
		det.style.width = dw + 'px';
		fitDetails(det, dw, m, x);
		const dh = det.offsetHeight;
		return { turn: 90, width, height: Math.max(iconH, dh + 2 * (m.inset.across + GAP) + x.xh), marks: 1, detail: 1, dw, dh };
	}
	// The details at opacity o, shrunk to fit inside the drawing's box as it is
	// now (width x height), so they grow with it
	function showDetails(svg, det, o, width, height, banner) {
		const m = TDCSportIcons.measure(svg), x = reach(m);
		// A zoned banner's details are the banner's own size: shrunk with it whole
		const s = banner.zoned ? Math.max(0, Math.min(1, width / (banner.dw || 1), height / (banner.dh || 1)))
			: Math.max(0, Math.min(1, (width - 2 * (m.inset.along + GAP) + x.xw) / (banner.dw || 1), (height - 2 * (m.inset.across + GAP) - x.xh) / (banner.dh || 1)));
		det.style.setProperty('--mg-detail', String(o));
		det.style.setProperty('--mg-detail-scale', String(s));
	}
	// One change, all at once: each frame the drawing grows (or shrinks) from a
	// toward b, its box goes from a toward b but never smaller than the drawing
	// needs just then, its lines and the details fade, and the button is moved so
	// its centre runs straight from cA to cB; the markings stay as they are (UV,
	// 3 Dec). The stretch is moved too rather than
	// left to fill the box, which kept the drawing short until the last moment,
	// then jumped (UV, 3 Dec). (It can turn as well; both lie down now.)
	function morph(btn, a, b, cA, cB, banner) {
		const { svg, det } = parts(btn);
		return tween(TIME, (t) => {
			const turn = lerp(a.turn, b.turn, t), stretch = lerp(a.stretch, b.stretch, t), across = lerp(a.across, b.across, t);
			const need = TDCSportIcons.measure(svg, turn, stretch, across);
			const width = Math.max(lerp(a.width, b.width, t), need.wide), height = Math.max(lerp(a.height, b.height, t), need.tall);
			TDCSportIcons.shape(svg, { turn, stretch, across, width, height });
			showDetails(svg, det, lerp(a.detail, b.detail, t), width, height, banner);
			btn.style.transform = '';
			const c = centre(btn.getBoundingClientRect());
			btn.style.transform = 'translate(' + (lerp(cA[0], cB[0], t) - c[0]) + 'px, ' + (lerp(cA[1], cB[1], t) - c[1]) + 'px)';
		}).finally(() => { btn.style.transform = ''; });
	}

	// The other icons fade away where they stand as the chosen one stretches (UV,
	// 3 Dec: "other icons should fade away"): taken out of the row at once, held
	// where they were, faded over the stretch's time, then hidden; and fade back in
	// where they belong once it has returned. At once under less motion.
	const FADE_IN = 300;
	const FADE_PROPS = ['position', 'left', 'top', 'width', 'pointerEvents'];
	function fadeOut(els) {
		if (lessMotion()) { els.forEach((el) => { el.hidden = true; }); return Promise.resolve(); }
		const at = els.map((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth]);
		els.forEach((el, i) => Object.assign(el.style, { position: 'absolute', left: at[i][0] + 'px', top: at[i][1] + 'px', width: at[i][2] + 'px', pointerEvents: 'none' }));
		return Promise.all(els.map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TIME, easing: 'ease', fill: 'forwards' }).finished))
			.finally(() => els.forEach((el) => {
				el.hidden = true;
				FADE_PROPS.forEach((k) => { el.style[k] = ''; });
				el.getAnimations().forEach((a) => a.cancel());
			}));
	}
	function fadeIn(els) {
		els.forEach((el) => { el.hidden = false; });
		if (!lessMotion()) els.forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN, easing: 'ease' }));
	}
	// now: at once, with no stretch (the page opening on the banner)
	async function toBanner(btn, now) {
		const { svg, det } = parts(btn), rest = others(btn), icon = iconOf.get(svg);
		const cA = centre(btn.getBoundingClientRect());
		const gone = fadeOut(rest);
		det.hidden = false;
		// Where it ends: laid out as the banner for a moment and measured
		const banner = bannerBox(svg, det);
		Object.assign(banner, TDCSportIcons.shape(svg, banner));
		if (!now && !lessMotion()) {
			const cB = centre(btn.getBoundingClientRect());
			TDCSportIcons.shape(svg, icon);
			showDetails(svg, det, 0, icon.width, icon.height, banner);
			await morph(btn, icon, banner, cA, cB, banner);
		}
		TDCSportIcons.shape(svg, banner);
		showDetails(svg, det, 1, banner.width, banner.height, banner);
		btn.classList.add('is-banner');
		btn.setAttribute('aria-pressed', 'true');
		open = btn;
		await gone;
	}
	async function toIcon(btn) {
		const { svg, det } = parts(btn), rest = others(btn), icon = iconOf.get(svg);
		btn.classList.remove('is-banner');
		btn.setAttribute('aria-pressed', 'false');
		open = null;
		if (!lessMotion()) {
			const cA = centre(btn.getBoundingClientRect());
			const banner = bannerBox(svg, det);
			Object.assign(banner, TDCSportIcons.shape(svg, banner));   // as it is now
			// Where it ends: back among the others for a moment and measured
			TDCSportIcons.shape(svg, icon);
			rest.forEach((el) => { el.hidden = false; });
			const cB = centre(btn.getBoundingClientRect());
			rest.forEach((el) => { el.hidden = true; });
			TDCSportIcons.shape(svg, banner);
			await morph(btn, banner, icon, cA, cB, banner);
		}
		TDCSportIcons.shape(svg, icon);
		det.hidden = true;
		fadeIn(rest);
	}

	TDCLoader.hold((async () => {
		try { drawWins(); }
		catch (e) { TDC.error(AREA, 'the win condition could not be drawn.', e, statusEl); }
		try { drawDisciplines(); }
		catch (e) { TDC.error(AREA, 'the disciplines could not be drawn.', e, statusEl); }
		try { drawFormat(); }
		catch (e) { TDC.error(AREA, 'the format could not be drawn.', e, statusEl); }
		try {
			list.innerHTML = icons();
			drawPic();
			drawDetails();
			// The event's QR in each banner: the site's own (TDCCredits.qrSvg, as on the
			// follow pages), to the site's home as a placeholder link
			await TDCCredits.loadQr();
			list.querySelectorAll('.mg-qr').forEach((box) => box.replaceChildren(TDCCredits.qrSvg(QR_LINK)));
			const svgs = [...list.querySelectorAll('.sport-icon')];
			svgs.forEach((svg) => {
				// What stands up and the moving dots over the banner's details, the
				// ground and shadows under them (UV, 3 Dec: the QR "under the dots")
				TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
				TDCSportIcons.play(svg, statusEl, { shadows: SHADOWS });
			});
			layIcons(svgs);
			await toBanner(list.querySelector('.mg-sport'), true);   // opened at once (UV, 4 Dec)
			// The page's width or way round changed while a banner was open: the icons
			// are laid again once it has gone back
			let stale = false;
			list.addEventListener('click', (ev) => {
				const btn = ev.target.closest('.mg-sport');
				if (!btn || busy) return;
				// The open banner's parts open their cards, and it no longer folds back
				if (open) {
					const at = (c) => ev.target.closest(c);
					if (at('.mg-pic')) pictureCard();
					else if (at('.mg-event')) nameCard();
					else if (at('.mg-series')) seriesCard();
					else if (at('.mg-when')) whenCard();
					else if (at('.mg-venue')) venueCard();
					else if (at('.mg-directors')) whoCard();
					else if (at('.mg-qr')) qrCard();
					return;
				}
				busy = true;
				(open ? toIcon(open) : toBanner(btn))
					.catch((e) => TDC.error(AREA, 'the icon could not change.', e, statusEl))
					.finally(() => {
						busy = false;
						if (!open && stale) { stale = false; layIcons(svgs); }
					});
			});
			// The banner follows the page's width (turning a phone: portrait to
			// landscape). Laid out a frame later, out of the observer's own call, as
			// the banner's new height changes the list's
			// The icons follow it too, in portrait as wide as the card.
			let seenW = list.clientWidth;
			const relay = () => requestAnimationFrame(() => {
				if (!open && !busy) { layIcons(svgs); return; }
				stale = true;
				if (!open || busy) return;
				// The icon's size changed with the page (a desktop's is larger): the
				// icons measured again first, so the banner takes its new scale
				if (iconSize() !== step.style.getPropertyValue('--si-size')) layIcons(svgs);
				const { svg, det } = parts(open), banner = bannerBox(svg, det);
				TDCSportIcons.shape(svg, banner);
				showDetails(svg, det, 1, banner.width, banner.height, banner);
			});
			new ResizeObserver(() => {
				if (list.clientWidth === seenW) return;
				seenW = list.clientWidth;
				relay();
			}).observe(list);
			portrait.addEventListener('change', relay);
			relayBanner = relay;   // a card's change laid out on the open banner
		} catch (e) {
			TDC.error(AREA, 'the pool table could not be drawn.', e, statusEl);
		}
	})(), AREA);
})();
