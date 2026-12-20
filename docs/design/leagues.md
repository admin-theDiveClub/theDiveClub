# Leagues: the design

What was settled for leagues before they were built. Almost all of it is built, and `docs/systems/leagues.md` says how it works. This file keeps the reasons, and what is still open. Section numbers stay, because code points at them.

## 1. The shape: league, season, team, player

Replaced by `competitions.md`: one model for leagues, tournaments and team play. What still holds:

- **A team belongs to one season**, and so does a player's place in it. A team that comes back is a new team joined to the old one (`lineage_id`). No dates of validity are kept: the frame carries the player and the match carries the teams, so who played for whom is right at the moment of play, whatever transfers come later.
- So "who is in this team" and "who played for this team" are different questions, and a screen says which it answers.

## 2. A team league night: a flat list of frames

- A team match is **one match with a list of frames**, each with its own two players. Sessions are only a way of numbering them: there is no smaller match inside it, and `lineup_slot` says which contest a frame is. The order frames were played in is not stored either.
- **Every frame is lagged**, or the sheet says who breaks (`by_schedule`). Winner breaks and loser breaks can't work in team play: frames finish out of order, so there is no "frame before".
- Not built: who breaks each frame set in advance for each session.

## 3. Lineups

Each captain sets one order, blind, and the rotation makes every frame (`docs/systems/leagues.md`, "The lineup").

- **The order is one for each position, not one for each frame:** a captain names the first session, and the night follows from the league's rotation table. The table belongs to the league director, who designs their own scorecard; moving the away order one place each session is the default.
- **Locking a lineup is confirming that you play tonight**, part of a team included. Leagues that ask for it as a separate step find that everybody ignores it.
- **What locks is the order, not the squad**, so a reserve may still come in. A reserve changes who plays a frame and never how many frames there are.
- The cutoff is worked out when somebody opens the match, so no timed job can go wrong.
- An empty seat becomes a walkover only at signing, so a team still arranging lifts is not losing frames at the start of the night.

## 4. Two surfaces, one record

A captain's whole card and a player's own frame write the same frames with the same function. There is no second copy to reconcile.

## 5. Reconciliation

Two signatures on one set of frames, and a discrepancy wherever one person changed another's entry. Described in `docs/systems/leagues.md`, "Signing" and "Discrepancies". Rejected: two scoresheets compared at the end. A frame would have no single answer until both were in, and every standing, profile and TV page would have to ask whose version to show.

## 6. Standings

Counted from frames, with columns that are equations the league director builds from a fixed list of figures. Described in `docs/systems/leagues.md`, "Standings".

- The equation is kept as a list of parts, so it can be checked and can never run as code: anybody can start a league, so an equation kept as text would let a stranger run code on the site.
- Columns belong to the season. Shared between leagues, one edit would change every league at once.
- Nothing is kept: a season is small enough to count on every read, and a kept total can drift from its frames.
- Not built: a short name for a column, hiding a column from players, and figures for a run of wins or the last five.

## 7. What already exists that this builds on

Done: the match record, its settings, its event log and its permissions are the ones every match uses (`docs/systems/matches.md`).

## 8. Still open

| Question | Where it stands |
|---|---|
| A frame with both seats empty | Settled: there is no frame |
| Changing the rules during a season | Settled: `docs/systems/leagues.md`, "Rules" |
| Working out breakers again over one set by hand | Settled: one set by hand is marked (`break_side_manual`) and kept |
| Who gets the fee of a league that travels between venues | Open, with UV |
| Captains inviting players | Open, with UV |

## 9. A league is a tournament over nights (UV, 20 Dec)

**A league season is a tournament whose round robin is spread over nights: the same page, working the same way, with only the scheduling and the nights added.** UV: "users are used to a difference existing and the only real difference in the interface should be scheduling tools and splitting rounds in the round-robin over many nights. Everything else should function in the same way as a tournament." How an import from CueScore came in (a league or a tournament of teams) was the import's choice, not a rule.

| | Agreed (UV, 20 Dec, 1a 2a 3b 4b) |
|---|---|
| League only | The night strip, dates and venues, how matches are made (in advance, on the night, a night a tournament), a round a night |
| Like a tournament | Everything else: the players and standings, the draw's three stops (Draw as the cross table with Order by points, Rounds, Player with the team view), a team's name opening its pop-up |
| Individual standings | Kept, as a second view of the standings, in a tournament of teams too |
| Live switch | Dropped: a league counts as a tournament does |
| Order of work | The whole page in one go, not the draw first |

Built 20 Dec: a league's draw on the tournament's switch (Draw, Rounds, Player), its cross table with Order by points and the team pop-up, Live gone, a tournament of teams' Individual table (`docs/systems/competition.md`). Anything else a league still draws its own way is to be brought over the same way when it is found.
