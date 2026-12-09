// Tap the winner (docs/design/new-ui.md §3.4; in-place-editing.md §2, "Tap the
// winner"): one of two sides chosen by a tap on it, as the yellow pill asks
// for the lag. A frame's result (green) or a lag (yellow); the special wins
// the page says fit as small chips under the frame once there is a winner;
// a second, smaller question on the same row, who broke, as the site's
// three-stop switch between the two sides (UV, 8 Dec: "The lag should be a
// toggle like we had before but in the site style": the cue ball in the
// lag's yellow; left, nobody, right). It takes the place of the team
// scorecard's W switch and the match page's menu to correct a frame.
//
// UV, 6 Dec: "Tap the winner needs some work", with no notes given, so its
// look is three choices a page (or the sandbox's switches) may set, and one
// constant, LOOK below, is what every live page uses (Claude's default:
// DECISIONS 8 Dec; new-ui.md §9.13):
//   tap      ring: the picture in a ring · name: the player's name ·
//            half: the winner's half of the row
//   special  chips: under the frame once a winner is tapped ·
//            hold: a hold on a side opens the choices, the one chosen marked
//            on the ring
//   clear    again: tap the winner again · slide: a slide to undo under the
//            frame, as the stage has it
//
// Nothing here belongs to one page: data in, callbacks out, and no rule of
// the game. Which special wins fit, who may enter a frame and what a change
// writes are the page's. Load after tdc.js and ring-status.js (the cue
// ball); the slide and the lag's switch are the site's own (tdc-controls.js). Styles: parts.css,
// .mg-tw*.
//
//   TDCWinner.frame({
//       sides: [{ key, name, pic, sub, head, badge, extra, empty }, { … }],   left first; extra: the
//                                    page's own control laid over the name (a reserve's list);
//                                    head: a short grey label on the picture's outer side (a
//                                    position, H1)
//       value, special,              who won (a side's key, or null), and how
//       specials: (key) => [{ key, words, said }],   what fits that side now
//       extras: [{ key, words, said, on }], onExtra(key),   chips that are not a winner's
//       tone: 'win' | 'lag',         green, or the lag's yellow
//       said: (name) => words,       a side's label ("Thabo won the frame")
//       lag: { value, clear, asked, edited, said, key, onChange(key | null), onRefuse(why) },
//                                    key: what tells this switch from the page's others (a frame's
//                                    number), so it is handed on through a redraw (tdc-controls.js)
//       win: { key, letter, icon, icons, specials },   who won as a switch too (UV, 9 Dec: "I
//                                    see the win toggle is missing"): the site's three-stop switch
//                                    in the tone's green, under the lag's, kept with the tap on the
//                                    ring; key as the lag's, what hands it on through a redraw.
//                                    The frame switches (UV, 9 Dec: "Show special wins and lag label
//                                    inside the toggles like we had on the scorecard before the UI
//                                    update"): letter, written in its track at each end (W); icon,
//                                    its knob's (w); specials: true, the special wins that fit each
//                                    side are stops beyond that end (each special's icon and letter,
//                                    icons naming them all), in place of the chips. The lag's letter
//                                    is lag.letter (L)
//       clear: true,                 may the answer be taken back
//       words: { key: words },       a special win's mark where specials() no longer lists it
//       disabled, edited, label, slideLabel, noDots, look,   disabled when made: the ring is no
//                                    button, so a picture in it keeps its own tap (a profile)
//       onChange(value, special, el), onRefuse(why)   why: 'fixed' | 'slide'
//   el, last in onChange and onExtra, is the control that was pressed: a
//   page that saves at once serves its dots on it (TDC.writer's dots), so
//   they do not depend on the control outliving the page's redraw. The
//   lag's switch serves its own, as every switch does.
//   }) → { el, value, special, set({ value, special, disabled, edited, lag }) }
//   TDCWinner.LOOK            the look the live pages use
//   TDCWinner.TAPS, SPECIALS, CLEARS   every choice, for the sandbox's switches
const TDCWinner = (() => {
	'use strict';
	const AREA = 'Winner';

	const TAPS = ['ring', 'name', 'half'], SPECIALS = ['chips', 'hold'], CLEARS = ['again', 'slide'];
	// The one constant (new-ui.md §3.4): the look every live page draws.
	// Claude's default until UV chooses on /sandbox/ (Tap the winner's card)
	const LOOK = Object.freeze({ tap: 'ring', special: 'chips', clear: 'again' });
	let made = 0;   // the lag switches made with no key of the page's own
	const HOLD_MS = 450;   // a finger kept on a side this long opens its choices (special: 'hold')

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const pressed = (b, on) => b.setAttribute('aria-pressed', on ? 'true' : 'false');

	function lookOf(given) {
		const look = Object.assign({}, LOOK, given || {});
		if (!TAPS.includes(look.tap)) throw new Error('tap the winner has no "' + look.tap + '" to tap.');
		if (!SPECIALS.includes(look.special)) throw new Error('tap the winner has no "' + look.special + '" for the special wins.');
		if (!CLEARS.includes(look.clear)) throw new Error('tap the winner has no "' + look.clear + '" to clear with.');
		return look;
	}

	function frame(opts) {
		const look = lookOf(opts.look);
		const sides = opts.sides || [];
		if (sides.length !== 2) throw new Error('tap the winner needs its two sides.');
		const keys = sides.map((s, i) => (s.key != null ? s.key : i ? 'away' : 'home'));
		const tone = opts.tone === 'lag' ? 'lag' : 'win';
		const said = opts.said || ((name) => name + (tone === 'lag' ? ' won the lag' : ' won the frame'));
		const mayClear = opts.clear !== false;
		const st = {
			value: opts.value != null ? opts.value : null,
			special: opts.special || null,
			disabled: !!opts.disabled,
			edited: !!opts.edited,
			lag: opts.lag ? Object.assign({ value: null, clear: true, asked: false, edited: false }, opts.lag) : null,
			win: opts.win ? Object.assign({}, opts.win) : null,
			stops: '',   // the win's switch's stops as drawn (winSwitch), to draw it again when they change
			held: null   // the side whose choices a hold has opened
		};

		const root = node('div', 'mg-tw');
		root.dataset.tap = look.tap;
		root.dataset.tone = tone;
		root.setAttribute('role', 'group');
		if (opts.label) root.setAttribute('aria-label', opts.label);

		// A side: its ring (the picture), then its name with what the page puts
		// under it. What is tapped is the ring, the name or the whole half
		const hits = [], sideEls = [], marks = [];
		sides.forEach((s, i) => {
			const side = node('div', 'mg-tw-side ' + (i ? 'is-right' : 'is-left'));
			// A frame nobody here may change has no button for a ring, so the
			// picture in it can still be the page's own way somewhere (a profile)
			const fixed = look.tap === 'ring' && !!opts.disabled;
			const ring = node(look.tap === 'ring' && !fixed ? 'button' : 'span', 'mg-tw-ring');
			const pic = node('span', 'mg-tw-pic');
			if (s.pic) pic.append(s.pic); else pic.classList.add('is-empty');
			const mark = node('span', 'mg-tw-mark');   // the special win chosen, where no chip says it
			mark.hidden = true;
			ring.append(pic, mark);
			const who = node('span', 'mg-tw-who');
			const name = node(look.tap === 'name' ? 'button' : 'span', 'mg-tw-name' + (s.empty ? ' is-empty' : ''), s.name);
			who.append(name);
			if (s.badge) who.append(node('span', 'badge mg-tw-badge', s.badge));
			let sub = null;
			if (s.sub != null && s.sub !== '') { sub = node('span', 'mg-tw-sub'); sub.append(s.sub); who.append(sub); }
			// The page's own control (a reserve's list) lies over the name; where
			// the name is what is tapped, over the line under it
			if (s.extra) {
				const x = node('span', 'mg-tw-extra');
				x.append(s.extra);
				let under = who;
				if (look.tap !== 'ring') { if (!sub) { sub = node('span', 'mg-tw-sub', s.extraWords || 'Change'); who.append(sub); } under = sub; }
				under.append(x);
				under.classList.add('has-extra');
			}
			// A label on the picture's outer side (UV, 9 Dec: "keep the labels on
			// the outside of player pics"; parts.css, .has-heads)
			if (s.head != null && s.head !== '') { side.append(node('span', 'mg-tw-head', s.head)); root.classList.add('has-heads'); }
			side.append(ring, who);
			const hit = look.tap === 'ring' ? ring : look.tap === 'name' ? name : side;
			if (hit.tagName === 'BUTTON') { hit.type = 'button'; if (opts.noDots) hit.dataset.noDots = ''; }
			else if (!fixed) { hit.setAttribute('role', 'button'); hit.classList.add('mg-tw-hit'); }
			if (!fixed) hit.setAttribute('aria-label', said(s.name));
			hits.push(hit); sideEls.push(side); marks.push(mark);
			if (!fixed) wire(hit, i);
		});

		// Between them: who broke (a second, smaller question), the site's
		// three-stop switch with the cue ball in the lag's yellow: left for the
		// left side, right for the right, the middle for nobody (UV, 8 Dec).
		// Or nothing but a "v"
		const mid = node('div', 'mg-tw-mid');
		let lagSel = null;
		if (st.lag) {
			const lagSaid = st.lag.said || ((name) => name + ' won the lag');
			lagSel = node('select', 'mg-tw-lag');
			lagSel.dataset.control = 'tri';
			lagSel.dataset.icon = 'cue';
			lagSel.dataset.tone = 'warning';
			// What the site's controls know this switch by through a redraw (triKey)
			lagSel.dataset.action = 'tw-lag';
			// With no key from the page, one of its own: two switches must never share one
			lagSel.dataset.frame = st.lag.key != null ? String(st.lag.key) : 'tw' + (++made);
			if (st.lag.letter) lagSel.dataset.letter = st.lag.letter;   // in its track at each end (the frame switches)
			lagSel.setAttribute('aria-label', (opts.label ? opts.label + ': ' : '') + 'who won the lag');
			lagSel.append(new Option(lagSaid(sides[0].name), 'L'), new Option('Nobody', ''), new Option(lagSaid(sides[1].name), 'R'));
			lagSel.value = st.lag.value === keys[0] ? 'L' : st.lag.value === keys[1] ? 'R' : '';
			// Heard on what holds the switch, not on the select: the switch's own
			// listeners (tdc-controls.js) must run first, as a page that draws
			// again inside onChange hands the switch to its new select at once
			const heard = lagSel;
			mid.addEventListener('change', (e) => { if (e.target === heard) tapLag(heard.value === 'L' ? 0 : heard.value === 'R' ? 1 : -1); });
			mid.append(lagSel);
			mid.classList.add('has-lag');
			if (typeof TDCControls !== 'undefined' && TDCControls.scan) TDCControls.scan(mid);
			else TDC.error(AREA, 'the lag\'s switch needs the site\'s controls (tdc-controls.js).');
		} else if (!st.win) {
			mid.append(node('span', 'mg-tw-v', 'v'));
			mid.firstChild.setAttribute('aria-hidden', 'true');
		}
		// Who won, as a switch too (UV, 9 Dec): left for the left side, right
		// for the right, the middle for nobody yet; the same answer as the tap
		// on a ring, each moving the other. In a box of its own, so what the
		// middle says of the lag (asked, changed) never marks it
		// With specials, the special wins that fit each side are stops beyond
		// its end, outward in the page's order, the knob wearing their icons
		// there (the scorecard's W as it was, 19 Nov to 8 Dec): a stop's
		// value is its side and the special ("L:golden_break"). The stops
		// change with the lag, and the switch is then made again under the
		// same key, so the site's controls grow its track from the old one
		let winSel = null, winBox = null;
		const inSwitch = !!(st.win && st.win.specials);   // the special wins are the switch's stops, not chips
		const fitsOf = (key) => (key != null && opts.specials ? opts.specials(key) || [] : []);
		function winSwitch() {
			const sel = node('select', 'mg-tw-win-switch');
			sel.dataset.control = 'tri';
			sel.dataset.action = 'tw-win';
			sel.dataset.frame = st.win.key != null ? String(st.win.key) : 'tw' + (++made);
			if (st.win.letter) sel.dataset.letter = st.win.letter;
			if (st.win.icon) sel.dataset.icon = st.win.icon;
			if (st.win.icons) sel.dataset.icons = st.win.icons;
			sel.setAttribute('aria-label', (opts.label ? opts.label + ': ' : '') + 'who won');
			const stop = (i, o) => {
				const opt = new Option(sides[i].name + ' ' + (o.said || o.words), (i ? 'R' : 'L') + ':' + o.key);
				if (o.icon) opt.dataset.icon = o.icon;
				if (o.letter) opt.dataset.letter = o.letter;
				return opt;
			};
			const l = inSwitch ? fitsOf(keys[0]) : [], r = inSwitch ? fitsOf(keys[1]) : [];
			sel.append(...l.slice().reverse().map((o) => stop(0, o)), new Option(said(sides[0].name), 'L'), new Option('Nobody yet', ''),
				new Option(said(sides[1].name), 'R'), ...r.map((o) => stop(1, o)));
			st.stops = [...sel.options].map((o) => o.value).join('|');
			sel.value = winValue(sel);
			return sel;
		}
		// What the switch shows: the winner's end, or the special's stop beyond it where it has one
		function winValue(sel) {
			const at = keys.indexOf(st.value);
			if (at < 0) return '';
			const end = at ? 'R' : 'L', special = st.special ? end + ':' + st.special : null;
			return special && [...sel.options].some((o) => o.value === special) ? special : end;
		}
		if (st.win) {
			winBox = node('span', 'mg-tw-win');
			winSel = winSwitch();
			winBox.addEventListener('change', (e) => { if (e.target === winSel) tapWin(winSel.value); });
			winBox.append(winSel);
			mid.append(winBox);
			mid.classList.add('has-win');
			if (typeof TDCControls !== 'undefined' && TDCControls.scan) TDCControls.scan(winBox);
			else TDC.error(AREA, 'the win’s switch needs the site’s controls (tdc-controls.js).');
		}
		const chipsBox = node('div', 'mg-chips mg-tw-chips');
		const extrasBox = node('div', 'mg-chips mg-tw-extras');
		const undoBox = node('div', 'mg-tw-undo');
		root.append(sideEls[0], mid, sideEls[1], chipsBox, extrasBox, undoBox);

		function wire(hit, i) {
			let timer = null, swallow = false;
			// The click that ends a hold is not a tap; one that never comes (the finger slid off) is forgotten
			const stop = () => { clearTimeout(timer); timer = null; if (swallow) setTimeout(() => { swallow = false; }, 0); };
			// Not the page's own things inside a tapped half (a reserve's list, the lag's switch)
			const own = (e) => !e.target.closest('.mg-tw-extra, .tdc-tri, select, a, input');
			hit.addEventListener('click', (e) => {
				if (!own(e)) return;
				if (swallow) { swallow = false; return; }
				tap(i, hit);
			});
			if (hit.tagName !== 'BUTTON') {
				hit.addEventListener('keydown', (e) => {
					if (e.target !== hit || (e.key !== 'Enter' && e.key !== ' ')) return;
					e.preventDefault();
					tap(i, hit);
				});
			}
			if (look.special !== 'hold') return;
			hit.addEventListener('pointerdown', (e) => {
				if (st.disabled || e.button > 0 || !own(e)) return;
				stop();
				swallow = false;
				timer = setTimeout(() => { timer = null; swallow = true; st.held = keys[i]; draw(); }, HOLD_MS);
			});
			for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) hit.addEventListener(ev, stop);
			hit.addEventListener('contextmenu', (e) => { if (!st.disabled) e.preventDefault(); });   // a long press is the hold, not the phone's menu
		}

		const refuse = (why) => { if (opts.onRefuse) opts.onRefuse(why); };
		function change(value, special, el) {
			st.value = value;
			st.special = special || null;
			st.held = null;
			draw();
			if (opts.onChange) opts.onChange(st.value, st.special, el && el.isConnected ? el : null);
		}
		function tap(i, el) {
			if (st.disabled) return;
			const key = keys[i];
			if (st.value !== key) { change(key, null, el); return; }
			// The winner tapped again: the answer taken back, where it may be
			if (!mayClear) { refuse('fixed'); return; }
			if (look.clear !== 'again') { refuse('slide'); return; }
			change(null, null, el);
		}
		// The win's switch moved: as a tap on that side's ring; the middle
		// clears, where the answer may be taken back (else it goes back, and
		// the page says why). The switch serves its own dots, so no control
		// is handed to the page
		function tapWin(v) {
			if (st.disabled) { draw(); return; }
			const [end, special] = v ? v.split(':') : [null, null];
			const key = end === 'L' ? keys[0] : end === 'R' ? keys[1] : null;
			if (key === st.value && (special || null) === (st.special || null)) { draw(); return; }
			if (key == null && !mayClear) { draw(); refuse('fixed'); return; }
			change(key, special || null, null);
		}
		// The switch moved: i its side, or -1 for the middle. One that may not
		// be cleared goes back to where it was, and the page says why
		function tapLag(i) {
			if (!st.lag) return;
			const key = i < 0 ? null : keys[i];
			if (st.disabled || key === st.lag.value) { draw(); return; }
			if (key == null && st.lag.clear === false) { draw(); if (st.lag.onRefuse) st.lag.onRefuse('fixed'); return; }
			st.lag.value = key;
			draw();
			if (st.lag.onChange) st.lag.onChange(st.lag.value);
		}

		// A chip is kept across redraws by what it is (id), never made again:
		// the one just pressed stays on the page, where the dots of the save it
		// set off can find it (tdc-controls.js), and keeps the keyboard's place
		const kept = new Map();
		const chip = (id, words, on, label, act) => {
			let b = kept.get(id);
			if (!b) {
				b = node('button', 'mg-chip');
				b.type = 'button';
				if (opts.noDots) b.dataset.noDots = '';
				b.addEventListener('click', () => b.tdcAct(b));
				kept.set(id, b);
			}
			if (b.textContent !== words) b.textContent = words;
			b.classList.toggle('is-on', !!on);
			if (label) b.setAttribute('aria-label', label);
			pressed(b, !!on);
			b.tdcAct = act;
			return b;
		};
		const lay = (box, list) => {
			if (list.length !== box.children.length || list.some((b, i) => box.children[i] !== b)) box.replaceChildren(...list);
			box.hidden = !list.length;
		};
		// A choice made on a hold puts the choices away, the chip pressed with
		// them: the side takes its place, for the dots and the keyboard
		const choose = (at, value, special, b) => {
			if (look.special === 'hold') hits[at].focus({ preventScroll: true });
			change(value, special, look.special === 'hold' ? hits[at] : b);
		};
		let listening = false;
		function away(e) {
			if (root.isConnected && root.contains(e.target)) return;
			st.held = null;
			if (root.isConnected) draw();
			else { listening = false; document.removeEventListener('pointerdown', away); }
		}
		function draw() {
			root.classList.toggle('is-disabled', st.disabled);
			root.classList.toggle('is-edited', st.edited);
			root.dataset.value = st.value == null ? '' : String(st.value);
			const fits = (key) => (key != null && opts.specials ? opts.specials(key) || [] : []);
			sides.forEach((s, i) => {
				const won = st.value === keys[i];
				sideEls[i].classList.toggle('is-won', won);
				sideEls[i].classList.toggle('is-lost', st.value != null && !won);
				if (hits[i].tagName === 'BUTTON') hits[i].disabled = st.disabled;
				else if (!hits[i].hasAttribute('role')) return;   // nothing to press: said on the group below
				else { hits[i].tabIndex = st.disabled ? -1 : 0; hits[i].setAttribute('aria-disabled', st.disabled ? 'true' : 'false'); }
				pressed(hits[i], won);
			});
			// Where nothing can be pressed, the group says how the frame stands
			if (st.disabled) {
				const at = keys.indexOf(st.value);
				const how = at < 0 ? '' : said(sides[at].name) + (st.special && opts.words && opts.words[st.special] ? ', ' + opts.words[st.special] : '');
				root.setAttribute('aria-label', [opts.label, how].filter(Boolean).join(': '));
			} else if (opts.label) root.setAttribute('aria-label', opts.label);
			else root.removeAttribute('aria-label');
			if (lagSel) {
				const want = st.lag.value === keys[0] ? 'L' : st.lag.value === keys[1] ? 'R' : '';
				if (lagSel.value !== want) lagSel.value = want;
				if (lagSel.disabled !== st.disabled) lagSel.disabled = st.disabled;
				mid.classList.toggle('is-asked', !!st.lag.asked && st.lag.value == null && !st.disabled);
				mid.classList.toggle('is-edited', !!st.lag.edited && st.lag.value != null);
				mid.classList.toggle('is-blank', st.disabled && st.lag.value == null);   // nobody down and nothing to change: no switch
				mid.classList.toggle('is-set', st.lag.value != null);   // the whole switch filled (parts.css)
			}
			if (winSel) {
				const l = inSwitch ? fitsOf(keys[0]) : [], r = inSwitch ? fitsOf(keys[1]) : [];
				const stops = [...l.slice().reverse().map((o) => 'L:' + o.key), 'L', '', 'R', ...r.map((o) => 'R:' + o.key)].join('|');
				if (stops !== st.stops) {
					const was = winSel.closest('.tdc-tri') || winSel;
					winSel = winSwitch();
					winSel.disabled = st.disabled;
					was.replaceWith(winSel);
					if (typeof TDCControls !== 'undefined' && TDCControls.scan) TDCControls.scan(winBox);
				}
				const want = winValue(winSel);
				if (winSel.value !== want) winSel.value = want;
				if (winSel.disabled !== st.disabled) winSel.disabled = st.disabled;
				winBox.classList.toggle('is-edited', st.edited && st.value != null);
				winBox.classList.toggle('is-blank', st.disabled && st.value == null);
				winBox.classList.toggle('is-set', st.value != null);
			}

			// The special wins: chips under the frame for the winner's side, or,
			// under 'hold', for the side held, with the plain win first
			const forSide = look.special === 'hold' ? st.held : st.value;
			const offered = st.disabled || inSwitch ? [] : fits(forSide);
			const chips = [];
			if (offered.length) {
				const at = keys.indexOf(forSide), name = sides[at].name;
				if (look.special === 'hold') chips.push(chip(forSide + '|', 'Win', st.value === forSide && !st.special, said(name), (b) => choose(at, forSide, null, b)));
				for (const o of offered) {
					const on = st.value === forSide && st.special === o.key;
					// A chip chosen tapped again is a plain win (chips); under hold it stays chosen
					chips.push(chip(forSide + '|' + o.key, o.words, on, name + ': ' + (o.said || o.words), (b) => choose(at, forSide, on && look.special === 'chips' ? null : o.key, b)));
				}
				chipsBox.dataset.side = at ? 'right' : 'left';
			} else if (st.held != null) st.held = null;   // nothing to choose: the hold was a tap that did nothing
			lay(chipsBox, chips);
			// What is not a winner's (a frame abandoned), on a row of its own
			lay(extrasBox, (st.disabled ? [] : opts.extras || []).map((x) => chip('extra|' + x.key, x.words, !!x.on, x.said || x.words, (b) => { if (opts.onExtra) opts.onExtra(x.key, b); })));
			// A tap anywhere else puts a hold's choices away
			if ((st.held != null) !== listening) {
				listening = !listening;
				document[listening ? 'addEventListener' : 'removeEventListener']('pointerdown', away);
			}

			// The special win said on the ring wherever no chip says it: under
			// 'hold', and for anyone who may not change the frame
			sides.forEach((s, i) => {
				const o = st.value === keys[i] && st.special ? (fits(keys[i]).find((x) => x.key === st.special) || (opts.words && opts.words[st.special] ? { words: opts.words[st.special] } : null)) : null;
				const show = !!o && !inSwitch && (look.special === 'hold' || st.disabled);
				marks[i].hidden = !show;
				marks[i].textContent = show ? o.words : '';
			});

			// Slide to undo, as the stage has it (clear: 'slide')
			const slide = look.clear === 'slide' && mayClear && !st.disabled && st.value != null;
			undoBox.hidden = !slide;
			if (!slide) undoBox.replaceChildren();
			else if (!undoBox.firstChild) {
				const input = node('input');
				input.type = 'range';
				input.min = '0';
				input.max = '100';
				input.dataset.control = 'slide';
				input.dataset.tone = 'error';
				input.dataset.label = opts.slideLabel || 'Slide to clear';
				input.addEventListener('change', () => { if (Number(input.value) <= Number(input.min)) change(null, null, null); });
				undoBox.append(input);
				if (typeof TDCControls !== 'undefined' && TDCControls.scan) TDCControls.scan(undoBox);
				else TDC.error(AREA, 'the slide to undo needs the site\'s controls (tdc-controls.js).');
			}
		}

		draw();
		return {
			el: root,
			get value() { return st.value; },
			get special() { return st.special; },
			set(next) {
				for (const k of ['value', 'special', 'disabled', 'edited']) if (k in next) st[k] = k === 'disabled' || k === 'edited' ? !!next[k] : next[k];
				if (next.lag && st.lag) Object.assign(st.lag, next.lag);
				draw();
			}
		};
	}

	return { frame, LOOK, TAPS, SPECIALS, CLEARS };
})();
