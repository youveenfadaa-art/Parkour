import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const GRAVITY = 26;
const JUMP_VELOCITY = 10.5;
const WALK_SPEED = 6.2;
const SPRINT_SPEED = 10.5;
const ACCEL_GROUND = 55;
const ACCEL_AIR = 18;
const FRICTION = 9;
const PLAYER_RADIUS = 0.42;
const PLAYER_HEIGHT = 1.7;
const EYE_HEIGHT = 1.55;
const VOID_Y = -18;
const COLLISION_EPS = 0.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070d);
scene.fog = new THREE.FogExp2(0x05070d, 0.018);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const hemiLight = new THREE.HemisphereLight(0x8fb8ff, 0x14101c, 0.9);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xdfeaff, 1.4);
sunLight.position.set(30, 45, 20);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -60;
sunLight.shadow.camera.right = 60;
sunLight.shadow.camera.top = 60;
sunLight.shadow.camera.bottom = -60;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 150;
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight(0x6ef1e6, 0.35);
rimLight.position.set(-25, 15, -30);
scene.add(rimLight);

const starGeometry = new THREE.BufferGeometry();
const starCount = 1200;
const starPositions = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
  starPositions[i * 3] = (Math.random() - 0.5) * 400;
  starPositions[i * 3 + 1] = Math.random() * 150 - 10;
  starPositions[i * 3 + 2] = (Math.random() - 0.5) * 400;
}
starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starMaterial = new THREE.PointsMaterial({ color: 0xaad4ff, size: 0.6, sizeAttenuation: true });
const stars = new THREE.Points(starGeometry, starMaterial);
scene.add(stars);

const platformDefs = [
  { pos: [0, 0, 0], size: [8, 1, 8], color: 0x3ddc97 },
  { pos: [0, 0.4, -9], size: [3, 1, 3], color: 0x2ec4b6 },
  { pos: [3.5, 1.0, -15], size: [2.6, 1, 2.6], color: 0x2ec4b6 },
  { pos: [3.5, 1.6, -21], size: [2.6, 1, 2.6], color: 0x4fa8e0, moving: { axis: 'x', amplitude: 3, speed: 1.1 } },
  { pos: [0, 2.2, -27], size: [2.3, 1, 2.3], color: 0x2ec4b6 },
  { pos: [-4, 2.2, -33], size: [2.3, 1, 2.3], color: 0x4fa8e0, moving: { axis: 'z', amplitude: 2.4, speed: 0.9 } },
  { pos: [-4, 2.8, -40], size: [2.6, 1, 2.6], color: 0x2ec4b6 },
  { pos: [0, 3.4, -46], size: [2.1, 1, 2.1], color: 0x2ec4b6 },
  { pos: [0, 4.0, -53], size: [2.1, 1, 2.1], color: 0xa78bfa, moving: { axis: 'y', amplitude: 1.4, speed: 1.2 } },
  { pos: [4, 4.6, -59], size: [2.4, 1, 2.4], color: 0x2ec4b6 },
  { pos: [4, 5.2, -66], size: [2.4, 1, 2.4], color: 0x2ec4b6 },
  { pos: [0, 5.8, -72], size: [2.7, 1, 2.7], color: 0x2ec4b6 },
  { pos: [0, 5.8, -80], size: [7, 1, 7], color: 0xffb454, finish: true }
];

const platforms = [];

function buildPlatformMesh(def) {
  const geometry = new THREE.BoxGeometry(def.size[0], def.size[1], def.size[2]);
  const material = new THREE.MeshStandardMaterial({
    color: def.color,
    flatShading: true,
    roughness: 0.55,
    metalness: 0.15,
    emissive: def.finish ? 0x553300 : 0x000000,
    emissiveIntensity: def.finish ? 0.4 : 0
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(def.pos[0], def.pos[1], def.pos[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const edges = new THREE.EdgesGeometry(geometry);
  const lineMaterial = new THREE.LineBasicMaterial({ color: def.finish ? 0xfff2cc : 0x0b3d36, transparent: true, opacity: 0.5 });
  const wireframe = new THREE.LineSegments(edges, lineMaterial);
  mesh.add(wireframe);

  return mesh;
}

for (const def of platformDefs) {
  const mesh = buildPlatformMesh(def);
  const platform = {
    mesh,
    size: def.size,
    finish: !!def.finish,
    moving: def.moving || null,
    basePosition: mesh.position.clone(),
    prevPosition: mesh.position.clone(),
    delta: new THREE.Vector3(),
    box: { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 }
  };
  platforms.push(platform);
}

function updatePlatformBox(platform) {
  const p = platform.mesh.position;
  const s = platform.size;
  platform.box.minX = p.x - s[0] / 2;
  platform.box.maxX = p.x + s[0] / 2;
  platform.box.minY = p.y - s[1] / 2;
  platform.box.maxY = p.y + s[1] / 2;
  platform.box.minZ = p.z - s[2] / 2;
  platform.box.maxZ = p.z + s[2] / 2;
}

for (const platform of platforms) {
  updatePlatformBox(platform);
}

function updateMovingPlatforms(elapsed) {
  for (const platform of platforms) {
    platform.prevPosition.copy(platform.mesh.position);
    if (platform.moving) {
      const offset = Math.sin(elapsed * platform.moving.speed) * platform.moving.amplitude;
      const newPos = platform.basePosition.clone();
      newPos[platform.moving.axis] += offset;
      platform.mesh.position.copy(newPos);
    }
    platform.delta.copy(platform.mesh.position).sub(platform.prevPosition);
    updatePlatformBox(platform);
  }
}

const crystalDefs = [
  [0, 2.2, -9],
  [3.5, 2.8, -15],
  [3.5, 3.4, -21],
  [0, 4.0, -27],
  [-4, 4.6, -33],
  [-4, 5.0, -40],
  [0, 5.6, -46],
  [4, 7.0, -59],
  [0, 7.6, -72]
];

const crystalGeometry = new THREE.OctahedronGeometry(0.4, 0);
const crystals = [];

for (const pos of crystalDefs) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x6ef1e6,
    emissiveIntensity: 0.6,
    roughness: 0.2,
    metalness: 0.3,
    flatShading: true
  });
  const mesh = new THREE.Mesh(crystalGeometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = true;
  scene.add(mesh);

  const glow = new THREE.PointLight(0x8fe7ff, 1.1, 4);
  glow.position.copy(mesh.position);
  scene.add(glow);

  crystals.push({ mesh, glow, baseY: pos[1], collected: false });
}

const totalCrystals = crystals.length;
let collectedCrystals = 0;

const spawnPoint = new THREE.Vector3(0, 0.5 + COLLISION_EPS, 0);

const player = {
  position: spawnPoint.clone(),
  velocity: new THREE.Vector3(0, 0, 0),
  onGround: false,
  standingPlatform: null
};

camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);

const controls = new PointerLockControls(camera, renderer.domElement);

const keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false };

document.addEventListener('keydown', (event) => {
  switch (event.code) {
    case 'KeyW': case 'ArrowUp': keys.forward = true; break;
    case 'KeyS': case 'ArrowDown': keys.backward = true; break;
    case 'KeyA': case 'ArrowLeft': keys.left = true; break;
    case 'KeyD': case 'ArrowRight': keys.right = true; break;
    case 'Space': keys.jump = true; break;
    case 'ShiftLeft': case 'ShiftRight': keys.sprint = true; break;
  }
});

document.addEventListener('keyup', (event) => {
  switch (event.code) {
    case 'KeyW': case 'ArrowUp': keys.forward = false; break;
    case 'KeyS': case 'ArrowDown': keys.backward = false; break;
    case 'KeyA': case 'ArrowLeft': keys.left = false; break;
    case 'KeyD': case 'ArrowRight': keys.right = false; break;
    case 'Space': keys.jump = false; break;
    case 'ShiftLeft': case 'ShiftRight': keys.sprint = false; break;
  }
});

const blocker = document.getElementById('blocker');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const startButton = document.getElementById('start-button');
const restartButton = document.getElementById('restart-button');
const victoryScreen = document.getElementById('victory-screen');
const timerEl = document.getElementById('timer');
const crystalCounterEl = document.getElementById('crystal-counter');
const speedReadoutEl = document.getElementById('speed-readout');
const respawnFlash = document.getElementById('respawn-flash');

crystalCounterEl.textContent = `0 / ${totalCrystals}`;

let gameState = 'menu';
let startTime = 0;
let elapsedTime = 0;

startButton.addEventListener('click', () => {
  controls.lock();
});

restartButton.addEventListener('click', () => {
  window.location.reload();
});

controls.addEventListener('lock', () => {
  blocker.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  startScreen.classList.add('hidden');
  if (gameState === 'menu') {
    startTime = performance.now();
    gameState = 'playing';
  } else if (gameState === 'paused') {
    gameState = 'playing';
  }
});

controls.addEventListener('unlock', () => {
  if (gameState === 'playing') {
    gameState = 'paused';
    blocker.classList.remove('hidden');
    pauseScreen.classList.remove('hidden');
  }
});

function respawnPlayer() {
  player.position.copy(spawnPoint);
  player.velocity.set(0, 0, 0);
  player.onGround = false;
  player.standingPlatform = null;
  respawnFlash.classList.add('active');
  setTimeout(() => respawnFlash.classList.remove('active'), 180);
}

function getForwardVector() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  dir.y = 0;
  dir.normalize();
  return dir;
}

function getRightVector() {
  const forward = getForwardVector();
  const right = new THREE.Vector3();
  right.crossVectors(forward, camera.up);
  right.normalize();
  return right;
}

function resolveHorizontalCollisions(newPos, oldPos) {
  const feetMin = newPos.y;
  const feetMax = newPos.y + PLAYER_HEIGHT;

  for (const platform of platforms) {
    const box = platform.box;
    if (feetMax <= box.minY + COLLISION_EPS || feetMin >= box.maxY - COLLISION_EPS) continue;

    const overlapZ = newPos.z + PLAYER_RADIUS > box.minZ && newPos.z - PLAYER_RADIUS < box.maxZ;
    if (overlapZ) {
      const overlapXNew = newPos.x + PLAYER_RADIUS > box.minX && newPos.x - PLAYER_RADIUS < box.maxX;
      if (overlapXNew) {
        if (oldPos.x <= box.minX) {
          newPos.x = box.minX - PLAYER_RADIUS;
        } else if (oldPos.x >= box.maxX) {
          newPos.x = box.maxX + PLAYER_RADIUS;
        } else {
          newPos.x = oldPos.x;
        }
        player.velocity.x = 0;
      }
    }

    const overlapX = newPos.x + PLAYER_RADIUS > box.minX && newPos.x - PLAYER_RADIUS < box.maxX;
    if (overlapX) {
      const overlapZNew = newPos.z + PLAYER_RADIUS > box.minZ && newPos.z - PLAYER_RADIUS < box.maxZ;
      if (overlapZNew) {
        if (oldPos.z <= box.minZ) {
          newPos.z = box.minZ - PLAYER_RADIUS;
        } else if (oldPos.z >= box.maxZ) {
          newPos.z = box.maxZ + PLAYER_RADIUS;
        } else {
          newPos.z = oldPos.z;
        }
        player.velocity.z = 0;
      }
    }
  }
}

function resolveVerticalCollision(newPos, oldFeetY) {
  let landedOn = null;
  let ceilingHit = false;

  if (player.velocity.y <= 0) {
    let bestTop = -Infinity;
    for (const platform of platforms) {
      const box = platform.box;
      const overlapX = newPos.x + PLAYER_RADIUS * 0.9 > box.minX && newPos.x - PLAYER_RADIUS * 0.9 < box.maxX;
      const overlapZ = newPos.z + PLAYER_RADIUS * 0.9 > box.minZ && newPos.z - PLAYER_RADIUS * 0.9 < box.maxZ;
      if (!overlapX || !overlapZ) continue;

      const wasAbove = oldFeetY >= box.maxY - COLLISION_EPS;
      const nowBelowOrAt = newPos.y <= box.maxY + COLLISION_EPS;
      if (wasAbove && nowBelowOrAt && box.maxY > bestTop) {
        bestTop = box.maxY;
        landedOn = platform;
      }
    }
    if (landedOn) {
      newPos.y = bestTop;
      player.velocity.y = 0;
    }
  } else {
    const headY = newPos.y + PLAYER_HEIGHT;
    for (const platform of platforms) {
      const box = platform.box;
      const overlapX = newPos.x + PLAYER_RADIUS * 0.9 > box.minX && newPos.x - PLAYER_RADIUS * 0.9 < box.maxX;
      const overlapZ = newPos.z + PLAYER_RADIUS * 0.9 > box.minZ && newPos.z - PLAYER_RADIUS * 0.9 < box.maxZ;
      if (!overlapX || !overlapZ) continue;

      if (headY >= box.minY && newPos.y < box.minY) {
        newPos.y = box.minY - PLAYER_HEIGHT;
        player.velocity.y = 0;
        ceilingHit = true;
        break;
      }
    }
  }

  return landedOn;
}

function updatePlayer(delta) {
  if (player.onGround && player.standingPlatform && player.standingPlatform.moving) {
    player.position.add(player.standingPlatform.delta);
  }

  const forward = getForwardVector();
  const right = getRightVector();
  const inputZ = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
  const inputX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);

  const moveDir = new THREE.Vector3();
  moveDir.addScaledVector(forward, inputZ);
  moveDir.addScaledVector(right, inputX);
  if (moveDir.lengthSq() > 0) moveDir.normalize();

  const targetSpeed = keys.sprint ? SPRINT_SPEED : WALK_SPEED;
  const desiredVX = moveDir.x * targetSpeed;
  const desiredVZ = moveDir.z * targetSpeed;

  const accel = player.onGround ? ACCEL_GROUND : ACCEL_AIR;
  player.velocity.x += (desiredVX - player.velocity.x) * Math.min(1, accel * delta);
  player.velocity.z += (desiredVZ - player.velocity.z) * Math.min(1, accel * delta);

  if (moveDir.lengthSq() === 0 && player.onGround) {
    const damp = Math.max(0, 1 - FRICTION * delta);
    player.velocity.x *= damp;
    player.velocity.z *= damp;
  }

  if (keys.jump && player.onGround) {
    player.velocity.y = JUMP_VELOCITY;
    player.onGround = false;
    player.standingPlatform = null;
  }

  player.velocity.y -= GRAVITY * delta;

  const oldPos = player.position.clone();
  const newPos = player.position.clone();
  newPos.x += player.velocity.x * delta;
  newPos.z += player.velocity.z * delta;

  resolveHorizontalCollisions(newPos, oldPos);

  const oldFeetY = player.position.y;
  newPos.y = player.position.y + player.velocity.y * delta;

  const landedOn = resolveVerticalCollision(newPos, oldFeetY);

  player.position.copy(newPos);
  player.onGround = !!landedOn;
  player.standingPlatform = landedOn;

  if (player.position.y < VOID_Y) {
    respawnPlayer();
    return;
  }

  camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);

  const horizontalSpeed = Math.sqrt(player.velocity.x * player.velocity.x + player.velocity.z * player.velocity.z);
  speedReadoutEl.textContent = horizontalSpeed.toFixed(1);
}

function updateCrystals(elapsed) {
  for (const crystal of crystals) {
    if (crystal.collected) continue;
    crystal.mesh.rotation.y += 0.03;
    crystal.mesh.rotation.x += 0.012;
    crystal.mesh.position.y = crystal.baseY + Math.sin(elapsed * 2 + crystal.baseY) * 0.18;
    crystal.glow.position.copy(crystal.mesh.position);

    const dx = crystal.mesh.position.x - player.position.x;
    const dy = crystal.mesh.position.y - (player.position.y + PLAYER_HEIGHT / 2);
    const dz = crystal.mesh.position.z - player.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < 1.4 * 1.4) {
      crystal.collected = true;
      crystal.mesh.visible = false;
      crystal.glow.visible = false;
      collectedCrystals += 1;
      crystalCounterEl.textContent = `${collectedCrystals} / ${totalCrystals}`;
    }
  }
}

function checkFinish() {
  for (const platform of platforms) {
    if (!platform.finish) continue;
    const box = platform.box;
    const overlapX = player.position.x > box.minX && player.position.x < box.maxX;
    const overlapZ = player.position.z > box.minZ && player.position.z < box.maxZ;
    const closeY = Math.abs(player.position.y - box.maxY) < 1.0;
    if (overlapX && overlapZ && closeY) {
      finishRun();
      return;
    }
  }
}

function finishRun() {
  gameState = 'finished';
  controls.unlock();
  document.getElementById('victory-time').textContent = timerEl.textContent;
  document.getElementById('victory-crystals').textContent = `${collectedCrystals} / ${totalCrystals}`;
  victoryScreen.classList.remove('hidden');
  blocker.classList.add('hidden');
}

function formatTime(ms) {
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const centis = Math.floor((ms % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  updateMovingPlatforms(elapsed);

  if (gameState === 'playing') {
    elapsedTime = performance.now() - startTime;
    timerEl.textContent = formatTime(elapsedTime);
    updatePlayer(delta);
    updateCrystals(elapsed);
    checkFinish();
  } else {
    updateCrystals(elapsed);
  }

  stars.rotation.y += delta * 0.005;

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
