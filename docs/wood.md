# Free Swim wood and water

The first five loose branches lie just up the right bank from 4–9 m downstream. Move within 95 cm of any part of a branch. Use the interaction control once to collect and again to release. Turn to choose orientation. Carry across the bank into the shallows, place a piece with its centre in the water and one end on the shore or against a rock, then lay two more against it. Three interlocking pieces start slowing the water. Retrieve supports to dismantle a pile.

## Simulation

`World.step` integrates the controlled animal and existing obstacle logs at 60 Hz. `src/sim/wood.ts` adds nearby loose wood to that same simulation in Free Swim. Keeping the existing narrow-purpose solver preserves the race controller and the offline HTML build. No new runtime or WASM loader is needed.

- Branches are rods along local X. The volume model uses radius, length and an assumed density of 570 kg/m³. Above 5.5 kg or 1.35 m, a piece trails from one end with a damped yaw constraint. Above 18 kg or 3 m, pickup is disabled. A load reduces acceleration and walking speed and prevents diving and starting a dash.
- A kinematic grip follows the head. Contact with tree trunks and rocks corrects the controller. A dropped piece inherits a fraction of horizontal and angular velocity. Land drops settle to a three-point approximation of terrain height and slope.
- Five longitudinal samples estimate submerged fraction, lift, current drag and yaw and pitch torque. Planar contact impulses use a slender rod inertia approximation. The adult can push floating wood. Rocks, existing trunks, logs and other branches participate in contacts. The solver sleeps grounded pieces and suspends loose wood outside a 150 m square around the animal.
- Contact with shallows, rock, trunk or lodged wood stabilizes a piece. When connectivity changes, a graph traversal releases unsupported components. Call `world.rebuildDams()` after restoring saved branches. Components of three or more supported pieces raise the local water by 22 mm per piece up to 130 mm. The effect tapers over 10 m upstream, 1.2 m downstream and 4 m sideways. The main river mesh updates depth, height and current on graph changes. Unused swimmer slots in the ripple simulation provide disturbances around nearby moving wood.
- `src/view/carry.ts` pools nearby meshes and attaches the held mesh to the mouth. The tail end of a dragged piece follows terrain or water. The object can still intersect steep land or foliage, particularly during sharp turns.

## Checks and boundaries

Run `node --test tests/wood.test.ts` with Node 24. Tests exercise swimming with a load, wet and dry release, retrieval, weight limits, crossing contacts, structure formation and removal, save reconstruction and mode isolation.

A local Node 24.15.0 simulation-only sample with seed 7, 76 scattered branches and 8 floating branches at the start averaged 0.225 ms per step over 1,800 idle steps after 300 warm-up steps. This excludes browser rendering, other wildlife and tree cutting.

The solver uses discrete contacts, vertical buoyancy and planar motion. It approximates interlocking with short-range support and does not calculate fracture, flood pressure, full three-dimensional stacking or continuous swept collisions. The planar mirror still uses the nominal water plane. Distant loose wood resumes where it was suspended. The original course logs remain larger, independently recycled obstacles.
