// About (/about/; UV, 16 Dec): full-width cards, each with a switch at its top between
// two views, the first shown at first. A view may have tiles under it, the competition
// page's (parts.css, .mg-rules), each an icon (ring-status.js) over its name, opening its
// pop-up (parts/card.js) with a moving preview (about-previews.js).
(() => {
	'use strict';
	const statusEl = document.getElementById('page-status');
	TDCCard.area = 'About';
	function open(tile) {
		try {
			TDCCard.open(tile.name, TDCAboutPreviews.make(tile.preview), null);
			TDCCard.els.title.classList.toggle('visually-hidden', !!tile.untitled);   // still the card's name to a reader
		}
		catch (e) { TDC.error('About', 'the card could not be opened.', e, statusEl); }
	}
	function tiles(list) {
		const row = document.createElement('div');
		row.className = 'mg-rules';
		row.append(...list.map((t) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-rule';
			b.dataset.noDots = '';   // a tap waits on nothing
			b.setAttribute('aria-haspopup', 'dialog');
			b.innerHTML = '<span class="mg-rule-picture">' + TDCParts.ring(t.icon) + '</span><span class="mg-rule-name">' + t.name + '</span>';
			b.addEventListener('click', () => open(t));
			return b;
		}));
		return row;
	}
	function card(id, label, views) {
		const body = document.createElement('div');
		const show = (key) => { const list = views.find((v) => v.key === key).tiles; body.replaceChildren(...(list ? [tiles(list)] : [])); };
		document.getElementById(id).append(TDCParts.stops({ stops: views, value: views[0].key, label, onChange: show }).el, body);
		show(views[0].key);
	}

	card('about-club', 'Online or lounge', [
		{ key: 'online', name: 'Online', icon: 'globe', tiles: [
			{ name: 'Players', icon: 'user', preview: 'profiles', untitled: true },   // its pop-up has no heading (UV, 17 Dec)
			{ name: 'Competitions', icon: 'bracket', preview: 'competitions' },
			{ name: 'Management Tools', icon: 'sliders', preview: 'management' },
			{ name: 'Payments', icon: 'bag', preview: 'payments', untitled: true }   // was Shop; no heading, its first card says it (UV, 17 Dec)
		] },
		{ key: 'lounge', name: 'Lounge', icon: 'pin' }
	]);
	card('about-me', 'Details or credentials', [
		{ key: 'details', name: 'Details', icon: 'user' },
		{ key: 'credentials', name: 'Credentials', icon: 'document' }
	]);
})();
