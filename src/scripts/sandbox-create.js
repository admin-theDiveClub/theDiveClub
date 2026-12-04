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
				'<span class="mg-status"></span>' +   // under the picture (layTable; statusCard)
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
	   TDCMatchDef.WIN_CONDITION key; target: the frames, read by each win
	   condition its own way (winCells), the site's default (DEFAULT_RULES: 5)
	   until set; minutes: a timed match's clock, 45 until set; team_size: the
	   players a side (teamCard), 1 until set; entries: who has entered, confirmed,
	   interested or withdrawn (entriesOf); format: the format, a FORMAT key, single
	   elimination until another is; max_entries (null: no limit), entry_fee
	   (credits), entry_mode (ENTRY_MODE), listed (visible to public): the
	   Confirmed card's Entry settings (entrySettingsPage); progression
	   (PROGRESSION): the format card's; play (PLAY) and max_reserves: the team
	   size card's; status: a STATUS key, or auto for worked out (statusCard);
	   venues: [{ id, name }] in the order added; officials:
	   [{ player_id, display_name, avatar_path, full_name, role, role_name, rank }],
	   Who runs it. The people and venues are real ones, found by the site's own
	   searches; only the tournament is pretend. */
	const STORE = 'tdc.sandbox.create';
	const DR = TDCMatchDef.DEFAULT_RULES;   // a race (race to 5)
	const event = { picture: null, name: '', season: '', recurring: false, date: '', time: '', discipline: DR.discipline,
		win_type: DR.win_condition_type, target: DR.win_condition_target, minutes: 45, team_size: 1,
		format: 'single_elimination', venues: [], officials: [], entries: [],
		max_entries: null, entry_fee: 0, entry_mode: 'td_only', listed: false, progression: 'automatic', play: 'singles', max_reserves: 0, status: 'auto' };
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
	const LABEL = { event: 'Event name', series: 'Season name', when: 'Date and time', venue: 'Venues', person: 'Name', role: 'Director', officials: 'Co-ordinators', win: 'Win condition', discipline: 'Discipline', format: 'Format', team: TDCMatchDef.SETTINGS.find((x) => x.key === 'team_size').label };   // win, discipline, format: their cards, titled as their sections (Claude's); team: the setting's own label, Team size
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
			q('.mg-status').replaceChildren(statusBadge());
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
	let cardDlg = null, cardEls = null, cardSave = null, cardBack = null, cardPage = null;   // cardPage: the screen showing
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
	// A screen gone from the card leaves the page once nothing on it is still
	// served by the dots (a switch just changed, tdc-controls.js: Paid tapped,
	// then Save at once), or the dots lose it mid-trace and say so; until then it
	// stays, hidden
	function dropPage(old) {
		if (old.querySelector('[data-dots]:not([data-dots=""])')) { old.hidden = true; setTimeout(() => dropPage(old), 250); return; }
		old.remove();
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

	/* ---------- The status (UV, 4 Dec) ----------
	   "Status badge should live in the event picture column in the banner
	   (below event pic). Clicking on status should open pop-up to set new
	   status": the site's badge (.badge, coloured as the tournaments' history
	   colours a status, tournament-history.js) under the picture, in the
	   poster's words (TDCPosterWords.STATUS). Its card: Automatic, then each
	   status (UV, 4 Dec, on the panel), as a tournament's Settings tab offers
	   them: Automatic is worked out as tdc_tournament_status works it out
	   (docs/systems/tournaments.md, "Tournament status"): not open yet with
	   nobody entered, open for entries once anybody is (the sandbox has no draw
	   to be under way with), and says what it would be now. Kept on Save. */
	const STATUS_WORDS = TDCPosterWords.STATUS;
	const STATUS_BADGE = { draft: 'pending', open: 'needs-you', in_progress: 'live', complete: 'verified', cancelled: 'pending' };
	const workedOut = () => (Array.isArray(event.entries) && event.entries.some((e) => e.status !== 'withdrawn') ? 'open' : 'draft');
	const statusNow = () => (STATUS_WORDS[event.status] ? event.status : workedOut());
	function statusBadge() {
		if (event.status !== 'auto' && !STATUS_WORDS[event.status]) event.status = 'auto';   // one kept from an earlier look of the page
		const s = statusNow(), b = document.createElement('span');
		b.className = 'badge ' + STATUS_BADGE[s];
		b.textContent = STATUS_WORDS[s];
		return b;
	}
	function statusCard() {
		let picked = STATUS_WORDS[event.status] ? event.status : 'auto';
		const body = div('<div class="mg-statuses"></div>');
		const box = body.firstChild;
		const choice = (key, words, sub) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-size mg-status-pick';
			b.dataset.status = key;
			b.dataset.noDots = '';   // a choice waits on nothing
			b.textContent = words;
			if (sub) { const s = document.createElement('span'); s.className = 'mg-status-sub'; s.textContent = sub; b.append(s); }
			b.addEventListener('click', () => { picked = key; mark(); });
			return b;
		};
		box.append(choice('auto', 'Automatic', 'Now: ' + STATUS_WORDS[workedOut()]), ...Object.entries(STATUS_WORDS).map(([k, w]) => choice(k, w)));
		const mark = () => box.querySelectorAll('button').forEach((b) => {
			const on = b.dataset.status === picked;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		mark();
		openCard('Status', body, () => commit({ status: picked }, cardEls.status));
	}

	/* ---------- The win condition (UV, 4 Dec) ----------
	   First a row of the site's win conditions (TDCMatchDef.WIN_CONDITION, their
	   names and order), the chosen one with a grey line round it ("a grey outline
	   should be around selected format"); since 4 Dec in a pop-up card behind one
	   card on the page ("transfer the three sections ... to pop-up cards"). The
	   card as UV laid it out (4 Dec): "above the cards for each win type, add in a
	   table where you list each win type and each column will be: Frames | Min |
	   Max | Win | Time", given as Race To 5 | 5 | 9 | 5 | X, Best Of 5 | 3 | 5 | 3
	   | X, Fixed 5 | 5 | 5 | 3 | X, Timed 5 | X | 9 | 5 | 45m, Free Play
	   "Infinity on all"; "below the table, we will have the win types in a row
	   where you can click on a win type to select"; "below the type selectors, we
	   have the numeric input for "frames" with the label updated to match the
	   selected type"; "if timed is selected, then show the match time input above
	   the frames input". So one number, the frames (the match's
	   win_condition_target, TDCMatchDef.SETTINGS, 1 to 50), read by each win
	   condition its own way, the table showing every one for the number as it is
	   stepped: a race to n takes n to 2n - 1 frames and is won at n; best of n,
	   floor(n / 2) + 1 to n, won at floor(n / 2) + 1; n fixed frames, all n, won at
	   floor(n / 2) + 1 (fewer can draw: docs/systems/matches.md, "matchWinner()
	   and matchOver()"); timed a race to n against the clock, so no least, as the
	   clock can end it first; free play none of them. The match time is the
	   site's match clock (max_match_minutes, in minutes). The frames may be 0
	   (UV, 4 Dec: "Setting "frames" to zero should set: Race To & fixed frames:
	   *all - / Timed: inf, -, inf, inf, 45m"): nothing for a race, best of
	   (Claude's, as a race's) or fixed frames, and timed only its clock, its
	   frames unlimited. So from 0, not the match setting's 1. */
	const WIN_TARGET = TDCMatchDef.SETTINGS.find((s) => s.key === 'win_condition_target');
	const FRAMES_MIN = 0, FRAMES_MAX = WIN_TARGET.max;
	const CLOCK_SETTING = TDCMatchDef.SETTINGS.find((s) => s.key === 'max_match_minutes');
	// A timed match's clock runs at least a minute (its 0 is "no match clock");
	// 45 until another is set, from UV's table
	const CLOCK_MIN = Math.max(1, CLOCK_SETTING.min), CLOCK_MAX = CLOCK_SETTING.max, CLOCK_START = 45;
	const NUMBERLESS = { free_play: true };   // no frames to set
	const INFINITY = '<svg class="mg-win-inf" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
		'<path d="M12 12C10 9.3 8 8 6 8a4 4 0 0 0 0 8c2 0 4-1.3 6-4zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4z"/></svg>';
	const INF_CELL = INFINITY + '<span class="visually-hidden">no limit</span>';
	const NONE_CELL = '–<span class="visually-hidden">none</span>';   // UV's X (Claude's: the dash the row used)
	const WIN_HEAD = ['Frames', 'Min', 'Max', 'Win', 'Time'];
	const half = (n) => Math.floor(n / 2) + 1;
	// One win condition's row of the table for n frames and m minutes, as HTML
	function winCells(key, n, m) {
		if (!n && key === 'timed') return [INF_CELL, NONE_CELL, INF_CELL, INF_CELL, m + 'm'];
		if (!n && key !== 'free_play') return WIN_HEAD.map(() => NONE_CELL);
		if (key === 'race_to') return [n, n, 2 * n - 1, n, NONE_CELL];
		if (key === 'best_of') return [n, half(n), n, half(n), NONE_CELL];
		if (key === 'fixed_frames') return [n, n, n, half(n), NONE_CELL];
		if (key === 'timed') return [n, NONE_CELL, 2 * n - 1, n, m + 'm'];
		if (key === 'free_play') return WIN_HEAD.map(() => INF_CELL);
		throw new Error('there is no reckoning for the win condition "' + key + '".');
	}
	// The table, the chosen row with a green line round it, a tap on a row
	// choosing it (onPick(key)) (UV, 4 Dec: "instead of having each win type as a
	// card, just add a green outline to the row selected on the table. Keep
	// selected row text in cream"); its name a button, for the keyboard
	function winTable(n, m, chosen, onPick) {
		const t = document.createElement('table');
		t.className = 'mg-win-table';
		t.innerHTML = '<thead><tr><td></td>' + WIN_HEAD.map((h) => '<th scope="col">' + h + '</th>').join('') + '</tr></thead><tbody>' +
			Object.entries(TDCMatchDef.WIN_CONDITION).map(([key, name]) => '<tr data-win="' + key + '"' + (key === chosen ? ' class="is-on"' : '') + '><th scope="row">' +
				'<button type="button" class="mg-win-pick" data-no-dots aria-pressed="' + (key === chosen) + '">' + name + '</button></th>' +
				winCells(key, n, m).map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody>';
		t.querySelectorAll('tbody tr').forEach((tr) => tr.addEventListener('click', () => onPick(tr.dataset.win)));
		return t;
	}
	// What the page's card shows: the frames (the infinity sign for free play), and
	// under it the name, a timed match's minutes after it
	const winPicture = () => NUMBERLESS[event.win_type] ? INFINITY : event.target ? String(event.target) :
		event.win_type === 'timed' ? INFINITY : '–';
	const winWords = () => TDCMatchDef.WIN_CONDITION[event.win_type] + (event.win_type === 'timed' ? ' · ' + event.minutes + 'm' : '');
	// The pop-up card: the table (a tap on a row chooses it), then for timed the match time, then the frames, its label the chosen one's
	// name (a race to's for timed, Claude's: a timed match is a race to it), none
	// for free play; each in the site's stepper (tdc-controls.js), the table
	// following as they move. Nothing is kept until Save, as on every card.
	// The card's controls, for the tournament's win condition and for a round's or
	// a match's (the match settings, below): started from rule ({ win_type,
	// target, minutes }); read() gives the rule chosen, or shows why not and
	// gives null; set(rule) puts the controls back to another (Reset to default)
	function winControls(rule) {
		let chosen = rule.win_type, n = rule.target, m = rule.minutes;
		const body = div('<div class="mg-win-tablebox"></div>' +
			'<div class="field mg-win-clock"><label for="mg-win-m">' + CLOCK_SETTING.label + '</label>' +
			'<input type="number" id="mg-win-m" min="' + CLOCK_MIN + '" max="' + CLOCK_MAX + '" step="1" inputmode="numeric"></div>' +
			'<div class="field mg-win-frames"><label for="mg-win-n"></label>' +
			'<input type="number" id="mg-win-n" min="' + FRAMES_MIN + '" max="' + FRAMES_MAX + '" step="1" inputmode="numeric"></div>');
		const q = (c) => body.querySelector(c);
		const tableBox = q('.mg-win-tablebox'), clock = q('.mg-win-clock'), frames = q('.mg-win-frames');
		const nIn = q('#mg-win-n'), mIn = q('#mg-win-m');
		nIn.value = String(n);
		mIn.value = String(m);
		const whole = (input, min, max) => { const v = Number(input.value); return Number.isInteger(v) && v >= min && v <= max ? v : null; };
		const pick = (key) => { chosen = key; TDC.status(cardEls.status, '', ''); showChoice(); };
		const showTable = () => tableBox.replaceChildren(winTable(n, m, chosen, pick));
		const showChoice = () => {
			clock.hidden = chosen !== 'timed';
			frames.hidden = !!NUMBERLESS[chosen];
			q('label[for="mg-win-n"]').textContent = TDCMatchDef.WIN_CONDITION[chosen === 'timed' ? 'race_to' : chosen];
			showTable();
		};
		nIn.addEventListener('input', () => { const v = whole(nIn, FRAMES_MIN, FRAMES_MAX); if (v != null) { n = v; showTable(); } });
		mIn.addEventListener('input', () => { const v = whole(mIn, CLOCK_MIN, CLOCK_MAX); if (v != null) { m = v; showTable(); } });
		showChoice();
		const read = () => {
			const changes = { win_type: chosen };
			if (!NUMBERLESS[chosen]) {
				const v = whole(nIn, FRAMES_MIN, FRAMES_MAX);
				if (v == null) {
					TDC.status(cardEls.status, q('label[for="mg-win-n"]').textContent + ' is a whole number from ' + FRAMES_MIN + ' to ' + FRAMES_MAX + '.', '');
					return null;
				}
				changes.target = v;
			}
			if (chosen === 'timed') {
				const v = whole(mIn, CLOCK_MIN, CLOCK_MAX);
				if (v == null) {
					TDC.status(cardEls.status, 'The match time is a whole number of minutes from ' + CLOCK_MIN + ' to ' + CLOCK_MAX + '.', '');
					return null;
				}
				changes.minutes = v;
			}
			return changes;
		};
		const set = (r) => {
			chosen = r.win_type; n = r.target; m = r.minutes;
			nIn.value = String(n);
			mIn.value = String(m);
			TDC.status(cardEls.status, '', '');
			showChoice();
		};
		return { body, read, set };
	}
	function winCard() {
		const c = winControls(event);
		openCard(LABEL.win, c.body, () => {
			const changes = c.read();
			if (!changes) return false;
			if (!commit(changes, cardEls.status)) return false;
			drawRules();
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
	   all as filled dots excapt the current grey dot"). Since 4 Dec the row is in
	   its pop-up card (disciplineCard), the page showing only the chosen one
	   (drawRules). */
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
	const rackOf = (key) => {
		if (!RACKS[key]) throw new Error('there is no rack drawn for the discipline "' + key + '".');
		return RACKS[key];
	};
	// The pop-up card (UV, 4 Dec: "transfer the three sections ... to pop-up
	// cards"): the disciplines' cards in their row, as they were on the page. Each
	// a button: tapped, it is the one chosen, with a green line round it, and one
	// the pointer is over a grey one (UV, 4 Dec: "Add a green outline to the
	// selected discipline (8-ball by default) and use a grey outline for hover").
	// Kept on Save, as on every card. No dots: a tap waits on nothing.
	function disciplineCard() {
		let picked = event.discipline;
		const row = div('');
		row.className = 'mg-disciplines';
		const mark = () => row.querySelectorAll('.mg-discipline').forEach((b) => {
			const on = b.dataset.discipline === picked;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		row.append(...Object.entries(TDCMatchDef.DISCIPLINE).map(([key, name]) => {
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'mg-discipline';
			card.dataset.discipline = key;
			card.dataset.noDots = '';
			card.innerHTML = rackSvg(rackOf(key)) + '<span class="mg-discipline-name"></span>';
			card.querySelector('.mg-discipline-name').textContent = name;
			card.addEventListener('click', () => { picked = key; mark(); });
			return card;
		}));
		mark();
		openCard(LABEL.discipline, row, () => {
			if (!commit({ discipline: picked }, cardEls.status)) return false;
			drawRules();
		});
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
	// How winners move between rounds (UV, 4 Dec: "progression rule will be set
	// in the format pop-up"), worded as the new tournament page words it
	// (tournaments/new/index.html, "Moving between rounds")
	const PROGRESSION = { automatic: 'Winners advance automatically', manual: 'I will move people myself' };
	// The pop-up card (UV, 4 Dec: "transfer the three sections ... to pop-up
	// cards"): the format in the site's drop-down, then its preview, as the card
	// on the page had them, then the progression. Kept on Save, as on every card.
	function formatCard() {
		let picked = event.format;
		const card = div('<div class="mg-format-pick"><select id="mg-format-select" aria-label="Format"></select></div>' +
			'<div class="mg-format-body"></div>' +
			'<div class="field mg-format-progression"><label for="mg-format-progression">Moving between rounds</label><select id="mg-format-progression"></select>' +
			'<div class="hint">You can always move anybody by hand, in either setting.</div></div>');
		const prog = card.querySelector('#mg-format-progression');
		prog.append(...Object.entries(PROGRESSION).map(([key, name]) => new Option(name, key, false, key === (PROGRESSION[event.progression] ? event.progression : 'automatic'))));
		card.className = 'mg-format';
		const select = card.querySelector('select'), body = card.querySelector('.mg-format-body');
		select.append(...Object.entries(FORMAT).map(([key, name]) => new Option(name, key, false, key === picked)));
		const show = () => { body.innerHTML = formatSvg(picked); };
		select.addEventListener('change', () => {
			if (!FORMAT[select.value]) return;
			picked = select.value;
			try { show(); }
			catch (e) { TDC.error(AREA, 'the format\'s preview could not be drawn.', e, cardEls.status); }
		});
		show();
		openCard(LABEL.format, card, () => {
			if (!PROGRESSION[prog.value]) { TDC.status(cardEls.status, 'Choose how winners move between rounds.', ''); return false; }
			if (!commit({ format: picked, progression: prog.value }, cardEls.status)) return false;
			drawRules();
		});
	}

	/* ---------- The three on the page (UV, 4 Dec) ----------
	   "transfer the three sections we just made (win condition, discipline,
	   format) to pop-up cards and just keep one card per section visible.
	   clicking on the card should bring up the pop-up with the options like we
	   have them on the page now": under the banner a row of three cards, each
	   what is chosen and a tap opening its pop-up card: the win condition's
	   number over its name, the discipline's rack over its name, the format's
	   preview over its name (the look, a picture over its words, Claude's, after
	   the discipline cards'). A fourth, the team size over its name: two people
	   for one a side, X:X for a team (UV, 4 Dec; sizePicture, teamCard). */
	function drawRules() {
		if (!TDCMatchDef.WIN_CONDITION[event.win_type]) event.win_type = DR.win_condition_type;   // ones kept from an earlier look of the page
		if (!TDCMatchDef.DISCIPLINE[event.discipline]) event.discipline = DR.discipline;
		if (!FORMAT[event.format]) event.format = 'single_elimination';
		if (!(Number.isInteger(event.team_size) && event.team_size >= Math.max(1, TEAM_SIZE.min) && event.team_size <= TEAM_SIZE.max)) event.team_size = 1;
		// picture: its drawing; words: the name under it; said: what a screen reader hears
		const tile = (key, picture, words, said, open) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-rule';
			b.dataset.rule = key;
			b.dataset.noDots = '';   // a tap waits on nothing
			b.innerHTML = '<span class="mg-rule-picture" aria-hidden="true">' + picture + '</span><span class="mg-rule-name" aria-hidden="true"></span>';
			b.querySelector('.mg-rule-name').textContent = words;
			b.setAttribute('aria-label', said);
			b.addEventListener('click', open);
			return b;
		};
		if (!(event.target >= FRAMES_MIN && event.target <= FRAMES_MAX)) event.target = DR.win_condition_target;
		if (!(event.minutes >= CLOCK_MIN && event.minutes <= CLOCK_MAX)) event.minutes = CLOCK_START;
		const disc = TDCMatchDef.DISCIPLINE[event.discipline], fmt = FORMAT[event.format];
		document.getElementById('mg-rules').replaceChildren(
			tile('win', '<span class="mg-rule-number">' + winPicture() + '</span>', winWords(),
				LABEL.win + ': ' + winWords() + (NUMBERLESS[event.win_type] || !event.target ? '' : ', ' + event.target + ' frames'), winCard),
			tile('discipline', rackSvg(rackOf(event.discipline)), disc, LABEL.discipline + ': ' + disc, disciplineCard),
			tile('format', formatSvg(event.format), fmt, LABEL.format + ': ' + fmt, formatCard),
			tile('team', sizePicture(event.team_size), LABEL.team, LABEL.team + ': ' + vs(event.team_size), teamCard));
		redrawMatches();
	}

	/* ---------- The players (UV, 4 Dec) ----------
	   "Below the win, discipline and format cards, in a new full width card, we
	   are going to have controls to set players and teams (entities). entities
	   will be shown in a scorecard style (table). One table for each side": the
	   card the page's width, a grey line round it (Claude's), the two tables side
	   by side as a scorecard with a grey line between them, no header rows. On a
	   tournament the two are its Confirmed players and its Interested ones (UV,
	   4 Dec, ui-list item 81; Home and Away come back for creating a match), each
	   headed with its name and how many, as the poster heads them (item A, 4 Dec).
	   A row for each player: "Name | Pic | Rating   Rating | Pic Name. Right
	   aligned for home and left aligned for away" (UV, 4 Dec), Confirmed as home
	   and Interested as away; the picture with the rating a badge on its rim (the
	   profile's, TDCStar.rating, two decimals), the display name and the player's
	   name under it. A withdrawn player is in neither (item 82).

	   The page stays as a player sees it (UV, 4 Dec, item 83: "LD edits in pop-ups
	   and see's what player will see at the end"): nothing on it is there for the
	   director alone, so no empty places and no Add rows, and an empty list reads
	   Nobody yet. A tap on a list opens its card (listCard): its players, a tap on
	   one sliding across to that player's own card (playerPage, Back returning),
	   and adding a player at its foot, an account or a walk-in, kept at once as on
	   the Co-ordinators card (item D, 4 Dec); the Interested card ends with the
	   withdrawn players, grey (item C). A player's card: Paid (item 80), and
	   moving them to the other list, withdrawing or removing them (Replace
	   dropped, item E), each kept at once with no Save (UV, 4 Dec).

	   Pairs and teams (UV, 4 Dec: "add a drop down before the search so that we
	   can select between adding an \"entity\" or player. Then when you click on the
	   entity in the card, it should take you to a new page on the pop-up to
	   manage the team"): when the team size is above 1, the list card's adding
	   starts with a drop-down, Player or Team (Pair at a team size of 2); Team
	   makes a team for this tournament by its name (design §3.5: an entity made
	   for one competition; the site has no search of saved teams yet), and its
	   card slides on to it at once (Claude's). A player added then is waiting for
	   a team. A team is a row of its own: on the page its picture and name, its
	   players' names in grey under it; in the card its picture, name and how
	   many players, a tap sliding to its own screen (teamPage), where everything
	   is kept at once (UV, 4 Dec). */
	const TEAM_SIZE = TDCMatchDef.SETTINGS.find((s) => s.key === 'team_size');
	const LISTS = ['confirmed', 'interested'];
	const STATUS_NAME = { confirmed: 'Confirmed', interested: 'Interested', withdrawn: 'Withdrawn' };
	const vs = (n) => n + ' vs ' + n;   // a team size (UV, 4 Dec: "show: 1 vs 1, X vs X, etc.")
	const TEAM_NAME_MIN = 2, TEAM_NAME_MAX = 80;   // a team's name, as tbl_entities holds it (design §3.5)
	// The entries, in the order added. A player: { key, kind 'player',
	// player_id (null for a walk-in), walk_in, display_name, full_name,
	// avatar_path, rating (as read when added; null for a walk-in), status
	// (confirmed, interested or withdrawn), paid }; key: the player's id, or one
	// made here for a walk-in. A team: { key, kind 'team', name, picture (null:
	// the team's shield), members: [a person, as a player's fields without
	// status or paid], status, paid }.
	function entriesOf() {
		if ('sides' in event) delete event.sides;   // Home and Away from the earlier look, cleared (Claude's)
		if (!Array.isArray(event.entries)) event.entries = [];
		event.entries.forEach((e) => {
			if (e.kind !== 'team') e.kind = 'player';
			else if (!Array.isArray(e.members)) e.members = [];
		});
		return event.entries;
	}
	const isTeam = (e) => e.kind === 'team';
	const teamWord = () => (event.team_size === 2 ? 'Pair' : 'Team');   // UV, 4 Dec: "Team reads Pair at team size 2"
	// A team's name as shown: its own, or a pair's players joined (design §3.5: a
	// pair's may be empty and reads "Alice & Bob")
	const entryName = (e) => (!isTeam(e) ? e.display_name : e.name || (e.members.length ? e.members.map((m) => m.display_name).join(' & ') : teamWord()));
	const listOf = (status) => entriesOf().filter((e) => e.status === status);
	const entryByKey = (key) => entriesOf().find((e) => e.key === key) || null;
	// Players waiting for a team: those entered alone while there are teams
	const waitingPlayers = () => entriesOf().filter((e) => !isTeam(e) && e.status !== 'withdrawn');
	// The entries with one change made, for commit
	const withEntries = (fn) => ({ entries: fn(entriesOf().slice()) });
	const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
	const newKey = (what) => what + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
	// Where someone already is, in any status, alone or on a team: { entry,
	// person }, or null. An account by its player, a walk-in by its name (as
	// tdc_add_walk_in_entrants matches them).
	function whereIs(p) {
		const same = (m) => (p.player_id ? m.player_id === p.player_id : m.walk_in && sameName(m.display_name, p.display_name));
		for (const e of entriesOf()) {
			const person = isTeam(e) ? e.members.find(same) : (same(e) ? e : null);
			if (person) return { entry: e, person };
		}
		return null;
	}
	const alreadyIn = (at) => at.person.display_name + (isTeam(at.entry) ? ' is already on ' + entryName(at.entry) + '.' :
		at.entry.status === 'withdrawn' ? ' withdrew: open them under Withdrawn on the Interested card to bring them back.' : ' is already ' + at.entry.status + '.');
	// The profile's star and rating, as the profile page works them out
	// (player.js: every finished singles match, TDCStar's defaults, the five
	// league spokes)
	const STAR_SET = TDCStar.defaults(), STAR_SPOKES = TDCStar.LEAGUE_SPOKES;
	const starCounts = (profile) => TDCStar.count(TDCStar.allFrames(profile), STAR_SET.walkovers);
	const ratingOf = (profile) => TDCStar.rating(starCounts(profile), STAR_SET, STAR_SPOKES);
	async function profileOf(id) {
		const { data, error } = await supabaseClient.rpc('tdc_player_profile', { p_player_id: id });
		if (error) throw error;
		if (!data || !data.player) throw new Error('the player\'s profile came back empty.');
		return data;
	}
	const ratingText = (r) => (typeof r === 'number' && isFinite(r) ? r.toFixed(2) : null);
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// A team's picture in the site's team circle: its own, in the team's hexagon
	// as TDC.teamPic draws one (here a picture chosen in this browser, a data:
	// URL, not a path in team-pictures), or the shield
	function teamFace(e) {
		const box = node('span', 'team-pic');
		if (e.picture) {
			const img = node('img');
			img.src = e.picture;
			img.alt = '';
			box.append(TDC.shaped('hexagon', img));
		} else box.append(TDC.teamPic(null));
		return box;
	}
	// One list on the page: its heading, then a row an entry, or Nobody yet
	function listColumn(status) {
		const people = listOf(status);
		const col = node('div', 'mg-entity-list');
		col.dataset.list = status;
		// The heading is the list's button, for the keyboard; a tap anywhere on the
		// list opens its card (UV, 4 Dec: "clicking on interested list should open a
		// pop-up to manage")
		const open = node('button', 'mg-entity-open', STATUS_NAME[status] + ' ');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'mg-entity-count', String(people.length)));   // the count plain, no pill (UV, 4 Dec)
		open.setAttribute('aria-label', STATUS_NAME[status] + ', ' + people.length + (people.length === 1 ? ' entry' : ' entries') + '. Manage the list');
		const head = node('h3', 'mg-entity-head');
		head.append(open);
		const t = node('table', 'mg-entity-table');
		t.setAttribute('aria-label', STATUS_NAME[status]);
		const body = node('tbody');
		if (!people.length) {
			const tr = node('tr', 'mg-entity-none');
			const td = node('td', '', 'Nobody yet');
			td.colSpan = 2;
			tr.append(td);
			body.append(tr);
		}
		for (const p of people) {
			const tr = node('tr');
			const name = node('td', 'mg-entity-name');
			name.append(node('span', 'mg-entity-display', entryName(p)));
			// Under it, grey: a player's own name when it differs from their display
			// name (UV, 4 Dec: "Display Name / Name"); a team's players (UV, 4 Dec)
			const under = isTeam(p) ? p.members.map((m) => m.display_name).join(', ') : (p.full_name && p.full_name !== p.display_name ? p.full_name : '');
			if (under) name.append(node('span', 'mg-entity-full', under));
			// The picture, a player's rating a badge on its rim (UV, 4 Dec: "let player
			// rating sit like badge on pic instead (in table rows)"); a team's picture
			const pic = node('td', 'mg-entity-pic');
			const picBox = node('span', 'mg-entity-face');
			if (isTeam(p)) picBox.append(teamFace(p));
			else {
				picBox.append(face(p.avatar_path, p.display_name));
				if (ratingText(p.rating)) {
					const badge = node('span', 'mg-entity-badge', ratingText(p.rating));
					badge.setAttribute('aria-label', 'rating ' + ratingText(p.rating));
					picBox.append(badge);
				}
			}
			pic.append(picBox);
			const cells = [name, pic];
			tr.append(...(status === 'interested' ? cells.reverse() : cells));
			body.append(tr);
		}
		t.append(body);
		col.append(head, t);
		col.addEventListener('click', () => listCard(status));
		return col;
	}
	function drawEntities() {
		const sides = node('div', 'mg-entity-sides');
		sides.append(...LISTS.map(listColumn));
		document.getElementById('mg-entities').replaceChildren(sides);
		redrawMatches();
	}

	// A person row in a card: picture, name and a grey line under it; a team's
	// picture for a team
	function personRow(cls, pic, name, sub) {
		const row = node(cls === 'button' ? 'button' : 'div', cls === 'button' ? 'mg-entry' : cls);
		if (cls === 'button') { row.type = 'button'; row.dataset.noDots = ''; }
		const who = node('span', 'person');
		const picBox = node('span', 'person-pic');
		picBox.append(pic);
		const names = node('span', 'person-names');
		names.append(node('span', 'person-name', name));
		if (sub) names.append(node('span', 'person-sub', sub));
		who.append(picBox, names);
		row.append(who);
		return row;
	}
	const personSub = (p) => (p.walk_in ? 'Walk-in' : (p.full_name && p.full_name !== p.display_name ? p.full_name : ''));
	// A search for someone to add: people with an account (tdc_search_referees,
	// as the Co-ordinators card's), each saying where they already are, then the
	// name as typed to add as a walk-in (Claude's: offered always, as a walk-in
	// may share a name with someone who has an account). first(): entries listed
	// before them, also with nothing typed (a team's players waiting for a team,
	// UV, 4 Dec: "the team's search lists them first"), filtered by what is typed.
	// choose(c): c is { player_id, display_name, full_name, avatar_path }, a
	// walk-in { display_name, walk_in }, or one waiting { waiting: entry }.
	// on(): whether the box is a search at the moment (false: a team's name is
	// being typed in it instead).
	function personSearch(search, results, choose, first, on) {
		let run = 0, timer = null;
		const pick = (b, c) => b.addEventListener('click', () => { search.value = c.waiting ? c.waiting.display_name : c.display_name; results.replaceChildren(); choose(c); });
		const firstRows = (typed) => (first ? first() : [])
			.filter((e) => !typed || e.display_name.toLowerCase().includes(typed.toLowerCase()))
			.map((e) => {
				const b = node('button', 'pick-result');
				b.type = 'button';
				b.append(node('span', 'result-name', e.display_name), node('span', 'result-sub', 'Waiting for a team · ' + STATUS_NAME[e.status]));
				pick(b, { waiting: e });
				return b;
			});
		async function find(term) {
			const mine = ++run;
			const typed = term.trim();
			if (typed.length < 2) { results.replaceChildren(...firstRows(typed)); return; }
			const { data, error } = await supabaseClient.rpc('tdc_search_referees', { p_query: typed, p_limit: 20 });
			if (mine !== run) return;   // a later keystroke has overtaken this one
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			const waiting = firstRows(typed);
			const waitingIds = new Set(waiting.length ? first().map((e) => e.player_id).filter(Boolean) : []);
			const found = (data || []).filter((p) => !waitingIds.has(p.id)).map((p) => {
				const b = node('button', 'pick-result');
				b.type = 'button';
				b.append(node('span', 'result-name', p.display_name));
				const sub = [];
				if (p.full_name && p.full_name !== p.display_name) sub.push(p.full_name);
				const at = whereIs({ player_id: p.id });
				if (at) sub.push(isTeam(at.entry) ? 'On ' + entryName(at.entry) : STATUS_NAME[at.entry.status]);
				if (sub.length) b.append(node('span', 'result-sub', sub.join(' · ')));
				pick(b, { player_id: p.id, display_name: p.display_name, full_name: p.full_name || null, avatar_path: p.avatar_path || null });
				return b;
			});
			if (!waiting.length && !found.length) found.push(node('p', 'muted', 'Nobody by that name with an account.'));
			const walk = node('button', 'pick-result');
			walk.type = 'button';
			walk.append(node('span', 'result-name', 'Add “' + typed + '” as a walk-in'), node('span', 'result-sub', 'No account'));
			pick(walk, { display_name: typed, walk_in: true });
			results.replaceChildren(...waiting, ...found, walk);
		}
		const go = () => {
			clearTimeout(timer);
			if (on && !on()) { run++; return; }   // not a search now: any search under way is dropped
			const term = search.value;
			timer = setTimeout(() => TDC.busy(results, find(term).catch((e) => TDC.error(AREA, 'the search failed.', e, cardEls.status)), cardEls.status), 250);
		};
		search.addEventListener('input', go);
		results.replaceChildren(...firstRows(''));
	}
	// The person a choice from personSearch makes, an account's rating read from
	// their profile (the dots on onBox meanwhile); done(person) once ready
	function makePerson(c, onBox, done) {
		if (c.walk_in) {
			if (c.display_name.length > 100) { TDC.status(cardEls.status, 'A walk-in\'s name is 100 characters at most.', ''); return; }
			done({ key: newKey('walk-in'), player_id: null, walk_in: true, display_name: c.display_name, full_name: null, avatar_path: null, rating: null });
			return;
		}
		TDC.busy(onBox, (async () => {
			const profile = await profileOf(c.player_id);
			done({ key: c.player_id, player_id: c.player_id, walk_in: false, display_name: c.display_name, full_name: c.full_name,
				avatar_path: c.avatar_path, rating: ratingOf(profile) });
		})().catch((e) => TDC.error(AREA, 'the player\'s rating could not be read, so they were not added.', e, cardEls.status)), cardEls.status);
	}

	// A list's card: its entries, a tap on a player sliding to their card and on
	// a team to its screen; the Interested card ends with the withdrawn, grey;
	// then adding, inside a grey line as the Co-ordinators card's: with teams
	// (a team size above 1) a drop-down first, Player or Team, in one row with
	// the search, as the Co-ordinators card's role and search; a player by
	// personSearch, a team by its name (a pair's may be left empty). A result
	// chosen shows in the search; Add puts it on this list at once.
	function listCard(status) {
		openCard(STATUS_NAME[status], listPage(status), null);
	}
	function listPage(status) {
		const teams = event.team_size > 1;
		const page = div('<div class="mg-entry-rows"></div><div class="mg-add-box">' +
			'<div class="field mg-add"><label for="mg-entry-search"></label>' +
			'<div class="mg-add-row' + (teams ? '' : ' is-alone') + '">' +
			(teams ? '<select id="mg-entry-kind" aria-label="What to add"><option value="player">Player</option><option value="team"></option></select>' : '') +
			'<input type="search" id="mg-entry-search" autocomplete="off" maxlength="100"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div></div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const rows = page.querySelector('.mg-entry-rows'), search = page.querySelector('#mg-entry-search');
		const results = page.querySelector('.pick-results'), add = page.querySelector('.mg-add-go');
		const kindSel = page.querySelector('#mg-entry-kind'), label = page.querySelector('.mg-add > label');
		if (kindSel) kindSel.options[1].textContent = teamWord();
		label.textContent = teams ? 'Add a player or ' + teamWord().toLowerCase() : 'Add a player';
		let chosen = null;   // the choice from the search, for a player
		const kind = () => (kindSel ? kindSel.value : 'player');
		const canAdd = () => { add.disabled = kind() === 'team' ? (teamWord() === 'Team' && !search.value.trim()) : !chosen; };
		const row = (e) => {
			const b = isTeam(e)
				? personRow('button', teamFace(e), entryName(e), Math.min(e.members.length, event.team_size) + ' of ' + event.team_size + ' players' +
					(e.members.length > event.team_size ? ' · ' + (e.members.length - event.team_size) + (e.members.length - event.team_size === 1 ? ' reserve' : ' reserves') : ''))
				: personRow('button', face(e.avatar_path, e.display_name), e.display_name, personSub(e));
			b.addEventListener('click', () => (isTeam(e) ? turnCard(entryName(e), teamPage(e.key, status), 1) : turnCard(STATUS_NAME[e.status], playerPage(e.key, status), 1)));
			return b;
		};
		function drawRows() {
			const groups = [];
			const people = listOf(status);
			const mine = node('div', 'mg-entry-group');
			if (people.length) mine.append(...people.map(row));
			else mine.append(node('p', 'muted mg-entry-none', 'Nobody yet.'));
			groups.push(mine);
			if (status === 'interested' && listOf('withdrawn').length) {
				const gone = node('div', 'mg-entry-group is-withdrawn');
				gone.append(node('p', 'mg-entry-group-name', STATUS_NAME.withdrawn), ...listOf('withdrawn').map(row));
				groups.push(gone);
			}
			rows.replaceChildren(...groups);
		}
		personSearch(search, results, (c) => { chosen = c; canAdd(); add.focus(); }, null, () => kind() === 'player');
		const showKind = () => {
			chosen = null;
			search.value = '';
			results.replaceChildren();
			const team = kind() === 'team';
			search.type = team ? 'text' : 'search';
			search.placeholder = team ? (teamWord() === 'Pair' ? 'The pair’s name (or none)' : 'The team’s name') : 'Search by name';
			search.setAttribute('aria-label', team ? teamWord() + ' name' : 'Search for a player');
			canAdd();
		};
		search.addEventListener('input', () => { chosen = null; canAdd(); });   // typing again starts a new search, or changes the name
		if (kindSel) kindSel.addEventListener('change', showKind);
		function put(entry, then) {
			if (!commit({ entries: entriesOf().concat(entry) }, cardEls.status)) return;
			TDC.status(cardEls.status, '', '');
			chosen = null;
			search.value = '';
			canAdd();
			drawEntities();
			if (then) { then(); return; }
			TDC.cardResize(cardDlg, drawRows);
			search.focus();
		}
		add.addEventListener('click', () => {
			if (kind() === 'team') {
				const name = search.value.trim();
				if (name && (name.length < TEAM_NAME_MIN || name.length > TEAM_NAME_MAX)) { TDC.status(cardEls.status, 'A ' + teamWord().toLowerCase() + '\'s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.', ''); return; }
				if (!name && teamWord() === 'Team') { TDC.status(cardEls.status, 'Type the team\'s name first.', ''); return; }
				if (name && entriesOf().some((e) => isTeam(e) && e.name && sameName(e.name, name))) { TDC.status(cardEls.status, 'There is already a ' + teamWord().toLowerCase() + ' called ' + name + '.', ''); return; }
				const team = { key: newKey('team'), kind: 'team', name, picture: null, members: [], status, paid: false };
				put(team, () => turnCard(entryName(team), teamPage(team.key, status), 1));   // on to the new team, to fill it (Claude's)
				return;
			}
			if (!chosen) { TDC.status(cardEls.status, 'Search for a player and choose them first.', ''); return; }
			const at = whereIs(chosen);
			if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			makePerson(chosen, add, (person) => put(Object.assign({ kind: 'player' }, person, { status, paid: false })));
		});
		showKind();
		drawRows();
		// The Confirmed card ends with its entry settings, a row sliding on to them
		if (status === 'confirmed') {
			const open = node('button', 'mg-entry mg-entry-settings');
			open.type = 'button';
			open.dataset.noDots = '';
			open.append(node('span', 'person-name', 'Entry settings'), node('span', 'person-sub', entrySummary()));
			open.addEventListener('click', () => turnCard('Entry settings', entrySettingsPage(), 1));
			page.append(open);
		}
		return page;
	}

	// The Confirmed card's entry settings (UV, 4 Dec: "Max entries should be a
	// setting on the confirmed pop-up card. Same for entree fee and entry mode
	// and listed publicly"), on a screen of their own slid to from the card's
	// foot, with their own Save (UV, 4 Dec, on the panel; the screen, Claude's:
	// the list's adding is kept at once, so no Save sits beside it). Each worded
	// as the new tournament page words it (tournaments/new/index.html,
	// tournament-new.js): Maximum entrants (blank for no limit, 2 to 1,024),
	// Entry fee (credits, shown only: nothing charges it), Entries (the three
	// modes and the sentence for the one chosen), Visible to public. Save keeps
	// them and goes back to the list; Back leaves them as they were.
	const ENTRY_MODE = { td_only: 'I add everybody myself', interested: 'Anyone can mark themselves interested', self_confirm: 'Anyone can confirm their own entry' };
	const ENTRY_HINT = {
		td_only: 'Nobody can put themselves down. You search for them and add them.',
		interested: 'Players can mark themselves interested. You confirm them, on whatever basis you use.',
		self_confirm: 'Players can confirm their own entry. Right for a free tournament, or one paid for at the desk.'
	};
	const MAX_MIN = 2, MAX_MAX = 1024;
	const entrySummary = () => [event.max_entries ? 'Up to ' + event.max_entries : 'No limit', event.entry_fee ? event.entry_fee + ' credits' : 'Free',
		ENTRY_MODE[event.entry_mode] || ENTRY_MODE.td_only, event.listed ? 'Public' : 'Not public'].join(' · ');
	function entrySettingsPage() {
		const page = div('<div class="field"><label for="mg-set-max">Maximum entrants</label>' +
			'<input type="number" id="mg-set-max" inputmode="numeric" min="' + MAX_MIN + '" max="' + MAX_MAX + '" step="1" placeholder="No limit">' +
			'<div class="hint">Leave blank for no limit. Withdrawn entrants do not take up a place.</div></div>' +
			'<div class="field"><label for="mg-set-fee">Entry fee (credits)</label><input type="number" id="mg-set-fee" inputmode="numeric" min="0" step="1">' +
			'<div class="hint">0 is free to enter.</div></div>' +
			'<div class="field"><label for="mg-set-mode">Entries</label><select id="mg-set-mode"></select><div class="hint mg-set-mode-hint"></div></div>' +
			'<div class="field"><label for="mg-set-listed">Visible to public</label><input type="checkbox" id="mg-set-listed">' +
			'<div class="hint">Signed-in players can find it under Open for entry on Tournaments, while they can enter themselves. Turning it on shares the poster.</div></div>');
		page.className = 'mg-entry-set';
		const q = (c) => page.querySelector(c);
		const maxIn = q('#mg-set-max'), feeIn = q('#mg-set-fee'), mode = q('#mg-set-mode'), hint = q('.mg-set-mode-hint'), listed = q('#mg-set-listed');
		maxIn.value = event.max_entries ? String(event.max_entries) : '';
		feeIn.value = String(Number.isInteger(event.entry_fee) && event.entry_fee >= 0 ? event.entry_fee : 0);
		mode.append(...Object.entries(ENTRY_MODE).map(([key, name]) => new Option(name, key, false, key === (ENTRY_MODE[event.entry_mode] ? event.entry_mode : 'td_only'))));
		const showHint = () => { hint.textContent = ENTRY_HINT[mode.value] || ''; };
		mode.addEventListener('change', showHint);
		showHint();
		listed.checked = !!event.listed;
		const back = () => turnCard(STATUS_NAME.confirmed, listPage('confirmed'), -1);
		page.tdcBack = back;
		page.tdcSave = () => {
			const say = (why) => { TDC.status(cardEls.status, why, ''); return false; };
			const m = maxIn.value.trim() === '' ? null : Number(maxIn.value);
			if (m !== null && !(Number.isInteger(m) && m >= MAX_MIN && m <= MAX_MAX)) return say('Maximum entrants is a whole number from ' + MAX_MIN + ' to ' + MAX_MAX + ', or blank for no limit.');
			const fee = Number(feeIn.value);
			if (!(Number.isInteger(fee) && fee >= 0)) return say('The entry fee is a whole number of credits, 0 or more.');
			if (!ENTRY_MODE[mode.value]) return say('Choose how people get in.');
			if (!commit({ max_entries: m, entry_fee: fee, entry_mode: mode.value, listed: listed.checked }, cardEls.status)) return false;
			back();
			TDC.status(cardEls.status, 'Entry settings saved.', 'success');
			return false;   // the card stays, back on its list
		};
		return page;
	}

	// An entry's Paid and moves, each kept as it is done (UV, 4 Dec: "paid and
	// other controls should save automatically (so no save button)"): Paid, the
	// site's switch; then Move to the other list (either, for a withdrawn
	// entry), Withdraw and Remove in a row. A move redraws the buttons, and a
	// player's screen takes the new list's name as its title; Remove goes back to
	// the list (from). The same for a player and a team.
	function entryControls(key, from) {
		const box = div('<div class="field mg-player-paid"><label for="mg-entry-paid">Paid</label><input type="checkbox" id="mg-entry-paid"></div>' +
			'<div class="mg-player-actions"></div>');
		box.className = 'mg-entry-controls';
		const paid = box.querySelector('input'), acts = box.querySelector('.mg-player-actions');
		paid.checked = !!entryByKey(key).paid;
		const change = (fn) => {
			if (!commit(withEntries(fn), cardEls.status)) return false;
			drawEntities();
			return true;
		};
		const set = (fields) => change((list) => list.map((e) => (e.key === key ? Object.assign({}, e, fields) : e)));
		paid.addEventListener('change', () => { if (!set({ paid: paid.checked })) paid.checked = !paid.checked; });
		function drawActs() {
			const e = entryByKey(key);
			const moves = Object.keys(STATUS_NAME).filter((s) => s !== e.status).map((s) => {
				const b = node('button', 'btn btn-secondary btn-sm', s === 'withdrawn' ? 'Withdraw' : 'Move to ' + STATUS_NAME[s]);
				b.type = 'button';
				b.dataset.noDots = '';   // kept in this browser at once: nothing to wait on
				b.addEventListener('click', () => {
					if (!set({ status: s })) return;
					if (!isTeam(e)) cardEls.title.textContent = STATUS_NAME[s];
					TDC.status(cardEls.status, entryName(e) + (s === 'withdrawn' ? ' withdrew.' : ' moved to ' + STATUS_NAME[s] + '.'), 'success');
					drawActs();
				});
				return b;
			});
			const remove = node('button', 'btn btn-danger btn-sm', 'Remove');
			remove.type = 'button';
			remove.dataset.noDots = '';
			// Off the tournament entirely; on the real page someone who has played is
			// withdrawn instead (the rule entries follow)
			remove.addEventListener('click', () => {
				if (!change((list) => list.filter((x) => x.key !== key))) return;
				turnCard(STATUS_NAME[from], listPage(from), -1);
			});
			acts.replaceChildren(...moves, remove);
		}
		drawActs();
		return box;
	}

	// A player's card, slid to from a list's card (from: that list, where Back
	// returns): the picture large with the rating badge (none for a walk-in), the
	// display name and the player's name, the star as the profile draws it
	// (cream, green if it is you; a walk-in has none), then Paid and the moves,
	// each kept at once (entryControls). Titled with the list they are on.
	function playerPage(key, from) {
		const p = entryByKey(key);
		const page = div('<div class="mg-player"><span class="mg-player-pic"></span>' +
			'<span class="mg-player-name"></span><span class="mg-player-full"></span></div>' +
			'<div class="mg-player-star"></div>');
		const q = (c) => page.querySelector(c);
		const badge = node('span', 'mg-player-badge');
		const setBadge = (r) => {
			badge.textContent = ratingText(r) || '–';
			badge.setAttribute('aria-label', ratingText(r) ? 'Rating ' + ratingText(r) + ' out of 10' : 'No rating');
		};
		setBadge(p.rating);
		q('.mg-player-pic').append(face(p.avatar_path, p.display_name));
		if (!p.walk_in) q('.mg-player-pic').append(badge);   // a walk-in has no rating, so no badge, as on its row
		q('.mg-player-name').textContent = p.display_name;
		q('.mg-player-full').textContent = personSub(p);
		page.append(entryControls(key, from));
		// The star and a fresh rating from the profile, the dots on the star's place
		// meanwhile; a walk-in has no profile to read
		const starBox = q('.mg-player-star');
		if (p.walk_in) starBox.replaceChildren(node('p', 'muted mg-player-nostar', 'A walk-in has no account, so no star or rating.'));
		else {
			TDC.busy(starBox, (async () => {
				const profile = await profileOf(p.player_id);
				setBadge(ratingOf(profile));
				const { svg } = TDCStar.draw('Star for ' + p.display_name, [{ counts: starCounts(profile), adjusted: true, cls: profile.player.is_me ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true });
				starBox.replaceChildren(svg);
			})().catch((e) => TDC.error(AREA, 'the player\'s star could not be read.', e, cardEls.status)), cardEls.status);
		}
		page.tdcBack = () => turnCard(STATUS_NAME[from], listPage(from), -1);
		return page;
	}

	// A team's screen, slid to from a list's card (UV, 4 Dec: "when you click on
	// the entity in the card, it should take you to a new page on the pop-up to
	// manage the team"), everything kept at once (UV, 4 Dec): its picture (the
	// team's shield until pictures are set here), its name (kept when the field
	// is left or Enter pressed; a team's 2 to 80 characters, a pair's may be
	// empty), its players with a red cross each (off the team and the
	// tournament, Claude's), "n of N" over them; adding a player as the list card
	// adds one, the players waiting for a team listed first (UV, 4 Dec), one
	// chosen moving onto the team; a full team refuses; then Paid and the moves
	// (entryControls). Titled with its name.
	// The players in order (UV, 4 Dec: "Next to each player in the team page, add
	// a toggle for captain. Add a number next to each player in the team to show
	// the count. User can drag players up and down (first slots are filled
	// automatically according to team size) everyone else is assumed to be a
	// reserve"): each row its handle, its number, the player, a Captain switch
	// (several may be captains, UV, 4 Dec, on the panel) and the cross; the
	// first team-size rows the players, the rest reserves, a grey Reserve under
	// their names; full at the team size and the reserves the team size card
	// allows. A drag on the handle (or its arrow keys) moves a player, kept at
	// once as everything on the team is; a captain kept as it is switched.
	function teamPage(key, from) {
		const page = div('<div class="mg-team-top"><button type="button" class="mg-team-face" data-no-dots></button></div>' +
			'<div class="field mg-team-name"><label for="mg-team-name">Name</label><input type="text" id="mg-team-name" maxlength="' + TEAM_NAME_MAX + '" autocomplete="off"></div>' +
			'<p class="mg-entry-group-name mg-team-count"></p><div class="mg-team-members"></div>' +
			'<div class="mg-add-box"><div class="field mg-add"><label for="mg-member-search">Add a player</label>' +
			'<input type="search" id="mg-member-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const q = (c) => page.querySelector(c);
		const team = () => entryByKey(key);
		const nameIn = q('#mg-team-name'), count = q('.mg-team-count'), members = q('.mg-team-members');
		const search = q('#mg-member-search'), results = q('.pick-results'), add = q('.mg-add-go');
		// A tap on the picture slides on to its own screen (UV, 4 Dec: "Let team pics
		// be updated by clicking on pic (and opening a new pop-up like we do for the
		// event pic)")
		const picBtn = q('.mg-team-face');
		picBtn.append(teamFace(team()));
		picBtn.setAttribute('aria-label', 'Change the picture of ' + entryName(team()));
		picBtn.addEventListener('click', () => { keepName(); turnCard('Picture', teamPicturePage(key, from), 1); });
		nameIn.value = team().name || '';
		nameIn.placeholder = teamWord() === 'Pair' ? 'The pair’s players' : '';
		let chosen = null;
		const change = (fn) => {
			if (!commit(withEntries((list) => list.map((e) => (e.key === key ? fn(Object.assign({}, e, { members: e.members.slice() })) : e))), cardEls.status)) return false;
			drawEntities();
			cardEls.title.textContent = entryName(team());
			return true;
		};
		function keepName() {
			const v = nameIn.value.trim(), word = teamWord().toLowerCase();
			if (v === (team().name || '')) return;
			const refuse = (why) => { TDC.status(cardEls.status, why, ''); nameIn.value = team().name || ''; };
			if (!v && teamWord() === 'Team') { refuse('A team needs a name.'); return; }
			if (v && (v.length < TEAM_NAME_MIN || v.length > TEAM_NAME_MAX)) { refuse('A ' + word + '\'s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.'); return; }
			if (v && entriesOf().some((e) => isTeam(e) && e.key !== key && e.name && sameName(e.name, v))) { refuse('There is already a ' + word + ' called ' + v + '.'); return; }
			if (change((t) => Object.assign(t, { name: v }))) TDC.status(cardEls.status, '', '');
		}
		nameIn.addEventListener('change', keepName);
		nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
		const reserves = () => (Number.isInteger(event.max_reserves) ? event.max_reserves : 0);
		const room = () => event.team_size + reserves();
		// A player moved from one place to another, and the rows drawn again
		function move(from, to) {
			if (to < 0 || to >= team().members.length || to === from) return;
			if (!change((t) => { const m = t.members.slice(); m.splice(to, 0, m.splice(from, 1)[0]); return Object.assign(t, { members: m }); })) return;
			TDC.status(cardEls.status, '', '');
			drawMembers();
			const handle = members.querySelectorAll('.mg-drag')[to];
			if (handle) handle.focus();
		}
		// Dragging a row by its handle: the row follows the finger, the others make
		// room where it would go, and it is put there when let go
		function dragFrom(handle, row, from) {
			handle.addEventListener('pointerdown', (ev) => {
				if (ev.button > 0) return;
				ev.preventDefault();
				handle.setPointerCapture(ev.pointerId);
				const rows = [...members.querySelectorAll('.mg-member')];
				const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; });
				const y0 = ev.clientY;
				let to = from;
				row.classList.add('is-dragging');
				const follow = (e) => {
					const dy = e.clientY - y0, y = mids[from] + dy;
					row.style.transform = 'translateY(' + dy + 'px)';
					to = mids.filter((m, i) => i !== from && m < y).length;
					rows.forEach((r, i) => {
						if (i === from) return;
						const shift = i > from && i <= to ? mids[i - 1] - mids[i] : i < from && i >= to ? mids[i + 1] - mids[i] : 0;
						r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
					});
				};
				const drop = () => {
					handle.removeEventListener('pointermove', follow);
					handle.removeEventListener('pointerup', drop);
					handle.removeEventListener('pointercancel', drop);
					row.classList.remove('is-dragging');
					rows.forEach((r) => { r.style.transform = ''; });
					if (to !== from) move(from, to);
				};
				handle.addEventListener('pointermove', follow);
				handle.addEventListener('pointerup', drop);
				handle.addEventListener('pointercancel', drop);
			});
			handle.addEventListener('keydown', (e) => {
				if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(from, from + (e.key === 'ArrowUp' ? -1 : 1)); }
			});
		}
		function drawMembers() {
			const t = team();
			count.textContent = 'Players · ' + Math.min(t.members.length, event.team_size) + ' of ' + event.team_size +
				(reserves() ? ' · Reserves ' + Math.max(0, t.members.length - event.team_size) + ' of ' + reserves() : '');
			members.replaceChildren(...t.members.map((m, i) => {
				const reserve = i >= event.team_size;
				const row = personRow('mg-official mg-member' + (reserve ? ' is-reserve' : ''), face(m.avatar_path, m.display_name), m.display_name,
					[reserve ? 'Reserve' : '', personSub(m)].filter(Boolean).join(' · '));
				const handle = node('button', 'mg-drag');
				handle.type = 'button';
				handle.dataset.noDots = '';
				handle.setAttribute('aria-label', 'Move ' + m.display_name + ', number ' + (i + 1) + ' (arrow keys)');
				handle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
				dragFrom(handle, row, i);
				row.prepend(handle, node('span', 'mg-member-number', String(i + 1)));
				// The captain, the site's switch, kept as it is switched; the box's id
				// is the player's, so the dots stay on it through a redraw
				const capId = 'mg-cap-' + String(m.key).replace(/[^\w-]/g, '');
				const cap = div('<label for="' + capId + '">Captain</label><input type="checkbox" id="' + capId + '">');
				cap.className = 'mg-captain';
				const capBox = cap.querySelector('input');
				capBox.checked = !!m.captain;
				capBox.addEventListener('change', () => {
					if (!change((x) => Object.assign(x, { members: x.members.map((y) => (y.key === m.key ? Object.assign({}, y, { captain: capBox.checked }) : y)) }))) capBox.checked = !capBox.checked;
				});
				row.append(cap);
				const cross = node('button', 'mg-remove');
				cross.type = 'button';
				cross.setAttribute('aria-label', 'Take ' + m.display_name + ' off ' + entryName(t));
				cross.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
				cross.addEventListener('click', () => {
					if (!change((x) => Object.assign(x, { members: x.members.filter((y) => y.key !== m.key) }))) return;
					TDC.status(cardEls.status, '', '');
					TDC.cardResize(cardDlg, drawMembers);
				});
				row.append(cross);
				return row;
			}));
		}
		personSearch(search, results, (c) => { chosen = c; add.disabled = false; add.focus(); }, waitingPlayers);
		search.addEventListener('input', () => { chosen = null; add.disabled = true; });
		const joined = () => {
			chosen = null;
			search.value = '';
			add.disabled = true;
			TDC.status(cardEls.status, '', '');
			results.replaceChildren();
			TDC.cardResize(cardDlg, drawMembers);
			search.focus();
		};
		add.addEventListener('click', () => {
			if (!chosen) { TDC.status(cardEls.status, 'Search for a player and choose them first.', ''); return; }
			if (team().members.length >= room()) { TDC.status(cardEls.status, entryName(team()) + ' is full (' + event.team_size + ' players' + (reserves() ? ' and ' + reserves() + (reserves() === 1 ? ' reserve' : ' reserves') : '') + ').', ''); return; }
			const c = chosen;
			if (c.waiting) {
				// One waiting for a team moves onto it: their own entry goes
				const w = c.waiting, person = { key: w.key, player_id: w.player_id, walk_in: w.walk_in, display_name: w.display_name, full_name: w.full_name, avatar_path: w.avatar_path, rating: w.rating };
				if (!commit(withEntries((list) => list.filter((e) => e.key !== w.key).map((e) => (e.key === key ? Object.assign({}, e, { members: e.members.concat(person) }) : e))), cardEls.status)) return;
				drawEntities();
				cardEls.title.textContent = entryName(team());
				joined();
				return;
			}
			const at = whereIs(c);
			if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			makePerson(c, add, (person) => { if (change((t) => Object.assign(t, { members: t.members.concat(person) }))) joined(); });
		});
		drawMembers();
		page.append(entryControls(key, from));
		page.tdcBack = () => { keepName(); turnCard(STATUS_NAME[from], listPage(from), -1); };
		return page;
	}

	// A team's picture, slid to from its screen (UV, 4 Dec: "like we do for the
	// event pic"): the event picture card's controls (pictureCard): the picture as
	// it shows, Choose a picture (Change the picture once there is one) and
	// Remove, prepared the same way (square, 512px, re-encoded, its location data
	// gone); kept as soon as it is chosen or removed, as everything about a team
	// is (UV, 4 Dec: "Yes, kept at once"; DECISIONS 4 Dec, "A tournament's
	// entries are kept at once").
	// Back returns to the team.
	function teamPicturePage(key, from) {
		const page = div('<div class="mg-card-preview mg-team-preview"></div><div class="mg-card-row">' +
			'<button type="button" class="btn btn-secondary btn-sm"></button>' +
			'<button type="button" class="btn btn-danger btn-sm" data-no-dots>Remove</button></div>' +
			'<input type="file" accept="image/*" hidden>');
		const preview = page.querySelector('.mg-card-preview'), [choose, remove] = page.querySelectorAll('button');
		const file = page.querySelector('input');
		const show = () => {
			const t = entryByKey(key);
			preview.replaceChildren(teamFace(t));
			choose.textContent = t.picture ? 'Change the picture' : 'Choose a picture';
			remove.hidden = !t.picture;
		};
		const put = (picture) => {
			if (!commit(withEntries((list) => list.map((e) => (e.key === key ? Object.assign({}, e, { picture }) : e))), cardEls.status)) return;
			drawEntities();
			show();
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
				put(await new Promise((done, fail) => {
					const r = new FileReader();
					r.onload = () => done(r.result);
					r.onerror = () => fail(r.error);
					r.readAsDataURL(blob);
				}));
			} catch (e) {
				TDC.error(AREA, 'the picture could not be read.', e, cardEls.status);
			}
		})(), cardEls.status));
		remove.addEventListener('click', () => put(null));
		show();
		page.tdcBack = () => turnCard(entryName(entryByKey(key)), teamPage(key, from), -1);
		return page;
	}

	// The team size (UV, 4 Dec: "Convert team size to a card"): a card in the row
	// with the win condition, discipline and format (drawRules), showing two
	// people with a line between them for one a side, X:X for a team (UV, 4 Dec:
	// "instead of \"1 vs 1\", Use: playerIcon | playerIcon / then for teams, you
	// will show X:X"; sizePicture). Its pop-up card: "Team size options in pop-up
	// should be 1 vs 1 and then X vs X with a numeric input to define X": the two
	// as buttons, the chosen one a green line round it, one the pointer is over
	// grey, as the discipline cards; a tap on X vs X shows the site's stepper for
	// X (TDCMatchDef's team_size, 2 to its 10; 2 to start, Claude's), the button
	// still reading "X vs X" (UV, 4 Dec: "Option will remain \"X vs X\" in the
	// pop-up"), and the card on the page shows the number once saved. Kept on
	// Save. The page's card in the body face, large (UV, 4 Dec: "Use normal font
	// (but keep large) for text in cards on page"), a two-digit X:X smaller to
	// fit its card (Claude's).
	// How a side plays and its reserves (UV, 4 Dec: "Sides or how a team plays
	// together will be a setting in team-size pop-up. Here, we will show:
	// Singles, Doubles, Scotch Doubles"; "Reserve limit should be set in team
	// size pop-up"): under X, at 2 vs 2 only the three, as buttons as 1 vs 1 and
	// X vs X are; a bigger team plays singles frames (UV, 4 Dec, on the panel),
	// and one a side is singles. Doubles and scotch doubles are the design's
	// together (§1, both players in every frame), told apart here. Then the
	// reserves, 0 to RESERVES_MAX (the design's max_reserves), for a team only.
	const TEAM_MIN = 2;
	const PLAY = { singles: 'Singles', doubles: 'Doubles', scotch_doubles: 'Scotch Doubles' };
	const RESERVES_MAX = 10;
	const sizePicture = (n) => (n === 1
		? '<span class="mg-rule-pair">' + ring('user') + '<span class="mg-rule-bar"></span>' + ring('user') + '</span>'
		: '<span class="mg-rule-number' + (n >= 10 ? ' is-wide' : '') + '">' + n + ':' + n + '</span>');
	function teamCard() {
		let picked = event.team_size;
		let x = picked > 1 ? picked : TEAM_MIN;
		const body = div('<div class="mg-sizes">' +
			'<button type="button" class="mg-size" data-size="one" data-no-dots>' + vs(1) + '</button>' +
			'<button type="button" class="mg-size" data-size="team" data-no-dots>X vs X</button></div>' +
			'<div class="field mg-size-x" hidden><label for="mg-team-x">Players a side</label>' +
			'<input type="number" id="mg-team-x" min="' + TEAM_MIN + '" max="' + TEAM_SIZE.max + '" step="1" inputmode="numeric"></div>' +
			'<div class="mg-play" hidden><p class="mg-play-name">How a side plays</p><div class="mg-sizes mg-plays">' +
			Object.entries(PLAY).map(([key, name]) => '<button type="button" class="mg-size" data-play="' + key + '" data-no-dots>' + name + '</button>').join('') + '</div></div>' +
			'<div class="field mg-size-x mg-reserves" hidden><label for="mg-team-r">Reserves</label>' +
			'<input type="number" id="mg-team-r" min="0" max="' + RESERVES_MAX + '" step="1" inputmode="numeric"></div>');
		const one = body.querySelector('[data-size="one"]'), team = body.querySelector('[data-size="team"]');
		const xBox = body.querySelector('.mg-size-x'), input = body.querySelector('#mg-team-x');
		const playBox = body.querySelector('.mg-play'), rBox = body.querySelector('.mg-reserves'), rIn = body.querySelector('#mg-team-r');
		let play = PLAY[event.play] ? event.play : 'singles';
		input.value = String(x);
		rIn.value = String(Number.isInteger(event.max_reserves) && event.max_reserves >= 0 && event.max_reserves <= RESERVES_MAX ? event.max_reserves : 0);
		body.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => { play = b.dataset.play; mark(); }));
		const mark = () => TDC.cardResize(cardDlg, () => {   // the card's height follows what shows
			[[one, picked === 1], [team, picked > 1]].forEach(([b, on]) => {
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
			xBox.hidden = picked === 1;
			rBox.hidden = picked === 1;
			playBox.hidden = picked !== 2;
			body.querySelectorAll('[data-play]').forEach((b) => {
				const on = b.dataset.play === play;
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
		});
		one.addEventListener('click', () => { picked = 1; mark(); });
		team.addEventListener('click', () => { picked = x; mark(); input.focus(); });
		input.addEventListener('input', () => {
			const n = Number(input.value);
			if (!Number.isInteger(n) || n < TEAM_MIN || n > TEAM_SIZE.max) return;
			x = n;
			if (picked > 1) picked = n;
			mark();
		});
		mark();
		openCard(LABEL.team, body, () => {
			const r = picked > 1 ? Number(rIn.value) : 0;
			if (!Number.isInteger(r) || r < 0 || r > RESERVES_MAX) { TDC.status(cardEls.status, 'Reserves is a whole number from 0 to ' + RESERVES_MAX + '.', ''); return false; }
			if (!commit({ team_size: picked, play: picked === 2 ? play : 'singles', max_reserves: r }, cardEls.status)) return false;
			drawRules();
		});
	}

	/* ---------- The match settings (UV, 4 Dec) ----------
	   "Below the players section, create a new full-width card for match
	   settings. Since the match settings may vary from round to round and may be
	   set per match, we will use the basic bracket view that we already set
	   before. For elimination style tournaments, we will show the bracket. In
	   each match card, we show win condition as set. For TD, they can click on a
	   card and change settings for a round or match by hand. pop-up should have
	   controls to reset to default and should only save via save button. Here,
	   we will show round headings as set by the default draw (based on number of
	   confirmed players). TD should also be able to click on a round heading to
	   set win condition, etc. for a whole round."

	   The card the page's width, a grey line round it, as the players card; on
	   the page as a player sees it. Single elimination: the default draw for the
	   confirmed sides (a team is one side; a player waiting for a team is none),
	   a draw of the next power of two and of two at least, so the Final alone
	   until a third side confirms (UV, 4 Dec), its byes on the top seeds as
	   private.tdc_bracket_order lays them (docs/systems/tournaments.md), drawn as
	   the format preview draws a knockout (grey boxes, rounded lines; Claude's
	   sizes), sideways scrolling when wider than the phone. Each round headed
	   with its name as the bracket names it (tournament-bracket.js, roundNames),
	   the first round's with "(Prelim)" after it when the draw has byes (UV,
	   4 Dec, ui-list item 90). A match box shows its win condition; a bye's says
	   Bye and opens nothing (Claude's: a bye has no match to play). Two byes
	   feeding the same match have no boxes and no lines (UV, 4 Dec: "only remove
	   byes when both previous matches are byes"), their places left empty so
	   the bracket stays in line. Round robin
	   and Swiss: a row for each of their rounds, no bracket (Claude's, put to
	   UV); double elimination and groups then knockout: not yet.

	   A tap on a match or a round's heading opens its card: the win condition's
	   controls (winControls) and Reset to default, kept only on Save. A match's
	   setting is its own, else its round's, else the tournament's; Reset puts a
	   match back to its round's and a round back to the tournament's (UV, 4 Dec),
	   and a setting the same as the one it falls back to is not kept. A round's
	   own setting leaves alone the matches in it that have their own (Claude's).
	   What differs from the tournament's is green: a match's words, a round's
	   heading (UV, 4 Dec). Kept on the dummy tournament as round_rules and
	   match_rules ({ win_type, target, minutes }), a round's key k and its
	   rounds to the final (k1 the final) or r and its number, a match's its
	   round's, a dash and its place from the top (0 first). Settings for a single
	   match are a level below design §5's rounds (docs/design/competitions.md). */
	const ROUND_NAME = { 1: 'Final', 2: 'Semi-finals', 3: 'Quarter-finals' };   // by rounds to the final, the final counted (tournament-bracket.js, LADDER)
	const ROW_ROUNDS = {   // a format with rounds and no bracket: how many for c sides (Claude's: a round robin's c - 1, or c when odd; Swiss to one unbeaten)
		round_robin: (c) => Math.max(1, c % 2 ? c : c - 1),
		swiss: (c) => Math.max(1, Math.ceil(Math.log2(Math.max(2, c))))
	};
	const ruleOfEvent = () => ({ win_type: event.win_type, target: event.target, minutes: event.minutes });
	const ruleOnly = (r) => ({ win_type: r.win_type, target: r.target, minutes: r.minutes });
	const sameRule = (a, b) => a.win_type === b.win_type && (!!NUMBERLESS[a.win_type] || a.target === b.target) && (a.win_type !== 'timed' || a.minutes === b.minutes);
	const okRule = (r) => !!r && !!TDCMatchDef.WIN_CONDITION[r.win_type] && Number.isInteger(r.target) && r.target >= FRAMES_MIN && r.target <= FRAMES_MAX &&
		Number.isInteger(r.minutes) && r.minutes >= CLOCK_MIN && r.minutes <= CLOCK_MAX;
	function rulesOf(which) {
		if (!event[which] || typeof event[which] !== 'object' || Array.isArray(event[which])) event[which] = {};
		return event[which];
	}
	const roundRule = (rk) => { const r = rulesOf('round_rules')[rk]; return okRule(r) ? ruleOnly(r) : ruleOfEvent(); };
	const matchRule = (rk, i) => { const r = rulesOf('match_rules')[rk + '-' + i]; return okRule(r) ? ruleOnly(r) : roundRule(rk); };
	// A rule in a few words: its name and frames ("Race to 5"), a timed match's
	// minutes, and its race under them (more: a second line, or null)
	function ruleWords(r) {
		const name = TDCMatchDef.WIN_CONDITION[r.win_type];
		if (NUMBERLESS[r.win_type]) return { main: name, more: null };
		if (r.win_type === 'timed') return { main: name + ' · ' + r.minutes + 'm', more: r.target ? TDCMatchDef.WIN_CONDITION.race_to + ' ' + r.target : null };
		return { main: name + ' ' + (r.target || '–'), more: null };
	}
	const ruleSaid = (r) => { const w = ruleWords(r); return w.main + (w.more ? ', ' + w.more : ''); };
	const sidesConfirmed = () => entriesOf().filter((e) => e.status === 'confirmed' && (isTeam(e) || event.team_size === 1)).length;
	// The standard draw sheet for a draw of size, seed by place, as
	// private.tdc_bracket_order makes it: at each doubling each seed beside the
	// one completing the new size (8: 1 8 4 5 2 7 3 6)
	function drawSheet(size) {
		let s = [1];
		while (s.length < size) { const n = 2 * s.length; s = s.flatMap((x) => [x, n + 1 - x]); }
		return s;
	}
	function roundHead(rk, name) {
		const b = node('button', 'mg-round-head' + (sameRule(roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), name);
		b.type = 'button';
		b.dataset.noDots = '';   // a tap waits on nothing
		b.setAttribute('aria-label', name + ': ' + ruleSaid(roundRule(rk)) + '. Set the whole round');
		b.addEventListener('click', () => ruleCard(name, roundRule(rk), ruleOfEvent(), (r) => keepRule('round_rules', rk, r, ruleOfEvent())));
		return b;
	}
	function matchBox(rk, i, roundName) {
		const r = matchRule(rk, i), w = ruleWords(r), title = roundName + ' · Match ' + (i + 1);   // the number kept with its word
		const b = node('button', 'mg-match' + (sameRule(r, ruleOfEvent()) ? '' : ' is-own'));
		b.type = 'button';
		b.dataset.noDots = '';
		b.append(node('span', 'mg-match-main', w.main));
		if (w.more) b.append(node('span', 'mg-match-more', w.more));
		b.setAttribute('aria-label', title + ': ' + ruleSaid(r));
		b.addEventListener('click', () => ruleCard(title, matchRule(rk, i), roundRule(rk), (x) => keepRule('match_rules', rk + '-' + i, x, roundRule(rk))));
		return b;
	}
	// Single elimination for c confirmed sides: a heading and a column of
	// matches for each round, the matches in pairs, each pair's lines meeting and
	// going on to the match they feed (sandbox.css)
	function bracketOf(c) {
		const size = Math.max(2, 2 ** Math.ceil(Math.log2(Math.max(c, 1))));
		const rounds = Math.log2(size), sheet = drawSheet(size), byes = c < size && rounds > 1;
		const grid = node('div', 'mg-bracket');
		const isBye = (i) => byes && (sheet[2 * i] > c || sheet[2 * i + 1] > c);   // a first-round match
		const bothByes = (p) => isBye(2 * p) && isBye(2 * p + 1);   // the two feeding the second round's match p
		grid.style.setProperty('--mg-rounds', rounds);
		for (let r = 0; r < rounds; r++) {
			const f = rounds - r, rk = 'k' + f, count = size >> (r + 1);
			const name = (ROUND_NAME[f] || 'Last ' + 2 ** f) + (r === 0 && byes ? ' (Prelim)' : '');
			const head = roundHead(rk, name), col = node('div', r ? 'mg-round is-fed' : 'mg-round');
			head.style.gridColumn = col.style.gridColumn = String(r + 1);
			for (let p = 0; p < Math.ceil(count / 2); p++) {
				const gone = r === 0 && bothByes(p);
				const pair = node('div', count > 1 ? (gone ? 'mg-pair is-gone' : 'mg-pair') : 'mg-pair is-final');
				for (let i = 2 * p; i < Math.min(count, 2 * p + 2); i++) {
					const slotBox = node('div', gone ? 'mg-slot is-gone' : r === 1 && bothByes(i) ? 'mg-slot is-unfed' : 'mg-slot');
					if (!gone) slotBox.append(r === 0 && isBye(i) ? node('div', 'mg-match is-bye', 'Bye') : matchBox(rk, i, name));
					pair.append(slotBox);
				}
				col.append(pair);
			}
			grid.append(head, col);
		}
		return grid;
	}
	// Round robin or Swiss: a row for each round, its heading and its setting
	function roundRows(n) {
		const list = node('div', 'mg-round-rows');
		for (let k = 1; k <= n; k++) {
			const rk = 'r' + k, row = node('div', 'mg-round-row'), w = ruleWords(roundRule(rk));
			row.append(roundHead(rk, 'Round ' + k), node('span', 'mg-round-rule' + (sameRule(roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), w.main + (w.more ? ' · ' + w.more : '')));
			list.append(row);
		}
		return list;
	}
	function drawMatches() {
		const box = document.getElementById('mg-matches'), c = sidesConfirmed();
		if (event.format === 'single_elimination') box.replaceChildren(bracketOf(c));
		else if (ROW_ROUNDS[event.format]) box.replaceChildren(roundRows(ROW_ROUNDS[event.format](c)));
		else box.replaceChildren(node('p', 'mg-matches-none', 'Match settings for ' + FORMAT[event.format].toLowerCase() + ' are not here yet.'));
	}
	// Redrawn whenever what it is drawn from changes: the win condition, the
	// format, the team size, the confirmed players
	function redrawMatches() {
		try { drawMatches(); }
		catch (e) { TDC.error(AREA, 'the match settings could not be drawn.', e, statusEl); }
	}
	// A round's or a match's card: its controls from start, Reset to default
	// putting them back to fallback, nothing kept until Save (keepIt(rule))
	function ruleCard(title, start, fallback, keepIt) {
		const c = winControls(start);
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to default');
		reset.type = 'button';
		reset.dataset.noDots = '';   // only the controls move; nothing is kept
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		c.body.append(row);
		openCard(title, c.body, () => {
			const changes = c.read();
			if (!changes) return false;
			if (!keepIt(ruleOnly(Object.assign({}, start, changes)))) return false;
			redrawMatches();
		});
	}
	// A round's or a match's own setting kept, or cleared when it is the one it falls back to
	function keepRule(which, key, rule, fallback) {
		const all = Object.assign({}, rulesOf(which));
		if (sameRule(rule, fallback)) delete all[key];
		else all[key] = rule;
		return commit({ [which]: all }, cardEls.status);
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
	const PLACED = ['.mg-head', '.mg-id', '.mg-pic', '.mg-status', '.mg-event', '.mg-series', '.mg-when', '.mg-venue', '.mg-directors', '.mg-qr'];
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
		// The picture as large as the baulk area allows, the status badge under it
		// (UV, 4 Dec: "Status badge should live in the event picture column in the
		// banner (below event pic)"), the two in the area's middle; held in the
		// words' box, so placed from it
		const st = q$('.mg-status');
		put(st, b.left - left, 0, b.width);   // the area's whole width, cushion to baulk line: a phone's is narrow
		const sh = st.offsetHeight, sg = sh ? GAP / 2 : 0;
		const ph = Math.max(0, Math.min(b.height - 2 * GAP - sh - sg, (b.width - 2 * GAP) / SHIELD));
		const picTop = b.top + (b.height - ph - sg - sh) / 2 - (bed.top + GAP);
		put(pic, b.left + (b.width - ph * SHIELD) / 2 - left, picTop, ph * SHIELD, ph);
		st.style.top = picTop + ph + sg + 'px';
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
		try { drawRules(); }
		catch (e) { TDC.error(AREA, 'the win condition, discipline and format could not be drawn.', e, statusEl); }
		try { drawEntities(); }
		catch (e) { TDC.error(AREA, 'the players and teams could not be drawn.', e, statusEl); }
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
					if (at('.mg-status')) statusCard();
					else if (at('.mg-pic')) pictureCard();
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
