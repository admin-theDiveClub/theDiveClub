// The banner as the editor (docs/design/in-place-editing.md §2, "The banner as
// the editor"; UV, 3–4 Dec): the event's banner on the pool table, the same for
// every sport's layout: the event's picture (the status badge under it), its
// name, the season, the date and time (a grey clock), the venues (a green pin),
// the officials and the event's QR, inside the cushions, the banner as tall as
// they need, everything left-aligned and the QR at the right: on a narrow
// banner (a phone held upright) the picture beside the name, the rest under
// it; on a wide one the picture filling its own column. Each part a tap target,
// told to the page (onPart).
//
// The pool table is the Manage page's icon (TDCSportIcons, the hero's model),
// moving (still under less motion), opened at once into the banner (UV, 4 Dec:
// "start with the banner in expanded view"); its markings sharp and at full
// strength (UV, 3 Dec). The stretch from an icon into the banner and back
// (toBanner, toIcon) came with it and is kept, unused while the page opens on
// the banner.
//
// Moved word for word from the create sandbox (scripts/sandbox-create.js, 4 Dec,
// docs/design/competition-page.md step 1), which now draws its banner with
// this as every page does. The other sports' layouts (layPadel, and fitDetails
// for racing) came with the copy and are not used.
//
//   TDCBanner.mount({ list, step, area, statusEl, shadows, onPart }, view)
//       list: the empty box the banner is drawn in (#mg-sports); step: the
//       section round it (#mg-sport-step); onPart(name): a tap on 'status',
//       'picture', 'name', 'series', 'when', 'venues', 'officials', 'qr' or
//       'code' (the short code under the QR), 'sanctioned' (a sanctioned
//       event's trophy over its picture), or 'space' for anywhere else on
//       the open banner (UV, 6 Dec: the event's details); under: a page's
//       own element on the cloth under the name and the other words (a
//       championship's tree, UV 20 Dec: "all filter cards inside the
//       banner"), optional. The table grows to hold it. It is laid over the
//       banner, not in it, as the banner is one button and it holds buttons
//       of its own; its taps are its page's.
//       Resolves once the banner is open.
//   TDCBanner.lay()        the open banner laid out again (an under element
//       drawn anew)
//   TDCBanner.draw(view)   the banner's words and pictures, then laid out again
//       view = { picture: URL | null, name, series, day: Date | null,
//                time: 'HH:MM' | '', venues: [name], officials: [{ display_name,
//                avatar_path, role, role_name, rank }], status: a status key,
//                qr: the QR's link, code: the short code shown under it
//                (UV, 6 Dec; 'T-…'), placeholders: true to show an empty part's
//                label (whoever runs it), false to leave it out;
//                optional, for a league season (7 Dec): labels { event, series,
//                when, … } over LABEL's, whenText the dates line in the
//                page's own words ('' while there is none), statusWords the
//                badge's words by status; sanctioned: true for its trophy over
//                the picture (UV, 14 Dec) }
//   TDCBanner.LABEL        an empty part's label, the title of its card
//
// Load after tdc.js, credits-card.js (the QR), ring-status.js, poster-words.js,
// pool-sim.js, sport-icons.js and parts/common.js; its styles are parts.css.
const TDCBanner = (() => {
	'use strict';
	const TIME = 800;   // the stretch and the move together, in ms
	const GAP = 12;     // px between the details and the cushions, walls or track
	const WIDE = 480;   // px: details this wide or wider sit in a row (landscape)

	// The banner's labels, shown while a part is empty, and the titles of the parts'
	// cards (UV, 4 Dec: "The text we put on the labels on the sandbox page should
	// also be the pop-up card headings"; then: "Series" -> Season Name, "Venue" ->
	// Venues). The picture and the QR have no label, so their cards keep their own
	// titles; the banner's placeholder person is Name over Director.
	const LABEL = { event: 'Event name', series: 'Season name', when: 'Date and time', venue: 'Venues', person: 'Name', role: 'Director', code: 'Short code' };
	const PLACEHOLDER_PERSON = '<span class="mg-person">' + TDCParts.ring('user') +
		'<span class="mg-person-text"><span class="mg-person-name">' + LABEL.person + '</span><span class="mg-person-role">' + LABEL.role + '</span></span></span>';

	// The event's placeholder picture: the site's trophy (UV, 3 Dec: "use a trophy
	// instead of the generic image icon", "use the trophy from the site"), the empty
	// shield a tournament with no picture shows (TDC.tournamentPic), put into each
	// .mg-pic once the icons are drawn
	const details = () =>
		'<span class="mg-details" aria-hidden="true" hidden>' +
			'<span class="mg-head">' +
				'<span class="mg-id"><span class="mg-pic"></span><span class="mg-event">Event name</span></span>' +
				'<span class="mg-status"></span>' +   // under the picture (layTable)
				'<span class="mg-sanction" hidden></span>' +   // over it, on a sanctioned event alone
				'<span class="mg-series">Season name</span>' +   // as LABEL: draw writes them
				'<span class="mg-when">Date and time</span>' +
				'<span class="mg-venue">Venues</span>' +
				'<span class="mg-directors">' +
					'<span class="mg-person">' + TDCParts.ring('user') +
						'<span class="mg-person-text"><span class="mg-person-name">Name</span><span class="mg-person-role">Director</span></span></span>' +
				'</span>' +
				'<span class="mg-under" hidden></span>' +   // the room a page's under element is laid over (mount)
			'</span>' +
			'<span class="mg-qr"></span>' +
			'<span class="mg-code"></span>' +   // the short code, just under the QR (layTable)
		'</span>';
	// data-no-dots: a tap here waits on nothing, so no dots dimming the icon
	// (tdc-controls.js gives every other button them; UV, 3 Dec: "remove the fade")
	const icons = () => ['cue_sports'].map((key) =>
		'<button type="button" class="mg-sport" aria-pressed="false" aria-label="' + TDCSportIcons.label(key) + '" data-no-dots><span class="mg-frame">' +
		TDCSportIcons.svg(key) + details() + '</span></button>').join('');

	let list = null, step = null, area = 'Banner', statusEl = null, onPart = () => {}, below = null;   // below: the page's under element
	let shownQr = null, mounted = false;
	let relayBanner = () => {};   // set once the banner is drawn

	// The banner's words from the view, each part's label while it has none and
	// the labels are shown (or the part left out when not), then the banner laid
	// out again for their new size. Officials as Who runs it ranks them, the
	// director first.
	function draw(view) {
		if (!list) return;   // not mounted yet: mount draws it
		const show = !!view.placeholders;
		// A page's own labels for its empty parts (a league's name is "League
		// name"), its own words for the dates line (a season's nights) and for
		// the statuses; the banner's own when not given
		const L = view.labels ? Object.assign({}, LABEL, view.labels) : LABEL;
		list.querySelectorAll('.mg-pic').forEach((box) => box.replaceChildren(TDCParts.picBox(view.picture)));
		list.querySelectorAll('.mg-details').forEach((det) => {
			const q = (c) => det.querySelector(c);
			const line = (el, has, fill) => { el.hidden = !has && !show; fill(); };
			q('.mg-event').textContent = view.name || L.event;
			const series = q('.mg-series');
			line(series, !!view.series, () => { series.textContent = view.series || L.series; });
			const when = q('.mg-when');
			if (view.whenText != null) line(when, !!view.whenText, () => when.replaceChildren(...TDCParts.marked(TDCParts.clockMark(), view.whenText || L.when)));
			else line(when, !!view.day, () => when.replaceChildren(...TDCParts.whenLine(view.day, view.time, L.when)));
			const venue = q('.mg-venue');
			line(venue, view.venues.length > 0, () => venue.replaceChildren(...TDCParts.marked(TDC.venueMark(null), view.venues.length ? view.venues.join(', ') : L.venue)));
			q('.mg-status').replaceChildren(TDCParts.statusBadge(view.status, view.statusWords));
			const sanction = q('.mg-sanction');
			sanction.hidden = !view.sanctioned;
			sanction.replaceChildren(...(view.sanctioned ? [TDCSanctioned.icon()] : []));
			const code = q('.mg-code');
			line(code, !!view.code, () => { code.textContent = view.code || L.code; });
			const dirs = q('.mg-directors');
			line(dirs, view.officials.length > 0, () => {
				if (view.officials.length) dirs.replaceChildren(...TDCParts.byRank(view.officials).map(TDCParts.bannerPerson));
				else dirs.innerHTML = PLACEHOLDER_PERSON;
			});
		});
		if (mounted && view.qr && view.qr !== shownQr) {
			shownQr = view.qr;
			list.querySelectorAll('.mg-qr').forEach((box) => box.replaceChildren(TDCCredits.qrSvg(view.qr)));
		}
		relayBanner();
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
	const others = (btn) => [...list.children].filter((el) => el !== btn && el !== below);   // the other icons; a page's under element is not one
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
	// On a desktop (DESK, below) the table is drawn at a phone's scale, an icon
	// as long as a phone's card is wide, since the banner is drawn at its icon's
	// scale and the 200px one left its pockets and balls small (UV, 4 Dec:
	// "Pockets on the table are too small on desktop. Let them be bigger and so
	// balls bigger as well")
	const portrait = matchMedia('(orientation: portrait) and (max-width: 36rem)');
	const DESK_ICON = '22rem';
	const iconSize = () => portrait.matches ? list.clientWidth + 'px' : DESK.matches ? DESK_ICON : '';
	// unsized: an icon on show measured nothing (the page had no size just
	// then), so the icons are laid again at the next change of size (relay)
	let unsized = false;
	function layIcons(svgs) {
		const size = iconSize();
		if (size) step.style.setProperty('--si-size', size);
		else step.style.removeProperty('--si-size');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		unsized = svgs.some((svg) => !svg.closest('[hidden]') && !(TDCSportIcons.measure(svg).px > 0));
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
	const PLACED = ['.mg-head', '.mg-id', '.mg-pic', '.mg-status', '.mg-sanction', '.mg-event', '.mg-series', '.mg-when', '.mg-venue', '.mg-directors', '.mg-qr', '.mg-code'];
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
		// The short code a line under the QR, the QR that much smaller (UV, 6 Dec)
		const code = q$('.mg-code'), codeH = code && !code.hidden ? code.offsetHeight + 2 : 0;
		const qs = Math.max(0, Math.min(Math.max(room - under - codeH, QR_MIN), right - left - least - GAP));
		det.style.setProperty('--mg-qr', qs + 'px');
		det.style.setProperty('--mg-qr-room', (qs ? qs + GAP : 0) + 'px');
		put(qr, right - qs, bed.top + GAP + under);
		if (codeH) put(code, right - qs, bed.top + GAP + under + qs + 2, qs);
		// A page's under element as wide as the words' column, and its room as tall as it
		const room$ = q$('.mg-under');
		if (below && room$) {
			room$.style.height = '';
			below.style.width = room$.offsetWidth + 'px';
			room$.style.height = below.offsetHeight + 'px';
		}
		const textH = head.offsetHeight, need = Math.max(textH, under + qs + codeH);
		head.style.height = Math.max(need, room) + 'px';
		// The picture as large as the baulk area allows, the status badge under it
		// (UV, 4 Dec: "Status badge should live in the event picture column in the
		// banner (below event pic)"), the two in the area's middle; held in the
		// words' box, so placed from it
		const st = q$('.mg-status');
		put(st, b.left - left, 0, b.width);   // the area's whole width, cushion to baulk line: a phone's is narrow
		const sh = st.offsetHeight, sg = sh ? GAP / 2 : 0;
		// A sanctioned event's trophy over the picture, the three in the area's middle
		const tr = q$('.mg-sanction');
		put(tr, b.left - left, 0, b.width);
		const th = tr.offsetHeight, tg = th ? GAP / 2 : 0;
		const ph = Math.max(0, Math.min(b.height - 2 * GAP - sh - sg - th - tg, (b.width - 2 * GAP) / SHIELD));
		const picTop = b.top + (b.height - ph - sg - sh - th - tg) / 2 - (bed.top + GAP) + th + tg;
		tr.style.top = picTop - tg - th + 'px';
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
		placeBelow(det);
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

	// The page's under element over its room under the words, once the banner is laid out
	function placeBelow(det) {
		const room = det.querySelector('.mg-under');
		if (!below || !room) return;
		const r = room.getBoundingClientRect(), l = list.getBoundingClientRect();
		below.style.left = r.left - l.left + 'px';
		below.style.top = r.top - l.top + 'px';
	}

	// The banner drawn into opts.list and opened, its parts told to opts.onPart
	async function mount(opts, view) {
		list = opts.list;
		step = opts.step;
		area = opts.area || area;
		statusEl = opts.statusEl || null;
		onPart = opts.onPart || onPart;
		list.innerHTML = icons();
		below = opts.under || null;
		if (below) {
			below.classList.add('mg-under-box');
			list.append(below);
			list.querySelectorAll('.mg-under').forEach((room) => { room.hidden = false; });
		}
		draw(view);
		// The event's QR in each banner: the site's own (TDCCredits.qrSvg, as on the
		// follow pages)
		await TDCCredits.loadQr();
		mounted = true;
		shownQr = view.qr;
		list.querySelectorAll('.mg-qr').forEach((box) => box.replaceChildren(TDCCredits.qrSvg(view.qr)));
		const svgs = [...list.querySelectorAll('.sport-icon')];
		svgs.forEach((svg) => {
			// What stands up and the moving dots over the banner's details, the
			// ground and shadows under them (UV, 3 Dec: the QR "under the dots")
			TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
			TDCSportIcons.play(svg, statusEl, { shadows: opts.shadows !== false });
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
				if (at('.mg-sanction')) onPart('sanctioned');
				else if (at('.mg-status')) onPart('status');
				else if (at('.mg-pic')) onPart('picture');
				else if (at('.mg-event')) onPart('name');
				else if (at('.mg-series')) onPart('series');
				else if (at('.mg-when')) onPart('when');
				else if (at('.mg-venue')) onPart('venues');
				else if (at('.mg-directors')) onPart('officials');
				else if (at('.mg-qr')) onPart('qr');
				else if (at('.mg-code')) onPart('code');
				else onPart('space');   // anywhere else on the open banner (UV, 6 Dec)
				return;
			}
			busy = true;
			(open ? toIcon(open) : toBanner(btn))
				.catch((e) => TDC.error(area, 'the icon could not change.', e, statusEl))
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
			// The page has no width (its window has none for a moment, or the
			// banner is hidden): nothing to lay out. The list's own change of
			// size brings this back once it has one (8 Dec, STATUS TP1: laid out
			// at no width, the table's lengths were 0 / 0 from then on)
			if (!list.clientWidth) return;
			if (!open && !busy) { layIcons(svgs); return; }
			stale = true;
			if (!open || busy) return;
			// The icon's size changed with the page (a desktop's is larger): the
			// icons measured again first, so the banner takes its new scale
			if (unsized || iconSize() !== step.style.getPropertyValue('--si-size')) layIcons(svgs);
			const { svg, det } = parts(open), banner = bannerBox(svg, det);
			TDCSportIcons.shape(svg, banner);
			showDetails(svg, det, 1, banner.width, banner.height, banner);
			placeBelow(det);
		});
		new ResizeObserver(() => {
			if (list.clientWidth === seenW) return;
			seenW = list.clientWidth;
			relay();
		}).observe(list);
		portrait.addEventListener('change', relay);
		relayBanner = relay;   // a change laid out on the open banner
		// The under element's height changed (its fonts came in): laid out again
		if (below) new ResizeObserver(() => {
			const room = list.querySelector('.mg-sport.is-banner .mg-under');
			if (room && Math.abs(below.offsetHeight - room.offsetHeight) > 0.5) relay();
		}).observe(below);
	}

	return { LABEL, mount, draw, lay: () => relayBanner() };
})();
