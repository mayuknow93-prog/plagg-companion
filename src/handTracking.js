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
  const hand = { visible: false, x: 0.5, y: 0.5, landmarks: null, openPalm: false, fist: false };
  let lastVideoTime = -1;
  let lastSeen = -Infinity;
  const openFlag = makeSteadyFlag();
  const fistFlag = makeSteadyFlag();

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
    }
    hand.visible = now - lastSeen < LOST_GRACE_MS;
    if (!hand.visible) {
      hand.landmarks = null;
      openFlag.reset();
      fistFlag.reset();
    }
    hand.openPalm = openFlag.value;
    hand.fist = fistFlag.value;
    return hand;
  }

  return { hand, update };
}
