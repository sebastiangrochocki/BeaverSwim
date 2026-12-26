# The Free Swim beaver

The North American beaver uses an original, procedural subdivision cage with continuous rings from paddle tip through rump and neck to muzzle. The [National Park Service's Acadia anatomy notes](https://home.nps.gov/articles/north-american-beaver-acadia.htm) informed the paddle, large webbed hind feet, five separate front digits and small ears. The player's supplied photographs informed the profile, waterline and coat. This is an interpretation, not a scan or an anatomical reconstruction.

Open [Castor.blend](../art/Castor.blend) to inspect the posed adult and kit. Enable Show Overlays in the viewport, select Castor or Kit in the Outliner and enter Pose Mode to see each skeleton. They share the editable subdivision cages. A Copy Location constraint places the kit at the adult’s Brood bone. The [saved pose](../tools/cradle_pose.json) records parent-relative transforms from a stationary lift with the feet leveled for inspection.

![Side profile of the connected tail](gameplay/castor-profile.png)

One Blender unit equals one metre. The animal faces +Y in Blender and −Z after glTF conversion. To regenerate both source and runtime asset from scratch, run the following command at the project root using Blender 5.3. **This replaces manual edits** to the two generated files.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P tools/wildlife.py
```

The script verifies the cage, bone names and normalized input weights, then exports [the GLB](../src/assets/castor.glb) from a single rest rig with one subdivision level. The three skinned surfaces total 28,832 triangles before the fur passes. The export contains one 24-bone skeleton. The script restores the editable cages, adds the second rig, applies the preview pose and saves the Blender scene. Color variation comes from seeded vertex colors. Each loft has strip UVs, which overlap across individual parts. Fur roughness, clumping, scale relief and shading are procedural in game. There are no baked texture atlases, independent mesh LODs or offline animation clips.

## Runtime animation

[Beaver](../src/view/beaver.ts) loads one GLB and clones its skeleton for each visible animal. Free Swim uses the wildlife rig. The run, race and title retain their original meshes and motions. A kit uses the same skeleton with reduced body length, a proportionally larger head and a shorter paddle.

- The simulation supplies gait phase, speed, dive state, turns, carry state and gnawing. Damped weights blend walking and swimming. A separate distance phase drives diagonal foot pairs on land. Ground samples add limited vertical corrections to the shoulders and hips. Feet may slip or intersect uneven ground. During a lift the pelvis rolls under the chest and the lumbar and thoracic joints spread the bend along the back. A [two-link solver](../src/view/cradle.ts) aims each wrist around the kit and turns the palms inward.
- The front limbs tuck in water. Alternating hind strokes synchronize during dives. Steering bends a three-segment paddle. Breathing, head tracking, quiet grooming, gnawing and jaw motion layer over the locomotion pose. Grip is a child of Skull and drives the carried branch.
- Skin and guard hair share weights and bone matrices. The shader expands a quality-dependent number of shells. Close views on Medium and High add tapered guard hairs with weights interpolated from the underlying skin. The mirror omits the fur layers. Fur darkens and flattens in water. The model alone in Blender lacks the runtime shader.
- Beaver.debugBones(true) shows a depth-independent skeleton overlay. Disable with false.

For higher fidelity, hand-sculpt the jaw and eyelids, paint a groom from additional profiles and tune contacts against slow-motion footage. Keep bone and mesh names stable when replacing the exported model.

### Surface movement and drying

The Caudal bone blends pelvic motion into the wide base of the paddle. The [three blade bones](../src/view/paddle.ts) lift the paddle through the wake and flatten it near the downward crossing of the stroke. The phase also drives a local water impulse, droplets and synthesized slap. The pronounced recurring flap is an artistic choice requested for the chase view. It adds no forward thrust. The wildlife rig clears the old unskinned tail bend on entry.

The adult's exposed coat dries over 900 fixed updates (15 simulation seconds), even when surface swimming. Submersion resets saturation. A world-space height mask keeps the lower fur damp. The saved saturation resumes on return. The shader samples a seeded, wrapped texture of irregular tapered strokes at two scales in rest space. It uses the slopes to perturb highlights along the grain and the density to control hair length and color. The close-ups below show the endpoints under matching light.

| After immersion | Dry back |
|---|---|
| ![Wet guard hairs](wet.jpg) | ![Dry coat](dry.jpg) |
