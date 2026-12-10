// The page check (docs/design/in-place-editing.md §4, step 6; docs/systems/
// tests.md, "A page against the local copy"): a fresh build of the site opened
// in headless Chrome at each width, as each kind of visitor, every step of the
// page's list pressed in turn. It fails on any console error, any uncaught
// exception, any failed request the browser reports as an error, and any
// "TDC (Error)" shown on the page, unless a step says it expects one.
//
//   node tools/page-check/check.mjs <page> [--as director,owner,venue-owner,staff,player,player<N>,signed-out]
//        [--widths 420,1280] [--no-build] [--still] [--site <built site>] [--engine webkit]
//        [--state <name>]   a state for every visitor (light: the light theme), pictures to <page>-<name>/
//
// <page> is a file in tools/page-check/pages/ (its header says what it covers).
// Screenshots go to private-data/page-check/<page>/ (git ignores it), one per
// visitor and width, and one per step that asks for it. A page on the local
// database needs the local Supabase running and node tools/page-check/seed.mjs
// run since the last db reset. Chrome and the site's server are stopped at the
// end whatever happens.
//
// A step is { name, click: selector } (scrolled into view, then clicked),
// { name, expect: selector } (waits up to 5s for it to be shown),
// { name, eval: 'js' } (awaited; a string returned is a failure, saying why),
// { name, goto: path } (another address, opened as the first was),
// { name, eval: 'js', leaves: true } (the step ends by moving the page to
// another address, which is waited for before the next step),
// { name, shot: true } (shot: 'full' for the whole page; shot: { of: selector }
// for one element alone, wherever on the page it is, without scrolling to
// it; the browser resizes its window to take such a picture),
// { name, window: [width, height] } (the window made that size, [1, 1] for a
// desktop window with no room for a moment; window: 'back' gives the run's
// own size again),
// { name, wait: ms }, { name, dump: 'js' } (what it returns, an object,
// kept as JSON beside the screenshots: an element's computed styles, say, for
// compare.mjs to hold exactly between two runs),
// { name, keep: 'key', from: 'js' } (what it returns is kept under the key and
// handed to every later run's path(seed, visitor, width, kept) and
// steps(seed, visitor, width, kept): a match one visitor makes, opened by the next);
// any step may add expectError: true. A page file's state: '<name>' starts the
// page from tools/page-check/states/<name>.json (browser storage set before it
// loads). A page file's allow: [pattern, …] names
// errors that page shows on purpose (an error path being checked): each is
// listed as expected, and a step should check that it showed. A page file's
// dialogs: true answers the page's own questions, which would otherwise stop
// it: confirm says yes (no while sessionStorage 'pc.confirm' is 'no'), prompt
// answers the next of sessionStorage 'pc.prompt' (a JSON list; none left,
// Cancel), alert is noted; every question is kept in sessionStorage
// 'pc.dialogs' (a JSON list of "kind: text") for a step to check. Kept in
// sessionStorage so a page that reloads itself keeps them.
//
// --still: the phone's "less motion" on and every fade waited for, so two runs'
// screenshots compare (compare.mjs). --site <folder>: serve a site already
// built elsewhere (the last commit's, for the screenshots from before a change;
// docs/systems/tests.md says how) and build nothing. --engine webkit: the same
// run in WebKit, an iPhone's engine, in place of Chrome (webkit.mjs; its
// pictures go to private-data/page-check/<page>-webkit/).

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, OUT, serveSite, launchChrome, readSeed, readState, storageScript, localEnv, sleep } from './lib.mjs';

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.match(/^--(as|widths|site|engine|state)$/));
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
if (!name) {
	console.error('Usage: node tools/page-check/check.mjs <page> [--as director,player,signed-out] [--widths 420,1280] [--no-build]');
	process.exit(2);
}
const spec = (await import(pathToFileURL(join(ROOT, 'tools', 'page-check', 'pages', name + '.mjs')).href)).default;
const visitors = (opt('as') || (spec.as || ['signed-out']).join(',')).split(',');
const widths = opt('widths', '420,1280').split(',').map(Number);
if (spec.db !== 'local' && visitors.some((v) => v !== 'signed-out')) {
	console.error('Signing in works on the local copy only: ' + name + ' does not say db: \'local\'.');
	process.exit(2);
}
const seed = spec.db === 'local' ? readSeed() : null;
const kept = {};   // a step's keep: what one run made, for the runs after it
const env = spec.db === 'local' ? localEnv() : null;
// Not served on the local copy (npx supabase start runs no edge functions), so
// a call to one fails there by design: listed as a note, tested on the live
// site instead. Today: device-login, the signed-out page's sign-in QR.
const LOCAL_GAPS = [/\/functions\/v1\//, /Edge Function returned a non-2xx status code/];
// The page's questions answered (a page file's dialogs: true, above)
const DIALOGS = `(() => {
	const log = (kind, text) => { try { const l = JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]'); l.push(kind + ': ' + text); sessionStorage.setItem('pc.dialogs', JSON.stringify(l)); } catch (e) {} };
	window.confirm = (t) => { log('confirm', t); return sessionStorage.getItem('pc.confirm') !== 'no'; };
	window.prompt = (t) => { log('prompt', t); try { const a = JSON.parse(sessionStorage.getItem('pc.prompt') || '[]'); const v = a.shift(); sessionStorage.setItem('pc.prompt', JSON.stringify(a)); return v == null ? null : String(v); } catch (e) { return null; } };
	window.alert = (t) => log('alert', t);
})();`;
const engine = opt('engine', 'chrome');
if (engine !== 'chrome' && engine !== 'webkit') {
	console.error('--engine is chrome (the default) or webkit, not ' + engine + '.');
	process.exit(2);
}
const shots = join(OUT, name + (engine === 'webkit' ? '-webkit' : '') + (opt('state', null) ? '-' + opt('state', null) : ''));
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const problems = [];   // { visitor, width, step, kind, text }
const notes = [];
let site, chrome;
try {
	site = await serveSite({ build: !args.includes('--no-build'), dir: opt('site', null) });
	chrome = engine === 'webkit' ? await (await import('./webkit.mjs')).launchWebkit() : await launchChrome();
	const { cdp } = chrome;
	// A visitor listed twice (a story told in turns) keeps each turn's pictures:
	// the second turn's are named <visitor>-2-…, so the first's are not written over
	const turns = {};
	for (const visitor of visitors) {
		turns[visitor] = (turns[visitor] || 0) + 1;
		for (const width of widths) await run(cdp, visitor, width, turns[visitor]);
	}
} catch (e) {
	problems.push({ visitor: '-', width: '-', step: 'setup', kind: 'error', text: e.message });
} finally {
	if (chrome) await chrome.close();
	if (site) await site.close();
}

const ran = visitors.length * widths.length;
if (notes.length) {
	console.log('\nNotes (warnings, not failures):');
	for (const n of notes) console.log('  ' + n);
}
if (problems.length) {
	console.log('\nFAILED: ' + problems.length + ' problem(s) on ' + name + (engine === 'webkit' ? ' in WebKit' : '') + ':');
	for (const p of problems) console.log('  [' + p.visitor + ' ' + p.width + 'px] ' + p.step + ': ' + p.kind + ': ' + p.text);
	console.log('\nScreenshots: ' + shots);
	process.exit(1);
}
console.log('\nPASSED: ' + name + (engine === 'webkit' ? ' in WebKit' : '') + ', ' + ran + ' run(s) (' + visitors.join(', ') + ' at ' + widths.join(', ') + 'px), no errors. Screenshots: ' + shots);

// A console argument in words: a value as it is, an Error by its message, an
// object by its first properties (as the console would preview it)
function argText(a) {
	if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
	if (a.subtype === 'error') return (a.description || '').split('\n')[0];
	if (a.preview && a.preview.properties) return '{ ' + a.preview.properties.map((p) => p.name + ': ' + p.value).join(', ') + (a.preview.overflow ? ', …' : '') + ' }';
	return a.description || a.type;
}

async function run(cdp, visitor, width, turn = 1) {
	const pic = visitor + (turn > 1 ? '-' + turn : '') + '-' + width;
	const ctx = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
	const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
	const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
	const send = (m, p) => cdp.send(m, p, sessionId);
	let step = 'load';
	let expectError = false;
	// WebKit with no screen refuses the wake lock, so a TV page says its own
	// line about it: the test browser's doing, listed as expected, not failed
	const allowed = (spec.allow || []).concat(engine === 'webkit' ? ['the screen is not being kept awake \\(Permission was denied\\)'] : []).map((p) => new RegExp(p));
	const problem = (kind, text) => {
		if (expectError) return;
		if (allowed.some((re) => re.test(text))) { notes.push('[' + visitor + ' ' + width + 'px] ' + step + ': expected: ' + text.slice(0, 160)); return; }
		if (env && LOCAL_GAPS.some((re) => re.test(text))) { notes.push('[' + visitor + ' ' + width + 'px] ' + step + ': not served locally: ' + text.slice(0, 160)); return; }
		problems.push({ visitor, width, step, kind, text });
	};
	cdp.on('Runtime.exceptionThrown', (p, s) => {
		if (s !== sessionId) return;
		const d = p.exceptionDetails;
		problem('exception', (d.exception && d.exception.description || d.text).split('\n').slice(0, 3).join(' | '));
	});
	cdp.on('Runtime.consoleAPICalled', (p, s) => {
		if (s !== sessionId) return;
		const text = p.args.map(argText).join(' ');
		if (p.type === 'error' || p.type === 'assert') problem('console.error', text);
		else if (p.type === 'warning') notes.push('[' + visitor + ' ' + width + 'px] ' + step + ': ' + text);
	});
	cdp.on('Log.entryAdded', (p, s) => {
		if (s !== sessionId || p.entry.level !== 'error') return;
		problem('browser', p.entry.text + (p.entry.url ? ' (' + p.entry.url + ')' : ''));
	});
	await send('Runtime.enable');
	await send('Log.enable');
	await send('Page.enable');
	await send('Emulation.setDeviceMetricsOverride', { width, height: width < 600 ? 900 : 1000, deviceScaleFactor: width < 600 ? 2 : 1, mobile: width < 600 });
	// Dates in words as the club reads them (14 Dec), whatever the laptop's own
	// language is: the Windows laptop's Chrome wrote Dec 14 (7 Dec)
	await send('Emulation.setLocaleOverride', { locale: 'en-ZA' });
	// --still: the phone's "less motion" on, so moving drawings (the pool table's
	// balls) stand still and two runs' screenshots can be compared byte for byte
	if (args.includes('--still')) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

	const evaluate = async (expression) => {
		const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
		if (r.exceptionDetails) {
			const d = r.exceptionDetails;
			return 'threw: ' + (d.exception && d.exception.description || d.text).split('\n')[0];
		}
		return r.result.value;
	};
	const loaded = () => new Promise((ok) => {
		const timer = setTimeout(ok, 15000);
		cdp.on('Page.loadEventFired', (p, s) => { if (s === sessionId) { clearTimeout(timer); ok(); } });
	});
	// Quiet: the site's own count of calls in flight (supabaseClient.js) at rest,
	// then a moment for drawing and the cards' movement
	const settle = async (ms = 350) => {
		// A page that moves on by itself once the database has answered (a forward
		// that reads first, as /competition/my-match/): the browser drops the
		// question it was being asked, so the page it lands on is asked instead
		for (let i = 0; ; i++) {
			try { await evaluate('typeof TDCNet !== "undefined" ? TDCNet.quiet() : null'); break; }
			catch (e) { if (i >= 4 || !/navigated or closed/.test(String((e && e.message) || e))) throw e; await sleep(1200); }
		}
		await sleep(args.includes('--still') ? Math.max(ms, 1500) : ms);   // still: every fade over before a screenshot
	};
	const errorsShown = new Set();
	const checkShown = async () => {
		const shown = await evaluate('[...document.querySelectorAll(".status")].map((e) => e.textContent.trim()).filter((t) => t.includes("TDC (Error)"))');
		for (const t of Array.isArray(shown) ? shown : []) {
			if (!errorsShown.has(t)) { errorsShown.add(t); problem('shown', t); }
		}
	};
	const shoot = async (label, full) => {
		let clip;
		if (full && typeof full === 'object') {
			// One element alone: its box on the page (and a little round it), taken
			// beyond the viewport, so nothing is scrolled to reach it
			const r = await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(full.of) + '); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }; })()');
			if (!r || typeof r !== 'object') { problem('step', 'nothing to take a picture of: ' + full.of); return; }
			const pad = 8;
			clip = { x: Math.max(0, Math.floor(r.x - pad)), y: Math.max(0, Math.floor(r.y - pad)), width: Math.ceil(r.width + 2 * pad), height: Math.ceil(r.height + 2 * pad), scale: 1 };
			// The site's bar is fixed to the screen, so a picture taken beyond the
			// viewport would lay it across the element: out of sight for the picture
			await evaluate('(() => { const n = document.querySelector(".site-nav"); if (n) n.style.visibility = "hidden"; })()');
			const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
			await evaluate('(() => { const n = document.querySelector(".site-nav"); if (n) n.style.visibility = ""; })()');
			writeFileSync(join(shots, pic + (label ? '-' + label : '') + '.png'), Buffer.from(data, 'base64'));
			return;
		} else if (full) {
			const m = await send('Page.getLayoutMetrics');
			clip = { x: 0, y: 0, width: Math.ceil(m.cssContentSize.width), height: Math.ceil(m.cssContentSize.height), scale: 1 };
		}
		const { data } = await send('Page.captureScreenshot', clip ? { format: 'png', captureBeyondViewport: true, clip } : { format: 'png', captureBeyondViewport: false });
		writeFileSync(join(shots, pic + (label ? '-' + label : '') + '.png'), Buffer.from(data, 'base64'));
	};

	// A state: the page's browser storage set before it loads
	// (--state on the command line: one for every visitor, the light theme for one, in place of the page file's)
	const stateName = opt('state', null) || spec.state;
	if (stateName) await send('Page.addScriptToEvaluateOnNewDocument', { source: storageScript(site.url, readState(stateName)) });
	if (spec.dialogs) await send('Page.addScriptToEvaluateOnNewDocument', { source: DIALOGS });
	// preload(seed, visitor, width): a script run before the page's own on every
	// load, to show a state the local copy does not hold, in the browser only
	// (match-new-history.mjs: frames handed to the match page, its writes refused)
	if (spec.preload) await send('Page.addScriptToEvaluateOnNewDocument', { source: spec.preload(seed, visitor, width) });
	// Signed in before the page loads: a session from the local auth put where
	// supabase-js keeps it (sb-127-auth-token, from the database's host), and the
	// local-database switch on, ahead of the page's first script. Signing in on
	// the page instead races the page's own reload on sign-in (device-login.js).
	if (env) {
		let stored = '';
		if (visitor !== 'signed-out') {
			step = 'sign in as ' + visitor;
			// director, owner (a venue's owner who runs nothing yet: the only one who may make a league), the first player, or
			// player<N> for the seed's Nth (player6 is Player 06), for a page several players each see their own way (P6)
			const nth = /^player(\d+)$/.exec(visitor);
			// venue-owner and staff: The Dive Club's owner and a plain staff member there (P7)
			const who = visitor === 'director' ? seed.director : visitor === 'owner' ? seed.owner : visitor === 'venue-owner' ? seed.venue_owner : visitor === 'staff' ? seed.staff
				: seed.players[nth ? Number(nth[1]) - 1 : 0];
			if (!who) throw new Error('the seed has no ' + visitor + ': run node tools/page-check/seed.mjs again');
			const res = await fetch(env.url + '/auth/v1/token?grant_type=password', {
				method: 'POST', headers: { apikey: env.publishable, 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: who.email, password: who.password })
			});
			const session = await res.json();
			if (!res.ok) problem('step', 'sign-in failed: ' + (session.msg || session.error_description || res.status));
			else stored = 'localStorage.setItem("sb-127-auth-token", ' + JSON.stringify(JSON.stringify(session)) + ');';
		}
		await send('Page.addScriptToEvaluateOnNewDocument', {
			source: 'try { if (location.origin === ' + JSON.stringify(site.url) + ') { localStorage.setItem("tdc.db", "local");' + stored + ' } } catch (e) {}'
		});
	}
	step = 'load';
	const urlFor = (path) => site.url + path + (env ? (path.includes('?') ? '&' : '?') + 'db=local' : '');
	const path = typeof spec.path === 'function' ? spec.path(seed, visitor, width, kept) : spec.path;
	const url = urlFor(path);
	const wait = loaded();
	await send('Page.navigate', { url });
	await wait;
	await settle(600);
	if (spec.ready) {
		step = 'ready';
		let ok = false;
		for (let i = 0; i < 40 && !ok; i++) { ok = await evaluate(spec.ready); if (!ok) await sleep(250); }
		if (!ok) problem('step', 'the page never became ready (' + spec.ready + ')');
	}
	await checkShown();

	const steps = typeof spec.steps === 'function' ? spec.steps(seed, visitor, width, kept) : (spec.steps || []);
	for (const s of steps) {
		step = s.name;
		expectError = !!s.expectError;
		if (s.goto) {
			errorsShown.clear();
			const w = loaded();
			await send('Page.navigate', { url: urlFor(s.goto) });
			await w;
			await settle(600);
		}
		if (s.click) {
			const r = await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(s.click) + '); if (!el) return "nothing matches ' + s.click.replace(/"/g, '\\"') + '"; el.scrollIntoView({ block: "center" }); el.click(); return null; })()');
			if (r) problem('step', r);
		}
		if (s.expect) {
			let seen = false;
			for (let i = 0; i < 20 && !seen; i++) {
				seen = await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(s.expect) + '); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; })()');
				if (seen !== true) { seen = false; await sleep(250); }
			}
			if (!seen) problem('step', 'not shown: ' + s.expect);
		}
		if (s.eval) {
			// leaves: the step's last act moves the page to another address (a
			// link, or the page's own move once the database has answered): the
			// new page is waited for as goto's is
			const w = s.leaves ? loaded() : null;
			let r = null;
			try { r = await evaluate(s.eval); } catch (e) { if (!s.leaves) throw e; }   // the page left while it was being asked
			if (typeof r === 'string' && r) problem('step', r);
			else if (w) { errorsShown.clear(); await w; await settle(600); }
		}
		if (s.keep) {
			// Something one run makes that a later run opens (a match the first
			// player starts, which the second then answers): what the page says,
			// kept under s.keep and given to every later run's path and steps
			const r = await evaluate(s.from);
			if (r == null || r === '') problem('step', 'nothing to keep as ' + s.keep);
			else kept[s.keep] = r;
		}
		if (s.window) {
			const back = s.window === 'back';
			await send('Emulation.setDeviceMetricsOverride', back ? { width, height: width < 600 ? 900 : 1000, deviceScaleFactor: width < 600 ? 2 : 1, mobile: width < 600 }
				: { width: s.window[0], height: s.window[1], deviceScaleFactor: width < 600 ? 2 : 1, mobile: width < 600 });
		}
		if (s.wait) await sleep(s.wait);
		await settle();
		await checkShown();
		if (s.dump) {
			// What the page says of itself (an element's computed styles, its box),
			// kept beside the screenshots as JSON for compare.mjs to hold exactly
			const r = await evaluate(s.dump);
			if (r == null || typeof r !== 'object') problem('step', 'nothing to keep: ' + (typeof r === 'string' ? r : String(r)));
			else writeFileSync(join(shots, pic + '-' + s.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.json'), JSON.stringify(r, null, '\t') + '\n');
		}
		if (s.shot) await shoot(s.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase(), s.shot === true ? false : s.shot);
		expectError = false;
	}
	step = 'end';
	await shoot('');
	await cdp.send('Target.closeTarget', { targetId });
	try { await cdp.send('Target.disposeBrowserContext', { browserContextId: ctx.browserContextId }); } catch (e) { /* disposed on detach */ }
}
