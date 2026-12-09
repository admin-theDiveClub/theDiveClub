// The pool table on a page (UV, 8 Dec: "There are pages on the site that still
// use the old hero animation for the pool tables. They should all be styled
// like the new version", then "Remove one of them (hero or banner). We can just
// use one for all pages"). One table for every page: the sport icon's
// (scripts/sport-icons.js, cue_sports, played by scripts/pool-sim.js), the one
// the tournament page's banner is drawn with: a thin line for the cushions and
// pockets, the holes and markings in grey, the balls at their real size, their
// trails faded whole, hard shadows from the page's light (not the cushions'
// line's, UV 9 Dec; sport-icons.js). This script only puts
// that table where a page asks for one and tells the page where its cloth is;
// it draws nothing of the table itself.
//
// It took the place of two scripts that each drew the 13 Nov hero's table their
// own way, both deleted: hero.js on a stage (the home page, the finished match,
// the TV page, the wallpaper) and banner-table.js round a banner (UV, 9 Dec:
// "All should be using one source").
//
// A stage: <div id="hero-stage">, as hero.js had it, so the pages' own scripts
// did not change. The table fills the stage, its long side along the stage's.
//   data-margin         balls between the pockets and the stage's edge (1.6)
//   data-markings="off" no baulk line, dots or cross (the holes stay)
//   data-markings-into  the id of a <canvas> the markings are drawn on instead,
//                       the cloth's size, for a page that scrolls them with its
//                       content (the home page)
//   data-balls          the id of an element the stage's size and place: what
//                       stands up (the cushions' line, the balls, their trails)
//                       is drawn there, so the page's content sits between the
//                       cloth and the balls
//   data-awake          the table keeps playing on a screen nobody touches (a TV)
// A page that sets its own colours round the table (the wallpaper: the site's
// colour tokens on an element holding the stage) sends 'tdc-hero-colours' to the
// stage afterwards, and the balls read them again.
// Each time the table is laid out the stage says where the cloth is: the
// 'tdc-hero-bed' event and stage.heroBed, CSS px from the stage's top left:
// { left, top, right, bottom } the cushions' noses, pocket (a corner pocket's
// mouth), cross (the black's cross, { left, top, right, bottom }) and land
// (true: the table lies on its side).
// An error shows in #hero-status.
//
// A banner: every element marked data-banner-table. A wrapper (.banner-wrap)
// goes round it, as banner-table.js put one, because a page's own script fills
// the banner and would wipe anything drawn inside it: the cloth under the
// banner, the cushions and balls over its words. The table is the banner's
// size, lying when the banner is wider than tall, with no markings on its cloth
// (the pockets' holes stay). The banner's content keeps
// clear of the cushions through --banner-in-x and --banner-in-z (px in from the
// banner's edge to the cushions, sides and top or bottom; pool-table.css), the
// pockets' outer edges on the banner's own, and a banner at the top of its card
// as far from the card's top as from its sides (UV, 24 Nov).
// Under less motion the table is the still drawing, as every sport icon is.
//
// Needs: tdc.js (TDC.error), pool-sim.js, sport-icons.js; styles in
// sport-icons.css and pool-table.css.
const TDCPoolTable = (() => {
	'use strict';
	const AREA = 'Pool table';
	const KEY = 'cue_sports';
	// The table's own measures, in balls (pool-sim.js, from the 13 Nov hero): a
	// corner pocket's mouth and a middle one's, and UV's markings
	const CM = 1.8, MM = 1.9;
	const CROSS_LONG = 1.15, CROSS_SHORT = 0.68, BAULK_DOTS = [-2.5, 0, 2.5], BAULK_GAP = 0.45;
	const HX = 9, HZ = 18;   // the icon's bed, half its width and half its length
	// A stage's balls, as hero.js sized them (UV, 16 Nov): a corner pocket's mouth
	// POCKET_SHARE of the stage's short side, and no pocket wider than POCKET_MAX px
	const POCKET_SHARE = 0.08, POCKET_MAX = 32, MARGIN = 1.6;
	// A banner's balls: the icon as long as the banner, at most the tournament
	// banner's on a desktop (parts/banner.js, DESK_ICON); EDGE, px kept between the
	// pockets and the banner's edge for the line's own width
	const ICON_MAX_REM = 22, EDGE = 2;

	// The icon's box in balls: its short side and its long side lying in a tight
	// box, and the padding round the drawing that is part of both
	let dims = null;
	function units() {
		if (dims) return dims;
		const vb = /viewBox="([^"]+)"/.exec(TDCSportIcons.svg(KEY, { tight: true }))[1].split(' ').map(Number);
		if (!(vb[2] > 0) || !(vb[3] > 0)) throw new Error('the pool table icon has no size.');
		return (dims = { thin: vb[2], long: vb[3], pad: vb[3] / 27 });   // the padding is 0.04 of the drawing's length (sport-icons.js, size)
	}

	// One table: its ground (the holes, the markings, the shadows) drawn as the
	// first thing in `under`, what stands up and the balls as the last in `over`
	function table(under, over, statusEl, awake) {
		const u = units();
		under.insertAdjacentHTML('afterbegin', TDCSportIcons.svg(KEY));
		const svg = under.firstElementChild;
		svg.classList.add('pt-table');
		const top = TDCSportIcons.lift(svg, over);
		top.classList.add('pt-table');
		const playing = TDCSportIcons.play(svg, statusEl, { shadows: true, awake: !!awake });
		const layers = [svg, top];
		let px = 0;
		return {
			svg, top, layers,
			// The table in a box (x, y, w, h: px in its parent), a ball `ball` px
			// across, turned (0 upright, 90 lying). Returns how far in from the
			// box's edge the cushions are, sides and top or bottom; null while
			// there is nothing to lay out into (hidden)
			lay(x, y, w, h, ball, turn) {
				const want = ball * u.long;
				if (Math.abs(want - px) > 0.01) {
					TDCSportIcons.shape(svg, null);   // back to the icon, so it takes its new size
					layers.forEach((el) => el.style.setProperty('--si-size', want + 'px'));
					px = want;
				}
				if (!(TDCSportIcons.measure(svg).px > 0)) { px = 0; return null; }
				layers.forEach((el) => { el.style.left = x + 'px'; el.style.top = y + 'px'; });
				const got = TDCSportIcons.shape(svg, { turn, width: w, height: h });
				if (got.unsized) { px = 0; return null; }
				const m = TDCSportIcons.measure(svg, turn, got.stretch, got.across);
				return turn ? { inX: m.inset.along, inY: m.inset.across } : { inX: m.inset.across, inY: m.inset.along };
			},
			stop() {
				playing.stop();
				const balls = top.nextElementSibling;
				if (balls && balls.classList.contains('si-balls')) balls.remove();
				top.remove();
				svg.remove();
			},
		};
	}

	/* ---------- A stage ---------- */
	function stage(el) {
		const statusEl = document.getElementById('hero-status');
		try {
			const u = units(), root = document.documentElement;
			const byId = (id, what) => {
				if (!id) return null;
				const found = document.getElementById(id);
				if (!found) throw new Error('the stage names #' + id + ' for ' + what + ', and there is none.');
				return found;
			};
			const ballsBox = byId(el.dataset.balls, 'the balls'), marks = byId(el.dataset.markingsInto, 'the markings');
			const margin = Number.isFinite(parseFloat(el.dataset.margin)) ? parseFloat(el.dataset.margin) : MARGIN;
			const t = table(el, ballsBox || el, statusEl, el.dataset.awake != null);
			if (el.dataset.markings === 'off' || marks) t.layers.forEach((l) => l.classList.add('pt-no-marks'));

			// The markings on the page's own canvas, the cloth's size: UV's baulk
			// line broken round its three dots and the cross for the black, as
			// the icon draws them (1.5px lines, 3px dots, the site's grey)
			function drawMarks(bed, ball) {
				const bw = bed.right - bed.left, bh = bed.bottom - bed.top, dpr = Math.min(window.devicePixelRatio || 1, 3);
				marks.width = Math.round(bw * dpr); marks.height = Math.round(bh * dpr);
				marks.style.width = bw + 'px'; marks.style.height = bh + 'px';
				marks.style.color = 'var(--text-muted)';
				const c = marks.getContext('2d'), hx = (bed.land ? bh : bw) / ball / 2, hz = (bed.land ? bw : bh) / ball / 2;
				// Across (u) and along (v) the table, in balls from its middle, to the canvas
				const at = (a, b) => (bed.land ? [bw / 2 - b * ball, bh / 2 + a * ball] : [bw / 2 + a * ball, bh / 2 + b * ball]);
				const bz = HZ * 3 / 5 * hz / HZ, dots = BAULK_DOTS.map((x) => x * hx / HX);
				c.setTransform(dpr, 0, 0, dpr, 0, 0);
				c.clearRect(0, 0, bw, bh);
				c.strokeStyle = c.fillStyle = getComputedStyle(marks).color;
				c.lineWidth = 1.5; c.lineCap = 'round';
				const line = (a, b) => { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); };
				c.beginPath();
				let from = -hx;
				dots.forEach((x) => { line(at(from, bz), at(x - BAULK_GAP, bz)); from = x + BAULK_GAP; });
				line(at(from, bz), at(hx, bz));
				line(at(0, -bz - CROSS_LONG), at(0, -bz + CROSS_LONG));
				line(at(-CROSS_SHORT, -bz), at(CROSS_SHORT, -bz));
				c.stroke();
				dots.forEach((x) => { const p = at(x, bz); c.beginPath(); c.arc(p[0], p[1], 1.5, 0, Math.PI * 2); c.fill(); });
			}

			function fit() {
				const w = el.clientWidth, h = el.clientHeight;
				if (!w || !h) return;
				const land = w > h, short = Math.min(w, h), long = Math.max(w, h);
				// The ball from the stage's short side (hero.js); and never so large
				// that the icon's own table, 9 by 18 balls, is longer than the stage
				const ball = Math.min(short * POCKET_SHARE / CM, POCKET_MAX / MM, long / (u.long - 2 * (u.pad - margin)), short / (u.thin - 2 * (u.pad - margin)));
				// The icon's box has padding round the drawing; the stage has a
				// margin of its own, so the box reaches past the stage by the rest
				const d = (u.pad - margin) * ball;
				const got = t.lay(-d, -d, w + 2 * d, h + 2 * d, ball, land ? 90 : 0);
				if (!got) return;
				const bed = { left: got.inX - d, top: got.inY - d, right: w + d - got.inX, bottom: h + d - got.inY, pocket: CM * ball, land };
				// The black's cross, a fifth of the cloth's length from the top
				// cushion (lying: from the right one, the baulk end at the left)
				const bw = bed.right - bed.left, bh = bed.bottom - bed.top;
				const cx = land ? bed.right - bw / 5 : bed.left + bw / 2, cy = land ? bed.top + bh / 2 : bed.top + bh / 5;
				const rx = (land ? CROSS_LONG : CROSS_SHORT) * ball, ry = (land ? CROSS_SHORT : CROSS_LONG) * ball;
				bed.cross = { left: cx - rx, top: cy - ry, right: cx + rx, bottom: cy + ry };
				el.heroBed = bed;
				el.dispatchEvent(new CustomEvent('tdc-hero-bed', { detail: bed }));
				if (marks) drawMarks(bed, ball);
			}
			const again = () => { try { fit(); } catch (e) { TDC.error(AREA, 'the table could not be laid out.', e, statusEl); } };
			new ResizeObserver(again).observe(el);
			new MutationObserver(again).observe(root, { attributes: true, attributeFilter: ['data-theme'] });   // the markings' grey
			el.addEventListener('tdc-hero-colours', () => { TDCSportIcons.recolour(); again(); });
			again();
		} catch (e) { TDC.error(AREA, 'the table could not be drawn.', e, statusEl); }
	}

	/* ---------- A banner ---------- */
	function banner(el) {
		const wrap = document.createElement('div');
		wrap.className = 'banner-wrap';
		el.parentNode.insertBefore(wrap, el);
		wrap.appendChild(el);
		const statusEl = document.createElement('div');
		statusEl.setAttribute('role', 'status');
		wrap.appendChild(statusEl);
		try {
			const u = units(), root = document.documentElement;
			const t = table(wrap, wrap, statusEl, false);
			// No markings on a banner, as banner-table.js had none: its words are
			// laid out by the page, not round the baulk line (the tournament page's
			// banner places them by it, parts/banner.js)
			t.layers.forEach((l) => l.classList.add('pt-no-marks'));
			let turn = null, seenW = 0, seenH = 0, pull = 0;
			// The gap above equals the gap at the sides (UV, 24 Nov; docs/ui.md, "A
			// table banner's margins"; from banner-table.js): a banner at the very
			// top of its card is moved by the card's side padding less its top
			// padding: up on a phone, and down where the card's top is the closer
			// (the poster's on a wide screen, 16px to 24px; banner-table.js only
			// ever pulled up). One lower down a page is left where it is
			function gapAbove() {
				const card = el.closest('.tdc-card');
				if (!card) return;
				const cs = getComputedStyle(card), padT = parseFloat(cs.paddingTop) || 0, padS = parseFloat(cs.paddingLeft) || 0;
				const gap = wrap.getBoundingClientRect().top - card.getBoundingClientRect().top - card.clientTop - pull;
				const want = Math.abs(gap - padT) < 1 ? padS - padT : 0;
				if (want !== pull) { pull = want; wrap.style.marginTop = pull ? pull + 'px' : ''; }
			}
			function fit() {
				const w = el.offsetWidth, h = el.offsetHeight;
				if (!w || !h) return;
				gapAbove();
				if (Math.abs(w - seenW) < 0.5 && Math.abs(h - seenH) < 0.5) return;
				seenW = w; seenH = h;
				// Lying when wider than tall; a banner near square keeps the way it
				// has, so the padding the table sets cannot turn it back and forth
				// (24 Nov: Basil's venue page flipped three times a second)
				if (turn === null) turn = w >= h ? 90 : 0;
				else if (turn === 90 && h > w * 1.15) turn = 0;
				else if (turn === 0 && w > h * 1.15) turn = 90;
				const long = turn ? w : h, short = turn ? h : w;
				const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
				// The ball: the icon as long as the banner, at most the tournament
				// banner's; smaller where the banner is too low for a table 9 balls wide
				const ball = Math.max(1, Math.min(ICON_MAX_REM * rem / u.long, (long - 2 * EDGE) / (u.long - 2 * u.pad), (short - 2 * EDGE) / (u.thin - 2 * u.pad)));
				// The icon's padding goes outside the banner, so the pockets reach its edge
				const d = u.pad * ball - EDGE;
				const got = t.lay(el.offsetLeft - d, el.offsetTop - d, w + 2 * d, h + 2 * d, ball, turn);
				if (!got) { seenW = seenH = 0; return; }
				el.style.setProperty('--banner-in-x', Math.max(0, got.inX - d).toFixed(1) + 'px');
				el.style.setProperty('--banner-in-z', Math.max(0, got.inY - d).toFixed(1) + 'px');
				// How far the lowest pockets stop short of the banner's foot, which
				// comes off the gap under it (UV, 24 Nov; pool-table.css)
				el.style.setProperty('--banner-out-z', EDGE + 'px');
			}
			const again = () => requestAnimationFrame(() => { try { fit(); } catch (e) { TDC.error(AREA, 'the banner\'s table could not be laid out.', e, statusEl); } });
			const sized = new ResizeObserver(again);
			sized.observe(el);
			sized.observe(wrap);
			// Its card too: the card's padding changes with the screen's width, and
			// the gap above is worked out from it
			const card = el.closest('.tdc-card');
			if (card) sized.observe(card);
			window.addEventListener('resize', again);
			again();
		} catch (e) { TDC.error(AREA, 'the banner\'s table could not be drawn.', e, statusEl); }
	}

	function start() {
		const st = document.getElementById('hero-stage');
		if (st && !st.tdcTable) { st.tdcTable = true; stage(st); }
		document.querySelectorAll('[data-banner-table]').forEach((el) => {
			if (el.tdcTable) return;
			el.tdcTable = true;
			banner(el);
		});
	}
	// At once, as hero.js did: the page's scripts come after the page's own
	// elements, and one that lays its content on the cloth reads stage.heroBed as
	// it starts (home.js). Again once the page is read, for anything after them
	start();
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);

	return { start };
})();
