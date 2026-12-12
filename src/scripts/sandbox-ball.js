// The ball (/sandbox/ball/; UV, 12 Dec): a ball sitting on the page as on a
// table, seen from straight above, lit by the site's light (page-light.js).
//
// It is the page's own colour, so nothing of it is painted but shade: the
// canvas is clear, and holds only how dark each point is, black at that
// strength over whatever the page is. Nothing is made lighter than the page
// (the design: nothing is lit opposite a shadow).
//
// One small program on the graphics chip works out every point, in lengths of
// the ball's radius: the table at height 0, the ball's middle at height 1, so
// it touches the table under its middle.
//   - On the ball: how far that point of its surface is turned from the light,
//     a soft shade
//   - On the page: whether the ball stands between that point and the light, a
//     hard shadow (UV), one flat tone, the theme's own shadow strength
//
// The light is read from the page's shadow (--nm-x / --nm-y on <html>): the
// ball's falls the same way, and is longer when the page's is. Drawn again only
// when the light, the theme or the size changes, so a resting light costs
// nothing.
//
// Needs: tdc.js, page-light.js (layout.html). Styles: end of sandbox.css.

(() => {
	const AREA = 'Ball';
	const LOOK = {
		size: 0.3,       // its radius, as a share of the screen's width...
		room: 0.19,      // ...and never more than this share of the height under the bar
		lean: 0.055,     // how low the light is: the shadow's length over the ball's height, for each px of the page's shadow (10 to 20)
		wrap: 0.75,      // how far past the ball's edge the light reaches round it: the softness of its shade (less, and the dark side goes flat)
		shade: 2.2       // the strength of the ball's own shade, against the page's shadows (--nm-shadow-alpha)
	};
	const MAX_DPR = 2;   // sharper than this is not seen on something this size, and costs the battery

	const statusEl = document.getElementById('ball-status');
	const stage = document.getElementById('ball-stage');
	const canvas = stage.querySelector('canvas');
	const root = document.documentElement;

	const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';
	const FRAGMENT = `
		precision highp float;
		uniform vec2 mid;      // the ball's middle, the canvas's pixels from its top left
		uniform float tall;    // the canvas's height
		uniform float r;       // the ball's radius
		uniform vec3 light;    // the way to the light: right, down the screen, up off the page
		uniform float wrap, shade;   // LOOK
		uniform float thrown;  // the strength of the shadow on the page
		uniform float grain;   // one step of the page's own colour

		float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

		void main() {
			vec2 here = vec2(gl_FragCoord.x, tall - gl_FragCoord.y);
			vec2 p = (here - mid) / r;
			float d2 = dot(p, p);

			// The page
			float along = dot(light, vec3(-p, 1.0));       // how far toward the light the ball's middle is
			float off = sqrt(max(d2 + 1.0 - along * along, 0.0)) - 1.0;   // how far the line to the light misses the ball by
			float page = 1.0 - thrown * clamp(0.5 - off * r, 0.0, 1.0);     // its edge smoothed over a pixel

			// The ball
			vec3 n = vec3(p, sqrt(max(1.0 - d2, 0.0)));
			float lit = clamp((dot(n, light) + wrap) / (1.0 + wrap), 0.0, 1.0);
			float ball = 1.0 - shade * (1.0 - lit);

			// The ball's edge, smoothed over a pixel
			float on = clamp((1.0 - sqrt(d2)) * r + 0.5, 0.0, 1.0);
			float dark = 1.0 - mix(page, ball, on);
			// A dark page has few steps between it and black, which would show as
			// rings: each pixel rounds its own way, so they melt together
			dark += (noise(here) - 0.5) * grain * on;
			gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(dark, 0.0, 1.0));
		}`;

	let gl = null, at = null, queued = false;

	function fail(message, detail) { gl = null; TDC.error(AREA, message, detail, statusEl); }

	function setUp() {
		gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
		if (!gl) { fail('this browser could not start its 3D drawing (WebGL), so the ball cannot be shown.'); return false; }
		const program = gl.createProgram();
		for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
			const shader = gl.createShader(type);
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { fail('the ball\'s drawing could not be prepared.', gl.getShaderInfoLog(shader)); return false; }
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { fail('the ball\'s drawing could not be prepared.', gl.getProgramInfoLog(program)); return false; }
		gl.useProgram(program);
		// One triangle over the whole canvas
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		const spot = gl.getAttribLocation(program, 'at');
		gl.enableVertexAttribArray(spot);
		gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
		at = {};
		for (const name of ['mid', 'tall', 'r', 'light', 'wrap', 'shade', 'thrown', 'grain']) at[name] = gl.getUniformLocation(program, name);
		return true;
	}

	function draw() {
		queued = false;
		if (!gl || gl.isContextLost()) return;
		const box = canvas.getBoundingClientRect(), room = stage.getBoundingClientRect();
		if (!(box.width > 0) || !(room.height > 0)) return;
		const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
		const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
		if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

		const cs = getComputedStyle(root);
		const num = (name, fallback) => { const v = parseFloat(cs.getPropertyValue(name)); return Number.isFinite(v) ? v : fallback; };
		const x = num('--nm-x', 0), y = num('--nm-y', 10), strength = num('--nm-shadow-alpha', 0.35);
		// The way to the light: against the shadow, as far over as the shadow is long
		const lx = -x * LOOK.lean, ly = -y * LOOK.lean, len = Math.hypot(lx, ly, 1);
		const ground = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [32]).slice(0, 3).map(Number);

		gl.viewport(0, 0, w, h);
		gl.uniform2f(at.mid, (room.left + room.width / 2 - box.left) * dpr, (room.top + room.height / 2 - box.top) * dpr);
		gl.uniform1f(at.tall, h);
		gl.uniform1f(at.r, Math.min(room.width * LOOK.size, room.height * LOOK.room) * dpr);
		gl.uniform3f(at.light, lx / len, ly / len, 1 / len);
		gl.uniform1f(at.wrap, LOOK.wrap);
		gl.uniform1f(at.shade, Math.min(1, LOOK.shade * strength));
		gl.uniform1f(at.thrown, strength);
		gl.uniform1f(at.grain, 1 / Math.max(1, ...ground));
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
	function redraw() {
		if (queued) return;
		queued = true;
		requestAnimationFrame(draw);
	}

	// A phone may take the graphics chip back while the page is away
	canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); console.warn(`[${AREA}] The drawing was taken back by the device; it is drawn again when it returns.`); });
	canvas.addEventListener('webglcontextrestored', () => { if (setUp()) redraw(); });

	if (!setUp()) return;
	// page-light.js writes the light on <html>'s style, only when it has changed; prefs.js the theme
	new MutationObserver(redraw).observe(root, { attributes: true, attributeFilter: ['style', 'data-theme'] });
	new ResizeObserver(redraw).observe(stage);
	redraw();
})();
