// Contact us (/contact/; UV, 15 Dec): The Dive Club's ways to be reached, a row each,
// then its Instagram and Facebook as icons and a button to its page.
//
// All of it from the club's venue record (tdc_venues for its id, tdc_venue for the rest;
// both open to somebody signed out). Only what its owner has filled in is shown.
//
// Needs: tdc.js, loader.js, ring-status.js, parts/venue.js, credits-card.css (.cc-way),
// league-join.css (.lj-icon), venue.css and contact.css.
(() => {
	'use strict';
	const AREA = 'Contact';
	const SLUG = 'the-dive-club';
	const el = (id) => document.getElementById(id);
	const els = { page: el('contact'), pic: el('contact-pic'), name: el('contact-name'), open: el('contact-open'), ways: el('contact-ways'), social: el('contact-social'), go: el('contact-go'), status: el('page-status') };
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) { TDC.error(AREA, 'the contact page is missing expected elements: ' + missing.join(', ')); return; }
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	// A South African number in its groups, +27 82 766 4905; any other as its owner wrote it
	const spaced = (x) => x.replace(/^\+27(\d{2})(\d{3})(\d{4})$/, '+27 $1 $2 $3');
	// The rows, in order: the contact's key, its words, and what is said under them
	const WAYS = [
		['whatsapp', 'WhatsApp', (v) => spaced(v.whatsapp)],
		['phone', 'Call', (v) => spaced(v.phone)],
		['email', 'Email', (v) => v.email],
		['maps_url', 'Find us', (v) => [v.address, v.area, v.city].filter(Boolean).join(', ')]
	];
	// The club's own link for it (TDCVenue.links: its icon, its address, a new tab where it
	// leaves the site), made a row with its words in sight
	function way(v, [key, name, said]) {
		const [a] = TDCVenue.links({ [key]: v[key] }, els.status);
		if (!a) return null;
		const words = node('span', 'cc-way-words');
		words.append(node('span', '', name), node('small', '', said(v)));
		a.className = 'cc-way';
		a.removeAttribute('title');
		a.removeAttribute('aria-label');
		// The icon alone: its own words, for a screen reader, would say the row's name twice
		const face = a.querySelector('.tdc-ring');
		face.setAttribute('aria-hidden', 'true');
		a.replaceChildren(face, words);
		return a;
	}

	async function load() {
		const all = await supabaseClient.rpc('tdc_venues');
		if (all.error) { TDC.showSupabaseError(AREA, all.error, els.status); return; }
		const club = (all.data || []).find((x) => x.slug === SLUG);
		if (!club) { TDC.error(AREA, 'The Dive Club is not among the venues.', SLUG, els.status); return; }
		const { data: v, error } = await supabaseClient.rpc('tdc_venue', { p_venue_id: club.id });
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
		if (!v) { TDC.error(AREA, 'the club’s details could not be read.', club.id, els.status); return; }

		els.pic.replaceChildren(TDCVenue.pic(v.picture_path));
		els.name.textContent = v.name;
		const state = TDCVenue.openState(v.hours || [], v.timezone, els.status);
		els.open.hidden = !state;
		if (state) { els.open.textContent = state.text; els.open.classList.toggle('is-open', state.open); }
		const ways = WAYS.map((w) => way(v, w)).filter(Boolean);
		els.ways.replaceChildren(...ways);
		const social = TDCVenue.links({ instagram_url: v.instagram_url, facebook_url: v.facebook_url }, els.status);
		els.social.replaceChildren(...social);
		els.social.hidden = !social.length;
		els.go.href = '/venues/?v=' + encodeURIComponent(v.id);
		els.page.hidden = false;
		if (!ways.length) TDC.error(AREA, 'the club’s record has no phone, WhatsApp, email or Maps link.', v.id, els.status);
		else if (v.whatsapp && !v.whatsapp.startsWith('+')) TDC.error(AREA, 'the club’s WhatsApp number has no country code, so a chat cannot be opened.', v.whatsapp, els.status);
	}
	TDCLoader.hold(load(), 'Contact');
})();
