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
		max_entries: null, entry_fee: 0, entry_mode: 'td_only', listed: false, progression: 'automatic', auto_start: true, play: 'singles', max_reserves: 0, status: 'auto' };
	const FRESH = JSON.parse(JSON.stringify(event));   // a new tournament, as Delete leaves the page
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
		// Under way (or finished), the players become standings (UV, 4 Dec: "When
		// an \"event\" is marked as \"started\", we should convert the players
		// section to standings rather than hiding the section completely"); drawn
		// again here when that changes, and after every change of the draw
		// (redrawMatches) while they show
		if (standingsNow() !== shownStandings) { try { drawLists(); } catch (e) { TDC.error(AREA, 'the players could not be drawn.', e, statusEl); } }
		relayBanner();
	}
	// A card's change onto the tournament, kept and shown; false (the card stays
	// up) if it could not be kept
	function commit(changes, statusTo) {
		if (viewing) { TDC.status(statusTo, 'This is an earlier tournament, shown as it was. Go back to the current one to change anything.', ''); return false; }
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
			'<div class="hint">A tournament played again and again, such as every Friday. Once this one is finished, Make the next one appears here: every setting carried over and nobody entered. History lists the earlier ones.</div></div>');
		const input = body.querySelector('#mg-season');
		const box = body.querySelector('#mg-recurring');
		input.value = event.season || '';
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		box.checked = !!event.recurring;
		const series = seriesBox();
		if (series) body.append(series);
		openCard(LABEL.series, body, () => commit({ season: input.value.trim(), recurring: box.checked }, cardEls.status));
		input.focus();
	}
	/* ---------- The series, without leaving the page (UV, 4 Dec: "We need to
	   come up with a solution that doesn't require user to leave page"; then
	   "Build it", Claude's suggestions) ----------
	   On the Season name card, under Recurring (the series' own setting, so
	   its card): Make the next one, once this one is Finished: the next
	   tournament in place, every setting carried over (its date a week on),
	   nobody entered, no draw, this one gone to History; then History, the
	   series' earlier tournaments, each its date and winner, a tap showing it
	   in place, read only, a line at the top going back to the current one. On
	   the Status card's foot, Delete this tournament: asked, then the page a
	   new, empty one (History kept). Kept in this browser: the earlier ones in
	   HISTORY_STORE, as the live series' tournaments are (RD1, 3 Dec). */
	const HISTORY_STORE = 'tdc.sandbox.create.history';
	let viewing = null;   // the current tournament, put aside while an earlier one shows
	const copyOf = (o) => JSON.parse(JSON.stringify(o));
	function readHistory() {
		try { const h = JSON.parse(localStorage.getItem(HISTORY_STORE) || '[]'); return Array.isArray(h) ? h : []; }
		catch (e) { TDC.error(AREA, 'the earlier tournaments kept in this browser could not be read.', e, statusEl); return []; }
	}
	function keepHistory(list, statusTo) {
		try { localStorage.setItem(HISTORY_STORE, JSON.stringify(list)); return true; }
		catch (e) { TDC.error(AREA, 'the earlier tournaments could not be kept in this browser.', e, statusTo); return false; }
	}
	// The tournament on the page replaced by another, every part drawn again
	function replaceEvent(next) {
		for (const k of Object.keys(event)) delete event[k];
		Object.assign(event, copyOf(next));
	}
	function drawAll() {
		shownStandings = null;
		try { drawRules(); } catch (e) { TDC.error(AREA, 'the win condition, discipline and format could not be drawn.', e, statusEl); }
		try { drawEntities(); } catch (e) { TDC.error(AREA, 'the players and teams could not be drawn.', e, statusEl); }
		try { drawPic(); drawDetails(); } catch (e) { TDC.error(AREA, 'the banner could not be drawn.', e, statusEl); }
		drawViewing();
	}
	const dayWords = (date) => { const d = date ? dateOf(date) : null; return d && !isNaN(d) ? d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' }) : 'No date set'; };
	// Who won: the winner of the match that ends the draw, else the table's top (points, then frames)
	function winnerName() {
		for (const mk of SRC.keys()) {
			const m = SRC.get(mk);
			if (m.rk.startsWith(tablePrefix()) || m.rk === 'tp' || m.rk.startsWith('p') || fedBy(mk).length) continue;
			const o = outcome(mk);
			if (o.done && o.winner.key && entryByKey(o.winner.key)) return entryName(entryByKey(o.winner.key));
		}
		if (!isTable()) return null;
		const tally = new Map();
		for (const mk of SRC.keys()) {
			const sd = sidesOf(mk), r = resultOf(mk, sd);
			if (!settledResult(r)) continue;
			const win = r.award || (r.home > r.away ? 'home' : r.away > r.home ? 'away' : null);
			sd.forEach((x, j) => { if (!x.key) return; const t = tally.get(x.key) || { pts: 0, diff: 0 }; const me = j ? 'away' : 'home';
				t.pts += win === me ? 3 : win ? 0 : 1; t.diff += r.award ? 0 : r[me] - r[me === 'home' ? 'away' : 'home']; tally.set(x.key, t); });
		}
		const top = [...tally.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].diff - a[1].diff)[0];
		return top && entryByKey(top[0]) ? entryName(entryByKey(top[0])) : null;
	}
	function seriesBox() {
		if (viewing) return null;
		const earlier = readHistory();
		const nextOk = event.recurring && statusNow() === 'complete';
		if (!nextOk && !earlier.length) return null;
		const box = node('div', 'mg-series-box');
		if (nextOk) {
			const next = node('button', 'btn btn-secondary mg-next', 'Make the next one');
			next.type = 'button';
			next.dataset.noDots = '';
			next.addEventListener('click', () => {
				if (!confirm('Make the next tournament in this series?\n\nEvery setting is carried over and nobody is entered. This one goes to History.')) return;
				const done = Object.assign(copyOf(event), { archived_at: Date.now(), winner: winnerName() });
				const d = event.date ? dateOf(event.date) : null;
				let date = '';
				if (d && !isNaN(d)) { d.setDate(d.getDate() + 7); date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
				const fresh = Object.assign(copyOf(event), { date, entries: [], draw: null, results: {}, status: 'auto' });
				if (!keepHistory([done].concat(earlier), cardEls.status)) return;
				replaceEvent(fresh);
				if (!keep(cardEls.status)) return;
				TDC.cardClose(cardDlg);
				drawAll();
				TDC.status(statusEl, 'The next tournament is ready: every setting carried over, nobody entered yet. The last one is in History.', 'success');
			});
			box.append(next);
		}
		if (earlier.length) {
			box.append(node('p', 'mg-entry-group-name', 'History'));
			earlier.forEach((h, i) => {
				const row = personRow('button', picBox(h.picture, ''), dayWords(h.date), h.winner ? 'Won by ' + h.winner : 'No winner');
				row.addEventListener('click', () => {
					viewing = copyOf(event);
					replaceEvent(earlier[i]);
					TDC.status(statusEl, '', '');
					TDC.cardClose(cardDlg);
					drawAll();
					window.scrollTo({ top: 0, behavior: lessMotion() ? 'auto' : 'smooth' });
				});
				box.append(row);
			});
		}
		return box;
	}
	// The line over the page while an earlier one shows
	function drawViewing() {
		let line = document.getElementById('mg-viewing');
		if (!line) {
			line = node('div', 'mg-viewing');
			line.id = 'mg-viewing';
			statusEl.after(line);
		}
		line.hidden = !viewing;
		if (!viewing) { line.replaceChildren(); return; }
		const back = node('button', 'btn btn-secondary btn-sm', 'Back to the current one');
		back.type = 'button';
		back.dataset.noDots = '';
		back.addEventListener('click', () => {
			replaceEvent(viewing);
			viewing = null;
			TDC.status(statusEl, '', '');
			drawAll();
		});
		line.replaceChildren(node('span', 'mg-viewing-said', dayWords(event.date) + ' · an earlier tournament, as it was'), back);
	}
	// The date and time (UV, 4 Dec: "Add a text element to the banner for date and
	// time. Clicking should bring up a card with a calender, date selector and
	// time input"): a month of the site's calendar (league.css, .cal: a week from
	// Monday, today underlined), arrows either side of its name, no pill round them (sandbox.css),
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
		// Under them the tables in use (UV, 4 Dec: tables on the Venues card, as
		// tables belong to a venue), the live Tables page's words: at the first
		// venue listed, "1-8" or "1-6, 9"; none without a venue
		const body = div('<div class="field"><label for="mg-venues-search" class="visually-hidden">' + LABEL.venue + '</label><div id="mg-venues"></div>' +
			'<div class="hint">Where it is played: as many as you like, or none, from the venues you own or run. Listing a venue gives its staff no say in the tournament.</div></div>' +
			'<div class="field"><label for="mg-tables">Tables in use</label><input type="text" id="mg-tables" inputmode="numeric" autocomplete="off" placeholder="1-8">' +
			'<div class="hint">At the first venue listed, as 1-8 or 1-6, 9. Each match is given the first free table once both its players are known.</div></div>');
		const root = body.querySelector('#mg-venues'), tablesIn = body.querySelector('#mg-tables');
		tablesIn.value = formatTables(tablesOf());
		const picker = TDCVenuePicker.create(root, AREA, cardEls.status);
		let ready = false;
		openCard(LABEL.venue, body, () => {
			if (!ready) return notReady('the venues');
			const t = parseTables(tablesIn.value), venues = picker.chosen();
			if (t.error) { TDC.status(cardEls.status, t.error, ''); return false; }
			if (t.list.length && !venues.length) { TDC.status(cardEls.status, 'Tables belong to a venue, and this tournament is not played at one yet. Choose where it is played first.', ''); return false; }
			if (!commit({ venues, tables: t.list }, cardEls.status)) return false;
			redrawMatches();
		});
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
	const workedOut = () => (playStarted() ? 'in_progress' : Array.isArray(event.entries) && event.entries.some((e) => e.status !== 'withdrawn') ? 'open' : 'draft');   // a match started: under way, as the live draw's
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
		if (!viewing) {
			const del = node('button', 'btn btn-danger btn-sm mg-delete', 'Delete this tournament');
			del.type = 'button';
			del.dataset.noDots = '';
			del.addEventListener('click', () => {
				if (!confirm('Delete this tournament?\n\nIts settings, players, draw and scores go, and it cannot be brought back. The series\u2019 earlier tournaments stay in History.')) return;
				replaceEvent(FRESH);
				if (!keep(cardEls.status)) return;
				TDC.cardClose(cardDlg);
				drawAll();
				TDC.status(statusEl, 'Deleted. This is a new, empty tournament.', 'success');
			});
			body.append(del);
		}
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
		if (key === 'free_play') return WIN_HEAD.map((h, i) => i ? INF_CELL : NONE_CELL);   // no frames set, so none in its column (UV, 4 Dec: "free play should not have the infinity in the frames column")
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
		groups_knockout: 'Groups then knockout'
		// swiss: 'Swiss', off the list for now (UV, 4 Dec: "Ignore swiss for now. I
		// don't even know how it works. Remove from the options list for now");
		// its drawing below is kept for when it comes back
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
	// Whether a match starts by itself once both its players are known (UV,
	// 4 Dec: "The matches start on their own setting should also be in the
	// format card pop-up"): the live draw's rule of 2 Dec (tournaments.md, "A
	// match starts when a result gives it both players"), there always on with
	// winners advancing automatically, here a switch, on by default (Claude's),
	// and wider (arrivals).
	// Shown only with winners advancing automatically: under manual nothing
	// starts by itself on the live site.
	const autoStart = () => event.progression !== 'manual' && event.auto_start !== false;
	// Each format's own settings, as Settings › Format has them (tournament
	// settings.html, tournament-settings.js hints), on this card as every
	// setting is on the card of what it changes (UV, 4 Dec: "Include all formats
	// in the implementation"; design in-place-editing.md §1.4): third place for a
	// single knockout; how often each pair meets; the groups and how many come
	// through; a table's top players into a knockout; Swiss rounds; the
	// knockout's own format; the grand-final reset for a double knockout. Words
	// and limits the live page's. A blank number is the live page's default:
	// a group for every four players, no knockout, enough Swiss rounds.
	const KO_FORMAT = { single_elimination: 'Single elimination', double_elimination: 'Double elimination' };
	const MEETINGS = { 1: 'Once', 2: 'Twice (home and away)', 3: 'Three times', 4: 'Four times' };
	// How a double knockout ends (UV, 4 Dec: "user should specify: plate event or grand final which will dictate how the brackets are handled"; the Plate for the first round's losers, UV on the panel). Not on the live site yet.
	const FINISH = { grand_final: 'Double Life', plate: 'Plate' };   // UV, 4 Dec: "Grand final should be renamed to \"Double Life\""
	const LIMIT = { groups: [2, 32], through: [1, 16], knockout_top: [0, 64], swiss_rounds: [1, 20] };
	function formatOptions() {   // the kept ones, put right when kept by an earlier look of the page
		const int = (v, key) => (Number.isInteger(v) && v >= LIMIT[key][0] && v <= LIMIT[key][1] ? v : null);
		return {
			third_place: event.third_place === true,
			grand_final_reset: event.grand_final_reset === true,
			meetings: MEETINGS[event.meetings] ? Number(event.meetings) : 1,
			groups: int(event.groups, 'groups'),
			through: int(event.through, 'through') || 2,
			knockout_top: int(event.knockout_top, 'knockout_top') || null,
			swiss_rounds: int(event.swiss_rounds, 'swiss_rounds'),
			knockout_format: KO_FORMAT[event.knockout_format] ? event.knockout_format : 'single_elimination',
			de_finish: FINISH[event.de_finish] ? event.de_finish : 'grand_final'
		};
	}
	const OPTION_FIELDS =
		'<div class="field" data-opt="third"><label for="mg-third">Third-place playoff</label><input type="checkbox" id="mg-third"></div>' +
		'<div class="field" data-opt="meetings"><label for="mg-meetings">Each pair meets</label><select id="mg-meetings"></select></div>' +
		'<div class="field" data-opt="groups"><label for="mg-groups">Groups</label><input type="number" id="mg-groups" inputmode="numeric" min="2" max="32" placeholder="One for every four players">' +
			'<div class="hint">Players are shared out by seed: 1 into group A, 2 into B, and back again, so the groups are even.</div></div>' +
		'<div class="field" data-opt="through"><label for="mg-through">Through from each group</label><input type="number" id="mg-through" inputmode="numeric" min="1" max="16"></div>' +
		'<div class="field" data-opt="top"><label for="mg-top">Top players into a knockout</label><input type="number" id="mg-top" inputmode="numeric" min="0" max="64" placeholder="None: the table decides it">' +
			'<div class="hint">Leave blank for no knockout. Otherwise the top players go into a knockout, made on the draw.</div></div>' +
		'<div class="field" data-opt="swiss"><label for="mg-swiss-rounds">Rounds</label><input type="number" id="mg-swiss-rounds" inputmode="numeric" min="1" max="20" placeholder="Enough to find a winner">' +
			'<div class="hint">Leave blank for enough rounds to find a winner (3 for 8 players, 4 for 16).</div></div>' +
		'<div class="field" data-opt="ko"><label for="mg-ko-format">Knockout</label><select id="mg-ko-format"></select></div>' +
		'<div class="field" data-opt="finish"><label for="mg-de-finish">Ends with</label><select id="mg-de-finish"></select>' +
			'<div class="hint">Double Life: the winner of the losers’ side plays the winner of the winners’ side. Plate: the main event is a straight knockout, and the players beaten in its first round play a knockout of their own, the Plate.</div></div>' +
		'<div class="field" data-opt="reset"><label for="mg-gf-reset">Double Life reset</label><input type="checkbox" id="mg-gf-reset">' +
			'<div class="hint">On: if the player from the losers\u2019 side wins the Double Life, they play again, so nobody is out with only one loss. Off: one Double Life decides it.</div></div>';
	// The pop-up card (UV, 4 Dec: "transfer the three sections ... to pop-up
	// cards"): the format in the site's drop-down, then its preview, as the card
	// on the page had them, then the format's own settings, then the
	// progression. Kept on Save, as on every card.
	function formatCard() {
		let picked = event.format;
		const o = formatOptions();
		const card = div('<div class="mg-format-pick"><select id="mg-format-select" aria-label="Format"></select></div>' +
			'<div class="mg-format-body"></div>' + OPTION_FIELDS +
			'<div class="field mg-format-progression"><label for="mg-format-progression">Moving between rounds</label><select id="mg-format-progression"></select>' +
			'<div class="hint">You can always move anybody by hand, in either setting.</div></div>' +
			'<div class="field mg-format-start"><label for="mg-format-start">Matches start on their own</label><input type="checkbox" id="mg-format-start">' +
			'<div class="hint">On: once the first round is started from Run the draw, every match starts as soon as both its players are known, on both sides of a double knockout. Off: you start each match.</div></div>');
		const prog = card.querySelector('#mg-format-progression');
		const startOwn = card.querySelector('#mg-format-start');
		startOwn.checked = event.auto_start !== false;
		const showStart = () => { startOwn.closest('.field').hidden = prog.value === 'manual'; };
		prog.addEventListener('change', showStart);
		showStart();
		prog.append(...Object.entries(PROGRESSION).map(([key, name]) => new Option(name, key, false, key === (PROGRESSION[event.progression] ? event.progression : 'automatic'))));
		card.className = 'mg-format';
		const select = card.querySelector('select'), body = card.querySelector('.mg-format-body');
		select.append(...Object.entries(FORMAT).map(([key, name]) => new Option(name, key, false, key === picked)));
		const q = (sel) => card.querySelector(sel);
		const third = q('#mg-third'), meetings = q('#mg-meetings'), groups = q('#mg-groups'), through = q('#mg-through');
		const top = q('#mg-top'), swiss = q('#mg-swiss-rounds'), ko = q('#mg-ko-format'), reset = q('#mg-gf-reset'), finish = q('#mg-de-finish');
		finish.append(...Object.entries(FINISH).map(([v, name]) => new Option(name, v, false, v === o.de_finish)));
		meetings.append(...Object.entries(MEETINGS).map(([v, name]) => new Option(name, v, false, Number(v) === o.meetings)));
		ko.append(...Object.entries(KO_FORMAT).map(([v, name]) => new Option(name, v, false, v === o.knockout_format)));
		third.checked = o.third_place;
		reset.checked = o.grand_final_reset;
		groups.value = o.groups == null ? '' : String(o.groups);
		through.value = String(o.through);
		top.value = o.knockout_top == null ? '' : String(o.knockout_top);
		swiss.value = o.swiss_rounds == null ? '' : String(o.swiss_rounds);
		// Which show, as the live page's hints() decides it
		const showOptions = () => {
			const f = picked, table = f === 'round_robin' || f === 'groups_knockout' || f === 'swiss';
			const knockout = f === 'groups_knockout' || ((f === 'round_robin' || f === 'swiss') && Number(top.value) > 0);
			const koDouble = knockout && ko.value === 'double_elimination';
			const shown = {
				third: !(f === 'double_elimination' || (table && !knockout) || koDouble),
				meetings: f === 'round_robin' || f === 'groups_knockout',
				groups: f === 'groups_knockout', through: f === 'groups_knockout',
				top: f === 'round_robin' || f === 'swiss', swiss: f === 'swiss',
				ko: knockout, finish: f === 'double_elimination' || koDouble,
				reset: (f === 'double_elimination' || koDouble) && finish.value === 'grand_final'
			};
			card.querySelectorAll('[data-opt]').forEach((fl) => { fl.hidden = !shown[fl.dataset.opt]; });
		};
		const show = () => { body.innerHTML = formatSvg(picked); };
		select.addEventListener('change', () => {
			if (!FORMAT[select.value]) return;
			picked = select.value;
			showOptions();
			try { show(); }
			catch (e) { TDC.error(AREA, 'the format\'s preview could not be drawn.', e, cardEls.status); }
		});
		top.addEventListener('input', showOptions);
		ko.addEventListener('change', showOptions);
		finish.addEventListener('change', showOptions);
		showOptions();
		show();
		// A number field: blank (null) where blank is allowed, else a whole number in its limits
		const numberOf = (input, key, blankOk, name) => {
			const v = input.value.trim();
			if (!v && blankOk) return null;
			const n = Number(v), [lo, hi] = LIMIT[key];
			if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(name + ' must be a whole number from ' + lo + ' to ' + hi + '.');
			return n;
		};
		openCard(LABEL.format, card, () => {
			if (!PROGRESSION[prog.value]) { TDC.status(cardEls.status, 'Choose how winners move between rounds.', ''); return false; }
			let changes;
			try {
				changes = {
					format: picked, progression: prog.value, auto_start: startOwn.checked,
					third_place: third.checked, grand_final_reset: reset.checked,
					meetings: MEETINGS[meetings.value] ? Number(meetings.value) : 1,
					groups: numberOf(groups, 'groups', true, 'Groups'),
					through: numberOf(through, 'through', false, 'Through from each group'),
					knockout_top: numberOf(top, 'knockout_top', true, 'Top players into a knockout') || null,
					swiss_rounds: numberOf(swiss, 'swiss_rounds', true, 'Rounds'),
					knockout_format: KO_FORMAT[ko.value] ? ko.value : 'single_elimination',
					de_finish: FINISH[finish.value] ? finish.value : 'grand_final'
				};
			} catch (e) { TDC.status(cardEls.status, e.message, ''); return false; }
			// A change that makes a different draw clears the draw and every score,
			// asked first (UV, 4 Dec: "We should show a warning when changing formats
			// so user understands entire tournament will be cleared and all scores
			// deleted"); the players and the other settings stay (Claude's)
			const SHAPE = ['format', 'meetings', 'groups', 'through', 'knockout_top', 'swiss_rounds', 'knockout_format', 'de_finish', 'third_place', 'grand_final_reset'];
			const was = formatOptions(), reshaped = changes.format !== event.format || SHAPE.slice(1).some((k) => (changes[k] ?? null) !== (was[k] ?? null));
			if (reshaped && (event.draw || Object.keys(results()).length)) {
				if (!confirm('Change the format?\n\nThe draw is cleared and every score deleted. The players and the other settings stay.')) return false;
				Object.assign(changes, { draw: null, results: {} });
			}
			if (!commit(changes, cardEls.status)) return false;
			drawRules();
			redrawMatches();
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
	   the discipline cards'). A fourth, the team size, its picture over what is chosen ("1 vs 1"): two people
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
			tile('team', sizePicture(event.team_size), vs(event.team_size), LABEL.team + ': ' + vs(event.team_size), teamCard));   // its words what is chosen, as the others' (UV, 4 Dec: "Team size card should show value selected rather than \"team size\"")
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
	   and adding at its foot, an account searched for or walk-ins pasted, kept at once as on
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
	const LISTS = ['interested', 'confirmed'];   // as the page draws them, left to right (UV, 4 Dec: "swap interested and confirmed positions")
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
	// An entry's picture on the page: a player's, the rating a badge on its rim
	// (UV, 4 Dec: "let player rating sit like badge on pic instead (in table
	// rows)"); a team's picture
	// and, once paid, a tick in a badge at its top (UV, 4 Dec: "paid should just
	// add a badge with a tick to a player in the players section")
	function entityFace(p) {
		const picBox = node('span', 'mg-entity-face');
		if (p.paid) {
			const tick = node('span', 'mg-entity-paid');
			tick.setAttribute('role', 'img');
			tick.setAttribute('aria-label', 'Paid');
			tick.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
			picBox.append(tick);
		}
		if (isTeam(p)) picBox.append(teamFace(p));
		else {
			picBox.append(face(p.avatar_path, p.display_name));
			if (ratingText(p.rating)) {
				const badge = node('span', 'mg-entity-badge', ratingText(p.rating));
				badge.setAttribute('aria-label', 'rating ' + ratingText(p.rating));
				picBox.append(badge);
			}
		}
		return picBox;
	}
	// One list on the page: its heading, then a row an entry, or Nobody yet; in
	// the compact view its pictures alone, as many across as fit. The left list
	// is aligned to the line between them and the right one away from it, as a
	// scorecard (side: left or right)
	function listColumn(status, i) {
		const people = listOf(status), side = i === 0 ? 'left' : 'right';
		const col = node('div', 'mg-entity-list');
		col.dataset.list = status;
		col.dataset.side = side;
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
		col.addEventListener('click', () => listCard(status));
		if (compact) {
			const grid = node('ul', 'mg-entity-grid');
			grid.setAttribute('aria-label', STATUS_NAME[status]);
			if (!people.length) grid.append(node('li', 'mg-entity-none', 'Nobody yet'));
			for (const p of people) {
				const cell = node('li', 'mg-entity-cell');
				cell.setAttribute('aria-label', entryName(p) + (!isTeam(p) && ratingText(p.rating) ? ', rating ' + ratingText(p.rating) : '') + (p.paid ? ', paid' : ''));
				cell.append(entityFace(p));
				grid.append(cell);
			}
			col.append(head, grid);
			return col;
		}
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
			const pic = node('td', 'mg-entity-pic');
			pic.append(entityFace(p));
			const cells = [name, pic];   // the picture towards the line between the lists
			tr.append(...(side === 'right' ? cells.reverse() : cells));
			body.append(tr);
		}
		t.append(body);
		col.append(head, t);
		return col;
	}
	// The compact view (UV, 4 Dec: "at the top of the players section, add a
	// centered toggle for compact view. This should show player pics and ratings
	// only and should organize the pics in the space"; "No label on the toggle.
	// Just an icon"), for 64 players on a phone: the site's switch, centred, its
	// knob three lines for the rows and four squares for the pictures, its label
	// for screen readers alone. Anyone may switch it, as it changes how the lists
	// look and nothing in them; kept in this browser, apart from the tournament
	// (Claude's). Built once and put back at each drawing, so a redraw never
	// makes it again under a finger.
	const VIEW_STORE = 'tdc.sandbox.create.compact';
	let compact = false, viewRow = null;
	try { compact = localStorage.getItem(VIEW_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'the compact view kept in this browser could not be read, so the lists show in full.', e, statusEl); }
	function viewSwitch() {
		if (viewRow) return viewRow;
		viewRow = node('div', 'field mg-entity-view');
		viewRow.innerHTML = '<label for="mg-compact" class="visually-hidden">Compact view</label><input type="checkbox" id="mg-compact" data-icon-on="grid" data-icon-off="list">';
		const box = viewRow.querySelector('input');
		box.checked = compact;
		box.addEventListener('change', () => {
			compact = box.checked;
			try { localStorage.setItem(VIEW_STORE, compact ? '1' : '0'); }
			catch (e) { TDC.error(AREA, 'the compact view could not be kept in this browser; it holds until the page is left.', e, statusEl); }
			drawLists();
		});
		return viewRow;
	}
	// The entry button (UV, 4 Dec: "Create a full width button for I'm
	// interested, etc."), full width at the top of the players, as the live
	// poster offers it (tournament-poster.js, renderEntry): none with "I add
	// everybody myself"; Confirm my entry leading where players may confirm
	// themselves, I'm interested under it (plain); once in, Withdraw, and
	// Confirm my entry while interested where that is allowed. Each says on a
	// second line the fee and the places left (UV: "The button will also hold
	// additional information"; a Pay button beside it once payment exists);
	// Confirm my entry not offered once Confirmed is full. Under them, where
	// you stand. Signed out, a tap keeps what was pressed in this browser and
	// opens the sign-in card; signed in again (the card reloads the page) it
	// is done without a second tap (UV: "they should be marked as interested
	// once logged in rather than having to press the button again"). It acts
	// on the signed-in account's own player.
	const ENTER_STORE = 'tdc.sandbox.create.enter';
	const ENTERED = { interested: 'Your name is down. Whoever is running this will confirm entries.', confirmed: 'You are in.', withdrawn: 'You withdrew.' };
	let me = null;   // the signed-in account's player: { player_id, display_name, full_name, avatar_path }, or null
	const fullConfirmed = () => !!event.max_entries && listOf('confirmed').length >= event.max_entries;
	function myEntry() {
		const at = me ? whereIs({ player_id: me.player_id }) : null;
		return at ? at : null;
	}
	function entryRow() {
		const box = node('div', 'mg-enter-box');
		const mode = ENTRY_MODE[event.entry_mode] ? event.entry_mode : 'td_only';
		if (mode === 'td_only') { box.hidden = true; return box; }
		const at = myEntry(), onTeam = at && isTeam(at.entry), st = at ? at.entry.status : null;
		const inIt = st === 'interested' || st === 'confirmed', full = fullConfirmed();
		const info = [event.entry_fee ? event.entry_fee + ' credits' : '',
			event.max_entries ? (full ? 'Full' : (event.max_entries - listOf('confirmed').length) + ' places left') : ''].filter(Boolean).join(' · ');
		const button = (words, to, primary, said) => {
			const b = node('button', 'btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' mg-enter');
			b.type = 'button';
			b.append(node('span', 'mg-enter-word', words));
			if (said) b.append(node('span', 'mg-enter-info', said));
			b.addEventListener('click', () => enterAs(to, b));
			return b;
		};
		const list = [];
		if (!onTeam) {
			if (mode === 'self_confirm' && st !== 'confirmed' && !full) list.push(button('Confirm my entry', 'confirmed', true, info));
			if (!inIt) list.push(button('I’m interested', 'interested', mode !== 'self_confirm', mode === 'self_confirm' && !full ? '' : info));
			if (inIt) list.push(button('Withdraw', 'withdrawn', false, ''));
		}
		box.append(...list);
		const line = onTeam ? 'You are on ' + entryName(at.entry) + '.' : st ? ENTERED[st] + (at.entry.paid ? ' Marked paid.' : '') : '';
		if (line) box.append(node('p', 'hint mg-enter-line', line));
		return box;
	}
	// The signed-in player put down as interested or confirmed, or withdrawn;
	// signed out, kept for after the sign-in
	function enterAs(to, onBox) {
		if (!me) {
			try { sessionStorage.setItem(ENTER_STORE, to); }
			catch (e) { TDC.error(AREA, 'what you pressed could not be kept in this browser, so press it again once signed in.', e, statusEl); }
			TDC.requireSession(AREA);
			return;
		}
		const at = myEntry(), said = { interested: 'You are down as interested.', confirmed: 'You are in.', withdrawn: 'You withdrew.' }[to];
		const done = () => { TDC.status(statusEl, said, 'success'); drawEntities(); };
		if (at) {
			if (isTeam(at.entry) || at.entry.status === to) return;
			// Paid is always confirmed (UV, 4 Dec), so leaving Confirmed takes it off
			if (commit(withEntries((list) => list.map((e) => (e.key === at.entry.key ? Object.assign({}, e, { status: to }, to !== 'confirmed' ? { paid: false } : {}) : e))), statusEl)) done();
			return;
		}
		if (to === 'withdrawn') return;
		makePerson(me, onBox, (person) => {
			if (whereIs(person)) return;   // tapped twice while the rating was read
			if (commit({ entries: entriesOf().concat(Object.assign({ kind: 'player' }, person, { status: to, paid: false })) }, statusEl)) done();
		}, statusEl);
	}
	// Who is signed in, and what they pressed before signing in, done now
	async function readMe() {
		const session = await TDC.getSession(AREA);
		if (!session) return;
		const p = await TDC.getMyPlayer(AREA, session.user.id, statusEl);
		if (!p) return;
		me = { player_id: p.id, display_name: p.display_name, full_name: [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || null, avatar_path: p.avatar_path || null };
		let wanted = null;
		try { wanted = sessionStorage.getItem(ENTER_STORE); sessionStorage.removeItem(ENTER_STORE); }
		catch (e) { TDC.error(AREA, 'what you pressed before signing in could not be read, so press it again.', e, statusEl); }
		drawLists();
		const mode = event.entry_mode;
		if (!wanted || mode === 'td_only' || !ENTRY_MODE[mode] || myEntry()) return;
		// What they pressed, as far as the mode and the places still allow
		const to = wanted === 'confirmed' && mode === 'self_confirm' && !fullConfirmed() ? 'confirmed' : 'interested';
		enterAs(to, document.querySelector('.mg-enter') || document.getElementById('mg-entities'));
	}
	// Standings in place of the lists once the event is under way or finished
	// (UV, 4 Dec), for everybody: rank, the player, played, won, lost and frames
	// won less lost, a table format's drawn and points too (3 a win, 1 a draw,
	// as its tables count); those still in the draw first, then the knocked
	// out, grey; each group by points (a table format) or wins, then frames
	// (Claude's). A tap opens the Confirmed card, where Paid and the buy-ins are.
	const standingsNow = () => statusNow() === 'in_progress' || statusNow() === 'complete';
	let shownStandings = null;
	function standingsView() {
		const keys = DRAWN ? [...new Set(DRAWN.filter(Boolean))] : confirmedSides().map((e) => e.key);
		const st = new Map(keys.map((k, i) => [k, { k, at: i, p: 0, w: 0, d: 0, l: 0, fw: 0, fl: 0, wo: 0 }]));
		const alive = new Set();
		for (const mk of SRC.keys()) {
			const sd = sidesOf(mk), r = resultOf(mk, sd);
			if (!settledResult(r)) { sd.forEach((x) => { if (x.key) alive.add(x.key); }); continue; }
			const h = st.get(sd[0].key), a = st.get(sd[1].key);
			if (!h || !a) continue;
			h.p++; a.p++;
			if (r.award) { (r.award === 'home' ? h : a).w++; (r.award === 'home' ? h : a).wo++; (r.award === 'home' ? a : h).l++; continue; }
			h.fw += r.home; h.fl += r.away; a.fw += r.away; a.fl += r.home;
			if (r.home === r.away) { h.d++; a.d++; } else { (r.home > r.away ? h : a).w++; (r.home > r.away ? a : h).l++; }
		}
		// The winner of a match that leads nowhere (a final) is still in, as the champion
		for (const mk of SRC.keys()) {
			const m = SRC.get(mk);
			if (m.rk.startsWith(tablePrefix()) || m.rk === 'tp' || m.rk.startsWith('p') || fedBy(mk).length) continue;
			const o = outcome(mk);
			if (o.done && o.winner.key) alive.add(o.winner.key);
		}
		// Ranked by the table's columns as the live tables are (TDCStandings.rank:
		// the rank order, ties shared); those still in first
		const o = standingsSet(), cols = o.columns;
		const out = (x) => !(alive.has(x.k) || (isTable() && !playStarted()));
		const listed = [...st.values()].filter((x) => entryByKey(x.k) && (o.out !== 'hide' || !out(x)))
			.map((x) => ({ k: x.k, name: entryName(entryByKey(x.k)), out: out(x), stats: standingStats(x) }));
		const ranked = TDCStandings.rank(listed, cols);
		const rows = ranked.filter((r) => !r.out).concat(ranked.filter((r) => r.out));
		const wrap = node('div', 'mg-entity-sides mg-standings');
		const t = node('table', 'mg-standings-table');
		t.setAttribute('aria-label', 'Standings');
		const thead = node('thead'), hr = node('tr');
		[['#', ''], ['Player', 'mg-standings-who']].concat(cols.map((c) => [c.name, ''])).forEach(([h, cls]) => {
			const th = node('th', cls, h);
			th.scope = 'col';
			hr.append(th);
		});
		thead.append(hr);
		const body = node('tbody');
		if (!rows.length) { const tr = node('tr'), td = node('td', 'mg-entity-none', 'Nobody yet'); td.colSpan = cols.length + 2; tr.append(td); body.append(tr); }
		let place = 0;
		rows.forEach((r, n) => {
			const e = entryByKey(r.k);
			// Level rows share a place, as the live tables show them (1, 2, 2, 4)
			const prev = rows[n - 1];
			place = prev && prev.out === r.out && r.rank != null && prev.rank === r.rank ? place : n + 1;
			const tr = node('tr', r.out ? 'is-out' : '');
			tr.dataset.key = r.k;
			const who = node('td', 'mg-standings-who'), inner = node('span', 'mg-standings-person');
			inner.append(entityFace(e), node('span', 'mg-entity-display', entryName(e)));
			who.append(inner);
			tr.append(node('td', 'mg-standings-rank', String(place)), who,
				...cols.map((c) => node('td', c.rank_priority === 1 ? 'mg-standings-pts' : '', TDCStandings.shown(r.values[c.id], c.decimals))));
			body.append(tr);
		});
		t.append(thead, body);
		const scroll = node('div', 'mg-standings-scroll');
		scroll.append(t);
		wrap.append(node('h3', 'mg-entity-head mg-standings-head', 'Standings'), scroll);
		// A row opens the Confirmed card; anywhere else, the standings' own
		// settings (UV, 4 Dec: "when user clicks on empty area around standings,
		// they should see pop-up with settings for standings (columns, etc.)")
		wrap.addEventListener('click', (ev) => (ev.target.closest('tbody tr[data-key]') ? listCard('confirmed') : standingsCard()));
		return wrap;
	}
	// A row's counts by the live values' keys (scope 'entrant',
	// private.tdc_standing_vars, 20261128233000_round_robin.sql): points 3 a
	// win and 1 a draw, as a tournament's table counts them
	const standingStats = (x) => ({ points: 3 * x.w + x.d, matches_played: x.p, matches_won: x.w, matches_drawn: x.d, matches_lost: x.l,
		frames_played: x.fw + x.fl, frames_won: x.fw, frames_lost: x.fl, walkovers_won: x.wo });
	// The values a column is built from, the live list's words (the
	// database's own list, tdc_standing_variables; copied here, as the
	// sandbox reads nothing for it)
	const STANDING_VARS = [['points', 'Points'], ['matches_played', 'Matches played'], ['matches_won', 'Matches won'], ['matches_drawn', 'Matches drawn'],
		['matches_lost', 'Matches lost'], ['frames_played', 'Frames played'], ['frames_won', 'Frames won'], ['frames_lost', 'Frames lost'], ['walkovers_won', 'Walkovers won']];
	const STANDING_WORDS = new Map(STANDING_VARS);
	// A tournament's default columns, as the live ones
	// (private.tdc_seed_tournament_standing_columns): ranked by Points, then +/-, then FW
	const V = (v) => ({ t: 'var', v });
	const STANDING_DEFAULT = [['Played', [V('matches_played')], 0], ['Won', [V('matches_won')], 0], ['Drawn', [V('matches_drawn')], 0], ['Lost', [V('matches_lost')], 0],
		['FW', [V('frames_won')], 3], ['FL', [V('frames_lost')], 0], ['+/-', [V('frames_won'), { t: 'op', v: '-' }, V('frames_lost')], 2], ['Points', [V('points')], 1]]
		.map(([name, equation, rank], i) => ({ id: 'c' + (i + 1), position: i + 1, name, equation, decimals: 0, rank_priority: rank, higher_first: true }));
	const STANDING_OUT = { grey: 'Grey, at the foot', hide: 'Hidden' };
	function standingsSet() {
		const o = event.standings && typeof event.standings === 'object' ? event.standings : {};
		const columns = Array.isArray(o.columns) ? o.columns.slice().sort((a, b) => a.position - b.position) : STANDING_DEFAULT;
		return { columns, out: STANDING_OUT[o.out] ? o.out : 'grey' };
	}
	// The standings' settings (UV, 4 Dec: "when user clicks on empty area
	// around standings, they should see pop-up with settings for standings";
	// "columns settings should be like live site for now"): the live Settings
	// tab's columns builder (league-standings-edit.js), every change kept at
	// once as there. The columns as a table of three rows: move left, remove,
	// move right; the name and its equation in words; its rank order (1
	// decides the order, 2 settles a tie, 0 not used). Put the default columns
	// back. Then a new column: its name, the equation from buttons only (the
	// values, the operators, brackets, a number typed and added), only the
	// buttons that make a good next part live (TDCStandings.what), decimal
	// places, Higher is better, Add the column. Under it the knocked out, grey
	// or hidden (Claude's).
	function standingsCard() {
		const S = TDCStandings;
		const body = div('<div class="mg-sc-cols"></div><div class="mg-card-row sc-reset-row"><button type="button" class="btn btn-secondary btn-sm mg-sc-reset">Put the default columns back</button></div>' +
			'<p class="mg-add-head">A new column</p><div class="field"><label for="mg-sc-name">Name</label><input type="text" id="mg-sc-name" maxlength="20" autocomplete="off" placeholder="Win %"></div>' +
			'<p class="mg-add-head">Values</p><div class="sc-keys mg-sc-vars"></div><p class="mg-add-head">Operators</p><div class="sc-keys mg-sc-ops"></div>' +
			'<div class="sc-num-row"><input type="text" id="mg-sc-num" inputmode="decimal" aria-label="A number" placeholder="100"><button type="button" class="btn btn-secondary btn-sm mg-sc-num-add">Add number</button></div>' +
			'<div class="sc-eq mg-sc-eq"></div><div class="mg-card-row sc-eq-tools"><button type="button" class="btn btn-secondary btn-sm mg-sc-undo">Undo</button><button type="button" class="btn btn-secondary btn-sm mg-sc-clear">Clear</button></div>' +
			'<div class="field"><label for="mg-sc-decimals">Decimal places</label><select id="mg-sc-decimals"><option>0</option><option>1</option><option>2</option><option>3</option></select></div>' +
			'<div class="field field-beside"><label for="mg-sc-higher">Higher is better</label><input type="checkbox" id="mg-sc-higher" checked></div>' +
			'<button type="button" class="btn btn-primary mg-sc-add" disabled>Add the column</button>' +
			'<div class="field mg-sc-out"><label for="mg-st-out">Knocked out</label><select id="mg-st-out"></select></div>');
		body.className = 'mg-sc';
		const q = (c) => body.querySelector(c);
		const colsBox = q('.mg-sc-cols'), varsBox = q('.mg-sc-vars'), opsBox = q('.mg-sc-ops'), num = q('#mg-sc-num'), numAdd = q('.mg-sc-num-add');
		const eq = q('.mg-sc-eq'), undo = q('.mg-sc-undo'), clear = q('.mg-sc-clear'), nameIn = q('#mg-sc-name'), decimals = q('#mg-sc-decimals'), higher = q('#mg-sc-higher'), add = q('.mg-sc-add');
		const outSel = q('#mg-st-out');
		outSel.append(...Object.entries(STANDING_OUT).map(([k, n]) => new Option(n, k, false, k === standingsSet().out)));
		let tokens = [];
		const keep = (columns, said) => {
			if (!commit({ standings: Object.assign({}, event.standings || {}, { columns: columns.map((c, i) => Object.assign({}, c, { position: i + 1 })) }) }, cardEls.status)) return false;
			drawLists();
			drawCols();
			if (said) TDC.status(cardEls.status, said, 'success');
			return true;
		};
		function iconButton(icon, label, tone, act, i) {
			const b = node('button', 'fx-icon' + (tone ? ' fx-icon-' + tone : ''));
			b.type = 'button';
			b.title = label;
			b.setAttribute('aria-label', label);
			Object.assign(b.dataset, { icon, act, i: String(i) });
			const ring = node('span', 'tdc-ring');
			ring.innerHTML = TDCRing.svg();
			b.append(ring);
			return b;
		}
		function drawCols() {
			const cols = standingsSet().columns;
			if (!cols.length) { colsBox.replaceChildren(node('p', 'muted', 'No columns: the standings show only rank, picture and name. Add one below, or put the default columns back.')); return; }
			const table = node('table', 'tdc-table sc-cols'), tb = node('tbody');
			const tools = node('tr', 'sc-tools'), names = node('tr', 'sc-names'), ranks = node('tr', 'sc-ranks');
			tools.append(node('th', 'sc-row-label', 'Move'));
			names.append(node('th', 'sc-row-label', 'Column'));
			ranks.append(node('th', 'sc-row-label', 'Rank order'));
			cols.forEach((c, i) => {
				const td = node('td'), row = node('div', 'sc-tool-row');
				const left = iconButton('back', 'Move ' + c.name + ' left', null, 'left', i), del = iconButton('cross', 'Remove ' + c.name, 'danger', 'remove', i), right = iconButton('arrow', 'Move ' + c.name + ' right', null, 'right', i);
				left.disabled = i === 0;
				right.disabled = i === cols.length - 1;
				row.append(left, del, right);
				td.append(row);
				tools.append(td);
				const th = node('th', 'sc-name', c.name);
				th.append(node('span', 'sub', S.words(c.equation, STANDING_WORDS) + (c.decimals ? ' · ' + c.decimals + ' dp' : '') + (c.higher_first ? '' : ' · lowest first')));
				names.append(th);
				const rc = node('td'), input = node('input');
				Object.assign(input, { type: 'number', id: 'mg-sc-rank-' + c.id, min: '0', max: String(Math.min(cols.length, 20)), value: String(c.rank_priority || 0), inputMode: 'numeric' });
				input.dataset.control = 'stepper';
				input.dataset.stepper = 'across';
				input.dataset.i = String(i);
				input.setAttribute('aria-label', 'Rank order of ' + c.name);
				rc.append(input);
				ranks.append(rc);
			});
			tb.append(tools, names, ranks);
			table.append(tb);
			colsBox.replaceChildren(table);
			for (const b of colsBox.querySelectorAll('.fx-icon')) {
				try { b.tdcRing = new TDCRing.RingStatus(b.querySelector('.tdc-ring'), { icons: [b.dataset.icon], labels: { [b.dataset.icon]: b.getAttribute('aria-label'), empty: b.getAttribute('aria-label'), loading: 'Working' }, initial: b.dataset.icon }); }
				catch (e) { TDC.error(AREA, 'an icon could not be drawn: ' + b.dataset.icon, e, cardEls.status); }
			}
		}
		colsBox.addEventListener('click', (e) => {
			const b = e.target.closest('.fx-icon[data-act]');
			if (!b || b.disabled) return;
			const cols = standingsSet().columns.slice(), i = Number(b.dataset.i), c = cols[i];
			if (b.dataset.act === 'remove') {
				if (!confirm('Remove "' + c.name + '" from the standings?\n\nIts equation goes with it.')) return;
				cols.splice(i, 1);
				TDC.cardResize(cardDlg, () => keep(cols, 'Removed "' + c.name + '".'));
				return;
			}
			const j = i + (b.dataset.act === 'left' ? -1 : 1);
			[cols[i], cols[j]] = [cols[j], cols[i]];
			keep(cols);
		});
		colsBox.addEventListener('change', (e) => {
			const input = e.target.closest('input[data-i]');
			if (!input) return;
			const n = parseInt(input.value, 10), max = parseInt(input.max, 10);
			if (isNaN(n) || n < 0 || n > max) { TDC.status(cardEls.status, 'A rank order is a number from 0 (not used) to ' + max + '.', 'error'); return; }
			keep(standingsSet().columns.map((c, i) => (i === Number(input.dataset.i) ? Object.assign({}, c, { rank_priority: n }) : c)));
		});
		q('.mg-sc-reset').addEventListener('click', () => {
			if (!confirm('Put the default columns back in the standings?\n\nEvery column it has now is replaced.')) return;
			TDC.cardResize(cardDlg, () => keep(STANDING_DEFAULT, 'The standings have their default columns again.'));
		});
		const keyButton = (text, token, op) => {
			const b = node('button', 'btn btn-secondary btn-sm sc-key' + (op ? ' sc-op' : ''), text);
			b.type = 'button';
			b.dataset.noDots = '';
			b.dataset.token = JSON.stringify(token);
			return b;
		};
		varsBox.append(...STANDING_VARS.map(([k, w]) => keyButton(w, V(k))));
		opsBox.append(...Object.keys(S.OPS).map((op) => keyButton(S.sign(op), { t: 'op', v: op }, true)), keyButton('(', { t: 'paren', v: '(' }, true), keyButton(')', { t: 'paren', v: ')' }, true));
		function drawDraft() {
			const st = S.what(tokens), full = tokens.length >= 40;
			for (const b of varsBox.querySelectorAll('.sc-key')) b.disabled = full || !st.wantValue;
			for (const b of opsBox.querySelectorAll('.sc-key')) {
				const t = JSON.parse(b.dataset.token);
				b.disabled = t.t === 'op' ? full || st.wantValue : t.v === '(' ? full || !st.wantValue : st.wantValue || st.depth === 0;
			}
			num.disabled = numAdd.disabled = full || !st.wantValue;
			eq.replaceChildren(...(tokens.length ? tokens.map((t) => node('span', 'sc-part sc-part-' + t.t, t.t === 'var' ? STANDING_WORDS.get(t.v) || t.v : t.t === 'op' ? S.sign(t.v) : String(t.v))) : [node('span', 'muted', 'Press a value to start.')]));
			undo.disabled = clear.disabled = !tokens.length;
			add.disabled = !!st.problem || !nameIn.value.trim();
		}
		const push = (token) => { tokens.push(token); TDC.status(cardEls.status, '', ''); drawDraft(); };
		for (const box of [varsBox, opsBox]) box.addEventListener('click', (e) => { const b = e.target.closest('.sc-key'); if (b && !b.disabled) push(JSON.parse(b.dataset.token)); });
		function addNumber() {
			const text = num.value.trim().replace(',', '.'), n = Number(text);
			if (!text || !Number.isFinite(n) || !/^-?\d*\.?\d+$/.test(text)) { TDC.status(cardEls.status, 'Type a number first, like 100 or 0.5.', 'error'); num.focus(); return; }
			if (Math.abs(n) > 1000000) { TDC.status(cardEls.status, 'A number in an equation can be at most a million.', 'error'); return; }
			num.value = '';
			push({ t: 'num', v: n });
		}
		numAdd.addEventListener('click', addNumber);
		num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addNumber(); } });
		undo.addEventListener('click', () => { tokens.pop(); drawDraft(); });
		clear.addEventListener('click', () => { tokens = []; drawDraft(); });
		nameIn.addEventListener('input', drawDraft);
		add.addEventListener('click', () => {
			const name = nameIn.value.trim(), st = S.what(tokens), cols = standingsSet().columns;
			if (!name) { TDC.status(cardEls.status, 'The column needs a name.', 'error'); nameIn.focus(); return; }
			if (st.problem) { TDC.status(cardEls.status, st.problem, 'error'); return; }
			const same = cols.find((c) => c.name.toLowerCase() === name.toLowerCase());
			if (same) { TDC.status(cardEls.status, 'There is already a column called "' + same.name + '" in the standings.', 'error'); nameIn.focus(); return; }
			const sameEq = cols.find((c) => JSON.stringify(c.equation) === JSON.stringify(tokens));
			if (sameEq) { TDC.status(cardEls.status, '"' + sameEq.name + '" already works that out.', 'error'); return; }
			const col = { id: newKey('col'), position: cols.length + 1, name, equation: tokens.slice(), decimals: Number(decimals.value) || 0, rank_priority: 0, higher_first: higher.checked };
			tokens = [];
			nameIn.value = '';
			TDC.cardResize(cardDlg, () => { keep(cols.concat(col), 'Added "' + name + '" to the standings. Give it a rank order above if it should decide the order.'); drawDraft(); });
		});
		outSel.addEventListener('change', () => {
			if (commit({ standings: Object.assign({}, event.standings || {}, { out: outSel.value }) }, cardEls.status)) drawLists();
		});
		drawCols();
		drawDraft();
		openCard('Standings', body, null);
	}
	function drawLists() {
		const standing = standingsNow();
		shownStandings = standing;
		let sides;
		if (standing) sides = standingsView();
		else {
			sides = node('div', 'mg-entity-sides');
			sides.append(...LISTS.map(listColumn));
		}
		const box = document.getElementById('mg-entities'), view = viewSwitch();
		view.hidden = standing;
		box.classList.toggle('is-compact', compact && !standing);
		if (view.parentNode !== box) box.prepend(view);   // left where it is once there: taken out and put back, its knob stops short
		const enter = entryRow(), wasEnter = box.querySelector(':scope > .mg-enter-box');
		if (standing) enter.hidden = true;   // nobody enters once it is under way (the live rule is open: STATUS §5)
		if (wasEnter) wasEnter.replaceWith(enter); else box.prepend(enter);
		const was = box.querySelector(':scope > .mg-entity-sides');
		if (was) was.replaceWith(sides); else box.append(sides);
	}
	function drawEntities() {
		drawLists();
		redrawMatches();
	}

	// A person: picture, name and a grey line under it; a team's picture for a
	// team. A card's rows and a search's results draw them alike.
	function personBits(pic, name, sub) {
		const who = node('span', 'person');
		const picBox = node('span', 'person-pic');
		picBox.append(pic);
		const names = node('span', 'person-names');
		names.append(node('span', 'person-name', name));
		if (sub) names.append(node('span', 'person-sub', sub));
		who.append(picBox, names);
		return who;
	}
	// A person row in a card
	function personRow(cls, pic, name, sub) {
		const row = node(cls === 'button' ? 'button' : 'div', cls === 'button' ? 'mg-entry' : cls);
		if (cls === 'button') { row.type = 'button'; row.dataset.noDots = ''; }
		row.append(personBits(pic, name, sub));
		return row;
	}
	const personSub = (p) => (p.walk_in ? 'Walk-in' : (p.full_name && p.full_name !== p.display_name ? p.full_name : ''));
	// A search for someone to add: people with an account (tdc_search_referees,
	// as the Co-ordinators card's), each saying where they already are; no
	// walk-in offered (UV, 4 Dec: "don't offer to add as walk in on the player
	// search"): walk-ins are pasted on a list's card. first(): entries listed
	// before them, also with nothing typed (a team's players waiting for a team,
	// UV, 4 Dec: "the team's search lists them first"), filtered by what is typed.
	// Each result a person row, its picture first (UV, 4 Dec: "make sure
	// pictures are shown with results"): an account's own or its initials. A
	// tap adds at once (UV, 4 Dec: "when I click on a
	// result, they should be added, input cleared and focus set back to the
	// search"): choose(c, button), c is { player_id, display_name, full_name,
	// avatar_path }, or one waiting { waiting: entry }; button the result tapped, for the dots while a rating
	// is read. on(): whether the box is a search at the moment (false: a team's
	// name is being typed in it instead). Returns reset(): the search emptied,
	// any search under way dropped and the results as with nothing typed, once
	// someone is added.
	function personSearch(search, results, choose, first, on) {
		let run = 0, timer = null;
		const result = (pic, name, sub, c) => {
			const b = node('button', 'pick-result');
			b.type = 'button';
			b.append(personBits(pic, name, sub));
			b.addEventListener('click', () => choose(c, b));
			return b;
		};
		const firstRows = (typed) => (first ? first() : [])
			.filter((e) => !typed || e.display_name.toLowerCase().includes(typed.toLowerCase()))
			.map((e) => result(face(e.avatar_path, e.display_name), e.display_name, 'Waiting for a team · ' + STATUS_NAME[e.status], { waiting: e }));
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
				const sub = [];
				if (p.full_name && p.full_name !== p.display_name) sub.push(p.full_name);
				const at = whereIs({ player_id: p.id });
				if (at) sub.push(isTeam(at.entry) ? 'On ' + entryName(at.entry) : STATUS_NAME[at.entry.status]);
				return result(face(p.avatar_path, p.display_name), p.display_name, sub.join(' · '),
					{ player_id: p.id, display_name: p.display_name, full_name: p.full_name || null, avatar_path: p.avatar_path || null });
			});
			if (!waiting.length && !found.length) found.push(node('p', 'muted', 'Nobody by that name with an account.'));
			results.replaceChildren(...waiting, ...found);
		}
		const go = () => {
			clearTimeout(timer);
			if (on && !on()) { run++; return; }   // not a search now: any search under way is dropped
			const term = search.value;
			timer = setTimeout(() => TDC.busy(results, find(term).catch((e) => TDC.error(AREA, 'the search failed.', e, cardEls.status)), cardEls.status), 250);
		};
		search.addEventListener('input', go);
		results.replaceChildren(...firstRows(''));
		return () => {
			run++;
			clearTimeout(timer);
			search.value = '';
			results.replaceChildren(...firstRows(''));
		};
	}
	// The person a choice from personSearch makes, an account's rating read from
	// their profile (the dots on onBox meanwhile); done(person) once ready; a
	// failure said on statusTo (the card's, unless given)
	function makePerson(c, onBox, done, statusTo) {
		const to = statusTo || cardEls.status;
		TDC.busy(onBox, (async () => {
			const profile = await profileOf(c.player_id);
			done({ key: c.player_id, player_id: c.player_id, walk_in: false, display_name: c.display_name, full_name: c.full_name,
				avatar_path: c.avatar_path, rating: ratingOf(profile) });
		})().catch((e) => TDC.error(AREA, 'the player\'s rating could not be read, so they were not added.', e, to)), to);
	}

	// A list's card: its entries, a tap on a player sliding to their card and on
	// a team to its screen; the Interested card ends with the withdrawn, grey;
	// then adding, inside a grey line as the Co-ordinators card's: with teams
	// (a team size above 1) a drop-down first, Player or Team, in one row with
	// the search, as the Co-ordinators card's role and search; a player by
	// personSearch, a tap on a result putting them on this list at once, with
	// no Add (UV, 4 Dec: "Add button can be removed there"); a team by its name
	// (a pair's may be left empty), offered as the one result under it, a tap
	// making it (Claude's: as a player is added, now there is no Add). Under
	// it, in a grey line of its own, walk-ins pasted (UV, 4 Dec: "below, add a
	// new \"card\" to paste walk-ins text and the add button"): a name a line,
	// a list's number or bullet in front taken off (Claude's: a list copied
	// from a chat reads "1. Sipho"), blank lines and a name given twice
	// dropped; Add puts each on Interested as a walk-in, from either card (UV,
	// 4 Dec: "When adding walk-ins, always add as interested"), all kept at once. Someone already in is left out and named; a
	// name over 100 characters is left in the box to shorten.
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
			'<div class="player-pick"><div class="pick-results"></div></div></div></div>' +
			'<div class="mg-add-box mg-paste"><div class="field mg-add"><label for="mg-entry-paste">Paste walk-ins</label>' +
			'<textarea id="mg-entry-paste" rows="4" autocomplete="off" placeholder="One name a line"></textarea></div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const rows = page.querySelector('.mg-entry-rows'), search = page.querySelector('#mg-entry-search');
		const results = page.querySelector('.pick-results');
		const kindSel = page.querySelector('#mg-entry-kind'), label = page.querySelector('.mg-add > label');
		const paste = page.querySelector('#mg-entry-paste'), pasteAdd = page.querySelector('.mg-add-go');
		if (kindSel) kindSel.options[1].textContent = teamWord();
		label.textContent = teams ? 'Add a player or ' + teamWord().toLowerCase() : 'Add a player';
		const kind = () => (kindSel ? kindSel.value : 'player');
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
		function put(entry, then) {
			if (!commit({ entries: entriesOf().concat(entry) }, cardEls.status)) return;
			TDC.status(cardEls.status, '', '');
			reset();
			drawEntities();
			if (then) { then(); return; }
			TDC.cardResize(cardDlg, drawRows);
			search.focus();
		}
		const reset = personSearch(search, results, (c, tapped) => {
			const at = whereIs(c);
			if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			makePerson(c, tapped, (person) => {
				const again = whereIs(person);   // tapped twice while their rating was read
				if (again) { TDC.status(cardEls.status, alreadyIn(again), ''); return; }
				put(Object.assign({ kind: 'player' }, person, { status, paid: false }));
			});
		}, null, () => kind() === 'player');
		function addTeam(name) {
			if (name && (name.length < TEAM_NAME_MIN || name.length > TEAM_NAME_MAX)) { TDC.status(cardEls.status, 'A ' + teamWord().toLowerCase() + '\'s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.', ''); return; }
			if (!name && teamWord() === 'Team') { TDC.status(cardEls.status, 'Type the team\'s name first.', ''); return; }
			if (name && entriesOf().some((e) => isTeam(e) && e.name && sameName(e.name, name))) { TDC.status(cardEls.status, 'There is already a ' + teamWord().toLowerCase() + ' called ' + name + '.', ''); return; }
			const team = { key: newKey('team'), kind: 'team', name, picture: null, members: [], status, paid: false };
			put(team, () => turnCard(entryName(team), teamPage(team.key, status), 1));   // on to the new team, to fill it (Claude's)
		}
		// The team's name as typed, offered as the one result (a pair's with
		// nothing typed, as named by its players)
		function teamOffer() {
			const name = search.value.trim(), word = teamWord().toLowerCase();
			if (!name && word === 'team') { results.replaceChildren(); return; }
			const b = node('button', 'pick-result');
			b.type = 'button';
			b.append(personBits(teamFace({ picture: null }), name ? 'Add the ' + word + ' “' + name + '”' : 'Add a pair', name ? '' : 'Named by its players'));
			b.addEventListener('click', () => addTeam(name));
			results.replaceChildren(b);
		}
		const showKind = () => {
			reset();
			const team = kind() === 'team';
			search.type = team ? 'text' : 'search';
			search.placeholder = team ? (teamWord() === 'Pair' ? 'The pair’s name (or none)' : 'The team’s name') : 'Search by name';
			search.setAttribute('aria-label', team ? teamWord() + ' name' : 'Search for a player');
			if (team) teamOffer();
		};
		search.addEventListener('input', () => { if (kind() === 'team') teamOffer(); });
		if (kindSel) kindSel.addEventListener('change', showKind);
		// The walk-ins pasted
		paste.addEventListener('input', () => { pasteAdd.disabled = !paste.value.trim(); });
		pasteAdd.addEventListener('click', () => {
			const names = [];
			for (const line of paste.value.split(/\r?\n/)) {
				const name = line.replace(/^\s*(?:\d+\s*[.)]|[-*•–])\s*/, '').trim();
				if (name && !names.some((n) => sameName(n, name))) names.push(name);
			}
			if (!names.length) { TDC.status(cardEls.status, 'Paste the walk-ins\' names first, one a line.', ''); return; }
			const long = names.filter((n) => n.length > 100), already = [], adding = [];
			for (const name of names) {
				if (name.length > 100) continue;
				if (whereIs({ display_name: name })) { already.push(name); continue; }
				adding.push({ key: newKey('walk-in'), kind: 'player', player_id: null, walk_in: true, display_name: name, full_name: null, avatar_path: null, rating: null, status: 'interested', paid: false });
			}
			if (adding.length && !commit({ entries: entriesOf().concat(adding) }, cardEls.status)) return;
			const said = [];
			if (adding.length) said.push('Added ' + adding.length + (adding.length === 1 ? ' walk-in' : ' walk-ins') + ' to Interested.');
			if (already.length) said.push('Already in: ' + already.join(', ') + '.');
			if (long.length) said.push((long.length === 1 ? 'One name is' : long.length + ' names are') + ' over 100 characters: shorten ' + (long.length === 1 ? 'it' : 'them') + ' in the box.');
			TDC.status(cardEls.status, said.join(' '), already.length || long.length ? '' : 'success');
			paste.value = long.join('\n');
			pasteAdd.disabled = !paste.value.trim();
			if (!adding.length) return;
			drawEntities();
			TDC.cardResize(cardDlg, drawRows);
			paste.focus();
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
		// Paid is always confirmed (UV, 4 Dec: "Paid should always be confirmed"):
		// ticking it moves an interested or withdrawn entry to Confirmed
		paid.addEventListener('change', () => {
			const e = entryByKey(key), moving = paid.checked && e.status !== 'confirmed';
			if (!set(paid.checked ? { paid: true, status: 'confirmed' } : { paid: false })) { paid.checked = !paid.checked; return; }
			if (!moving) return;
			if (!isTeam(e)) cardEls.title.textContent = STATUS_NAME.confirmed;
			TDC.status(cardEls.status, entryName(e) + ' paid, so moved to Confirmed.', 'success');
			drawActs();
		});
		function drawActs() {
			const e = entryByKey(key);
			const moves = Object.keys(STATUS_NAME).filter((s) => s !== e.status).map((s) => {
				const b = node('button', 'btn btn-secondary btn-sm', s === 'withdrawn' ? 'Withdraw' : 'Move to ' + STATUS_NAME[s]);
				b.type = 'button';
				b.dataset.noDots = '';   // kept in this browser at once: nothing to wait on
				b.addEventListener('click', () => {
					const wasPaid = !!entryByKey(key).paid && s !== 'confirmed';   // leaving Confirmed takes Paid off
					if (!set(wasPaid ? { status: s, paid: false } : { status: s })) return;
					if (wasPaid) paid.checked = false;
					if (!isTeam(e)) cardEls.title.textContent = STATUS_NAME[s];
					TDC.status(cardEls.status, entryName(e) + (s === 'withdrawn' ? ' withdrew.' : ' moved to ' + STATUS_NAME[s] + '.') + (wasPaid ? ' Paid taken off.' : ''), 'success');
					drawActs();
				});
				return b;
			});
			const remove = node('button', 'btn btn-danger btn-sm', 'Remove');
			remove.type = 'button';
			remove.dataset.noDots = '';
			// Off the tournament entirely, whatever they have played (UV, 4 Dec:
			// "Delete outright")
			remove.addEventListener('click', () => {
				if (!change((list) => list.filter((x) => x.key !== key))) return;
				turnCard(STATUS_NAME[from], listPage(from), -1);
			});
			acts.replaceChildren(...moves, remove);
		}
		drawActs();
		return box;
	}

	// An entry's fields changed, kept and the page drawn again; false if not kept
	function changeEntry(key, fn) {
		if (!commit(withEntries((list) => list.map((e) => (e.key === key ? fn(Object.assign({}, e)) : e))), cardEls.status)) return false;
		drawEntities();
		return true;
	}
	// Connecting a walk-in to an account (UV, 4 Dec: "connect account to walk-in
	// should be done on the player pop-up"), as the live Entrants does it
	// (tournaments.md, "Walk-ins from Entrants, and connecting them"): the
	// director asks and the account's owner accepts. A search for accounts, a
	// tap asking that person; then who was asked, "Waiting for them to accept"
	// and Cancel the request. The sandbox cannot accept for them, so a request
	// stays waiting (kept as the entry's asked).
	function connectBox(key) {
		const box = node('div', 'mg-add-box mg-connect');
		function draw() {
			const e = entryByKey(key);
			if (!e) return;
			if (e.asked) {
				const row = personRow('mg-official mg-connect-asked', face(e.asked.avatar_path, e.asked.display_name), e.asked.display_name, 'Asked to connect · waiting for them to accept');
				const cancel = node('button', 'btn btn-secondary btn-sm', 'Cancel the request');
				cancel.type = 'button';
				cancel.dataset.noDots = '';
				cancel.addEventListener('click', () => {
					if (!changeEntry(key, (x) => { delete x.asked; return x; })) return;
					TDC.status(cardEls.status, 'Request cancelled.', 'success');
					TDC.cardResize(cardDlg, draw);
				});
				box.replaceChildren(node('p', 'mg-add-head', 'Connect an account'), row, cancel);
				return;
			}
			const form = div('<div class="field mg-add"><label for="mg-connect-search">Connect an account</label>' +
				'<input type="search" id="mg-connect-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
				'<div class="player-pick"><div class="pick-results"></div></div>');
			box.replaceChildren(...form.childNodes);
			const search = box.querySelector('input'), results = box.querySelector('.pick-results');
			personSearch(search, results, (c) => {
				const at = whereIs(c);
				if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
				if (!changeEntry(key, (x) => Object.assign(x, { asked: { player_id: c.player_id, display_name: c.display_name, avatar_path: c.avatar_path } }))) return;
				TDC.status(cardEls.status, 'Asked ' + c.display_name + ' to connect. They are told, and accept from their own account.', 'success');
				TDC.cardResize(cardDlg, draw);
			});
		}
		draw();
		return box;
	}
	// Buying in again (UV, 4 Dec: "so should the second buy in. Second buy-in
	// should be on by default and no setting needed"), as the live Entrants'
	// (tournament-formats.md §8): Buy in again on a confirmed player once a
	// match is started, in a draw that knocks people out (nobody is knocked out
	// of a table alone); each buy-in its badge ("2nd buy-in"), its own Paid and
	// a cross; no limit, the director's call. It records only: the player is
	// put back on the draw by dragging them onto a place. Null where there is
	// nothing to show.
	const knocksOut = () => isKnockout() || isGroups() || (isRoundRobin() && !!formatOptions().knockout_top);
	function buyInBox(key) {
		const e0 = entryByKey(key);
		if (!e0 || isTeam(e0) || !((e0.buy_ins || []).length || (e0.status === 'confirmed' && playStarted() && knocksOut()))) return null;
		const box = node('div', 'mg-buy-ins');
		function draw() {
			const e = entryByKey(key), list = e.buy_ins || [];
			box.replaceChildren(...list.map((b, i) => {
				const row = node('div', 'mg-buy-in');
				row.append(node('span', 'badge mg-buy-in-badge', ORDINAL(i + 2) + ' buy-in'));
				const pid = 'mg-buy-paid-' + i;
				const paidBox = div('<label for="' + pid + '">Paid</label><input type="checkbox" id="' + pid + '">');
				paidBox.className = 'mg-captain';
				const tick = paidBox.querySelector('input');
				tick.checked = !!b.paid;
				tick.addEventListener('change', () => {
					if (!changeEntry(key, (x) => Object.assign(x, { buy_ins: x.buy_ins.map((y, j) => (j === i ? Object.assign({}, y, { paid: tick.checked }) : y)) }))) tick.checked = !tick.checked;
				});
				const cross = node('button', 'mg-remove');
				cross.type = 'button';
				cross.setAttribute('aria-label', 'Remove the ' + ORDINAL(i + 2) + ' buy-in');
				cross.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
				cross.addEventListener('click', () => {
					if (!confirm('Remove the ' + ORDINAL(i + 2) + ' buy-in? The draw is not changed.')) return;
					if (changeEntry(key, (x) => Object.assign(x, { buy_ins: x.buy_ins.filter((y, j) => j !== i) }))) TDC.cardResize(cardDlg, draw);
				});
				row.append(paidBox, cross);
				return row;
			}));
			if (e.status === 'confirmed' && playStarted() && knocksOut()) {
				const again = node('button', 'btn btn-secondary btn-sm mg-buy-again', 'Buy in again');
				again.type = 'button';
				again.dataset.noDots = '';
				again.addEventListener('click', () => {
					if (!changeEntry(key, (x) => Object.assign(x, { buy_ins: (x.buy_ins || []).concat({ paid: false, at: Date.now() }) }))) return;
					TDC.status(cardEls.status, entryName(entryByKey(key)) + ' has bought in again. Put them back on the draw by dragging them onto a place.', 'success');
					TDC.cardResize(cardDlg, draw);
				});
				box.append(again);
			}
		}
		draw();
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
		if (p.walk_in) page.append(connectBox(key));
		const buyIns = buyInBox(key);
		if (buyIns) page.append(buyIns);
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
			'<div class="player-pick"><div class="pick-results"></div></div></div>');
		const q = (c) => page.querySelector(c);
		const team = () => entryByKey(key);
		const nameIn = q('#mg-team-name'), count = q('.mg-team-count'), members = q('.mg-team-members');
		const search = q('#mg-member-search'), results = q('.pick-results');
		// A tap on the picture slides on to its own screen (UV, 4 Dec: "Let team pics
		// be updated by clicking on pic (and opening a new pop-up like we do for the
		// event pic)")
		const picBtn = q('.mg-team-face');
		picBtn.append(teamFace(team()));
		picBtn.setAttribute('aria-label', 'Change the picture of ' + entryName(team()));
		picBtn.addEventListener('click', () => { keepName(); turnCard('Picture', teamPicturePage(key, from), 1); });
		nameIn.value = team().name || '';
		nameIn.placeholder = teamWord() === 'Pair' ? 'The pair’s players' : '';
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
		// A tap on a result puts them on the team at once (UV, 4 Dec: "when I
		// click on a result, they should be added, input cleared and focus set
		// back to the search"); the players still waiting listed again
		const full = () => {
			if (team().members.length < room()) return false;
			TDC.status(cardEls.status, entryName(team()) + ' is full (' + event.team_size + ' players' + (reserves() ? ' and ' + reserves() + (reserves() === 1 ? ' reserve' : ' reserves') : '') + ').', '');
			return true;
		};
		const joined = () => {
			reset();
			TDC.status(cardEls.status, '', '');
			TDC.cardResize(cardDlg, drawMembers);
			search.focus();
		};
		const reset = personSearch(search, results, (c, tapped) => {
			if (full()) return;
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
			makePerson(c, tapped, (person) => {
				const again = whereIs(person);   // tapped twice while their rating was read
				if (again) { TDC.status(cardEls.status, alreadyIn(again), ''); return; }
				if (full()) return;
				if (change((t) => Object.assign(t, { members: t.members.concat(person) }))) joined();
			});
		}, waitingPlayers);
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
	   UV). Double elimination and groups then knockout too, and each format's
	   own settings on the Format card (UV, 4 Dec: "Include all formats in the
	   implementation"; knockoutOf, drawMatches).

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
	const confirmedSides = () => entriesOf().filter((e) => e.status === 'confirmed' && (isTeam(e) || event.team_size === 1));
	const sidesConfirmed = () => confirmedSides().length;
	// The standard draw sheet for a draw of size, seed by place, as
	// private.tdc_bracket_order makes it: at each doubling each seed beside the
	// one completing the new size (8: 1 8 4 5 2 7 3 6)
	function drawSheet(size) {
		let s = [1];
		while (s.length < size) { const n = 2 * s.length; s = s.flatMap((x) => [x, n + 1 - x]); }
		return s;
	}
	// Where every match in a round plays the same, its rule is said once, under
	// the round's name, and not in its boxes (UV, 4 Dec: "Where an entire round
	// is set to the same win condition, show the win condition under the round
	// heading instead"). shared: that rule, from sharedRule, or null.
	function roundHead(rk, name, shared) {
		const b = node('button', 'mg-round-head' + (sameRule(shared || roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), name);
		if (shared) { const w = ruleWords(shared); b.append(node('span', 'mg-round-said', w.main + (w.more ? ' · ' + w.more : ''))); }
		b.type = 'button';
		b.dataset.noDots = '';   // a tap waits on nothing
		b.setAttribute('aria-label', name + ': ' + ruleSaid(roundRule(rk)) + '. Set the whole round');
		b.addEventListener('click', () => ruleCard(name, roundRule(rk), ruleOfEvent(), (r) => keepRule('round_rules', rk, r, ruleOfEvent()), roundMatches(rk)));
		return b;
	}
	// A round's matches added by hand, in its card (UV, 4 Dec: "adding/managing
	// matches in a round can sit in the round pop-up"), as the live + Match
	// (tdc_add_fixture): a drawn knockout's round (winners' side or a Plate),
	// each added match with a cross, then Add a match, kept at once. An added
	// match starts empty: players are dragged onto it, and its place dragged
	// onto one in a later round sends its winner there (live: "the page prompts
	// for the arrow"). Null for any other round.
	function roundMatches(rk) {
		if (!DRAWN || !/^[kp]\d+$/.test(rk)) return null;
		const box = node('div', 'mg-round-matches');
		function draw() {
			const ids = drawAdded()[rk] || [];
			const rows = ids.map((id) => {
				const mk = rk + '-' + id, m = SRC.get(mk), sd = m ? sidesOf(mk) : [{ wait: 'Empty' }, { wait: 'Empty' }];
				const row = personRow('mg-official', node('span', 'mg-face', String(id + 1)), m ? m.title.split(' · ').pop() : 'Match ' + (id + 1), sd.map(sideSaid).join(' v '));
				const cross = node('button', 'mg-remove');
				cross.type = 'button';
				cross.setAttribute('aria-label', 'Remove match ' + (id + 1));
				cross.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
				cross.addEventListener('click', () => {
					if ((sd[0].key || sd[1].key || results()[mk]) && !confirm('Remove match ' + (id + 1) + '? Its players come out of it, and any score with them.')) return;
					const wires = Object.assign({}, drawWires()), all = Object.assign({}, results());
					clearForward(all, mk, wires);
					for (const k of Object.keys(wires)) if (k.startsWith(mk + ':') || wires[k].of === mk) delete wires[k];   // a place it fed goes back to where the draw put it
					const added = Object.assign({}, drawAdded(), { [rk]: ids.filter((x) => x !== id) });
					if (keepPlay({ draw: withDraw({ wires, added }), results: all }, cardEls.status)) TDC.cardResize(cardDlg, draw);
				});
				row.append(cross);
				return row;
			});
			const add = actButton('btn-secondary btn-sm', 'Add a match', () => {
				const next = Math.max(-1, ...[...SRC.values()].filter((m) => m.rk === rk).map((m) => m.i)) + 1;
				const added = Object.assign({}, drawAdded(), { [rk]: ids.concat(next) });
				if (!keepPlay({ draw: withDraw({ added }) }, cardEls.status)) return;
				TDC.status(cardEls.status, 'Match ' + (next + 1) + ' added. Drag players onto it, then drag it onto a place in a later round to send its winner there.', 'success');
				TDC.cardResize(cardDlg, draw);
			});
			box.replaceChildren(node('p', 'mg-add-head', 'Matches added to this round'), ...(rows.length ? rows : [node('p', 'muted mg-entry-none', 'None.')]), add);
		}
		draw();
		return box;
	}
	// The rule all of a round's matches (their places, idx) play, or null
	function sharedRule(rk, idx) {
		if (!idx.length) return null;
		const r = matchRule(rk, idx[0]);
		return idx.every((i) => sameRule(matchRule(rk, i), r)) ? r : null;
	}
	// quiet: its round's heading says the rule, so the box does not (Claude's: the box left blank, as tall)
	// mk: once drawn, the match's key (SRC): the box shows only its sides, each
	// its picture, name and score (UV, 4 Dec: "only player pic (at height of
	// name text), player name (display name only if available otherwise first
	// name) and score will be shown in the bracket cards"), its outline green
	// where it has its own win condition (UV, 4 Dec, on the panel), and a tap
	// opens the match's card; at: its first place, for a first-round match
	function matchBox(rk, i, roundName, from, quiet, mk, at) {
		const r = matchRule(rk, i), w = ruleWords(r), title = roundName + ' · Match ' + (i + 1);   // the number kept with its word
		const b = node('button', 'mg-match' + (sameRule(r, ruleOfEvent()) ? '' : ' is-own'));
		b.type = 'button';
		b.dataset.noDots = '';
		if (mk) {
			const sd = sidesOf(mk), res = resultOf(mk, sd), out = outcome(mk);
			b.classList.add('has-sides');
			b.append(sideView(sd[0], at, res, out, 'home', mk), sideView(sd[1], at == null ? null : at + 1, res, out, 'away', mk));
			const table = boxTable(mk);
			if (table) b.append(node('span', 'mg-match-table', table));
			b.setAttribute('aria-label', title + '. ' + sd.map((x) => sideSaid(x)).join(' v ') + (res && res.started ? ', ' + res.home + ' to ' + res.away : '') + '. Open the match');
			b.addEventListener('click', () => matchCard(mk));
			return b;
		}
		if (!quiet) {
			b.append(node('span', 'mg-match-main', w.main));
			if (w.more) b.append(node('span', 'mg-match-more', w.more));
		}
		for (const fr of [].concat(from || [])) b.append(node('span', 'mg-match-from', fr));   // where a player drops in from (double elimination, a Plate)
		b.setAttribute('aria-label', title + ': ' + ruleSaid(r) + (from && from.length ? '. ' + [].concat(from).join(', ') : ''));
		b.addEventListener('click', () => ruleCard(title, matchRule(rk, i), roundRule(rk), (x) => keepRule('match_rules', rk + '-' + i, x, roundRule(rk))));
		return b;
	}
	// A lane of a bracket: a heading and a column of matches for each round
	// (cols: { rk, name, slots, join }). A slot is { kind: 'match' | 'bye' |
	// 'gone', unfed, from }: a match a tap opens, a bye's box, an empty place
	// (two byes feeding one match); unfed, no line into it; from, where a player
	// drops in from, in grey under its rule. join says how a round goes on into
	// the next: 'pair', two matches into one, their lines meeting halfway;
	// 'straight', one into one; 'none', the lane's end or a round on its own.
	function laneOf(cols, cls) {
		if (roundsView) return roundsOf(cols, cls);
		const grid = node('div', 'mg-bracket' + (cls ? ' ' + cls : ''));
		grid.style.setProperty('--mg-rounds', cols.length);
		placeLane(grid, cols, 1, 2);
		return grid;
	}
	// The lane's rounds into grid, their headings on headRow and matches on bodyRow
	function placeLane(grid, cols, headRow, bodyRow) {
		cols.forEach((c, n) => {
			const fed = n > 0 && cols[n - 1].join !== 'none';
			const shared = sharedRule(c.rk, c.slots.flatMap((x, i) => x.kind === 'match' ? [x.i != null ? x.i : i] : []));
			const head = roundHead(c.rk, c.name, shared), col = node('div', fed ? 'mg-round is-fed' : 'mg-round');
			const own = c.slots.filter((x) => !x.added), added = c.slots.filter((x) => x.added);
			head.style.gridColumn = col.style.gridColumn = String(n + 1);
			head.style.gridRow = String(headRow);
			col.style.gridRow = String(bodyRow);
			const per = c.join === 'pair' && own.length > 1 ? 2 : 1;
			const end = c.join === 'none' || (c.join === 'pair' && per === 1);
			for (let p = 0; p < own.length; p += per) {
				const group = own.slice(p, p + per), gone = group.every((x) => x.kind === 'gone');
				const pair = node('div', 'mg-pair' + (end ? ' is-final' : c.join === 'straight' ? ' is-straight' : '') + (gone ? ' is-gone' : ''));
				group.forEach((x, k) => {
					const box = node('div', 'mg-slot' + (x.kind === 'gone' ? ' is-gone' : '') + (x.unfed ? ' is-unfed' : ''));
					if (x.kind === 'bye') box.append(x.mk ? byeBox(x.mk, x.at) : byeWords(x.from));
					else if (x.kind === 'match') box.append(matchBox(c.rk, p + k, c.name, x.from, !!shared, x.mk, x.at));
					pair.append(box);
				});
				col.append(pair);
			}
			for (const x of added) {   // an added match, no line into it or out of it
				const pair = node('div', 'mg-pair is-final is-added'), box = node('div', 'mg-slot is-unfed');
				box.append(matchBox(c.rk, x.i, c.name, null, !!shared, x.mk, null));
				pair.append(box);
				col.append(pair);
			}
			grid.append(head, col);
		});
	}
	// A knockout for c sides, seeded as private.tdc_bracket_order lays the
	// draw (byes on the top seeds): single elimination, its rounds named by the
	// bracket (tournament-bracket.js), the first "(Prelim)" when there are byes
	// (ui-list 90), with a third-place match after the final when it is on; or
	// double elimination (docs/systems/tournaments.md, "Double elimination"),
	// never a draw under 4: the winners' side from Winners' final back, the
	// Grand final (and its reset) on its end, and the losers' side in its own
	// lane under it, Losers' R1 to Losers' final, each loser dropping in
	// crossed (reversed when j is odd, halves swapped when even) and said in its
	// match ("Loser of SF 2"), as the live draw says a drop rather than drawing
	// it. A losers' match only byes could feed is a bye, or no match at all.
	const SHORT = { 1: 'WF', 2: 'SF', 3: 'QF' };
	const KO_SHORT = { 1: 'Final', 2: 'SF', 3: 'QF' };   // a single knockout's
	const koSize = (c, double) => Math.max(double ? 4 : 2, 2 ** Math.ceil(Math.log2(Math.max(c, 1))));
	// plate: this knockout is a Plate, its rounds named and kept as the Plate's.
	// extra, once drawn: places (the draw, placesNow), or srcs (a Plate's first
	// places: whose loser comes into each); froms: a Plate's places in words, for
	// a draw not made yet. Drawn, each match is entered in SRC with where its two
	// sides come from, so the box can show who is in it and who goes on.
	function knockoutOf(c, double, o, plate, extra) {
		if (double && o.de_finish === 'plate') return plateOf(c, o, extra && extra.places, extra && extra.srcs);
		const places = extra && extra.places, srcs0 = extra && extra.srcs, froms = extra && extra.froms;
		const size = places ? places.length : srcs0 ? srcs0.length : koSize(c, double);
		const rounds = Math.log2(size), sheet = drawSheet(size), byes = c < size && rounds > 1;
		// A first-round place with somebody coming into it: by the draw sheet (byes
		// on the top seeds), or by who is in it once drawn
		const filled = (p) => (places ? !!places[p] : srcs0 ? !!srcs0[p] : sheet[p] <= c);
		const isBye = (i) => byes && !(filled(2 * i) && filled(2 * i + 1));
		const bothByes = (p) => isBye(2 * p) && isBye(2 * p + 1);   // the two feeding the second round's match p
		const drawn = !!(places || srcs0);
		const short = (r) => (plate ? 'Plate ' : '') + ((double ? SHORT : KO_SHORT)[rounds - r] || 'R' + (r + 1));   // a winners' round, short, as the live draw's slots say it
		const wk = (r) => (plate ? 'p' : 'k') + (rounds - r);   // a winners' round's key
		const label = (r, i, count) => short(r) + (count > 1 ? ' ' + (i + 1) : '');
		const cols = [];
		for (let r = 0; r < rounds; r++) {
			const f = rounds - r, count = size >> (r + 1);
			const plain = double && f === 1 ? 'Winners\u2019 final' : ROUND_NAME[f] || 'Last ' + 2 ** f;
			const name = (plate ? 'Plate ' + plain.toLowerCase() : plain) + (r === 0 && byes ? ' (Prelim)' : '');
			const slots = Array.from({ length: count }, (_, i) => {
				const x = r === 0
					? Object.assign({ kind: bothByes(i >> 1) || (drawn && !filled(2 * i) && !filled(2 * i + 1)) ? 'gone' : isBye(i) ? 'bye' : 'match' },
						froms && !drawn ? { from: [froms[2 * i], froms[2 * i + 1]].filter(Boolean) } : {})
					: { kind: 'match', unfed: r === 1 && bothByes(i) };
				if (drawn) {
					x.mk = wk(r) + '-' + i;
					x.at = r === 0 && places && places === DRAWN ? 2 * i : null;   // dragged on the draw's own places only
					reg(x.mk, r === 0
						? (places ? [{ place: 2 * i, from: places }, { place: 2 * i + 1, from: places }] : [srcs0[2 * i] || NONE, srcs0[2 * i + 1] || NONE])
						: [{ of: wk(r - 1) + '-' + 2 * i, win: true }, { of: wk(r - 1) + '-' + (2 * i + 1), win: true }],
						label(r, i, count), name + ' · Match ' + (i + 1), wk(r), i, name);
				}
				return x;
			});
			// The matches added to the round in its card, under its own, empty
			// till players are put in them
			if (drawn) for (const id of drawAdded()[wk(r)] || []) {
				const mk = wk(r) + '-' + id;
				reg(mk, [{ open: true }, { open: true }], short(r) + ' ' + (id + 1), name + ' · Match ' + (id + 1), wk(r), id, name);
				slots.push({ kind: 'match', mk, at: null, added: true, i: id });
			}
			cols.push({ rk: wk(r), name, slots, join: f > 1 ? 'pair' : double ? 'straight' : 'none' });
		}
		if (!double) {
			if (o.third_place && rounds > 1 && !plate) {
				const tp = { kind: 'match' };
				if (drawn) {
					tp.mk = 'tp-0';
					reg('tp-0', [{ of: 'k2-0', win: false }, { of: 'k2-1', win: false }], 'Third place', 'Third place · Match 1', 'tp', 0, 'Third place');
				}
				cols.push({ rk: 'tp', name: 'Third place', slots: [tp], join: 'none' });
			}
			return [laneOf(cols, plate ? 'is-plate' : '')];
		}
		// The losers' side: 2(k − 1) rounds for k winners' rounds
		const lr = 2 * (rounds - 1), lost = [];
		for (let n = 1; n <= lr; n++) {
			const j = n >> 1, count = n === 1 ? size >> 2 : n % 2 ? size >> (j + 2) : size >> (j + 1);
			const lname = n === lr ? 'Losers\u2019 final' : 'Losers\u2019 R' + n, lshort = n === lr ? 'LF' : 'LR' + n;
			lost.push(Array.from({ length: count }, (_, i) => {
				let x, srcs;
				if (n === 1) {   // the first round's losers in pairs: none from a bye
					const real = [2 * i, 2 * i + 1].filter((m) => !isBye(m)).length;
					x = { kind: real === 2 ? 'match' : real === 1 ? 'bye' : 'gone' };
					srcs = [{ of: wk(0) + '-' + 2 * i, win: false }, { of: wk(0) + '-' + (2 * i + 1), win: false }];
				} else if (n % 2 === 0) {   // a loser dropping in from winners' round j + 1, crossed
					const m = size >> (j + 1), at = m === 1 ? 0 : j % 2 ? m - 1 - i : (i + m / 2) % m;
					const none = n === 2 && lost[0][i].kind === 'gone';   // nobody comes up from the round before
					x = { kind: none ? 'bye' : 'match', unfed: none, from: 'Loser of ' + short(j) + (m > 1 ? ' ' + (at + 1) : '') };
					srcs = [{ of: 'l' + (n - 1) + '-' + i, win: true }, { of: wk(j) + '-' + at, win: false }];
				} else {
					x = { kind: 'match' };
					srcs = [{ of: 'l' + (n - 1) + '-' + 2 * i, win: true }, { of: 'l' + (n - 1) + '-' + (2 * i + 1), win: true }];
				}
				if (drawn) {
					x.mk = 'l' + n + '-' + i;
					x.at = null;
					reg(x.mk, srcs, lshort + (count > 1 ? ' ' + (i + 1) : ''), lname + ' · Match ' + (i + 1), 'l' + n, i, lname);
				}
				return x;
			}));
		}
		// Byes on the losers' side as on the winners' (UV, 4 Dec: "The rule for
		// showing/hiding byes in the bracket should also apply to the losers bracket
		// in double elimination"): two byes feeding the same match (a pair of an
		// even round, into the round after) have no boxes and no lines, their
		// places kept, and no line into the match they feed
		for (let n = 2; n < lr; n += 2) {
			const now = lost[n - 1], next = lost[n];
			for (let i = 0; 2 * i + 1 < now.length; i++) {
				if (now[2 * i].kind !== 'bye' || now[2 * i + 1].kind !== 'bye') continue;
				now[2 * i].kind = now[2 * i + 1].kind = 'gone';
				next[i].unfed = true;
			}
		}
		const lcols = lost.map((slots, k) => ({ rk: 'l' + (k + 1), name: k + 1 === lr ? 'Losers\u2019 final' : 'Losers\u2019 R' + (k + 1), slots, join: k + 1 < lr && (k + 1) % 2 === 0 ? 'pair' : 'straight' }));
		if (drawn) {
			reg('gf-0', [{ of: 'k1-0', win: true }, { of: 'l' + lr + '-0', win: true }], 'DL', 'Double Life · Match 1', 'gf', 0, 'Double Life');
			if (o.grand_final_reset) reg('gr-0', null, 'Reset', 'Double Life reset · Match 1', 'gr', 0, 'Double Life reset');
		}
		return [doubleOf(cols, lcols, o.grand_final_reset, drawn)];
	}
	// A double knockout ending with a Plate (UV, 4 Dec, on the panel: "First-
	// round losers"): the main event a straight knockout to its Final, no third
	// place; under it, a grey line between, the Plate, a knockout of those
	// beaten in the main event's first full round (after a Prelim, below), its
	// rounds named "Plate final", "Plate semi-finals"…, kept apart (p). No
	// grand final and no line between them: they are two events. Fewer than
	// two first-round losers, no Plate to play.
	// places: the draw's own; srcs: a knockout filled from the tables, each
	// place where its player comes from
	function plateOf(c, o, places, srcs0) {
		const laid = places || srcs0;
		const main = knockoutOf(c, false, Object.assign({}, o, { third_place: false }), false, places ? { places } : srcs0 ? { srcs: srcs0 } : null);
		const size = laid ? laid.length : koSize(c, false), sheet = drawSheet(size);
		const filled = (p) => (laid ? !!laid[p] : sheet[p] <= c);   // a first-round place with somebody coming into it
		const real = (i) => filled(2 * i) && filled(2 * i + 1);         // a first-round match with two
		const first = Array.from({ length: size / 2 }, (_, i) => i);
		// A first round with byes is a Prelim, so the Plate takes the losers of the
		// first full round after it (UV, 4 Dec: "Plate event also seems to break
		// since its reading first round (even when first round is prelim)"; the
		// Prelim's losers are out, Claude's): a match there with two coming
		// into it, one from each match feeding it that has anybody in it
		const prelim = size > 2 && first.some((i) => !real(i));
		const comes = (i) => filled(2 * i) || filled(2 * i + 1);
		const feeds = prelim ? Array.from({ length: size / 4 }, (_, j) => j).filter((j) => comes(2 * j) && comes(2 * j + 1)) : first.filter(real);
		const beaten = feeds.length;
		if (beaten < 2) return [...main, node('p', 'mg-matches-none mg-plate-none', 'The Plate starts once the first full round has two matches to lose.')];
		// Each Plate place says whose loser comes into it (UV, 4 Dec: "plate events
		// should show where players come from where possible to show that they are
		// not coming from the prelim round"), as a drop does: the round short, as
		// the live draw's slots say it (SF, QF, else R and its number), and the
		// match's number in it; laid on the Plate's draw sheet as players are
		const f = Math.log2(size) - (prelim ? 1 : 0);
		const short = ({ 1: 'Final', 2: 'SF', 3: 'QF' })[f] || 'R' + (prelim ? 2 : 1);
		const froms = laidOut(feeds.map((j) => 'Loser of ' + short + ' ' + (j + 1)), koSize(beaten, false));
		// Drawn, each Plate place is that match's loser, who shows once it is played
		const srcs = laid ? laidOut(feeds.map((j) => ({ of: 'k' + f + '-' + j, win: false })), koSize(beaten, false)) : null;
		return [...main, ...knockoutOf(beaten, false, o, true, srcs ? { srcs } : { froms })];
	}
	// Double elimination in one grid, so the two sides meet where they meet
	// (UV, 4 Dec: "where the losers bracket meets the winners again (grand
	// final), we should show that connection in the bracket view"): the
	// winners' side on rows 1 and 2, a grey line on row 3, the losers' side on
	// rows 4 and 5 (it is the longer, 2(k − 1) rounds to k). The winners' final
	// goes on straight, across any rounds the losers' side still has, into the
	// Grand final, level with it; the losers' final goes on into a line up the
	// gap before the Grand final, which joins the winners' line there. The
	// reset, when on, straight on from the Grand final.
	function doubleOf(cols, lcols, reset, drawn) {
		if (roundsView) {
			return roundsOf([...cols, ...lcols, { rk: 'gf', name: 'Double Life', slots: [{ kind: 'match', mk: drawn ? 'gf-0' : null }] }]
				.concat(reset ? [{ rk: 'gr', name: 'Double Life reset', slots: [{ kind: 'match', from: 'If needed', mk: drawn ? 'gr-0' : null }] }] : []));
		}
		const k = cols.length, L = lcols.length, grid = node('div', 'mg-bracket is-double');
		grid.style.setProperty('--mg-rounds', L + 1 + (reset ? 1 : 0));
		placeLane(grid, cols, 1, 2);
		for (let c = k + 1; c <= L; c++) {   // the winners' final's line across the losers' side's extra rounds
			const pass = node('div', 'mg-pass');
			pass.style.gridColumn = String(c);
			pass.style.gridRow = '2';
			grid.append(pass);
		}
		const line = node('div', 'mg-lane-line');
		line.style.gridColumn = '1 / ' + (L + 1);
		line.style.gridRow = '3';
		grid.append(line);
		placeLane(grid, lcols, 4, 5);
		const gfHead = roundHead('gf', 'Double Life', matchRule('gf', 0));
		gfHead.style.gridColumn = String(L + 1);
		gfHead.style.gridRow = '1';
		const gf = node('div', 'mg-round is-fed mg-gf');
		gf.style.gridColumn = String(L + 1);
		gf.style.gridRow = '2 / 6';
		const top = node('div', 'mg-gf-top'), pair = node('div', 'mg-pair' + (reset ? ' is-straight' : ' is-final')), slotBox = node('div', 'mg-slot');
		slotBox.append(matchBox('gf', 0, 'Double Life', null, true, drawn ? 'gf-0' : null));
		pair.append(slotBox);
		top.append(pair);
		gf.append(top, node('div', 'mg-gf-mid'), node('div', 'mg-gf-end'));
		grid.append(gfHead, gf);
		if (reset) {
			const head = roundHead('gr', 'Double Life reset', matchRule('gr', 0)), col = node('div', 'mg-round is-fed');
			const p = node('div', 'mg-pair is-final'), b = node('div', 'mg-slot');
			b.append(matchBox('gr', 0, 'Double Life reset', 'If needed', true, drawn ? 'gr-0' : null));
			p.append(b);
			col.append(p);
			head.style.gridColumn = col.style.gridColumn = String(L + 2);
			head.style.gridRow = '1';
			col.style.gridRow = '2';
			grid.append(head, col);
		}
		return grid;
	}
	/* ---------- Round robin (UV, 4 Dec) ----------
	   "round robin should show table in the bracket view. I should be able to
	   fill the round robin and shuffle like the elimination formats." As the
	   live round robin (tournaments.md, "Round robin"): the rounds paired by the
	   circle method from the draw's order (private.tdc_round_robin_fixtures:
	   the first held still, alternating home and away, the last moving to
	   second each round; an odd field rests one player a round; each further
	   meeting swaps home and away and follows on in rounds). Its bracket view
	   is the table (robinTable); its Rounds view the rounds, R1, R2…, a rest
	   shown as a bye. Match keys r<round>-<place>, so a round's and a match's
	   win condition are the ones the rounds always had. */
	function circleRounds(n, meetings) {
		let list = [...Array(n).keys()];
		if (n % 2) list.push(null);
		const m = list.length, base = [];
		for (let r = 0; r < m - 1; r++) {
			const pairs = [];
			let rest = null;
			for (let i = 0; i < m / 2; i++) {
				let a = list[i], b = list[m - 1 - i];
				if (i === 0 && r % 2 === 1) [a, b] = [b, a];
				if (a === null || b === null) { rest = a === null ? b : a; continue; }
				pairs.push([a, b]);
			}
			base.push({ pairs, rest });
			list = [list[0], list[m - 1], ...list.slice(1, m - 1)];
		}
		const out = [];
		for (let c = 0; c < Math.max(1, meetings); c++) for (const rd of base) out.push({ pairs: rd.pairs.map(([a, b]) => (c % 2 ? [b, a] : [a, b])), rest: rd.rest, meeting: c });
		return out;
	}
	// The groups (UV, 4 Dec: "you now know how to run the groups then knockout
	// as well. so Implement"), as the live groups (tournaments.md, "Groups then
	// knockout"): a group for every four players unless set, at least two;
	// the draw's order shared out snake-wise (1 into A, 2 into B, and back
	// again), as the live draw shares seeds; each group a round robin. A round
	// robin is one group. Each a list of the draw's places (or, before a draw,
	// of the confirmed in their order).
	const groupsOf = (c, o) => o.groups || Math.max(2, Math.floor(c / 4));
	function poolPlaces(n, o) {
		const g = isGroups() ? groupsOf(n, o) : 1, pools = Array.from({ length: g }, () => []);
		for (let p = 0; p < n; p++) {
			const lap = Math.floor(p / g), at = p % g;
			pools[lap % 2 ? g - 1 - at : at].push(p);
		}
		return pools;
	}
	const LETTER = (i) => String.fromCharCode(65 + i);
	const tablePrefix = () => (isGroups() ? 'g' : 'r');
	// A table format's matches: each group's rounds by the circle method, a
	// round's matches running on across the groups (as the live positions do),
	// keyed g<round>-<n> for groups and r<round>-<n> for a round robin, so a
	// round's and a match's win condition are the ones the rounds always had
	function robinOf(c, o) {
		const n = DRAWN ? DRAWN.length : c, prefix = tablePrefix(), pools = poolPlaces(n, o), groups = isGroups();
		const byPool = pools.map((pl) => (pl.length < 2 ? [] : circleRounds(pl.length, o.meetings).map((rd) => ({
			pairs: rd.pairs.map(([a, b]) => [pl[a], pl[b]]), rest: rd.rest == null ? null : pl[rd.rest], meeting: rd.meeting
		}))));
		const at = new Map(), cols = [];
		for (let r = 0; r < Math.max(0, ...byPool.map((x) => x.length)); r++) {
			const rk = prefix + (r + 1), name = 'R' + (r + 1), slots = [];
			let i = 0;
			byPool.forEach((rounds, gi) => {
				const rd = rounds[r], head = groups ? 'Group ' + LETTER(gi) + ' · ' : '';
				if (!rd) return;
				for (const [a, b] of rd.pairs) {
					const mk = rk + '-' + i;
					if (DRAWN) reg(mk, [{ place: a }, { place: b }], name + ' M' + (i + 1), head + name + ' · Match ' + (i + 1), rk, i, name);
					at.set(rd.meeting + ':' + a + ':' + b, mk);
					at.set(rd.meeting + ':' + b + ':' + a, mk);
					slots.push({ kind: 'match', mk: DRAWN ? mk : null });
					i++;
				}
				if (DRAWN && rd.rest != null) {
					const mk = rk + '-' + i;
					reg(mk, [{ place: rd.rest }, NONE], name + ' rest', head + name, rk, i, name);
					slots.push({ kind: 'bye', mk });
					i++;
				}
			});
			cols.push({ rk, name, slots });
		}
		if (!roundsView) return robinTable(pools, at);
		const list = roundsOf(cols);
		// The first round's players slide when the draw is shuffled (flip)
		const first = list.querySelector('.mg-rounds-round');
		if (first) first.querySelectorAll('.mg-side[data-key]').forEach((x) => { x.dataset.flip = ''; });
		return list;
	}
	// The table (UV, 4 Dec: "The round robin table is supposed to show players
	// in first column and first row (repeated)"; "player's score will be in row
	// and opponent score in corresponding column"; "If players meet more than
	// once in the round robin, then it will go into a new repeat table"), as
	// the format card's preview draws it: the players down the left and across
	// the top in the draw's order (the confirmed in their order before it), a
	// player's own square shaded; each square the row player's score against
	// the column's, so the opponent's is in the square across the line (a
	// draft yellow, a published winner's green and loser's grey, W/O to the one
	// awarded it and 0 to the other); a tap on a square opens its match, as a box does. A table a
	// meeting, "Meeting 2" over the second (Claude's words); a table a group,
	// "Group A" over it, its meetings under it.
	function robinTable(pools, at) {
		const confirmed = confirmedSides().map((e) => e.key), keyAt = (p) => (DRAWN ? DRAWN[p] : confirmed[p]);
		if (!pools.some((pl) => pl.length)) return node('p', 'mg-matches-none mg-robin', 'The table fills as players are confirmed.');
		const meetings = Math.max(1, formatOptions().meetings), groups = pools.length > 1, stats = tableStats();
		const who = (k) => {
			const e = entryByKey(k) || {}, w = node('span', 'mg-cross-who'), pic = node('span', 'mg-cross-pic');
			pic.append(isTeam(e) ? teamFace(e) : face(e.avatar_path, e.display_name));   // as a box's side: the picture alone, no rating badge (too small to hold one)
			w.append(pic, node('span', 'mg-cross-name', shortName(e)));
			return w;
		};
		const wrap = node('div', 'mg-robin');
		pools.forEach((pl, gi) => {
			for (let m = 0; m < meetings; m++) {
				const said = [groups ? 'Group ' + LETTER(gi) : '', meetings > 1 ? 'Meeting ' + (m + 1) : ''].filter(Boolean).join(' · ');
				if (said) wrap.append(node('h3', 'mg-robin-meeting', said));
				const t = node('table', 'mg-cross'), thead = node('thead'), hr = node('tr'), body = node('tbody');
				hr.append(node('th', 'mg-cross-corner'));
				for (const p of pl) { const th = node('th'); th.scope = 'col'; th.append(who(keyAt(p))); hr.append(th); }
				// Each row ends with the player's points (UV, 4 Dec: "at the end of
				// each row in round-robin you can show the total points for each
				// player"): every meeting's, on each meeting's table (Claude's)
				const ptsHead = node('th', 'mg-cross-pts', 'Pts');
				ptsHead.scope = 'col';
				hr.append(ptsHead);
				thead.append(hr);
				for (const a of pl) {
					const tr = node('tr'), th = node('th'), k = keyAt(a);
					th.scope = 'row';
					th.append(who(k));
					tr.append(th);
					tr.dataset.key = k;
					tr.dataset.flip = '';   // the rows slide when the draw is shuffled (flip)
					for (const b of pl) {
						const td = node('td', a === b ? 'is-self' : null), mk = DRAWN && a !== b ? at.get(m + ':' + a + ':' + b) : null;
						if (mk) td.append(crossCell(mk, k, keyAt(b)));
						tr.append(td);
					}
					const x = DRAWN && stats.get(k);
					tr.append(node('td', 'mg-cross-pts', x ? String(pointsOf(x)) : '0'));
					body.append(tr);
				}
				t.append(thead, body);
				const scroll = node('div', 'mg-cross-scroll');
				scroll.append(t);
				wrap.append(scroll);
			}
		});
		return wrap;
	}
	// Each player's counts from the settled table matches, every meeting: wins,
	// draws, frames won and lost (a walkover a win, no frames), as the live
	// tables count them; points 3 a win and 1 a draw
	function tableStats() {
		const stats = new Map((DRAWN || []).map((k, p) => [k, { k, at: p, w: 0, d: 0, fw: 0, fl: 0 }]));
		for (const [mk, m] of SRC) {
			if (!m.rk.startsWith(tablePrefix())) continue;
			const sd = sidesOf(mk), r = resultOf(mk, sd), h = stats.get(sd[0].key), a = stats.get(sd[1].key);
			if (!r || !(r.award || r.published) || !h || !a) continue;
			if (r.award) { (r.award === 'home' ? h : a).w++; continue; }
			h.fw += r.home; h.fl += r.away; a.fw += r.away; a.fl += r.home;
			if (r.home === r.away) { h.d++; a.d++; } else (r.home > r.away ? h : a).w++;
		}
		return stats;
	}
	const pointsOf = (x) => 3 * x.w + x.d;
	// A group's players best first: points, then frames won less lost, then
	// frames won, as the live tables rank by default; the draw's order between
	// those level
	function ranked(pl) {
		const stats = tableStats(), list = pl.map((p) => stats.get(DRAWN[p])).filter(Boolean), diff = (x) => x.fw - x.fl;
		return list.sort((x, y) => pointsOf(y) - pointsOf(x) || diff(y) - diff(x) || y.fw - x.fw || x.at - y.at).map((x) => x.k);
	}
	// The knockout after the tables (UV, 4 Dec), as the live tdc_make_knockout:
	// each group's top players as its table ranks them, the firsts by group,
	// then the seconds, laid on the draw as seeds, so the bracket crosses the
	// groups by itself (A1 v B2, B1 v A2); a round robin's top N in their
	// order. Filled by itself (UV, 4 Dec: "Once winners are known in a group
	// for knock-out the bracket matches should be filled automatically. This
	// will only happen once all matches in a group are completed"): each place
	// says where its player comes from ("A1", grey) until every match of that
	// group is settled, then holds the one its table puts there; a group
	// settled fills its places while another plays on. Make the knockout, on
	// Run the draw, stays (UV, 4 Dec: "Keep the make the knockout"): it lays
	// who goes through as the tables stand, kept as draw.knockout, its own
	// places, which then stand in place of the filling. Before the draw, the
	// empty bracket of n.
	function knockoutPlaces() {
		const kp = event.draw && event.draw.knockout;
		return DRAWN && Array.isArray(kp) && kp.length >= 2 && kp.every((k) => k === null || entryByKey(k)) ? kp : null;
	}
	const ORDINAL = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
	// Each knockout place in seed order, as where its player comes from: { pool,
	// rank, said }, a group's letter and place ("A1"), a round robin's place
	// ("1st", Claude's words)
	function seedSources(o) {
		const pools = poolPlaces(DRAWN.length, o), out = [];
		if (isGroups()) {
			for (let place = 0; place < o.through; place++) pools.forEach((pl, gi) => { if (pl.length > place) out.push({ pool: gi, rank: place, said: LETTER(gi) + (place + 1) }); });
		} else for (let i = 0; i < Math.min(o.knockout_top || 0, pools[0].length); i++) out.push({ pool: 0, rank: i, said: ORDINAL(i + 1) });
		return out;
	}
	// The player a knockout place holds once every match in its group is
	// settled (a published score or a walkover); till then its words
	function poolSide(src) {
		const pl = poolPlaces(DRAWN.length, formatOptions())[src.pool];
		if (!pl) return NONE;
		const keys = new Set(pl.map((p) => DRAWN[p]).filter(Boolean));
		const done = tableKeys().every((mk) => {
			const sd = sidesOf(mk);
			if (!sd[0].key || !sd[1].key || !(keys.has(sd[0].key) || keys.has(sd[1].key))) return true;   // a rest, or another group's
			const r = resultOf(mk, sd);
			return !!(r && (r.award || r.published));
		});
		if (!done) return { wait: src.said };
		const k = ranked(pl)[src.rank];
		return k ? { key: k } : NONE;
	}
	function koFromTables(n, o) {
		const kp = knockoutPlaces(), double = o.knockout_format === 'double_elimination';
		if (kp) return knockoutOf(kp.filter(Boolean).length, double, o, false, { places: kp });
		if (!DRAWN) return knockoutOf(n, double, o);
		const seeds = seedSources(o);
		if (seeds.length < 2) return knockoutOf(n, double, o);
		return knockoutOf(seeds.length, double, o, false, { srcs: laidOut(seeds, koSize(seeds.length, double)) });
	}
	// Who goes through, in seed order, each with how the table placed them ("A1")
	function qualifiers() {
		const o = formatOptions(), pools = poolPlaces(DRAWN.length, o), out = [];
		if (isGroups()) {
			const lists = pools.map(ranked);
			for (let place = 0; place < o.through; place++) lists.forEach((list, gi) => { if (list[place]) out.push({ key: list[place], said: LETTER(gi) + (place + 1) }); });
		} else ranked(pools[0]).slice(0, o.knockout_top).forEach((k, i) => out.push({ key: k, said: String(i + 1) }));
		return out;
	}
	const tableKeys = () => [...SRC.keys()].filter((mk) => SRC.get(mk).rk.startsWith(tablePrefix()));
	const unsettled = () => tableKeys().filter((mk) => { const sd = sidesOf(mk); if (!sd[0].key || !sd[1].key) return false; const r = resultOf(mk, sd); return !(r && (r.award || r.published)); }).length;
	// A square of the table: the row player's (me) score against them, a tap opening the match
	function crossCell(mk, me, them) {
		const m = SRC.get(mk), sd = sidesOf(mk), r = resultOf(mk, sd), side = sd[0].key === me ? 'home' : 'away', other = side === 'home' ? 'away' : 'home';
		const b = node('button', 'mg-cross-cell');
		b.type = 'button';
		b.dataset.noDots = '';
		if (r && r.award) {
			b.textContent = r.award === side ? 'W/O' : '0';   // the other side 0 (UV, 4 Dec: "walk overs should be marked as 0 on player who \"lost\"")
			b.classList.add(r.award === side ? 'is-won' : 'is-lost');
		} else if (r && r.started) {
			b.textContent = String(r[side]);
			b.classList.add(!r.published ? 'is-draft' : r[side] > r[other] ? 'is-won' : r[side] < r[other] ? 'is-lost' : 'is-level');
		}
		b.setAttribute('aria-label', m.title + '. ' + shortName(entryByKey(me) || {}) + ' v ' + shortName(entryByKey(them) || {}) + (r && r.started ? ', ' + r[side] + ' to ' + r[other] : '') + '. Open the match');
		b.addEventListener('click', () => matchCard(mk));
		return b;
	}
	// The Rounds view (UV, 4 Dec: "Rounds view should be almost exact same as
	// bracket view but players on left and right with score in the middle.
	// clicking on match should open the pop-up the same as the bracket view
	// does"): the bracket's rounds one under another, each its heading (the
	// rule under it where the round shares one) and a row for each match, the
	// bracket's own box laid across (sandbox.css): home at the left, the scores
	// meeting in the middle, away at the right. The same boxes and headings, so
	// every tap is the bracket's. A double knockout's winners' rounds, then the
	// losers', then the grand final and its reset; a Plate under its main
	// event, a line between. A place two byes leave empty is not listed.
	function roundsOf(cols, cls) {
		const list = node('div', 'mg-rounds' + (cls ? ' ' + cls : ''));
		for (const c of cols) {
			const shown = c.slots.map((x, i) => [x, i]).filter(([x]) => x.kind !== 'gone');
			if (!shown.length) continue;
			const shared = sharedRule(c.rk, c.slots.flatMap((x, i) => (x.kind === 'match' ? [i] : [])));
			const round = node('div', 'mg-rounds-round');
			round.append(roundHead(c.rk, c.name, shared));
			for (const [x, i] of shown) round.append(x.kind === 'bye' ? (x.mk ? byeBox(x.mk, x.at) : byeWords(x.from)) : matchBox(c.rk, x.i != null ? x.i : i, c.name, x.from, !!shared, x.mk, x.at));
			list.append(round);
		}
		return list;
	}
	// The switch between the bracket and the Rounds view (UV, 4 Dec: "there
	// should be a toggle at the top of bracket view to switch to rounds view
	// (again, no label)"): the site's switch centred over the draw, its knob
	// the bracket or the list, its label for screen readers alone, as the
	// players' compact view's. Kept in this browser (Claude's). Built once and
	// left in place at each drawing, so a redraw never makes it again under a
	// finger.
	const ROUNDS_STORE = 'tdc.sandbox.create.rounds';
	let roundsView = false, roundsRow = null;
	try { roundsView = localStorage.getItem(ROUNDS_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'the view kept in this browser could not be read, so the bracket shows.', e, statusEl); }
	function roundsSwitch() {
		if (roundsRow) return roundsRow;
		roundsRow = node('div', 'field mg-matches-view');
		roundsRow.innerHTML = '<label for="mg-rounds-view" class="visually-hidden">Rounds view</label><input type="checkbox" id="mg-rounds-view" data-icon-on="list" data-icon-off="bracket">';
		const box = roundsRow.querySelector('input');
		box.checked = roundsView;
		box.addEventListener('change', () => {
			roundsView = box.checked;
			try { localStorage.setItem(ROUNDS_STORE, roundsView ? '1' : '0'); }
			catch (e) { TDC.error(AREA, 'the view could not be kept in this browser; it holds until the page is left.', e, statusEl); }
			redrawMatches();
		});
		return roundsRow;
	}
	// Round robin, a group stage or Swiss: a row for each round, its heading and its setting
	function roundRows(n, prefix) {
		const list = node('div', 'mg-round-rows');
		for (let k = 1; k <= n; k++) {
			const rk = prefix + k, row = node('div', 'mg-round-row'), w = ruleWords(roundRule(rk));
			row.append(roundHead(rk, 'R' + k), node('span', 'mg-round-rule' + (sameRule(roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), w.main + (w.more ? ' · ' + w.more : '')));
			list.append(row);
		}
		return list;
	}
	const stage = (name) => node('h3', 'mg-stage', name);
	// Every format's matches (UV, 4 Dec: "Include all formats"), for c confirmed
	// sides, as the live draw makes them (docs/systems/tournaments.md): the two
	// knockouts; a round robin's rounds (c − 1, or c when odd, each pair meeting
	// as often as set); Swiss's rounds (as set, else enough to find a winner);
	// a table's top players on into a knockout of the format set; groups then
	// knockout, the groups' rounds (as the biggest group's round robin, snake
	// seeding: a group for every four players unless set, at least two, two
	// players a group at least), then a knockout of those through from each
	// group. Each stage headed when there are two, its rounds kept apart (g, r,
	// k, l: their own settings, as each stage takes its own rules).
	function drawMatches() {
		const box = document.getElementById('mg-matches'), c = sidesConfirmed(), f = event.format, o = formatOptions();
		SRC = new Map();
		MEMO = new Map();
		DRAWN = placesNow();
		const ko = (sides) => knockoutOf(sides, o.knockout_format === 'double_elimination', o);
		const parts = [];
		if (f === 'single_elimination' || f === 'double_elimination') parts.push(...knockoutOf(c, f === 'double_elimination', o, false, DRAWN ? { places: DRAWN } : null));
		else if (f === 'round_robin') {
			const rr = robinOf(c, o);
			if (o.knockout_top) parts.push(stage(roundsView ? 'Rounds' : 'Table'), rr, stage('Knockout'), ...koFromTables(Math.min(o.knockout_top, c), o));
			else parts.push(rr);
		} else if (f === 'swiss') {
			const rows = roundRows(o.swiss_rounds || ROW_ROUNDS.swiss(c), 'r');
			if (o.knockout_top) parts.push(stage('Rounds'), rows, stage('Knockout'), ...ko(Math.min(o.knockout_top, c)));
			else parts.push(rows);
		} else if (f === 'groups_knockout') {
			const g = o.groups || Math.max(2, Math.floor(c / 4));
			if (c < 2 * g) parts.push(node('p', 'mg-matches-none', g + ' groups need at least ' + 2 * g + ' confirmed players, and this has ' + c + '.'));
			else parts.push(stage('Groups'), robinOf(c, o), stage('Knockout'), ...koFromTables(Math.min(g * o.through, c), o));
		} else throw new Error('there are no match settings drawn for the format "' + f + '".');
		// The switch over the draw where there is a bracket to turn into rounds
		const view = roundsSwitch();
		view.hidden = !parts.some((x) => x.classList && ['mg-bracket', 'mg-rounds', 'mg-robin'].some((k) => x.classList.contains(k)));
		for (const old of [...box.children]) if (old !== view) old.remove();
		if (view.parentNode !== box) box.prepend(view);   // left where it is once there: taken out and put back, its knob stops short
		const strip = tablesStrip();
		box.append(...(strip ? [strip] : []), ...parts);
	}
	/* ---------- The draw (UV, 4 Dec) ----------
	   "clicking in the empty space on the bracket should bring up the pop-up for
	   running the tournament"; "since draw is not made, they should see button
	   to shuffle and fill the draw"; "TD will drag and drop players between
	   matches as needed". The draw is not made by itself here (UV, 4 Dec, on the
	   panel: until Shuffle and fill, reversing 28 Nov's for this page). Kept on
	   the dummy tournament as draw.places: the first round's places in draw
	   order (match i is places 2i and 2i + 1, home first), each an entry's key or
	   null (a bye). Knockouts only (single, double, a Plate's main event); the
	   rest later (STATUS). Until a match is started it follows the confirmed as
	   the live draw does (tournaments.md, "The draw follows the confirmed
	   players"): anybody no longer confirmed comes out, their opponent on a bye;
	   a newly confirmed player takes the first open place; when the confirmed
	   need another size (or the format another, double elimination's 4 at
	   least) it is laid out again at that size in the same order (Claude's). */
	const isKnockout = () => event.format === 'single_elimination' || event.format === 'double_elimination';
	const isRoundRobin = () => event.format === 'round_robin';
	const isGroups = () => event.format === 'groups_knockout';
	const isTable = () => isRoundRobin() || isGroups();   // a format whose draw is an order for its tables
	const doubleDraw = () => event.format === 'double_elimination' && formatOptions().de_finish !== 'plate';
	// The keys in seed order (the place each stands in on the draw sheet)
	function inOrder(places) {
		const sheet = drawSheet(places.length);
		return places.map((k, p) => [sheet[p], k]).filter((x) => x[1]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
	}
	// keys in seed order laid onto a draw of size, the byes on the places the last seeds would take
	const laidOut = (order, size) => drawSheet(size).map((seed) => order[seed - 1] || null);
	// The draw as it stands, followed; null with none (or not a knockout, or
	// under two confirmed). Once a match is started the draw is the director's
	// alone and follows no more, as the live draw (tournaments.md, "The draw
	// stops following once a match is started"): only an entry gone altogether
	// comes out.
	function placesNow() {
		const d = event.draw;
		if (!d || !Array.isArray(d.places) || !(isKnockout() || isTable())) return null;
		const sides = confirmedSides(), keys = new Set(sides.map((e) => e.key));
		if (sides.length < 2) return null;
		// A round robin's or the groups': the order the circle method pairs and
		// the groups share out, nobody empty in it (Claude's: a newly confirmed
		// player goes on the end, until play starts)
		if (isTable()) {
			if (playStarted()) { const kept = d.places.filter((k) => entryByKey(k)); return kept.length >= 2 ? kept : null; }
			const places = d.places.filter((k) => keys.has(k));
			for (const e of sides) if (!places.includes(e.key)) places.push(e.key);
			return places;
		}
		const size = koSize(sides.length, doubleDraw());
		if (playStarted() && d.places.length === size) return d.places.map((k) => (entryByKey(k) ? k : null));
		let places = d.places.map((k) => (keys.has(k) ? k : null));
		const placed = new Set(places.filter(Boolean));
		const late = sides.filter((e) => !placed.has(e.key)).map((e) => e.key);
		if (places.length !== size) places = laidOut(inOrder(places).concat(late), size);
		else for (const k of late) places[places.indexOf(null)] = k;
		return places;
	}
	// keep: the draw's other parts (its hand changes, the knockout made) kept;
	// else a new draw, as a shuffle or a fill makes one
	function keepDraw(places, statusTo, more, keep) {
		if (!commit(Object.assign({ draw: places ? (keep ? withDraw({ places }) : { places }) : null }, more || {}), statusTo)) return false;
		redrawMatches();
		return startArrivals(statusTo);
	}
	function shuffled(list) {
		const a = list.slice();
		for (let i = a.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a;
	}

	/* ---------- Playing the draw (UV, 4 Dec) ----------
	   "clicking on a match should allow user to enter scores for the match, set
	   lag winner, etc.", as the live draw's ⋯ card (tournaments.md, "A match's
	   buttons behind a ⋯", tournament-bracket.js controls): Start match first,
	   the score a draft (yellow) on every change, Publish settles it (UV, 4 Dec,
	   on the panel). Kept on the dummy tournament as results, a match's key
	   (its round's key, a dash, its place from the top) to { sides: [key, key],
	   started, home, away, lag: 'home' | 'away' | null, published, award: 'home'
	   | 'away' | null }. A result counts only while the same two are in the
	   match (sides), so a shuffle, a drag or a result undone before it leaves it
	   behind rather than moving the wrong player on.
	   Who is in each match is worked out at each drawing, never kept: SRC holds,
	   for each drawn match, where its two sides come from ({ place } on the
	   draw, { of, win } the winner or loser of another match), so a published
	   winner goes on, a loser drops to the losers' side or into the Plate, and a
	   bye goes through unplayed. The reset is played only when the losers'
	   side's player wins the grand final. */
	let SRC = new Map(), MEMO = new Map(), DRAWN = null;
	const NONE = { none: true };   // nobody comes: a bye
	const results = () => (event.results && typeof event.results === 'object' && !Array.isArray(event.results) ? event.results : (event.results = {}));
	const playStarted = () => Object.values(results()).some((r) => r && (r.started || r.award));
	function reg(mk, srcs, label, title, rk, i, round) { SRC.set(mk, { srcs, label, title, rk, i, round }); }
	function sideOf(src) {
		if (!src || src.none) return NONE;
		if ('place' in src) { const list = src.from || DRAWN, k = list && list[src.place]; return k ? { key: k } : NONE; }
		if ('pool' in src) return poolSide(src);   // a knockout place filled from a table
		if (src.open) return { wait: 'Empty' };    // an added match's place, before anybody is put in it
		if ('key' in src) return entryByKey(src.key) ? { key: src.key } : { wait: 'Empty' };   // placed by hand
		const o = outcome(src.of);
		return src.win ? o.winner : o.loser;
	}
	// A match's two sides: { key } somebody, { wait } words for who will come, or NONE
	function sidesOf(mk) {
		if (MEMO.has(mk)) return MEMO.get(mk);
		const m = SRC.get(mk);
		let out;
		if (!m) out = [NONE, NONE];
		else if (mk === 'gr-0') {
			const g = outcome('gf-0'), gs = sidesOf('gf-0');
			out = !g.done ? [{ wait: 'If needed' }, { wait: 'If needed' }] : g.winner.key && g.winner.key === gs[0].key ? [NONE, NONE] : gs;
		} else out = m.srcs.map((s, j) => sideOf(wireAt(mk, j) || s));
		MEMO.set(mk, out);
		return out;
	}
	/* The draw changed by hand (UV, 4 Dec: "allow move anywhere in the draw via
	   drag and drop"; "adding/managing matches in a round can sit in the round
	   pop-up"), as the live draw does it (tournaments.md, "Dragging players
	   onto the draw", "Editing a draw that is already running"): a match's
	   place keeps where the draw puts it, unless draw.wires says otherwise,
	   keyed "<match>:<0|1>": { key } a player placed there by hand, or { of,
	   win } the winner (or loser) of another match. draw.added: each round's
	   matches added in its card, by number, starting empty ({ open }). The
	   bracket's lines stay where the draw draws them (Claude's): a place moved
	   says "Winner of …" in words. */
	const drawWires = () => (event.draw && event.draw.wires && typeof event.draw.wires === 'object' ? event.draw.wires : {});
	const drawAdded = () => (event.draw && event.draw.added && typeof event.draw.added === 'object' ? event.draw.added : {});
	const wireAt = (mk, j) => drawWires()[mk + ':' + j] || null;
	const srcAt = (mk, j, wires) => { const m = SRC.get(mk), w = (wires || drawWires())[mk + ':' + j]; return w || (m && m.srcs ? m.srcs[j] : NONE); };
	// The matches a match's winner or loser goes on to
	function fedBy(mk, wires) {
		const out = [];
		for (const [k, m] of SRC) {
			if (!m.srcs) { if (k === 'gr-0' && mk === 'gf-0') out.push(k); continue; }
			if ([0, 1].some((j) => srcAt(k, j, wires).of === mk)) out.push(k);
		}
		return out;
	}
	// Every match a match leads on to, however far
	function downstream(mk, wires) {
		const seen = new Set(), todo = [mk];
		while (todo.length) for (const n of fedBy(todo.pop(), wires)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
		return seen;
	}
	const settledResult = (r) => !!(r && (r.award || r.published));
	// A match's result taken out of all, and whatever it put through out of
	// later rounds (the live private.tdc_clear_fixture_forward)
	function clearForward(all, mk, wires, seen) {
		seen = seen || new Set();
		if (seen.has(mk)) return;
		seen.add(mk);
		delete all[mk];
		for (const n of fedBy(mk, wires)) if (all[n]) clearForward(all, n, wires, seen);
	}
	// The draw and the results changed together, kept and drawn, then what is
	// ready started
	function keepPlay(changes, statusTo) {
		if (!commit(changes, statusTo)) return false;
		redrawMatches();
		return startArrivals(statusTo);
	}
	const withDraw = (fields) => Object.assign({}, event.draw || {}, fields);
	// Clear result, as the live draw's (tdc_clear_fixture_result; UV, 4 Dec:
	// "should be same as live site"): a place filled by hand goes back to
	// where the draw put it; each match that sent a player here with a result
	// reopens at 0–0 (started, its score a draft), its result and whatever it
	// put through taken out of later rounds; where nothing before it had a
	// result (a first round, a group), its own result and what it put through.
	// Nothing moves on again until a score is entered.
	function clearSteps(mk) {
		const wires = Object.assign({}, drawWires()), all = Object.assign({}, results());
		for (const j of [0, 1]) { const w = wires[mk + ':' + j]; if (w && 'key' in w) delete wires[mk + ':' + j]; }
		let reopened = 0;
		for (const j of [0, 1]) {
			const s = srcAt(mk, j, wires);
			if (!s || !s.of || !settledResult(resultOf(s.of, sidesOf(s.of)))) continue;
			const sd = sidesOf(s.of);
			for (const n of fedBy(s.of, wires)) clearForward(all, n, wires);
			all[s.of] = { sides: [sd[0].key, sd[1].key], started: true, home: 0, away: 0, lag: null, published: false, award: null };
			reopened++;
		}
		if (!reopened) clearForward(all, mk, wires);
		return { draw: withDraw({ wires }), results: all, reopened };
	}
	// Whether Clear result has anything to do: a result, a player placed by
	// hand, or a match before it with a result
	function clearable(mk) {
		const sd = sidesOf(mk);
		if (resultOf(mk, sd)) return true;
		return [0, 1].some((j) => { const w = wireAt(mk, j), s = srcAt(mk, j); return (w && 'key' in w) || (s && s.of && settledResult(resultOf(s.of, sidesOf(s.of)))); });
	}
	// The winning score for a match moved through by hand, from its own rule
	// (the live tdc_move_through): race to N, N–0; best of N, more than half;
	// anything else 1–0
	function throughScore(mk) {
		const m = SRC.get(mk), r = matchRule(m.rk, m.i);
		return r.win_type === 'race_to' ? r.target : r.win_type === 'best_of' ? Math.floor(r.target / 2) + 1 : 1;
	}
	/* Tables (UV, 4 Dec: "Build 1, 2, 3, 4, 5 and 6"), as the live draw's
	   (tournaments.md, "Tables", "Tables set in advance"): the tables in use,
	   event.tables, set on the Venues card (tables belong to a venue); a
	   match's table set by hand, draw.tables (a number, or 'none': no table,
	   held), else handed out, draw.auto. A match holds a table while both its
	   players are known and it is not finished; tables are handed out after
	   every change (redrawMatches), the first free one to each match waiting,
	   by round then place; a match being played keeps its table; one set in
	   advance takes its table back once its match is ready, from a match not
	   started, and waits for one being played. A finished match keeps its
	   number ("Played on table n"). */
	const tablesOf = () => (Array.isArray(event.tables) ? event.tables.filter((n) => Number.isInteger(n) && n >= 1 && n <= 999) : []);
	// "1-6, 9" into [1..6, 9]: { list } or { error }
	function parseTables(text) {
		const out = new Set();
		for (const part of String(text || '').split(',').map((x) => x.trim()).filter(Boolean)) {
			const m = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(part);
			if (!m) return { error: '“' + part + '” is not a table number or a range such as 1-8.' };
			const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
			if (a < 1 || b > 999 || b < a) return { error: 'Tables are numbered 1 to 999, a range low to high (1-8).' };
			for (let n = a; n <= b; n++) out.add(n);
			if (out.size > 99) return { error: 'A tournament uses 99 tables at most.' };
		}
		return { list: [...out].sort((x, y) => x - y) };
	}
	// [1..6, 9] as "1-6, 9"
	function formatTables(list) {
		const runs = [];
		for (const n of list) { const last = runs[runs.length - 1]; if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]); }
		return runs.map(([a, b]) => (a === b ? String(a) : a + '-' + b)).join(', ');
	}
	const tableSet = () => (event.draw && event.draw.tables && typeof event.draw.tables === 'object' ? event.draw.tables : {});
	const tableAuto = () => (event.draw && event.draw.auto && typeof event.draw.auto === 'object' ? event.draw.auto : {});
	const readyMatch = (mk) => { const sd = sidesOf(mk); return !!(sd[0].key && sd[1].key); };
	const finishedMatch = (mk) => settledResult(resultOf(mk, sidesOf(mk)));
	const holdsTable = (mk) => readyMatch(mk) && !finishedMatch(mk);
	const playingMatch = (mk) => { const r = resultOf(mk, sidesOf(mk)); return !!(r && r.started && !settledResult(r)); };
	// The table a match is on or will be: set by hand, else handed out; null for none
	function tableOf(mk, set, auto) {
		const s = (set || tableSet())[mk];
		if (s === 'none') return null;
		if (Number.isInteger(s)) return s;
		const a = (auto || tableAuto())[mk];
		return Number.isInteger(a) ? a : null;
	}
	// Who has each table now: a match being played first, then one ready
	function tableUse() {
		const use = new Map(), keys = [...SRC.keys()].filter(holdsTable);
		for (const pass of [true, false]) for (const mk of keys) {
			if (playingMatch(mk) !== pass) continue;
			const t = tableOf(mk);
			if (t != null && !use.has(t)) use.set(t, mk);
		}
		return use;
	}
	// The tables handed out again: the new draw.auto, or null when unchanged
	function assignTables() {
		if (!DRAWN) return null;
		const list = tablesOf(), set = tableSet(), was = tableAuto(), auto = {}, keys = [...SRC.keys()];
		for (const mk of keys) {
			const a = was[mk];
			if (!Number.isInteger(a)) continue;
			if (finishedMatch(mk)) auto[mk] = a;   // played on it
			else if (holdsTable(mk) && set[mk] === undefined && (playingMatch(mk) || list.includes(a))) auto[mk] = a;
		}
		const taken = new Map(), claim = (n, mk) => { if (!taken.has(n)) taken.set(n, mk); };
		for (const mk of keys) if (holdsTable(mk) && playingMatch(mk)) { const t = tableOf(mk, set, auto); if (t != null) claim(t, mk); }
		for (const mk of keys) if (holdsTable(mk) && !playingMatch(mk) && Number.isInteger(set[mk])) claim(set[mk], mk);
		for (const mk of keys) {
			if (!holdsTable(mk) || playingMatch(mk) || set[mk] !== undefined || !Number.isInteger(auto[mk])) continue;
			if (taken.has(auto[mk]) && taken.get(auto[mk]) !== mk) delete auto[mk]; else claim(auto[mk], mk);   // taken back by one set in advance
		}
		for (const mk of keys) {
			if (!holdsTable(mk) || set[mk] !== undefined || Number.isInteger(auto[mk])) continue;
			const free = list.find((n) => !taken.has(n));
			if (free == null) break;
			auto[mk] = free;
			claim(free, mk);
		}
		return JSON.stringify(auto) === JSON.stringify(was) ? null : auto;
	}
	const pairSaid = (mk) => sidesOf(mk).map(sideSaid).join(' v ');
	// On a match's box, for everybody: its table while it is to be played or
	// being played, or set in advance; waiting for one
	function boxTable(mk) {
		const set = tableSet()[mk], t = tableOf(mk), list = tablesOf();
		if (finishedMatch(mk)) return null;
		if (!readyMatch(mk)) return Number.isInteger(set) ? 'Table ' + set + ' · set in advance' : null;
		if (set === 'none') return null;
		if (t != null) return tableUse().get(t) === mk ? 'Table ' + t : 'Waiting for table ' + t;
		return list.length ? 'Waiting for a table' : null;
	}
	// In its card, as the live Tables page says it
	function cardTable(mk) {
		const set = tableSet()[mk], t = tableOf(mk), list = tablesOf();
		if (finishedMatch(mk)) return t != null ? 'Played on table ' + t + '.' : 'Finished.';
		if (set === 'none') return 'No table: held.';
		if (t != null) {
			if (!readyMatch(mk)) return 'Table ' + t + ' · set in advance.';
			const holder = tableUse().get(t);
			if (holder && holder !== mk) return 'Table ' + t + ' · waiting for it: in use by ' + pairSaid(holder) + '.';
			return 'Table ' + t + (Number.isInteger(set) ? ' · set by you.' : '.');
		}
		return list.length ? 'Waiting for the first available table from tables: ' + formatTables(list) + '.' : 'No tables set yet. They are set on the Venues card.';
	}
	// A match put on a table (n), or on Auto ('auto') or No table ('none'),
	// kept at once; a table another ready match has asks to swap the two
	function setTable(mk, n, statusTo) {
		const set = Object.assign({}, tableSet()), auto = Object.assign({}, tableAuto());
		if (n === 'auto') delete set[mk];
		else if (n === 'none') { set[mk] = 'none'; delete auto[mk]; }
		else {
			if (!(event.venues || []).length) { TDC.status(statusTo, 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.', ''); return false; }
			const other = tableUse().get(n);
			if (other && other !== mk && holdsTable(mk)) {
				if (!confirm('Table ' + n + ' is in use: ' + pairSaid(other) + '. Swap the two matches’ tables?')) return false;
				const mine = tableOf(mk);
				delete auto[other];
				if (mine != null) set[other] = mine; else delete set[other];
			}
			set[mk] = n;
			delete auto[mk];
		}
		if (!commit({ draw: withDraw({ tables: set, auto }) }, statusTo)) return false;
		redrawMatches();
		return true;
	}
	// The tables above the draw, for everybody (Claude's, UV: "Build … 4"):
	// each table and what is on it, or free, a tap opening its match; a match
	// dragged onto one is put on it (setTable); under them what is free and
	// how many wait
	function tablesStrip() {
		const list = tablesOf();
		if (!DRAWN || !list.length) return null;
		const use = tableUse(), box = node('div', 'mg-tables');
		const row = node('div', 'mg-tables-row');
		for (const n of list) {
			const mk = use.get(n), b = node('button', 'mg-table-box' + (mk ? (playingMatch(mk) ? ' is-playing' : ' is-ready') : ' is-free'));
			b.type = 'button';
			b.dataset.noDots = '';
			b.dataset.table = String(n);
			b.append(node('span', 'mg-table-no', String(n)), node('span', 'mg-table-on', mk ? pairSaid(mk) : 'Free'));
			b.setAttribute('aria-label', 'Table ' + n + ': ' + (mk ? pairSaid(mk) + (playingMatch(mk) ? ', playing' : ', ready') + '. Open the match' : 'free'));
			if (mk) b.addEventListener('click', () => matchCard(mk));
			row.append(b);
		}
		const waiting = [...SRC.keys()].filter((mk) => holdsTable(mk) && tableSet()[mk] !== 'none' && (tableOf(mk) == null || use.get(tableOf(mk)) !== mk)).length;
		const free = list.filter((n) => !use.has(n));
		box.append(row, node('p', 'hint mg-tables-line', 'Free now: ' + (free.length ? formatTables(free) : 'none') + ' · Waiting for a table: ' + waiting));
		return box;
	}
	// The result kept for a match, while the same two are in it
	function resultOf(mk, sd) {
		const r = results()[mk];
		return r && Array.isArray(r.sides) && sd[0].key && sd[1].key && r.sides[0] === sd[0].key && r.sides[1] === sd[1].key ? r : null;
	}
	// Who goes on from a match and who drops: a bye's player through unplayed
	// (and nobody beaten); a walkover's to the one awarded it, the other out
	// (Claude's: a no-show does not drop to the losers' side); a published
	// score's to the one ahead
	function outcome(mk) {
		const at = '=' + mk;
		if (MEMO.has(at)) return MEMO.get(at);
		const m = SRC.get(mk), [a, b] = sidesOf(mk), r = resultOf(mk, [a, b]), label = m ? m.label : mk;
		let o;
		if (a.none && b.none) o = { done: true, winner: NONE, loser: NONE };
		else if (a.none || b.none) o = { done: !!(a.key || b.key), winner: a.none ? b : a, loser: NONE };
		else if (r && r.award) o = { done: true, winner: r.award === 'home' ? a : b, loser: NONE };
		else if (r && r.published && r.home !== r.away) o = { done: true, winner: r.home > r.away ? a : b, loser: r.home > r.away ? b : a };
		else o = { done: false, winner: { wait: 'Winner of ' + label }, loser: { wait: 'Loser of ' + label } };
		MEMO.set(at, o);
		return o;
	}
	// A side's name in a box: the display name, else the first name (UV, 4 Dec); a team's name
	const shortName = (e) => (isTeam(e) ? entryName(e) : e.display_name || String(e.full_name || '').trim().split(/\s+/)[0] || '?');
	const sideSaid = (x) => (x.key ? shortName(entryByKey(x.key) || {}) : x.wait || 'Bye');
	// One side in a drawn box: its picture at the name's height, the name, the
	// score (a draft yellow; published, the winner's green and the loser grey;
	// W/O to the one awarded it, 0 to the other); nobody yet: who will come, or Bye, in grey. A
	// first-round place (at) is one to drag a player from or to, until its match
	// is started.
	// mk: its match, so any place can be dragged (a player, or a place waiting
	// for one: it stands for whoever comes out of its match) and dropped on
	function sideView(x, at, r, o, side, mk) {
		const e = x.key ? entryByKey(x.key) : null;
		const row = node('span', 'mg-side' + (e ? '' : ' is-open'));
		if (at != null) row.dataset.place = String(at);
		if (mk) { row.dataset.mk = mk; row.dataset.slot = side === 'home' ? '0' : '1'; }
		if (mk && (e || x.wait)) row.dataset.drag = '';
		if (!e) { row.append(node('span', 'mg-side-name', x.wait || 'Bye')); return row; }
		row.dataset.key = x.key;
		const pic = node('span', 'mg-side-pic');
		pic.append(isTeam(e) ? teamFace(e) : face(e.avatar_path, e.display_name));
		row.append(pic, node('span', 'mg-side-name', shortName(e)));
		if (r && r.award) row.append(node('span', 'mg-side-score' + (r.award === side ? ' is-won' : ''), r.award === side ? 'W/O' : '0'));   // the other side 0 (UV, 4 Dec: "walk overs should be marked as 0 on player who \"lost\"")
		else if (r && r.started) {
			const won = r.published && r[side] > r[side === 'home' ? 'away' : 'home'];
			row.append(node('span', 'mg-side-score' + (!r.published ? ' is-draft' : won ? ' is-won' : ''), String(r[side])));
		}
		if (o.done && r && o.winner.key && o.winner.key !== x.key) row.classList.add('is-lost');
		return row;
	}
	// A drawn bye: its player and the empty place, which a player can be dragged into
	function byeBox(mk, at) {
		const b = node('div', 'mg-match is-bye has-sides'), sd = sidesOf(mk), o = outcome(mk);
		b.append(sideView(sd[0], at, null, o, 'home', mk), sideView(sd[1], at == null ? null : at + 1, null, o, 'away', mk));
		return b;
	}
	// An undrawn bye: Bye, under whose loser it is when that is known (a Plate's)
	function byeWords(from) {
		const b = node('div', 'mg-match is-bye');
		for (const fr of [].concat(from || [])) b.append(node('span', 'mg-match-from', fr));
		b.append(node('span', 'mg-match-main', 'Bye'));
		return b;
	}
	// The first round's key, and whether a first-round match has a score (a shuffle then would move players out of it)
	const firstRound = () => (DRAWN ? (isTable() ? tablePrefix() + '1' : 'k' + Math.log2(DRAWN.length)) : null);
	// (in a table format, any match: any may be played first)
	const firstPlayed = () => [...SRC.keys()].filter((mk) => isTable() || mk.startsWith(firstRound() + '-')).some((mk) => {
		const r = resultOf(mk, sidesOf(mk));
		return r && (r.award || r.published || r.home || r.away);
	});
	// The earliest round with matches ready to start (both in, not started): its name and their keys
	function readyRound() {
		const by = new Map();
		for (const [mk, m] of SRC) {
			const sd = sidesOf(mk);
			if (!sd[0].key || !sd[1].key || resultOf(mk, sd)) continue;
			if (!by.has(m.rk)) by.set(m.rk, { name: m.round, keys: [] });
			by.get(m.rk).keys.push(mk);
		}
		return by.size ? by.values().next().value : null;
	}
	// A change of results, kept and drawn, then the matches it makes ready started
	function keepResults(change, statusTo) {
		const all = Object.assign({}, results());
		change(all);
		if (!commit({ results: all }, statusTo)) return false;
		redrawMatches();
		return startArrivals(statusTo);
	}
	// With matches starting on their own, each match now ready started (as the
	// live tdc_resolve_draw does), after any change of results or of the draw
	function startArrivals(statusTo) {
		for (let pass = 0; pass < 8 && autoStart(); pass++) {
			const arrived = arrivals();
			if (!arrived.length) break;
			const more = Object.assign({}, results());
			for (const [mk, sd] of arrived) more[mk] = { sides: sd, started: true, home: 0, away: 0, lag: null, published: false, award: null };
			if (!commit({ results: more }, statusTo)) return false;
			redrawMatches();
		}
		return true;
	}
	// The matches to start: once the first round is under way, every match
	// past it with both players known and nothing kept, on either side of a
	// double knockout, the grand final, its reset and a Plate's (UV, 4 Dec:
	// "every match should populate and update automatically as set in settings
	// (including double elimination)"). Two players who both had byes start
	// too, where the live draw holds them for Start round. The first round
	// waits for Start round.
	function arrivals() {
		if (!DRAWN) return [];
		const first = firstRound() + '-', out = [], keys = [...SRC.keys()];
		if (!keys.some((mk) => mk.startsWith(first) && resultOf(mk, sidesOf(mk)))) return [];   // the first round not started in this draw
		// A round robin's pairs are all known from the draw, so a match starts
		// once neither player has a match from an earlier round still to settle
		// (UV, 4 Dec, on the panel)
		if (isTable()) {
			const round = (mk) => Number(SRC.get(mk).rk.slice(1));
			const settled = (mk) => { const r = resultOf(mk, sidesOf(mk)); return !!(r && (r.award || r.published)); };
			const table = keys.filter((mk) => SRC.get(mk).rk.startsWith(tablePrefix()));
			// The knockout after the tables: every match once both its players are
			// known, its first round too, as soon as its places fill (UV, 4 Dec:
			// "Should start automatically if set in settings"); with the setting
			// off, Start round on Run the draw starts it
			for (const mk of keys) {
				const sd = sidesOf(mk);
				if (SRC.get(mk).rk.startsWith(tablePrefix())) continue;
				if (sd[0].key && sd[1].key && !resultOf(mk, sd)) out.push([mk, [sd[0].key, sd[1].key]]);
			}
			for (const mk of table) {
				const sd = sidesOf(mk), k = round(mk);
				if (k < 2 || !sd[0].key || !sd[1].key || resultOf(mk, sd)) continue;
				const free = table.every((o) => {
					if (round(o) >= k) return true;
					const od = sidesOf(o);
					if (!od[0].key || !od[1].key) return true;   // a rest
					return !(od.some((x) => x.key === sd[0].key || x.key === sd[1].key)) || settled(o);
				});
				if (free) out.push([mk, [sd[0].key, sd[1].key]]);
			}
			return out;
		}
		for (const mk of keys) {
			if (mk.startsWith(first)) continue;
			const sd = sidesOf(mk);
			if (sd[0].key && sd[1].key && !resultOf(mk, sd)) out.push([mk, [sd[0].key, sd[1].key]]);
		}
		return out;
	}
	// The first round dealt again, each player sliding from where they were to
	// where they land (UV, 4 Dec: "should animate to show the randomizations"),
	// at once where motion is turned down
	function flip(change) {
		const rows = () => [...document.querySelectorAll('#mg-matches .mg-side[data-place][data-key], #mg-matches [data-flip][data-key]')];
		const before = new Map(rows().map((r) => [r.dataset.key, r.getBoundingClientRect()]));
		if (!change()) return;
		if (lessMotion()) return;
		for (const row of rows()) {
			const was = before.get(row.dataset.key);
			if (!was) continue;
			const now = row.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
			if (!dx && !dy) continue;
			row.animate([{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
		}
	}
	// What the draw is, in a line ("6 confirmed: a draw of 8, 2 byes")
	function drawLine(c) {
		const o = formatOptions(), then = (n) => (n ? ', then the top ' + n + ' into a knockout.' : '.');
		if (isRoundRobin()) {
			const rounds = (c % 2 ? c : c - 1) * o.meetings, per = Math.floor(c / 2);
			return c + ' confirmed: ' + rounds + (rounds === 1 ? ' round of ' : ' rounds of ') + per + (per === 1 ? ' match' : ' matches') + (c % 2 ? ', one player resting each round' : '') + then(o.knockout_top && Math.min(o.knockout_top, c));
		}
		if (isGroups()) {
			const g = groupsOf(c, o);
			return c + ' confirmed: ' + g + ' groups of ' + (c % g ? Math.floor(c / g) + ' or ' + Math.ceil(c / g) : c / g) + ', ' + o.through + ' through from each' + then(Math.min(g * o.through, c));
		}
		const size = koSize(c, doubleDraw()), byes = size - c;
		return c + ' confirmed: a draw of ' + size + (byes ? ', ' + byes + (byes === 1 ? ' bye' : ' byes') : '') + '.';
	}
	// A button on a card that acts at once
	function actButton(cls, words, act) {
		const b = node('button', 'btn ' + cls, words);
		b.type = 'button';
		b.dataset.noDots = '';   // nothing to wait on
		b.addEventListener('click', () => {
			try { act(); }
			catch (e) { TDC.error(AREA, 'the draw could not be changed.', e, cardEls.status); }
		});
		return b;
	}
	// The card for running the draw, from the bracket's empty space, its
	// buttons acting at once, as a list's do (rule 5). Before a draw: Shuffle
	// and fill, the card going so the draw shows, and the first fill asking
	// whether the tournament is now under way (UV, 4 Dec: "we should give user a
	// system pop-up to ask them if the tournament status should be updated to
	// running"). Once drawn (UV, 4 Dec: "controls like shuffle the draw (to
	// allow multiple randomizations and should animate to show the
	// randomizations) and other controls that we had"), the live Run the draw's:
	// Shuffle the draw, the card staying for another, until a first-round match
	// has a score (as the live shuffle, refused once a frame is played), the
	// first round's started matches started again; Start the round with matches
	// ready (the live Start round); Clear the draw, asking first once there are
	// scores, which go with it (the live Clear draw warns, never refuses).
	function runCard() {
		const c = sidesConfirmed(), body = div(''), drawn = placesNow();
		const line = (t) => body.append(node('p', 'mg-run-line', t));
		const deal = () => (isTable() ? shuffled(confirmedSides().map((e) => e.key)) : laidOut(shuffled(confirmedSides().map((e) => e.key)), koSize(c, doubleDraw())));
		const fill = () => {
			if (!keepDraw(deal(), cardEls.status)) return;
			TDC.cardClose(cardDlg);
			if (statusNow() === 'in_progress') return;
			if (confirm('The draw is filled. Set the tournament to ' + STATUS_WORDS.in_progress + '?\n\nThe players show as standings and the draw is played. The status can be changed back from its badge.')) {
				commit({ status: 'in_progress' }, statusEl);
			}
		};
		if (!isKnockout() && !isTable()) line('The draw for ' + FORMAT[event.format].toLowerCase() + ' comes in a later step.');
		else if (c < 2) line('The draw needs two confirmed players, and this has ' + c + '.');
		else if (isGroups() && c < 2 * groupsOf(c, formatOptions())) line(groupsOf(c, formatOptions()) + ' groups need at least ' + 2 * groupsOf(c, formatOptions()) + ' confirmed players, and this has ' + c + '.');
		else {
			line(drawLine(c));
			const row = node('div', 'mg-run-actions');
			if (!drawn) row.append(actButton('btn-primary', 'Shuffle and fill the draw', fill));
			else {
				const ready = readyRound(), first = firstRound() + '-';
				if (!firstPlayed()) {
					row.append(actButton('btn-secondary', 'Shuffle the draw', () => flip(() => keepDraw(deal(), cardEls.status, {
						results: isTable() ? {} : Object.fromEntries(Object.entries(results()).filter(([mk]) => !mk.startsWith(first)))
					}))));
				}
				if (ready) {
					row.append(actButton('btn-primary', 'Start ' + ready.name + ' (' + ready.keys.length + (ready.keys.length === 1 ? ' match)' : ' matches)'), () => {
						const sides = new Map(ready.keys.map((mk) => [mk, sidesOf(mk).map((x) => x.key)]));
						if (keepResults((all) => { for (const [mk, sd] of sides) all[mk] = { sides: sd, started: true, home: 0, away: 0, lag: null, published: false, award: null }; }, cardEls.status)) TDC.cardClose(cardDlg);
					}));
				}
				// Make the knockout from the tables (the live Make the knockout): it
				// asks with who goes through, in order, and how many table matches
				// are still to settle; again while no knockout match is started,
				// made or filled by itself
				const o = formatOptions();
				if (isTable() && (isGroups() || o.knockout_top)) {
					const made = knockoutPlaces(), koStarted = [...SRC.keys()].some((mk) => !SRC.get(mk).rk.startsWith(tablePrefix()) && resultOf(mk, sidesOf(mk)));
					if (!koStarted) {
						row.append(actButton('btn-secondary', made ? 'Make the knockout again' : 'Make the knockout', () => {
							const through = qualifiers(), left = unsettled(), double = o.knockout_format === 'double_elimination';
							if (through.length < 2) { TDC.status(cardEls.status, 'The knockout needs two players through.', ''); return; }
							if (!confirm('Make the knockout?\n\n' + through.map((x) => x.said + ' ' + shortName(entryByKey(x.key) || {})).join(', ') +
								(left ? '\n\n' + left + (left === 1 ? ' table match is' : ' table matches are') + ' still to settle.' : ''))) return;
							const kept = Object.fromEntries(Object.entries(results()).filter(([mk]) => mk.startsWith(tablePrefix())));
							if (commit({ draw: Object.assign({}, event.draw, { knockout: laidOut(through.map((x) => x.key), koSize(through.length, double)) }), results: kept }, cardEls.status)) {
								redrawMatches();
								TDC.cardClose(cardDlg);
							}
						}));
					}
				}
				row.append(actButton('btn-danger', 'Clear the draw', () => {
					if (Object.keys(results()).length && !confirm('Clear the draw? The scores entered go with it.')) return;
					if (keepDraw(null, cardEls.status, { results: {} })) TDC.cardClose(cardDlg);
				}));
			}
			body.append(row);
		}
		openCard('Run the draw', body, null);
	}
	// A tap on the bracket's card that is on no part of it (a match, a heading)
	document.getElementById('mg-matches').addEventListener('click', (e) => {
		if (e.target.closest('button, .mg-match, a, input, select, .mg-matches-view')) return;
		runCard();
	});

	// A match's card (UV, 4 Dec), as the live ⋯ card: who plays; not started,
	// Start match and a walkover to either; started, each score a stepper kept
	// as a draft at every change, the lag (who broke first; gone once
	// published, as the live card's), then Publish (only with a winner), a
	// walkover while nothing is scored, and Clear result (Claude's: the match
	// back to not started; the live one also steps back the matches before
	// it). Send back and Use the frames are the live card's for a card players
	// keep and for frames; the sandbox has neither. At the foot, the match's win
	// condition, a screen of its own with its Save, as the Confirmed card's entry
	// settings. Its own rule outlines its box green.
	// A level score may be published in a round robin where its rule can end
	// level (Claude's, the create page having no Draws allowed: fixed frames,
	// timed or free play; never 0-0), as the live draw publishes a level score
	// in a group match where the rules allow draws
	const LEVEL = { fixed_frames: true, timed: true, free_play: true };
	const levelOk = (m) => isTable() && m.rk.startsWith(tablePrefix()) && /^[rg]\d/.test(m.rk) && !!LEVEL[matchRule(m.rk, m.i).win_type];
	// A finished match's summary: each player with their picture and score,
	// the winner green and marked, the loser grey; under them the lag, the
	// table it was played on and whether it was a walkover
	function matchSummary(mk, sd, r, names) {
		const box = node('div', 'mg-mc-summary');
		const level = !r.award && r.home === r.away;
		sd.forEach((x, k) => {
			const side = k ? 'away' : 'home', e = x.key ? entryByKey(x.key) : null;
			if (!e) return;
			const won = !level && (r.award ? r.award === side : r[side] > r[k ? 'home' : 'away']);
			const row = personRow('mg-mc-sum-row' + (level ? '' : won ? ' is-won' : ' is-lost'), isTeam(e) ? teamFace(e) : face(e.avatar_path, e.display_name), entryName(e), won ? 'Winner' : '');
			row.append(node('span', 'mg-mc-sum-score', r.award ? (r.award === side ? 'W/O' : '0') : String(r[side])));
			box.append(row);
		});
		const more = [];
		if (level) more.push('A draw');
		if (r.award) more.push('Walkover');
		if (r.lag) more.push('Lag: ' + names[r.lag === 'home' ? 0 : 1]);
		const t = tableOf(mk);
		if (t != null) more.push('Played on table ' + t);
		if (more.length) box.append(node('p', 'hint mg-mc-sum-more', more.join(' · ')));
		return box;
	}
	function matchCard(mk) {
		const m = SRC.get(mk);
		if (!m) return;
		openCard(m.title, matchPage(mk), null);
	}
	function matchPage(mk) {
		const m = SRC.get(mk), sd = sidesOf(mk), r = resultOf(mk, sd), page = div('');
		page.className = 'mg-mc';
		const names = sd.map(sideSaid), both = !!(sd[0].key && sd[1].key);
		const line = (t, cls) => page.append(node('p', 'mg-mc-line' + (cls ? ' ' + cls : ''), t));
		const again = () => {
			const next = matchPage(mk);
			TDC.cardResize(cardDlg, () => { cardEls.body.replaceChildren(next); cardPage = next; });
		};
		const set = (change) => { if (keepResults((all) => change(all), cardEls.status)) again(); };
		const blank = () => ({ sides: [sd[0].key, sd[1].key], started: false, home: 0, away: 0, lag: null, published: false, award: null });
		const actions = node('div', 'mg-run-actions');
		const walkovers = () => sd.forEach((x, k) => actions.append(actButton('btn-secondary', 'W/O to ' + names[k], () =>
			set((all) => { all[mk] = Object.assign(r || blank(), { award: k ? 'away' : 'home' }); })
		)));
		// A finished match opens on its summary (UV, 4 Dec: "clicking on a match
		// card should open a match summary (when match is completed) and should
		// have a button to go to the actual match page. TD will see the extra
		// functions on each match"; "match summary should be on the pop-up
		// card"); every match with both players has the match page's button; the
		// director's controls follow, headed Director once there is a summary
		const settled = settledResult(r);
		if (settled) page.append(matchSummary(mk, sd, r, names));
		if (both) {
			const go = node('button', 'btn btn-secondary mg-mc-open', 'Open the match page');
			go.type = 'button';
			go.dataset.noDots = '';
			go.addEventListener('click', () => TDC.status(cardEls.status, 'On the live page this opens the match itself (/match/). The sandbox has no real match to open.', ''));
			page.append(go);
		}
		if (settled) page.append(node('p', 'mg-add-head mg-mc-td', 'Director'));
		if (!both) line(sd[0].key || sd[1].key ? names[sd[0].key ? 0 : 1] + ' waits for ' + names[sd[0].key ? 1 : 0] + '.' : 'Waiting for ' + names[0] + ' and ' + names[1] + '.', 'is-muted');
		else if (r && r.award) {
			// Undo: its own result and what it put through (the live Undo, p_back false)
			actions.append(actButton('btn-danger', 'Undo the walkover', () => set((all) => clearForward(all, mk))));
		} else if (!r || !r.started) {
			line(names[0] + ' v ' + names[1]);
			actions.append(actButton('btn-primary', 'Start match', () => set((all) => { all[mk] = Object.assign(blank(), { started: true }); })));
			walkovers();
		} else {
			const scores = div('');
			scores.className = 'mg-mc-scores';
			['home', 'away'].forEach((side, k) => {
				const field = div('<label for="mg-mc-' + side + '"></label><input type="number" id="mg-mc-' + side + '" min="0" max="' + FRAMES_MAX + '" step="1" inputmode="numeric">');
				field.className = 'field';
				field.querySelector('label').textContent = names[k];
				const input = field.querySelector('input');
				input.value = String(r[side]);
				// Kept at every change, as a draft; a change to a published score
				// makes it a draft again (as the live draw's draft re-opens a match)
				input.addEventListener('input', () => {
					const v = Number(input.value);
					if (!Number.isInteger(v) || v < 0 || v > FRAMES_MAX) return;
					if (keepResults((all) => { all[mk] = Object.assign({}, r, all[mk], { [side]: v, published: false }); }, cardEls.status)) {
						Object.assign(r, results()[mk]);
						drawActions();
					}
				});
				scores.append(field);
			});
			page.append(scores);
			if (!r.published) {
				const lag = div('<div class="mg-mc-label">Lag</div><div class="mg-sizes mg-mc-lag"></div>');
				const box = lag.querySelector('.mg-mc-lag');
				['home', 'away'].forEach((side, k) => {
					const b = node('button', 'mg-size' + (r.lag === side ? ' is-on' : ''), names[k]);
					b.type = 'button';
					b.dataset.noDots = '';
					b.setAttribute('aria-pressed', r.lag === side ? 'true' : 'false');
					b.addEventListener('click', () => set((all) => { all[mk] = Object.assign({}, r, all[mk], { lag: r.lag === side ? null : side }); }));
					box.append(b);
				});
				page.append(lag);
			}
		}
		// The buttons of a started match follow its score as it is typed
		function drawActions() {
			if (!(r && r.started && !r.award)) return;
			actions.replaceChildren();
			if (!r.published && (r.home !== r.away || (levelOk(m) && r.home))) actions.append(actButton('btn-primary', 'Publish', () => set((all) => { all[mk] = Object.assign({}, r, all[mk], { published: true }); })));
			if (!r.published && !r.home && !r.away) walkovers();
			clearButton();
		}
		// Clear result, wherever it has something to do, with the live draw's question
		function clearButton() {
			if (!clearable(mk)) return;
			actions.append(actButton('btn-danger', 'Clear result', () => {
				const step = clearSteps(mk);
				if (!confirm(step.reopened
					? 'Clear ' + m.title + '? Its players go back out, the matches that sent them reopen at 0-0, and whoever it put through comes out of later rounds.'
					: 'Clear the result of ' + m.title + '? Whoever it put through comes out of later rounds.')) return;
				if (keepPlay({ draw: step.draw, results: step.results }, cardEls.status)) again();
			}));
		}
		drawActions();
		if (!(r && r.started) && !(r && r.award)) clearButton();   // nothing scored here, but a place by hand or a match before it to reopen
		if (actions.childNodes.length || (r && r.started)) page.append(actions);
		// Its table (UV, 4 Dec), kept at once: where it stands in words, as the
		// live Tables page says it, then Auto, No table and each table in use,
		// one taken by another ready match marked, one set for another match in
		// advance named
		if (tablesOf().length || tableSet()[mk] !== undefined) {
			const set = tableSet()[mk], use = tableUse(), list = tablesOf().slice();
			if (Number.isInteger(set) && !list.includes(set)) list.push(set);
			const tbl = div('<div class="mg-mc-label">Table</div><p class="hint mg-mc-table-line"></p><div class="mg-sizes mg-mc-tables"></div>');
			tbl.className = 'mg-mc-table';
			tbl.querySelector('.mg-mc-table-line').textContent = cardTable(mk);
			const choices = tbl.querySelector('.mg-mc-tables');
			const advance = (n) => [...SRC.keys()].find((k) => k !== mk && tableSet()[k] === n && !readyMatch(k));
			const choice = (value, words, on) => {
				const b = node('button', 'mg-size' + (on ? ' is-on' : ''), words);
				b.type = 'button';
				b.dataset.noDots = '';
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
				b.addEventListener('click', () => { if (setTable(mk, value, cardEls.status)) again(); });
				choices.append(b);
			};
			choice('auto', 'Auto', set === undefined);
			choice('none', 'No table', set === 'none');
			for (const n of list) {
				const other = use.get(n), early = advance(n);
				choice(n, String(n) + (other && other !== mk ? ' · in use' : early ? ' · set for ' + SRC.get(early).label : ''), set === n);
			}
			page.append(tbl);
		}
		// The match's win condition, a screen of its own
		const rule = node('button', 'mg-entry mg-entry-settings');
		rule.type = 'button';
		rule.dataset.noDots = '';
		rule.append(node('span', 'person-name', 'Win condition'), node('span', 'person-sub', ruleSaid(matchRule(m.rk, m.i))));
		rule.addEventListener('click', () => turnCard('Win condition', rulePage(mk), 1));
		page.append(rule);
		return page;
	}
	// A match's win condition on its own screen: the controls, Reset to default
	// (its round's), its Save going back to the match
	function rulePage(mk) {
		const m = SRC.get(mk), c = winControls(matchRule(m.rk, m.i)), fallback = roundRule(m.rk);
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to default');
		reset.type = 'button';
		reset.dataset.noDots = '';
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		c.body.append(row);
		const back = () => turnCard(m.title, matchPage(mk), -1);
		c.body.tdcBack = back;
		c.body.tdcSave = () => {
			const changes = c.read();
			if (!changes) return false;
			if (!keepRule('match_rules', mk, ruleOnly(Object.assign({}, matchRule(m.rk, m.i), changes)), fallback)) return false;
			redrawMatches();
			back();
			return false;   // the card stays, back on the match
		};
		return c.body;
	}

	// A place dropped on another (UV, 4 Dec: "allow move anywhere in the draw
	// via drag and drop (rounds and bracket view)"), as the live draw's drop:
	// - within the draw's own first round, the two change places, as before;
	// - within one round, the two places swap (each then placed by hand), a
	//   player out of a settled match leaving its result as it was and going
	//   in as well (a second buy-in, live: "their earlier lost match stays as
	//   it was");
	// - into another round, the place takes the winner (the loser, into the
	//   third-place match) of the match dragged from, and a player dragged goes
	//   through: that match scored to them at its win condition to 0 (the live
	//   tdc_move_through), unless it has a result already or their opponent is
	//   not known, when the place is only rewired. Never back into a match
	//   before it (a loop).
	// A match whose players change loses its result, and whatever it put
	// through comes out of later rounds; asked first.
	function dropOn(from, to) {
		if (to.dataset.table) { setTable(from.dataset.mk, Number(to.dataset.table), statusEl); return; }   // a match put on a table (UV, 4 Dec)
		const A = from.dataset.mk, ja = Number(from.dataset.slot), B = to.dataset.mk, jb = Number(to.dataset.slot);
		const ma = SRC.get(A), mb = SRC.get(B);
		if (!ma || !mb) return;
		const sa = sidesOf(A)[ja], sb = sidesOf(B)[jb], who = sa.key ? shortName(entryByKey(sa.key) || {}) : sideSaid(sa);
		const all = Object.assign({}, results()), wires = Object.assign({}, drawWires()), cleared = [];
		const clear = (mk) => { if (resultOf(mk, sidesOf(mk)) || all[mk]) { cleared.push(SRC.get(mk).title); clearForward(all, mk, wires); } };
		const lost = () => (cleared.length ? ' This clears the score of ' + cleared.join(' and ') + ', and whoever it put through comes out of later rounds.' : '');
		// The draw's own first round: the places swap
		if (from.dataset.place != null && to.dataset.place != null) {
			const places = placesNow().slice(), p = Number(from.dataset.place), q = Number(to.dataset.place);
			[places[p], places[q]] = [places[q], places[p]];
			for (const mk of new Set([A, B])) clear(mk);
			if (cleared.length && !confirm('Move ' + who + ' to ' + mb.title + '?' + lost())) return;
			keepDraw(places, statusEl, { results: all }, true);
			return;
		}
		if (ma.rk === mb.rk) {
			const keepA = !!sa.key && settledResult(resultOf(A, sidesOf(A)));
			wires[B + ':' + jb] = sa.key ? { key: sa.key } : srcAt(A, ja);
			if (!keepA) wires[A + ':' + ja] = sb.key ? { key: sb.key } : srcAt(B, jb);
			clear(B);
			if (!keepA) clear(A);
			if (cleared.length && !confirm('Move ' + who + ' to ' + mb.title + '?' + lost())) return;
			keepPlay({ draw: withDraw({ wires }), results: all }, statusEl);
			return;
		}
		if (downstream(B).has(A)) { TDC.status(statusEl, mb.title + ' leads on to ' + ma.title + ', so its place cannot take ' + ma.title + '’s winner.', ''); return; }
		const win = mb.rk !== 'tp';
		wires[B + ':' + jb] = { of: A, win };
		clear(B);
		const sd = sidesOf(A), opp = sd[1 - ja], ra = resultOf(A, sd);
		const through = win && sa.key && opp.key && !(ra && (ra.award || ra.published || ra.home || ra.away));   // a started match still at 0–0 goes through, as live
		let words;
		if (through) {
			const n = throughScore(A);
			all[A] = { sides: [sd[0].key, sd[1].key], started: true, home: ja ? 0 : n, away: ja ? n : 0, lag: null, published: true, award: null };
			words = 'Send ' + who + ' through to ' + mb.title + '? ' + ma.title + ' is scored to them ' + n + '–0.';
		} else {
			const why = !win ? ' (the third-place match takes its loser)' : !sa.key || !opp.key ? ' (its players are not both known yet)' : ' (it has a score already)';
			words = mb.title + ' takes the ' + (win ? 'winner' : 'loser') + ' of ' + ma.title + why + '?';
		}
		if (!confirm(words + lost())) return;
		keepPlay({ draw: withDraw({ wires }), results: all }, statusEl);
	}
	// Dragging places on the draw (UV, 4 Dec), kept at once (dropOn). As the
	// live draw's drag (tournament-bracket.js; tournaments.md, "Dragging
	// players onto the draw"): a mouse moves 6px, a finger holds 350ms without wandering 10px (so
	// a swipe still scrolls); a ghost follows, the place it would land on
	// outlined green; near an edge the card or the page scrolls itself; Escape
	// cancels; the click that ends a drag opens nothing.
	(() => {
		const area = document.getElementById('mg-matches');
		const DRAG_MOVE = 6, HOLD_MS = 350, HOLD_SLOP = 10, EDGE = 48, EDGE_STEP = 14;
		let drag = null, press = null, hold = null, swallow = 0;
		const sourceAt = (t) => {
			const row = t && t.closest && t.closest('#mg-matches .mg-side[data-drag]');
			return row && DRAWN ? row : null;
		};
		// Any other place in any match; within the draw's first round, not the
		// only player out of their match (Claude's: a match left with nobody)
		function targetAt(x, y) {
			const hit = document.elementFromPoint(x, y);
			const table = hit && hit.closest('#mg-matches .mg-table-box');   // a match onto a table
			if (table) return drag.row.dataset.mk ? table : null;
			const row = hit && hit.closest('#mg-matches .mg-side[data-mk]');
			if (!row || row === drag.row) return null;
			if (row.dataset.mk === drag.row.dataset.mk && (drag.row.dataset.place == null || row.dataset.place == null)) return null;
			if (drag.row.dataset.place != null && row.dataset.place != null) {
				const places = placesNow(), from = Number(drag.row.dataset.place), to = Number(row.dataset.place);
				if (!places || !places[from]) return null;
				if (!places[to] && !places[from ^ 1]) return null;
			}
			return row;
		}
		function begin(row, x, y, touch) {
			const ghost = node('span', 'mg-ghost');
			ghost.append(...[...row.childNodes].map((n) => n.cloneNode(true)));
			document.body.append(ghost);
			drag = { row, ghost, touch, x, y, target: null, frame: 0 };
			row.classList.add('is-dragged');
			const sel = window.getSelection && window.getSelection();
			if (sel) sel.removeAllRanges();
			move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function move(x, y) {
			drag.x = x;
			drag.y = y;
			const g = drag.ghost;
			g.style.transform = 'translate(' + (drag.touch ? x - g.offsetWidth / 2 : x + 12) + 'px, ' + (drag.touch ? y - g.offsetHeight - 28 : y + 12) + 'px)';
			const t = targetAt(x, y);
			if (t === drag.target) return;
			if (drag.target) drag.target.classList.remove('is-drop');
			drag.target = t;
			if (t) t.classList.add('is-drop');
		}
		function edge() {
			if (!drag) return;
			const { x, y } = drag, r = area.getBoundingClientRect();
			let moved = false;
			if (y >= r.top && y <= r.bottom) {
				if (x < r.left + EDGE && area.scrollLeft > 0) { area.scrollLeft -= EDGE_STEP; moved = true; }
				else if (x > r.right - EDGE && area.scrollLeft < area.scrollWidth - area.clientWidth) { area.scrollLeft += EDGE_STEP; moved = true; }
			}
			const maxY = document.documentElement.scrollHeight - innerHeight;
			if (y < EDGE && scrollY > 0) { window.scrollBy(0, -EDGE_STEP); moved = true; }
			else if (y > innerHeight - EDGE && scrollY < maxY) { window.scrollBy(0, EDGE_STEP); moved = true; }
			if (moved) move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function end(drop) {
			if (!drag) return;
			const d = drag;
			drag = null;
			cancelAnimationFrame(d.frame);
			d.ghost.remove();
			d.row.classList.remove('is-dragged');
			if (d.target) d.target.classList.remove('is-drop');
			swallow = Date.now();
			if (!drop || !d.target) return;
			try { dropOn(d.row, d.target); }
			catch (e) { TDC.error(AREA, 'the player could not be moved on the draw.', e, statusEl); }
		}
		const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
		area.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'touch' || e.button !== 0) return;
			const row = sourceAt(e.target);
			press = row ? { row, x: e.clientX, y: e.clientY } : null;
		});
		document.addEventListener('pointermove', (e) => {
			if (e.pointerType === 'touch') return;
			if (drag) { move(e.clientX, e.clientY); return; }
			if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_MOVE) {
				const { row } = press;
				press = null;
				begin(row, e.clientX, e.clientY, false);
			}
		});
		document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') { press = null; end(true); } });
		document.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') { press = null; end(false); } });
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape') end(false); });
		document.addEventListener('click', (e) => {
			if (Date.now() - swallow > 400) return;
			swallow = 0;
			e.preventDefault();
			e.stopPropagation();
		}, true);
		area.addEventListener('dragstart', (e) => { if (sourceAt(e.target)) e.preventDefault(); });
		area.addEventListener('touchstart', (e) => {
			cancelHold();
			if (e.touches.length !== 1) { end(false); return; }
			const row = sourceAt(e.target);
			if (!row) return;
			const t = e.touches[0];
			hold = { x: t.clientX, y: t.clientY };
			hold.timer = setTimeout(() => {
				const h = hold;
				hold = null;
				if (h) begin(row, h.x, h.y, true);
			}, HOLD_MS);
		}, { passive: true });
		area.addEventListener('touchmove', (e) => {
			const t = e.touches[0];
			if (drag) { e.preventDefault(); move(t.clientX, t.clientY); return; }
			if (hold && Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > HOLD_SLOP) cancelHold();
		}, { passive: false });
		area.addEventListener('touchend', (e) => {
			cancelHold();
			if (!drag) return;
			e.preventDefault();
			end(true);
		}, { passive: false });
		area.addEventListener('touchcancel', () => { cancelHold(); end(false); });
		document.addEventListener('contextmenu', (e) => { if (drag || hold) e.preventDefault(); });
	})();

	// Redrawn whenever what it is drawn from changes: the win condition, the
	// format, the team size, the confirmed players
	function redrawMatches() {
		try {
			drawMatches();
			const auto = assignTables();   // the tables handed out again after any change (the live tdc_resolve_draw's last step)
			if (auto && !viewing && commit({ draw: withDraw({ auto }) }, statusEl)) drawMatches();
			if (standingsNow()) drawLists();   // the standings follow every result
		}
		catch (e) { TDC.error(AREA, 'the match settings could not be drawn.', e, statusEl); }
	}
	// A round's or a match's card: its controls from start, Reset to default
	// putting them back to fallback, nothing kept until Save (keepIt(rule))
	// more: anything else the card holds under the rule (a round's matches)
	function ruleCard(title, start, fallback, keepIt, more) {
		const c = winControls(start);
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to default');
		reset.type = 'button';
		reset.dataset.noDots = '';   // only the controls move; nothing is kept
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		c.body.append(row);
		if (more) c.body.append(more);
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
		readMe().catch((e) => TDC.error(AREA, 'who is signed in could not be read, so the entry button acts as signed out.', e, statusEl));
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
