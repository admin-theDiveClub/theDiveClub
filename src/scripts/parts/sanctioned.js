// A sanctioned event's trophy and what it means (UV, 14 Dec: "add a special badge to
// sanctioned events that sits as a simple icon on the top corner … wherever it's card
// is shown"; "Use a trophy icon and when clicked, open a pop-up with a table to show
// what it means"). On every page (layout.html), as the profile menu has it too.
//
//   TDCSanctioned.mark(kind)   the badge, a button: 'league' or 'tournament'. A small
//                              banner takes it as its mark (TDCParts.smallBanner), a
//                              menu row beside its name (nav.js)
//   TDCSanctioned.icon()       the badge alone, where the part it is in takes the tap
//                              (the event page's banner)
//   TDCSanctioned.open(kind)   the pop-up: a sanctioned event beside one that is not,
//                              its management and its data. Over a pop-up already up
//                              (the home page's lists) it is that one's next screen,
//                              with Back
//
// Sanctioned is docs/systems/foundations.md, "The owner's events": a rule changed there
// is changed in ROWS here. Needs: tdc.js, account-card.js (it fetches the pop-up card for
// a page without it); design.css (.tdc-trophy), parts.css (.mg-sanctioned).
const TDCSanctioned = (() => {
	'use strict';
	const AREA = 'Sanctioned';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const icon = () => {
		const s = node('span', 'tdc-trophy');
		s.append(TDC.tournamentPic(null).querySelector('svg:not(.tdc-shade)'));   // the site's trophy
		return s;
	};
	function mark(kind) {
		const b = node('button', 'tdc-trophy-tap');
		b.type = 'button';
		b.title = 'Sanctioned ' + kind;
		b.setAttribute('aria-label', 'Sanctioned ' + kind + '. What that means');
		b.dataset.noDots = '';
		b.dataset.sanctioned = kind;
		b.append(icon());
		b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(kind); });   // not the card or row it is on
		return b;
	}

	// [what, sanctioned, not sanctioned]; a heading alone is a group (UV, 14 Dec: "compare
	// to a non-sanctioned event and … relate to the management and data")
	const ROWS = (kind) => [
		['Management'],
		['Approved by', 'The Dive Club', 'Nobody: anybody can run one'],
		['A sent scorecard', 'Only a director can send it back', 'The player can take it back until it is answered'],
		['Delete a match', 'Nobody', 'Its directors'],
		['Delete the ' + kind, 'Nobody', 'The Dive Club'],
		['Data'],
		['Ranking points', 'Will count', 'Will not count'],
		['Player statistics', 'Counted', 'Counted'],
		['Match records', 'Always kept', 'Lost if the match is deleted']
	];
	function page(kind) {
		const box = node('div', 'mg-sanctioned'), t = node('table', 'mg-roles'), top = node('tr'), head = node('thead'), body = node('tbody');
		const th = (words, scope) => { const h = node('th', null, words); h.scope = scope; return h; };
		top.append(node('td'), th('Sanctioned', 'col'), th('Not sanctioned', 'col'));
		head.append(top);
		for (const [what, yes, no] of ROWS(kind)) {
			const tr = node('tr', yes ? null : 'is-group');
			const h = th(what, yes ? 'row' : 'colgroup');
			if (!yes) h.colSpan = 3;
			tr.append(h, ...(yes ? [node('td', 'is-yes', yes), node('td', null, no)] : []));
			body.append(tr);
		}
		t.append(head, body);
		box.append(node('p', 'mg-sanctioned-said', 'This event will count toward ranking points and is managed.'), t,
			node('p', 'mg-roles-key', '*These rules are subject to update'));
		box.tdcFree = true;   // everybody's, on a page that locks its cards too
		return box;
	}
	async function open(kind) {
		try { await TDCAccount.ready(); }
		catch (e) { TDC.error(AREA, 'what sanctioned means could not be shown. Check the connection and try again.', e); return; }
		const title = 'Sanctioned ' + kind, p = page(kind), dlg = TDCCard.dlg;
		if (!dlg.open) { TDCCard.area = AREA; TDCCard.open(title, p, null); return; }
		const was = { title: TDCCard.els.title.textContent, page: TDCCard.els.body.lastElementChild };
		p.tdcBack = () => TDCCard.turn(was.title, was.page, -1);
		TDCCard.turn(title, p, 1);
	}
	return { mark, icon, open };
})();
