# RIVERBOUND: design for approval

Status: draft, 24 December 2026. No game code exists yet. Milestone 1 starts once this is approved.

**All performance figures here are estimates or targets, not measurements.** They get replaced with profiler numbers from Milestone 1 onward.

Checked on this machine: Blender 5.3.0 (Apple silicon, Metal), Node 22.24.0 in the workspace shell. Current npm versions: three 0.188.0, Vite 8.4.6, TypeScript 7.1.2, @dimforge/rapier3d-compat 0.21.0, @gltf-transform/cli 4.5.1, meshoptimizer 1.3.0, Vitest 5.1.2.

## Decisions that differ from the brief

| Brief | Decision | Why |
|---|---|---|
| Photorealistic beaver, scripted in Blender | Scripts do the rig, export, validation and placeholder. The final animal is bought or commissioned. | A `bpy` script cannot sculpt a convincing animal. See section 5. |
| 2–4 minute river segments | One authored section, about 360 m long | A real beaver is slow. At 1.2 m/s plus a 0.5 m/s current, 360 m takes about 3.5 minutes. |
| Optional dive | Not in the first version | It needs a second renderer (underwater fog, surface from below, caustics) and a second swim gait. |
| Depth of field | Left out | High cost, and it blurs the river the player needs to read. |
| Dense effects list | Built in order of visual return (section 3) | Water, light and the animal carry the image. Post effects do not rescue weak assets. |
| Procedural river | Authored curve and set pieces, with seeded scatter for small items | Gives the handcrafted look and guarantees a route. |

---

## 1. Creative vision

An hour before sunset on a slow forest river. The camera sits just above the water, a couple of metres behind a beaver that has somewhere to be. The player steers, reads the current, slips past a fallen trunk, and drifts.

- **Mood:** calm, with tension from water speed and narrowing banks. Never from enemies or timers.
- **Scale is the hook.** The animal is about 1.1 m long including the tail, so a 12 m river feels wide and a drifting log is a serious object.
- **Palette:** amber light, deep green-brown water, cool shadow. Low saturation.
- **Tone test:** a paused frame should look like a wildlife documentary still. A moving one should never show the animal sliding.

**Section layout (360 m)**

| Metres | Character | Teaches |
|---|---|---|
| 0–60 | Wide, slow, 16 m across | Steering and effort |
| 60–130 | Bend, first rocks, shelving gravel bank | Reading water, optional shore exit |
| 130–200 | Narrows to 8 m, fallen tree from the left bank | Committing to a line in current |
| 200–250 | Open reed pool, mist, still water | Rest |
| 250–320 | Rock garden and drifting logs | Everything together |
| 320–360 | Broad golden reach | Ending |

## 2. Technical architecture

```
                 input (keys / touch)
                          |
                          v
+------------------ SIMULATION: fixed 60 Hz -------------------+
|  GameState --> BeaverController <--> Physics (Rapier)        |
|                      ^     |               ^                 |
|                 RiverField |          ObstacleSet            |
|          (depth, current, bank slope)   (seeded)             |
+----------------------------|---------------------------------+
                             v
              snapshots: previous + current
                             |  interpolate by alpha
+------------------ PRESENTATION: display rate ----------------+
|  BeaverView (animation state machine, procedural layers)     |
|  WaterRenderer   Environment   CameraRig   Audio   UI        |
|                             |                                |
|      Renderer + QualityManager + PerfMonitor                 |
+--------------------------------------------------------------+
```

```
src/
  main.ts               start-up
  core/                 loop, input, seeded random, events
  sim/                  river field, beaver controller, physics, obstacles, scoring
  view/                 beaver, water, environment, camera, post
  audio/  ui/  assets/  perf/
tools/blender/          Python asset scripts
tools/assets/           compression and validation
public/assets/          shipped GLB, KTX2, audio
tests/                  simulation tests, no browser needed
```

**Rules**
- `sim/` never imports Three.js. This is what makes movement testable and the river reproducible.
- `RiverField` is the only source of truth for depth and current. Water shader, controller and logs all read from it, so foam appears where the water really is fast.
- Rapier handles contact and drifting logs. The beaver is a dynamic capsule driven by our own thrust, drag and buoyancy forces, so bumping a log pushes both.
- WebGL2 through `WebGLRenderer`, with GLSL. No WebGPU path in the first version: two shader paths would double the hardest work.
- Runtime dependencies: `three` and Rapier only. No UI framework.

**Swimming forces, per step**
- Work on velocity *relative to the water*: `v_rel = v_beaver - current(position)`.
- Thrust arrives in pulses from the foot strokes, lightly smoothed.
- Drag is quadratic, and sideways drag is about 4 times forward drag. This gives a glide with slight drift, not a car's grip.
- Turning is a torque with angular drag. Turn authority falls when nearly stationary.
- Buoyancy is a damped spring at four points, which gives pitch and roll for free.
- Tuning targets: cruise 1.2 m/s, sprint 1.9 m/s, about 1.5 s to reach cruise.

## 3. Visual-quality strategy

Priority order: **light and exposure, water, beaver, near-bank detail, everything else.** The camera is low, so the nearest 15 m matters far more than the horizon.

Cost is relative GPU time per frame, estimated.

| Technique | Benefit | Cost | High | Med | Low |
|---|---|---|---|---|---|
| ACES tone mapping, linear workflow | Very high | Tiny | Yes | Yes | Yes |
| Golden-hour HDR environment light | Very high | Low | Yes | Yes | Yes |
| Fresnel on water and wet surfaces | Very high | Tiny | Yes | Yes | Yes |
| Normal and roughness maps | High | Low, uses memory | Yes | Yes | Half size |
| Baked ambient occlusion | High | Tiny | Yes | Yes | Yes |
| Sun shadows | High | Medium | 3 cascades | 1 map | 1 small map |
| Height fog and mist cards | High | Low, overdraw risk | Yes | Yes | Fog only |
| Planar water reflection | High | **High**: redraws the scene | Half size | No | No |
| Leaf light transmission (approximate) | Medium-high | Low | Yes | Yes | No |
| Beaver fur shells | High up close | Medium-high | 16 | 8 | Cards only |
| Shallow-water caustics | Medium | Low | Yes | Yes | No |
| Bloom, restrained | Low-medium | Medium | Yes | No | No |
| Noise for terrain variation | Medium | Baked offline | Yes | Yes | Yes |

Repetition is broken with several variants per asset, random scale and tint, clustering by habitat, and hand-placed hero pieces at every bend.

**Realism ceiling:** the goal is "documentary-like at a glance". Browser fur and foliage will not hold up as real in a close, still frame. The camera's minimum distance is set with that in mind.

## 4. Animating the beaver

### What the references say

| Point | Design value | Reference |
|---|---|---|
| Size | 0.85 m head and body, 0.28 m tail, 20 kg | [Species account](https://zenodo.org/record/6584796): 800–900 mm, 200–300 mm, usually 15–20 kg |
| Tail | About 15 cm wide, flat, scaly paddle on a furred, muscular base | [Hinterland Who's Who](https://hww.ca/wp-content/uploads/2024/11/beaver-en.pdf): up to 30 cm long, 18 cm wide |
| Top speed | 1.9 m/s | Same source: near 7 km/h when alarmed. [Wikipedia](https://en.wikipedia.org/wiki/Beaver) gives 8 km/h |
| Front paws | Folded under the chest while swimming | Wikipedia |
| Hips | Higher than the shoulders when walking | [Animal Diversity Web](https://animaldiversity.org/accounts/castor_canadensis) |

### Two points the brief should know about

1. **Foot pattern: sources differ.** Wikipedia describes alternating strokes at the surface and simultaneous strokes underwater. [Texas Parks & Wildlife](https://tpwd.texas.gov/publications/nonpwdpubs/introducing_mammals/beavers/) describes a switch to alternating strokes for speed. *Decision:* alternating at the surface, at all speeds.
2. **The tail is not purely a rudder.** A [study of two captive beavers](https://sicb.org/?p=30999) found it undulates up and down with simultaneous hind-foot strokes, and [later work](https://sicb.org/?p=42868) links that to submerged swimming. *Decision:* at the surface the tail trails, steers and flexes slightly. No rhythmic beat, and never side to side.

**Unverified, needs video reference before final animation:** stroke rate, exact waterline on the back, tail angle in turns, footfall order when walking. Starting guess for stroke rate is 1.0–1.6 cycles per second. We should tune against real footage, frame by frame.

### Rig
About 45 bones: spine 5, neck 2, head, jaw, ears, eyelids, tail 6, front legs 4 each, hind legs 5 each plus toe-spread bones for the webbing.

### Clips
Float idle, swim slow, swim fast, turn left and right (additive), walk, stand idle, water-to-land, land-to-water, bump reaction (additive).

### State machine
```
FLOAT <--> SWIM --(depth < 0.35 m and slope < 30 deg)--> WADE --> WALK
  ^                                                       |        |
  +------------------(depth > 0.45 m)---------------------+--------+
```
The gap between 0.35 and 0.45 m stops flickering at the water's edge.

### How sliding is avoided
- Stroke phase drives both animation *and* thrust, so the body surges when the foot pushes.
- Power stroke is quick with toes spread. Recovery is slower with toes folded.
- Drifting with the current plays idle, because the animal is not moving *relative to the water*.
- On land, walk speed is matched to stride length and feet are planted with IK.

### Procedural layers on top
Head looks into turns about 0.3 s before the body; tail follows with a damped spring; body pitch and roll come from buoyancy; blinks and ear flicks happen at irregular intervals. No facial expressions.

## 5. Blender asset pipeline

### The beaver
| Route | Quality | Trade-off |
|---|---|---|
| **A. Buy a realistic model, then adapt it (recommended)** | Good | Listings run from about $13 to $160. Most need new fur, retopology or a new rig. |
| B. Commission an artist | Best | Highest cost and several weeks |
| C. Sculpt it yourself | Depends on skill | Weeks of work |
| D. Script only | Placeholder | Never the final animal |

Marketplace warning: many listings are cartoons, some are nutria, and film-style fur does not export to glTF. One [realistic example](https://free3d.com/3d-model/beaver-realistic-8221.html) is rigged and animated but marked not game-ready, with fur made in a Maya plugin. Before buying, check: licence permits use in a web game, blunt muzzle, high-set eyes, wide flat tail, webbed hind feet, usable base mesh without fur. **You make any purchase.** I can review candidates against this list.

**Fur:** short shells for the body, alpha cards at cheeks, back and flank for the silhouette, and a wetness mask that darkens the coat, lowers roughness and clumps it below the waterline.

### Workflow
```
script or sculpt (.blend) -> validate -> export GLB -> gltf-transform
   (Meshopt geometry, KTX2 textures) -> validate again -> public/assets
```

### Conventions
- 1 unit = 1 m. Model faces -Y in Blender, which becomes +Z in Three.js after Y-up export. Origin at the waterline below the centre of mass.
- Names: `SM_` static, `SK_` skinned, `MAT_`, `ANIM_`, `COL_` collision, `_LOD0` to `_LOD2`.
- Compression happens once, in gltf-transform. Blender's own compression stays off.

### Scripts
| Script | Output |
|---|---|
| `make_placeholder_beaver.py` | Correctly proportioned stand-in with the final bone names |
| `make_rocks.py`, `make_logs.py` | Seeded variants with LODs and collision hulls |
| `make_reeds.py`, `make_banks.py` | Vegetation cards and bank modules |
| `export_glb.py`, `validate_asset.py` | Export; checks scale, names, triangles, bones, unapplied transforms, missing UVs |

Scripts target 5.3.0, check the version on start, and use Blender 5's slot-based animation data. They run in a separate background process:

```
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/blender/make_rocks.py -- --seed 7 --count 6 --out build/
```

This matters because **your open Blender session holds another project (it has cat and canvas objects) and reports no saved file.** No game script should run inside it.

Trees and ground textures: use CC0 libraries such as Poly Haven or ambientCG rather than scripting them. Each file's licence is recorded in `ASSETS.md`.

## 6. Water rendering

One river mesh follows the channel. Its vertices carry flow direction, speed, depth and distance to bank, all from `RiverField`.

| Layer | Method |
|---|---|
| Base motion | Two normal maps moved along the flow direction, cross-faded to hide stretching |
| Medium waves | Small vertex waves, scaled by current speed |
| Beaver ripples | Height simulation on a 256 x 256 texture covering about 12 m, moving with the animal |
| Wake | Shaped V-wave plus a turbulence trail, stronger with speed |
| Colour | Light absorption by depth: clear over gravel, green-brown in pools |
| Refraction | Scene behind the water, offset by the surface normal |
| Reflection | Planar on High; environment map plus a baked tree line on Medium and Low |
| Foam | From fast shallow water, obstacle distance and wake |
| Contact | Soft depth fade, and a wet dark band on banks and rocks |

**Order per frame:** ripple simulation, planar reflection (High), opaque scene, water, mist, post.

**Hiding the join between fur and water** is the shot players look at most. It gets a soft fade, a small raised meniscus, wet fur below the line, and ripples that start from the head and shoulders.

On Low: no refraction copy, 128 x 128 ripples at 30 Hz, one normal map.

## 7. River generation and obstacles

**Coordinates.** A centre curve gives every point a position `s` along the river and `t` across it. Width, depth and bank profile are authored at key points and interpolated.

**Current.** Speed follows from width and depth, so narrow sections speed up on their own. It is slower near banks, faster on the outside of bends, and each large rock adds a slack patch downstream. Range is 0.2–1.3 m/s. The upper limit stays below sprint speed, so the player always has some control.

**Placement**
1. Hero obstacles are placed by hand.
2. Seeded scatter adds the rest by habitat: reeds in slow shallows, rocks in fast shallows, driftwood on outside bends.
3. A route check rejects bad layouts.

**Route check.** Mark cells blocked by obstacles plus the beaver's radius, then search from start to end using the real turning limit and current. Required: a continuous path at least 1.6 m wide (2.5 m in the first 60 m), and at least 3 s of visible warning. A failed layout retries with the next sub-seed, then falls back to the hand-placed set.

Drifting logs follow the current inside lanes, so they cannot seal a gap. The same seed always gives the same river, and an automated test checks 500 seeds.

**Later sections** use the same format and join where width, depth and direction match. Loading happens during calm reaches.

**Scoring:** distance, plus a smoothness bonus, plus clean passes. A bump costs the streak, never the run. If the animal is stuck for 4 s, it fades back to the last calm point. Free Swim has no score.

## 8. Performance budgets (estimates)

| | High desktop | Medium | Low / mid-range phone |
|---|---|---|---|
| Target | 60 FPS | 60 FPS | Stable 30 FPS |
| Frame time | 16.6 ms | 16.6 ms | 33 ms |
| GPU budget | 12 ms | 11 ms | 22 ms |
| CPU budget | 5 ms | 5 ms | 10 ms |
| Draw calls | 350 | 200 | 100 |
| Triangles on screen | 1.5 M | 700 k | 250 k |
| Beaver triangles, before shells | 25 k | 15 k | 8 k |
| Texture memory | 400 MB | 220 MB | 100 MB |
| Pixel-ratio limit | 2.0 | 1.5 | 1.0–1.25 |
| First download | 25 MB | 18 MB | 10 MB |

**High, GPU split:** reflection 2.5, shadows 1.5, opaque 3.5, beaver 1.5, water 1.5, post 1.0, spare 0.5 ms.

**Adaptive quality:** resolution changes first, in small steps, from a 2-second average. Preset changes only after sustained misses, to avoid visible flicker. On phones, frame rate is capped at 30 unless 60 holds for several minutes, which limits heat and battery use.

**Phones will not look like desktop.** Low keeps the light, animation and composition, and gives up reflections and fur shells.

## 9. Milestones

| | Goal | Done when |
|---|---|---|
| **1. Prototype** | River, placeholder beaver, movement, camera, obstacles | A full 360 m run works start to finish at 60 FPS on your Mac; steering feels like water; simulation tests pass |
| **2. Swimming** | Current, drag, buoyancy, stroke-driven motion, ripples and wake | Drift, glide and turn are believable even on the placeholder |
| **3. Beaver** | Final model, rig, clips, shore transitions | Side-by-side with real footage, no sliding, no visible loop |
| **4. Environment** | Terrain, vegetation, light, fog, full water | Six fixed camera views pass a still-frame review |
| **5. Gameplay** | Placement, reactions, scoring, Free Swim, sound, menus | A new player finishes without instructions; 500 seeds pass |
| **6. Optimisation** | Presets, profiling, real phones | Targets hold for 10 minutes on real devices |

**Start looking for the beaver model during Milestone 1.** It is the longest wait and nothing before Milestone 3 depends on it. Basic river sound also comes in at Milestone 2, because it changes how movement feels.

### Milestone 1 in detail
- **Files:** project setup; `core/` loop, input, random; `sim/` river field, controller, physics, obstacles; `view/` renderer, placeholder beaver, simple water, banks, camera; a small debug panel; simulation tests.
- **Includes:** W/A/S/D and arrows, basic touch steering, pause, restart, collisions, walking onto the gravel bank with the placeholder.
- **Excludes:** fur, final water, sound, menus, scoring.
- **Run:** `npm install`, then `npm run dev`. **Test:** `npm test`.
- **Performance risk:** low. This milestone sets the baseline numbers.

It will look plain on purpose. Judge how it *moves*.

## 10. Five biggest risks

| Risk | Mitigation |
|---|---|
| **1. The beaver is not convincing.** Everything else depends on it. | Choose the model early, use the checklist above, compare with real footage, hold camera distance. |
| **2. Water and fur do not meet cleanly.** | Build this join as a separate test scene in Milestone 2, before the environment. |
| **3. Phones overheat or stutter.** | Low preset from Milestone 2, test on a real phone every milestone, keep transparent layers few. |
| **4. Swimming feels slow or slippery.** Real speeds are low. | Low camera, near-bank detail and current give a sense of speed. If still dull, raise speed up to 25% and note it as a deliberate departure from biology. |
| **5. Scope.** The brief describes work for a small team. | One river section, no dive, bought assets, and no milestone starts before the previous one passes. |

## Needed from you
1. Approval of this design, or changes.
2. The beaver route: A is recommended. This does not block Milestone 1.
3. Which phone we should treat as the mid-range test device.
