// The diver (/sandbox/diver/): her shadow, and the tap that changes her pose.
//
// Her shadow (UV, 14 Dec: "Let her shadow move with the light. But don't change
// her cell shading"). The page is the wall behind her. A light copy of the 3D figure
// (data-caster on the drawing) is thrown onto it away from the site's light,
// so the shadow is the one she would cast from there: it changes shape as the light
// goes round, not only place. The drawing over it never changes.
//
// Floating, she is in front of the wall and the shadow falls on that alone. Standing (UV,
// 14 Dec: "cast shadow onto the floor and wall behind", "shadow should always meet her
// feet"), it runs back over a floor from where she touches it and turns up the wall.
// The light then always comes from in front: its side sends the shadow to the other, and
// the lower it is the sooner the shadow reaches the wall and the taller it stands there.
//
// A tap on her (UV, 14 Dec) fades her and her shadow out, then the other drawing and its
// shadow in, --live-fade each way: floating (_includes/diver.svg), standing
// (_includes/diver-standing.svg). With less motion they change at once.
//
// Where the light is: page-light.js writes the way shadows fall, and how far, on <html>
// (--page-shadow-x / -y, px). This draws again when that changes and at no other time,
// so it rests, holds and stays still with less motion just as every other shadow does.
// How dark: sandbox.css (.diver-shadow), the site's --nm-shadow-alpha.
//
// The file: uint16 points, uint16 triangles; int16 x, y, z a point, x and y in the
// drawing's units, z how far off her furthest part; uint16 x 3 a triangle.
(function () {
	'use strict';
	const AREA = 'Diver';
	const LEAN = 0.028;    // how far a point falls for each unit off the wall, per px of the site's own shadow
	// The floor she stands on, in her drawing's units
	const DEEP = 620;      // from her furthest part back to the wall
	const RISE = 0.32;     // how far up the page the floor climbs for each unit back
	const TILT = 3 * Math.PI / 180;   // how far down her drawing looks on her
	const SIDE = 0.9;      // how far aside the shadow goes for each unit back, the light level with her at its nearest
	const SHARP = 2;       // canvas pixels to a CSS pixel, at most

	const stage = document.querySelector('.diver-stage');
	const figures = stage ? [...stage.querySelectorAll('.diver')].map(svg => ({ svg, solid: null })) : [];
	const canvas = stage && stage.querySelector('.diver-shadow');
	const status = document.querySelector('.diver-status');
	if (figures.length !== 2 || !canvas) { TDC.error(AREA, 'the page is missing a drawing or the shadow.', null, status); return; }

	const root = document.documentElement;
	let gl, at = {}, count = 0, place = null, shown = figures[0], turning = false;

	const VERTEX = `
		attribute vec3 p;
		uniform vec2 lean, size, move;
		uniform float scale, gap, foot, aside, back;
		uniform bool stands;
		const float S = ${Math.sin(TILT).toFixed(6)}, C = ${Math.cos(TILT).toFixed(6)}, DEEP = ${DEEP.toFixed(1)}, RISE = ${RISE.toFixed(3)};
		vec2 onWall() { return p.xy + (p.z + gap) * lean; }
		// back: how far the light travels back for each unit it drops. It drops to the
		// floor, or as far as the wall lets it; what is left of her height stands on the wall.
		vec2 onFloorAndWall() {
			float v = p.y - foot;
			float high = max(p.z * S - v * C, 0.0), near = v * S + p.z * C;
			float drop = min(high, (DEEP + near * S / RISE) / back);
			return vec2(p.x + drop * back * aside, foot + near * S - drop * back * RISE - (high - drop) * C);
		}
		void main() {
			vec2 q = (stands ? onFloorAndWall() : onWall()) * scale + move;
			gl_Position = vec4(q.x / size.x * 2.0 - 1.0, 1.0 - q.y / size.y * 2.0, 0.0, 1.0);
		}`;
	const FRAGMENT = 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }';

	function shader(type, text) {
		const s = gl.createShader(type);
		gl.shaderSource(s, text);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
		return s;
	}

	function setUp() {
		gl = gl || canvas.getContext('webgl', { antialias: true, alpha: true, depth: false });
		if (!gl) throw new Error('this browser has no WebGL');
		const prog = gl.createProgram();
		gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX));
		gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
		gl.linkProgram(prog);
		if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog));
		gl.useProgram(prog);
		['lean', 'size', 'move', 'scale', 'gap', 'stands', 'foot', 'aside', 'back'].forEach(n => { at[n] = gl.getUniformLocation(prog, n); });
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		const p = gl.getAttribLocation(prog, 'p');
		gl.enableVertexAttribArray(p);
		gl.vertexAttribPointer(p, 3, gl.SHORT, false, 0, 0);
		load();
	}

	// The shown figure's solid, handed to the canvas; none until its file has come
	function load() {
		count = 0;
		if (!gl || !shown.solid) return;
		const head = new Uint16Array(shown.solid, 0, 2);
		count = head[1] * 3;
		gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(shown.solid, 4, head[0] * 3), gl.STATIC_DRAW);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(shown.solid, 4 + head[0] * 6, count), gl.STATIC_DRAW);
		const { gap, floor } = shown.svg.dataset;   // in the drawing's units: the wall to her furthest part; or where the floor is
		gl.uniform1i(at.stands, floor ? 1 : 0);
		gl.uniform1f(at.gap, Number(gap || 0));
		gl.uniform1f(at.foot, Number(floor || 0));
	}

	// The canvas is the page's full width and the page's height round her, so the shadow
	// is cut by nothing but the edges of the page.
	function measure() {
		const box = stage.getBoundingClientRect(), page = document.body.getBoundingClientRect();
		const m = shown.svg.getScreenCTM();
		const w = root.clientWidth, above = Math.min(box.top - page.top, box.height), below = Math.min(page.bottom - box.bottom, box.height);
		const h = above + box.height + below, sharp = Math.min(SHARP, window.devicePixelRatio || 1);
		canvas.style.left = -box.left + 'px';
		canvas.style.top = -above + 'px';
		canvas.style.width = w + 'px';
		canvas.style.height = h + 'px';
		canvas.width = Math.round(w * sharp);
		canvas.height = Math.round(h * sharp);
		place = { w, h, scale: m.a, x: m.e, y: m.f - box.top + above };
		draw();
	}

	function draw() {
		if (!gl || !place || gl.isContextLost()) return;
		const x = parseFloat(root.style.getPropertyValue('--page-shadow-x')) || 0;
		const y = parseFloat(root.style.getPropertyValue('--page-shadow-y')) || 0;
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (!count) return;
		gl.uniform2f(at.lean, x * LEAN, y * LEAN);
		gl.uniform1f(at.aside, x / 20 * SIDE);   // the light's own reach: 20px at most (page-light.js)
		gl.uniform1f(at.back, 0.9 * Math.exp(-y / 20));
		gl.uniform2f(at.size, place.w, place.h);
		gl.uniform2f(at.move, place.x, place.y);
		gl.uniform1f(at.scale, place.scale);
		gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
	}

	// A phone may take the drawing surface back while the page is away
	canvas.addEventListener('webglcontextlost', e => e.preventDefault());
	canvas.addEventListener('webglcontextrestored', () => {
		try { setUp(); draw(); }
		catch (err) { TDC.error(AREA, 'her shadow could not be drawn again.', err, status); }
	});

	async function change() {
		if (turning) return;
		turning = true;
		const from = shown, focused = document.activeElement === from.svg;
		const less = typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;
		const fade = less ? 0 : (parseFloat(getComputedStyle(root).getPropertyValue('--live-fade')) || 0.5) * 1000;
		const wait = () => new Promise(done => setTimeout(done, fade));
		stage.classList.add('is-away');
		await wait();
		shown = figures[1 - figures.indexOf(from)];
		from.svg.setAttribute('hidden', '');
		shown.svg.removeAttribute('hidden');
		if (focused) shown.svg.focus({ preventScroll: true });
		load();
		measure();
		stage.classList.remove('is-away');
		await wait();
		turning = false;
	}
	figures.forEach(({ svg }) => {
		svg.addEventListener('click', change);
		svg.addEventListener('keydown', e => {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			change();
		});
	});

	async function fetchSolid(figure) {
		const res = await fetch(figure.svg.dataset.caster);
		if (!res.ok) throw new Error('HTTP ' + res.status);
		figure.solid = await res.arrayBuffer();
		if (gl && figure === shown) { load(); draw(); }
	}

	(async () => {
		try {
			await fetchSolid(figures[0]);
			setUp();
			measure();
			new ResizeObserver(measure).observe(stage);
			new ResizeObserver(measure).observe(document.body);
			new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['style'] });
			await fetchSolid(figures[1]);
		} catch (err) {
			TDC.error(AREA, 'her shadow could not be drawn.', err, status);
		}
	})();
})();
