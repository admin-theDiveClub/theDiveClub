// The table's sliders (/sandbox/table/; UV, 10 Dec): the site's table lying
// across the card with its markings, and a slider for each of its tunables
// under it. Checks the table fills the card's width, every slider is drawn
// with its min and max, moving one changes the table's setting at once, and a
// slider held shows its hint. Pictures in both themes. Signed out; nothing
// reaches a database.
//
//   node tools/page-check/check.mjs table-tune [--engine webkit]

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
`;
const js = (body) => '(async () => {' + H + body + '})()';

export default {
	path: '/sandbox/table/',
	as: ['signed-out'],
	ready: '!!document.querySelector("#hero-stage .sport-icon.pt-table") && document.querySelectorAll(".ts-cell").length > 0',
	steps: [
		{ name: 'the table across the card, with its markings', wait: 800, eval: js(`
			const st = $('#hero-stage'), bed = st.heroBed;
			if (!bed) return 'the table has not said where its cloth is';
			if (!bed.land) return 'the table is not lying across the card';
			const w = st.getBoundingClientRect().width, card = $('.table-tune'), cs = getComputedStyle(card);
			const inner = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
			if (Math.abs(w - inner) > 1) return 'the stage is ' + w + 'px of the card\\'s ' + inner + 'px';
			if (bed.right - bed.left < w * 0.75) return 'the cloth is only ' + (bed.right - bed.left) + 'px of ' + w + 'px';
			const dot = $('#hero-stage .si-dot');
			if (!dot || getComputedStyle(dot).display === 'none') return 'no markings on the cloth';
			return null;
		`), shot: true },
		{ name: 'nine sliders, each with its min and max', eval: js(`
			const cells = $$('.ts-cell');
			if (cells.length !== 9) return cells.length + ' sliders';
			for (const c of cells) {
				const r = c.querySelector('input[type=range]'), ends = c.querySelectorAll('.ts-ends span');
				if (!r || ends.length !== 2) return 'a slider without its groove or ends';
				if (Number(ends[0].textContent) !== Number(r.min) || Number(ends[1].textContent) !== Number(r.max)) return c.querySelector('.ts-label').textContent + ': its ends read ' + ends[0].textContent + ' and ' + ends[1].textContent;
				if (r.getBoundingClientRect().height < 10) return 'a slider has no height';
			}
			return null;
		`) },
		{ name: "every slider starts at the table's own value", eval: js(`
			for (const r of $$('.ts-range')) { const k = r.id.slice(3); if (Math.abs(Number(r.value) - TDCPoolSim.P[k]) > 1e-9) return k + ' shows ' + r.value + ', the table has ' + TDCPoolSim.P[k]; }
			return null;
		`) },
		{ name: 'moving Cushion speed loss changes the table at once', eval: js(`
			const r = $('#ts-ks'), out = r.closest('.ts-cell').querySelector('.ts-value');
			r.value = '0.3'; r.dispatchEvent(new Event('input', { bubbles: true }));
			if (TDCPoolSim.P.ks !== 0.3) return 'the table has ' + TDCPoolSim.P.ks;
			if (out.textContent !== '0.30') return 'the value reads ' + out.textContent;
			r.value = '0.5'; r.dispatchEvent(new Event('input', { bubbles: true }));
			return TDCPoolSim.P.ks === 0.5 ? null : 'not put back';
		`) },
		{ name: 'a slider held shows its hint', eval: js(`
			const r = $('#ts-cs'), cell = r.closest('.ts-cell'), hint = cell.querySelector('.ts-hint');
			r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
			await sleep(300);
			const s = getComputedStyle(hint);
			if (s.visibility !== 'visible' || Number(s.opacity) < 0.9) return 'the hint is not shown';
			const hr = hint.getBoundingClientRect();
			if (hr.left < 0 || hr.right > innerWidth) return 'the hint runs off the screen';
			return null;
		`), shot: true },
		{ name: 'let go: the hint goes', eval: js(`
			const r = $('#ts-cs'), hint = r.closest('.ts-cell').querySelector('.ts-hint');
			r.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
			await sleep(300);
			return getComputedStyle(hint).visibility === 'hidden' ? null : 'the hint stays';
		`) },
		{ name: 'the light theme', eval: js(`document.documentElement.dataset.theme = 'light'; await sleep(600); return null;`), shot: true },
		{ name: 'a hint in the light theme', eval: js(`
			const r = $('#ts-sw');
			r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
			await sleep(300);
			return null;
		`), shot: true },
		{ name: 'back to dark', eval: js(`$('#ts-sw').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); delete document.documentElement.dataset.theme; return null;`) }
	]
};
