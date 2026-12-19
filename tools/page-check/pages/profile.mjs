// A player's profile and the Account card (docs/systems/players.md, "The
// profile page"), on the local copy:
//   Player 01   their own profile: the rating on the hero's right with its
//               30-day line, four number tiles, the star, Where you stand,
//               a tile opens its list (Matches and Frames as many as the
//               tile counts), the section switch (each of the six shows its
//               own, every part a drawing or what it waits for; Events holds
//               Leagues, Tournaments, League nights and Matches), Rating over
//               time, the year, Streaks, Moments; the hero's parts open their cards (Personal details
//               kept on Save and read again, Picture, Details from the empty
//               space), Form a square a match (a tapped square shows its match in a hint card), the
//               match filter as one switch, rows in their state's colour; More
//               opens the Account card, each of its screens in turn (an ID
//               added: passport, the country by search); the old Account
//               address forwards to the profile with the card open on
//               Notifications; /players/ finds a player through the add box.
//   Player 02   Player 01's profile: Compare first, the same graphs drawn once
//               with both players (green the left, cream the right), every
//               section too, a tile's
//               list with a switch for whose, two rows
//               of squares, Compare someone else as the add box; the names
//               open Details, never your Personal details; nothing of the
//               owner's opens.
//   signed out  is asked to sign in.

const card = 'dialog.mg-card[open]';
const closeCard = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 600 };
const title = (words) => `(() => { const t = document.querySelector('${card} h2'); return t && t.textContent === ${JSON.stringify(words)} ? null : 'the card is titled ' + (t ? t.textContent : 'nothing'); })()`;
const row = (key) => `(() => { const b = document.querySelector('${card} .mg-person-row[data-act=${key}]'); if (!b) return 'the Account card has no ${key} row'; b.click(); return null; })()`;
const back = { name: 'back to the list', eval: `(() => { const b = document.querySelector('${card} .mg-card-back'); if (!b || b.hidden) return 'no Back on the screen'; b.click(); return null; })()`, wait: 700 };
const type = (sel, words) => `(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i) return 'nothing matches ${sel}'; i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event('input', { bubbles: true })); return null; })()`;
// A section past the first (UV, 18 Dec): shown alone, kept in the address, and
// each of its parts a drawing or the words for what it waits for; no error.
const filled = (key) => `(() => {
	const box = document.getElementById('pp-sec-${key}');
	if (!box || box.hidden) return '${key} is not shown';
	const bare = [...box.querySelectorAll('.pp-graph, #pp-rivals, #pp-clubs')].filter((g) => !g.hidden && !g.closest('[hidden]') && g.id !== 'pp-lengths' && !g.querySelector('svg, .pp-empty, .ps-rival, .ps-club'));
	if (bare.length) return bare.map((g) => g.id).join(', ') + ' empty, with no words';
	const t = document.getElementById('pp-status').textContent;
	return /TDC \\(Error\\)/.test(t) ? t : null;
})()`;
const sections = (keys) => keys.flatMap((key) => [
	{ name: key, click: `#pp-secs [data-sec=${key}]`, wait: 500 },
	{ name: key + ' shown, in the address', eval: `new URLSearchParams(location.search).get('s') === '${key}' && document.getElementById('pp-sec-overview').hidden ? null : '${key} is not the section shown'` },
	{ name: key + ': each part drawn or waiting', eval: filled(key), shot: { of: '#pp-sec-' + key } }
]);
const tileSum = (key) => `[...document.querySelectorAll('#pp-numbers [data-list=${key}] .mg-tile-val')].slice(-1)[0].textContent.split('–').map(Number).reduce((a, b) => a + b, 0)`;
const tileCard = (key, words, counted) => [
	{ name: 'tap the ' + words + ' tile', click: '#pp-numbers [data-list=' + key + ']', wait: 800 },
	{ name: words, eval: title(words) },
	{ name: words + ': ' + (counted || 'a list'), eval: counted === 'a row a match'
		? `(() => { const n = document.querySelectorAll('${card} .mg-rrow').length, t = ${tileSum(key)}; return n === t ? null : n + ' rows for ' + t + ' on the tile'; })()`
		: counted === 'a square a frame'
			? `(() => { const n = document.querySelectorAll('${card} .mg-rrow-sq').length, t = ${tileSum(key)}; return n === t ? null : n + ' squares for ' + t + ' frames on the tile'; })()`
			: `document.querySelector('${card} :is(.mg-rrow, .pp-empty)') ? null : 'the card lists nothing'`, shot: true },
	{ name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 600 }
];
const screen = (key, words, shows) => [
	{ name: 'open ' + words, eval: row(key), wait: 900 },
	{ name: words, eval: title(words) },
	{ name: words + ' shows', expect: card + ' ' + shows, shot: true }
];

export default {
	db: 'local',
	as: ['player', 'player2', 'signed-out'],
	path: (seed) => '/players/?p=' + seed.players[0].player_id,
	ready: '!document.getElementById("pp-body").hidden || !!document.querySelector("dialog[open]") || /sign in/i.test(document.getElementById("pp-status").textContent)',
	steps: (seed, visitor) => {
		if (visitor === 'signed-out') return [
			{ name: 'asked to sign in', eval: 'document.getElementById("pp-body").hidden ? null : "a profile is shown to somebody signed out"', shot: true }
		];
		if (visitor === 'player2') return [
			{ name: 'Compare opens first', expect: '#pp-c-head:not([hidden]) .pp-c-who[data-side=them]', wait: 800, shot: 'full' },
			{ name: 'the heads', shot: { of: '.pp-c-head' } },
			{ name: 'tap the Matches tile', click: '#pp-numbers [data-list=matches]', wait: 800 },
			{ name: 'whose: the page\'s player first', eval: `(() => { const s = document.querySelectorAll('${card} .mg-stops-stop'); if (s.length !== 2) return s.length + ' stops over the list'; return document.querySelector('${card} .mg-stops-name').textContent === 'Player 01' ? null : 'the switch starts on ' + document.querySelector('${card} .mg-stops-name').textContent; })()`, shot: true },
			{ name: 'the other player', click: card + ' .mg-stops-stop[data-stop=me]', wait: 500 },
			{ name: 'their matches', expect: card + ' .mg-rrow-mark.is-me', shot: true },
			{ name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 600 },
			{ name: 'one star, two players', eval: '(() => { const n = document.querySelectorAll("#pp-star svg").length; return n === 1 ? null : n + " stars on Compare"; })()' },
			{ name: 'Where you stand, both', eval: '(() => { const d = document.querySelectorAll("#pp-stand .pg-dot"), t = document.querySelectorAll("#pp-stand .pg-dot.is-them"); return d.length && t.length && t.length < d.length ? null : d.length + " dots, " + t.length + " of them cream"; })()', shot: { of: '#pp-stand' } },
			{ name: 'Rating over time, two lines', eval: '(() => { const n = document.querySelectorAll("#pp-trend .pg-line").length; return n === 2 ? null : n + " lines"; })()', shot: { of: '#pp-trend' } },
			{ name: 'form, two rows', shot: { of: '#pp-form' } },
			{ name: 'two rows of squares', eval: '(() => { const n = document.querySelectorAll("#pp-form .mg-sq-meter").length; return n === 2 ? null : n + " rows of squares on Compare"; })()' },
			{ name: 'the year, one calendar', eval: '(() => { const n = document.querySelectorAll("#pp-year svg").length; return n === 1 ? null : n + " calendars"; })()', shot: { of: '#pp-year' } },
			{ name: 'Moments and the numbers side by side', expect: '#pp-about-section:not([hidden]) #pp-c-about tr', shot: { of: '#pp-about-section' } },
			...sections(['break', 'pressure', 'opponents', 'game']),
			{ name: 'Events', click: '#pp-secs [data-sec=events]', wait: 600 },
			{ name: 'a league both play in, first', expect: '#pp-teams .pp-team-shared', shot: { of: '#pp-sec-events' } },
			{ name: 'one switch for the matches', eval: '(() => { const n = document.querySelectorAll("#pp-sec-events .pp-mtabs .mg-stops-stop").length; return n === 4 ? null : n + " stops on the matches switch"; })()' },
			{ name: 'back to the overview', click: '#pp-secs [data-sec=overview]', wait: 400 },
			{ name: 'tap the left head', click: '.pp-c-who[data-side=mine]', wait: 500 },
			{ name: 'Compare someone else: the add box', expect: '#pp-c-pick:not([hidden]) .mg-add-box input[type=search]' },
			{ name: 'search', eval: type('#pp-c-pick-input', 'Player 03'), wait: 1300 },
			{ name: 'a player found', expect: '#pp-c-pick .pick-result .person-name', shot: true },
			{ name: 'pick them', eval: '(() => { const b = [...document.querySelectorAll("#pp-c-pick .pick-result")].find((r) => r.querySelector(".person-name").textContent === "Player 03"); if (!b) return "Player 03 is not among the results"; b.click(); return null; })()', wait: 1500 },
			{ name: 'Player 03 on the left', eval: '/Player 03/.test(document.querySelector(".pp-c-who[data-side=mine]").textContent) && new URLSearchParams(location.search).has("vs") ? null : "the left head says " + document.querySelector(".pp-c-who[data-side=mine]").textContent', shot: true },
			{ name: 'the Profile tab', click: '#pp-views [data-tab=profile]', wait: 600 },
			{ name: 'their profile alone', eval: 'document.getElementById("pp-c-head").hidden && document.querySelectorAll("#pp-trend .pg-line").length === 1 ? null : "the Profile tab still compares"', shot: 'full' },
			{ name: 'their names open Details', click: '.pp-names', wait: 600 },
			{ name: 'the Details card', expect: card + ' .mg-facts', shot: true },
			{ name: 'no Save on Details', eval: `document.querySelector('${card} .mg-card-save').hidden ? null : 'Details has a Save'` },
			closeCard,
			{ name: 'their picture opens no card', eval: `(() => { document.getElementById('pp-pic').click(); return document.querySelector('${card}') ? 'somebody else\\'s picture opened a card' : null; })()`, wait: 500 },
			{ name: 'put the large picture away', eval: 'window.dispatchEvent(new Event("pointerdown")), null', wait: 600 },
			{ name: 'More is not theirs to open', eval: `(() => { document.getElementById('pp-more').click(); return document.querySelector('${card}') ? 'More opened a card on somebody else\\'s profile' : null; })()`, wait: 400 }
		];
		return [
			{ name: 'your own profile', expect: '#pp-star svg', wait: 800, shot: 'full' },
			{ name: 'the hero', shot: { of: '.pp-hero' } },
			{ name: 'the rating and its 30 days', eval: '(() => { const n = document.querySelector("#pp-rate .pg-rate-num"), m = document.querySelector("#pp-rate .pg-rate-moved"); if (!n || !/^\\d+\\.\\d\\d$/.test(n.textContent)) return "the rating reads " + (n ? n.textContent : "nothing"); return m && /30 days/.test(m.textContent) ? null : "no line for 30 days"; })()' },
			{ name: 'four numbers', eval: '(() => { const n = document.querySelectorAll("#pp-numbers .mg-tile").length; return n === 4 ? null : n + " number tiles"; })()' },
			...tileCard('matches', 'Matches', 'a row a match'),
			...tileCard('frames', 'Frames', 'a square a frame'),
			...tileCard('events', 'Events'),
			...tileCard('titles', 'Titles'),
			{ name: 'Where you stand', eval: 'document.querySelectorAll("#pp-stand .pg-track").length === 5 && document.querySelector("#pp-stand .pg-dot") ? null : "Where you stand has no rows"', shot: { of: '#pp-stand' } },
			{ name: 'Rating over time', expect: '#pp-trend svg .pg-line', shot: { of: '#pp-trend' } },
			{ name: 'the year', expect: '#pp-year svg .pg-night', shot: { of: '#pp-year' } },
			{ name: 'Moments', shot: { of: '#pp-moments' } },
			{ name: 'no comparing on your own', eval: 'document.getElementById("pp-c-head").hidden && document.getElementById("pp-about-section").hidden ? null : "your own profile compares"' },
			{ name: 'form as squares', eval: '(() => { const m = document.querySelector("#pp-form .mg-sq-meter"); if (!m) return "no squares in Form"; const n = m.querySelectorAll(".mg-sq-box").length; return n >= 1 && n <= 10 ? null : n + " squares"; })()' },
			{ name: 'tap a square', eval: '(() => { document.querySelector("#pp-form .mg-sq-box").click(); const c = document.querySelector(".mg-hint[data-shown]"); if (!c) return "no hint card"; return c.querySelector(".mg-rrow") && /^(Won|Lost|Drew)/.test(c.querySelector(".mg-hint-line b").textContent) ? null : "the card says: " + c.textContent; })()', shot: true },
			{ name: 'Streaks', eval: filled('overview'), shot: { of: '#pp-streaks' } },
			...sections(['break', 'pressure', 'opponents', 'game']),
			{ name: 'Events', click: '#pp-secs [data-sec=events]', wait: 600 },
			{ name: 'Events shown, the overview put away', eval: '!document.getElementById("pp-sec-events").hidden && document.getElementById("pp-sec-overview").hidden && new URLSearchParams(location.search).get("s") === "events" ? null : "the Events section is not the one shown"' },
			{ name: 'Events: each part drawn or waiting', eval: filled('events') },
			{ name: 'a league, a small banner', expect: '#pp-teams .mg-small.pp-team', shot: { of: '#pp-teams .mg-small.pp-team' } },
			{ name: 'the matches', shot: { of: '#pp-matches' } },
			{ name: 'rows in their state, no strip', eval: '(() => { const rows = [...document.querySelectorAll("#pp-matches .mg-match-row")]; if (!rows.length) return "no match rows"; if (rows.some((r) => !r.querySelector(".mg-match-row-pic > *"))) return "a row has no picture"; return rows.every((r) => /is-(scheduled|in_progress|complete|abandoned)/.test(r.className)) ? null : "a row has no state"; })()' },
			{ name: 'the switch', eval: '(() => { const s = document.querySelectorAll("#pp-sec-events .pp-mtabs .mg-stops-stop"); return s.length === 4 ? null : s.length + " stops"; })()' },
			{ name: 'switch to Leagues', click: '#pp-sec-events .pp-mtabs .mg-stops-stop[data-stop=league]', wait: 500 },
			{ name: 'Leagues chosen', eval: 'document.querySelector("#pp-sec-events .pp-mtabs .mg-stops-name").textContent === "Leagues" ? null : "the switch says " + document.querySelector("#pp-sec-events .pp-mtabs .mg-stops-name").textContent', shot: { of: '#pp-sec-events .pp-mtabs' } },
			{ name: 'back to All', click: '#pp-sec-events .pp-mtabs .mg-stops-stop[data-stop=all]', wait: 400 },
			{ name: 'back to the overview', click: '#pp-secs [data-sec=overview]', wait: 400 },
			{ name: 'tap the names', click: '.pp-names', wait: 1800 },
			{ name: 'Personal details', eval: title('Personal details') },
			{ name: 'a picture chosen on Personal details', eval: `(async () => {
				const q = (c) => document.querySelector('${card} ' + c), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
				if (!q('.mg-account-pic .mg-card-player-pic')) return 'no picture on Personal details';
				const c = document.createElement('canvas'); c.width = c.height = 600;
				const g = c.getContext('2d'); g.fillStyle = '#2a6'; g.fillRect(0, 0, 600, 600);
				const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
				const d = new DataTransfer(); d.items.add(new File([blob], 'me.png', { type: 'image/png' }));
				const i = q('input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true }));
				for (let n = 0; n < 30 && !(q('.mg-card-player-pic img') && q('.mg-card-player-pic img').src.startsWith('data:')); n++) await sleep(150);
				return q('.mg-card-player-pic img') ? null : 'the picture chosen is not shown: ' + q('.status').textContent;
			})()` },
			{ name: 'type a first name and a surname', eval: `(() => { const i = document.querySelectorAll('${card} input[type=text]'); if (i.length !== 3) return i.length + ' fields on Personal details'; i[1].value = 'Paige'; i[2].value = 'Checker'; return null; })()`, shot: true },
			{ name: 'give a nationality, by search', eval: `(async () => {
				const q = (c) => document.querySelector('${card} ' + c), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
				if (q('.mg-nationality:not([hidden]) .mg-remove')) { q('.mg-nationality .mg-remove').click(); await sleep(600); }
				const i = q('.mg-add-box input[type=search]');
				if (!i || !i.getBoundingClientRect().width) return 'no search for a country';
				i.value = 'portug'; i.dispatchEvent(new Event('input', { bubbles: true }));
				for (let n = 0; n < 20 && !q('.mg-add-box .pick-result'); n++) await sleep(150);
				const found = q('.mg-add-box .pick-result');
				if (!found || found.textContent !== 'Portugal') return 'the search found ' + (found ? found.textContent : 'nothing');
				found.click(); await sleep(600);
				if (i.getBoundingClientRect().width) return 'the search is still there once a country is chosen';
				return q('.mg-nationality').textContent === 'Portugal' ? null : 'the card says ' + q('.mg-nationality').textContent;
			})()`, shot: true },
			{ name: 'Save', click: card + ' .mg-card-save', wait: 1800 },
			{ name: 'the names kept and read again', eval: `document.querySelector('${card}') ? 'the card stayed up: ' + document.querySelector('${card} .status').textContent : /Paige/.test(document.getElementById('pp-full').textContent) ? null : 'the hero says ' + document.getElementById('pp-full').textContent`, shot: true },
			{ name: 'the picture kept by the same Save, the menu too', eval: `(() => { const i = document.querySelector('#pp-pic img'); return i && i.src.includes('player-avatars') ? null : 'the hero has no picture'; })()` },
			{ name: 'tap the picture', click: '#pp-pic', wait: 600 },
			{ name: 'the Picture card', eval: title('Picture') },
			{ name: 'a picture to choose', expect: card + ' .mg-card-preview .mg-card-player-pic', shot: true },
			closeCard,
			{ name: 'tap the hero\'s empty space', eval: 'document.querySelector(".pp-hero").click(), null', wait: 600 },
			{ name: 'the Details card', expect: card + ' .mg-facts', shot: true },
			{ name: 'the nationality on it', eval: `/Nationality\s*Portugal/.test(document.querySelector('${card} .mg-facts').textContent) ? null : 'Details reads ' + document.querySelector('${card} .mg-facts').textContent` },
			closeCard,
			{ name: 'Personal details again', click: '.pp-names', wait: 1800 },
			{ name: 'Remove the picture, and Save', eval: `(() => { const b = document.querySelector('${card} .mg-account-pic .btn-danger'); if (!b || b.hidden) return 'no Remove beside the picture'; b.click(); document.querySelector('${card} .mg-card-save').click(); return null; })()`, wait: 1800 },
			{ name: 'the picture gone, the names still there', eval: `document.querySelector('${card}') ? 'the card stayed up: ' + document.querySelector('${card} .status').textContent : document.querySelector('#pp-pic img') ? 'the hero still has a picture' : /Paige/.test(document.getElementById('pp-full').textContent) ? null : 'the names went'` },
			{ name: 'More', click: '#pp-more', wait: 1200 },
			{ name: 'the Account card', eval: title('Account') },
			{ name: 'its rows', eval: `(() => { const keys = [...document.querySelectorAll('${card} .mg-person-row')].map((b) => b.dataset.act).join(' '); return keys === 'details signin password devices notifications id credits redeem' ? null : 'the rows are: ' + keys; })()`, shot: true },
			...screen('details', 'Personal details', '.mg-nationality:not([hidden])'), back,
			...screen('signin', 'Sign-in and email', '.mg-facts'), back,
			...screen('password', 'Password', 'input[type=password]'), back,
			...screen('devices', 'Where you’re signed in', '.mg-account-item .mg-account-mark'), back,
			...screen('notifications', 'Notifications', 'input[type=checkbox]'),
			{ name: 'a switch a category and an email', eval: `(() => { const n = document.querySelectorAll('${card} input[type=checkbox]').length; return n >= 10 ? null : n + ' switches'; })()` },
			{ name: 'turn Leagues off', eval: `(() => { const b = document.getElementById('mg-account-push-league'); if (!b) return 'no Leagues switch'; b.click(); return null; })()`, wait: 1200 },
			{ name: 'kept', eval: `(async () => { const { data, error } = await supabaseClient.rpc('tdc_notification_prefs'); if (error) return error.message; const p = data.find((x) => x.category === 'league'); return p && p.push_enabled === false ? null : 'Leagues is still on in the database'; })()` },
			{ name: 'turn Leagues on again', eval: `(() => { document.getElementById('mg-account-push-league').click(); return null; })()`, wait: 1200 },
			back,
			// An ID is added once: a later run on the same database finds it there
			{ name: 'open ID', eval: row('id'), wait: 900 },
			{ name: 'ID', eval: title('ID') },
			{ name: 'ID shows', expect: card + ' :is(.mg-choice-row, .mg-account-id)', shot: true },
			{ name: 'add a passport, the country by search', eval: `(async () => {
				const q = (c) => document.querySelector('${card} ' + c), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
				if (q('.mg-account-id')) return null;
				q('.mg-choice-row [data-choice=passport]').click();
				await sleep(500);
				const i = q('.mg-account-country input[type=search]');
				if (!i) return 'no country search for a passport';
				i.value = 'South Af';
				i.dispatchEvent(new Event('input', { bubbles: true }));
				for (let n = 0; n < 20 && !q('.mg-account-country .pick-result'); n++) await sleep(150);
				const found = q('.mg-account-country .pick-result');
				if (!found) return 'no country found';
				found.click();
				await sleep(400);
				if (!q('.mg-account-country .mg-account-sub').textContent.includes('South Africa (ZA)')) return 'the country chosen says ' + q('.mg-account-country .mg-account-sub').textContent;
				q('.mg-entry-set input[type=text]').value = 'A1234567';
				return null;
			})()`, shot: true },
			{ name: 'Save the ID', eval: `(() => { const b = document.querySelector('${card} .mg-card-save'); if (!b.hidden) b.click(); return null; })()`, wait: 1800 },
			{ name: 'the ID kept, masked', eval: `(() => { const t = document.querySelector('${card} .mg-account-id'); return t && /ZA •••••567/.test(t.textContent) ? (document.querySelector('${card} .mg-card-save').hidden ? null : 'Save is still offered with an ID in') : 'the ID screen says ' + document.querySelector('${card} .mg-card-body').textContent; })()`, shot: true },
			back,
			...screen('credits', 'Credits and orders', '.mg-person-row'), back,
			...screen('redeem', 'Redeem a code', 'input[type=text]'),
			closeCard,
			{ name: 'the old Account address', eval: 'location.assign("/accounts/profile/#notifications"), null', leaves: true, wait: 1500 },
			{ name: 'forwards to your profile', eval: `location.pathname === '/players/' && new URLSearchParams(location.search).get('p') === ${JSON.stringify(seed.players[0].player_id)} && !new URLSearchParams(location.search).has('account') ? null : 'it landed on ' + location.pathname + location.search` },
			{ name: 'with Notifications open', eval: title('Notifications'), shot: true },
			closeCard,
			{ name: 'find a player', goto: '/players/', wait: 800 },
			{ name: 'the add box', expect: '#pp-find-box .mg-add-box input[type=search]' },
			{ name: 'search', eval: type('#pp-find-input', 'Player 02'), wait: 1300 },
			{ name: 'found', expect: '#pp-find-box .pick-result .person-name', shot: true },
			{ name: 'a result opens the profile', eval: 'document.querySelector("#pp-find-box .pick-result").click(), null', leaves: true },
			{ name: 'Player 02\'s profile', eval: `new URLSearchParams(location.search).get('p') === ${JSON.stringify(seed.players[1].player_id)} ? null : 'it opened ' + location.search` }
		];
	}
};
