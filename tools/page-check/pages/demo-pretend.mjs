// What is pretended in a demo made from the home page (UV, 14 Dec;
// docs/design/demo-in-the-phone.md, step 4), as Player 01 and signed out: a venue
// chosen; a picture put on the event, still there on its TV page; Pay marks the entry
// paid; Share makes a picture marked Demo, and the codes lead home; a made-up player's
// profile opens in the demo; a league's PDF; a match deleted goes home. Nothing is
// asked of the site but its venues and a search.
// (What a demo keeps to itself: demo-home. Each kind at each state: home-demo.)
import { step } from './home-new.mjs';

const OUT = `const asked = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /[/](rest|functions)[/]v1[/]|[/]storage[/]v1[/]object[/](?!public)/.test(n)).map((n) => n.replace(/^.*[/]v1[/]/, '').replace(/[?].*/, '')).filter((n) => !/tdc_record_device|tdc_link_my_league_records|tdc_search_referees|tdc_venues/.test(n)); if (asked.length) return 'asked of the site: ' + asked.join(', ');`;
const DONE = `while (await until(() => $('#mv-tour[data-shown]'), 1500)) { $('#mv-tour').click(); await sleep(250); }`;
const ID = `const id = new URLSearchParams(location.search).get('c');`;
const CARD = `dialog[open] `;
const made = (key, title, state) => step(`${title}, ${state}: made`, `const off = await pop('${key}', '${title}'); if (off) return off;
	const b = (k) => $(C + '.ne-demo button[data-key=' + k + ']'); if (b('blank').disabled) b('demo').click(); b('${state}').click(); await sleep(300); save().click(); await sleep(6000); if (location.pathname === '/') return said();`, { leaves: true, wait: 4000 });
const atHome = step('is the home page', `return location.pathname === '/' && !TDCDemo.on ? null : 'at ' + location.href;`);
const close = `{ const d = $('dialog[open]'); if (d) { (d.querySelector('[aria-label=Close]') || d.querySelector('.mg-card-save')).click(); await sleep(700); } }`;

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'signed-out'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: () => [
		made('tournaments', 'New Tournament', 'players'),
		step('the first venue chosen, on its card', `${DONE} if (!TDCDemo.local) return 'not in a demo'; $('.mg-sport .mg-venue').click();
			const input = await until(() => $('#mg-venues-search')); if (!input) return 'no search for a venue'; await sleep(800); type(input, 'a');
			const hit = await until(() => $('#mg-venues .pick-result')); if (!hit) return 'no venue is found: ' + $('#mg-venues').textContent; const name = hit.querySelector('.result-name').textContent; hit.click(); await sleep(200);
			$('${CARD}.mg-card-save').click(); await sleep(1500); ${close} return $('.mg-sport .mg-venue').textContent.includes(name) ? null : 'the banner says ' + $('.mg-sport .mg-venue').textContent;`, { shot: true }),
		step('a picture put on it', `$('.mg-sport .mg-pic').click(); const file = await until(() => $('${CARD}input[type=file]')); if (!file) return 'no picture card';
			const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#c0392b'; x.fillRect(0, 0, 600, 600); x.fillStyle = '#fff'; x.font = '300px sans-serif'; x.fillText('8', 210, 400);
			const t = new DataTransfer(); t.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'cup.png', { type: 'image/png' })); file.files = t.files; file.dispatchEvent(new Event('change')); await sleep(1500);
			$('${CARD}.mg-card-save').click(); await sleep(1800); const bad = $('${CARD}.status'); if (bad && bad.textContent.trim()) return bad.textContent.trim(); ${close}
			const img = $('.mg-sport .mg-pic img'); return img && /^blob:/.test(img.src) && img.naturalWidth ? null : 'the banner shows ' + (img ? img.src : 'no picture');`, { shot: true }),
		step('a fee, players may enter, Pay on the site', `${ID} for (const [fn, args] of [['tdc_update_tournament', { p_tournament_id: id, p_entry_fee_credits: 50, p_entry_mode: 'self_confirm', p_status: 'open' }], ['tdc_set_competition_payments', { p_competition_id: id, p_pay_online: true }]]) { const { error } = await supabaseClient.rpc(fn, args); if (error) return fn + ': ' + error.message; }
			location.href = location.pathname + '?c=' + id + '&again=1';`, { leaves: true, wait: 4000 }),
		step('Pay marks the entry paid', `${DONE} let pay = $('.mg-pay'); if (!pay) { const b = await until(() => $$('.mg-enter').find((x) => /Confirm my entry|interested/.test(x.textContent))); if (!b) return 'no way in'; b.click(); pay = await until(() => $('.mg-pay')); } if (!pay) return 'no Pay';
			if (!pay.textContent.includes('R50')) return 'it says ' + pay.textContent; pay.click(); const line = await until(() => $$('.mg-enter-line').find((l) => /^Paid · 50 credits/.test(l.textContent)));
			if ($('dialog.pay-card[open]')) return 'the payment card opened'; return line ? null : 'not paid: ' + $$('.mg-enter-line, #mg-status').map((l) => l.textContent).join(' | ');`, { shot: true }),
		step('the code leads home, and Share makes a picture', `const made = []; const was = TDCSharePicture.make; TDCSharePicture.make = async (o) => { made.push(o); const f = await was(o); made.push(f); return f; };
			$('.mg-sport .mg-qr').click(); await until(() => made.length === 2, 15000); if (!made[1]) return 'no picture was made: ' + ($('${CARD}.status') || {}).textContent; if (made[0].link !== location.origin + '/' || !made[0].demo) return 'its code: ' + made[0].link;
			const url = URL.createObjectURL(made[1]); const img = new Image(); img.src = url; await img.decode(); img.id = 'pc-share'; img.style.cssText = 'position:fixed;inset:0;margin:auto;z-index:99999;height:100vh;max-width:100vw;object-fit:contain;background:#000'; $('dialog[open]').append(img); await sleep(400);`, { shot: true }),
		step('to the TV page', `$('#pc-share').remove(); $('${CARD}.mg-card-qr-tv').click(); await sleep(1500);`, { leaves: true, wait: 5000 }),
		step('the TV page is in the demo, with the picture', `if (!TDCDemo.local) return 'not in the demo'; if (location.pathname !== '/competition/tv/') return 'at ' + location.href; const how = await until(() => $('.tv-how-head')); if (!how || !/The Dive Club/.test(how.textContent)) return 'it says ' + (how && how.textContent);
			const img = await until(() => $('#tv-event img')); return img && /^blob:/.test(img.src) ? null : 'no picture on it';`, { shot: true }),
		{ name: 'back to the event', eval: 'history.back()', leaves: true, wait: 4000 },
		step('to a made-up player’s profile', `${DONE} ${ID} const { data, error } = await supabaseClient.rpc('tdc_tournament_entrants', { p_tournament_id: id }); if (error) return error.message; const p = data.find((e) => e.player_id && e.display_name !== 'You' && e.display_name !== 'Player 01'); sessionStorage.setItem('pc.name', p.display_name); location.href = '/players/?p=' + p.player_id;`, { leaves: true, wait: 4000 }),
		step('it opens, in the demo', `if (!TDCDemo.local) return 'not in the demo'; const name = sessionStorage.getItem('pc.name'); const seen = await until(() => $('main').innerText.toUpperCase().includes(name.toUpperCase())); if (!seen) return 'it shows ' + $('main').innerText.slice(0, 200); ${OUT}`, { shot: true }),
		{ name: 'back to the event again', eval: 'history.back()', leaves: true, wait: 4000 },
		step('End the demo', `if (!TDCDemo.local) return 'the demo did not come back'; if (!$('.mg-sport .mg-pic img')) return 'the picture went'; $$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		atHome,
		made('leagues', 'New League', 'players'),
		step('a league’s PDF', `${DONE} ${ID} const v = await supabaseClient.rpc('tdc_competition_view', { p_competition_id: id }); if (v.error) return v.error.message; const league = v.data.series.series_id, box = supabaseClient.storage.from('league-documents'), path = league + '/' + (crypto.randomUUID()) + '.pdf';
			const up = await box.upload(path, new Blob(['%PDF-1.4 a test'], { type: 'application/pdf' }), { contentType: 'application/pdf' }); if (up.error) return up.error.message;
			const set = await supabaseClient.rpc('tdc_set_league_document', { p_league_id: league, p_path: path }); if (set.error) return set.error.message;
			const list = await box.list(league); if (list.error || list.data.length !== 1) return 'the folder holds ' + JSON.stringify(list);
			const url = await box.createSignedUrl(path, 300); if (url.error) return url.error.message; return (await (await fetch(url.data.signedUrl)).text()).startsWith('%PDF-') ? null : 'it does not open';`),
		step('End the demo', `$$('#tdc-demo button').pop().click();`, { leaves: true, wait: 2500 }),
		atHome,
		made('singles', 'New 1 : 1 Match', 'running'),
		step('a match deleted', `${DONE} const b = $('[data-act=deletematch]'); if (!b) return 'no Delete button: ' + $$('[data-act]').map((x) => x.dataset.act).join(', ');
			b.click(); const yes = await until(() => $('[data-act=deleteconfirm]')); if (!yes) return 'it does not ask'; yes.click();`, { leaves: true, wait: 2500 }),
		atHome
	]
};
