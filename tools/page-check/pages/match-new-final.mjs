// The post-match page (UV, 9 Dec: "Just remove the controls but keep
// everything else. Clicking a frame in match history will bring up the full
// pop-up but locked. Timing and stats expanded by default ... And include the
// updates by the player stars"; match.js, renderResult, frameCard,
// newFinalLine). The seed's finished singles match (a race to 3, agreed), as
// Player 01: the new stage, the Final line over the players, no lag, break or
// special-win cards, the scores not pressable, no undo, Timing and Stats open,
// the scorecard's answer in the table with Share, Details for More, and a
// frame's card with nothing on it pressable. Nothing is written.
export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'document.querySelector("#mv-new.is-final .mv-hb-col") !== null',
	steps: () => [
		{ name: 'the result on the new stage, its controls gone', eval: `(() => {
			const $ = (s) => document.querySelector(s);
			if (!$('#result-view').hidden) return 'the old finished view is showing';
			if ($('#match-page').hidden) return 'the new stage is hidden';
			if (!$('.mv-new-final .mv-new-final-label') || !/^Final/.test($('.mv-new-final-label').textContent)) return 'no Final line';
			if (!/beat|drew/.test($('.mv-new-final-line').textContent)) return 'the Final line does not say who won';
			if ($('.mv-new-tree')) return 'the lag, break and special-win cards are still there';
			const scores = [...document.querySelectorAll('.mv-new-score')];
			if (scores.length !== 2 || scores.some((b) => !b.disabled)) return 'a score can still be pressed';
			if (!$('#undo-row').hidden) return 'the undo slide is still there';
			if (!$('#time-panel').open || !$('#stats-panel').open) return 'Timing and Stats are not open';
			const card = $('#card-panel');
			if (card.hidden || !card.querySelector('#card-body > .rv-card')) return 'the scorecard is not in the table';
			if (![...card.querySelectorAll('button')].some((b) => b.textContent === 'Share')) return 'no Share';
			if ($('#mv-new-more button').textContent !== 'Details') return 'Match settings is not Details on a result';
			if (document.scrollingElement.scrollHeight > innerHeight + 1) return 'the page scrolls';
			return null;
		})()`, wait: 1500, shot: true },
		{ name: 'the scorecard, scrolled to', eval: 'document.getElementById("card-panel").scrollIntoView({ block: "center" }), null', wait: 300, shot: true },
		{ name: 'a tap on frame 1', eval: 'document.getElementById("mv-new-scroll").scrollTop = 0, null', wait: 200 },
		{ name: 'its card', click: '#mv-new-history .mv-hb-col[data-no="1"]', wait: 600 },
		{ name: 'the frame card, locked', eval: `(() => {
			const c = document.querySelector('dialog.mg-card[open] .mv-frame-card');
			if (!c) return 'the frame card did not open';
			if (!c.classList.contains('is-locked')) return 'the card is not locked';
			const live = [...c.querySelectorAll('button, input')].filter((b) => !b.disabled);
			return live.length ? live.length + ' controls can still be pressed' : null;
		})()`, shot: true },
		{ name: 'put away', eval: 'document.querySelector("dialog.mg-card[open]").close(), null', wait: 300 },
		{ name: 'Details', click: '#mv-new-more button', wait: 600 },
		{ name: 'the Details card', expect: 'dialog.mg-card[open] .mv-details', shot: true }
	]
};
