// The demo a New pop-up makes (UV, 13 Dec; docs/design/home-cue-sports.md §5, step
// 8), as Player 01, who owns no venue, and signed out, whose pop-up opens with Demo
// on (UV, 14 Dec): each of the four kinds at each of the four states. The tree in the pop-up, the page it opens, the demo's
// pill, and the guide: every step of it round something on the page, then gone.
// Then End the demo, which goes home. (What a demo keeps to itself: demo-home.)
import { step } from './home-new.mjs';

const STATES = { blank: 'Blank', players: 'Player Management', running: 'Running the Event', completed: 'Completed Event' };
// What each opens on: the kind, its pop-up's title, the guide's steps at each state
const KINDS = {
	singles: ['New 1 : 1 Match', { blank: 4, players: 4, running: 5, completed: 3 }],
	teams: ['New Team Match', { blank: 2, players: 3, running: 3, completed: 2 }],
	tournaments: ['New Tournament', { blank: 4, players: 5, running: 4, completed: 4 }],
	leagues: ['New League', { blank: 4, players: 5, running: 4, completed: 4 }]
};
const home = step('End the demo goes home', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2000 });

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'signed-out'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor) => Object.entries(KINDS).flatMap(([key, [title, guides]]) => Object.entries(guides).flatMap(([state, n]) => [
		step(`${title}, ${state}: the tree`, `const off = await pop('${key}', '${title}'); if (off) return off;
			const b = (k) => $(C + '.ne-demo button[data-key=' + k + ']'); if (b('blank').disabled === ${visitor === 'signed-out'}) return 'Demo does not open as it should';
			if (b('blank').disabled) b('demo').click(); await sleep(400); b('${state}').click(); await sleep(700);
			const on = $$(C + '.ne-demo .mg-break.is-on').map((x) => x.textContent).join(', '); const wide = $$(C + '.ne-demo button').find((x) => x.scrollWidth > x.clientWidth); if (wide) return wide.textContent + ' does not fit';
			return on === 'Demo, ${STATES[state]}' ? null : 'on: ' + on;`, { shot: state !== 'blank' }),
		step(`${title}, ${state}: Create`, 'save().click(); await sleep(6000); if (location.pathname === "/") return said();', { leaves: true, wait: 4000 }),
		step(`${title}, ${state}: the guide`, `if (!TDCDemo.on) return 'not in a demo'; const t = await until(() => $('#mv-tour[data-shown]')); if (!t) return 'no guide';
			await sleep(700); return null;`, { shot: true }),
		step(`${title}, ${state}: every step of it`, `const q = []; while ($('#mv-tour[data-shown]') && q.length < 12) {
				await sleep(700); q.push($('#mv-tour-q').textContent);   // a long page is still scrolling to it
				if (!(await until(() => { const r = $('#mv-tour-hole').getBoundingClientRect(); return r.width >= 20 && r.bottom >= 0 && r.top <= innerHeight; }, 3000))) return 'round nothing: ' + q.at(-1);
				if ($('#mv-tour-say').getBoundingClientRect().bottom > innerHeight + 1) return 'off the screen: ' + q.at(-1);
				$('#mv-tour').click(); await sleep(150); }
			const pill = $$('#tdc-demo button').map((b) => b.textContent).join(', ');
			return q.length !== ${n} ? q.length + ' steps: ' + q.join(' / ') : pill !== 'Guide, End the demo' ? 'the pill has ' + pill : null;`, { shot: 'full' }),
		home
	]))
};
