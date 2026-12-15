// How to reach The Dive Club about the site itself, in a pop-up over whatever is open
// (docs/design/payments.md §6; UV, 15 Dec: "a contact us pop-up").
//
//   TDCContact.credits()   where a club can't take payments on the site: why, and Contact us,
//                          which slides on to its ways. Settles once the pop-up is closed
//
// The ways are The Dive Club's own venue record's: WhatsApp, Email and Call, those filled in.
// A card of its own, over the page's (which stays as it was under it).
//
// Needs: tdc.js, credits-card.css, parts.css.
const TDCContact = (() => {
	'use strict';
	const AREA = 'Contact';
	const CLUB = 'The Dive Club';
	const SLUG = 'the-dive-club';
	const PAYMENTS = 'Hi, we\'d like to set up payments for our tournaments on the site.';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const svg = (d, cls) => '<svg viewBox="0 0 24 24"' + (cls ? ' class="' + cls + '"' : '') + ' fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
	const ICON = {
		whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/>',
		email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
		phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>'
	};
	let dlg = null, els = null, page = null, done = null;

	function build() {
		dlg = node('dialog', 'cc mg-card mg-contact');
		dlg.setAttribute('aria-labelledby', 'mg-contact-title');
		dlg.innerHTML = '<div class="cc-head"><button type="button" class="cc-icon mg-card-back" aria-label="Back" hidden>' + svg('<path d="M15 5l-7 7 7 7"/>') + '</button>' +
			'<h2 id="mg-contact-title" tabindex="-1" autofocus></h2><button type="button" class="cc-icon" aria-label="Close">✕</button></div>' +
			'<div class="mg-card-body"></div><div class="status" role="status"></div>';
		document.body.append(dlg);
		const q = (c) => dlg.querySelector(c);
		els = { title: q('h2'), back: q('.mg-card-back'), body: q('.mg-card-body'), status: q('.status') };
		q('.cc-icon[aria-label="Close"]').addEventListener('click', () => TDC.cardClose(dlg));
		dlg.addEventListener('click', (e) => { if (TDC.cardOff(dlg, e)) TDC.cardClose(dlg); });
		dlg.addEventListener('close', () => { const settle = done; done = null; if (settle) settle(); });
	}
	function show(title, next, dir, back) {
		const turn = dir ? TDC.cardTurn(dlg, page) : null;
		els.title.textContent = title;
		els.back.hidden = !back;
		els.back.onclick = back || null;
		TDC.status(els.status, '', '');
		if (dir) { els.body.append(next); page = next; turn(next, dir, (gone) => gone.remove()); }
		else { els.body.replaceChildren(next); page = next; }
	}
	// The club's contact details: its row among the venues, then the venue's own read, which holds them
	async function club() {
		const all = await supabaseClient.rpc('tdc_venues');
		if (all.error) throw all.error;
		const it = (all.data || []).find((v) => v.slug === SLUG);
		if (!it) throw new Error('TDC (Error): ' + CLUB + ' is not among the venues.');
		const one = await supabaseClient.rpc('tdc_venue', { p_venue_id: it.id });
		if (one.error) throw one.error;
		return one.data;
	}
	function way(icon, name, said, href) {
		const a = node('a', 'cc-way');
		a.href = href;
		if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener'; }
		a.innerHTML = svg(ICON[icon]) + '<span class="cc-way-words"><span></span><small class="muted"></small></span>' + svg('<path d="M9 5l7 7-7 7"/>', 'mg-contact-on');
		a.querySelector('.cc-way-words > span').textContent = name;
		a.querySelector('small').textContent = said;
		return a;
	}
	function waysPage(v, message) {
		const body = node('div', 'mg-contact-ways'), out = [];
		// A chat opens only on a number with its country code
		if (v.whatsapp && v.whatsapp.startsWith('+')) out.push(way('whatsapp', 'WhatsApp', 'Opens a chat with your message started', 'https://wa.me/' + v.whatsapp.replace(/[+ ]/g, '') + '?text=' + encodeURIComponent(message)));
		if (v.email) out.push(way('email', 'Email', v.email, 'mailto:' + v.email));
		if (v.phone) out.push(way('phone', 'Call', CLUB, 'tel:' + v.phone.replace(/ /g, '')));
		if (!out.length) throw new Error('its venue record has no WhatsApp, email or phone.');
		body.append(...out);
		return body;
	}
	function creditsPage() {
		const body = node('div'), go = node('button', 'btn btn-primary mg-card-save', 'Contact us');
		body.append(node('p', '', 'Please contact The Dive Club to set up payments through your own gateway, or to have your club listed as an affiliated club.'), go);
		go.type = 'button';
		go.addEventListener('click', () => TDC.busy(go, club().then((v) => {
			show('Contact us', waysPage(v, PAYMENTS), 1, () => show('Credits', creditsPage(), -1, null));
			// Said, never left out quietly
			if (v.whatsapp && !v.whatsapp.startsWith('+')) TDC.error(AREA, CLUB + '’s WhatsApp number has no country code, so a chat cannot be opened.', null, els.status);
		}).catch((e) => TDC.error(AREA, 'how to reach ' + CLUB + ' could not be read.', e, els.status)), els.status));
		return body;
	}
	function credits() {
		if (!dlg) build();
		show('Credits', creditsPage(), 0, null);
		const end = new Promise((settle) => { done = settle; });
		TDC.cardOpen(dlg);
		return end;
	}
	return { credits };
})();
