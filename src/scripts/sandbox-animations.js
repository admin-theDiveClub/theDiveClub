// The animation picker (/sandbox/animations/; UV 31 Oct, rebuilt 5 Dec on
// the real dots): every animation in scripts/dots-scenes.js, each played by
// the real engine (TDCDots.serve with move: its id, on a call that never
// comes back) on its own ring while its card is on the screen, and let go
// when it scrolls away, so a page of fifty costs only what is seen.
//
// "In the selection" starts as the site has it (every animation not marked
// off in dots-scenes.js). Changes are kept in this browser (localStorage)
// and copied out as a list for Claude to set in dots-scenes.js; nothing here
// changes the site. The loop plays the selection one after another.
//
// Needs: tdc.js, dots-scenes.js, dots.js (layout.html).

(() => {
	const AREA = 'Animations';
	const STORE = 'tdc.dots.selection';
	const $ = (id) => document.getElementById(id);
	const statusEl = $('ap-status');
	if (typeof TDCDots === 'undefined' || !TDCDots.scenes.length) { TDC.error(AREA, 'dots.js or dots-scenes.js is not loaded, so there is nothing to show.', null, statusEl); return; }

	const SCENES = TDCDots.scenes, CATS = TDCDots.cats;
	const siteOn = new Set(SCENES.filter((s) => !s.off).map((s) => s.id));

	// ─── The selection ───
	let picked;
	try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); picked = Array.isArray(v) ? new Set(v.filter((id) => SCENES.some((s) => s.id === id))) : new Set(siteOn); }
	catch { picked = new Set(siteOn); }
	const save = () => { try { localStorage.setItem(STORE, JSON.stringify([...picked])); } catch { /* a private window: kept until the page closes */ } };

	// ─── Playing ───
	// Each ring served with a call that never comes back, until it is let go.
	let paused = false;
	function play(ring, id) {
		stop(ring);
		if (paused) return;
		let done;
		ring.tdcDone = () => done();
		TDCDots.serve(ring, new Promise((r) => { done = r; }), { line: true, move: id, timeout: 2e9, status: statusEl });
	}
	function stop(ring) {
		if (ring.tdcDone) { const d = ring.tdcDone; ring.tdcDone = null; d(); }
	}

	// ─── The cards ───
	const lib = $('ap-library'), cards = [];
	const seen = new IntersectionObserver((entries) => {
		for (const e of entries) {
			const c = e.target.tdcCard;
			c.visible = e.isIntersecting;
			if (c.visible) play(c.ring, c.s.id); else stop(c.ring);
		}
	}, { rootMargin: '80px' });
	for (const [cat, name, note] of CATS) {
		const list = SCENES.filter((s) => s.cat === cat);
		if (!list.length) continue;
		const sec = document.createElement('section');
		sec.className = 'sb-section ap-cat';
		sec.dataset.cat = cat;
		sec.innerHTML = `<h2>${name}</h2><p class="muted">${note}</p><div class="ap-grid"></div>`;
		const grid = sec.querySelector('.ap-grid');
		for (const s of list) {
			const card = document.createElement('article');
			card.className = 'ap-card';
			card.innerHTML = `<div class="ap-stage"><div class="ap-ring"></div></div>`
				+ `<h3>${s.name}</h3><p class="muted">${s.note}</p>`
				+ `<p class="muted ap-meta">${s.show}s a round${s.weight > 1 ? ` · picked ${s.weight}× as often` : ''}${siteOn.has(s.id) ? '' : ' · off on the site'}</p>`
				+ `<label class="ap-active"><input type="checkbox" data-control="none"> In the selection</label>`;
			const c = { s, card, ring: card.querySelector('.ap-ring'), box: card.querySelector('input'), visible: false };
			c.box.checked = picked.has(s.id);
			c.box.addEventListener('change', () => {
				if (c.box.checked) picked.add(s.id); else picked.delete(s.id);
				save();
				filter();
				loopList();
			});
			card.tdcCard = c;
			cards.push(c);
			grid.append(card);
			seen.observe(card);
		}
		lib.append(sec);
	}

	// ─── Find ───
	const chips = $('ap-filters'), activeOnly = $('ap-active-only'), search = $('ap-search'), countEl = $('ap-count');
	let cat = '';
	const chipFor = (value, label) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'ap-chip';
		b.textContent = label;
		b.setAttribute('aria-pressed', String(value === cat));
		b.addEventListener('click', () => { cat = value; for (const x of chips.children) x.setAttribute('aria-pressed', String(x === b)); filter(); });
		chips.append(b);
	};
	chipFor('', 'All');
	for (const [value, label] of CATS) chipFor(value, label);
	function filter() {
		const q = search.value.trim().toLowerCase();
		let shown = 0;
		for (const c of cards) {
			const ok = (!cat || c.s.cat === cat) && (!activeOnly.checked || picked.has(c.s.id)) && (!q || c.s.name.toLowerCase().includes(q));
			c.card.hidden = !ok;
			if (ok) shown++;
		}
		for (const sec of lib.querySelectorAll('.ap-cat')) sec.hidden = ![...sec.querySelectorAll('.ap-card')].some((x) => !x.hidden);
		const off = [...siteOn].filter((id) => !picked.has(id)).length, on = [...picked].filter((id) => !siteOn.has(id)).length;
		countEl.textContent = `${shown} shown · ${picked.size} of ${SCENES.length} in the selection` + (off || on ? ` · ${off} taken out and ${on} put in since the site's` : ' · as the site has it');
	}
	activeOnly.addEventListener('change', filter);
	search.addEventListener('input', filter);

	$('ap-copy').addEventListener('click', async () => {
		const name = (id) => SCENES.find((s) => s.id === id).name;
		const out = [...siteOn].filter((id) => !picked.has(id)), add = [...picked].filter((id) => !siteOn.has(id));
		const text = `Dots selection (${picked.size} of ${SCENES.length}):\n` + SCENES.filter((s) => picked.has(s.id)).map((s) => `- ${s.id} (${s.name})`).join('\n')
			+ (out.length ? `\nTake out: ${out.map((id) => `${id} (${name(id)})`).join(', ')}` : '')
			+ (add.length ? `\nPut in: ${add.map((id) => `${id} (${name(id)})`).join(', ')}` : '');
		try {
			await navigator.clipboard.writeText(text);
			TDC.status(statusEl, 'Copied the list.', 'success');
		} catch (err) {
			TDC.error(AREA, 'the list could not be copied: this browser would not allow it.', err, statusEl);
		}
	});
	$('ap-reset').addEventListener('click', () => {
		picked = new Set(siteOn);
		save();
		for (const c of cards) c.box.checked = picked.has(c.s.id);
		filter();
		loopList();
	});
	const playBtn = $('ap-play');
	playBtn.addEventListener('click', () => {
		paused = !paused;
		playBtn.textContent = paused ? 'Play' : 'Pause';
		for (const c of cards) { if (paused) stop(c.ring); else if (c.visible) play(c.ring, c.s.id); }
		if (paused) stop(loopRing); else loopShow();
	});

	// ─── The loop ───
	const loopRing = $('ap-loop-ring'), loopName = $('ap-loop-name'), loopCount = $('ap-loop-count');
	let order = [], at = 0, loopTimer = 0;
	function loopList() {
		order = SCENES.filter((s) => picked.has(s.id));
		if (at >= order.length) at = 0;
		loopShow();
	}
	function loopShow() {
		clearTimeout(loopTimer);
		if (!order.length) { stop(loopRing); loopName.textContent = 'Nothing in the selection.'; loopCount.textContent = ''; return; }
		const s = order[at];
		loopName.textContent = s.name;
		loopCount.textContent = `${at + 1} of ${order.length}`;
		play(loopRing, s.id);
		loopTimer = setTimeout(() => { at = (at + 1) % order.length; loopShow(); }, Math.max(5000, s.show * 2000));
	}
	$('ap-loop-prev').addEventListener('click', () => { at = (at - 1 + order.length) % Math.max(1, order.length); loopShow(); });
	$('ap-loop-next').addEventListener('click', () => { at = (at + 1) % Math.max(1, order.length); loopShow(); });

	filter();
	loopList();
})();
