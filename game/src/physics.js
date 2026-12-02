// Deterministic 2D OBB rigid-body physics engine with SAT contact manifolds and tower stability analysis.

import { PHYSICS, STABILITY } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class RigidBody {
  constructor(opts) {
    this.id = opts.id;
    this.moduleId = opts.moduleId;
    this.x = opts.x ?? 0;
    this.y = opts.y ?? 0;
    this.angle = opts.angle ?? 0;
    this.vx = opts.vx ?? 0;
    this.vy = opts.vy ?? 0;
    this.omega = opts.omega ?? 0;
    this.halfW = opts.halfW;
    this.halfH = opts.halfH;
    this.isStatic = Boolean(opts.isStatic);
    this.isKinematic = Boolean(opts.isKinematic);
    this.mass = this.isStatic || this.isKinematic ? 0 : Math.max(0.2, opts.mass ?? 1);
    this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    const inertia = this.mass > 0
      ? (this.mass * ((this.halfW * 2) ** 2 + (this.halfH * 2) ** 2)) / 12
      : 0;
    this.invInertia = inertia > 0 ? 1 / inertia : 0;
    this.friction = opts.friction ?? 0.85;
    this.restitution = opts.restitution ?? 0.04;
    this.group = opts.group ?? 'tower';
    this.locked = Boolean(opts.locked);
    this.settled = Boolean(opts.settled);
    this.settleTimer = 0;
    this.stress = 0;
    this.flashTimer = 0;
    this.supportedBy = new Set();
  }

  setStatic(flag) {
    this.isStatic = flag;
    if (flag) {
      this.vx = 0;
      this.vy = 0;
      this.omega = 0;
      this.invMass = 0;
      this.invInertia = 0;
      this.locked = true;
    } else if (this.mass > 0) {
      this.invMass = 1 / this.mass;
      const inertia = (this.mass * ((this.halfW * 2) ** 2 + (this.halfH * 2) ** 2)) / 12;
      this.invInertia = 1 / inertia;
      this.locked = false;
    }
  }

  getAxes() {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return {
      ux: c,
      uy: s,
      vx: -s,
      vy: c,
    };
  }

  getCorners() {
    const { ux, uy, vx, vy } = this.getAxes();
    const wx = ux * this.halfW;
    const wy = uy * this.halfW;
    const hx = vx * this.halfH;
    const hy = vy * this.halfH;
    return [
      { x: this.x - wx - hx, y: this.y - wy - hy },
      { x: this.x + wx - hx, y: this.y + wy - hy },
      { x: this.x + wx + hx, y: this.y + wy + hy },
      { x: this.x - wx + hx, y: this.y - wy + hy },
    ];
  }
}

function projectCorners(corners, nx, ny) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < corners.length; i++) {
    const d = corners[i].x * nx + corners[i].y * ny;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function clipSegmentToLine(points, nx, ny, offset) {
  const out = [];
  if (points.length < 2) return out;
  const d0 = points[0].x * nx + points[0].y * ny - offset;
  const d1 = points[1].x * nx + points[1].y * ny - offset;
  if (d0 <= 0) out.push(points[0]);
  if (d1 <= 0) out.push(points[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({
      x: points[0].x + (points[1].x - points[0].x) * t,
      y: points[0].y + (points[1].y - points[0].y) * t,
    });
  }
  return out;
}

function findIncidentEdge(body, refNx, refNy) {
  const { ux, uy, vx, vy } = body.getAxes();
  const faceNormals = [
    { nx: ux, ny: uy, edge: [1, 2] },
    { nx: -ux, ny: -uy, edge: [3, 0] },
    { nx: vx, ny: vy, edge: [2, 3] },
    { nx: -vx, ny: -vy, edge: [0, 1] },
  ];
  let best = faceNormals[0];
  let minDot = Infinity;
  for (const f of faceNormals) {
    const dot = f.nx * refNx + f.ny * refNy;
    if (dot < minDot) {
      minDot = dot;
      best = f;
    }
  }
  const corners = body.getCorners();
  return [corners[best.edge[0]], corners[best.edge[1]]];
}

export function detectObbManifold(a, b) {
  const cornersA = a.getCorners();
  const cornersB = b.getCorners();
  const axesA = a.getAxes();
  const axesB = b.getAxes();

  const candidateAxes = [
    { nx: axesA.ux, ny: axesA.uy, owner: 'A', half: a.halfW, sideHalf: a.halfH, tx: axesA.vx, ty: axesA.vy },
    { nx: axesA.vx, ny: axesA.vy, owner: 'A', half: a.halfH, sideHalf: a.halfW, tx: axesA.ux, ty: axesA.uy },
    { nx: axesB.ux, ny: axesB.uy, owner: 'B', half: b.halfW, sideHalf: b.halfH, tx: axesB.vx, ty: axesB.vy },
    { nx: axesB.vx, ny: axesB.vy, owner: 'B', half: b.halfH, sideHalf: b.halfW, tx: axesB.ux, ty: axesB.uy },
  ];

  let bestOverlap = Infinity;
  let bestAxis = null;

  for (const axis of candidateAxes) {
    const pA = projectCorners(cornersA, axis.nx, axis.ny);
    const pB = projectCorners(cornersB, axis.nx, axis.ny);
    const overlap = Math.min(pA.max, pB.max) - Math.max(pA.min, pB.min);
    if (overlap <= 0) return null;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }

  let nx = bestAxis.nx;
  let ny = bestAxis.ny;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx * nx + dy * ny < 0) {
    nx = -nx;
    ny = -ny;
  }

  const refIsA = bestAxis.owner === 'A';
  const refBody = refIsA ? a : b;
  const incBody = refIsA ? b : a;
  const refNx = refIsA ? nx : -nx;
  const refNy = refIsA ? ny : -ny;
  const sideNx = -refNy;
  const sideNy = refNx;

  let clipped = findIncidentEdge(incBody, refNx, refNy);
  const sideCenter = refBody.x * sideNx + refBody.y * sideNy;
  clipped = clipSegmentToLine(clipped, sideNx, sideNy, sideCenter + bestAxis.sideHalf);
  clipped = clipSegmentToLine(clipped, -sideNx, -sideNy, -(sideCenter - bestAxis.sideHalf));

  const frontOffset = refBody.x * refNx + refBody.y * refNy + bestAxis.half;
  const contacts = [];
  for (const pt of clipped) {
    const depth = frontOffset - (pt.x * refNx + pt.y * refNy);
    if (depth >= -0.015) {
      contacts.push({
        x: pt.x,
        y: pt.y,
        penetration: Math.max(0, depth),
        normalImpulse: 0,
        tangentImpulse: 0,
      });
    }
  }

  if (contacts.length === 0) {
    contacts.push({
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      penetration: bestOverlap,
      normalImpulse: 0,
      tangentImpulse: 0,
    });
  }

  return {
    a,
    b,
    nx,
    ny,
    friction: Math.sqrt(a.friction * b.friction),
    restitution: Math.min(a.restitution, b.restitution),
    contacts,
  };
}

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.manifolds = [];
    this.windForce = 0;
  }

  clear() {
    this.bodies.length = 0;
    this.manifolds.length = 0;
    this.windForce = 0;
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const idx = this.bodies.indexOf(body);
    if (idx !== -1) this.bodies.splice(idx, 1);
  }

  step(dt, opts = {}) {
    const wind = opts.windForce ?? this.windForce;
    const gravityScale = opts.gravityScale ?? 1;

    for (const body of this.bodies) {
      body.supportedBy.clear();
      if (body.flashTimer > 0) body.flashTimer = Math.max(0, body.flashTimer - dt);
      if (body.invMass === 0) continue;

      body.vy += PHYSICS.gravity * gravityScale * dt;
      if (body.group === 'falling' || !body.settled) {
        body.vx += wind * dt;
      } else {
        body.vx += wind * 0.08 * dt;
      }

      body.vx = clamp(body.vx * PHYSICS.linearDamping, -PHYSICS.maxLinearSpeed, PHYSICS.maxLinearSpeed);
      body.vy = clamp(body.vy * PHYSICS.linearDamping, -PHYSICS.maxLinearSpeed, PHYSICS.maxLinearSpeed);
      body.omega = clamp(body.omega * PHYSICS.angularDamping, -PHYSICS.maxAngularSpeed, PHYSICS.maxAngularSpeed);
    }

    const manifolds = [];
    const n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const a = this.bodies[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.bodies[j];
        if (a.invMass === 0 && b.invMass === 0) continue;
        if (a.group === 'catcher' || b.group === 'catcher') continue;
        const maxDist = a.halfW + a.halfH + b.halfW + b.halfH + 0.35;
        if (Math.abs(a.x - b.x) > maxDist || Math.abs(a.y - b.y) > maxDist) continue;
        const m = detectObbManifold(a, b);
        if (m) manifolds.push(m);
      }
    }
    this.manifolds = manifolds;

    for (const m of manifolds) {
      if (m.ny > 0.45) m.b.supportedBy.add(m.a.id);
      else if (m.ny < -0.45) m.a.supportedBy.add(m.b.id);
    }

    for (let iter = 0; iter < PHYSICS.velocityIterations; iter++) {
      for (const m of manifolds) {
        const { a, b, nx, ny } = m;
        const tx = -ny;
        const ty = nx;

        for (const c of m.contacts) {
          const rax = c.x - a.x;
          const ray = c.y - a.y;
          const rbx = c.x - b.x;
          const rby = c.y - b.y;

          const vax = a.vx - a.omega * ray;
          const vay = a.vy + a.omega * rax;
          const vbx = b.vx - b.omega * rby;
          const vby = b.vy + b.omega * rbx;
          const rvx = vbx - vax;
          const rvy = vby - vay;

          const vn = rvx * nx + rvy * ny;
          const raCrossN = rax * ny - ray * nx;
          const rbCrossN = rbx * ny - rby * nx;
          const invMassSum = a.invMass + b.invMass + raCrossN * raCrossN * a.invInertia + rbCrossN * rbCrossN * b.invInertia;
          if (invMassSum <= 0) continue;

          const bias = (PHYSICS.positionCorrectionRatio / dt) * Math.max(0, c.penetration - PHYSICS.positionSlop);
          const bounce = vn < -1.8 ? -m.restitution * vn : 0;
          let jn = (-(vn) + Math.max(bias, bounce)) / invMassSum;
          const prevImpulse = c.normalImpulse;
          c.normalImpulse = Math.max(0, prevImpulse + jn);
          jn = c.normalImpulse - prevImpulse;

          const px = jn * nx;
          const py = jn * ny;
          a.vx -= px * a.invMass;
          a.vy -= py * a.invMass;
          a.omega -= (rax * py - ray * px) * a.invInertia;
          b.vx += px * b.invMass;
          b.vy += py * b.invMass;
          b.omega += (rbx * py - rby * px) * b.invInertia;

          const vax2 = a.vx - a.omega * ray;
          const vay2 = a.vy + a.omega * rax;
          const vbx2 = b.vx - b.omega * rby;
          const vby2 = b.vy + b.omega * rbx;
          const vt = (vbx2 - vax2) * tx + (vby2 - vay2) * ty;

          const raCrossT = rax * ty - ray * tx;
          const rbCrossT = rbx * ty - rby * tx;
          const invMassT = a.invMass + b.invMass + raCrossT * raCrossT * a.invInertia + rbCrossT * rbCrossT * b.invInertia;
          if (invMassT <= 0) continue;

          let jt = -vt / invMassT;
          const maxFriction = c.normalImpulse * m.friction;
          const prevT = c.tangentImpulse;
          c.tangentImpulse = clamp(prevT + jt, -maxFriction, maxFriction);
          jt = c.tangentImpulse - prevT;

          const fx = jt * tx;
          const fy = jt * ty;
          a.vx -= fx * a.invMass;
          a.vy -= fy * a.invMass;
          a.omega -= (rax * fy - ray * fx) * a.invInertia;
          b.vx += fx * b.invMass;
          b.vy += fy * b.invMass;
          b.omega += (rbx * fy - rby * fx) * b.invInertia;
        }
      }
    }

    for (const body of this.bodies) {
      if (body.invMass === 0) continue;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.omega * dt;

      if (body.settled && body.supportedBy.size > 0) {
        const speed = Math.hypot(body.vx, body.vy);
        if (speed < PHYSICS.sleepLinearSpeed && Math.abs(body.omega) < PHYSICS.sleepAngularSpeed) {
          body.vx *= 0.65;
          body.vy *= 0.65;
          body.omega *= 0.6;
        }
      }
    }

    for (const m of manifolds) {
      const { a, b, nx, ny } = m;
      const totalInvMass = a.invMass + b.invMass;
      if (totalInvMass <= 0) continue;
      let maxPen = 0;
      for (const c of m.contacts) {
        if (c.penetration > maxPen) maxPen = c.penetration;
      }
      const corr = Math.max(0, maxPen - PHYSICS.positionSlop) * 0.35 / totalInvMass;
      a.x -= nx * corr * a.invMass;
      a.y -= ny * corr * a.invMass;
      b.x += nx * corr * b.invMass;
      b.y += ny * corr * b.invMass;
    }
  }
}

export function evaluateTowerStability(towerBodies, foundation, bonusStability = 0) {
  if (towerBodies.length === 0) {
    return {
      score: 100,
      maxTiltDeg: 0,
      comOffsetRatio: 0,
      overhangBody: null,
      criticalReason: null,
    };
  }

  let totalMass = 0;
  let weightedX = 0;
  let maxTiltDeg = 0;
  let maxOverhangRatio = 0;
  let overhangBody = null;

  for (let i = 0; i < towerBodies.length; i++) {
    const body = towerBodies[i];
    const m = Math.max(0.5, body.mass || 1);
    totalMass += m;
    weightedX += body.x * m;

    const tiltDeg = Math.abs((body.angle * 180) / Math.PI);
    if (tiltDeg > maxTiltDeg) maxTiltDeg = tiltDeg;

    const below = i === 0 ? foundation : towerBodies[i - 1];
    const overhang = Math.abs(body.x - below.x);
    const supportWidth = Math.max(0.55, below.halfW);
    const ratio = overhang / supportWidth;
    body.stress = clamp((ratio - 0.35) / 0.75 + tiltDeg / 35, 0, 1);
    if (ratio > maxOverhangRatio) {
      maxOverhangRatio = ratio;
      overhangBody = body;
    }
  }

  const comX = totalMass > 0 ? weightedX / totalMass : foundation.x;
  const comOffsetRatio = Math.abs(comX - foundation.x) / Math.max(0.8, foundation.halfW);

  let raw = 100;
  raw -= comOffsetRatio * 48;
  raw -= Math.max(0, maxOverhangRatio - 0.28) * 52;
  raw -= (maxTiltDeg / STABILITY.maxSafeTiltDeg) * 44;
  raw += bonusStability;

  let criticalReason = null;
  if (maxTiltDeg >= STABILITY.collapseTiltDeg) {
    criticalReason = 'CRITICAL TILT EXCEEDED';
  } else if (comOffsetRatio >= 1.15 || maxOverhangRatio >= 1.12) {
    criticalReason = 'CENTER OF MASS OVERHANG';
  }

  return {
    score: clamp(raw, 0, 100),
    maxTiltDeg,
    comOffsetRatio,
    maxOverhangRatio,
    comX,
    overhangBody,
    criticalReason,
  };
}
