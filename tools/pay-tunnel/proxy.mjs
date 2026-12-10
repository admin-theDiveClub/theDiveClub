// One address for this laptop's site and its local Supabase (Payments Stage 1, 10 Dec; README.md).
// PayFast's pop-up needs the page on https and PayFast's notice needs the payments function on an
// address it can reach: a temporary cloudflared tunnel gives one https address, and this proxy
// behind it sends the database's paths (and the live updates' websockets) to the local Supabase
// and everything else to the built site. The site's local-database switch answers on the
// tunnel's address with that same address (scripts/supabaseClient.js, TDC_TUNNEL).
//
// cloudflared's own headers (cf-connecting-ip, x-forwarded-for) pass through untouched: they say
// where a notice really came from, which the notice's source check reads.
// No packages: Node's own http and net.

import { createServer, request } from 'node:http';
import { connect } from 'node:net';

const SUPABASE = { host: '127.0.0.1', port: 54321 };
const TO_SUPABASE = /^\/(rest|auth|functions|storage|realtime|graphql)\/v1(\/|\?|$)/;

export async function startProxy({ site, port = 8787 }) {
	const siteUrl = new URL(site);
	const SITE = { host: siteUrl.hostname === 'localhost' ? '127.0.0.1' : siteUrl.hostname, port: Number(siteUrl.port) };
	const server = createServer((req, res) => {
		const target = TO_SUPABASE.test(req.url) ? SUPABASE : SITE;
		const headers = { ...req.headers, host: target.host + ':' + target.port, 'x-forwarded-host': req.headers.host || '', 'x-forwarded-proto': 'https' };
		const up = request({ host: target.host, port: target.port, method: req.method, path: req.url, headers }, (r) => {
			res.writeHead(r.statusCode || 502, r.headers);
			r.pipe(res);
		});
		up.on('error', (e) => {
			if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
			res.end('pay-tunnel: ' + e.message);
		});
		req.pipe(up);
	});
	// The live updates (Supabase Realtime) are websockets: the upgrade is passed on as it came
	server.on('upgrade', (req, socket, head) => {
		if (!TO_SUPABASE.test(req.url)) { socket.destroy(); return; }
		const up = connect(SUPABASE.port, SUPABASE.host, () => {
			const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
			for (let i = 0; i < req.rawHeaders.length; i += 2) {
				const name = req.rawHeaders[i];
				lines.push(name + ': ' + (name.toLowerCase() === 'host' ? SUPABASE.host + ':' + SUPABASE.port : req.rawHeaders[i + 1]));
			}
			up.write(lines.join('\r\n') + '\r\n\r\n');
			if (head && head.length) up.write(head);
			socket.pipe(up).pipe(socket);
		});
		up.on('error', () => socket.destroy());
		socket.on('error', () => up.destroy());
	});
	await new Promise((ok, fail) => {
		server.once('error', fail);
		server.listen(port, '127.0.0.1', ok);
	});
	return { url: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }) };
}
