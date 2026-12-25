# The family territories

This interaction follows [Texas Parks and Wildlife's account of young beavers swimming and feeding alongside their mother](https://tpwd.texas.gov/publications/nonpwdpubs/introducing_mammals/beavers/) and [Oregon Zoo's description of kits exploring outside the lodge with their parents](https://www.oregonzoo.org/animals/american-beaver). The animals represent mobile juveniles. The game uses an escort because these sources support joint excursions. They provide no basis for standing upright and carrying a kit in the forepaws. The distances, speeds, cues, and responses below are gameplay choices.

In Free Swim, look along the right bank about 13 m downstream, the left beach at 238 m, or the right bank at 427 m. Approach slowly with an empty mouth. Within 2.25 m, use **Guide kit**, then move gently and let the kit keep up. **Let kit return** ends the excursion. Diving, dashing, picking up wood, moving more than 18 m from the lodge or getting more than 5.5 m ahead also ends it.

## Simulation

Three bank lodges occupy wide, sheltered stretches. The save records a family seed, kit position, heading, movement phase, discoveries and escort state. A new unsaved world randomizes the seed. Lodges stay in authored locations. The kit alternates paddling, idling and investigating the adult. While following, it approaches a trailing distance of about one metre. On release it steers back toward the water beside its lodge.

The fixed step steers around trunks, rocks, wood, the adult and lodge via local projection and tangential steering. The kit uses ground height, local pond rise and a smaller shore transition threshold. A single juvenile rig serves all three territories. Animation uses the shared Beaver pose inputs, with smaller stride length and greater cadence. Each lodge uses an irregular mud core and one instanced bundle of 312 tapered sticks. Simulation sleeps outside 38 m of a lodge, the juvenile hides beyond 26 m, and lodge geometry hides beyond 75 m.

Local steering can stall against a dense pile of obstacles. No path search, lodge interiors, feeding model or breeding cycle is simulated. The lodge collision volume applies to the animals. Floating debris can still pass through it.

## Verification

A Node simulation sweep used seeds 0–99 at each of the three lodges. For each trial, place the adult one metre upstream of the spawned kit, take one fixed step, start guiding, then move the adult 0.022 m downstream per tick for 440 ticks. All 300 kits stayed with the adult. Maximum final separation was 1.45 m. After release, all exited return mode within 1,800 ticks. This isolated steering test used stationary world obstacles and scripted adult positions. It does not measure rendered frame time or navigation through player-built dams.

For a manual check, start Free Swim near the right bank, follow the shoreline to the first lodge and wait for the guide prompt. Guide the kit downstream for a few metres. Save and reload, check that the kit is still present, then release it and watch it turn back. Repeat with a dive to trigger automatic release. Check Race and River Run for absence of kits and lodges.
