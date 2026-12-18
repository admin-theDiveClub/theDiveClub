// The event card (UV, 18 Dec; docs/ui-list.md 405): a championship, a league
// or a tournament as a card twice as tall as it is wide. Its top is the
// event's picture, the whole of it, 1.618 times the bottom, set in by the
// site's inset shadow; its bottom the event's name in the display font. In
// its bottom left corner, inside its border, a square as big as a card's
// toggle handle, filled, curving into the border, with the event type's icon
// at the handle's icon's size (parts.css, .ev-type).
//
// A tap opens the event's pop-up (onTap). A press held anywhere on it slides
// the dividing line up, the bottom filling the card with the details.
// What letting go does is a look still to choose (on /sandbox/):
//   look.release 'drop'   the half drops back when the finger lifts
//                'stay'   it stays up; a tap on the card drops it
// A finger that moves before the hold lands (a scroll) is not a hold, and a
// hold never also counts as a tap.
//
//   TDCEventCard.make(e, { onTap(e), look })   → the card (a button)
//     e: { kind: 'championship' | 'league' | 'tournament', name,
//          picture (a URL, or null), details: [string | node, …] }
//     look: an object read at each hold, so a switch can change it live
//   TDCEventCard.TYPES   each kind's icon and its name
//
// Which details, and what the pop-up holds, are decided later (UV, 18 Dec).
//
// Needs: tdc.js, ring-status.js, parts/common.js (TDCParts.ring).
const TDCEventCard = (() => {
	'use strict';
	const AREA = 'EventCard';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	// A championship has no icon of its own in the set (ring-status.js has no
	// trophy): the podium, Claude's choice
	const TYPES = {
		championship: { icon: 'podium', name: 'Championship' },
		league: { icon: 'shield', name: 'League' },
		tournament: { icon: 'bracket', name: 'Tournament' }
	};
	const HOLD_MS = 350;   // how long a press is held before the line slides up (Claude's)
	const SLOP = 10;       // how far a finger may wander, in px, and still be holding

	function make(e, { onTap, look = { release: 'drop' } } = {}) {
		const type = TYPES[e.kind];
		if (!type) throw new Error('an event card has no type "' + e.kind + '".');

		const card = node('button', 'ev-card');
		card.type = 'button';
		card.dataset.kind = e.kind;
		card.dataset.noDots = '';
		card.setAttribute('aria-label', e.name + ', ' + type.name.toLowerCase());

		// The top half: the picture, or the empty shield with its trophy
		const pic = node('span', 'ev-pic');
		if (e.picture) {
			const img = node('img');
			img.src = e.picture;
			img.alt = '';
			img.draggable = false;
			img.decoding = 'async';
			pic.append(img);
		} else {
			pic.classList.add('is-empty');
			pic.append(e.kind === 'league' ? TDC.leaguePic(null) : TDC.tournamentPic(null));
		}

		// The bottom half, as tall as the card: the name over the details, set
		// half its height down until a hold slides it up
		const panel = node('span', 'ev-panel');
		const head = node('span', 'ev-head');
		head.append(node('span', 'ev-name', e.name));
		const details = node('span', 'ev-details');
		details.setAttribute('aria-hidden', 'true');
		for (const d of (e.details || []).filter((x) => x != null && x !== '')) {
			const line = node('span', 'ev-line');
			line.append(d);
			details.append(line);
		}
		panel.append(head, details);

		const badge = node('span', 'ev-type');
		badge.innerHTML = TDCParts.ring(type.icon);
		badge.title = type.name;

		card.append(pic, panel, badge);

		/* ---------- Hold and tap ---------- */
		let timer = 0, start = null, held = false, up = false;
		const raise = (on) => {
			up = on;
			card.classList.toggle('is-up', on);
			details.setAttribute('aria-hidden', on ? 'false' : 'true');
		};
		card.addEventListener('pointerdown', (ev) => {
			if (ev.button !== 0) return;
			held = false;
			start = { x: ev.clientX, y: ev.clientY };
			clearTimeout(timer);
			timer = setTimeout(() => { held = true; raise(true); }, HOLD_MS);
		});
		card.addEventListener('pointermove', (ev) => {
			if (!start || held) return;
			if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > SLOP) { clearTimeout(timer); start = null; }
		});
		const letGo = () => {
			clearTimeout(timer);
			start = null;
			if (held && up && look.release !== 'stay') raise(false);
		};
		for (const t of ['pointerup', 'pointercancel', 'pointerleave']) card.addEventListener(t, letGo);
		// The phone's own long-press menu would cover the card
		card.addEventListener('contextmenu', (ev) => ev.preventDefault());
		card.addEventListener('click', (ev) => {
			if (held) { held = false; ev.preventDefault(); return; }
			if (up) { raise(false); return; }
			if (!onTap) return;
			try { onTap(e); }
			catch (err) { TDC.error(AREA, 'the event\'s pop-up could not be opened.', err); }
		});
		return card;
	}

	return { make, TYPES };
})();
