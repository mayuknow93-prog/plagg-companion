import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// MediaPipe needs two things downloaded: its engine (WASM) and the
// hand-detection model. Both come from Google's / jsDelivr's servers.
const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// If the hand vanishes for less than this, pretend it's still there
// (stops "hand lost / hand found" flickering).
const LOST_GRACE_MS = 250;

export async function createHandTracker(video) {
  const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 1
  });

  // What the rest of the app reads. x and y go from 0 to 1:
  // x = 0 is the left of the screen, y = 0 is the top.
  const hand = { visible: false, x: 0.5, y: 0.5, landmarks: null };
  let lastVideoTime = -1;
  let lastSeen = -Infinity;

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
    }
    hand.visible = now - lastSeen < LOST_GRACE_MS;
    if (!hand.visible) hand.landmarks = null;
    return hand;
  }

  return { hand, update };
}
