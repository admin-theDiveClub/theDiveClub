# Club model tools

The 3D model of The Dive Club (C5, The Gantry), used to plan the fit-out. **The model files are private** (UV, 14 Dec 2026): they live in `private-data/club-model/`, which is gitignored and never committed. Only these scripts are in the repo. Public exports (renders, web 3D) are made from the model separately when needed.

## The private folder

| Path (under `private-data/club-model/`) | What |
|---|---|
| `C5_Planning.blend` | The model. Blender 5.3 or newer |
| `maya/` | The Maya 2023 scene it was converted from (Sep 2026) and its screenshots |
| `renders/` | Check renders |

The model is updated from site photos in the claude.ai project (doc `design/club-model.md`). A chat there works on a copy of the .blend attached to it and sends the updated file back.

## Scale and levels

- Metres, Z up.
- Upper floor 0.00 m. Ground floor (the double-height room and under the gallery) −2.57 m.
- Gallery edge at x ≈ 7.5 m. Double-height room x 7.55 to 11.64 m. Column x 7.31 to 7.55, y −0.50 to −0.05.

## Collections

| Collection | Holds |
|---|---|
| Building | Structure (red), Shell, Windows and glass, Stairs, the two level markers |
| Removed Dec 2026 | Hidden. The upstairs drywall (cyan and purple in the Maya model) and the glass doors in it, removed on site |
| Parked: mezzanine | Hidden. The yellow floor and its frame. Three of these were built from Maya history and are approximations |
| Fit-out | Empty for now: Pool tables, Racing rigs, Gaming, Shop, Screens and projectors, Furniture, Railings |

Red marks what was believed structural when the Maya model was made.

## Scripts

Blender runs as a Python module: `pip install bpy==5.3.1` (Python 3.13). No GPU needed.

| Script | Does |
|---|---|
| `c5_build.py` | Maya ASCII to .blend: `python3 c5_build.py -- <scene.ma> <out.blend>` |
| `c5_maparse.py` | The .ma parser `c5_build.py` uses (meshes, transforms, materials; not construction history) |
| `c5_update.py` | One-off, kept for the record: sorted the converted scene and applied the 14 Dec 2026 site changes |
| `c5_view.py` | Renders views from inside: `python3 c5_view.py -- <file.blend> <out_#.png> x,y,z,tx,ty,tz,lens ...` (camera, look-at point, lens in mm) |
| `c5_overview.py` | Renders an outside overview: `python3 c5_overview.py -- <file.blend> <out.png> <azimuth> <elevation>` |
