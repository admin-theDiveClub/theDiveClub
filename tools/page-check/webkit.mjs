// WebKit for the page check (docs/systems/tests.md, "In WebKit"): the engine
// an iPhone's browsers run on, from Playwright's own build of it
// (playwright-core, a dev dependency: nothing of it is shipped; the browser
// itself is fetched once with `npx playwright-core install webkit`).
//
// check.mjs drives Chrome by the DevTools protocol, which WebKit does not
// speak. This answers the handful of DevTools calls check.mjs makes with
// Playwright's, so every page file and every step runs unchanged:
//   node tools/page-check/check.mjs <page> --engine webkit [--widths 420]
//
// A width under 600 is drawn as a phone: an iPhone's user agent, touch, two
// device pixels a pixel. It is WebKit on this laptop, not Safari on a phone:
// what breaks here will break there, and what passes here is still to be
// tried on the phone itself for the things only a phone has (the notch, the
// keyboard, the home screen app).

import { webkit, devices } from 'playwright-core';

const LEFT = /context was destroyed|navigat|has been closed|Target closed|frame was detached/i;

export async function launchWebkit() {
	const browser = await webkit.launch({ headless: true });
	const handlers = new Map();   // DevTools event → the functions listening
	const emit = (event, params, sessionId) => { for (const fn of handlers.get(event) || []) { try { fn(params, sessionId); } catch (e) { /* a listener's own fault */ } } };
	const sessions = new Map();   // sessionId → { context, page, scripts }
	let made = 0;

	// The first size given makes the page: in WebKit a phone's scale, touch and
	// user agent belong to the context and cannot be changed afterwards
	async function open(id, s, m) {
		s.scale = m.deviceScaleFactor || 1;
		s.context = await browser.newContext({
			viewport: { width: m.width, height: m.height }, deviceScaleFactor: m.deviceScaleFactor || 1,
			isMobile: !!m.mobile, hasTouch: !!m.mobile, locale: 'en-ZA',
			...(m.mobile ? { userAgent: devices['iPhone 14'].userAgent } : {})
		});
		for (const source of s.scripts) await s.context.addInitScript({ content: source });
		s.page = await s.context.newPage();
		s.page.on('load', () => emit('Page.loadEventFired', {}, id));
		// A ResizeObserver's "loop completed" notice is not a script's exception:
		// Chrome's DevTools does not raise one for it, so it is not passed on here
		s.page.on('pageerror', (e) => {
			if (/^ResizeObserver loop/.test(String(e && e.message || e))) return;
			emit('Runtime.exceptionThrown', { exceptionDetails: { text: String(e && e.message || e), exception: { description: String(e && (e.stack || e.message) || e) } } }, id);
		});
		s.page.on('console', (msg) => {
			const type = msg.type();
			// A request that failed is a console error here, with its address apart:
			// said with it, as Chrome's is, so the page check knows a call the local
			// copy does not serve (an edge function) from a real failure
			const at = type === 'error' && msg.location() ? msg.location().url : '';
			emit('Runtime.consoleAPICalled', { type: type === 'warn' ? 'warning' : type, args: [{ value: msg.text() + (at && !msg.text().includes(at) ? ' (' + at + ')' : '') }] }, id);
		});
	}

	const cdp = {
		on(event, fn) { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(fn); },
		async send(method, params = {}, sessionId) {
			if (method === 'Target.createBrowserContext') return { browserContextId: 'webkit-' + (++made) };
			if (method === 'Target.createTarget') { sessions.set(params.browserContextId, { scripts: [] }); return { targetId: params.browserContextId }; }
			if (method === 'Target.attachToTarget') return { sessionId: params.targetId };
			if (method === 'Target.closeTarget') { const s = sessions.get(params.targetId); if (s && s.context) await s.context.close(); sessions.delete(params.targetId); return {}; }
			if (method === 'Target.disposeBrowserContext' || method === 'Browser.close') return {};
			const s = sessions.get(sessionId);
			if (!s) throw new Error('WebKit: no page for ' + method);
			switch (method) {
				case 'Runtime.enable': case 'Log.enable': case 'Page.enable': case 'Emulation.setLocaleOverride': return {};
				case 'Emulation.setDeviceMetricsOverride':
					if (!s.page) await open(sessionId, s, params);
					else await s.page.setViewportSize({ width: params.width, height: params.height });
					return {};
				case 'Emulation.setEmulatedMedia':
					await s.page.emulateMedia({ reducedMotion: (params.features || []).some((f) => f.name === 'prefers-reduced-motion' && f.value === 'reduce') ? 'reduce' : null });
					return {};
				case 'Page.addScriptToEvaluateOnNewDocument':
					s.scripts.push(params.source);
					if (s.context) await s.context.addInitScript({ content: params.source });
					return {};
				case 'Page.navigate':
					// Returns once the address is taken, as DevTools does: the load is waited for by its event
					try { await s.page.goto(params.url, { waitUntil: 'commit', timeout: 15000 }); } catch (e) { /* the load event, or its timeout, says */ }
					return {};
				case 'Runtime.evaluate':
					try { return { result: { value: await s.page.evaluate(params.expression) } }; }
					catch (e) {
						const text = String(e && e.message || e);
						if (LEFT.test(text)) throw new Error('navigated or closed: ' + text.split('\n')[0]);
						return { exceptionDetails: { text: text.replace(/^page\.evaluate: /, '').split('\n')[0] } };
					}
				case 'Page.getLayoutMetrics': {
					const size = await s.page.evaluate('({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })');
					return { cssContentSize: size };
				}
				case 'Page.captureScreenshot': {
					// WebKit takes no picture over 32,767 device pixels a side: a longer page's is its top
					const c = params.clip, most = Math.floor(32767 / s.scale);
					const shot = await s.page.screenshot(c ? { fullPage: true, clip: { x: c.x, y: c.y, width: Math.min(c.width, most), height: Math.min(c.height, most) } } : {});
					return { data: shot.toString('base64') };
				}
				default: throw new Error('WebKit: the page check asked for ' + method + ', which tools/page-check/webkit.mjs does not answer.');
			}
		}
	};
	return { cdp, close: async () => { try { await browser.close(); } catch (e) { /* already gone */ } } };
}
