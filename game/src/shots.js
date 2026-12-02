// Deterministic scene staging for capturing real browser renders of Ground to Orbit.

import { WORLD } from './config.js';
import { getModuleSpec } from './modules.js';
import { RigidBody } from './physics.js';

function buildTower(world, moduleIds, offsets = []) {
  world.tower.length = 0;
  world.physics.bodies = [world.foundation];
  let topY = world.foundation.y + world.foundation.halfH;

  for (let i = 0; i < moduleIds.length; i++) {
    const id = moduleIds[i];
    const spec = getModuleSpec(id);
    const x = offsets[i] ?? 0;
    const body = world.physics.addBody(
      new RigidBody({
        id: world.nextBodyId++,
        moduleId: id,
        x,
        y: topY + spec.halfH,
        halfW: spec.halfW,
        halfH: spec.halfH,
        mass: spec.mass,
        friction: spec.friction,
        group: 'tower',
        settled: true,
        isStatic: i < moduleIds.length - 5,
      }),
    );
    world.tower.push(body);
    topY += spec.halfH * 2;
  }
  return topY;
}

export function applyShotIfRequested(world) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const seed = Number(params.get('seed') ?? '7') || 7;

  if (shot === 'title') {
    world.reset(seed, true);
    world.bestScore = 24850;
    world.bestAltitude = 142000;
    world.altitude = 320;
    world.time = 1.2;
    return true;
  }

  if (shot === 'action') {
    world.reset(seed, false);
    world.mode = 'playing';
    world.wave = 3;
    world.wavePlaced = 4;
    world.totalPlaced = 15;
    world.score = 14850;
    world.bestScore = 24850;
    world.lives = 3;
    world.combo = 4;
    world.bestCombo = 4;
    world.altitude = 1420;
    world.peakAltitude = 1420;
    world.stability = 88;
    world.windForce = 1.1;
    world.nextModuleId = 'cement_bag';

    const ids = [
      'concrete_block',
      'brick_window_floor',
      'scaffold_floor',
      'glass_office',
      'mixed_floor',
      'steel_truss',
      'reinforced_frame',
    ];
    const offsets = [0, 0.08, -0.05, 0.06, -0.02, 0.04, 0.02];
    const topY = buildTower(world, ids, offsets);
    const topBody = world.getTowerTopBody();
    topBody.flashTimer = 0.7;

    world.catcher.x = topBody.x + 0.04;
    world.catcher.y = topY + WORLD.catcherHoverOffset;
    world.catcher.glowPulse = 0.9;
    world.cameraY = topY + 0.35;
    world.cameraTargetY = world.cameraY;

    const heldSpec = getModuleSpec('i_beam');
    world.activePiece = {
      state: 'caught',
      moduleId: 'i_beam',
      spec: heldSpec,
      x: world.catcher.x,
      y: world.catcher.y + world.catcher.halfH + heldSpec.halfH + 0.04,
      vx: 0,
      vy: 0,
      angle: 0,
      holdTimer: 0.95,
      holdLimit: 2.75,
      body: null,
      settleTime: 0,
      releaseTime: 0,
    };

    world.particles.emitRing(topBody.x, topBody.y - topBody.halfH, '#facc15', 2.4, 0.32);
    world.particles.emitBurst(topBody.x, topBody.y - topBody.halfH, {
      count: 14,
      speed: 2.8,
      color: '#fde047',
      fxKey: 'spark',
      size: 0.34,
    });
    world.particles.emitCallout(topBody.x + 3.1, topBody.y + 0.75, 'PERFECT x4', '#fde047', '+1,290 · FAST!');
    world.particles.update(0.08);
    return true;
  }

  if (shot === 'orbit') {
    world.reset(seed, false);
    world.mode = 'playing';
    world.wave = 6;
    world.wavePlaced = 5;
    world.totalPlaced = 36;
    world.score = 68400;
    world.bestScore = 68400;
    world.lives = 2;
    world.combo = 6;
    world.bestCombo = 6;
    world.altitude = 148000;
    world.peakAltitude = 148000;
    world.stability = 56;
    world.stabilityState = 'warning';
    world.windForce = -2.25;
    world.nextModuleId = 'orbital_habitat';

    const ids = [
      'reinforced_frame',
      'steel_truss',
      'utility_module',
      'carbon_module',
      'i_beam',
      'orbital_habitat',
      'carbon_module',
    ];
    const offsets = [0, 0.14, 0.32, 0.42, 0.25, 0.48, 0.56];
    const topY = buildTower(world, ids, offsets);
    world.tower[world.tower.length - 1].angle = -0.08;
    world.tower[world.tower.length - 1].stress = 0.68;
    world.tower[world.tower.length - 2].stress = 0.52;

    world.catcher.x = -5.6;
    world.catcher.y = topY + WORLD.catcherHoverOffset;
    world.cameraY = topY + 0.55;
    world.cameraTargetY = world.cameraY;

    const fallSpec = getModuleSpec('solar_module');
    world.activePiece = {
      state: 'falling',
      moduleId: 'solar_module',
      spec: fallSpec,
      x: -6.5,
      y: topY + 5.1,
      vx: -0.6,
      vy: -6.2,
      angle: 0,
      holdTimer: 0,
      holdLimit: 2.2,
      body: null,
      settleTime: 0,
      releaseTime: 0,
    };

    world.recentLandmarkBanner = {
      name: 'Karman Line',
      tag: '100 km',
      color: '#818cf8',
      timer: 2.2,
    };
    return true;
  }

  if (shot === 'gameover') {
    world.reset(seed, false);
    world.wave = 5;
    world.wavePlaced = 3;
    world.totalPlaced = 27;
    world.score = 42750;
    world.bestScore = 42750;
    world.lives = 0;
    world.combo = 0;
    world.bestCombo = 7;
    world.altitude = 44200;
    world.peakAltitude = 44200;
    world.stability = 14;
    world.stabilityState = 'critical';
    world.collapseReason = 'TOWER COLLAPSED — CRITICAL TILT';

    const ids = [
      'concrete_block',
      'glass_office',
      'steel_truss',
      'reinforced_frame',
      'utility_module',
      'carbon_module',
      'solar_module',
    ];
    const offsets = [0, 0.2, 0.5, 0.95, 1.65, 2.55, 3.6];
    const topY = buildTower(world, ids, offsets);
    world.tower[4].angle = -0.35;
    world.tower[5].angle = -0.72;
    world.tower[5].y -= 0.4;
    world.tower[6].angle = -1.15;
    world.tower[6].y -= 1.2;
    world.tower[5].stress = 0.9;
    world.tower[6].stress = 0.95;

    world.catcher.x = -2.4;
    world.catcher.y = topY + 2.2;
    world.cameraY = topY + 1.0;
    world.cameraTargetY = world.cameraY;
    world.mode = 'gameover';
    world.particles.emitBurst(2.4, topY - 1.5, {
      count: 18,
      speed: 3.2,
      color: '#fca5a5',
      fxKey: 'smoke',
      size: 0.55,
    });
    world.particles.update(0.12);
    return true;
  }

  return false;
}
