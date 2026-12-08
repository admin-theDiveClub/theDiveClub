// The shop changed in place, and pricing on the Add credits card (docs/design/
// new-ui.md §6, P7), on the local copy's shop (The Dive Club; seed.mjs: Page
// check cola in the first category, Page check chalk in the second):
//   venue-owner  every category with its handle and a + after the last; a
//                category moved a place by its handle and put back (read from
//                the database each time); a category added, renamed on its
//                sheet's Owner section and deleted while empty; a product
//                added from a category's Owner section (its card then opens
//                in the sheet), its Details kept on Save, taken out of the
//                shop by the switch (kept at once) and seen so on the list,
//                its Picture card opened. Then the Add credits card: Pricing,
//                a discount step added and moved along the slider, the price
//                of a credit changed, Save; the card reads again and shows
//                the step's tick; then all of it put back as it was.
//   staff        a plain staff member: nothing of the owner's (no handles, no
//                +, no Owner section, no Pricing).
//   player       the same, and a product goes into their cart as before.
//   signed out   the shop, nothing of the owner's.
// Every write is checked in the database from the page (tdc_staff_shop,
// tdc_credit_prices). What it leaves: one product a run, out of the shop
// ("Page check tea <stamp>": the site has no deleting of a product).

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
const save = async () => { card().querySelector('.mg-card-save').click(); await quiet(); return (await until(() => !card(), 8000)) ? null : 'the card stayed open: ' + said(); };
const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const sheet = () => $('dialog.shop-sheet[open]');
const shut = async () => { await close(); if (sheet()) sheet().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600); };
const venue = async () => (await supabaseClient.rpc('tdc_shop', { p_venue_id: null })).data.venue_id;
const all = async () => { const { data, error } = await supabaseClient.rpc('tdc_staff_shop', { p_venue_id: await venue() }); if (error) throw new Error(error.message); return data; };
const names = async () => (await all()).categories.map((c) => c.name);
const shown = () => $$('#shop-cats .shop-cat:not(.shop-cat-add) .shop-cat-name').map((n) => n.textContent);
const openCat = async (name) => { await shut(); const b = $$('#shop-cats .shop-cat:not(.shop-cat-add)').find((c) => c.querySelector('.shop-cat-name').textContent === name); if (!b) return 'no category called ' + name; b.click(); return (await until(sheet, 3000)) ? null : 'the sheet did not open for ' + name; };
const ownerRow = (key) => sheet().querySelector('.shop-owner .mg-person-row[data-act=' + key + ']');
const cc = () => $('dialog.cc[open]:not(.mg-card):not(.shop-sheet):not(.shop-cart)');
const prices = async () => { const { data, error } = await supabaseClient.rpc('tdc_credit_prices', { p_venue_id: await venue() }); if (error) throw new Error(error.message); return data; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const owner = (stamp) => [
	{ name: 'the shop', expect: '#shop-cats .shop-cat-box', shot: 'full' },
	step('every category, a handle each, a + after the last', `
		const want = await names();
		if (JSON.stringify(shown()) !== JSON.stringify(want)) return 'the page shows ' + shown().join(', ') + '; the database holds ' + want.join(', ');
		if ($$('#shop-cats .shop-cat-handle').length !== want.length) return $$('#shop-cats .shop-cat-handle').length + ' handles for ' + want.length + ' categories';
		return $('#shop-cats > :last-child').classList.contains('shop-cat-add') ? null : 'no + after the last category';`),
	step('a category moved a place by its handle', `
		const before = await names();
		$$('#shop-cats .shop-cat-handle')[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		await quiet();
		const want = [before[1], before[0], ...before.slice(2)];
		if (!(await until(async () => JSON.stringify(await names()) === JSON.stringify(want)))) return 'the database holds ' + (await names()).join(', ');
		return JSON.stringify(shown()) === JSON.stringify(want) ? null : 'the page shows ' + shown().join(', ');`, { shot: { of: '#shop-cats' } }),
	step('and put back', `
		const before = await names();
		$$('#shop-cats .shop-cat-handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
		await quiet();
		const want = [before[1], before[0], ...before.slice(2)];
		return (await until(async () => JSON.stringify(await names()) === JSON.stringify(want))) && JSON.stringify(shown()) === JSON.stringify(want) ? null : 'the page shows ' + shown().join(', ');`),

	step('a category added with the +', `
		$('#shop-cats .shop-cat-add').click();
		if (!(await until(card, 3000)) || title() !== 'New category') return 'the + opened ' + (title() || 'nothing');
		card().querySelector('.mg-card-save').click(); await sleep(400);
		if (!card() || !/Give the category a name/.test(said())) return 'an empty name was not refused: ' + said();
		set(card().querySelector('input'), 'Extras ${stamp}');
		const e = await save(); if (e) return e;
		return (await names()).includes('Extras ${stamp}') && shown().includes('Extras ${stamp}') ? null : 'the new category is not on the page';`),
	step('its sheet: nothing yet, and the Owner section', `
		const e = await openCat('Extras ${stamp}'); if (e) return e;
		if (!/No products yet/.test(sheet().textContent)) return 'the empty category does not say so';
		return ownerRow('name') && ownerRow('add-product') && sheet().querySelector('.shop-owner-delete') ? null : 'the Owner section is missing a part';`, { shot: true }),
	step('renamed', `
		ownerRow('name').click();
		if (!(await until(card, 3000)) || title() !== 'Category') return 'Name opened ' + (title() || 'nothing');
		set(card().querySelector('input'), 'Sundries ${stamp}');
		const e = await save(); if (e) return e;
		if (!(await names()).includes('Sundries ${stamp}')) return 'the database holds ' + (await names()).join(', ');
		return sheet() && sheet().querySelector('h2').textContent === 'Sundries ${stamp}' ? null : 'the sheet is headed ' + (sheet() ? sheet().querySelector('h2').textContent : 'nothing');`),
	step('deleted while empty', `
		sheet().querySelector('.shop-owner-delete').click(); await quiet();
		if (!(await until(async () => !(await names()).includes('Sundries ${stamp}')))) return 'the category is still in the database: ' + sheet().querySelector('.status').textContent;
		await sleep(600);
		return sheet() ? 'the sheet stayed open on a category that is gone' : shown().includes('Sundries ${stamp}') ? 'the category is still on the page' : null;`),

	step('a category\'s list, and a product added', `
		const first = (await names())[0];
		const e = await openCat(first); if (e) return e;
		if (!sheet().querySelector('.shop-item')) return first + ' lists no products';
		ownerRow('add-product').click();
		if (!(await until(card, 3000)) || title() !== 'New product') return 'Add a product opened ' + (title() || 'nothing');
		const boxes = card().querySelectorAll('input');
		set(boxes[0], 'Page check tea ${stamp}'); set(boxes[1], '15');
		if (!/R15 at today/.test(card().textContent)) return 'the rand is not shown beside the price: ' + card().querySelector('.hint').textContent;`, { shot: true }),
	step('kept, and its card opens in the sheet', `
		const e = await save(); if (e) return e;
		const p = (await all()).categories.flatMap((c) => c.products).find((x) => x.name === 'Page check tea ${stamp}');
		if (!p || p.price_credits !== 15 || p.collect !== 'bar' || !p.active) return 'the database holds ' + JSON.stringify(p);
		if (!(await until(() => sheet() && sheet().querySelector('.shop-prod-name') && sheet().querySelector('.shop-prod-name').textContent === 'Page check tea ${stamp}', 4000))) return 'the new product\\'s card did not open';
		return ownerRow('details') && ownerRow('picture') && sheet().querySelector('.shop-owner-switch input') ? null : 'the product\\'s Owner section is missing a part';`, { wait: 500, shot: true }),
	step('Details kept on Save', `
		ownerRow('details').click();
		if (!(await until(card, 3000)) || title() !== 'Product') return 'Details opened ' + (title() || 'nothing');
		set(card().querySelectorAll('input')[1], '18');
		[...card().querySelectorAll('.mg-size')].find((b) => b.dataset.choice === 'collect').click();
		const e = await save(); if (e) return e;
		const p = (await all()).categories.flatMap((c) => c.products).find((x) => x.name === 'Page check tea ${stamp}');
		if (p.price_credits !== 18 || p.collect !== 'collect') return 'the database holds ' + JSON.stringify(p);
		return /18 credits/.test(sheet().querySelector('.shop-prod-price').textContent) ? null : 'the card says ' + sheet().querySelector('.shop-prod-price').textContent;`),
	step('Picture: its card', `
		ownerRow('picture').click();
		if (!(await until(card, 3000)) || title() !== 'Picture') return 'Picture opened ' + (title() || 'nothing');
		return card().querySelector('.shop-card-pic') ? null : 'the picture is not shown on its card';`, { shot: true }),
	step('out of the shop, at once', `
		await close();
		sheet().querySelector('.shop-owner-switch input').click(); await quiet();
		const off = async () => { const p = (await all()).categories.flatMap((c) => c.products).find((x) => x.name === 'Page check tea ${stamp}'); return p && p.active === false; };
		if (!(await until(off))) return 'the product is still in the shop: ' + sheet().querySelector('.status').textContent;
		await sleep(500);
		if (sheet().querySelector('.shop-prod-go')) return 'a product out of the shop still offers Add to cart';
		return /Not in the shop/.test(sheet().textContent) ? null : 'the card does not say it is out of the shop';`, { shot: true }),
	step('seen so on its category\'s list', `
		sheet().querySelector('.cc-icon[aria-label=Back]').click(); await sleep(800);
		const row = [...sheet().querySelectorAll('.shop-item')].find((b) => /Page check tea ${stamp}/.test(b.textContent));
		return row && row.classList.contains('is-off') && /Not in the shop/.test(row.textContent) ? null : 'the list does not mark it';`, { shot: true }),
	step('close the sheet', `await shut(); return null;`),

	step('Add credits: Pricing for the owner', `
		TDCCredits.open();
		if (!(await until(() => cc() && !cc().querySelector('.cc-pricing-open').hidden, 6000))) return 'no Pricing on the Add credits card';
		cc().querySelector('.cc-pricing-open').click(); await sleep(800);
		if (cc().querySelector('h2').textContent !== 'Pricing') return 'the card is headed ' + cc().querySelector('h2').textContent;
		const p = await prices();
		return cc().querySelector('#cc-p-rand').value === (p.cents_per_credit / 100).toFixed(2) && cc().querySelector('#cc-p-max').value === String(p.max_credits) ? null : 'Pricing does not open on what is set';`, { shot: true }),
	step('a discount step added and moved along the slider', `
		const before = await prices();
		sessionStorage.setItem('pc.prices', JSON.stringify(before));
		const had = cc().querySelectorAll('.cc-p-handle').length;
		cc().querySelector('.cc-p-add').click(); await sleep(500);
		const handles = cc().querySelectorAll('.cc-p-handle');
		if (handles.length !== had + 1) return handles.length + ' ticks after adding one to ' + had;
		const last = () => [...cc().querySelectorAll('.cc-p-handle')].pop();
		const at = Number(last().getAttribute('aria-valuenow'));
		last().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		if (Number(last().getAttribute('aria-valuenow')) !== at + before.step_credits) return 'the tick stands at ' + last().getAttribute('aria-valuenow') + ' after one step from ' + at;
		set([...cc().querySelectorAll('.cc-p-tier input')].pop(), '12');
		return /12% off/.test(last().textContent) ? null : 'the tick says ' + last().textContent;`, { shot: true }),
	step('the price of a credit changed, and Save', `
		const before = JSON.parse(sessionStorage.getItem('pc.prices'));
		const at = Number([...cc().querySelectorAll('.cc-p-handle')].pop().getAttribute('aria-valuenow'));
		set(cc().querySelector('#cc-p-rand'), '1.50');
		cc().querySelector('.cc-p-save').click(); await quiet();
		if (!(await until(() => cc().querySelector('h2').textContent === 'Add credits', 6000))) return 'the card stayed on Pricing: ' + cc().querySelector('.status').textContent;
		const p = await prices();
		if (p.cents_per_credit !== 150) return 'a credit costs ' + p.cents_per_credit + ' cents in the database';
		if (!(p.tiers || []).some((t) => t.at === at && t.pct === 12)) return 'the database holds ' + JSON.stringify(p.tiers);
		if (!$$('.cc-ticks:not(.cc-p-track) .cc-tick').some((t) => /12% off/.test(t.textContent))) return 'the amount\\'s slider shows no tick for the new step';
		return /R.150/.test(cc().querySelector('.cc-price').textContent) ? null : '100 credits are priced ' + cc().querySelector('.cc-price').textContent;`, { wait: 500, shot: true }),
	step('a step that does not fit is refused in words', `
		cc().querySelector('.cc-pricing-open').click(); await sleep(800);
		set(cc().querySelector('#cc-p-step'), '7');
		cc().querySelector('.cc-p-save').click(); await quiet(); await sleep(400);
		const words = cc().querySelector('.status').textContent;
		return cc().querySelector('h2').textContent === 'Pricing' && words ? null : 'a step of 7 on 10 to 1000 was kept';`, { expectError: true }),
	step('put back as it was', `
		const before = JSON.parse(sessionStorage.getItem('pc.prices'));
		set(cc().querySelector('#cc-p-step'), String(before.step_credits));
		set(cc().querySelector('#cc-p-rand'), (before.cents_per_credit / 100).toFixed(2));
		while (cc().querySelectorAll('.cc-p-tier').length > (before.tiers || []).length) { [...cc().querySelectorAll('.cc-p-cross')].pop().click(); await sleep(450); }
		cc().querySelector('.cc-p-save').click(); await quiet();
		if (!(await until(() => cc().querySelector('h2').textContent === 'Add credits', 6000))) return 'the card stayed on Pricing: ' + cc().querySelector('.status').textContent;
		const p = await prices();
		return p.cents_per_credit === before.cents_per_credit && JSON.stringify(p.tiers || []) === JSON.stringify(before.tiers || []) && p.step_credits === before.step_credits ? null : 'the database holds ' + JSON.stringify(p);`),
	step('close the card', `cc().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600); return null;`)
];

const plain = (visitor) => [
	{ name: 'the shop', expect: '#shop-cats .shop-cat', shot: 'full' },
	step('nothing of the owner\'s on the page', `
		if ($('#shop-cats .shop-cat-handle') || $('#shop-cats .shop-cat-add') || $('#shop-cats .shop-cat-box')) return 'the owner\\'s handles or + are shown';
		return shown().length >= 2 ? null : shown().length + ' categories on sale';`),
	step('nor on a sheet', `
		const b = $$('#shop-cats .shop-cat').find((c) => c.querySelector('.shop-cat-name'));
		b.click();
		if (!(await until(sheet, 3000))) return 'the sheet did not open';
		await sleep(700);
		if (sheet().querySelector('.shop-owner')) return 'an Owner section is shown';
		if (/Not in the shop/.test(sheet().textContent)) return 'a product out of the shop is shown';
		const item = sheet().querySelector('.shop-item'); if (item) { item.click(); await sleep(800); }
		return sheet().querySelector('.shop-owner') ? 'an Owner section is shown on a product' : sheet().querySelector('.shop-prod-go') ? null : 'no Add to cart on a product';`, { shot: true }),
	...(visitor === 'signed-out' ? [] : [
		step('a product into the cart', `
			sheet().querySelector('.shop-prod-go').click(); await quiet();
			return (await until(() => !$('#shop-cartbar').hidden, 5000)) ? null : 'the cart bar did not show: ' + sheet().querySelector('.status').textContent;`),
		step('and out again', `
			await shut();
			$('#shop-cartbar').click(); await sleep(900);
			const cart = $('dialog.shop-cart[open]'); if (!cart) return 'the cart did not open';
			cart.querySelector('.shop-step').click(); await quiet();
			if (!(await until(() => $('#shop-cartbar').hidden, 5000))) return 'the cart still holds something';
			cart.querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600); return null;`),
		step('Add credits: no Pricing', `
			TDCCredits.open();
			if (!(await until(() => cc() && cc().querySelector('.cc-price').textContent, 6000))) return 'the Add credits card did not show a price';
			const shows = !cc().querySelector('.cc-pricing-open').hidden;
			cc().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(600);
			return shows ? 'Pricing is offered to somebody who may not set it' : null;`, { shot: true })
	]),
	step('close', `await shut(); return null;`)
];

export default {
	db: 'local',
	dialogs: true,
	as: ['venue-owner', 'staff', 'player', 'signed-out'],
	path: '/shop/',
	ready: 'document.querySelectorAll("#shop-cats > *").length > 0',
	steps: (seed, visitor, width) => (visitor === 'venue-owner' ? owner(String(Date.now() % 1000000) + '-' + width) : plain(visitor))
};
