# The Free Swim beaver

The North American beaver uses an original, procedural subdivision cage with continuous rings from rump through neck to muzzle. The [National Park Service's Acadia anatomy notes](https://home.nps.gov/articles/north-american-beaver-acadia.htm) informed the paddle, large webbed hind feet, five separate front digits and small ears. The player's supplied photographs informed the profile, waterline and coat. This is an interpretation, not a scan or an anatomical reconstruction.

Open [Castor.blend](../art/Castor.blend) to edit the cage and armature. One Blender unit equals one metre. The animal faces +Y in Blender and −Z after glTF conversion. To regenerate both source and runtime asset from scratch, run the following command at the project root using Blender 5.3. **This replaces manual edits** to the two generated files.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P tools/wildlife.py
```

The script verifies the cage, bone names and normalized input weights, saves the editable source with two render subdivision levels, then applies one level for [the GLB](../src/assets/castor.glb). The four skinned surfaces total 20,144 triangles before the fur passes. Color variation comes from seeded vertex colors. Each loft has strip UVs, which overlap across individual parts. Fur roughness, clumping, scale relief and shading are procedural in game. There are no baked texture atlases, independent mesh LODs or offline animation clips.

## Runtime animation

[Beaver](../src/view/beaver.ts) loads one GLB and clones its skeleton for each visible animal. Free Swim uses the wildlife rig. The run, race and title retain their original meshes and motions. A kit uses the same skeleton with reduced body length, a proportionally larger head and a shorter paddle.

- The simulation supplies gait phase, speed, dive state, turns, carry state and gnawing. Damped weights blend walking and swimming. A separate distance phase drives diagonal foot pairs on land. Ground samples add limited vertical corrections to the shoulders and hips. This is approximate terrain compensation, without a multi-joint IK solve. Feet may slip or intersect uneven ground.
- The front limbs tuck in water. Alternating hind strokes synchronize during dives. Steering bends a three-segment paddle. Breathing, head tracking, quiet grooming, gnawing and jaw motion layer over the locomotion pose. Grip is a child of Skull and drives the carried branch.
- Skin and guard hair share weights and bone matrices. The shader expands a quality-dependent number of shells. The mirror omits the shells. Fur darkens and flattens in water, drying over about 31 seconds on land. The model alone in Blender lacks the runtime shader.
- Beaver.debugBones(true) shows a depth-independent skeleton overlay. Disable with false.

For higher fidelity, hand-sculpt the jaw and eyelids, paint a groom from additional profiles and tune contacts against slow-motion footage. Keep bone and mesh names stable when replacing the exported model.

### Surface movement and drying

The three paddle bones lift the blade through the wake and flatten it near the downward crossing of the stroke. The phase also drives a local water impulse, droplets and synthesized slap. The pronounced recurring flap is an artistic choice requested for the chase view. It adds no forward thrust. The wildlife rig clears the old unskinned tail bend on entry.

The adult's exposed coat dries over 900 fixed updates (15 simulation seconds), even when surface swimming. Submersion resets saturation. A world-space height mask keeps the lower fur damp. The saved saturation resumes on return. The shader samples a seeded, wrapped texture of irregular tapered strokes at two scales in rest space. It uses the slopes to perturb highlights along the grain and the density to control hair length and color. The close-ups below show the endpoints under matching light.

| After immersion | Dry back |
|---|---|
| ![Wet guard hairs](wet.jpg) | ![Dry coat](dry.jpg) |
