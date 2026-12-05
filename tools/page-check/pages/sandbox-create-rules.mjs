// The match rules on the create sandbox (UV, 5 Dec), drawn as the bracket is,
// each a card over cards with a line of its own to each: Breaks on the
// Discipline card (grey at first, the lower cards faded; Record who breaks on
// lets B&F, rB&F and GB play; B&F on turns rB&F on; GB yellow; B&F off takes
// GB); Draws and Timing on the Win condition card (the three ways grey while
// Draws allowed is off, open once it is on, even in a knockout, one chosen;
// the Shot clock's numbers open with
// it, a wrong one refused on Save, kept when right). Signed out; nothing
// reaches a database.

const q = (sel) => 'document.querySelector("dialog.mg-card[open] ' + sel + '")';
const at = (key) => q('.mg-break[data-key=\\"' + key + '\\"]');
const tap = (name, key) => ({ name, eval: at(key) + '.click()', wait: 200 });
const on = (key) => at(key) + '.classList.contains("is-on")';
const line = (key) => q('.mg-break-lines path[data-key=\\"' + key + '\\"]') + '.classList.contains("is-on")';
const colour = (el) => 'getComputedStyle(' + el + ').borderTopColor';
const want = (v) => '(() => { const p = document.createElement("span"); p.style.color = "var(' + v + ')"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()';
const drawings = (n) => '(() => { const k = document.querySelectorAll("dialog.mg-card[open] .mg-breaks").length; return k === ' + n + ' ? null : k + " drawings"; })()';
const save = { name: 'Save', eval: 'document.querySelector("dialog.mg-card[open] .mg-card-save").click()', wait: 700 };
const close = { name: 'close', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 };

export default {
	path: '/sandbox/manage/create/',
	as: ['signed-out'],
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		// Breaks, on the Discipline card
		{ name: 'open the Discipline card', click: '#mg-rules .mg-rule[data-rule=discipline]', wait: 450 },
		{ name: 'Breaks alone', eval: drawings(1), shot: true },
		{ name: 'grey at first, the lower breaks faded', eval: '(() => ' + on('track_breaks') + ' || ' + on('break_finish') + ' ? "on at first" : ' + at('break_finish') + '.disabled ? null : "B&F is open with Record who breaks off")()' },
		tap('Record who breaks on', 'track_breaks'),
		{ name: 'it is green, B&F open', eval: '(() => !' + on('track_breaks') + ' ? "not on" : ' + colour(at('track_breaks')) + ' !== ' + want('--color-primary') + ' ? "not green" : ' + at('break_finish') + '.disabled ? "B&F still shut" : null)()' },
		tap('B&F on', 'break_finish'),
		{ name: 'B&F and rB&F on, their lines green', eval: '(() => ' + on('break_finish') + ' && ' + on('reverse_bf') + ' && ' + line('break_finish') + ' && ' + line('reverse_bf') + ' && !' + line('golden_break') + ' ? null : "B&F did not bring rB&F, or the lines are wrong")()' },
		tap('GB on', 'golden_break'),
		{ name: 'GB yellow', eval: '(() => ' + on('golden_break') + ' && ' + colour(at('golden_break')) + ' === ' + want('--color-warning') + ' && getComputedStyle(' + q('.mg-break-lines path[data-key=\\"golden_break\\"]') + ').stroke === ' + want('--color-warning') + ' ? null : "GB is not yellow")()' },
		tap('B&F off', 'break_finish'),
		{ name: 'GB goes off with B&F, rB&F stays', eval: '(() => !' + on('break_finish') + ' && !' + on('golden_break') + ' && ' + on('reverse_bf') + ' ? null : "wrong after B&F off")()' },
		save,
		// Draws and Timing, on the Win condition card
		{ name: 'open the Win condition card', click: '#mg-rules .mg-rule[data-rule=win]', wait: 450 },
		{ name: 'Draws and Timing on it', eval: drawings(2) },
		{ name: 'draws off, the three ways grey', eval: '(() => !' + on('draws_allowed') + ' && !' + on('tb:sudden_death_frame') + ' && ' + at('tb:sudden_death_frame') + '.disabled ? null : "a way lit with draws off")()' },
		tap('Draws allowed on, in a knockout', 'draws_allowed'),
		{ name: 'the ways open, sudden death chosen', eval: '(() => ' + on('draws_allowed') + ' && !' + at('tb:coordinator_decision') + '.disabled && ' + on('tb:sudden_death_frame') + ' && ' + line('tb:sudden_death_frame') + ' ? null : "draws did not open the ways")()' },
		tap('settled by the coordinator', 'tb:coordinator_decision'),
		{ name: 'that way chosen, alone', eval: '(() => ' + on('tb:coordinator_decision') + ' && !' + on('tb:sudden_death_frame') + ' ? null : "the choice did not move")()' },
		tap('Shot clock on', 'shot_clock_enabled'),
		{ name: 'its numbers open', eval: '(() => [...document.querySelectorAll("dialog.mg-card[open] .mg-break-num input")].every((i) => !i.disabled) ? null : "a number still shut")()', shot: true },
		{ name: 'a wrong number', eval: '(() => { const i = ' + q('.mg-break[data-key=\\"shot_clock_seconds\\"] input') + '; i.value = "5"; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("dialog.mg-card[open] .mg-card-save").click(); return null; })()', wait: 450 },
		{ name: 'refused on Save', eval: '(() => document.querySelector("dialog.mg-card[open]") && /Seconds per shot is a whole number/.test(document.querySelector("dialog.mg-card[open]").textContent) ? null : "a wrong number was kept")()' },
		{ name: 'put right and saved', eval: '(() => { const i = ' + q('.mg-break[data-key=\\"shot_clock_seconds\\"] input') + '; i.value = "30"; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("dialog.mg-card[open] .mg-card-save").click(); return null; })()', wait: 700 },
		{ name: 'the card closed', eval: 'document.querySelector("dialog.mg-card[open]") ? "the card stayed open" : null' },
		// Kept
		{ name: 'open the Win condition card again', click: '#mg-rules .mg-rule[data-rule=win]', wait: 450 },
		{ name: 'the draws and shot clock kept', eval: '(() => ' + on('draws_allowed') + ' && ' + on('tb:coordinator_decision') + ' && ' + on('shot_clock_enabled') + ' &&' + q('.mg-break[data-key=\\"shot_clock_seconds\\"] input') + '.value === "30" ? null : "not kept")()' },
		close,
		{ name: 'open the Discipline card again', click: '#mg-rules .mg-rule[data-rule=discipline]', wait: 450 },
		{ name: 'the breaks kept', eval: '(() => ' + on('track_breaks') + ' && ' + on('reverse_bf') + ' && !' + on('break_finish') + ' ? null : "not kept")()' },
		close
	]
};
