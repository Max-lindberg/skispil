import initJolt from 'jolt-physics/wasm-compat';

/**
 * STATIC er sneen, som kroppen falder på. Skiene mærker den som en kraft (rider.js), så de støder ikke på den her.
 * RAIL er railets hele form, til kroppen. KERNE er det hårde inde i det, til skiene og støvlerne (kerne.js). PAEL er stolper, master og træer, og dem støder alt på.
 */
export const LAYER = { STATIC: 0, BODY: 1, SKI: 2, RAIL: 3, KERNE: 4, PAEL: 5 };
const LAG = 6,
  HUL = 3.4028234663852886e38; // sådan skriver Jolt et hul i et højdefelt (FLT_MAX)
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
    f.EnableCollision(LAYER.KERNE, LAYER.SKI);
    f.EnableCollision(LAYER.PAEL, LAYER.BODY);
    f.EnableCollision(LAYER.PAEL, LAYER.SKI);
    const bp = new J.BroadPhaseLayerInterfaceTable(LAG, 2);
    bp.MapObjectToBroadPhaseLayer(LAYER.STATIC, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(LAYER.BODY, new J.BroadPhaseLayer(1));
    bp.MapObjectToBroadPhaseLayer(LAYER.SKI, new J.BroadPhaseLayer(1));
    bp.MapObjectToBroadPhaseLayer(LAYER.RAIL, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(LAYER.KERNE, new J.BroadPhaseLayer(1)); // den flyttes i hvert skridt
    bp.MapObjectToBroadPhaseLayer(LAYER.PAEL, new J.BroadPhaseLayer(0));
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
  /** Et rør langs y med flade ender. */
  cylinder(hh, r) {
    return new this.J.CylinderShape(hh, r, Math.min(0.01, r * 0.2));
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
  static(shape, p, q = { x: 0, y: 0, z: 0, w: 1 }, friction = 0.3, layer = LAYER.STATIC, group = null, sub = 0) {
    this.r.Set(p.x, p.y, p.z);
    this.q.Set(q.x, q.y, q.z, q.w);
    const J = this.J,
      s = new J.BodyCreationSettings(shape, this.r, this.q, J.EMotionType_Static, layer);
    s.mFriction = friction;
    s.mRestitution = 0;
    if (group) {
      s.mCollisionGroup.SetGroupFilter(group);
      s.mCollisionGroup.SetGroupID(1);
      s.mCollisionGroup.SetSubGroupID(sub);
    }
    const b = this.bi.CreateBody(s);
    this.bi.AddBody(b.GetID(), J.EActivation_DontActivate);
    J.destroy(s);
    return b;
  }
  lag(b, layer) {
    this.bi.SetObjectLayer(b.GetID(), layer);
  }
  /** Flytter noget, der står fast. */
  flyt(b, p, q) {
    this.r.Set(p.x, p.y, p.z);
    this.q.Set(q.x, q.y, q.z, q.w);
    this.bi.SetPositionAndRotation(b.GetID(), this.r, this.q, this.J.EActivation_DontActivate);
  }
  form(b, shape) {
    this.bi.SetShape(b.GetID(), shape, false, this.J.EActivation_DontActivate);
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

  /** Opskriften på et stykke sne: n x n højder i H med afstanden cx og cz, hjørne i (x0, z0). Infinity er et hul. */
  hoejder(x0, z0, n, cx, cz, H) {
    const J = this.J,
      s = new J.HeightFieldShapeSettings();
    s.mOffset.Set(x0, 0, z0);
    s.mScale.Set(cx, 1, cz);
    s.mSampleCount = n;
    s.mBlockSize = 4;
    s.mBitsPerSample = 8;
    s.mHeightSamples.resize(n * n);
    const mem = new Float32Array(J.HEAPF32.buffer, J.getPointer(s.mHeightSamples.data()), n * n);
    for (let i = 0; i < n * n; i++) mem[i] = H[i] === Infinity ? HUL : H[i];
    return s;
  }
  /** Opskriften på en klods med hjørnerne P, [x, y, z] hver. */
  klods(P) {
    const s = new this.J.ConvexHullShapeSettings();
    s.mMaxConvexRadius = 0.005;
    for (const [x, y, z] of P) {
      this.v.Set(x, y, z);
      s.mPoints.push_back(this.v);
    }
    return s;
  }
  /** Mange former i én krop, der står fast: [form eller opskrift, sted, drejning]. Opskrifterne slettes sammen med den store. */
  samlet(L, friction, layer) {
    const J = this.J,
      s = new J.StaticCompoundShapeSettings();
    for (const [f, p, q] of L) {
      this.v.Set(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
      this.q.Set(q?.x ?? 0, q?.y ?? 0, q?.z ?? 0, q?.w ?? 1);
      if (f.Create) s.AddShapeShapeSettings(this.v, this.q, f, 0);
      else s.AddShapeShape(this.v, this.q, f, 0);
    }
    const res = s.Create();
    if (res.HasError()) throw new Error('Fast form: ' + res.GetError().c_str());
    const b = this.static(res.Get(), { x: 0, y: 0, z: 0 }, undefined, friction, layer);
    J.destroy(s);
    return b;
  }
}
