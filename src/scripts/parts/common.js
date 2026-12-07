// The new UI's small shared pieces (docs/design/in-place-editing.md §2): the
// placeholder icon, a person's face, the event's picture in its shield, the
// officials' role words and order, the marks before a line of the banner
// (the clock, the venue pin) held in one piece with what follows, the date
// line, the status badge, and the message pill (7 Dec, from the match page).
// The first of them moved word for word from the create sandbox
// (scripts/sandbox-create.js, 4 Dec, docs/design/competition-page.md step 1),
// which now calls them as every page does. Load after tdc.js and
// ring-status.js; a page that shows a status loads poster-words.js too.
const TDCParts = (() => {
	'use strict';

	// A placeholder picture (UV, 3 Dec: "use an icon as placeholder"): one of the
	// site's icons (ring-status.js), drawn still, with no ring round it (UV, 3 Dec).
	const ring = (icon) => '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
		TDCRing.ICONS[icon].strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';

	// The event's picture in its shield: the trophy when it has none, as a
	// tournament's (TDC.tournamentPic). picture: a URL (or a data: URL), or null.
	function picBox(picture, alt) {
		if (!picture) return TDC.tournamentPic(null);
		const img = document.createElement('img');
		img.src = picture;
		img.alt = alt || '';
		return TDC.shaped('shield', img);
	}

	// Officials as Who runs it ranks them, the director first.
	const byRank = (rows) => rows.slice().sort((a, b) => (b.rank || 0) - (a.rank || 0));
	// A role's name as this page shows it: the database's, but Director for its
	// "Tournament director" (UV, 4 Dec: "Just keep "Director" instead of
	// tournament director"); tbl_competition_role_types itself is unchanged.
	const ROLE_NAME = { director: 'Director' };
	const roleName = (o) => ROLE_NAME[o.role] || o.role_name;

	// A person's picture (player-avatars), else their initials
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
	// An official on the banner: their face, name and role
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

	// The banner's date and time: the day of the month and the month short, no
	// weekday and no year (UV, 4 Dec: "remove the day ("Sat") and year from
	// date"), and the time on the 24-hour clock, as the poster does
	// (tournament-poster.js): "12 Dec · 19:00". The day (with the
	// clock and the dot after it) and the time each in one piece (.mg-whole), so a
	// narrow banner moves the time to the next line rather than breaking the day
	// (Claude's, for a phone: the QR beside it left only a word's width).
	// day: a Date, or null for none (placeholder shown); time: "HH:MM" or ''.
	function whenLine(day, time, placeholder) {
		if (!day || isNaN(day)) return marked(clockMark(), placeholder);
		const words = day.toLocaleDateString([], { day: 'numeric', month: 'short' });
		return time ? marked(clockMark(), words + ' ·', [' ', whole(time)]) : marked(clockMark(), words, []);
	}

	// The status badge (UV, 4 Dec): the site's badge (.badge, coloured as the
	// tournaments' history colours a status, tournament-history.js) in the
	// poster's words (TDCPosterWords.STATUS)
	// Read when asked for, so a page with no status to show (the match page,
	// for the message pill) need not load poster-words.js
	const statusWords = () => TDCPosterWords.STATUS;
	// words: a page's own words for the statuses (a league season's: Taking
	// entries, Running, On break, Finished); the poster's when not given
	const STATUS_BADGE = { draft: 'pending', open: 'needs-you', in_progress: 'live', on_break: 'pending', complete: 'verified', cancelled: 'pending' };
	function statusBadge(status, words) {
		const b = document.createElement('span');
		b.className = 'badge ' + STATUS_BADGE[status];
		b.textContent = (words || statusWords())[status];
		return b;
	}

	// The message pill (docs/design/new-ui.md §3.10; UV, 30 Nov, on the match
	// page: "what the page has to tell the player"): a raised pill, solid so it
	// never mixes with what is under it, its words in the warning yellow: one
	// line, an optional smaller line under it, optional buttons; no text fades
	// it out. The match page's stageMessage, made a part for any page.
	//   where: the pill's own element, put where the page wants it (the page
	//     places it; parts.css .mg-msg is its look); made a pill on first use
	//   text: the line; null or '' fades the pill out (its words stay while it
	//     fades, and are written afresh next time)
	//   hint: the smaller line; buttons: the page's own buttons, in a row
	function message(where, text, { hint = '', buttons = [] } = {}) {
		let q = where.querySelector(':scope > .mg-msg-q');
		if (!q) {
			where.classList.add('mg-msg');
			if (!where.hasAttribute('role')) { where.setAttribute('role', 'status'); where.setAttribute('aria-live', 'polite'); }
			q = document.createElement('p');
			q.className = 'mg-msg-q';
			const h = document.createElement('p');
			h.className = 'mg-msg-hint';
			const r = document.createElement('div');
			r.className = 'mg-msg-row';
			where.append(q, h, r);
		}
		const row = where.querySelector(':scope > .mg-msg-row');
		if (text) {
			q.textContent = text;
			where.querySelector(':scope > .mg-msg-hint').textContent = hint;
			row.replaceChildren(...buttons);
			where.setAttribute('data-shown', '');
		} else {
			where.removeAttribute('data-shown');
			row.replaceChildren();
		}
		return where;
	}

	return {
		ring, picBox, byRank, ROLE_NAME, roleName, face, bannerPerson, clockMark, whole, marked, whenLine, STATUS_BADGE, statusBadge, message,
		get STATUS_WORDS() { return statusWords(); }
	};
})();
