import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// MediaPipe needs two things downloaded: its engine (WASM) and the
// hand-detection model. Both come from Google's / jsDelivr's servers.
const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// If the hand vanishes for less than this, pretend it's still there
// (stops "hand lost / hand found" flickering).
const LOST_GRACE_MS = 250;

// A pose must be seen this many webcam frames in a row before we believe
// it (about 0.2 s). Stops half-open hands from triggering by accident.
const GESTURE_FRAMES = 6;

// Flat (2D) distance between two hand points
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// True if all five fingers are stretched out in this single frame.
// Point numbers: 0 = wrist, 4/8/12/16/20 = fingertips (thumb → pinky).
function isOpenPalm(p) {
  const wrist = p[0];
  // For each finger: [tip, middle joint]. A straight finger's tip is
  // clearly farther from the wrist than its middle joint; a curled one isn't.
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  const fingersOut = fingers.every(
    ([tip, joint]) => dist(wrist, p[tip]) > dist(wrist, p[joint]) * 1.15
  );
  // Thumb: when stretched out, its tip is far from the pinky side of the
  // palm (point 17). When tucked in, it folds back toward it.
  const thumbOut = dist(p[4], p[17]) > dist(p[2], p[17]) * 1.1;
  return fingersOut && thumbOut;
}

// True if the hand is a closed fist in this single frame.
function isFist(p) {
  const wrist = p[0];
  // Every finger curled: its tip has folded back so it's closer to the
  // wrist than its own middle joint is.
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  const fingersCurled = fingers.every(
    ([tip, joint]) => dist(wrist, p[tip]) < dist(wrist, p[joint])
  );
  // Thumb tucked in, not sticking out (so a thumbs-up doesn't count)
  const thumbIn = dist(p[4], p[17]) < dist(p[2], p[17]) * 1.2;
  return fingersCurled && thumbIn;
}

// --- Wave detection ---
// A "swing" = the palm moves at least WAVE_MIN_DIST one way, then turns
// back. A wave = WAVE_SWINGS turn-backs within WAVE_WINDOW_MS
// (e.g. right → left → right). Distances are fractions of the camera width.
const WAVE_MIN_DIST = 0.06; // how far each swing must travel (ignores jitter)
const WAVE_SWINGS = 2; // turn-backs needed
const WAVE_WINDOW_MS = 1200; // ...all within this time (slow drifting won't count)
const WAVE_END_MS = 800; // a wave is "over" once no swing happens for this long
const WAVE_COOLDOWN_MS = 1500; // shortest gap between two recognised waves
const WAVE_MAX_UPDOWN = 0.5; // a swing's up/down movement must be under half its sideways distance

function makeWaveDetector() {
  let anchorMin = null; // leftmost / rightmost the hand went before the
  let anchorMax = null; //   first clear move (when we start watching)
  let dir = 0; // current direction: +1 right, -1 left, 0 not moving yet
  let extremeX = 0; // farthest point reached in the current direction
  let lastPeakX = 0; // where the previous swing turned around
  // Lowest/highest hand height from the previous turning point up to the
  // current farthest point (swingY), and since that farthest point (afterY).
  // Used to spot up/down or circling movement.
  let swingY = { min: 0, max: 0 };
  let afterY = { min: 0, max: 0 };
  let swings = []; // times of recent turn-backs
  let lastSwing = -Infinity;
  let lastWave = -Infinity;
  let waving = false; // true while a recognised wave is still going on

  return {
    // Give it the palm's x and y each frame; returns true once when a wave is recognised
    feed(x, y, now) {
      if (dir === 0) {
        // Wait for the first clear move in either direction
        if (anchorMin === null) anchorMin = anchorMax = x;
        anchorMin = Math.min(anchorMin, x);
        anchorMax = Math.max(anchorMax, x);
        if (x - anchorMin >= WAVE_MIN_DIST || anchorMax - x >= WAVE_MIN_DIST) {
          dir = x - anchorMin >= WAVE_MIN_DIST ? 1 : -1;
          lastPeakX = dir > 0 ? anchorMin : anchorMax;
          extremeX = x;
          swingY = { min: y, max: y };
          afterY = { min: y, max: y };
        }
        return false;
      }

      if ((x - extremeX) * dir > 0) {
        // Still going the same way: remember how far it got, and count
        // the heights since the last farthest point as part of this swing
        extremeX = x;
        swingY.min = Math.min(swingY.min, afterY.min, y);
        swingY.max = Math.max(swingY.max, afterY.max, y);
        afterY = { min: y, max: y };
      } else {
        afterY.min = Math.min(afterY.min, y);
        afterY.max = Math.max(afterY.max, y);
      }

      if ((extremeX - x) * dir >= WAVE_MIN_DIST) {
        // Turned back far enough. It only counts as a swing if the hand
        // moved mostly sideways, not up/down (a wave, not just moving
        // your hand around)
        const sideways = Math.abs(extremeX - lastPeakX);
        const upDown = swingY.max - swingY.min;
        lastPeakX = extremeX;
        dir = -dir;
        extremeX = x;
        swingY = afterY; // the bit after the turn starts the next swing
        afterY = { min: y, max: y };
        if (upDown < sideways * WAVE_MAX_UPDOWN) {
          lastSwing = now;
          // While a wave is already going, swings just keep it "alive";
          // they don't pile up toward a second wave
          if (!waving) swings.push(now);
        }
      }

      swings = swings.filter((t) => now - t < WAVE_WINDOW_MS); // forget old swings
      if (waving && now - lastSwing > WAVE_END_MS) waving = false; // hand stopped waving

      if (!waving && swings.length >= WAVE_SWINGS && now - lastWave > WAVE_COOLDOWN_MS) {
        waving = true;
        lastWave = now;
        swings = [];
        return true;
      }
      return false;
    },
    reset() {
      anchorMin = anchorMax = null;
      dir = 0;
      swings = [];
      waving = false;
    }
  };
}

// Makes a true/false that only flips after GESTURE_FRAMES frames in a row
// agree, so one wobbly frame can't switch it on or off.
function makeSteadyFlag() {
  let onStreak = 0; // frames in a row the pose was seen
  let offStreak = 0; // frames in a row it wasn't
  const flag = {
    value: false,
    feed(seenThisFrame) {
      if (seenThisFrame) {
        onStreak++;
        offStreak = 0;
      } else {
        offStreak++;
        onStreak = 0;
      }
      if (onStreak >= GESTURE_FRAMES) flag.value = true;
      if (offStreak >= GESTURE_FRAMES) flag.value = false;
    },
    reset() {
      flag.value = false;
      onStreak = 0;
      offStreak = 0;
    }
  };
  return flag;
}

export async function createHandTracker(video) {
  const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 1
  });

  // What the rest of the app reads. x and y go from 0 to 1:
  // x = 0 is the left of the screen, y = 0 is the top.
  // openPalm / fist become true only after the pose has been steady a moment.
  // waveCount goes up by 1 each time a wave is recognised.
  const hand = { visible: false, x: 0.5, y: 0.5, landmarks: null, openPalm: false, fist: false, waveCount: 0 };
  let lastVideoTime = -1;
  let lastSeen = -Infinity;
  const openFlag = makeSteadyFlag();
  const fistFlag = makeSteadyFlag();
  const waveDetector = makeWaveDetector();

  function update() {
    // Only run detection when the webcam has a new frame
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return hand;
    lastVideoTime = video.currentTime;

    const now = performance.now();
    const result = landmarker.detectForVideo(video, now);
    const points = result.landmarks[0]; // 21 points on the first hand, if any

    if (points) {
      const palm = points[9]; // knuckle of the middle finger ≈ centre of the hand
      hand.x = 1 - palm.x; // flip, because the webcam is shown mirrored
      hand.y = palm.y;
      hand.landmarks = points;
      lastSeen = now;

      // Check this frame's pose; the flags only flip once it's been steady
      openFlag.feed(isOpenPalm(points));
      fistFlag.feed(isFist(points));
      if (waveDetector.feed(hand.x, hand.y, now)) hand.waveCount++;
    }
    hand.visible = now - lastSeen < LOST_GRACE_MS;
    if (!hand.visible) {
      hand.landmarks = null;
      openFlag.reset();
      fistFlag.reset();
      waveDetector.reset();
    }
    hand.openPalm = openFlag.value;
    hand.fist = fistFlag.value;
    return hand;
  }

  return { hand, update };
}
