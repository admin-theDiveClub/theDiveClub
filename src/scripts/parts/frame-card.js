// A frame's card (docs/design/in-place-editing.md §2, "Frame card"; UV, 9 Dec:
// "clicking on a specific frame should allow user to change properties of the
// frame (and this should be laid out in the new UI style with connected cards
// showing them what is possible)"; on the tournament page too: "for directors,
// clicking on a frame in match history ... should allow you to set the
// properties of the frame (just like the pop-up in the match page)").
//
// Moved from the match page (scripts/match.js, frameCardBody, 9 Dec), which
// draws it from here; the tournament page's match card opens it from a
// match's history (scripts/competition.js, framePage). It draws what it drew.
// The page keeps the frame and says what a tap does:
//
//   TDCFrameCard.body({ f, rules, names, face, canEdit, edit, ask, onLeave, say })
//     f        the frame: no, status, winner_side, result_event, break_side,
//              break_outcome, break_side_manual; snooker's home_points,
//              away_points
//     rules    the match's frozen rules
//     names    { home, away }: each side's name
//     face     (side) => the side's picture (a .mg-sq-face)
//     edit     (field, value, confirmed): a tap, as the match page's setCell
//              takes it: break_side (home, away, auto), break_outcome (dry,
//              in, scratch, foul, none), result (side:event, abandoned),
//              points ({ home, away }, or null to clear; snooker's)
//     ask      { field, value, lost } while the page asks whether a tap may
//              cost the frame its special win (lostBy), else null
//     onLeave  "Leave it as it is" on that question
//     say      (words) the card's line
//
//   TDCFrameCard.lostBy(f, field, value, rules)   the special win a tap would
//     cost the frame, or null
//   TDCFrameCard.resultsFor(rules, side, breakSide)   the results a side may have
//   TDCFrameCard.shownByRules(rules, value)   a special win or break event the rules show
//   TDCFrameCard.drawWires(svg, list)   the lines of any tree of cards
//
// Styles: stylesheets/frame-card.css.

const TDCFrameCard = (() => {
	const { BREAK_OUTCOME, RESULT_EVENT, RESULT_SHORT, BREAK_DETERMINATION } = TDCMatchDef;
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const SPECIALS = ['break_and_finish', 'golden_break', 'reverse_break_and_finish'];
	const div = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; };

	function resultsFor(rules, side, breakSide) {
		const r = rules;
		const breaking = breakSide === side;
		const list = ['win'];

		// With breaks untracked there is nothing but a winner, which is the
		// whole point of the simple card: one button a side.
		if (!r.track_breaks) return list;

		if (r.break_finish_enabled && (breaking || !r.break_finish_requires_breaker)) {
			list.push('break_and_finish');
			if (r.golden_break_enabled) list.push('golden_break');
		}
		if (!breaking && r.reverse_break_finish_enabled) list.push('reverse_break_and_finish');
		return list;
	}

	function shownByRules(rules, value) {
		const r = rules;
		if (!r.track_breaks) return false;
		if (value === 'break_and_finish') return !!r.break_finish_enabled;
		if (value === 'golden_break') return !!(r.break_finish_enabled && r.golden_break_enabled);
		if (value === 'reverse_break_and_finish') return !!r.reverse_break_finish_enabled;
		return true;   // a break event
	}

	// Would this correction stop the frame's result from being possible?
	//
	// The result picker only ever offers results that fit who broke, so a frame
	// is always valid when it is recorded. It is a later edit to one of the
	// other two cells that can invalidate it: marking the break dry on a frame
	// already recorded as a break & finish, or moving the break to the side
	// that won a reverse break & finish.
	//
	// Returns { event, because } for the result that would be given up, or null.
	// "because" says which rule is in the way, so the answer teaches the rule
	// rather than just reporting a loss.
	function lostBy(f, field, value, rules) {
		if (!f.result_event || f.result_event === 'win' || f.result_event === 'default') return null;

		const after = {
			break_side: f.break_side,
			break_outcome: f.break_outcome,
			winner_side: f.winner_side
		};
		if (field === 'break_side') {
			if (value === 'auto') return null;   // back to the rule; recompute reports it
			after.break_side = value;
		} else if (field === 'break_outcome') {
			after.break_outcome = value === 'none' ? null : value;
		} else {
			return null;
		}

		const lost = (because) => ({ event: f.result_event, because });

		if (f.result_event === 'break_and_finish' || f.result_event === 'golden_break') {
			if (after.break_outcome !== 'in') {
				return lost('needs a ball potted on the break');
			}
			if (rules.break_finish_requires_breaker && after.winner_side !== after.break_side) {
				return lost('has to go to the side that broke');
			}
		}
		if (f.result_event === 'reverse_break_and_finish' && after.winner_side === after.break_side) {
			return lost('has to go to the side that did not break');
		}
		return null;
	}

	// The lines of a tree of cards (the match page's stage and a frame's card):
	// list holds { from, to, on, yellow, edge, downAt, over }, measured against svg
	function drawWires(svg, list) {
		const box = svg.getBoundingClientRect();
		if (!box.width) return;
		svg.setAttribute('viewBox', '0 0 ' + box.width.toFixed(1) + ' ' + box.height.toFixed(1));
		const paths = list.map((w) => {
			const a = w.from.getBoundingClientRect(), b = w.to.getBoundingClientRect();
			const ey = b.top - box.top;
			let d;
			if (w.edge) {
				const sy = a.top + a.height / 2 - box.top, left = w.edge === 'left';
				const sx = (left ? a.left : a.right) - box.left;
				const at = w.downAt ? w.downAt.getBoundingClientRect() : null;
				let x = at ? at.left + at.width / 2 - box.left : sx + (left ? -12 : 12);
				if (left ? x > sx - 12 : x < sx + 12) x = sx + (left ? -12 : 12);
				const r = Math.min(6, Math.abs(x - sx), ey - sy), k = left ? -1 : 1;
				if (!(ey > sy)) return '';
				d = 'M' + sx + ' ' + sy + 'H' + (x - k * r) + 'Q' + x + ' ' + sy + ' ' + x + ' ' + (sy + r) + 'V' + ey;
				return '<path' + (w.on ? ' class="is-on' + (w.yellow ? ' is-yellow' : '') + '"' : '') + ' d="' + d + '"/>';
			}
			const ex = b.left + b.width / 2 - box.left, sy = a.bottom - box.top;
			const sx = w.over ? Math.min(Math.max(ex, a.left - box.left + 8), a.right - box.left - 8) : a.left + a.width / 2 - box.left;
			if (!(ey > sy)) return '';
			const m = sy + Math.min(12, (ey - sy) / 2), t = Math.sign(ex - sx) * Math.min(6, Math.abs(ex - sx) / 2), r = Math.min(6, m - sy);
			d = Math.abs(ex - sx) < 1 ? 'M' + sx + ' ' + sy + 'V' + ey
				: 'M' + sx + ' ' + sy + 'V' + (m - r) + 'Q' + sx + ' ' + m + ' ' + (sx + t) + ' ' + m + 'H' + (ex - t) + 'Q' + ex + ' ' + m + ' ' + ex + ' ' + (m + r) + 'V' + ey;
			return '<path' + (w.on ? ' class="is-on' + (w.yellow ? ' is-yellow' : '') + '"' : '') + ' d="' + d + '"/>';
		});
		// The lit ones last, so a grey line never crosses over a green one
		svg.innerHTML = paths.filter((p, i) => p && !list[i].on).join('') + paths.filter((p, i) => p && list[i].on).join('');
	}

	// The tree's lines watched while a frame's card is up: one card at a time
	let wiresSeen = null;

	function body({ f, rules, names, face, canEdit, edit, ask, onLeave, say }) {
		const body = div('mv-frame-card');
		const no = f.no;
		const button = (cls, words, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = words; b.addEventListener('click', fn); return b; };
		const hint = (words) => { const p = document.createElement('p'); p.className = 'hint mv-frame-hint'; p.textContent = words; return p; };

		// Asked rather than done quietly (setCell): the correction would cost
		// the frame its special win
		if (ask) {
			const { field, value, lost } = ask;
			const name = RESULT_EVENT[lost.event].toLowerCase();
			const q = document.createElement('p');
			q.className = 'mv-frame-q';
			q.textContent = `Frame ${no} can no longer be a ${name}`;
			const row = div('mv-frame-row');
			row.append(
				button('btn btn-primary btn-sm', `Record it as a ${RESULT_EVENT.win.toLowerCase()}`, () => edit(field, value, true)),
				button('btn btn-secondary btn-sm', 'Leave it as it is', onLeave));
			body.append(q, hint(`A ${name} ${lost.because}. The frame still counts to the same player either way.`), row);
			return body;
		}

		// Laid out as the stage's tree (UV, 9 Dec: "clicking on a specific frame
		// should allow user to change properties of the frame (and this should be
		// laid out in the new UI style with connected cards showing them what is
		// possible)"): who broke on the break card, a line from its edge on the
		// breaker's side to the break's card (what the break did), lines down to
		// a card of special wins a side, then to a card a side for who won;
		// Abandoned under them, and the way back to the break rule. What cannot be
		// given is greyed; each card lit, and its line, where it can. Every tap is
		// the same correction as before (edit: setCell), kept at once, the card
		// drawn again from what the page holds
		const tracked = !!rules.track_breaks;
		const done = f.status === 'complete';
		const breaker = tracked ? f.break_side || null : null;
		const shown = tracked ? SPECIALS.filter((ev) => shownByRules(rules, ev)) : [];
		const chipWords = (ev) => RESULT_SHORT[ev] || RESULT_EVENT[ev];
		// The stage's rules for this frame's break (resultsFor, resultDisabled),
		// and a golden break needing no In (UV, 9 Dec)
		const possible = (side, ev) => !!breaker && resultsFor(rules, side, breaker).includes(ev)
			&& (ev === 'golden_break' ? !f.break_outcome || f.break_outcome === 'in'
				: ev === 'break_and_finish' ? f.break_outcome === 'in'
					: ev === 'reverse_break_and_finish' ? !!f.break_outcome && f.break_outcome !== 'in' : true);
		const tree = div('mv-frame-tree');
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('class', 'mg-break-lines mv-new-wires');
		svg.setAttribute('aria-hidden', 'true');
		tree.append(svg);
		const list = [];
		let outRow = null, lagWire = null;
		if (tracked) {
			// Who broke: the switch, set by hand here (the rule's answer until then)
			const lagCard = div('mg-break mv-new-lagcard is-yellow' + (breaker ? ' is-on' : ''));
			lagCard.innerHTML = '<p class="mv-new-lag-label">Break</p><div class="mg-mc-lag">'
				+ '<select data-control="tri" data-icon="cue" data-tone="warning"></select></div>';
			const sel = lagCard.querySelector('select');
			sel.id = 'mv-frame-lag-' + no;
			sel.setAttribute('aria-label', 'Who broke frame ' + no);
			sel.append(new Option(names.home + ' broke', 'home'), new Option('Not known', ''), new Option(names.away + ' broke', 'away'));
			sel.value = breaker || '';
			sel.disabled = !canEdit;
			sel.addEventListener('change', () => {
				if (!sel.value) {
					sel.value = breaker || '';
					say('Slide the switch to the other player to change who broke.');
					return;
				}
				if (sel.value !== breaker) edit('break_side', sel.value);
			});
			tree.append(lagCard);
			// What the break did
			outRow = div('mv-new-row mv-new-set mv-new-outcomes mv-frame-outcomes is-yellow' + (breaker ? ' is-on' : ''));
			outRow.setAttribute('role', 'group');
			outRow.setAttribute('aria-label', 'On the break');
			for (const [v, words] of [...Object.entries(BREAK_OUTCOME), ['none', 'None']]) {
				const on = v === 'none' ? f.break_outcome === null : f.break_outcome === v;
				// The chosen one tapped again clears it, as None (UV, 9 Dec)
				const btn = button('mg-break' + (on ? ' is-on' : ''), words, () => { if (!on) edit('break_outcome', v); else if (v !== 'none') edit('break_outcome', 'none'); });
				btn.setAttribute('aria-pressed', on ? 'true' : 'false');
				btn.disabled = !canEdit;
				outRow.append(btn);
			}
			tree.append(outRow);
			lagWire = { from: lagCard, to: outRow, on: !!breaker, yellow: true, edge: breaker === 'away' ? 'right' : 'left' };
			list.push(lagWire);
		}
		// The special wins the rules allow, a card a side
		const groups = {};
		if (shown.length) {
			const row = div('mv-new-row mv-new-specials');
			['home', 'away'].forEach((side) => {
				const g = div('mv-new-group mv-new-set');
				g.style.setProperty('--k', String(shown.length));
				g.setAttribute('role', 'group');
				g.setAttribute('aria-label', names[side] + ': special wins');
				let open = false;
				for (const ev of shown) {
					const on = done && f.winner_side === side && f.result_event === ev;
					const can = possible(side, ev);
					open = open || can;
					const btn = button('mg-break mv-new-special' + (on ? ' is-on' : ''), chipWords(ev), () => {
						if (on || !possible(side, ev)) return;
						if (ev === 'golden_break' && f.break_outcome !== 'in') edit('break_outcome', 'in');
						edit('result', side + ':' + ev);
					});
					btn.setAttribute('aria-label', names[side] + ': ' + RESULT_EVENT[ev]);
					btn.setAttribute('aria-pressed', on ? 'true' : 'false');
					btn.disabled = !canEdit || (!can && !on);
					g.append(btn);
				}
				g.classList.toggle('is-on', open);
				if (outRow) list.push({ from: outRow, to: g, on: open, over: true });
				row.append(g);
				groups[side] = g;
			});
			tree.append(row);
		}
		// Who won: a card a side, the winner's filled
		const winners = div('mv-new-row mv-frame-winners');
		const winCard = {};
		['home', 'away'].forEach((side) => {
			const won = done && f.winner_side === side;
			const btn = button('mg-break mv-frame-win' + (won ? ' is-on' : ''), '', () => {
				if (won) { say('Tap the other player to change who won, or Abandoned if nobody did.'); return; }
				edit('result', side + ':win');
			});
			btn.append(face(side), div('mv-frame-win-name', names[side]));
			btn.setAttribute('aria-label', names[side] + ' won frame ' + no);
			btn.setAttribute('aria-pressed', won ? 'true' : 'false');
			btn.disabled = !canEdit;
			winners.append(btn);
			winCard[side] = btn;
			if (breaker) list.push({ from: groups[side] || outRow, to: btn, on: true, over: true });
		});
		tree.append(winners);
		if (lagWire && breaker) lagWire.downAt = groups[breaker] || winCard[breaker];
		if (!breaker) list.length = 0;   // no line until who broke is known, as on the stage
		body.append(tree);
		// A snooker frame's points (UV, 18 Dec: "a manual score input which
		// will be total points in a frame"): a number box under each player,
		// the site's stepper. Kept once both are in, or both emptied; the
		// winner has more, as the database checks (tdc_record_frame)
		if (TDCMatchDef.sportOf(rules).totals && done && f.result_event !== 'default') body.append(pointsRow());
		function pointsRow() {
			const row = div('mv-frame-points');
			row.setAttribute('role', 'group');
			row.setAttribute('aria-label', 'Points in frame ' + no);
			const box = {};
			['home', 'away'].forEach((side, k) => {
				const cell = div('mv-frame-pts');
				const input = document.createElement('input');
				input.type = 'number';
				input.min = '0';
				input.max = '200';
				input.step = '1';
				input.inputMode = 'numeric';
				input.id = 'mv-frame-pts-' + side + '-' + no;
				input.value = f[side + '_points'] == null ? '' : String(f[side + '_points']);
				input.setAttribute('aria-label', names[side] + ': points in frame ' + no);
				input.disabled = !canEdit;
				input.addEventListener('change', keep);
				cell.append(input);
				box[side] = input;
				if (k === 0) row.append(cell, div('mv-frame-pts-label', 'Points'));
				else row.append(cell);
			});
			// Refused: both boxes red, as the score boxes turn (TDCSquares), and
			// kept as typed so the other can be put right
			const wrong = (words) => { row.classList.add('is-wrong'); say(words); };
			function keep() {
				const read = (side) => (box[side].value.trim() === '' ? null : Number(box[side].value));
				const home = read('home'), away = read('away');
				if (home === null && away === null) { row.classList.remove('is-wrong'); if (f.home_points != null) edit('points', null); return; }
				if (home === null || away === null) { wrong('Both players’ points, or neither.'); return; }
				if (![home, away].every((v) => Number.isInteger(v) && v >= 0 && v <= 200)) { wrong('A frame’s points are from 0 to 200.'); return; }
				if (f.winner_side === 'home' ? home <= away : away <= home) { wrong('The winner of a frame has more points.'); return; }
				row.classList.remove('is-wrong');
				say('');
				if (home === f.home_points && away === f.away_points) return;
				edit('points', { home, away });
			}
			return row;
		}
		// Abandoned, a card of its own under them
		const ab = f.status === 'abandoned';
		const abandon = button('mg-break mv-frame-abandon' + (ab ? ' is-on' : ''), 'Abandoned', () => { if (!ab) edit('result', 'abandoned'); });
		abandon.setAttribute('aria-pressed', ab ? 'true' : 'false');
		abandon.disabled = !canEdit;
		body.append(abandon);
		if (tracked) {
			// Who broke, set by hand or by the rule
			const back = button('mg-break mv-frame-back', 'Back to the rule', () => edit('break_side', 'auto'));
			back.disabled = !canEdit || !f.break_side_manual;
			body.append(back, hint(f.break_side_manual
				? 'Who broke was set by hand, so the break rule leaves it alone.'
				: `Who broke follows "${BREAK_DETERMINATION[rules.break_determination]}". Changing it here fixes it in place.`));
		}
		// The lines, once the card is on the screen, again when it changes size
		requestAnimationFrame(() => drawWires(svg, list));
		if (wiresSeen) wiresSeen.disconnect();
		wiresSeen = new ResizeObserver(() => requestAnimationFrame(() => drawWires(svg, list)));
		wiresSeen.observe(tree);
		return body;
	}

	return { body, lostBy, resultsFor, shownByRules, drawWires, SPECIALS };
})();
