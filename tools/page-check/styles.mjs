// A page's computed styles, the last commit's build against the current one,
// for every element a stylesheet's rules reach (docs/systems/tests.md, "Before
// and after"): the exact proof that moving styles (into stylesheets/parts.css,
// docs/design/in-place-editing.md §4 step 4) changed nothing. Exact where a
// screenshot cannot be: a page whose own content moves between runs (the
// outstanding page) compares by its styles, not its pixels.
//
//   node tools/page-check/styles.mjs <path> --site <the last commit's _site>
//        [--css src/stylesheets/parts.css] [--state <name>]
//
// Every selector in the stylesheet (comments, at-rules' own lines, and states
// such as :hover and ::before left out) is matched on the page as each build
// draws it, at 1280px with less motion on (so the site's drifting light stands
// still); each element so reached, found by its place in the page, is compared
// property by property, moving properties (transform, opacity, animations)
// left out. Prints the differences and their count; exits 1 when there are any.
// --state starts both from tools/page-check/states/<name>.json (the create
// sandbox under way, say), so the parts that show only then are compared too.
// Signed out, no database. No packages.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serveSite, launchChrome, readState, storageScript, sleep } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const path = args.find((a) => a.startsWith('/'));
const before = opt('site', null);
if (!path || !before) {
	console.error('Usage: node tools/page-check/styles.mjs <path> --site <the last commit\'s _site> [--css src/stylesheets/parts.css] [--state <name>]');
	process.exit(2);
}
const state = opt('state', null) ? readState(opt('state', null)) : null;
const css = readFileSync(join(ROOT, opt('css', 'src/stylesheets/parts.css')), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const selectors = new Set();
for (const m of css.matchAll(/([^{}]+)\{/g)) {
	const prelude = m[1].trim();
	if (!prelude || prelude.startsWith('@') || /^(from|to|\d+%)/.test(prelude)) continue;
	for (let part of prelude.split(/,(?![^(]*\))/)) {
		part = part.trim().replace(/::?(before|after|placeholder|marker|selection|backdrop|-webkit-[\w-]+)\b.*$/, '')
			.replace(/:(hover|focus-visible|focus-within|focus|active|checked|disabled|first-of-type|last-child)\b/g, '');
		if (part) selectors.add(part);
	}
}
const MOVING = /^(transform|opacity|stroke-dashoffset|stroke-dasharray|offset-distance|rotate|translate|scale|animation|transition|will-change)/;
const collect = `(() => {
	const els = new Set();
	for (const sel of ${JSON.stringify([...selectors])}) { try { document.querySelectorAll(sel).forEach((e) => els.add(e)); } catch (e) {} }
	const placeOf = (el) => { const p = []; for (let e = el; e && e !== document.documentElement; e = e.parentElement) p.unshift(e.tagName + ':' + (e.parentElement ? [...e.parentElement.children].indexOf(e) : 0)); return p.join('/'); };
	const out = {};
	for (const el of els) {
		const cs = getComputedStyle(el), o = {};
		for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]);
		out[placeOf(el) + ' .' + [...el.classList].join('.')] = o;
	}
	return JSON.stringify(out);
})()`;

let a, b, chrome, diffs = 0, count = 0;
try {
	a = await serveSite({ dir: before });
	b = await serveSite({ build: false });
	chrome = await launchChrome();
	const grab = async (base) => {
		const { targetId } = await chrome.cdp.send('Target.createTarget', { url: 'about:blank' });
		const { sessionId } = await chrome.cdp.send('Target.attachToTarget', { targetId, flatten: true });
		const send = (m, p) => chrome.cdp.send(m, p, sessionId);
		await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
		await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
		await send('Page.enable', {});
		if (state) await send('Page.addScriptToEvaluateOnNewDocument', { source: storageScript(base, state) });
		await send('Page.navigate', { url: base + path });
		await sleep(4000);   // drawn and settled
		const r = await send('Runtime.evaluate', { expression: collect, returnByValue: true });
		await chrome.cdp.send('Target.closeTarget', { targetId });
		if (r.exceptionDetails) throw new Error('in the page: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
		return JSON.parse(r.result.value);
	};
	const was = await grab(a.url), now = await grab(b.url);
	const keys = new Set([...Object.keys(was), ...Object.keys(now)]);
	count = keys.size;
	for (const k of keys) {
		if (!was[k] || !now[k]) { console.log('ONLY ' + (was[k] ? 'BEFORE' : 'AFTER') + ': ' + k); diffs++; continue; }
		for (const p of Object.keys(was[k])) {
			if (MOVING.test(p) || was[k][p] === now[k][p]) continue;
			if (diffs < 40) console.log(k + '  ' + p + ': ' + was[k][p] + '  ->  ' + now[k][p]);
			diffs++;
		}
	}
} finally {
	if (chrome) await chrome.close();
	if (a) await a.close();
	if (b) await b.close();
}
console.log((diffs ? 'DIFFER: ' : 'SAME: ') + path + (state ? ' (' + opt('state', '') + ')' : '') + ', ' + count + ' elements reached by ' + selectors.size + ' selectors, ' + diffs + ' differences in computed style');
process.exit(diffs ? 1 : 0);
