
import './style.css';
import * as THREE from 'three';
import { createPlagg } from './plagg.js';
import { createHandTracker } from './handTracking.js';

// 1. Create the webpage
document.querySelector('#app').innerHTML = `
  <main class="companion">
    <video id="webcam" autoplay playsinline muted></video>

    <div class="overlay">
      <div class="status">
        <span class="status-dot"></span>
        PLAGG IS WAKING UP...
      </div>

      <div id="plagg-world"></div>
      <div id="hand-dot"></div>
    </div>
  </main>
`;

const video = document.querySelector('#webcam');
const status = document.querySelector('.status');

// 2. Start webcam
async function startWebcam() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false
    });

    video.srcObject = stream;
  } catch (error) {
    console.error('Could not access webcam:', error);
    status.textContent = 'WEBCAM ACCESS NEEDED';
  }
}

startWebcam();

// 2b. Start hand tracking (takes a few seconds to download the first time)
const handDot = document.querySelector('#hand-dot');
let handTracker = null;
let handWasVisible = false;
let palmWasOpen = false;
let wasFist = false;
let lastWaveCount = 0;

createHandTracker(video)
  .then((tracker) => {
    handTracker = tracker;
    status.textContent = 'SHOW ME YOUR HAND ✋';
  })
  .catch((error) => {
    console.error('Hand tracking could not start:', error);
    status.textContent = 'HAND TRACKING FAILED';
  });

// Turns the hand's 0–1 position into a pixel spot on screen. The webcam
// is shown with "object-fit: cover", so part of it can be cropped off.
function handToScreen(hand) {
  const scale = Math.max(
    window.innerWidth / video.videoWidth,
    window.innerHeight / video.videoHeight
  );
  const shownW = video.videoWidth * scale;
  const shownH = video.videoHeight * scale;
  return {
    x: (window.innerWidth - shownW) / 2 + hand.x * shownW,
    y: (window.innerHeight - shownH) / 2 + hand.y * shownH
  };
}

function updateHand() {
  if (!handTracker) return null;
  const hand = handTracker.update();

  // Hand just appeared or just left
  if (hand.visible !== handWasVisible) {
    handWasVisible = hand.visible;
    status.textContent = hand.visible ? 'HAND DETECTED 👀' : 'SHOW ME YOUR HAND ✋';
  }

  // Open palm just appeared → one happy bounce. Holding it open does
  // nothing more; the hand must change pose (or leave) to trigger again.
  if (hand.openPalm !== palmWasOpen) {
    palmWasOpen = hand.openPalm;
    if (hand.openPalm) {
      plagg.bounce();
      status.textContent = 'OPEN PALM! 🖐️';
    } else if (hand.visible && !hand.fist) {
      status.textContent = 'HAND DETECTED 👀';
    }
  }

  // Fist just appeared → one surprised jump. Same idea: only on the change.
  if (hand.fist !== wasFist) {
    wasFist = hand.fist;
    if (hand.fist) {
      plagg.surprised();
      status.textContent = 'FIST! 😲';
    } else if (hand.visible && !hand.openPalm) {
      status.textContent = 'HAND DETECTED 👀';
    }
  }

  // A new wave was recognised (the counter went up) → Plagg grooms his paw.
  // We tell him where your hand is compared to him, so he can look at it.
  // groom() says false if he's busy with another reaction, and then we skip it.
  if (hand.waveCount !== lastWaveCount) {
    lastWaveCount = hand.waveCount;
    const handSpot = handToWorld(hand);
    if (plagg.groom(handSpot.x - plaggSpot.x, handSpot.y - plaggSpot.y)) {
      status.textContent = 'WAVE! 👋';
      // Put the normal message back after a moment (if nothing else changed it)
      setTimeout(() => {
        if (status.textContent === 'WAVE! 👋') {
          status.textContent = handWasVisible ? 'HAND DETECTED 👀' : 'SHOW ME YOUR HAND ✋';
        }
      }, 2500);
    }
  }

  handDot.style.opacity = hand.visible ? 1 : 0;
  if (hand.visible) {
    const spot = handToScreen(hand);
    handDot.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
  }
  return hand;
}

// 3. Create Three.js scene
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);

camera.position.z = 5;

// 4. Create renderer
const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

document.querySelector('#plagg-world').appendChild(
  renderer.domElement
);

// 5. Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 1.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 2.2);
directionalLight.position.set(3, 5, 5);
scene.add(directionalLight);

// Rim lights from behind so the dark fur stands out against the webcam
const rimLight = new THREE.DirectionalLight(0x9fd0ff, 3);
rimLight.position.set(-4, 3, -4);
scene.add(rimLight);

const greenRim = new THREE.DirectionalLight(0xa8ff6a, 1.5);
greenRim.position.set(4, -1, -3);
scene.add(greenRim);

// 6. Create Plagg container
const plaggRoot = new THREE.Group();
scene.add(plaggRoot);

const PLAGG_BASE_Y = -0.3;
plaggRoot.position.set(1.35, PLAGG_BASE_Y, 0);

// 7. Build Plagg
const plagg = createPlagg();
plagg.group.scale.setScalar(0.75);
plaggRoot.add(plagg.group);

status.textContent = 'PLAGG IS HERE 🖤';

// 7b. Following the hand
const IDLE_SPOT = new THREE.Vector2(1.35, PLAGG_BASE_Y); // where he rests with no hand
const plaggSpot = IDLE_SPOT.clone(); // where he is right now
const plaggGoal = IDLE_SPOT.clone(); // where he is heading

const FOLLOW_SPEED = 3; // bigger = catches up faster
const HAND_OFFSET_Y = 0.6; // hover this far above the palm instead of covering it
// Keep this much space from each screen edge so he never goes off screen
const MARGIN_X = 0.7;
const MARGIN_TOP = 1.1;
const MARGIN_BOTTOM = 0.9;

// Turns the hand's screen spot into a position in the 3D scene
// (on the flat plane where Plagg floats, z = 0).
function handToWorld(hand) {
  const spot = handToScreen(hand);
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  const halfW = halfH * camera.aspect;
  return {
    x: (spot.x / window.innerWidth) * 2 * halfW - halfW,
    y: halfH - (spot.y / window.innerHeight) * 2 * halfH,
    halfW,
    halfH
  };
}

function updateFollow(hand, dt) {
  if (hand && hand.visible) {
    const w = handToWorld(hand);
    plaggGoal.set(
      THREE.MathUtils.clamp(w.x, -w.halfW + MARGIN_X, w.halfW - MARGIN_X),
      THREE.MathUtils.clamp(w.y + HAND_OFFSET_Y, -w.halfH + MARGIN_BOTTOM, w.halfH - MARGIN_TOP)
    );
  } else {
    plaggGoal.copy(IDLE_SPOT); // no hand: drift back home
  }

  // Move a fraction of the way each frame, so it's smooth, never a jump
  plaggSpot.lerp(plaggGoal, 1 - Math.exp(-dt * FOLLOW_SPEED));
}

let lastTime = performance.now() * 0.001;

// 8. Handle window resizing
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 9. Animation
function animate() {
  requestAnimationFrame(animate);

  const time = performance.now() * 0.001;

  const dt = Math.min(time - lastTime, 0.1); // seconds since last frame
  lastTime = time;

  const hand = updateHand();
  updateFollow(hand, dt);

  plaggRoot.position.x = plaggSpot.x;
  plaggRoot.position.y = plaggSpot.y + Math.sin(time * 2) * 0.06; // keep the float
  plagg.update(time);
  plaggRoot.rotation.z = Math.sin(time) * 0.04;

  renderer.render(scene, camera);
}

animate();

console.log('Plagg companion world is ready!');
