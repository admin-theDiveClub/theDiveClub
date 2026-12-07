// What the page checks share (docs/systems/tests.md, "A page against the local
// copy"; docs/design/in-place-editing.md §4, step 6): the local database's
// address and keys, a static server for a fresh build of the site, headless
// Chrome, and a small Chrome DevTools Protocol client. No packages: Node's own
// http, child_process and WebSocket.
//
// Everything started here is stopped by its close(), and check.mjs calls every
// close() in a finally, so nothing is left running (CLAUDE.md §9, 29 Oct).

import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT = join(ROOT, 'private-data', 'page-check');   // git ignores private-data/
export const SEED_FILE = join(OUT, 'seed.json');

// The Mac and the Windows laptop both run these (7 Dec). On Windows npx is a
// .cmd file, which Node starts only through a shell; the arguments here are
// fixed words, never anything typed in.
const WIN = process.platform === 'win32';
const npx = (args, opts) => (WIN ? execFileSync('npx ' + args.join(' '), { ...opts, shell: true }) : execFileSync('npx', args, opts));

// The local Supabase's address and keys, read from the CLI each time so no key
// is kept in the repo. Refuses anything but this laptop: these tools never
// touch production.
export function localEnv() {
	let text;
	try {
		text = npx(['supabase', 'status', '-o', 'env'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
	} catch (e) {
		throw new Error('the local Supabase is not running (npx supabase start; OrbStack on the Mac or Docker Desktop on Windows must be open).');
	}
	const env = {};
	for (const line of text.split('\n')) {
		const m = line.match(/^([A-Z_]+)="(.*)"$/);
		if (m) env[m[1]] = m[2];
	}
	const host = env.API_URL ? new URL(env.API_URL).hostname : '';
	if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('the database is not the local copy (' + env.API_URL + '): refusing.');
	if (!env.PUBLISHABLE_KEY || !env.SERVICE_ROLE_KEY) throw new Error('the local keys could not be read from npx supabase status.');
	return { url: env.API_URL, publishable: env.PUBLISHABLE_KEY, service: env.SERVICE_ROLE_KEY };
}

// A state (tools/page-check/states/<name>.json): browser storage to set before
// a page loads, so a check starts a page from a fixed state (the create
// sandbox's tournament under way) rather than an empty one. Keys are
// localStorage keys; an object is stored as its JSON; keys starting _ are notes.
export function readState(name) {
	const file = join(ROOT, 'tools', 'page-check', 'states', name + '.json');
	if (!existsSync(file)) throw new Error('no state called ' + name + ' (tools/page-check/states/).');
	const raw = JSON.parse(readFileSync(file, 'utf8'));
	return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
}
// A script, run before the page's own, that puts those keys in this origin's storage
export const storageScript = (origin, entries) => 'try { if (location.origin === ' + JSON.stringify(origin) + ') { ' +
	Object.entries(entries).map(([k, v]) => 'localStorage.setItem(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ');').join(' ') + ' } } catch (e) {}';

export function readSeed() {
	if (!existsSync(SEED_FILE)) throw new Error('no seed yet: run node tools/page-check/seed.mjs first.');
	return JSON.parse(readFileSync(SEED_FILE, 'utf8'));
}

// A fresh build of the site (never trust _site's age: CLAUDE.md §9), served
// from _site. build: false serves what is there; dir serves another built site
// (the last commit's, for screenshots from before a change) and builds nothing.
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
	'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
	'.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.glb': 'model/gltf-binary',
	'.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'
};
export async function serveSite({ build = true, dir = null } = {}) {
	const site = dir ? resolve(dir) : join(ROOT, '_site');   // resolved: on Windows a folder given with / would never match the paths under it
	if (dir && !existsSync(join(site, 'index.html'))) throw new Error('no built site in ' + dir + '.');
	if (build && !dir) npx(['@11ty/eleventy', '--quiet'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
	const server = createServer((req, res) => {
		const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
		let file = normalize(join(site, path));
		if (!file.startsWith(site)) { res.writeHead(403); res.end(); return; }
		if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
		if (!existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
		res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
		res.end(readFileSync(file));
	});
	// A fixed port, so a page that draws its own address (a QR) looks the same
	// from one run to the next and screenshots compare; another if it is taken
	await new Promise((ok, fail) => {
		server.once('error', (e) => {
			if (e.code !== 'EADDRINUSE') { fail(e); return; }
			server.listen(0, '127.0.0.1', ok);
		});
		server.listen(48080, '127.0.0.1', ok);
	});
	// localhost, not 127.0.0.1: the site's local-database switch answers to both,
	// and the database's own address is 127.0.0.1, so the two stay apart
	const url = 'http://localhost:' + server.address().port;
	return { url, close: stoppable(() => new Promise((ok) => server.close(() => ok()))) };
}

// Headless Chrome with a throwaway profile, and a DevTools client on it
const CHROME = !WIN ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
	: [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
		.map((dir) => join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((file) => existsSync(file))
		|| join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
export async function launchChrome() {
	if (!existsSync(CHROME)) throw new Error('Google Chrome is not installed at ' + CHROME + '.');
	const profile = mkdtempSync(join(tmpdir(), 'tdc-page-check-'));
	const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
		'--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'],
		{ stdio: ['ignore', 'ignore', 'pipe'] });
	const wsUrl = await new Promise((ok, fail) => {
		let err = '';
		const timer = setTimeout(() => fail(new Error('Chrome did not start: ' + err.slice(-400))), 20000);
		proc.stderr.on('data', (d) => {
			err += d;
			const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
			if (m) { clearTimeout(timer); ok(m[1]); }
		});
		proc.on('exit', (code) => { clearTimeout(timer); fail(new Error('Chrome exited (' + code + '): ' + err.slice(-400))); });
	});
	const cdp = await CDP.connect(wsUrl);
	const close = stoppable(async () => {
		try { await Promise.race([cdp.send('Browser.close'), sleep(2000)]); } catch (e) { /* already gone */ }
		cdp.close();
		if (proc.exitCode === null) proc.kill('SIGKILL');
		// Windows holds the profile's files a moment after Chrome has gone: tried again before it is left in tmp
		try { rmSync(profile, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 }); } catch (e) { /* left in tmp */ }
	});
	return { cdp, close };
}

// The DevTools protocol over one WebSocket, flat sessions: send(method,
// params, sessionId), on(event, fn) with fn(params, sessionId)
export class CDP {
	static connect(url) {
		return new Promise((ok, fail) => {
			const ws = new WebSocket(url);
			ws.onopen = () => ok(new CDP(ws));
			ws.onerror = () => fail(new Error('could not reach Chrome at ' + url));
		});
	}
	constructor(ws) {
		this.ws = ws;
		this.id = 0;
		this.waiting = new Map();
		this.handlers = new Map();
		ws.onmessage = (m) => {
			const msg = JSON.parse(m.data);
			if (msg.id && this.waiting.has(msg.id)) {
				const { ok, fail, method } = this.waiting.get(msg.id);
				this.waiting.delete(msg.id);
				if (msg.error) fail(new Error(method + ': ' + msg.error.message));
				else ok(msg.result);
			} else if (msg.method) {
				for (const fn of this.handlers.get(msg.method) || []) fn(msg.params, msg.sessionId);
			}
		};
	}
	send(method, params = {}, sessionId) {
		const id = ++this.id;
		const msg = { id, method, params };
		if (sessionId) msg.sessionId = sessionId;
		return new Promise((ok, fail) => {
			this.waiting.set(id, { ok, fail, method });
			this.ws.send(JSON.stringify(msg));
		});
	}
	on(method, fn) {
		if (!this.handlers.has(method)) this.handlers.set(method, []);
		this.handlers.get(method).push(fn);
	}
	close() { try { this.ws.close(); } catch (e) { /* closed */ } }
}

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Stopped from outside (Ctrl-C, a timeout, a task stopped), a run skips its own
// finally; whatever it started is closed here first, so no Chrome or server is
// left running (CLAUDE.md §9). serveSite and launchChrome register their own.
const stoppers = new Set();
let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
	process.on(sig, async () => {
		if (stopping) return;
		stopping = true;
		await Promise.allSettled([...stoppers].map((fn) => fn()));
		process.exit(130);
	});
}
const stoppable = (close) => { const once = async () => { stoppers.delete(once); await close(); }; stoppers.add(once); return once; };
