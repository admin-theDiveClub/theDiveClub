// The loop (/sandbox/loop/; UV, 9 Dec): every animation the site picks
// among (TDCDots.scenes not marked off), each in its own outlined card, its
// number and name under it (UV, 9 Dec: "so I can reference them"), and
// nothing to press. The number is its place among every animation in
// dots-scenes.js, so it stays put when another is taken out of the loop.
// Each is played by the real engine
// inside its card's square, as the dots play inside a button (TDCDots.serve
// with move: its id, on a call that never comes back), while the card is on
// the screen, and let go when it scrolls away, so the page costs only what
// is seen.
//
// Needs: tdc.js, dots-scenes.js, dots.js (layout.html).

(() => {
	const AREA = 'Loop';
	const statusEl = document.getElementById('al-status');
	const grid = document.getElementById('al-grid');
	if (typeof TDCDots === 'undefined' || !TDCDots.scenes.length) { TDC.error(AREA, 'dots.js or dots-scenes.js is not loaded, so there is nothing to show.', null, statusEl); return; }

	const loop = TDCDots.scenes.filter((s) => !s.off);
	if (!loop.length) { TDC.error(AREA, 'every animation is marked off in dots-scenes.js, so the loop is empty.', null, statusEl); return; }

	// Each square served with a call that never comes back, until it is let go.
	function play(stage, id) {
		stop(stage);
		let done;
		stage.tdcDone = () => done();
		TDCDots.serve(stage, new Promise((r) => { done = r; }), { move: id, beside: false, timeout: 2e9, status: statusEl });
	}
	function stop(stage) {
		if (stage.tdcDone) { const d = stage.tdcDone; stage.tdcDone = null; d(); }
	}

	const seen = new IntersectionObserver((entries) => {
		for (const e of entries) {
			const { stage, id } = e.target.tdcLoop;
			if (e.isIntersecting) play(stage, id); else stop(stage);
		}
	}, { rootMargin: '80px' });

	for (const s of loop) {
		const card = document.createElement('article');
		card.className = 'al-card';
		const stage = document.createElement('div');
		stage.className = 'al-stage';
		const name = document.createElement('p');
		name.className = 'al-name';
		const num = document.createElement('span');
		num.className = 'al-num';
		num.textContent = String(TDCDots.scenes.indexOf(s) + 1);
		name.append(num, ' ' + s.name);
		card.append(stage, name);
		card.tdcLoop = { stage, id: s.id };
		grid.append(card);
		seen.observe(card);
	}
})();
