# Club model tools

The 3D model of The Dive Club (C5, The Gantry), used to plan the fit-out. **The model files are private** (UV, 14 Dec 2026): they live in `private-data/club-model/`, which is gitignored and never committed. Only these scripts are in the repo. Public exports (renders, web 3D) are made from the model separately when needed.

## The private folder

| Path (under `private-data/club-model/`) | What |
|---|---|
| `C5_Planning.blend` | The model, the master copy. Saved from Blender 5.2, with its textures inside it |
| `backups/` | A dated copy of the model from before each change (it is not in git) |
| `maya/` | The Maya 2023 scene it was converted from (Sep 2026) and its screenshots |
| `photos/` | The site photos and the 10 Nov video. `street (from the letting agent)/`: three outside photos of the building from [Anvil Property's page](https://www.anvilproperty.co.za/commercial-property/office-space/to-rent/lonehill/the-gantry-office-park-fourways-3832), taken when Coffeequip and Play With Me were there. They are the agent's, so for reference only: never publish them |
| `textures/` | The trim sheet (`trim.png`) and the tiling textures, made from the photos by `c5_trim.py` |
| `photo-fit/` | The working scripts that solved the photos, kept for the record. `patches/` holds the pieces of photo the textures are made from |
| `renders/` | Check renders, photo and model side by side |

The model is updated from site photos in the claude.ai project (doc `design/club-model.md`). A chat there works on a copy of the .blend attached to it and sends the updated file back.

## How it is sized

The Maya model was measured while the old tenant was in, so many of its sizes were guesses (UV, 14 Dec 2026). The same day it was corrected from 14 site photos, all solved together for where each was taken from and how big the building is. The scale rests on three things that agree to about 3 %: the pool tables' listed size, brick courses at 85 mm, and the window widths UV had measured.

- Metres, Z up. x runs from the patio to the window wall, y to the north. Upper floor 0.00.
- **Every size is in the table `SITE` at the top of `c5_site.py`**, with the Maya value beside it where it changed. Expect 3 to 5 % either way until something is taped.
- Changed most: ground floor -3.00 (was -2.57), window wall x 12.40 (was 11.64), the windows' heights, the ceiling line.
- **The outside** is sized from the three street photos: the front and lane walls, the windows, the ground-floor shops, the parking. The entrance floor is at -6.20, level with the pavement. The photos and UV's own patio measurement agree to about 30 cm.
- **From the 10 Nov video only, so approximate:** the entrance level's stairs and doors, the open shelves, the kitchen and the two toilets. The video settles how the kitchen and toilets are arranged, not their sizes.
- **The patio roof** (slats, beams, posts, sign arms) is from the video for how it is built, and from the street photos for where it is. **The steel windows** follow the photos taken from the stairs: four panes wide, with opening panes.
- **Guessed, no reference yet:** the inside of the second toilet (not filmed, drawn as a copy of the first), the inside of the nail salon (an empty shell), the sign boards (left blank), the neighbouring buildings (plain blocks; the one across the lane is placed from what the photos show through the windows).
- **Left out:** the old tenants' signs, the lettering on the kitchen wall and the bins, the blinds, and any lamps. The kitchen and toilets get no daylight, so they are dark until lights are added.

**A measurement to put in:** change the number in `SITE`, then run `c5_site.py` on the backup `C5_Planning 2026-12-14 before photo correction.blend`, never on its own output, and `c5_look.py` on what that writes. Anything added to the model by hand since is not in that backup: move it across, or change the part by hand instead.

## Collections

| Collection | Holds |
|---|---|
| Building | Shell, Windows and glass, Stairs, the level markers |
| Building / Ceilings, Building / Roof | Hide these two to look in from above |
| Building / Fixtures | Aircons, the hanging light, the hose reel, the basin, the ceiling panel under the gallery |
| Building / Entrance level | From the video, approximate |
| Building / Kitchen and toilets | From the video, approximate |
| Building / Outside | The front and lane walls, the shops below, the parking. From the street photos |
| Building / Neighbours | Plain blocks, only so that they cast shadows |
| Fit-out | Pool tables (four Rasson Ironman 7 ft, where they stood on 14 Dec), Railings, Furniture (the shelving under the gallery). Empty: Racing rigs, Gaming, Shop, Screens and projectors |

Only what there is photo or video reference for is kept (UV, 14 Dec 2026): the upstairs drywall, its glass doors, the mezzanine and the red structural pillars and beams were deleted, and the advertising screen upstairs is left out because it has been taken down. `backups/` holds the earlier versions.

## Textures, sky and rendering

- **Trim sheet:** `trim.png` is 2048 px for 4 m, in full-width strips listed at the top of `c5_trim.py`. Small parts use a strip; big surfaces (brick, plaster, floors) use their own tiling texture. Everything is mapped at true size. Repaint a texture in any image editor, then run `c5_look.py` again.
- **Sun:** the sky puts the sun where it stands over Lonehill on 14 December at 16:30. To move it: World tab > Sky Texture > Sun Elevation and Sun Rotation. Or give `c5_look.py` a month, day and hour.
- **Working view:** the file opens in Material Preview, lit evenly in plain daylight so that colours read true (lit by the blue sky itself, charcoal turned navy). It is for working in: a render (F12, Cycles) shows the real light. The two have their own outputs in the World's nodes.
- **Timber** (the entrance wall and the island) is drawn board by board in `c5_trim.py`: the video is too soft to cut a texture from.
- **Faster renders on UV's laptop:** Preferences > System > Cycles Render Devices > **CUDA**. OptiX fails there until the NVIDIA driver (566.36) is updated.

## Scripts

On UV's laptop, Blender 5.2 runs them: `blender -b --factory-startup --python <script> -- <arguments>`. Elsewhere, Blender as a Python module: `pip install bpy==5.3.1` (Python 3.13). No GPU needed.

| Script | Does |
|---|---|
| `c5_build.py` | Maya ASCII to .blend: `python3 c5_build.py -- <scene.ma> <out.blend>` |
| `c5_maparse.py` | The .ma parser `c5_build.py` uses (meshes, transforms, materials; not construction history) |
| `c5_update.py` | One-off, kept for the record: sorted the converted scene and applied the 14 Dec 2026 site changes |
| `c5_site.py` | Corrects the model to the photos and adds what it lacked: `blender -b --factory-startup --python c5_site.py -- <backup.blend> <out.blend>` |
| `c5_trim.py` | Makes the trim sheet and the tiling textures from `photo-fit/patches/`. Ordinary Python with numpy and opencv: `python c5_trim.py <patches folder> <textures folder>` |
| `c5_look.py` | Textures the model and adds the sky: `blender -b --factory-startup --python c5_look.py -- <in.blend from c5_site.py> <textures folder> <out.blend> [<month> <day> <hour>]` |
| `c5_view.py` | Renders views from inside: `python3 c5_view.py -- <file.blend> <out_#.png> x,y,z,tx,ty,tz,lens ...` (camera, look-at point, lens in mm) |
| `c5_overview.py` | Renders an outside overview: `python3 c5_overview.py -- <file.blend> <out.png> <azimuth> <elevation>` |
