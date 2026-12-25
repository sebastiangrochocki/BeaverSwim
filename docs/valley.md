# Free Swim implementation notes

## World and saves

The playable reach spans 546 m from 36 m above the entrance to 510 m downstream. Walking extends up to 58 m beyond either bank. Terrain, current, vegetation and collision data share river coordinates. Stable tree indices identify changes across mode switches. The controller checks nearby trunks through 14 m spatial bins. The north-up canvas uses the same centerline and widths, with approximate shores and a trail. Its shaded cells are visited 10 m squares.

The deterministic base world stays in memory. Nine 64 m terrain tiles switch between full and stitched coarse indices. Distant tiles release GPU geometry buffers. Vegetation uses 40 m sections with instanced trees, simpler distant branch cards and camera-local batches for grass and stones. This is a finite forest with distance-based rendering. It still constructs the base arrays on startup. The independent understory seed keeps tree and obstacle placement stable.

A cut records the tree index, damage, heading and fall state. Cutting time increases with trunk cross-section. The trunk rotates about a hinge with angular acceleration 1.5 g sin(angle) / height. Samples stop the fall at terrain, rocks or the water plane. The stump remains and the settled stem excludes walkers. The hinge approximates a fall and does not resolve free tumbling, crown collisions or transport of entire trees.

The localStorage key `riverbound.valley.v1` stores the seed, player pose and moisture, visited cells, wood including held pieces, course logs, cut records and family state every two simulated seconds, on pause and on page exit. Supported piles rebuild on load. The small loose wood list is stored in full. The forest, particles, bone poses and ripple textures are regenerated. Blocked storage prevents durable progress.

## Rendering choices

The repository contained no rendering-techniques.md. This review follows the 23 items in the brief.

| Techniques | Decision and cost |
|---|---|
| 1–3 Noise, normals, roughness | Reuse tiled procedural fields for ground, stone, water and wood. A shared directional coat texture replaces hard tuft cells. Local slope and wetness work in the existing lighting pass. |
| 4–6 AO, shadows, scattering | Vertex shading, dark roots and fur bases approximate occlusion. Keep filtered directional shadows and cheap foliage backlighting. Full-screen AO and true scattering would add passes. |
| 7–9 Reflections, caustics, Fresnel | High and Medium use reduced-resolution planar mirrors with simpler trees. Low uses sky reflection. Reuse two moving water fields for shallow caustics and angle-dependent reflection. |
| 10–12 Fog, bloom, ACES | Use height-sensitive haze, mist sprites and ACES. Omit bloom to keep sun glints legible and avoid a blur chain. |
| 13–15 Erosion, clipmaps, splatting | Analytical cross-sections preserve tested routes. Tiled index LOD suits this bounded valley. Shader weights blend moss, gravel, mud and soil. A drainage bake and true hydraulic erosion remain future work. |
| 16–18 Sky, environment light, rays | Keep procedural sky haze, prefiltered sky lighting and underwater shafts. Full atmospheric integration and volumetric canopy shadows would require more GPU work. |
| 19–21 Aircraft effects | Local wake impulses serve the swimmer and branches. Shock diamonds and vapor cones have no river analogue. |
| 22–23 WFC and interiors | Moisture, slope, patch noise and authored lodge sites fit this landscape without a constraint solver. No distant building interiors require parallax. |

The audio system creates its own filtered noise and oscillators through Web Audio. Footsteps, tooth scrapes, cracking timber and branch impacts extend the existing wind, birds, swimming sounds and music. No third-party recordings were added.

## Validation and limits

Node 24.15, TypeScript, Vite, Blender 5.3 and Playwright Chromium were used locally. The initial duplicate declaration prevented simulation startup. After that repair the 12 original tests passed. The full suite now has 21 passing tests. Browser checks included all three modes, progressive cutting, return to a modified tree, a wood pickup and floating release, a kit escort toggle and a 390 by 844 portrait viewport. The browser test hook positioned the player for interaction checks. Separate real-time runs used the normal menu and pause flow.

Profiling identified oversized stone, tree, grass and terrain batches. The opening Low view went from 219 draws and 2.72 million triangles to about 136 draws and 0.49 million triangles. During a five-second 960 by 540 Low run on Apple M4 Pro with ANGLE Metal the browser averaged 59.6 FPS. Software rendering was much slower, around 4 FPS in one sample. These short desktop measurements do not establish sustained mobile performance. Physical phone testing, long-session frame pacing, complex branch piles and steep bank contact still need coverage.

The procedural forest is predominantly spruce with three crown forms. Separate tributaries, a wider plant palette, production hand-sculpted anatomy, baked material atlases, full IK, swept rigid-body contacts and full terrain generation on demand remain outstanding. Use the editable cage as a starting point for sculpting and baking, with retargeting and weight checks on the existing skeleton.

The final standalone HTML averaged 60.05 FPS over five seconds at 1920 by 1080 on High using ANGLE Metal on the same Mac. One sample showed 253 draws, 1.77 million triangles, 4.75 ms GPU time and 1.3 ms JS frame submission.
