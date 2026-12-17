// About (/about/; UV, 16 Dec): full-width cards, each with a switch at its top between
// two views, the first shown at first. A view may have tiles under it, the competition
// page's (parts.css, .mg-rules), each an icon (ring-status.js) over its name, opening its
// pop-up (parts/card.js) with a moving preview (about-previews.js); or cards (Our Clubs).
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
		const show = (key) => {
			const v = views.find((w) => w.key === key);
			try { body.replaceChildren(...(v.tiles ? [tiles(v.tiles)] : v.cards ? [TDCAboutPreviews.make(v.cards)] : [])); }
			catch (e) { TDC.error('About', 'the ' + v.name + ' view could not be drawn.', e, statusEl); }
		};
		document.getElementById(id).append(TDCParts.stops({ stops: views, value: views[0].key, label, onChange: show }).el, body);
		show(views[0].key);
	}

	card('about-club', 'Online or our clubs', [
		{ key: 'online', name: 'Online', icon: 'globe', tiles: [
			{ name: 'Players', icon: 'user', preview: 'profiles', untitled: true },   // its pop-up has no heading (UV, 17 Dec)
			{ name: 'Competitions', icon: 'bracket', preview: 'competitions' },
			{ name: 'Management Tools', icon: 'sliders', preview: 'management' },
			{ name: 'Payments', icon: 'bag', preview: 'payments', untitled: true }   // was Shop; no heading, its first card says it (UV, 17 Dec)
		] },
		{ key: 'clubs', name: 'Our Clubs', icon: 'pin', cards: 'clubs' }   // was Lounge: a card a club UV owns, in the pop-ups' cards (UV, 17 Dec)
	]);
	card('about-me', 'Our team or our offerings', [
		{ key: 'team', name: 'Our Team', icon: 'user', cards: 'team' },   // was Details: a card a person (UV, 17 Dec)
		{ key: 'offerings', name: 'Our Offerings', icon: 'document', cards: 'offerings' }   // was Credentials, then Company Credentials (UV, 17 Dec)
	]);
})();
