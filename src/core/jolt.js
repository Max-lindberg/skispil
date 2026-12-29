import initJolt from 'jolt-physics/wasm-compat';

/** SKINNEBEN er et skinneben, hvis fod står på et rail. Det støder på alt andet end railet. */
export const LAYER = { STATIC: 0, BODY: 1, SKI: 2, RAIL: 3, SKINNEBEN: 4 };
const LAG = 5;
let mod = null;
export async function loadJolt() {
  return (mod ??= await initJolt());
}

/** Tynd indpakning af Jolt: verden, lag og de former/led spillet bruger. */
export class Physics {
  constructor(J, { velSteps = 14, posSteps = 3 } = {}) {
    this.J = J;
    const s = new J.JoltSettings();
    s.mMaxWorkerThreads = 0;
    s.mMaxBodies = 4096;
    s.mMaxBodyPairs = 4096;
    s.mMaxContactConstraints = 2048;
    const f = new J.ObjectLayerPairFilterTable(LAG);
    f.EnableCollision(LAYER.STATIC, LAYER.BODY);
    f.EnableCollision(LAYER.BODY, LAYER.BODY);
    f.EnableCollision(LAYER.RAIL, LAYER.BODY);
    f.EnableCollision(LAYER.STATIC, LAYER.SKINNEBEN);
    f.EnableCollision(LAYER.BODY, LAYER.SKINNEBEN);
    f.EnableCollision(LAYER.SKINNEBEN, LAYER.SKINNEBEN);
    const bp = new J.BroadPhaseLayerInterfaceTable(LAG, 2);
    bp.MapObjectToBroadPhaseLayer(LAYER.STATIC, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(LAYER.BODY, new J.BroadPhaseLayer(1));
    bp.MapObjectToBroadPhaseLayer(LAYER.SKI, new J.BroadPhaseLayer(1));
    bp.MapObjectToBroadPhaseLayer(LAYER.RAIL, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(LAYER.SKINNEBEN, new J.BroadPhaseLayer(1));
    s.mObjectLayerPairFilter = f;
    s.mBroadPhaseLayerInterface = bp;
    s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, f, LAG);
    this.jolt = new J.JoltInterface(s);
    J.destroy(s);
    this.sys = this.jolt.GetPhysicsSystem();
    this.bi = this.sys.GetBodyInterfaceNoLock?.() ?? this.sys.GetBodyInterface();
    const ps = this.sys.GetPhysicsSettings();
    ps.mNumVelocitySteps = velSteps;
    ps.mNumPositionSteps = posSteps;
    ps.mAllowSleeping = false;
    ps.mBaumgarte = 0.2;
    this.sys.SetPhysicsSettings(ps);
    this.v = new J.Vec3(0, 0, 0);
    this.v2 = new J.Vec3(0, 0, 0);
    this.r = new J.RVec3(0, 0, 0);
    this.q = new J.Quat(0, 0, 0, 1);
    this.setGravity(9.81);
  }
  setGravity(g) {
    this.v.Set(0, -g, 0);
    this.sys.SetGravity(this.v);
  }
  step(dt) {
    this.jolt.Step(dt, 1);
  }

  box(hx, hy, hz, r = 0.02) {
    const J = this.J;
    return new J.BoxShape(new J.Vec3(hx, hy, hz), Math.min(r, hx, hy, hz) * 0.9);
  }
  capsule(hh, r) {
    return new this.J.CapsuleShape(hh, r);
  }
  sphere(r) {
    return new this.J.SphereShape(r);
  }

  dynamic(
    shape,
    p,
    q,
    mass,
    {
      layer = LAYER.BODY,
      group = null,
      sub = 0,
      friction = 0.35,
      restitution = 0.05,
      inertia = 1,
      minI = 0,
      ccd = false,
    } = {},
  ) {
    const J = this.J,
      s = new J.BodyCreationSettings(
        shape,
        new J.RVec3(p.x, p.y, p.z),
        new J.Quat(q.x, q.y, q.z, q.w),
        J.EMotionType_Dynamic,
        layer,
      );
    s.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
    s.mMassPropertiesOverride.mMass = mass;
    s.mInertiaMultiplier = inertia;
    s.mLinearDamping = 0;
    s.mAngularDamping = 0;
    s.mFriction = friction;
    s.mRestitution = restitution;
    s.mAllowSleeping = false;
    s.mApplyGyroscopicForce = true;
    s.mMaxAngularVelocity = 400; // for lavt loft klipper momentet på lette skisegmenter, og så forsvinder impulsmoment
    s.mMaxLinearVelocity = 120;
    if (ccd) s.mMotionQuality = J.EMotionQuality_LinearCast;
    if (group) {
      s.mCollisionGroup.SetGroupFilter(group);
      s.mCollisionGroup.SetGroupID(1);
      s.mCollisionGroup.SetSubGroupID(sub);
    }
    const b = this.bi.CreateBody(s);
    if (minI > 0) {
      // Mindsteinerti: et 2 cm tykt skisegment er ellers så let at dreje om længden, at løseren ikke kan følge med.
      const mp = b.GetMotionProperties(),
        d = mp.GetInverseInertiaDiagonal(),
        g = (x) => Math.min(x, 1 / minI);
      this.v.Set(g(d.GetX()), g(d.GetY()), g(d.GetZ()));
      mp.SetInverseInertia(this.v, mp.GetInertiaRotation());
    }
    this.bi.AddBody(b.GetID(), J.EActivation_Activate);
    J.destroy(s);
    return b;
  }
  static(shape, p, q = { x: 0, y: 0, z: 0, w: 1 }, friction = 0.3, layer = LAYER.STATIC) {
    const J = this.J,
      s = new J.BodyCreationSettings(
        shape,
        new J.RVec3(p.x, p.y, p.z),
        new J.Quat(q.x, q.y, q.z, q.w),
        J.EMotionType_Static,
        layer,
      );
    s.mFriction = friction;
    s.mRestitution = 0;
    const b = this.bi.CreateBody(s);
    this.bi.AddBody(b.GetID(), J.EActivation_DontActivate);
    J.destroy(s);
    return b;
  }
  lag(b, layer) {
    this.bi.SetObjectLayer(b.GetID(), layer);
  }
  remove(b) {
    this.bi.RemoveBody(b.GetID());
    this.bi.DestroyBody(b.GetID());
  }
  add(c) {
    this.sys.AddConstraint(c);
    return c;
  }
  removeC(c) {
    this.sys.RemoveConstraint(c);
  }

  /** Kugleled med svingning/vrid. twist1/plane1 i krop 1, twist2/plane2 i krop 2 (lokale akser). */
  swingTwist(b1, b2, p1, p2, { twist1, twist2, plane1, plane2, normal, plane, twist, friction = 0 }) {
    const J = this.J,
      s = new J.SwingTwistConstraintSettings(),
      S = (v, o) => v.Set(o.x, o.y, o.z);
    s.mSpace = J.EConstraintSpace_LocalToBodyCOM;
    S(s.mPosition1, p1);
    S(s.mPosition2, p2);
    S(s.mTwistAxis1, twist1);
    S(s.mTwistAxis2, twist2);
    S(s.mPlaneAxis1, plane1);
    S(s.mPlaneAxis2, plane2);
    s.mSwingType = J.ESwingType_Pyramid;
    s.mNormalHalfConeAngle = normal;
    s.mPlaneHalfConeAngle = plane;
    s.mTwistMinAngle = -twist;
    s.mTwistMaxAngle = twist;
    s.mMaxFrictionTorque = friction;
    const c = J.castObject(s.Create(b1, b2), J.SwingTwistConstraint);
    J.destroy(s);
    this.sys.AddConstraint(c);
    c.SetSwingMotorState(J.EMotorState_Position);
    c.SetTwistMotorState(J.EMotorState_Position);
    return c;
  }
  hinge(b1, b2, p1, p2, axis, normal, min, max) {
    const J = this.J,
      s = new J.HingeConstraintSettings(),
      S = (v, o) => v.Set(o.x, o.y, o.z);
    s.mSpace = J.EConstraintSpace_LocalToBodyCOM;
    S(s.mPoint1, p1);
    S(s.mPoint2, p2);
    S(s.mHingeAxis1, axis);
    S(s.mHingeAxis2, axis);
    S(s.mNormalAxis1, normal);
    S(s.mNormalAxis2, normal);
    s.mLimitsMin = min;
    s.mLimitsMax = max;
    const c = J.castObject(s.Create(b1, b2), J.HingeConstraint);
    J.destroy(s);
    this.sys.AddConstraint(c);
    c.SetMotorState(J.EMotorState_Position);
    return c;
  }
  /** Punktled mellem to kroppe i verdenspunkt p (bruges når hånden griber skien). */
  point(b1, b2, p1, p2) {
    const J = this.J,
      s = new J.PointConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPoint1.Set(p1.x, p1.y, p1.z);
    s.mPoint2.Set(p2.x, p2.y, p2.z);
    const c = J.castObject(s.Create(b1, b2), J.PointConstraint);
    J.destroy(s);
    this.sys.AddConstraint(c);
    return c;
  }
  spring(ms, k, d, max) {
    const J = this.J,
      s = ms.mSpringSettings;
    s.mMode = J.ESpringMode_StiffnessAndDamping;
    s.mStiffness = k;
    s.mDamping = d;
    ms.mMinTorqueLimit = -max;
    ms.mMaxTorqueLimit = max;
  }

  /** Gør et leds yderstilling blød: herfra kommer en ekstra fjeder oveni i stedet for et hårdt stop. */
  stop(c, k, d) {
    const s = c.GetLimitsSpringSettings();
    s.mMode = this.J.ESpringMode_StiffnessAndDamping;
    s.mStiffness = k;
    s.mDamping = d;
    c.SetLimitsSpringSettings(s);
  }

  /** Højdefelt-flise: n x n prøver med afstand cell, hjørne i (x0, z0). */
  heightTile(x0, z0, n, cell, fn) {
    const J = this.J,
      s = new J.HeightFieldShapeSettings();
    s.mOffset.Set(x0, 0, z0);
    s.mScale.Set(cell, 1, cell);
    s.mSampleCount = n;
    s.mBlockSize = 4;
    s.mBitsPerSample = 8;
    s.mHeightSamples.resize(n * n);
    const mem = new Float32Array(J.HEAPF32.buffer, J.getPointer(s.mHeightSamples.data()), n * n);
    const tmp = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) tmp[j * n + i] = fn(x0 + i * cell, z0 + j * cell);
    mem.set(tmp);
    const res = s.Create();
    if (res.HasError()) throw new Error('Højdefelt: ' + res.GetError().c_str());
    const sh = res.Get();
    const b = this.static(sh, { x: 0, y: 0, z: 0 }, undefined, 0.28);
    J.destroy(s);
    return b;
  }
}
