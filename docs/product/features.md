# theDiveClub: what it does

**The list is the site's own page now: thediveclub.org/features/** (UV, 19 Dec 2026). Every feature, one fact a line, how it compares with CueScore, and what is not built yet. It is written into the page, so a search engine or an AI reads all of it without running a script.

Its words are in `src/_data/features.js` and nowhere else. The same list makes `/llms.txt` (for AIs), the sitemap, and the structured data in every page's head (`docs/systems/file-map.md`). This page used to hold its own list (21 Oct); it had fallen weeks behind the code, so it now only says where the list is and how it is kept.

## Keeping it true

- **A feature built is added in the same job; a feature changed is changed there.** A line that stops being true is worse than a line missing.
- **Only what the code does.** A setting the page shows but does not act on stays off the list until it acts. Checked against the code on 19 Dec 2026, area by area.
- **Not built says so,** in the last section, "Not built yet". Nothing is promised there that is not on `docs/STATUS.md` or `docs/BACKLOG.md`.
- **CueScore is described from its own pages**, with the date they were read. Where its pages are silent, the line says "its pages describe no …" rather than "it has no …". Read them again before changing a CueScore line; the pages read are listed in a comment at the top of `features.js`.
- **The words are the site's** (`docs/wording.md`): plain, one fact a line, no "&" (write "and").

## The idea behind it

The three things that shape every decision are the page's first section, "Use it, don't build it": frames are the only record, the rules are frozen onto each match, and one person can run the whole night.
