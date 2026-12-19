// The event card (UV, 18 Dec; docs/ui-list.md 405): a championship, a league
// or a tournament as a card 1.618 times as tall as it is wide. Its top is the
// event's picture, the whole of it, a square, 1.618 times the bottom, set in by the
// site's inset shadow; its bottom the event's name in the display font. In
// its bottom left corner, inside its border, a square as big as a card's
// toggle handle, filled, curving into the border, with the event type's icon
// at the handle's icon's size (parts.css, .ev-type).
//
// A press anywhere on it slides the dividing line up at once, with no delay
// (UV, 18 Dec), the bottom filling the card with the details. Let go before
// it is all the way up, it was a tap: the bottom drops back and the event's
// pop-up opens (onTap). Held until it is up, it was a hold, and what letting
// go does is a look still to choose (on /sandbox/):
//   look.release 'drop'   it drops back when the finger lifts
//                'stay'   it stays up; a tap on the card drops it
// A finger that moves (a scroll) drops it back and is neither, and a hold
// never also counts as a tap.
//
//   TDCEventCard.make(e, { onTap(e), look })   → the card (a button)
//     e: { kind: 'championship' | 'league' | 'tournament', name, status,
//          said (the status in words, read out), picture (a URL, or null),
//          details: [string | node, …] }
//     Its status is the colour of its border and of the type's square, by the
//     site's rule for an event (TDCParts.eventState; UV, 10 Dec): finished
//     green, not open yet or cancelled grey, everything else yellow.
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
	const HOLD_MS = 300;   // a press longer than this is a hold: the slide's own length (parts.css, .ev-panel)
	const SLOP = 10;       // how far a finger may wander, in px, and still be holding

	function make(e, { onTap, look = { release: 'drop' } } = {}) {
		const type = TYPES[e.kind];
		if (!type) throw new Error('an event card has no type "' + e.kind + '".');

		const card = node('button', 'ev-card');
		card.type = 'button';
		card.dataset.kind = e.kind;
		if (!e.status) throw new Error('the event card "' + e.name + '" has no status.');
		card.dataset.status = e.status;
		card.classList.add('is-' + TDCParts.eventState(e.status));
		card.dataset.noDots = '';
		card.setAttribute('aria-label', e.name + ', ' + type.name.toLowerCase() + (e.said ? ', ' + e.said.toLowerCase() : ''));

		// The top: the picture, or a trophy
		const pic = node('span', 'ev-pic');
		if (e.picture) {
			const img = node('img');
			img.src = e.picture;
			img.alt = '';
			img.draggable = false;
			img.decoding = 'async';
			pic.append(img);
		} else {
			// The empty shield's trophy alone, without the shield round it (UV,
			// 18 Dec: "remove the frame around the trophies"): the drawing
			// TDC.tournamentPic puts first in its shield
			pic.classList.add('is-empty');
			pic.append(TDC.tournamentPic(null).firstElementChild);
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
		// press: the finger down now, and whether the card was up already;
		// last: what that press turned out to be, for the click after it
		let timer = 0, press = null, last = null, held = false, up = false;
		const raise = (on) => {
			// Up, the name's part shrinks to the name, so the details have the rest:
			// measured here, so the height slides (parts.css, --ev-head-up)
			if (on) card.style.setProperty('--ev-head-up', head.firstElementChild.offsetHeight + 'px');
			up = on;
			card.classList.toggle('is-up', on);
			details.setAttribute('aria-hidden', on ? 'false' : 'true');
		};
		card.addEventListener('pointerdown', (ev) => {
			if (ev.button !== 0) return;
			held = false;
			last = null;
			press = { x: ev.clientX, y: ev.clientY, wasUp: up };
			if (!up) raise(true);   // at once, as the finger lands
			clearTimeout(timer);
			timer = setTimeout(() => { held = true; }, HOLD_MS);
		});
		// A scroll: back down, and no tap
		const scrolled = () => {
			clearTimeout(timer);
			if (!press.wasUp) raise(false);
			last = { moved: true };
			press = null;
		};
		card.addEventListener('pointermove', (ev) => {
			if (!press || held) return;
			if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > SLOP) scrolled();
		});
		const letGo = () => {
			if (!press) return;
			clearTimeout(timer);
			const was = press;
			press = null;
			last = { held, wasUp: was.wasUp };
			if (held ? look.release !== 'stay' : !was.wasUp) raise(false);   // a hold let go, or a tap: back down
		};
		card.addEventListener('pointerup', letGo);
		card.addEventListener('pointerleave', letGo);
		card.addEventListener('pointercancel', () => { if (press) scrolled(); });
		// The phone's own long-press menu would cover the card
		card.addEventListener('contextmenu', (ev) => ev.preventDefault());
		card.addEventListener('click', (ev) => {
			const was = last;
			last = null;
			held = false;
			if (was && (was.held || was.moved)) { ev.preventDefault(); return; }
			if (was ? was.wasUp : up) { raise(false); return; }   // a tap on a card left up drops it
			if (!onTap) return;
			try { onTap(e); }
			catch (err) { TDC.error(AREA, 'the event\'s pop-up could not be opened.', err); }
		});
		return card;
	}

	return { make, TYPES };
})();
