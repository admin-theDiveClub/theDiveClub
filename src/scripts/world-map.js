// The home page's world map (UV, 12 Dec; DECISIONS 12 Dec, "The world map"): the
// country of every nationality a player has given, in green, and a yellow dot where
// each affiliate club is (tdc_world_map: the countries' codes and the clubs' places,
// nothing about who). The land is drawn by the page itself. South Africa is a file of
// its own (resources/countries/, written by tools/world-map/make.mjs); any other
// country is fetched from online when a player has given one (UV, 12 Dec: no drawing
// held for every country): one file of every country's borders, the same Natural Earth
// ones the land was drawn from, kept by the browser for a year.
(() => {
	'use strict';
	const AREA = 'World map';
	const HELD = ['ZA'];   // the countries there is a drawing of here
	const ATLAS = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json';   // the rest; 205 KB as sent
	const SVG = 'http://www.w3.org/2000/svg';
	const map = document.getElementById('home-map');
	const statusEl = document.getElementById('home-status');

	// A latitude and longitude's place on the map, as shares of its width and height:
	// Miller's projection, as the tool drew the land (_data/worldMap.json)
	function place(size, latitude, longitude) {
		const rad = Math.PI / 180;
		const along = ((longitude + size.turn + 540) % 360) - 180;
		const up = 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * latitude * rad));
		return { x: (size.left + size.scale * along * rad) / size.wide, y: (size.middle - size.scale * up) / size.high };
	}

	const drawing = (code, d) => {
		const path = document.createElementNS(SVG, 'path');
		path.setAttribute('d', d);
		path.setAttribute('fill-rule', 'evenodd');
		path.dataset.country = code;
		return path;
	};
	async function held(code) {
		const r = await fetch('/resources/countries/' + code + '.svg');
		if (!r.ok) throw new Error(code + '.svg: ' + r.status);
		const path = new DOMParser().parseFromString(await r.text(), 'image/svg+xml').querySelector('path');
		if (!path) throw new Error(code + '.svg holds no drawing');
		return drawing(code, path.getAttribute('d'));
	}

	// The borders from online, once, when a country needs them and the map is near the
	// screen. The file is TopoJSON: every border a run of steps on a grid, shared by the
	// countries either side of it, a country the list of its borders, ~ one run backwards
	let atlas = null;
	const near = () => new Promise((done) => {
		const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { seen.disconnect(); done(); } }, { rootMargin: '600px' });
		seen.observe(map);
	});
	const borders = () => atlas || (atlas = near().then(() => fetch(ATLAS)).then((r) => {
		if (!r.ok) throw new Error('the countries\' borders: ' + r.status);
		return r.json();
	}));
	// What the borders' file draws apart from the country the standard list has it in,
	// and Kosovo, which it holds by name alone
	const PARTS = { SO: 'Somaliland', CY: 'N. Cyprus', XK: 'Kosovo' };
	const TOO_SMALL = ['GI', 'TV'];   // Gibraltar and Tuvalu: not in the file, smaller than a pixel here
	async function fetched(size, code) {
		const { transform: { scale, translate }, arcs, objects } = await borders();
		const found = objects.countries.geometries.filter((g) => (g.id && g.id === TDCCountries.number(code)) || (PARTS[code] && g.properties.name === PARTS[code]));
		if (!found.length) throw new Error(code + ' is not among the borders');
		const run = (i) => {
			let x = 0, y = 0;
			const points = arcs[i < 0 ? ~i : i].map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
			return i < 0 ? points.reverse() : points;
		};
		const ring = (list) => {
			// A coast over the map's edge runs past it, not back across the world
			let last = null;
			return 'M' + list.flatMap((i, n) => run(i).slice(n ? 1 : 0)).map(([longitude, latitude]) => {
				const at = place(size, latitude, longitude);
				if (last !== null) at.x -= Math.round(at.x - last);
				last = at.x;
				return (at.x * size.wide).toFixed(1) + ' ' + (at.y * size.high).toFixed(1);
			}).join('L') + 'Z';
		};
		return drawing(code, found.flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : g.arcs)).flat().map(ring).join(''));
	}

	async function load() {
		const size = JSON.parse(map.dataset.map);
		const { data, error } = await supabaseClient.rpc('tdc_world_map');
		if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
		for (const club of data.clubs) {
			const at = place(size, club.latitude, club.longitude);
			const dot = document.createElement('span');
			dot.className = 'home-map-club';
			dot.style.left = at.x * 100 + '%';
			dot.style.top = at.y * 100 + '%';
			map.append(dot);
		}
		const here = document.createElementNS(SVG, 'g');
		here.setAttribute('class', 'home-map-here');
		map.querySelector('svg').append(here);
		// Each shown as it arrives; one that will not draw leaves the others
		const drawn = await Promise.allSettled(data.countries.filter((code) => !TOO_SMALL.includes(code)).map((code) => (HELD.includes(code) ? held(code) : fetched(size, code)).then((path) => here.append(path))));
		const failed = drawn.filter((d) => d.status === 'rejected');
		if (failed.length) TDC.error(AREA, 'a country could not be drawn on the map.', failed.map((d) => d.reason), statusEl);
	}

	load().catch((e) => TDC.error(AREA, 'the map\'s countries and clubs could not be shown.', e, statusEl));
})();
