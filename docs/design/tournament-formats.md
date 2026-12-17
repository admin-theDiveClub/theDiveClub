# Tournament formats and the second buy-in

The design is built, except the Plate (§3) and Swiss on the page (§6). Each section says what was settled and where it is described now. Code and notes cite the § numbers, so they keep theirs. Where a choice is marked *Claude's default*, UV accepted it until he changes it.

## 1. What already exists and is reused

The losers' side, loser-fed places, rules by round, the league's round-robin order and its table columns were reused rather than made again: `docs/systems/tournaments.md`, "The draw" and "The formats".

## 2. Every format carries its own view

A knockout shows its bracket, a round robin its table, groups their tables and then the knockout, on the page and on the TV alike. Each bracket or group can be looked at alone, and the losers' side sits below the main one. `docs/systems/competition.md`.

## 3. Double elimination

The director chooses one grand final or a second if the losers' champion wins the first. Drops are crossed, the losers' side may have its own rules, seeding and byes are as single elimination, and there is no third-place match. `docs/systems/tournaments.md`, "Double elimination".

**Not built: the Plate.** The director chooses what it ends with: a Grand final, or a Plate, where the main event is a straight knockout and those beaten in its first round play a knockout of their own. **After a Prelim, the Prelim's losers go into the Plate as well as the first full round's** (UV, 17 Dec; the final's loser never does). **It is offered after groups and a round robin's top N too** (UV, 17 Dec). It is drawn on `/sandbox/manage/create/` and the competition page, and refused on Save until the database makes it.

## 4. Round robin

The director chooses how often each pair meets and the tie-breaks; 3 for a win, 1 for a draw where the match rules allow one. The table decides it, or its top N go into a knockout. `docs/systems/tournaments.md`, "Round robin".

## 5. Groups then knockout

Filled by a snake of seeds, the director setting how many groups and how many go through, crossed into a single or double knockout, each stage with its own rules. `docs/systems/tournaments.md`, "Groups then knockout, and a table's top N".

## 6. Swiss

Players on the same points meet, never twice; the director sets the rounds; ranked by the round robin's table (*Claude's defaults*). Built in the database. **Not built on the page:** it is not offered, at UV's word. `docs/systems/tournaments.md`, "Swiss".

## 7. Every format

The winner and places are worked out from results, never stored. The draw follows the confirmed players until the first match is started. The format is fixed once the draw is filled. `docs/systems/tournaments.md`, "The draw follows the confirmed players" and "Tournament status".

## 8. The second buy-in

It records only: a numbered buy-in with its own Paid, no limit, knockout formats alone, seen by whoever runs it. The director puts the player back on the draw. `docs/systems/tournaments.md`, "The second buy-in".

## 9. Build order

Finished: the second buy-in, double elimination, round robin, groups then knockout, Swiss.
