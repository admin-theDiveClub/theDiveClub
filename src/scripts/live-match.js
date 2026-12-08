// Your live match on the home page (UV, 18 Nov): a row for each match waiting
// on you (a team night at lineups or being played, a singles match being
// played), naming the other side, what is waiting (Lineups, or Playing) and
// the league or tournament, with the frames so far at its end; a tap opens
// the match page (a team night's scorecard is the match page too, /match/?m=).
// Its ✕ hides it until the page is next loaded: nothing is kept, so it is back
// on every reload until the match is finished (UV).
//
// The row is My Matches' own since 8 Dec (TDCParts.matchRow; docs/design/
// new-ui.md §10 HM1: "same look as My Matches rows"): the other side in the
// state's colour, yellow while it is played or waits on you, no glow and no
// glass. Until then it was a glass card of its own, drawn on the old league
// pages too.
//
// Which matches is decided by the database alone: public.tdc_my_live_matches
// (migration 20261118073452), which the home page reads through
// tdc_home_cards. Drawn by home-cards.js in the Get the app pill's place.
// Styles: parts.css (.mg-match-row) and live-match.css (the ✕, the face).
// Needs: tdc.js, parts/common.js.
const TDCLiveMatch = (() => {
	'use strict';
	const AREA = 'Live match';

	function el(tag, cls, text) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text != null) e.textContent = text;
		return e;
	}

	function initials(name) {
		// Words that start with a letter or digit, so doubles' "Carol & Dan" reads CD.
		return (name || '?').split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
	}

	// The other side's picture: a team's hexagon, a player's face or their initials.
	function face(m) {
		if (m.opponent_kind === 'team') {
			const t = el('span', 'live-face live-face-team');
			t.append(TDC.teamPic(m.opponent_picture));
			return t;
		}
		const box = el('span', 'live-face');
		const url = TDC.pictureUrl('player-avatars', m.opponent_picture);
		if (url) {
			const img = el('img');
			img.alt = '';
			img.loading = 'lazy';
			img.onerror = () => {
				console.error('[' + AREA + '] a player\'s picture could not be loaded, using the initials.', url);
				img.remove();
				box.textContent = initials(m.opponent);
			};
			img.src = url;
			box.append(img);
		} else {
			box.textContent = initials(m.opponent);
		}
		return box;
	}

	function card(m, onGone) {
		const wrap = el('div', 'live-card');
		const lineups = m.state === 'lineups';
		const said = lineups ? 'Lineups' : 'Playing';
		const row = TDCParts.matchRow({
			href: (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.id),
			state: lineups ? 'asked' : 'in_progress',
			said,
			pic: face(m),
			name: m.opponent,
			lines: [said, m.competition],
			score: !lineups && m.my_frames + m.their_frames > 0 ? { mine: m.my_frames, theirs: m.their_frames } : null
		});
		const x = el('button', 'live-card-x', '✕');
		x.type = 'button';
		x.setAttribute('aria-label', 'Hide this until the page is reloaded');
		x.addEventListener('click', () => { wrap.remove(); onGone(); });
		wrap.append(row, x);
		return wrap;
	}

	// Fills box with a row per match and shows it; hides it when there are none, or
	// once every row's ✕ has been pressed (then onEmpty, if given)
	function fill(box, rows, onEmpty) {
		if (!rows.length) { box.hidden = true; return false; }
		const gone = () => {
			if (box.children.length) return;
			box.hidden = true;
			if (onEmpty) onEmpty();
		};
		box.replaceChildren(...rows.map((m) => card(m, gone)));
		box.hidden = false;
		return true;
	}

	return { fill };
})();
