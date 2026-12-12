// The home page (UV, 12 Dec): the moving sport icons of /sandbox/manage/, as they
// are when that page opens, with no banner on a tap. The drawing, the movement and
// the shadows are sport-icons.js's, played with the sandbox's own options; what is
// here is the row: every icon lying on its side, all as tall as the tallest, 200px
// long (parts.css, .mg-step), or as long as the page is wide on a phone held upright.
(() => {
	'use strict';
	const AREA = 'Home';
	const statusEl = document.getElementById('home-status');
	const step = document.getElementById('home-step');
	const list = document.getElementById('home-sports');
	const portrait = matchMedia('(orientation: portrait) and (max-width: 36rem)');

	// Each stood upright at its size to be measured, then all laid down at the
	// tallest one's height
	function lay(svgs) {
		if (portrait.matches) step.style.setProperty('--si-size', list.clientWidth + 'px');
		else step.style.removeProperty('--si-size');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		const height = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
		svgs.forEach((svg) => TDCSportIcons.shape(svg, { turn: 90, width: TDCSportIcons.measure(svg).px, height }));
	}

	try {
		list.innerHTML = TDCSportIcons.keys.map((key) => '<span class="mg-frame">' + TDCSportIcons.svg(key) + '</span>').join('');
		const svgs = [...list.querySelectorAll('.sport-icon')];
		svgs.forEach((svg) => {
			TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
			TDCSportIcons.play(svg, statusEl, { shadows: true, dots: true });
		});
		lay(svgs);
		// Laid again when the page's width changes (a phone turned), a frame later,
		// out of the observer's own call
		let seen = list.clientWidth;
		const relay = () => requestAnimationFrame(() => {
			try { lay(svgs); } catch (e) { TDC.error(AREA, 'the sport icons could not be laid out.', e, statusEl); }
		});
		new ResizeObserver(() => {
			if (list.clientWidth === seen) return;
			seen = list.clientWidth;
			relay();
		}).observe(list);
		portrait.addEventListener('change', relay);
	} catch (e) {
		TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
	}
})();
