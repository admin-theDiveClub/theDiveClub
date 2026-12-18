// Every tap lands (UV, 18 Dec: "make sure that all inputs land"). A padel
// match in free play made in the database as Player 01, against Player 02;
// on the match page, with every call held back 250 to 500 ms as on a slow
// line, eight scores each tapped the moment the save before it comes back
// (before the page has read the card back: where UV's taps were lost), then
// four more 60 ms apart. Every game must be on the card in the order tapped,
// numbered 1 to 12 with none missing, the screen showing the same, and no
// "Someone else has scored". Before 18 Dec such a tap went out with an old
// card version and was refused, the tap behind it dropped, and a game number
// could be skipped (match.js nextFrameNo; migration
// 20261218062912_frames_in_order). On the local copy, one width: it writes.
const TAPS = 'aahahaaahhah';
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'typeof supabaseClient !== "undefined"',
	steps: (seed) => [
		step('a padel match in free play', `
			const rules = Object.assign(TDCMatchDef.rulesFor('padel'), { win_condition_type: 'free_play', draws_allowed: true });
			const id = await must(supabaseClient.rpc('tdc_create_match', { p_opponent_player_id: ${JSON.stringify(seed.players[1].player_id)}, p_rules: rules }), 'create');
			sessionStorage.setItem('pc.qt', id);
			location.assign('/match/?id=' + id + '&db=local');
			return null;`, { leaves: true }),
		step('twelve taps on a slow line', `
			if (!(await until(() => $('#mv-new-score-away') && !$('#mv-new-score-away').disabled))) return 'the scores never came';
			await sleep(800);
			const left = [...${JSON.stringify(TAPS)}];
			const tap = () => { const t = left.shift(); if (t) $('#mv-new-score-' + (t === 'h' ? 'home' : 'away')).click(); };
			const f = window.fetch;
			window.fetch = async (...a) => {
				const u = String((a[0] && a[0].url) || a[0]);
				await sleep(250 + Math.random() * 250);
				const r = await f.apply(window, a);
				if (/tdc_record_frame/.test(u) && left.length > 4) setTimeout(tap, 10);
				return r;
			};
			tap();
			if (!(await until(() => left.length === 4, 60000))) return 'the taps on each save stopped at ' + left.length + ' left';
			await sleep(10);
			for (let i = 0; i < 4; i++) { tap(); await sleep(60); }
			await until(() => false, 4000);
			window.fetch = f;
			return null;`),
		step('all twelve on the card, in order', `
			const want = ${JSON.stringify(TAPS)};
			const num = (side) => Number($('#mv-new-score-' + side + ' .mv-new-score-num').textContent);
			const h = [...want].filter((t) => t === 'h').length, a = want.length - h;
			if (!(await until(() => num('home') === h && num('away') === a))) return 'the screen shows ' + num('home') + '–' + num('away') + ', not ' + h + '–' + a;
			if (typeof TDCNet !== 'undefined') await TDCNet.quiet();
			await sleep(1500);
			if (/Someone else has scored/.test(document.body.textContent)) return 'the page says someone else has scored';
			const rows = await must(supabaseClient.from('tbl_frames').select('frame_no, winner_side').eq('match_id', sessionStorage.getItem('pc.qt')).order('frame_no'), 'read');
			const got = rows.map((r) => r.frame_no + (r.winner_side === 'home' ? 'h' : 'a')).join(' ');
			const exp = [...want].map((t, i) => (i + 1) + t).join(' ');
			if (got !== exp) return 'the card holds ' + got + ', tapped ' + exp;
			return num('home') === h && num('away') === a ? null : 'the screen moved to ' + num('home') + '–' + num('away');`, { shot: true })
	]
};
