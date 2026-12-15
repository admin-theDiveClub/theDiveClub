// The walk-through (UV, 2 Dec, the match page's How to score; a part for any page
// since 13 Dec, for the demo's guides): the screen dims round one thing at a time,
// its words beside it. A tap anywhere moves on and the last one closes it; nothing
// under it can be pressed meanwhile. The page scrolls to each thing.
//
//   TDCGuide.run(steps, { label, last, onStep, onEnd })
//     steps  [{ q, words, parts, shape, view, pad }]
//              q      the line, in the message pill's yellow
//              words  a sentence under it, where the line is not enough
//              parts  () => the elements the bright place is round
//              shape  () => the one whose corners it takes (the first part)
//              view   () => the one scrolled to (the first part)
//     label  what it is, for a screen reader
//     last   the last step's small line ("Tap anywhere to start")
//     onStep(step)  as each is shown, its place not yet read
//     onEnd()       closed, by the last tap or Escape
//   TDCGuide.step   the step shown, or null
//
//   TDCGuide.demo(what, id, of)   a demo's own guide (below): run once on the page
//     it was made for, and again from the pill's Guide. of: what its steps need
//     from the page (the match page's own walk-through, for a blank match)
//
// Styles: parts.css (.mv-tour).
const TDCGuide = (() => {
	'use strict';
	const AREA = 'Guide';
	const lessMotion = () => (typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches);
	let els = null, now = null;   // now: { steps, i, frame, o } while it is up

	function build() {
		const box = document.createElement('div');
		box.className = box.id = 'mv-tour';
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-modal', 'true');
		box.tabIndex = -1;
		box.innerHTML = '<div class="mv-tour-hole" id="mv-tour-hole"></div><div class="mv-tour-say" id="mv-tour-say" aria-live="polite">' +
			'<p class="mv-tour-q" id="mv-tour-q"></p><p class="mv-tour-words" id="mv-tour-words"></p><p class="mv-tour-hint" id="mv-tour-hint"></p></div>';
		box.addEventListener('click', (e) => { e.stopPropagation(); next(); });
		box.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); }
			else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); }
		});
		document.body.append(box);
		const el = (id) => box.querySelector('#mv-tour-' + id);
		return { box, hole: el('hole'), say: el('say'), q: el('q'), words: el('words'), hint: el('hint') };
	}
	const viewOf = (step) => (step.view ? step.view() : step.parts()[0]);

	function run(steps, o = {}) {
		if (now || !steps.length) return;
		els = els || build();
		els.box.setAttribute('aria-label', o.label || 'A guide');
		now = { steps, i: -1, frame: 0, o };
		// Lands on its first place at once, rather than flying in from the corner
		els.box.setAttribute('data-still', '');
		els.box.getBoundingClientRect();   // built a moment ago: its way in is seen
		els.box.setAttribute('data-shown', '');
		next();
		els.box.focus({ preventScroll: true });
		now.frame = requestAnimationFrame(place);
		requestAnimationFrame(() => requestAnimationFrame(() => els.box.removeAttribute('data-still')));
	}
	function next() {
		if (!now) return;
		now.i++;
		const step = now.steps[now.i];
		if (!step) { end(); return; }
		if (now.o.onStep) now.o.onStep(step);
		els.q.textContent = step.q;
		els.words.textContent = step.words || '';
		els.hint.textContent = now.i === now.steps.length - 1 ? now.o.last || 'Tap anywhere to start' : 'Tap anywhere to continue';
		const v = viewOf(step);
		if (v) v.scrollIntoView({ block: 'center', behavior: lessMotion() ? 'auto' : 'smooth' });
	}
	function end() {
		if (!now) return;
		const { o, frame } = now;
		cancelAnimationFrame(frame);
		now = null;
		els.box.removeAttribute('data-shown');
		if (o.onEnd) o.onEnd();
	}
	// Every frame while it is up: the hole round the step's parts, wherever a
	// scroll, a turn of the phone or a redraw has put them; the words above
	// it, else below it, else at the foot of the screen.
	function place() {
		if (!now) return;
		const step = now.steps[now.i];
		const rects = step.parts().map((p) => p.getBoundingClientRect()).filter((r) => r.width && r.height);
		if (rects.length) {
			const pad = step.pad ?? 8;
			const l = Math.min(...rects.map((r) => r.left)) - pad;
			const t = Math.min(...rects.map((r) => r.top)) - pad;
			const r = Math.max(...rects.map((r) => r.right)) + pad;
			const b = Math.max(...rects.map((r) => r.bottom)) + pad;
			const hole = els.hole.style;
			hole.left = l + 'px';
			hole.top = t + 'px';
			hole.width = (r - l) + 'px';
			hole.height = (b - t) + 'px';
			// the corners of the thing it is round, the pad further out
			const shape = step.shape ? step.shape() : step.parts()[0];
			const corner = shape ? parseFloat(getComputedStyle(shape).borderTopLeftRadius) || 0 : 0;
			hole.borderRadius = corner ? Math.min(corner + pad, (r - l) / 2, (b - t) / 2) + 'px' : '0';
			const gap = 12;
			const edge = 8;
			const sh = els.say.offsetHeight;
			const vh = window.innerHeight;
			let top;
			if (t - gap - sh >= edge) top = t - gap - sh;
			else if (b + gap + sh <= vh - edge) top = b + gap;
			else top = vh - sh - edge;   // at the screen's foot
			els.say.style.top = Math.max(edge, top) + 'px';
		}
		now.frame = requestAnimationFrame(place);
	}

	// ─── A demo's guides (UV, 13 Dec: "when they open the scorecard, it guides them
	// through managing each part (like a tutorial) before leaving them to continue on
	// their own") ───
	// One for each thing a demo can be of and each state it can open at (parts/
	// new-event.js, STATES): [what it is round, the line, a sentence, true for every
	// one of them rather than the first]. What is not on the page is passed over, so a
	// step may name something only some have.
	const MORE = ['#mv-new-more button', 'Everything else is under Match settings'];
	const MATCH = {
		blank: [[...MORE, 'The rules, the time, the referee, and who plays until the first frame.']],
		players: [
			['.mv-new-who, .mv-new-name', 'The two sides', 'Anybody you did not choose is made up for this demo.'],
			['#mv-new-more button', 'Change who plays here', 'Match settings, then the type of match: swap a player, or make it doubles, until the first frame is in.'],
			['#mv-new-more button', 'The referee is here too', 'Match settings, then Officials. Make a match you are not playing in and you referee it.'],
			['.mv-new-score', 'Then score', 'The first frame starts the match and fixes who is in it.', true]
		],
		running: [
			['.mv-new-score', 'Tap a score to add a frame', 'Whoever won it goes up by one.', true],
			['#undo-row .tdc-slide', 'Slide to undo', 'It takes the last frame off.'],
			['#mv-new-history', 'Every frame is here', 'Tap one to correct who won it.'],
			['#time-panel > summary', 'Timing', 'How long the match and each frame have taken.'],
			[...MORE, 'Pause it, give a walkover, or change the rules part of the way through.']
		],
		completed: [
			['.mv-new-score', 'The match is won', 'Nothing is final until the card is signed.', true],
			['#mv-new-history', 'Check the frames first', 'Tap one to correct it, or slide to undo the last.'],
			['#card-panel [data-act="submitcard"], #card-panel', 'Submit the card', 'One side signs, and the other confirms or disputes. Saying nothing for 48 hours settles it.']
		]
	};
	const TEAM_MORE = ['#tc-more', 'Everything else is under More', 'The game, who plays, the time, and deleting it.'];
	const SESSION = '#session-list > *, #mine-sessions > *';
	const TEAM = {
		blank: [
			['#tc-seats-btn', 'Add the players here', 'Up to seven a side. The frames are made once each team has a player and one has two. A missing player’s frames are walkovers.'],
			TEAM_MORE
		],
		players: [
			['.cj-team', 'Two teams, playing as individuals', 'Anybody you did not choose is made up for this demo.', true],
			['#tc-more', 'Change the teams here', 'More, then Who plays: the players and the names, until the first frame is in.'],
			['#quick-list .qv-pill', 'Who plays whom', 'Everybody plays everybody on the other team once.']
		],
		running: [
			['#quick-list .qv-pill', 'The frames to play next', 'W for whoever won. Each player may enter their own, and you may enter any.'],
			[SESSION, 'Every frame, a session at a time', 'Open one to see its frames or put one right.'],
			TEAM_MORE
		],
		completed: [
			[SESSION, 'Every frame is in', 'The team with the most has won. Open a session to check its frames.'],
			['#sign-home, #sign-away', 'Submit the card', 'One signature settles it, and then nothing changes.']
		]
	};
	const STATUS = '.mg-sport.is-banner .mg-status', BANNER = '.mg-sport.is-banner .mg-event', PLACES = '#mg-entities .mg-places', LIST = '#mg-entities .mg-entity-list, #mg-entities .mg-standings';
	const ROUND = '#mg-matches .mg-round-head', BOX = '#mg-matches .mg-match:not(.is-bye)';
	const EVENT = (league) => ({
		blank: [
			[BANNER, 'Tap anything to set it', 'The name, the date, the venue, who runs it: each part opens its own card.'],
			['#mg-rules .mg-rule', league ? 'How a match is played' : 'How it is played', league ? 'Frames to win, the game, the format, and Players: the team size and how they get in. Each is kept on its Save.' : 'Frames to win, the game, the format, and Players: the team size, how they get in, the fee and the prize money. Each is kept on its Save.'],
			[PLACES, 'Then your players', league ? 'Add them by name. Everybody in a league has an account.' : 'Add them by name, or paste a list. They need no account.'],
			[STATUS, 'Open it when you are ready', league ? 'Who can see it, who can join, and when it is under way.' : 'Who can see it, and who may enter. It moves on by itself as you go, or set it here.']
		],
		players: [
			[PLACES, 'Who is in', 'A filled square is a confirmed place.'],
			[LIST, 'Interested and confirmed', 'Tap either list to open Entries: everybody, in the order they entered. Confirm them or mark them paid there; tap a name for their own screen.'],
			[LIST, 'Add more', league ? 'In the same place, by name.' : 'In the same place, one by one or a whole list pasted.'],
			['.mg-sport.is-banner .mg-directors', 'Who helps you run it', league ? 'Add another director, or captains of the teams.' : 'Add another director, or a scorer.'],
			league ? ['#mg-matches', 'Then the fixtures', 'Made from everybody who is in, a night at a time.'] : ['#mg-matches', 'Then the draw', 'Tap its empty space to fill it from everybody confirmed.']
		],
		running: league ? [
			['#mg-nights', 'The season’s nights', 'Tap one to see its matches; tap it again for its card.'],
			[BOX, 'A match', 'Tap it to start it, enter its score, or open its scorecard.'],
			[LIST, 'The standings', 'Counted from the matches as they are agreed. Turn on Live to count the ones being played too.'],
			[STATUS, 'On a break?', 'The league’s status is here.']
		] : [
			[ROUND, 'A round', 'Tap its name for the rules of that round alone.'],
			[BOX, 'A match', 'Tap it to start it, enter its score, or open its scorecard. Winners go through by themselves.'],
			['#mg-matches', 'Run the draw', 'Tap the empty space round the matches to start a round, or to clear it back to the start.'],
			[STATUS, 'It is running', 'It finishes by itself once the final is in.']
		],
		completed: [
			[LIST, league ? 'The final standings' : 'Where everybody finished', league ? 'Counted from every match of the season.' : 'Counted from the matches.'],
			[BOX, 'A result can still be put right', league ? 'Tap a match and correct its score.' : 'Finished locks everything. Set the status to Running, on its badge, then tap the match and correct its score.'],
			['.mg-sport.is-banner .mg-series', 'Next time', league ? 'Start another season, with the same rules and venues.' : 'With Recurring on, the next one is made here, with the same settings. Set the status to Running first.'],
			['.mg-sport.is-banner .mg-qr', 'Share it', 'Anybody who scans this sees the results.']
		]
	});
	const GUIDES = { match: MATCH, team: TEAM, tournament: EVENT(false), league: EVENT(true) };
	const seen = (e) => e.getClientRects().length > 0;
	const find = (at) => [...document.querySelectorAll(at)].filter(seen);

	function demo(what, id, of = {}) {
		const note = TDCDemo.note;
		if (!TDCDemo.on || !note || note.what !== what || note.id !== id) return false;
		const show = () => {
			const steps = [...(of[note.state] || []), ...GUIDES[what][note.state].filter(([at]) => find(at).length)
				.map(([at, q, words, all]) => ({ q, words, parts: () => find(at).slice(0, all ? undefined : 1) }))];
			if (!steps.length) { console.error('[' + AREA + '] nothing on the page for the guide to ' + what + ', ' + note.state + '.'); return; }
			run(steps, { label: 'A guide to this demo', last: 'Tap anywhere, then it is yours', onStep: of.onStep, onEnd: of.onEnd });
		};
		TDCDemo.guide = show;
		if (note.shown) return true;
		note.shown = true;
		TDCDemo.note = note;   // kept: not again when the page is come back to
		const up = typeof TDCLoader !== 'undefined' && TDCLoader.up;
		if (!up) { setTimeout(show, 400); return true; }   // what the page draws last has been
		const on = (e) => { if (e.detail && e.detail.up) return; document.removeEventListener('tdc-loader', on); show(); };
		document.addEventListener('tdc-loader', on);
		return true;
	}

	return { run, end, demo, get step() { return now ? now.steps[now.i] || null : null; } };
})();
