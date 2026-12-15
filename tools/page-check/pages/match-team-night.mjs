// A team night played through on the match page (docs/design/new-ui.md §6,
// P6): the night's scorecard, which was /leagues/card/ and is now /match/?m=
// for a team match. On the local copy, the seed's card league: Cue Tips
// (Players 01 to 04, Player 01 captain) at home to Pocket Aces (Players 06 to
// 09, Player 06 captain), teams of three. One story across the visitors, in
// this order, each step doing its part only if it is still to do, so a second
// width (or a second run) checks what the first left:
//   director    first, before a lineup is locked: runs the league and is on
//               neither team, so the Lock pill is worded for them ("You see
//               both"; 8 Dec). Looks only.
//   player6     the away captain, by the OLD address (it forwards): the lineup
//               as ordered rows with the positions as squares, the home side
//               face down, a player moved by the handle's arrow key, Lock on
//               the yellow pill. The home side stays face down.
//   player      the home captain: the away side face down though it is locked
//               (the blind exchange), Lock; both lineups open; then the
//               frames by tap the winner (new-ui.md §3.4, P9; parts/winner.js,
//               where the L and W switches were): the first frame's lag on its
//               cue ball, its winner by a tap on the picture, a special win
//               set on its chip and cleared, the winner taken back and given
//               again; then every frame but the third to the home side.
//   player6     again: the third frame to the away side (the session scored
//               by both captains), then the second, which the home captain
//               entered, changed to the away side: the frame's line blue.
//   player      again: "Changed by Player 06" and a blue chip to accept it;
//               accepted; Sign on the signatures card.
//   director    runs the league: signs for the away side on the signatures card;
//               the card is agreed; Head to head / By session on the icon
//               switch; the changelog folded.
//   player2     plays for the home side: reads the finished card, 7 : 2. What
//               the card has to say is on the message pill at the foot of
//               the screen, never at the foot of the card (8 Dec): a refusal
//               stays until OK, an error of the site's own keeps its name as
//               the line, a plain message goes by itself.
//   player12    in neither team: reads it.
//   signed out  is asked to sign in.
// The page's own questions (Lock this lineup? Sign this card?) are answered yes.

const sleepJs = 'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));';
const onCard = { name: 'the scorecard on the match page', eval: `location.pathname === '/match/' && !document.getElementById('team-card').hidden && document.getElementById('match-page').hidden ? null : 'the card is not shown on /match/: ' + location.pathname`, wait: 800 };
// A captain setting their own side: the new drawing, then a move by the arrow key
const setting = (side) => `(async () => {
	${sleepJs}
	const lock = document.getElementById('lock-btn');
	if (lock.hidden) return null;   // locked on an earlier run
	// The yellow pill the last thing on the card, not fixed at the foot (UV, 9 Dec: "rather than as a constant pop-up")
	const end = document.getElementById('tc-end');
	if (end.hidden || !lock.closest('#tc-end .tc-lock')) return 'Lock is not at the end of the card';
	if (lock.closest('.tc-pill')) return 'Lock is still on a pill';
	if (!(document.getElementById('sign-panel').compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'the yellow pill is not at the end of the card';
	if (getComputedStyle(end).position === 'fixed' || getComputedStyle(end.querySelector('.tc-lock')).position === 'fixed') return 'the yellow pill is fixed to the screen';
	if (!document.getElementById('tc-foot').hidden) return 'something is fixed at the foot with nothing said';
	if (!document.getElementById('tc-end-msg').hasAttribute('data-shown')) return 'no line over the yellow pill';
	let box = document.querySelector('.lu-team.is-managing');
	if (!box || box.dataset.side !== '${side}') return 'not setting the ${side} side';
	if (box.querySelectorAll('.tc-drag:not(:disabled)').length < 3) return 'the rows have no handles';
	if (box.querySelectorAll('tr.lu-order-row .tc-sq').length < 3) return 'the positions are not squares';
	if (!box.querySelector('.tc-meter .mg-sq-meter')) return 'no squares meter over the lineup';
	if (box.querySelector('.lu-move')) return 'the arrows pill is still drawn';
	const other = document.querySelector('.lu-team:not(.is-managing)');
	if (!other.classList.contains('is-facedown')) return 'the other side is not face down';
	if ([...other.querySelectorAll('.lu-row-sc .sd-name')].some((td) => td.textContent.trim() !== '–')) return 'a name shows on the face-down side';
	const first = box.querySelector('tr.lu-order-row').dataset.player;
	const h = box.querySelectorAll('.tc-drag:not(:disabled)')[1];
	h.focus();
	h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
	await sleep(500);
	box = document.querySelector('.lu-team.is-managing');
	return box.querySelector('tr.lu-order-row').dataset.player !== first ? null : 'the arrow key did not move the player';
})()`;
const lockIt = `(() => { const b = document.getElementById('lock-btn'); if (!b.hidden) b.click(); return null; })()`;
// Tap the winner on the scorecard: a frame of the sessions by its number, its
// two sides (home at the left), their rings and cue balls, the chips under it
const tw = `
	${sleepJs}
	const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(100); } return false; };
	const fr = (no) => document.querySelector('#session-list .mg-tw[data-frame="' + no + '"]');
	const frames = () => [...new Set([...document.querySelectorAll('#session-list .mg-tw[data-frame]')].map((x) => Number(x.dataset.frame)))].sort((a, b) => a - b);
	const at = (side) => (side === 'home' ? 0 : 1);
	const ring = (no, side) => fr(no).querySelectorAll('.mg-tw-side')[at(side)].querySelector('.mg-tw-ring');
	// The lag: the site's three-stop switch between the sides (ui-list 176), read and tapped by its ends
	const cueOf = (root, i) => { const sel = root && root.querySelector('select.mg-tw-lag'); if (!sel) return null; const w = sel.closest('.tdc-tri'), mid = sel.closest('.mg-tw-mid'); return { sel, wrap: w, closest: (s) => w.closest(s), click: () => { const r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + (i ? 2 : 0) * (r.width - r.height) / 2, clientY: r.top + r.height / 2 })); }, classList: { contains: (c) => (c === 'is-on' ? sel.value === (i ? 'R' : 'L') : mid.classList.contains(c)) } }; };
	const cue = (no, side) => cueOf(fr(no), at(side));
	// Who won as a switch too (UV, 9 Dec: "I see the win toggle is missing"): under the lag's, an end tapped
	const winSel = (no) => fr(no).querySelector('select.mg-tw-win-switch');
	// A stop of the win's switch by its value ("L", "R", "L:golden_break"), tapped where it is on the track
	const stopTap = (no, value) => { const sel = winSel(no), w = sel.closest('.tdc-tri'), list = [...sel.options], i = list.findIndex((o) => o.value === value); if (i < 0) return null; return { closest: (s) => w.closest(s), click: () => { const r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + (i / (list.length - 1)) * (r.width - r.height), clientY: r.top + r.height / 2 })); } }; };
	const winTap = (no, side) => () => stopTap(no, side === 'home' ? 'L' : 'R');
	// The letters written in a switch's track (the frame switches: L in the lag's, W and the special wins' in the win's)
	const letters = (sel) => [...sel.closest('.tdc-tri').querySelectorAll('.tdc-tri-stops i.is-letter')].map((i) => i.textContent);
	const won = (no) => fr(no).dataset.value;
	const lag = (no) => (cue(no, 'home').classList.contains('is-on') ? 'home' : cue(no, 'away').classList.contains('is-on') ? 'away' : '');
	// The special wins: stops on the win's switch beyond the winner's end (UV, 9 Dec, the frame switches), by their chip's words
	const WORD = { break_and_finish: 'B&F', golden_break: 'GB', reverse_break_and_finish: 'rB&F' }, ORDER = Object.keys(WORD);
	const endOf = (no) => (won(no) === 'home' ? 'L' : won(no) === 'away' ? 'R' : null);
	const chips = (no) => (endOf(no) ? [...winSel(no).options].map((o) => o.value).filter((v) => v.startsWith(endOf(no) + ':')).map((v) => v.split(':')[1]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((k) => WORD[k]) : []);
	const chip = (no, words) => stopTap(no, endOf(no) + ':' + ORDER.find((k) => WORD[k] === words));
	const chosen = (no) => { const v = winSel(no).value; return v.includes(':') ? WORD[v.split(':')[1]] : ''; };
	const open = () => frames().length > 0 && fr(frames()[0]).querySelector('button.mg-tw-ring:not(:disabled)') != null;   // the card can still be scored
	// A tap, then the save and the card read again. Its session is opened first
	// (a tap lands only on what is shown, and the save's dots go to what was
	// tapped), and what is tapped is found again after that wait: the card may
	// have been read and drawn again meanwhile, and a finger cannot press a row
	// that is no longer on the page
	const tap = async (find) => { const d = find().closest('details'); if (d && !d.open) { d.open = true; await sleep(450); } find().click(); await sleep(1100); };
	const colour = (v) => { const p = document.createElement('span'); p.style.color = 'var(' + v + ')'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
`;
// The home captain's first frame: the lag, the winner, a special win set and cleared
const firstFrame = `(async () => {
	${tw}
	if (document.querySelector('select[data-action=win], select[data-action=lag], .cs-toggles')) return 'the L and W switches are still drawn';
	if (document.querySelector('#session-list .cs-done-table')) return null;   // signed on an earlier run
	const all = frames();
	if (all.length !== 9) return 'the sessions do not hold nine frames to tap: ' + all.length;
	if (!open()) return null;   // signed on an earlier run
	const n = all[0];
	if (ring(n, 'home').tagName !== 'BUTTON' || fr(n).dataset.tap !== 'ring') return 'the picture in its ring is not what is tapped';
	if (lag(n) !== 'home') { await tap(() => cue(n, 'home')); }
	if (lag(n) !== 'home') return 'the lag did not go to the home side';
	if (!cue(n, 'home').wrap || cue(n, 'home').wrap.dataset.tone !== 'warning' || fr(n).querySelector('.mg-tw-cue')) return 'the lag is not the site’s switch in the lag’s yellow';
	if (won(n) !== 'home') { await tap(() => ring(n, 'home')); }
	if (won(n) !== 'home') return 'the frame did not go to the home side';
	if (getComputedStyle(ring(n, 'home')).borderTopColor !== colour('--color-primary')) return 'the winner\\'s ring is not green';
	if (!winSel(n) || winSel(n).value !== 'L') return 'the win\\'s switch does not follow the tap: ' + (winSel(n) ? '"' + winSel(n).value + '"' : 'none');
	if (winSel(n).closest('.tdc-tri').dataset.tone) return 'the win\\'s switch is not in the brand green';
	if (!(cue(n, 'home').wrap.compareDocumentPosition(winSel(n).closest('.tdc-tri')) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'the win\\'s switch is not under the lag\\'s';
	if (chips(n).join(' ') !== 'B&F GB') return 'the breaker who won is offered: ' + chips(n).join(' ');
	if (fr(n).querySelector('.mg-tw-chips .mg-chip')) return 'the special wins are still chips under the frame';
	if (letters(cue(n, 'home').sel).join(' ') !== 'L L') return 'the lag\\'s switch does not say L: ' + letters(cue(n, 'home').sel).join(' ');
	if (chosen(n)) { await tap(winTap(n, 'home')); }
	await tap(() => chip(n, 'B&F'));
	if (chosen(n) !== 'B&F' || won(n) !== 'home') return 'the break and finish was not kept: ' + document.getElementById('page-status').textContent;
	const said = letters(winSel(n)).join(' ');
	return /GB/.test(said) && /W/.test(said) ? null : 'the win\\'s switch does not say W and the special wins: ' + said;
})()`;
const specialCleared = `(async () => {
	${tw}
	if (!open()) return null;
	const n = frames()[0];
	if (chosen(n) !== 'B&F') return 'no break and finish to clear';
	// The lag moved to the other side: a break and finish no longer fits, so a plain win, and the other chip
	await tap(() => cue(n, 'away'));
	if (lag(n) !== 'away' || won(n) !== 'home' || chosen(n)) return 'the lag moved, and the frame is ' + won(n) + ' ' + chosen(n);
	if (chips(n).join(' ') !== 'rB&F') return 'with the away side breaking the home winner is offered: ' + chips(n).join(' ');
	await tap(() => chip(n, 'rB&F'));
	if (chosen(n) !== 'rB&F') return 'the reverse break and finish was not kept';
	// The plain win's stop (W) beside it: a plain win again
	await tap(winTap(n, 'home'));
	if (chosen(n) || won(n) !== 'home') return 'W did not leave a plain win';
	// The winner tapped again: no result, the lag kept; then given again
	await tap(() => ring(n, 'home'));
	if (won(n) !== '' || lag(n) !== 'away' || chips(n).length) return 'the winner tapped again did not clear the frame: ' + won(n);
	await tap(() => cue(n, 'home'));
	await tap(() => ring(n, 'home'));
	return won(n) === 'home' && lag(n) === 'home' ? null : 'the frame was not given again';
})()`;
// Every frame without a result, but the third, given to the home side
const playHome = `(async () => {
	${tw}
	if (!open()) return null;
	const all = frames(), left = all[2], bySwitch = all[all.length - 1];
	for (const n of all) {
		if (n === left || won(n)) continue;
		if (ring(n, 'home').disabled) return 'frame ' + n + ' cannot be entered';
		// The last by the win's switch, the rest by a tap on the picture
		if (n === bySwitch) {
			await tap(winTap(n, 'home'));
			if (won(n) !== 'home' || getComputedStyle(ring(n, 'home')).borderTopColor !== colour('--color-primary')) return 'the win\\'s switch did not give frame ' + n + ' to the home side: ' + document.getElementById('page-status').textContent;
			continue;
		}
		await tap(() => ring(n, 'home'));
		if (won(n) !== 'home') return 'frame ' + n + ' did not go to the home side: ' + document.getElementById('page-status').textContent;
	}
	// A frame won with nobody down for the lag asks for it
	const asks = all.find((n) => n !== left && n !== all[0] && won(n) && !lag(n));
	if (asks && !cue(asks, 'home').classList.contains('is-asked')) return 'a frame won with no lag does not ask for it';
	return null;
})()`;
// The away captain: the third frame, then the second (the home captain's) changed
const playAway = `(async () => {
	${tw}
	if (!open()) return null;
	const all = frames(), mine = all[2], theirs = all[1];
	if (!won(mine)) { await tap(() => ring(mine, 'away')); }
	if (won(mine) !== 'away') return 'the third frame did not go to the away side: ' + document.getElementById('page-status').textContent;
	if (won(theirs) !== 'away') { await tap(() => ring(theirs, 'away')); await sleep(600); }
	if (won(theirs) !== 'away') return 'the second frame was not changed: ' + document.getElementById('page-status').textContent;
	if (!fr(theirs).classList.contains('is-edited')) return null;   // accepted on an earlier run
	if (getComputedStyle(ring(theirs, 'away')).borderTopColor !== colour('--color-edited')) return 'a changed frame\\'s ring is not blue';
	const note = fr(theirs).parentElement.querySelector('.cs-change-note');
	if (!note || !/^Changed by /.test(note.textContent)) return 'nobody is named as changing it';
	return note.querySelector('.cs-accept') ? 'whoever changed it is offered its own change to accept' : null;
})()`;
// The home captain accepts the change
const accept = `(async () => {
	${tw}
	if (!open()) return null;
	const theirs = frames()[1];
	const row = () => fr(theirs).parentElement;
	const chipIn = () => row().querySelector('.cs-change-note button.cs-accept');
	if (!fr(theirs).classList.contains('is-edited')) return won(theirs) === 'away' ? null : 'the second frame is not the away side\\'s';
	if (!chipIn() || chipIn().textContent !== 'Accept the result') return 'no chip to accept the change: ' + (row().querySelector('.cs-change-note') || {}).textContent;
	if (!/^Changed by Player 06/.test(row().querySelector('.cs-change-note').textContent)) return 'the note does not say who changed it: ' + row().querySelector('.cs-change-note').textContent;
	if (getComputedStyle(chipIn()).color !== colour('--color-edited')) return 'the chip is not blue';
	await tap(() => chipIn());
	if (!(await until(() => !fr(theirs).classList.contains('is-edited') && !row().querySelector('.cs-change-note')))) return 'accepted, the blue line or the note stays: ' + document.getElementById('page-status').textContent;
	return won(theirs) === 'away' ? null : 'accepting changed the frame';
})()`;
const counted = `(() => {
	const h = document.getElementById('sum-home-score').textContent, a = document.getElementById('sum-away-score').textContent;
	return h === '7' && a === '2' ? null : 'the score says ' + h + ' : ' + a;
})()`;
const sign = (side) => `(() => { const b = document.getElementById('sign-${side}'); if (b.hidden) return null; if (!b.closest('#sign-panel .sf-buttons')) return 'Sign is not on the signatures card'; if (!document.getElementById('lock-row').hidden) return 'the yellow pill is offered at the signatures'; const ask = document.getElementById('sf-ask'); if (ask.hidden || !/Sign when the card is right/.test(ask.textContent)) return 'no line over the signatures card’s buttons'; b.click(); return null; })()`;
const reads = [
	onCard,
	{ name: 'the card read by somebody who cannot change it', eval: `(() => {
		if (!document.getElementById('tc-end').hidden && !document.getElementById('lock-row').hidden) return 'the yellow pill is offered';
		if (document.getElementById('sign-panel').hidden) return 'the result is not shown';
		if (document.querySelector('#session-list button.mg-tw-ring, #session-list .mg-tw-chips .mg-chip, .cs-accept')) return 'a frame can be tapped';
		const h = document.getElementById('sum-home-score').textContent, a = document.getElementById('sum-away-score').textContent;
		return h === '7' && a === '2' ? null : 'the score says ' + h + ' : ' + a;
	})()`, wait: 600, shot: 'full' }
];
// What the card has to say: on the message pill over the yellow pill, on the
// screen wherever the card is scrolled to (it was a line at the card's foot,
// under every frame). Said here through the card's own status line, which is
// what every refusal and error is written to.
const says = `
	${sleepJs}
	const line = document.getElementById('page-status'), foot = document.getElementById('tc-foot'), msg = document.getElementById('tc-msg');
	const say = async (text, type) => { TDC.status(line, text, type); await sleep(400); };
	const onScreen = () => { const b = msg.getBoundingClientRect(); return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; };
	const ok = () => [...msg.querySelectorAll('.btn')].find((b) => b.textContent === 'OK');
`;
const said = [
	{ name: 'the card’s status line is out of sight', eval: `(() => {
		const b = document.getElementById('page-status').getBoundingClientRect();
		return b.width <= 1 && b.height <= 1 ? null : 'the status line is ' + Math.round(b.width) + ' by ' + Math.round(b.height) + ' on the card';
	})()` },
	{ name: 'a refusal is on the message pill, on the screen', eval: `(async () => { ${says}
		scrollTo(0, 0);
		await say('That is not your frame. A captain or the league director can change anybody’s.', 'error');
		if (foot.hidden || !msg.hasAttribute('data-shown')) return 'no message pill';
		if (!msg.classList.contains('is-error')) return 'the pill is not in the refusal’s colour';
		if (!/That is not your frame/.test(msg.textContent)) return 'the pill says: ' + msg.textContent;
		if (!document.getElementById('lock-row').hidden) return 'the yellow pill shows with nothing to press';
		if (!onScreen()) return 'the pill is not on the screen';
		return ok() ? null : 'no OK on a refusal';
	})()`, shot: true },
	{ name: 'OK takes it away', eval: `(async () => { ${says}
		ok().click(); await sleep(400);
		return foot.hidden && !line.textContent ? null : 'the pill stays after OK';
	})()` },
	{ name: 'an error of the site’s own: its name, then what went wrong', eval: `(async () => { ${says}
		await say('TDC (Error): [Card] a test of where an error shows.', 'error');
		const first = msg.querySelector('.mg-msg-line, p, span');
		if (!/^TDC \\(Error\\)/.test(msg.textContent.trim())) return 'the pill says: ' + msg.textContent;
		if (!/a test of where an error shows/.test(msg.textContent)) return 'what went wrong is not on the pill: ' + msg.textContent;
		ok().click(); await sleep(400);
		return foot.hidden ? null : 'the pill stays after OK';
	})()`, expectError: true },
	{ name: 'a plain message goes by itself', eval: `(async () => { ${says}
		await say('Saved.', 'success');
		if (foot.hidden || !/Saved\\./.test(msg.textContent)) return 'a plain message is not on the pill';
		if (msg.classList.contains('is-error') || ok()) return 'a plain message is drawn as a refusal';
		await sleep(5400);
		return foot.hidden ? null : 'the plain message is still there after five seconds';
	})()` }
];
// A director on neither team, while a lineup is still being set: the Lock
// pill's words are theirs. Later (the lineups in) this step has nothing to see.
const directorWords = { name: 'a director setting a side: the Lock pill’s words', eval: `(() => {
	if (document.getElementById('lineups').hidden || document.getElementById('lock-btn').hidden) return null;
	const t = document.getElementById('tc-end-msg').textContent;
	if (/your order|Hidden from the other side/.test(t)) return 'the pill speaks to a captain: ' + t;
	return /Lock when this order is right/.test(t) && /You see both/.test(t) ? null : 'the pill says: ' + t;
})()`, shot: true };
// The director's later steps are for the card once both lineups are in
// The scoresheet picture in a theme (UV, 9 Dec: "use site theme and colors
// for the output image"): Share's download caught, the picture laid over
// the page to be photographed, then the page's own theme put back.
const sheetShot = (theme) => `(async () => {
	document.getElementById('sheet-shot')?.remove();
	// Before the card is in (the director's first visit): a stand-in to photograph
	if (!document.getElementById('lineups').hidden) { const d = document.createElement('p'); d.id = 'sheet-shot'; d.textContent = 'No card yet'; document.body.append(d); return null; }
	const was = document.documentElement.getAttribute('data-theme');
	if (${JSON.stringify(theme)} === 'light') document.documentElement.setAttribute('data-theme', 'light'); else document.documentElement.removeAttribute('data-theme');
	const click = HTMLAnchorElement.prototype.click, canShare = navigator.canShare;
	let href = null;
	HTMLAnchorElement.prototype.click = function () { if (this.download) href = this.href; else click.call(this); };
	navigator.canShare = () => false;
	try {
		document.getElementById('sheet-btn').click();
		for (let i = 0; i < 100 && !href; i++) await new Promise((r) => setTimeout(r, 100));
	} finally {
		HTMLAnchorElement.prototype.click = click;
		navigator.canShare = canShare;
		if (was) document.documentElement.setAttribute('data-theme', was); else document.documentElement.removeAttribute('data-theme');
	}
	if (!href) return 'Share made no picture';
	const img = new Image();
	img.id = 'sheet-shot';
	img.style.cssText = 'position:absolute;left:0;top:0;width:100%;z-index:99999;display:block';
	await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('the picture would not load')); img.src = href; });
	document.body.append(img);
	return null;
})()`;
const onceIn = (steps) => steps.map((s) => (s.eval ? Object.assign({}, s, { eval: '(document.getElementById("lineups").hidden ? (' + s.eval + ') : null)' }) : s));

export default {
	db: 'local',
	dialogs: true,
	as: ['director', 'player6', 'player', 'player6', 'player', 'director', 'player2', 'player12', 'signed-out'],
	path: (seed, visitor) => (visitor === 'player6' ? '/leagues/card/?m=' : '/match/?m=') + seed.card_match_id,
	ready: '!document.getElementById("match-notice").hidden || (!document.getElementById("team-card").hidden && (!document.getElementById("lineups").hidden || !document.getElementById("sign-panel").hidden))',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [{ name: 'asked to sign in', eval: '/Please sign in/.test(document.getElementById("match-notice").textContent) ? null : "no sign-in asked"', shot: true }];
		if (visitor === 'player6') return [
			{ name: 'the old address forwards', eval: `location.pathname === '/match/' && new URLSearchParams(location.search).get('m') === ${JSON.stringify(seed.card_match_id)} ? null : 'the card is at ' + location.pathname + location.search` },
			onCard,
			{ name: 'the away lineup being set', eval: setting('away'), shot: 'full' },
			{ name: 'Lock on the yellow pill', eval: lockIt, wait: 2500 },
			{ name: 'locked, the home side still face down', eval: `(() => {
				if (!document.getElementById('lock-btn').hidden) return 'Lock is still offered';
				if (document.getElementById('lineups').hidden) return null;   // the home side locked too, on an earlier run
				const home = document.querySelector('.lu-team[data-side=home]');
				return home.classList.contains('is-facedown') ? null : 'the home side is not face down';
			})()`, shot: 'full' },
			// The second visit, once both lineups are in and the home captain has scored
			{ name: 'the away captain: the third frame, and the second changed', eval: `document.getElementById('lineups').hidden ? ${playAway} : null`, wait: 600, shot: 'full' }
		];
		if (visitor === 'player') return [
			onCard,
			{ name: 'the away side locked and face down', eval: `(() => {
				if (document.getElementById('lineups').hidden) return null;   // both locked on an earlier run
				const away = document.querySelector('.lu-team[data-side=away]');
				if (!away.classList.contains('is-facedown')) return 'the locked away side is not face down';
				return /Locked/.test(away.querySelector('.lu-state').textContent) ? null : 'the away side does not say it is locked';
			})()` },
			{ name: 'the home lineup being set', eval: setting('home'), shot: 'full' },
			{ name: 'Lock on the yellow pill', eval: lockIt, wait: 3000 },
			{ name: 'both lineups open', eval: `document.getElementById('lineups').hidden && !document.getElementById('sign-panel').hidden ? null : 'the lineups did not give way to the scorecard'`, shot: 'full' },
			{ name: 'the first frame: the lag, the winner, a break and finish', eval: firstFrame, wait: 400, shot: { of: '#session-list' } },
			{ name: 'Now and next: the positions on the heading line', eval: `(() => {
				const top = document.querySelector('#quick .qv-top');
				if (!top) return null;   // nothing in Now and next
				const pos = [...top.querySelectorAll('.qv-pos')].map((x) => x.textContent);
				if (pos.length !== 2 || !/^H\\d/.test(pos[0]) || !/^A\\d/.test(pos[1])) return 'the positions are not on the heading line: ' + pos.join(' ');
				if (document.querySelector('#quick .mg-tw-head')) return 'a position is beside a picture in Now and next';
				const ring = top.nextElementSibling.querySelector('.mg-tw-side.is-left .mg-tw-ring').getBoundingClientRect(), p = top.querySelector('.qv-pos').getBoundingClientRect();
				return Math.abs((ring.left + ring.right) / 2 - (p.left + p.right) / 2) < 3 ? null : 'H is not over the picture';
			})()`, shot: { of: '#quick' } },
			{ name: 'the special win cleared, the winner taken back and given again', eval: specialCleared, wait: 400 },
			{ name: 'every frame but the third to the home side', eval: playHome, wait: 800, shot: 'full' },
			// The second visit, once the away captain has scored: the change accepted, then signed
			{ name: 'the away captain’s change accepted on its blue chip', eval: `(() => { const left = [...document.querySelectorAll('#session-list .mg-tw[data-frame]')].some((x) => !x.dataset.value); return left ? null : ${accept}; })()`, wait: 600, shot: { of: '#session-list' } },
			{ name: 'the signatures card, Sign in it', eval: `document.getElementById('sign-panel').hidden ? 'no result' : null`, shot: { of: '#sign-panel' } },
			{ name: 'Sign on the signatures card, once every frame is in', eval: `(() => { const left = [...document.querySelectorAll('#session-list .mg-tw[data-frame]')].some((x) => !x.dataset.value); return left ? null : ${sign('home')}; })()`, wait: 2500 },
			{ name: 'signed for home, or a frame still to come', eval: `(() => { const left = [...document.querySelectorAll('#session-list .mg-tw[data-frame]')].some((x) => !x.dataset.value); return left || document.getElementById('sign-home').hidden ? null : 'Sign for home is still offered'; })()`, shot: 'full' }
		];
		if (visitor === 'director') return [
			onCard,
			directorWords,
			...onceIn([
			{ name: 'the score counted', eval: counted },
			{ name: 'the director signs for away', eval: sign('away'), wait: 2500 },
			{ name: 'the card agreed', eval: `(() => {
				if (!document.getElementById('sign-away').hidden || !document.getElementById('sign-home').hidden) return 'a signature is still offered';
				return document.getElementById('tc-end').hidden || document.getElementById('lock-row').hidden ? null : 'the yellow pill stays with nothing to press';
			})()`, shot: 'full' },
			// The director corrects a signed card (FA34): a tap on a frame, its switches on the pop-up card
			{ name: 'a tap on a frame of the signed card brings up its switches', eval: `(async () => { ${sleepJs}
				const row = document.querySelector('#session-list .cs-done-table tr.is-tap');
				if (!row) return 'no frame can be tapped';
				row.click(); await sleep(700);
				const tw = document.querySelector('dialog[open] .cs-correct .mg-tw');
				if (!tw) return 'no frame came up';
				return tw.querySelector('.mg-tw-side.is-right button:not(:disabled), button.mg-tw-side.is-right:not(:disabled)') ? null : 'its sides cannot be tapped';
			})()`, shot: true },
			{ name: 'a change re-opens the card, put back the signatures stand', eval: `(async () => { ${sleepJs}
				const until = async (fn) => { for (let i = 0; i < 60; i++) { if (fn()) return true; await sleep(150); } return false; };
				const side = (root, at) => root.querySelector('button.mg-tw-side.is-' + at + ', .mg-tw-side.is-' + at + ' button');
				const tw = document.querySelector('dialog[open] .cs-correct .mg-tw'), no = tw.dataset.frame, was = tw.dataset.value;
				side(tw, was === 'home' ? 'right' : 'left').click();
				if (!(await until(() => !document.querySelector('dialog[open]')))) return 'the pop-up stays up after the change';
				const live = () => document.querySelector('#session-list details[open] .mg-tw[data-frame="' + no + '"]');
				if (!(await until(live))) return 'the session is not open with its switches live';
				if (!/Re-opened/.test(document.getElementById('team-card').textContent)) return 'the card does not say Re-opened';
				if (live().dataset.value === was) return 'the winner did not change';
				side(live(), was === 'home' ? 'left' : 'right').click();
				return (await until(() => document.querySelector('#session-list .cs-done-table'))) ? null : 'the card is not agreed again with the frame put back';
			})()`, wait: 600, shot: 'full' },
			{ name: 'Head to head on the icon switch', eval: `(() => {
				const pick = document.getElementById('player-view-pick');
				if (!pick || document.querySelector('#player-views .cp-view')) return 'the views are not an icon switch';
				if (pick.checked) pick.click();
				if (document.getElementById('h2h-view').hidden || document.getElementById('player-view-name').textContent !== 'Head to head') return 'Head to head is not shown';
				// One team's table at a time, the history's blocks in it
				const shown = [...document.querySelectorAll('#h2h-tables > .h2h-team')].filter((t) => !t.hidden);
				if (shown.length !== 1) return shown.length + ' head-to-head tables shown';
				if (!shown[0].querySelector('.mg-sq-box.h2h-block.is-in') || shown[0].querySelector('.h2h-mark')) return 'the frames are not the history blocks';
				const scroll = shown[0].querySelector('.table-scroll'), row = shown[0].querySelector('th.h2h-row');
				// The names frozen at the left and Won at the right, the frames scrolling between them
				const won = shown[0].querySelector('tbody td.h2h-won');
				scroll.style.maxWidth = '9rem';
				const box = () => scroll.getBoundingClientRect();
				const at0 = [row.getBoundingClientRect().left - box().left, box().right - won.getBoundingClientRect().right];
				scroll.scrollLeft = 40;
				const slid = scroll.scrollLeft;
				const at1 = [row.getBoundingClientRect().left - box().left, box().right - won.getBoundingClientRect().right];
				scroll.scrollLeft = 0;
				scroll.style.maxWidth = '';
				if (!slid) return 'the table did not scroll at 9rem';
				if (Math.abs(at1[0] - at0[0]) > 1) return 'the names scroll away with the frames';
				return Math.abs(at1[1] - at0[1]) > 1 ? 'Won scrolls away with the frames' : null;
			})()`, shot: { of: '#sign-panel' } },
			{ name: 'the other team on the team switch', eval: `(() => {
				const pick = document.getElementById('player-team-pick'), was = document.getElementById('player-team-name').textContent;
				pick.click();
				const now = document.getElementById('player-team-name').textContent;
				const shown = [...document.querySelectorAll('#h2h-tables > .h2h-team')].filter((t) => !t.hidden);
				if (now === was || shown.length !== 1 || shown[0].querySelector('.h2h-title').textContent !== now) return 'the team switch did not change the table: ' + was + ' -> ' + now;
				pick.click();
				return null;
			})()` },
			{ name: 'By session on the icon switch', eval: `(() => {
				document.getElementById('player-view-pick').click();
				if (document.getElementById('session-view').hidden || !document.getElementById('h2h-view').hidden || document.getElementById('player-view-name').textContent !== 'By session') return 'By session is not shown';
				const heads = [...document.querySelectorAll('#player-table thead th.cp-session')].map((x) => x.textContent);
				if (heads.join(',') !== '1,2,3') return 'the sessions across the top read ' + heads.join(',');
				const bodies = [...document.querySelectorAll('#player-table tbody[data-side]')].filter((b) => !b.hidden);
				if (bodies.length !== 1 || bodies[0].querySelectorAll('tr:not(.cp-score-row)').length !== 3) return 'not one team’s three rows';
				const score = bodies[0].querySelector('tr.cp-score-row');
				return score && !score.textContent.includes(':') ? null : 'the score row is not the one team’s';
			})()`, wait: 400, shot: { of: '#sign-panel' } },
			{ name: 'back to Head to head', eval: `(() => { document.getElementById('player-view-pick').click(); return document.getElementById('h2h-view').hidden ? 'Head to head did not come back' : null; })()` },
			{ name: 'the changelog folded', eval: `document.getElementById('changed-since').open ? 'the changelog is open' : null` },
			{ name: 'the league’s name leads back to the league', eval: `(() => { const a = document.querySelector('#tc-bh a.tc-league-link'); return a && /^\\/competition\\/\\?c=[0-9a-f-]{36}&k=league$/.test(a.getAttribute('href')) ? null : 'no link to the league over the banner'; })()` }
		]),
			{ name: 'the scoresheet picture, light', eval: sheetShot('light'), shot: { of: '#sheet-shot' } },
			{ name: 'the scoresheet picture, dark', eval: sheetShot('dark'), shot: { of: '#sheet-shot' } },
			{ name: 'the picture taken away', eval: `(() => { document.getElementById('sheet-shot')?.remove(); return null; })()` },
		];
		return visitor === 'player2' ? [...reads, ...said] : reads;
	}
};
