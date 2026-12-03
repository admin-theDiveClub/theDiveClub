// The Manage page's sandbox (/sandbox/manage/, UV 3 Dec): a look only, wired to
// nothing. The Sport step: each sport's icon from sport-icons.js with its name,
// moving (TDCSportIcons.play; still under less motion), lying on its side (UV,
// 3 Dec: "start with horizontal layout on icons instead and then stretch to
// fill"), every icon the same size (UV, 3 Dec: the court and the track are
// widened a little to the tables' height). Tapping one shows what choosing it
// will be like (UV, 3 Dec): the others go (at once, no fade: UV) and it
// stretches into a banner the width of the page and moves to the top, all at
// once (UV), its inner lines fading to a quarter as the banner's details fade in (UV,
// 3 Dec; its spots with them, but its moving dots play on: UV, "the animation
// should not disappear"); tapped again it goes back
// the same way. Under less motion it changes at once.
//
// The banner's details are the same for every sport (UV, 3 Dec): the event's
// picture, its name, the series, the venue and the directors, each a
// placeholder for now (an icon for a picture). They sit inside the cushions,
// the court's walls or the track, and the banner is as tall as they need: on a
// narrow banner (portrait, a phone held upright) they stack, centred; on a wide
// one (landscape) the name, series and venue sit on the left and the directors
// on the right. The page's own styles, the icons' size (their length) included,
// are at the end of sandbox.css.
(() => {
	'use strict';
	const AREA = 'Manage';
	const statusEl = document.getElementById('mg-status');
	const list = document.getElementById('mg-sports');
	const TIME = 800;   // the stretch and the move together, in ms
	const GAP = 12;     // px between the details and the cushions, walls or track
	const WIDE = 480;   // px: details this wide or wider sit in a row (landscape)
	const FADED = 0.25; // how far the markings fade in the banner (UV, 3 Dec: "fade to 25%", not out)
	// UV's test (3 Dec): hard shadows, cast by what stands up in each icon (a
	// table's cushions and balls, a court's glass, cage, players and ball, the
	// racing dots) away from the page's light (sport-icons.js, "Shadows").
	// false takes them off.
	const SHADOWS = true;

	// A placeholder picture (UV, 3 Dec: "use an icon as placeholder"): one of the
	// site's icons (ring-status.js), drawn still, with no ring round it (UV, 3 Dec)
	const ring = (icon) => '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
		TDCRing.ICONS[icon].strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
	const details = () =>
		'<span class="mg-details" aria-hidden="true" hidden>' +
			'<span class="mg-head">' +
				'<span class="mg-id">' + ring('picture') + '<span class="mg-event">Event name</span></span>' +
				'<span class="mg-series">Series</span>' +
				'<span class="mg-venue">Venue</span>' +
			'</span>' +
			'<span class="mg-directors">' +
				'<span class="mg-person">' + ring('user') +
					'<span class="mg-person-text"><span class="mg-person-name">Name</span><span class="mg-person-role">Director</span></span></span>' +
			'</span>' +
		'</span>';
	// data-no-dots: a tap here waits on nothing, so no dots dimming the icon
	// (tdc-controls.js gives every other button them; UV, 3 Dec: "remove the fade")
	const icons = () => TDCSportIcons.keys.map((key) =>
		'<button type="button" class="mg-sport" aria-pressed="false" data-no-dots><span class="mg-frame">' +
		TDCSportIcons.svg(key) + details() + '</span>' +
		'<span class="mg-sport-name">' + TDCSportIcons.label(key) + '</span></button>').join('');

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
	function layIcon(svg) {
		const box = { turn: 90, width: TDCSportIcons.measure(svg).px, height: iconH, marks: 1, detail: 0 };
		iconOf.set(svg, Object.assign(box, TDCSportIcons.shape(svg, box)));
	}
	// The banner's box: the width of the list, and as tall as the details need
	// inside the drawing (never less than an icon); the lines faded, the details shown.
	// dw, dh: the details' own size, laid out for that width
	function bannerBox(svg, det) {
		const m = TDCSportIcons.measure(svg), width = list.clientWidth;
		const dw = Math.max(0, width - 2 * (m.inset.along + GAP));
		det.classList.toggle('is-wide', dw >= WIDE);
		det.style.width = dw + 'px';
		const dh = det.offsetHeight;
		return { turn: 90, width, height: Math.max(iconH, dh + 2 * (m.inset.across + GAP)), marks: FADED, detail: 1, dw, dh };
	}
	// The markings and spots fade (UV, 3 Dec); the moving dots play on
	const marks = (svg, o) => { if (o === 1) svg.style.removeProperty('--mg-marks'); else svg.style.setProperty('--mg-marks', String(o)); };
	// The details at opacity o, shrunk to fit inside the drawing's box as it is
	// now (width x height), so they grow with it
	function showDetails(svg, det, o, width, height, banner) {
		const m = TDCSportIcons.measure(svg);
		const s = Math.max(0, Math.min(1, (width - 2 * (m.inset.along + GAP)) / (banner.dw || 1), (height - 2 * (m.inset.across + GAP)) / (banner.dh || 1)));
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

	async function toBanner(btn) {
		const { svg, det } = parts(btn), rest = others(btn), icon = iconOf.get(svg);
		const cA = centre(btn.getBoundingClientRect());
		rest.forEach((el) => { el.hidden = true; });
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
		marks(svg, FADED);
		showDetails(svg, det, 1, banner.width, banner.height, banner);
		btn.classList.add('is-banner');
		btn.setAttribute('aria-pressed', 'true');
		open = btn;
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
		marks(svg, 1);
		det.hidden = true;
		rest.forEach((el) => { el.hidden = false; });
	}

	TDCLoader.hold((async () => {
		try {
			list.innerHTML = icons();
			const svgs = [...list.querySelectorAll('.sport-icon')];
			// Measured upright first (the stylesheet's square), then all laid down at
			// the tallest one's height
			iconH = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
			svgs.forEach((svg) => {
				TDCSportIcons.play(svg, statusEl, { shadows: SHADOWS });
				layIcon(svg);
			});
			list.addEventListener('click', (ev) => {
				const btn = ev.target.closest('.mg-sport');
				if (!btn || busy) return;
				busy = true;
				(open ? toIcon(open) : toBanner(btn))
					.catch((e) => TDC.error(AREA, 'the icon could not change.', e, statusEl))
					.finally(() => { busy = false; });
			});
			// The banner follows the page's width (turning a phone: portrait to
			// landscape). Laid out a frame later, out of the observer's own call, as
			// the banner's new height changes the list's
			let seenW = list.clientWidth;
			new ResizeObserver(() => {
				if (list.clientWidth === seenW) return;
				seenW = list.clientWidth;
				requestAnimationFrame(() => {
					if (!open || busy) return;
					const { svg, det } = parts(open), banner = bannerBox(svg, det);
					TDCSportIcons.shape(svg, banner);
					showDetails(svg, det, 1, banner.width, banner.height, banner);
				});
			}).observe(list);
		} catch (e) {
			TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
		}
	})(), AREA);
})();
