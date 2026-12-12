import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// A procedural Plagg: big bell-shaped head, tall pointy ears, sly green
// slit eyes, open grin, thin whiskers, tiny body and a long curly tail.
// Everything is built from code so it can be tweaked and animated.

const FUR_COLOR = 0x1d1b35; // very dark navy, like the figure
const INNER_EAR_COLOR = 0x2b2650;

const HEAD_SCALE = 0.8;

// Turns a point on a unit sphere into a point on Plagg's head:
// narrower dome on top, puffy cheeks low down, flattened chin.
function headShape(dir, out = new THREE.Vector3()) {
  const { x, y, z } = dir;
  const cheeks = 1 + 0.16 * ((1 - y) / 2);
  const flatY = y < -0.72 ? -0.72 + (y + 0.72) * 0.55 : y;
  return out
    .set(x * cheeks * 0.9, flatY * 1.02, z * 0.84)
    .multiplyScalar(HEAD_SCALE);
}

function headPoint(x, y, z, lift = 1) {
  return headShape(new THREE.Vector3(x, y, z).normalize()).multiplyScalar(lift);
}

// A strength from 0 to 1 over time t: fades in smoothly between a and b,
// stays at 1, then fades out smoothly between c and d. Used for animation steps.
function fadeInOut(t, a, b, c, d) {
  return THREE.MathUtils.smoothstep(t, a, b) * (1 - THREE.MathUtils.smoothstep(t, c, d));
}

function surfaceNormal(c, t1, t2) {
  const h = 0.01;
  const p = headShape(c);
  const a = headShape(c.clone().addScaledVector(t1, h).normalize()).sub(p);
  const b = headShape(c.clone().addScaledVector(t2, h).normalize()).sub(p);
  return new THREE.Vector3().crossVectors(a, b).normalize();
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Eye drawn for Plagg's left eye (viewer's right): big, round and cute.
// A lime-yellow corner shows on the outer side, the green iris sits a bit
// toward the nose, with a round pupil and big white shines.

function drawEye(ctx, w, h, mirror) {
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }

  // Pointed cat-eye shape
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.55);
    ctx.quadraticCurveTo(w * 0.42, h * 0.02, w * 0.96, h * 0.25);
    ctx.quadraticCurveTo(w * 0.70, h * 0.96, w * 0.04, h * 0.55);
    ctx.closePath();
  };

  shape();
  ctx.save();
  ctx.clip();

  // Bright lime-green iris
  const iris = ctx.createLinearGradient(0, 0, 0, h);

  iris.addColorStop(0, '#b5ff35');
  iris.addColorStop(0.5, '#83e51d');
  iris.addColorStop(1, '#caff59');

  ctx.fillStyle = iris;
  ctx.fillRect(0, 0, w, h);

  // Subtle green shading
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(20, 65, 5, 0.18)');
  shade.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(20, 65, 5, 0.12)');

  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Thin vertical slit pupil
  ctx.fillStyle = '#050505';
  ctx.beginPath();
  ctx.ellipse(w * 0.48, h * 0.54, w * 0.018, h * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glossy highlight
  ctx.fillStyle = 'white';
  ctx.beginPath();
  ctx.arc(w * 0.27, h * 0.34, h * 0.055, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Dark eye outline
  shape();
  ctx.strokeStyle = '#09090d';
  ctx.lineWidth = h * 0.035;
  ctx.stroke();
}


// Open cheeky grin: purple inside, red tongue, two little fangs.
function drawMouth(ctx, w, h) {
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 0.3);
    ctx.quadraticCurveTo(w * 0.5, h * 0.12, w * 0.86, h * 0.3);
    ctx.bezierCurveTo(w * 0.78, h * 0.95, w * 0.22, h * 0.95, w * 0.14, h * 0.3);
    ctx.closePath();
  };

  shape();
  ctx.save();
  ctx.clip();

  ctx.fillStyle = '#3a2154';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#d9344e';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.8, w * 0.2, h * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(w * 0.45, h * 0.68, w * 0.05, h * 0.04, -0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f4f1ea';
  for (const fx of [0.34, 0.66]) {
    ctx.beginPath();
    ctx.moveTo(w * (fx - 0.04), h * 0.18);
    ctx.lineTo(w * (fx + 0.04), h * 0.18);
    ctx.lineTo(w * fx, h * 0.46);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  ctx.strokeStyle = '#07060d';
  ctx.lineCap = 'round';
  shape();
  ctx.lineWidth = h * 0.05;
  ctx.stroke();

  // Smirk curls at the corners
  ctx.lineWidth = h * 0.04;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.3);
  ctx.quadraticCurveTo(w * 0.07, h * 0.26, w * 0.05, h * 0.14);
  ctx.moveTo(w * 0.86, h * 0.3);
  ctx.quadraticCurveTo(w * 0.93, h * 0.26, w * 0.95, h * 0.14);
  ctx.stroke();
}

// A patch that hugs the curved face, used for eyes and mouth.
// Its local axes are: x = right along the face, y = up, z = out of the face,
// so scaling y squashes it (used for blinking).
function makeFaceDecal(texture, center, width, height, lift = 0.012) {
  const c = center.clone().normalize();
  const t1 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), c).normalize();
  const t2 = new THREE.Vector3().crossVectors(c, t1).normalize();

  const p0 = headShape(c).multiplyScalar(1 + lift);
  const e3 = surfaceNormal(c, t1, t2);
  const e1 = t1.clone().addScaledVector(e3, -t1.dot(e3)).normalize();
  const e2 = new THREE.Vector3().crossVectors(e3, e1);

  const geometry = new THREE.PlaneGeometry(1, 1, 32, 16);
  const pos = geometry.attributes.position;
  const dir = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    dir
      .copy(c)
      .addScaledVector(t1, pos.getX(i) * width)
      .addScaledVector(t2, pos.getY(i) * height)
      .normalize();
    headShape(dir, p).multiplyScalar(1 + lift).sub(p0);
    pos.setXYZ(i, p.dot(e1), p.dot(e2), p.dot(e3));
  }

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(p0);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e1, e2, e3));
  return mesh;
}

// Thin bendy strand (whiskers, antenna, tail) with a little bead on the tip.
function makeStrand(points, radius, material) {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 8, false), material);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.5, 12, 8), material);
  tip.position.copy(points[points.length - 1]);
  group.add(tube, tip);
  return group;
}

// Bends a straight cone into a softer cartoon ear:
// rounder sides, tip curling outward and leaning back a little.
function bendEar(geo, side) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = THREE.MathUtils.clamp(v.y / 0.74, 0, 1); // 0 = base, 1 = tip
    v.x *= 1 + 0.25 * Math.sin(t * Math.PI); // fuller, leaf-like sides
    v.x += side * 0.1 * t * t; // tip curls outward
    v.z -= 0.06 * t * t; // tip leans back
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
}

function makeEar(side, furMaterial, innerMaterial) {
  const ear = new THREE.Group();

  const outerGeo = new THREE.ConeGeometry(0.4, 0.74, 40, 12);
  outerGeo.translate(0, 0.37, 0);
  outerGeo.scale(1, 1, 0.36);
  bendEar(outerGeo, side);
  const outer = new THREE.Mesh(outerGeo, furMaterial);

  // Thin inner patch, tilted to lie along the front slope of the ear
  const innerGeo = new THREE.ConeGeometry(0.29, 0.54, 40, 12);
  innerGeo.translate(0, 0.27, 0);
  innerGeo.scale(1, 1, 0.1);
  innerGeo.rotateX(-0.19);
  innerGeo.translate(0, 0.05, 0.125);
  bendEar(innerGeo, side);
  const inner = new THREE.Mesh(innerGeo, innerMaterial);

  ear.add(outer, inner);
  ear.position.copy(headPoint(side * 0.62, 0.68, 0.02, 0.86));
  ear.rotation.set(-0.1, side * 0.35, side * -0.7);
  ear.userData.baseRotationZ = ear.rotation.z;
  return ear;
}

export function createPlagg() {
  const root = new THREE.Group();
  const head = new THREE.Group();
  root.add(head);

  const fur = new THREE.MeshStandardMaterial({
    color: FUR_COLOR,
    roughness: 0.62,
    metalness: 0.02
  });
  const innerEar = new THREE.MeshStandardMaterial({
    color: INNER_EAR_COLOR,
    roughness: 0.75
  });

  // Head
  let headGeo = new THREE.SphereGeometry(1, 72, 56);
  headGeo.deleteAttribute('normal');
  headGeo.deleteAttribute('uv');
  headGeo = mergeVertices(headGeo);
  const hp = headGeo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < hp.count; i++) {
    v.fromBufferAttribute(hp, i).normalize();
    headShape(v, v);
    hp.setXYZ(i, v.x, v.y, v.z);
  }
  headGeo.computeVertexNormals();
  head.add(new THREE.Mesh(headGeo, fur));

  // Ears
  const ears = [makeEar(-1, fur, innerEar), makeEar(1, fur, innerEar)];
  head.add(...ears);

  // Soft magical green glow around the eyes
const glowTexture = canvasTexture(256, 128, (ctx, w, h) => {
  const gradient = ctx.createRadialGradient(
    w / 2, h / 2, 5,
    w / 2, h / 2, w / 2
  );

  gradient.addColorStop(0, 'rgba(80, 255, 40, 0.22)');
  gradient.addColorStop(0.5, 'rgba(80, 255, 40, 0.08)');
  gradient.addColorStop(1, 'rgba(80, 255, 40, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
});

[-1, 1].forEach((side) => {
  const glow = makeFaceDecal(
    glowTexture,
    new THREE.Vector3(side * 0.38, -0.12, 0.9),
    0.82,
    0.48,
    0.006
  );

  glow.renderOrder = 1;
  head.add(glow);
});

  // Eyes
  const eyes = [-1, 1].map((side) => {
    const texture = canvasTexture(512, 256, (ctx, w, h) => drawEye(ctx, w, h, side < 0));
    const eye = makeFaceDecal(texture, new THREE.Vector3(side * 0.38, -0.12, 0.9), 0.70, 0.38);
    head.add(eye);
    return eye;
  });

  // Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), innerEar);
  nose.scale.set(0.045, 0.028, 0.03);
  nose.position.copy(headPoint(0, -0.4, 0.92, 1.0));
  nose.lookAt(nose.position.clone().multiplyScalar(2));
  head.add(nose);

  // Mouth
  const mouthTexture = canvasTexture(256, 128, drawMouth);
  head.add(makeFaceDecal(mouthTexture, new THREE.Vector3(0, -0.53, 0.86), 0.42, 0.21));

  // Tiny tongue at the bottom of the mouth: hidden, only pokes out while
  // he licks his paw (same red as the tongue drawn in the mouth)
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 10),
    new THREE.MeshStandardMaterial({ color: 0xd9344e, roughness: 0.5 })
  );
  tongue.position.copy(headPoint(0, -0.6, 0.83, 1.0));
  tongue.lookAt(tongue.position.clone().multiplyScalar(2)); // its z axis points out of the face
  tongue.visible = false;
  head.add(tongue);

  // Whiskers: one long drooping whisker per cheek
  const whiskers = [-1, 1].map((side) => {
    const w = makeStrand(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.18, 0.03, 0.06),
        new THREE.Vector3(side * 0.34, -0.06, 0.12),
        new THREE.Vector3(side * 0.42, -0.3, 0.14),
        new THREE.Vector3(side * 0.4, -0.58, 0.1)
      ],
      0.011,
      fur
    );
    w.position.copy(headPoint(side * 0.85, -0.38, 0.38, 0.97));
    w.userData.side = side;
    head.add(w);
    return w;
  });

  // Antenna-like whisker on top of the head
  const antenna = makeStrand(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, 0.22, -0.04),
      new THREE.Vector3(0.08, 0.42, 0.0),
      new THREE.Vector3(0.2, 0.5, 0.06),
      new THREE.Vector3(0.28, 0.42, 0.08)
    ],
    0.013,
    fur
  );
  antenna.position.copy(headPoint(0.05, 1, -0.2, 0.97));
  head.add(antenna);

  // Tiny body
  const body = new THREE.Group();
  body.position.y = -0.15; // tuck under the taller head
  root.add(body);

  // Pear-shaped torso: narrow neck, round belly. Each point is
  // [distance from centre, height]; LatheGeometry spins it into a 3D shape.
  const torsoProfile = [
    [0, -0.2], [0.1, -0.19], [0.16, -0.13], [0.17, -0.04],
    [0.145, 0.05], [0.11, 0.12], [0.07, 0.18], [0, 0.2]
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 32), fur);
  torso.position.set(0, -0.66, -0.02);
  torso.scale.set(1, 1, 0.9);
  body.add(torso);

  // Arms and legs hang from invisible joints (shoulder / hip) so they can
  // swing from the top like real limbs. At rest they sit exactly where
  // they always did: each part's position is just measured from its joint.
  const shoulders = [];
  const hips = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.11, -0.6, 0.04);
    shoulder.userData.side = side;
    body.add(shoulder);
    shoulders.push(shoulder);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 6, 12), fur);
    arm.position.set(side * 0.15, -0.64, 0.07).sub(shoulder.position);
    arm.rotation.set(-0.7, 0, side * 0.8);
    shoulder.add(arm);

    // For grooming: where the shoulder normally is, where it slides to
    // (up and forward, just under his chin), and which way the paw end
    // of the arm points at rest
    shoulder.userData.restPos = shoulder.position.clone();
    shoulder.userData.groomPos = new THREE.Vector3(side * 0.13, -0.55, 0.36);
    shoulder.userData.restPaw = new THREE.Vector3(0, -1, 0).applyEuler(arm.rotation);

    const hip = new THREE.Group();
    hip.position.set(side * 0.09, -0.76, 0.07);
    hip.userData.side = side;
    body.add(hip);
    hips.push(hip);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.12, 6, 12), fur);
    leg.position.set(side * 0.08, -0.86, 0.04).sub(hip.position);
    leg.rotation.set(0.35, 0, side * -0.15);
    hip.add(leg);

    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), fur);
    foot.scale.set(1, 0.7, 1.4);
    foot.position.set(side * 0.095, -0.95, 0.1).sub(hip.position);
    hip.add(foot);
  }

  // Long thin tail with a curl at the end (rebuilt every frame to swish)
  const tailBase = [
    new THREE.Vector3(0, -0.76, -0.13),
    new THREE.Vector3(0.05, -0.95, -0.22),
    new THREE.Vector3(0.25, -1.12, -0.2),
    new THREE.Vector3(0.3, -1.35, -0.12),
    new THREE.Vector3(0.12, -1.55, -0.05),
    new THREE.Vector3(-0.1, -1.58, 0),
    new THREE.Vector3(-0.2, -1.45, 0.02),
    new THREE.Vector3(-0.12, -1.36, 0.02)
  ];
  const tail = new THREE.Mesh(new THREE.BufferGeometry(), fur);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), fur);
  body.add(tail, tailTip);
  const tailPoints = tailBase.map((p) => p.clone());

  function updateTail(time) {
    tailBase.forEach((base, i) => {
      const k = i / (tailBase.length - 1);
      tailPoints[i].set(
        base.x + Math.sin(time * 2.2 - i * 0.7) * 0.09 * k,
        base.y + Math.cos(time * 1.6 - i * 0.5) * 0.03 * k,
        base.z
      );
    });
    tail.geometry.dispose();
    tail.geometry = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(tailPoints),
      64,
      0.024,
      8,
      false
    );
    tailTip.position.copy(tailPoints[tailPoints.length - 1]);
  }

  // Head sits on the body; turn him slightly toward screen centre
  head.rotation.y = -0.2;

  let nextBlink = 1.5;
  let nextTwitch = 3;
  let twitchEar = 0;

  // Where the head is pointing now, and where it wants to point.
  // Later, hand tracking will set lookGoal instead of random glances.
  let lastTime = 0;
  const look = { x: -0.2, y: 0 };
  const lookGoal = { x: -0.2, y: 0 };
  let nextGlance = 1;

  // Occasional curious head tilt
  let tiltStart = -10;
  let nextTilt = 6;
  let tiltSide = 1;

  // Happy bounce, started from outside by calling bounce()
  const BOUNCE_TIME = 0.9; // seconds
  let bounceStart = -10;

  function bounce() {
    if (isPlaying(groomStart, GROOM_TIME)) return; // don't interrupt grooming
    bounceStart = lastTime; // start now (lastTime = the latest frame's time)
  }

  // Surprised jump, started from outside by calling surprised()
  const SURPRISE_TIME = 0.9; // seconds
  let surpriseStart = -10;

  function surprised() {
    if (isPlaying(groomStart, GROOM_TIME)) return; // don't interrupt grooming
    surpriseStart = lastTime;
  }

  // Cat-like grooming (for a wave), started from outside by calling groom().
  // It's a little story; the numbers are seconds since it started:
  //   0.0 – 1.2  notices you: looks toward your hand
  //   0.4 – 3.6  curious head tilt
  //   0.9 – 3.5  one paw comes up to his mouth, then back down
  //   1.4 – 3.0  licks the paw (head dips, tongue pokes out)
  //   3.2 – 4.1  a sly little look back at you
  const GROOM_TIME = 4.1; // seconds
  let groomStart = -10;
  let groomSide = 1; // which paw he licks: -1 or 1
  const groomLook = { x: 0, y: 0 }; // head angles that point at your hand
  const groomTurn = new THREE.Quaternion(); // turns the arm to point at his mouth
  const noTurn = new THREE.Quaternion();
  const stepTurn = new THREE.Quaternion();

  // True while a reaction that started at `start` and lasts `length` is still going
  function isPlaying(start, length) {
    const t = (lastTime - start) / length;
    return t >= 0 && t <= 1;
  }

  // handDX / handDY: where your hand is compared to Plagg (scene units).
  // Returns false (and does nothing) if another reaction is still playing.
  function groom(handDX = 0, handDY = 0) {
    if (isPlaying(bounceStart, BOUNCE_TIME) || isPlaying(surpriseStart, SURPRISE_TIME) || isPlaying(groomStart, GROOM_TIME)) {
      return false;
    }
    groomStart = lastTime;
    groomSide = Math.random() < 0.5 ? -1 : 1;
    groomLook.x = THREE.MathUtils.clamp(handDX * 0.5, -0.6, 0.6); // turn left / right
    groomLook.y = THREE.MathUtils.clamp(-handDY * 0.4, -0.15, 0.4); // hand below → look down
    // Work out the turn that makes this arm point up toward his mouth
    const shoulder = shoulders.find((s) => s.userData.side === groomSide);
    const towardMouth = new THREE.Vector3(-0.13 * groomSide, 0.68, 0.72).normalize();
    groomTurn.setFromUnitVectors(shoulder.userData.restPaw, towardMouth);
    return true;
  }

  function update(time) {
    const dt = Math.min(time - lastTime, 0.1); // seconds since last frame
    lastTime = time;

    // Every few seconds, pick a new random spot to glance at
    if (time > nextGlance) {
      lookGoal.x = -0.2 + (Math.random() * 2 - 1) * 0.45; // left / right
      lookGoal.y = (Math.random() * 2 - 1) * 0.15; // up / down
      nextGlance = time + 1.5 + Math.random() * 2.5;
    }

    // Ease the head smoothly toward the goal (fast at first, then gentle)
    const ease = 1 - Math.exp(-dt * 4);
    look.x += (lookGoal.x - look.x) * ease;
    look.y += (lookGoal.y - look.y) * ease;
    head.rotation.y = look.x;

    // Surprised reaction: "jump" is one quick hop at the start; "startle"
    // snaps to 1 almost instantly, holds, then eases back to 0 (normal).
    const surpriseT = (time - surpriseStart) / SURPRISE_TIME;
    const surprising = surpriseT >= 0 && surpriseT <= 1;
    const jumpT = surpriseT / 0.45;
    const jump = surprising && jumpT <= 1 ? Math.sin(jumpT * Math.PI) : 0;
    const startle = surprising
      ? Math.sin(Math.min(surpriseT / 0.12, 1) * Math.PI * 0.5) * (1 - THREE.MathUtils.smoothstep(surpriseT, 0.45, 1))
      : 0;

    head.rotation.x = look.y - startle * 0.3; // head jerks up and back

    // Grooming: each step has a strength from 0 to 1 that fades in
    // smoothly, holds, then fades out (see fadeInOut below)
    const groomT = time - groomStart; // seconds since grooming started
    const groomStep = (a, b, c, d) => (groomT >= 0 && groomT <= GROOM_TIME ? fadeInOut(groomT, a, b, c, d) : 0);
    const notice = groomStep(0, 0.35, 0.8, 1.2); // looks at your hand
    const curious = groomStep(0.4, 0.9, 3.1, 3.6); // head tilt
    const reach = groomStep(0.9, 1.5, 2.9, 3.5); // paw up to mouth
    const licking = groomStep(1.4, 1.6, 2.8, 3.0); // licking time
    const sly = groomStep(3.2, 3.45, 3.75, 4.1); // sly look back at you
    const lick = licking * Math.max(0, Math.sin(groomT * Math.PI * 2 * 3)); // 3 little licks per second

    // Head: look at your hand, then turn toward the paw and dip with
    // every lick, and finally look straight at you
    const lookAtHand = THREE.MathUtils.lerp(look.x, groomLook.x, notice);
    head.rotation.y = THREE.MathUtils.lerp(lookAtHand, 0, sly) + groomSide * 0.25 * reach;
    head.rotation.x += groomLook.y * notice + reach * 0.2 + lick * 0.1;

    // Tongue pokes out a little with each lick
    tongue.visible = lick > 0.02;
    tongue.scale.set(0.04, 0.022, 0.015 + lick * 0.05);

    // Now and then, a curious tilt to one side
    if (time > nextTilt) {
      tiltStart = time;
      tiltSide = Math.random() < 0.5 ? -1 : 1;
      nextTilt = time + 6 + Math.random() * 6;
    }
    const tiltT = (time - tiltStart) / 1.4;
    const tilt = tiltT >= 0 && tiltT <= 1 ? Math.sin(tiltT * Math.PI) * 0.28 * tiltSide : 0;
    // Grooming adds a curious tilt toward the paw, then a cheeky tilt the other way
    head.rotation.z = Math.sin(time * 0.8) * 0.04 + tilt - groomSide * 0.25 * curious + groomSide * 0.12 * sly;

    // Blink
    if (time > nextBlink + 0.16) {
      nextBlink = time + 2 + Math.random() * 3;
    }
    const blinkT = (time - nextBlink) / 0.16;
    const squash = blinkT >= 0 && blinkT <= 1 ? 1 - Math.sin(blinkT * Math.PI) * 0.92 : 1;
    // Eyes widen when startled; half-close contentedly while licking, and squint slyly after
    const eyeOpen = (1 + startle * 0.15) * (1 - licking * 0.4 - sly * 0.25);
    eyes.forEach((eye) => (eye.scale.y = squash * eyeOpen));

    // Happy bounce: two hops (the second one smaller) with a little wiggle
    const bounceT = (time - bounceStart) / BOUNCE_TIME;
    const bouncing = bounceT >= 0 && bounceT <= 1;
    const hop = bouncing ? Math.abs(Math.sin(bounceT * Math.PI * 2)) * (1 - bounceT * 0.5) : 0; // 0 = down, 1 = top
    const cheer = bouncing ? Math.sin(bounceT * Math.PI) : 0; // rises then falls over the bounce
    root.position.y = hop * 0.35 + jump * 0.3; // bounce and surprise jump add together
    // Wiggles when bouncing; leans a little toward the paw when grooming
    root.rotation.z = (bouncing ? Math.sin(bounceT * Math.PI * 4) * 0.08 : 0) - groomSide * 0.05 * reach;
    root.rotation.x = -startle * 0.15; // leans back in shock
    // Ears stand up (way up when startled, a little when he notices you),
    // and relax outward while he's busy licking
    const earPerk = cheer * 0.2 + startle * 0.35 + notice * 0.15 - licking * 0.1;

    // Legs: gentle floaty paddle (left and right take turns); during a
    // bounce they tuck up and spread a little at the top of each hop.
    // When startled they stop paddling and stiffen out a little.
    hips.forEach((hip) => {
      const side = hip.userData.side;
      const paddle = Math.sin(time * 2.4 + (side > 0 ? Math.PI : 0)) * 0.12;
      hip.rotation.x = paddle * (1 - startle) - hop * 0.6;
      hip.rotation.z = side * (hop * 0.2 + startle * 0.15);
    });

    // Arms: a small sway, they lift up in a cheer during the bounce,
    // and fling out when startled
    shoulders.forEach((shoulder) => {
      const side = shoulder.userData.side;
      // (all three angles are set every frame, so nothing from the grooming turn is left over)
      shoulder.rotation.set(0, 0, side * (Math.sin(time * 1.8 + side) * 0.06 + cheer * 0.7 + startle * 0.5));

      // Grooming paw: slide the shoulder up under his chin and turn the
      // arm so the paw points at his mouth. "r" goes 0 → 1 → 0.
      const r = side === groomSide ? reach : 0;
      shoulder.position.lerpVectors(shoulder.userData.restPos, shoulder.userData.groomPos, r);
      shoulder.position.y += lick * 0.025 * r; // paw rubs up a little with each lick
      if (r > 0) {
        stepTurn.slerpQuaternions(noTurn, groomTurn, r); // part of the way, by r
        shoulder.quaternion.premultiply(stepTurn);
      }
    });

    // Belly gently "breathes"
    const breath = Math.sin(time * 2) * 0.02;
    torso.scale.set(1 + breath, 1 - breath * 0.5, 0.9 * (1 + breath));

    // Ear twitch
    if (time > nextTwitch + 0.3) {
      nextTwitch = time + 3 + Math.random() * 4;
      twitchEar = Math.random() < 0.5 ? 0 : 1;
    }
    const twitchT = (time - nextTwitch) / 0.3;
    ears.forEach((ear, i) => {
      const amount =
        i === twitchEar && twitchT >= 0 && twitchT <= 1 ? Math.sin(twitchT * Math.PI * 2) * 0.15 : 0;
      const perk = -Math.sign(ear.userData.baseRotationZ) * earPerk; // turn toward upright
      ear.rotation.z = ear.userData.baseRotationZ + amount + perk;
    });

    // Whiskers and antenna sway
    whiskers.forEach((w) => {
      w.rotation.z = Math.sin(time * 1.7 + w.userData.side) * 0.08;
    });
    antenna.rotation.z = Math.sin(time * 1.3) * 0.12;
    antenna.rotation.x = Math.sin(time * 0.9) * 0.08;

    updateTail(time);
  }

  update(0);

  return { group: root, update, bounce, surprised, groom };
}
