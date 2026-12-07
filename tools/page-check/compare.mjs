// Two folders of page-check screenshots compared pixel by pixel
// (docs/systems/tests.md, "A page against the local copy"): the proof that
// moving a part into shared code left a page as it was. Take the screenshots
// with --still before and after, copy the first folder aside, then:
//
//   node tools/page-check/compare.mjs <before folder> <after folder> [--tolerance n]
//
// For each PNG in both: the same, or how many pixels differ, the box round them
// (x, y, width, height in screenshot pixels) and the largest difference in any
// colour channel (0 to 255). Exits 1 when any differ. --tolerance n counts a
// pixel the same when no channel moved more than n: the fading scrollbar at
// the right edge moves about 20; a real change of look moves far more. Each
// JSON file in both (a step's dump: what a page said of itself, such as an
// element's computed styles) is held exactly, value by value.
// No packages: Node's own zlib, PNG's five row filters, 8-bit RGB or RGBA (what
// Chrome writes).

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

function decode(file) {
	const buf = readFileSync(file);
	let pos = 8, width = 0, height = 0, channels = 0;
	const idat = [];
	while (pos < buf.length) {
		const len = buf.readUInt32BE(pos);
		const type = buf.toString('ascii', pos + 4, pos + 8);
		const data = buf.subarray(pos + 8, pos + 8 + len);
		if (type === 'IHDR') {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
			const depth = data[8], colour = data[9];
			if (depth !== 8 || (colour !== 2 && colour !== 6)) throw new Error(file + ': only 8-bit RGB or RGBA is read.');
			channels = colour === 6 ? 4 : 3;
		} else if (type === 'IDAT') idat.push(data);
		else if (type === 'IEND') break;
		pos += 12 + len;
	}
	const raw = inflateSync(Buffer.concat(idat));
	const stride = width * channels;
	const out = Buffer.alloc(height * stride);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		for (let x = 0; x < stride; x++) {
			const a = x >= channels ? out[y * stride + x - channels] : 0;
			const b = y > 0 ? out[(y - 1) * stride + x] : 0;
			const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
			let v = row[x];
			if (filter === 1) v += a;
			else if (filter === 2) v += b;
			else if (filter === 3) v += (a + b) >> 1;
			else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
			out[y * stride + x] = v & 255;
		}
	}
	return { width, height, channels, px: out };
}

const cli = process.argv.slice(2);
const ti = cli.indexOf('--tolerance');
const tolerance = ti >= 0 ? Number(cli.splice(ti, 2)[1]) : 0;
const [before, after] = cli;
if (!before || !after) {
	console.error('Usage: node tools/page-check/compare.mjs <before folder> <after folder>');
	process.exit(2);
}
let differ = 0;
for (const name of readdirSync(before).filter((f) => f.endsWith('.png')).sort()) {
	const other = join(after, name);
	if (!existsSync(other)) { console.log('MISSING ' + name); differ++; continue; }
	const a = decode(join(before, name)), b = decode(other);
	if (a.width !== b.width || a.height !== b.height) { console.log('SIZE    ' + name + ': ' + a.width + 'x' + a.height + ' against ' + b.width + 'x' + b.height); differ++; continue; }
	let n = 0, most = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
	for (let y = 0; y < a.height; y++) {
		for (let x = 0; x < a.width; x++) {
			const i = (y * a.width + x) * a.channels, j = (y * b.width + x) * b.channels;
			const d = Math.max(Math.abs(a.px[i] - b.px[j]), Math.abs(a.px[i + 1] - b.px[j + 1]), Math.abs(a.px[i + 2] - b.px[j + 2]));
			if (d > tolerance) {
				n++; if (d > most) most = d; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
			}
		}
	}
	if (n) { console.log('DIFF    ' + name + ': ' + n + ' pixels in ' + x0 + ',' + y0 + ' ' + (x1 - x0 + 1) + 'x' + (y1 - y0 + 1) + ', up to ' + most); differ++; }
	else console.log('same    ' + name);
}
// What a page said of itself (check.mjs, a step's dump: computed styles, a
// box), held exactly: every value the same, or each one that moved
const flat = (v, at, out) => {
	if (v && typeof v === 'object') for (const k of Object.keys(v)) flat(v[k], at ? at + '.' + k : k, out);
	else out[at] = v;
	return out;
};
for (const name of readdirSync(before).filter((f) => f.endsWith('.json')).sort()) {
	const other = join(after, name);
	if (!existsSync(other)) { console.log('MISSING ' + name); differ++; continue; }
	const a = flat(JSON.parse(readFileSync(join(before, name), 'utf8')), '', {}), b = flat(JSON.parse(readFileSync(other, 'utf8')), '', {});
	const moved = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
	if (!moved.length) { console.log('same    ' + name + ' (' + Object.keys(a).length + ' values)'); continue; }
	differ++;
	console.log('DIFF    ' + name + ': ' + moved.length + ' of ' + Object.keys(a).length + ' values');
	for (const k of moved.slice(0, 20)) console.log('          ' + k + ': ' + JSON.stringify(a[k]) + '  ->  ' + JSON.stringify(b[k]));
}
process.exit(differ ? 1 : 0);
