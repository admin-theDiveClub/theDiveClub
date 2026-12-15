# Project board

The owner's task list for the business and the website, at `/staff/board/`.

## What's true now

- **Owners of the venue only.** The staff page shows its tile to owners, and the tables' access rules allow nobody else. UV uses admin@thediveclub.org; his personal account is staff and can't see it.
- **It is the high-level list.** The detail of website work stays in `STATUS.md`. When a website item here is finished or added, change it there too.
- **Tabs:** Business, Website, All. **Views:** List, Timeline, Costs. Every change is saved at once and the board reloads; it also reloads when you come back to the tab (no Realtime).
- **It is kept apart from the rest of the site on purpose.** What it can do, its columns and its rules are in `tools/project-board/README.md`.

## Where it is

| What | Where |
|---|---|
| Code | `tools/project-board/app/board.js`, `board.css`. `.eleventy.js` publishes only `app/`, at `/staff/board/app/` |
| Page | `src/staff/board/index.html`: front matter and an empty box the script fills |
| Tables | `tbl_pm_items`, `tbl_pm_groups`, `tbl_pm_people`, `tbl_pm_links`, each by `venue_id` |

It uses the site's colour variables and the `TDC` helpers.
