# Club model tools

The 3D model of The Dive Club (C5, The Gantry), used to plan the fit-out. **The model files are private** (UV, 14 Dec 2026): they live in `private-data/club-model/`, which is gitignored and never committed. Only these scripts are in the repo. Public exports (renders, web 3D) are made from the model separately when needed.

## The private folder

| Path (under `private-data/club-model/`) | What |
|---|---|
| `C5_Planning.blend` | The model, the master copy. Saved from Blender 5.2 |
| `backups/` | A dated copy of the model from before each change (it is not in git) |
| `maya/` | The Maya 2023 scene it was converted from (Sep 2026) and its screenshots |
| `photos/` | The site photos and the 10 Nov video |
| `photo-fit/` | The working scripts that solved the photos, kept for the record |
| `renders/` | Check renders, photo and model side by side |

The model is updated from site photos in the claude.ai project (doc `design/club-model.md`). A chat there works on a copy of the .blend attached to it and sends the updated file back.

## How it is sized

The Maya model was measured while the old tenant was in, so many of its sizes were guesses (UV, 14 Dec 2026). The same day it was corrected from 14 site photos, all solved together for where each was taken from and how big the building is. The scale rests on three things that agree to about 3 %: the pool tables' listed size, brick courses at 85 mm, and the window widths UV had measured.

- Metres, Z up. x runs from the patio to the window wall, y to the north. Upper floor 0.00.
- **Every size is in the table `SITE` at the top of `c5_site.py`**, with the Maya value beside it where it changed. Expect 3 to 5 % either way until something is taped.
- Changed most: ground floor -3.00 (was -2.57), window wall x 12.40 (was 11.64), the windows' heights, the ceiling line.
- **From the 10 Nov video only, so approximate:** the entrance level (floor -5.20), its stairs and doors, the open shelves and the kitchen counter. **Not modelled:** the toilets and the rest of the kitchen, whose place the video does not settle.

**A measurement to put in:** change the number in `SITE`, then run `c5_site.py` on the backup `C5_Planning 2026-12-14 before photo correction.blend`, never on its own output. Anything added to the model by hand since is not in that backup: move it across, or change the part by hand instead.

## Collections

| Collection | Holds |
|---|---|
| Building | Structure (red), Shell, Windows and glass, Stairs, the level markers |
| Building / Ceilings | Hide this one to look in from above |
| Building / Fixtures | Aircons, the hanging light, the hose reel, the basin, the ceiling panel under the gallery |
| Building / Entrance level | From the video, approximate |
| Fit-out | Pool tables (four Rasson Ironman 7 ft, where they stood on 14 Dec), Railings, Furniture (the shelving under the gallery). Empty: Racing rigs, Gaming, Shop, Screens and projectors |

Red marks what was believed structural when the Maya model was made. Only what there is photo reference for is kept (UV, 14 Dec 2026): the upstairs drywall, its glass doors and the mezzanine were deleted, and the advertising screen upstairs is left out because it has been taken down. `backups/` holds the earlier versions.

## Scripts

On UV's laptop, Blender 5.2 runs them: `blender -b --factory-startup --python <script> -- <arguments>`. Elsewhere, Blender as a Python module: `pip install bpy==5.3.1` (Python 3.13). No GPU needed.

| Script | Does |
|---|---|
| `c5_build.py` | Maya ASCII to .blend: `python3 c5_build.py -- <scene.ma> <out.blend>` |
| `c5_maparse.py` | The .ma parser `c5_build.py` uses (meshes, transforms, materials; not construction history) |
| `c5_update.py` | One-off, kept for the record: sorted the converted scene and applied the 14 Dec 2026 site changes |
| `c5_site.py` | Corrects the model to the photos and adds what it lacked: `blender -b --factory-startup --python c5_site.py -- <backup.blend> <out.blend>` |
| `c5_view.py` | Renders views from inside: `python3 c5_view.py -- <file.blend> <out_#.png> x,y,z,tx,ty,tz,lens ...` (camera, look-at point, lens in mm) |
| `c5_overview.py` | Renders an outside overview: `python3 c5_overview.py -- <file.blend> <out.png> <azimuth> <elevation>` |
