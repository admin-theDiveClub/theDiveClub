// The entry fee in cash or credits, the prize money and the count of who has paid
// (docs/design/payments.md §6, UV's pictures of 15 Dec; docs/systems/payments.md, "The entry fee
// and the prize money"), on tournaments it makes:
//   director    (1) a knockout at a club that can't take payments (16 places, a third-place match,
//               12 confirmed, 10 of them paid by hand, 2 interested), and one at The Dive Club
//               (2) the Players card: the fee in cash; moved to Credits, the pop-up, Contact us and
//               its ways (The Dive Club's contacts handed to the page, the local copy has none),
//               Back, closed, and the toggle in Cash again; R100, 80%, R1,000 guaranteed, R400
//               added, 4 places; the maximum entrants there: 8, No limit and 2 followed by the fund, the
//               places and the Summary; the winner's handle pulled to 68%, the bar expanded, and back; a finger across the squares; the Summary; Save; the maximum
//               set to 32 there, read on the Format card, put back to 16 there, read on the Players card
//               the Entries card: 2, 16:12:10, R1,000/R1,200; the settings there, team size over them
//               the Details card; the picture Share makes; the third-place match taken off, so the places are asked for again
//   player      the settings locked, all of it read; no Paid on the Entries card; Details
//   signed-out  Details
//   director    (3) The Dive Club's: Credits stays, the fund in credits, Pay on the site shown;
//               in cash again, hidden; with no venue, the venue asked for first
// What it leaves: two tournaments a run ("Page check prize …", "Page check credits …").

const preload = () => `(() => {
	const real = window.fetch.bind(window);
	window.fetch = async (input, init) => {
		const url = String(input && input.url || input);
		const r = await real(input, init);
		if (!/\\/rpc\\/tdc_venue(\\?|$)/.test(url)) return r;
		const v = await r.json();
		if (v && v.name === 'The Dive Club') Object.assign(v, { whatsapp: '+27 10 000 0000', phone: '010 000 0000', email: 'admin@thediveclub.org' });
		return new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
	};
})();`;
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card:not(.mg-contact)[open]');
const over = () => $('dialog.mg-contact[open]');
const q = (s) => card().querySelector(s);
const texts = (s, root) => [...(root || card()).querySelectorAll(s)].map((x) => x.textContent.replace(/\\s+/g, ' ').trim());
const said = () => (card() ? q('.status').textContent : '');
const close = async () => { if (card()) q('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const type = (s, v, done) => { const f = q(s); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); if (done !== false) f.dispatchEvent(new Event('change', { bubbles: true })); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const players = async () => { $('#mg-rules .mg-rule[data-rule=team]').click(); await until(() => q('#mg-set-fee')); await sleep(500); };
const summary = () => texts('.pz-row').join(' | ');
const places = () => texts('.pz-place-top');
const details = async () => { $('.mg-sport.is-banner .mg-details').click(); if (!(await until(() => card() && q('.mg-facts')))) return null; await sleep(400); const d = [...q('.mg-facts').children].map((x) => x.textContent); return Object.fromEntries(d.filter((x, i) => i % 2 === 0).map((k, i) => [k, d[2 * i + 1]])); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const CARD = { shot: { of: 'dialog.mg-card:not(.mg-contact)[open]' } };

const make = (name, slug, people) => `(async () => {
	const rpc = async (fn, args) => { const { data, error } = await supabaseClient.rpc(fn, args); if (error) throw new Error(fn + ': ' + error.message); return data; };
	const venue = (await rpc('tdc_venues')).find((v) => v.slug === '${slug}');
	if (!venue) throw new Error('${slug} is not on the local copy');
	const id = await rpc('tdc_create_tournament', { p_name: '${name} ' + new Date().toISOString().slice(0, 16), p_rules: TDCMatchDef.DEFAULT_RULES,
		p_venue_id: null, p_entry_mode: 'interested', p_max_entrants: 16, p_third_place: true, p_is_listed: true });
	await rpc('tdc_set_tournament_venues', { p_tournament_id: id, p_venue_ids: [venue.id] });
	const people = ${JSON.stringify(people)};
	for (let i = 0; i < people.length; i++) {
		const e = await rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: people[i], p_status: i < 12 ? 'confirmed' : 'interested' });
		if (i < 10) await rpc('tdc_set_entrant', { p_entrant_id: e, p_paid: true });
	}
	return id;
})()`;

const WINNINGS = { 'Prize money': 'R1,400 guaranteed, up to R1,680', Winner: '60% · R1,008', '2nd': '20% · R336', '3rd': '10% · R168', '4th': '10% · R168' };
const detailsStep = (name) => step(name, `
	await close();
	const d = await details();
	if (!d) return 'the Details card did not open';
	if (d['Entry fee'] !== 'R100') return 'the entry fee reads ' + d['Entry fee'];
	for (const [k, v] of Object.entries(${JSON.stringify(WINNINGS)})) if (d[k] !== v) return k + ' reads ' + d[k];
	return /keeps|club/i.test(Object.keys(d).join(' ')) ? 'it tells what the club keeps' : null;`, CARD);

export default {
	db: 'local',
	preload,
	dialogs: true,
	as: ['director', 'director', 'player', 'signed-out', 'director'],
	path: (seed, visitor, width, kept) => '/competition/?c=' + ((kept.prizeSet && visitor === 'director' ? kept.creditsComp : kept.prizeComp) || seed.full_tournament_id),
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor, width, kept) => {
		const ids = seed.players.slice(0, 14).map((p) => p.player_id);
		if (visitor === 'director' && !kept.prizeComp) return [
			{ name: 'a tournament with players paid', keep: 'prizeComp', from: make('Page check prize', 'basils-billiards', ids) },
			{ name: 'and one at The Dive Club', keep: 'creditsComp', from: make('Page check credits', 'the-dive-club', ids.slice(0, 2)) }
		];
		if (visitor === 'director' && !kept.prizeSet) return [
			step('the fee in cash, the prize not set', `
				await players();
				if (q('#mg-set-fee-in').checked) return 'a new tournament is in credits';
				if (q('#mg-set-fee-currency').value !== 'ZAR') return 'not ZAR';
				if (q('.mg-set-pay-field').offsetHeight) return 'Pay on the site shows on a cash fee';
				const s = summary();
				return /Prize money Not set Not set/.test(s.replace(/(set)(Not)/g, '$1 $2').replace(/money(Not)/, 'money $1')) && !/The club/.test(s) ? null : 'the summary reads ' + s;`, CARD),
			step('Credits: the pop-up', `
				q('#mg-set-fee-in').click();
				if (!(await until(() => over()))) return 'no pop-up';
				await sleep(500);
				if (over().querySelector('h2').textContent !== 'Credits') return 'its title: ' + over().querySelector('h2').textContent;
				return /^Please contact The Dive Club to set up payments through your own gateway, or to have your club listed as an affiliated club\\.$/.test(over().querySelector('p').textContent) ? null : over().textContent;`, { shot: true }),
			step('Contact us, its ways', `
				over().querySelector('.mg-card-save').click();
				if (!(await until(() => over().querySelector('.mg-contact-ways')))) return 'no ways: ' + over().textContent;
				await sleep(600);
				const ways = [...over().querySelectorAll('.cc-way')].map((a) => [a.textContent, a.href]);
				const want = [['WhatsAppOpens a chat with your message started', 'https://wa.me/27100000000?text=' + encodeURIComponent("Hi, we'd like to set up payments for our tournaments on the site.").replace(/'/g, '%27')],
					['Emailadmin@thediveclub.org', 'mailto:admin@thediveclub.org'], ['CallThe Dive Club', 'tel:0100000000']];
				return same(ways.map(([a, b]) => [a, b.replace(/'/g, '%27')]), want) ? null : JSON.stringify(ways);`, { shot: true }),
			step('Back, closed: in Cash again', `
				over().querySelector('.mg-card-back').click(); await sleep(600);
				if (over().querySelector('h2').textContent !== 'Credits') return 'Back did not go back';
				over().querySelector('.cc-icon[aria-label=Close]').click();
				await until(() => !over()); await sleep(300);
				return q('#mg-set-fee-in').checked ? 'the toggle stayed in Credits' : null;`),
			step('R100, 80%, R1,000 guaranteed, R400 added, 4 places', `
				type('#mg-set-fee', '100'); type('#mg-set-prize', '80'); type('#mg-set-guaranteed', '1000'); type('#mg-set-subsidy', '400');
				if (q('#mg-set-guaranteed').value !== '1,000') return 'the guarantee reads ' + q('#mg-set-guaranteed').value;
				const up = card().querySelector('.pz-n .tdc-stepper-up'), seen = [];
				const press = () => { up.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); up.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); };
				for (let i = 0; i < 3; i++) { press(); await sleep(350); seen.push(q('#mg-set-places').value); }
				if (!same(seen, ['2', '3', '4'])) return 'the stepper stopped at ' + seen;
				press(); await sleep(350);
				if (q('#mg-set-places').value !== '8') return 'after 4 comes ' + q('#mg-set-places').value;
				if (!same(places(), ['Winner50% = R844', '2nd20% = R336', '3rd8% = R134', '4th8% = R134', '5th, four players3.5% = R58 each'])) return 'the top 8: ' + places();
				type('#mg-set-places', '4'); await sleep(400);
				if (!same(texts('.pz-fund'), ['Maximum entrants16×Entry feeR100=Entry fundR1,600'])) return 'the fund: ' + texts('.pz-fund');
				if (!same(texts('.pz-key > *'), ['Prize R1,280', 'Club keeps R320'])) return 'the key: ' + texts('.pz-key > *');
				if (!texts('.mg-set-said').includes('13 entries cover the guarantee. With fewer, the club adds the rest.')) return 'the hint: ' + texts('.mg-set-said');
				if (!same(texts('.pz-eq'), ['R1,600 × 80%R1,280', 'R1,280 + R400R1,680', 'Shared outR1,680'])) return 'the sums: ' + texts('.pz-eq');
				return same(places(), ['Winner60% = R1,008', '2nd20% = R336', '3rd10% = R168', '4th10% = R168']) ? null : 'the places: ' + places();`, CARD),
			step('the maximum entrants there: the fund, the places and the Summary follow', `
				const chip = async (v) => { q('.mg-format-max .mg-chip[data-value="' + v + '"]').click(); await sleep(400); };
				const row = (n) => texts('.pz-row').find((r) => r.startsWith(n));
				if (q('#mg-format-max').value !== '16' || !q('.mg-format-max .mg-chip[data-value="16"]').classList.contains('is-on')) return 'it opens at ' + q('#mg-format-max').value;
				await chip(8);
				if (!same(texts('.pz-fund'), ['Maximum entrants8×Entry feeR100=Entry fundR800'])) return 'at 8 the fund: ' + texts('.pz-fund');
				if (row('Entries') !== 'Entries108') return 'at 8 the Summary: ' + row('Entries');
				if (q('.mg-format-max').querySelectorAll('.mg-sq-box').length !== 8) return 'the bar is not 8 long';
				await chip('none');
				if (!/No limit/.test(texts('.pz-fund')[0]) || q('.pz-sum').offsetHeight) return 'with no limit the fund: ' + texts('.pz-fund');
				if (q('.mg-break[data-key=max]').classList.contains('is-on')) return 'the card is green with no limit';
				type('#mg-format-max', '2'); await sleep(400);
				const m = 'More places win than the maximum entrants. Set how many places win again.';
				if (!texts('.mg-set-said').includes(m)) return 'at 2 the places are not asked for: ' + texts('.mg-set-said');
				q('.mg-card-save').click(); await sleep(300);
				if (!/more than the maximum entrants/.test(said())) return 'Save said ' + said();
				await chip(16);
				if (texts('.mg-set-said').includes(m)) return 'back at 16, still asked';
				return same(places(), ['Winner60% = R1,008', '2nd20% = R336', '3rd10% = R168', '4th10% = R168']) ? null : 'back at 16 the places: ' + places();`),
			step('the maximum entrants card', `q('.mg-break[data-key=max]').scrollIntoView({ block: 'start' }); await sleep(300); return null;`, CARD),
			step('the places', `card().scrollTo(0, 560); await sleep(300); return null;`, CARD),
			step('the rest of them, and the Summary', `card().scrollTo(0, 99999); await sleep(300); return null;`, CARD),
			step('the winner pulled up to 68% and back', `
				const bar = q('.mg-split-bar'), handles = [...bar.querySelectorAll('.mg-split-handle')];
				if (handles.length !== 3) return handles.length + ' handles';
				if (Math.abs(bar.offsetHeight - handles[0].offsetWidth) > 1) return 'a handle is not as wide as the bar is tall';
				handles[0].scrollIntoView({ block: 'center' }); await sleep(200);
				const at = (h) => { const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
				const point = (type, p, to) => (to || window).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 7, pointerType: 'mouse', clientX: p.x, clientY: p.y }));
				const whole = handles.map((h) => at(h).x), from = at(handles[0]);
				point('pointerdown', from, handles[0]);
				for (let d = 4; d < 600 && !/^Winner68%/.test(places()[0]); d++) point('pointermove', { x: from.x + d, y: from.y });
				await sleep(350);
				const now = places(), words = q('.mg-split .mg-sq-bubble').textContent;
				window.pcBar = whole;
				if (!same(now.map((x) => x.replace(/ = .*/, '')), ['Winner68%', '2nd16%', '3rd8%', '4th8%'])) return 'pulled: ' + now;
				return words === 'Winner 68% · 2nd 16%' ? null : 'the bubble: ' + words;`, CARD),
			step('let go, the bar is the whole again; the arrow keys put it back; the last handle expands the bar', `
				window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7 })); await sleep(350);
				const handles = [...q('.mg-split-bar').querySelectorAll('.mg-split-handle')], mid = (h) => { const r = h.getBoundingClientRect(); return r.left + r.width / 2; };
				const key = (k, n, h) => { for (let i = 0; i < n; i++) h.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k })); };
				key('ArrowLeft', 8, handles[0]);
				if (Math.abs(mid(handles[1]) - window.pcBar[1]) > 1) return 'the second handle did not go back';
				// The last handle: the bar expands from the one before it to the end, and those above it stay
				const bar = q('.mg-split-bar').getBoundingClientRect(), from = { x: mid(handles[2]), y: bar.top + bar.height / 2 };
				const point = (type, x, to) => (to || window).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 9, pointerType: 'mouse', clientX: x, clientY: from.y }));
				point('pointerdown', from.x, handles[2]); point('pointermove', from.x - 4); await sleep(350);
				if (mid(handles[1]) - bar.left > handles[1].offsetWidth) return 'the bar did not expand from the handle before it';
				if (!/^Winner60%/.test(places()[0]) || !/^2nd20%/.test(places()[1])) return 'the places above it moved: ' + places();
				point('pointermove', from.x - 900); const low = places().map((x) => x.replace(/ = .*/, ''));
				point('pointermove', from.x + 900); const high = places().map((x) => x.replace(/ = .*/, ''));
				point('pointermove', from.x); point('pointerup', from.x); await sleep(350);
				if (!same([low[2], low[3], high[2], high[3]], ['3rd1%', '4th19%', '3rd19%', '4th1%'])) return 'its ends: ' + low + ' / ' + high;
				return same(places().map((x) => x.replace(/ = .*/, '')), ['Winner60%', '2nd20%', '3rd10%', '4th10%']) ? null : 'put back: ' + places();`),
			step('across the squares: 5 takes the run to 8, 16 takes them all, and 4 has its shares again', `
				const boxes = [...q('.pz-n').querySelectorAll('.mg-sq-box')];
				if (boxes.length !== 16) return boxes.length + ' squares';
				if (new Set(boxes.map((b) => Math.round(b.getBoundingClientRect().top))).size !== 1) return 'they are not in one row';
				const num = q('.pz-n .mg-sq-num').getBoundingClientRect();
				if (num.left < boxes[15].getBoundingClientRect().right) return 'the number is not at their right';
				const on = (i) => { const r = boxes[i - 1].getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
				const point = (type, i, to) => (to || window).dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, button: 0, pointerId: 8, pointerType: 'mouse' }, on(i))));
				const won = () => boxes.filter((b) => b.classList.contains('is-in')).length + ' ' + q('#mg-set-places').value;
				point('pointerdown', 2, boxes[1]); const two = won(); point('pointermove', 5); const five = won(); point('pointermove', 16); const all = won(); point('pointermove', 4); const four = won(); point('pointerup', 4);
				await sleep(400);
				if (!same([two, five, all, four], ['2 2', '8 8', '16 16', '4 4'])) return 'it went ' + [two, five, all, four].join(', ');
				return same(places().map((x) => x.replace(/ = .*/, '')), ['Winner60%', '2nd20%', '3rd10%', '4th10%']) ? null : 'the shares were not kept: ' + places();`, CARD),
			step('the Summary, and Save', `
				const s = [...card().querySelectorAll('.pz-row')].map((r) => [...r.children].map((c) => c.textContent).join(' ').trim());
				const want = ['Paid Full house', 'Entries 10 16', 'Entry fund R1,000 R1,600', '80% of the fund R800 R1,280', 'Guaranteed R1,000 R1,000', 'Subsidy R400 R400', 'Prize money R1,400 R1,680',
					'The club puts in R400 puts in R80', 'Winner R840 R1,008', '2nd R280 R336', '3rd R140 R168', '4th R140 R168'];
				if (!same(s, want)) return JSON.stringify(s);
				q('.mg-card-save').click(); await quiet();
				return (await until(() => !card())) ? null : 'the card stayed: ' + said();`),
			step('32 kept there shows on the Format card, and 16 kept there on the Players card', `
				const format = async () => { $('#mg-rules .mg-rule[data-rule=format]').click(); await until(() => card() && q('#mg-format-max') && q('.mg-format')); await sleep(400); };
				const keep = async () => { q('.mg-card-save').click(); await quiet(); return until(() => !card()); };
				await players(); q('.mg-format-max .mg-chip[data-value="32"]').click(); await sleep(300);
				if (!(await keep())) return 'the Players card stayed: ' + said();
				await format();
				if (q('#mg-format-max').value !== '32') return 'the Format card has ' + q('#mg-format-max').value;
				q('.mg-format-max .mg-chip[data-value="16"]').click(); await sleep(300);
				if (!(await keep())) return 'the Format card stayed: ' + said();
				await players();
				const v = q('#mg-format-max').value; await close();
				return v === '16' ? null : 'the Players card has ' + v;`),
			step('the Entries card: 2, 16:12:10, R1,000/R1,200', `
				$('.mg-entity-list[data-list=confirmed]').click();
				if (!(await until(() => card() && q('.mg-entries-said')))) return 'no summary over the bar';
				await sleep(500);
				const t = texts('.mg-entries-one');
				if (!same(t, ['Interested2', 'Confirmed16:12:10max : confirmed : paid', 'PaidR1,000/R1,200paid / total'])) return JSON.stringify(t);
				return q('.mg-places .mg-sq-words') ? 'the words are still under the bar' : null;`, CARD),
			step('its Entry settings: the team size over them, as kept', `
				if (!/^R100 · /.test(q('.mg-entry-settings .person-sub').textContent)) return 'the row reads ' + q('.mg-entry-settings .person-sub').textContent;
				q('.mg-entry-settings').click();
				if (!(await until(() => q('#mg-set-fee')))) return 'no settings';
				await sleep(700);
				if (!q('.mg-players-card .mg-sizes')) return 'no team size';
				if (q('#mg-set-fee').value !== '100' || q('#mg-set-prize').value !== '80' || q('#mg-set-guaranteed').value !== '1,000' || q('#mg-set-subsidy').value !== '400' || q('#mg-set-places').value !== '4') return 'not as kept';
				return null;`, CARD),
			detailsStep('the Details card'),
			step('Share on the QR card: the prize money on the picture', `
				await close();
				let file = null;
				TDCSharePicture.give = async (f) => { file = f; };
				$('.mg-sport .mg-qr').click();
				if (!(await until(() => card() && q('.mg-card-qr-share')))) return 'no Share';
				await quiet(); q('.mg-card-qr-share').click();
				if (!(await until(() => file))) return 'no picture: ' + said();
				const img = new Image(); img.src = URL.createObjectURL(file); img.id = 'pc-shared'; img.style.width = '100%';
				await img.decode(); q('.mg-card-body').replaceChildren(img); await sleep(300); return null;`, { shot: { of: '#pc-shared' } }),
			step('the third-place match off: the places asked for again', `
				await close();
				const { error } = await supabaseClient.rpc('tdc_update_tournament', { p_tournament_id: '${kept.prizeComp}', p_third_place: false });
				if (error) return error.message;
				location.reload();
				return null;`, { leaves: true }),
			step('asked, refused until set, set', `
				await until(() => $('#mg-rules .mg-rule[data-rule=team]')); await quiet();
				await players();
				const m = 'The format has changed, and 4 places no longer fit it. Set how many places win again.';
				if (!texts('.mg-set-said').includes(m)) return 'not asked: ' + texts('.mg-set-said');
				q('.mg-card-save').click(); await sleep(300);
				if (!/Set how many places win again/.test(said())) return 'Save said ' + said();
				type('#mg-set-places', '4'); await sleep(400);
				return same(places().slice(2), ['3rd, two players10% = R168 each']) ? null : 'the places: ' + places();`, CARD),
			step('the match back on, for the others', `
				const { error } = await supabaseClient.rpc('tdc_update_tournament', { p_tournament_id: '${kept.prizeComp}', p_third_place: true });
				return error ? error.message : null;`),
			{ name: 'set', keep: 'prizeSet', from: '"yes"' }
		];
		if (visitor === 'player') return [
			step('the settings read and locked, the club\'s cut too', `
				await players();
				if (!q('#mg-set-prize').disabled || !q('#mg-set-fee').disabled || !q('#mg-set-fee-in').disabled || !q('#mg-set-guaranteed').disabled || !q('#mg-format-max').disabled || !q('.mg-format-max .mg-chip').disabled) return 'not locked';
				if (!/The clubputs in R400puts in R80/.test(summary())) return 'the summary reads ' + summary();
				return null;`, CARD),
			step('the Entries card: no Paid', `
				await close();
				$('.mg-entity-list[data-list=confirmed]').click();
				if (!(await until(() => card() && q('.mg-entries-said')))) return 'no summary over the bar';
				const t = texts('.mg-entries-one');
				await close();
				return same(t, ['Interested2', 'Confirmed16:12max : confirmed']) ? null : JSON.stringify(t);`),
			detailsStep('the Details card')
		];
		if (visitor === 'signed-out') return [detailsStep('the Details card, signed out')];
		return [
			step('where credits work: the toggle stays, the fund in credits, Pay on the site', `
				await players();
				q('#mg-set-fee-in').click(); await sleep(400);
				if (over()) return 'the pop-up opened';
				type('#mg-set-fee', '100'); type('#mg-set-prize', '100'); await sleep(300);
				if (!same(texts('.pz-fund'), ['Maximum entrants16×Entry fee100=Entry fund1,600 credits'])) return 'the fund: ' + texts('.pz-fund');
				if (!q('.mg-set-pay-field').offsetHeight) return 'no Pay on the site';
				if (q('#mg-set-fee-currency').closest('.pz-fee').firstElementChild.offsetHeight) return 'the currency shows';
				if (!same(texts('.pz-eq').slice(0, 1), ['R1,600 × 100%R1,600'])) return 'the sum: ' + texts('.pz-eq');
				return null;`, CARD),
			step('saved, and back to cash', `
				q('.mg-card-save').click(); await quiet();
				if (!(await until(() => !card()))) return 'the card stayed: ' + said();
				await players();
				if (!q('#mg-set-fee-in').checked) return 'credits were not kept';
				q('#mg-set-fee-in').click(); await sleep(400);
				if (q('.mg-set-pay-field').offsetHeight) return 'Pay on the site still shows';
				q('.mg-card-save').click(); await quiet(); await until(() => !card());
				const { data } = await supabaseClient.rpc('tdc_competition_view', { p_competition_id: '${kept.creditsComp}' });
				const s = data.competition.settings;
				return s.entry_fee_in === 'cash' && s.entry_fee_cash === 100 && s.entry_fee_credits === 0 ? null : JSON.stringify(s);`),
			{ name: 'a new tournament, no venue', goto: '/competition/', wait: 1500 },
			step('Credits: the venue first, and back to Cash', `
				await players();
				q('#mg-set-fee-in').click(); await sleep(900);
				if (over()) return 'the pop-up opened';
				if (q('#mg-set-fee-in').checked) return 'the toggle stayed in Credits';
				const w = q('.mg-set-fee-card .mg-set-said').textContent;
				return w === 'Add the venue it is played at first: players pay into its credits.' ? null : 'under the fee: ' + w;`)
		];
	}
};
