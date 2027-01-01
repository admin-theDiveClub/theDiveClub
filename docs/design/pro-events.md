# Pro events: real tours, kept up to date from outside feeds

**Snooker is built** (how it works: `docs/systems/tournaments.md`, "Pro events"); the Premier League is next, F1 on hold. UV's decisions are unmarked. *Claude's* marks a proposal UV has not ruled on; **Why †** is Claude's guess at a reason, still to be asked (`how-we-work.md` §3).

## 1. What it is

**A pro event is a real tournament or league on the site whose results come from a feed, not a person. It is listed for everybody, and nobody enters it or scores it.** "Demo" is the wrong word: demo mode is the in-phone copy that keeps nothing (UV, twice).

- **The owner picks a tour**, and the site follows whatever is running on it. When one event ends, the next comes in by itself.
- **No special treatment** (UV, 18 Dec): no section of its own on `/competitions/` or the home page, and no mark on its page. It is listed under Public like any event.
- **Between events, the last one finished stays**, until the next starts.
- **Following is the page and the list.** Nothing is pushed.
- **A pro event is listed like every other event, under its own sport:** the Scottish Open under Snooker, the Premier League under Soccer with a discipline of its own, Football. The sport is what puts it on that sport's screen.

```
 ┌───────────────────────────────────────┐
 │  Premier League 2026–27   ● Running    │  ← yellow, as any live event
 │  PRO · football-data.org · 14:05       │  ← the one new mark: where it comes from
 │  1 Arsenal      16  38 pts             │
 │  2 Aston Villa  16  35 pts             │
 └───────────────────────────────────────┘
```

## 2. The three tours

| | Snooker | Premier League | F1 |
|---|---|---|---|
| State | **Built** (STATUS D10) | **Next** | **On hold** until racing's own part for running the sport is done (UV) |
| On the site | A **tournament** per tour event (Scottish Open 2026) | A **league**: the season, each matchweek a night | A league: the Championship, each Grand Prix a night |
| Sides | The pros, as walk-ins | The 20 clubs, as teams with no players listed | The drivers, as walk-ins |
| A result | Frames won (4–1) | Goals (4–1) | A race: every driver's place, gap or time, finished or retired |
| Standings | The draw | Won, drawn, lost, points | Points by place |
| Pictures | The players' own, where the source gives a licence | **Club crests**, licensing still to check | |

- **Results are kept as a director's score is** (`tbl_match_result_override`, published), because no free source gives a frame, a goal or a lap of its own, and frames are never made up to fit a score. **For now snooker shows the tournament only; frame data waits for snooker.org's API** (UV, 18 Dec). SnookerAPI holds a match's frames where they were recorded (`/v1/matches/{id}`: each frame's points, breaks of 50 and over), but on 18 Dec none of the Scottish Open's matches the free key reads had any, a day after they were played. When frames are read (UV, 18 Dec): the last 16 on; kept only as the source gives them, and only when they add up to its score, never made to fit it; breaks left out.
- **Snooker's draw is the source's main draw**, sized by its earliest round listed. The source names each match's round but not its place, so the bracket is worked out from who plays whom next; a best of N set per round becomes that round's own rules. The feed follows the main knockout only: qualifying and group-stage rounds (`group_…`) are left out, and an event that is only groups gives no draw, its read succeeding.
- **The Premier League's clubs are teams with no players.** *Claude's:* a team league that allows a team with nobody on it, for pro events only.
- **A pro's walk-in is never connected to an account, for now** (UV). Whether pro results ever count for points, ratings or a profile is for later.

## 3. The sources

All three answered with real data on 18 Dec. Each key is a Supabase secret UV sets, never in the repo.

| Tour | Source | Free | What it gives | The catch |
|---|---|---|---|---|
| Snooker | SnookerAPI (`api.snookerapi.net/v1`, Bearer key) | 50 calls a day, 30 a minute | Events (dates, venue, prize fund); matches (round, best of, both players with ids, frames won, winner, scheduled or finished); asks to be polled every 300 s, about 37 s behind | Yesterday onward only, so an event already running starts at its earliest round still listed. No frame scores yet, no match times, no table. Terms allow it on a site; no reselling |
| Premier League | football-data.org (`api.football-data.org/v4`, `X-Auth-Token`) | 10 calls a minute | The current season's fixtures, scores and table | Scores during a match are delayed; goal scorers and line-ups are paid. Terms page missing |
| F1 | Jolpica (`api.jolpi.ca/ergast/f1`, no key, a named user agent) | 500 calls an hour | Results, qualifying, sprints, standings, after each session | **Non-commercial terms**: ask admin@jolpi.ca. No live timing |

Rejected: Sportradar (a trial, then a contract), SportStatsAPI (its snooker has no tournaments), API-Sports and API-Football (the free plan stops at 2024).

## 4. How it runs

- **One call an hour at most, for every tour together** (UV, 18 Dec). Each hour the tour waiting longest gets the one call: its event list (once a day, or with nothing followed) or its followed event's matches.
- *Claude's:* **one database function per sport applies what was read**, callable only by the feed, through the same steps a director's taps take. A table pairs each outside id (event, player) with ours, so a second read changes only what is new.
- *Claude's:* **the owner's switches** are on `/staff/events/`: a tour on or off, what it follows, its last read and last failure, red.
- *Claude's:* **a pro event refuses every write from a person**, the site owner's included. Deleting one stays the site owner's.

## 5. Still to decide

1. Whether pro results ever count for points, ratings or a profile, and whether a pro may ever be connected to an account (UV: later).
2. Whether club crests may be shown, and how (UV: licensing to check).
3. Whether the site may use Jolpica's data (their reply).