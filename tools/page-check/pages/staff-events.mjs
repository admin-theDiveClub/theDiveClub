// The owner's events page (UV, 14 Dec; /staff/events/, staff-events.js, tdc_owner_events):
//   venue-owner  The Dive Club's owner: its tile on the staff page; the pro tours' two switches; the two tables; a league
//                made sanctioned, public and on break from its card, read back, then put back;
//                Delete not offered while it is sanctioned; a tournament and a league made for
//                it deleted, each refused first with the wrong name typed
//   player       told the page is not theirs
// It puts back what it changes; what it deletes it made itself.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const row = (id) => $('#events tr[data-event="' + id + '"]');
const open = async (id) => { const r = await until(() => row(id)); if (!r) return 'no row'; r.querySelector('.is-venue').click(); if (!(await until(() => $(C + '[data-key=sanctioned]')))) return 'no card'; await sleep(600); return null; };
const set = (key, on) => { const i = $(C + '[data-key=' + key + ']'); if (i.checked !== on) { i.checked = on; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } };
const save = async () => { $(C + '.mg-card-save').click(); if (!(await until(() => !$(C)))) return $(C + '.status').textContent || 'it did not save'; await sleep(500); return null; };
const held = async (id) => { const { data, error } = await supabaseClient.rpc('tdc_owner_events'); if (error) return error.message; const e = data.find((x) => x.id === id); return e ? [e.sanctioned, e.is_listed, e.status].join(' ') : 'gone'; };
const make = async (fn, args) => { const { data, error } = await supabaseClient.rpc(fn, args); if (error) throw new Error(error.message); return data; };
const del = async (id, name) => {
	const off = await open(id); if (off) return off;
	sessionStorage.setItem('pc.prompt', JSON.stringify(['Not it', name]));
	$(C + '[data-act=delete]').click(); if (!(await until(() => /did not match/.test($(C + '.status').textContent)))) return 'the wrong name: ' + $(C + '.status').textContent; await sleep(500);
	$(C + '[data-act=delete]').click(); if (!(await until(() => !$(C)))) return $(C + '.status').textContent || 'not deleted'; await sleep(500);
	return row(id) ? 'its row is still there' : await held(id) === 'gone' ? null : 'it is still in the database'; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
export default {
	db: 'local',
	dialogs: true,
	as: ['venue-owner', 'player'],
	path: (seed, visitor) => visitor === 'player' ? '/matches/' : '/staff/',
	ready: '!!document.querySelector("main")',
	steps: (seed, visitor) => {
		if (visitor === 'player') return [{ name: 'the page refuses', goto: '/staff/events/', expect: '#status-msg.error', expectError: true }];
		const L = seed.mainstream_season_id;
		return [
			step('its tile', `const t = await until(() => { const x = $('#events-tile'); return x && !x.hidden && x; }); return t ? null : 'no tile';`),
			{ name: 'the tables', goto: '/staff/events/', expect: '#events tbody tr', shot: 'full' },
			step('the pro tours, then two tables, the owner in each', `const h = $$('#events h2').map((x) => x.textContent).join(); if (h !== 'Pro tours,Leagues,Tournaments') return h; if ($$('#events .field-beside input[type=checkbox]').length !== 2) return 'not a switch for each pro tour'; const r = row('${L}'); return /Director/.test(r.querySelector('.is-owner').textContent) && $('#events').scrollWidth <= $('#events').clientWidth + 1 ? null : r.innerText;`),
			step('a league’s card', `return (await open('${L}')) || ($(C + 'a.btn').getAttribute('href') === '/competition/?c=${L}' ? null : $(C + 'a.btn').href);`, { shot: true }),
			step('sanctioned, public, on break', `sessionStorage.setItem('was', await held('${L}')); set('sanctioned', true); set('listed', true); $(C + '[data-choice=on_break]').click(); const no = await save(); if (no) return no; const now = await held('${L}'); return now === 'true true on_break' ? null : now;`),
			step('sanctioned: no Delete', `const no = await open('${L}'); if (no) return no; return $(C + '[data-act=delete]') ? 'Delete is offered' : $(C + '[data-key=sanctioned]').checked ? null : 'off';`, { shot: true }),
			step('put back', `const [s, l, st] = sessionStorage.getItem('was').split(' '); set('sanctioned', s === 'true'); set('listed', l === 'true'); $(C + '[data-choice=' + st + ']').click(); const no = await save(); if (no) return no; const now = await held('${L}'); return now === sessionStorage.getItem('was') ? null : now;`),
			step('made to be deleted', `
				const rules = (await supabaseClient.from('tbl_tournaments').select('rules').limit(1)).data[0].rules;
				sessionStorage.setItem('t', await make('tdc_create_tournament', { p_name: 'To go', p_rules: rules }));
				await make('tdc_create_league_with_season', { p_name: 'League to go', p_rules: Object.assign({}, rules, { team_size: 1 }) });
				const { data } = await supabaseClient.rpc('tdc_owner_events'); sessionStorage.setItem('l', data.find((e) => e.name === 'League to go').id); return null;`),
			{ name: 'read again', goto: '/staff/events/', expect: '#events tbody tr' },
			step('a tournament’s card', `return open(sessionStorage.getItem('t'));`, { shot: true }),
			step('the tournament deleted', `$(C + '.cc-icon[aria-label=Close]').click(); await until(() => !$(C)); return del(sessionStorage.getItem('t'), 'To go');`),
			step('the league deleted', `return del(sessionStorage.getItem('l'), 'League to go');`, { shot: true })
		];
	}
};
