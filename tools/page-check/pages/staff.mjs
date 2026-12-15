// The staff page, Top-ups and Verifications (docs/design/new-ui.md §6, P7), on
// the local copy at The Dive Club (seed.mjs: its owner, a plain staff member,
// two products, Player 05 with 200 credits and an order waiting, a top-up
// waiting for each of Players 06 to 11):
//   venue-owner  search finds Player 05 and opens their card: the Staff
//                section's rows; credits added and removed with a reason (no
//                reason refused); two redeem codes generated on a card, one
//                voided, the other refused to its maker, and one made by
//                somebody else (the seed's) redeemed on the player's card; Their orders; a new walk-in from the
//                search's own offer, with a passport, then verified on their
//                card (a wrong number refused in the database's words) and
//                linked to an account; /staff/?p= and the old pages' forwards;
//                Top-ups: a row opens its card, Cash, Confirm payment;
//                Verifications: Active only, a row's card, Revoke.
//   staff        the same without what is an owner's or admin's: the credits
//                row shows the balance and opens nothing, no Redeem Codes (its
//                address says who may, and the database refuses), no admin
//                tiles, Verifications refused; a top-up confirmed. No link
//                row either (8 Dec, audit B4), and the database refuses the
//                link when it is asked for anyway.
//   player       not staff: told so, nothing else on the page.
//   signed out   asked to sign in.
// Every money write here (adjust, redeem, top-up) is read back from the page
// (tdc_staff_credit_balance) and, after the run, in tbl_credit_ledger by hand
// (docs/systems/tests.md, "The money checks"). What a run leaves: Player 05's
// balance 30 up (the redeemed code), one top-up confirmed, a walk-in joined to
// one of Players 13 to 16 (the owner's; the staff member's walk-in stays),
// their passport's verification revoked (the owner).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = await fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const venue = () => $('#venue-select').value;
// The search: what is typed, then the row whose name is this
// (the rows of the search before are marked, so only this one's answer counts)
const search = async (within, typed) => { const box = within.querySelector('input[type=search]'); if (!box) return false; within.querySelectorAll('.pick-results > *').forEach((r) => { r.dataset.old = '1'; }); set(box, typed); return await until(() => within.querySelector('.pick-results > :not([data-old])'), 6000); };
const result = (within, name) => [...within.querySelectorAll('.pick-result')].find((r) => r.querySelector('.person-name').textContent === name);
const person = async (name) => {
	await close();
	if (!(await search($('#staff-search'), name))) return 'the search found nothing for ' + name;
	const r = result($('#staff-search'), name); if (!r) return name + ' is not among the results';
	r.click();
	return (await until(() => card() && title() === name, 8000)) ? null : 'the card did not open on ' + name + ': ' + $('#status-msg').textContent;
};
const row = (key) => card().querySelector('.mg-person-section[data-role=staff] [data-act=' + key + ']');
const now = (key) => row(key).querySelector('.mg-person-row-now').textContent;
// (a turn of the card: the screen before is still leaving for a moment)
const turned = async (words, ms = 4000) => { const ok = await until(() => title() === words, ms); await sleep(500); return ok; };
const tool = async (key, words) => { const r = row(key); if (!r) return 'no ' + key + ' row'; r.click(); return (await turned(words)) ? null : key + ' opened ' + title(); };
// Save on a tool's screen: the card stays up and turns back to the person
const keep = async (name) => { card().querySelector('.mg-card-save').click(); await quiet(); return (await turned(name, 8000)) ? null : 'the card stayed on ' + title() + ': ' + said(); };
const refused = async () => { const at = title(); card().querySelector('.mg-card-save').click(); await quiet(); await sleep(400); return title() === at && said() ? null : 'it was not refused (the card is on ' + title() + ', saying: ' + said() + ')'; };
const balance = async (id) => { const { data, error } = await supabaseClient.rpc('tdc_staff_credit_balance', { p_venue_id: venue(), p_player_id: id }); if (error) throw new Error(error.message); return data; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const go = (name, path, expect) => [{ name, eval: 'location.assign(' + JSON.stringify(path) + '), null', leaves: true }, { name: name + ': shown', expect, wait: 400 }];

const works = (seed, visitor, width) => {
	const admin = visitor === 'venue-owner';
	const p5 = seed.players[4];
	const stamp = String(Date.now() % 1000000) + (admin ? 'o' : 's') + width;
	const walker = 'Walker ' + stamp, passport = 'P' + stamp.replace(/\D/g, '').padStart(8, '0');
	// A different account a run, so each walk-in joins one that holds no passport yet
	// The seed's code for this run: 30 credits, made by somebody else
	const given = ['PCHK-CAAA-2222', 'PCHK-CAAA-3333', 'PCHK-CAAA-4444', 'PCHK-CAAA-5555'][(admin ? 0 : 2) + (width > 600 ? 1 : 0)];
	const joins = seed.players[12 + (admin ? 0 : 2) + (width > 600 ? 1 : 0)];
	return [
		{ name: 'the staff page', expect: '#staff-area:not([hidden]) #staff-search input[type=search]', wait: 1800, shot: 'full' },   // (the wait: the opening splash has gone)
		step('the tiles for this role', `
			const shown = $$('#staff-area .tile-link').filter((t) => !t.hidden).map((t) => t.firstChild.textContent.trim());
			const want = ${JSON.stringify(admin ? ['Orders', 'Top-ups', 'Redeem Codes', 'Verifications', 'Shop', 'Credit prices', 'Project Board', 'Points'] : ['Orders', 'Top-ups'])};
			const extra = shown.filter((t) => !want.includes(t) && !(${admin} && ['Titles', 'Events', 'Coaches and officials'].includes(t))), short = want.filter((t) => !shown.includes(t));
			return !extra.length && !short.length ? null : 'the tiles are ' + shown.join(', ');`),
		step('search opens the person\'s card', `return await person(${JSON.stringify(p5.display_name)});`, { shot: true }),
		step('the Staff section', `
			const keys = [...card().querySelectorAll('.mg-person-section[data-role=staff] [data-act]')].map((b) => b.dataset.act).join(',');
			if (keys !== ${JSON.stringify(admin ? 'verify,credits,redeem,link,orders' : 'verify,credits,redeem,orders')}) return 'the rows are ' + keys;
			if (card().querySelector('.mg-player-badge')) return 'a rating is drawn on a card that reads none';
			if (now('credits') !== (await balance(${JSON.stringify(p5.player_id)})) + ' credits') return 'the balance row says ' + now('credits');
			if (now('orders') !== '1') return 'Their orders says ' + now('orders');
			return row('credits').disabled === ${admin ? 'false' : 'true'} ? null : 'the credits row is ${admin ? 'not pressable for the owner' : 'pressable for plain staff'}';`),
		...(admin ? [
			step('credits: no reason refused', `
				const e = await tool('credits', 'Add or remove credits'); if (e) return e;
				set(card().querySelector('input[type=number]'), '25');
				return await refused();`, { shot: true }),
			step('credits: added, with a reason', `
				const before = await balance(${JSON.stringify(p5.player_id)});
				sessionStorage.setItem('pc.balance', String(before));
				set(card().querySelector('input[type=text]'), 'Page check add ${stamp}');
				const e = await keep(${JSON.stringify(p5.display_name)}); if (e) return e;
				const after = await balance(${JSON.stringify(p5.player_id)});
				if (after !== before + 25) return 'the balance went from ' + before + ' to ' + after;
				if (!/25 credits added\\. Balance: /.test(said())) return 'the card said: ' + said();
				return now('credits') === after + ' credits' ? null : 'the row says ' + now('credits');`, { shot: true }),
			step('credits: removed again', `
				const before = await balance(${JSON.stringify(p5.player_id)});
				const e = await tool('credits', 'Add or remove credits'); if (e) return e;
				[...card().querySelectorAll('.mg-size')].find((b) => b.dataset.choice === 'remove').click();
				set(card().querySelector('input[type=number]'), '25');
				set(card().querySelector('input[type=text]'), 'Page check remove ${stamp}');
				const e2 = await keep(${JSON.stringify(p5.display_name)}); if (e2) return e2;
				const after = await balance(${JSON.stringify(p5.player_id)});
				return after === before - 25 && after === Number(sessionStorage.getItem('pc.balance')) ? null : 'the balance went from ' + before + ' to ' + after;`)
		] : []),
		step('their orders', `
			const e = await tool('orders', 'Their orders'); if (e) return e;
			const rows = card().querySelectorAll('[data-act=order]');
			if (rows.length !== 1 || !/^Order /.test(rows[0].textContent)) return rows.length + ' orders listed';
			card().querySelector('.mg-card-back').click();
			return (await turned(${JSON.stringify(p5.display_name)})) ? null : 'Back did not return to the person';`, { shot: true }),

		...(admin ? [step('codes: generated on a card', `
			await close();
			$('#codes-tile').click();
			if (!(await until(() => title() === 'Redeem codes', 4000))) return 'the codes card did not open';
			if (!card().querySelector('[data-act=void]')) return 'Void a code is missing';
			const boxes = card().querySelectorAll('input[type=number]');
			set(boxes[0], '30'); set(boxes[1], '2');
			card().querySelector('.mg-card-save').click(); await quiet();
			if (!(await turned('New codes', 6000))) return 'no codes came back: ' + said();
			const codes = [...card().querySelectorAll('.code-item .code-value')].map((c) => c.textContent);
			if (codes.length !== 2) return codes.length + ' codes shown';
			sessionStorage.setItem('pc.codes', JSON.stringify(codes));
			return card().querySelector('.staff-codes button.btn-primary') ? null : 'no Print on the card';`, { shot: true }),
			step('codes: one voided', `
				card().querySelector('.mg-card-back').click();
				if (!(await until(() => title() === 'Redeem codes' && card().querySelector('[data-act=void]'), 4000))) return 'Back did not return to the codes card';
				await sleep(500);
				card().querySelector('[data-act=void]').click();
				if (!(await turned('Void a code'))) return 'Void a code did not open';
				set(card().querySelector('input[type=text]'), JSON.parse(sessionStorage.getItem('pc.codes'))[1]);
				card().querySelector('.mg-card-save').click(); await quiet();
				return (await until(() => /Code voided/.test(said()), 6000)) ? null : 'the card said: ' + said();`)
		] : [step('codes: not for plain staff', `
			await close();
			const { error } = await supabaseClient.rpc('tdc_generate_redeem_codes', { p_venue_id: venue(), p_credits: 30, p_quantity: 1 });
			return error && /Only owners and admins/.test(error.message) ? null : 'the database made one: ' + JSON.stringify(error);`, { expectError: true })]),
		step('a code redeemed on the player\'s card', `
			const e = await person(${JSON.stringify(p5.display_name)}); if (e) return e;
			const before = await balance(${JSON.stringify(p5.player_id)});
			const e2 = await tool('redeem', 'Redeem a code'); if (e2) return e2;
			set(card().querySelector('input[type=text]'), ${JSON.stringify(given)});
			const e3 = await keep(${JSON.stringify(p5.display_name)}); if (e3) return e3;
			const after = await balance(${JSON.stringify(p5.player_id)});
			if (after !== before + 30) return 'the balance went from ' + before + ' to ' + after;
			return /30 credits added\\. Balance: /.test(said()) && now('credits') === after + ' credits' ? null : 'the card said: ' + said();`, { shot: true }),
		step(admin ? 'a code of their own is refused' : 'a code already used is refused', `
			const before = await balance(${JSON.stringify(p5.player_id)});
			const e = await tool('redeem', 'Redeem a code'); if (e) return e;
			set(card().querySelector('input[type=text]'), ${admin ? "JSON.parse(sessionStorage.getItem('pc.codes'))[0]" : JSON.stringify(given)});
			const e2 = await refused(); if (e2) return e2;
			return (await balance(${JSON.stringify(p5.player_id)})) === before ? null : 'the balance changed on a refused code';`, { expectError: true }),

		step('a new walk-in: the search\'s own offer', `
			await close();
			if (!(await search($('#staff-search'), ${JSON.stringify(walker)}))) return 'the search did not answer';
			const offer = await until(() => $('#staff-search .pick-result.staff-offer'), 4000);
			if (!offer) return 'no walk-in offered under the results';
			offer.click();
			if (!(await until(() => title() === 'New walk-in', 4000))) return 'the offer opened ' + (title() || 'nothing');
			return card().querySelector('input[type=text]').value === ${JSON.stringify(walker)} ? null : 'the name typed is not on the card';`, { shot: true }),
		step('a new walk-in: with a passport, then their card', `
			const doc = card().querySelector('.staff-document');
			[...doc.querySelectorAll('.mg-size')].find((b) => b.dataset.choice === 'passport').click(); await sleep(500);
			set(doc.querySelector('.field:not([hidden]) input[type=text]'), ${JSON.stringify(passport)});
			if (!(await search(doc, 'South Afr'))) return 'the country search did not answer';
			const c = result(doc, 'South Africa'); if (!c) return 'South Africa is not among the countries';
			c.click(); await sleep(500);
			card().querySelector('.mg-card-save').click(); await quiet();
			if (!(await turned(${JSON.stringify(walker)}, 8000))) return 'their card did not open: ' + said();
			if (!/added\\. Verify their ID now/.test(said())) return 'the card said: ' + said();
			const link = row('link') ? now('link') : 'no link row';
			return now('verify') === 'Not verified' && link === ${JSON.stringify(admin ? 'No account' : 'no link row')} && !row('credits').disabled === ${admin} ? null : 'the rows say ' + now('verify') + ', ' + link;`, { shot: true }),
		step('verify: a wrong number refused in words', `
			const e = await tool('verify', 'Verify ID'); if (e) return e;
			const doc = card().querySelector('.staff-document');
			[...doc.querySelectorAll('.mg-size')].find((b) => b.dataset.choice === 'passport').click(); await sleep(500);
			set(doc.querySelector('.field:not([hidden]) input[type=text]'), 'X0000000');
			await search(doc, 'South Afr'); result(doc, 'South Africa').click(); await sleep(500);
			return await refused();`, { expectError: true, shot: true }),
		step('verify: the number on the document', `
			set(card().querySelector('.staff-document .field:not([hidden]) input[type=text]'), ${JSON.stringify(passport)});
			const e = await keep(${JSON.stringify(walker)}); if (e) return e;
			return now('verify') === 'Verified' && /is verified/.test(said()) ? null : 'the row says ' + now('verify') + '; the card: ' + said();`, { shot: true }),
		// Plain staff: no link row, and asked straight, the database refuses
		// (tdc_staff_link_account: an owner or admin only; audit B4, 8 Dec)
		...(admin ? [] : [step('link: not a staff member\'s', `
			if (row('link')) return 'the link row is offered to plain staff';
			const { data: w } = await supabaseClient.from('tbl_players').select('id').eq('display_name', ${JSON.stringify(walker)});
			if (!(w || []).length) return 'the walk-in is not to be found';
			const { error } = await supabaseClient.rpc('tdc_staff_link_account', { p_venue_id: venue(), p_walk_in_player_id: w[0].id, p_account_player_id: ${JSON.stringify(joins.player_id)} });
			return error && /^Only an owner or admin of this venue/.test(error.message) ? null : 'the database answered: ' + (error ? error.message : 'linked');`, { expectError: true })]),
		...(!admin ? [] : [step('link: the walk-in joins an account', `
			const e = await tool('link', 'Link to an account'); if (e) return e;
			if (!card().querySelector('.mg-card-save').hidden) return 'Save shows before the account is picked';
			if (!(await search(card(), ${JSON.stringify(joins.display_name)}))) return 'the account search did not answer';
			const r = result(card(), ${JSON.stringify(joins.display_name)}); if (!r) return 'the account is not among the results';
			r.click(); await sleep(600);
			if (card().querySelector('.mg-card-save').hidden) return 'no Save once the account is picked';
			const e2 = await keep(${JSON.stringify(joins.display_name)}); if (e2) return e2;
			if (!/^Linked\\./.test(said())) return 'the card said: ' + said();
			const { data } = await supabaseClient.from('tbl_players').select('id').eq('display_name', ${JSON.stringify(walker)});
			return (data || []).length ? 'the walk-in record is still there after the link' : null;`, { shot: true })]),
		step('close', `await close(); return null;`),

		...go('opened on a person', '/staff/?p=' + p5.player_id, 'dialog.mg-card[open] .mg-person-section[data-role=staff]'),
		...go('the old Verify page forwards', '/staff/verify/?player=' + p5.player_id, 'dialog.mg-card[open] .mg-person-section[data-role=staff]'),
		step('on the staff page, on that player', `return location.pathname === '/staff/' && title() === ${JSON.stringify(p5.display_name)} ? null : 'landed on ' + location.pathname + location.search + ', the card on ' + title();`),
		...go('the old Codes page forwards', '/staff/codes/', admin ? 'dialog.mg-card[open] .mg-card-save' : '#status-msg:not(:empty)'),
		admin ? step('to the codes card', `return location.pathname === '/staff/' && title() === 'Redeem codes' ? null : 'landed on ' + location.pathname + ', the card on ' + title();`)
			: step('to who may make them', `return location.pathname === '/staff/' && !card() && /Only owners and admins can make redeem codes/.test($('#status-msg').textContent) ? null : 'landed on ' + location.pathname + ', saying ' + $('#status-msg').textContent;`, { shot: true }),
		...go('the old Walk-in page forwards', '/staff/walk-in/', 'dialog.mg-card[open] .staff-document'),
		step('to the New walk-in card', `return location.pathname === '/staff/' && title() === 'New walk-in' ? null : 'landed on ' + location.pathname + ', the card on ' + title();`),
		...go('the old Link page forwards', '/staff/link/', '#staff-search input[type=search]'),
		...go('the old Credits page forwards', '/staff/credits/', '#staff-search input[type=search]'),
		...go('the old Products page forwards', '/staff/products/', '#shop-cats .shop-cat'),
		step('to the shop', `return location.pathname === '/shop/' ? null : 'landed on ' + location.pathname;`),

		...go('Top-ups', '/staff/top-ups/', '#waiting-list [data-act=top-up]'),
		step('a row opens its card', `
			const rows = $$('#waiting-list [data-act=top-up]');
			sessionStorage.setItem('pc.waiting', String(rows.length));
			rows[0].click();
			if (!(await until(() => title() === 'Top-up', 4000))) return 'the row opened ' + (title() || 'nothing');
			const confirm = card().querySelector('.staff-confirm');
			if (!confirm || !confirm.disabled) return 'Confirm payment is not waiting on Cash or Card';
			return card().querySelectorAll('.mg-size').length === 2 && /R50/.test(card().querySelector('.staff-pay').textContent) ? null : 'the card does not show what to charge and Cash, Card';`, { shot: true }),
		step('Cash, Confirm payment', `
			[...card().querySelectorAll('.mg-size')].find((b) => b.dataset.choice === 'cash').click();
			const confirm = card().querySelector('.staff-confirm');
			if (confirm.disabled) return 'Confirm payment stayed off after Cash';
			confirm.click(); await quiet();
			if (!(await until(() => !card(), 8000))) return 'the card stayed open: ' + said();
			if (!/50 credits added for /.test($('#status-msg').textContent)) return 'the page said: ' + $('#status-msg').textContent;
			await sleep(500);
			return $$('#waiting-list [data-act=top-up]').length === Number(sessionStorage.getItem('pc.waiting')) - 1 ? null : 'the request is still on the list';`, { shot: 'full' }),

		...go('Verifications', '/staff/verifications/', admin ? '#list [data-act=verification]' : '#status-msg'),
		...(admin ? [
			step('Active only: a row opens its card', `
				if (!$('#filter').checked) return 'Active only is off as the page opens';
				if ($$('#list .is-revoked').length) return 'a revoked verification shows with Active only on';
				sessionStorage.setItem('pc.active', String($$('#list [data-act=verification]').length));
				$('#list [data-act=verification]').click();
				if (!(await until(card, 4000))) return 'the row opened nothing';
				return card().querySelector('.mg-facts') && card().querySelector('.staff-revoke') ? null : 'the card has no facts or no Revoke';`, { shot: true }),
			step('Revoke needs a reason', `
				card().querySelector('.staff-revoke').click(); await sleep(400);
				return /reason/.test(said()) && card() ? null : 'revoked with no reason';`),
			step('revoked, and gone from Active only', `
				set(card().querySelector('input[type=text]'), 'Page check ${stamp}');
				card().querySelector('.staff-revoke').click(); await quiet();
				if (!(await until(() => !card(), 8000))) return 'the card stayed open: ' + said();
				await sleep(500);
				return $$('#list [data-act=verification]').length === Number(sessionStorage.getItem('pc.active')) - 1 ? null : 'the row is still listed';`),
			step('Active only off: the revoked ones too', `
				$('#filter').click(); await quiet(); await sleep(400);
				return $$('#list .is-revoked').length ? null : 'no revoked verification shows with Active only off';`, { shot: 'full' })
		] : [
			step('owners and admins only', `return /Only owners and admins/.test($('#status-msg').textContent) && !$('#list [data-act]') ? null : 'the page says: ' + $('#status-msg').textContent;`, { expectError: true })
		])
	];
};

export default {
	db: 'local',
	as: ['venue-owner', 'staff', 'player', 'signed-out'],
	path: '/staff/',
	ready: '!document.getElementById("staff-area").hidden || !!document.getElementById("status-msg").textContent || !!document.querySelector("dialog[open]")',
	steps: (seed, visitor, width) => {
		if (visitor === 'player') return [{ name: 'not staff', eval: '/venue staff only/.test(document.getElementById("status-msg").textContent) && document.getElementById("staff-area").hidden ? null : "the page says: " + document.getElementById("status-msg").textContent', expectError: true, shot: true }];
		if (visitor === 'signed-out') return [{ name: 'asked to sign in', eval: 'document.getElementById("staff-area").hidden ? null : "the staff tools are shown to somebody signed out"', shot: true }];
		return works(seed, visitor, width);
	}
};
