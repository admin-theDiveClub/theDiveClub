// The new parts on /sandbox/ (docs/design/new-ui.md §3, chunk P1; scripts/
// parts/, drawn by scripts/sandbox-parts.js), each in its own card with
// made-up data. Signed out; nothing reaches a database.
//
//   Squares as a picker: under every win condition (race to, best of, fixed,
//     timed, free play) a tap sets the score, a tap on the last filled square
//     steps back, a drag sets it and stops at what can be reached, the number
//     shows in a bubble over the finger while it is down and fades after; the
//     box beside the row follows; a typed number the bounds cannot take turns
//     the box red, says why, and is put back when the box is left; a frame
//     won green, draft or published (UV, 9 Dec); W/O as a chip
//   Squares as a meter: each size, the bar past 64, a tap the caller's
//   The night strip: its five states, the chosen night, a second tap, a match
//     dragged onto a night
//   The range calendar: the days between shaded, a dot on each night, a night
//     skipped and brought back (the strip following), the night of the week
//     and every 2 weeks
//   The hour bar: a closing dragged across midnight, an opening dragged past
//   the closing (the morning, 8 Dec), the arrow keys, Closed, a
//     second stretch; the week strip, a day's bar on a card and kept on Save
//   The podium; the four trees (Breaks, Timing, Approval, Lineups) and Who
//     meets whom; the person screen's three sections; the message pill
//   Tap the winner (P9, 8 Dec): the live look (the picture in a ring, chips
//     under the frame, tap again to clear): a frame won, who broke, a special
//     win set and cleared, one that no longer fits who broke made a plain
//     win, the winner taken back; the lag changed but never cleared; a frame
//     nobody may change. Then each other choice of its look: the name, the
//     half, a hold for the special wins, the slide to undo
//   The event card (ui-list 405): 1.618 times as tall as wide, the picture
//     the whole top half to the border, the type's square a knob in the
//     bottom-left corner; a tap opens its pop-up; a hold slides the line up
//     and opens nothing; a finger that moves is not a hold; each look of
//     letting go (drops, or stays until tapped)
//   Then every card again in the light theme.
//
// A finger is played by pointer events sent to the page (a part follows a
// drag on the window, so no real pointer is needed). Each card is pictured
// alone, without scrolling to it; a pop-up card as the screen shows it. No
// error is allowed (the pool-table banner's NaN, docs/STATUS.md §1a TP1, was
// fixed on 8 Dec; sandbox-index holds it).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s, root) => (root || document).querySelector(s);
const $$ = (s, root) => [...(root || document).querySelectorAll(s)];
const part = (key) => document.getElementById('mg-part-' + key);
const said = (key) => $('[data-said]', part(key)).textContent.trim();
const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const ptr = (type, el, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true }));
const down = (el, p) => ptr('pointerdown', el, p || mid(el));
const move = (p) => ptr('pointermove', window, p);
const up = (p) => ptr('pointerup', window, p);
// A score row, its box, its squares
const side = (i) => $$('#mg-part-picker .mg-sq-side')[i];
const row = (i) => $('.mg-sq-set', side(i));
const box = (i) => $('input[type=number]', side(i));
const score = (i) => Number(box(i).value);
const lit = (i) => $$('.mg-sq-box', row(i)).filter((b) => /is-(live|in|off)\\b/.test(b.className)).length;
const sq = (r, n) => r.children[n - 1];
const tap = async (r, n) => { const p = mid(sq(r, n)); down(r, p); up(p); await sleep(30); };
// A finger put down on square a and moved to square b, left down
const dragTo = async (r, a, b) => { down(r, mid(sq(r, a))); const d = Math.sign(b - a); for (let i = a; i !== b; i += d) { move(mid(sq(r, i + d))); await sleep(15); } };
const lift = async (r, n) => { up(mid(sq(r, n))); await sleep(30); };
const type = async (input, v) => { input.focus(); input.value = String(v); input.dispatchEvent(new Event('input', { bubbles: true })); await sleep(30); };
const leave = async (input) => { input.dispatchEvent(new Event('change', { bubbles: true })); input.blur(); await sleep(60); };
const wrong = (input) => input.closest('.mg-sq-num').classList.contains('is-wrong');
const rule = async (type) => { $('#mg-part-picker .mg-part-rules [data-rule=' + type + ']').click(); await sleep(80); };
const colour = (v) => { const p = document.createElement('span'); p.style.color = 'var(' + v + ')'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
// Tap the winner: its frame, the lag and the frame nobody may change; a side's
// ring, name and half; the cue balls; the chips under it; a look switched
const tw = (id) => $('#mg-tw-' + (id || 'frame'));
const twSide = (i, id) => $$('.mg-tw-side', tw(id))[i];
const twRing = (i, id) => $('.mg-tw-ring', twSide(i, id));
const twName = (i, id) => $('.mg-tw-name', twSide(i, id));
// Who broke: the site's three-stop switch between the sides (ui-list 176), read and tapped by its ends
const cueOf = (root, i) => { const sel = root && root.querySelector('select.mg-tw-lag'); if (!sel) return null; const w = sel.closest('.tdc-tri'), mid = sel.closest('.mg-tw-mid'); return { sel, wrap: w, closest: (s) => w.closest(s), click: () => { const r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + (i ? 2 : 0) * (r.width - r.height) / 2, clientY: r.top + r.height / 2 })); }, classList: { contains: (c) => (c === 'is-on' ? sel.value === (i ? 'R' : 'L') : mid.classList.contains(c)) } }; };
const twCue = (i) => cueOf(tw(), i);
const twChips = (id) => $$('.mg-tw-chips .mg-chip', tw(id));
const twChip = (words) => twChips().find((b) => b.textContent === words);
const twWon = (id) => $$('.mg-tw-side', tw(id)).map((x) => (x.classList.contains('is-won') ? 'W' : x.classList.contains('is-lost') ? 'L' : '-')).join('');
const twLook = async (v) => { $('#mg-part-winner [data-look="' + v + '"]').click(); await sleep(60); };
const press = async (el) => { el.click(); await sleep(40); };
`;
const js = (body) => '(async () => { ' + H + body + ' })()';
const shot = (key) => ({ of: '#mg-part-' + key });
const card = 'dialog.mg-card[open]';
const KEYS = ['meter', 'picker', 'calendar', 'nights', 'winner', 'hours', 'podium', 'tree-breaks', 'tree-timing', 'tree-approval', 'tree-lineups', 'person', 'message', 'event-card'];
// The event card: its cards, and a press held or let go on its lower half
const evPress = `
const evCards = () => $$('#mg-part-event-card .ev-card');
const evAt = (c, dx = 0) => { const r = c.getBoundingClientRect(); return { bubbles: true, button: 0, pointerId: 7, pointerType: 'touch', clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height * 0.7 }; };
const evDown = (c) => c.dispatchEvent(new PointerEvent('pointerdown', evAt(c)));
const evUp = (c) => { c.dispatchEvent(new PointerEvent('pointerup', evAt(c))); c.click(); };
`;

export default {
	path: '/sandbox/',
	as: ['signed-out'],
	ready: 'document.querySelector("#mg-part-message .mg-msg[data-shown]") != null && document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'every part has its card, none failed', eval: js(`
			const missing = ${JSON.stringify(KEYS)}.filter((k) => !part(k));
			if (missing.length) return 'no card for ' + missing.join(', ');
			const failed = $$('.mg-part [data-said]').map((s) => s.textContent).filter((t) => t.includes('TDC (Error)'));
			return failed.length ? failed.join(' | ') : null;`) },
		{ name: 'no part runs wider than the page', eval: js(`
			const edge = $('.mg-page').getBoundingClientRect();
			const out = $$('#mg-parts *').filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.right > edge.right + 1 || r.left < edge.left - 1) && !el.closest('.mg-sq-bubble'); });
			return out.length ? out.slice(0, 5).map((el) => el.tagName + '.' + String(el.className.baseVal ?? el.className)).join(' ; ') + ' run past the page' : null;`) },

		// ── Squares, as a meter ──
		{ name: 'meter: sizes by count, a bar past 64', eval: js(`
			const m = $$('#mg-part-meter .mg-sq-meter');
			const want = ['is-large', 'is-mid', 'is-small', 'is-bar'];
			for (let i = 0; i < 4; i++) if (!m[i].classList.contains(want[i])) return 'meter ' + (i + 1) + ' is not ' + want[i];
			if ($$('.mg-sq-box', m[0]).length !== 16 || $$('.mg-sq-box.is-in', m[0]).length !== 7 || $$('.mg-sq-box.is-waiting', m[0]).length !== 4 || $$('.mg-sq-box.is-free', m[0]).length !== 5) return 'the 16 are not 7 in, 4 waiting, 5 free';
			if ($$('.mg-sq-box', m[2]).length !== 64) return 'the 64 are not 64 squares';
			if ($$('.mg-sq-box', m[3]).length || $$('.mg-sq-seg', m[3]).length !== 3) return 'past 64 is not one bar of three parts';
			if (!$('.mg-sq-box.is-open', m[4])) return 'no dotted square for no limit';
			const big = m[0].querySelector('.mg-sq-box').getBoundingClientRect().width, small = m[2].querySelector('.mg-sq-box').getBoundingClientRect().width;
			if (!(big > small)) return 'the squares do not shrink as the count grows';
			if (getComputedStyle($('.mg-sq-box.is-in', m[0])).backgroundColor !== colour('--color-primary')) return 'an in square is not the site green';
			if (getComputedStyle($('.mg-sq-box.is-live', part('meter'))).backgroundColor !== colour('--color-warning')) return 'a live square is not the site yellow';
			m[0].click(); await sleep(50);
			return /a tap opens what is counted/.test(said('meter')) ? null : 'a tap on the row was not told to the caller: ' + said('meter');`), shot: shot('meter') },

		// ── Squares, as a picker: race to 5 ──
		{ name: 'race to 5: five squares a side, a frame won green', eval: js(`
			if (row(0).children.length !== 5 || row(1).children.length !== 5) return 'not five squares a side';
			if (score(0) !== 1 || lit(0) !== 1) return 'Bongani does not start on 1';
			if (!sq(row(0), 1).classList.contains('is-in')) return 'a frame won in a draft is not green';
			return row(0).getAttribute('aria-hidden') === 'true' && box(0).getAttribute('aria-label') === 'Bongani' ? null : 'the box is not the accessible control';`) },
		{ name: 'race to 5: a tap sets it, the box follows, the number over the finger', eval: js(`
			const r = row(0), p = mid(sq(r, 3));
			down(r, p);
			const b = $('.mg-sq-bubble', side(0));
			if (!b.hasAttribute('data-shown') || b.textContent !== '3') return 'no bubble saying 3 while the finger is down: "' + b.textContent + '"';
			const br = b.getBoundingClientRect(), s = sq(r, 3).getBoundingClientRect();
			if (!(br.bottom <= s.top) || Math.abs(br.left + br.width / 2 - (s.left + s.width / 2)) > 2) return 'the bubble is not over the square under the finger';
			up(p); await sleep(40);
			if (score(0) !== 3 || lit(0) !== 3) return 'a tap on the third square did not set 3 (box ' + score(0) + ', squares ' + lit(0) + ')';
			if (!b.hasAttribute('data-shown')) return 'the bubble went at once';
			await sleep(1100);
			return b.hasAttribute('data-shown') || getComputedStyle(b).opacity !== '0' ? 'the bubble did not fade after the finger lifted' : null;`) },
		{ name: 'race to 5: a tap on the last filled square steps back one', eval: js(`
			await tap(row(0), 3);
			return score(0) === 2 && lit(0) === 2 ? null : 'not stepped back to 2: ' + score(0);`) },
		{ name: 'race to 5: a drag, the bubble following it', eval: js(`
			const r = row(0);
			await dragTo(r, 2, 4);
			const b = $('.mg-sq-bubble', side(0));
			if (score(0) !== 4 || b.textContent !== '4' || !b.hasAttribute('data-shown')) return 'mid-drag: box ' + score(0) + ', bubble "' + b.textContent + '"';
			if (getComputedStyle(b).opacity === '0') return 'the bubble is not shown mid-drag';
			const br = b.getBoundingClientRect(), s = sq(r, 4).getBoundingClientRect();
			if (Math.abs(br.left + br.width / 2 - (s.left + s.width / 2)) > 2) return 'the bubble did not follow the finger';
			return null;`), shot: shot('picker') },
		{ name: 'race to 5: on to 5, and the other side cannot reach it', eval: js(`
			move(mid(sq(row(0), 5))); await sleep(20); await lift(row(0), 5);
			if (score(0) !== 5) return 'the drag did not reach 5: ' + score(0);
			if (!sq(row(1), 5).classList.contains('is-out')) return 'Thandi\\'s fifth square is not faded';
			await tap(row(1), 5);
			if (score(1) !== 0) return 'a tap on a square that cannot be reached changed the score to ' + score(1);
			if (said('picker') !== 'Only one side can reach 5') return 'not said why: ' + said('picker');
			await dragTo(row(1), 1, 5); await lift(row(1), 5);
			return score(1) === 4 ? null : 'a drag to the end did not stop at 4: ' + score(1);`) },
		{ name: 'race to 5: a typed number refused, said why, put back', eval: js(`
			const b = box(1);
			await type(b, 5);
			if (!wrong(b) || b.getAttribute('aria-invalid') !== 'true') return 'the box is not red';
			if (getComputedStyle(b).color !== colour('--color-error')) return 'the number is not the error red';
			if (said('picker') !== 'Only one side can reach 5') return 'not said why: ' + said('picker');
			if (lit(1) !== 4) return 'the squares took the refused number';
			await leave(b);
			if (b.value !== '4' || wrong(b)) return 'not put back to 4 when left: ' + b.value;
			await type(b, 9);
			if (said('picker') !== 'Race to 5: 5 at most') return 'over the race: ' + said('picker');
			await leave(b);
			if (b.value !== '4') return 'not put back after 9';
			await type(b, 2); await leave(b);
			return score(1) === 2 && lit(1) === 2 && !wrong(b) && /Thandi 2/.test(said('picker')) ? null : 'a good typed number was not taken: ' + b.value + ', ' + said('picker');`) },
		{ name: 'race to 5: Publish, every frame won green', eval: js(`
			$('#mg-part-picker .mg-part-publish').click(); await sleep(60);
			if ($$('.mg-sq-box.is-in', row(0)).length !== 5) return 'the winner is not green';
			if ($$('.mg-sq-box.is-in', row(1)).length !== 2) return 'the frames the loser won are not green';
			await tap(row(1), 3);
			return $$('.mg-sq-box.is-in', row(1)).length === 3 ? null : 'a change did not take';`) },
		{ name: 'race to 5: W/O as a chip by each name', eval: js(`
			const chips = $$('#mg-part-picker .mg-sq-side .mg-chip');
			if (chips.length !== 2 || chips[0].textContent !== 'W/O') return 'no W/O chip by each name';
			chips[1].click(); await sleep(50);
			if (!side(1).classList.contains('is-awarded') || !side(0).classList.contains('is-award') || !chips[1].classList.contains('is-on')) return 'the walkover does not show';
			chips[1].click(); await sleep(50);
			return side(0).classList.contains('is-award') ? 'the walkover was not undone' : null;`) },

		// ── Best of 5 ──
		{ name: 'best of 5: three a side, only one can reach 3', eval: js(`
			await rule('best_of');
			if (row(0).children.length !== 3 || row(1).children.length !== 3) return 'best of 5 is not three squares a side';
			await tap(row(0), 3);
			if (score(0) !== 3) return 'a tap did not set 3';
			if (!sq(row(1), 3).classList.contains('is-out')) return 'the other side\\'s third is not faded';
			await dragTo(row(1), 1, 3); await lift(row(1), 3);
			if (score(1) !== 2) return 'a drag did not stop at 2: ' + score(1);
			await type(box(1), 3);
			if (!wrong(box(1)) || said('picker') !== 'Only one side can reach 3') return 'typed 3: ' + said('picker');
			await leave(box(1));
			await type(box(1), 4);
			if (said('picker') !== 'Best of 5: 3 at most') return 'typed 4: ' + said('picker');
			await leave(box(1));
			return box(1).value === '2' ? null : 'not put back: ' + box(1).value;`) },

		// ── Fixed 6 ──
		{ name: 'fixed 6: the two together never pass 6', eval: js(`
			await rule('fixed_frames');
			if (row(0).children.length !== 6 || row(1).children.length !== 6) return 'fixed 6 is not six squares a side';
			if (score(0) !== 2) return 'Bongani does not start on 2';
			if (!sq(row(1), 5).classList.contains('is-out') || sq(row(1), 4).classList.contains('is-out')) return 'Thandi can reach other than 4';
			await dragTo(row(1), 1, 6); await lift(row(1), 6);
			if (score(1) !== 4) return 'a drag did not stop at 4: ' + score(1);
			if (!sq(row(0), 3).classList.contains('is-out')) return 'Bongani can go past 2 with Thandi on 4';
			await tap(row(1), 4);
			if (score(1) !== 3) return 'a tap on the last filled did not step back to 3';
			await type(box(1), 5);
			if (!wrong(box(1)) || said('picker') !== 'Fixed 6: 6 frames in all, and Bongani has 2') return 'typed 5: ' + said('picker');
			await leave(box(1));
			return box(1).value === '3' ? null : 'not put back: ' + box(1).value;`), shot: shot('picker') },

		// ── Timed ──
		{ name: 'timed, to 4: as a race to 4', eval: js(`
			await rule('timed');
			if (row(0).children.length !== 4) return 'not four squares';
			await dragTo(row(0), 1, 4); await lift(row(0), 4);
			if (score(0) !== 4) return 'a drag did not reach 4';
			await tap(row(1), 4);
			if (score(1) !== 0 || said('picker') !== 'Only one side can reach 4') return 'the other side reached 4: ' + said('picker');
			await type(box(1), 6);
			if (said('picker') !== 'Timed to 4: 4 at most') return 'typed 6: ' + said('picker');
			await leave(box(1));
			return box(1).value === '0' ? null : 'not put back';`) },

		// ── Free play ──
		{ name: 'free play: always one empty square past the higher score', eval: js(`
			await rule('free_play');
			if (row(0).children.length !== 2 || row(1).children.length !== 2) return 'not one square past the higher score (1)';
			if (!sq(row(0), 2).classList.contains('is-open')) return 'the square past is not dotted';
			await tap(row(0), 2);
			if (score(0) !== 2 || row(0).children.length !== 3 || row(1).children.length !== 3) return 'the rows did not grow with the score';
			await dragTo(row(1), 1, 3); await lift(row(1), 3);
			if (score(1) !== 3 || row(1).children.length !== 4) return 'a drag onto the dotted square did not take it';
			await type(box(0), 30); await leave(box(0));
			if (score(0) !== 30 || wrong(box(0))) return 'free play refused 30';
			if (row(0).children.length !== 31) return 'not 31 squares for 30';
			return side(0).querySelector('.mg-sq').classList.contains('is-mid') ? null : 'the squares did not shrink past 16';`) },

		// ── Plain pickers ──
		{ name: 'reserves: a typed number past the most, red, said why, put back', eval: js(`
			const b = $('#mg-pick-reserves');
			await type(b, 11);
			if (!wrong(b) || said('picker') !== 'Reserves: 10 at most') return 'typed 11: ' + said('picker');
			await leave(b);
			if (b.value !== '2' || wrong(b)) return 'not put back to 2: ' + b.value;
			const m = $('#mg-pick-meets');
			await type(m, 0);
			if (said('picker') !== 'Each pair meets: 1 at least') return 'typed 0: ' + said('picker');
			await leave(m);
			if (m.value !== '2') return 'Each pair meets not put back';
			const r = m.closest('.mg-sq-pick').querySelector('.mg-sq-set');
			await tap(r, 2); await tap(r, 1);
			if (m.value !== '1') return 'not stepped back to 1, then held at the least: ' + m.value;
			const k = $('#mg-part-picker [role=slider]');
			k.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			return k.getAttribute('aria-valuenow') === '3' ? null : 'with no box, the arrow keys did not move the row';`) },

		// ── The night strip ──
		{ name: 'night strip: thirteen nights, their five states, tonight chosen', eval: js(`
			const n = (c) => $$('#mg-part-nights .mg-night' + c).length;
			if (n('') !== 13) return n('') + ' nights, not 13';
			if (n('.is-played') !== 5 || n('.is-tonight') !== 1 || n('.is-next') !== 1 || n('.is-later') !== 5 || n('.is-skipped') !== 1) return 'states: ' + [n('.is-played'), n('.is-tonight'), n('.is-next'), n('.is-later'), n('.is-skipped')].join(', ');
			const css = (c) => getComputedStyle($('#mg-part-nights .mg-night' + c + ' .mg-sq-box'));
			if (css('.is-played').backgroundColor !== colour('--color-primary')) return 'played is not green';
			if (css('.is-tonight').backgroundColor !== colour('--color-warning')) return 'tonight is not yellow';
			if (css('.is-next').borderTopColor !== colour('--color-primary') || !(parseFloat(css('.is-next').borderTopWidth) > parseFloat(css('.is-later').borderTopWidth))) return 'next is not a heavy green outline';
			if (css('.is-skipped').borderTopStyle !== 'dotted') return 'skipped is not dotted';
			if (!$('#mg-part-nights .mg-night.is-tonight').classList.contains('is-chosen')) return 'tonight is not the chosen night';
			return css('.is-chosen').outlineColor === colour('--text-primary') ? null : 'the chosen night has no cream outline';`), shot: shot('nights') },
		{ name: 'night strip: a tap chooses, a second tap opens its card', eval: js(`
			const next = $('#mg-part-nights .mg-night.is-next');
			next.click(); await sleep(50);
			if (!$('#mg-part-nights .mg-night.is-next.is-chosen')) return 'the next night was not chosen';
			if (!/^The draw below shows /.test(said('nights'))) return 'choosing was not told: ' + said('nights');
			$('#mg-part-nights .mg-night.is-chosen').click(); await sleep(50);
			return /^The night’s card opens for /.test(said('nights')) ? null : 'a second tap was not told: ' + said('nights');`) },
		{ name: 'night strip: a match dragged onto a night', eval: js(`
			const m = $('#mg-part-nights .mg-part-drag'), to = $$('#mg-part-nights .mg-night.is-later')[2], p = mid(to);
			down(m); move({ x: p.x - 30, y: p.y }); move(p); await sleep(30);
			if (!to.classList.contains('is-drop')) return 'the night under the finger is not marked';
			up(p); await sleep(50);
			return /^Thabo v Lerato moved to /.test(said('nights')) && !$('#mg-part-nights .is-drop') ? null : 'the drop was not told: ' + said('nights');`) },

		// ── The range calendar ──
		{ name: 'calendar: the range shaded, a dot on each night', eval: js(`
			const c = part('calendar');
			if (!$$('td.is-between', c).length) return 'the days between are not shaded';
			const nights = $$('.cal-day.is-night', c);
			if (!nights.length || nights.some((b) => !b.querySelector('.mg-cal-dot'))) return 'a night has no dot';
			const days = new Set(nights.map((b) => new Date(b.dataset.day + 'T12:00').getDay()));
			if (days.size !== 1) return 'the nights are not all one day of the week';
			if (!/^12 nights · 1 skipped$/.test($('.mg-range-line', c).textContent)) return 'the count: ' + $('.mg-range-line', c).textContent;
			return $('.cal-today .cal-day.is-night', c) ? null : 'today is not a night';`), shot: shot('calendar') },
		{ name: 'calendar: a tap on a night skips it, the strip following; again brings it back', eval: js(`
			const c = part('calendar'), key = $('.cal-today .cal-day', c).dataset.day;
			$('.cal-today .cal-day', c).click(); await sleep(60);
			const b = $('.cal-day[data-day="' + key + '"]', c);
			if (!b.classList.contains('is-skipped')) return 'the night is not skipped';
			if (getComputedStyle($('.mg-cal-num', b)).textDecorationLine.indexOf('line-through') < 0) return 'a skipped night is not struck through';
			if ($('.mg-range-line', c).textContent !== '11 nights · 2 skipped') return 'the count: ' + $('.mg-range-line', c).textContent;
			if (!$('#mg-part-nights .mg-night[data-night="' + key + '"]').classList.contains('is-skipped')) return 'the night strip did not follow';
			return null;`), shot: shot('calendar') },
		{ name: 'calendar: brought back; another night of the week; every 2 weeks', eval: js(`
			const c = part('calendar'), key = $('.cal-today .cal-day', c).dataset.day;
			$('.cal-day[data-day="' + key + '"]', c).click(); await sleep(60);
			if ($('.cal-day[data-day="' + key + '"]', c).classList.contains('is-skipped')) return 'a second tap did not bring the night back';
			if ($$('#mg-part-nights .mg-night.is-skipped').length !== 1) return 'the strip kept it skipped';
			const before = $$('#mg-part-nights .mg-night').length;
			$('.mg-range-every [data-every="2"]', c).click(); await sleep(60);
			const after = $$('#mg-part-nights .mg-night').length;
			if (!(after < before) || after !== 7) return 'every 2 weeks: ' + after + ' nights from ' + before;
			$('.mg-range-every [data-every="1"]', c).click(); await sleep(60);
			const was = new Date($('.cal-day.is-night', c).dataset.day + 'T12:00').getDay();
			const other = $$('.mg-range-days [data-weekday]', c).find((b) => !b.classList.contains('is-on'));
			other.click(); await sleep(60);
			const now = new Date($('.cal-day.is-night', c).dataset.day + 'T12:00').getDay();
			if (now === was) return 'the dots did not move to the new night of the week';
			$$('.mg-range-days [data-weekday]', c).find((b) => (Number(b.dataset.weekday) + 1) % 7 === was).click(); await sleep(60);
			return $$('#mg-part-nights .mg-night').length === 13 ? null : 'not back to 13 nights';`) },
		{ name: 'calendar: the next month, and the date fields move an end', eval: js(`
			const c = part('calendar'), name = $('.cal-month-name', c).textContent;
			$('[data-step="1"]', c).click(); await sleep(50);
			if ($('.cal-month-name', c).textContent === name) return 'the arrow did not turn the month';
			$('[data-step="-1"]', c).click(); await sleep(50);
			const last = $('input[type=date][id$="-last"]', c), keep = last.value;
			const d = new Date(keep + 'T12:00'); d.setDate(d.getDate() - 7);
			const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
			last.value = k; last.dispatchEvent(new Event('input', { bubbles: true })); await sleep(60);
			if ($$('#mg-part-nights .mg-night').length !== 12) return 'the last night a week earlier did not drop a night';
			last.value = keep; last.dispatchEvent(new Event('input', { bubbles: true })); await sleep(60);
			$('[data-step="-1"]', c).click(); await sleep(30); $('[data-step="-1"]', c).click(); await sleep(30);
			for (let i = 0; i < 4 && !$('.cal-today', c); i++) { $('[data-step="1"]', c).click(); await sleep(30); }
			return $$('#mg-part-nights .mg-night').length === 13 && $('.cal-today', c) ? null : 'not back to 13 nights on this month';`) },

		// ── The hour bar and the week strip ──
		{ name: 'hour bar: noon to noon, its ticks, a handle at each end', eval: js(`
			const h = $('#mg-part-hours .mg-part-group + .mg-part-group .mg-hours');
			const t = $$('.mg-hours-ticks span', h).map((s) => s.textContent).join(' ');
			if (t !== '12 18 00 06 12') return 'the ticks: ' + t;
			const labels = $$('.mg-hours-label', h).map((l) => l.textContent).join(' ');
			return labels === '14:00 23:00' && $$('.mg-hours-fill', h).length === 1 ? null : 'the stretch: ' + labels;`) },
		{ name: 'hour bar: the closing dragged across midnight', eval: js(`
			const h = $('#mg-part-hours .mg-part-group + .mg-part-group .mg-hours'), track = $('.mg-hours-track', h).getBoundingClientRect();
			const at = (step) => ({ x: track.left + track.width * step / 48, y: track.top + track.height / 2 });
			down($('.mg-hours-handle.is-to', h));
			move(at(23)); await sleep(20);
			if ($('.mg-hours-handle.is-to .mg-hours-label', h).textContent !== '23:30') return 'half an hour on is not 23:30';
			move(at(24)); await sleep(20);
			if ($('.mg-hours-handle.is-to .mg-hours-label', h).textContent !== '00:00') return 'midnight is not 00:00';
			move(at(28)); await sleep(20); up(at(28)); await sleep(40);
			if ($('.mg-hours-handle.is-to .mg-hours-label', h).textContent !== '02:00') return 'past midnight is not 02:00: ' + $('.mg-hours-handle.is-to .mg-hours-label', h).textContent;
			if (said('hours') !== 'A day: 14:00 to 02:00.') return 'not told: ' + said('hours');
			const f = $('.mg-hours-fill', h).getBoundingClientRect();
			if (Math.abs(f.width - track.width * 24 / 48) > 1.5) return 'the green does not run from 14:00 to 02:00';
			const mid00 = track.left + track.width / 2;
			return f.left < mid00 && f.right > mid00 ? null : 'the stretch does not cross midnight';`), shot: shot('hours') },
		// The bar is a ring since 8 Dec (a venue's morning opening): the far end is
		// noon, and an opening dragged past the closing is the morning of the same
		// day, drawn at the bar's far end and carrying on from its near end.
		{ name: 'hour bar: an opening dragged past the closing is the morning; held at the far end; the arrow keys', eval: js(`
			const h = $('#mg-part-hours .mg-part-group + .mg-part-group .mg-hours'), track = $('.mg-hours-track', h).getBoundingClientRect();
			const at = (step) => ({ x: track.left + track.width * step / 48, y: track.top });
			down($('.mg-hours-handle.is-from', h)); move(at(44)); up(at(44)); await sleep(30);
			if (said('hours') !== 'A day: 10:00 to 02:00.') return 'the opening past the closing: ' + said('hours');
			if ($$('.mg-hours-fill', h).length !== 2) return 'a morning opening is not drawn at both ends of the bar';
			down($('.mg-hours-handle.is-from', h)); move(at(4)); up(at(4)); await sleep(30);
			if (said('hours') !== 'A day: 14:00 to 02:00.' || $$('.mg-hours-fill', h).length !== 1) return 'the opening back to the afternoon: ' + said('hours');
			down($('.mg-hours-handle.is-to', h)); move(at(60)); up(at(60)); await sleep(30);
			if ($('.mg-hours-handle.is-to .mg-hours-label', h).textContent !== '12:00') return 'the closing went past noon';
			const to = $('.mg-hours-handle.is-to', h);
			to.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await sleep(20);
			return $('.mg-hours-handle.is-to', h).getAttribute('aria-valuetext') === '11:30' && said('hours') === 'A day: 14:00 to 11:30.' ? null : 'the arrow key: ' + said('hours');`) },
		{ name: 'hour bar: Closed, and open again; a second stretch', eval: js(`
			const h = $('#mg-part-hours .mg-part-group + .mg-part-group .mg-hours'), shut = $('.mg-hours-closed', h);
			shut.click(); await sleep(40);
			if (!h.classList.contains('is-closed') || $$('.mg-hours-handle', h).length || said('hours') !== 'A day: closed.') return 'Closed: ' + said('hours');
			shut.click(); await sleep(40);
			if (h.classList.contains('is-closed') || said('hours') !== 'A day: 14:00 to 11:30.') return 'open again: ' + said('hours');
			$('.mg-hours-more', h).click(); await sleep(40);
			if ($$('.mg-hours-fill', h).length !== 2 || $$('.mg-hours-handle', h).length !== 4) return 'no second stretch';
			if (!/ and /.test(said('hours'))) return 'the second stretch was not told: ' + said('hours');
			const labels = $$('.mg-hours-label', h).map((l) => l.getBoundingClientRect());
			for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
				const a = labels[i], b = labels[j];
				if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) return 'two times sit on each other';
			}
			return null;`), shot: shot('hours') },
		{ name: 'week strip: seven days, Monday closed, a split day', eval: js(`
			const days = $$('#mg-part-hours .mg-week button.mg-week-day');
			if (days.length !== 7 || days[0].querySelector('.mg-week-name').textContent !== 'Mo') return 'not seven days from Monday';
			if (!days[0].classList.contains('is-closed') || !/Closed/.test(days[0].textContent)) return 'Monday is not closed';
			if ($$('.mg-hours-fill', days[6]).length !== 2) return 'Sunday is not two stretches';
			return days[4].getAttribute('aria-label') === 'Friday: 12:00 to 02:00' ? null : 'Friday reads: ' + days[4].getAttribute('aria-label');`) },
		{ name: 'week strip: a day opens its bar in a card, kept on Save', eval: js(`
			$$('#mg-part-hours .mg-week button.mg-week-day')[0].click(); await sleep(600);
			const c = $('${card}');
			if (!c || $('h2', c).textContent !== 'Monday') return 'Monday\\'s card did not open';
			if (!$('.mg-hours.is-closed', c)) return 'Monday\\'s bar is not closed';
			$('.mg-hours-closed', c).click(); await sleep(60);
			if ($$('.mg-hours-label', c).map((l) => l.textContent).join(' ') !== '14:00 02:00') return 'opening a closed day did not give 14:00 to 02:00';
			return null;`), shot: true },
		{ name: 'week strip: saved', eval: js(`
			$('${card} .mg-card-save').click(); await sleep(700);
			if ($('${card}')) return 'the card stayed open';
			const mon = $$('#mg-part-hours .mg-week button.mg-week-day')[0];
			return !mon.classList.contains('is-closed') && mon.getAttribute('aria-label') === 'Monday: 14:00 to 02:00' && said('hours') === 'Monday: 14:00 to 02:00.' ? null : 'Monday was not kept: ' + mon.getAttribute('aria-label');`) },

		// ── The podium ──
		{ name: 'podium: 2nd, 1st, 3rd, 4th, the rest, as steps, a stepper on each', eval: js(`
			const steps = $$('#mg-part-podium .mg-podium-step');
			if (steps.map((s) => $('.mg-podium-name', s).textContent).join(' · ') !== '2nd · 1st · 3rd · 4th · The rest') return 'the order: ' + steps.map((s) => $('.mg-podium-name', s).textContent).join(' · ');
			const tall = steps.map((s) => $('.mg-podium-block', s).getBoundingClientRect().height);
			if (!(tall[1] > tall[0] && tall[0] > tall[2] && tall[2] > tall[3] && tall[3] > tall[4])) return 'the steps do not stand as a podium: ' + tall.join(', ');
			const foot = steps.map((s) => Math.round($('.mg-podium-block', s).getBoundingClientRect().bottom));
			if (new Set(foot).size !== 1) return 'the steps do not stand on one line';
			if ($$('#mg-part-podium .tdc-stepper').length !== 5) return 'not a stepper on each step';
			const first = $('#mg-part-podium input[data-place="1"]');
			first.value = '12'; first.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
			return /^1st 12 · 2nd 7 · 3rd 5 · 4th 3 · the rest 1$/.test(said('podium')) ? null : 'not told: ' + said('podium');`), shot: shot('podium') },

		// ── The trees ──
		{ name: 'Breaks: who breaks next under Record who breaks, B&F needs the breaker under B&F', eval: js(`
			const t = part('tree-breaks'), key = (k) => $('.mg-break[data-key="' + k + '"]', t);
			const next = $$('.mg-break-wide[data-key=break_determination] button.mg-size', t);
			if (next.map((b) => b.textContent).join(' · ') !== 'Alternate · Winner Breaks · Loser Breaks · Pre-determined · Lag on each frame') return 'who breaks next: ' + next.map((b) => b.textContent).join(' · ');
			if (!next[1].classList.contains('is-on')) return 'Winner Breaks is not the one chosen';
			const col = key('break_finish').parentElement;
			if (!col.classList.contains('mg-break-col') || col.lastElementChild !== key('break_finish_requires_breaker')) return 'needs the breaker is not under B&F';
			const b = key('break_finish').getBoundingClientRect(), n = key('break_finish_requires_breaker').getBoundingClientRect();
			if (!(n.top > b.bottom) || Math.abs(n.left - b.left) > 1) return 'needs the breaker is not in B&F\\'s column';
			next[0].click(); await sleep(40);
			if (!next[0].classList.contains('is-on') || next[1].classList.contains('is-on') || said('tree-breaks') !== 'Who breaks next: Alternate.') return 'choosing Alternate: ' + said('tree-breaks');
			key('break_finish').click(); await sleep(40);
			if (!key('break_finish_requires_breaker').disabled) return 'needs the breaker stays open with B&F off';
			key('track_breaks').click(); await sleep(40);
			if (!next.every((x) => x.disabled) || !key('break_determination').classList.contains('is-shut') || !key('reverse_bf').disabled) return 'the cards under Record who breaks stay open with it off';
			key('track_breaks').click(); key('golden_break').click(); await sleep(40);
			return key('break_finish').classList.contains('is-on') && !key('break_finish_requires_breaker').disabled && getComputedStyle(key('golden_break')).borderTopColor === colour('--color-warning') ? null : 'GB did not bring B&F, or is not yellow';`), shot: shot('tree-breaks') },
		{ name: 'Timing: when time runs out under the match clock; the shot clock as built', eval: js(`
			const t = part('tree-timing'), key = (k) => $('.mg-break[data-key="' + k + '"]', t);
			const clock = $('input', key('max_match_minutes'));
			if (clock.value !== '45' || !key('max_match_minutes').classList.contains('is-on')) return 'the match clock does not start at 45, on';
			if (!key('te:finish_current_frame').classList.contains('is-on') || key('te:stop_immediately').classList.contains('is-on')) return 'Finish the current frame is not the one chosen';
			key('te:stop_immediately').click(); await sleep(40);
			if (!key('te:stop_immediately').classList.contains('is-on') || said('tree-timing') !== 'When time runs out: Stop play at once.') return 'choosing: ' + said('tree-timing');
			clock.value = '0'; clock.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
			if (!key('te:stop_immediately').disabled || key('max_match_minutes').classList.contains('is-on') || said('tree-timing') !== 'No match clock.') return 'with no clock: ' + said('tree-timing');
			clock.value = '700'; clock.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
			if (!/whole number from 0 to 600/.test(said('tree-timing'))) return 'a wrong clock not said: ' + said('tree-timing');
			clock.value = '60'; clock.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
			if ($$('.mg-break-num input', t).filter((i) => i !== clock).some((i) => !i.disabled)) return 'the shot clock\\'s numbers are open with it off';
			key('shot_clock_enabled').click(); await sleep(40);
			return $$('.mg-break-num input', t).every((i) => !i.disabled) ? null : 'the shot clock did not open its numbers';`), shot: shot('tree-timing') },
		{ name: 'Approval: the ladder, four drawn choices, the dispute window', eval: js(`
			const t = part('tree-approval'), key = (k) => $('.mg-break[data-key="' + k + '"]', t);
			const rungs = $$('.mg-sq-ladder .mg-sq-rung', t);
			if (rungs.map((r) => r.textContent).join(' · ') !== 'Players · Scorer · Referee · Director') return 'the ladder: ' + rungs.map((r) => r.textContent).join(' · ');
			const on = () => rungs.map((r) => (r.classList.contains('is-on') ? 1 : 0)).join('');
			if (on() !== '0111') return 'Scorer and above are not filled: ' + on();
			rungs[0].click(); await sleep(40);
			if (on() !== '1111') return 'a tap on Players did not fill every role: ' + on();
			rungs[2].click(); await sleep(40);
			if (on() !== '0011' || !/Referee and above/.test(said('tree-approval'))) return 'a tap on Referee: ' + on() + ', ' + said('tree-approval');
			const modes = $$('.mg-break-drawn', t);
			if (modes.length !== 4 || modes.some((m) => !m.querySelector('svg.mg-break-drawing'))) return 'not four drawn choices';
			if (!key('ap:dispute_window').classList.contains('is-on')) return 'Open to dispute is not the one chosen';
			const chips = $$('.mg-break-wide[data-key=dispute_window_hours] .mg-chip', t);
			if (chips.map((c) => c.textContent).join(' ') !== '1h 12h 24h 48h 7 days' || !chips[3].classList.contains('is-on')) return 'the window\\'s chips: ' + chips.map((c) => c.textContent).join(' ');
			chips[2].click(); await sleep(40);
			if (!chips[2].classList.contains('is-on') || !/\\(24 hours\\)/.test(said('tree-approval'))) return '24h: ' + said('tree-approval');
			key('ap:none').click(); await sleep(40);
			if (!key('dispute_window_hours').classList.contains('is-shut') || !chips.every((c) => c.disabled)) return 'the window stays open with no approval';
			key('ap:both').click(); await sleep(40);
			if (key('dispute_window_hours').classList.contains('is-shut')) return 'the window is shut for Window, then co-ordinator';
			key('referee_required').click(); await sleep(40);
			return key('referee_required').classList.contains('is-on') ? null : 'Referee at every match did not turn on';`), shot: shot('tree-approval') },
		{ name: 'Lineups: the cutoff as chips, strict order, Who meets whom on its own screen', eval: js(`
			const t = part('tree-lineups'), key = (k) => $('.mg-break[data-key="' + k + '"]', t);
			if (key('team_size').textContent !== '5 vs 5') return 'the team size: ' + key('team_size').textContent;
			const chips = $$('.mg-break-wide[data-key=lineup_cutoff_hours] .mg-chip', t);
			if (chips.map((c) => c.textContent).join(' · ') !== 'none · 1 h · 2 h · 1 day' || !chips[1].classList.contains('is-on')) return 'the cutoff\\'s chips: ' + chips.map((c) => c.textContent).join(' · ');
			chips[0].click(); await sleep(40);
			if (!chips[0].classList.contains('is-on') || !/^Lineup cutoff: none\\./.test(said('tree-lineups'))) return 'none: ' + said('tree-lineups');
			key('strict_frame_order').click(); await sleep(40);
			if (!key('strict_frame_order').classList.contains('is-on')) return 'strict order did not turn on';
			key('rotation').click(); await sleep(600);
			const c = $('${card}');
			if (!c || $('h2', c).textContent !== 'Who meets whom') return 'Who meets whom did not open its screen';
			const cell = (s, h) => $('.mg-rot-cell[data-session="' + s + '"][data-home="' + h + '"]', c);
			if ($$('.mg-rot-grid tbody tr', c).length !== 5 || cell(1, 1)) return 'not five sessions, the first the captains\\' own';
			if (cell(2, 1).textContent !== '2' || cell(2, 2).textContent !== '3') return 'the standard rotation is not one up a session';
			cell(2, 1).click(); await sleep(30);
			if (!cell(2, 1).classList.contains('is-on')) return 'the first cell tapped is not ringed';
			cell(2, 2).click(); await sleep(40);
			if (cell(2, 1).textContent !== '3' || cell(2, 2).textContent !== '2') return 'two cells in a session did not swap';
			return /^Your own table\\./.test($('.mg-rot-note', c).textContent) && key('rotation').classList.contains('is-on') ? null : 'the table is not marked your own';`), shot: true },
		{ name: 'Who meets whom: back to the standard rotation', eval: js(`
			const c = $('${card}');
			$('.mg-rot-reset', c).click(); await sleep(40);
			if (!/^The standard rotation\\./.test($('.mg-rot-note', c).textContent) || $('.mg-rot-cell[data-session="2"][data-home="1"]', c).textContent !== '2') return 'not back to the standard rotation';
			$('.cc-icon[aria-label=Close]', c).click(); await sleep(500);
			return $('${card}') ? 'the card stayed open' : null;`), shot: shot('tree-lineups') },

		// ── The person screen ──
		{ name: 'person screen: a section for each role, under its name', eval: js(`
			const p = part('person'), heads = $$('.mg-person-section .mg-person-head', p).map((h) => h.textContent).join(' · ');
			if (heads !== 'Director · Captain · Staff') return 'the sections: ' + heads;
			if (getComputedStyle($('.mg-person-head', p)).color !== colour('--text-muted')) return 'a section\\'s name is not grey';
			const d = $('[data-role=director]', p), c = $('[data-role=captain]', p), s = $('[data-role=staff]', p);
			if (!$('input[type=checkbox]', d) || $$('.mg-player-actions .btn', d).map((b) => b.textContent).join(' · ') !== 'Move to Interested · Withdraw · Suspend · Remove') return 'the Director\\'s controls: ' + $$('.mg-player-actions .btn', d).map((b) => b.textContent).join(' · ');
			if ($$('.mg-person-row-name', d).map((r) => r.textContent).join(' · ') !== 'Away until · Move to a team') return 'a league\\'s rows';
			if ($$('.mg-sq-box', c).length !== 7 || $$('.mg-sq-box.is-live', c).length !== 1 || !/Seat 3 of 5/.test(c.textContent)) return 'the Captain\\'s seats';
			if ($$('.mg-person-row-name', s).map((r) => r.textContent).join(' · ') !== 'Verify ID · Add or remove credits · Redeem a code · Link to an account · Their orders') return 'the Staff\\'s tools';
			$('[data-act=verify]', s).click(); await sleep(40);
			return /^Staff: verify\\./.test(said('person')) ? null : 'a tap was not told: ' + said('person');`), shot: shot('person') },

		// ── The message pill ──
		{ name: 'message pill: one line; a smaller line; buttons; nothing to say fades it', eval: js(`
			const m = part('message'), pill = $('.mg-msg', m), b = $$('.mg-part-row .btn', m);
			if (!pill.hasAttribute('data-shown') || $('.mg-msg-q', pill).textContent !== 'Who won the lag?') return 'the pill does not start with its line';
			// About's card (UV, 17 Dec): a green outline, cream words, the page's colour under them
			if (getComputedStyle(pill).color !== colour('--text-primary') || getComputedStyle(pill).backgroundColor !== colour('--bg-base') || getComputedStyle(pill).borderTopColor !== colour('--color-primary')) return 'the pill is not cream words in a green outline on the page\\'s colour';
			if (getComputedStyle($('.mg-msg-hint', pill)).display !== 'none') return 'an empty smaller line takes room';
			b[1].click(); await sleep(40);
			if ($('.mg-msg-hint', pill).textContent !== 'Three seasons from before you had an account.' || getComputedStyle($('.mg-msg-hint', pill)).color !== colour('--text-muted')) return 'the smaller line';
			b[2].click(); await sleep(40);
			if ($$('.mg-msg-row button', pill).map((x) => x.textContent).join(' · ') !== 'Yes · Not me') return 'the buttons';
			return null;`), shot: shot('message') },
		{ name: 'message pill: a button answers, the pill fades', eval: js(`
			const m = part('message'), pill = $('.mg-msg', m);
			$('.mg-msg-row button', pill).click(); await sleep(60);
			if (pill.hasAttribute('data-shown') || $('.mg-msg-row', pill).children.length) return 'the pill did not let go';
			if ($('.mg-msg-q', pill).textContent !== 'Is this you?') return 'the words went before the fade';
			await sleep(900);
			if (getComputedStyle(pill).visibility !== 'hidden' || getComputedStyle(pill).opacity !== '0') return 'the pill did not fade out';
			$$('.mg-part-row .btn', m)[0].click(); await sleep(40);
			return pill.hasAttribute('data-shown') && $('.mg-msg-q', pill).textContent === 'Who won the lag?' ? null : 'the pill did not come back';`) },

		// ── Tap the winner (new-ui.md §3.4) ──
		{ name: 'tap the winner: the live look is the picture, chips and tap again', eval: js(`
			const live = $$('#mg-part-winner [data-look].is-on').map((b) => b.dataset.look).join(' ');
			if (live !== 'tap:ring special:chips clear:again') return 'the chosen look is ' + live;
			if ($$('#mg-part-winner [data-look]').filter((b) => / · live$/.test(b.textContent)).map((b) => b.dataset.look).join(' ') !== live) return 'the live look is not marked on its chips';
			if (twRing(0).tagName !== 'BUTTON' || twName(0).tagName === 'BUTTON') return 'the ring is not what is tapped';
			if (twWon() !== '--' || twChips().length) return 'the frame does not start with no winner';
			return getComputedStyle(twRing(0)).borderTopColor === colour('--text-muted') ? null : 'an undecided ring is not grey';`) },
		{ name: 'tap the winner: a tap on the picture wins the frame', eval: js(`
			await press(twRing(0));
			if (twWon() !== 'WL' || twRing(0).getAttribute('aria-pressed') !== 'true') return 'Bongani is not the winner: ' + twWon();
			if (said('winner') !== 'Bongani won frame 3.') return 'not told: ' + said('winner');
			if (getComputedStyle(twRing(0)).borderTopColor !== colour('--color-primary')) return 'the winner\\'s ring is not green';
			if (getComputedStyle(twName(0)).color !== colour('--color-primary') || getComputedStyle(twName(1)).color !== colour('--text-muted')) return 'the names are not green and grey';
			if (twChips().length) return 'special wins offered before anyone is down as breaking';
			return twCue(0).classList.contains('is-asked') && twCue(1).classList.contains('is-asked') ? null : 'a frame won with no lag does not ask for it';`) },
		{ name: 'tap the winner: who broke, then the special wins that fit', eval: js(`
			await press(twCue(0));
			if (!twCue(0).classList.contains('is-on') || twCue(1).classList.contains('is-on') || said('winner') !== 'Bongani broke.') return 'the cue ball did not take: ' + said('winner');
			if (twCue(0).wrap.dataset.tone !== 'warning' || $('.mg-tw-cue', tw())) return 'who broke is not the site’s switch in the lag’s yellow';
			// The knob goes where the tap was: the page drew the frame again inside the change, and the switch was handed on
			for (let i = 0; i < 20 && twCue(0).wrap.dataset.at !== 'left'; i++) await new Promise((r) => setTimeout(r, 100));
			if (twCue(0).wrap.dataset.at !== 'left') return 'the switch’s knob did not go to the side tapped: ' + twCue(0).wrap.dataset.at;
			if (twChips().map((b) => b.textContent).join(' ') !== 'B&F GB') return 'the breaker who won is offered: ' + twChips().map((b) => b.textContent).join(' ');
			if ($('.mg-tw-chips', tw()).dataset.side !== 'left') return 'the chips are not under the winner';
			await press(twChip('B&F'));
			if (!twChip('B&F').classList.contains('is-on') || said('winner') !== 'Bongani won frame 3, a break and finish.') return 'the special win did not take: ' + said('winner');
			return getComputedStyle(twChip('B&F')).backgroundColor === colour('--color-primary') ? null : 'the chosen chip is not filled green';`), shot: shot('winner') },
		{ name: 'tap the winner: the chip again is a plain win; a special win that no longer fits who broke is too', eval: js(`
			await press(twChip('B&F'));
			if (twChips().some((b) => b.classList.contains('is-on')) || said('winner') !== 'Bongani won frame 3.' || twWon() !== 'WL') return 'the special win did not clear: ' + said('winner');
			await press(twChip('GB'));
			if (!twChip('GB').classList.contains('is-on')) return 'the golden break did not take';
			await press(twCue(1));
			if (twChips().map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(' ') !== 'rB&F') return 'with Thandi breaking Bongani is offered: ' + twChips().map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(' ');
			return twWon() === 'WL' ? null : 'moving the lag changed the winner';`) },
		{ name: 'tap the winner: the other player tapped takes the frame; the winner tapped again clears it', eval: js(`
			await press(twChip('rB&F'));
			await press(twRing(1));
			if (twWon() !== 'LW' || twChips().some((b) => b.classList.contains('is-on'))) return 'the frame did not go to Thandi as a plain win';
			if (twChips().map((b) => b.textContent).join(' ') !== 'B&F GB') return 'Thandi, who broke, is offered: ' + twChips().map((b) => b.textContent).join(' ');
			await press(twRing(1));
			if (twWon() !== '--' || twChips().length || said('winner') !== 'Frame 3: no winner.') return 'the winner was not taken back: ' + said('winner');
			return twCue(1).classList.contains('is-on') ? null : 'clearing the winner cleared who broke';`) },
		{ name: 'tap the winner: the lag in yellow, changed to the other player, never cleared', eval: js(`
			if (getComputedStyle(twRing(0, 'lag')).borderTopColor !== colour('--color-warning')) return 'a lag not yet in does not ask in yellow';
			if ($('.mg-tw-lag', tw('lag')) || !$('.mg-tw-v', tw('lag'))) return 'the lag has a switch of its own';
			await press(twRing(0, 'lag'));
			if (twWon('lag') !== 'WL' || said('winner') !== 'Bongani won the lag.') return 'the lag did not take: ' + said('winner');
			if (getComputedStyle(twRing(0, 'lag')).borderTopColor !== colour('--color-warning') || getComputedStyle(twName(0, 'lag')).color !== colour('--color-warning')) return 'the lag\\'s winner is not yellow';
			await press(twRing(0, 'lag'));
			if (twWon('lag') !== 'WL' || said('winner') !== 'The lag can be changed to the other player, not cleared.') return 'the lag was cleared, or the refusal not said: ' + said('winner');
			await press(twRing(1, 'lag'));
			return twWon('lag') === 'LW' && said('winner') === 'Thandi won the lag.' ? null : 'the lag did not change to Thandi';`) },
		{ name: 'tap the winner: a frame nobody may change says its special win on the ring', eval: js(`
			if ($$('button', tw('read')).some((b) => !b.disabled)) return 'a button can still be pressed';
			if (twWon('read') !== 'LW') return 'its winner is not shown';
			const mark = $('.mg-tw-mark', twSide(1, 'read'));
			if (mark.hidden || mark.textContent !== 'rB&F' || !$('.mg-tw-mark', twSide(0, 'read')).hidden) return 'the special win is not on the winner\\'s ring';
			if ($$('.mg-tw-chips .mg-chip', tw('read')).length) return 'chips are offered';
			const sw = $('select.mg-tw-lag', tw('read'));
			if (!sw || !sw.disabled || sw.value !== 'L' || getComputedStyle(sw.closest('.tdc-tri')).visibility !== 'visible') return 'who broke is not shown on a switch that cannot be moved';
			await press(twRing(0, 'read'));
			return twWon('read') === 'LW' ? null : 'a tap changed it';`) },
		{ name: 'tap the winner, the name: the name is the button', eval: js(`
			await twLook('tap:name');
			if (twName(0).tagName !== 'BUTTON' || twRing(0).tagName === 'BUTTON') return 'the name is not what is tapped';
			await press(twRing(0));
			if (twWon() !== '--') return 'the picture still takes the tap';
			await press(twName(0));
			if (twWon() !== 'WL' || said('winner') !== 'Bongani won frame 3.') return 'the name did not win the frame: ' + said('winner');
			if (getComputedStyle(twName(0)).borderTopColor !== colour('--color-primary')) return 'the winner\\'s name has no green line';
			await press(twName(0));
			return twWon() === '--' ? null : 'the name tapped again did not clear it';`), shot: shot('winner') },
		{ name: 'tap the winner, the half: the winner\'s half of the row, not what lies in it', eval: js(`
			await twLook('tap:half');
			if (twSide(1).getAttribute('role') !== 'button' || twSide(1).tabIndex !== 0) return 'the half is not a button';
			await press(twSide(1));
			if (twWon() !== 'LW' || said('winner') !== 'Thandi won frame 3.') return 'the half did not win the frame: ' + said('winner');
			await press(twCue(0));
			if (twWon() !== 'LW' || !twCue(0).classList.contains('is-on')) return 'a cue ball changed the winner, or did not take';
			twSide(0).focus();
			twSide(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(40);
			if (twWon() !== 'WL') return 'Enter on a half does not win it';
			if (getComputedStyle(twSide(0)).borderTopColor !== colour('--color-primary')) return 'the winner\\'s half has no green line';
			return null;`), shot: shot('winner') },
		{ name: 'tap the winner, a hold: the choices open on a hold, the one chosen marked on the ring', eval: js(`
			await twLook('tap:ring'); await twLook('special:hold');
			if (twWon() !== 'WL' || twChips().length) return 'chips show before a hold';
			const r = twRing(1);
			ptr('pointerdown', r, mid(r)); await sleep(600);
			if (twChips().map((b) => b.textContent).join(' ') !== 'Win rB&F') return 'a hold on Thandi, who did not break, offers: ' + twChips().map((b) => b.textContent).join(' ');
			ptr('pointerup', r, mid(r)); r.click(); await sleep(40);
			if (twWon() !== 'WL') return 'the hold was taken as a tap';
			await press(twChip('rB&F'));
			if (twWon() !== 'LW' || said('winner') !== 'Thandi won frame 3, a reverse break and finish.') return 'the choice did not take: ' + said('winner');
			const mark = $('.mg-tw-mark', twSide(1));
			if (twChips().length || mark.hidden || mark.textContent !== 'rB&F') return 'the choices stayed, or the ring is not marked';
			await press(twRing(0));
			return twWon() === 'WL' && $('.mg-tw-mark', twSide(0)).hidden ? null : 'a tap is not a plain win';`), shot: shot('winner') },
		{ name: 'tap the winner, the slide: a tap on the winner does nothing, the slide clears', eval: js(`
			await twLook('special:chips'); await twLook('clear:slide');
			const slide = $('.mg-tw-undo input[type=range]', tw());
			if (!slide || !slide.closest('.tdc-slide') || $('.tdc-slide-label', tw()).textContent !== 'Slide to clear frame 3') return 'no slide to undo under a frame with a winner';
			await press(twRing(0));
			if (twWon() !== 'WL' || !/slide to undo/.test(said('winner'))) return 'the winner tapped again cleared it, or said nothing: ' + said('winner');
			slide.value = slide.min; slide.dispatchEvent(new Event('change', { bubbles: true })); await sleep(60);
			if (twWon() !== '--' || said('winner') !== 'Frame 3: no winner.') return 'the slide did not clear it: ' + said('winner');
			if (!$('.mg-tw-undo', tw()).hidden) return 'the slide stays under a frame with no winner';
			if ($('.mg-tw-undo', tw('lag')).hidden === false) return 'the lag, never cleared, has a slide';
			await press(twRing(1));
			return twWon() === 'LW' ? null : 'the frame cannot be won again';`), shot: shot('winner') },
		{ name: 'tap the winner: back to the live look', eval: js(`
			await twLook('clear:again'); await press(twCue(1));
			return twChips().map((b) => b.textContent).join(' ') === 'B&F GB' ? null : 'the live look did not come back';`) },

		// ── The event card (ui-list 405) ──
		{ name: 'event card: 1.618 times as tall as wide, the picture 1.618 times the bottom, the square in the corner', eval: js(evPress + `
			const cards = evCards();
			if (cards.length !== 7) return cards.length + ' event cards';
			// The toggle on the same card: its handle and the icon in it
			const knob = $('#mg-part-event-card .mg-stops-switch .tdc-switch-knob').getBoundingClientRect();
			const knobIcon = $('#mg-part-event-card .mg-stops-switch .tdc-switch-knob svg').getBoundingClientRect();
			// The site's rule for an event's colour (TDCParts.eventState): finished green, not open yet or cancelled grey, the rest yellow
			const ruled = (status) => { const probe = document.createElement('span'); probe.style.color = 'var(' + ({ complete: '--color-primary', draft: '--text-muted', cancelled: '--text-muted' }[status] || '--color-warning') + ')'; document.body.append(probe); const v = getComputedStyle(probe).color; probe.remove(); return v; };
			const seen = new Set(cards.map((c) => ruled(c.dataset.status)));
			if (seen.size !== 3) return 'the sample events show ' + seen.size + ' of the three colours';
			for (const c of cards) {
				const r = c.getBoundingClientRect(), p = $('.ev-pic', c).getBoundingClientRect(), b = $('.ev-type', c).getBoundingClientRect(), panel = $('.ev-panel', c).getBoundingClientRect();
				const icon = $('.ev-type svg', c).getBoundingClientRect(), name = $('.ev-name', c).textContent;
				const inner = r.height - 2, top = p.height, bottom = inner - p.height;
				// 1.618 times as tall as wide at the least; taller where its name in full and every detail line need it (UV, 1 Jan 2027)
				if (r.height < 1.618 * r.width - 1) return name + ': ' + r.width + ' wide, ' + r.height + ' tall, shorter than its ratio';
				if ($('.ev-name', c).scrollHeight > $('.ev-name', c).clientHeight + 1) return name + ': the name is cut short, whatever the card\\'s height';
				// Breaks between words only: no hyphen, no word split; a word too wide steps the type down, to 70% (UV, 1 Jan 2027)
				const ns = getComputedStyle($('.ev-name', c)), nb = $('.ev-name', c).getBoundingClientRect(), small = parseFloat(ns.fontSize) / 14.4;
				if (ns.hyphens !== 'none' || ns.overflowWrap !== 'normal' || ns.wordBreak !== 'normal') return name + ': the name may break a word (' + ns.hyphens + ', ' + ns.overflowWrap + ', ' + ns.wordBreak + ')';
				const broken = $$('.ev-word', c).filter((w) => w.getBoundingClientRect().height > parseFloat(ns.lineHeight) * 1.5 || (w.getBoundingClientRect().right > nb.right + 1 && small > 0.7 + 0.01));   // at the floor (70%) a word is cut with an ellipsis, not broken
				if (broken.length) return name + ': a word is broken or too wide for its card: ' + broken.map((w) => w.textContent).join(', ') + ' at ' + ns.fontSize;
				if (Math.abs(p.top - r.top - 1) > 0.5 || Math.abs(p.left - r.left - 1) > 0.5 || Math.abs(r.right - 1 - p.right) > 0.5) return name + ': the picture does not reach the border';
				if (top / bottom > 1.618 + 0.01) return name + ': the picture is ' + (top / bottom).toFixed(3) + ' times the bottom, more than 1.618 (a card grows for its name, never shrinks the bottom)';
				if (Math.abs(p.height - p.width) > 1) return name + ': the picture is ' + p.width + ' by ' + p.height + ', not square';
				if (Math.abs(panel.top - p.bottom) > 1) return name + ': the bottom does not start where the picture ends';
				if (Math.abs(b.left - r.left - 1) > 0.5 || Math.abs(r.bottom - 1 - b.bottom) > 0.5) return name + ': the type square is not inside the bottom-left corner';
				if (Math.abs(b.width - knob.width) > 0.5 || Math.abs(b.height - knob.height) > 0.5) return name + ': the type square is ' + b.width + ', the toggle\\'s handle ' + knob.width;
				if (Math.abs(icon.width - knobIcon.width) > 0.5 || Math.abs(icon.height - knobIcon.height) > 0.5) return name + ': its icon is ' + icon.width + ', the handle\\'s ' + knobIcon.width;
				const t = $('.ev-type', c);
				const want = ruled(c.dataset.status);
				if (getComputedStyle(c).borderTopColor !== want) return name + ' (' + c.dataset.status + '): its border is ' + getComputedStyle(c).borderTopColor + ', the rule says ' + want;
				if (getComputedStyle(t).backgroundColor !== want) return name + ' (' + c.dataset.status + '): the type square is not filled in its status colour';
				if (getComputedStyle(t, '::before').backgroundImage.indexOf(want.replace(/\\s/g, ' ')) < 0 && getComputedStyle(t, '::before').backgroundImage.indexOf(want) < 0) return name + ': the curve into the border is not its status colour';
				for (const side of ['::before', '::after']) if (getComputedStyle(t, side).backgroundImage.indexOf('radial-gradient') < 0) return name + ': no curve into the border at ' + side;
				if (/Rushford/.test(getComputedStyle($('.ev-name', c)).fontFamily)) return name + ': in the display font (UV, 19 Dec: normal text for event names)';
				const nm = $('.ev-name', c), head = $('.ev-head', c).getBoundingClientRect(), words = nm.getBoundingClientRect();
				if (nm.scrollHeight > nm.clientHeight + 1 || words.top < head.top || words.bottom > head.bottom) return name + ': the name is cut short';
			}
			const empty = $('.ev-pic.is-empty', cards[6]);
			if (!empty || !$(':scope > svg', empty) || $('.tdc-shaped', empty)) return 'no picture: not a trophy alone, or a frame round it';
			const img = $('.ev-pic img', cards[0]);
			return img.complete && img.naturalWidth ? null : 'the first picture did not load';`), shot: shot('event-card') },
		{ name: 'event card: a tap opens its pop-up', eval: js(evPress + `
			evCards()[0].click(); await sleep(500);
			const dlg = $('${card}');
			if (!dlg || !dlg.textContent.includes('The Dive Club Open')) return 'no pop-up with its name';
			$('.cc-icon[aria-label=Close]', dlg).click(); await sleep(500);
			return said('event-card').startsWith('Tapped: The Dive Club Open') ? null : 'the tap said: ' + said('event-card');`) },
		{ name: 'event card: a quick press rises at once, drops and opens its pop-up', eval: js(evPress + `
			const c = evCards()[4], restsAt = $('.ev-panel', c).getBoundingClientRect().top;
			evDown(c); await sleep(40);
			if (!c.classList.contains('is-up') || !($('.ev-panel', c).getBoundingClientRect().top < restsAt - 1)) return 'the bottom did not start up as the finger landed';
			await sleep(60); evUp(c); await sleep(450);
			if (c.classList.contains('is-up')) return 'a tap left it up';
			const dlg = $('${card}');
			if (!dlg || !dlg.textContent.includes('Padel Americano Ladder')) return 'a quick press opened no pop-up';
			$('.cc-icon[aria-label=Close]', dlg).click(); await sleep(500);
			return null;`) },
		{ name: 'event card: held, the line slides up', eval: js(evPress + `
			const c = evCards()[1], grid = c.parentElement, before = evCards().map((x) => Math.round(x.getBoundingClientRect().height)), gridH = grid.getBoundingClientRect().height, belowTop = evCards()[4].getBoundingClientRect().top, own = c.getBoundingClientRect().height;
			evDown(c); await sleep(700);
			if (!c.classList.contains('is-up')) return 'held, the line did not slide up';
			// It rises over its neighbours: theirs, the row and the row below keep their places (UV, 1 Jan 2027)
			const after = evCards().map((x) => Math.round(x.getBoundingClientRect().height));
			if (before.some((h, i) => i !== 1 && h !== after[i])) return 'a neighbour changed height while the card was held: ' + before.join() + ' then ' + after.join();
			if (Math.abs(grid.getBoundingClientRect().height - gridH) > 1 || Math.abs(evCards()[4].getBoundingClientRect().top - belowTop) > 1) return 'the row moved what is under it: the grid ' + gridH + ' then ' + grid.getBoundingClientRect().height;
			if (c.getBoundingClientRect().height <= own + 1) return 'held, the card did not grow for its details';
			if (Number(getComputedStyle(c).zIndex) < 1 || getComputedStyle(c).boxShadow === 'none') return 'held, it is not raised over its neighbours';
			const r = c.getBoundingClientRect(), panel = $('.ev-panel', c).getBoundingClientRect();
			if (Math.abs(panel.top - r.top - 1) > 1) return 'the bottom half does not fill the card';
			if (getComputedStyle($('.ev-details', c)).opacity !== '1') return 'the details do not show';
			const detBox = $('.ev-details', c).getBoundingClientRect(), lastLine = $('.ev-details', c).lastElementChild.getBoundingClientRect();
			const nm = $('.ev-name', c).getBoundingClientRect(), hd = $('.ev-head', c).getBoundingClientRect();
			if (nm.top < hd.top - 0.5 || nm.bottom > hd.bottom + 0.5) return 'up, the name is cut short';
			return lastLine.bottom <= detBox.bottom + 0.5 ? null : 'up, the last detail is cut off: its foot ' + lastLine.bottom.toFixed(1) + ', the details end ' + detBox.bottom.toFixed(1) + ', ' + $('.ev-details', c).children.length + ' lines, the card ' + r.height.toFixed(1) + ' tall';`), shot: shot('event-card') },
		{ name: 'event card: let go, it drops and opens nothing', eval: js(evPress + `
			const c = evCards()[1]; evUp(c); await sleep(450);
			if (c.classList.contains('is-up')) return 'let go, it stays up';
			return $('${card}') ? 'a hold opened the pop-up' : null;`) },
		{ name: 'event card: a finger that moves is not a hold', eval: js(evPress + `
			const c = evCards()[2]; evDown(c); c.dispatchEvent(new PointerEvent('pointermove', evAt(c, 30))); await sleep(600);
			const rose = c.classList.contains('is-up'); c.dispatchEvent(new PointerEvent('pointercancel', evAt(c, 30))); await sleep(350);
			return rose ? 'a scroll slid the line up' : null;`) },
		{ name: 'event card: Stays up until tapped', eval: js(evPress + `
			$('#mg-part-event-card .mg-stops-stop[data-stop=stay]').click(); await sleep(80);
			const c = evCards()[3]; evDown(c); await sleep(700); evUp(c); await sleep(450);
			if (!c.classList.contains('is-up')) return 'let go, it dropped';
			return $('${card}') ? 'a hold opened the pop-up' : null;`), shot: shot('event-card') },
		{ name: 'event card: a tap drops it, then a tap opens', eval: js(evPress + `
			const c = evCards()[3]; c.click(); await sleep(450);
			if (c.classList.contains('is-up')) return 'a tap did not drop it';
			if ($('${card}')) return 'the tap that dropped it opened the pop-up too';
			c.click(); await sleep(500);
			const dlg = $('${card}');
			if (!dlg) return 'a tap on it down opened nothing';
			$('.cc-icon[aria-label=Close]', dlg).click(); await sleep(500);
			$('#mg-part-event-card .mg-stops-stop[data-stop=drop]').click(); await sleep(80);
			return null;`) },

		// ── Both themes ──
		{ name: 'the light theme: the parts take its colours', eval: js(`
			const dark = { green: colour('--color-primary'), yellow: colour('--color-warning'), page: colour('--bg-base') };
			document.documentElement.setAttribute('data-theme', 'light'); await sleep(400);
			const light = { green: colour('--color-primary'), yellow: colour('--color-warning'), page: colour('--bg-base') };
			if (light.green === dark.green || light.page === dark.page) return 'the theme did not change';
			if (getComputedStyle($('#mg-part-meter .mg-sq-box.is-in')).backgroundColor !== light.green) return 'a square kept the dark theme\\'s green';
			if (getComputedStyle($('#mg-part-nights .mg-night.is-tonight .mg-sq-box')).backgroundColor !== light.yellow) return 'tonight kept the dark theme\\'s yellow';
			if (getComputedStyle($('#mg-part-hours .mg-hours-fill')).backgroundColor !== light.green) return 'the hours kept the dark theme\\'s green';
			if (getComputedStyle($('#mg-part-message .mg-msg')).backgroundColor !== light.page) return 'the pill kept the dark theme\\'s page colour';
			return getComputedStyle($('#mg-part-tree-approval .mg-break.is-on')).borderTopColor === light.green ? null : 'a tree\\'s card kept the dark theme\\'s green';`) },
		...KEYS.map((k) => ({ name: 'light ' + k, shot: shot(k) })),
		{ name: 'back to the dark theme', eval: js(`document.documentElement.setAttribute('data-theme', ''); await sleep(200); return null;`) }
	]
};
