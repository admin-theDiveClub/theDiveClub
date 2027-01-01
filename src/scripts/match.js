// Match scorecard (/match/?id=<uuid>).
//
// One mode: the match named in the address, read from the database. There was
// a second — /match/ with no id rendered a hand-written mockup — which was
// removed on 21 Oct once there were real matches to look at.
//
// Frames read and save. Match settings do not save yet, and the notice below
// the stage says so, because a scorer who loses work to a reload will not
// come back.
//
// Saving hooks into the only three places that change the card — pushFrame(),
// setCell() and undo(). After each write the match is read back rather than
// patched, because the server owns the derived break side.
//
// One match page. Leagues, tournaments and social matches are the same page
// reading different settings; there is no second template anywhere.
//
// Principles from the schema design that are visible here:
//   1. Scores are never stored. They are counted from the frames on every render,
//      which is why correcting a frame in the history table moves the scoreboard.
//   2. The ruleset drives the UI. Turning a key off removes its controls, and no
//      key is read with a fallback, so a missing one shows "TDC (Error)".
//   3. The winner is whichever half you tap. There is no separate winner step,
//      which is also what makes impossible frames unreachable: break & finish
//      exists only on the breaking side, reverse break & finish only on the other.
//   4. Who breaks each frame is derived, not entered — from the lag winner plus
//      the break rule plus the results so far — so changing either setting
//      re-derives every frame at once.
//
// Timing runs itself (see the TIMING block). A shot clock is extra, run by a
// referee with a physical clicker and a screen at the table, so the page never
// needs to display a countdown — it is the control and the record.
//
// Needs: tdc.js.

(() => {
	const AREA = 'Match';

	// ─────────────────────────────────────────────────────────────────
	// People. Shaped like tbl_players: a display name people go by, plus
	// the full name, plus an avatar that is usually missing.
	// ─────────────────────────────────────────────────────────────────

	// Filled wholesale when a match is loaded; see loadMatch(). The invented
	// names that used to seed it went with the mockup.
	let PLAYERS = {};

	const player = (id) => {
		const p = PLAYERS[id];
		if (!p) {
			TDC.error(AREA, 'no player with id ' + id);
			return { id, display_name: 'TDC (Error)', full_name: 'TDC (Error)', avatar_path: null };
		}
		return p;
	};
	const names = (ids) => ids.map((i) => player(i).display_name).join(' & ');

	// ─────────────────────────────────────────────────────────────────
	// The match. One object, roughly what a single match fetch returns.
	// ─────────────────────────────────────────────────────────────────

	// Null until a match is loaded. There was a hand-written mockup match here
	// — a league night with seven invented players — which /match/ with no id
	// used to render. It was the quickest way to work on the layout before
	// there was anything real to look at, and it stopped being that a while
	// ago. Removed 21 Oct; the page now needs an id.
	let MATCH = null;

	// ─────────────────────────────────────────────────────────────────
	// Labels and setting definitions live in match-settings.js, because the
	// create-a-match page builds its form from the same list. Adding a setting
	// is one edit there and nothing here.
	// ─────────────────────────────────────────────────────────────────

	const {
		DISCIPLINE, BREAK_OUTCOME, RESULT_EVENT, RESULT_SHORT, BREAK_DETERMINATION,
		WIN_CONDITION, TIME_EXPIRY, TIEBREAK, SCORE_ENTRY, APPROVAL, SIDE_TAG,
		SETTINGS
	} = TDCMatchDef;

	// This page's sides are the two players.
	TDCMatchDef.setSideNames(() => ({ home: MATCH.home.name, away: MATCH.away.name }));

	// ─────────────────────────────────────────────────────────────────
	// Page wiring
	// ─────────────────────────────────────────────────────────────────

	const el = (id) => document.getElementById(id);
	const els = {
		stage: el('mv-stage'), p0: el('mv-p0'), p1: el('mv-p1'),
		scoreHome: el('mv-score-home'), scoreAway: el('mv-score-away'),
		whoHome: el('mv-who-home'), whoAway: el('mv-who-away'),
		yellow: el('mv-yellow'), infos: [...document.querySelectorAll('.mv-info')], breakRing: el('mv-break'), pill: el('mv-pill'), breakerGlows: document.querySelectorAll('.mv-breaker-glow'),
		overlay: el('overlay'), overlayQ: el('overlay-q'), overlayRow: el('overlay-row'), overlayHint: el('overlay-hint'),
		msg: el('mv-msg'),
		newHistory: el('mv-new-history'), newScores: el('mv-new-scores'),
		choices: { home: document.querySelector('.mv-choice[data-for="home"]'), away: document.querySelector('.mv-choice[data-for="away"]') },
		stageStatus: el('stage-status'),
		timeBody: el('time-body'),
		undoRow: el('undo-row'), undoSlide: el('undo-slide'),
		newPanels: el('mv-new-panels'), newScroll: el('mv-new-scroll'), newMore: el('mv-new-more'),
		statsPanel: el('stats-panel'), timePanel: el('time-panel'), playerStats: el('player-stats'), matchStats: el('match-stats'),
		banner: el('mv-banner'), bannerName: el('mv-banner-name'), bannerRound: el('mv-banner-round'),
		notice: el('match-notice'),
		cardPanel: el('card-panel'), cardBody: el('card-body'),
		matchPage: el('match-page'), resultView: el('result-view'),
		resultScore: el('result-score'), resultLine: el('result-line'),
		resultLabel: el('result-label'),
		heroStage: el('hero-stage'), rvScroll: el('rv-scroll'), rvHome: el('rv-home'), rvAway: el('rv-away'),
		rvWhere: el('rv-where'), rvCard: el('rv-card'), rvWidths: el('rv-widths'),
		finalTall: el('final-tall'), finalWide: el('final-wide'), finalScroll: el('final-scroll'), finalKey: el('final-key'),
		rvGraph: el('rv-graph'), rvStarsFold: el('rv-stars-fold'), rvStars: el('rv-stars'), rvStats: el('rv-stats'),
		statsGrid: el('stats-grid'), liveGraph: el('live-graph'),
		rvDetails: el('rv-details'), finalSquares: el('final-squares'), resultAgreed: el('result-agreed'),
		resultActions: el('result-actions'), resultStatus: el('result-status')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'match page is missing expected elements: ' + missing.join(', '));
		return;
	}

	let draft = null;
	let overlayMode = null;
	let stageAsk = null;   // the question on the yellow pill ('lag'), null while it does its own job (pillChoice)

	// ─────────────────────────────────────────────────────────────────
	// TIMING
	//
	// The page keeps this itself, with no buttons to forget to press:
	//   match starts            → racking starts
	//   break event entered     → racking ends, frame starts
	//   result entered          → frame ends, racking starts for the next frame
	//
	// A frame ended while still racking — a walkover or an abandon, where no
	// break was ever played — has no break event and no rack time: the whole
	// period from the rack starting to the result is recorded as frame time.
	//
	// Frame time and match time can each be paused independently, for a genuine
	// stoppage. Both the wall clock and the paused total are kept, so stalling
	// still shows up: a long wall clock with no pause is someone taking their time.
	// ─────────────────────────────────────────────────────────────────

	const mkTimer = (running) => ({ accum: 0, since: running ? Date.now() : null });
	const timerSeconds = (t) => (t.accum + (t.since ? Date.now() - t.since : 0)) / 1000;
	const timerRunning = (t) => t.since !== null;
	function timerPause(t) { if (t.since !== null) { t.accum += Date.now() - t.since; t.since = null; } }
	function timerResume(t) { if (t.since === null) t.since = Date.now(); }
	function timerReset(t, running) { t.accum = 0; t.since = running ? Date.now() : null; }

	const matchTimer = mkTimer(true);
	const rackTimer = mkTimer(true);
	const frameTimer = mkTimer(false);

	let rackStartedAt = Date.now();
	let frameStartedAt = null;

	function beginFrame() {
		if (frameStartedAt !== null) return;
		frameStartedAt = Date.now();
		timerPause(rackTimer);
		timerReset(frameTimer, true);
	}

	function endFrameTimes() {
		const now = Date.now();
		const started = frameStartedAt !== null;
		const wall = started ? (now - frameStartedAt) / 1000 : (now - rackStartedAt) / 1000;
		const played = started ? timerSeconds(frameTimer) : wall;

		const times = started
			? { rack_started_at: rackStartedAt, started_at: frameStartedAt, ended_at: now, paused_seconds: Math.max(0, Math.round(wall - played)) }
			: { rack_started_at: null, started_at: rackStartedAt, ended_at: now, paused_seconds: 0 };

		rackStartedAt = now;
		frameStartedAt = null;
		timerReset(frameTimer, false);
		timerReset(rackTimer, true);
		return times;
	}

	// The rack and match clocks are counted from the frames (UV, 26 Oct), so
	// every phone shows the same and a reload keeps them: the match from the
	// first frame's rack starting, the rack from the last frame's end. Before
	// a frame is finished there is nothing to count from, and they run from
	// the page opening. A frame under way on this phone keeps its own clock.
	function syncClocks() {
		const frames = MATCH.frames;
		if (!frames.length) return;
		const now = Date.now();
		const first = frames[0].rack_started_at || frames[0].started_at;
		if (first && timerRunning(matchTimer)) { matchTimer.accum = now - first; matchTimer.since = now; }
		const last = frames[frames.length - 1];
		if (frameStartedAt === null && last.ended_at && last.ended_at <= now) {
			rackStartedAt = last.ended_at;
			rackTimer.accum = now - last.ended_at;
			rackTimer.since = now;
		}
	}

	const clock = {
		running: false, side: null, remaining: 0,
		firstShot: true, expired: false, used: { home: 0, away: 0 }
	};

	// ─────────────────────────────────────────────────────────────────
	// Counting. Nothing here reads a stored total.
	// ─────────────────────────────────────────────────────────────────

	const completed = () => MATCH.frames.filter((f) => f.status === 'complete');
	const framesWon = (side) => completed().filter((f) => f.winner_side === side).length;
	// The match's score as shown (UV, 28 Nov: "everywhere"): a director's score
	// when there is one (a tournament match scored on the draw, often with no
	// frames), otherwise the frames. The frame tables and stats still count frames.
	// A match won on sets (padel's, UV 18 Dec) scores its sets, counted from its
	// games in order as the database counts them (TDCMatchDef.setsOf); null
	// for any other
	const setsNow = () => TDCMatchDef.setsOf(MATCH.rules, MATCH.frames.slice().sort((a, b) => a.no - b.no));
	const scoreOf = (side) => { if (MATCH.entered) return MATCH.entered[side]; const s = setsNow(); return s ? s[side] : framesWon(side); };
	const otherSide = (side) => (side === 'home' ? 'away' : 'home');

	// Who won, if anybody has. Only "race to" was ever worked out, so a best-of
	// or a fixed number of frames never ended: the clocks stayed live, the stage
	// kept offering the next frame and the match never read as complete.
	function matchWinner() {
		const t = Number(MATCH.rules.win_condition_target);
		const home = framesWon('home');
		const away = framesWon('away');

		switch (MATCH.rules.win_condition_type) {
			// A timed match with frames set is a race to them against the clock
			// (UV, 4 Dec: the Win condition card's table, rule-cards.js), so it
			// ends at them (docs/design/competition-page.md, step 12; FA31).
			// With none set it ends when the players say so, as free play.
			case 'timed':
			case 'race_to':
				if (!(t > 0)) return null;
				if (home >= t) return 'home';
				if (away >= t) return 'away';
				return null;

			case 'best_of': {
				// Best of 7 is won at 4: more than half, so the rest cannot change it.
				if (!(t > 0)) return null;
				const need = Math.floor(t / 2) + 1;
				if (home >= need) return 'home';
				if (away >= need) return 'away';
				return null;
			}

			case 'sets': {
				// Best of 3 sets is won at 2
				const s = setsNow();
				if (!(t > 0) || !s) return null;
				if (s.home >= s.need) return 'home';
				if (s.away >= s.need) return 'away';
				return null;
			}

			case 'fixed_frames':
				if (!(t > 0) || completed().length < t) return null;
				if (home === away) return null;      // played out, but drawn
				return home > away ? 'home' : 'away';

			default:
				// Free play ends when the players say so, not by score.
				return null;
		}
	}

	// Whether there is any more to play. Not the same question as who won: a
	// fixed number of frames can finish level, and a drawn match is over.
	function matchOver() {
		if (MATCH.rules.win_condition_type === 'fixed_frames') {
			const t = Number(MATCH.rules.win_condition_target);
			return t > 0 && completed().length >= t;
		}
		return matchWinner() !== null;
	}

	// ─────────────────────────────────────────────────────────────────
	// Who breaks. Derived, so a settings change moves every frame at once.
	// ─────────────────────────────────────────────────────────────────

	function breakSideAt(i, frames) {
		const rule = MATCH.rules.break_determination;
		const first = MATCH.first_break_side;

		// Nobody is recording breaks, so no frame has a breaking side.
		if (!MATCH.rules.track_breaks) return null;

		if (rule === 'lag_each_frame' || rule === 'by_schedule') return null;
		if (i === 0) return first;

		// Every rule below reckons from who broke first. Without that there is
		// nothing to reckon from, and anything returned here would be invented:
		// otherSide(null) is 'home', which is how a match with no lag winner
		// ended up showing break buttons from the second frame on.
		if (!first) return null;

		const prev = frames[i - 1];
		switch (rule) {
			// The frame before it flipped, as the database does
			// (private.tdc_break_side_for_frame), so a breaker corrected by hand
			// carries through to what follows. Counting from the first frame
			// here (until 30 Oct) put every later frame's breaker on the other
			// side from the database's, and a break & finish offered to the
			// page's breaker was refused.
			case 'alternate':
				if (prev && prev.break_side) return otherSide(prev.break_side);
				return i % 2 === 0 ? first : otherSide(first);
			case 'winner_breaks': return prev && prev.winner_side ? prev.winner_side : first;
			case 'loser_breaks':  return prev && prev.winner_side ? otherSide(prev.winner_side) : first;
			default:
				TDC.error(AREA, 'unknown break rule: ' + rule);
				return null;
		}
	}

	function recomputeBreaks() {
		if (!MATCH.rules.track_breaks) {
			// Settings can be turned off mid-match; clear what they recorded so
			// the card and the database agree on there being no break data.
			for (const f of MATCH.frames) { f.break_side = null; f.break_side_manual = false; f.break_outcome = null; }
			return [];
		}
		MATCH.frames.forEach((f, i) => {
			if (f.break_side_manual) return;
			const derived = breakSideAt(i, MATCH.frames);
			if (derived !== null) f.break_side = derived;
		});

		const changed = [];
		for (const f of MATCH.frames) {
			if (!f.break_side) continue;
			const ev = f.result_event;
			let bad = false;

			if (ev === 'break_and_finish' || ev === 'golden_break') {
				if (MATCH.rules.break_finish_requires_breaker && f.winner_side !== f.break_side) bad = true;
				if (f.break_outcome !== 'in') bad = true;
				if (ev === 'golden_break' && !MATCH.rules.golden_break_enabled) bad = true;
			}
			if (ev === 'reverse_break_and_finish') {
				if (f.winner_side === f.break_side) bad = true;
				if (!MATCH.rules.reverse_break_finish_enabled) bad = true;
			}

			if (bad) {
				changed.push(`Frame ${f.no}: ${RESULT_EVENT[ev]} → ${RESULT_EVENT.win}`);
				f.result_event = 'win';
			}
		}
		return changed;
	}

	function carriedLineup(side) {
		const last = MATCH.frames[MATCH.frames.length - 1];
		if (last && last[side + '_players'] && last[side + '_players'].length) return last[side + '_players'].slice();
		// A side of players is fixed for the match, singles or doubles (UV, 19
		// Nov: the pairs do not change), so a new frame goes to all of them.
		return MATCH[side].players.slice();
	}

	// The break event saved for the frame in play (MATCH.break_in_play,
	// 20261030155332) comes into a new draft as another phone's: shown on the
	// ring, never making this phone busy. Only for its own frame, so the frame
	// just pushed (pushFrame) does not hand its event to the next.
	// A padel game's points come in the same way (MATCH.points_in_play,
	// 20261218083812), unless this phone has points of its own on their way
	// (ownPoints), which are newer than any the card was read with.
	const ownPoints = [];   // this phone's saved points not yet heard back, oldest first: 'frame|points'
	function newDraft() {
		const b = MATCH.break_in_play;
		const outcome = b && b.frame_no === nextFrameNo() ? b.outcome : null;
		const mine = ownPoints.length ? ownPoints[ownPoints.length - 1].split('|') : null;
		const p = mine && Number(mine[0]) === nextFrameNo() ? { points: mine[1] === 'null' ? null : mine[1], own: true }
			: MATCH.points_in_play && MATCH.points_in_play.frame_no === nextFrameNo() ? { points: MATCH.points_in_play.points, own: false } : null;
		return {
			home_players: carriedLineup('home'),
			away_players: carriedLineup('away'),
			table: MATCH.tables[0],
			break_side: breakSideAt(MATCH.frames.length, MATCH.frames),
			break_outcome: outcome,
			remoteBreak: !!outcome,
			points: p ? p.points : null,
			remotePoints: !!(p && p.points && !p.own)
		};
	}

	// ─────────────────────────────────────────────────────────────────
	// Shot clock
	// ─────────────────────────────────────────────────────────────────

	const shotLength = () => (clock.firstShot
		? MATCH.rules.shot_clock_first_shot_seconds
		: MATCH.rules.shot_clock_seconds);

	const extensionsLeft = (side) => MATCH.rules.extensions_per_player - clock.used[side];

	function startTurn(side) {
		if (!MATCH.rules.shot_clock_enabled) return;
		clock.side = side;
		clock.remaining = shotLength();
		clock.firstShot = false;
		clock.running = true;
		clock.expired = false;
		TDC.status(els.stageStatus, '', '');
	}

	function useExtension(side) {
		if (extensionsLeft(side) <= 0) return;
		clock.used[side]++;
		clock.remaining += MATCH.rules.extension_seconds;
		clock.expired = false;
		clock.running = true;
	}

	function resetClockForNextFrame() {
		clock.running = false;
		clock.side = null;
		clock.remaining = 0;
		clock.firstShot = true;
		clock.expired = false;
		clock.used = { home: 0, away: 0 };
	}

	function mmss(totalSeconds) {
		const s = Math.max(0, Math.floor(totalSeconds));
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	}

	// ─────────────────────────────────────────────────────────────────
	// Small builders
	// ─────────────────────────────────────────────────────────────────

	// Everything that changes the card. The timing controls are not here: a
	// clock is this screen's own business and changes nothing anyone else sees.
	const WRITE_ACTS = new Set([
		'breakside', 'result', 'more', 'walkover', 'abandon',
		'changetable', 'settable', 'pick', 'pickplayer',
		'editside', 'editbreak', 'editcell'
	]);

	// Scorecard actions are not frame edits. A player answers a card they are
	// not allowed to change, which is exactly what makes the answer worth
	// anything — so these stay out of the read-only guard above.
	const CARD_ACTS = new Set([
		'submitcard', 'agreecard', 'disputecard', 'disputecancel', 'disputesend',
		'deletematch', 'deletecancel', 'deleteconfirm', 'reopencard',
		'finishmatch', 'finishnotyet'
	]);

	function mbtn(label, cls, dataset, disabled) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'mbtn' + (cls ? ' ' + cls : '');
		b.textContent = label;
		Object.assign(b.dataset, dataset);
		// One place rather than at every call site, so a control added later is
		// covered without anyone having to remember this.
		if (disabled || (!canEdit && WRITE_ACTS.has(dataset && dataset.act))) b.disabled = true;
		return b;
	}

	function div(cls, text) {
		const d = document.createElement('div');
		d.className = cls;
		if (text !== undefined) d.textContent = text;
		return d;
	}

	function heading(tag, text, cls) {
		const h = document.createElement(tag);
		if (cls) h.className = cls;
		h.textContent = text;
		return h;
	}

	const liveVals = {};
	function readout(label, value, opts = {}) {
		const r = div('time-readout' + (opts.cls ? ' ' + opts.cls : ''));
		const v = div('time-val', value);
		if (opts.live) liveVals[opts.live] = v;
		r.append(div('time-key', label), v);
		return r;
	}

	// ─────────────────────────────────────────────────────────────────
	// The stage (docs/design/match-score-input.md)
	//
	// A line with the frame in play, the two players' cards side by side (home
	// on the left), and the break event across both. Each card is three bands:
	// a header (who), the score, and a footer with the buttons.
	// ─────────────────────────────────────────────────────────────────

	function resultsFor(side, breakSide) {
		return TDCFrameCard.resultsFor(MATCH.rules, side, breakSide);
	}

	function resultDisabled(ev) {
		// Nothing to wait for: the frame is over when somebody says who won it.
		if (!MATCH.rules.track_breaks) return false;
		if (!draft.break_side) return true;
		// A plain win does not wait for the break event (UV, 26 Oct): nobody
		// tapped Dry, the frame was played, and the break is then recorded as
		// not known. Such a frame has no rack time; its whole length is frame
		// time, as for a walkover. The special wins are about the break, so
		// they wait for it.
		if (ev === 'win') return false;
		if (!draft.break_outcome) return true;
		if ((ev === 'break_and_finish' || ev === 'golden_break') && draft.break_outcome !== 'in') return true;
		// A reverse B&F is the other player clearing after a break that potted
		// nothing for the breaker, so not after "In" (UV, 30 Oct).
		if (ev === 'reverse_break_and_finish' && draft.break_outcome === 'in') return true;
		return false;
	}

	// ─────────────────────────────────────────────────────────────────
	// The stage's drawing (UV, 30 Oct: the new match page's look, put onto
	// this page so its behaviour stays this page's). Copied from match-v2.js
	// as it was: the scores, each player's name and picture, the break ring,
	// the special wins and the more button, their glow and inside shadow,
	// the ring's icon and the breaker's half.
	// ─────────────────────────────────────────────────────────────────

	// A score, centred by its own ink (UV, 30 Oct: the space above and below
	// was uneven): each digit of the display face stands a little differently
	// (1.05 to 1.08 of its size tall, up to 0.03 below the baseline), so the
	// score's actual digits are measured and moved down by half their height
	// from the baseline (--mv-score-shift; match.css, .mv-score-n). Measured
	// once the face has loaded; until then the average digit's 0.525.
	const inkCanvas = document.createElement('canvas').getContext('2d');
	// digits: how many digits the size is worked out for, the longer score's,
	// so both scores are always the same size (UV, 2 Nov: if one gets
	// smaller, so does the other).
	function paintScore(node, n, digits = String(n).length) {
		const text = String(n);
		node.textContent = text;
		node.style.setProperty('--digits', digits);
		// Across too (UV, 30 Oct): centred by its ink, not by the space the face
		// sets aside for each digit (text-anchor's middle), so measured from the
		// middle of the text, the ink's left and right reaches; --mv-score-shift-x
		// moves it by half their difference.
		const centre = () => {
			// Drawn again since, or a fade holding the old score (TDC.liveFade)
			if (node.textContent !== text) return;
			inkCanvas.font = '100px "Rushford Clean"';
			inkCanvas.textAlign = 'center';
			const m = inkCanvas.measureText(text);
			if (!(m.actualBoundingBoxAscent > 0)) return;
			node.style.setProperty('--mv-score-shift', ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 200).toFixed(4) + 'em');
			node.style.setProperty('--mv-score-shift-x', ((m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 200).toFixed(4) + 'em');
		};
		// At once when the face itself says it is loaded, so the score is
		// centred in the same task it is drawn in and a fade takes its old
		// centring with the old score (TDC.liveFade); else through load().
		// Not check(): it said yes before the face was in, and a fallback
		// face's digits moved the score up 0.19 of its size.
		if (scoreFaceIn()) centre();
		else document.fonts.load('100px "Rushford Clean"').then(centre, (err) => TDC.error(AREA, 'the score\'s face would not load, so it is centred by the average digit', err, els.stageStatus));
	}
	function scoreFaceIn() {
		for (const f of document.fonts) if (f.family.replace(/["']/g, '') === 'Rushford Clean' && f.status === 'loaded') return true;
		return false;
	}

	// Upright, each player's name and picture fill the room between the
	// stage's edge and the green pill (UV, 2 Nov; until then their score's
	// digits, 30 Oct): the top player's from the top of the stage to the
	// pill's top, the bottom player's from the pill's foot to the stage's foot
	// (match.css, --mv-who-top and --mv-who-size), as the browser has laid
	// the pill out. Again whenever a score changes (paintScore, a live fade),
	// the stage resizes or the phone turns. Sideways the names keep their
	// strip across the top (match.css) and nothing is set.
	//   Both then take the smaller room (--mv-who-fit, its height inside any
	//   padding: the bottom one keeps clear of the home bar), so the top and
	//   bottom players' names and pictures are the same size (UV, 30 Oct).
	//   And no taller than lets the whole of each fit across (fitWho), both
	//   ways up.
	function placeWho() {
		roomWho();
		fitWho();
		fitScores();
	}

	// The scores' size and place (UV, 2 Nov, second look). Each score's box
	// (match.css) runs from the pill's end to the rings, the pill's whole
	// thickness across: the space between its end's buttons and the rings
	// (the old box: from the line through the corners' centres), and,
	// where the pill is thicker than its two corners, the gap between the
	// two buttons as well, as wide as that leaves and the box's whole length.
	// A score takes the gap only if its digits fit there bigger (UV: "only if
	// the numbers will fit in that new space"): the size for each space is
	// the box rule's (0.65 a digit across, 1.1 stretched up and down, --space-3
	// clear), the bigger kept. Both scores take the smaller of the two players'
	// (always the same size, with the longer score's digits), each centred in
	// the space that size fits: the whole box, or the part beside the rings.
	function fitScores() {
		const root = getComputedStyle(document.documentElement);
		const space = getComputedStyle(els.stage).getPropertyValue('--space-3').trim();
		const m = parseFloat(space) * (space.endsWith('rem') ? parseFloat(root.fontSize) : 1);
		const stretch = parseFloat(root.getPropertyValue('--score-stretch')) || 1;
		const rad = parseFloat(getComputedStyle(els.pill).borderTopLeftRadius) || 0, line = px('--match-break-stroke') || 0;
		const nodes = [els.scoreHome, els.scoreAway];
		const digits = Math.max(...nodes.map((n) => n.textContent.length), 1);
		const wide = landscape.matches;
		const fit = (W, H) => Math.max(0, Math.min((W - 2 * m) / (0.65 * digits), (H - 2 * m) / (1.1 * stretch)));
		// Since the special wins became thin bands round the corners (UV, 2 Nov),
		// the whole box is free but for them: the digits, centred in it, as big
		// as keeps them clear of the box's edges (--space-3) and of each band's
		// inside (the corner's circle less the band, cornerBand, less --space-3).
		const br = els.breakRing.getBoundingClientRect(), u = br.width / 100;
		const inner = u > 0 ? cornerBand(rad / u).ri * u - m : 0;
		const each = nodes.map((node) => {
			const box = node.ownerSVGElement.getBoundingClientRect();
			const along = wide ? box.width : box.height, across = wide ? box.height : box.width;
			const corner = Math.max(0, rad - line);
			const beside = wide ? fit(along - corner, across) : fit(across, along - corner);
			// e: from the pill's end along the box; a: across it, from the pill's
			// outer edge. For a size, the nearest the digits' end-side edge may
			// come to the pill's end (their corners inside the bands' insides, or
			// past the corners' centres), and so the span they can sit in, out to
			// the rings: null if they do not fit at all.
			const ce = rad - line;
			const span = (size) => {
				const w = 0.65 * digits * size, h = 1.1 * stretch * size;
				const hE = (wide ? w : h) / 2, hA = (wide ? h : w) / 2, aC = across / 2;
				if (aC - hA < line + m || aC + hA > across - line - m) return null;
				let from = m;
				for (const a of [aC - hA, aC + hA]) {
					if (!(a < rad || a > across - rad)) continue;
					const da = a - (a < across / 2 ? rad : across - rad);
					from = Math.max(from, da * da < inner * inner ? ce - Math.sqrt(inner * inner - da * da) : ce);
				}
				return from + 2 * hE <= along - m ? { from, to: along - m } : null;
			};
			let lo = 0, hi = Math.max(along, across);
			for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (span(mid)) lo = mid; else hi = mid; }
			return { node, corner, beside, all: lo, along, span };
		});
		if (each.some((e) => !(e.beside > 0))) return;   // not laid out yet: the CSS's own fit meanwhile
		const size = Math.min(...each.map((e) => Math.max(e.beside, e.all)));
		each.forEach((e, i) => {
			// Centred in the span the digits can sit in at that size, between the
			// bands and the rings (from the pill's end along the box); else beside
			// the rings, half a corner nearer them. Home's end is above it upright
			// and left of it sideways, so its distances run down or right.
			const sp = e.span(size), sign = i === 0 ? 1 : -1;
			const shift = sp ? sign * ((sp.from + sp.to) / 2 - e.along / 2) : sign * e.corner / 2;
			const set = (name, value) => { if (e.node.style.getPropertyValue(name) !== value) e.node.style.setProperty(name, value); };
			set('--mv-score-size', size.toFixed(2) + 'px');
			set('--mv-score-dx', (wide ? shift : 0).toFixed(2) + 'px');
			set('--mv-score-dy', (wide ? 0 : shift).toFixed(2) + 'px');
		});
	}
	function roomWho() {
		const rooms = [];
		const pill = els.pill.getBoundingClientRect();
		for (const [half, who] of [[els.p0, els.whoHome], [els.p1, els.whoAway]]) {
			if (landscape.matches) { for (const p of ['--mv-who-top', '--mv-who-size', '--mv-who-fit']) who.style.removeProperty(p); continue; }
			const side = half.getBoundingClientRect();
			if (!(pill.height > 0)) continue;   // not laid out yet: the CSS's own place meanwhile
			const [from, to] = half.dataset.side === 'home' ? [side.top, pill.top] : [pill.bottom, side.bottom];
			who.style.setProperty('--mv-who-top', Math.max(0, from - side.top).toFixed(1) + 'px');
			who.style.setProperty('--mv-who-size', Math.max(0, to - from).toFixed(1) + 'px');
			const pad = getComputedStyle(who);
			rooms.push(Math.max(0, to - from - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)));
		}
		if (rooms.length !== 2) return;
		const fit = Math.min(...rooms).toFixed(1) + 'px';
		for (const who of [els.whoHome, els.whoAway]) who.style.setProperty('--mv-who-fit', fit);
	}
	// Sized to fit, not run past the edge (UV, 30 Oct: the height was held and
	// a long name ended in "…"): the picture, the gap and the names all scale
	// with the block's height, so its width over its height is fixed for a
	// given pair of names, measured as laid out (the names' full text, by a
	// Range, so a cut name counts whole). The height that just fits the room
	// across (the block's max-width) is that width divided by it. Both
	// players take the smaller (--mv-who-cap), as for the room, so a long
	// name shrinks the other player's too. Again with placeWho, after the
	// names are drawn and once the faces have loaded.
	const whoRange = document.createRange();
	function fitWho() {
		const caps = [];
		for (const who of [els.whoHome, els.whoAway]) {
			const person = who.querySelector('.mv-person');
			const h = person ? person.getBoundingClientRect().height : 0;
			if (!(h > 0)) continue;
			let text = 0;
			for (const line of person.querySelectorAll('.mv-name, .mv-full')) {
				whoRange.selectNodeContents(line);
				text = Math.max(text, whoRange.getBoundingClientRect().width);
			}
			const cs = getComputedStyle(person);
			// A doubles side's pictures are one row (.mv-pics), measured whole.
			const pic = person.querySelector('.mv-pics, .mv-pic');
			const across = (pic ? pic.getBoundingClientRect().width : 0) + (parseFloat(cs.columnGap) || 0) + text;
			const room = parseFloat(cs.maxWidth);
			if (across > 0 && room > 0) caps.push(room * h / across);
		}
		if (!caps.length) return;
		const cap = Math.max(0, Math.min(...caps) - 0.5).toFixed(1) + 'px';   // half a pixel spare for rounding
		for (const who of [els.whoHome, els.whoAway]) who.style.setProperty('--mv-who-cap', cap);
	}
	function followScores() {
		const watch = new MutationObserver(placeWho);
		for (const node of [els.scoreHome, els.scoreAway]) watch.observe(node, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
		new ResizeObserver(placeWho).observe(els.stage);
		landscape.addEventListener('change', placeWho);
		document.fonts.addEventListener('loadingdone', placeWho);   // the names' widths in their own faces
		placeWho();
	}

	// The scores read as buttons (UV, 30 Oct): one filter both share,
	// #mv-score-fx, on the unstretched group round each digit (match.css,
	// .mv-score-n), laying over the digit the buttons' green inner glow
	// (--match-glow-size, --match-win-glow-colour) and an inside shadow cast by
	// the light, built as the halves' (--page-inset-size) but stronger (UV,
	// 30 Oct: --match-score-inset-alpha, and --match-score-inset-reach times
	// the light's offset). The scores' SVGs have no
	// viewBox, so its units are px: a box-shadow's blur is twice the
	// deviation, and the offset is the light's own, set again whenever
	// page-light.js moves it.
	function buildScoreFx() {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('class', 'mv-fx-defs');
		svg.setAttribute('aria-hidden', 'true');
		svg.setAttribute('width', '0');
		svg.setAttribute('height', '0');
		const filter = document.createElementNS(SVG_NS, 'filter');
		filter.id = 'mv-score-fx';
		for (const [k, v] of Object.entries({ x: '-20%', y: '-20%', width: '140%', height: '140%' })) filter.setAttribute(k, v);
		const prim = (name, attrs) => {
			const e = document.createElementNS(SVG_NS, name);
			for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
			filter.append(e);
			return e;
		};
		prim('feFlood', { class: 'mv-glow-flood-win', result: 'green' });
		prim('feComposite', { in: 'green', in2: 'SourceAlpha', operator: 'out', result: 'greenOut' });
		const glowBlur = prim('feGaussianBlur', { in: 'greenOut', stdDeviation: '0', result: 'greenSoft' });
		prim('feComposite', { in: 'greenSoft', in2: 'SourceAlpha', operator: 'in', result: 'glow' });
		prim('feFlood', { class: 'mv-score-inset-flood', result: 'dark' });
		prim('feComposite', { in: 'dark', in2: 'SourceAlpha', operator: 'out', result: 'darkOut' });
		const move = prim('feOffset', { in: 'darkOut', dx: '0', dy: '0', result: 'darkMoved' });
		const insetBlur = prim('feGaussianBlur', { in: 'darkMoved', stdDeviation: '0', result: 'darkSoft' });
		prim('feComposite', { in: 'darkSoft', in2: 'SourceAlpha', operator: 'in', result: 'inset' });
		// The outline, as a button's: a line --match-break-stroke wide centred
		// on the digit's edge, the shape grown by half of it less the shape
		// shrunk by half of it, in green. Made here, in the unstretched group,
		// so it is even all round: a text stroke was stretched with the digit
		// (non-scaling-stroke does not reach text), 3.75px on its flat edges.
		const grow = prim('feMorphology', { in: 'SourceAlpha', operator: 'dilate', radius: '0', result: 'grown' });
		const shrink = prim('feMorphology', { in: 'SourceAlpha', operator: 'erode', radius: '0', result: 'shrunk' });
		prim('feComposite', { in: 'grown', in2: 'shrunk', operator: 'out', result: 'band' });
		prim('feFlood', { class: 'mv-score-line-flood', result: 'lineColour' });
		prim('feComposite', { in: 'lineColour', in2: 'band', operator: 'in', result: 'line' });
		const merge = prim('feMerge', {});
		// In the buttons' order: the fill, its glow, the line, the inside shadow over all
		for (const input of ['SourceGraphic', 'glow', 'line', 'inset']) {
			const node = document.createElementNS(SVG_NS, 'feMergeNode');
			node.setAttribute('in', input);
			merge.append(node);
		}
		svg.append(filter);
		els.stage.append(svg);
		const root = document.documentElement;
		const place = () => {
			const cs = getComputedStyle(root);
			const glow = px('--match-glow-size'), soft = px('--page-inset-size');
			if (!(glow >= 0) || !(soft >= 0)) { TDC.error(AREA, 'the scores\' glow or inside shadow has no size (--match-glow-size, --page-inset-size)', null, els.stageStatus); return; }
			const line = px('--match-break-stroke');
			if (line > 0) { grow.setAttribute('radius', (line / 2).toFixed(2)); shrink.setAttribute('radius', (line / 2).toFixed(2)); }
			const reach = px('--match-score-inset-reach');
			const k = reach > 0 ? reach : 1;
			glowBlur.setAttribute('stdDeviation', (glow / 2).toFixed(2));
			insetBlur.setAttribute('stdDeviation', (soft / 2).toFixed(2));
			move.setAttribute('dx', ((parseFloat(cs.getPropertyValue('--page-shadow-x')) || 0) * k).toFixed(2));
			move.setAttribute('dy', ((parseFloat(cs.getPropertyValue('--page-shadow-y')) || 0) * k).toFixed(2));
		};
		place();
		new MutationObserver(place).observe(root, { attributes: true, attributeFilter: ['style'] });
	}

	// A player's name and picture (UV, 30 Oct): the picture on the left (or
	// their initials in a circle, as on the season page), the display name on
	// the right with the full name under it, unless the two are the same.
	// p is a player as loadPlayers() keeps them (display_name, full_name,
	// avatar_path).
	function paintWho(node, p) {
		// Doubles (20261119124608): a list of the side's players. Their
		// pictures overlap in one row (.mv-pics, which fitWho measures as it
		// measures one picture) and each name is a line of its own.
		if (Array.isArray(p)) {
			if (p.length === 1) { paintWho(node, p[0]); return; }
			const pics = div('mv-pics');
			pics.append(...p.map(whoPic));
			const lines = div('mv-names');
			lines.append(...p.map((x) => div('mv-name', x.display_name)));
			const pair = div('mv-person mv-pair');
			pair.append(pics, lines);
			node.replaceChildren(pair);
			return;
		}
		const pic = whoPic(p);
		const names = div('mv-names');
		names.append(div('mv-name', p.display_name));
		const full = p.full_name;
		if (full !== p.display_name) {
			const line = div('mv-full');
			line.append(TDC.fullName(full, p.surname));   // the surname lighter (UV, 12 Nov)
			names.append(line);
		}
		const person = div('mv-person');
		person.append(pic, names);
		node.replaceChildren(person);
	}

	// One player's picture, or their initials (paintWho's, moved out so a
	// doubles side can draw two).
	const whoPic = (p) => TDCParts.face(p.avatar_path, p.display_name, { cls: 'mv-pic' });

	// ─── The break event (UV, 30 Oct) ─────────────────────────────────
	// A yellow ring, split like an X into a button per
	// break event (TDCMatchDef.BREAK_OUTCOME, so the names are defined once):
	// In at the top, Dry at the bottom, Scratch left and Foul right. The
	// chosen one is filled. As on /match/, nothing is chosen at first and a
	// choice can be changed, never cleared. A tap is match.js's setOutcome
	// (breakTap, step 2): it starts the frame and ends racking, and is saved
	// with the frame. Drawn in a 100 box: each quadrant a quarter circle (UV,
	// 3 Nov: the info left the hole, so they meet in the middle and are
	// easier to tap when small), its straight edges BREAK_RING.gap from the
	// X's lines on both sides, so the gap between two quadrants is even from
	// the middle to the rim. The words run along the rim (UV, 30 Oct), as big
	// as fits (UV, 3 Nov; breakWords). Dry's arc runs the other way round, so
	// it reads upright; Scratch reads upwards and Foul downwards, their tops
	// to the rim.
	//
	// Each word's capitals are centred in the band (UV, 30 Oct: the padding
	// was uneven): the word stands on its baseline, which is CAP / 2 of its
	// size off the band's middle, inwards where its top faces the rim and
	// outwards for Dry, whose top faces the hole. CAP is a Rushford Clean
	// capital's height for its size (1.05 with size-adjust, measured 30 Oct;
	// none of these words reaches below the baseline). Centring the font's
	// em box instead (dominant-baseline: central) left the capitals 0.15 of
	// their size off the middle, outwards on three and inwards on Dry.
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const BREAK_AT = { in: -90, foul: 0, dry: 90, scratch: 180 };   // each quadrant's middle, degrees clockwise from the right
	const BREAK_RING = { outer: 48, gap: 2.5 };
	const CAP = 1.05;

	const DEG = 180 / Math.PI;
	const at = (r, a) => [50 + r * Math.cos(a / DEG), 50 + r * Math.sin(a / DEG)].map((n) => n.toFixed(2)).join(' ');
	const norm = (a) => ((a + 540) % 360) - 180;   // an angle in degrees, brought into -180 to 180

	// A quarter: the rim's arc, then in to where its two straight edges meet,
	// gap from both of the X's lines, so on its middle gap × √2 out
	function sector(mid) {
		const { outer, gap } = BREAK_RING;
		const oa = Math.asin(gap / outer) * DEG;
		return `M ${at(outer, mid - 45 + oa)} A ${outer} ${outer} 0 0 1 ${at(outer, mid + 45 - oa)}`
			+ ` L ${at(gap * Math.SQRT2, mid)} Z`;
	}

	// A word's width in the display face for each unit of its size, for the
	// words' fit (breakWords, cornerBand): measured on the stage, and again
	// once the fonts are in (buildBreak). Nothing is kept while the stage is
	// not laid out (it measures 0), so a rough width stands in.
	const widths = new Map();
	let measurer = null;
	function wordWidth(label) {
		if (widths.has(label)) return widths.get(label);
		if (!measurer) {
			measurer = document.createElementNS(SVG_NS, 'svg');
			measurer.setAttribute('aria-hidden', 'true');
			measurer.style.cssText = 'position: absolute; width: 0; height: 0; overflow: hidden;';
			els.stage.append(measurer);
		}
		const text = document.createElementNS(SVG_NS, 'text');
		text.setAttribute('class', 'mv-measure');
		text.style.fontSize = '100px';
		text.textContent = label;
		measurer.append(text);
		const w = text.getComputedTextLength() / 100;
		text.remove();
		if (!(w > 0)) return 0.7 * label.length;
		widths.set(label, w);
		return w;
	}

	// The break words' size and the radius their capitals are centred on (UV,
	// 3 Nov: as big as fits the buttons): one size for all four (Claude), the
	// biggest at which the longest still fits its quarter, the special wins'
	// padding (0.46 of a capital) from the rim and from the straight edges.
	// The width is checked at the capitals' inner edge, where the quarter is
	// narrowest and where the words that read outwards stand.
	function breakWords() {
		const { outer, gap } = BREAK_RING;
		const longest = Math.max(...Object.values(TDCMatchDef.BREAK_OUTCOME).map(wordWidth));
		const place = (word) => {
			const cap = CAP * word, pad = cap * 0.46;
			return { pad, middle: outer - pad - cap / 2, inner: outer - pad - cap };
		};
		const fits = (word) => {
			const { pad, inner } = place(word);
			if (inner <= gap + pad) return false;
			return longest * word <= 2 * (Math.PI / 4 - Math.asin((gap + pad) / inner)) * inner;
		};
		let lo = 0, hi = outer;
		for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
		return { word: lo, middle: place(lo).middle };
	}

	// The arc a word stands on, centred on the angle mid and reaching half
	// either side of it, its capitals centred on the circle of radius middle:
	// clockwise (its top outwards), except in the lower half, where clockwise
	// would point its top down and out (a special win at 150° read nearly
	// upside down); exactly sideways (0°, 180°: Foul, Scratch) stays
	// clockwise. size: the words' size in the box. The break words' middle
	// is breakWords'. o: the circle's centre, the ring's unless given (a
	// special win's is its end of the green pill's).
	function wordArc(mid, size, half, middle, o = [50, 50]) {
		const lift = CAP * size / 2;
		const on = (r, a) => [o[0] + r * Math.cos(a / DEG), o[1] + r * Math.sin(a / DEG)].map((n) => n.toFixed(2)).join(' ');
		if (mid > 0 && mid < 180) {
			const r = middle + lift;
			return `M ${on(r, mid + half)} A ${r} ${r} 0 0 0 ${on(r, mid - half)}`;
		}
		const r = middle - lift;
		return `M ${on(r, mid - half)} A ${r} ${r} 0 0 1 ${on(r, mid + half)}`;
	}

	// ─── The special wins (UV, 2 Nov: in the green pill's corners) ────
	// Four buttons in the break buttons' style, in green: Break & finish and
	// Golden break at the breaker's end of the green pill, Reverse B&F and the
	// more button at the other (UV, 30 Oct), so they swap ends when the break
	// passes. In an end the first is the top one sideways and the left one
	// upright (Claude). Each is a pill bent round one of the green pill's
	// rounded corners (UV, 2 Nov: "a horizontal pill with text inside, then
	// bend the pill into the corner radius"; first they were quarter circles
	// filling the round ends): a band round the corner's circle, two
	// quadrants' gaps inside the pill's line (as the special wins lay round
	// the ring), as thick as its word needs (a capital and the break words'
	// padding either side, 0.46 of a capital; the word as big as fits, UV
	// 3 Nov, cornerBand), round at both ends, reaching
	// round the corner short of its straight edges. Its word runs along its
	// middle. Drawn in the break ring's 100 box from where the pill (#mv-pill,
	// sized by match.css) lies against it, so drawn again when the stage
	// resizes, the phone turns or the breaker changes. The corners they leave
	// free are the scores' (fitScores). A tap records the frame (specialWin);
	// which are offered follows the rules (paintButtons). The wins are named
	// by TDCMatchDef.RESULT_SHORT; the fourth button is the more pop-up, which
	// holds the walkovers.
	const WIN_SLOTS = [['break_and_finish', 'reverse_break_and_finish'], ['golden_break', 'more']];   // each slot: [the breaker's end, the other end]
	const WIN_WORDS = ['break_and_finish', 'reverse_break_and_finish', 'golden_break'];
	const landscape = matchMedia('(orientation: landscape)');

	// Where the green pill lies, in the break ring's box: its centre, half its
	// length and half its thickness, its corners' radius (rad), and whether
	// it runs across (sideways). null until both are laid out.
	function pillBox() {
		const br = els.breakRing.getBoundingClientRect(), pr = els.pill.getBoundingClientRect();
		if (!(br.width > 0) || !(pr.width > 0) || !(pr.height > 0)) return null;
		const u = 100 / br.width, thick = Math.min(pr.width, pr.height) / 2;
		const rad = Math.min(thick, parseFloat(getComputedStyle(els.pill).borderTopLeftRadius) || thick);
		return {
			cx: 50 + (pr.left + pr.width / 2 - br.left - br.width / 2) * u,
			cy: 50 + (pr.top + pr.height / 2 - br.top - br.height / 2) * u,
			half: Math.max(pr.width, pr.height) / 2 * u,
			thick: thick * u,
			rad: rad * u,
			wide: pr.width >= pr.height
		};
	}

	// A corner's band for a corner of radius rad (in the box): its outer and
	// inner radius, the radius its word is centred on, and its word's size.
	// fitScores keeps the digits clear of the inner one. The word is as big
	// as fits (UV, 3 Nov; it was 0.16 of the radius): one size for all three
	// (Claude), the biggest at which the longest, a padding clear of each end,
	// fits along the band (winBand's reach) at its capitals' inner edge. The
	// band thickens with it, so the scores' room shrinks.
	function cornerBand(rad) {
		const ro = rad - 2 * BREAK_RING.gap;
		const longest = Math.max(...WIN_WORDS.map((v) => wordWidth(TDCMatchDef.RESULT_SHORT[v] || v)));
		const band = (word) => {
			const cap = CAP * word, pad = cap * 0.46, h = cap + 2 * pad;
			return { ro, ri: ro - h, rm: ro - h / 2, h, word, cap, pad };
		};
		const fits = (word) => {
			const { ri, rm, h, cap, pad } = band(word);
			if (ri <= 0) return false;
			const half = Math.PI / 4 - (h / 2 + BREAK_RING.gap) / rm;
			return longest * word <= 2 * half * (rm - cap / 2) - 2 * pad;
		};
		let lo = 0, hi = Math.max(0, ro);
		for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
		const { ri, rm, h } = band(lo);
		return { ro, ri, rm, h, word: lo };
	}

	// One button: the band about (ox, oy), centred on the angle mid (degrees,
	// clockwise from the right) and reaching round the corner's quarter, short
	// of its straight edges by its round end and a quadrants' gap. Its
	// outline is points along each edge, so no arc's sweep has to be right.
	function winBand(band, ox, oy, mid) {
		const { ro, ri, rm, h } = band;
		const half = 45 - ((h / 2 + BREAK_RING.gap) / rm) * DEG, a1 = mid - half, a2 = mid + half;
		const pts = [];
		const at2 = (cx, cy, r, ang) => [cx + r * Math.cos(ang / DEG), cy + r * Math.sin(ang / DEG)];
		const arc = (cx, cy, r, from, to, n) => { for (let i = 0; i <= n; i++) pts.push(at2(cx, cy, r, from + (to - from) * i / n)); };
		const [c2x, c2y] = at2(ox, oy, rm, a2), [c1x, c1y] = at2(ox, oy, rm, a1);
		arc(ox, oy, ro, a1, a2, 32);                  // the outer edge, clockwise
		arc(c2x, c2y, h / 2, a2, a2 + 180, 10);      // round at the far end
		arc(ox, oy, ri, a2, a1, 32);                  // the inner edge, back
		arc(c1x, c1y, h / 2, a1 + 180, a1 + 360, 10); // round at the near end
		const d = 'M ' + pts.map((p) => p.map((n) => n.toFixed(2)).join(' ')).join(' L ') + ' Z';
		return { d, mid: norm(mid), half, wordR: rm, o: [ox, oy], centre: at2(ox, oy, rm, mid) };
	}

	// breakSide: who is breaking; home's end is the left one sideways and the
	// top one upright. With nobody breaking they sit as for home. Each button
	// carries its word's size (word, in the box).
	function winButtons(breakSide) {
		const box = pillBox();
		if (!box) return [];
		const band = cornerBand(box.rad);
		const out = [];
		[-1, 1].forEach((dir, end) => {
			const reach = dir * (box.half - box.rad), across = box.thick - box.rad;
			const pair = [-1, 1].map((side) => {
				// this corner's centre, and the angle midway round it: out along the
				// pill (dir) and out across it (side)
				const ox = box.cx + (box.wide ? reach : side * across), oy = box.cy + (box.wide ? side * across : reach);
				const mid = box.wide ? Math.atan2(side, dir) * DEG : Math.atan2(dir, side) * DEG;
				return winBand(band, ox, oy, mid);
			});
			pair.sort((p, q) => (box.wide ? p.centre[1] - q.centre[1] : p.centre[0] - q.centre[0]));
			const breakerEnd = (breakSide === 'away') === (end === 1);
			const values = WIN_SLOTS.map((slot) => slot[breakerEnd ? 0 : 1]);
			pair.forEach((q, j) => out.push(Object.assign({ value: values[j], word: band.word }, q)));
		});
		return out;
	}

	// The buttons' inside effects, each a layer of its own over or under them,
	// built as the halves' inset box-shadows are: every path is a button
	// filled, run through a filter that takes a colour from outside the shape,
	// (moves it,) softens it and cuts it back to inside the shape. A
	// box-shadow's blur is twice the Gaussian's deviation, and the box is 100
	// units across whatever its size on screen, so px become units by the
	// ring's size; set again when the ring resizes, and the shadow's offset
	// whenever the light moves.
	//   The glow (UV, 30 Oct: as the breaker's border glows), under the
	//   buttons, so their shadow falls on their lines and words, not on it:
	//   yellow in the break buttons, green in the special wins.
	//   The shadow (UV, 30 Oct: inside the buttons as well as out, cast by the
	//   light as everything else's): the halves' own inset shadow
	//   (--page-inset-*, offset by --page-shadow-x / -y from page-light.js),
	//   over the buttons, so it falls across a chosen one's fill and word.
	//   Their outside shadow is the score digits', on the buttons' layer
	//   (match.css, .mv-break-lines).
	const px = (name) => parseFloat(getComputedStyle(els.stage).getPropertyValue(name));

	function effectLayer(cls, filters) {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', '0 0 100 100');
		svg.setAttribute('class', cls);
		svg.setAttribute('aria-hidden', 'true');
		const defs = document.createElementNS(SVG_NS, 'defs');
		const parts = {};
		for (const [id, steps] of Object.entries(filters)) {
			const filter = document.createElementNS(SVG_NS, 'filter');
			filter.id = id;
			for (const [k, v] of Object.entries({ x: '-50%', y: '-50%', width: '200%', height: '200%' })) filter.setAttribute(k, v);
			parts[id] = steps((name, attrs) => {
				const e = document.createElementNS(SVG_NS, name);
				for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
				filter.append(e);
				return e;
			});
			defs.append(filter);
		}
		const shapes = document.createElementNS(SVG_NS, 'g');
		svg.append(defs, shapes);
		// list: [{ d, filter, value, cls }], the filter by id, value the button's
		// (setOff finds a disabled button's glow by it), cls a class (a break
		// quadrant's moves with the yellow toggle: mv-knob-part)
		const paint = (list) => shapes.replaceChildren(...list.map(({ d, filter, value, cls }) => {
			const path = document.createElementNS(SVG_NS, 'path');
			path.setAttribute('d', d);
			path.setAttribute('filter', `url(#${filter})`);
			if (value) path.dataset.value = value;
			if (cls) path.setAttribute('class', cls);
			return path;
		}));
		return { svg, parts, paint };
	}

	function buildGlow() {
		const glow = (flood) => (prim) => {
			prim('feFlood', { class: flood, result: 'colour' });
			prim('feComposite', { in: 'colour', in2: 'SourceAlpha', operator: 'out', result: 'outside' });
			const blur = prim('feGaussianBlur', { in: 'outside', stdDeviation: '0', result: 'soft' });
			prim('feComposite', { in: 'soft', in2: 'SourceAlpha', operator: 'in' });
			return { blur };
		};
		const layer = effectLayer('mv-break-glow', { 'mv-glow-break': glow('mv-glow-flood'), 'mv-glow-win': glow('mv-glow-flood-win') });
		const size = () => {
			const box = layer.svg.getBoundingClientRect().width, glowPx = px('--match-glow-size');
			if (!(box > 0)) return;
			if (!(glowPx >= 0)) { TDC.error(AREA, 'the buttons\' glow has no size (--match-glow-size)', null, els.stageStatus); return; }
			for (const part of Object.values(layer.parts)) part.blur.setAttribute('stdDeviation', (glowPx / 2 / (box / 100)).toFixed(3));
		};
		new ResizeObserver(size).observe(layer.svg);
		return layer;
	}

	function buildInset() {
		const layer = effectLayer('mv-break-inset', { 'mv-inset': (prim) => {
			prim('feFlood', { class: 'mv-inset-flood', result: 'colour' });
			prim('feComposite', { in: 'colour', in2: 'SourceAlpha', operator: 'out', result: 'outside' });
			const move = prim('feOffset', { in: 'outside', dx: '0', dy: '0', result: 'moved' });
			const blur = prim('feGaussianBlur', { in: 'moved', stdDeviation: '0', result: 'soft' });
			prim('feComposite', { in: 'soft', in2: 'SourceAlpha', operator: 'in' });
			return { move, blur };
		} });
		const { move, blur } = layer.parts['mv-inset'];
		const root = document.documentElement;
		const place = () => {
			const box = layer.svg.getBoundingClientRect().width;
			if (!(box > 0)) return;
			const k = 100 / box, cs = getComputedStyle(root);
			const dx = parseFloat(cs.getPropertyValue('--page-shadow-x')) || 0;
			const dy = parseFloat(cs.getPropertyValue('--page-shadow-y')) || 0;
			const soft = px('--page-inset-size');
			if (!(soft >= 0)) { TDC.error(AREA, 'the buttons\' inside shadow has no size (--page-inset-size)', null, els.stageStatus); return; }
			move.setAttribute('dx', (dx * k).toFixed(3));
			move.setAttribute('dy', (dy * k).toFixed(3));
			blur.setAttribute('stdDeviation', (soft / 2 * k).toFixed(3));
		};
		new ResizeObserver(place).observe(layer.svg);
		// page-light.js writes the light's place on <html>'s style, at most 15
		// times a second
		new MutationObserver(place).observe(root, { attributes: true, attributeFilter: ['style'] });
		return layer;
	}

	// A button: its outline and its word on an arc, as a radio
	function choice(cls, value, label, d, arcId, arcD, defs) {
		const g = document.createElementNS(SVG_NS, 'g');
		g.classList.add(cls);
		g.dataset.value = value;
		g.setAttribute('role', 'radio');
		g.setAttribute('aria-checked', 'false');
		g.setAttribute('aria-label', label);
		g.setAttribute('tabindex', '0');
		const path = document.createElementNS(SVG_NS, 'path');
		path.setAttribute('d', d);
		const arc = document.createElementNS(SVG_NS, 'path');
		arc.id = arcId;
		arc.setAttribute('d', arcD);
		defs.append(arc);
		const text = document.createElementNS(SVG_NS, 'text');
		text.setAttribute('aria-hidden', 'true');
		const onArc = document.createElementNS(SVG_NS, 'textPath');
		onArc.setAttribute('href', '#' + arcId);
		onArc.setAttribute('startOffset', '50%');
		onArc.textContent = label;
		text.append(onArc);
		g.append(path, text);
		return g;
	}

	let repaintWins = null, winsBreaker = null, winsShown = null;   // buildBreak's paintWins, and the breaker and buttons (shownKey) it last drew for
	let knobSide = null;   // the side the yellow toggle stands at (placeKnob), behind the breaker while the ring's dots run
	function buildBreak() {
		const svg = document.createElementNS(SVG_NS, 'svg');
		svg.setAttribute('viewBox', '0 0 100 100');
		svg.setAttribute('class', 'mv-break-lines');
		const defs = document.createElementNS(SVG_NS, 'defs');
		const ring = document.createElementNS(SVG_NS, 'g');
		ring.setAttribute('role', 'radiogroup');
		ring.setAttribute('aria-label', 'Break event');
		ring.classList.add('mv-knob-part');   // slides with the yellow toggle (match.css); the special wins stay
		const wins = document.createElementNS(SVG_NS, 'g');
		wins.setAttribute('role', 'radiogroup');
		wins.setAttribute('aria-label', 'Special wins');
		svg.append(defs, ring, wins);
		for (const [value, label] of Object.entries(TDCMatchDef.BREAK_OUTCOME)) {
			if (!(value in BREAK_AT)) {
				TDC.error(AREA, `the break ring has no place for "${value}"`, null, els.stageStatus);
				continue;
			}
			ring.append(choice('mv-break-q', value, label, sector(BREAK_AT[value]), 'mv-break-arc-' + value, '', defs));
		}
		// The break words as big as fits (breakWords): each word's size and
		// its arc, by the rim
		const fitBreakWords = () => {
			const { word, middle } = breakWords();
			for (const g of ring.querySelectorAll('.mv-break-q')) {
				const value = g.dataset.value;
				defs.querySelector('#mv-break-arc-' + value).setAttribute('d', wordArc(BREAK_AT[value], word, 44, middle));
				g.querySelector('text').style.fontSize = word.toFixed(2) + 'px';
			}
		};
		fitBreakWords();
		const glow = buildGlow(), inset = buildInset();
		let buttons = [];

		// The glows inside the green pill stop at its buttons (UV, 30 Oct: a
		// glow never lies inside a button; a rectangle round the group, the
		// first way, cut it with hard edges beside their rounded corners): the
		// pill gets a mask (--mv-glow-mask, used by match.css: .mv-pill::before,
		// its own green glow and inside shadow), an SVG the size of the pill
		// inside its line, where that layer starts, and so does each half's
		// .mv-breaker-glow, the breaker's yellow glow, the size of its box;
		// each hides the glow inside the special wins,
		// each grown by half a line so no glow lies under an outline, and shows
		// it everywhere else, the gaps between them included. Drawn from the
		// same shapes as the buttons, in the ring's box placed where it sits on
		// the pill, whenever the buttons are. (Until 2 Nov the breaker's glow
		// was each screen half's, masked the same way round the ring as well;
		// the ring now slides, and its yellow pill keeps the glow clear of it.)
		const glowMasks = () => {
			const br = els.breakRing.getBoundingClientRect();
			const line = px('--match-break-stroke');
			if (!(br.width > 0) || !buttons.length) return;
			const u = br.width / 100;
			// Only what is shown (shownByRules): a hidden button leaves the glow
			const holes = buttons.filter((b) => shownByRules(b.value)).map((b) => `<path d="${b.d}"/>`).join('');
			// The breaker's glow (UV, 2 Nov: behind the buttons and the score,
			// never in them) also keeps out of the whole yellow pill, where the
			// break ring slides: two rings long, its radius --mv-knob-reach
			const reach = BREAK_RING.outer + 2 * BREAK_RING.gap, wide = landscape.matches;
			const [yw, yh] = wide ? [4 * reach, 2 * reach] : [2 * reach, 4 * reach];
			const yellow = `<rect x="${50 - yw / 2}" y="${50 - yh / 2}" width="${yw}" height="${yh}" rx="${reach}"/>`;
			for (const side of [els.pill, ...els.breakerGlows]) {
				const box = side.getBoundingClientRect(), inset = side === els.pill ? line : 0;
				const sr = { left: box.left + inset, top: box.top + inset, width: box.width - 2 * inset, height: box.height - 2 * inset };
				if (!(sr.width > 0) || !(sr.height > 0)) continue;
				const w = sr.width.toFixed(2), h = sr.height.toFixed(2);
				const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
					+ `<mask id="m"><rect width="100%" height="100%" fill="#fff"/>`
					+ `<g transform="translate(${(br.left - sr.left).toFixed(2)} ${(br.top - sr.top).toFixed(2)}) scale(${u.toFixed(4)})" fill="#000" stroke="#000" stroke-width="${(line / u).toFixed(3)}">${holes}${side === els.pill ? '' : yellow}</g></mask>`
					+ `<rect width="100%" height="100%" mask="url(#m)"/></svg>`;
				side.style.setProperty('--mv-glow-mask', `url("data:image/svg+xml,${encodeURIComponent(mask)}")`);
			}
			// The line between the halves (their inside shadow, match.css,
			// .mv-side::before) hidden behind the yellow pill while it shows
			// (UV, 2 Nov), not behind the green one
			// Since UV's next look (2 Nov), out of the whole green pill inside its
			// line, where the centre line is green (match.css, .mv-split), breaks
			// recorded or not; the yellow pill lies inside it.
			const pr = els.pill.getBoundingClientRect(), rad = Math.max(0, (parseFloat(getComputedStyle(els.pill).borderTopLeftRadius) || 0) - line);
			for (const side of [els.p0, els.p1]) {
				const sr = side.getBoundingClientRect();
				const w = sr.width.toFixed(2), h = sr.height.toFixed(2);
				const hole = `<rect x="${(pr.left - sr.left + line).toFixed(2)}" y="${(pr.top - sr.top + line).toFixed(2)}" width="${(pr.width - 2 * line).toFixed(2)}" height="${(pr.height - 2 * line).toFixed(2)}" rx="${rad.toFixed(2)}"/>`;
				const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
					+ `<mask id="m"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${hole}</g></mask>`
					+ `<rect width="100%" height="100%" mask="url(#m)"/></svg>`;
				side.style.setProperty('--mv-split-mask', `url("data:image/svg+xml,${encodeURIComponent(mask)}")`);
			}
		};
		// The buttons follow the pill, whose shape changes with the stage's
		// (UV, 2 Nov), so they are drawn again, and their masks with them,
		// whenever it resizes
		new ResizeObserver(() => paintWins()).observe(els.stage);

		// The special wins and both effect layers, drawn for how the phone is
		// held, where the pill lies and who is breaking
		const paintWins = () => {
			winsBreaker = knobSide;   // where the toggle stands, so they swap ends with it (placeKnob)
			winsShown = shownKey();
			buttons = winButtons(winsBreaker);
			const winDefs = document.createElementNS(SVG_NS, 'defs');
			wins.replaceChildren(winDefs, ...buttons.map((b) => {
				if (b.value === 'more') return moreButton(b, b.word);
				const label = TDCMatchDef.RESULT_SHORT[b.value];
				if (!label) TDC.error(AREA, `no short name for the special win "${b.value}"`, null, els.stageStatus);
				const g = choice('mv-win-q', b.value, label || b.value, b.d, 'mv-win-arc-' + b.value, wordArc(b.mid, b.word, b.half, b.wordR, b.o), winDefs);
				g.querySelector('text').style.fontSize = b.word.toFixed(2) + 'px';   // as big as fits the band (cornerBand)
				g.setAttribute('aria-label', TDCMatchDef.RESULT_EVENT[b.value] || label);
				return g;
			}));
			// The glow and inside shadow only under what is shown (shownByRules)
			const shapes = [
				...Object.keys(BREAK_AT).filter(shownByRules).map((v) => ({ d: sector(BREAK_AT[v]), kind: 'break', value: v })),
				...buttons.filter((b) => shownByRules(b.value)).map((b) => ({ d: b.d, kind: 'win', value: b.value }))
			];
			const knob = (s) => (s.kind === 'break' ? 'mv-knob-part' : undefined);
			glow.paint(shapes.map((s) => ({ d: s.d, filter: s.kind === 'break' ? 'mv-glow-break' : 'mv-glow-win', value: s.value, cls: knob(s) })));
			inset.paint(shapes.map((s) => ({ d: s.d, filter: 'mv-inset', cls: knob(s) })));
			// Offered and greyed as the match stands, once the glow is drawn, so
			// a disabled button's glow is hidden with it (setOff)
			if (MATCH && draft) paintButtons();
			requestAnimationFrame(glowMasks);   // once the turned layout is in
		};
		paintWins();
		repaintWins = paintWins;
		landscape.addEventListener('change', paintWins);
		// The words measured again in the display face once it is in, and
		// everything sized from them drawn again
		document.fonts.ready.then(() => {
			widths.clear();
			fitBreakWords();
			paintWins();
			fitScores();
		});

		svg.addEventListener('click', (e) => {
			const q = e.target.closest('.mv-break-q, .mv-win-q');
			if (!q || q.classList.contains('is-off')) return;   // disabled: nothing happens
			if (q.classList.contains('mv-break-q')) breakTap(q);
			else if (q.classList.contains('mv-more-q')) showMore();
			else specialWin(q.dataset.value);
		});
		svg.addEventListener('keydown', (e) => {
			const q = e.target.closest('.mv-break-q, .mv-win-q');
			if (!q || (e.key !== 'Enter' && e.key !== ' ')) return;
			e.preventDefault();
			q.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
		els.breakRing.append(glow.svg, svg, inset.svg);
		// the ring's outside, as a share of its box: the yellow pill's glow stops there
		els.stage.style.setProperty('--mv-break-rim', String(BREAK_RING.outer * 2 / 100));
		// and how far the rings slide either way from the middle, in the box: the
		// yellow pill's radius, two quadrants' gaps outside the ring (match.css,
		// --mv-knob-reach)
		els.stage.style.setProperty('--mv-knob-reach', String(BREAK_RING.outer + 2 * BREAK_RING.gap));
	}

	// The more button: a special win's shape, three dots along its round edge
	// (about its end's centre, b.o) in place of a word (the display face has no ellipsis), a button that opens
	// the more pop-up rather than a choice.
	function moreButton(b, size) {
		const g = document.createElementNS(SVG_NS, 'g');
		g.classList.add('mv-win-q', 'mv-more-q');
		g.dataset.value = 'more';
		g.setAttribute('role', 'button');
		g.setAttribute('aria-label', 'More: walkovers, abandon the frame, pause the match');
		g.setAttribute('aria-haspopup', 'dialog');
		g.setAttribute('tabindex', '0');
		const path = document.createElementNS(SVG_NS, 'path');
		path.setAttribute('d', b.d);
		g.append(path);
		const cap = CAP * size, step = (cap * 0.75 / b.wordR) * DEG;
		for (const k of [-1, 0, 1]) {
			const a = (b.mid + k * step) / DEG;
			const dot = document.createElementNS(SVG_NS, 'circle');
			dot.setAttribute('class', 'mv-more-dot');
			dot.setAttribute('cx', (b.o[0] + b.wordR * Math.cos(a)).toFixed(2));
			dot.setAttribute('cy', (b.o[1] + b.wordR * Math.sin(a)).toFixed(2));
			dot.setAttribute('r', (cap * 0.16).toFixed(2));
			g.append(dot);
		}
		return g;
	}

	function markChosen(root, sel, value) {
		for (const g of root.querySelectorAll(sel)) {
			const on = g.dataset.value === value;
			g.classList.toggle('is-on', on);
			g.setAttribute('aria-checked', String(on));
		}
	}

	buildBreak();
	buildScoreFx();
	followScores();

	// ─── The info (UV, 30 Oct; out of the break ring 3 Nov) ───────────
	// In the grey info rings (match.css, .mv-info), the old page's frame line
	// in two parts: above, the frame in play and the most frames the match
	// can take where there is a most (race to 5: 9, as 5 + 4 decides it; best
	// of n and n fixed frames: n; timed and free play: none), or Final once
	// it is decided (matchOver, as /match/ reckons it); below, the win
	// condition as /match/ words it (free play alone, the rest with their
	// number). Worked out here and written by paintInfo once the toggle's
	// next place is known (paintBreaker), never faded (UV, 3 Nov): the end
	// the break ring is about to slide over keeps what it shows until it is
	// under the ring, and is written then, so the ring it uncovers already
	// holds the new words.
	let infoWords = null;
	function paintRingIcon() {
		const rules = MATCH.rules;
		const type = rules.win_condition_type, t = Number(rules.win_condition_target);
		const most = !(t > 0) ? null : type === 'race_to' ? 2 * t - 1 : (type === 'best_of' || type === 'fixed_frames') ? t : null;
		const wc = WIN_CONDITION[type];
		if (!wc) TDC.error(AREA, `unknown win condition "${type}"`, null, els.stageStatus);
		const sets = setsNow();
		infoWords = [
			matchOver() ? 'Final' : sets ? `Set ${sets.sets.length + (!sets.sets.length || sets.sets[sets.sets.length - 1].winner ? 1 : 0)}` : `Frame ${nextFrameNo()}${most ? '/' + most : ''}`,
			TDCMatchDef.winSaid(type, rules.win_condition_target)
		];
	}
	function paintInfo() {
		if (!infoWords) return;
		const shown = ringEl();
		for (const box of els.infos) {
			box.setAttribute('aria-hidden', String(box !== shown));
			const end = box.dataset.for;
			if (end === knobWant && (end !== knobSide || knobSliding)) continue;   // about to be covered: written once it is
			box.querySelectorAll('.mv-frame, .mv-target').forEach((node, i) => {
				if (node.textContent !== infoWords[i]) node.textContent = infoWords[i];
			});
		}
	}

	// The info ring the idle round plays in (UV, 3 Nov; until 9 Dec every
	// call's dots played there too): the middle one while breaks are not recorded; while they are,
	// the one at the end the break ring is not at; and while nobody is known
	// to break (the break ring in the middle, the ends showing only their
	// grey dots), the yellow pill, the dots on a circle along its line round
	// the break ring (UV, 3 Nov: "saves on yellow").
	function ringEl() {
		if (!els.stage.hasAttribute('data-breaks')) return els.infos.find((b) => b.dataset.for === 'middle');
		if (!knobSide) return els.yellow;
		return els.infos.find((b) => b.dataset.for === (knobSide === 'home' ? 'away' : 'home'));
	}
	// Whether a call is out (TDCNet.onAsk, at the end): the yellow toggle waits
	// for it before sliding, and the idle round does not play meanwhile. Until
	// 9 Dec read from the ring's own dots, which every call played on
	let callOut = false;
	const ringsBusy = () => callOut;
	// A CSS time (0.3s, 300ms) in ms
	const timeMs = (s) => (parseFloat(s) || 0) * (/ms\s*$/.test(s) ? 1 : 1000);

	// ─── The yellow toggle (UV, 2 Nov) ────────────────────────────────
	// While breaks are recorded, a yellow pill two rings long runs round the
	// break ring, and the break ring moves in it, as
	// the team card's switches move: to the breaker's end, the middle while
	// nobody is known. The special wins swap ends with it, and the breaker's
	// yellow glow inside the green pill goes to that half (match.css,
	// --mv-knob: -1 home, 0 nobody, 1 away). It moves only once the load is
	// done: while a call is out (a frame saving, another phone's frame being
	// read) it waits, and slides as it comes back, as a switch's knob
	// does; a break tap sends nothing and moves nothing. Drawn where it
	// stands, without sliding, the first time (the page opening). Its side is
	// also data-knob on the stage, unset while nobody is known to break (the
	// info rings shrunk to their dots, match.css). Once a slide is over the
	// end it covered gets the new words (paintInfo).
	let knobWant = null, knobDrawn = false, knobSliding = false, slideTimer = null;
	function paintBreaker(side) {
		knobWant = MATCH && MATCH.rules.track_breaks ? side || null : null;
		els.stage.toggleAttribute('data-breaks', shownByRules('in'));
		paintInfo();
		if (!knobDrawn) { placeKnob(); return; }
		// A frame is drawn before its save is asked for, so no call is out
		// yet: asked again once this task is done
		setTimeout(() => { if (!ringsBusy()) placeKnob(); }, 0);
	}
	function placeKnob() {
		if (knobSide === knobWant && knobDrawn) return;
		knobSide = knobWant;
		if (!knobDrawn) els.stage.classList.add('mv-knob-still');
		els.stage.style.setProperty('--mv-knob', knobSide === 'home' ? '-1' : knobSide === 'away' ? '1' : '0');
		if (knobSide) els.stage.dataset.knob = knobSide;
		else delete els.stage.dataset.knob;
		if (!knobDrawn) {
			knobDrawn = true;
			requestAnimationFrame(() => requestAnimationFrame(() => els.stage.classList.remove('mv-knob-still')));
		} else {
			// Written once the slide is over and the covered ring has faded out
			// altogether (the dots' reveal can slow its fade: dots.css)
			knobSliding = true;
			clearTimeout(slideTimer);
			const covered = () => {
				const box = els.infos.find((b) => b.dataset.for === knobSide);
				if (box && +getComputedStyle(box).opacity > 0) { slideTimer = setTimeout(covered, 100); return; }
				knobSliding = false;
				paintInfo();
			};
			slideTimer = setTimeout(covered, timeMs(getComputedStyle(els.stage).getPropertyValue('--control-motion')));
		}
		paintInfo();
		if (knobSide !== winsBreaker && repaintWins) repaintWins();
	}

	// ─── The stage's buttons ──────────────────────────────────────────
	// The four special wins keep their places (the stage keeps its shape),
	// but a button the match's settings rule out is hidden (UV, 30 Oct; the
	// old card's footer "offers only what the settings allow", design §2):
	// breaks not tracked, the break ring and every special win, since a
	// special win needs a break event; Break & finish off, B&F and golden
	// break; golden break off, GB; reverse B&F off, rB&F. The more button
	// always stays. One that the settings allow but that cannot act now is
	// greyed, as before (paintButtons).
	function shownByRules(value) {
		if (!MATCH || value === 'more') return true;   // drawn before the match is read: all
		return TDCFrameCard.shownByRules(MATCH.rules, value);
	}
	// What is shown, as one string, so the stage knows when to draw again.
	// A declaration, since buildBreak runs before this line is reached.
	function shownKey() {
		return [...Object.keys(BREAK_AT), ...WIN_SLOTS.flat()].filter(shownByRules).join();
	}

	// Which sides a special win can go to on the frame in play
	const winSides = (ev) => ['home', 'away'].filter((s) => resultsFor(s, draft.break_side).includes(ev));

	// Whether a button can act now: exactly match.js's rules for its
	// controls, through its own functions. The break event: renderBreakRow
	// showed it while breaks are tracked, somebody is breaking and the match
	// is not over, disabled for a watcher. A special win: renderHalf offered
	// it by resultsFor and disabled it by resultDisabled (and mbtn for a
	// watcher), with none once the match is over.
	const breakOn = () => canEdit && MATCH.rules.track_breaks && !!draft.break_side && !matchOver();
	const winOn = (ev) => canEdit && !matchOver() && winSides(ev).length > 0 && !resultDisabled(ev);

	// The break ring and the special wins, as the match stands. Called by
	// renderStage, and by buildBreak when the phone turns and they are drawn
	// again. A button that cannot act is disabled, as the old page's were:
	// greyed, out of the tab order, and a tap on it does nothing (UV, 30 Oct).
	function paintButtons() {
		for (const q of els.breakRing.querySelectorAll('.mv-break-q, .mv-win-q')) {
			const gone = !shownByRules(q.dataset.value);
			q.classList.toggle('is-gone', gone);
			q.toggleAttribute('aria-hidden', gone);
		}
		for (const q of els.breakRing.querySelectorAll('.mv-break-q')) setOff(q, !breakOn());
		markChosen(els.breakRing, '.mv-break-q', draft.break_outcome);
		for (const q of els.breakRing.querySelectorAll('.mv-win-q:not(.mv-more-q)')) {
			setOff(q, !winOn(q.dataset.value));
			q.setAttribute('aria-checked', 'false');
		}
	}
	function setOff(q, off) {
		q.classList.toggle('is-off', off);
		// and its glow, a layer of its own under the buttons (UV, 30 Oct: a
		// disabled button is grey with no glow; match.css)
		const glow = els.breakRing.querySelector(`.mv-break-glow path[data-value="${q.dataset.value}"]`);
		if (glow) glow.classList.toggle('is-off', off);
		q.setAttribute('aria-disabled', String(off));
		q.setAttribute('tabindex', off || q.classList.contains('is-gone') ? '-1' : '0');
	}

	// A break ring button: setOutcome. No dots: nothing is sent to the
	// network, and on this page the dots are the cream ring's, for network
	// calls (UV, 30 Oct); a pretend 0.2 s wait blanked the ring for a second
	// on every tap (UV: "glitching").
	function breakTap(q) {
		if (!MATCH || q.classList.contains('is-off')) return;
		setOutcome(q.dataset.value);
	}

	// A special win: the frame to the side it can go to, or the page asks
	// whose when the rules allow either (B&F without "needs the breaker").
	function specialWin(ev) {
		if (!MATCH || !winOn(ev)) return;
		const sides = winSides(ev);
		if (sides.length === 1) { saveFrame(sides[0], ev); return; }
		showWhoOverlay(ev, sides);
	}

	// Everything the page has to tell whoever is at the stage is said on the
	// message pill (docs/design/new-ui.md §6, 7 Dec: "the notices through the
	// message pill"). It was three places: the notice under the stage, out of
	// sight while scoring; a note over the stage's foot; and the status line
	// beside it. One painter decides what the pill says, most pressing first:
	//   1  somebody else has scored, or a change was refused  (until answered)
	//   2  an error on the status line                        (until OK)
	//   3  the question on the yellow pill (the lag), with anything from
	//      4 or 5 as its smaller line
	//   4  a message on the status line                       (a few seconds)
	//   5  offline, or changes still to send
	//   6  "Watching this match", once, to somebody who cannot score
	// The status line itself (#stage-status) is still what every call writes
	// to (TDC.status, TDC.error, the dots); it is kept on the page out of
	// sight and read here, so no caller changed.
	const NOTE_SAID_MS = 5000;    // how long a message that is not an error stays
	const NOTE_WATCH_MS = 6000;   // how long "Watching this match" stays
	let noteStale = null;     // { text, hint, act }: act the button's data-act ('refreshnow' or 'noteok')
	let noteOffline = null;   // { text, hint }
	let noteSaid = null;      // { text, error, links } from the status line
	let noteWatch = '';       // 'due' until it has been on the pill, 'up' while it is, 'done' after
	let lagWords = '';        // the question asked on the yellow pill
	let saidTimer = 0, watchTimer = 0;
	function paintStageNote() {
		if (noteStale) {
			stageMessage(noteStale.text, { hint: noteStale.hint,
				buttons: [mbtn(noteStale.act === 'refreshnow' ? 'Refresh' : 'OK', 'primary', { act: noteStale.act })] });
			return;
		}
		if (noteSaid && noteSaid.error) {
			const ours = /^TDC \(Error\):\s*/.test(noteSaid.text);
			stageMessage(ours ? 'TDC (Error)' : noteSaid.text, { hint: ours ? noteSaid.text.replace(/^TDC \(Error\):\s*/, '') : '',
				buttons: [...noteSaid.links, mbtn('OK', '', { act: 'noteok' })] });
			return;
		}
		const lag = stageAsk === 'lag' ? lagWords : '';
		if (lag) { stageMessage(lag, { hint: noteSaid ? noteSaid.text : noteOffline ? noteOffline.text : '' }); return; }
		if (noteSaid) { stageMessage(noteSaid.text, { buttons: noteSaid.links }); return; }
		if (noteOffline) { stageMessage(noteOffline.text, { hint: noteOffline.hint }); return; }
		if (noteWatch === 'due' || noteWatch === 'up') {
			stageMessage('Watching this match', { hint: noEditNote || 'Only the players and venue staff can score it.' });
			if (noteWatch === 'due') {
				noteWatch = 'up';
				watchTimer = setTimeout(() => { noteWatch = 'done'; paintStageNote(); }, NOTE_WATCH_MS);
			}
			return;
		}
		stageMessage(null);
	}
	// The status line read onto the pill each time it changes
	function readStatusLine() {
		clearTimeout(saidTimer);
		const text = els.stageStatus.textContent.trim();
		if (!text) noteSaid = null;
		else {
			noteSaid = { text, error: els.stageStatus.classList.contains('error'),
				links: [...els.stageStatus.querySelectorAll('a')].map((a) => a.cloneNode(true)) };
			if (!noteSaid.error) saidTimer = setTimeout(() => { noteSaid = null; paintStageNote(); }, NOTE_SAID_MS);
		}
		paintStageNote();
	}
	new MutationObserver(readStatusLine).observe(els.stageStatus, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
	// OK on the pill: what it said has been read
	function noteAnswered() {
		noteStale = null;
		clearTimeout(saidTimer);
		noteSaid = null;
		paintStageNote();
	}

	function setOutcome(value) {
		if (!canEdit) return;
		if (!value) return;
		// The chosen one tapped again clears it (UV, 9 Dec: "clicking on a
		// selected break event should clear the event"), saved as cleared
		// (tdc_set_break_in_play takes null, 20261209112347)
		if (draft.break_outcome === value) {
			draft.break_outcome = null;
			draft.remoteBreak = false;
			TDC.status(els.stageStatus, '', '');
			saveBreakInPlay();
			renderStage();
			renderTimePanel();
			renderHistory();
			return;
		}
		draft.break_outcome = value;
		draft.remoteBreak = false;   // this phone's own now, if it was another's
		// Entering a break event is what starts the frame and ends racking.
		beginFrame();
		TDC.status(els.stageStatus, '', '');
		saveBreakInPlay();
		renderStage();
		renderTimePanel();
		renderHistory();
	}

	let whoDrawn = null;
	function renderStage() {
		// The frame in play and what the match is played to, in the ring
		paintRingIcon();
		tourRow();   // How to score in the nav menu, while it could show

		if (overlayMode === null) els.overlay.hidden = true;
		// The lag, asked on the yellow pill while nobody knows who breaks
		// (UV, 30 Nov; askLag), and put away once somebody does
		const needsBreak = MATCH.rules.track_breaks && !draft.break_side && !matchOver();
		if (needsBreak) askLag();
		else if (stageAsk === 'lag') clearStageAsk();

		// renderHalf's work, on the new stage: the score, who breaks, the
		// names and pictures (drawn again only when the people change), and
		// the score and name as the plain-win button while a win can be given.
		const digits = Math.max(String(scoreOf('home')).length, String(scoreOf('away')).length);
		paintScore(els.scoreHome, scoreOf('home'), digits);
		paintScore(els.scoreAway, scoreOf('away'), digits);
		paintBreaker(draft.break_side);
		// Doubles (20261119124608): every player of the side, not only the first.
		const who = ['home', 'away'].map((s) => JSON.stringify(MATCH[s].players.map(player))).join('|');
		if (who !== whoDrawn) {
			whoDrawn = who;
			paintWho(els.whoHome, MATCH.home.players.map(player));
			paintWho(els.whoAway, MATCH.away.players.map(player));
			// On the stage a picture opens the player's profile (UV, 5 Nov);
			// the More pop-up's walkover boxes are buttons and keep theirs.
			for (const [who, side] of [[els.whoHome, 'home'], [els.whoAway, 'away']]) {
				who.querySelectorAll('.mv-pic').forEach((pic, i) => TDC.profilePic(pic, MATCH[side].players[i]));
			}
			placeWho();   // sized to the new names (fitWho)
		}
		const winnable = !matchOver() && canEdit && !resultDisabled('win');
		for (const [half, side] of [[els.p0, 'home'], [els.p1, 'away']]) {
			half.toggleAttribute('data-winnable', winnable);
			const name = MATCH[side].name;
			// the score (for the keyboard) and the player's half of the green
			// pill (the tap, .mv-hit; UV, 2 Nov: only the space inside the pill),
			// no longer the name
			for (const part of half.querySelectorAll('.mv-score, .mv-hit')) {
				if (winnable) Object.assign(part.dataset, { act: 'result', side, value: 'win' });
				else { delete part.dataset.act; delete part.dataset.side; delete part.dataset.value; }
			}
			const score = half.querySelector('.mv-score');
			score.setAttribute('role', 'button');
			score.tabIndex = winnable ? 0 : -1;
			score.setAttribute('aria-disabled', String(!winnable));
			score.setAttribute('aria-label', `${name}: ${scoreOf(side)}. Tap to give ${name} this frame`);
		}
		// renderBreakRow's and the special wins' work: the break ring and the
		// special wins, enabled as the pill and the rings were; drawn again
		// first when the settings have changed, so a button ruled out goes
		// (shownByRules). B&F and GB move to the breaker's end with the
		// yellow toggle (paintBreaker, above).
		if (shownKey() !== winsShown) repaintWins();
		else paintButtons();
		renderNewStage();
	}

	// ─────────────────────────────────────────────────────────────────
	// The new stage (UV, 9 Dec: "Just copy the match history and score input
	// sections from the match pop-up on the competition page. This is our new
	// stage"; "just copy over the UI for now and I will advise"; "Do not wire
	// it up"). The competition page's match card as it draws them
	// (competition.js: historyBars, scoresCard, lagPart, frameSlots,
	// breakersOf), copied, filled from this match. A look only: the number
	// boxes, the squares and the lag are disabled, as that card's are before a
	// match starts (UV, 9 Dec: "do not grey-out, just disable input"), and
	// nothing here writes. Drawn again with the stage (renderStage).
	// ─────────────────────────────────────────────────────────────────

	// The squares to show: the most frames the match can have while it is on,
	// the frames played once it is over (competition.js, frameSlots)
	function newStageSlots(rule, frames) {
		const b = TDCSquares.bounds(rule, [0, 0]), n = Number(rule.target) || 0;
		if (b.open || rule.win_type === 'sets') return frames.length;   // sets: a frame is a game, as many as the sets take
		const most = rule.win_type === 'fixed_frames' || rule.win_type === 'best_of' ? n : 2 * n - 1;
		const home = frames.filter((fr) => fr.winner_side === 'home').length, away = frames.length - home;
		const done = rule.win_type === 'fixed_frames' ? frames.length >= n : home >= b.win || away >= b.win;
		return done ? frames.length : Math.max(most, frames.length);
	}
	// Who broke each frame, then who will break those to come where the rule
	// says (competition.js, breakersOf, with this match's own rule)
	function newStageBreakers(frames, lag, slots) {
		const rule = MATCH.rules.break_determination, other = (x) => (x === 'home' ? 'away' : 'home'), out = [];
		const ruled = rule !== 'lag_each_frame' && rule !== 'by_schedule', lagSide = lag === 'home' || lag === 'away' ? lag : null;
		frames.forEach((fr, i) => {
			let b = fr.break_side === 'home' || fr.break_side === 'away' ? fr.break_side : null;
			if (!b && ruled) {
				const prev = frames[i - 1], before = out[i - 1];
				if (i === 0) b = lagSide;
				else if (rule === 'winner_breaks') b = prev.winner_side;
				else if (rule === 'loser_breaks') b = other(prev.winner_side);
				else b = before ? other(before) : null;
			}
			out.push(b);
		});
		const last = frames[frames.length - 1];
		for (let i = frames.length; i < (slots || 0); i++) {
			let b = null;
			if (ruled) {
				if (i === 0) b = lagSide;
				else if (rule === 'winner_breaks') b = i === frames.length ? last.winner_side : null;
				else if (rule === 'loser_breaks') b = i === frames.length ? other(last.winner_side) : null;
				else b = out[i - 1] ? other(out[i - 1]) : null;
			}
			out.push(b);
		}
		return out;
	}
	// A side's picture over its squares: the first player's, else their initials
	// (parts/common.js, face)
	function newStageFace(side, seat = 0) {
		const p = MATCH[side].players.length ? player(MATCH[side].players[seat]) : null;
		const box = document.createElement('span');
		box.className = 'mg-sq-face';
		box.append(TDCParts.face(p && p.avatar_path, (p && p.display_name) || MATCH[side].name));
		return box;
	}
	// What the new stage's buttons may do now. The stage's own rules
	// (resultsFor, resultDisabled, breakOn), but for the golden break, which
	// needs no "In" first and records the break as In (UV, 9 Dec: "A golden
	// break assumes 'in' by default"), and off once the break is down as
	// anything but In (UV, 9 Dec: "Golden break should be off once a break event
	// is set that is not 'in'"). Nothing until the breaker is known (UV:
	// "If no break is set, no connector ever appears and so buttons should be
	// shown but not clickable")
	const newWinOn = (side, ev) => canEdit && !matchOver() && !!draft.break_side
		&& resultsFor(side, draft.break_side).includes(ev)
		&& (ev === 'golden_break' ? !draft.break_outcome || draft.break_outcome === 'in' : !resultDisabled(ev));
	// A score needs no lag (UV, 9 Dec: "player should be able to enter scores
	// without lag"): the frame is kept with who broke not known
	const newScoreOn = () => canEdit && !matchOver() && !settled();
	const NEW_SPECIALS = ['break_and_finish', 'golden_break', 'reverse_break_and_finish'];
	let newWires = [];   // [{ from, to, on }] for drawNewWires

	// The new stage's history block (renderNewStage): three columns of the same
	// rows, the names, the frames (scrolling), the scores. The rows: the frame
	// numbers, the top player's breaks, their squares, the times, the bottom
	// player's squares, their breaks
	function newHistoryBlock(rule, frames, lag, names, tracked) {
		const slots = Math.max(newStageSlots(rule, frames), frames.length + (matchOver() ? 0 : 1));
		const who = tracked ? newStageBreakers(frames, lag, slots) : [];
		// A snooker frame's totals stand where a break's word does, over the
		// top row and under the bottom one (UV, 18 Dec), so those rows show
		const totals = frames.some((fr) => fr.home_points != null);
		const block = div('mv-hb' + (tracked || totals ? '' : ' is-plain'));
		const cellOf = (cls, words) => { const c = div('mv-hb-c ' + cls); if (words != null && words !== '') c.textContent = String(words); return c; };
		const names3 = div('mv-hb-side mv-hb-names');
		names3.setAttribute('aria-hidden', 'true');
		names3.append(cellOf('is-no'), cellOf('is-brk'), cellOf('is-name', names[0]), cellOf('is-time'), cellOf('is-name', names[1]), cellOf('is-brk'));
		const scores3 = div('mv-hb-side mv-hb-scores');
		scores3.setAttribute('aria-label', names[0] + ' ' + scoreOf('home') + ', ' + names[1] + ' ' + scoreOf('away'));
		scores3.append(cellOf('is-no'), cellOf('is-brk'), cellOf('is-score', scoreOf('home')), cellOf('is-time'), cellOf('is-score', scoreOf('away')), cellOf('is-brk'));
		const scroll = div('mv-hb-scroll');
		const row = div('mv-hb-frames');
		// A match on sets (padel's): after the game that ends a set, the set's
		// games, a column of its own (Claude's, 18 Dec), so the bar reads as a
		// padel scoreboard does. ends: the games won when each set ended
		const sets = setsNow(), ends = [];
		if (sets) sets.sets.filter((s) => s.winner).reduce((n, s) => { ends.push(n + s.home + s.away); return n + s.home + s.away; }, 0);
		const setCol = (s, k) => {
			const c = div('mv-hb-col is-set');
			c.setAttribute('aria-label', 'Set ' + k + ': ' + s.home + '–' + s.away + (s.tiebreak ? ', a super tie-break' : ''));
			c.append(cellOf('is-no', 'S' + k), cellOf('is-brk'), cellOf('is-games' + (s.winner === 'home' ? ' is-won' : ''), s.home), cellOf('is-time'),
				cellOf('is-games' + (s.winner === 'away' ? ' is-won' : ''), s.away), cellOf('is-brk'));
			return c;
		};
		let gamesSoFar = 0;
		for (let i = 0; i < slots; i++) {
			const f = frames[i] || null;
			const col = document.createElement(f ? 'button' : 'div');
			col.className = 'mv-hb-col' + (f ? '' : ' is-to-come');
			const sq = (side) => {
				const box = document.createElement('span');
				box.className = 'mg-sq-box is-' + (f ? (f.status === 'complete' && f.winner_side === side ? 'in' : 'off') : 'free') + (who[i] === side ? ' is-broke' : '');
				return cellOf('is-sq').appendChild(box).parentElement;
			};
			const brk = (side) => (f && f.home_points != null
				? cellOf('is-brk is-pts' + (f.winner_side === side ? ' is-won' : ''), f[side + '_points'])
				: cellOf('is-brk', f && tracked && f.break_side === side && f.break_outcome ? BREAK_OUTCOME[f.break_outcome] : ''));
			const secs = f ? frameSecs(f) : null;
			col.append(cellOf('is-no', i + 1), brk('home'), sq('home'), cellOf('is-time', secs !== null ? dur(secs) : ''), sq('away'), brk('away'));
			if (f) {
				col.type = 'button';
				col.dataset.no = String(f.no);
				col.dataset.noDots = '';
				const won = f.status === 'abandoned' ? 'abandoned' : f.winner_side ? MATCH[f.winner_side].name + ' won'
					+ (f.home_points != null ? ', ' + f.home_points + '–' + f.away_points : '') : '';
				col.setAttribute('aria-label', 'Frame ' + f.no + (won ? ': ' + won : '') + '. Tap to change it');
				col.addEventListener('click', () => openFrameCard(f.no));
			} else col.setAttribute('aria-hidden', 'true');
			row.append(col);
			if (f && f.status === 'complete' && f.winner_side) {
				gamesSoFar++;
				const k = ends.indexOf(gamesSoFar);
				if (k >= 0) row.append(setCol(sets.sets[k], k + 1));
			}
		}
		scroll.append(row);
		block.append(names3, scroll, scores3);
		// Kept at the latest frame: the one in play, or the last played
		const latest = row.children[Math.min(frames.length, slots - 1)] || null;
		requestAnimationFrame(() => {
			if (!latest) return;
			const over = latest.offsetLeft + latest.offsetWidth - scroll.clientWidth;
			scroll.scrollLeft = Math.max(0, over + 4);
		});
		return block;
	}

	function renderNewStage() {
		if (!MATCH) return;
		const r = MATCH.rules;
		const rule = TDCFields.NUMBERLESS[r.win_condition_type] || Number(r.win_condition_target) > 0
			? { win_type: r.win_condition_type, target: Number(r.win_condition_target) || 0 } : { win_type: 'free_play', target: 0 };
		const frames = MATCH.frames.filter((fr) => fr.status === 'complete' || fr.status === 'abandoned');
		const names = ['home', 'away'].map((side) => MATCH[side].name);
		const lag = MATCH.first_break_side === 'home' || MATCH.first_break_side === 'away' ? MATCH.first_break_side : null;
		const over = !!matchOver(), won = over ? matchWinner() : null;
		const breaker = r.track_breaks ? draft.break_side || null : null;

		// The history bars, in the baulk area: a row a player, a square a frame
		// in order, won green, lost grey, then the frames still to come; a
		// yellow line round a frame that player broke or will break. Over each
		// frame its number; above the top row and below the bottom one what that
		// player's break did, where it was recorded; between the rows how long
		// the frame took, small; each player's frames won at the end (UV, 9 Dec).
		// The names and scores stay put and the frames scroll sideways when they
		// do not fit, kept at the latest ("scroll sideways with frozen names and
		// score"). A tap on a played frame opens its card (openFrameCard)
		els.newHistory.hidden = false;
		els.newHistory.replaceChildren(newHistoryBlock(rule, frames, lag, names, r.track_breaks));
		// Who broke or will break each frame, for the score squares' yellow line
		const who = r.track_breaks ? newStageBreakers(frames, lag, newStageSlots(rule, frames)) : [];

		// At the top of the table: each player's picture and name, the cross for
		// the 8-ball between them (UV, 9 Dec: "Move players names and pics to top of the table")
		const top = div('mv-new-who');
		// The display name in the display face, the full name under it in the
		// body face, unless the two are the same (UV, 9 Dec); a doubles side
		// its pair's names, as the old stage
		const whoOf = (side, k) => {
			const w = div('mv-new-player');
			// A doubles side: a picture each, side by side, and a name a line
			const ids = MATCH[side].players, shared = ids.length > 1;
			const face = shared ? div('mv-new-faces') : newStageFace(side), name = div('mv-new-name', shared ? undefined : names[k]);
			if (shared) for (const [i, id] of ids.entries()) { face.append(newStageFace(side, i)); name.append(div('mv-new-name-line', (player(id) || {}).display_name || 'TDC (No name)')); }
			w.append(face, name);
			const p = ids.length === 1 ? player(ids[0]) : null;
			// The full name's row always there, empty where it says nothing more,
			// so both sides keep the same rows (match.css, .mv-new-who)
			const full = div('mv-new-full');
			if (p && p.full_name && p.full_name !== p.display_name) full.append(TDC.fullName(p.full_name, p.surname));
			w.append(full);
			// Over their picture the player's star, as wide as their column
			// allows, its rating in the middle (UV, 9 Dec: "move the players'
			// stars to above their pics"); filled once the counts are read
			// (loadStars, paintNewStars), signed in only, one player a side
			if (p) { const star = div('mv-new-star'); star.dataset.id = ids[0]; w.prepend(star); }
			// A tap on the picture or the names opens the player's card (openPlayerCard)
			for (const el of [face, name, full]) {
				if (!el.textContent && el === full) continue;
				el.classList.add('mv-new-who-tap');
				el.setAttribute('role', 'button');
				el.tabIndex = el === face ? 0 : -1;   // one stop a side for the keyboard
				el.setAttribute('aria-label', 'About ' + names[k]);
				el.addEventListener('click', () => openPlayerCard(side));
				el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlayerCard(side); } });
			}
			return w;
		};
		const cross = div('mv-new-cross');
		cross.setAttribute('aria-hidden', 'true');
		top.append(whoOf('home', 0), cross, whoOf('away', 1));
		paintNewStars(top);
		loadStars();

		// The score row: the competition card's squares, upright down each side,
		// not pressable; in place of its number boxes, each score a button filled
		// green, its number in the colour that reads on it; a tap gives that
		// player the frame (UV, 9 Dec: "let the scores be cards/buttons rather
		// than inputs"). The loser grey once the match is over
		// On sets the squares are sets won, so no frame's mark is on them
		const sets = setsNow();
		const marks = sets ? [[], []] : ['home', 'away'].map((side) => frames.map((fr, i) => [fr, i]).filter(([fr]) => fr.winner_side === side).map(([, i]) => who[i] === side));
		const squares = TDCSquares.scores({
			rule,
			sides: ['home', 'away'].map((side, k) => ({ name: names[k], value: scoreOf(side) })),
			published: over, award: null,
			marks: () => marks, ids: ['mv-new-home', 'mv-new-away'], say: (words) => TDC.status(els.stageStatus, words || '', '')
		});
		squares.el.querySelectorAll('.mg-sq-side :is(input, button)').forEach((x) => { x.disabled = true; });
		const scoreBtn = {};
		// What each button shows: the score, or on sets while it is played the
		// games of the set in play (Claude's, 18 Dec: a tap gives a game, so the
		// number a tap moves), the sets in the squares beside it
		const inSet = sets && !over && !MATCH.entered ? sets.sets.find((s) => !s.winner) || { home: 0, away: 0 } : null;
		const shownOf = (side) => (inSet ? inSet[side] : scoreOf(side));
		// Both numbers one size, set by the longer (match.css, .mv-new-score-num)
		const figures = String(Math.max(Math.max(shownOf('home'), shownOf('away')), 0)).length;
		['home', 'away'].forEach((side, k) => {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.id = 'mv-new-score-' + side;
			btn.className = 'mv-new-score is-' + side + (won === side ? ' is-won' : over ? ' is-lost' : '');
			const num = document.createElement('span');   // its own box, sized from the card's (match.css)
			num.className = 'mv-new-score-num';
			num.dataset.figures = String(Math.min(figures, 3));
			num.textContent = String(shownOf(side));
			btn.append(num);
			btn.disabled = !newScoreOn();
			btn.setAttribute('aria-label', names[k] + ': ' + (inSet ? inSet[side] + ' games in this set, ' + scoreOf(side) + ' sets' : scoreOf(side)) + '. Tap to give ' + names[k] + ' this ' + (inSet ? 'game' : 'frame'));
			btn.addEventListener('click', () => { if (newScoreOn()) saveFrame(side, 'win'); });
			squares.el.append(btn);
			scoreBtn[side] = btn;
		});
		// A card round each side's score and its squares, the lines meeting its
		// top (UV, 9 Dec: "Add a card around the score and score bars and then let
		// the connector connect to top of parent card"); lit while a frame can be
		// scored. A tap anywhere in it, its squares included, is a tap on its score
		// (UV, 9 Dec: "Let a click anywhere in the score button and bars be a click
		// on the button"): the squares let a tap through to the card, behind them
		const scoreCard = {};
		['home', 'away'].forEach((side) => {
			const c = div('mv-new-set mv-new-scoreset is-' + side + (newScoreOn() ? ' is-on' : ''));
			c.setAttribute('aria-hidden', 'true');
			c.addEventListener('click', () => { if (!scoreBtn[side].disabled) scoreBtn[side].click(); });
			squares.el.prepend(c);
			scoreCard[side] = c;
		});

		// Above the scores, breaks recorded: the lag card, the break's card, a
		// card of special wins a side, one line from each card to the next as a
		// settings card's tree (parts/rule-tree.js): each frame the path that fits
		// who breaks and how lights up; the lines to the scores always lit (UV,
		// 9 Dec: "a card around the break events and a card around each set of
		// special wins. Then one connector between parent cards"). No line at all
		// until the breaker is known
		const bed = div('mv-new-bed');
		newWires = [];
		const parts = [top];
		// Once settled the page is the result (UV, 9 Dec: "Just remove the
		// controls but keep everything else"): the Final line over the players,
		// no tree
		const final = settled();
		if (final) parts.unshift(newFinalLine());
		if (scoresPoints() && !final && !over && !MATCH.entered) parts.push(padelTree(names, scoreCard));
		if (r.track_breaks && !final) {
			const tree = div('mv-new-tree');
			// The lag card: "Lag" until somebody is down as breaking, then "Break"
			// (UV, 9 Dec). Before, its switch answers the lag; after, a tap on the
			// card opens the pop-up card to change it
			const lagCard = div('mg-break mv-new-lagcard is-yellow' + (breaker ? ' is-on' : ''));
			lagCard.innerHTML = '<p class="mv-new-lag-label"></p><div class="mg-mc-lag">' +
				'<select id="mv-new-lag" data-control="tri" data-icon="cue" data-tone="warning" aria-label="Who won the lag"></select></div>';
			lagCard.querySelector('.mv-new-lag-label').textContent = breaker ? 'Break' : 'Lag';
			const sel = lagCard.querySelector('select');
			sel.append(new Option(names[0] + (breaker ? ' breaks' : ' won the lag'), 'home'), new Option('Nobody', ''), new Option(names[1] + (breaker ? ' breaks' : ' won the lag'), 'away'));
			sel.value = breaker || '';
			sel.disabled = !canEdit || !!breaker || over;
			lagCard.addEventListener('change', (e) => {
				if (e.target !== sel) return;
				if (!sel.value) { sel.value = draft.break_side || ''; return; }
				setBreakSide(sel.value, lagCard);
			});
			if (breaker) {
				lagCard.setAttribute('role', 'button');
				lagCard.tabIndex = 0;
				lagCard.setAttribute('aria-label', 'Break: ' + MATCH[breaker].name + '. Tap to change who won the lag');
				const open = () => openLagCard();
				lagCard.addEventListener('click', open);
				lagCard.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
			}
			tree.append(lagCard);

			// The break: what happened on it, as the break ring had it, in a card
			// (UV, 9 Dec: "break events in yellow. Special wins in green")
			const outRow = div('mv-new-row mv-new-set mv-new-outcomes is-yellow' + (breaker ? ' is-on' : ''));
			outRow.setAttribute('role', 'group');
			outRow.setAttribute('aria-label', 'The break');
			for (const [v, words] of Object.entries(BREAK_OUTCOME)) {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'mg-break' + (draft.break_outcome === v ? ' is-on' : '');
				btn.textContent = words;
				btn.dataset.noDots = '';   // kept in the browser until the frame is
				btn.setAttribute('aria-pressed', draft.break_outcome === v ? 'true' : 'false');
				btn.disabled = !breakOn();
				btn.addEventListener('click', () => { if (breakOn()) setOutcome(v); });
				outRow.append(btn);
			}
			tree.append(outRow);
			// Out of the lag card's edge on the breaker's side, then down into the
			// break's card over that player's side (UV, 9 Dec: "let it come out of
			// the left or right edge of the break card"); where it comes down is set
			// once that side's next card is made, below
			const lagWire = { from: lagCard, to: outRow, on: !!breaker, yellow: true, edge: breaker === 'away' ? 'right' : 'left' };
			newWires.push(lagWire);

			// The special wins the match's rules allow, a set each side, always
			// shown, each pressable only where it fits who broke and how
			const shown = NEW_SPECIALS.filter(shownByRules);
			const groups = {};
			if (shown.length) {
				const row = div('mv-new-row mv-new-specials');
				['home', 'away'].forEach((side, k) => {
					const g = div('mv-new-group mv-new-set');
					g.style.setProperty('--k', String(shown.length));
					g.setAttribute('role', 'group');
					g.setAttribute('aria-label', names[k] + ': special wins');
					for (const ev of shown) {
						const btn = document.createElement('button');
						btn.type = 'button';
						const on = newWinOn(side, ev);
						btn.className = 'mg-break mv-new-special' + (on ? ' is-on' : '');
						btn.textContent = RESULT_SHORT[ev] || RESULT_EVENT[ev];
						btn.setAttribute('aria-label', names[k] + ': ' + RESULT_EVENT[ev]);
						btn.disabled = !on;
						btn.addEventListener('click', () => {
							if (!newWinOn(side, ev)) return;
							if (ev === 'golden_break' && draft.break_outcome !== 'in') draft.break_outcome = 'in';
							saveFrame(side, ev);
						});
						g.append(btn);
					}
					// The set lit, and its line, where any of its wins is open this frame
					const open = shown.some((ev) => newWinOn(side, ev));
					g.classList.toggle('is-on', open);
					newWires.push({ from: outRow, to: g, on: open, over: true });
					row.append(g);
					groups[side] = g;
				});
				tree.append(row);
			}
			['home', 'away'].forEach((side) => newWires.push({ from: groups[side] || outRow, to: scoreCard[side], on: true, over: true }));
			if (breaker) lagWire.downAt = groups[breaker] || scoreCard[breaker];
			parts.push(tree);
			if (!breaker) newWires = [];
		}
		const wires = document.createElementNS(SVG_NS, 'svg');
		wires.setAttribute('class', 'mg-break-lines mv-new-wires');
		wires.setAttribute('aria-hidden', 'true');
		bed.append(wires, ...parts, squares.el);
		const baulk = div('mv-new-baulk');
		baulk.setAttribute('aria-hidden', 'true');
		els.newScroll.replaceChildren(bed, baulk, els.newHistory, els.undoRow, els.newPanels);
		watchNewWires(bed);
		requestAnimationFrame(drawNewWires);
	}

	// ─────────────────────────────────────────────────────────────────
	// Padel's points (UV, 18 Dec: "Click on the point input button and the
	// points will count on either side. Deuces, etc will be handled
	// automatically. Then when a game is won, the match score will update.
	// This should be presented in a similar way to how we let users enter
	// break events"). The game in play's points are saved on the match at
	// every point, as the break in play is (tdc_set_points_in_play); the point
	// that wins the game is the game's frame, carrying its points
	// (tdc_record_frame). Who serves, from where and when the ends change
	// follow from Match settings (TDCMatchDef.padelNow), never asked on the
	// spot (UV, 18 Dec).
	// ─────────────────────────────────────────────────────────────────

	const scoresPoints = () => !!(MATCH && TDCMatchDef.sportOf(MATCH.rules).points);

	function padelState() {
		const seats = {};
		for (const side of ['home', 'away']) seats[side] = { n: MATCH[side].players.length, first: MATCH.first_servers[side] || 1 };
		const frames = MATCH.frames.slice().sort((a, b) => a.no - b.no);
		return TDCMatchDef.padelNow(MATCH.rules, frames, draft.points || '', MATCH.first_break_side, seats);
	}

	// The serve card over the two point cards, a line from the serve card
	// down into the server's point card, and from each point card into its
	// side's score, as the break tree (renderNewStage)
	function padelTree(names, scoreCard) {
		let now;
		try { now = padelState(); }
		catch (err) { TDC.error(AREA, 'the game in play could not be counted.', err, els.stageStatus); return div('mv-new-tree'); }
		const tree = div('mv-new-tree mv-new-padel');
		const server = now.side;
		const serve = div('mg-break mv-new-lagcard mv-new-serve is-yellow' + (server ? ' is-on' : ''));
		const kind = now.kind === 'tiebreak' ? 'Tie-break' : now.kind === 'super' ? 'Super tie-break' : 'Serve';
		serve.append(div('mv-new-lag-label', kind));
		let who = 'Who serves is not set';
		if (server) {
			const id = MATCH[server].players[now.seat - 1];
			const name = MATCH[server].players.length > 1 ? ((player(id) || {}).display_name || 'TDC (No name)') : MATCH[server].name;
			who = name + ' serves from the ' + now.from;
		}
		serve.append(div('mv-new-serve-who', who));
		const calls = [now.ends ? 'Change ends' : '', now.game.call || ''].filter(Boolean);
		if (calls.length) serve.append(div('mv-new-serve-call', calls.join(' · ')));
		// A tap opens Serving, as the lag card opens the lag
		serve.setAttribute('role', 'button');
		serve.tabIndex = 0;
		serve.setAttribute('aria-label', who + (calls.length ? '. ' + calls.join('. ') : '') + '. Tap to set who serves');
		const open = () => openServingCard();
		serve.addEventListener('click', open);
		serve.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
		tree.append(serve);

		// The point cards, a side each, in a yellow card as the break events
		const row = div('mv-new-row mv-new-set mv-new-outcomes mv-new-points is-yellow is-on');
		row.setAttribute('role', 'group');
		row.setAttribute('aria-label', 'Points');
		const on = newScoreOn();
		['home', 'away'].forEach((side, k) => {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.id = 'mv-new-point-' + side;
			btn.className = 'mg-break mv-new-point';
			btn.textContent = now.game.said[side];
			btn.dataset.noDots = '';   // saved quietly, as a break event
			btn.setAttribute('aria-label', names[k] + ': ' + now.game.said[side] + '. Tap to give ' + names[k] + ' the point');
			btn.disabled = !on;
			btn.addEventListener('click', () => { if (newScoreOn()) addPoint(side); });
			row.append(btn);
		});
		tree.append(row);
		const wire = { from: serve, to: row, on: !!server, yellow: true, edge: server === 'away' ? 'right' : 'left' };
		if (server) wire.downAt = scoreCard[server];
		newWires.push(wire);
		['home', 'away'].forEach((side) => newWires.push({ from: row, to: scoreCard[side], on: true, over: true }));
		return tree;
	}

	// A point to side: counted, then saved as the game in play, or, where it
	// wins the game, the game itself
	function addPoint(side) {
		if (!canEdit || !draft) return;
		const points = (draft.points || '') + (side === 'home' ? 'h' : 'a');
		let game;
		try { game = TDCMatchDef.padelGame(MATCH.rules, padelState().kind, points); }
		catch (err) { TDC.error(AREA, 'the point could not be counted.', err, els.stageStatus); return; }
		if (game.winner) { saveFrame(game.winner, 'win', points); return; }
		draft.points = points;
		draft.remotePoints = false;
		renderAll();
		savePointsInPlay();
	}
	function undoPoint() {
		draft.points = draft.points.slice(0, -1) || null;
		draft.remotePoints = false;
		renderAll();
		savePointsInPlay();
	}

	// In the page's write queue, quietly, as a break event (saveBreakInPlay)
	function savePointsInPlay() {
		if (!liveMatchId || isOffline()) return;
		const frameNo = nextFrameNo(), points = draft.points;
		const key = frameNo + '|' + points;
		ownPoints.push(key);
		const unnote = () => { const i = ownPoints.indexOf(key); if (i >= 0) ownPoints.splice(i, 1); };
		TDC.queued(() => {
			quietAsk = true;
			try {
				return supabaseClient.rpc('tdc_set_points_in_play', { p_match_id: liveMatchId, p_frame_no: frameNo, p_points: points });
			} finally { quietAsk = false; }
		}).then(({ error }) => {
			if (error) { unnote(); TDC.showSupabaseError(AREA, error, els.stageStatus); }
		}, (err) => { unnote(); TDC.error(AREA, 'the point could not be saved.', err, els.stageStatus); });
	}

	// Another phone's points, shown as if tapped here, held as another's
	// (draft.remotePoints) so they never make this phone busy; and the first
	// servers, which change nothing else on the card. Only for the game in
	// play on the card as this phone has it.
	function onPointsInPlay(row) {
		if (!MATCH || !draft || !scoresPoints()) return;
		const servers = { home: row.home_first_server || 1, away: row.away_first_server || 1 };
		const moved = servers.home !== MATCH.first_servers.home || servers.away !== MATCH.first_servers.away;
		MATCH.first_servers = servers;
		const points = row.points_in_play && row.points_in_play_frame_no === nextFrameNo() && row.points_in_play_card_version === cardVersion
			? row.points_in_play : null;
		// Its own for a game since saved are never heard back: let go
		for (let i = ownPoints.length - 1; i >= 0; i--) if (Number(ownPoints[i].split('|')[0]) !== nextFrameNo()) ownPoints.splice(i, 1);
		const key = nextFrameNo() + '|' + points;
		// This phone's own, heard back: what it shows already, or older than it
		const own = ownPoints.indexOf(key);
		if (own >= 0) ownPoints.splice(0, own + 1);
		else if (!ownPoints.length && points !== draft.points) {
			MATCH.points_in_play = points ? { frame_no: nextFrameNo(), points } : null;
			draft.points = points;
			draft.remotePoints = !!points;
			renderAll();
			return;
		}
		if (moved) renderStage();
	}

	// Serving (UV, 18 Dec: set in Match settings, never asked on the spot):
	// the side that serves first, the match's lag winner (lagChoice), and in
	// a doubles side which of its two serves its first service game, kept at
	// once (tdc_set_first_servers). On the More card, and as its own card from
	// the serve card. after: what the card does once one is kept
	function servingParts(after) {
		const parts = [lagChoice(after, 'Serves first')];
		for (const side of ['home', 'away']) {
			const ids = MATCH[side].players;
			if (ids.length < 2) continue;
			const box = div('mv-more-lag');
			box.append(div('mv-more-label', MATCH[side].name + ': serves first'));
			const row = div('mg-sizes');
			ids.slice(0, 2).forEach((id, i) => {
				const seat = i + 1, on = MATCH.first_servers[side] === seat;
				const b = document.createElement('button');
				b.type = 'button';
				b.className = 'mg-size' + (on ? ' is-on' : '');
				b.textContent = (player(id) || {}).display_name || 'TDC (No name)';
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
				b.disabled = !canEdit || settled() || !!matchOver();
				b.addEventListener('click', () => {
					if (MATCH.first_servers[side] === seat) return;
					if (liveMatchId && isOffline()) { TDC.status(cardLine(), 'Match settings need a connection. Keep scoring: this will come back.', ''); return; }
					MATCH.first_servers = Object.assign({}, MATCH.first_servers, { [side]: seat });
					renderAll();
					after();
					if (liveMatchId) persistServers();
				});
				row.append(b);
			});
			box.append(row);
			parts.push(box);
		}
		return parts;
	}
	function openServingCard() {
		const body = () => { const box = div('mv-more-serving'); box.append(...servingParts(() => TDCCard.swap(body()))); return box; };
		TDCCard.open('Serving', body(), null);
	}
	async function persistServers() {
		const servers = Object.assign({}, MATCH.first_servers);
		const { error } = await inTurn('', () => supabaseClient.rpc('tdc_set_first_servers', {
			p_match_id: liveMatchId, p_home: servers.home, p_away: servers.away
		}));
		await savingFinished(error, 'Saved.');
	}

	// The lines between the new stage's cards, drawn as a settings card's
	// (parts/rule-tree.js, fanSvg), each on its player's side (UV, 9 Dec: "where
	// you connect between parent cards, you should connect on the player's side
	// as well but top and bottom is fine"), always out of the middle of an edge
	// (UV, 9 Dec: "where connectors leave a card, it should always be from the
	// center of the edge"): down from the middle of the card above's bottom, a
	// rounded turn, across to the player's side, down into the middle of the
	// card below's top; out of the break's card and the special wins straight
	// down over the middle of the card below (UV, 9 Dec: "where the connector
	// leave the break event card, you can keep above the center of the card
	// below"; "straight down from the special wins is better"). The lag card's
	// line leaves by the middle of its edge on the breaker's side, turns down
	// over that side's next card and into the break's card. Lit green (the break's yellow) where the path is open.
	// Measured from the cards as laid out, again when the table changes size.
	function drawNewWires() {
		const svg = els.newScores.querySelector('.mv-new-wires');
		if (svg) drawWires(svg, newWires);
	}
	// The same for any tree of cards (the frame's card too): list holds
	// { from, to, on, yellow, edge, downAt, over }, measured against svg
	function drawWires(svg, list) {
		TDCFrameCard.drawWires(svg, list);
	}
	// Drawn again whenever the table, or anything the cards sit in, changes
	// size: the table keeps its size now, so what moves the cards inside it
	// (the stars painted, the names' faces loaded, a picture, the history
	// filled in) is watched on the bed and each block in it, again each time
	// the stage is drawn (UV, 9 Dec: "connector lines are broken")
	const wiresWatch = new ResizeObserver(() => requestAnimationFrame(drawNewWires));
	function watchNewWires(bed) {
		wiresWatch.disconnect();
		wiresWatch.observe(els.newScores);
		wiresWatch.observe(els.newPanels);   // a fold opening
		wiresWatch.observe(bed);
		for (const el of bed.children) if (!el.matches('.mv-new-wires')) wiresWatch.observe(el);
	}
	wiresWatch.observe(els.newScores);
	wiresWatch.observe(els.newPanels);

	// The lag card's pop-up (UV, 9 Dec: "clicking on the lag card after setting
	// the lag winner should bring up a pop-up card to allow you to change the lag
	// winner"): the More card's Lag winner (lagChoice), where the lag is the
	// match's; where it is taken every frame or the break follows a schedule,
	// who breaks this frame, as the stage asked it
	function openLagCard() {
		const r = MATCH.rules;
		const perFrame = r.break_determination === 'lag_each_frame' || r.break_determination === 'by_schedule';
		const body = () => {
			if (!perFrame) return lagChoice(() => TDCCard.swap(body()));
			const box = div('mv-more-lag');
			box.append(div('mv-more-label', 'Breaks frame ' + (nextFrameNo())));
			// None between the players (UV, 9 Dec: "the lag pop-up should offer:
			// None in between the players buttons"): nobody down as breaking yet
			const row = div('mg-sizes');
			for (const side of ['home', null, 'away']) {
				const on = (draft.break_side || null) === side;
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'mg-size' + (on ? ' is-on' : '');
				btn.textContent = side ? MATCH[side].name : 'None';
				btn.setAttribute('aria-pressed', on ? 'true' : 'false');
				btn.disabled = !canEdit || !!matchOver();
				btn.addEventListener('click', () => {
					if ((draft.break_side || null) === side) return;
					setBreakSide(side);
					TDCCard.swap(body());
				});
				row.append(btn);
			}
			box.append(row);
			return box;
		};
		TDCCard.open(perFrame ? 'Break' : 'Lag', body(), null);
	}


	// ─────────────────────────────────────────────────────────────────
	// Timing panel
	// ─────────────────────────────────────────────────────────────────

	const isRacking = () => frameStartedAt === null && !matchOver();

	function renderTimePanel() {
		const r = MATCH.rules;
		const body = els.timeBody;
		for (const k of Object.keys(liveVals)) delete liveVals[k];
		body.replaceChildren();

		body.append(readout('State',
			matchOver() ? 'Match over' : (isRacking() ? 'Racking' : `Frame ${nextFrameNo()} running`)));
		body.append(readout('Table', draft.table));
		body.append(readout('Rack time', '—', { live: 'rack' }));
		body.append(readout('Frame time', '—', { live: 'frame' }));
		body.append(readout('Match time', '—', { live: 'match' }));

		const pauseRow = div('time-actions');
		pauseRow.append(
			mbtn(timerRunning(frameTimer) ? 'Pause frame' : 'Resume frame', '', { act: 'toggleframe' },
				frameStartedAt === null || !!matchOver()),
			mbtn(timerRunning(matchTimer) ? 'Pause match' : 'Resume match', '', { act: 'togglematchtimer' }, !!matchOver())
		);
		body.append(pauseRow);

		// There is no break event to start the clock on when breaks are not
		// being recorded, so the explanation has to say what actually happens.
		body.append(div('time-note', r.track_breaks
			? 'Racking starts when the last frame ends. The frame starts when a break event is entered, and ends when a result is pressed. Pausing records the stoppage separately, so stalling still shows in the wall clock.'
			: 'A frame runs from the end of the last one until a result is pressed. Pausing records the stoppage separately, so stalling still shows in the wall clock.'));

		if (r.shot_clock_enabled) {
			body.append(heading('h3', 'Shot clock'));
			body.append(readout('On the clock', '—', { live: 'shotside' }));
			body.append(readout('Remaining', '—', { live: 'shot' }));

			const turns = div('time-actions');
			turns.append(
				mbtn(MATCH.home.name, '', { act: 'turn', side: 'home' }, !!matchOver()),
				mbtn(MATCH.away.name, '', { act: 'turn', side: 'away' }, !!matchOver())
			);
			body.append(turns);

			const ctrl = div('time-actions');
			ctrl.append(
				mbtn(clock.running ? 'Pause shot' : 'Resume shot', '', { act: 'toggleshot' }, !clock.side || !!matchOver()),
				mbtn('Reset shot', '', { act: 'resetshot' }, !clock.side || !!matchOver())
			);
			body.append(ctrl);

			if (r.extensions_per_player > 0) {
				body.append(heading('h3', 'Extensions'));
				for (const side of ['home', 'away']) {
					const row = div('ext-line');
					row.append(div('time-key', MATCH[side].name));
					const pips = div('ext-pips');
					const left = extensionsLeft(side);
					for (let i = 0; i < r.extensions_per_player; i++) pips.append(div('pip' + (i < left ? ' on' : '')));
					row.append(pips);
					row.append(mbtn(`+${r.extension_seconds}s`, 'ext', { act: 'ext', side },
						left <= 0 || clock.side !== side || !(clock.running || clock.expired)));
					body.append(row);
				}
				body.append(div('time-note', 'An extension can only be given to the side currently on the clock.'));
			}
		}

		if (r.max_match_minutes > 0) {
			body.append(heading('h3', 'Match clock'));
			body.append(readout('Remaining', '—', { live: 'matchclock' }));
			body.append(readout('When it runs out', TIME_EXPIRY[r.on_time_expiry] || 'TDC (Error)'));
		}

		if (!r.shot_clock_enabled && r.max_match_minutes === 0) {
			body.append(div('time-note', 'No shot clock and no match clock for this match.'));
		}

		paintTimes();
	}

	function paintTimes() {
		// Four times a second, so only what has changed is written: an unchanged
		// readout written again still costs a style pass (3 Nov: battery)
		const set = (key, text, cls) => {
			const v = liveVals[key];
			if (!v) return;
			if (v.textContent !== text) v.textContent = text;
			if (cls === undefined) return;
			const name = 'time-readout' + (cls ? ' ' + cls : '');
			if (v.parentElement.className !== name) v.parentElement.className = name;
		};

		set('rack', mmss(timerSeconds(rackTimer)), timerRunning(rackTimer) ? 'live' : '');
		set('frame', frameStartedAt === null ? '—' : mmss(timerSeconds(frameTimer)),
			frameStartedAt !== null && timerRunning(frameTimer) ? 'live' : '');
		set('match', mmss(timerSeconds(matchTimer)), timerRunning(matchTimer) ? 'live' : '');
		if (liveMatchClock) {
			const so = dur(matchSoFar());
			if (liveMatchClock.textContent !== so) liveMatchClock.textContent = so;
		}

		if (MATCH.rules.shot_clock_enabled) {
			const onClock = clock.side && (clock.running || clock.expired);
			set('shotside', onClock ? MATCH[clock.side].name : 'Nobody');
			set('shot',
				onClock ? `${Math.ceil(clock.remaining)}s` : `${shotLength()}s`,
				clock.expired ? 'expired' : (clock.running && clock.remaining <= 10 ? 'warn' : (clock.running ? 'live' : '')));
		}

		if (MATCH.rules.max_match_minutes > 0) {
			const left = MATCH.rules.max_match_minutes * 60 - timerSeconds(matchTimer);
			set('matchclock', left <= 0 ? 'TIME' : mmss(left), left <= 0 ? 'expired' : (timerRunning(matchTimer) ? 'live' : ''));
		}
	}

	function tick() {
		if (clock.running) {
			clock.remaining -= 0.25;
			if (clock.remaining <= 0) {
				clock.remaining = 0;
				clock.running = false;
				clock.expired = true;
				TDC.status(els.stageStatus, `Time foul — ${MATCH[clock.side].name}.`, 'error');
				renderTimePanel();
				return;
			}
		}
		paintTimes();
	}

	// ─────────────────────────────────────────────────────────────────
	// Frame history
	//
	// Two tables for the two orientations, both from the same frames, shown
	// and hidden by CSS rather than by listening for rotation. Every cell is
	// a correction waiting to happen; the scoreboard follows because the
	// score is counted from these frames rather than stored.
	// ─────────────────────────────────────────────────────────────────

	function cell(tag, text, cls, dataset) {
		const c = document.createElement(tag);
		if (cls) c.className = cls;
		if (text !== undefined) c.textContent = text;

		// A history cell carries its action in a data attribute rather than
		// being a button, so it needs the same read-only rule applied by hand:
		// to a watcher it is a number to read, not a control to press.
		if (dataset && !canEdit && WRITE_ACTS.has(dataset.act)) {
			if (cls) c.className = cls.replace(/\bedit\b/g, '').trim();
			return c;
		}
		if (dataset) Object.assign(c.dataset, dataset);
		return c;
	}

	// What the tables show, counted from each frame. Seconds a frame was
	// played (stoppages taken out) and its rack took; null where the frame
	// does not have the times.
	const frameSecs = (f) => (f.started_at && f.ended_at
		? Math.max(0, (f.ended_at - f.started_at) / 1000 - (f.paused_seconds || 0)) : null);
	const rackSecs = (f) => (f.rack_started_at && f.started_at
		? Math.max(0, (f.started_at - f.rack_started_at) / 1000) : null);
	const sum = (list) => list.reduce((t, v) => t + v, 0);
	const avgOf = (list) => (list.length ? sum(list) / list.length : null);
	const timesOf = (frames, fn) => frames.map(fn).filter((v) => v !== null);

	// A length of time as m:ss, or h:mm:ss from the hour.
	function dur(s) {
		if (s === null || s === undefined) return '–';
		s = Math.max(0, Math.round(s));
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const ss = String(s % 60).padStart(2, '0');
		return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
	}
	const timeLine = (cls, s) => div(cls, dur(s));

	// The frame being played, unless the match is over: its number, who is
	// breaking and what they did, and its rack time once racking is done.
	function inPlay() {
		if (matchOver()) return null;
		return {
			no: nextFrameNo(),
			break_side: draft.break_side,
			break_outcome: draft.break_outcome,
			rack: frameStartedAt !== null ? (frameStartedAt - rackStartedAt) / 1000 : null
		};
	}

	// A side's Break cell: the event in yellow, or a yellow dot when we know
	// they broke but nothing was recorded.
	function breakMark(f, side) {
		if (f.break_side !== side) return null;
		return f.break_outcome ? div('hb-event', BREAK_OUTCOME[f.break_outcome]) : div('hb-dot');
	}

	// A side's Frame cell: a green dot for a win, ringed yellow for a golden
	// break and green for a break & finish. A reverse B&F is a plain dot (UV,
	// 26 Oct). An abandoned frame is a dash on both sides.
	function winMark(f, side) {
		if (f.status === 'abandoned') return div('hw-none', '–');
		if (f.status !== 'complete' || f.winner_side !== side) return null;
		const ring = f.result_event === 'golden_break' ? ' ring-gb'
			: (f.result_event === 'break_and_finish' ? ' ring-bf' : '');
		const d = div('hw-dot' + ring);
		d.title = RESULT_EVENT[f.result_event] || '';
		return d;
	}

	const tr = (cls) => {
		const r = document.createElement('tr');
		if (cls) r.className = cls;
		return r;
	};
	const spanning = (tag, text, cls, cols, rows) => {
		const c = cell(tag, text, cls);
		if (cols) c.colSpan = cols;
		if (rows) c.rowSpan = rows;
		return c;
	};

	// ─── The frames' widths (UV, 28 Nov) ───
	// Even, or by time: this viewer's choice, remembered in this browser when it
	// can be. The grey line through the wins and the timeline switch were taken
	// out (UV, 28 Nov: "That line isn't necessary in the score table").
	const TL_KEY = 'tdc.match.timeline';
	let tlPrefs = (() => {
		try { return JSON.parse(localStorage.getItem(TL_KEY)) || {}; } catch { return {}; }
	})();
	const widthsByTime = () => tlPrefs.widths === true;
	function setTimelinePref(key, value) {
		tlPrefs = Object.assign({}, tlPrefs, { [key]: value });
		try { localStorage.setItem(TL_KEY, JSON.stringify(tlPrefs)); } catch { /* kept for this visit only */ }
	}

	// Proportional widths (UV, 28 Nov: "must be proportional sizes so the table
	// still fills the space and gradually cells get narrower"). The names, the
	// frame in play and Total keep their own widths; the frames share the rest by
	// their shares, none under COL_FLOOR. A column held at the floor gives its
	// part of the room back to the others (filled like water), and only when
	// every frame is at the floor does the table grow past its box and scroll.
	const COL_FLOOR = 52;
	function sizeTable(table, scroller) {
		const fcols = [...table.querySelectorAll('col.c-frame')];
		const room = scroller.clientWidth;
		if (!fcols.length || !room) return;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const fixed = { 'c-name': 5, 'c-label': 3.5, 'c-play': 3, 'c-total': 4 };
		let used = 0;
		for (const c of table.querySelectorAll('col')) {
			const r = fixed[c.className];
			if (r) { c.style.width = r * rem + 'px'; used += r * rem; }
		}
		const share = fcols.map((c) => parseFloat(c.dataset.share) || 1);
		const avail = room - used;
		const width = share.map(() => 0);
		const floored = share.map(() => false);
		for (let pass = 0; pass < share.length; pass++) {
			const left = avail - COL_FLOOR * floored.filter(Boolean).length;
			const weight = share.reduce((t, w, i) => t + (floored[i] ? 0 : w), 0);
			let moved = false;
			share.forEach((w, i) => {
				if (floored[i]) { width[i] = COL_FLOOR; return; }
				width[i] = weight > 0 ? left * w / weight : COL_FLOOR;
				if (width[i] < COL_FLOOR) { floored[i] = true; moved = true; }
			});
			if (!moved) break;
		}
		let total = used;
		fcols.forEach((c, i) => {
			const w = Math.max(COL_FLOOR, width[i]);
			c.style.width = w.toFixed(2) + 'px';
			total += w;
		});
		table.style.width = Math.max(room, Math.floor(total)) + 'px';
	}

	// Slide to undo shows with a frame to undo, to whoever can score, and
	// during the walk-through's undo step though nothing is played yet
	function undoRowHidden() {
		const tourUndo = !!TDCGuide.step && !!TDCGuide.step.undo;
		return ((MATCH.frames.length === 0 && !(draft && draft.points)) || !canEdit || settled()) && !tourUndo;
	}

	function renderHistory() {
		// A frame's card that is up follows the frames (drawFrameCard)
		drawFrameCard();
		const n = MATCH.frames.length;
		els.undoRow.hidden = undoRowHidden();
		els.undoSlide.dataset.label = draft && draft.points ? 'Slide to undo the last point'
			: n ? `Slide to undo ${scoresPoints() ? 'game' : 'frame'} ${n}` : 'Slide to undo the last frame';
		// The frame history table below the stage is gone (UV, 9 Dec); the new
		// stage's history block is drawn with the stage
		drawScoreGraph(els.liveGraph);
		renderStats();
		// Match settings, filled yellow, over Timing (UV, 15 Dec), for everybody
		// (the card shows each their own: a watcher what is set, nothing
		// pressable). Details, once settled, is plain: nothing is live
		const more = settled() ? mbtn('Details', '', {}) : mbtn('Match settings', 'result is-live', {});
		more.addEventListener('click', () => (settled() ? openDetails() : showMore()));
		els.newMore.replaceChildren(more);
	}

	// ─────────────────────────────────────────────────────────────────
	// Stats (design §7 and §8). Every number is counted from the frames on
	// each render; nothing here is stored.
	// ─────────────────────────────────────────────────────────────────

	let liveMatchClock = null;   // the "match time so far" cell, kept going by paintTimes()

	// From the first frame's rack to now, or to the last frame's end once the
	// match is over. The match clock is counted from the frames too
	// (syncClocks()), so before the first frame it is the page's own.
	function matchSoFar() {
		const frames = MATCH.frames;
		const first = frames.length ? (frames[0].rack_started_at || frames[0].started_at) : null;
		const last = frames.length ? frames[frames.length - 1] : null;
		if (matchOver() && first && last.ended_at) return (last.ended_at - first) / 1000;
		return timerSeconds(matchTimer);
	}

	function renderStats() {
		liveMatchClock = null;
		els.statsPanel.hidden = !MATCH.frames.length;
		if (!MATCH.frames.length) return;
		const r = MATCH.rules;
		const done = completed();
		const won = (side, test) => done.filter((f) => f.winner_side === side && test(f)).length;
		const by = (ev) => (f) => f.result_event === ev;
		const broke = (side) => MATCH.frames.filter((f) => f.break_side === side);

		// Each player's: home · what · away.
		const p = els.playerStats;
		p.replaceChildren();
		const ph = document.createElement('thead');
		const phr = tr();
		phr.append(cell('th', MATCH.home.name, 'ps-side'), cell('th', ''), cell('th', MATCH.away.name, 'ps-side'));
		ph.append(phr);
		p.append(ph);
		const group = (title, cls, rows) => {
			const body = document.createElement('tbody');
			if (cls) body.className = cls;
			const g = tr('st-group');
			g.append(spanning('th', title, '', 3));
			body.append(g);
			for (const [label, fn, rowCls] of rows) {
				const row = tr(rowCls);
				const home = cell('td', String(fn('home')), 'st-v'), away = cell('td', String(fn('away')), 'st-v');
				home.dataset.live = 'ps|' + label + '|home';
				away.dataset.live = 'ps|' + label + '|away';
				row.append(home, cell('th', label, 'st-k'), away);
				body.append(row);
			}
			p.append(body);
		};

		const frameRows = [['Frames won', (s) => framesWon(s), 'st-won']];
		if (r.track_breaks && r.break_finish_enabled) frameRows.push(['Break & finish', (s) => won(s, by('break_and_finish'))]);
		if (r.track_breaks && r.golden_break_enabled) frameRows.push(['Golden break', (s) => won(s, by('golden_break'))]);
		if (r.track_breaks && r.reverse_break_finish_enabled) frameRows.push(['Reverse B&F', (s) => won(s, by('reverse_break_and_finish'))]);
		frameRows.push(['Won by default', (s) => won(s, by('default'))]);
		if (r.track_breaks) {
			frameRows.push(['Won on own break', (s) => won(s, (f) => f.break_side === s)]);
			frameRows.push(['Won on the other\'s break', (s) => won(s, (f) => f.break_side === otherSide(s))]);
		}
		frameRows.push(['Average frame won', (s) => dur(avgOf(timesOf(done.filter((f) => f.winner_side === s), frameSecs)))]);
		group('Frames', '', frameRows);

		if (r.track_breaks) {
			const breakRows = [['Breaks taken', (s) => broke(s).length]];
			for (const [k, label] of Object.entries(BREAK_OUTCOME)) {
				breakRows.push([label, (s) => broke(s).filter((f) => f.break_outcome === k).length]);
			}
			breakRows.push(['Not recorded', (s) => broke(s).filter((f) => !f.break_outcome).length]);
			group('Breaks', 'st-yellow', breakRows);

			// The breaker racks their own frame (UV, 26 Oct), so a rack is the
			// breaker's.
			const racks = (s) => timesOf(broke(s), rackSecs);
			group('Racking', 'st-yellow', [
				['Racks', (s) => racks(s).length],
				['Rack time', (s) => (racks(s).length ? dur(sum(racks(s))) : '–')],
				['Average rack', (s) => dur(avgOf(racks(s)))]
			]);
		}

		// The match's: what · value.
		const m = els.matchStats;
		m.replaceChildren();
		const mgroup = (title, rows) => {
			const body = document.createElement('tbody');
			const g = tr('st-group');
			g.append(spanning('th', title, '', 2));
			body.append(g);
			for (const [label, value, rowCls] of rows) {
				const row = tr(rowCls);
				const v = cell('td', value, 'st-v');
				row.append(cell('th', label, 'st-k'), v);
				// The ticking match clock changes every second: not faded.
				if (rowCls === 'live') liveMatchClock = v;
				else v.dataset.live = 'ms|' + title + '|' + label;
				body.append(row);
			}
			m.append(body);
		};

		const play = inPlay();
		const wc = WIN_CONDITION[r.win_condition_type] || 'TDC (Error)';
		const sets = setsNow();
		mgroup('Result', [
			['Score', `${scoreOf('home')} – ${scoreOf('away')}`],
			// On sets, each set's games (padel's: 6–4, 3–6, 7–6)
			...(sets && sets.sets.length ? [['Sets', sets.sets.map((s) => s.home + '–' + s.away).join(', ')]] : []),
			r.win_condition_type === 'free_play' ? ['Format', wc] : r.win_condition_type === 'sets' ? ['Format', TDCMatchDef.winSaid('sets', r.win_condition_target)] : [wc, String(r.win_condition_target)],
			['Frames played', String(MATCH.frames.length) + (play ? `, frame ${play.no} in play` : '')]
		]);

		const timed = MATCH.frames.filter((f) => frameSecs(f) !== null);
		const racks = timesOf(MATCH.frames, rackSecs);
		const timeRows = [[matchOver() ? 'Match time' : 'Match time so far', dur(matchSoFar()), 'live']];
		if (timed.length) {
			const longest = timed.reduce((a, f) => (frameSecs(f) > frameSecs(a) ? f : a));
			const shortest = timed.reduce((a, f) => (frameSecs(f) < frameSecs(a) ? f : a));
			timeRows.push(['Playing time', dur(sum(timed.map(frameSecs)))]);
			if (racks.length) timeRows.push(['Racking time', dur(sum(racks))]);
			timeRows.push(['Average frame', dur(avgOf(timed.map(frameSecs)))]);
			if (racks.length) timeRows.push(['Average rack', dur(avgOf(racks))]);
			timeRows.push(['Longest frame', `${dur(frameSecs(longest))} (frame ${longest.no})`]);
			timeRows.push(['Shortest frame', `${dur(frameSecs(shortest))} (frame ${shortest.no})`]);
		}
		mgroup('Time', timeRows);

		if (r.track_breaks) {
			const pct = (a, b) => (b ? `${a} of ${b} (${Math.round(a / b * 100)}%)` : '–');
			const decided = done.filter((f) => f.break_side && f.winner_side);
			const recorded = MATCH.frames.filter((f) => f.break_outcome);
			mgroup('Breaks', [
				['Breaker won the frame', pct(decided.filter((f) => f.winner_side === f.break_side).length, decided.length)],
				['A ball in off the break', pct(recorded.filter((f) => f.break_outcome === 'in').length, recorded.length)]
			]);
		}
	}

	const frameByNo = (no) => MATCH.frames.find((x) => x.no === Number(no));

	// ─────────────────────────────────────────────────────────────────
	// A frame's card (new-ui.md §3.4, tap the winner; 8 Dec)
	//
	// A tap on any cell of a frame in the history opens that frame on the
	// pop-up card (parts/card.js), where a menu hung under the cell until
	// then: tap the winner (parts/winner.js) with the two sides, a tap on a
	// picture who won it, the switch between them who broke it, the special wins
	// that fit who broke as chips under the winner (resultsFor, as the menu
	// offered them), Abandoned a chip of its own; under it what happened on
	// the break, and the way back to the break rule. Every tap is setCell, as
	// the menu's buttons were, kept at once; the card stays up and is drawn
	// again from what the page holds (renderHistory), so a second correction
	// to the frame needs no second tap on the table.
	// ─────────────────────────────────────────────────────────────────
	let frameCardNo = null;       // the frame whose card is up
	let frameCardAsk = null;      // { field, value, lost }: the question on it (confirmCellChange)
	let frameCardWatched = false;
	const frameCardUp = () => frameCardNo !== null && TDCCard.dlg && TDCCard.dlg.open && !!TDCCard.els.body.querySelector('.mv-frame-card');

	function openFrameCard(no) {
		const f = frameByNo(no);
		if (!f) { TDC.error(AREA, 'no frame numbered ' + no, null, els.stageStatus); return; }
		frameCardNo = f.no;
		frameCardAsk = null;
		TDCCard.area = AREA;
		TDCCard.open('Frame ' + f.no, frameCard(f), null);
		if (!frameCardWatched) {
			frameCardWatched = true;
			TDCCard.dlg.addEventListener('close', () => { frameCardNo = null; frameCardAsk = null; });
			// What the stage says while the card is up (a correction kept, or
			// why it was not) is said on the card too, which lies over it
			new MutationObserver(() => {
				if (!frameCardUp() || !els.stageStatus.textContent) return;   // a line cleared on the stage leaves the card's own
				const line = TDCCard.els.status;
				if (line.textContent !== els.stageStatus.textContent) line.textContent = els.stageStatus.textContent;
				if (line.className !== els.stageStatus.className) line.className = els.stageStatus.className;
			}).observe(els.stageStatus, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
		}
	}
	// The card drawn again in place (renderHistory: after a correction, a
	// re-read, a change from another phone); put away if its frame is gone
	function drawFrameCard() {
		if (frameCardNo === null) return;
		if (!frameCardUp()) { frameCardNo = null; frameCardAsk = null; return; }
		const f = frameByNo(frameCardNo);
		if (!f) { TDCCard.close(); return; }
		TDCCard.swap(frameCard(f));
	}
	// Once settled, the full card, locked (UV, 9 Dec: "Clicking a frame in
	// match history will bring up the full pop-up but locked"): nothing on it
	// takes a tap; what was chosen keeps its colour
	function frameCard(f) {
		const body = frameCardBody(f);
		if (!settled()) return body;
		body.classList.add('is-locked');
		body.querySelectorAll('button, input, select').forEach((b) => { b.disabled = true; });
		body.append(div('card-note mv-frame-locked', 'This result is settled, so its frames are shown, not changed.'));
		return body;
	}
	// A side's picture for its ring: the player's, or a pair's two
	function framePic(side) {
		const players = (MATCH[side].players || []).map(player);
		if (!players.length) return null;
		if (players.length === 1) return whoPic(players[0]);
		const pair = div('mv-frame-pair');
		pair.append(...players.slice(0, 2).map(whoPic));
		return pair;
	}
	function frameCardBody(f) {
		const no = f.no;
		// A correction, as onClick guards its own: not by a watcher, and not
		// offline (corrections re-derive everything after them, so they wait
		// for a connection)
		const edit = (field, value, confirmed) => {
			if (!canEdit) { TDC.status(TDCCard.els.status, 'Only the players and venue staff can score this match.', ''); drawFrameCard(); return; }
			if (liveMatchId && isOffline()) { TDCCard.close(); blockedOffline('Correcting an earlier frame'); return; }
			TDC.status(TDCCard.els.status, '', '');
			setCell(field, no, value, !!confirmed);
			// A special win the frame could not keep (recomputeBreaks made it a
			// win): said here, or the chip would only seem not to take
			const ev = field === 'result' ? String(value).split(':')[1] : null;
			const now = frameByNo(no);
			if (ev && ev !== 'win' && now && now.status === 'complete' && now.result_event === 'win') {
				TDC.status(TDCCard.els.status, (ev === 'reverse_break_and_finish' ? 'A ' + RESULT_EVENT[ev] + ' goes to the side that did not break.'
					: 'A ' + RESULT_EVENT[ev].toLowerCase() + ' needs a ball potted on the break: set On the break to In, then tap it again.'), '');
			}
		};
		return TDCFrameCard.body({
			f, rules: MATCH.rules, names: { home: MATCH.home.name, away: MATCH.away.name }, face: newStageFace, canEdit, edit,
			ask: frameCardAsk, onLeave: () => { frameCardAsk = null; drawFrameCard(); },
			say: (words) => TDC.status(TDCCard.els.status, words, '')
		});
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
	function resultLostBy(f, field, value) {
		return TDCFrameCard.lostBy(f, field, value, MATCH.rules);
	}

	// Asked on the frame's card (frameCardBody draws it)
	function confirmCellChange(field, no, value, lost) {
		frameCardAsk = { field, value, lost };
		if (frameCardNo !== no) openFrameCard(no);
		else drawFrameCard();
	}

	function setCell(field, no, value, confirmed) {
		const f = frameByNo(no);
		if (!f) { TDC.error(AREA, 'no frame numbered ' + no, null, els.stageStatus); return; }

		// Asked rather than done quietly, because losing a break & finish is the
		// kind of thing a player notices weeks later in their stats.
		if (!confirmed) {
			const lost = resultLostBy(f, field, value);
			if (lost) { confirmCellChange(field, no, value, lost); return; }
		}

		if (field === 'break_side') {
			if (value === 'auto') f.break_side_manual = false;
			else { f.break_side = value; f.break_side_manual = true; }
		} else if (field === 'break_outcome') {
			f.break_outcome = value === 'none' ? null : value;
		} else if (field === 'points') {
			// A snooker frame's totals, typed on its card (TDCFrameCard)
			f.home_points = value ? value.home : null;
			f.away_points = value ? value.away : null;
		} else if (field === 'result') {
			// A game's points are its winner's: another result leaves none
			if (value === 'abandoned' || value !== f.winner_side + ':' + (f.result_event || 'win')) f.points = null;
			// A snooker frame's totals: the winner has more, so another winner leaves none
			if (value === 'abandoned' || value.split(':')[0] !== f.winner_side) { f.home_points = null; f.away_points = null; }
			if (value === 'abandoned') {
				f.status = 'abandoned';
				f.winner_side = null;
				f.result_event = null;
			} else {
				const [side, ev] = value.split(':');
				f.status = 'complete';
				f.winner_side = side;
				f.result_event = ev;
			}
		}

		// Correcting one frame can change what later frames derive, so the whole
		// match is re-derived and anything that no longer fits is reported.
		// A downgrade on the frame just confirmed is not news — they were asked
		// about that one and said yes. Knock-on changes to other frames are.
		const changed = recomputeBreaks()
			.filter((line) => !(confirmed && line.startsWith(`Frame ${no}:`)));
		draft = newDraft();
		frameCardAsk = null;
		renderAll();

		const done = changed.length
			? `Frame ${no} corrected. Also adjusted: ${changed.join('; ')}`
			: `Frame ${no} corrected.`;

		// The server re-derives the later frames itself, so only the corrected
		// one is sent; reading back is what brings the rest into line.
		if (liveMatchId) persistFrame(no, done);
		else TDC.status(els.stageStatus, done, changed.length ? '' : 'success');
	}

	// ─────────────────────────────────────────────────────────────────
	// Overlays
	// ─────────────────────────────────────────────────────────────────

	// ─── The message pill and the yellow pill's questions (UV, 30 Nov) ──
	// What the page has to tell the player, on the raised pill just above
	// the yellow pill (#mv-msg): one line, an optional smaller line under it
	// and optional buttons (mbtn's, so their taps go through onClick). No
	// text fades it out. One function, so a later message reuses it. The
	// pill itself is the shared part since 7 Dec (parts/common.js,
	// TDCParts.message; docs/design/new-ui.md §3.10); match.css places it.
	function stageMessage(text, { hint = '', buttons = [] } = {}) {
		TDCParts.message(els.msg, text, { hint, buttons });
	}

	// A two-way question asked on the yellow pill itself: a ring at each
	// end, in place of the break ring, each a button with its data-act, so a
	// tap is onClick's as the overlay's buttons were. items: one per end,
	// { side, content (a node), label, act, value }. null puts the pill back
	// to its own job. A watcher's rings are disabled by mbtn's rule
	// (WRITE_ACTS), drawn the same. Drawn again only when what they ask
	// changes, so a picture is not reloaded on every redraw.
	let choiceKey = null;
	function pillChoice(items) {
		if (!items) {
			choiceKey = null;
			els.stage.removeAttribute('data-choice');
			for (const b of Object.values(els.choices)) { b.disabled = true; b.tabIndex = -1; }
			return;
		}
		const key = JSON.stringify(items.map((i) => [i.side, i.act, i.value, i.label, i.key, canEdit]));
		if (key !== choiceKey) {
			choiceKey = key;
			for (const i of items) {
				const b = els.choices[i.side];
				b.replaceChildren(i.content);
				for (const k of Object.keys(b.dataset)) if (k !== 'for') delete b.dataset[k];
				Object.assign(b.dataset, { act: i.act, value: i.value });
				b.setAttribute('aria-label', i.label);
				b.disabled = !canEdit && WRITE_ACTS.has(i.act);
				b.tabIndex = b.disabled ? -1 : 0;
			}
			fitChoiceWords();
		}
		els.stage.setAttribute('data-choice', '');
	}

	// Nothing asked on the stage: the message fades, the pill goes back.
	function clearStageAsk() {
		stageAsk = null;
		pillChoice(null);
		paintStageNote();
	}

	// Who won the lag (who breaks this frame, under Pre-determined), asked
	// on the yellow pill (UV, 30 Nov; it was the stage overlay): each
	// player's name in their ring at their end (UV, later 30 Nov: the name,
	// not the picture, which had too little room); the question above it.
	// The rule's name, the overlay's hint, is not said (Claude: minimal
	// words). Match settings, which the overlay also offered, stays in the
	// more pop-up.
	function askLag() {
		const schedule = MATCH.rules.break_determination === 'by_schedule';
		stageAsk = 'lag';
		lagWords = schedule ? 'Who breaks this frame?' : 'Who won the lag?';
		paintStageNote();
		pillChoice(['home', 'away'].map((side) => ({
			side, act: 'breakside', value: side,
			key: MATCH[side].name,
			label: MATCH[side].name + (schedule ? ' breaks this frame' : ' won the lag'),
			content: div('mv-choice-word', MATCH[side].name)
		})));
	}

	// A ring's words as big as fit inside it: from the stylesheet's size
	// down, a step at a time, until they neither overflow nor wrap inside a
	// word (UV, 30 Nov: the names in the lag rings)
	function fitChoiceWords() {
		for (const b of Object.values(els.choices)) {
			const w = b.querySelector('.mv-choice-word');
			if (!w) continue;
			w.style.fontSize = '';
			w.style.maxWidth = '';
			let size = parseFloat(getComputedStyle(w).fontSize);
			const room = b.clientWidth - 2 * parseFloat(getComputedStyle(b).paddingLeft);
			// kept inside the circle, narrower than its square away from the
			// middle: a name breaks between its words at that width, and
			// shrinks while a word is wider or the lines too tall
			const wide = room * 0.86;
			w.style.maxWidth = wide.toFixed(1) + 'px';
			const fits = () => w.scrollWidth <= wide + 0.5 && w.getBoundingClientRect().height <= room * 0.62;
			for (let i = 0; i < 30 && size > 6 && !fits(); i++) {
				size *= 0.92;
				w.style.fontSize = size.toFixed(1) + 'px';
			}
		}
	}
	new ResizeObserver(() => { if (choiceKey) fitChoiceWords(); }).observe(els.stage);
	document.fonts.ready.then(() => { if (choiceKey) fitChoiceWords(); });

	// Anyone who can open the match may share it (UV, 9 Nov). Not a data-act:
	// it changes nothing on the card, so a watcher has it too.
	function matchShareButton() {
		const b = mbtn('Share', '', {});
		TDC.shareButton(b, 'match', liveMatchId, {
			area: AREA, status: settled() ? els.resultStatus : els.stageStatus,
			title: () => MATCH.home.name + ' vs ' + MATCH.away.name
		});
		return b;
	}

	// ─── How to score: the walk-through (UV, 2 Dec) ──────────────────
	// The first time a player who can score opens a live match on this
	// device, the screen dims round one thing at a time, its words beside
	// it, on the new stage (UV, 9 Dec: "Select Lag Winner, Tap score to
	// update, Slide to undo, Submit at the end"): the lag card (where breaks
	// are recorded), the two scores, slide to undo (shown though no frame is
	// played yet), then the Submit button (the Scorecard card, before a frame
	// is played). The page scrolls to each. A tap anywhere moves on and the last one
	// closes it; nothing under it can be pressed meanwhile (the shared part,
	// parts/guide.js, since 13 Dec, for a demo's guides too). Remembered on
	// the device (TOUR_KEY) as soon as it shows; "How to score" in the nav
	// menu (nav.js, 'tdc-howto') shows it again while it could show.
	const TOUR_KEY = 'tdc.match.tour';
	const howtoRow = document.getElementById('nav-howto');

	const tourPossible = () => !!MATCH && canEdit && !matchOver() && !els.matchPage.hidden && !els.newScores.closest('[hidden]');
	function tourRow() {
		if (howtoRow) howtoRow.hidden = !tourPossible();
	}

	function tourSteps() {
		const steps = [];
		const lag = () => els.newScores.querySelector('.mv-new-lagcard');
		if (lag()) {
			const schedule = MATCH.rules.break_determination === 'by_schedule';
			steps.push({ q: schedule ? 'Select who breaks first' : 'Select the lag winner', parts: () => [lag()], shape: lag, view: lag });
		}
		const scores = () => [...els.newScores.querySelectorAll('.mv-new-score')];
		steps.push({ q: 'Tap a score to update it', parts: scores, shape: () => scores()[0], view: () => scores()[0] });
		const slide = () => els.undoRow.querySelector('.tdc-slide') || els.undoRow;
		steps.push({ q: 'Slide to undo', parts: () => [slide()], shape: slide, view: slide, undo: true });
		const submit = () => els.cardPanel.querySelector('[data-act="submitcard"]') || els.cardPanel;
		steps.push({ q: 'Submit at the end', parts: () => [submit()], shape: submit, view: submit });
		return steps;
	}

	const paintUndo = () => { els.undoRow.hidden = undoRowHidden(); };   // shown for its own step
	function startTour() {
		if (overlayMode === 'more') closeOverlay();
		TDCGuide.run(tourSteps(), { label: 'How to score', onStep: paintUndo, onEnd: paintUndo });
	}
	document.addEventListener('tdc-howto', () => { if (tourPossible()) startTour(); });

	// Once per device, after the loading screen has gone, and only while
	// nothing else is asked over the stage (left for the next visit if so)
	function tourOnce() {
		let seen = false;
		try { seen = localStorage.getItem(TOUR_KEY) === 'seen'; } catch { /* no storage: shown each visit */ }
		// A demo made for a part of a match has its own, and a blank one this, then More
		if (TDCGuide.demo('match', liveMatchId, { blank: tourPossible() ? tourSteps() : [], onStep: paintUndo, onEnd: paintUndo })) return;
		if (seen || !tourPossible() || overlayMode !== null) return;
		try { localStorage.setItem(TOUR_KEY, 'seen'); } catch { /* shown again next visit */ }
		startTour();
	}
	function whenLoaderDown() {
		return new Promise((done) => {
			if (typeof TDCLoader === 'undefined' || !TDCLoader.up) { done(); return; }
			const on = (e) => {
				if (e.detail && e.detail.up) return;
				document.removeEventListener('tdc-loader', on);
				done();
			};
			document.addEventListener('tdc-loader', on);
		});
	}

	function showPicker(side) {
		overlayMode = 'pick:' + side;
		els.overlayQ.textContent = `${MATCH[side].name} — who is at the table?`;
		els.overlayHint.textContent = 'One for singles, two for doubles.';
		els.overlayRow.replaceChildren(
			...MATCH[side].players.map((id) =>
				mbtn(player(id).display_name, draft[side + '_players'].includes(id) ? 'on' : '',
					{ act: 'pickplayer', side, value: id })),
			mbtn('Done', 'result', { act: 'closeoverlay' })
		);
		els.overlay.hidden = false;
	}

	// ─── The Match settings card (docs/design/new-ui.md §6; 7 Dec; "More" until 15 Dec) ───
	// One ⋯ on the stage, so one pop-up (UV, 30 Oct). Since 7 Dec it is the
	// site's pop-up card (parts/card.js), and it holds what the settings panel
	// held: the match's settings as four tiles (parts/fields.js), each opening
	// the competition's own card (parts/rule-cards.js) on a screen of this card
	// with its own Save; When, which opens the date card; Details, the match's
	// facts, for everybody; who won the lag; then each player's box, headed by
	// their picture and names, with their walkover, and the match's actions
	// between them: the same acts as before. Off for a watcher as before
	// (mbtn, WRITE_ACTS), and the walkovers and abandon off once the match is
	// over. A tile opens for whoever may change the rules (tdc_may_change_match)
	// until the card is settled; for anybody else it shows what is set and is
	// not pressed, as on the competition's page, and Details says the rest.
	// The fourth tile is Officials (Claude's: a match has no format to choose,
	// and its referee and approval settings need a card): the referee, kept at
	// once, and Scores and approval on a screen of its own with its Save.
	const cardLine = () => TDCCard.els.status;
	const mayChangeNow = () => canChange && !settled();
	// Who plays, and the type, change until the first frame, on a social match
	// (tdc_set_match_sides)
	const maySetSides = () => mayChangeNow() && !MATCH.frames.length && !MATCH.inCompetition && MATCH.context.kind === 'social';
	let moreWatched = false;
	function showMore() {
		overlayMode = 'more';
		TDCCard.area = AREA;
		TDCCard.open('Match settings', moreBody(), null);
		if (!moreWatched) {
			moreWatched = true;
			// Closed by its bar, a tap outside or Escape: the stage is the page again
			TDCCard.dlg.addEventListener('close', () => {
				if (overlayMode !== 'more') return;
				overlayMode = null;
				renderStage();
			});
		}
	}
	// An act chosen on it puts the card away first, as the overlay went
	function closeMore() {
		if (overlayMode !== 'more') return;
		overlayMode = null;
		TDCCard.close();
	}
	const backToMore = () => TDCCard.turn('Match settings', moreBody(), -1);

	// A row that opens a screen: its name over what is set (parts.css, as the
	// competition page's rows)
	function moreRow(name, sub, act) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'mg-entry mg-entry-settings';
		b.dataset.noDots = '';
		const n = document.createElement('span'), s = document.createElement('span');
		n.className = 'person-name'; n.textContent = name;
		s.className = 'person-sub';
		if (sub instanceof Node) s.append(sub); else s.textContent = sub || '';
		b.append(n, s);
		b.addEventListener('click', act);
		return b;
	}

	function whenWords() {
		if (!MATCH.scheduled_at) return 'No time set';
		return TDC.when.day(MATCH.scheduled_at) + ' · ' + TDC.when.time(MATCH.scheduled_at);
	}
	const refereeWords = () => (MATCH.referee ? player(MATCH.referee).display_name : 'No referee');
	// The approval tree's settings in a line, in the site's own words (TDCMatchDef)
	function approvalWords() {
		const r = MATCH.rules;
		const windowed = r.approval_mode === 'dispute_window' || r.approval_mode === 'both';
		return [r.referee_required ? 'Referee at every match' : '', SCORE_ENTRY[r.score_entry_mode] || r.score_entry_mode,
			(APPROVAL[r.approval_mode] || r.approval_mode) + (windowed ? ' (' + r.dispute_window_hours + 'h)' : '')].filter(Boolean).join(' · ');
	}

	function moreTiles(box) {
		const st = TDCRuleCards.settingsOf(MATCH.rules);
		const open = (go) => (mayChangeNow() ? go : null);
		const disc = DISCIPLINE[st.discipline] || 'TDC (Error)';
		const win = TDCFields.winWords(st);
		TDCFields.tiles(box, [
			{ key: 'win', picture: TDCFields.winPicture(st), words: win,
				said: 'Win condition: ' + win + (TDCFields.NUMBERLESS[st.win_type] || !st.target ? '' : ', ' + st.target + ' frames'), open: open(() => ruleScreen('win')) },
			{ key: 'discipline', picture: TDCFields.rack(st.discipline), words: disc, said: 'Discipline: ' + disc, open: open(() => ruleScreen('discipline')) },
			{ key: 'team', picture: TDCFields.typePicture(MATCH.type), words: TDCFields.TYPE[MATCH.type], said: 'Type of match: ' + TDCFields.TYPE[MATCH.type], open: maySetSides() ? sidesScreen : null },
			{ key: 'officials', picture: '<span class="mg-rule-pair">' + TDCParts.ring('user') + '</span>', words: 'Officials',
				said: 'Officials: ' + refereeWords() + '. ' + approvalWords(), open: open(officialsScreen) }
		]);
	}

	// Who won the lag, kept at once: More's Lag winner, and the new stage's lag
	// card's pop-up. after: what the card does once it is kept
	// label: what the choice is called (padel's Serves first, servingParts)
	function lagChoice(after, label) {
		const lag = div('mv-more-lag');
		lag.append(div('mv-more-label', label || 'Lag winner'));
		// None between the players (UV, 9 Dec: "the lag pop-up should offer:
		// None in between the players buttons"): the lag not known
		const row = div('mg-sizes');
		for (const side of ['home', null, 'away']) {
			const on = (MATCH.first_break_side || null) === side;
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'mg-size' + (on ? ' is-on' : '');
			b.textContent = side ? MATCH[side].name : 'None';
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
			b.disabled = !canEdit || settled() || !!matchOver();
			b.addEventListener('click', () => {
				if ((MATCH.first_break_side || null) === side) return;
				if (liveMatchId && isOffline()) { TDC.status(cardLine(), 'Match settings need a connection. Keep scoring: this will come back.', ''); return; }
				MATCH.first_break_side = side;
				recomputeBreaks();
				draft = newDraft();
				renderAll();
				after();
				if (liveMatchId) persistSettings();
			});
			row.append(b);
		}
		lag.append(row);
		return lag;
	}

	function moreBody() {
		const body = div('mv-more-card');
		const tiles = div('mg-rules');
		moreTiles(tiles);
		body.append(tiles);
		// Said only to somebody who can score but not change the rules, so a
		// watcher is not told about a tournament they are not in
		if (canEdit && !canChange) body.append(div('mv-more-said', 'The rules and the time are set by whoever runs this ' + (MATCH.context.kind === 'league' ? 'league' : 'tournament') + '.'));
		const when = moreRow('When', whenWords(), () => { if (mayChangeNow()) TDCCard.turn('When', whenScreen(), 1); });
		if (!mayChangeNow()) { when.setAttribute('aria-disabled', 'true'); when.tabIndex = -1; }
		body.append(when, moreRow('Details', detailsWords(), () => TDCCard.turn('Details', detailsBody(backToMore), 1)));

		// Who won the lag: not a rule, so whoever may score records it (UV,
		// 24 Oct), at once, through the save the rules go by with the rules as
		// they are. Only where the lag is for the match, and breaks are recorded
		const r = MATCH.rules;
		if (r.track_breaks && r.break_determination !== 'lag_each_frame' && r.break_determination !== 'by_schedule') body.append(lagChoice(() => TDCCard.swap(moreBody())));
		// Padel's: who serves first, and in a pair which of the two (servingParts)
		if (scoresPoints()) body.append(...servingParts(() => TDCCard.swap(moreBody())));

		const acts = div('mv-more-body');
		const box = (side) => {
			const s = div('mv-more-side');
			const who = div('mv-more-who');
			paintWho(who, MATCH[side].players.map(player));
			s.append(who, mbtn('Walkover', 'result', { act: 'walkover', side }, matchOver()));
			return s;
		};
		const mid = div('mv-more-match');
		const pause = mbtn(timerRunning(matchTimer) ? 'Pause match' : 'Resume match', '', { act: 'togglematchtimer' }, !!matchOver());
		// Pause match redraws its own words, so it reads Resume
		pause.addEventListener('click', () => setTimeout(() => { pause.textContent = timerRunning(matchTimer) ? 'Pause match' : 'Resume match'; }, 0));
		mid.append(
			mbtn('Abandon frame', '', { act: 'abandon' }, matchOver()),
			mbtn('Change table', '', { act: 'changetable' }, MATCH.tables.length < 2),
			pause
		);
		mid.append(matchShareButton());
		acts.append(box('home'), mid, box('away'));
		body.append(acts);
		return body;
	}

	// ─── The rule cards, on the More card's screens ───
	// The match's rules with a card's changes laid over them, kept whole by
	// tdc_update_match_settings (which re-derives every break side and puts
	// back any frame the new rules made impossible, and says how many), then
	// the match read again. A refusal is said on the card and the card stays.
	// A rule this match's ruleset has no key for (an older version's) is left
	// out while it is still what a match without it plays to.
	async function keepRules(changes) {
		if (!liveMatchId) return false;
		if (liveMatchId && isOffline()) { TDC.status(cardLine(), 'Match settings need a connection. Keep scoring: this will come back.', ''); return false; }
		let rules;
		try { rules = TDCRuleCards.rulesWith(MATCH.rules, changes); }
		catch (e) { TDC.error(AREA, 'the rules could not be put together.', e, cardLine()); return false; }
		const DR = TDCMatchDef.DEFAULT_RULES;
		for (const k of Object.keys(rules)) if (!(k in MATCH.rules) && rules[k] === DR[k]) delete rules[k];
		const firstBreak = MATCH.first_break_side;
		const { data, error } = await inTurn('', () => supabaseClient.rpc('tdc_update_match_settings', {
			p_match_id: liveMatchId, p_rules: rules, p_first_break_side: firstBreak
		}));
		if (error === NOT_SENT) TDC.status(cardLine(), 'Not saved: someone else has scored this match. Check the score, then save again.', '');
		else if (error) TDC.showSupabaseError(AREA, error, cardLine());
		// Said on the card, so the page's own line is left alone; the match is read again either way
		await savingFinished(error === NOT_SENT ? error : null, '');
		if (error) return false;
		const parts = [];
		if (data && data.breaks_changed) parts.push(`${data.breaks_changed} break${data.breaks_changed === 1 ? '' : 's'} re-worked`);
		if (data && data.results_downgraded) parts.push(`${data.results_downgraded} frame${data.results_downgraded === 1 ? '' : 's'} no longer a break & finish`);
		return parts.length ? 'Saved: ' + parts.join(', ') + '.' : 'Saved.';
	}
	// A screen's Save: kept, then back to More with what it did said there
	const keptThenBack = (kept) => Promise.resolve(kept).then((said) => {
		if (!said) return false;
		backToMore();
		TDC.status(cardLine(), said === true ? 'Saved.' : said, 'success');
		return false;   // the card stays, back on More
	});
	const RULE_SCREEN = { win: ['Win condition', (st) => TDCRuleCards.win(st)], discipline: ['Discipline', (st) => TDCRuleCards.discipline(st)] };
	function ruleScreen(which) {
		const [title, make] = RULE_SCREEN[which];
		const c = make(TDCRuleCards.settingsOf(MATCH.rules));
		c.body.tdcBack = backToMore;
		c.body.tdcSave = () => {
			const changes = c.read();
			return changes ? keptThenBack(keepRules(changes)) : false;
		};
		TDCCard.turn(title, c.body, 1);
	}

	// The type and who plays (UV, 13 Dec: "1:1 matches can be made into a doubles
	// match"): the New 1 : 1 Match pop-up's own parts (TDCNewEvent.whoPlays), kept on
	// Save while no frame is in
	function sidesScreen() {
		const person = (id) => { const p = player(id); return { id, display_name: p.display_name, full_name: p.full_name, surname: p.surname, avatar_path: p.avatar_path }; };
		const mine = myPlayerId && PLAYERS[myPlayerId] ? person(myPlayerId) : myPlayerId ? { id: myPlayerId } : null;
		const who = TDCNewEvent.whoPlays({ type: MATCH.type, home: MATCH.home.players.map(person), away: MATCH.away.players.map(person), mine,
			maker: MATCH.createdBy === myUserId, target: Math.min(MATCH.rules.win_condition_target || 5, 9) });
		const page = div('ne-page');
		page.append(...who.parts);
		page.tdcBack = backToMore;
		page.tdcSave = () => {
			const given = who.read();
			return given ? keptThenBack(keepSides(given, who.both)) : false;
		};
		TDCCard.turn('Who plays', page, 1);
	}
	async function keepSides(given, both) {
		if (isOffline()) { TDC.status(cardLine(), 'Changing who plays needs a connection.', ''); return false; }
		const { error } = await inTurn('', () => supabaseClient.rpc('tdc_set_match_sides', Object.assign({ p_match_id: liveMatchId }, given)));
		if (error === NOT_SENT) TDC.status(cardLine(), 'Not saved: someone else has scored this match.', '');
		else if (error) TDC.showSupabaseError(AREA, error, cardLine());
		await savingFinished(error === NOT_SENT ? error : null, '');
		if (error) return false;
		TDC.flushPushes();
		return 'Saved.';
	}

	// Officials: the match's own referee (tdc_set_match_referee; a person, so
	// kept at once), then Scores and approval, the approval tree on a screen of
	// its own with its Save (in-place-editing.md §1.5)
	function officialsScreen() { TDCCard.turn('Officials', officialsBody(), 1); }
	function officialsBody() {
		const page = div('mv-officials');
		const def = SETTINGS.find((d) => d.key === 'referee');
		const field = div('field');
		const label = document.createElement('label');
		label.textContent = def ? def.label : 'Referee';
		label.htmlFor = 'set-referee-search';
		field.append(label, TDCMatchDef.playerPicker({
			id: 'set-referee-search',
			chosen: MATCH.referee ? PLAYERS[MATCH.referee] || null : null,
			disabled: !mayChangeNow(),
			status: cardLine(),
			onPick: (p) => persistReferee(p).then(() => { if (overlayMode === 'more') TDCCard.swap(officialsBody()); })
		}));
		if (def && def.hint) field.append(div('hint', def.hint));
		page.append(field, moreRow('Scores and approval', approvalWords(), () => {
			const c = TDCRuleCards.approval(TDCRuleCards.settingsOf(MATCH.rules));
			const tree = div('mg-approval');
			tree.append(c.body);
			tree.tdcBack = () => TDCCard.turn('Officials', officialsBody(), -1);
			tree.tdcSave = () => Promise.resolve(keepRules(c.read())).then((said) => {
				if (!said) return false;
				TDCCard.turn('Officials', officialsBody(), -1);
				TDC.status(cardLine(), 'Scores and approval saved.', 'success');
				return false;
			});
			TDCCard.turn('Scores and approval', tree, 1);
		}));
		page.tdcBack = backToMore;
		return page;
	}

	// ─── When the match is played: the date card ───
	// A column, not a rule: changing it re-derives nothing, so it has its own
	// function (tdc_set_match_time) rather than going through
	// tdc_update_match_settings, which rebuilds every break side and can put
	// frames back. The month calendar over the date and the time
	// (TDCRuleCards.when), in the viewer's own zone, as the field it replaced
	// was; kept on Save. No day and no time clears it.
	function whenScreen() {
		const c = TDCRuleCards.whenAt(MATCH.scheduled_at, AREA, cardLine);
		c.body.tdcBack = backToMore;
		c.body.tdcSave = () => {
			const iso = c.iso();
			return iso === false ? false : keptThenBack(persistWhen(iso));
		};
		return c.body;
	}

	// The time kept; true (or what to say) once it is, false when refused or not sent
	async function persistWhen(iso) {
		if (!liveMatchId) return false;
		if (isOffline()) { TDC.status(cardLine(), 'Changing when the match is played needs a connection.', ''); return false; }
		// Nothing to say and nobody to tell if it has not moved.
		const now = MATCH.scheduled_at ? new Date(MATCH.scheduled_at).toISOString() : null;
		if (now === iso) return true;
		const { error } = await inTurn('', () => supabaseClient.rpc('tdc_set_match_time', {
			p_match_id: liveMatchId,
			p_scheduled_at: iso
		}));
		if (error === NOT_SENT) TDC.status(cardLine(), 'Not saved: someone else has scored this match. Check the score, then save again.', '');
		else if (error) TDC.showSupabaseError(AREA, error, cardLine());
		await savingFinished(error === NOT_SENT ? error : null, '');
		if (error) return false;
		tellTheOther('time_set');
		return iso ? 'Time saved. The players have been told.' : 'Time cleared.';
	}

	// ─── Details: the match's facts, for everybody (new-ui.md §6) ───
	// What the settings panel's top lines and a finished match's "The match"
	// fold said, as the competition's Details card says an event's: rows of
	// what is set, nothing to change. From the More card (with Back) and from
	// the finished match's Details row.
	const yesNo = (v) => (v ? 'Yes' : 'No');
	function detailsWords() {
		const c = MATCH.context;
		return c.kind === 'social' ? 'Social match' : [c.name, c.season, c.round].filter(Boolean).join(' · ');
	}
	function detailsBody(back) {
		const page = div('mv-details');
		const dl = document.createElement('dl');
		dl.className = 'mg-facts';
		const row = (k, v) => {
			const dt = document.createElement('dt'), dd = document.createElement('dd');
			dt.textContent = k;
			if (v instanceof Node) dd.append(v); else dd.textContent = v;
			dl.append(dt, dd);
		};
		const r = MATCH.rules, c = MATCH.context;
		const st = TDCRuleCards.settingsOf(r);
		row(c.kind === 'tournament' ? 'Tournament' : c.kind === 'league' ? 'League' : 'Match', c.kind === 'social' ? 'Social match, not part of a league or tournament' : detailsWords());
		row('When', whenWords());
		if (MATCH.venues.length) row(MATCH.venues.length === 1 ? 'Venue' : 'Venues', TDC.venueTags(MATCH.venues));
		row('Sanctioned', yesNo(MATCH.sanctioned));
		row('Score', `${scoreOf('home')} – ${scoreOf('away')}` + (matchOver() || (MATCH.entered && MATCH.complete) ? ' · complete' : ' · in progress'));
		row('Discipline', DISCIPLINE[r.discipline] || 'TDC (Error)');
		row('Win condition', TDCFields.NUMBERLESS[st.win_type] ? WIN_CONDITION[st.win_type] || 'TDC (Error)' : (WIN_CONDITION[st.win_type] || 'TDC (Error)') + ' ' + st.target);
		row('Type', TDCFields.TYPE[MATCH.type]);
		row('Frames played', String(MATCH.frames.length));
		if (r.track_breaks) {
			row('Who breaks', BREAK_DETERMINATION[r.break_determination] || 'TDC (Error)');
			const wins = [r.break_finish_enabled ? RESULT_SHORT.break_and_finish : '', r.break_finish_enabled && r.golden_break_enabled ? RESULT_SHORT.golden_break : '',
				r.reverse_break_finish_enabled ? RESULT_SHORT.reverse_break_and_finish : ''].filter(Boolean);
			row('Special wins', wins.length ? wins.join(', ') + (r.break_finish_enabled && r.break_finish_requires_breaker ? ' · B&F needs the breaker' : '') : 'None');
			const bf = MATCH.frames.filter((f) => f.result_event === 'break_and_finish' || f.result_event === 'golden_break').length;
			if (r.break_finish_enabled) row('Break & finishes', String(bf));
		} else row('Breaks', 'Not recorded');
		row('Draws', r.draws_allowed ? 'Allowed' : 'Not allowed' + (TIEBREAK[r.tiebreak_method] ? ' · if level: ' + TIEBREAK[r.tiebreak_method] : ''));
		if (r.max_match_minutes > 0) row('Match clock', r.max_match_minutes + ' min · ' + (TIME_EXPIRY[r.on_time_expiry] || r.on_time_expiry));
		if (r.shot_clock_enabled) row('Shot clock', r.shot_clock_seconds + ' s');
		const timed = MATCH.frames.filter((f) => f.started_at && f.ended_at);
		if (timed.length) row('Average frame', dur(timed.reduce((t, f) => t + frameSecs(f), 0) / timed.length));
		row('Referee', refereeWords());
		row('Scores and approval', approvalWords());
		page.append(dl);
		if (back) page.tdcBack = back;
		return page;
	}
	function openDetails() {
		TDCCard.area = AREA;
		TDCCard.open('Details', detailsBody(null), null);
	}

	// Whose a special win is, when the rules let either player have it: the
	// old cards had a B&F on each, the new stage has one (UV, 30 Oct).
	function showWhoOverlay(ev, sides) {
		setOverlayMode('who');
		els.overlayQ.textContent = `${RESULT_EVENT[ev]}: to whom?`;
		els.overlayHint.textContent = 'Either player can have it under this match\'s rules.';
		els.overlayRow.replaceChildren(
			...sides.map((s) => mbtn(MATCH[s].name, 'result', { act: 'result', side: s, value: ev })),
			mbtn('Close', '', { act: 'closeoverlay' })
		);
		els.overlay.hidden = false;
	}

	// The overlay's own taps, before onClick has them: a result chosen in
	// it puts the overlay away first (the old cards' result buttons were
	// never in one).
	els.overlay.addEventListener('click', (e) => {
		const b = e.target.closest('[data-act]');
		if (!b || b.disabled) return;
		if (b.dataset.act === 'result') { setOverlayMode(null); els.overlay.hidden = true; }
	});

	// The match is over on the card. Asking before submitting is the difference
	// between a mis-tap costing a tap and a mis-tap locking the night's match:
	// the frame itself is already saved either way, and only the submission —
	// which is what actually locks the card — waits for an answer.
	function showFinishOverlay() {
		setOverlayMode('finish');
		const sets = setsNow();   // on sets, the sets won
		const home = sets ? sets.home : framesWon('home');
		const away = sets ? sets.away : framesWon('away');
		const winner = matchWinner();

		els.overlayQ.textContent = winner
			? `${MATCH[winner].name} wins it, ${Math.max(home, away)}–${Math.min(home, away)}.`
			: `All square, ${home}–${away}.`;
		els.overlayHint.textContent = cardState && cardState.no_approval
			? 'Submitting settles it — this match needs no approval.'
			: 'Submitting sends it to ' + opponentName() + ' to check.';
		els.overlayRow.replaceChildren(
			mbtn('Submit the card', 'result', { act: 'finishmatch' }),
			mbtn('Not yet', '', { act: 'finishnotyet' })
		);
		els.overlay.hidden = false;
	}

	function showTablePicker() {
		overlayMode = 'table';
		els.overlayQ.textContent = 'Which table?';
		els.overlayHint.textContent = 'Applies to the frame being played.';
		els.overlayRow.replaceChildren(
			...MATCH.tables.map((t) => mbtn(t, draft.table === t ? 'on' : '', { act: 'settable', value: t })),
			mbtn('Close', '', { act: 'closeoverlay' })
		);
		els.overlay.hidden = false;
	}

	// The overlay lives inside the stage, which is a screen tall and scrolled
	// out of sight by the time anyone is editing the history table below it.
	// Opened from down there it floats over the viewport instead, so a tap on a
	// cell does not look like it did nothing.
	function setOverlayMode(mode) {
		overlayMode = mode;
		els.overlay.classList.toggle('floating', mode === 'edit');
	}

	function closeOverlay() {
		setOverlayMode(null);
		els.overlay.hidden = true;
		renderStage();
	}

	// The settings panel went on 7 Dec (docs/design/new-ui.md §6): the match's
	// settings are the More card's tiles and their cards, above.

	// A column, not a rule, like the time: tdc_set_match_referee, which
	// re-derives nothing and leaves card_version alone. Read back after, so
	// the name shown is the one stored.
	async function persistReferee(player) {
		if (!liveMatchId) return;
		if (isOffline()) { blockedOffline('Changing the referee'); return; }

		const { error } = await inTurn('Saving the referee…', () => supabaseClient.rpc('tdc_set_match_referee', {
			p_match_id: liveMatchId,
			p_player_id: player ? player.id : null
		}));
		await savingFinished(error, player ? `${player.display_name} is refereeing.` : 'Referee removed.');
	}

	// ─────────────────────────────────────────────────────────────────
	// Actions
	// ─────────────────────────────────────────────────────────────────

	// The next frame's number: one past the highest, not the count. A card
	// with a number missing (a quick tap could skip one before 18 Dec) then
	// carries on, where the count named its last frame again and every tap
	// wrote over it. tdc_record_frame takes a new frame at this number only.
	function nextFrameNo() {
		return MATCH.frames.reduce((n, f) => Math.max(n, f.no), 0) + 1;
	}

	function pushFrame(extra) {
		const no = nextFrameNo();
		MATCH.frames.push(Object.assign({
			no,
			table: draft.table,
			home_players: draft.home_players.slice(),
			away_players: draft.away_players.slice(),
			break_side: draft.break_side,
			break_side_manual: false,
			break_outcome: draft.break_outcome,
			result_event: null,
			winner_side: null,
			status: 'complete'
		}, endFrameTimes(), extra));
		resetClockForNextFrame();
		draft = newDraft();
		renderAll();
		return no;
	}

	// points: a padel game's, won by side at its last point (addPoint)
	function saveFrame(side, ev, points) {
		const no = pushFrame({ result_event: ev, winner_side: side, points: points || null });
		const done = `${scoresPoints() ? 'Game' : 'Frame'} ${no} to ${MATCH[side].name}.`;
		if (liveMatchId) scoreDots(side, persistFrame(no, done));
		else { TDC.status(els.stageStatus, done, 'success'); scoreDots(side, null); }
	}

	// The site's dots for a player's score (UV, 28 Oct): the new number is
	// shown the moment the frame is given (UV, 5 Dec: input reacts first),
	// and the dots play on it while its save is out (UV, 9 Dec: on the thing
	// tapped, no longer the info ring). Not saved (offline): no dots. A save that failed
	// is said by the page.
	function scoreDots(side, saved) {
		if (typeof TDCDots === 'undefined' || !saved) return;
		// The new stage's score card while the stage is hidden (9 Dec)
		const el = document.getElementById('mv-new-score-' + side) || (side === 'home' ? els.p0 : els.p1).querySelector('.mv-score');
		if (!el) return;
		TDCDots.serve(el, Promise.resolve(saved).then((r) => { if (r && r.error) throw r.error; }), { status: els.stageStatus });
	}
	// Both scores, for a wait that is the whole match's (a refresh, a submit)
	function bothScoresDots(call) {
		if (typeof TDCDots === 'undefined') return;
		for (const [p, side] of [[els.p0, 'home'], [els.p1, 'away']]) {
			const el = document.getElementById('mv-new-score-' + side) || p.querySelector('.mv-score');
			if (el && el.offsetWidth) TDCDots.serve(el, call, { status: els.stageStatus });
		}
	}

	function walkover(side) {
		const no = pushFrame({ result_event: 'default', winner_side: side, break_outcome: null, break_side: null });
		const done = `Frame ${no} awarded to ${MATCH[side].name} by default.`;
		if (liveMatchId) scoreDots(side, persistFrame(no, done));
		else TDC.status(els.stageStatus, done, 'success');
	}

	function abandonFrame() {
		const no = pushFrame({ status: 'abandoned', result_event: null, winner_side: null });
		const done = `Frame ${no} abandoned.`;
		// The dots on ⋯, where it was asked for: no score changes, and its card has closed
		const more = els.stage.querySelector('.mv-more-q');
		if (liveMatchId) { const saved = persistFrame(no, done); if (more) TDCDots.serve(more, saved, { status: els.stageStatus }); }
		else TDC.status(els.stageStatus, done, '');
	}

	function onClick(e) {
		const b = e.target.closest('[data-act]');
		if (!b || b.disabled) return;
		const act = b.dataset.act;
		const side = b.dataset.side;

		// Belt and braces with the disabled buttons above: a watcher cannot
		// change the card even if a control is reached some other way.
		if (!canEdit && WRITE_ACTS.has(act)) {
			TDC.status(els.stageStatus, 'Only the players and venue staff can score this match.', '');
			return;
		}

		// Corrections to earlier frames re-derive everything after them, so they
		// wait for a connection. Recording new frames does not, and carries on.
		if (liveMatchId && isOffline()
			&& ['editside', 'editbreak', 'editcell'].includes(act)) {
			closeOverlay();
			blockedOffline('Correcting an earlier frame');
			return;
		}

		if (liveMatchId && isOffline() && CARD_ACTS.has(act)) {
			blockedOffline('Finishing a scorecard');
			return;
		}

		switch (act) {
			// ── Stage ────────────────────────────────────────────────
			case 'breakside':
				setBreakSide(b.dataset.value);
				return;
			case 'result':
				saveFrame(side, b.dataset.value);
				return;
			case 'more':
				showMore(side);
				return;
			case 'walkover':
				closeMore();
				walkover(side);
				return;
			case 'abandon':
				closeMore();
				abandonFrame();
				return;
			case 'changetable':
				closeMore();
				showTablePicker();
				return;
			case 'settable':
				draft.table = b.dataset.value;
				closeOverlay();
				renderTimePanel();
				return;
			case 'pick':
				showPicker(side);
				return;
			case 'pickplayer': {
				const list = draft[side + '_players'];
				const i = list.indexOf(b.dataset.value);
				if (i >= 0) list.splice(i, 1); else list.push(b.dataset.value);
				showPicker(side);
				return;
			}
			case 'closeoverlay':
				closeOverlay();
				return;

			case 'refreshnow':
				// The pill's Refresh has gone with the pill: the dots on the scores
				bothScoresDots(refreshFromRemote());
				return;
			case 'noteok':
				noteAnswered();
				return;

			// ── Scorecard ────────────────────────────────────────────
			case 'finishmatch': {
				closeOverlay();
				// The overlay has closed: the dots on the card's own Submit, else the scores
				const sent = submitFinishedCard(), submit = document.querySelector('[data-act="submitcard"]');
				if (submit && submit.offsetWidth) TDCDots.serve(submit, sent, { status: els.stageStatus });
				else bothScoresDots(sent);
				return;
			}
			case 'finishnotyet':
				// The card stays open and the Submit button is still there.
				closeOverlay();
				TDC.status(els.stageStatus, 'Left open. Submit it when you are ready.', '');
				return;
			case 'submitcard':
				cardAction('tdc_submit_card', { p_match_id: liveMatchId },
					'Submitted. The other player can check it now.', 'submitted');
				return;
			case 'agreecard':
				cardAction('tdc_answer_card', { p_match_id: liveMatchId, p_agree: true, p_note: null },
					'Agreed. The card is settled.', 'agreed');
				return;
			case 'disputecard':
				disputing = true;
				renderCard();
				renderResult();
				{ const box = document.getElementById('dispute-note'); if (box) box.focus(); }
				return;
			case 'disputecancel':
				disputing = false;
				renderCard();
				renderResult();
				return;
			case 'disputesend': {
				const box = document.getElementById('dispute-note');
				const note = box ? box.value.trim() : '';
				if (note.length < 3) {
					TDC.status(els.stageStatus, 'Say briefly what is wrong, so it can be put right.', '');
					return;
				}
				cardAction('tdc_answer_card', { p_match_id: liveMatchId, p_agree: false, p_note: note },
					'Sent. The card is open again.', 'disputed');
				return;
			}
			case 'reopencard':
				cardAction('tdc_reopen_card', { p_match_id: liveMatchId },
					'Taken back. Put it right, then submit it again.', 'reopened');
				return;
			case 'deletematch':
				confirmingDelete = true;
				renderCard();
				renderResult();
				return;
			case 'deletecancel':
				confirmingDelete = false;
				renderCard();
				renderResult();
				return;
			case 'deleteconfirm':
				(async () => {
					if (isOffline()) { blockedOffline('Deleting a match'); return; }
					const { error } = await supabaseClient.rpc('tdc_delete_match', { p_match_id: liveMatchId });
					if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return; }

					// Told after the deletion, from the note the database keeps:
					// the match itself no longer exists to be read. Waited for,
					// because leaving the page would cut the call off.
					await tellTheOther('deleted');
					if (TDCDemo.on) TDCDemo.deleted(); else location.href = '/matches/';
				})();
				return;

			// ── Frame history ────────────────────────────────────────
			// Any cell of a frame opens that frame's card (openFrameCard).
			// Number(), because a data attribute is a string and this ends up
			// as the integer frame number the database is asked for.
			case 'editside':
			case 'editbreak':
			case 'editcell':
				openFrameCard(Number(b.dataset.no));
				return;

			// ── Timing panel ─────────────────────────────────────────
			case 'toggleframe':
				if (timerRunning(frameTimer)) timerPause(frameTimer); else timerResume(frameTimer);
				renderTimePanel();
				return;
			case 'togglematchtimer':
				if (timerRunning(matchTimer)) timerPause(matchTimer); else timerResume(matchTimer);
				renderTimePanel();
				return;
			case 'turn':
				startTurn(side);
				renderTimePanel();
				return;
			case 'toggleshot':
				if (clock.running) clock.running = false;
				else if (clock.side && clock.remaining > 0) clock.running = true;
				renderTimePanel();
				return;
			case 'resetshot':
				clock.remaining = shotLength();
				clock.expired = false;
				clock.running = true;
				TDC.status(els.stageStatus, '', '');
				renderTimePanel();
				return;
			case 'ext':
				useExtension(side);
				renderTimePanel();
				return;

			default:
				TDC.error(AREA, 'unhandled action: ' + act);
		}
	}

	// Who breaks, answered: the stage's question (onClick, breakside) and the
	// new stage's lag card. at: where the save's dots go (the yellow pill if not said)
	function setBreakSide(value, at) {
		const rule = MATCH.rules.break_determination;

		// Lagging every frame, or following a schedule, answers for this
		// frame only. Every other rule reckons from who won the lag at
		// the start, so the answer belongs to the match — and storing it
		// in the draft alone is why this kept asking the same question
		// before every frame.
		//
		// The answer is recorded before the stage is drawn again: a
		// stage with no breaking side asks again (renderStage, askLag),
		// so drawing first left it asked with the question already
		// answered (as the overlay once did).
		if (rule === 'lag_each_frame' || rule === 'by_schedule') {
			draft.break_side = value;
			renderStage();
			return;
		}

		MATCH.first_break_side = value;
		recomputeBreaks();
		draft = newDraft();
		renderAll();
		// The dots on the yellow pill, round the break ring: the name
		// tapped has gone with the question
		if (liveMatchId) TDCDots.serve(at || els.yellow, persistSettings(), { line: true, status: els.stageStatus });
	}

	function undo() {
		if (!MATCH.frames.length && !(draft && draft.points)) return;
		if (!canEdit) {
			TDC.status(els.stageStatus, 'Only the players and venue staff can score this match.', '');
			return;
		}
		// A game's points in play: the last point goes (addPoint)
		if (draft && draft.points) { undoPoint(); return; }
		const no = MATCH.frames.length;

		// Offline, a frame that has already reached the server cannot be undone:
		// removing it renumbers everything after it, and this device cannot see
		// what else may have changed.
		if (liveMatchId && isOffline() && !lastFrameIsQueued(no)) {
			blockedOffline('Undoing a frame that has already been sent');
			return;
		}

		MATCH.frames.pop();
		recomputeBreaks();
		resetClockForNextFrame();
		draft = newDraft();
		renderAll();

		if (liveMatchId) persistRemoval(no);
		else TDC.status(els.stageStatus, 'Last frame removed.', '');
	}

	// ─────────────────────────────────────────────────────────────────

	function renderAll() {
		// A match on screen, the stage or the finished match: the bar out of the way
		// until asked for (UV, 28 Nov; nav.js watches the mark, match.css the room)
		document.body.setAttribute('data-nav-auto', '');
		renderStage();
		renderTimePanel();
		renderHistory();
		renderBanner();
	}

	// ─────────────────────────────────────────────────────────────────
	// Loading a real match
	//
	// /match/?id=<uuid> fills MATCH and PLAYERS. The shape built here is the
	// only shape this file knows, so nothing else in it has to ask where its
	// data came from.
	//
	// Reading is done. Writing is not: the result buttons and the history table
	// still only change this copy. showNotice() says so on screen rather than
	// letting someone score a match that quietly evaporates.
	// ─────────────────────────────────────────────────────────────────

	const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

	function showNotice(html, kind) {
		els.notice.className = 'match-notice' + (kind ? ' ' + kind : '');
		els.notice.innerHTML = html;
		els.notice.hidden = false;
	}

	// The notice under the stage is only for a match that could not be drawn
	// (no id, a wrong id, signed out, not found); once one is, what the page has
	// to say is on the message pill (paintStageNote).
	function hideNotice() {
		els.notice.hidden = true;
		els.notice.replaceChildren();
		noteStale = null;
		paintStageNote();
	}

	const fullName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ') || p.display_name;

	async function loadPlayers(ids) {
		const wanted = [...new Set(ids.filter(Boolean))];
		if (!wanted.length) return {};

		const { data, error } = await supabaseClient
			.from('tbl_players')
			.select('id, display_name, first_name, last_name, avatar_path')
			.in('id', wanted);

		if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return null; }

		const map = {};
		for (const p of data) {
			map[p.id] = {
				id: p.id,
				display_name: p.display_name,
				full_name: fullName(p),
				surname: (p.first_name || p.last_name) ? p.last_name : null,
				avatar_path: p.avatar_path
			};
		}

		// A player we asked for and did not get back is a real problem — a frame
		// would render as "TDC (Error)" with no explanation of why.
		const absent = wanted.filter((id) => !map[id]);
		if (absent.length) {
			TDC.error(AREA, 'these players could not be read: ' + absent.join(', '));
		}
		return map;
	}

	const msOrNull = (t) => (t ? Date.parse(t) : null);

	// ─── The tournament a match is part of (UV, 5 Nov) ───
	// Its fixture on a draw names the tournament and the round
	// (TDC.tournamentOfMatch). Read once per match
	// (a match does not change tournament) rather than on every re-read after
	// a write. A failed read says so and the match opens as social, and is
	// tried again on the next re-read.
	const SOCIAL = { kind: 'social', name: null, season: null, round: null };
	let contextOf = null;   // { id, context }
	let venuesOf = null;    // { id, venues }
	async function matchContext(id) {
		if (contextOf && contextOf.id === id) return contextOf.context;
		let t;
		try { t = await TDC.tournamentOfMatch(id); } catch (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return SOCIAL; }
		if (!t) return leagueContext(id);
		const context = { kind: 'tournament', name: t.name, season: null, round: t.round, tournamentId: t.tournamentId };
		contextOf = { id, context };
		return context;
	}

	// A singles league's night (19 Nov) is a singles match on a league
	// fixture: the league, its season and the round, read the same once-per-
	// match way. tbl_league_fixtures, tbl_league_seasons and tbl_leagues are
	// readable by anybody signed in. Not on a fixture either: social.
	async function leagueContext(id) {
		const { data: f, error } = await supabaseClient
			.from('tbl_league_fixtures')
			.select('league_season_id, round, tbl_league_seasons(name, tbl_leagues(name))')
			.eq('match_id', id)
			.maybeSingle();
		if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return SOCIAL; }
		if (!f) { contextOf = { id, context: SOCIAL }; return SOCIAL; }
		const s = f.tbl_league_seasons;
		const context = {
			kind: 'league',
			name: (s && s.tbl_leagues && s.tbl_leagues.name) || 'TDC (Error)',
			season: (s && s.name) || null,
			round: f.round ? 'Round ' + f.round : null,
			leagueSeasonId: f.league_season_id
		};
		contextOf = { id, context };
		return context;
	}

	// The banner under the nav (UV, 5 Nov): a tournament match says which
	// tournament and round it is, and a tap opens its page. The stage gives
	// up the banner's height so it still fits the screen (match.css). A
	// singles league's night (19 Nov) says its league and round, and a tap
	// opens the league's page.
	function renderBanner() {
		const c = MATCH && MATCH.context;
		if (!c || (c.kind !== 'tournament' && c.kind !== 'league')) { els.banner.hidden = true; return; }
		const league = c.kind === 'league';
		els.banner.href = league
			? '/competition/?c=' + encodeURIComponent(c.leagueSeasonId) + '&k=league'   // the league's own page (the old Fixtures tab forwards there)
			: '/competition/?c=' + encodeURIComponent(c.tournamentId);
		els.bannerName.textContent = c.name;
		// Several venues are counted: naming the first, for one match, could send
		// somebody to the wrong club (UV, 5 Nov).
		const where = MATCH.venues.length > 1 ? MATCH.venues.length + ' venues' : TDC.venueNames(MATCH.venues);
		// One venue with its picture (UV, 24 Nov; TDC.venueTags: the banner is a link)
		const roundParts = [c.round, MATCH.venues.length === 1 ? TDC.venueTags(MATCH.venues) : where].filter(Boolean);
		els.bannerRound.replaceChildren();
		roundParts.forEach((p, i) => { if (i) els.bannerRound.append(' · '); els.bannerRound.append(p); });
		els.banner.setAttribute('aria-label', [c.name, c.round, where, league ? 'open the league' : 'open the draw'].filter(Boolean).join(', '));
		els.banner.hidden = false;
	}

	async function loadMatch(id) {
		const { data: m, error } = await supabaseClient
			.from('tbl_matches')
			.select('id, scheduled_at, first_break_side, sanctioned, rules, status, card_version,'
				+ ' home_side_kind, home_player_id, away_side_kind, away_player_id, referee_player_id,'
				+ ' break_in_play, break_in_play_frame_no, break_in_play_card_version, competition_id, play, scotch, created_by,'
				+ ' points_in_play, points_in_play_frame_no, points_in_play_card_version, home_first_server, away_first_server')
			.eq('id', id)
			.maybeSingle();

		if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return null; }
		if (m) cardVersion = m.card_version;
		if (!m) {
			TDC.error(AREA, 'no match with id ' + id, null, els.stageStatus);
			showNotice('<strong>Match not found.</strong> Either the link is wrong, or you are not signed in — '
				+ 'matches are only readable once you have signed in.', 'error');
			return null;
		}

		// Two teams: the night's scorecard, which is this page for a team
		// match since 7 Dec (docs/design/new-ui.md §6; it was /leagues/card/).
		// Its markup is on the page (_includes/match/team-card.html) and its
		// script reads and draws it (league-card.js, TDCTeamCard); the stage
		// is for two players, or two pairs, and is put away.
		if (m.home_side_kind === 'team' && m.away_side_kind === 'team') {
			if (!window.TDCTeamCard) {
				TDC.error(AREA, 'the team scorecard did not load, so this team match cannot be shown.', m, els.stageStatus);
				showNotice('<strong>This is a team match.</strong> TDC (Error): its scorecard did not load. Reload the page.', 'error');
				return null;
			}
			els.matchPage.hidden = true;
			window.TDCTeamCard.start();
			return null;
		}
		if (m.home_side_kind !== 'player' || m.away_side_kind !== 'player') {
			TDC.error(AREA, 'a match between a team and a player cannot be shown', m, els.stageStatus);
			showNotice('<strong>This match cannot be shown.</strong> TDC (Error): one side is a team and the other a player.', 'error');
			return null;
		}

		const { data: rows, error: framesError } = await supabaseClient
			.from('tbl_frames')
			.select('id, frame_no, break_side, break_side_manual, break_player_id, break_outcome,'
				+ ' winner_side, result_event, status, referee_player_id,'
				+ ' rack_started_at, started_at, ended_at, paused_seconds, points, home_points, away_points,'
				+ ' tbl_frame_participants (side, player_id, play_order)')
			.eq('match_id', id)
			.order('frame_no');

		if (framesError) { TDC.showSupabaseError(AREA, framesError, els.stageStatus); return null; }

		// Doubles (20261119124608): every seat of each side, in order. Empty for
		// singles, whose one player a side is home_player_id / away_player_id.
		const { data: seatRows, error: seatsError } = await supabaseClient
			.from('tbl_match_side_players')
			.select('side, seat, player_id')
			.eq('match_id', id)
			.order('seat');
		if (seatsError) { TDC.showSupabaseError(AREA, seatsError, els.stageStatus); return null; }
		const seatsOf = (side, one) => {
			const list = (seatRows || []).filter((s) => s.side === side).map((s) => s.player_id);
			return list.length ? list : [one];
		};
		const homeIds = seatsOf('home', m.home_player_id);
		const awayIds = seatsOf('away', m.away_player_id);

		const frames = rows.map((f) => {
			// play_order is null in singles, so sort on it only when it is set.
			const side = (want) => (f.tbl_frame_participants || [])
				.filter((p) => p.side === want)
				.sort((a, b) => (a.play_order || 0) - (b.play_order || 0))
				.map((p) => p.player_id);

			return {
				no: f.frame_no,
				table: 'Table not set',
				home_players: side('home'),
				away_players: side('away'),
				break_side: f.break_side,
				break_side_manual: f.break_side_manual,
				break_outcome: f.break_outcome,
				result_event: f.result_event,
				winner_side: f.winner_side,
				status: f.status,
				rack_started_at: msOrNull(f.rack_started_at),
				started_at: msOrNull(f.started_at),
				ended_at: msOrNull(f.ended_at),
				paused_seconds: f.paused_seconds,
				points: f.points,   // a padel game's, in order (20261218083812)
				home_points: f.home_points, away_points: f.away_points   // a snooker frame's totals (20261218195807)
			};
		});

		const players = await loadPlayers([
			m.home_player_id, m.away_player_id, m.referee_player_id, ...homeIds, ...awayIds,
			...rows.flatMap((f) => (f.tbl_frame_participants || []).map((p) => p.player_id)),
			...rows.map((f) => f.referee_player_id)
		]);
		if (!players) return null;

		// Where it is played, read once a match. Never m.venue_id alone: that says
		// whose staff may edit the card, not where the tables are.
		if (!venuesOf || venuesOf.id !== id) {
			const { data: places, error: placesError } = await supabaseClient
				.rpc('tdc_match_venue_list', { p_match_id: id });
			if (placesError) TDC.error(AREA, 'could not read the venue for this match.', placesError);
			else venuesOf = { id, venues: places || [] };
		}
		const venues = venuesOf && venuesOf.id === id ? venuesOf.venues : [];

		const nameOf = (pid) => (players[pid] ? players[pid].display_name : 'TDC (Error)');

		// A director's score, if there is one (28 Nov), through the one rule
		// (tdc_match_score: the director's score, otherwise the frames).
		const { data: scored, error: scoreError } = await supabaseClient
			.rpc('tdc_match_score', { p_match_id: id });
		if (scoreError) { TDC.showSupabaseError(AREA, scoreError, els.stageStatus); return null; }
		const score = (scored || [])[0];

		return {
			players,
			match: {
				id: m.id,
				// The tournament it is part of, if any (UV, 5 Nov: the banner
				// under the nav), or the league for a singles league's night
				// (19 Nov); otherwise social. A team league night is a team
				// match, which this page does not open.
				context: await matchContext(m.id),
				// Part of a tournament or a league (competition_id: the new
				// model's matches, a tournament match off the draw too; context:
				// an old fixture's), so never deleted from here (offerDelete)
				inCompetition: !!m.competition_id,
				sanctioned: m.sanctioned,
				venues,
				// The tables table does not exist yet. Named plainly rather than
				// invented, so nobody reads it as a real table number.
				tables: ['Table not set'],
				scheduled_at: m.scheduled_at,
				// The match's own referee (20261024162559), a player id; the
				// name is in players like everybody else's.
				referee: m.referee_player_id,
				// Its type (UV, 13 Dec), and who made it: they referee it if taken out
				type: homeIds.length < 2 ? 'singles' : m.scotch ? 'scotch_doubles' : 'doubles',
				createdBy: m.created_by,
				first_break_side: m.first_break_side,
				// Doubles (20261119124608): "Alice & Bob", both seats in order.
				home: { name: homeIds.map(nameOf).join(' & '), crest_url: null, players: homeIds },
				away: { name: awayIds.map(nameOf).join(' & '), crest_url: null, players: awayIds },
				rules: m.rules,
				entered: score && score.overridden ? { home: score.home_score, away: score.away_score } : null,
				complete: m.status === 'complete',
				// The break event tapped for the frame in play (20261030155332),
				// only while the card is as it was when it was tapped: any frame
				// saved, removed or corrected since moved card_version on.
				break_in_play: m.break_in_play && m.break_in_play_card_version === m.card_version
					? { frame_no: m.break_in_play_frame_no, outcome: m.break_in_play } : null,
				// Padel's game in play, its points kept the same way, and each
				// side's first server, a seat (20261218083812)
				points_in_play: m.points_in_play && m.points_in_play_card_version === m.card_version
					? { frame_no: m.points_in_play_frame_no, points: m.points_in_play } : null,
				first_servers: { home: m.home_first_server || 1, away: m.away_first_server || 1 },
				frames
			}
		};
	}

	// ─────────────────────────────────────────────────────────────────
	// The scorecard: finished, waiting, agreed or disputed
	//
	// The state is worked out by the database from an append-only log, so this
	// only ever displays it. One rule shapes the whole panel: you submit your
	// own card, and the other player answers it. Signing your own proves
	// nothing, which is the entire point of the step.
	// ─────────────────────────────────────────────────────────────────

	let cardState = null;
	let myPlayerId = null;
	let myUserId = null;
	let disputing = false;      // the reason box is open
	let confirmingDelete = false;

	// ─────────────────────────────────────────────────────────────────
	// The result
	//
	// A settled match is not a scorecard any more, so the scoring surface is
	// put away and what happened is shown instead. Same address: a link to a
	// match should still work after it is over.
	// ─────────────────────────────────────────────────────────────────

	// A submitted card is already out of the scorer's hands, so the stage goes
	// away then — not only once it has been agreed. The match is over, the
	// result is what matters, and the submitter can still withdraw it from here
	// until it is answered. A dispute puts the stage back, because that is
	// exactly what a dispute asks for.
	function settled() {
		if (!liveMatchId || !cardState) return false;
		return cardState.state === 'agreed' || cardState.state === 'awaiting'
			// A published tournament result is as settled as a card gets.
			|| cardState.state === 'approved';
	}

	function opponentName() {
		const other = MATCH[otherSide(mySide() || 'home')];
		return other ? other.name : 'the other player';
	}

	// ─── Less motion (prefs.js: data-motion on <html>, else the device's own) ───
	function lessMotion() {
		const m = document.documentElement.dataset.motion;
		if (m === 'reduce') return true;
		if (m === 'full') return false;
		return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
	}

	// ─────────────────────────────────────────────────────────────────
	// The score over time (UV, 28 Nov: "a new time-score graph ... appropriate
	// colours with key and animations")
	//
	// Both sides' frames won (up) against the time since the first rack
	// (across), a step at the end of every frame won. Home green and solid,
	// away cream and dashed, the colours the stars give two players. Green and
	// cream are close for someone colour-blind, so the away side also has the
	// dash, hollow markers and its name at the end of its line, never colour
	// alone. A golden break's marker is ringed yellow and a break & finish's
	// green, as in the frame history. Frames with no times (entered after the
	// fact) are spaced one a step, the axis then reading frames, not time.
	//
	// Drawn into any box (the live page's fold and the finished match's), again
	// on every render and when the box changes size. The lines draw in from the
	// left the first time the box is seen, and after that only the part added
	// since (a new frame on the live page); none of it under less motion. A
	// pointer over it shows that frame's score (the crosshair and its line).
	// ─────────────────────────────────────────────────────────────────

	function graphData() {
		const frames = MATCH.frames;
		const first = frames[0];
		const t0 = first ? (first.rack_started_at || first.started_at) : null;
		const timed = !!t0 && frames.every((f) => f.status !== 'complete' || f.ended_at);
		const over = matchOver();
		const score = { home: 0, away: 0 };
		const steps = [];
		frames.forEach((f, i) => {
			const x = timed ? Math.max(0, (f.ended_at - t0) / 60000) : i + 1;
			if (f.status === 'complete' && f.winner_side) score[f.winner_side]++;
			steps.push({ x, no: f.no, home: score.home, away: score.away, f });
		});
		const last = steps.length ? steps[steps.length - 1].x : 0;
		const end = timed && !over ? Math.max(last, (Date.now() - t0) / 60000) : last;
		const race = MATCH.rules.win_condition_type === 'race_to' ? MATCH.rules.win_condition_target : null;
		return { steps, timed, over, end, race, top: Math.max(race || 0, score.home, score.away, 1) };
	}

	// Clock-style minutes: 0:45, 1:30
	const hmm = (min) => Math.floor(min / 60) + ':' + String(Math.round(min % 60)).padStart(2, '0');

	function drawScoreGraph(box) {
		const W = Math.round(box.clientWidth);
		if (!W) return;   // folded or hidden: drawn when it opens (the ResizeObserver)
		const d = graphData();
		const svgNS = 'http://www.w3.org/2000/svg';
		const mk = (tag, attrs, parent) => {
			const n = document.createElementNS(svgNS, tag);
			for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
			if (parent) parent.append(n);
			return n;
		};
		if (!d.steps.length) {
			box.replaceChildren(div('muted sg-empty', 'No frames played yet.'));
			box.sgShownX = 0;
			return;
		}

		// The key: each side's line and marker, and its name (text in the text
		// colour; the mark beside it carries who it is)
		const key = div('sg-key');
		for (const side of ['home', 'away']) {
			const item = div('sg-key-item');
			const sw = mk('svg', { class: 'sg-swatch', viewBox: '0 0 28 12', 'aria-hidden': 'true' });
			mk('line', { x1: 1, y1: 6, x2: 27, y2: 6, class: 'sg-line sg-' + side }, sw);
			mk('circle', { cx: 14, cy: 6, r: 4, class: 'sg-dot sg-' + side }, sw);
			item.append(sw, div('sg-key-name', MATCH[side].name));
			key.append(item);
		}
		const special = d.steps.filter((s) => s.f.result_event === 'golden_break' || s.f.result_event === 'break_and_finish');
		if (special.length) {
			const item = div('sg-key-item sg-key-note');
			const sw = mk('svg', { class: 'sg-swatch', viewBox: '0 0 28 12', 'aria-hidden': 'true' });
			mk('circle', { cx: 8, cy: 6, r: 4.5, class: 'sg-ring sg-ring-bf' }, sw);
			mk('circle', { cx: 20, cy: 6, r: 4.5, class: 'sg-ring sg-ring-gb' }, sw);
			item.append(sw, div('sg-key-name', 'Break & finish, golden break'));
			key.append(item);
		}

		const H = Math.round(Math.min(320, Math.max(190, W * 0.5)));
		const nameW = Math.min(96, Math.max(56, W * 0.18));
		const m = { l: 26, r: nameW, t: 14, b: 30 };
		const pw = Math.max(40, W - m.l - m.r), ph = H - m.t - m.b;
		const xMax = Math.max(d.end, d.timed ? 1 : d.steps.length);
		const yMax = d.top;
		const X = (x) => m.l + (x / xMax) * pw;
		const Y = (y) => m.t + ph - (y / yMax) * ph;

		const svg = mk('svg', { class: 'sg-svg', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img',
			'aria-label': 'Frames won over ' + (d.timed ? 'time' : 'the frames') + ': ' + MATCH.home.name + ' ' + d.steps[d.steps.length - 1].home + ', ' + MATCH.away.name + ' ' + d.steps[d.steps.length - 1].away });

		// Grid: a faint line at every frame won (every other past 12), the
		// numbers at the left; the race's target dashed and named
		const yStep = yMax > 12 ? 2 : 1;
		const grid = mk('g', { class: 'sg-grid' }, svg);
		for (let y = 0; y <= yMax; y += yStep) {
			mk('line', { x1: m.l, x2: m.l + pw, y1: Y(y), y2: Y(y), class: y === 0 ? 'sg-base' : '' }, grid);
			mk('text', { x: m.l - 8, y: Y(y), class: 'sg-tick sg-tick-y' }, grid).textContent = y;
		}
		if (d.race) {
			mk('line', { x1: m.l, x2: m.l + pw, y1: Y(d.race), y2: Y(d.race), class: 'sg-target' }, grid);
			mk('text', { x: m.l + 4, y: Y(d.race) - 5, class: 'sg-tick sg-target-word' }, grid).textContent = 'Race to ' + d.race;
		}
		// Across: clock time from the first rack, every 5, 10, 15, 30 or 60
		// minutes so no more than six ticks show; or the frame numbers
		if (d.timed) {
			const step = [5, 10, 15, 30, 60, 120].find((s) => xMax / s <= 6) || 240;
			for (let x = 0; x <= xMax + 0.001; x += step) {
				mk('text', { x: X(x), y: m.t + ph + 18, class: 'sg-tick sg-tick-x' }, grid).textContent = hmm(x);
			}
		} else {
			const every = Math.ceil(d.steps.length / 8);
			d.steps.forEach((s, i) => {
				if (i % every === 0 || i === d.steps.length - 1) mk('text', { x: X(s.x), y: m.t + ph + 18, class: 'sg-tick sg-tick-x' }, grid).textContent = s.no;
			});
		}
		mk('text', { x: m.l + pw, y: H - 1, class: 'sg-tick sg-axis-word' }, grid).textContent = d.timed ? 'Time since the first rack' : 'Frame';

		// The lines and markers, revealed together through one clip
		const clipId = 'sg-clip-' + (box.id || 'g');
		const defs = mk('defs', {}, svg);
		const clip = mk('clipPath', { id: clipId }, defs);
		const reveal = mk('rect', { x: 0, y: 0, width: W, height: H }, clip);
		const plot = mk('g', { 'clip-path': `url(#${clipId})` }, svg);
		for (const side of ['away', 'home']) {   // home last, on top
			let p = `M${X(0)} ${Y(0)}`, prev = 0;
			for (const s of d.steps) {
				p += ` H${X(s.x).toFixed(1)}`;
				if (s[side] !== prev) { p += ` V${Y(s[side]).toFixed(1)}`; prev = s[side]; }
			}
			mk('path', { d: p, class: 'sg-line sg-' + side }, plot);
			// Still being played: the line carries on to now, fainter
			if (!d.over && d.end > d.steps[d.steps.length - 1].x) {
				const lx = X(d.steps[d.steps.length - 1].x);
				mk('path', { d: `M${lx.toFixed(1)} ${Y(prev).toFixed(1)} H${X(d.end).toFixed(1)}`, class: 'sg-line sg-now sg-' + side }, plot);
			}
		}
		for (const s of d.steps) {
			const w = s.f.status === 'complete' ? s.f.winner_side : null;
			if (!w) continue;
			const cx = X(s.x), cy = Y(s[w]);
			if (s.f.result_event === 'golden_break' || s.f.result_event === 'break_and_finish') {
				mk('circle', { cx, cy, r: 7.5, class: 'sg-ring ' + (s.f.result_event === 'golden_break' ? 'sg-ring-gb' : 'sg-ring-bf') }, plot);
			}
			mk('circle', { cx, cy, r: 4.5, class: 'sg-dot sg-' + w }, plot);
		}
		// Each line's name at its end (the direct label)
		const lastStep = d.steps[d.steps.length - 1];
		const ends = ['home', 'away'].map((side) => ({ side, y: Y(lastStep[side]) }));
		if (Math.abs(ends[0].y - ends[1].y) < 16) {
			const mid = (ends[0].y + ends[1].y) / 2;
			const up = lastStep.home >= lastStep.away ? 0 : 1;
			ends[up].y = mid - 8; ends[1 - up].y = mid + 8;
		}
		for (const e of ends) {
			mk('text', { x: X(xMax) + 8, y: e.y, class: 'sg-end' }, svg).textContent = MATCH[e.side].name;
		}

		// The crosshair: the nearest frame's end, its score and what happened
		const cross = mk('line', { y1: m.t, y2: m.t + ph, class: 'sg-cross', visibility: 'hidden' }, svg);
		const tip = div('sg-tip');
		tip.hidden = true;
		const hit = mk('rect', { x: m.l, y: 0, width: pw, height: H, class: 'sg-hit' }, svg);
		const show = (clientX) => {
			const r = svg.getBoundingClientRect();
			const x = clientX - r.left;
			let best = d.steps[0];
			for (const s of d.steps) if (Math.abs(X(s.x) - x) < Math.abs(X(best.x) - x)) best = s;
			const bx = X(best.x);
			cross.setAttribute('x1', bx); cross.setAttribute('x2', bx);
			cross.setAttribute('visibility', 'visible');
			const f = best.f;
			const what = f.status === 'abandoned' ? 'Abandoned'
				: (f.winner_side ? MATCH[f.winner_side].name + (f.result_event && f.result_event !== 'win' ? ', ' + RESULT_EVENT[f.result_event].toLowerCase() : '') : '');
			tip.replaceChildren(
				div('sg-tip-head', 'Frame ' + f.no + (d.timed ? ' · ' + hmm(best.x) : '')),
				div('sg-tip-score', MATCH.home.name + ' ' + best.home + ' – ' + best.away + ' ' + MATCH.away.name),
				div('sg-tip-what', what));
			tip.hidden = false;
			const tw = tip.offsetWidth;
			tip.style.left = Math.max(0, Math.min(W - tw, bx - tw / 2)) + 'px';
		};
		const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
		hit.addEventListener('pointermove', (e) => show(e.clientX));
		hit.addEventListener('pointerdown', (e) => show(e.clientX));
		hit.addEventListener('pointerleave', hide);

		const plotBox = div('sg-plot');
		plotBox.append(svg, tip);
		box.replaceChildren(key, plotBox);

		// Drawing in: from where it was last shown to the end, once seen
		const to = X(xMax) + 2;
		const from = Math.min(box.sgShownX ?? m.l, to);
		if (lessMotion() || from >= to - 1) { box.sgShownX = to; return; }
		reveal.setAttribute('width', from);
		const grow = () => {
			const anim = mk('animate', { attributeName: 'width', from, to: W, dur: (0.4 + 1.2 * (to - from) / pw).toFixed(2) + 's', fill: 'freeze', begin: 'indefinite', calcMode: 'spline', keySplines: '0.2 0.7 0.3 1', keyTimes: '0;1' }, reveal);
			anim.beginElement();
			box.sgShownX = to;
		};
		if (box.sgSeen) { grow(); return; }
		const io = new IntersectionObserver((es) => {
			if (!es.some((e) => e.isIntersecting)) return;
			io.disconnect();
			box.sgSeen = true;
			grow();
		});
		io.observe(box);
	}

	// ─────────────────────────────────────────────────────────────────
	// The final score table (UV, 28 Nov: "a clean, readable table for the
	// final scores with all information")
	//
	// Every frame: who broke and how the break went, with the rack time; who
	// won it and how, with the frame time; the score after it. Words, not the
	// frame history's dots: In, Dry and the rest in yellow, Win, B&F, GB, rB&F
	// and w/o in green. Totals at the end. Read-only: corrections belong to the
	// stage, before the card is sent.
	// Upright a row per frame, home on the left (the frame history's layout);
	// sideways frames across, their widths even or by time, filling the table
	// as the frame history's do (sizeTable).
	// ─────────────────────────────────────────────────────────────────

	const winWord = (f) => (f.result_event && f.result_event !== 'win' ? RESULT_SHORT[f.result_event] || RESULT_EVENT[f.result_event] : 'Win');
	function finalBreak(f, side) {
		const c = cell('td', undefined, 'fb');
		if (f.break_side !== side) return c;
		c.append(f.break_outcome ? div('hb-event', BREAK_OUTCOME[f.break_outcome]) : div('hb-dot'));
		if (rackSecs(f) !== null) c.append(timeLine('t-rack', rackSecs(f)));
		return c;
	}
	function finalWin(f, side) {
		const c = cell('td', undefined, 'fw');
		if (f.status === 'abandoned') { c.append(div('hw-none', '–')); return c; }
		if (f.status !== 'complete' || f.winner_side !== side) return c;
		const w = div('fw-word', winWord(f));
		if (f.result_event && f.result_event !== 'win') w.title = RESULT_EVENT[f.result_event];
		c.append(w);
		if (frameSecs(f) !== null) c.append(timeLine('t-frame', frameSecs(f)));
		return c;
	}
	function runningScores() {
		const s = { home: 0, away: 0 };
		return MATCH.frames.map((f) => {
			if (f.status === 'complete' && f.winner_side) s[f.winner_side]++;
			return s.home + '–' + s.away;
		});
	}
	function finalTotals(side) {
		const mine = MATCH.frames.filter((f) => f.break_side === side);
		const racks = timesOf(mine, rackSecs);
		const played = timesOf(completed().filter((f) => f.winner_side === side), frameSecs);
		return { breaks: mine.length, rack: racks.length ? sum(racks) : null, won: framesWon(side), play: played.length ? sum(played) : null };
	}

	function renderFinalTall() {
		const t = els.finalTall;
		t.replaceChildren();
		const breaks = MATCH.rules.track_breaks;
		const span = breaks ? 2 : 1;
		const thead = document.createElement('thead');
		const names = tr();
		names.append(spanning('th', MATCH.home.name, 'hn', span), cell('th', '', 'col-no'), spanning('th', MATCH.away.name, 'hn', span));
		const heads = tr('sub-head');
		if (breaks) heads.append(cell('th', 'Break'));
		heads.append(cell('th', 'Won'), cell('th', 'Frame', 'col-no'), cell('th', 'Won'));
		if (breaks) heads.append(cell('th', 'Break'));
		thead.append(names, heads);
		const body = document.createElement('tbody');
		const run = runningScores();
		MATCH.frames.forEach((f, i) => {
			const row = tr(f.status === 'abandoned' ? 'is-abandoned' : '');
			if (breaks) row.append(finalBreak(f, 'home'));
			const mid = cell('td', undefined, 'col-no');
			mid.append(div('fn-no', f.no), div('fn-score', run[i]));
			row.append(finalWin(f, 'home'), mid, finalWin(f, 'away'));
			if (breaks) row.append(finalBreak(f, 'away'));
			body.append(row);
		});
		const tfoot = document.createElement('tfoot');
		const row = tr('totals');
		const tot = { home: finalTotals('home'), away: finalTotals('away') };
		const totBreak = (s) => {
			const c = cell('td', undefined, 'fb');
			c.append(div('tot-breaks', tot[s].breaks));
			if (tot[s].rack !== null) c.append(timeLine('t-rack', tot[s].rack));
			return c;
		};
		const totWon = (s) => {
			const c = cell('td', undefined, 'fw');
			c.append(div('tot-won', tot[s].won));
			if (tot[s].play !== null) c.append(timeLine('t-frame', tot[s].play));
			return c;
		};
		if (breaks) row.append(totBreak('home'));
		row.append(totWon('home'), cell('td', 'Total', 'col-no fn-total'), totWon('away'));
		if (breaks) row.append(totBreak('away'));
		tfoot.append(row);
		t.append(thead, body, tfoot);
	}

	function renderFinalWide() {
		const t = els.finalWide;
		t.replaceChildren();
		const frames = MATCH.frames;
		const breaks = MATCH.rules.track_breaks;
		const lens = frames.map((f) => (rackSecs(f) || 0) + (frameSecs(f) || 0));
		const known = lens.filter(Boolean);
		const byTime = widthsByTime() && known.length > 0;
		const mean = known.length ? avgOf(known) : 1;
		const cols = document.createElement('colgroup');
		const col = (cls, share) => {
			const c = document.createElement('col');
			c.className = cls;
			if (share) c.dataset.share = share;
			return c;
		};
		cols.append(col('c-name'), col('c-label'));
		for (const len of lens) cols.append(col('c-frame', byTime ? (len || mean) : 1));
		cols.append(col('c-total'));
		t.append(cols);

		const head = tr('row-head');
		head.append(spanning('th', 'Frame', 'row-name', 2));
		for (const f of frames) head.append(cell('th', f.no));
		head.append(cell('th', 'Total', 'col-total'));
		const tot = { home: finalTotals('home'), away: finalTotals('away') };
		const sideRows = (side, order) => {
			const rows = [];
			for (const kind of order) {
				if (kind === 'break' && !breaks) continue;
				const row = tr('row-' + kind);
				row.append(cell('th', kind === 'break' ? 'Break' : 'Won', 'row-label'));
				for (const f of frames) row.append(kind === 'break' ? finalBreak(f, side) : finalWin(f, side));
				const c = cell('td', undefined, 'col-total');
				if (kind === 'break') {
					c.append(div('tot-breaks', tot[side].breaks));
					if (tot[side].rack !== null) c.append(timeLine('t-rack', tot[side].rack));
				} else {
					c.append(div('tot-won', tot[side].won));
					if (tot[side].play !== null) c.append(timeLine('t-frame', tot[side].play));
				}
				row.append(c);
				rows.push(row);
			}
			rows[0].prepend(spanning('th', MATCH[side].name, 'row-name', 0, rows.length));
			return rows;
		};
		const run = runningScores();
		const scoreRow = tr('row-score');
		scoreRow.append(spanning('th', 'Score', 'row-name', 2));
		run.forEach((s) => scoreRow.append(cell('td', s, 'fn-score')));
		scoreRow.append(cell('td', run.length ? run[run.length - 1] : '', 'col-total fn-score'));
		t.append(head, ...sideRows('home', ['break', 'win']), scoreRow, ...sideRows('away', ['win', 'break']));
		t.classList.toggle('by-time', byTime);
	}

	// Final score as squares (docs/design/new-ui.md §6, 7 Dec): a row a
	// side, a square a frame in the order played: green the frames that side
	// won, grey the ones it lost, an outline a frame nobody won (abandoned).
	// The side's name and its score are the words under its row.
	function renderFinalSquares() {
		const done = MATCH.frames.filter((f) => f.status === 'complete' || f.winner_side);
		const rows = ['home', 'away'].map((side) => {
			const row = div('rv-sq-side');
			row.dataset.side = side;
			const won = done.filter((f) => f.winner_side === side).length;
			row.append(TDCSquares.meter({
				squares: done.map((f) => (f.winner_side === side ? 'in' : f.winner_side ? 'off' : 'free')),
				words: MATCH[side].name + ' · ' + scoreOf(side),
				said: `${MATCH[side].name}: ${won} of ${done.length} frame${done.length === 1 ? '' : 's'}`
			}));
			return row;
		});
		els.finalSquares.replaceChildren(...rows);
	}

	function renderFinal() {
		renderFinalSquares();
		renderFinalTall();
		renderFinalWide();
		sizeTable(els.finalWide, els.finalScroll);
		els.rvWidths.textContent = widthsByTime() ? 'Widths by time' : 'Widths even';
		els.rvWidths.hidden = !MATCH.frames.some((f) => rackSecs(f) !== null || frameSecs(f) !== null);
		const keys = [];
		if (MATCH.rules.track_breaks) keys.push('Yellow: who broke, how the break went and the rack time.');
		keys.push('Green: who won, how, and how long the frame took.');
		els.finalKey.textContent = keys.join(' ');
	}

	// ─────────────────────────────────────────────────────────────────
	// The players' stars and ratings (UV, 28 Nov: "Live player stars and
	// ratings"; option (a)): each player's all-time star and rating as their
	// profile counts them now, this match included, with the rating before
	// this match beside it. Counted in the browser from tdc_player_profile, as
	// the profile is (TDCStar, player-star.js), never stored. That function is
	// for signed-in people only, so signed out the ratings and the fold do
	// not show. Read once per match shown, not on every re-read.
	// ─────────────────────────────────────────────────────────────────

	const STAR_SET = typeof TDCStar !== 'undefined' ? TDCStar.defaults() : null;
	const STAR_SPOKES = typeof TDCStar !== 'undefined' ? TDCStar.LEAGUE_SPOKES : null;
	let starsFor = null;      // the match id the ratings below are for
	let starsBy = {};         // player id → { now, before, counts }
	let profileBy = {};       // player id → their profile (tdc_player_profile), as loadStars read it
	async function loadStars() {
		if (!STAR_SET || starsFor === liveMatchId) return;
		starsFor = liveMatchId;
		starsBy = {};
		profileBy = {};
		const { data: sess } = await supabaseClient.auth.getSession();
		if (!sess || !sess.session) { paintStars(); return; }
		const ids = [...new Set([...MATCH.home.players, ...MATCH.away.players])];
		const reads = await Promise.all(ids.map((id) => supabaseClient.rpc('tdc_player_profile', { p_player_id: id })));
		reads.forEach((r, i) => {
			if (r.error) { TDC.showSupabaseError(AREA, r.error, els.resultStatus); return; }
			if (!r.data) return;
			profileBy[ids[i]] = r.data;
			const all = TDCStar.allFrames(r.data);
			const counts = TDCStar.count(all, STAR_SET.walkovers);
			const before = TDCStar.count(all.filter((f) => f.match_id !== liveMatchId), STAR_SET.walkovers);
			starsBy[ids[i]] = {
				counts,
				now: TDCStar.rating(counts, STAR_SET, STAR_SPOKES),
				before: TDCStar.rating(before, STAR_SET, STAR_SPOKES),
				played: all.some((f) => f.match_id === liveMatchId)
			};
		});
		paintStars();
	}

	function ratingBadge(id) {
		const s = starsBy[id];
		if (!s) return null;
		const b = div('rv-rating', s.now.toFixed(2));
		b.title = 'Rating, out of 10, from the star';
		b.setAttribute('aria-label', 'Rating ' + s.now.toFixed(2) + ' out of 10');
		return b;
	}
	// How this match moved the rating: short under a name in the head ("▲ 0.01"),
	// in words in the Stars fold
	function ratingChange(id, short) {
		const s = starsBy[id];
		if (!s || !s.played) return null;
		const d = Math.round((s.now - s.before) * 100) / 100;
		const words = !d ? 'No change this match'
			: (d > 0 ? 'Up ' : 'Down ') + Math.abs(d).toFixed(2) + ' this match';
		const c = div('rv-change' + (d > 0 ? ' is-up' : d < 0 ? ' is-down' : ''),
			short ? (!d ? '±0.00' : (d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(2)) : words);
		c.title = words;
		if (short) c.setAttribute('aria-label', 'Rating ' + words.toLowerCase());
		return c;
	}

	// The new stage's stars, one under each player (UV, 9 Dec: "add in a player
	// rating star below each player with raw rating and adjusted rating. No need
	// to add labels"; "in the center of each star, show the player rating as
	// text"): the star bare, no labels, the filled shape their own rates and the
	// dotted line the adjusted ones, as on the result view; home green, away
	// cream; the rating (TDCStar.rating) in its middle. Nothing until read
	function paintNewStars(root) {
		(root || els.newScores).querySelectorAll('.mv-new-star').forEach((box) => {
			const s = starsBy[box.dataset.id];
			if (!s) { box.replaceChildren(); return; }
			// Both filled green (UV, 9 Dec: "We should be using green for the player stars")
			const { svg } = TDCStar.draw('Star for ' + player(box.dataset.id).display_name, [{ counts: s.counts, adjusted: true, cls: '' }], STAR_SET, STAR_SPOKES, { bare: true });
			// How this match moved the rating, under the star (UV, 9 Dec: "include
			// the updates by the player stars"), once it counts
			const change = ratingChange(box.dataset.id, true);
			box.replaceChildren(svg, div('mv-new-star-rating', s.now.toFixed(2)), ...(change ? [change] : []));
		});
	}

	// A player's card (UV, 9 Dec: "clicking on a player's name or pic should
	// open a pop-up with their rating, star and basic profile details. A button
	// should be present to take you to their full profile"): the person
	// screen's head (TDCPerson.head: the picture large, the rating on its rim,
	// the names; in-place-editing §2 "Person screen"), their star as the
	// tournament page's person screen draws it, the profile's Details facts
	// (Plays, Teams, Status, Member since, as the profile's Details card words
	// them), then Full profile. From the profile loadStars read; where it has
	// not come yet, read here, the dots on the star's place. Signed out (the
	// profile is for signed-in people): the head without a rating, and Full
	// profile, which asks them to sign in. A doubles side: each of its players
	function openPlayerCard(side) {
		const ids = MATCH[side].players;
		if (!ids.length) return;
		const body = div('mv-player-card');
		body.append(...ids.map(playerPart));
		TDCCard.open(MATCH[side].name, body, null);
	}
	function playerPart(id) {
		const p = player(id);
		const box = div('mv-player');
		const headOf = (rating) => TDCPerson.head({ display_name: p.display_name, full_name: TDCParts.under(p),
			avatar_path: p.avatar_path, rating, badge: rating != null });
		let head = headOf(starsBy[id] ? starsBy[id].now.toFixed(2) : null);
		const starBox = div('mg-player-star mv-player-star');
		const facts = div('mv-player-facts');
		const go = document.createElement('a');
		go.className = 'btn btn-secondary mv-player-go';
		go.href = '/players/?p=' + encodeURIComponent(id);
		go.textContent = 'Full profile';
		box.append(head, starBox, facts, go);
		const fill = (profile) => {
			const counts = TDCStar.count(TDCStar.allFrames(profile), STAR_SET.walkovers);
			const now = head;
			head = headOf(TDCStar.rating(counts, STAR_SET, STAR_SPOKES).toFixed(2));
			now.replaceWith(head);
			// Green, as the stage's stars (UV, 9 Dec)
			starBox.replaceChildren(TDCStar.draw('Star for ' + p.display_name, [{ counts, adjusted: true, cls: '' }], STAR_SET, STAR_SPOKES, { stats: true }).svg);
			facts.replaceChildren(TDCParts.facts(profileFacts(profile)));
		};
		if (profileBy[id]) fill(profileBy[id]);
		else {
			TDC.busy(starBox, (async () => {
				const { data: sess } = await supabaseClient.auth.getSession();
				if (!sess || !sess.session) { starBox.remove(); return; }
				const { data, error } = await supabaseClient.rpc('tdc_player_profile', { p_player_id: id });
				if (error) throw error;
				profileBy[id] = data;
				if (box.isConnected) fill(data);
			})().catch((e) => TDC.error(AREA, p.display_name + '\'s profile could not be read.', e, TDCCard.els.status)), TDCCard.els.status);
		}
		return box;
	}
	// The profile's Details facts but the full name, which the head shows
	// (player.js, aboutRows): what they play most, their teams, whether their
	// ID is verified, since when they have been a member
	function profileFacts(profile) {
		const n = {};
		for (const m of profile.matches || []) if (m.discipline) n[m.discipline] = (n[m.discipline] || 0) + 1;
		for (const tm of profile.teams || []) if (tm.discipline && !(profile.matches || []).length) n[tm.discipline] = (n[tm.discipline] || 0) + 1;
		const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
		// Each team once, however many seasons it has played
		const teams = [...new Set((profile.teams || []).filter((tm) => tm.team_id && !(tm.rules && tm.rules.team_size === 1))
			.map((tm) => tm.team_name + (tm.is_captain ? ' (C)' : '')))];
		const pl = profile.player;
		const status = document.createElement('span');
		status.className = pl.verified ? 'mv-player-verified' : 'muted';
		status.textContent = pl.verified ? 'ID verified' : 'Not verified';
		return [
			top ? ['Plays', document.createTextNode(TDCMatchDef.DISCIPLINE[top] || top)] : null,
			['Teams', document.createTextNode(teams.length ? teams.join(', ') : 'None')],
			['Status', status],
			['Member since', document.createTextNode(TDC.when.month(pl.since))]
		];
	}

	function paintStars() {
		paintNewStars();
		paintResultPlayers();
		const ids = [...MATCH.home.players, ...MATCH.away.players].filter((id) => starsBy[id]);
		els.rvStarsFold.hidden = !ids.length;
		els.rvStars.replaceChildren(...ids.map((id, i) => {
			const p = player(id);
			const s = starsBy[id];
			const box = div('rv-star');
			const head = div('rv-star-head');
			head.append(div('rv-star-name', p.display_name), div('rv-star-rating', s.now.toFixed(2)));
			const change = ratingChange(id);
			if (change) head.append(change);
			// Home's green, away's cream, as the graph and the stars elsewhere
			const home = MATCH.home.players.includes(id);
			const { svg } = TDCStar.draw('Star for ' + p.display_name, [{ counts: s.counts, adjusted: true, cls: home ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true });
			box.append(head, svg);
			return box;
		}));
	}

	// Both players in the finished match's head: picture (a tap opens the
	// profile), rating badge on it, names, and how the rating moved
	function paintResultPlayers() {
		for (const side of ['home', 'away']) {
			const node = side === 'home' ? els.rvHome : els.rvAway;
			const people = MATCH[side].players.map((id) => {
				const p = player(id);
				const one = div('rv-person');
				const wrap = div('rv-pic-wrap');
				const pic = whoPic(p);
				TDC.profilePic(pic, id);
				wrap.append(pic);
				const badge = ratingBadge(id);
				if (badge) wrap.append(badge);
				const name = document.createElement('a');
				name.className = 'rv-name';
				name.href = '/players/?p=' + encodeURIComponent(id);
				name.textContent = p.display_name;
				one.append(wrap, name);
				if (p.full_name && p.full_name !== p.display_name) {
					const full = div('rv-full');
					full.append(TDC.fullName(p.full_name, p.surname));
					one.append(full);
				}
				const change = ratingChange(id, true);
				if (change) one.append(change);
				return one;
			});
			node.replaceChildren(...people);
		}
	}

	// ─────────────────────────────────────────────────────────────────
	// The finished match on the table (UV, 28 Nov: "shown on a table like home
	// page hero where table is fixed and content moves and we should have the
	// same balls animation"). pool-table.js draws the table in #hero-stage, fixed in
	// the screen, and says where its cloth is ('tdc-hero-bed', stage.heroBed);
	// the content's box is laid on the cushions' noses, its corners rounded
	// clear of the corner pockets, as home.js lays the home page's. The table's
	// outline and pockets lie over the content and the balls over those
	// (match.css), and taps go through both to the content.
	// ─────────────────────────────────────────────────────────────────

	let rvBed = null;
	function placeResult() {
		if (!rvBed || els.resultView.hidden) return;
		const s = els.heroStage.getBoundingClientRect();
		const box = els.rvScroll;
		box.style.left = (s.left + rvBed.left) + 'px';
		box.style.top = (s.top + rvBed.top) + 'px';
		box.style.width = Math.max(0, rvBed.right - rvBed.left) + 'px';
		box.style.height = Math.max(0, rvBed.bottom - rvBed.top) + 'px';
		box.style.borderRadius = Math.round(rvBed.pocket * 0.6) + 'px';
	}
	els.heroStage.addEventListener('tdc-hero-bed', (e) => { rvBed = e.detail; placeResult(); });

	let finalOpened = false;
	// The Final line over the players once settled: "Final" (and counts for
	// ranking), who beat whom, the day and where (the finished view's, 28 Nov)
	function newFinalLine() {
		const home = scoreOf('home'), away = scoreOf('away');
		const winner = home === away ? null : (home > away ? 'home' : 'away');
		const box = div('mv-new-final');
		const line = winner ? MATCH[winner].name + ' beat ' + MATCH[otherSide(winner)].name : MATCH.home.name + ' and ' + MATCH.away.name + ' drew';
		const where = div('mv-new-final-where');
		const lastEnd = MATCH.frames.reduce((t, f) => (f.ended_at && f.ended_at > t ? f.ended_at : t), 0);
		const when = lastEnd || (MATCH.scheduled_at ? new Date(MATCH.scheduled_at) : null);
		if (when) where.append(TDC.when.day(new Date(when)));
		if (MATCH.venues.length) { if (when) where.append(' · '); where.append(TDC.venueTags(MATCH.venues)); }
		box.append(div('mv-new-final-label', MATCH.sanctioned ? 'Final · sanctioned' : 'Final'),
			div('mv-new-final-line', line + (MATCH.entered ? ' · score entered by the director' : '')), where);
		return box;
	}
	function renderResult() {
		const show = settled();
		// The post-match page is the new stage without its controls (UV, 9 Dec;
		// Claude's recommendations taken: the Final line and Details kept, the
		// frame-by-frame tables left to the history block, the scores shown but
		// not pressed). The old finished view (#result-view) is hidden, not
		// removed, as the old stage is; its scorecard card is moved into the table
		els.resultView.hidden = true;
		els.matchPage.hidden = false;
		const stage = els.newScores.closest('.mv-new');
		const turned = stage.classList.contains('is-final') !== show;
		stage.classList.toggle('is-final', show);
		if (show) TDCGuide.end();
		tourRow();
		// Settled or opened again (a dispute): the stage drawn again, with or
		// without its controls
		if (turned && MATCH && draft) { renderStage(); renderHistory(); }   // before the first draw, the first draw does it
		if (!show) { finalOpened = false; return; }
		// Timing and Stats open to start on the result ("expanded by default")
		if (!finalOpened) { finalOpened = true; els.timePanel.open = true; els.statsPanel.open = true; }

		const home = scoreOf('home');
		const away = scoreOf('away');
		const winner = home === away ? null : (home > away ? 'home' : 'away');

		// Home's score on the left, as the players sit; the winner's glows
		const big = div('score-pair');
		const n = (side, v) => div('score-big' + (winner === side ? ' is-winner' : winner ? ' is-loser' : ''), String(v));
		big.append(n('home', home), div('score-dash', '–'), n('away', away));
		els.resultScore.replaceChildren(big);
		els.rvHome.classList.toggle('is-loser', winner === 'away');
		els.rvAway.classList.toggle('is-loser', winner === 'home');

		els.resultLabel.textContent = MATCH.sanctioned ? 'Final · sanctioned' : 'Final';
		els.resultLine.textContent = winner
			? MATCH[winner].name + ' beat ' + MATCH[otherSide(winner)].name
			: MATCH.home.name + ' and ' + MATCH.away.name + ' drew';
		if (MATCH.entered) els.resultLine.textContent += ' · score entered by the director';

		// Where and when, under the line
		const where = [];
		const lastEnd = MATCH.frames.reduce((t, f) => (f.ended_at && f.ended_at > t ? f.ended_at : t), 0);
		const when = lastEnd || (MATCH.scheduled_at ? new Date(MATCH.scheduled_at) : null);
		if (when) where.push(TDC.when.day(new Date(when)));
		els.rvWhere.replaceChildren(document.createTextNode(where.join(' · ')));
		if (MATCH.venues.length) {
			if (where.length) els.rvWhere.append(document.createTextNode(' · '));
			els.rvWhere.append(TDC.venueTags(MATCH.venues));
		}

		paintResultPlayers();
		renderFinal();
		drawScoreGraph(els.rvGraph);
		loadStars();

		// The match's facts are the Details card's (7 Dec), opened by its row
		els.rvDetails.replaceChildren(moreRow('Details', detailsWords(), openDetails));

		// The card can still be waiting on somebody, so this page has to be able
		// to answer it. The scorecard panel lives on the stage, and the stage is
		// not on screen any more.
		const waiting = cardState.state === 'awaiting';
		// Doubles (20261119124608): a card my partner sent is my side's too, so
		// it is the other side's to answer; only the sender may Withdraw it.
		const sentIt = cardState.submitted_by && cardState.submitted_by === myPlayerId;
		const mine = submittedByUs();
		// Only the players answer a card (tdc_answer_card): not a watcher, the
		// referee, staff or a director, who have a player record too (FA22)
		const playing = !!mySide();
		const myTurn = waiting && playing && !mine;
		// A published result is settled. There is nothing to agree to, so the
		// only thing a player can still do is say it is wrong, and only while
		// the window the coordinator set is open.
		const canObject = !!cardState.published && !!cardState.can_object && playing;
		// Withdraw is the sender's, if they play in it or made it without
		// playing (tdc_reopen_card, private.tdc_made_match): never a referee,
		// staff or a director who sent it
		const madeIt = !playing && MATCH.createdBy === myUserId && !MATCH.inCompetition
			&& !(MATCH.context && MATCH.context.kind !== 'social');
		const mayWithdraw = sentIt && (playing || madeIt);
		// A tournament's coordinator approves the result before it counts: the
		// players agreeing settles the card for them, not the result
		const toApprove = !!(MATCH.context && MATCH.context.kind === 'tournament')
			&& ['coordinator_approval', 'both'].includes(MATCH.rules.approval_mode);
		els.rvCard.classList.toggle('needs-answer', !!(myTurn || canObject));

		const lines = [];
		if (waiting) {
			lines.push(div('card-line', mine
				? 'Submitted. Waiting for ' + opponentName()
					+ (cardState.deadline ? ', until ' + TDC.when.near(cardState.deadline, { mid: true }) : '') + '.'
				: myTurn
					? 'Submitted. Does this look right to you?'
					: 'This card has been submitted.'));
			if (mine && cardState.deadline) {
				lines.push(div('card-note', 'If nobody answers by then it counts as agreed.'));
			}
		} else if (cardState.published) {
			lines.push(div('card-line', cardState.state === 'approved'
				? 'Published by whoever is running this competition.'
				: 'Published — this result counts.'));
			if (cardState.at) lines.push(div('card-note', TDC.when.near(cardState.at)));
			if (cardState.objection) {
				lines.push(div('card-line', 'Disputed, and with whoever is running this competition.'));
				if (cardState.objection.note) {
					lines.push(div('card-note', '\u201c' + cardState.objection.note + '\u201d'));
				}
			} else if (canObject) {
				lines.push(div('card-note',
					'If this is wrong, say so by ' + TDC.when.near(cardState.object_until, { mid: true })
					+ ' and it goes to whoever is running the competition.'));
			}
		} else {
			lines.push(div('card-line',
				cardState.no_approval ? 'Settled — this match was set to need no approval.'
					: cardState.by_silence ? 'Agreed — nobody disputed it in time.'
						: 'Agreed by both players.'));
			if (cardState.at) lines.push(div('card-note', TDC.when.near(cardState.at)));
			lines.push(div('card-note', toApprove
				? 'It is published once whoever runs the tournament approves it.'
				: 'This result is final.'));
		}

		if ((myTurn || canObject) && disputing) {
			const box = document.createElement('textarea');
			box.id = 'dispute-note';
			box.rows = 2;
			box.placeholder = 'What is wrong with it?';
			lines.push(box);
		}
		els.resultAgreed.replaceChildren(...lines);

		// A settled card is final for the players (UV, 23 Oct): there is no
		// Reopen. The submitter can only Withdraw a card nobody has answered.
		const actions = [];
		if (myTurn) {
			actions.push(...(disputing
				? [mbtn('Send', 'result', { act: 'disputesend' }), mbtn('Cancel', '', { act: 'disputecancel' })]
				: [mbtn('Looks right', 'result', { act: 'agreecard' }),
					mbtn('Something is wrong', '', { act: 'disputecard' })]));
		} else if (canObject) {
			// No "Looks right" here: it is already published, and offering it
			// would be offering a button the database refuses.
			actions.push(...(disputing
				? [mbtn('Send', 'result', { act: 'disputesend' }), mbtn('Cancel', '', { act: 'disputecancel' })]
				: [mbtn('Something is wrong', '', { act: 'disputecard' })]));
		} else if (canEdit && !MATCH.sanctioned && (!waiting || sentIt)) {
			// While a card is waiting, only the person who sent it can take it
			// back. The other player's way in is to say what is wrong.
			if (confirmingDelete && offerDelete()) {
				actions.push(mbtn('Yes, delete this match', '', { act: 'deleteconfirm' }),
					mbtn('Keep it', '', { act: 'deletecancel' }));
			} else {
				if (waiting && mayWithdraw) actions.push(mbtn('Withdraw', '', { act: 'reopencard' }));
				if (offerDelete()) actions.push(mbtn('Delete match', '', { act: 'deletematch' }));
			}
		}
		actions.push(matchShareButton());
		els.resultActions.replaceChildren(...actions);
	}

	async function loadCardState() {
		if (!liveMatchId) return;
		const { data, error } = await supabaseClient.rpc('tdc_card_state', { p_match_id: liveMatchId });
		if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return; }
		cardState = data;
		renderCard();
		renderResult();
	}

	function renderCard() {
		if (!liveMatchId || !cardState) { els.cardPanel.hidden = true; return; }
		els.cardPanel.hidden = false;
		// Settled: the finished match's card (who agreed it, the answers, Share;
		// renderResult fills it), in the table's Scorecard card
		if (settled()) { if (els.rvCard.parentElement !== els.cardBody) els.cardBody.replaceChildren(els.rvCard); return; }

		const state = cardState.state;
		const mine = submittedByUs();   // doubles: or by my partner (20261119124608)
		const other = MATCH[otherSide(mySide() || 'home')];
		const rows = [];

		if (noEditNote) rows.push(div('card-line', noEditNote));

		if (state === 'in_progress') {
			if (!MATCH.frames.length) {
				rows.push(div('card-line', 'Play a frame first — there is nothing to submit yet.'));
			} else if (canEdit) {
				rows.push(div('card-line', cardState.no_approval
					? 'When the match is over, submit the card. It settles straight away — this match needs no approval.'
					: 'When the match is over, submit the card and ' +
						(other ? other.name : 'the other player') + ' can check it.'));
				rows.push(rowOf(mbtn(cardState.no_approval ? 'Submit and finish' : 'Submit scorecard',
					'result', { act: 'submitcard' })));
			} else {
				rows.push(div('card-line', 'Not submitted yet.'));
			}
			if (cardState.sent_back) {
				rows.push(div('card-line', 'Sent back by whoever is running this competition.'));
				if (cardState.note) rows.push(div('card-note', '“' + cardState.note + '”'));
			}
		} else if (state === 'awaiting' && (mine || !mySide())) {
			// Without knowing who we are, the answer buttons are a guess, and
			// offering someone the chance to agree with themselves is worse
			// than saying less.
			rows.push(div('card-line', mine
				? 'Submitted. Waiting for ' + (other ? other.name : 'the other player')
					+ (cardState.deadline ? ', until ' + TDC.when.near(cardState.deadline, { mid: true }) : '') + '.'
				: 'This card has been submitted.'));
			if (mine && cardState.deadline) {
				rows.push(div('card-note', 'If nobody answers by then it counts as agreed.'));
			}
		} else if (state === 'awaiting') {
			rows.push(div('card-line', 'This card has been submitted. Does it look right to you?'));
			if (disputing) {
				const box = document.createElement('textarea');
				box.id = 'dispute-note';
				box.rows = 2;
				box.placeholder = 'What is wrong with it?';
				rows.push(box);
				rows.push(rowOf(
					mbtn('Send', 'result', { act: 'disputesend' }),
					mbtn('Cancel', '', { act: 'disputecancel' })
				));
			} else {
				rows.push(rowOf(
					mbtn('Looks right', 'result', { act: 'agreecard' }),
					mbtn('Something is wrong', '', { act: 'disputecard' })
				));
			}
		} else if (state === 'agreed' && cardState.published) {
			rows.push(div('card-line', 'Published — this result counts.'));
			if (cardState.at) rows.push(div('card-note', TDC.when.near(cardState.at)));
		} else if (state === 'agreed') {
			rows.push(div('card-line',
				cardState.no_approval ? 'Settled — this match was set to need no approval.'
					: cardState.by_silence ? 'Agreed — nobody disputed it in time.'
						: 'Agreed by both players.'));
			if (cardState.at) rows.push(div('card-note', TDC.when.near(cardState.at)));
		} else if (state === 'disputed') {
			rows.push(div('card-line', 'Disputed, so the card is open again.'));
			if (cardState.note) rows.push(div('card-note', '“' + cardState.note + '”'));
			if (canEdit) rows.push(div('card-note', 'Put it right, then submit it again.'));
		} else if (state === 'approved') {
			// A competition result the coordinator has published. Terminal:
			// nobody below them edits it, and the bracket has already moved.
			rows.push(div('card-line', 'Published by whoever is running this competition.'));
			if (cardState.at) rows.push(div('card-note', TDC.when.near(cardState.at)));
		}

		// Somebody has objected to a published result. It does not reopen the
		// card — it sits with the coordinator — so it is said here rather
		// than changing what the card looks like.
		if (cardState.objection) {
			rows.push(div('card-line', 'Disputed, and with whoever is running this competition.'));
			if (cardState.objection.note) {
				rows.push(div('card-note', '“' + cardState.objection.note + '”'));
			}
		}

		// Deleting is for a match started by mistake. It takes the frames with
		// it, so it asks twice.
		if (offerDelete()) {
			rows.push(confirmingDelete
				? rowOf(
					mbtn('Yes, delete this match', '', { act: 'deleteconfirm' }),
					mbtn('Keep it', '', { act: 'deletecancel' }))
				: rowOf(mbtn('Delete match', '', { act: 'deletematch' })));
			if (confirmingDelete) {
				rows.push(div('card-note', 'Every frame goes with it, for both players. This cannot be undone.'));
			}
		}

		els.cardBody.replaceChildren(...rows);
	}

	function rowOf(...buttons) {
		const row = div('card-row');
		row.append(...buttons);
		return row;
	}

	// Which side am I on? Only meaningful in a singles match for now.
	// The card was sent by this player or, in doubles, by their partner
	// (20261119124608): either way the other side answers it.
	function submittedByUs() {
		const by = cardState && cardState.submitted_by;
		if (!by || !myPlayerId) return false;
		if (by === myPlayerId) return true;
		const side = mySide();
		return !!side && MATCH[side].players.includes(by);
	}

	function mySide() {
		if (!myPlayerId) return null;
		if (MATCH.home.players.includes(myPlayerId)) return 'home';
		if (MATCH.away.players.includes(myPlayerId)) return 'away';
		return null;
	}

	// Telling the other player. The page says which match and what happened;
	// the function works out who to tell and what to say, so a page cannot be
	// talked into pushing arbitrary text at arbitrary people.
	//
	// A notification that does not arrive must never cost somebody their
	// scorecard, so this never throws and never blocks: the card is already
	// saved by the time it runs.
	async function tellTheOther(kind) {
		if (!liveMatchId || isOffline()) return;
		try {
			const { data, error } = await supabaseClient.functions.invoke('notify-card', {
				body: { match_id: liveMatchId, kind }
			});
			if (error) { console.error('[' + AREA + '] could not send the notification.', error); return; }
			if (data && data.sent === 0) {
				console.log('[' + AREA + '] nobody notified: ' + (data.note || 'no devices'));
			}
		} catch (err) {
			console.error('[' + AREA + '] could not send the notification.', err);
		}
	}

	async function cardAction(fn, args, okMessage, notifyKind) {
		if (isOffline()) { blockedOffline('Finishing a scorecard'); return; }

		// On a settled match the stage is put away, so a message there would be
		// written somewhere nobody can see.
		const where = settled() ? els.resultStatus : els.stageStatus;

		TDC.status(where, '', '');
		const { error } = await supabaseClient.rpc(fn, args);
		if (error) { TDC.showSupabaseError(AREA, error, where); return; }

		disputing = false;
		confirmingDelete = false;
		await reloadFromServer();
		await loadCardState();
		TDC.status(settled() ? els.resultStatus : els.stageStatus, okMessage, 'success');

		// After the card is saved and on screen, never before.
		if (notifyKind) tellTheOther(notifyKind);

		// Approving writes a notification to both players
		// (20261022110000), so its push goes out now. Unconditional here,
		// unlike the frame path: a card action is a deliberate press, not
		// something repeated once per frame.
		TDC.flushPushes();
	}

	// ─────────────────────────────────────────────────────────────────
	// Saving
	//
	// Every change to the card goes through one of three places — pushFrame(),
	// setCell() and undo() — so saving hooks in at those three and nowhere else.
	//
	// After each write the match is read back rather than patched locally. The
	// server owns the derived break side: correcting frame 2 can move who breaks
	// frames 3 onwards, and tdc_record_frame re-derives the lot. Reading back is
	// the only way the page is certain to agree with what was stored.
	//
	// A failed write also reloads, so the screen never keeps a change the
	// database refused.
	// ─────────────────────────────────────────────────────────────────

	let liveMatchId = null;          // set once a match has loaded
	let saving = 0;                  // writes in flight
	let cardVersion = null;          // what the server said when we last read it

	// Whether this person may score this match. The database decides — the page
	// asks tdc_may_edit_match rather than working the rule out again here, so
	// there is one copy of it. Read-only until it has answered: a watcher who
	// cannot score is a small annoyance, a scorer whose frames are all refused
	// is a ruined night.
	let canEdit = false;
	// Deleting is a narrower right than scoring: in a tournament or league
	// match only the people running it may (audit A1, 24 Oct).
	let canDelete = false;
	// Delete match only on a social match (UV, 9 Dec: "Delete match should not
	// be enabled for tournament or league matches"). The database still lets
	// a director delete one, since clearing a result and editing the draw do
	// it for them on the competition's page (tdc_delete_match's callers)
	const offerDelete = () => canDelete && !MATCH.sanctioned && !MATCH.inCompetition
		&& !(MATCH.context && MATCH.context.kind !== 'social');
	// Changing the rules and the time is narrower too: in a tournament or
	// league match only the people running it may (audit A2/A3, 24 Oct).
	// The lag winner is not part of this; it stays with canEdit.
	let canChange = false;
	// Why not, when the answer is no because of the tournament's rules rather
	// than because this person is a stranger to the match. Null otherwise.
	let noEditNote = null;
	const isoOrNull = (ms) => (ms ? new Date(ms).toISOString() : null);

	// ─────────────────────────────────────────────────────────────────
	// Offline
	//
	// A club with bad wifi is the normal case, not the exception, so losing a
	// frame to a dropped connection is not acceptable. What happens instead:
	//
	//   The stage keeps working. Recording frames is the one thing that must
	//   never stop, and it is also the safest thing to replay: a frame is
	//   appended at the end, and the browser derives who breaks it with the
	//   same rule the server uses, so a queued frame lands exactly as it
	//   looked on screen.
	//
	//   Settings and history corrections lock. Both re-derive or renumber the
	//   whole match, which is where replaying gets guesswork.
	//
	//   Undo still works for a frame that has not been sent yet — it just
	//   drops it from the queue. A frame already on the server cannot be
	//   undone until the connection is back, because that is a renumbering.
	//
	// The queue survives a closed browser. What it cannot survive is somebody
	// else scoring the same match while this device was away, which is what
	// card_version is checked for before anything is replayed.
	// ─────────────────────────────────────────────────────────────────

	const isOffline = () => !navigator.onLine && !TDCDemo.on;   // a demo, in this browser, needs no connection
	const queueKey = () => 'tdc.match.' + liveMatchId + (TDCDemo.on ? '.demo' : '') + '.queue';   // a demo's never reach the real card (demo.js)

	function readQueue() {
		if (!liveMatchId) return null;
		try {
			const raw = localStorage.getItem(queueKey());
			return raw ? JSON.parse(raw) : null;
		} catch (e) {
			TDC.error(AREA, 'could not read the saved-up changes on this device.', e);
			return null;
		}
	}

	function writeQueue(q) {
		try {
			if (!q || !q.ops.length) localStorage.removeItem(queueKey());
			else localStorage.setItem(queueKey(), JSON.stringify(q));
			return true;
		} catch (e) {
			// Storage can be full or switched off. Say so loudly: the whole
			// point of the queue is that the frame is not lost.
			TDC.error(AREA, 'this device would not store the change. Stay on this page until you are back online.',
				e, els.stageStatus);
			return false;
		}
	}

	function enqueue(op) {
		const q = readQueue() || { card_version: cardVersion, ops: [] };
		q.ops.push(op);
		if (!writeQueue(q)) return;
		renderOfflineNotice();
	}

	function queuedCount() {
		const q = readQueue();
		return q ? q.ops.length : 0;
	}

	// True when the last thing recorded is still sitting in the queue, which is
	// what makes undoing it safe while offline.
	function lastFrameIsQueued(no) {
		const q = readQueue();
		if (!q || !q.ops.length) return false;
		const last = q.ops[q.ops.length - 1];
		return last.kind === 'frame' && last.no === no;
	}

	function dropLastQueued() {
		const q = readQueue();
		if (!q || !q.ops.length) return;
		q.ops.pop();
		writeQueue(q);
		renderOfflineNotice();
	}

	function renderOfflineNotice() {
		if (!liveMatchId) return;
		const n = queuedCount();

		els.notice.hidden = true;
		els.notice.replaceChildren();
		// "Live match. Frames and settings are saved as you change them" is no
		// longer said: it is how every page works.
		if (!canEdit) {
			noteOffline = null;
			if (!noteWatch) noteWatch = 'due';
		} else if (isOffline()) {
			noteOffline = { text: n ? `Offline · ${n} waiting` : 'Offline',
				hint: 'Keep scoring: frames are kept on this phone and sent when you are back online. Settings and corrections wait until then.' };
		} else if (n) {
			noteOffline = { text: `${n} change${n === 1 ? '' : 's'} still to send`, hint: '' };
		} else {
			noteOffline = null;
		}
		paintStageNote();
	}

	// Anything the page must refuse while offline says why, in the one place
	// the scorer is already looking.
	function blockedOffline(what) {
		TDC.status(els.stageStatus, `${what} needs a connection. Keep scoring — this will come back.`, '');
		return true;
	}

	let flushing = false;

	async function flushQueue() {
		const q = readQueue();
		if (!liveMatchId || !q || !q.ops.length || isOffline()) return;

		// A browser can raise "online" more than once, and a reconnect while a
		// flush is still running would send the same frames twice.
		if (flushing) return;
		flushing = true;
		try {
			await sendQueue(q);
		} finally {
			flushing = false;
		}
	}

	async function sendQueue(q) {

		// Somebody else may have scored this match while this device was away.
		// Replaying on top of that would renumber their frames, so it stops.
		const { data: m, error } = await supabaseClient
			.from('tbl_matches').select('card_version').eq('id', liveMatchId).maybeSingle();

		if (error) { TDC.showSupabaseError(AREA, error, els.stageStatus); return; }
		if (!m) { TDC.error(AREA, 'the match has gone while this device was offline.', null, els.stageStatus); return; }

		if (q.card_version !== null && m.card_version !== q.card_version) {
			const n = q.ops.length;
			noteStale = { text: 'Someone else has scored', act: 'noteok',
				hint: (n === 1 ? 'The change saved on this phone has' : `The ${n} changes saved on this phone have`)
					+ ' not been sent: sending them now would renumber their frames. Check the card against what you wrote down.' };
			TDC.error(AREA, 'queue held back: card_version moved from ' + q.card_version + ' to ' + m.card_version);
			paintStageNote();
			return;
		}

		renderOfflineNotice();

		// while/shift rather than for-of: the queue is being emptied as it goes,
		// so that a failure halfway leaves exactly what is still unsent.
		while (q.ops.length) {
			const op = q.ops[0];
			const { error: opError } = op.kind === 'remove'
				? await supabaseClient.rpc('tdc_remove_frame', { p_match_id: liveMatchId, p_frame_no: op.no })
				: await supabaseClient.rpc('tdc_record_frame',
					{ p_match_id: liveMatchId, p_frame_no: op.no, p_frame: op.payload });

			if (opError) {
				// Stop at the first refusal rather than pressing on. What is
				// left in the queue is what has not been sent.
				writeQueue(q);
				TDC.showSupabaseError(AREA, opError, els.stageStatus);
				noteStale = { text: 'A change saved on this phone was refused', act: 'noteok',
					hint: 'Nothing after it has been sent. ' + els.stageStatus.textContent.trim() };
				paintStageNote();
				return;
			}
			q.ops.shift();
		}

		writeQueue(null);
		await reloadFromServer();
		renderOfflineNotice();
	}

	function framePayload(f) {
		const payload = {
			break_outcome: f.break_outcome ?? null,
			winner_side: f.winner_side ?? null,
			result_event: f.result_event ?? null,
			status: f.status,
			home_players: f.home_players || [],
			away_players: f.away_players || [],
			rack_started_at: isoOrNull(f.rack_started_at),
			started_at: isoOrNull(f.started_at),
			ended_at: isoOrNull(f.ended_at),
			paused_seconds: f.paused_seconds || 0
		};

		// Left out unless someone set it by hand, because omitting it is what
		// tells the function to work the breaker out from the rule.
		if (f.break_side_manual && f.break_side) payload.break_side = f.break_side;

		// A frame awarded by default was never broken, and the function refuses
		// a break outcome on one.
		if (f.result_event === 'default') payload.break_outcome = null;

		// A padel game's points, where it was scored point by point
		if (f.points) payload.points = f.points;
		// A snooker frame's totals, where they were typed: sent with every
		// write of the frame, as a write without them leaves none
		if (f.home_points != null && f.away_points != null) { payload.home_points = f.home_points; payload.away_points = f.away_points; }

		return payload;
	}

	// ─── Saves, one after another ───
	// A quick second tap is never refused (UV, 24 Oct). Saves go into the
	// site's write queue (TDC.queued) and run in the order they were made,
	// never two at once, and the match is read back once, after the last of a
	// burst, so a frame tapped while another is saving does not blink off the
	// screen. Before, two quick taps ran at once and the second carried a
	// card_version the first had already moved on, so it was refused as
	// "someone else has scored".
	//
	// Every save still checks the card. One queued behind another expects
	// the version the save before it left, read straight back (readVersion),
	// so a burst of this screen's own taps is never taken for somebody
	// else's, while a real second scorer is still caught. Once that happens
	// the rest of the burst is not sent, rather than written over their
	// frames, and the player is told how many taps that was.
	const NOT_SENT = { message: 'not sent: the card had moved on' };
	let burst = { errors: [], ok: '', stopped: false, notSent: 0, wasOver: false };

	// write() is called when this save's turn comes, so it reads cardVersion
	// then. Resolves to { data, error }; pair it with savingFinished().
	function inTurn(message, write) {
		if (saving === 0) burst = { errors: [], ok: '', stopped: false, notSent: 0, wasOver: lastKnownOver };
		saving += 1;
		return TDC.queued(async () => {
			if (burst.stopped) { burst.notSent += 1; return { data: null, error: NOT_SENT }; }
			// message is no longer shown (UV, 29 Oct: never a loading message, only
			// the dots); the line is just cleared of the last one.
			TDC.status(els.stageStatus, '', '');
			let res;
			try { res = (await write()) || {}; } catch (err) { res = { data: null, error: err }; }
			if (res.error && res.error.code === 'TDC01') burst.stopped = true;
			// Always, not only with another save waiting: a tap made after
			// this save but before the page has read the card back would
			// otherwise carry the old version and be refused as somebody
			// else's (UV's padel match, 18 Dec).
			else if (!res.error) await readVersion();
			return res;
		});
	}

	async function readVersion() {
		const { data, error } = await supabaseClient
			.from('tbl_matches').select('card_version').eq('id', liveMatchId).maybeSingle();
		if (error || !data) {
			// The next save then carries the old version and is refused as a
			// moved card: safe, if wrongly worded.
			TDC.error(AREA, 'could not read the card version between two saves.', error);
			return;
		}
		cardVersion = data.card_version;
	}

	// True for the last save of a burst, which is the one that read the match
	// back and said how it went.
	async function savingFinished(error, okMessage) {
		saving -= 1;
		if (error) { if (error !== NOT_SENT) burst.errors.push(error); }
		else if (okMessage) burst.ok = okMessage;
		if (saving > 0) return false;

		const b = burst;
		await reloadFromServer();

		// Somebody else scored while this screen was looking at an older card.
		// The write was refused, and the reload above has already put their
		// version on screen — so this says what happened rather than showing a
		// database message, and the score in front of the player is the real one.
		const moved = b.errors.find((e) => e.code === 'TDC01');
		if (moved) {
			const more = b.notSent
				? ` The ${b.notSent === 1 ? 'change' : b.notSent + ' changes'} you made after it ${b.notSent === 1 ? 'was' : 'were'} not sent either.`
				: '';
			// Said once, on the pill; any older message on the status line goes
			TDC.status(els.stageStatus, '', '');
			noteStale = { text: 'Someone else has scored', act: 'noteok',
				hint: 'Your last change was not saved: it was aimed at the card as it was before theirs.' + more
					+ ' The score is up to date. Check it, then carry on.' };
			paintStageNote();
			console.error('[' + AREA + '] write refused: ' + (moved.details || moved.message));
			return true;
		}

		if (b.errors.length) {
			TDC.showSupabaseError(AREA, b.errors[b.errors.length - 1], els.stageStatus);
			if (b.errors.length > 1) {
				els.stageStatus.textContent = `${b.errors.length} changes were not saved. The last: ` + els.stageStatus.textContent;
			}
			return true;
		}

		// The reload above has brought in whatever arrived while this was busy,
		// so a "someone else has scored" banner is now describing something the
		// player is already looking at.
		if (staleKnown) { staleKnown = false; hideNotice(); }

		// Saved: nothing is said (UV, 30 Oct: no line saying what a call did;
		// the score and the dots show it), and an earlier message goes
		if (b.ok) TDC.status(els.stageStatus, '', '');

		// An official editing somebody else's card writes them a notification
		// (20261022110000), so the push for it goes out now rather than
		// waiting for the next page load.
		//
		// Only when the viewer is not a player in this match, which is exactly
		// when that notification fires. A player scoring their own match
		// writes none, and asking the queue on every frame would add a round
		// trip to the hot path for nothing — on a bad signal at the bar, that
		// is the one place it would be felt.
		if (!mySide()) TDC.flushPushes();
		return true;
	}

	async function reloadFromServer() {
		const loaded = await loadMatch(liveMatchId);
		if (!loaded) return;
		// Tapped while this was reading: those frames are on screen and not
		// yet in what was read, and the next tap is numbered from the screen.
		// Their own save reads the card back when it is done.
		if (saving > 0) return;
		PLAYERS = loaded.players;
		MATCH = loaded.match;
		recomputeBreaks();
		syncClocks();
		draft = newDraft();
		lastKnownOver = matchOver();
		renderAll();
		renderResult();
	}

	// Scoring a frame bumps card_version, which can retire a submission, so the
	// panel is asked again rather than left showing something that has lapsed.
	async function refreshCardAfterWrite(wasOver) {
		if (!liveMatchId) return;
		await loadCardState();
		finishIfOver(wasOver);
		lastKnownOver = matchOver();
	}

	// ─────────────────────────────────────────────────────────────────
	// Finishing
	//
	// The target is reached, so the page offers to send the card in rather than
	// leaving it as a step to remember — a forgotten card is the one nobody ever
	// agrees. It asks first, because submitting is what locks the card, and a
	// mis-tap on the deciding frame should cost a tap rather than the night's
	// match. The frame is saved either way; only the submission waits.
	//
	// Only on the frame that *ends* it, which is what wasOver carries. Without
	// that, reopening a finished match to correct something would ask again on
	// the first correction — and answering would lock it after one fix.
	// ─────────────────────────────────────────────────────────────────

	let lastKnownOver = false;   // was the match over before the write in hand?
	let finishing = false;

	// A tournament match set to Open to dispute, then locked (UV, 2 Dec) does
	// not ask: the deciding frame submits it, which publishes and locks it and
	// moves the winner on (tdc_submit_card, 20261202114924). The director
	// corrects a wrong one from the draw; the players may still object.
	const lockedOnFinish = () => MATCH.rules.approval_mode === 'dispute_window'
		&& !!contextOf && contextOf.id === liveMatchId && contextOf.context.kind === 'tournament';

	function finishIfOver(wasOver) {
		if (finishing || wasOver) return;
		if (!liveMatchId || !canEdit || isOffline()) return;
		if (!matchOver() || !MATCH.frames.length) return;
		if (!cardState || cardState.state !== 'in_progress') return;

		if (lockedOnFinish()) submitFinishedCard();
		// Otherwise it asks (showFinishOverlay), but that question is drawn on
		// the old stage, hidden since the new one: nobody saw it, and while it
		// was up the other phone's changes were held back (FA1). Not asked
		// until it has its place on the new stage; Submit on the Scorecard
		// card is the way meanwhile.
	}

	async function submitFinishedCard() {
		if (finishing) return;
		finishing = true;
		try {
			const { data, error } = await supabaseClient.rpc('tdc_submit_card', { p_match_id: liveMatchId });

			// The other player's device got there first. Both saw the same last
			// frame, so this is a race, not a fault.
			const alreadyIn = error && /already been (submitted|agreed|published)/i.test(error.message || '');
			if (error && !alreadyIn) { TDC.showSupabaseError(AREA, error, els.stageStatus); return; }

			await loadCardState();
			const where = settled() ? els.resultStatus : els.stageStatus;
			// The card stands; only moving the draw on failed (the director's
			// draw page moves it when next opened).
			if (data && data.draw_error) {
				TDC.error(AREA, 'the result is in, but the draw could not move on: ' + data.draw_error, null, where);
			} else {
				TDC.status(where,
					cardState && cardState.no_approval
						? 'Match over. The card is settled.'
						: cardState && cardState.published
							? 'Match over. The result is in.'
							: 'Match over. The card has gone to ' + opponentName() + ' to check.',
					'success');
			}

			if (!error) tellTheOther('submitted');
		} finally {
			finishing = false;
		}
	}

	async function persistFrame(no, okMessage) {
		if (!liveMatchId) return;

		const f = frameByNo(no);
		if (!f) { TDC.error(AREA, 'nothing to save: no frame numbered ' + no, null, els.stageStatus); return; }

		if (isOffline()) {
			enqueue({ kind: 'frame', no, payload: framePayload(f) });
			TDC.status(els.stageStatus, `${okMessage} Kept on this phone until you are back online.`, 'success');
			return;
		}

		// What was tapped, taken now: the save may wait its turn behind others.
		const payload = framePayload(f);
		const { error } = await inTurn(`Saving frame ${no}…`, () => supabaseClient.rpc('tdc_record_frame', {
			p_match_id: liveMatchId,
			p_frame_no: no,
			p_frame: payload,
			p_card_version: cardVersion
		}));
		// Whether the match was over before the burst began (inTurn reads it
		// before anything is written or reloaded: the frame being saved is
		// already in MATCH, so asking afterwards would always say "it was over").
		const wasOver = burst.wasOver;
		if (await savingFinished(error, okMessage)) await refreshCardAfterWrite(wasOver);
		return { error };   // for the dots on the score (scoreDots)
	}

	// Settings and the lag winner go together, because both move the whole
	// match: the server re-derives every break side and puts back any frame the
	// new rules have made impossible, then says how many of each it touched.
	async function persistSettings() {
		if (!liveMatchId) return;

		// The settings as they are now: the save may wait its turn.
		const rules = JSON.parse(JSON.stringify(MATCH.rules));
		const firstBreak = MATCH.first_break_side;
		const { data, error } = await inTurn('Saving settings…', () => supabaseClient.rpc('tdc_update_match_settings', {
			p_match_id: liveMatchId,
			p_rules: rules,
			p_first_break_side: firstBreak
		}));

		let message = 'Settings saved.';
		if (!error && data) {
			const parts = [];
			if (data.breaks_changed) parts.push(`${data.breaks_changed} break${data.breaks_changed === 1 ? '' : 's'} re-worked`);
			if (data.results_downgraded) {
				parts.push(`${data.results_downgraded} frame${data.results_downgraded === 1 ? '' : 's'} no longer a break & finish`);
			}
			if (parts.length) message = 'Settings saved — ' + parts.join(', ') + '.';
		}
		await savingFinished(error, message);
	}

	async function persistRemoval(no) {
		if (!liveMatchId) return;

		// Only reachable offline for a frame still in the queue — undo() checks
		// first — so this drops it rather than queueing a removal of something
		// the server has never seen.
		if (isOffline()) {
			dropLastQueued();
			TDC.status(els.stageStatus, `Frame ${no} removed before it was sent.`, '');
			return;
		}

		const { error } = await inTurn(`Removing frame ${no}…`, () => supabaseClient.rpc('tdc_remove_frame', {
			p_match_id: liveMatchId,
			p_frame_no: no,
			p_card_version: cardVersion
		}));
		await savingFinished(error, `Frame ${no} removed.`);
	}

	// ─────────────────────────────────────────────────────────────────
	// Live updates
	//
	// A match is watched as well as scored — players follow the score from the
	// next table, and the other scorer needs to see a correction land. Without
	// this, a second screen is wrong until somebody thinks to reload.
	//
	// Only two subscriptions are needed, and neither is on tbl_frames:
	//   tbl_matches UPDATE   — every frame change bumps card_version, so this
	//                          one row carries insert, correction and removal
	//                          alike, as well as settings and status
	//   tbl_match_events INSERT — agreeing writes only an event, and nothing on
	//                          the match, so it would otherwise go unheard
	//
	// Avoiding DELETE events is deliberate. Postgres only sends a deleted row's
	// key unless the table keeps a full replica identity, so a filter on
	// match_id could not match one — and turning that on would put every
	// deleted frame's contents on a channel name anybody could guess.
	//
	// Realtime is for immediacy, not for correctness: events are missed while a
	// phone is locked or the socket is down. Re-reading whenever the page is
	// shown again, and whenever the connection returns, is what makes a missed
	// event harmless.
	// ─────────────────────────────────────────────────────────────────

	let liveChannel = null;
	let liveTimer = null;
	let staleKnown = false;      // a change arrived that we chose not to apply

	function startLiveUpdates() {
		if (!liveMatchId || liveChannel) return;

		liveChannel = supabaseClient
			.channel('match:' + liveMatchId)
			.on('postgres_changes',
				{ event: 'UPDATE', schema: 'public', table: 'tbl_matches', filter: 'id=eq.' + liveMatchId },
				(payload) => {
					// Our own write, already on screen. The reload after every
					// save has set cardVersion to this value. With the card
					// unchanged, it may be a break event tapped (onBreakInPlay).
					if (payload.new && payload.new.card_version === cardVersion) { onBreakInPlay(payload.new); onPointsInPlay(payload.new); return; }
					onRemoteChange();
				})
			.on('postgres_changes',
				{ event: 'INSERT', schema: 'public', table: 'tbl_match_events', filter: 'match_id=eq.' + liveMatchId },
				onRemoteChange)
			.subscribe((status) => {
				if (status === 'SUBSCRIBED') return;
				// Not fatal: the page still works, it just stops being live
				// until the next time it is shown. Said out loud rather than
				// left as a screen that quietly stops updating.
				if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
					console.error('[' + AREA + '] live updates are not running (' + status + ').');
				}
			});
	}

	function stopLiveUpdates() {
		if (!liveChannel) return;
		supabaseClient.removeChannel(liveChannel);
		liveChannel = null;
	}

	// The break event is saved on the match as it is tapped (UV, 30 Oct:
	// every phone that opens the match shows it; 20261030155332). In the
	// page's write queue, so it goes after a frame still saving and names the
	// frame that will then be in play; no reload, and no dots (UV: the ring
	// blanking on a break tap read as glitching), so it is asked for quietly
	// (quietAsk, the ring's onAsk at the end). Offline, nothing is sent: the
	// frame carries it once saved. The other phones hear the match change
	// (onBreakInPlay); this phone's own come back too and are let pass.
	let quietAsk = false;
	const ownBreaks = [];   // this phone's saved break events not yet heard back, oldest first
	function saveBreakInPlay() {
		if (!liveMatchId || isOffline()) return;
		const frameNo = nextFrameNo(), outcome = draft.break_outcome;
		const key = frameNo + '|' + outcome;
		// Noted before it is sent: the match's change can be heard before the
		// call's own answer
		ownBreaks.push(key);
		const unnote = () => { const i = ownBreaks.indexOf(key); if (i >= 0) ownBreaks.splice(i, 1); };
		TDC.queued(() => {
			quietAsk = true;
			try {
				return supabaseClient.rpc('tdc_set_break_in_play', { p_match_id: liveMatchId, p_frame_no: frameNo, p_break_outcome: outcome });
			} finally { quietAsk = false; }
		}).then(({ error }) => {
			if (error) { unnote(); TDC.showSupabaseError(AREA, error, els.stageStatus); }
		}, (err) => { unnote(); TDC.error(AREA, 'the break event could not be saved.', err, els.stageStatus); });
	}

	// Another phone's break event, selected here as if tapped, so the ring and
	// the special wins follow it (renderStage); nothing else changes. Held as
	// another's (draft.remoteBreak), so it never makes this phone busy and the
	// saved frame still comes in by itself. Only for the frame in play on
	// the card as this phone has it.
	function onBreakInPlay(row) {
		if (!MATCH || !draft) return;
		// Cleared (20261209112347): this phone's own clear heard back, or
		// another phone's, which clears one taken from another phone here too
		if (!row.break_in_play) {
			const own = ownBreaks.findIndex((k) => k.endsWith('|null'));
			if (own >= 0) { ownBreaks.splice(0, own + 1); return; }
			MATCH.break_in_play = null;
			if (draft.remoteBreak && draft.break_outcome) { draft.break_outcome = null; draft.remoteBreak = false; renderStage(); }
			return;
		}
		if (row.break_in_play_frame_no !== nextFrameNo() || row.break_in_play_card_version !== cardVersion) return;
		const key = row.break_in_play_frame_no + '|' + row.break_in_play;
		// This phone's own, heard back: what it shows already, or older than it
		const own = ownBreaks.indexOf(key);
		if (own >= 0) { ownBreaks.splice(0, own + 1); return; }
		MATCH.break_in_play = { frame_no: row.break_in_play_frame_no, outcome: row.break_in_play };
		if (draft.break_outcome === row.break_in_play) return;
		draft.break_outcome = row.break_in_play;
		draft.remoteBreak = true;
		renderStage();
	}

	// Mid-frame is the wrong moment to redraw: a reload starts a fresh draft,
	// which would throw away a break event somebody has already tapped. So the
	// screen is left alone and the change is offered instead.
	function busyScoring() {
		if (!draft) return false;
		// This phone's points in the game in play (addPoint): a reload after
		// another phone's change would take the game from under them
		if (draft.points && !draft.remotePoints) return true;
		// Another phone's break event is not this phone scoring (onBreakInPlay)
		// A question on the yellow pill (stageAsk) holds it back as the
		// overlay that asked it did, for somebody who can answer it: on a
		// watcher's phone it is asked of nobody, so the phone follows (FA21)
		const asking = !!stageAsk && canEdit;
		if (draft.remoteBreak) return !!(overlayMode || asking || frameCardNo !== null);
		return !!(draft.break_outcome || frameStartedAt !== null || overlayMode || asking || frameCardNo !== null);
	}

	function onRemoteChange() {
		if (liveTimer) clearTimeout(liveTimer);

		// A correction can move every frame, which arrives as a burst. One
		// reload at the end of it is enough.
		liveTimer = setTimeout(async () => {
			liveTimer = null;
			if (saving > 0) { staleKnown = true; return; }
			if (busyScoring()) {
				staleKnown = true;
				noteStale = { text: 'Someone else has scored', act: 'refreshnow', hint: 'Finish what you are doing, then refresh to see it.' };
				paintStageNote();
				return;
			}
			await refreshFromRemote();
		}, 250);
	}

	// What another phone changed (the score, the frame, the stats) fades out
	// and in (TDC.liveFade, UV 29 Oct). Only here: a tap of this phone's is
	// shown by the dots tracing its score (scoreDots), and this never runs
	// while one of its saves is out.
	async function refreshFromRemote() {
		if (isOffline()) { blockedOffline('Refreshing the match'); return; }
		staleKnown = false;
		hideNotice();
		const snap = TDC.liveSnapshot(document);
		await reloadFromServer();
		// At once, in the same task as the drawing, so the new score is never
		// painted before the old one fades out; the card state's wait came
		// between them, and the new score showed for its length (UV, 30 Oct).
		TDC.liveFade(document, snap);
		await loadCardState();
	}

	// Coming back to the page, or back onto the network, is the moment a missed
	// event would show up as a wrong score. Re-read rather than trust the socket.
	function refreshIfShown() {
		if (document.visibilityState !== 'visible') return;
		if (!liveMatchId || isOffline() || saving > 0 || busyScoring()) return;
		refreshFromRemote();
	}

	// ─────────────────────────────────────────────────────────────────

	function start() {
		document.addEventListener('click', onClick);
		// The slide reaching its end is the undo; the control puts itself back.
		els.undoSlide.addEventListener('change', () => {
			if (Number(els.undoSlide.value) <= Number(els.undoSlide.min)) undo();
		});
		// The score is the plain-win button, as the old card's <button> was
		for (const half of [els.p0, els.p1]) {
			half.querySelector('.mv-score').addEventListener('keydown', (e) => {
				if (e.key !== 'Enter' && e.key !== ' ') return;
				e.preventDefault();
				e.currentTarget.click();
			});
		}
		// One switch for the frame history and the final score table (UV, 28 Nov)
		const flipWidths = () => {
			setTimelinePref('widths', !widthsByTime());
			renderHistory();
			if (!els.resultView.hidden) renderFinal();
		};
		els.rvWidths.addEventListener('click', flipWidths);
		new ResizeObserver(() => sizeTable(els.finalWide, els.finalScroll)).observe(els.finalScroll);
		// A graph is drawn to its box's width: again when that changes (a fold
		// opening, the phone turning), never for its own height changing
		const graphWatch = new ResizeObserver((es) => {
			for (const e of es) {
				const w = Math.round(e.target.clientWidth);
				if (w === e.target.sgW) continue;
				e.target.sgW = w;
				if (e.target === els.liveGraph || !els.resultView.hidden) drawScoreGraph(e.target);
			}
		});
		graphWatch.observe(els.liveGraph);
		graphWatch.observe(els.rvGraph);
		window.addEventListener('resize', placeResult);

		recomputeBreaks();
		syncClocks();
		draft = newDraft();
		renderAll();
		setInterval(tick, 250);
	}

	TDCLoader.hold((async () => {
		// /match/?m=<match> (docs/design/competitions.md §11.1); ?id= is still
		// read, so every link, QR code and notification already sent opens
		const query = new URLSearchParams(location.search);
		const id = query.get('m') || query.get('id');

		// New Match: the page before a match starts (match-new.js; 7 Dec). The
		// stage is for a match that exists, and is put away.
		if (query.has('new') && !id) {
			els.matchPage.hidden = true;
			if (typeof TDCNewMatch === 'undefined') {
				els.matchPage.hidden = false;
				TDC.error(AREA, 'New Match did not load.', null, els.stageStatus);
				showNotice('<strong>New Match could not be shown.</strong> TDC (Error): its script did not load. Reload the page.', 'error');
				return;
			}
			await TDCNewMatch.start();
			return;
		}

		// Nothing is drawn without a match. Both of these used to fall back to
		// the mockup, which meant a wrong address quietly showed somebody a
		// fictional league night instead of saying it could not find theirs.
		if (!id) {
			showNotice('<strong>No match in the address.</strong> Open one from '
				+ '<a href="/matches/">your matches</a>, or from a tournament draw.');
			return;
		}

		if (!UUID_RE.test(id)) {
			TDC.error(AREA, 'the id in the address is not a match id: ' + id, null, els.stageStatus);
			showNotice('<strong>That is not a match id.</strong> The address needs the match\'s id, '
				+ 'which looks like <code>215b10ec-de44-4c61-a513-ab9768c43e72</code>. '
				+ 'Open one from <a href="/matches/">your matches</a>.', 'error');
			return;
		}

		// Frames are readable by signed-in users only, so without a session the
		// query would come back empty and read as "no such match".
		const session = await TDC.getSession(AREA);
		if (!session) {
			showNotice('<strong>Please sign in.</strong> Match data is only readable once you have '
				+ 'signed in. <a href="/accounts/?next=' + encodeURIComponent(location.pathname + location.search)
				+ '">Sign in</a>, and this match will open.', 'error');
			return;
		}

		// start() draws the stage from MATCH, so there is nothing to start
		// when there is no match. Both of these used to draw the mockup under
		// the message instead, which is how a failed load ended up looking
		// like somebody else's league night.
		const loaded = await loadMatch(id);
		if (!loaded) return;

		PLAYERS = loaded.players;
		MATCH = loaded.match;
		liveMatchId = loaded.match.id;

		// Ask before drawing the controls, rather than letting someone score a
		// frame and then telling them it was never theirs to score.
		const { data: mayEdit, error: editError } = await supabaseClient
			.rpc('tdc_may_edit_match', { p_match_id: liveMatchId });

		if (editError) {
			// Err towards read-only: a watcher who cannot score is a small
			// annoyance, a scorer whose frames are all refused is a ruined night.
			canEdit = false;
			TDC.showSupabaseError(AREA, editError, els.stageStatus);
		} else {
			canEdit = mayEdit === true;
		}

		// The same helper the delete itself asks, so the button is never
		// offered to somebody it would refuse.
		const { data: mayDelete, error: deleteError } = await supabaseClient
			.rpc('tdc_may_delete_match', { p_match_id: liveMatchId });
		if (deleteError) {
			canDelete = false;
			TDC.showSupabaseError(AREA, deleteError, els.stageStatus);
		} else {
			canDelete = mayDelete === true;
		}

		// And the same for the rules and the time, from the helper both
		// functions ask.
		const { data: mayChange, error: changeError } = await supabaseClient
			.rpc('tdc_may_change_match', { p_match_id: liveMatchId });
		if (changeError) {
			canChange = false;
			TDC.showSupabaseError(AREA, changeError, els.stageStatus);
		} else {
			canChange = mayChange === true;
		}

		// A player who finds the scoring buttons gone deserves a sentence
		// rather than a blank card. Only says anything when the reason is the
		// tournament's score_entry_mode; a stranger to the match gets nothing,
		// because telling them about a tournament they are not in is noise.
		if (!canEdit) {
			const { data: note, error: noteError } = await supabaseClient
				.rpc('tdc_score_entry_note', { p_match_id: liveMatchId });
			if (noteError) {
				console.error('[' + AREA + '] could not check why scoring is closed.', noteError);
			} else {
				noEditNote = note || null;
			}
		}

		const myPlayer = await TDC.getMyPlayer(AREA, session.user.id, null);
		myPlayerId = myPlayer ? myPlayer.id : null;
		myUserId = session.user.id;
		await loadCardState();

		window.addEventListener('tdc:offline', renderOfflineNotice);
		window.addEventListener('tdc:online', () => {
			// Repaint first: with nothing queued, flushQueue() returns at once
			// and the offline notice would otherwise stay on screen.
			renderOfflineNotice();
			flushQueue();
			refreshIfShown();
		});

		startLiveUpdates();
		document.addEventListener('visibilitychange', refreshIfShown);
		window.addEventListener('pagehide', stopLiveUpdates);

		renderOfflineNotice();
		start();

		// New Match's second calls (the time, the referee) that failed are said
		// here, on the match they left without one (match-new.js keeps them for
		// this tab); they used to be said on a page that was already leaving.
		try {
			const notKept = JSON.parse(sessionStorage.getItem('tdc.match.notKept') || 'null');
			if (notKept && notKept.id === liveMatchId) {
				sessionStorage.removeItem('tdc.match.notKept');
				TDC.error(AREA, 'the match started, but ' + notKept.what.join(' and ') + ' could not be saved. Set ' + (notKept.what.length > 1 ? 'them' : 'it') + ' from the more button.', notKept, els.stageStatus);
			}
		} catch (err) {
			console.error('[' + AREA + '] could not read what New Match did not save.', err);
		}

		// Anything left over from a previous visit goes now.
		if (!isOffline() && queuedCount()) flushQueue();
	})(), 'Match').then(
		// How to score, the first time on this device (the walk-through)
		() => whenLoaderDown().then(tourOnce),
		() => { /* a failed start is said by the loading screen */ }
	);

	// ─── The dots on what was tapped (UV, 9 Dec) ───────────────────────
	// Every call on this page is shown by the dots on whatever was tapped,
	// as on every other page (the score, a frame card's ring, a button), not
	// on the info ring, which keeps its idle round alone (UV, 9 Dec: "the dots
	// move from its info ring to the thing tapped. The ring keeps its idle
	// animation"; 30 Oct to 9 Dec every call played on the ring). A call with
	// nothing tapped behind it (another phone's frame, the page shown again,
	// the offline queue) has no dots. Each call asked for (TDCNet.onAsk,
	// every rpc and from) still marks a call out until the network is quiet:
	// the yellow toggle waits for it (ringsBusy) and the idle round stops for
	// it, starting its rest again once it is back.
	const serveAt = TDCDots.serve;
	const ringShown = () => !els.matchPage.hidden && ringEl().offsetWidth > 0;
	let asked = 0;
	TDCNet.onAsk(() => {
		if (quietAsk) return;   // the break event's save (saveBreakInPlay) waits for nothing
		const mine = ++asked;
		callOut = true;
		idleCancel();
		TDCNet.quiet().then(() => {
			if (mine !== asked) return;   // a later call: its own quiet ends it
			callOut = false;
			if (knobDrawn) placeKnob();
			if (!idleEnd && !idleTimer && !idleInfo) idleRest();
		});
	});

	// ─── The idle dots (UV, 2 Nov; in the info ring since 3 Nov) ──────
	// Between saves the page's one set of dots plays in the info ring the
	// dots use (ringEl; not the yellow pill, while nobody is known to break):
	// still for IDLE_REST, then the ring and its words shrink into a grey dot
	// (data-shape, match.css), the dot shrinks into the dots as they open
	// out of it (its idle box, from 'centre'), they play an animation from the
	// loop (dots-scenes.js, one at random; UV, 9 Dec: any in the loop, since
	// the pool shots left it) for IDLE_PLAY, cut off if it has not
	// finished, they gather back into the dot (end 'gather'), and the dot
	// grows back into the ring and its words (UV, 3 Nov); then round again.
	// Never while a call is out (callOut): a call cuts the round short, the
	// ring growing back, and the rest starts again once it is back. Not with
	// less motion (dots.js's own reading of it), behind
	// the loading screen, or once the stage is put away.
	// Nor once nobody has touched the page for IDLE_SLEEP (UV, 3 Nov:
	// battery): the round due then is not played, and nothing runs until the
	// next touch, key or scroll, or the page being shown again, which starts
	// the rest afresh.
	const IDLE_REST = 10000, IDLE_PLAY = 5000;   // the rest 10 s since UV's second look (2 Nov; it was 5)
	const IDLE_SLEEP = 120000;
	const idleBoxes = els.infos.map((b) => b.querySelector('.mv-info-idle'));
	let idleTimer = null, idleEnd = null, idleInfo = null;
	let idleTouched = performance.now(), idleAsleep = false;
	const idleOn = () => ringEl() !== els.yellow && !TDCLoader.up && ringShown() && !TDCDots.state.reduced;
	const idleBusy = () => !!idleEnd || !!idleInfo || idleBoxes.some((b) => b.dataset.dots) || callOut;
	// The ring and its words grow back out of the dot
	function growBack() {
		if (!idleInfo) return;
		delete idleInfo.dataset.shape;
		idleInfo = null;
	}
	function idleCancel() {
		clearTimeout(idleTimer);
		idleTimer = null;
		if (idleEnd) { const end = idleEnd; idleEnd = null; end(); }
		growBack();
	}
	function idleRest() {
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => { idleTimer = null; idlePlay(); }, IDLE_REST);
	}
	// The ring shrinks into its dot, and once it has (--mv-info-shrink) the
	// dots play there for IDLE_PLAY
	function idlePlay() {
		if (!idleOn()) return;
		if (performance.now() - idleTouched >= IDLE_SLEEP) { idleAsleep = true; return; }
		if (idleBusy()) { idleRest(); return; }
		const info = ringEl(), box = info.querySelector('.mv-info-idle');
		idleInfo = info;
		info.dataset.shape = 'dot';
		idleTimer = setTimeout(() => {
			let end;
			const play = new Promise((resolve) => { end = resolve; });
			idleEnd = end;
			idleTimer = setTimeout(() => { idleTimer = null; if (idleEnd === end) { idleEnd = null; end(); } }, IDLE_PLAY);
			serveAt(box, play, { from: 'centre', end: 'gather', line: true, timeout: IDLE_PLAY * 4, status: els.stageStatus });
		}, timeMs(getComputedStyle(info).getPropertyValue('--mv-info-shrink')));
	}
	// Once the dots have gathered into the dot and it is back (dots.js
	// takes data-dots off), the ring grows back and the rest begins
	for (const box of idleBoxes) {
		new MutationObserver(() => {
			if (box.dataset.dots || idleEnd) return;
			if (idleInfo === box.parentElement) growBack();
			if (!idleTimer) idleRest();
		}).observe(box, { attributes: true, attributeFilter: ['data-dots'] });
	}
	function idleWake() {
		idleTouched = performance.now();
		if (idleAsleep) { idleAsleep = false; idleRest(); }
	}
	for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, idleWake, { passive: true, capture: true });
	document.addEventListener('scroll', idleWake, { passive: true, capture: true });
	document.addEventListener('visibilitychange', () => { if (!document.hidden) idleWake(); });
	// The first round once the page is in: when the loading screen goes
	// ('tdc-loader', loader.js), where a match's ring was drawn. New Match and
	// the team scorecard draw none, so nothing is left running there (it was
	// looked for four times a second, for ever)
	function idleFirst() {
		if (TDCLoader.up) return;
		document.removeEventListener('tdc-loader', idleFirst);
		if (knobDrawn) idleRest();
	}
	document.addEventListener('tdc-loader', idleFirst);
	idleFirst();
})();
