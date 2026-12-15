// The person screen's sections by role (docs/design/new-ui.md §3.9; in-place-
// editing.md §2, "Person screen"): under the picture, names and star, a
// section for each role looking at the person, each under a grey heading as a
// match summary's Director is: Director (Paid, the moves, Remove; a league
// adds Away until, Suspend and Move to a team), Captain (their own team's
// seat and captaincy), Staff (Verify ID, Add or remove credits, Redeem a code,
// Link to an account, Their orders). A section shows only to whoever holds
// that role: the page says which roles the one looking holds.
//
// Drawn here; what each control does is the page's (on(role, action, value)),
// wired as each page takes the screen (new-ui.md: P3, P5, P7). Nothing in it
// belongs to one page. Load after tdc.js, parts/common.js and parts/squares.js;
// its styles are parts.css (.mg-player*, .mg-person-*).
//
//   TDCPerson.head({ display_name, full_name, avatar_path, rating, walk_in, badge })
//       → the picture large with the rating on its rim, the display name, the
//         full name grey, as the player card draws them (badge false: no
//         rating on the rim, for a page that does not read one)
//   TDCPerson.sections({ director, captain, staff }, on)   → [section, …]
//     director: { paid, moves: [{ key, words }], league: { away_until,
//                 suspended, team } | null }
//       a league that keeps away with no date gives league.away (true or
//       false) in place of away_until, and Away is a switch (null: no Away
//       control, for somebody not in the league); league.team false leaves
//       Move to a team out (a singles league has no teams); league.suspend
//       false leaves Suspend out (today's database suspends nobody in a
//       singles league)
//     captain:  { team, seat, seats, reserves, filled, captain }
//     staff:    { verified, credits, orders, linked }
//       a staff tool the one looking may not use, or that does not suit the
//       person, is left out by false (credits, redeem, link, orders); adjust
//       false shows the balance with nothing to open (staff who are not an
//       owner or admin); linkWords and linkNow word the link row (from an
//       account it finds a walk-in record)
//     a role left out (or null) has no section
const TDCPerson = (() => {
	'use strict';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	let count = 0;

	function head(p) {
		const box = node('div', 'mg-player');
		const pic = node('span', 'mg-player-pic');
		pic.append(TDCParts.face(p.avatar_path, p.display_name));
		if (!p.walk_in && p.badge !== false) {
			// A walk-in has no rating, so no badge
			const badge = node('span', 'mg-player-badge', p.rating == null ? '–' : String(p.rating));
			badge.setAttribute('aria-label', p.rating == null ? 'No rating' : 'Rating ' + p.rating + ' out of 10');
			pic.append(badge);
		}
		const full = node('span', 'mg-player-full');
		full.append(p.full_name || '');   // words, or TDCParts.under's line
		box.append(pic, node('span', 'mg-player-name', p.display_name), full);
		return box;
	}

	// A section: its role's name in grey, then its controls
	function section(role, title, parts) {
		const s = node('section', 'mg-person-section');
		s.dataset.role = role;
		const h = node('p', 'mg-add-head mg-person-head', title);   // not .mg-person-role: that is an official's role on the banner
		const id = 'mg-person-' + role + '-' + (++count);
		h.id = id;
		s.setAttribute('aria-labelledby', id);
		s.append(h, ...parts.filter(Boolean));
		return s;
	}
	// A switch kept at once: a label and the site's switch
	function toggle(role, action, words, on, tell) {
		const id = 'mg-person-' + action + '-' + (++count);
		const field = node('div', 'field mg-player-paid');
		const label = node('label', null, words);
		label.htmlFor = id;
		const box = node('input');
		box.type = 'checkbox';
		box.id = id;
		box.checked = !!on;
		box.addEventListener('change', () => tell(role, action, box.checked));
		field.append(label, box);
		return field;
	}
	const act = (role, action, words, cls, tell) => {
		const b = node('button', 'btn btn-sm ' + cls, words);
		b.type = 'button';
		b.dataset.act = action;
		b.addEventListener('click', () => tell(role, action));
		return b;
	};
	// A row that opens its card: what it is, what it holds now in grey, an arrow
	const row = (role, action, words, now, tell) => {
		const b = node('button', 'mg-person-row');
		b.type = 'button';
		b.dataset.act = action;
		b.dataset.noDots = '';
		b.append(node('span', 'mg-person-row-name', words), node('span', 'mg-person-row-now', now || ''));
		b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7"/></svg>');
		b.addEventListener('click', () => tell(role, action));
		return b;
	};

	// Director: Paid, then the moves as small buttons in a row, Remove red
	// (in-place-editing.md §2, "Controls kept at once"); a league adds Away
	// until, Move to a team and Suspend
	function director(d, tell) {
		const acts = node('div', 'mg-player-actions');
		acts.append(...(d.moves || []).map((m) => act('director', m.key, m.words, 'btn-secondary', tell)));
		if (d.league && d.league.suspend !== false) acts.append(act('director', 'suspend', d.league.suspended ? 'Lift the suspension' : 'Suspend', 'btn-secondary', tell));
		acts.append(act('director', 'remove', 'Remove', 'btn-danger', tell));
		const rows = d.league ? [
			!('away' in d.league) ? row('director', 'away', 'Away until', d.league.away_until || 'Not away', tell)
				: d.league.away == null ? null : toggle('director', 'away', 'Away', d.league.away, tell),
			d.league.team === false ? null : row('director', 'team', 'Move to a team', d.league.team || 'On no team', tell)
		] : [];
		return section('director', 'Director', [toggle('director', 'paid', 'Paid', d.paid, tell), ...rows, acts]);
	}
	// Captain: their own team's seat (the seats as squares: players, then
	// reserves) and captaincy
	function captain(c, tell) {
		const seats = Number(c.seats) || 0, reserves = Number(c.reserves) || 0, filled = Math.min(Number(c.filled) || 0, seats + reserves);
		const squares = Array.from({ length: seats + reserves }, (_, i) => (i + 1 === c.seat ? 'live' : i < filled ? (i < seats ? 'in' : 'waiting') : 'free'));
		const where = c.seat ? (c.seat <= seats ? 'Seat ' + c.seat + ' of ' + seats : 'Reserve ' + (c.seat - seats) + ' of ' + reserves) : 'Not seated';
		const meter = TDCSquares.meter({ squares, words: where + ' · ' + c.team, said: c.team + ': ' + where.toLowerCase() + '; ' + filled + ' of ' + (seats + reserves) + ' places taken', onTap: () => tell('captain', 'seat') });
		return section('captain', 'Captain', [meter, toggle('captain', 'captain', 'Captain', c.captain, tell)]);
	}
	// Staff: each tool a row that opens its card
	function staff(s, tell) {
		const balance = s.credits == null || s.credits === false ? '' : s.credits + (s.credits === 1 ? ' credit' : ' credits');
		return section('staff', 'Staff', [
			row('staff', 'verify', 'Verify ID', s.verified ? 'Verified' : 'Not verified', tell),
			s.credits === false ? null : s.adjust === false ? TDCParts.openRow('Credits', balance, null, 'credits') : row('staff', 'credits', 'Add or remove credits', balance, tell),
			s.redeem === false ? null : row('staff', 'redeem', 'Redeem a code', '', tell),
			s.link === false ? null : row('staff', 'link', s.linkWords || 'Link to an account', s.linkNow != null ? s.linkNow : s.linked ? 'Linked' : 'A walk-in', tell),
			s.orders === false ? null : row('staff', 'orders', 'Their orders', s.orders == null ? '' : String(s.orders), tell)
		]);
	}
	const BUILD = { director, captain, staff };
	function sections(roles, on) {
		const tell = on || (() => {});
		return Object.keys(BUILD).filter((r) => roles[r]).map((r) => BUILD[r](roles[r], tell));
	}

	return { head, sections, section };
})();
