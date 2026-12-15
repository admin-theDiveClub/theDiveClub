// A walk-in's card opens with Connect an account already searched for their
// name (UV, 15 Dec; docs/ui-list.md item 362). As the director, on the local
// copy: a tournament made from the blank page, three walk-ins pasted; one whose
// name accounts have finds them with nothing typed and no keyboard asked for;
// one asked stays under the search until the cross takes the request back; one
// nobody has says so; another name can still be typed; one asked who accepts
// from their own account (made new here, with a picture) while the card is
// open: the search goes. A new tournament each run ("Check connect …").
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = $(sel); if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const found = () => [...card().querySelectorAll('.mg-connect .pick-result')];
const asked = () => card().querySelector('.mg-connect-waiting .mg-official');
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
// A name of its own each run, so it finds the one account made here
const WHO = 'Connie B' + [...String(Date.now()).slice(-7)].map((d) => 'bcdfghjklm'[d]).join('');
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
		step('three walk-ins pasted', `
			if (!(await until(() => location.search.includes('c=') && $('.mg-entity-list[data-list=interested]')))) return 'the page did not move to the new tournament';
			await quiet();
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(() => $('#mg-entry-paste')))) return 'no box to paste walk-ins';
			set('#mg-entry-paste', 'Player\\nZanele Nobody\\n' + ${JSON.stringify(WHO)});
			card().querySelector('.mg-paste .mg-add-go').click();
			return (await until(() => /Added 3 walk-ins/.test(said()))) ? null : 'the card says ' + said();`),
		step('the card opens on their name, the accounts listed', `
			const e = await open('Player'); if (e) return e;
			if ($('#mg-connect-search').value !== 'Player') return 'the search holds "' + $('#mg-connect-search').value + '"';
			if (!(await until(() => found().length))) return 'no accounts listed';
			if (document.activeElement === $('#mg-connect-search')) return 'the search has the focus, so a phone brings its keyboard up';
			await quiet();
			return found().every((b) => /Player/.test(b.textContent)) ? null : 'a result is not a Player';`, { shot: true }),
		step('asked at once: they stay under the search', `
			const b = found()[0], name = b.textContent.match(/Player \\d+/)[0];
			b.click();
			if (!(await until(asked))) return 'nobody stands under the search: ' + said();
			await quiet();
			if (!asked().textContent.includes(name)) return 'the row is not ' + name + ': ' + asked().textContent;
			if (!/waiting for them to accept/.test(asked().textContent)) return 'the row does not say it is waiting';
			const search = $('#mg-connect-search');
			if (!search) return 'the search is gone while they are asked';
			if (search.getBoundingClientRect().bottom > asked().getBoundingClientRect().top) return 'the row is not under the search';
			if (search.value || found().length) return 'the search still holds what was typed';
			return [...card().querySelectorAll('button')].some((x) => /Cancel the request/.test(x.textContent)) ? 'the old Cancel button is still there' : null;`, { shot: true }),
		step('the cross takes it back: on their name again', `
			asked().querySelector('.mg-remove').click();
			if (!(await until(() => !asked()))) return 'the row stayed: ' + said();
			return (await until(() => $('#mg-connect-search').value === 'Player' && found().length)) ? null : 'the search did not come back filled in';`),
		step('a name nobody has, then another typed', `
			const e = await open('Zanele'); if (e) return e;
			if (!(await until(() => /Nobody by that name/.test(card().querySelector('.mg-connect').textContent)))) return 'it does not say nobody was found';
			set('#mg-connect-search', 'Player 02');
			return (await until(() => found().length === 1 && /Player 02/.test(found()[0].textContent))) ? null : 'typing another name did not find them';`, { shot: true }),
		step('an account made, with a picture, and asked', `
			const dc = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'pc-connie' } });
			const { data: up, error } = await dc.auth.signUp({ email: 'connie' + Date.now() + '@page-check.local', password: 'page-check-local', options: { data: { display_name: ${JSON.stringify(WHO)} } } });
			if (error) return 'no account: ' + error.message;
			const { data: me, error: e1 } = await dc.from('tbl_players').select('id').eq('user_id', up.user.id).single();
			if (e1) return 'no player: ' + e1.message;
			const c = document.createElement('canvas'); c.width = c.height = 64;
			const g = c.getContext('2d'); g.fillStyle = '#286ea0'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ebc8aa'; g.beginPath(); g.arc(32, 24, 12, 0, 7); g.fill(); g.beginPath(); g.arc(32, 66, 24, 0, 7); g.fill();
			const path = me.id + '/check.png';
			const { error: e2 } = await dc.storage.from('player-avatars').upload(path, await new Promise((r) => c.toBlob(r, 'image/png')), { contentType: 'image/png' });
			if (e2) return 'no picture: ' + e2.message;
			const { error: e3 } = await dc.from('tbl_players').update({ avatar_path: path }).eq('id', me.id);
			if (e3) return 'the picture was not kept: ' + e3.message;
			window.pcConnie = dc;
			const e = await open(${JSON.stringify(WHO)}); if (e) return e;
			if (!(await until(() => found().length === 1))) return found().length + ' accounts listed, not the one';
			found()[0].click();
			if (!(await until(asked))) return 'nobody stands under the search: ' + said();
			const img = await until(() => { const p = asked().querySelector('img'); return p && p.naturalWidth ? p : null; });
			return img ? null : 'no picture on the row';`, { shot: true }),
		step('they accept: the search goes, the card open all along', `
			const { data, error } = await window.pcConnie.rpc('tdc_my_connect_requests');
			if (error || data.length !== 1) return 'they have nothing to accept: ' + JSON.stringify(error || data);
			const r = await window.pcConnie.rpc('tdc_answer_connect', { p_request_id: data[0].id, p_accept: true });
			if (r.error) return 'not accepted: ' + r.error.message;
			if (!(await until(() => card() && !$('#mg-connect-search'), 15000))) return 'the search is still on the card: ' + said();
			await quiet();
			if (card().querySelector('.mg-connect')) return 'Connect an account is still there';
			if (!/accepted/.test(said())) return 'the card says "' + said() + '"';
			if (!card().querySelector('.mg-player-star svg')) return 'their star is not drawn';
			const img = await until(() => { const p = card().querySelector('.mg-player-pic img'); return p && p.naturalWidth ? p : null; });
			if (!img) return 'their picture did not come with them';
			// The old file, from before: nobody else's to delete, theirs to
			const path = img.src.split('/player-avatars/')[1].split('?')[0];
			const other = await supabaseClient.storage.from('player-avatars').remove([path]);
			if (other.data && other.data.length) return 'the director deleted their picture';
			const own = await window.pcConnie.storage.from('player-avatars').remove([path]);
			return own.data && own.data.length === 1 ? null : 'they cannot delete their old picture: ' + JSON.stringify(own);`, { shot: true }),
	],
};
