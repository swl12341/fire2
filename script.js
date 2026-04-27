const bgCanvas = document.getElementById("bgCanvas");
const fxCanvas = document.getElementById("fxCanvas");
const bgCtx = bgCanvas.getContext("2d");
const fxCtx = fxCanvas.getContext("2d");

const video = document.getElementById("video");
const introOverlay = document.getElementById("introOverlay");
const enterBtn = document.getElementById("enterBtn");
const startBtn = document.getElementById("startBtn");
const muteBtn = document.getElementById("muteBtn");
const pauseBtn = document.getElementById("pauseBtn");

const cameraStatus = document.getElementById("cameraStatus");
const detectStatus = document.getElementById("detectStatus");
const gestureLabel = document.getElementById("gestureLabel");
const scoreValue = document.getElementById("scoreValue");
const comboValue = document.getElementById("comboValue");
const energyFill = document.getElementById("energyFill");
const modeLabel = document.getElementById("modeLabel");
const flashOverlay = document.getElementById("flashOverlay");
const gestureToast = document.getElementById("gestureToast");

let W = window.innerWidth;
let H = window.innerHeight;

let started = false;
let paused = false;
let muted = false;
let score = 0;
let combo = 0;
let energy = 0;

let stars = [];
let particles = [];
let rockets = [];
let shockwaves = [];
let targets = [];
let gestureHistory = [];
let latestHands = [];

let lastGestureAction = 0;
let lastPointAction = 0;
let lastSpecialAction = 0;
let lastShowAction = 0;
let lastTargetSpawn = 0;
let lastTime = performance.now();

let fistCharging = false;
let fistChargeStart = 0;
let fistChargePalm = { x: W / 2, y: H / 2 };
let smoothPoint = { x: W / 2, y: H / 2 };
let toastTimer = null;

let audioCtx = null;
let masterGain = null;

const CONFIG = {
  gestureDebounceFrames: 6,
  generalCooldown: 650,
  pointCooldown: 240,
  specialCooldown: 1000,
  showCooldown: 3200,
  maxChargeMs: 3600,
  maxParticles: 6200,
  targetSpawnInterval: 1400,
  targetRadius: [18, 34],
  gravity: 0.018,
};

function setupCanvas() {
  W = window.innerWidth;
  H = window.innerHeight;

  bgCanvas.width = W * window.devicePixelRatio;
  bgCanvas.height = H * window.devicePixelRatio;
  fxCanvas.width = W * window.devicePixelRatio;
  fxCanvas.height = H * window.devicePixelRatio;

  bgCanvas.style.width = `${W}px`;
  bgCanvas.style.height = `${H}px`;
  fxCanvas.style.width = `${W}px`;
  fxCanvas.style.height = `${H}px`;

  bgCtx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
  fxCtx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
}

window.addEventListener("resize", setupCanvas);
setupCanvas();

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function showToast(text) {
  gestureToast.textContent = text;
  gestureToast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    gestureToast.classList.remove("show");
  }, 900);
}

function flash(intensity = 1) {
  flashOverlay.style.opacity = `${0.12 * intensity}`;
  setTimeout(() => {
    flashOverlay.style.opacity = "0";
  }, 140);
}

function setScore(add, comboBoost = true) {
  score += add;
  if (comboBoost) combo += 1;
  energy = clamp(energy + add * 0.035, 0, 100);
  scoreValue.textContent = Math.floor(score);
  comboValue.textContent = combo;
  energyFill.style.width = `${energy}%`;
}

function resetCombo() {
  combo = 0;
  comboValue.textContent = combo;
}

function initStars() {
  stars = [];
  for (let i = 0; i < 160; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.8 + 0.3,
      a: Math.random() * 0.8 + 0.2,
      tw: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.015 + 0.005,
    });
  }
}

class Target {
  constructor() {
    this.r = rand(CONFIG.targetRadius[0], CONFIG.targetRadius[1]);
    this.x = rand(this.r + 100, W - this.r - 100);
    this.y = rand(100, H * 0.55);
    this.life = 6000;
    this.maxLife = this.life;
    this.pulse = Math.random() * Math.PI * 2;
    this.color = ["#62f3ff", "#ff5fd2", "#ffd76a", "#bc6bff"][Math.floor(Math.random() * 4)];
  }

  update(dt) {
    this.life -= dt;
    this.pulse += dt * 0.005;
  }

  draw(ctx) {
    const alpha = clamp(this.life / this.maxLife, 0, 1);
    const pr = this.r + Math.sin(this.pulse) * 3;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 25;
    ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, pr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(this.x, this.y, pr * 0.48, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(this.x - pr - 10, this.y);
    ctx.lineTo(this.x - pr + 8, this.y);
    ctx.moveTo(this.x + pr - 8, this.y);
    ctx.lineTo(this.x + pr + 10, this.y);
    ctx.moveTo(this.x, this.y - pr - 10);
    ctx.lineTo(this.x, this.y - pr + 8);
    ctx.moveTo(this.x, this.y + pr - 8);
    ctx.lineTo(this.x, this.y + pr + 10);
    ctx.strokeStyle = this.color;
    ctx.stroke();
    ctx.restore();
  }
}

class Shockwave {
  constructor(x, y, color, maxR = 140) {
    this.x = x;
    this.y = y;
    this.r = 10;
    this.maxR = maxR;
    this.life = 520;
    this.maxLife = this.life;
    this.color = color;
  }

  update(dt) {
    this.life -= dt;
    this.r += dt * 0.26;
  }

  draw(ctx) {
    const alpha = clamp(this.life / this.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * 0.65;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 4;
    ctx.shadowBlur = 30;
    ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

class Particle {
  constructor(x, y, options = {}) {
    this.x = x;
    this.y = y;
    this.vx = options.vx ?? rand(-2, 2);
    this.vy = options.vy ?? rand(-2, 2);
    this.life = options.life ?? rand(600, 1200);
    this.maxLife = this.life;
    this.size = options.size ?? rand(1.5, 4);
    this.color = options.color ?? "#fff";
    this.glow = options.glow ?? 16;
    this.fade = options.fade ?? true;
    this.trail = [];
    this.trailMax = options.trailMax ?? 5;
    this.gravity = options.gravity ?? CONFIG.gravity;
    this.friction = options.friction ?? 0.992;
    this.sparkle = options.sparkle ?? false;
  }

  update(dt) {
    this.life -= dt;
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > this.trailMax) this.trail.shift();
    this.vx *= this.friction;
    this.vy *= this.friction;
    this.vy += this.gravity * dt * 0.06;
    this.x += this.vx * dt * 0.06;
    this.y += this.vy * dt * 0.06;
  }

  draw(ctx) {
    const alpha = clamp(this.life / this.maxLife, 0, 1);
    ctx.save();

    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      const ta = (i / this.trail.length) * alpha * 0.35;
      ctx.globalAlpha = ta;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(t.x, t.y, this.size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = this.fade ? alpha : 1;
    ctx.fillStyle = this.color;
    ctx.shadowBlur = this.glow;
    ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();

    if (this.sparkle && Math.random() > 0.8) {
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(this.x - 4, this.y);
      ctx.lineTo(this.x + 4, this.y);
      ctx.moveTo(this.x, this.y - 4);
      ctx.lineTo(this.x, this.y + 4);
      ctx.stroke();
    }

    ctx.restore();
  }
}

class Rocket {
  constructor(x, y, tx, ty, type = "normal", power = 1) {
    this.x = x;
    this.y = y;
    this.tx = tx;
    this.ty = ty;
    this.type = type;
    this.power = power;
    this.color = this.pickColor();
    const angle = Math.atan2(ty - y, tx - x);
    const speed = rand(6.2, 8.4) * (type === "heavy" ? 0.95 : 1);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.arrived = false;
    this.trailHue = this.color;
  }

  pickColor() {
    const colors = ["#62f3ff", "#ff5fd2", "#ffd76a", "#bc6bff", "#ffffff", "#4f7cff"];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  update(dt) {
    if (this.arrived) return;
    this.vy += 0.0025 * dt;
    this.x += this.vx * dt * 0.06;
    this.y += this.vy * dt * 0.06;
    createTrail(this.x, this.y, this.trailHue);

    if (distance(this, { x: this.tx, y: this.ty }) < 22) {
      this.arrived = true;
      explodeFirework(this.tx, this.ty, this.type, this.color, this.power);
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.shadowBlur = 24;
    ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 2.6 + this.power * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function createTrail(x, y, color) {
  if (particles.length > CONFIG.maxParticles) return;
  particles.push(new Particle(x, y, {
    vx: rand(-0.25, 0.25),
    vy: rand(0.15, 1.35),
    life: rand(220, 420),
    size: rand(1, 2.6),
    color,
    glow: 24,
    trailMax: 5,
    gravity: 0.006,
    friction: 0.988,
    sparkle: true
  }));
}

const NEON_COLORS = ["#62f3ff", "#4f7cff", "#bc6bff", "#ff5fd2", "#ffd76a", "#ffffff"];
const ADVANCED_TYPES = [
  "heart", "starRing", "spiralGalaxy", "fiveStar", "flower",
  "doubleRing", "cometShower", "dnaHelix", "phoenix",
  "cyberGrid", "neonText", "waterfall"
];

function neonColor(i = 0, base = null) {
  if (base && Math.random() > 0.35) return base;
  return NEON_COLORS[Math.abs(i) % NEON_COLORS.length];
}

function plasmaCore(x, y, color, power = 1) {
  shockwaves.push(new Shockwave(x, y, color, 150 + power * 70));
  shockwaves.push(new Shockwave(x, y, "#ffffff", 90 + power * 40));
  burst(x, y, Math.floor(18 + power * 8), 1.5 + power * 0.35, "#ffffff", {
    sizeMin: 1,
    sizeMax: 2.2 + power * 0.2,
    glow: 34 + power * 4,
    trailMax: 4,
    lifeMin: 240,
    lifeMax: 520,
    gravity: 0.003,
    friction: 0.988,
    sparkle: true
  });
  flash(1.1 + power * 0.22);
}

function addParticleFromVector(x, y, vx, vy, color, options = {}) {
  if (particles.length > CONFIG.maxParticles) return;
  particles.push(new Particle(x, y, {
    vx,
    vy,
    life: rand(options.lifeMin ?? 980, options.lifeMax ?? 1850),
    size: rand(options.sizeMin ?? 1.5, options.sizeMax ?? 3.8),
    color: Math.random() > 0.45 ? color : neonColor(Math.floor(rand(0, NEON_COLORS.length))),
    glow: options.glow ?? 30,
    trailMax: options.trailMax ?? 14,
    gravity: options.gravity ?? 0.012,
    friction: options.friction ?? 0.991,
    sparkle: options.sparkle ?? true
  }));
}

function emitShape(x, y, points, options = {}) {
  const scale = options.scale ?? 1;
  const speed = options.speed ?? 0.045;
  const color = options.color ?? "#62f3ff";
  const jitter = options.jitter ?? 0.05;
  const layers = options.layers ?? 1;
  for (let layer = 0; layer < layers; layer++) {
    const layerScale = scale * (1 + layer * 0.24);
    const layerSpeed = speed * (1 + layer * 0.10);
    points.forEach((pt, i) => {
      const angle = Math.atan2(pt.y, pt.x) + rand(-jitter, jitter);
      const d = Math.hypot(pt.x, pt.y) * layerScale;
      const sp = d * layerSpeed * rand(0.88, 1.12);
      addParticleFromVector(x, y, Math.cos(angle) * sp, Math.sin(angle) * sp, neonColor(i + layer, color), {
        lifeMin: options.lifeMin ?? 1050,
        lifeMax: options.lifeMax ?? 2000,
        sizeMin: options.sizeMin ?? 1.5,
        sizeMax: options.sizeMax ?? 3.8,
        glow: (options.glow ?? 30) + layer * 5,
        trailMax: (options.trailMax ?? 14) + layer * 2,
        gravity: options.gravity ?? 0.011,
        friction: options.friction ?? 0.991,
        sparkle: true
      });
    });
  }
}

function burst(x, y, count, speed, color, options = {}) {
  for (let i = 0; i < count; i++) {
    if (particles.length > CONFIG.maxParticles) break;
    const angle = Math.PI * 2 * (i / count) + rand(-0.04, 0.04);
    const sp = speed * rand(0.6, 1.18);
    addParticleFromVector(x, y, Math.cos(angle) * sp, Math.sin(angle) * sp, neonColor(i, color), options);
  }
}

function ringBurst(x, y, color = "#62f3ff", power = 1) {
  const pts = [];
  const total = Math.floor(96 + power * 26);
  for (let i = 0; i < total; i++) {
    const a = Math.PI * 2 * i / total;
    pts.push({ x: Math.cos(a) * 100, y: Math.sin(a) * 100 });
  }
  emitShape(x, y, pts, { scale: 1 + power * 0.2, speed: 0.052, color, glow: 34, trailMax: 16 });
}

function doubleRingBurst(x, y, color = "#62f3ff", power = 1) {
  ringBurst(x, y, color, power);
  setTimeout(() => ringBurst(x, y, "#ffffff", power * 0.72), 120);
  setTimeout(() => burst(x, y, Math.floor(38 + power * 14), 2.6 + power * 0.35, "#ffd76a", { glow: 24, trailMax: 10, lifeMin: 700, lifeMax: 1200 }), 220);
}

function heartBurst(x, y, color = "#ff5fd2", power = 1) {
  const pts = [];
  const total = Math.floor(150 + power * 34);
  for (let i = 0; i < total; i++) {
    const t = Math.PI * 2 * i / total;
    pts.push({
      x: 16 * Math.pow(Math.sin(t), 3),
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
    });
  }
  emitShape(x, y, pts, { scale: 3.8 + power * 0.8, speed: 0.052, color, glow: 36, trailMax: 17, gravity: 0.010, layers: power > 3.2 ? 2 : 1 });
}

function fiveStarBurst(x, y, color = "#ffd76a", power = 1) {
  const pts = [];
  const outer = 95;
  const inner = 38;
  for (let i = 0; i < 10; i++) {
    const a1 = -Math.PI / 2 + Math.PI * 2 * i / 10;
    const a2 = -Math.PI / 2 + Math.PI * 2 * ((i + 1) / 10);
    const r1 = i % 2 === 0 ? outer : inner;
    const r2 = (i + 1) % 2 === 0 ? outer : inner;
    for (let j = 0; j < 18; j++) {
      const t = j / 18;
      pts.push({ x: lerp(Math.cos(a1) * r1, Math.cos(a2) * r2, t), y: lerp(Math.sin(a1) * r1, Math.sin(a2) * r2, t) });
    }
  }
  emitShape(x, y, pts, { scale: 1 + power * 0.18, speed: 0.058, color, glow: 38, trailMax: 18, layers: power > 3.5 ? 2 : 1 });
}

function starRingBurst(x, y, color = "#62f3ff", power = 1) {
  ringBurst(x, y, color, power * 0.9);
  setTimeout(() => fiveStarBurst(x, y, "#ffd76a", power * 0.8), 90);
}

function flowerBurst(x, y, color = "#bc6bff", power = 1) {
  const pts = [];
  const total = Math.floor(170 + power * 36);
  for (let i = 0; i < total; i++) {
    const a = Math.PI * 2 * i / total;
    const r = 48 + 55 * Math.abs(Math.sin(5 * a));
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  emitShape(x, y, pts, { scale: 1 + power * 0.18, speed: 0.052, color, glow: 35, trailMax: 16, layers: power > 3 ? 2 : 1 });
}

function spiralBurst(x, y, turns = 4, color = "#bc6bff", power = 1) {
  const total = Math.floor(165 + power * 44);
  for (let arm = 0; arm < 3; arm++) {
    for (let i = 0; i < total / 3; i++) {
      if (particles.length > CONFIG.maxParticles) break;
      const t = i / (total / 3);
      const angle = turns * Math.PI * 2 * t + arm * Math.PI * 2 / 3;
      const speed = 1.1 + t * (6.6 + power * 0.7);
      addParticleFromVector(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, neonColor(i + arm, color), {
        lifeMin: 1000,
        lifeMax: 2100,
        sizeMin: 1.4,
        sizeMax: 3.3,
        glow: 34,
        trailMax: 18,
        gravity: 0.008,
        friction: 0.993
      });
    }
  }
}

function cometShowerBurst(x, y, color = "#ffffff", power = 1) {
  const count = Math.floor(65 + power * 18);
  for (let i = 0; i < count; i++) {
    addParticleFromVector(x + rand(-110, 110), y + rand(-70, 40), rand(-1.8, 1.8), rand(4.0, 8.2 + power * 0.6), neonColor(i, color), {
      lifeMin: 900,
      lifeMax: 1800,
      sizeMin: 1.7,
      sizeMax: 4.2,
      glow: 38,
      trailMax: 24,
      gravity: 0.018,
      friction: 0.988
    });
  }
}

function dnaHelixBurst(x, y, color = "#62f3ff", power = 1) {
  const pts = [];
  const total = Math.floor(150 + power * 30);
  for (let i = 0; i < total; i++) {
    const t = i / total;
    const yy = lerp(-110, 110, t);
    const xx = Math.sin(t * Math.PI * 8) * 55;
    pts.push({ x: xx, y: yy });
    pts.push({ x: -xx, y: yy });
    if (i % 10 === 0) {
      for (let k = -2; k <= 2; k++) pts.push({ x: xx * (k / 2), y: yy });
    }
  }
  emitShape(x, y, pts, { scale: 1 + power * 0.18, speed: 0.048, color, glow: 36, trailMax: 18, gravity: 0.007 });
}

function phoenixBurst(x, y, color = "#ffd76a", power = 1) {
  const pts = [];
  const total = Math.floor(190 + power * 40);
  for (const side of [-1, 1]) {
    for (let i = 0; i < total / 2; i++) {
      const t = i / (total / 2);
      const wing = Math.sin(t * Math.PI) * (125 + power * 14);
      pts.push({ x: side * wing * t, y: -20 - Math.sin(t * Math.PI * 0.8) * 90 + t * 95 });
    }
  }
  for (let i = 0; i < 55; i++) pts.push({ x: rand(-14, 14), y: lerp(-105, 90, i / 55) });
  emitShape(x, y, pts, { scale: 1, speed: 0.046, color, glow: 42, trailMax: 22, gravity: 0.010, layers: power > 3.5 ? 2 : 1 });
}

function cyberGridBurst(x, y, color = "#62f3ff", power = 1) {
  const pts = [];
  const span = 120 + power * 12;
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      if (i === 0 || j === 0 || Math.abs(i) === Math.abs(j) || Math.random() > 0.72) {
        pts.push({ x: i * span / 4, y: j * span / 4 });
      }
    }
  }
  emitShape(x, y, pts, { scale: 1, speed: 0.060, color, glow: 40, trailMax: 20, gravity: 0.006, sizeMin: 2, sizeMax: 4.5 });
  setTimeout(() => doubleRingBurst(x, y, "#ffffff", power * 0.65), 160);
}

const TEXT_PIXELS = {
  AI: [
    [-3,2],[-2,1],[-1,0],[0,-1],[1,0],[2,1],[3,2],[-2,1],[2,1],[-1,0],[1,0],
    [5,-1],[5,0],[5,1],[5,2],[5,3],[7,-1],[7,0],[7,1],[7,2],[7,3],[5,-1],[6,-1],[7,-1]
  ],
  WOW: [
    [-6,-1],[-5,1],[-4,-1],[-3,1],[-2,-1],[0,0],[1,-1],[2,0],[1,1],[0,0],[4,-1],[5,1],[6,-1],[7,1],[8,-1]
  ]
};

function neonTextBurst(x, y, color = "#ffffff", power = 1) {
  const word = Math.random() > 0.5 ? "AI" : "WOW";
  const pts = [];
  const pixels = TEXT_PIXELS[word];
  pixels.forEach(([px, py]) => {
    for (let k = 0; k < 8; k++) pts.push({ x: px * 18 + rand(-5, 5), y: py * 28 + rand(-5, 5) });
  });
  emitShape(x, y, pts, { scale: 1 + power * 0.16, speed: 0.060, color, glow: 44, trailMax: 20, gravity: 0.006, sizeMin: 2, sizeMax: 4.7 });
}

function waterfallBurst(x, y, color = "#62f3ff", power = 1) {
  const count = Math.floor(160 + power * 48);
  for (let i = 0; i < count; i++) {
    addParticleFromVector(x + rand(-150 * power, 150 * power), y + rand(-25, 25), rand(-1.8, 1.8), rand(2.8, 7.8 + power * 0.6), neonColor(i, color), {
      lifeMin: 1000,
      lifeMax: 2300,
      sizeMin: 1.5,
      sizeMax: 3.8,
      glow: 30,
      trailMax: 24,
      gravity: 0.026,
      friction: 0.988
    });
  }
}

function chainBurst(x, y, color = "#ffd76a", power = 1) {
  setTimeout(() => burst(x + rand(-50, 50), y + rand(-40, 40), Math.floor(28 + power * 6), 3.0 + power * 0.28, "#ff5fd2", { sparkle: true, glow: 26, trailMax: 12 }), 150);
  setTimeout(() => burst(x + rand(-70, 70), y + rand(-45, 45), Math.floor(32 + power * 8), 3.4 + power * 0.35, "#62f3ff", { sparkle: true, glow: 28, trailMax: 12 }), 300);
  setTimeout(() => ringBurst(x, y, color, power * 0.65), 440);
}

function complexFirework(x, y, type, color, power = 1) {
  if (type === "normal") type = ADVANCED_TYPES[Math.floor(Math.random() * ADVANCED_TYPES.length)];
  if (type === "ring") type = "starRing";
  if (type === "spiral") type = "spiralGalaxy";
  if (type === "heavy") {
    const choices = power > 4 ? ["phoenix", "cyberGrid", "dnaHelix", "spiralGalaxy", "neonText"] : ADVANCED_TYPES;
    type = choices[Math.floor(Math.random() * choices.length)];
  }

  if (type === "heart") heartBurst(x, y, color, power);
  else if (type === "starRing") starRingBurst(x, y, color, power);
  else if (type === "spiralGalaxy") spiralBurst(x, y, 4 + Math.floor(power), color, power);
  else if (type === "fiveStar") fiveStarBurst(x, y, color, power);
  else if (type === "flower") flowerBurst(x, y, color, power);
  else if (type === "doubleRing") doubleRingBurst(x, y, color, power);
  else if (type === "cometShower") cometShowerBurst(x, y, color, power);
  else if (type === "dnaHelix") dnaHelixBurst(x, y, color, power);
  else if (type === "phoenix") phoenixBurst(x, y, color, power);
  else if (type === "cyberGrid") cyberGridBurst(x, y, color, power);
  else if (type === "neonText") neonTextBurst(x, y, color, power);
  else if (type === "waterfall") waterfallBurst(x, y, color, power);
}

function explodeFirework(x, y, type = "normal", color = "#fff", power = 1) {
  power = clamp(power, 0.8, 5.8);
  plasmaCore(x, y, color, power);
  playExplosion(170 + power * 58, 0.16 + power * 0.018);

  complexFirework(x, y, type, color, power);

  if (power > 2.3) {
    setTimeout(() => complexFirework(x + rand(-35, 35), y + rand(-32, 32), ADVANCED_TYPES[Math.floor(Math.random() * ADVANCED_TYPES.length)], neonColor(Math.floor(rand(0, 6))), power * 0.62), 220);
  }
  if (power > 3.7) {
    setTimeout(() => complexFirework(x + rand(-60, 60), y + rand(-45, 45), ADVANCED_TYPES[Math.floor(Math.random() * ADVANCED_TYPES.length)], "#ffffff", power * 0.52), 420);
  }
  chainBurst(x, y, "#ffd76a", power);

  checkTargetHits(x, y);
}

function ultimateShow() {
  const now = performance.now();
  if (now - lastShowAction < CONFIG.showCooldown) return;
  lastShowAction = now;

  showToast("FULL SCREEN ULTIMATE");
  gestureLabel.textContent = "双手张开";
  modeLabel.textContent = "全屏终极烟花秀";

  playSuccessTone(740, 0.16);
  playSuccessTone(980, 0.18, 0.08);
  flash(3.2);

  const grid = [
    [0.12, 0.16], [0.32, 0.13], [0.50, 0.18], [0.68, 0.13], [0.88, 0.16],
    [0.20, 0.34], [0.40, 0.31], [0.60, 0.31], [0.80, 0.34],
    [0.12, 0.54], [0.32, 0.52], [0.50, 0.48], [0.68, 0.52], [0.88, 0.54],
    [0.22, 0.73], [0.42, 0.70], [0.60, 0.70], [0.78, 0.73]
  ];

  grid.forEach(([gx, gy], i) => {
    setTimeout(() => {
      explodeFirework(
        W * gx + rand(-24, 24),
        H * gy + rand(-18, 18),
        ADVANCED_TYPES[i % ADVANCED_TYPES.length],
        NEON_COLORS[i % NEON_COLORS.length],
        2.0 + (i % 5) * 0.42
      );
    }, (i % 6) * 65);
  });

  for (let i = 0; i < 28; i++) {
    setTimeout(() => {
      const type = ADVANCED_TYPES[Math.floor(Math.random() * ADVANCED_TYPES.length)];
      rockets.push(new Rocket(rand(W * 0.02, W * 0.98), H + 30, rand(W * 0.06, W * 0.94), rand(H * 0.08, H * 0.78), type, 2.2 + Math.random() * 1.8));
    }, 280 + i * 70);
  }

  setTimeout(() => {
    for (let i = 0; i < 9; i++) {
      waterfallBurst(W * (0.1 + i * 0.1), H * 0.04, NEON_COLORS[i % NEON_COLORS.length], 2.8);
    }
  }, 780);

  setScore(260, true);
  energy = 100;
  energyFill.style.width = energy + "%";
}

function launchSpread(centerX, centerY) {
  const types = ["starRing", "flower", "doubleRing", "spiralGalaxy", "cometShower"];
  for (let i = 0; i < 5; i++) {
    const tx = centerX + rand(-230, 230);
    const ty = centerY + rand(-135, 95);
    rockets.push(new Rocket(W / 2 + rand(-100, 100), H + 10, tx, ty, types[i % types.length], 1.35));
  }
  setScore(16);
  playLaunch(220, 0.06);
}

function launchHeavy(centerX, centerY, power = 1) {
  const launchX = fistChargePalm.x || W / 2;
  const type = power > 4.2 ? "phoenix" : power > 3.2 ? "cyberGrid" : "heavy";
  rockets.push(new Rocket(launchX, H + 10, centerX, centerY, type, power));
  if (power > 2.6) {
    rockets.push(new Rocket(launchX + rand(-80, 80), H + 10, centerX + rand(-110, 110), centerY + rand(-80, 80), "dnaHelix", power * 0.72));
  }
  if (power > 3.8) {
    rockets.push(new Rocket(launchX + rand(-100, 100), H + 10, centerX + rand(-140, 140), centerY + rand(-100, 100), "neonText", power * 0.6));
  }
  setScore(28 + Math.floor(power * 14));
  playLaunch(120, 0.12 + power * 0.012);
}

function getFistChargePower(now = performance.now()) {
  const chargeTime = clamp(now - fistChargeStart, 0, CONFIG.maxChargeMs);
  return 1 + (chargeTime / CONFIG.maxChargeMs) * 4.8;
}

function launchPoint(x, y) {
  const types = ["fiveStar", "spiralGalaxy", "starRing"];
  rockets.push(new Rocket(W / 2 + rand(-60, 60), H + 10, x, y, types[Math.floor(Math.random() * types.length)], 1.15));
  if (Math.random() > 0.50) {
    rockets.push(new Rocket(W / 2 + rand(-80, 80), H + 10, x + rand(-45, 45), y + rand(-35, 35), "dnaHelix", 0.95));
  }
  setScore(10);
  playLaunch(260, 0.05);
}

function launchSpecial(x, y) {
  const type = ADVANCED_TYPES[Math.floor(Math.random() * ADVANCED_TYPES.length)];
  rockets.push(new Rocket(W / 2 + rand(-50, 50), H + 10, x, y, type, 1.75));
  setScore(24);
  playSuccessTone(620, 0.12);
}

function checkTargetHits(x, y) {
  let hit = false;
  targets = targets.filter((target) => {
    const d = Math.hypot(target.x - x, target.y - y);
    if (d < target.r + 56) {
      hit = true;
      cyberGridBurst(target.x, target.y, target.color, 1.2);
      shockwaves.push(new Shockwave(target.x, target.y, target.color, 130));
      setScore(45);
      playSuccessTone(880, 0.08);
      return false;
    }
    return true;
  });

  if (!hit && combo > 0 && Math.random() > 0.90) {
    resetCombo();
  }
}

function drawHandAura() {
  if (!latestHands.length) return;
  bgCtx.save();
  latestHands.forEach((hand, idx) => {
    const palm = mapPoint(hand[9] || hand[0]);
    bgCtx.globalAlpha = 0.25;
    const color = idx === 0 ? "#62f3ff" : "#ff5fd2";
    const g = bgCtx.createRadialGradient(palm.x, palm.y, 0, palm.x, palm.y, 90);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    bgCtx.fillStyle = g;
    bgCtx.beginPath();
    bgCtx.arc(palm.x, palm.y, 90, 0, Math.PI * 2);
    bgCtx.fill();
  });
  bgCtx.restore();
}

function drawBackground(dt) {
  bgCtx.clearRect(0, 0, W, H);

  const grad = bgCtx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "rgba(4,8,24,0.55)");
  grad.addColorStop(1, "rgba(3,6,18,0.12)");
  bgCtx.fillStyle = grad;
  bgCtx.fillRect(0, 0, W, H);

  stars.forEach((s) => {
    s.tw += s.speed * dt;
    const alpha = s.a + Math.sin(s.tw) * 0.18;
    bgCtx.save();
    bgCtx.globalAlpha = clamp(alpha, 0.05, 1);
    bgCtx.fillStyle = "#dffcff";
    bgCtx.shadowBlur = 12;
    bgCtx.shadowColor = "#8bf7ff";
    bgCtx.beginPath();
    bgCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    bgCtx.fill();
    bgCtx.restore();
  });

  bgCtx.save();
  const floorGrad = bgCtx.createLinearGradient(0, H * 0.75, 0, H);
  floorGrad.addColorStop(0, "rgba(98,243,255,0)");
  floorGrad.addColorStop(1, "rgba(98,243,255,0.06)");
  bgCtx.fillStyle = floorGrad;
  bgCtx.fillRect(0, H * 0.72, W, H * 0.3);
  bgCtx.restore();

  targets.forEach((t) => t.draw(bgCtx));
  drawHandAura();
}

function drawHandSkeleton(ctx) {
  if (!latestHands.length) return;

  const connections = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [0,9],[9,10],[10,11],[11,12],
    [0,13],[13,14],[14,15],[15,16],
    [0,17],[17,18],[18,19],[19,20]
  ];

  ctx.save();
  ctx.lineWidth = 2;

  latestHands.forEach((hand, index) => {
    const color = index === 0 ? "#62f3ff" : "#ff5fd2";
    ctx.strokeStyle = color;
    ctx.shadowBlur = 18;
    ctx.shadowColor = color;

    connections.forEach(([a, b]) => {
      const p1 = mapPoint(hand[a]);
      const p2 = mapPoint(hand[b]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    });

    hand.forEach((pt, i) => {
      const p = mapPoint(pt);
      ctx.fillStyle = i === 8 ? "#ffffff" : color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === 8 ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  ctx.restore();
}

function drawEffects(dt) {
  fxCtx.clearRect(0, 0, W, H);

  rockets.forEach((r) => {
    r.update(dt);
    r.draw(fxCtx);
  });
  rockets = rockets.filter((r) => !r.arrived);

  particles.forEach((p) => {
    p.update(dt);
    p.draw(fxCtx);
  });
  particles = particles.filter((p) => p.life > 0 && p.y < H + 100);

  shockwaves.forEach((s) => {
    s.update(dt);
    s.draw(fxCtx);
  });
  shockwaves = shockwaves.filter((s) => s.life > 0);

  drawHandSkeleton(fxCtx);
}

function animate(now) {
  const dt = Math.min(32, now - lastTime);
  lastTime = now;

  if (!paused) {
    drawBackground(dt);
    drawEffects(dt);

    targets.forEach((t) => t.update(dt));
    targets = targets.filter((t) => t.life > 0);

    if (started && now - lastTargetSpawn > CONFIG.targetSpawnInterval) {
      targets.push(new Target());
      lastTargetSpawn = now;
    }

    energy = clamp(energy + dt * 0.0022, 0, 100);
    energyFill.style.width = `${energy}%`;
  }

  requestAnimationFrame(animate);
}

function mapPoint(pt) {
  return {
    x: W - pt.x * W,
    y: pt.y * H
  };
}

function fingerExtended(lms, tip, pip) {
  return lms[tip].y < lms[pip].y;
}

function thumbOpen(lms) {
  return Math.abs(lms[4].x - lms[3].x) > 0.035;
}

function isOpenPalm(lms) {
  return (
    fingerExtended(lms, 8, 6) &&
    fingerExtended(lms, 12, 10) &&
    fingerExtended(lms, 16, 14) &&
    fingerExtended(lms, 20, 18) &&
    thumbOpen(lms)
  );
}

function isFist(lms) {
  return (
    lms[8].y > lms[6].y &&
    lms[12].y > lms[10].y &&
    lms[16].y > lms[14].y &&
    lms[20].y > lms[18].y
  );
}

function isPointing(lms) {
  return (
    fingerExtended(lms, 8, 6) &&
    lms[12].y > lms[10].y &&
    lms[16].y > lms[14].y &&
    lms[20].y > lms[18].y
  );
}

function isOKGesture(lms) {
  const thumbTip = mapPoint(lms[4]);
  const indexTip = mapPoint(lms[8]);
  const d = distance(thumbTip, indexTip);
  return d < 34 &&
    fingerExtended(lms, 12, 10) &&
    fingerExtended(lms, 16, 14);
}

function getStableGesture(gestures) {
  if (!gestures.length) return "无";
  const priority = ["双手张开", "OK", "指向", "握拳", "张开手掌"];
  for (const item of priority) {
    if (gestures.includes(item)) return item;
  }
  return gestures[0];
}

function processGesture(gesture, hands) {
  const now = performance.now();

  gestureLabel.textContent = gesture;
  detectStatus.textContent = hands.length ? "运行中" : "等待手部进入";

  if (!hands.length) {
    if (fistCharging && now - fistChargeStart > 1200) showToast("CHARGE LOST");
    fistCharging = false;
    modeLabel.textContent = "自由模式";
    return;
  }

  const primary = hands[0];
  const palm = mapPoint(primary[9]);
  const indexTip = mapPoint(primary[8]);
  smoothPoint.x = lerp(smoothPoint.x, indexTip.x, 0.35);
  smoothPoint.y = lerp(smoothPoint.y, indexTip.y, 0.35);

  if (gesture === "双手张开") {
    fistCharging = false;
    ultimateShow();
    return;
  }

  if (gesture === "握拳") {
    if (!fistCharging) {
      fistCharging = true;
      fistChargeStart = now;
      showToast("CHARGING");
      playSuccessTone(220, 0.05);
    }

    fistChargePalm = palm;
    const power = getFistChargePower(now);
    const chargePercent = clamp(((power - 1) / 4) * 100, 0, 100);
    energyFill.style.width = chargePercent + "%";
    modeLabel.textContent = "蓄力中 " + Math.round(chargePercent) + "%";
    return;
  }

  // 只有“握拳蓄力”之后真正张开手掌，才释放蓄力烟花；
  // 这样不会在识别到其他手势时误触发重型烟花。
  if (fistCharging && gesture === "张开手掌") {
    const power = getFistChargePower(now);
    const targetX = clamp(palm.x, W * 0.08, W * 0.92);
    const targetY = clamp(palm.y - 120 - power * 26, H * 0.10, H * 0.72);
    launchHeavy(targetX, targetY, power);
    showToast("RELEASE x" + power.toFixed(1));
    modeLabel.textContent = "蓄力释放";
    fistCharging = false;
    lastGestureAction = now;
    return;
  }

  if (gesture === "张开手掌" && !fistCharging && now - lastGestureAction > CONFIG.generalCooldown) {
    lastGestureAction = now;
    launchSpread(palm.x, palm.y);
    showToast("PALM BLAST");
    playSuccessTone(540, 0.06);
  }

  if (gesture === "指向" && now - lastPointAction > CONFIG.pointCooldown) {
    lastPointAction = now;
    launchPoint(smoothPoint.x, smoothPoint.y);
  }

  if (gesture === "OK" && now - lastSpecialAction > CONFIG.specialCooldown) {
    lastSpecialAction = now;
    launchSpecial(smoothPoint.x, smoothPoint.y);
    showToast("SPECIAL");
  }
}

function onResults(results) {
  latestHands = results.multiHandLandmarks || [];
  const gesturesDetected = [];

  if (latestHands.length === 2) {
    const bothOpen = latestHands.every((hand) => isOpenPalm(hand));
    if (bothOpen) gesturesDetected.push("双手张开");
  }

  if (latestHands.length >= 1) {
    const lms = latestHands[0];
    if (isOKGesture(lms)) gesturesDetected.push("OK");
    else if (isPointing(lms)) gesturesDetected.push("指向");
    else if (isFist(lms)) gesturesDetected.push("握拳");
    else if (isOpenPalm(lms)) gesturesDetected.push("张开手掌");
  }

  const gesture = getStableGesture(gesturesDetected);
  gestureHistory.push(gesture);

  if (gestureHistory.length > CONFIG.gestureDebounceFrames) {
    gestureHistory.shift();
  }

  const stable = gestureHistory.every((g) => g === gestureHistory[0])
    ? gestureHistory[0]
    : "无";

  processGesture(stable, latestHands);
}

async function initCameraAndHands() {
  cameraStatus.textContent = "启动中";
  detectStatus.textContent = "初始化";

  const hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7,
  });

  hands.onResults(onResults);

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: 960,
        height: 720,
        facingMode: "user",
      },
      audio: false,
    });

    video.srcObject = stream;
    await video.play();

    const camera = new Camera(video, {
      onFrame: async () => {
        if (!paused) {
          await hands.send({ image: video });
        }
      },
      width: 960,
      height: 720,
    });

    camera.start();
    cameraStatus.textContent = "已连接";
    detectStatus.textContent = "运行中";
  } catch (err) {
    cameraStatus.textContent = "失败";
    detectStatus.textContent = "无法访问摄像头";
    console.error(err);
    showToast("CAMERA ERROR");
  }
}

function ensureAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = muted ? 0 : 0.16;
  masterGain.connect(audioCtx.destination);
}

function playTone(freq = 440, duration = 0.08, type = "sine", gainValue = 0.08, delay = 0) {
  if (!audioCtx || muted) return;
  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(masterGain);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playLaunch(freq, duration) {
  playTone(freq, duration, "triangle", 0.07);
}

function playExplosion(freq, duration) {
  if (!audioCtx || muted) return;

  const now = audioCtx.currentTime;
  const bufferSize = audioCtx.sampleRate * duration;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
  }

  const source = audioCtx.createBufferSource();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();

  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = freq;
  gain.gain.value = 0.18;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);

  source.start(now);
}

function playSuccessTone(freq, duration, delay = 0) {
  playTone(freq, duration, "sine", 0.06, delay);
}

function toggleMute() {
  muted = !muted;
  muteBtn.textContent = `静音：${muted ? "开" : "关"}`;
  if (masterGain) {
    masterGain.gain.value = muted ? 0 : 0.16;
  }
}

function startExperience() {
  if (started) return;
  started = true;
  introOverlay.classList.remove("active");
  ensureAudio();
  initCameraAndHands();
  initStars();
  showToast("SYSTEM ONLINE");
}

enterBtn.addEventListener("click", startExperience);
startBtn.addEventListener("click", startExperience);

muteBtn.addEventListener("click", () => {
  ensureAudio();
  if (audioCtx.state === "suspended") audioCtx.resume();
  toggleMute();
});

pauseBtn.addEventListener("click", () => {
  paused = !paused;
  pauseBtn.textContent = paused ? "继续" : "暂停";
  detectStatus.textContent = paused ? "已暂停" : "运行中";
});

window.addEventListener("click", () => {
  ensureAudio();
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}, { once: true });

initStars();
requestAnimationFrame(animate);
