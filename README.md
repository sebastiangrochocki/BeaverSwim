# Riverbound

A beaver in a Santa hat swims down a golden-hour forest river.

**Play now:** double-click `Riverbound.html`. No install needed.

**Work on it** (needs Node 22.12 or newer):

    npm install
    npm run dev      # opens the game and reloads when you edit
    npm test         # swimming, river and route tests (about a minute)
    npm run build    # writes dist/index.html, one self-contained file

`Riverbound.html` is a copy of the last build.

## Controls
| | |
|---|---|
| A / D or arrows | Steer |
| W / S | Swim harder / drift |
| Space | Dash, when the bar is full (about 5 seconds to refill) |
| Hold Shift | Dive, and pass under logs and fallen trees |
| Mouse drag, scroll | Look around, zoom |
| C, P, R, M | Cinematic camera, pause, restart, sound |
| Touch | Drag to steer, push up to swim harder, Dash and Dive buttons |

## Modes
- **Start swimming:** the scored run.
- **Race 3 beavers:** 360 m against three rivals with the same physics as you. They dash and dive too.
- **Free swim:** no score, no finish.

Add `#perf` to the address to see frame rate, draw calls and triangles.

## Models
Open [Castor.blend](art/Castor.blend) in Blender to inspect the Free Swim adult and kit in their carry pose. The [wildlife guide](docs/animal.md) covers the rig, fur shader and export process.

The original race, title and environment meshes come from `tools/build_models.py`. To regenerate them, run

    pip install numpy scikit-image
    npm run models

Textures, sky, sound and music are all generated in code, so there are no third-party assets or licences.

## Differences from docs/DESIGN.md
- Free Swim uses a procedural Blender rig. The run and race use the original Python meshes.
- The Santa hat and the visible tail flap at the surface are art direction. Real beavers mostly trail the tail when swimming at the surface.
- The dash is faster than a real beaver (about 3.4 m/s, against roughly 2 m/s).
- Diving, left out of the first version in the design, is now in.
- A small custom collision system replaces Rapier, which this prototype did not need.
- Sound, menus, scoring and Free Swim came in earlier than planned.

## Exploring Free Swim

Head toward the right bank just beyond the start. There is loose wood around 4–9 m and a lodge at 13 m. Steer with A/D, hold W to leave the water and walk, and hold Space while walking to hurry. On touchscreens, push the stick up to move. Tap the action shown near the animal or use E.

- Tap **E** to pick up or lay wood. A bigger branch drags. A small branch stays in the mouth while swimming. Place three pieces against each other at a rock or shallow bank to start a dam.
- Hold **E** next to a young spruce until the cut finishes. Collect the two pieces once the stem settles. Mature trees stay standing.
- Approach a kit slowly with an empty mouth. Press **E** to guide it and again to let it return.
- Tap the chart to zoom. **N** or **Map** hides or reveals it. Gold squares mark young trees, ochre strokes indicate wood, blue dots mark discovered lodges, cream dots show kits and orange dots show dams. The arrow points along your heading. Downstream is up.
- **R** returns to the entrance with your changes intact. Free Swim saves automatically in this browser. Keep the same URL or file path. Browser storage for local files varies, so use a stable local server for long-term saves.
- **F3** toggles profiling, contact rings, section boundaries, grip and rig guides. The URL fragment `#perf` enables profiling at startup.

See [the wildlife rig](docs/animal.md), [wood and water physics](docs/wood.md), [family behavior](docs/habitat.md) and [rendering, tests and scope](docs/valley.md).

### Visiting the family

The first lodge is the stick mound on the right at 13 m. Approach from open water about 2–3 m from its center. Hold Shift or Dive and press E or tap **Enter lodge** underwater. Walk around the cutaway room and use **Dive out of lodge** to return. Bring a branch to the exterior and use **Expand lodge** up to eight times. The chamber and mound grow together. The game saves each lodge separately.

Guide a kit toward shore. On land within 1.45 m, use **Lift kit** to carry it in your forepaws. Press E to put it down. Water entry switches to escorting. A second adult and a yearling swim nearby. Calls are synthesized and controlled by the sound switch.

Dams are separate structures. Three or more linked, supported pieces collect brush and impede surface movement. Dive under them where the river is deep enough. Retrieving the supports breaks up the pile.

[Blender side view](docs/gameplay/castor-profile.png) · [Swimming](docs/gameplay/swim.jpg) · [Tree cutting](docs/gameplay/cutmid.jpg) · [Forepaw carry](docs/gameplay/riverlift.jpg) · [Lodge](docs/gameplay/riverden.jpg) · [Dam](docs/gameplay/riverdam.jpg) · [Forest](docs/gameplay/riverwoods.jpg)
