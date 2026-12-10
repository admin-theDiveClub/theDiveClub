// A payments test session (Payments Stage 1, 10 Dec; README.md): this laptop's site and local
// Supabase on one temporary https address, for PayFast's test system.
//
//   node tools/pay-tunnel/start.mjs
//
// Builds the site, serves it with the proxy (proxy.mjs), opens a cloudflared quick tunnel to the
// proxy, writes the tunnel's address into the edge functions' local settings
// (supabase/functions/.env, gitignored) and serves the functions with them. Prints the address.
// Ctrl+C stops all of it: the tunnel exists only while this runs (UV, 10 Dec: temporary).

import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serveSite } from '../page-check/lib.mjs';
import { startProxy } from './proxy.mjs';

const WIN = process.platform === 'win32';
const ENV_FILE = join(ROOT, 'supabase', 'functions', '.env');
const PORT = 8787;

// cloudflared from winget (Cloudflare.cloudflared) or on the PATH
function cloudflaredPath() {
	if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED;
	const known = WIN ? [join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
		join(process.env.PROGRAMFILES || 'C:\\Program Files', 'cloudflared', 'cloudflared.exe')] : [];
	return known.find((f) => existsSync(f)) || 'cloudflared';
}

function writeEnv(publicUrl) {
	writeFileSync(ENV_FILE, '# Local settings for the edge functions (gitignored; docs/systems/payments.md).\n'
		+ 'PAYMENTS_ALLOW_SANDBOX=1\n' + (publicUrl ? 'PAYMENTS_PUBLIC_URL=' + publicUrl + '\n' : ''));
}

const children = [];
function stopAll() {
	for (const child of children) {
		if (child.exitCode != null) continue;
		try {
			if (WIN) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
			else child.kill('SIGTERM');
		} catch { /* already gone */ }
	}
	try { writeEnv(null); } catch { /* the address goes with the tunnel */ }
}
process.on('exit', stopAll);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(130));

console.log('Building the site…');
const site = await serveSite();
const proxy = await startProxy({ site: site.url, port: PORT });
console.log('Site and local Supabase behind ' + proxy.url);

// The tunnel: its address is in cloudflared's log
const tunnel = spawn(cloudflaredPath(), ['tunnel', '--no-autoupdate', '--url', proxy.url], { stdio: ['ignore', 'pipe', 'pipe'] });
children.push(tunnel);
const publicUrl = await new Promise((ok, fail) => {
	let log = '';
	const timer = setTimeout(() => fail(new Error('cloudflared gave no address in 60 s:\n' + log.slice(-800))), 60000);
	const read = (d) => {
		log += d;
		const m = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
		if (m) { clearTimeout(timer); ok(m[0]); }
	};
	tunnel.stdout.on('data', read);
	tunnel.stderr.on('data', read);
	tunnel.on('error', (e) => { clearTimeout(timer); fail(new Error('cloudflared did not start (winget install Cloudflare.cloudflared): ' + e.message)); });
	tunnel.on('exit', (code) => { clearTimeout(timer); fail(new Error('cloudflared stopped (' + code + '):\n' + log.slice(-800))); });
});

// The functions, with the tunnel's address (PayFast's notice goes to it)
writeEnv(publicUrl);
const serveArgs = ['supabase', 'functions', 'serve', '--env-file', ENV_FILE];
const functions = WIN ? spawn('npx ' + serveArgs.map((a) => (a.includes(' ') ? '"' + a + '"' : a)).join(' '), { cwd: ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
	: spawn('npx', serveArgs, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
children.push(functions);
functions.stdout.on('data', (d) => process.stdout.write('[functions] ' + d));
functions.stderr.on('data', (d) => process.stdout.write('[functions] ' + d));

console.log('\nThe test session is open:\n\n    ' + publicUrl + '\n');
console.log('PayFast\'s notices go to ' + publicUrl + '/functions/v1/payments/notice');
console.log('Sign in as the local copy\'s site owner (README.md). Ctrl+C stops the tunnel, the functions and the site.\n');
