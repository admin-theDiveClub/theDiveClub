// Writes src/scripts/globe-land.js: the world's coasts, for the ball that turns
// (/sandbox/ball/). Run again only to change how fine they are.
//
//   npm install --prefix <any folder> world-atlas@2 topojson-client@3
//   node tools/globe/make.mjs <that folder>
//
// Land: Natural Earth at 1:50m (public domain), by way of world-atlas. Thinned
// as UV's flat globe.svg was: a point goes where a straight line already covers
// it, and an island too small to see is left out. Nothing here is shipped but the
// file it writes.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const TOLERANCE = 0.0014;   // how far a coast may stray, in lengths of the globe's radius
const SMALLEST = 0.00006;   // an island smaller than this is left out, in the radius squared
const GRID = 20;            // steps to a degree

const from = createRequire(resolve(process.argv[2] || '.', 'package.json'));
const { feature } = from('topojson-client');
const world = JSON.parse(readFileSync(from.resolve('world-atlas/land-50m.json'), 'utf8'));
const land = feature(world, world.objects.land);
const shapes = (land.features ? land.features.map((f) => f.geometry) : [land.geometry])
	.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates));

const RAD = Math.PI / 180;
const place = ([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function size(ring) {
	const p = ring.map(place); let s = [0, 0, 0];
	for (let i = 1; i < p.length; i++) { const c = cross(p[i - 1], p[i]); s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]]; }
	return Math.hypot(...s) / 2;
}

// Douglas-Peucker. The coasts are cut where the map's left and right edges meet
// (180 degrees): both ends of each cut are kept, so the two sides still meet.
function thin(ring) {
	const p = ring.map(place), last = ring.length - 1, keep = new Uint8Array(ring.length);
	const cut = ring.map(([lon]) => Math.abs(lon) > 179.999), stops = [0];
	for (let i = 1; i < last; i++) if (cut[i] !== cut[i - 1] || cut[i] !== cut[i + 1]) stops.push(i);
	if (stops.length === 1) { let far = 0, at = 0; p.forEach((q, i) => { const d = dot(minus(q, p[0]), minus(q, p[0])); if (d > far) { far = d; at = i; } }); stops.push(at); }
	stops.push(last);
	stops.forEach((i) => { keep[i] = 1; });
	const todo = stops.slice(1).map((b, i) => [stops[i], b]);
	while (todo.length) {
		const [a, b] = todo.pop(), way = minus(p[b], p[a]), len = dot(way, way); let far = 0, at = -1;
		for (let i = a + 1; i < b; i++) {
			const off = minus(p[i], p[a]), t = len ? Math.max(0, Math.min(1, dot(off, way) / len)) : 0;
			const d = Math.hypot(off[0] - t * way[0], off[1] - t * way[1], off[2] - t * way[2]);
			if (d > far) { far = d; at = i; }
		}
		if (far > TOLERANCE) { keep[at] = 1; todo.push([a, at], [at, b]); }
	}
	return ring.filter((_, i) => keep[i]);
}

const rings = shapes.flat().filter((r) => size(r) >= SMALLEST).map(thin);
const lines = rings.map((ring) => {
	let x = 0, y = 0; const out = [];
	for (const [lon, lat] of ring.slice(0, -1)) {   // the last point is the first again
		const X = Math.round(lon * GRID), Y = Math.round(lat * GRID);
		if (out.length && X === x && Y === y) continue;
		out.push(X - x, Y - y); x = X; y = Y;
	}
	return out;
}).filter((r) => r.length > 4);

const file = new URL('../../src/scripts/globe-land.js', import.meta.url);
writeFileSync(file, `// The world's coasts, for the ball that turns (sandbox-ball.js). Written by
// tools/globe/make.mjs: never edit it by hand. Land: Natural Earth, public domain.
// Each line one coast, closed: longitude, latitude, in steps of 1/${GRID} of a degree,
// each pair counted from the one before.
window.TDCGlobeLand = { grid: ${GRID}, coasts: [
${lines.map((l) => `[${l.join(',')}]`).join(',\n')}
] };
`);
console.log(lines.length, 'coasts,', lines.reduce((n, l) => n + l.length / 2, 0), 'points,', (readFileSync(file).length / 1024).toFixed(0), 'KB');
