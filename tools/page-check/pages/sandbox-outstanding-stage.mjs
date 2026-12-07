// The outstanding catalogue's static copies of the match stage (/sandbox/
// outstanding/stage*/: markup copied from what match.js draws, no page script,
// styled by match.css). Each holds the message pill's markup, and the lag's
// copy shows it ("Who won the lag?"); since 7 Dec the pill's look is the
// shared part's (parts.css, .mg-msg), which these pages load too. Run with
// --still before and after a change to the pill or the stage's styles and
// compare (docs/systems/tests.md, "Before and after"). Signed out; no database.

const pill = `(() => {
	const p = document.getElementById('mv-msg');
	if (!p || p.children.length !== 3) return 'the pill\\'s markup is not on the page';
	return null;
})()`;

export default {
	path: '/sandbox/outstanding/stage-lag/',
	as: ['signed-out'],
	ready: 'document.getElementById("mv-msg") != null',
	steps: [
		{ name: 'the lag asked', eval: `(() => {
			const p = document.getElementById('mv-msg'), cs = getComputedStyle(p);
			if (p.children[0].textContent !== 'Who won the lag?') return 'the pill does not ask the lag';
			return cs.visibility === 'visible' && cs.opacity === '1' && cs.position === 'absolute' ? null : 'the pill is not shown in its place: ' + cs.visibility + ', ' + cs.opacity + ', ' + cs.position;
		})()`, shot: true },
		{ name: 'the stage', goto: '/sandbox/outstanding/stage/', wait: 600, eval: pill, shot: true },
		{ name: 'the stage in doubles', goto: '/sandbox/outstanding/stage-doubles/', wait: 600, eval: pill, shot: true },
		{ name: 'the more pop-up', goto: '/sandbox/outstanding/stage-more/', wait: 600, eval: pill, shot: true },
		{ name: 'how to score', goto: '/sandbox/outstanding/stage-tour/', wait: 600, eval: pill, shot: true }
	]
};
