// The QR card's Share (UV, 10 Dec): a picture of the event and a message with
// its short link (parts/share-picture.js). On the seed's full tournament (a
// picture-less shield, a date a week on, two venues, a director and a
// referee), for the director, a player and signed out, since anyone who can
// see the page may share it.
//
// The phone's share sheet and a computer's download are the browser's, so the
// page is handed stand-ins before it loads (preload): at 420 a touch screen
// whose share sheet takes files (the message copied as well, for WhatsApp on an
// iPhone, which drops it), at 1280 a mouse, the download and the copied
// message caught. Either way the picture and the message are kept as JSON
// beside the screenshots (the picture as a data: URL), to be looked at and
// read by a QR reader afterwards. Nothing is written to the database.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
`;
const js = (body) => '(async () => { ' + H + body + ' })()';

// The stand-ins: what the page shares or saves is kept on window.pcShared
const preload = (seed, visitor, width) => `(() => {
	const touch = ${width < 600};
	let copied = null;
	Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied = t; } } });
	const keep = (file, text, how) => {
		const r = new FileReader();
		r.onload = () => { window.pcShared = { how, text, copied, name: file.name, type: file.type, size: file.size, data: r.result }; };
		r.readAsDataURL(file);
	};
	const mm = window.matchMedia.bind(window);
	window.matchMedia = (q) => (/pointer:\\s*coarse/.test(q) ? { matches: touch, media: q, addEventListener() {}, removeEventListener() {} } : mm(q));
	if (touch) {
		navigator.canShare = (d) => !!(d && d.files);
		navigator.share = async (d) => { keep(d.files[0], d.text, 'share'); };
	} else {
		const click = HTMLAnchorElement.prototype.click;
		HTMLAnchorElement.prototype.click = function () {
			if (!this.download) return click.call(this);
			const name = this.download;
			fetch(this.href).then((r) => r.blob()).then((b) => setTimeout(() => keep(new File([b], name, { type: b.type }), copied, 'download'), 300));
		};
	}
})();`;

// Open the QR card, tap Share, check what was shared, keep it as '<name>'
const share = (name, first, link) => [
	{ name: 'banner open ' + name, expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	{ name: 'tap the QR ' + name, click: '.mg-sport .mg-qr', wait: 450 },
	{ name: 'the QR card with Share ' + name, expect: 'dialog.mg-card[open] .mg-card-qr-share', shot: true },
	{ name: 'tap Share ' + name, eval: js(`
		const b = await until(() => card() && card().querySelector('.mg-card-qr-share'));
		if (!b) return 'no Share button';
		b.click();
		const got = await until(() => window.pcShared, 15000);
		if (!got) return 'nothing was shared or saved within 15 seconds';
		const t = (got.text || '').split('\\n');
		if (!${link}.test(t[t.length - 1])) return 'the message does not end with the link: ' + JSON.stringify(got.text);
		if (!t[0].includes(${JSON.stringify(first)})) return 'the message does not start with the name: ' + JSON.stringify(got.text);
		if (got.type !== 'image/png' || !/\\.png$/.test(got.name)) return 'not a PNG: ' + got.type + ' ' + got.name;
		const img = new Image(); img.src = got.data; await img.decode();
		if (img.naturalWidth !== 1080 || img.naturalHeight < 1920) return 'the picture is ' + img.naturalWidth + ' × ' + img.naturalHeight;
		const said = card().querySelector('.status');
		if (got.copied !== got.text) return 'the message was not copied: ' + JSON.stringify(got.copied);
		if (got.how === 'download' && !/message copied/.test(said ? said.textContent : '')) return 'the card did not say the picture was saved: ' + (said ? said.textContent : '');
		if (got.how === 'share' && !await until(() => /message is copied/.test(said ? said.textContent : ''), 3000)) return 'the card did not say the message is copied: ' + (said ? said.textContent : '');
		return null;`), shot: true },
	{ name: name, dump: '(() => { const s = window.pcShared; return s ? { how: s.how, name: s.name, size: s.size, text: s.text, data: s.data } : "nothing shared"; })()' }
];

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	preload,
	// The tournament in the dark theme, again in the light (the profile menu's
	// choice, kept in the browser), then a league season's (its L- link)
	steps: (seed) => [
		...share('picture', 'Page check full', '/^https?:\\/\\/[^/]+\\/T-\\w+$/'),
		{ name: 'light theme', eval: 'localStorage.setItem("tdc.theme", "light"), null' },
		{ name: 'reload in light', goto: '/competition/?c=' + seed.full_tournament_id },
		...share('picture light', 'Page check full', '/^https?:\\/\\/[^/]+\\/T-\\w+$/'),
		{ name: 'dark theme', eval: 'localStorage.removeItem("tdc.theme"), null' },
		{ name: 'the league season', goto: '/competition/?c=' + seed.league_season_id },
		...share('picture league', 'Page check singles', '/^https?:\\/\\/[^/]+\\/(L-\\w+|competition\\/\\?c=[\\w-]+)$/')
	]
};
