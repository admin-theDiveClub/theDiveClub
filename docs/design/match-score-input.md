# The 1 v 1 score input (built)

What UV settled for scoring a singles match. Built, then drawn again as the stage on the pool table: how it works now is in `docs/systems/matches.md`, "The new stage". Here is what still rules it, under the numbers other documents use.

## 1. Layout

One screen under the bar. Home on the left both ways up.

## 2. Player card

A tap on a player's card is a plain win, with no Win button. With breaks not recorded there is nothing about the break on the screen.

## 3. Break event

Dry, In, Scratch or Foul, once a frame, belonging to whoever broke.

## 4. Background

The site's own.

## 5. Slide to undo

A slide, not a button, so a stray tap never takes a frame off. It springs back if let go early. It is the site's `slide` control (`tdc-controls.js`, `docs/ui.md`).

## 6. Frame history

The frames on the table. A tap on one corrects it.

## 7. Player stats

Counted from the frames. The list is in `matches.md`, "Stats".

## 8. Match stats

The same.

## 9. Timeline

Tried and not kept. The score over time, in Timing, does its job.

## 10. Answers

| Question | UV's answer |
|---|---|
| Which side is home? | On the left, everywhere: the scores, the history, the stats |
| What works before the break is entered? | The plain win. The special wins wait, greyed. A win with no break entered counts as "not recorded" and has no rack time |
| A reverse break & finish in the history | A plain win there ("not that important"). Counted in the stats |
| Who racks? | The breaker racks their own frame. Counted from who broke; nothing more is stored |
| The clocks | Counted from the frames, so every phone and every reload shows the same |
| The scorecard (Submit, the answers) | At the very end of the page |
| The timing controls (pause, shot clock, extensions, match clock) | **Open:** UV decides later. They are in Timing for now |

An abandoned frame is shown as a dash, won by nobody. Times show whenever a frame has them; there is no setting for it.
