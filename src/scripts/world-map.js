// The home page's world map (UV, 12 Dec; DECISIONS 12 Dec, "The world map"): the
// country of every nationality a player has given, in green, and a yellow dot where
// each affiliate club is (tdc_world_map: the countries' codes and the clubs' places,
// nothing about who). The land is drawn by the page itself; a country is a file of its
// own (resources/countries/, written by tools/world-map/make.mjs), read only when it
// is shown. Only South Africa's is held for now (UV, 12 Dec): any other country a player
// gives stays grey.
(() => {
	'use strict';
	const AREA = 'World map';
	const HELD = ['ZA'];   // the countries there is a drawing of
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

	async function country(code) {
		const r = await fetch('/resources/countries/' + code + '.svg');
		if (!r.ok) throw new Error(code + '.svg: ' + r.status);
		const path = new DOMParser().parseFromString(await r.text(), 'image/svg+xml').querySelector('path');
		if (!path) throw new Error(code + '.svg holds no drawing');
		const drawn = document.createElementNS(SVG, 'path');
		for (const a of ['d', 'fill-rule']) drawn.setAttribute(a, path.getAttribute(a));
		drawn.dataset.country = code;
		return drawn;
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
		// One country that will not draw leaves the others
		const drawn = await Promise.allSettled(data.countries.filter((code) => HELD.includes(code)).map(country));
		const here = document.createElementNS(SVG, 'g');
		here.setAttribute('class', 'home-map-here');
		here.append(...drawn.filter((d) => d.status === 'fulfilled').map((d) => d.value));
		map.querySelector('svg').append(here);
		const failed = drawn.filter((d) => d.status === 'rejected');
		if (failed.length) TDC.error(AREA, 'a country could not be drawn on the map.', failed.map((d) => d.reason), statusEl);
	}

	load().catch((e) => TDC.error(AREA, 'the map\'s countries and clubs could not be shown.', e, statusEl));
})();
