// Writes src/resources/world-map.svg: the world's land as one flat shape, and South
// Africa as another to lie on it, for the home page (home.css). Run again only to change how it is laid out.
//
//   npm install --prefix <any folder> world-atlas@2 topojson-client@3 d3-geo@3
//   node tools/world-map/make.mjs <that folder>
//
// Land: Natural Earth at 1:50m (public domain), by way of world-atlas, every point and
// island of it (UV, 12 Dec: "no optimization"), on a plain map with straight sides
// (Miller's). Its edge falls in the Bering Strait, so no country is cut in two.
// Antarctica is left out: here it would be a strip as wide as the world. Nothing is
// shipped but the file this writes.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const WIDE = 2000;   // the land's width, in the drawing's units

const folder = resolve(process.argv[2] || '.');
const from = createRequire(resolve(folder, 'package.json'));
const { feature } = from('topojson-client');
const { geoProjection, geoPath } = await import(pathToFileURL(resolve(folder, 'node_modules/d3-geo/dist/d3-geo.mjs')));
const world = JSON.parse(readFileSync(from.resolve('world-atlas/land-50m.json'), 'utf8'));
const all = feature(world, world.objects.land);
const shapes = (all.features ? all.features.map((f) => f.geometry) : [all.geometry])
	.flatMap((s) => (s.type === 'Polygon' ? [s.coordinates] : s.coordinates));
const land = { type: 'MultiPolygon', coordinates: shapes.filter((s) => s[0].some(([, lat]) => lat > -60)) };
const borders = JSON.parse(readFileSync(from.resolve('world-atlas/countries-50m.json'), 'utf8'));
const southAfrica = feature(borders, borders.objects.countries).features.find((f) => f.id === '710');
const projection = geoProjection((x, y) => [x, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * y))])
	.rotate([-11, 0]).precision(0.3).fitWidth(WIDE, land);
const high = Math.ceil(geoPath(projection).bounds(land)[1][1]);

// Each coast a run of steps from its first point, in tenths of a unit: the same
// drawing in half the characters
const step = (v) => String(v / 10).replace(/^(-?)0\./, '$1.');
function draw(shape) {
	const coasts = [];
	let px = 0, py = 0;
	geoPath(projection, {
		beginPath() {}, arc() {},
		closePath() { coasts.push(coasts.pop() + 'z'); },
		moveTo(x, y) { px = Math.round(x * 10); py = Math.round(y * 10); coasts.push(`M${step(px)} ${step(py)}`); },
		lineTo(x, y) {
			const X = Math.round(x * 10), Y = Math.round(y * 10);
			if (X === px && Y === py) return;
			coasts.push(coasts.pop() + `l${step(X - px)} ${step(Y - py)}`);
			px = X;
			py = Y;
		}
	})(shape);
	return coasts.join('');
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${high}">
	<!-- Land: Natural Earth, public domain. Written by tools/world-map/make.mjs: never edit it by hand -->
	<path id="land" fill="currentColor" fill-rule="evenodd" d="${draw(land)}"/>
	<path id="south-africa" fill="currentColor" fill-rule="evenodd" d="${draw(southAfrica)}"/>
</svg>
`;
writeFileSync(new URL('../../src/resources/world-map.svg', import.meta.url), svg);
// The page's own <svg> (index.html) carries the same viewBox
console.log(`${svg.length} characters, ${WIDE} by ${high}`);
