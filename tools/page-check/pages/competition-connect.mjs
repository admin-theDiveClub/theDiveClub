// A walk-in's card opens with Connect an account already searched for their
// name (UV, 15 Dec; docs/ui-list.md item 362). As the director, on the local
// copy: a tournament made from the blank page, two walk-ins pasted; one whose
// name accounts have finds them with nothing typed and no keyboard asked for;
// one asked then cancelled opens on the name again; one nobody has says so;
// another name can still be typed. A new tournament each run ("Check connect …").
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = $(sel); if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const found = () => [...card().querySelectorAll('.mg-connect .pick-result')];
const open = async (name) => {
	if (card()) { card().close(); await until(() => !card()); }
	$('.mg-entity-list[data-list=interested]').click();
	const row = await until(() => [...card().querySelectorAll('.mg-entry')].find((b) => b.textContent.includes(name)));
	if (!row) return name + ' is not on the Interested card';
	row.click();
	return (await until(() => $('#mg-connect-search'))) ? null : 'no Connect an account on the card of ' + name;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const NAME = 'Check connect ' + new Date().toISOString().slice(5, 19).replace('T', ' ');

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: () => [
		step('create by naming it', `
			$('.mg-sport.is-banner .mg-event').click();
			if (!(await until(card))) return 'no card opened for the name';
			set('#mg-name', ${JSON.stringify(NAME)});
			card().querySelector('.mg-card-save').click();
			return null;`, { wait: 2500 }),
		step('two walk-ins pasted', `
			if (!(await until(() => location.search.includes('c=') && $('.mg-entity-list[data-list=interested]')))) return 'the page did not move to the new tournament';
			await quiet();
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(() => $('#mg-entry-paste')))) return 'no box to paste walk-ins';
			set('#mg-entry-paste', 'Player\\nZanele Nobody');
			card().querySelector('.mg-paste .mg-add-go').click();
			return (await until(() => /Added 2 walk-ins/.test(said()))) ? null : 'the card says ' + said();`),
		step('the card opens on their name, the accounts listed', `
			const e = await open('Player'); if (e) return e;
			if ($('#mg-connect-search').value !== 'Player') return 'the search holds "' + $('#mg-connect-search').value + '"';
			if (!(await until(() => found().length))) return 'no accounts listed';
			if (document.activeElement === $('#mg-connect-search')) return 'the search has the focus, so a phone brings its keyboard up';
			await quiet();
			return found().every((b) => /Player/.test(b.textContent)) ? null : 'a result is not a Player';`, { shot: true }),
		step('asked, then cancelled: on their name again', `
			const b = found()[0]; b.click();
			const cancel = await until(() => [...card().querySelectorAll('.mg-connect button')].find((x) => /Cancel the request/.test(x.textContent)));
			if (!cancel) return 'nobody was asked: ' + said();
			await quiet();
			cancel.click();
			return (await until(() => $('#mg-connect-search') && $('#mg-connect-search').value === 'Player' && found().length)) ? null : 'the search did not come back filled in';`),
		step('a name nobody has, then another typed', `
			const e = await open('Zanele'); if (e) return e;
			if (!(await until(() => /Nobody by that name/.test(card().querySelector('.mg-connect').textContent)))) return 'it does not say nobody was found';
			set('#mg-connect-search', 'Player 02');
			return (await until(() => found().length === 1 && /Player 02/.test(found()[0].textContent))) ? null : 'typing another name did not find them';`, { shot: true }),
	],
};
