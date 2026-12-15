// The event's picture to share (UV, 10 Dec: "the share button on the QR code
// needs to output an image (styled with site theme) and should include a
// message with the short link to the event. The image should contain the QR
// code, the site logo, the event name and details, short code"; "We already
// made an export before (for Talyah). Use that for inspiration").
//
// The picture is the TV page's side laid out upright, as the one made for the
// 34K comp on 8 Dec (UV then: "Make sure you use site style please"), with
// UV's changes of 10 Dec ("Replace site icon with event pic. center the event
// name. Let the status badge be a full width card (like the interested button
// on competitions page) below the directors. Use site yellow for the short
// link"): the event's picture in its shield at the top, the name centred, the
// season, the date, the venues and the co-ordinators, the prize money where it
// is set (UV, 15 Dec: "put the prize line on the picture people share"), the
// status as a full width card, the four tiles, then the QR box: its heading, the code (the
// site's diver in its middle), the short link in yellow. 1080 × 1920 (taller
// only when the details leave the code too little room), a PNG so the code
// stays sharp when a chat app shrinks it.
//
// Drawn on a canvas, not taken from the page: the page cannot photograph
// itself, and HTML drawn into a canvas through an SVG taints it in WebKit, so
// it could not be saved on an iPhone. The measures are the TV side's
// (competition-tv.css) at its 20px rem on a 540 × 960 screen, drawn twice the
// size; the colours and fonts are read from the stylesheet, so the picture
// follows the page's theme. The tiles' drawings are the page's own: each is
// copied off screen at the TV's size and painted from what the browser laid out.
//
//   TDCSharePicture.make({ view, tiles, link, prize, head, tone, name, area, status, demo })
//     -> Promise of a File
//     view: the banner's view (competition.js, bannerView); tiles: the page's
//     #mg-rules; link: what the code opens; prize: the prize money's line (TDCPrize.line),
//     or ''; head: the QR box's heading; tone:
//     'open' (green), 'live' (yellow) or 'done' (the text's colour), as the TV
//     page's QR box; name: the file's name, before .png; demo: marked Demo in the
//     corner, and the site's address under the code, as its short link leads
//     nowhere (UV, 14 Dec)
//   TDCSharePicture.give(file, text, { area, status })
//     A touch screen shares the picture with the text (the caption in a chat
//     app) and copies the text too, for an app that drops it; a mouse
//     downloads the picture and copies the text.
//
// Load after tdc.js, dots.js, credits-card.js (the QR) and parts/common.js.
const TDCSharePicture = (() => {
	'use strict';

	const W = 540, H = 960, SCALE = 2, REM = 20;   // the TV side's screen and rem, drawn twice the size
	const PAD = 30, GAP = 24;                        // the side's edge and the gap between its parts (the 34K picture's)
	const SVG_NS = 'http://www.w3.org/2000/svg';
	// The event's picture at the top, in the place of the site's logo (UV, 10
	// Dec), about as tall as the logo was; a shield is 0.88 as wide as tall
	const SHIELD_H = 96, SHIELD_W = SHIELD_H * 0.88;
	const QR_MIN = 240;   // the code no smaller than this; the picture grows instead

	const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

	// A picture, or null if it would not load. crossOrigin: the buckets are
	// public, and without it the canvas could not be saved.
	function loadImage(url) {
		if (!url) return Promise.resolve(null);
		return new Promise((resolve) => {
			const img = new Image();
			img.crossOrigin = 'anonymous';
			img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(img));
			img.onerror = () => resolve(null);
			img.src = url;
		});
	}
	// An SVG of the page as a picture, w × h: a copy with each part's painted
	// style written onto it, as an image holds no stylesheet. live must be on
	// the page, so its style can be read.
	const PAINT = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
		'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'vector-effect', 'font-family', 'font-size', 'font-weight'];
	function svgPicture(live, w, h) {
		const copy = live.cloneNode(true);
		const paint = (from, to) => {
			const cs = getComputedStyle(from);
			to.setAttribute('style', PAINT.map((p) => p + ':' + cs.getPropertyValue(p)).filter((s) => !s.endsWith(':')).join(';'));
			[...from.children].forEach((c, i) => paint(c, to.children[i]));
		};
		paint(live, copy);
		copy.setAttribute('xmlns', SVG_NS);
		copy.setAttribute('width', w);
		copy.setAttribute('height', h);
		return loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)));
	}
	// A line icon (the clock, the pin: a 24 box) in colour, its line as heavy
	// as the page's (--icon-line: a ring's size × 0.05), size × size
	function markPicture(icon, color, size) {
		const d = [...icon.querySelectorAll('path')].map((p) => '<path d="' + p.getAttribute('d') + '"/>').join('');
		const line = 2.25 * REM * 0.05;
		return loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="' + SVG_NS + '" viewBox="0 0 24 24" width="' + size + '" height="' + size +
			'" fill="none" stroke="' + color + '" stroke-width="' + (line * 24 / size) + '" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'));
	}

	async function make({ view, tiles, link, prize, head, tone, name, area, status: statusEl, demo }) {
		await TDCCredits.loadQr();
		const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
		const C = {
			bg: cssVar('--bg-base', '#202020'), text: cssVar('--text-primary', '#f4e8d2'), muted: cssVar('--text-muted', '#808080'),
			primary: cssVar('--color-primary', '#61ffad'), warning: cssVar('--color-warning', '#ffae00'), error: cssVar('--color-error', '#ff0000'),
			well: cssVar('--sheet-pill', 'rgba(0, 0, 0, 0.35)'), qrInk: cssVar('--qr-ink', '#202020'), qrPaper: cssVar('--qr-paper', '#808080'),
			onPrimary: cssVar('--color-on-primary', '#202020')
		};
		const DISPLAY = cssVar('--font-display', 'sans-serif'), BODY = cssVar('--font-body', 'sans-serif');
		try {
			await Promise.all([document.fonts.load('40px ' + DISPLAY), document.fonts.load('400 20px ' + BODY), document.fonts.load('600 20px ' + BODY), document.fonts.load('700 20px ' + BODY)]);
		} catch (err) {
			console.error('[' + area + '] the picture\'s fonts did not load; it is drawn in the fallback font.', err);
		}

		const people = TDCParts.byRank(view.officials || []);
		const qrBox = TDCCredits.qrSvg(link);
		const qrMark = qrBox.querySelector('.tdc-qr-logo.for-' + theme);
		const clockIcon = TDCParts.clockMark().querySelector('svg'), pinIcon = TDC.venueMark(null).querySelector('svg');
		const faceUrls = people.map((o) => TDC.pictureUrl('player-avatars', o.avatar_path));
		const [picture, mark, clock, pin, ...faces] = await Promise.all([
			loadImage(view.picture), loadImage(qrMark && qrMark.getAttribute('src')),
			markPicture(clockIcon, C.muted, 21.6), markPicture(pinIcon, C.primary, 21.6), ...faceUrls.map(loadImage)
		]);
		const lost = [];
		if (view.picture && !picture) lost.push('the event’s picture (the trophy instead)');
		if (qrMark && !mark) lost.push('the diver in the code (left out; the code still reads)');
		faceUrls.forEach((u, i) => { if (u && !faces[i]) lost.push(people[i].display_name + '’s picture (their initials instead)'); });
		if (!clock || !pin) lost.push('the clock or the pin (left out)');
		if (lost.length) TDC.error(area, 'part of the picture to share could not be drawn: ' + lost.join(', ') + '.', null, statusEl);

		// ---- The layout, in the TV side's px, measured before drawing ----
		const canvas = document.createElement('canvas');
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('this browser would not give us a canvas to draw the picture on');
		const font = (size, display, weight) => (weight || 400) + ' ' + size + 'px ' + (display ? DISPLAY : BODY);
		const width = (text, f) => { ctx.font = f; return ctx.measureText(text).width; };
		const capOf = (f) => { ctx.font = f; return ctx.measureText('H').actualBoundingBoxAscent; };
		const cut = (text, f, max) => {
			ctx.font = f;
			if (ctx.measureText(text).width <= max) return text;
			let t = text;
			while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
			return t.trimEnd() + '…';
		};
		// Words wrapped to max, a line each; a word too long alone is cut
		const wrap = (text, f, max) => {
			ctx.font = f;
			const lines = [];
			for (const word of String(text).split(/\s+/).filter(Boolean)) {
				const last = lines.length ? lines[lines.length - 1] + ' ' + word : null;
				if (last && ctx.measureText(last).width <= max) lines[lines.length - 1] = last;
				else lines.push(ctx.measureText(word).width <= max ? word : cut(word, f, max));
			}
			return lines.length ? lines : [''];
		};
		const IN = W - 2 * PAD;          // the side's width
		const EV = IN - 8;               // the event's, inside its 0.2rem edge

		// The event's picture, centred at the top
		let y = PAD + SHIELD_H + 20;

		// The name, centred (UV, 10 Dec), as large as one line allows between the
		// banner heading's size and twice it (competition-tv.js, fitLine),
		// wrapping below that
		const NAME_MIN = 1.15 * REM, NAME_MAX = 2.3 * REM;
		const nameText = view.name || '';
		let nameSize = Math.min(NAME_MAX, NAME_MAX * EV / Math.max(1, width(nameText, font(NAME_MAX, true))));
		nameSize = Math.floor(Math.max(NAME_MIN, nameSize) * 10) / 10;
		const nameLines = width(nameText, font(nameSize, true)) <= EV ? [nameText] : wrap(nameText, font(nameSize, true), EV);
		const nameCap = capOf(font(nameSize, true));
		const nameY = y;
		y += nameCap + (nameLines.length - 1) * nameSize * 1.32 + (nameText ? 20 : 0);

		// The event's lines across the side (each trimmed to its capitals, 0.75rem
		// apart, as the banner's), then the status as a full width card
		const textX = PAD + 4, textW = EV;
		const lineF = font(0.9 * REM), lineCap = capOf(lineF), MARK = 0.9 * REM * 1.2;
		// A line's words wrap as the banner's do, the mark before the first of
		// them only, the rest from the column's left (line-height 1.3)
		const MARK_ROOM = MARK + 0.3 * 0.9 * REM, LINE_STEP = 0.9 * REM * 1.3;
		const textLine = (words, color, marked, markImg) => {
			const rows = [];
			const room = (i) => textW - (i === 0 && marked ? MARK_ROOM : 0);
			ctx.font = lineF;
			for (const word of words.split(/\s+/).filter(Boolean)) {
				const i = rows.length - 1;
				if (i >= 0 && ctx.measureText(rows[i] + ' ' + word).width <= room(i)) rows[i] += ' ' + word;
				else rows.push(ctx.measureText(word).width <= room(i + 1) ? word : cut(word, lineF, room(i + 1)));
			}
			return { kind: 'text', rows: rows.length ? rows : [''], color, marked, mark: markImg };
		};
		const lines = [];
		if (view.series) lines.push(textLine(view.series, C.muted, false, null));
		const day = view.day && !isNaN(view.day) ? TDC.when.date(view.day, { year: false }) + (view.time ? ' · ' + view.time : '') : view.whenText || '';
		if (day) lines.push(textLine(day, C.muted, true, clock));
		if (view.venues && view.venues.length) lines.push(textLine(view.venues.join(', '), C.primary, true, pin));
		// The co-ordinators, a face, a name and a role each, wrapping as the banner's
		const FACE = 2.25 * REM, PERSON_GAP = 0.5 * REM, nameF = font(0.95 * REM), roleF = font(0.8 * REM);
		const placed = [];
		let px = 0, row = 0;
		people.forEach((o, i) => {
			const textMax = textW - FACE - PERSON_GAP;
			const who = cut(o.display_name || '', nameF, textMax), role = cut(TDCParts.roleName(o) || '', roleF, textMax);
			const w = FACE + PERSON_GAP + Math.max(width(who, nameF), width(role, roleF));
			if (px && px + w > textW) { px = 0; row++; }
			placed.push({ x: px, row, who, role, face: faces[i], o });
			px += w + REM;
		});
		const peopleH = placed.length ? (row + 1) * FACE + row * PERSON_GAP : 0;
		if (placed.length) lines.push({ kind: 'people', h: peopleH });
		const lineH = (l) => (l.kind === 'people' ? l.h : lineCap + (l.rows.length - 1) * LINE_STEP);
		const textH = lines.reduce((n, l) => n + lineH(l), 0) + Math.max(0, lines.length - 1) * 0.75 * REM;
		const rowY = y;
		y += textH + (lines.length ? REM : 0);
		// The prize money, centred, as large as one line allows (at most 1.6rem)
		const prizeSize = prize ? Math.floor(Math.max(0.9 * REM, Math.min(1.6 * REM, 1.6 * REM * EV / Math.max(1, width(prize, font(1.6 * REM, true))))) * 10) / 10 : 0;
		const prizeText = prize ? cut(prize, font(prizeSize, true), EV) : '', prizeCap = prize ? capOf(font(prizeSize, true)) : 0, prizeY = y + (prize ? 0.2 * REM : 0);
		if (prize) y = prizeY + prizeCap + 1.2 * REM;
		// The status, a card the side's width (UV, 10 Dec: "like the interested
		// button on competitions page", .btn-primary.mg-enter): as tall as a
		// field, its words bold in the middle, filled in the badge's colour and
		// set in (the filled buttons' hard inner shadow), or a grey line round
		// it for a status the badge greys (TDCParts.eventState: off)
		const badgeEl = TDCParts.statusBadge(view.status, view.statusWords);
		const statusText = badgeEl.textContent;
		const BADGE_COLOR = { pending: C.muted, warn: C.warning, disputed: C.error };
		const statusColor = BADGE_COLOR[[...badgeEl.classList].find((c) => BADGE_COLOR[c])] || C.primary;
		const STATUS_H = 3.25 * REM, statusY = y;
		y += STATUS_H + GAP;

		// The tiles: four in a row, 0.5rem apart, each its picture over its words
		const TILE_GAP = 0.5 * REM, TILE_W = (IN - 3 * TILE_GAP) / 4;
		const tileEls = tiles ? [...tiles.querySelectorAll('.mg-rule')] : [];
		const PIC_H = 3.2 * REM, TILE_PAD_Y = 0.5 * REM, TILE_PAD_X = 0.25 * REM, PIC_W = TILE_W - 2 * TILE_PAD_X - 2;
		const tileF = font(0.75 * REM), TILE_LINE = 0.75 * REM * 1.25;
		const tileWords = tileEls.map((t) => wrap((t.querySelector('.mg-rule-name') || {}).textContent || '', tileF, PIC_W));
		const tileH = tileEls.length ? 1 + TILE_PAD_Y + PIC_H + 0.5 * REM + Math.max(...tileWords.map((l) => l.length)) * TILE_LINE + TILE_PAD_Y + 1 : 0;
		const tilesY = y;
		if (tileEls.length) y += tileH + GAP;

		// The QR box: its heading as large as one line allows (1rem to 1.9rem),
		// the code as large as the room (at most 18rem), the short link under it
		const BOX_LINE = Math.max(1, 0.1 * REM), BOX_PAD_Y = 1.1 * REM, BOX_PAD_X = REM, ROW_GAP = 0.7 * REM;
		const boxIn = IN - 2 * BOX_PAD_X - 2 * BOX_LINE;
		const HEAD_MIN = REM, HEAD_MAX = 1.9 * REM;
		let headSize = Math.min(HEAD_MAX, HEAD_MAX * boxIn / Math.max(1, width(head, font(HEAD_MAX, true))));
		headSize = Math.floor(Math.max(HEAD_MIN, headSize) * 10) / 10;
		const headText = cut(head, font(headSize, true), boxIn), headCap = capOf(font(headSize, true));
		const code = demo ? new URL(link).host : view.code || '';
		const or = code && !demo ? 'or ' : '', typed = code && !demo ? new URL(link).host + '/' : '';
		const linkF = font(0.9 * REM), codeF = font(0.9 * REM, false, 600), LINK_H = 0.9 * REM * 1.2;
		const fixedH = 2 * BOX_LINE + 2 * BOX_PAD_Y + headCap + ROW_GAP + (code ? ROW_GAP + LINK_H : 0);
		const boxY = y;
		let qrSize = Math.min(18 * REM, boxIn, H - PAD - boxY - fixedH);
		const tall = Math.max(H, Math.ceil(boxY + fixedH + Math.max(qrSize, QR_MIN) + PAD));
		qrSize = Math.max(qrSize, QR_MIN);
		const boxH = tall - PAD - boxY;

		// ---- Drawing ----
		canvas.width = W * SCALE;
		canvas.height = tall * SCALE;
		ctx.scale(SCALE, SCALE);
		// The page's plain background: no glow (UV, 3 Dec: "remove the green glow
		// from the page"; global.css, body::before)
		ctx.fillStyle = C.bg;
		ctx.fillRect(0, 0, W, tall);
		function text(t, x, base, f, color, align) {
			ctx.font = f;
			ctx.fillStyle = color;
			ctx.textAlign = align || 'left';
			ctx.textBaseline = 'alphabetic';
			ctx.fillText(t, x, base);
		}
		function middle(t, x, mid, f, color, align) {
			ctx.font = f;
			ctx.fillStyle = color;
			ctx.textAlign = align || 'left';
			ctx.textBaseline = 'middle';
			ctx.fillText(t, x, mid);
		}
		function rounded(x, yy, w, h, r) {
			ctx.beginPath();
			ctx.moveTo(x + r, yy);
			ctx.arcTo(x + w, yy, x + w, yy + h, r);
			ctx.arcTo(x + w, yy + h, x, yy + h, r);
			ctx.arcTo(x, yy + h, x, yy, r);
			ctx.arcTo(x, yy, x + w, yy, r);
			ctx.closePath();
		}

		nameLines.forEach((l, i) => text(l, W / 2, nameY + nameCap + i * nameSize * 1.32, font(nameSize, true), C.text, 'center'));

		if (prizeText) text(prizeText, W / 2, prizeY + prizeCap, font(prizeSize, true), C.text, 'center');

		// A demo's mark, in the message pill's yellow, in the top corner
		if (demo) {
			const f = font(1.5 * REM, true), w = width('Demo', f) + 1.6 * REM, h = 2.6 * REM;
			rounded(W - PAD - w, PAD, w, h, 8);
			ctx.lineWidth = 2;
			ctx.strokeStyle = C.warning;
			ctx.stroke();
			text('Demo', W - PAD - w / 2, PAD + (h + capOf(f)) / 2, f, C.warning, 'center');
		}

		// The event's picture in the site's shield (TDC.SHAPES), else the trophy
		// in it, centred at the top
		{
			const top = PAD, cx = W / 2;
			const shield = new Path2D(TDC.SHAPES.shield);
			ctx.save();
			ctx.translate(cx - SHIELD_W / 2, top);
			ctx.scale(SHIELD_W / 100, SHIELD_H / 100);
			ctx.save();
			ctx.clip(shield);
			if (picture) {
				// As object-fit: cover in the shield's own box
				const k = Math.max(SHIELD_W / picture.naturalWidth, SHIELD_H / picture.naturalHeight);
				const w = picture.naturalWidth * k * 100 / SHIELD_W, h = picture.naturalHeight * k * 100 / SHIELD_H;
				ctx.drawImage(picture, (100 - w) / 2, (100 - h) / 2, w, h);
			} else {
				ctx.fillStyle = C.well;
				ctx.fillRect(0, 0, 100, 100);
			}
			ctx.restore();
			ctx.restore();
			// The trophy, 58% of the shield's width, in its middle (design.css, .tdc-shaped > svg)
			const trophy = picture ? null : TDC.tournamentPic(null).querySelector('svg path');
			if (trophy) {
				const size = SHIELD_W * 0.58;
				ctx.save();
				ctx.translate(cx - size / 2, top + (SHIELD_H - size) / 2);
				ctx.scale(size / 24, size / 24);
				ctx.fillStyle = C.primary;
				ctx.fill(new Path2D(trophy.getAttribute('d')));
				ctx.restore();
			}
		}
		// The lines, each mark 1.2em, 0.3em before its words, hanging 0.25em
		// below the line (parts.css, .mg-mark)
		{
			let ly = rowY;
			for (const l of lines) {
				if (l.kind === 'text') {
					const base = ly + lineCap;
					if (l.mark) ctx.drawImage(l.mark, textX, base + 0.25 * 0.9 * REM - MARK, MARK, MARK);
					l.rows.forEach((r, j) => text(r, textX + (j === 0 && l.marked ? MARK_ROOM : 0), base + j * LINE_STEP, lineF, l.color));
				} else {
					for (const p of placed) {
						const fx = textX + p.x, fy = ly + p.row * (FACE + PERSON_GAP);
						if (p.face) {
							ctx.save();
							ctx.beginPath();
							ctx.arc(fx + FACE / 2, fy + FACE / 2, FACE / 2, 0, Math.PI * 2);
							ctx.clip();
							const k = Math.max(FACE / p.face.naturalWidth, FACE / p.face.naturalHeight);
							const w = p.face.naturalWidth * k, h = p.face.naturalHeight * k;
							ctx.drawImage(p.face, fx + (FACE - w) / 2, fy + (FACE - h) / 2, w, h);
							ctx.restore();
						} else {
							const initials = (p.o.display_name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
							middle(initials, fx + FACE / 2, fy + FACE / 2, font(0.8 * REM, false, 700), C.primary, 'center');
						}
						const nx = fx + FACE + PERSON_GAP, nameLine = 0.95 * REM * 1.3, roleLine = 0.8 * REM * 1.3;
						const top = fy + (FACE - nameLine - roleLine) / 2;
						middle(p.who, nx, top + nameLine / 2, nameF, C.text);
						middle(p.role, nx, top + nameLine + roleLine / 2, roleF, C.muted);
					}
				}
				ly += lineH(l) + 0.75 * REM;
			}
		}
		// The status card: the button's 6px corners (--btn-radius), its words
		// 1rem bold; filled, the hard inner shadow along its top (--nm-sunken:
		// --page-inset-offset down, --nm-shadow-alpha dark, no blur)
		{
			const r = 6, filled = statusColor !== C.muted;
			rounded(PAD, statusY, IN, STATUS_H, r);
			if (filled) {
				ctx.fillStyle = statusColor;
				ctx.fill();
				ctx.save();
				ctx.clip();
				const drop = parseFloat(cssVar('--page-inset-offset', '10')) || 10;
				const alpha = parseFloat(cssVar('--nm-shadow-alpha', '0.35'));
				ctx.beginPath();
				ctx.rect(PAD - 20, statusY - 20, IN + 40, STATUS_H + 40);
				ctx.moveTo(PAD + r, statusY + drop);
				ctx.arcTo(PAD + IN, statusY + drop, PAD + IN, statusY + drop + STATUS_H, r);
				ctx.arcTo(PAD + IN, statusY + drop + STATUS_H, PAD, statusY + drop + STATUS_H, r);
				ctx.arcTo(PAD, statusY + drop + STATUS_H, PAD, statusY + drop, r);
				ctx.arcTo(PAD, statusY + drop, PAD + IN, statusY + drop, r);
				ctx.closePath();
				ctx.fillStyle = 'rgba(0, 0, 0, ' + (isNaN(alpha) ? 0.35 : alpha) + ')';
				ctx.fill('evenodd');
				ctx.restore();
			} else {
				ctx.lineWidth = 1;
				ctx.strokeStyle = C.muted;
				rounded(PAD + 0.5, statusY + 0.5, IN - 1, STATUS_H - 1, r);
				ctx.stroke();
			}
			middle(cut(statusText, font(REM, false, 600), IN - 2 * REM), W / 2, statusY + STATUS_H / 2, font(REM, false, 600), filled ? C.onPrimary : C.muted, 'center');
		}

		// The tiles, each its drawing copied from the page at the TV's size
		if (tileEls.length) {
			const k = REM / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);   // the TV's px to the page's
			const host = document.createElement('div');
			host.setAttribute('aria-hidden', 'true');
			host.style.cssText = 'position: fixed; left: -10000px; top: 0; pointer-events: none;';
			document.body.append(host);
			try {
				for (let i = 0; i < tileEls.length; i++) {
					const x = PAD + i * (TILE_W + TILE_GAP);
					rounded(x + 0.5, tilesY + 0.5, TILE_W - 1, tileH - 1, 8);
					ctx.lineWidth = 1;
					ctx.strokeStyle = C.primary;
					ctx.stroke();
					const live = tileEls[i].querySelector('.mg-rule-picture');
					if (live) {
						const box = live.cloneNode(true);
						box.style.width = PIC_W / k + 'px';
						box.style.height = PIC_H / k + 'px';
						box.querySelectorAll('.mg-rack').forEach((r) => { r.style.width = PIC_H / k + 'px'; });   // .tv .mg-rule-picture .mg-rack
						box.querySelectorAll('.mg-rule-number').forEach((n) => { if (!n.classList.contains('is-wide')) n.style.fontSize = (n.closest('.mg-rule-sized') ? 2.1 : 2.6) * REM / k + 'px'; });   // .tv .mg-rule-number
						host.replaceChildren(box);
						await paint(ctx, box, x + TILE_PAD_X + 1, tilesY + 1 + TILE_PAD_Y, k);
					}
					tileWords[i].forEach((l, j) => middle(l, x + TILE_W / 2, tilesY + 1 + TILE_PAD_Y + PIC_H + 0.5 * REM + (j + 0.5) * TILE_LINE, tileF, C.text, 'center'));
				}
			} finally {
				host.remove();
			}
		}

		// The QR box, in the state's colour as the TV page's (competition-tv.css,
		// .tv-how): grey round it, yellow once play is on; the heading green,
		// yellow or the text's colour
		{
			const alive = tone === 'live' || tone === 'open';
			const lineColor = alive ? C.warning : tone === 'finished' ? C.primary : C.muted;
			const headColor = alive ? C.warning : tone === 'finished' ? C.primary : C.text;
			rounded(PAD + BOX_LINE / 2, boxY + BOX_LINE / 2, IN - BOX_LINE, boxH - BOX_LINE, 8);
			ctx.lineWidth = BOX_LINE;
			ctx.strokeStyle = lineColor;
			ctx.stroke();
			const top = boxY + BOX_LINE + BOX_PAD_Y;
			text(headText, W / 2, top + headCap, font(headSize, true), headColor, 'center');
			const foot = boxY + boxH - BOX_LINE - BOX_PAD_Y;
			const roomTop = top + headCap + ROW_GAP, roomFoot = code ? foot - LINK_H - ROW_GAP : foot;
			const qx = (W - qrSize) / 2, qy = roomTop + (roomFoot - roomTop - qrSize) / 2;
			rounded(qx, qy, qrSize, qrSize, 8);
			ctx.fillStyle = C.qrPaper;
			ctx.fill();
			const svg = qrBox.querySelector('svg');
			const copy = svg.cloneNode(true);
			copy.setAttribute('xmlns', SVG_NS);
			copy.setAttribute('width', qrSize);
			copy.setAttribute('height', qrSize);
			copy.querySelectorAll('path').forEach((p) => { p.removeAttribute('style'); p.setAttribute('fill', C.qrInk); });
			const dots = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)));
			if (!dots) throw new Error('the QR code could not be drawn into the picture');
			ctx.drawImage(dots, qx, qy, qrSize, qrSize);
			if (mark) {
				const pct = (v) => parseFloat(v) / 100 * qrSize;
				ctx.drawImage(mark, qx + pct(qrMark.style.left), qy + pct(qrMark.style.top), pct(qrMark.style.width), pct(qrMark.style.height));
			}
			// The short link in the site's yellow (UV, 10 Dec), its code bold; "or" grey
			if (code) {
				const ow = width(or, linkF), tw = width(typed, linkF), cw = width(code, codeF), lx = W / 2 - (ow + tw + cw) / 2, mid = foot - LINK_H / 2;
				middle(or, lx, mid, linkF, C.muted);
				middle(typed, lx + ow, mid, linkF, C.warning);
				middle(code, lx + ow + tw, mid, codeF, C.warning);
			}
		}

		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) throw new Error('the browser would not turn the canvas into a picture');
		const slug = String(name || 'event').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'event';
		return new File([blob], slug + '.png', { type: 'image/png' });
	}

	// What the browser laid out in box, painted at (x, y) k times the size: each
	// drawing (an SVG) as a picture, each piece of text in its own font and
	// colour, each filled box (the team size's bar) as a rectangle. Every box is
	// read in one go before anything is waited for: read between the drawings'
	// loads, a part was found moved against the others (WebKit, as the
	// director: one person of the team size's pair higher than the other).
	async function paint(ctx, box, x, y, k) {
		const origin = box.getBoundingClientRect();
		const at = (r) => [x + (r.left - origin.left) * k, y + (r.top - origin.top) * k, r.width * k, r.height * k];
		const jobs = [];
		const walk = (el) => {
			if (el.namespaceURI === SVG_NS) {
				if (el.localName === 'svg') {
					const r = el.getBoundingClientRect();
					if (r.width && r.height) jobs.push({ svg: svgPicture(el, r.width, r.height), box: at(r) });
				}
				return;
			}
			const cs = getComputedStyle(el);
			if (cs.display === 'none') return;
			if (el !== box && el.children.length === 0 && !el.textContent.trim() && cs.backgroundColor && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor)) jobs.push({ fill: cs.backgroundColor, box: at(el.getBoundingClientRect()) });
			for (const n of el.childNodes) {
				if (n.nodeType === 3 && n.textContent.trim()) {
					const range = document.createRange();
					range.selectNodeContents(n);
					jobs.push({ text: n.textContent.trim(), cs: { font: cs.fontStyle + ' ' + cs.fontWeight + ' ' + parseFloat(cs.fontSize) * k + 'px ' + cs.fontFamily, color: cs.color }, box: at(range.getBoundingClientRect()) });
				} else if (n.nodeType === 1) walk(n);
			}
		};
		walk(box);
		for (const job of jobs) {
			const [dx, dy, dw, dh] = job.box;
			if (job.svg) {
				const img = await job.svg;
				if (!img) throw new Error('a tile\'s drawing could not be copied into the picture');
				ctx.drawImage(img, dx, dy, dw, dh);
			} else if (job.fill) {
				ctx.fillStyle = job.fill;
				ctx.fillRect(dx, dy, dw, dh);
			} else {
				ctx.font = job.cs.font;
				ctx.fillStyle = job.cs.color;
				ctx.textAlign = 'left';
				ctx.textBaseline = 'alphabetic';
				const m = ctx.measureText(job.text);
				// Its middle on the middle of the text's box, by the font's own ascent and descent
				ctx.fillText(job.text, dx, dy + dh / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
			}
		}
	}

	// A touch screen shares the picture (Save to Photos, WhatsApp) with the
	// message as its caption; a mouse downloads it and copies the message (a
	// computer's share sheet has no plain "save"), as the scoresheet's picture.
	// WhatsApp on Android puts the message under the picture; WhatsApp on an
	// iPhone drops a message that comes with a picture, so the same tap copies
	// it too, to paste as the caption. The copy starts before the share: both
	// need the tap, and the share uses it up.
	// A phone shares only soon after the tap: one made too late is refused, and
	// waits for a second tap (the page keeps the file).
	async function give(file, text, { area, status: statusEl }) {
		const touch = matchMedia('(pointer: coarse)').matches;
		try {
			if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
				const copied = navigator.clipboard && navigator.clipboard.writeText
					? navigator.clipboard.writeText(text).then(() => null, (err) => err || new Error('the copy was refused'))
					: Promise.resolve(new Error('this browser cannot copy text'));
				copied.then((err) => { if (!err) TDC.status(statusEl, 'The message is copied: if WhatsApp leaves it out, paste it under the picture.', 'success'); });
				await navigator.share({ files: [file], text });
				const err = await copied;
				if (err) TDC.error(area, 'the picture was shared, but the message could not be copied to paste under it.', err, statusEl);
				return;
			}
			if (touch && navigator.share) { await navigator.share({ text }); return; }   // a phone that shares no pictures: the message, its link in it
			const url = URL.createObjectURL(file);
			const a = document.createElement('a');
			a.href = url;
			a.download = file.name;
			document.body.append(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 10000);
			try {
				await navigator.clipboard.writeText(text);
				TDC.status(statusEl, 'Picture saved and the message copied: paste it with the picture.', 'success');
			} catch (err) {
				TDC.error(area, 'the picture was saved (' + file.name + ') but the message could not be copied.', err, statusEl);
			}
		} catch (err) {
			if (err && err.name === 'AbortError') return;   // the share sheet closed
			if (err && err.name === 'NotAllowedError') {
				TDC.status(statusEl, 'The picture is ready: tap Share again to share it.', 'success');
				return;
			}
			TDC.error(area, 'the picture could not be shared or saved.', err, statusEl);
		}
	}

	return { make, give };
})();
