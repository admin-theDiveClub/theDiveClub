// The Manage page's sandbox (/sandbox/manage/, UV 3 Dec): a look only, wired to
// nothing. The Sport step: each sport's icon from sport-icons.js, no name under
// it (UV, 3 Dec; the button carries it for screen readers),
// moving (TDCSportIcons.play; still under less motion), lying on its side (UV,
// 3 Dec: "start with horizontal layout on icons instead and then stretch to
// fill"), every icon the same size (UV, 3 Dec: the court and the track are
// widened a little to the tables' height). Tapping one shows what choosing it
// will be like (UV, 3 Dec): the others fade away where they stand (UV, 3 Dec,
// in place of going at once), and back in once it has returned; it
// stretches into a banner the width of the page and moves to the top, all at
// once (UV), its inner lines blurring as the banner's details fade in (UV,
// 3 Dec; its spots with them, but its moving dots play on: UV, "the animation
// should not disappear"); tapped again it goes back
// the same way. Under less motion it changes at once.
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
(() => {
	'use strict';
	const AREA = 'Manage';
	const statusEl = document.getElementById('mg-status');
	const list = document.getElementById('mg-sports');
	const TIME = 800;   // the stretch and the move together, in ms
	const GAP = 12;     // px between the details and the cushions, walls or track
	const WIDE = 480;   // px: details this wide or wider sit in a row (landscape)
	// How far the markings blur in the banner, in px (UV, 3 Dec: "add a blur to
	// markings when banner is opened rather"; in place of fading them to 10%)
	const BLUR = 2;
	const FADED = 0.5;   // and how far they fade with it (UV, 3 Dec: "and 50% opacity on markings")
	// UV's test (3 Dec): hard shadows, cast by what stands up in each icon (a
	// table's cushions and balls, a court's glass, cage, players and ball, the
	// racing dots) away from the page's light (sport-icons.js, "Shadows").
	// false takes them off.
	const SHADOWS = true;

	// A placeholder picture (UV, 3 Dec: "use an icon as placeholder"): one of the
	// site's icons (ring-status.js), drawn still, with no ring round it (UV, 3 Dec).
	// The icon is drawn small in the middle of its box (room for a ring), so the
	// event's picture is cut down to the drawing (CROP, square, the 5-unit stroke
	// included) and fills its box, portrait as well as landscape (UV, 3 Dec: "very
	// small" on portrait)
	const CROP = '25.5 25.5 49 49';
	const ring = (icon, box) => '<svg class="mg-ring" viewBox="' + (box || '0 0 100 100') + '" aria-hidden="true" focusable="false">' +
		TDCRing.ICONS[icon].strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
	const details = () =>
		'<span class="mg-details" aria-hidden="true" hidden>' +
			'<span class="mg-head">' +
				'<span class="mg-id">' + ring('picture', CROP) + '<span class="mg-event">Event name</span></span>' +
				'<span class="mg-series">Series</span>' +
				'<span class="mg-venue">Venue</span>' +
				'<span class="mg-directors">' +
					'<span class="mg-person">' + ring('user') +
						'<span class="mg-person-text"><span class="mg-person-name">Name</span><span class="mg-person-role">Director</span></span></span>' +
				'</span>' +
			'</span>' +
			'<span class="mg-qr"></span>' +
		'</span>';
	// data-no-dots: a tap here waits on nothing, so no dots dimming the icon
	// (tdc-controls.js gives every other button them; UV, 3 Dec: "remove the fade")
	const icons = () => TDCSportIcons.keys.map((key) =>
		'<button type="button" class="mg-sport" aria-pressed="false" aria-label="' + TDCSportIcons.label(key) + '" data-no-dots><span class="mg-frame">' +
		TDCSportIcons.svg(key) + details() + '</span></button>').join('');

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
	const portrait = matchMedia('(orientation: portrait) and (max-width: 36rem)');
	function layIcons(svgs) {
		if (portrait.matches) step.style.setProperty('--si-size', list.clientWidth + 'px');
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
		// Each element at its narrowest, not stretched to fill (the words' column grows into the row)
		const narrowest = (els) => Math.max(...els.map((el) => {
			el.style.flex = 'none';
			el.style.width = 'min-content';
			const w = el.offsetWidth;
			el.style.width = el.style.flex = '';
			return w;
		}));
		for (let i = 0; i < 3; i++) {
			det.style.setProperty('--mg-pic', (wide ? last.offsetTop + last.offsetHeight - top.offsetTop : line) + 'px');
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
				const least = narrowest([series, q$('.mg-venue'), last]), colH = last.offsetTop + last.offsetHeight - series.offsetTop;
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
	function bannerBox(svg, det) {
		const m = TDCSportIcons.measure(svg), width = list.clientWidth, x = reach(m);
		const dw = Math.max(0, width - 2 * (m.inset.along + GAP) + x.xw);
		det.classList.toggle('is-wide', dw >= WIDE);
		det.style.width = dw + 'px';
		fitDetails(det, dw, m, x);
		const dh = det.offsetHeight;
		return { turn: 90, width, height: Math.max(iconH, dh + 2 * (m.inset.across + GAP) + x.xh), marks: 1, detail: 1, dw, dh };
	}
	// The markings, spots and pocket holes blur as the banner opens (UV, 3 Dec), by
	// t of BLUR (0 sharp, 1 the banner), and fade to FADED with it; the edges, what stands up and the moving
	// dots stay sharp. Each icon has its own blur filter (addBlur), its size in the
	// drawing's units, so BLUR px whatever the icon's scale; its region is the
	// drawing's own space, as a straight line has no height of its own to blur into.
	const blurOf = new WeakMap();
	let blurs = 0;
	function addBlur(svg) {
		const NS = 'http://www.w3.org/2000/svg', id = 'mg-blur-' + (++blurs);
		const defs = document.createElementNS(NS, 'defs'), filter = document.createElementNS(NS, 'filter'), fe = document.createElementNS(NS, 'feGaussianBlur');
		Object.entries({ id, filterUnits: 'userSpaceOnUse', x: -1000, y: -1000, width: 2000, height: 2000 }).forEach(([k, v]) => filter.setAttribute(k, v));
		fe.setAttribute('stdDeviation', '0');
		filter.appendChild(fe);
		defs.appendChild(filter);
		svg.insertBefore(defs, svg.firstChild);
		blurOf.set(svg, { id, fe });
	}
	function marks(svg, t) {
		const b = blurOf.get(svg), f = svg.closest('.mg-frame');
		if (!b || t <= 0) { f.style.removeProperty('--mg-blur'); f.style.removeProperty('--mg-marks'); return; }
		f.style.setProperty('--mg-marks', String(1 - t * (1 - FADED)));   // on the frame, so the lifted layer has it too (the net's shadow)
		const ppu = svg.getBoundingClientRect().width / (svg.viewBox.baseVal.width || 1);
		b.fe.setAttribute('stdDeviation', String(t * BLUR / (ppu || 1)));
		f.style.setProperty('--mg-blur', 'url(#' + b.id + ')');
	}
	// The details at opacity o, shrunk to fit inside the drawing's box as it is
	// now (width x height), so they grow with it
	function showDetails(svg, det, o, width, height, banner) {
		const m = TDCSportIcons.measure(svg), x = reach(m);
		const s = Math.max(0, Math.min(1, (width - 2 * (m.inset.along + GAP) + x.xw) / (banner.dw || 1), (height - 2 * (m.inset.across + GAP) - x.xh) / (banner.dh || 1)));
		det.style.setProperty('--mg-detail', String(o));
		det.style.setProperty('--mg-detail-scale', String(s));
	}
	// One change, all at once: each frame the drawing grows (or shrinks) from a
	// toward b, its box goes from a toward b but never smaller than the drawing
	// needs just then, its lines and the details fade, and the button is moved so
	// its centre runs straight from cA to cB. The stretch is moved too rather than
	// left to fill the box, which kept the drawing short until the last moment,
	// then jumped (UV, 3 Dec). (It can turn as well; both lie down now.)
	function morph(btn, a, b, cA, cB, banner) {
		const { svg, det } = parts(btn);
		return tween(TIME, (t) => {
			const turn = lerp(a.turn, b.turn, t), stretch = lerp(a.stretch, b.stretch, t), across = lerp(a.across, b.across, t);
			const need = TDCSportIcons.measure(svg, turn, stretch, across);
			const width = Math.max(lerp(a.width, b.width, t), need.wide), height = Math.max(lerp(a.height, b.height, t), need.tall);
			TDCSportIcons.shape(svg, { turn, stretch, across, width, height });
			marks(svg, lerp(a.marks, b.marks, t));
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
	async function toBanner(btn) {
		const { svg, det } = parts(btn), rest = others(btn), icon = iconOf.get(svg);
		const cA = centre(btn.getBoundingClientRect());
		const gone = fadeOut(rest);
		det.hidden = false;
		// Where it ends: laid out as the banner for a moment and measured
		const banner = bannerBox(svg, det);
		Object.assign(banner, TDCSportIcons.shape(svg, banner));
		if (!lessMotion()) {
			const cB = centre(btn.getBoundingClientRect());
			TDCSportIcons.shape(svg, icon);
			showDetails(svg, det, 0, icon.width, icon.height, banner);
			await morph(btn, icon, banner, cA, cB, banner);
		}
		TDCSportIcons.shape(svg, banner);
		marks(svg, 1);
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
		marks(svg, 0);
		det.hidden = true;
		fadeIn(rest);
	}

	TDCLoader.hold((async () => {
		try {
			list.innerHTML = icons();
			// The event's QR in each banner: the site's own (TDCCredits.qrSvg, as on the
			// follow pages), to the site's home as a placeholder link
			await TDCCredits.loadQr();
			list.querySelectorAll('.mg-qr').forEach((box) => box.replaceChildren(TDCCredits.qrSvg(location.origin + '/')));
			const svgs = [...list.querySelectorAll('.sport-icon')];
			svgs.forEach((svg) => {
				// What stands up and the moving dots over the banner's details, the
				// ground and shadows under them (UV, 3 Dec: the QR "under the dots")
				TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
				addBlur(svg);
				TDCSportIcons.play(svg, statusEl, { shadows: SHADOWS });
			});
			layIcons(svgs);
			// The page's width or way round changed while a banner was open: the icons
			// are laid again once it has gone back
			let stale = false;
			list.addEventListener('click', (ev) => {
				const btn = ev.target.closest('.mg-sport');
				if (!btn || busy) return;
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
		} catch (e) {
			TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
		}
	})(), AREA);
})();
