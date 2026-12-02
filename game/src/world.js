// Core arcade state machine for Ground to Orbit: catch-align-drop loop, waves, wind, lives, combos, and collapse.

import { FIXED_DT, SCORING, STABILITY, WORLD, getWaveConfig } from './config.js';
import { LANDMARKS, formatAltitude } from './landmarks.js';
import { getModuleSpec } from './modules.js';
import { ParticleSystem } from './particles.js';
import { PhysicsWorld, RigidBody, evaluateTowerStability } from './physics.js';

export function createRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class GameWorld {
  constructor(sound) {
    this.sound = sound;
    this.physics = new PhysicsWorld();
    this.particles = new ParticleSystem();
    this.rng = createRng(1337);
    this.nextBodyId = 1;

    this.bestScore = this.loadBestScore();
    this.bestAltitude = this.loadBestAltitude();
    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'collapsing' | 'gameover'
    this.reset(1337, true);
  }

  loadBestScore() {
    try {
      const raw = localStorage.getItem(SCORING.storageKey);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Number(parsed.bestScore) || 0;
    } catch {
      return 0;
    }
  }

  loadBestAltitude() {
    try {
      const raw = localStorage.getItem(SCORING.storageKey);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Number(parsed.bestAltitude) || 0;
    } catch {
      return 0;
    }
  }

  saveRecords() {
    try {
      localStorage.setItem(
        SCORING.storageKey,
        JSON.stringify({
          bestScore: this.bestScore,
          bestAltitude: Math.round(this.bestAltitude),
        }),
      );
    } catch {
      // Ignore storage failures in private contexts.
    }
  }

  reset(seed = Date.now(), stayOnTitle = false) {
    this.rng = createRng(seed);
    this.physics.clear();
    this.particles.clear();
    this.nextBodyId = 1;

    this.time = 0;
    this.mode = stayOnTitle ? 'title' : 'playing';
    this.score = 0;
    this.lives = SCORING.startingLives;
    this.wave = 1;
    this.wavePlaced = 0;
    this.totalPlaced = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.perfectCount = 0;
    this.altitude = 0;
    this.peakAltitude = 0;
    this.clearedLandmarks = new Set();
    this.recentLandmarkBanner = null;
    this.waveBanner = null;

    this.stability = STABILITY.initial;
    this.bonusStability = 0;
    this.stabilityState = 'nominal'; // 'nominal' | 'warning' | 'critical'
    this.criticalTimer = 0;
    this.collapseTimer = 0;
    this.collapseReason = '';
    this.screenShake = 0;
    this.hitFlash = 0;
    this.statusMessage = 'Ground to Orbit ready. Press Space or click to play.';

    this.windForce = 0;
    this.windTarget = 0;
    this.windPhase = 0;

    const baseSpec = getModuleSpec('foundation');
    this.foundation = this.physics.addBody(
      new RigidBody({
        id: this.nextBodyId++,
        moduleId: 'foundation',
        x: 0,
        y: WORLD.groundY + baseSpec.halfH,
        halfW: baseSpec.halfW,
        halfH: baseSpec.halfH,
        isStatic: true,
        friction: baseSpec.friction,
        group: 'foundation',
        settled: true,
        locked: true,
      }),
    );

    this.tower = [];
    this.catcher = {
      x: 0,
      y: this.getTowerTopY() + WORLD.catcherHoverOffset,
      vx: 0,
      halfW: getModuleSpec('catcher_platform').halfW,
      halfH: getModuleSpec('catcher_platform').halfH,
      retractOffset: 0,
      glowPulse: 0,
    };

    this.cameraY = WORLD.cameraLeadY;
    this.cameraTargetY = WORLD.cameraLeadY;

    this.activePiece = null;
    this.spawnDelay = 0.25;
    this.nextModuleId = this.pickNextModuleId();
    this.clouds = this.createInitialClouds();
    this.stars = this.createStars();

    if (stayOnTitle) {
      this.seedShowcaseTower();
    } else {
      this.spawnNextModule();
      this.announce('Wave 1: City Site. Catch falling modules and drop them on your tower.');
    }
  }

  createInitialClouds() {
    const list = [];
    for (let i = 0; i < 12; i++) {
      list.push({
        x: (this.rng() * 2 - 1) * 14,
        y: 3.5 + i * 3.8 + this.rng() * 2,
        scale: 1.4 + this.rng() * 2.1,
        speed: 0.28 + this.rng() * 0.45,
        alpha: 0.25 + this.rng() * 0.35,
      });
    }
    return list;
  }

  createStars() {
    const list = [];
    for (let i = 0; i < 90; i++) {
      list.push({
        nx: this.rng(),
        ny: this.rng() * 0.85,
        size: 0.8 + this.rng() * 2.0,
        phase: this.rng() * Math.PI * 2,
      });
    }
    return list;
  }

  seedShowcaseTower() {
    const demoIds = ['concrete_block', 'brick_window_floor', 'glass_office', 'reinforced_frame'];
    let y = this.foundation.y + this.foundation.halfH;
    let x = 0;
    for (const id of demoIds) {
      const spec = getModuleSpec(id);
      x += (this.rng() - 0.5) * 0.14;
      const body = this.physics.addBody(
        new RigidBody({
          id: this.nextBodyId++,
          moduleId: id,
          x,
          y: y + spec.halfH,
          halfW: spec.halfW,
          halfH: spec.halfH,
          mass: spec.mass,
          friction: spec.friction,
          group: 'tower',
          settled: true,
        }),
      );
      this.tower.push(body);
      y += spec.halfH * 2;
    }
    this.altitude = 360;
    this.catcher.y = this.getTowerTopY() + WORLD.catcherHoverOffset;
    this.cameraY = this.getTowerTopY() + 1.8;
    this.cameraTargetY = this.cameraY;
  }

  startGame() {
    this.sound.ensureContext();
    this.reset(Date.now(), false);
  }

  togglePause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.announce('Game paused.');
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.announce('Game resumed.');
    }
  }

  autoPause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
    }
  }

  announce(msg) {
    this.statusMessage = msg;
  }

  getTowerTopBody() {
    return this.tower.length > 0 ? this.tower[this.tower.length - 1] : this.foundation;
  }

  getTowerTopY() {
    const top = this.getTowerTopBody();
    return top.y + top.halfH;
  }

  getWaveInfo() {
    return getWaveConfig(this.wave);
  }

  pickNextModuleId() {
    const cfg = this.getWaveInfo();
    if (this.stability < 55 && this.wave >= 2 && this.rng() < 0.28) {
      return this.rng() < 0.55 ? 'cement_bag' : 'i_beam';
    }
    const pool = cfg.pool;
    return pool[Math.floor(this.rng() * pool.length)];
  }

  spawnNextModule() {
    const moduleId = this.nextModuleId || this.pickNextModuleId();
    this.nextModuleId = this.pickNextModuleId();
    const spec = getModuleSpec(moduleId);
    const cfg = this.getWaveInfo();
    const topBody = this.getTowerTopBody();
    const spawnSpread = Math.min(WORLD.arenaHalfWidth - spec.halfW - 1.0, 3.2 + this.wave * 0.48);
    const spawnX = clamp(
      topBody.x + (this.rng() * 2 - 1) * spawnSpread,
      -WORLD.arenaHalfWidth + spec.halfW + 0.6,
      WORLD.arenaHalfWidth - spec.halfW - 0.6,
    );
    const spawnY = this.getTowerTopY() + WORLD.spawnHeightAboveTop;

    this.activePiece = {
      state: 'falling', // 'falling' | 'caught' | 'settling'
      moduleId,
      spec,
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: -cfg.fallSpeed,
      angle: 0,
      holdTimer: 0,
      holdLimit: cfg.autoRelease,
      body: null,
      settleTime: 0,
      releaseTime: 0,
    };
  }

  triggerRelease() {
    if (this.mode === 'title' || this.mode === 'gameover') {
      this.startGame();
      return;
    }
    if (this.mode === 'paused') {
      this.mode = 'playing';
      return;
    }
    if (this.mode !== 'playing' || !this.activePiece) return;
    if (this.activePiece.state !== 'caught') return;

    const p = this.activePiece;
    const body = this.physics.addBody(
      new RigidBody({
        id: this.nextBodyId++,
        moduleId: p.moduleId,
        x: p.x,
        y: p.y,
        vx: this.catcher.vx * 0.16,
        vy: -1.6,
        halfW: p.spec.halfW,
        halfH: p.spec.halfH,
        mass: p.spec.mass,
        friction: p.spec.friction,
        group: 'tower',
        settled: false,
      }),
    );
    p.body = body;
    p.state = 'settling';
    p.settleTime = 0;
    p.releaseTime = p.holdTimer;
    this.catcher.retractOffset = 1.45;
    this.sound.playRelease();
  }

  updateCatcher(dt, moveAxis, pointerWorldX) {
    const limit = WORLD.arenaHalfWidth - this.catcher.halfW * 0.6;
    if (pointerWorldX !== null) {
      const targetX = clamp(pointerWorldX, -limit, limit);
      const diff = targetX - this.catcher.x;
      const maxStep = WORLD.catcherMaxSpeed * 1.45 * dt;
      const step = clamp(diff, -maxStep, maxStep);
      this.catcher.vx = step / Math.max(dt, 1e-4);
      this.catcher.x += step;
    } else if (moveAxis !== 0) {
      const targetVx = moveAxis * WORLD.catcherMaxSpeed;
      const delta = targetVx - this.catcher.vx;
      this.catcher.vx += clamp(delta, -WORLD.catcherAccel * dt, WORLD.catcherAccel * dt);
      this.catcher.x = clamp(this.catcher.x + this.catcher.vx * dt, -limit, limit);
    } else {
      this.catcher.vx *= 0.72;
      if (Math.abs(this.catcher.vx) < 0.05) this.catcher.vx = 0;
      this.catcher.x = clamp(this.catcher.x + this.catcher.vx * dt, -limit, limit);
    }

    const desiredY = this.getTowerTopY() + WORLD.catcherHoverOffset + this.catcher.retractOffset;
    this.catcher.y += (desiredY - this.catcher.y) * Math.min(1, dt * 10);
    this.catcher.retractOffset = Math.max(0, this.catcher.retractOffset - dt * 3.8);
    this.catcher.glowPulse = Math.max(0, this.catcher.glowPulse - dt * 2.5);
  }

  updateWind(dt) {
    const cfg = this.getWaveInfo();
    this.windPhase += dt * ((Math.PI * 2) / cfg.windPeriod);
    const waveShape = Math.sin(this.windPhase) + 0.35 * Math.sin(this.windPhase * 2.1 + 1.2);
    this.windTarget = clamp(waveShape / 1.35, -1, 1) * cfg.windMax;
    this.windForce += (this.windTarget - this.windForce) * Math.min(1, dt * 2.5);
    this.physics.windForce = this.windForce;
  }

  handlePieceSettled(piece) {
    const body = piece.body;
    const support = this.getTowerTopBody();
    const spec = piece.spec;

    const dx = Math.abs(body.x - support.x);
    const normOffset = dx / Math.max(0.75, support.halfW);

    let tier = 'shaky';
    let basePoints = SCORING.shakyPoints;
    if (normOffset <= SCORING.perfectThreshold) {
      tier = 'perfect';
      basePoints = SCORING.perfectPoints;
      this.combo = Math.min(SCORING.maxCombo, this.combo + 1);
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.perfectCount++;
      this.bonusStability = Math.min(28, this.bonusStability + STABILITY.perfectRepair);
      body.x = body.x * 0.35 + support.x * 0.65;
      body.angle *= 0.2;
      body.vx = 0;
      body.omega = 0;
      body.flashTimer = 0.65;
    } else if (normOffset <= SCORING.greatThreshold) {
      tier = 'great';
      basePoints = SCORING.greatPoints;
      this.combo = Math.max(1, this.combo);
      body.flashTimer = 0.35;
    } else {
      tier = 'shaky';
      basePoints = SCORING.shakyPoints;
      this.combo = 0;
    }

    const comboMult = Math.max(1, this.combo);
    const quickBonus = piece.releaseTime <= SCORING.quickDropWindow ? SCORING.quickDropBonus : 0;
    const gained = Math.round((basePoints * spec.scoreMultiplier * comboMult) + quickBonus);
    this.score += gained;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }

    body.settled = true;
    this.tower.push(body);
    this.totalPlaced++;
    this.wavePlaced++;

    // Keep tower rigid below the top active physics stack for rock-solid tall towers.
    if (this.tower.length > WORLD.maxActiveTowerBodies) {
      const lockIdx = this.tower.length - WORLD.maxActiveTowerBodies - 1;
      const oldBody = this.tower[lockIdx];
      if (oldBody && !oldBody.isStatic) {
        oldBody.setStatic(true);
      }
    }

    // Apply special module abilities.
    if (spec.role === 'repair') {
      this.bonusStability = Math.min(35, this.bonusStability + STABILITY.cementRepair);
      this.sound.playRepair();
      this.particles.emitRing(body.x, body.y, '#34d399', 3.4, 0.55);
      this.particles.emitCallout(body.x, body.y + 0.9, `MORTAR REPAIR +${STABILITY.cementRepair}%`, '#34d399', `+${gained}`);
    } else if (spec.role === 'stabilizer') {
      this.bonusStability = Math.min(35, this.bonusStability + STABILITY.beamStabilize);
      for (const tb of this.tower) {
        tb.vx *= 0.25;
        tb.omega *= 0.2;
        tb.angle *= 0.65;
      }
      this.sound.playRepair();
      this.particles.emitRing(body.x, body.y, '#60a5fa', 3.4, 0.55);
      this.particles.emitCallout(body.x, body.y + 0.9, 'STABILIZED!', '#60a5fa', `+${gained}`);
    } else if (tier === 'perfect') {
      this.sound.playPlace('perfect', this.combo);
      this.particles.emitRing(body.x, body.y - body.halfH, '#facc15', 3.1, 0.48);
      this.particles.emitBurst(body.x, body.y - body.halfH, {
        count: 18,
        speed: 4.4,
        color: '#fde047',
        fxKey: 'spark',
        size: 0.34,
      });
      this.particles.emitCallout(
        body.x,
        body.y + 0.8,
        `PERFECT x${comboMult}`,
        '#fde047',
        `+${gained}${quickBonus ? ' · FAST!' : ''}`,
      );
    } else if (tier === 'great') {
      this.sound.playPlace('great', this.combo);
      this.particles.emitBurst(body.x, body.y - body.halfH, {
        count: 10,
        speed: 2.8,
        color: '#38bdf8',
        fxKey: 'dust',
        size: 0.32,
      });
      this.particles.emitCallout(body.x, body.y + 0.75, `GREAT +${gained}`, '#38bdf8');
    } else {
      this.sound.playPlace('shaky', 0);
      this.screenShake = Math.max(this.screenShake, 0.16);
      this.particles.emitBurst(body.x, body.y - body.halfH, {
        count: 10,
        speed: 2.5,
        color: '#fb923c',
        fxKey: 'dust',
        size: 0.36,
      });
      this.particles.emitCallout(body.x, body.y + 0.75, `SHAKY +${gained}`, '#fb923c');
    }

    this.updateAltitudeAndWave();
    this.saveRecords();
    this.activePiece = null;
    this.spawnDelay = 0.22;
  }

  updateAltitudeAndWave() {
    const cfg = this.getWaveInfo();
    const frac = clamp(this.wavePlaced / cfg.targetModules, 0, 1);
    const waveAlt = cfg.altitudeStart + (cfg.altitudeEnd - cfg.altitudeStart) * frac;
    const rawMeters = this.getTowerTopY() * WORLD.metersPerWorldUnit;
    this.altitude = Math.max(this.altitude, waveAlt, rawMeters);
    if (this.altitude > this.peakAltitude) {
      this.peakAltitude = this.altitude;
      if (this.peakAltitude > this.bestAltitude) {
        this.bestAltitude = this.peakAltitude;
      }
    }

    for (const mark of LANDMARKS) {
      if (this.altitude >= mark.altitude && !this.clearedLandmarks.has(mark.id)) {
        this.clearedLandmarks.add(mark.id);
        this.score += SCORING.landmarkBonus;
        if (this.score > this.bestScore) this.bestScore = this.score;
        this.recentLandmarkBanner = {
          name: mark.name,
          tag: mark.tag,
          color: mark.color,
          timer: 2.8,
        };
        this.sound.playLandmark();
      }
    }

    if (this.wavePlaced >= cfg.targetModules) {
      this.wave++;
      this.wavePlaced = 0;
      this.score += SCORING.waveClearBonus;
      if (this.score > this.bestScore) this.bestScore = this.score;
      const nextCfg = this.getWaveInfo();
      this.waveBanner = {
        wave: nextCfg.wave,
        name: nextCfg.name,
        zone: nextCfg.zone,
        timer: 2.5,
      };
      this.sound.playLandmark();
      this.announce(`Wave ${nextCfg.wave}: ${nextCfg.name}! Altitude ${formatAltitude(this.altitude)}.`);
    }
  }

  handleLifeLost(reason, x, y) {
    this.lives = Math.max(0, this.lives - 1);
    this.combo = 0;
    this.screenShake = Math.max(this.screenShake, 0.35);
    this.hitFlash = 0.45;
    this.sound.playMiss();
    this.particles.emitBurst(x, y, {
      count: 14,
      speed: 3.8,
      color: '#f87171',
      fxKey: 'smoke',
      size: 0.42,
    });
    this.particles.emitCallout(x, Math.max(this.getTowerTopY() + 1, y + 1.2), `${reason} · -1 LIFE`, '#f87171');

    if (this.lives <= 0) {
      this.beginCollapse('ALL LIVES LOST — MODULE MISSED');
    } else {
      this.activePiece = null;
      this.spawnDelay = 0.45;
    }
  }

  beginCollapse(reason) {
    if (this.mode === 'collapsing' || this.mode === 'gameover') return;
    this.mode = 'collapsing';
    this.collapseReason = reason;
    this.collapseTimer = STABILITY.collapseDuration;
    this.screenShake = 0.65;
    this.hitFlash = 0.6;
    this.sound.playCollapse();

    // Release top tower bodies so the collapse tumbles visibly in slow motion.
    const startIdx = Math.max(0, this.tower.length - 8);
    for (let i = startIdx; i < this.tower.length; i++) {
      const b = this.tower[i];
      if (b.isStatic) b.setStatic(false);
      const dir = b.x >= this.foundation.x ? 1 : -1;
      b.vx += dir * (1.2 + (i - startIdx) * 0.42);
      b.omega += -dir * (1.1 + (i - startIdx) * 0.35);
      this.particles.emitBurst(b.x, b.y, {
        count: 8,
        speed: 3.0,
        color: '#fca5a5',
        fxKey: 'dust',
        size: 0.4,
      });
    }
    this.saveRecords();
    this.announce(`Game over: ${reason}. Final score ${this.score}.`);
  }

  step(dt, moveAxis = 0, pointerWorldX = null) {
    this.time += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 1.9);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 1.8);
    if (this.recentLandmarkBanner) {
      this.recentLandmarkBanner.timer -= dt;
      if (this.recentLandmarkBanner.timer <= 0) this.recentLandmarkBanner = null;
    }
    if (this.waveBanner) {
      this.waveBanner.timer -= dt;
      if (this.waveBanner.timer <= 0) this.waveBanner = null;
    }

    // Drift background clouds even on title screen.
    for (const c of this.clouds) {
      c.x += (c.speed + this.windForce * 0.35) * dt;
      if (c.x > 16) c.x = -16;
      if (c.x < -16) c.x = 16;
    }

    if (this.mode === 'title') {
      this.catcher.x = Math.sin(this.time * 0.9) * 2.2;
      this.catcher.y = this.getTowerTopY() + WORLD.catcherHoverOffset + Math.sin(this.time * 2.2) * 0.14;
      return;
    }

    if (this.mode === 'paused' || this.mode === 'gameover') {
      return;
    }

    if (this.mode === 'collapsing') {
      this.collapseTimer -= dt;
      this.physics.step(dt * STABILITY.collapseSlowMoScale, { gravityScale: 1.05 });
      this.particles.update(dt * 0.65);
      if (this.collapseTimer <= 0) {
        this.mode = 'gameover';
      }
      return;
    }

    // Active playing loop.
    this.updateWind(dt);
    this.updateCatcher(dt, moveAxis, pointerWorldX);
    this.physics.step(dt, { windForce: this.windForce });
    this.particles.update(dt);

    // Decay temporary repair stability gently so precision always matters.
    this.bonusStability = Math.max(0, this.bonusStability - dt * 0.45);

    if (!this.activePiece) {
      this.spawnDelay -= dt;
      if (this.spawnDelay <= 0) this.spawnNextModule();
    } else {
      this.updateActivePiece(dt);
    }

    // Evaluate tower stability and collapse conditions.
    const stab = evaluateTowerStability(this.tower, this.foundation, this.bonusStability);
    this.stability += (stab.score - this.stability) * Math.min(1, dt * 6);
    this.lastStabilityInfo = stab;

    if (stab.criticalReason) {
      this.beginCollapse(stab.criticalReason);
      return;
    }

    if (this.stability < STABILITY.criticalBelow) {
      this.stabilityState = 'critical';
      this.criticalTimer += dt;
      if (this.criticalTimer >= STABILITY.criticalGraceSeconds) {
        this.beginCollapse('STRUCTURAL FAILURE — STABILITY DEPLETED');
        return;
      }
    } else if (this.stability < STABILITY.warningBelow) {
      this.stabilityState = 'warning';
      this.criticalTimer = Math.max(0, this.criticalTimer - dt * 1.4);
    } else {
      this.stabilityState = 'nominal';
      this.criticalTimer = 0;
    }

    // Check if any settled tower block fell off the side.
    const minTowerY = this.foundation.y - 1.2;
    for (let i = 0; i < this.tower.length; i++) {
      const b = this.tower[i];
      if (b.y < minTowerY || Math.abs(b.x) > WORLD.arenaHalfWidth + 1.2) {
        this.beginCollapse('TOWER TOPPLED OVER THE EDGE');
        return;
      }
    }

    this.cameraTargetY = Math.max(WORLD.cameraLeadY, this.getTowerTopY() + 1.15);
    this.cameraY += (this.cameraTargetY - this.cameraY) * Math.min(1, dt * WORLD.cameraDamping);
  }

  updateActivePiece(dt) {
    const p = this.activePiece;
    const topY = this.getTowerTopY();

    if (p.state === 'falling') {
      p.vx += this.windForce * 0.55 * dt;
      p.vx = clamp(p.vx, -3.4, 3.4);
      p.x = clamp(
        p.x + p.vx * dt,
        -WORLD.arenaHalfWidth + p.spec.halfW + 0.3,
        WORLD.arenaHalfWidth - p.spec.halfW - 0.3,
      );
      p.y += p.vy * dt;

      const catchY = this.catcher.y + this.catcher.halfH + p.spec.halfH * 0.85;
      const inY = p.y <= catchY + 0.25 && p.y >= this.catcher.y - 0.55;
      const inX = Math.abs(p.x - this.catcher.x) <= this.catcher.halfW + p.spec.halfW * 0.52;

      if (inY && inX) {
        p.state = 'caught';
        p.holdTimer = 0;
        p.vx = 0;
        p.vy = 0;
        p.x = this.catcher.x;
        p.y = this.catcher.y + this.catcher.halfH + p.spec.halfH + 0.04;
        this.catcher.glowPulse = 1.0;
        this.sound.playCatch();
        this.particles.emitBurst(p.x, this.catcher.y + 0.2, {
          count: 10,
          speed: 3.1,
          color: '#38bdf8',
          fxKey: 'spark',
          size: 0.25,
        });
      } else if (p.y < topY - WORLD.missBelowOffset || p.y < -1.5) {
        this.handleLifeLost('MISSED CATCH', p.x, Math.max(0.8, topY));
      }
    } else if (p.state === 'caught') {
      p.holdTimer += dt;
      p.x = this.catcher.x;
      p.y = this.catcher.y + this.catcher.halfH + p.spec.halfH + 0.04;
      if (p.holdTimer >= p.holdLimit) {
        this.triggerRelease();
      }
    } else if (p.state === 'settling') {
      const b = p.body;
      p.x = b.x;
      p.y = b.y;
      p.angle = b.angle;

      const fellOff = b.y < topY - 1.9 || Math.abs(b.x) > WORLD.arenaHalfWidth + 0.8;
      if (fellOff) {
        this.physics.removeBody(b);
        this.handleLifeLost('DROPPED OFF TOWER', clamp(b.x, -4, 4), topY + 0.5);
        return;
      }

      const supported = b.supportedBy.size > 0;
      const speed = Math.hypot(b.vx, b.vy);
      if (supported && speed < 0.85 && Math.abs(b.omega) < 1.1) {
        p.settleTime += dt;
      } else {
        p.settleTime = Math.max(0, p.settleTime - dt * 0.6);
      }

      if (p.settleTime >= WORLD.settleConfirmSeconds) {
        this.handlePieceSettled(p);
      }
    }
  }
}

export { FIXED_DT };
