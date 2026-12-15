// Paying a tournament's entry on its page (Payments Stage 2, pay in one step; docs/systems/
// payments.md, "Paying for a tournament"), a story told in turns on a tournament it makes:
//   director    (1) a tournament at The Dive Club, 30 credits to enter, Player 01 and 02 down as
//               interested, 50 credits given to Player 01 (the director is an admin there);
//               (2) the Confirmed card's Entry settings: the ways in a table, one chosen; Paid
//               confirms a switch; Pay on the site off, its words; on, Save;
//               the summary says Paid on the site
//   player      Player 01, 50 credits or more (each run gives 50): Pay 30 credits (yellow), "N credits on your balance";
//               asked first; paid from the credits: "Paid · 30 credits · <day> <time>"
//   player2     Player 02, no credits, the club not taking payments online here: the reason in
//               words, no Pay. Then the club taking payments (handed to the page, as the local copy
//               has no payment account): Pay R30 in yellow; pressed, the payment card offers Apple
//               Pay and more (on) and Card or Instant EFT, then Pay R30; Apple Pay and more
//               goes to PayFast's own page (tdc_start_online_payment and the payments function
//               handed to the page; nothing posted to PayFast)
//   director    (3) Player 01's quick Paid is on and locked, a tap saying why it stays; their own
//               screen's Paid reads "Paid · on the site", ticked and locked; the Status card says
//               over Cancel that 1 payment goes back as credits; Refund to credits (the
//               director is an admin of The Dive Club), asked first: 30 credits back, Paid free.
//               Last, Cancel (PM10): another name typed cancels nothing, its name cancels at once
//               and the director is told; Uncancel in its place, asked, back to Automatic
//               Before those (PM9, a fee changed after people paid): the fee raised to 40, the line
//               under it before Save and the card's line after; Player 01's screen "Paid 30 of 40 · on
//               the site", the other 10 marked paid by hand and taken off again
//   player      the rest: "Paid 30 of 40 credits", Pay 10 credits, asked, "Paid · 40 credits · …"
//   director    the fee lowered to 30, on the Players card (UV, 15 Dec), which stays up: said before
//               Save, 10 credits back; then the Status card and
//               Refund to credits as above
// What it leaves: a tournament a run ("Page check pay …"), and Player 01's +50 given, −30 and −10
// paid, +10 and +30 refunded.

const TOP_UP = '00000000-0000-4000-8000-0000000000c1';
const preload = (seed, visitor) => visitor !== 'player2' ? '' : `(() => {
	const real = window.fetch.bind(window);
	const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
	window.fetch = async (input, init) => {
		const url = String(input && input.url || input);
		if (url.includes('/rpc/tdc_my_entry_payment') && sessionStorage.getItem('pc.online') === 'yes') {
			const got = await (await real(input, init)).json();
			if (got && got.entry) {
				got.online = true;
				got.entry = Object.assign({}, got.entry, { may_pay: true, why_not: null, top_up_credits: got.entry.short, top_up_cents: got.entry.short * got.cents_per_credit });
			}
			return json(got);
		}
		if (url.includes('/rpc/tdc_start_online_payment')) return json({ id: '${TOP_UP}', credits: 30, pay_cents: 3000, state: 'waiting', online: true,
			for: { kind: 'entry', competition_id: null, name: 'Page check pay', fee: 30, result: null, words: null } });
		if (url.includes('/functions/v1/payments/start')) { window.__pcStart = JSON.parse(init.body); return json({
			top_up: { id: '${TOP_UP}', credits: 30, pay_cents: 3000, state: 'waiting', online: true,
				for: { kind: 'entry', competition_id: null, name: 'Page check pay', fee: 30, result: null, words: null } },
			mode: 'live', uuid: 'page-check-uuid', onsite_error: null,
			engine: 'https://page-check.invalid/onsite/engine.js', process: 'https://page-check.invalid/eng/process',
			fields: { merchant_id: '1', amount: '30.00', signature: 'x' }
		}); }
		return real(input, init);
	};
	HTMLFormElement.prototype.submit = function () { window.__pcPosted = this.action; };
})();`;

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const pay = () => $$('#mg-entities .mg-enter.mg-pay');
const lines = () => $$('#mg-entities .mg-enter-line').map((l) => l.textContent);
const rpc = async (fn, args) => { const { data, error } = await supabaseClient.rpc(fn, args); if (error) throw new Error(fn + ': ' + error.message); return data; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	preload,
	dialogs: true,
	as: ['director', 'director', 'player', 'player2', 'director', 'player', 'director'],
	path: (seed, visitor, width, kept) => '/competition/?c=' + (kept.payComp || seed.full_tournament_id),
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor, width, kept) => {
		const p1 = seed.players[0].player_id, p2 = seed.players[1].player_id;
		if (visitor === 'director' && !kept.payComp) return [
			{ name: 'a tournament to pay for', keep: 'payComp', from: `(async () => {
				const { data: id, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Page check pay ' + new Date().toISOString().slice(0, 16),
					p_rules: TDCMatchDef.DEFAULT_RULES, p_venue_id: '${seed.venue_id}', p_entry_fee_credits: 30, p_entry_mode: 'interested', p_max_entrants: 8 });
				if (error) throw new Error(error.message);
				const v = await supabaseClient.rpc('tdc_set_tournament_venues', { p_tournament_id: id, p_venue_ids: ['${seed.venue_id}'] });
				if (v.error) throw new Error(v.error.message);
				for (const p of ['${p1}', '${p2}']) {
					const r = await supabaseClient.rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: p, p_status: 'interested' });
					if (r.error) throw new Error(r.error.message);
				}
				const c = await supabaseClient.rpc('tdc_staff_adjust_credits', { p_venue_id: '${seed.venue_id}', p_player_id: '${p1}', p_amount: 50, p_reason: 'Page check pay', p_idempotency_key: 'pc-pay-' + id });
				if (c.error) throw new Error(c.error.message);
				return id;
			})()` },
		];
		if (visitor === 'director' && !kept.paid) return [
			step('Entry settings: Pay on the site, off', `
				$('.mg-entity-list[data-list=confirmed]').click();
				if (!(await until(() => card() && card().querySelector('.mg-entry-settings')))) return 'the Confirmed card has no Entry settings';
				card().querySelector('.mg-entry-settings').click();
				if (!(await until(() => card().querySelector('#mg-set-pay')))) return 'no Pay on the site';
				await sleep(500);
				if (card().querySelector('#mg-set-pay').checked) return 'Pay on the site is on for a new tournament';
				// The ways in as a picker table, the chosen column a green card; Paid confirms a switch, on (ui-list 335, 336)
				const t = card().querySelector('.mg-entry-table');
				if (!t || t.querySelectorAll('thead [data-col]').length !== 3) return 'no table of the three ways in';
				if (t.querySelectorAll('thead [data-col].is-picked').length !== 1) return 'not one way in chosen';
				if (!/without paying/.test(t.textContent)) return 'the table does not say confirming is without paying';
				if (!card().querySelector('#mg-set-paid-confirms[type=checkbox]')) return 'Paid confirms is not a switch';
				if (!card().querySelector('.mg-set-pay-venue-field').hidden) return 'a venue choice with one venue';
				const w = card().querySelector('.mg-set-pay-hint').textContent;
				return /^Off: players pay whoever runs it/.test(w) ? null : 'its words: ' + w;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('on, and saved', `
				card().querySelector('#mg-set-pay').click();
				await sleep(200);
				const w = card().querySelector('.mg-set-pay-hint').textContent;
				if (!/^Players on the list pay the entry fee from their credits at /.test(w)) return 'its words on: ' + w;
				card().querySelector('.mg-card-save').click(); await quiet();
				if (!(await until(() => card() && card().querySelector('.mg-entry-settings') && /Paid on the site/.test(card().querySelector('.mg-entry-settings').textContent)))) return 'the summary does not say Paid on the site: ' + said();
				const got = await rpc('tdc_competition_payments', { p_competition_id: '${kept.payComp}' });
				return got.pay_online ? null : 'the database has it off';`, { shot: { of: 'dialog.mg-card[open]' } }),
		];
		if (visitor === 'player' && kept.raised) return [
			step('the fee raised: Paid 30 of 40 credits, Pay 10 credits', `
				if (!(await until(() => lines().includes('Paid 30 of 40 credits')))) return 'the lines read ' + lines().join(' / ');
				if (!(await until(() => pay().length))) return 'no Pay for the rest';
				const w = pay()[0].querySelector('.mg-enter-word').textContent;
				return w === 'Pay 10 credits' ? null : 'the button reads ' + w;`, { shot: { of: '#mg-entities .mg-enter-box' } }),
			step('the rest paid, asked first', `
				pay()[0].click();
				await quiet();
				const asked = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
				if (!asked.some((a) => /Pay 10 credits for the rest of your entry/.test(a.text || a))) return 'not asked first: ' + JSON.stringify(asked);
				if (!(await until(() => lines().some((l) => /^Paid · 40 credits · /.test(l))))) return 'the line reads ' + lines().join(' / ');
				return pay().length ? 'Pay is still offered' : null;`, { shot: { of: '#mg-entities .mg-enter-box' } }),
		];
		if (visitor === 'player') return [
			step('Pay 30 credits, from the balance', `
				if (!(await until(() => pay().length))) return 'no Pay: ' + lines().join(' / ');
				const b = pay()[0], words = b.querySelector('.mg-enter-word').textContent, info = (b.querySelector('.mg-enter-info') || {}).textContent;
				if (words !== 'Pay 30 credits') return 'the button reads ' + words;
				const n = await rpc('tdc_my_credit_balance', { p_venue_id: '${seed.venue_id}' });
				return info === n + ' credits on your balance' ? null : 'under it: ' + info + ' (the balance is ' + n + ')';`, { shot: { of: '#mg-entities .mg-enter-box' } }),
			step('asked, then paid from the credits', `
				pay()[0].click();
				await quiet();
				const asked = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
				if (!asked.some((a) => /Pay 30 credits for your entry/.test(a.text || a))) return 'not asked first: ' + JSON.stringify(asked);
				if (!(await until(() => lines().some((l) => /^Paid · 30 credits · /.test(l))))) return 'the line reads ' + lines().join(' / ');
				if (pay().length) return 'Pay is still offered';
				return lines().some((l) => /Marked paid/.test(l)) ? 'it also says Marked paid' : null;`, { shot: { of: '#mg-entities .mg-enter-box' } }),
			{ name: 'kept', keep: 'paid', from: '"yes"' },
		];
		if (visitor === 'player2') return [
			step('no credits, no online: the reason, no Pay', `
				if (!(await until(() => lines().some((l) => /^You have 0 credits; this needs 30/.test(l))))) return 'the lines read ' + lines().join(' / ');
				return pay().length ? 'Pay is offered' : null;`),
			step('the club taking payments: Pay R30 in yellow', `
				sessionStorage.setItem('pc.online', 'yes');
				location.reload();`, { leaves: true }),
			step('Pay R30', `
				if (!(await until(() => pay().length))) return 'no Pay: ' + lines().join(' / ');
				const b = pay()[0], words = b.querySelector('.mg-enter-word').textContent;
				if (words !== 'Pay R30') return 'the button reads ' + words;
				const bg = getComputedStyle(b).backgroundColor, want = getComputedStyle(document.documentElement).getPropertyValue('--color-warning').trim();
				return bg && bg !== 'rgba(0, 0, 0, 0)' ? null : 'not filled (' + bg + ', want ' + want + ')';`, { shot: { of: '#mg-entities .mg-enter-box' } }),
			step('pressed: Apple Pay and more or Card or Instant EFT, first', `
				pay()[0].click();
				const pc = await until(() => $('dialog.pay-card[open]'), 6000);
				if (!pc) return 'the payment card did not open';
				await sleep(300);
				if (window.__pcStart) return 'it started before a way was chosen';
				const ways = [...pc.querySelectorAll('.pay-ways .cc-way')].map((b) => b.querySelector('.cc-way-words').firstChild.textContent + (b.classList.contains('is-on') ? ' (on)' : '')).join(' / ');
				if (ways !== 'Apple Pay and more (on) / Card or Instant EFT') return 'the ways read ' + ways;
				const rows = [...pc.querySelectorAll('.cc-line')].map((l) => l.textContent).join(' / ');
				if (!/Page check pay · entry/.test(rows)) return 'the card reads ' + rows;
				const go = [...pc.querySelectorAll('button.btn-primary')].find((b) => !b.hidden);
				return go && go.textContent === 'Pay R30' ? null : 'the button reads ' + (go ? go.textContent : 'nothing');`, { wait: 300, shot: { of: 'dialog.pay-card[open]' } }),
			step('Apple Pay and more: PayFast\'s own page', `
				const pc = $('dialog.pay-card[open]');
				[...pc.querySelectorAll('button.btn-primary')].find((b) => !b.hidden).click();
				if (!(await until(() => window.__pcStart, 6000))) return 'the payment did not start';
				if (window.__pcStart.top_up_id !== '${TOP_UP}') return 'started ' + JSON.stringify(window.__pcStart);
				sessionStorage.removeItem('pc.online');
				if (!(await until(() => window.__pcPosted, 6000))) return 'nothing went to PayFast\\'s own page';
				if ([...document.scripts].some((x) => x.src.includes('page-check.invalid'))) return 'PayFast\\'s pop-up was loaded as well';
				return sessionStorage.getItem('tdc-pay-own-page') === '${TOP_UP}' ? null : 'the request was not kept for Try again';`),
		];
		if (!kept.raised) return [
			step('Player 01: Paid · on the site, locked', `
				$('.mg-entity-list[data-list=interested]').click();
				if (!(await until(() => card() && card().querySelector('.mg-entry-line')))) return 'the Interested card did not open';
				await sleep(500);
				const line = [...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === 'Player 01');
				if (!line) return 'Player 01 is not on the Interested card';
				const b = line.querySelector('.mg-quick-paid');
				if (!b.classList.contains('is-on') || !/paid on the site/.test(b.getAttribute('aria-label'))) return 'the quick Paid reads ' + b.textContent + ' (' + b.getAttribute('aria-label') + ')';
				b.click(); await sleep(400);
				if (!/stays paid/.test(said())) return 'a tap says ' + said();
				return null;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('their own screen: Paid locked', `
				const line = [...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === 'Player 01');
				line.querySelector('.person-name').click();
				if (!(await until(() => card().querySelector('#mg-entry-paid')))) return 'their screen did not open';
				await sleep(500);
				const t = card().querySelector('#mg-entry-paid');
				if (!t.checked || !t.disabled) return 'Paid is ' + (t.checked ? '' : 'not ') + 'ticked and ' + (t.disabled ? '' : 'not ') + 'locked';
				return card().querySelector('.mg-player-paid label').textContent === 'Paid · on the site' ? null : 'it reads ' + card().querySelector('.mg-player-paid label').textContent;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('the fee raised to 40: said under it before Save', `
				await close(); await close();
				$('.mg-entity-list[data-list=confirmed]').click();
				if (!(await until(() => card() && card().querySelector('.mg-entry-settings')))) return 'the Confirmed card has no Entry settings';
				card().querySelector('.mg-entry-settings').click();
				if (!(await until(() => card().querySelector('#mg-set-fee')))) return 'no entry fee';
				await sleep(400);
				const f = card().querySelector('#mg-set-fee');
				f.value = '40'; f.dispatchEvent(new Event('input', { bubbles: true }));
				const w = card().querySelector('.mg-set-fee-card .mg-set-said').textContent;
				return w === '0 is free to enter. Saving asks for the rest on 1 payment made on the site, 10 credits each, and tells each player.' ? null : 'under the fee: ' + w;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('saved: said after; Player 01 reads Paid 30 of 40', `
				card().querySelector('.mg-card-save').click(); await quiet();
				if (!(await until(() => said() === 'Entry settings saved. 1 payment made on the site now owes the rest; each player was told.'))) return 'the card says ' + said();
				await close();
				$('.mg-entity-list[data-list=interested]').click();
				if (!(await until(() => card() && card().querySelector('.mg-entry-line')))) return 'the Interested card did not open';
				await sleep(400);
				[...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === 'Player 01').querySelector('.person-name').click();
				if (!(await until(() => card().querySelector('#mg-entry-paid')))) return 'their screen did not open';
				await sleep(500);
				const l = card().querySelector('.mg-player-paid label').textContent;
				if (l !== 'Paid 30 of 40 · on the site') return 'Paid reads ' + l;
				const r = card().querySelector('.mg-rest-paid label');
				return r && r.textContent === 'The other 10 paid by hand' ? null : 'the rest reads ' + (r ? r.textContent : 'nothing');`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('the other 10 paid by hand: kept at once, and taken off', `
				const one = async () => (await rpc('tdc_competition_payments', { p_competition_id: '${kept.payComp}' })).site_paid.entries[0];
				card().querySelector('.mg-rest-paid input').click(); await quiet();
				if (!(await one()).rest_paid) return 'marking it was not kept';
				card().querySelector('.mg-rest-paid input').click(); await quiet();
				return (await one()).rest_paid ? 'taking it off was not kept' : null;`),
			{ name: 'kept', keep: 'raised', from: '"yes"' },
		];
		return [
			step('the fee lowered to 30 on the Players card: said before Save, 10 credits back', `
				$('#mg-rules .mg-rule[data-rule=team]').click();
				if (!(await until(() => card() && card().querySelector('.mg-players-card #mg-set-fee')))) return 'the Players card has no entry fee';
				await sleep(400);
				const f = card().querySelector('#mg-set-fee');
				f.value = '30'; f.dispatchEvent(new Event('input', { bubbles: true }));
				const w = card().querySelector('.mg-set-fee-card .mg-set-said').textContent;
				if (w !== '0 is free to enter. Saving gives back 10 credits at once, on 1 payment made on the site, and tells each player.') return 'under the fee: ' + w;
				card().querySelector('.mg-card-save').click(); await quiet();
				if (!(await until(() => said() === 'Saved. 10 credits went back on 1 payment made on the site; each player was told.'))) return 'the card says ' + said();
				if (card().querySelector('.mg-set-fee-card .mg-set-said').textContent !== '0 is free to enter.') return 'the fee still says what Save will do';
				const got = await rpc('tdc_competition_payments', { p_competition_id: '${kept.payComp}' });
				return got.site_paid.entries[0].paid === 30 ? null : 'paid on the site now ' + got.site_paid.entries[0].paid;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('the Status card: Cancel says the payment goes back', `
				await close(); await close();
				$('.mg-sport.is-banner .mg-status').click();
				if (!(await until(() => card() && card().querySelector('.mg-status-cancel-said')))) return 'the Status card did not open';
				const w = card().querySelector('.mg-status-cancel-said').textContent;
				if (!/1 payment made on the site goes back as credits at once\./.test(w)) return 'over Cancel: ' + w;
				if (!card().querySelector('.mg-cancel') || card().querySelector('#mg-status-cancel, .mg-uncancel')) return 'not a Cancel button alone';
				// A column tapped: the chosen one in a green card (ui-list 336); not saved, the card closed after
				card().querySelector('.mg-status-table thead [data-col=ready]').click(); await sleep(200);
				return card().querySelectorAll('.mg-status-table .is-picked[data-col=ready]').length > 1 ? null : 'the tapped column is not chosen';`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('back to Player 01\'s screen', `
				await close();
				$('.mg-entity-list[data-list=interested]').click();
				if (!(await until(() => card() && card().querySelector('.mg-entry-line')))) return 'the Interested card did not open';
				await sleep(400);
				[...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === 'Player 01').querySelector('.person-name').click();
				return (await until(() => card().querySelector('.mg-refund'))) ? null : 'no Refund to credits';`),
			step('Refund to credits: asked, the credits back, Paid free again', `
				const before = await rpc('tdc_staff_credit_balance', { p_venue_id: '${seed.venue_id}', p_player_id: '${p1}' });
				const b = card().querySelector('.mg-refund');
				if (!b) return 'no Refund to credits for an admin of the venue';
				b.click(); await quiet();
				const asked = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
				if (!asked.some((a) => /Refund Player 01's entry to credits/.test(a))) return 'not asked first: ' + JSON.stringify(asked);
				if (!(await until(() => /30 credits back to Player 01 at The Dive Club/.test(said())))) return 'the card says ' + said();
				const after = await rpc('tdc_staff_credit_balance', { p_venue_id: '${seed.venue_id}', p_player_id: '${p1}' });
				if (after !== before + 30) return 'the balance went from ' + before + ' to ' + after;
				const t = card().querySelector('#mg-entry-paid');
				if (t.disabled || t.checked) return 'Paid is ' + (t.checked ? 'still ticked' : 'still locked');
				return card().querySelector('.mg-refund') ? 'Refund to credits is still offered' : null;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('Cancel: another name typed cancels nothing', `
				await close(); await close();
				$('.mg-sport.is-banner .mg-status').click();
				if (!(await until(() => card() && card().querySelector('.mg-cancel')))) return 'no Cancel on the Status card';
				await sleep(400);
				sessionStorage.setItem('pc.prompt', JSON.stringify(['Something else']));
				card().querySelector('.mg-cancel').click(); await quiet();
				if (said() !== 'The name did not match, so nothing was cancelled.') return 'the card says ' + said();
				const [s] = await rpc('tdc_tournament_status', { p_tournament_id: '${kept.payComp}' });
				return s.status === 'cancelled' ? 'it was cancelled' : null;`),
			step('Cancel: its name typed, cancelled at once; the director told', `
				// Its name, as the question before gave it
				const name = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]').filter((a) => /^prompt: Cancel this tournament/.test(a)).pop().split('Type its name to confirm: ')[1];
				sessionStorage.setItem('pc.prompt', JSON.stringify([' ' + name + ' ']));
				card().querySelector('.mg-cancel').click(); await quiet();
				if (!(await until(() => !card()))) return 'the card is still up, saying ' + said();
				const [s] = await rpc('tdc_tournament_status', { p_tournament_id: '${kept.payComp}' });
				if (s.status !== 'cancelled') return 'it is ' + s.status;
				const n = (await rpc('tdc_my_notifications', { p_limit: 5 })).find((x) => x.kind === 'tournament_cancelled' && x.title === name + ' cancelled');
				return n && n.body === 'Nothing was paid on the site, so nothing goes back.' ? null : 'the director was told ' + JSON.stringify(n);`),
			step('the Status card once cancelled: Uncancel in its place', `
				$('.mg-sport.is-banner .mg-status').click();
				if (!(await until(() => card() && card().querySelector('.mg-uncancel')))) return 'no Uncancel on the Status card';
				await sleep(400);
				return card().querySelector('.mg-cancel') ? 'Cancel is still there' : null;`, { shot: { of: 'dialog.mg-card[open]' } }),
			step('Uncancel: asked, then Automatic again', `
				card().querySelector('.mg-uncancel').click(); await quiet();
				if (!(await until(() => !card()))) return 'the card is still up, saying ' + said();
				const asked = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
				if (!asked.some((a) => /^confirm: Uncancel this tournament/.test(a))) return 'not asked first: ' + JSON.stringify(asked);
				const [s] = await rpc('tdc_tournament_status', { p_tournament_id: '${kept.payComp}' });
				return s.status === 'open' && !s.set_by_hand ? null : 'it is ' + JSON.stringify(s);`),
		];
	},
};
