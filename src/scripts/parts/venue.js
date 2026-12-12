// A club as it is told in a few lines, for any page: its picture, whether it is open
// now, and what its banner on Affiliate Clubs says under its name. And its pop-up
// (UV, 12 Dec; ui-list 354): that banner's contents, centred, with a button to its
// page. Moved from the venue page (venue.js), which draws its banners with them.
//
//   TDCVenue.clockAt(tz, statusEl)          { day (1 Monday), at (minutes) } there, or null
//   TDCVenue.openState(hours, tz, statusEl) { open, text }, or null with no hours
//   TDCVenue.pic(path)                      its picture whole, or the pin
//   TDCVenue.pin()                          the pin alone
//   TDCVenue.told(v, statusEl)              { state, lines } of a row of tdc_venues
//   TDCVenue.pop(v)                         the pop-up, from the same row
//
// Needs: tdc.js, and for pop parts/card.js, parts.css and venue.css.
const TDCVenue = (() => {
	'use strict';
	const AREA = 'Venue';
	const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

	// ─── Open now ───
	// From the hours, in the venue's own timezone, so somebody abroad reads the
	// club's clock. A closing time earlier than the opening time is the next
	// morning, so yesterday's late hours can still be open. Null with no hours.
	const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
	function clockAt(tz, statusEl) {
		let parts;
		try {
			parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
				.formatToParts(new Date());
		} catch (err) {
			TDC.error(AREA, 'the venue’s timezone is not one this browser knows: ' + tz, err, statusEl);
			return null;
		}
		const get = (type) => (parts.find((p) => p.type === type) || {}).value;
		const dayNo = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
		if (!dayNo) { TDC.error(AREA, 'could not read the day of the week at the venue.', parts, statusEl); return null; }
		return { day: dayNo, at: Number(get('hour')) * 60 + Number(get('minute')) };
	}
	function openState(hours, tz, statusEl) {
		if (!hours.length) return null;
		const now = clockAt(tz, statusEl);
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

	// ─── Its picture ───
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
	function pic(path) {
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

	// ─── What its banner says ───
	// The lines under its name: where, the address, open or closed, how many leagues
	// and tournaments are listed there, the tables and the phone, the tables' note
	function told(v, statusEl) {
		const state = openState(v.hours || [], v.timezone, statusEl);
		const details = [];
		if (v.league_count) details.push(plural(v.league_count, 'league'));
		if (v.tournament_count) details.push(plural(v.tournament_count, 'tournament'));
		if (v.table_count != null) details.push(plural(v.table_count, 'table'));
		if (v.phone) details.push(v.phone);
		const open = state ? node('span', 'venue-open' + (state.open ? ' is-open' : ''), state.text) : null;
		return { state, lines: [[v.area, v.city].filter(Boolean).join(', '), v.address, open, details.join(' · '), v.table_note] };
	}
	function pop(v) {
		const page = node('div', 'venue-pop'), go = node('a', 'btn btn-primary', 'Go to the club’s page');
		const picture = node('div', 'venue-pop-pic');
		picture.append(pic(v.picture_path));
		go.href = '/venues/?v=' + encodeURIComponent(v.id);
		page.append(picture, ...told(v, TDCCard.els.status).lines.filter(Boolean).map((l) => { const line = node('p', 'venue-pop-line'); line.append(l); return line; }), go);
		page.tdcFree = true;
		TDCCard.area = AREA;
		TDCCard.open(v.name, page, null);
	}
	return { DAYS, clockAt, openState, pin, pic, told, pop };
})();
