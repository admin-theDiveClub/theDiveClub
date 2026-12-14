// The demo engine test (/sandbox/demo-engine/; docs/design/demo-in-the-phone.md,
// step 1): PGlite started in this browser with the site's tables and functions
// (resources/demo/site.txt, made by tools/demo-db/make.mjs), the twenty demos
// made in it by the site's own tdc_demo_make, and a match scored frame by frame.
// The times are the test. Nothing is asked of the site's database.
//
// If the phone stops the page for want of memory, the page comes back with no
// word of why: the step it was on is kept in this tab and said on the way in.
//
// Needs: tdc.js, match-settings.js; scripts/vendor/pglite/.
(() => {
	'use strict';
	const AREA = 'Demo engine', STEP = 'tdc.demoEngine.step', RUNS = 'tdc.demoEngine.runs';
	const $ = (id) => document.getElementById(id);
	const ME = '11111111-1111-4111-8111-111111111111';
	const start = $('de-start'), result = $('de-result'), status = $('de-status'), body = $('de-times').tBodies[0];
	const seconds = (ms) => (ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms) + ' ms');
	const keep = (store, k, v) => { try { if (v === null) store.removeItem(k); else store.setItem(k, v); } catch (e) { console.warn('[' + AREA + '] could not be kept: ' + k, e); } };
	const kept = (store, k) => { try { return store.getItem(k); } catch (e) { return null; } };
	const lines = [];
	function line(what, time) {
		const row = body.insertRow();
		row.insertCell().textContent = what;
		row.insertCell().textContent = time;
		lines.push(what + ': ' + time);
		$('de-times').hidden = false;
	}
	async function timed(what, work, quiet) {
		keep(sessionStorage, STEP, what);
		const from = performance.now(), got = await work(), took = performance.now() - from;
		if (!quiet) line(what, seconds(took));
		return { got, took };
	}
	async function file(path) {
		const res = await fetch(path);
		if (!res.ok) throw new Error(path + ' answered ' + res.status + '.');
		return res;
	}

	async function run() {
		const run = Number(kept(localStorage, RUNS) || 0) + 1;
		const from = performance.now();
		const { got: [lib, wasm, data, site] } = await timed('Fetched', () => Promise.all([
			import('/scripts/vendor/pglite/index.js'),
			file('/scripts/vendor/pglite/pglite.wasm').then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
			file('/scripts/vendor/pglite/pglite.data.txt').then((r) => r.blob()),
			file('/resources/demo/site.txt').then((r) => r.text())
		]));
		const { got: db } = await timed('Engine started', () => lib.PGlite.create({ wasmModule: wasm, fsBundle: data }));
		await timed('The site’s rules put in', () => db.exec(site));
		await db.exec("insert into auth.users (id, email, aud, role, raw_user_meta_data) values ('" + ME + "', 'me@demo.invalid', 'authenticated', 'authenticated', '{\"display_name\":\"Me\",\"first_name\":\"Me\"}');"
			+ " select set_config('request.jwt.claims', '{\"sub\":\"" + ME + "\",\"role\":\"authenticated\"}', false), set_config('role', 'authenticated', false);");
		const ready = performance.now() - from;

		let n = 0;
		const call = async (fn, args) => {
			await db.query("select set_config('tdc.demo', $1, false)", [(++n) + ':0']);   // its own ids, as a demo's are (private.tdc_new_id)
			const keys = Object.keys(args);
			const { rows } = await db.query('select public.' + fn + '(' + keys.map((k, i) => k + ' := $' + (i + 1)).join(', ') + ') as v', keys.map((k) => args[k]));
			return rows[0] && rows[0].v;
		};
		const rules = Object.assign({}, TDCMatchDef.DEFAULT_RULES);
		const KINDS = { singles: 'Four 1 : 1 matches', doubles: 'Four doubles matches', team: 'Four team matches', tournament: 'Four tournaments', league: 'Four leagues' };
		let made = 0, slowest = 0, match = null;
		for (const [what, words] of Object.entries(KINDS)) {
			await timed(words, async () => {
				for (const state of ['blank', 'players', 'running', 'completed']) {
					const { got: id, took } = await timed(words + ', ' + state, () => call('tdc_demo_make', { p_what: what, p_state: state, p_name: 'Demo', p_rules: what === 'league' ? Object.assign({}, rules, { team_size: 1 }) : rules }), true);
					if (!id) throw new Error('the ' + what + ' demo (' + state + ') was not made and no reason was given.');
					made++;
					slowest = Math.max(slowest, took);
					if (what === 'singles' && state === 'players') match = id;
				}
			});
		}
		const taps = [];
		for (let i = 1; i <= 8; i++) taps.push((await timed('Frame ' + i, () => call('tdc_record_frame', { p_match_id: match, p_frame_no: i, p_frame: { status: 'complete', winner_side: i % 2 ? 'home' : 'away', result_event: 'win' } }), true)).took);
		line('A tap on a score, middle of eight', seconds(taps.sort((a, b) => a - b)[4]));
		line('Slowest demo to make', seconds(slowest));
		await db.close();
		keep(sessionStorage, STEP, null);
		keep(localStorage, RUNS, String(run));
		lines.unshift('Run ' + run + ', ready in ' + seconds(ready) + ', ' + made + ' of 20 demos made', navigator.userAgent + (navigator.standalone ? ' (from the home screen)' : ''));
		result.textContent = 'It works on this phone: ready in ' + seconds(ready) + ', ' + made + ' of 20 demos made. Reload and press Start once more: the second time shows what it takes once it has been fetched.';
		$('de-after').hidden = false;
	}

	const before = kept(sessionStorage, STEP);
	if (before) { TDC.status(status, 'The phone stopped this page last time, at: ' + before + '. Please send Claude that line.', 'error'); keep(sessionStorage, STEP, null); }
	start.addEventListener('click', () => {
		start.disabled = true;
		TDC.status(status, '', '');
		TDC.busy(start, run()).catch((e) => { keep(sessionStorage, STEP, null); TDC.error(AREA, 'it stopped at ' + (lines.at(-1) || 'the start') + ': ' + (e && e.message || e), e, status); });
	});
	$('de-copy').addEventListener('click', () => {
		navigator.clipboard.writeText(lines.join('\n')).then(() => TDC.status(status, 'Copied. Paste it to Claude.', 'success'), (e) => TDC.error(AREA, 'could not copy: take a screenshot instead.', e, status));
	});
})();
