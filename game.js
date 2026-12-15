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
const DASH_COOLDOWN = 1.5;
const DASH_IMPULSE = 8.5;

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

const courseSeed = Math.floor(Math.random() * 9000) + 1000;
const courseRandom = () => {
  let value = courseSeed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
};
const random = courseRandom();
const platformDefs = [{ pos: [0, 0, 0], size: [8, 1, 8], color: 0x3ddc97 }];
let courseX = 0;
let courseY = 0;
const courseLength = 18;

for (let i = 1; i <= courseLength; i++) {
  courseX = THREE.MathUtils.clamp(courseX + (Math.floor(random() * 5) - 2) * 1.15, -5, 5);
  courseY = THREE.MathUtils.clamp(courseY + (random() * 1.2 - 0.35), 0, 5.5);
  const isFinish = i === courseLength;
  const isCheckpoint = !isFinish && i % 5 === 0;
  const isMoving = !isFinish && !isCheckpoint && i % 4 === 0;
  const size = isFinish ? 7 : isCheckpoint ? 3.8 : 2.8;
  const definition = {
    pos: [courseX, courseY, -i * 5],
    size: [size, 1, size],
    color: isFinish ? 0xffb454 : isCheckpoint ? 0xffd166 : isMoving ? 0x4fa8e0 : 0x2ec4b6,
    finish: isFinish,
    checkpoint: isCheckpoint
  };

  if (isMoving) {
    definition.moving = {
      axis: random() > 0.5 ? 'x' : 'z',
      amplitude: 1.1,
      speed: 0.8 + random() * 0.5
    };
  }
  platformDefs.push(definition);
}

const platforms = [];

function buildPlatformMesh(def) {
  const geometry = new THREE.BoxGeometry(def.size[0], def.size[1], def.size[2]);
  const material = new THREE.MeshStandardMaterial({
    color: def.color,
    flatShading: true,
    roughness: 0.55,
    metalness: 0.15,
    emissive: def.finish ? 0x553300 : def.checkpoint ? 0x665000 : 0x000000,
    emissiveIntensity: def.finish || def.checkpoint ? 0.4 : 0
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(def.pos[0], def.pos[1], def.pos[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const edges = new THREE.EdgesGeometry(geometry);
  const lineMaterial = new THREE.LineBasicMaterial({
    color: def.finish ? 0xfff2cc : def.checkpoint ? 0xffe6a3 : 0x0b3d36,
    transparent: true,
    opacity: 0.7
  });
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
    checkpoint: !!def.checkpoint,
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

const crystalDefs = platforms
  .filter((platform, index) => index > 0 && !platform.finish && index % 2 === 0)
  .map((platform) => [
    platform.mesh.position.x,
    platform.box.maxY + 1.35,
    platform.mesh.position.z
  ]);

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
const requiredCrystals = Math.min(5, totalCrystals);
let collectedCrystals = 0;
let score = 0;
let falls = 0;
let dashCooldown = 0;

const hazards = [];
for (const [index, platform] of platforms.entries()) {
  if (index < 3 || index % 4 !== 3 || platform.checkpoint || platform.finish) continue;

  const mesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.38, 1),
    new THREE.MeshStandardMaterial({
      color: 0xff5263,
      emissive: 0xb51232,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.3
    })
  );
  mesh.castShadow = true;
  scene.add(mesh);

  const glow = new THREE.PointLight(0xff304f, 1.5, 5);
  scene.add(glow);

  hazards.push({
    mesh,
    glow,
    platform,
    baseY: platform.box.maxY + 0.8,
    phase: random() * Math.PI * 2,
    amplitude: Math.min(0.7, (platform.size[0] - 0.8) / 2)
  });
}

const checkpointPosition = new THREE.Vector3(0, 0.5 + COLLISION_EPS, 0);
let activeCheckpoint = 0;

const player = {
  position: checkpointPosition.clone(),
  velocity: new THREE.Vector3(0, 0, 0),
  onGround: false,
  standingPlatform: null
};

camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);

const controls = new PointerLockControls(camera, renderer.domElement);

const keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false, dash: false };

document.addEventListener('keydown', (event) => {
  switch (event.code) {
    case 'KeyW': case 'ArrowUp': keys.forward = true; break;
    case 'KeyS': case 'ArrowDown': keys.backward = true; break;
    case 'KeyA': case 'ArrowLeft': keys.left = true; break;
    case 'KeyD': case 'ArrowRight': keys.right = true; break;
    case 'Space': keys.jump = true; break;
    case 'KeyQ': keys.dash = true; break;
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
    case 'KeyQ': keys.dash = false; break;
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
const objectiveEl = document.getElementById('objective');
const checkpointEl = document.getElementById('checkpoint');
const courseLabelEl = document.getElementById('course-label');
const scoreEl = document.getElementById('score');
const fallsEl = document.getElementById('falls');
const dashEl = document.getElementById('dash-status');

crystalCounterEl.textContent = `0 / ${totalCrystals}`;
courseLabelEl.textContent = `DRIFT RUN // ${courseSeed}`;
objectiveEl.textContent = `Collect ${requiredCrystals} shards and reach extraction`;
checkpointEl.textContent = 'START';
scoreEl.textContent = '0';
fallsEl.textContent = '0';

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
  falls += 1;
  score = Math.max(0, score - 100);
  fallsEl.textContent = String(falls);
  scoreEl.textContent = String(score);
  player.position.copy(checkpointPosition);
  player.velocity.set(0, 0, 0);
  player.onGround = false;
  player.standingPlatform = null;
  dashCooldown = 0;
  camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);
  respawnFlash.classList.add('active');
  setTimeout(() => respawnFlash.classList.remove('active'), 180);
}

function updateHazards(elapsed) {
  for (const hazard of hazards) {
    const platform = hazard.platform;
    hazard.mesh.position.set(
      platform.mesh.position.x + Math.sin(elapsed * 1.8 + hazard.phase) * hazard.amplitude,
      hazard.baseY,
      platform.mesh.position.z
    );
    hazard.mesh.rotation.x += 0.025;
    hazard.mesh.rotation.y += 0.035;
    hazard.glow.position.copy(hazard.mesh.position);
  }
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
  dashCooldown = Math.max(0, dashCooldown - delta);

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

  if (keys.dash && dashCooldown === 0) {
    const dashDirection = moveDir.lengthSq() > 0 ? moveDir : forward;
    player.velocity.x += dashDirection.x * DASH_IMPULSE;
    player.velocity.z += dashDirection.z * DASH_IMPULSE;
    dashCooldown = DASH_COOLDOWN;
    keys.dash = false;
  }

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
  if (landedOn?.checkpoint) {
    const checkpointIndex = platforms.indexOf(landedOn);
    if (checkpointIndex > activeCheckpoint) {
      activeCheckpoint = checkpointIndex;
      checkpointPosition.set(
        landedOn.mesh.position.x,
        landedOn.box.maxY + COLLISION_EPS,
        landedOn.mesh.position.z
      );
      score += 250;
      scoreEl.textContent = String(score);
      checkpointEl.textContent = `CHECKPOINT ${Math.ceil(checkpointIndex / 5)}`;
      respawnFlash.classList.add('checkpoint');
      setTimeout(() => respawnFlash.classList.remove('checkpoint'), 350);
    }
  }

  if (player.position.y < VOID_Y) {
    respawnPlayer();
    return;
  }

  const playerCenterY = player.position.y + PLAYER_HEIGHT / 2;
  for (const hazard of hazards) {
    if (player.position.distanceToSquared(hazard.mesh.position) < 0.9 * 0.9
      && Math.abs(playerCenterY - hazard.mesh.position.y) < 1.1) {
      respawnPlayer();
      return;
    }
  }

  camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);

  const horizontalSpeed = Math.sqrt(player.velocity.x * player.velocity.x + player.velocity.z * player.velocity.z);
  speedReadoutEl.textContent = horizontalSpeed.toFixed(1);
  dashEl.textContent = dashCooldown === 0 ? 'READY' : `${dashCooldown.toFixed(1)}s`;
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
      score += 100;
      dashCooldown = 0;
      scoreEl.textContent = String(score);
      crystalCounterEl.textContent = `${collectedCrystals} / ${totalCrystals}`;
      objectiveEl.textContent = collectedCrystals >= requiredCrystals
        ? 'Shards secured — reach extraction!'
        : `Collect ${requiredCrystals - collectedCrystals} more shard${requiredCrystals - collectedCrystals === 1 ? '' : 's'}`;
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
    if (overlapX && overlapZ && closeY && collectedCrystals >= requiredCrystals) {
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
  const timeBonus = Math.max(0, 3000 - Math.floor(elapsedTime / 1000) * 10);
  document.getElementById('victory-score').textContent = String(Math.max(0, score + timeBonus));
  document.getElementById('victory-falls').textContent = String(falls);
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
  updateHazards(elapsed);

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
