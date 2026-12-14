// The diver's shadow (UV, 14 Dec: "Let her shadow move with the light. But don't change
// her cell shading"). The page is the wall behind her. A light copy of the 3D figure
// (resources/branding/diver-caster.bin) is thrown onto it away from the site's light,
// so the shadow is the one she would cast from there: it changes shape as the light
// goes round, not only place. The drawing over it (_includes/diver.svg) never changes.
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
	const GAP = 370;       // from the wall to her furthest part, in the drawing's units
	const LEAN = 0.028;    // how far a point falls for each unit off the wall, per px of the site's own shadow
	const SHARP = 2;       // canvas pixels to a CSS pixel, at most

	const stage = document.querySelector('.diver-stage');
	const svg = stage && stage.querySelector('.diver');
	const canvas = stage && stage.querySelector('.diver-shadow');
	const status = document.querySelector('.diver-status');
	if (!svg || !canvas) { TDC.error(AREA, 'the page is missing the drawing or its shadow.', null, status); return; }

	const root = document.documentElement;
	let gl, at = {}, count = 0, solid = null, place = null;

	const VERTEX = `
		attribute vec3 p;
		uniform vec2 lean, size, move;
		uniform float scale, gap;
		void main() {
			vec2 q = (p.xy + (p.z + gap) * lean) * scale + move;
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
		['lean', 'size', 'move', 'scale', 'gap'].forEach(n => { at[n] = gl.getUniformLocation(prog, n); });
		const head = new Uint16Array(solid, 0, 2);
		count = head[1] * 3;
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(solid, 4, head[0] * 3), gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(solid, 4 + head[0] * 6, count), gl.STATIC_DRAW);
		const p = gl.getAttribLocation(prog, 'p');
		gl.enableVertexAttribArray(p);
		gl.vertexAttribPointer(p, 3, gl.SHORT, false, 0, 0);
		gl.uniform1f(at.gap, GAP);
	}

	// The canvas is the page's full width and the page's height round her, so the shadow
	// is cut by nothing but the edges of the page.
	function measure() {
		const box = stage.getBoundingClientRect(), page = document.body.getBoundingClientRect();
		const m = svg.getScreenCTM();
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
		if (!count || !place || gl.isContextLost()) return;
		const x = parseFloat(root.style.getPropertyValue('--page-shadow-x')) || 0;
		const y = parseFloat(root.style.getPropertyValue('--page-shadow-y')) || 0;
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.uniform2f(at.lean, x * LEAN, y * LEAN);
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

	(async () => {
		try {
			const res = await fetch('/resources/branding/diver-caster.bin');
			if (!res.ok) throw new Error('HTTP ' + res.status);
			solid = await res.arrayBuffer();
			setUp();
			measure();
			new ResizeObserver(measure).observe(stage);
			new ResizeObserver(measure).observe(document.body);
			new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['style'] });
		} catch (err) {
			TDC.error(AREA, 'her shadow could not be drawn.', err, status);
		}
	})();
})();
