// Coaches and officials (UV, 13 Dec; /staff/officials/, parts/find.js, tdc_role_requests):
//   venue-owner  The Dive Club's owner: asks to be both from the home page's own pop-up,
//                finds them waiting here, approves one, declines the other, takes the
//                approval back
//   player       told the page is not theirs
// It leaves the owner declined for both; a run starts by asking again.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const part = (name) => { const h = $$('#officials h2').find((x) => x.textContent === name); return h ? [...h.nextElementSibling.querySelectorAll('button')] : []; };
const row = (name, role) => part(name).find((b) => b.textContent.includes(role + ' ·') && b.textContent.includes('Owner'));
const answer = async (name, role, yes) => { const r = await until(() => row(name, role)); if (!r) return 'no ' + role + ' under ' + name; r.click(); const b = await until(() => $(C + '[data-answer=' + (yes ? 'yes' : 'no') + ']')); if (!b) return 'no such answer'; b.click(); if (!(await until(() => !$(C)))) return $(C + '.status').textContent; await sleep(600); return null; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
export default {
	db: 'local',
	as: ['venue-owner', 'player'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor) => visitor === 'player' ? [
		{ name: 'the page refuses', goto: '/staff/officials/', expect: '#status-msg.error', expectError: true }
	] : [
		step('asks to be both', `
			(await until(() => $('#home-sports .mg-sport .si-top') && $('#home-sports .mg-sport'))).click(); await until(() => $('#home-cards.is-shown')); await sleep(600);
			$('.mg-rule[data-card=find-officials]').click(); if (!(await until(() => $$(C + '[data-role]').length === 2))) return 'no buttons'; await sleep(500);
			for (const role of ['coach', 'official']) { const b = $(C + '[data-role=' + role + ']'); if (!b.disabled) { b.click(); if (!(await until(() => /waiting/.test($(C + '[data-role=' + role + ']').textContent)))) return $(C + '.status').textContent || 'it did not ask'; } }
			return null;`, { shot: true }),
		{ name: 'the list', goto: '/staff/officials/', expect: '#officials h2', shot: true },
		step('a request', `const r = await until(() => row('Waiting', 'Coach')); if (!r) return 'not waiting'; r.click(); if (!(await until(() => $(C + '[data-answer=yes]')))) return 'no Approve'; await sleep(500); const a = $(C + 'a.btn').getAttribute('href'); $(C + '.cc-icon[aria-label=Close]'); return a.startsWith('/players/?p=') ? null : a;`, { shot: true }),
		step('approved, declined, taken back', `
			$(C + '[data-answer=yes]').click(); if (!(await until(() => !$(C)))) return $(C + '.status').textContent; await sleep(600);
			if (!row('Approved', 'Coach')) return 'not under Approved';
			const no = await answer('Waiting', 'Official', false); if (no) return no; if (!row('Declined', 'Official')) return 'not under Declined';
			const back = await answer('Approved', 'Coach', false); if (back) return back; return row('Declined', 'Coach') ? null : 'the approval was not taken back';`, { shot: true })
	]
};
