# Avatar-frame Stroop: Quest 3 (WebXR)

Version 2: a human avatar driven by the controllers, a drumming training game, and a near/far cube test.

Live: https://lavishai-glitch.github.io/avatar-stroop-xr/

## Session flow

1. **Setup page**: participant, session, phase, mapping, avatar, side sequence, button map, reps, training length.
2. **Enter VR**: sit upright and look ahead. The scene aligns to your head. The left controller's Y button re-centres it on the instruction or rest screens.
3. **Instructions**: press the right trigger to start.
4. **Training (phase = post)**: drumming. The avatar holds a drumstick in each hand, and a drum kit stands in front of it. The table is hidden during training.
   - Your controllers drive its hands and sticks. In anatomical mapping, the right controller drives its right hand. In mirror mapping, the right controller drives its left hand and the movement is mirrored.
   - Position is relative: wherever your hands are when you press the trigger to start becomes the avatar's resting hands, and movement from there is copied 1:1. A grip press re-centres a hand.
   - Orientation: your controller's pointing direction is rotated into the avatar's frame (mirrored in mirror mode). It turns the avatar's hand and stick.
   - The kit: hi-hat, snare, two toms, floor tom, crash and ride. One drum lights up (a pulsing blue ring). Hit it with a stick tip, moving down through the head. Every hit plays a synthesised drum sound (louder for faster strikes) and vibrates the controller. A hit on the lit drum scores and lights another one. An unhit drum times out after 3 s as a miss.
   - Logged per hit: drum, hand, latency from lighting up, strike speed. Hits on other drums and timeouts are logged too.
   - The first block uses the main training (default 300 s). Later blocks get a 45 s top-up.
5. **Test, straight after training**: a cube with קרוב or רחוק on all six faces appears on the avatar's line of sight, near or far from the avatar. Press the button for the cube's location relative to the avatar and ignore the word (A = near, B = far, or swapped by the button-map setting). **The avatar keeps following the controllers during the test** (rays hidden).
6. **20 s rest**: the avatar moves to the other side, then the next block starts.
7. At the end, exit VR and download the files from the page.

Phase = pre: no training, the avatar sits still (hands on the table), straight to the test.

## Design

- The cube appears only on the avatar's line of sight, so both positions are the same distance from the participant. The participant's own near/far is neutral.
- Each block has 2 positions × 2 words (+ optional ####) × reps, with a seeded shuffle and at most 3 identical cells in a row. Sides follow sequence 1 (R L L R) or 2 (L R R L).
- Each trial: ITI 800–1200 ms → fixation 500 ms → cube until a response (shown for up to 2000 ms) → timeout at 2500 ms.

## Output files

| File | Content |
|---|---|
| `*_bN_<side>_trials.csv` | One row per trial: pos, word, congruent/incongruent, button pressed, correct, RT (ms from the frame the cube was drawn), timeout |
| `*_bN_<side>_motion.csv` | Every frame during training and test: head pose, both controllers, both avatar hand points (scene frame, metres) |
| `*_training_events.csv` | target / hit (latency, speed, hand) / other-drum hit / timeout events with times |
| `*_all_trials.csv`, `*_meta.json` | All trials and the full configuration |

RT resolution is one frame (≈11 ms at 90 Hz), because buttons are polled each frame.

## Avatars

- `models/rpm.glb`: male (Ready Player Me sample from the three.js examples).
- `models/Michelle.glb`: female (Mixamo character from the three.js examples).

Both come from the three.js repository examples. Check their licences (Ready Player Me / Mixamo terms) before publishing a paper or a public build. For publication, a CC0 rigged human is the safer option.

The arms use two-bone IK toward the mapped controller position. Wrist rotation is not mapped yet: the hand follows the forearm. The head copies the participant's head rotation (mirrored in mirror mode).

## Updating / cache

The Quest browser caches the JS files. Every release is stamped with a version (`python3 stamp.py <version>`), which adds `?v=<version>` to every module URL through the import map. The version is shown at the bottom of the setup page and on the VR panel. If the headset still shows an old version, open the page with any new query, e.g. `.../avatar-stroop-xr/?r=2`.

## Desktop test

Desktop mode works in any browser. Space starts a block. The arrows and PgUp/PgDn move the right "controller". G grabs, 1/2 press A/B, R re-centres, and Esc ends the session.

## Files

`index.html` · `js/config.js` (all parameters) · `js/avatar.js` (loading, seated pose, IK) · `js/mapping.js` (controller → avatar) · `js/training.js` (tower game) · `js/trials.js` · `js/scene.js` · `js/input.js` · `js/logger.js` · `js/main.js`
