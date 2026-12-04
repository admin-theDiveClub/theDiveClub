// The outstanding page (/sandbox/outstanding/, UV 4 Dec): every element set on
// the site not yet in the new design, each in its own card, drawn as a player
// sees it today. The sets are static markup (src/_includes/outstanding/*.html),
// copied from the code that draws them on their own pages, with made-up
// content; this script only fills in what the site's shared helpers draw, so a
// picture, a team name or a QR looks exactly as it does on the real page:
//
//   data-os-fill="teamPic"                       TDC.teamPic(null), the empty hexagon
//   data-os-fill="leaguePic" / "tournamentPic"   the empty shield with its trophy
//   data-os-fill="playerTeamPic" data-os-text    TDC.playerTeamPic(null, name), initials
//   data-os-fill="runName" / "runWords" data-os-text   TDC.runName / TDC.runWords
//   data-os-fill="venueMark"                     TDC.venueMark, the green pin
//   data-os-fill="qr" data-os-text="<link>"      the site's QR (TDCCredits.qrSvg)
//   data-os-fill="ring" data-os-text="<icon>"    one of the site's icons (TDCRing.ICONS): in a
//                                                .tdc-ring as its RingStatus draws it, else still
//   data-os-fill="star" [data-os-text="league"]  a made-up league star (TDCStar)
//
// and scales the screens shown in frames (a TV page, the match stage on a
// phone: .os-frame with data-os-w and data-os-h) to the card's width.
// Nothing here reads or writes the database.
(() => {
	'use strict';
	const AREA = 'Outstanding';
	const statusEl = document.getElementById('os-status');

	// One of the site's icons, drawn still with no ring round it, as the create
	// page's placeholder pictures (sandbox-create.js, ring)
	const ring = (icon) => {
		const def = TDCRing.ICONS[icon];
		if (!def) throw new Error('no icon called "' + icon + '"');
		return '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
			def.strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
	};
	// A made-up player's league star: /sandbox/star/'s "The Regular", 400
	// frames, a little above every standard. As the home page draws it (with its
	// stats), or with data-os-text="league" as a league's card and team card draw
	// it: no stats, the league's average behind it, 60% of the season played
	const REGULAR = { fp: 400, fw: 232, b: 200, bw: 136, ob: 200, obw: 96, bf: 22 };
	const LEAGUE_AVG = { fp: 4000, fw: 2000, b: 2000, bw: 1250, ob: 2000, obw: 750, bf: 180 };
	const star = (kind) => kind === 'league'
		? TDCStar.draw('Star for a made-up player in a league', [{ counts: REGULAR, avg: LEAGUE_AVG, certain: 0.6 }],
			TDCStar.defaults(), TDCStar.LEAGUE_SPOKES).svg
		: TDCStar.draw('Star for a made-up player', [{ counts: REGULAR, adjusted: true }],
			TDCStar.defaults(), TDCStar.LEAGUE_SPOKES, { stats: true }).svg;

	const FILL = {
		teamPic: (el) => el.append(TDC.teamPic(null)),
		leaguePic: (el) => el.append(TDC.leaguePic(null)),
		tournamentPic: (el) => el.append(TDC.tournamentPic(null)),
		playerTeamPic: (el, text) => el.append(TDC.playerTeamPic(null, text)),
		runName: (el, text) => TDC.runName(el, text),
		runWords: (el, text) => TDC.runWords(el, text),
		venueMark: (el) => el.append(TDC.venueMark({})),
		// In a ring control's face (.tdc-ring: the fixtures' icon buttons, the
		// scorecard's switches) as the site draws it, so the icon's own colours
		// (a red cross, a glowing play) come with it; anywhere else drawn still
		ring: (el, text) => {
			if (!el.classList.contains('tdc-ring')) { el.insertAdjacentHTML('beforeend', ring(text)); return; }
			el.innerHTML = TDCRing.svg();
			new TDCRing.RingStatus(el, { icons: [text], initial: text });
		},
		star: (el, text) => el.append(star(text)),
		qr: (el, text) => TDCCredits.loadQr().then(() => el.append(TDCCredits.qrSvg(text || location.origin + '/')))
	};

	function fill() {
		document.querySelectorAll('[data-os-fill]').forEach((el) => {
			const kind = el.dataset.osFill;
			const fn = FILL[kind];
			const set = el.closest('.os-set');
			const where = set ? set.id.replace(/^os-/, '') : 'a set';
			if (!fn) { TDC.error(AREA, where + ' asks for "' + kind + '", which this page cannot draw.', null, statusEl); return; }
			try {
				Promise.resolve(fn(el, el.dataset.osText)).catch((e) =>
					TDC.error(AREA, where + '\'s ' + kind + ' could not be drawn.', e, statusEl));
			} catch (e) {
				TDC.error(AREA, where + '\'s ' + kind + ' could not be drawn.', e, statusEl);
			}
		});
	}

	// A screen in a frame, drawn at its own size and scaled down to the card
	// (never up): the frame's box takes the scaled size, so the card fits it
	function fitFrames() {
		document.querySelectorAll('.os-frame').forEach((box) => {
			const w = Number(box.dataset.osW), h = Number(box.dataset.osH);
			if (!w || !h) { TDC.error(AREA, 'a frame has no size (data-os-w, data-os-h).', box, statusEl); return; }
			// the room inside the view's padding, less the frame's own line
			const parent = box.parentElement, cs = getComputedStyle(parent);
			const room = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
				- (box.offsetWidth - box.clientWidth);
			const scale = Math.min(1, room / w);
			box.style.setProperty('--os-w', w + 'px');
			box.style.setProperty('--os-h', h + 'px');
			box.style.setProperty('--os-scale', String(scale));
			box.style.width = Math.floor(w * scale) + 'px';
			box.style.height = Math.floor(h * scale) + 'px';
		});
	}

	document.addEventListener('DOMContentLoaded', () => {
		fill();
		fitFrames();
		const page = document.querySelector('.os-page');
		if (page && 'ResizeObserver' in window) new ResizeObserver(fitFrames).observe(page);
		else window.addEventListener('resize', fitFrames);
	});
})();
