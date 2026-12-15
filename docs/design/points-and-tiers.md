# Points and tiers: the design

**The concept is settled with UV. The formulas, the tiers and how steps work are not.** The tuning page and the title ladder's list are built (`docs/systems/points.md`); no player has points.

How to read it: plain lines are UV's. *Claude's* marks a suggestion he has not confirmed: never quote one as his. What is open is in §6a, §10 and §10a.

## 1. What points are for

- **A loyalty system.** Points are never used directly for anything and are completely arbitrary. They tell the business that somebody is a valued customer who should have benefits others don't.
- They are to get people to use the site, test it and learn its **"language"**. Every feature a player or director turns on enriches the data.
- They are also **a show of skill**: recorded data builds the points, and skill decides who gets them.
- They show long-term use, and feed a hall of fame and VIP status.
- They encourage joining leagues, becoming a captain and being fluent on the site.
- They are subjective, not worth reading as a measurement.
- **Nothing gimmicky, not copied from existing work**, built from what is already there rather than by adding features.
- Behind it all: a truly painless way for players, TDs and LDs to manage their play.

## 2. Settled rules

| Rule | UV |
|---|---|
| Who earns | Anyone with an account. A guest or walk-in earns nothing, not even reduced points. **An ID verified is one bonus, not a gate**, and carries into nothing else |
| Points and credits | **Separate.** "You can't gamify people's money on a site I give away for free." Never bought, spent or converted. They will connect **indirectly**, on the business side, later and by trial and error |
| Lifetime | Never reset, never spent, never lost: except that **removing a match takes its points with it**, as its data is gone |
| Social games | **One match an opponent a week**, and never nearly as much as league or managed tournament play |
| Managed play | League nights and managed tournaments count the most. Captains, scorers and directors get more, for dedicated use of the site |
| Doubles | Left out for now |
| Periodic awards | Yes, such as a week's best league player (§5) |
| Tiers | Completely subjective, defined by UV (§6) |
| Past titles | **UV enters past champions' titles himself**, from people he trusts for the data (§7) |

## 3. The model: a pot and a split

**Superseded where it differs by §9a** (no fixed pots, bases or multipliers on the page). What stands is the idea: recorded data builds a **pot** for a match, and the frames **split** it by what happened in them, so both players earn for tracking their play.

UV's four scenarios. The numbers only illustrate:

| | Scenario | Pot | Split |
|---|---|---|---|
| A | Social, score only | 1000 | By score: 5–4 splits about 5:4 |
| B | Social, with special wins, breaks, frame timing and so on recorded | 1000 + 100 a feature | Frame by frame. The opponent broke in, the player won, and quickly: something unusual or impressive happened, which moves that frame's split |
| C | Sanctioned, such as a team league night | 3000. Features barely matter, as the LD sets them | Frame and match data, plus a **captain bonus**, an incentive for joining a league, a **scorer incentive** and so on |
| D | A sanctioned final with a referee and scorer, such as nationals | 100 000 | A win multiplies again from the match's figures |

*Claude's, for UV to judge on the page:*

| Suggestion | Why |
|---|---|
| A pot a **frame**, not a match | A flat pot rewards playing race to 1 |
| **Multipliers** for context (×1 social, ×3 league, ×10 or more a refereed final), not separate bases | One final at 100× outweighs years of social play, and casual players stop caring |
| Pay for data **recorded on a frame**, not a setting switched on | Otherwise people turn everything on and tap junk |
| Pay only once a match is **signed** by both sides, or by the LD | Stops invented results |
| **First-use bonuses**: first golden break, first time as scorer, first captain's signature, first tournament run | Teaches the site's language as a checklist |
| Points for **bug reports and feedback** UV confirms | The system exists to get the site tested. Not on the page's first build (UV) |

## 4. Dynamic points and a small ledger

UV's lean: **dynamic**, so that removing a match removes its points.

| Kind | How | Why |
|---|---|---|
| Matches, frames, first-use bonuses | **Dynamic:** worked out from frames and history, never the record | A removed match takes its points; a changed formula applies to everyone alike |
| Periodic awards | **Ledger**, frozen when given | A late edit should not take back somebody's weekly win |
| Past titles | **Ledger**, entered by the owner | There are no frames behind them |
| Adjustments by hand | **Ledger**, with a reason | An audit trail |

A player's total is the two together. A period's total is the same points over that period, frozen when it closes. *Claude's:* keep every version of the formula, as retuning moves everybody's total at once.

## 5. Periodic awards

UV: reward, for example, the best league player in a week. Skill shows here.

*Claude's:*

| Period | Example | Within |
|---|---|---|
| Weekly | Best of a league night | A league |
| Monthly | Most frames in managed play; best captain | A venue |
| Season | League MVP, top scorer, LD | A league |
| Yearly | Hall of fame | Everywhere |

| Risk (*Claude's*) | Guard |
|---|---|
| The same strong player wins every week | Measure against their own level, or cap repeat wins |
| A league of 6 pays as much as one of 60 | Scale by size |
| A disputed result | Award once every match in the period is signed |

## 6. Tiers

A tier is **a rule the owner writes** on top of points, not part of the maths. It is also a sign of VIP status. It may be earned or assigned, and may end.

| Rule | Example |
|---|---|
| Placement in a period | UV's: the **top 3 in the league each week** are VIP until the next |
| A group, or by hand | UV's: a **senior citizens** tier; champions |
| A points threshold | Lifetime points over X |
| A link to credits | Business side, later |

## 6a. The title ladder

**A ladder of 100 steps, each able to hold several titles.** A title has one step, "20+": from there up, a player may choose it. **Titles unlock as points are earned and stay unlocked**; a player shows whichever they like, a subtle way to show off once people know what titles are worth. Each group sets its own steps:

| Group | 20+ | 40+ | 60+ |
|---|---|---|---|
| Space (UV's) | Planet | Galaxy | Universe |

- The ends so far: Quark low, Space Emperor high.
- **Every title is carefully considered and offers some artistic expression.** Never "George Clooney", but perhaps "Clooney" or "Pitt", Clooney on the higher step, so a player on the lower one can choose only Pitt.
- **Groups UV asked for or liked:** education and physics, films and series, stories, superheroes, sport and sports stars, celebrities, brands, pool brands, cars, coffee strengths, alcohols, chemicals, animals, military roles.
- UV keeps the list himself on `/staff/titles/`.

**Open:**

| | Question | Example |
|---|---|---|
| 1 | How points decide a player's step | How many reach step 40 |
| 2 | How steps relate to the multipliers in §10a | One a step, or one a band of steps |
| 3 | What a competition for one group of titles means | A Star Wars competition: open from a chosen title's step up, or a range |
| 4 | How §6's other tiers sit beside the ladder | Senior citizens and a week's VIP are assigned and can end; a step never drops |

## 7. Past champions

Existing champions get points for past titles, which through their tier lead to some kind of credit reward, so that high-end players keep coming back. UV enters each title as a ledger entry: who, which title, when, at what level, and where the information came from.

## 8. The data

**Objective values only**, the raw material formulas combine: frame time and racking time, never a judgement such as "a fast frame". Each value carries its own weight (B&F and reverse B&F differ). **The live list is `DATA` in `points-formula.js`, shown on the page.** Every match setting is in it too, the lowest role that may enter scores included, and so are roles.

- Frame time is `ended_at` − `started_at` − `paused_seconds`; racking time is `started_at` − `rack_started_at`, empty when no break was played.
- B&F and golden break need the break to have gone in.
- **Not recorded:** use of the shot clock and extensions (only the settings are), and the referee's clicker (`clicker_log`: meant for a physical clicker, which no page sends).
- **Not for points:** edits to frames, card versions and fingerprints, deleted matches, venue, follows, notifications.
- **Break data is the richest for a story and barely used** (2 of 66 frames on the live site on 6 Nov 2026): this is what points should push.

## 9. The tuning page

Built in part: `docs/systems/points.md`. Only UV can open it. It holds every weight as a slider, shows the points a set of scenarios gives, and recalculates as a slider moves. It **never writes to match or frame data**. The formula is one pure function, so real points can use the same code.

*Claude's, not settled:* a checklist of first-use bonuses beside it.

## 9a. How the page works (UV; wins over §3 and §9)

- **Formulas by level:** fixed bonuses from a player's profile and history, then frames, matches, tournaments, leagues. A first-use bonus is simply a player-level formula.
- **UV looks at the data points and describes a formula; Claude adds it.** The sliders judge it on scenarios afterwards. UV writes pseudo code on the page, taps data points in, and copies it to Claude. No formula builder in the first build; UV may want it later.
- **Low and high:** each weight is a range, so every scenario shows two totals. As compact as possible.
- **Any logic is welcome**: UV is versed in maths and code.
- **Roles are data**, so a TD or an LD can earn without playing.
- **No starting set.** "We will place value on the story that comes out of the data (when the data is locked)." A score alone is boring: it says who won and by how much. Rich data could write a whole article about a match. So points follow the story's richness.
- **Locking a result is rewarded.** It discourages players from deleting a bad one.
- **"Negative" is a playing style**, not a number below zero, though negative values are allowed. It suggests site-wide figures, such as average frames a match, to measure a player against.
- **Weight sets** are named versions in an owner-only table. No side-by-side comparison and no bug-report slider in the first build.

## 10. Open questions for UV

| | Question |
|---|---|
| 5 | How honours (`docs/BACKLOG.md` §2 item 9) relate to points: the same design, or separate |
| 6 | Whether a player can hide a match without removing it, and whether hiding costs points |
| 7 | What in the data marks the "negative" style. No data point until UV describes one |
| 9 | **The venue multiplier:** a value to play with, "almost like the signature to say that my club is the one that developed this". What it multiplies |

## 10a. One system, and how to build it

**UV's lean, not yet a decision:** one points system that looks simple from outside. Shop customers should benefit too, so somebody who both plays and shops qualifies for the best benefits at the club. Periodic totals may need emphasising.

**Points affect a player's tier, and a tier could, for example, give a discount in the shop.** How they link to the business is entirely UV's: the same logic as credits, except that credits are real money and go up and down. **Points earned in the shop are not "bought points", and no legal check is needed: neither is to be raised again.**

**Agreed by UV:**

- **One number outside, streams inside.** Each formula has a hidden stream (play, running competitions, profile, shop), so one can be weighed or switched off alone.
- **An edge function runs the same `points-formula.js` and fills a table of earned points that can be rebuilt at any time.** It is a cache, never the record. One copy of the formula, and a leaderboard is fast to read. (Rewriting the formula in SQL would drift; working it out on every read is too slow.)
- **The hall of fame is awarded to a select few** and sits like a **boost on the profile**: straight into a higher tier, or something that affects the player's multiplier.
- **Tiers managed by adjusting points multipliers.** "That's actually a good way to manage the tiers." It needs a custom implementation, with decisions still to make.
- **Rejected:** tiers reading a rolling period, with lifetime points deciding the hall of fame (Claude's idea).

**Open with them** (*Claude's* questions): does a multiplier apply from the day it is given, or to everything earned before? Which points does a tier's level read, since a tier that multiplies the points that decide it feeds itself?

**The rest is *Claude's, for UV to judge*:**

- **Points are global; benefits belong to a venue.** One total across the community; each venue decides what its tiers give, and pays for it.
- **Points can start late:** counted from frames, matches played before launch count when it happens.

| Stage | What | Seen by |
|---|---|---|
| 1 | Formulas tuned on the page, each with a stream | UV |
| 2 | Real matches on the page, weight sets saved | UV |
| 3 | The rebuildable table, running beside a real league | UV |
| 4 | A player's own total and this period's | Players |
| 5 | Leaderboards, periodic awards, the ledger, past champions | Players |
| 6 | Tiers and venue benefits | Players |
| 7 | The shop stream | Players |

| Problem | Plan |
|---|---|
| Not everything has a date (when a picture was added) | Each formula is "dated" (counts in periods) or "base" (lifetime only). Profile completeness is base |
| Data that can't be recovered later (a visit to the shop) | List what must start recording before opening. App opens and shop orders are recorded now |
| Retuning once it is public moves everyone's total overnight | Keep it private until stable; keep each version; change rarely and say so |
| Gaming: two friends trading wins | Locked data, opponents with accounts, the social cap; watch for it in stage 3, before anyone sees a total |
| Test matches would count | Clear them before stage 4 |

**The shop stream:** how shop customers earn is UV's to define (STATUS P5), its formulas described the same way.

## 11. Not part of this

- **Fantasy league.** "A big one", for later.
- **The pool game** UV made, to be placed on the site: waits for him to send the link or file.
- **The credits link.** Business side, later.
- **A skill rating** (Elo-style). Points are not a rating.
