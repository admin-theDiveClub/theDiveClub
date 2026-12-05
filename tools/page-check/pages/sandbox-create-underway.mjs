// The create sandbox under way (state sandbox-underway: 8 drawn in a single
// knockout, the quarter-finals two published, a walkover, one drafted; status
// Under way): the standings in the players' place, across the card's whole
// width (ui-list 134), the knocked out grey; the bracket's cards and round
// names in their state's colours (UV, 5 Dec); rows no taller than a picture
// needs, each name in its state's colour; the compact switch above their
// heading, the table set aside for the players in columns, a picture and name
// each; a player put in focus, the rest faded, and out of it again by a
// second tap or a tap beside; the tables in their own card under the draw,
// each a small upright outline of the hero's table, in one row, a free one
// grey, a tap beside them opening the Tables card, a card's table under it
// (UV, 5 Dec); a finished match's summary; the standings' card. Signed out; nothing reaches a database.

const close = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 };

export default {
	path: '/sandbox/manage/create/',
	as: ['signed-out'],
	state: 'sandbox-underway',
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'the standings', expect: '#mg-entities .mg-standings .mg-standings-table', wait: 600, shot: true },
		{ name: 'one table across the card', eval: '(() => { const box = document.getElementById("mg-entities"), st = document.querySelector(".mg-standings"), t = st.querySelector(".mg-standings-table"); const inner = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) - parseFloat(getComputedStyle(box).paddingRight); if (getComputedStyle(st).display !== "block") return "the standings are display " + getComputedStyle(st).display; if (getComputedStyle(st, "::before").content !== "none") return "the line down the middle is drawn"; return t.getBoundingClientRect().width >= inner * 0.95 ? null : "the table is " + Math.round(t.getBoundingClientRect().width) + "px of the card\'s " + Math.round(inner) + "px"; })()' },
		{ name: 'every player a row', eval: '(() => { const n = document.querySelectorAll(".mg-standings-table tbody tr").length; return n === 8 ? null : n + " rows"; })()' },
		{ name: 'the knocked out grey', eval: '(() => { const n = document.querySelectorAll(".mg-standings-table tbody tr.is-out").length; return n === 3 ? null : n + " rows grey, not 3"; })()' },
		{ name: 'the compact switch above the standings’ heading', eval: '(() => { const v = document.querySelector("#mg-entities > .mg-entity-view"), h = document.querySelector(".mg-standings-head"); if (!v || v.hidden || !v.getClientRects().length) return "no switch shown"; return v.getBoundingClientRect().bottom <= h.getBoundingClientRect().top ? null : "the switch is not above the heading"; })()' },
		{ name: 'rows no taller than a picture needs', eval: '(() => { const tr = document.querySelector(".mg-standings-table tbody tr"), face = tr.querySelector(".mg-entity-face"); const extra = tr.getBoundingClientRect().height - face.getBoundingClientRect().height; return extra <= 6 ? null : "a row is " + Math.round(extra) + "px taller than its picture"; })()' },
		{ name: 'compact view', click: '#mg-compact', wait: 600, shot: true },
		{ name: 'the table set aside, the players in columns', eval: '(() => { if (document.querySelector(".mg-standings-table")) return "the table still shows"; const li = [...document.querySelectorAll(".mg-standings-list > li[data-key]")]; if (li.length !== 8) return li.length + " players listed"; if (li.some((x) => !x.querySelector(".mg-entity-face") || !x.querySelector(".mg-entity-display").textContent.trim())) return "a player without a picture or name"; const cols = new Set(li.map((x) => Math.round(x.getBoundingClientRect().left))).size; return cols >= 2 ? null : "one column"; })()' },
		{ name: 'the knocked out grey in the list', eval: '(() => { const n = document.querySelectorAll(".mg-standings-list > li.is-out").length; return n === 3 ? null : n + " grey, not 3"; })()' },
		{ name: 'back to the table', click: '#mg-compact', wait: 600 },
		{ name: 'the table again', eval: '(() => { const n = document.querySelectorAll(".mg-standings-table tbody tr").length; return n === 8 && !document.querySelector(".mg-standings-list") ? null : n + " rows"; })()' },
		{ name: 'names in their state’s colour', eval: '(() => { const n = (c) => document.querySelectorAll(".mg-standings-table tbody tr." + c).length; if (n("is-in") !== 3 || n("is-playing") !== 2 || n("is-out") !== 3) return "in " + n("is-in") + ", playing " + n("is-playing") + ", out " + n("is-out"); const col = (c) => getComputedStyle(document.querySelector(".mg-standings-table tbody tr." + c + " .mg-entity-display")).color; const want = (v) => { const p = document.createElement("span"); p.style.color = "var(" + v + ")"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }; if (col("is-in") !== want("--color-primary")) return "in is " + col("is-in"); if (col("is-playing") !== want("--color-warning")) return "playing is " + col("is-playing"); return null; })()' },
		{ name: 'the tables in their own card under the draw, in one row', eval: '(() => { const step = document.getElementById("mg-tables-step"), sec = step && !step.hidden ? step.querySelector(".mg-tables") : null; if (!sec) return "no tables card"; if (!(document.getElementById("mg-matches-step").compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING)) return "the tables card is not under the draw"; if (document.querySelector("#mg-matches .mg-table-box")) return "tables still inside the draw"; const t = [...sec.querySelectorAll(".mg-table-box")]; if (t.length !== 4) return t.length + " tables, not 4"; if (t.some((b) => !b.querySelector("svg.sport-icon"))) return "a table without its outline"; if (new Set(t.map((b) => Math.round(b.getBoundingClientRect().top))).size !== 1) return "not in one row"; const w = t[0].getBoundingClientRect().width; return w <= 112.5 ? null : "a table is " + Math.round(w) + "px wide"; })()' },
		{ name: 'free tables grey, upright, labels under the cards', eval: '(() => { const free = document.querySelector("#mg-table-list .mg-table-box.is-free .si-edge"), used = document.querySelector("#mg-table-list .mg-table-box:not(.is-free) .si-edge"); if (!free || !used) return "no free and used table"; if (getComputedStyle(free).stroke === getComputedStyle(used).stroke) return "a free table is outlined as a used one"; const svg = document.querySelector("#mg-table-list .sport-icon").getBoundingClientRect(); if (svg.height <= svg.width) return "the tables lie down"; const lab = document.querySelector("#mg-matches .mg-match-table"); if (!lab) return "no table on a card"; return lab.getBoundingClientRect().top >= lab.closest(".mg-match").getBoundingClientRect().bottom - 1 ? null : "the table label is inside its card"; })()' },
		{ name: 'the tables seen', eval: 'document.getElementById("mg-tables-step").scrollIntoView({ block: "center" })', wait: 300, shot: true },
		{ name: 'tap beside the tables', click: '#mg-table-list .mg-tables-head', wait: 450 },
		{ name: 'the Tables card, a row a table', expect: 'dialog.mg-card[open] #mg-table-4', shot: true },
		{ name: 'Tables in use, a screen of its own', eval: '[...document.querySelectorAll("dialog.mg-card[open] button")].find((b) => /^Tables in use/.test(b.textContent.trim())).click()', wait: 450 },
		{ name: 'its field', expect: 'dialog.mg-card[open] #mg-tables' },
		close,
		{ name: 'tap a table with a match', click: '#mg-table-list .mg-table-box:not(.is-free)', wait: 450 },
		{ name: 'that table alone, not the match', expect: 'dialog.mg-card[open] #mg-table-1' },
		{ name: 'no other table on its card', eval: '(() => { const c = document.querySelector("dialog.mg-card[open]"); return c.querySelector("#mg-table-2") || [...c.querySelectorAll("button")].some((b) => /^Tables in use/.test(b.textContent.trim())) ? "the whole Tables card opened" : null; })()' },
		{ name: 'table 1 shows its match', eval: 'document.getElementById("mg-table-1").value ? null : "table 1 shows Free"' },
		{ name: 'table 1 set Free', eval: '(() => { const s = document.getElementById("mg-table-1"); s.value = ""; s.dispatchEvent(new Event("change", { bubbles: true })); return null; })()', wait: 450 },
		{ name: 'table 1 freed', eval: '(() => document.querySelector("#mg-table-list .mg-table-box[data-table=\'1\']").classList.contains("is-free") && document.getElementById("mg-table-1").value === "" ? null : "table 1 is still taken")()' },
		close,
		{ name: 'tap a player still in', click: '.mg-standings-table tbody tr.is-in', wait: 450, shot: true },
		{ name: 'they are in focus, the rest faded', eval: '(() => { const k = document.querySelector(".mg-standings-table tbody tr.is-in").dataset.key, op = (el) => Number(getComputedStyle(el).opacity); const rows = [...document.querySelectorAll(".mg-standings-table tbody tr")]; if (rows.some((r) => (r.dataset.key === k) !== (op(r) === 1))) return "the rows are not faded round them"; const ms = [...document.querySelectorAll("#mg-matches .mg-match")]; const mine = ms.filter((m) => [...m.querySelectorAll(".mg-side")].some((x) => x.dataset.key === k)); if (!mine.length) return "no match of theirs"; if (mine.some((m) => op(m) !== 1)) return "a match of theirs faded"; if (ms.filter((m) => !mine.includes(m)).some((m) => op(m) === 1)) return "another match not faded"; return getComputedStyle(document.querySelector("#mg-matches .mg-side.is-focus .mg-side-name")).fontWeight >= 700 ? null : "their name is not bold"; })()' },
		{ name: 'tap them again', click: '.mg-standings-table tbody tr.is-focus', wait: 450 },
		{ name: 'the focus ended by the second tap, no card', eval: '(() => document.querySelector(".is-focused") ? "still in focus" : document.querySelector("dialog.mg-card[open]") ? "a card opened" : null)()' },
		{ name: 'tap a player again', click: '.mg-standings-table tbody tr.is-in', wait: 450 },
		{ name: 'in focus again', eval: 'document.querySelector(".mg-standings.is-focused") ? null : "not in focus"' },
		{ name: 'tap beside the standings', click: '.mg-standings-head', wait: 450 },
		{ name: 'the focus ended, no card', eval: '(() => document.querySelector(".is-focused") ? "still in focus" : document.querySelector("dialog.mg-card[open]") ? "a card opened" : null)()' },
		{ name: 'the bracket seen', eval: 'document.getElementById("mg-matches").scrollIntoView({ block: "start" })', wait: 300, shot: true },
		{ name: 'cards and round names in their state\u2019s colours', eval: '(() => { const want = (v) => { const p = document.createElement("span"); p.style.color = "var(" + v + ")"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }; const g = want("--color-primary"), y = want("--color-warning"), m = want("--text-muted"); const box = (name) => [...document.querySelectorAll("#mg-matches .mg-match.has-sides")].find((b) => b.textContent.includes(name)); const border = (el) => getComputedStyle(el).borderTopColor; if (border(box("Bongani")) !== g) return "a finished match is not green"; if (border(box("Hendrik")) !== y) return "the match being played is not yellow"; const head = (t) => [...document.querySelectorAll("#mg-matches .mg-round-head")].find((h) => h.firstChild.textContent.trim() === t); if (getComputedStyle(head("Quarter-finals")).color !== y) return "Quarter-finals is not yellow"; if (getComputedStyle(head("Final")).color !== m) return "Final is not grey"; return null; })()' },
		{ name: 'tap a finished match', click: '#mg-matches .mg-match.has-sides', wait: 450 },
		{ name: 'its summary', expect: 'dialog.mg-card[open] .mg-mc-summary', shot: true },
		close,
		{ name: 'tap the standings’ heading', click: '.mg-standings-head', wait: 450 },
		{ name: 'the standings’ card', expect: 'dialog.mg-card[open] .mg-card-body', shot: true },
		close
	]
};
