// Tøjets regnekerne. Oversættes til WebAssembly med `npm run kerne`, som skriver cloth-kernel.js. cloth.js lægger alt til rette og kalder den.
// Et punkt fylder fire tal (x, y, z, 0), så det hentes og gemmes på én gang.
#include <wasm_simd128.h>
typedef v128_t V;
typedef unsigned char u8;
typedef unsigned short u16;
#define UD __attribute__((visibility("default"), used))
#define plus wasm_f32x4_add
#define minus wasm_f32x4_sub
#define gange wasm_f32x4_mul
#define alle wasm_f32x4_splat
#define rod __builtin_sqrtf
#define num __builtin_fabsf

// En tråd mellem punkt a og b: længde, stivhed og hvor stor en del hver ende flytter sig
typedef struct { u16 a, b; float l, k, wa, wb; } Traad;

// Ét felt pr. linje, alle på fire byte: tools/kerne.mjs læser rækkefølgen herfra og giver den videre til cloth.js
typedef struct {
  int n;
  int m;
  int nt;
  int nc;
  int na;
  int bukser;
  V *x;
  V *p;
  V *s0;
  V *s1;
  V *nr;
  V *rest;
  float *w;
  float *dm;
  Traad *e;
  u8 *ci;
  u8 *zone;
  u8 *side;
  float *cap0;
  float *cap1;
  V *B;
  V *D;
  float *R;
  float *inv;
  u8 *an;
  u8 *hc;
  float *hr;
  V *hd;
  int *arm;
  u8 *bi;
  float *bw;
  V *M;
  u16 *tri;
  float *ud;
  float *un;
  float *fase;
  float gx;
  float gy;
  float gz;
  float ax;
  float ay;
  float az;
  float h;
  float damp;
  float sp;
  float gust;
} K;

static inline float dot3(V a, V b) {
  V m = gange(a, b);
  return wasm_f32x4_extract_lane(m, 0) + wasm_f32x4_extract_lane(m, 1) + wasm_f32x4_extract_lane(m, 2);
}
static inline float klem(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mindst(float a, float b) { return a < b ? a : b; }
static inline float stoerst(float a, float b) { return a > b ? a : b; }
/** Sinus af u omgange, højst 0,001 ved siden af. */
static inline float sinus(float u) {
  u -= __builtin_rintf(u);
  float y = u * (8.f - 16.f * num(u));
  return y * (0.775f + 0.225f * num(y));
}
/** Fra kapslens midterlinje ud til X. Returnerer afstanden i anden. */
static inline float akse(V X, V B, V D, float inv, V *o) {
  V P = minus(X, B);
  *o = minus(P, gange(D, alle(klem(dot3(P, D) * inv, 0, 1))));
  return dot3(*o, *o);
}
/** Kapslerne et stykke a fra forrige til denne stilling, gemt som sæt nummer s (0: undervejs, 1: før, 2: nu). */
static void kapsler(K *k, float a, int s) {
  const int nc = k->nc;
  for (int c = 0; c < nc; c++) {
    float v[7];
    for (int j = 0; j < 7; j++) v[j] = k->cap0[c * 7 + j] + (k->cap1[c * 7 + j] - k->cap0[c * 7 + j]) * a;
    const V D = wasm_f32x4_make(v[3] - v[0], v[4] - v[1], v[5] - v[2], 0);
    k->B[s * nc + c] = wasm_f32x4_make(v[0], v[1], v[2], 0);
    k->D[s * nc + c] = D;
    k->inv[s * nc + c] = 1.f / (dot3(D, D) + 1e-9f);
    if (s == 0) k->R[c] = v[6];
  }
}

/** Stoffets plads, hvis det bare fulgte kroppen. */
UD void hud(K *k) {
  const int n = k->n;
  const V *rest = k->rest, *M = k->M;
  V *s1 = k->s1;
  for (int i = 0; i < n; i++) {
    const V r = rest[i], X = wasm_i32x4_shuffle(r, r, 0, 0, 0, 0), Y = wasm_i32x4_shuffle(r, r, 1, 1, 1, 1), Z = wasm_i32x4_shuffle(r, r, 2, 2, 2, 2);
    V o = alle(0);
    for (int j = i * 4, e = j + 4; j < e; j++) {
      const float w = k->bw[j];
      if (w < 0.004f) break;
      const V *q = M + k->bi[j] * 4;
      o = plus(o, gange(alle(w), plus(plus(gange(q[0], X), gange(q[1], Y)), plus(gange(q[2], Z), q[3]))));
    }
    s1[i] = o;
  }
}

/** Ét billede: sub små trin. */
UD void skridt(K *k, int sub) {
  const int n = k->n, m = k->m, nc = k->nc, na = k->na, bukser = k->bukser;
  V *x = k->x, *p = k->p, *hd = k->hd;
  const V *s0 = k->s0, *s1 = k->s1, *nr = k->nr, *B = k->B, *D = k->D;
  const float *w = k->w, *dm = k->dm, *inv = k->inv, *R = k->R;
  float *hr = k->hr;
  u8 *an = k->an, *hc = k->hc;
  const u8 *zone = k->zone, *side = k->side;
  const Traad *e0 = k->e, *e1 = e0 + m;
  const float h = k->h, h2 = h * h, gust = k->gust, sg = k->sp * gust;
  const V g = wasm_f32x4_make(k->gx, k->gy, k->gz, 0), luft = wasm_f32x4_make(k->ax, k->ay, k->az, 0), damp = alle(k->damp), ih = alle(1.f / h), halv = alle(0.5f), taet = alle(0.18f), bolge = wasm_f32x4_const(9, 13, -11, 0);

  // Hvor tæt må stoffet komme på hver kapsel? Aldrig strengere end den stilling, stoffet ville have på kroppen. Så findes der altid en rolig løsning,
  // også når et lår eller en underarm presses ind i jakken. Fylder kroppen selv pladsen, skubber den ikke stoffet ud til hver sin side.
  // Et punkt kommer aldrig længere væk fra sin plads end dm, så kapsler uden for rækkevidde springes over i hele billedet.
  kapsler(k, 0, 1);
  kapsler(k, 1, 2);
  for (int i = 0; i < n; i++) {
    int q = i * 3;
    if (w[i] != 0)
      for (int j = 0; j < 3; j++) {
        const int c = k->ci[i * 4 + j];
        V o;
        const float a = rod(akse(s0[i], B[nc + c], D[nc + c], inv[nc + c], &o)), b = rod(akse(s1[i], B[2 * nc + c], D[2 * nc + c], inv[2 * nc + c], &o)), r = k->cap1[c * 7 + 6], t = mindst(a, b), s = (t / r - 0.55f) / 0.45f;
        if (s <= 0 || t - dm[i] > r + 0.01f) continue;
        hc[q] = c;
        hr[q] = s >= 1 ? r : r * s;
        hd[q] = gange(o, alle(1.f / (b > 0 ? b : 1)));
        q++;
      }
    an[i] = q - i * 3;
  }

  for (int t = 1; t <= sub; t++) {
    const float a = (float)t / sub, q1 = k->fase[t * 2 - 2], q2 = k->fase[t * 2 - 1];
    const V va = alle(a);
    kapsler(k, a, 0);
    // bevægelse: tyngde, luftens tryk på fladen og hvirvler, der får stoffet til at blafre
    for (int i = 0; i < n; i++) {
      if (w[i] == 0) continue;
      const V X = x[i], N = nr[i], v = gange(minus(X, p[i]), damp);
      const float ph = dot3(X, bolge) * 0.159154943f, f1 = sinus(ph + q1), f2 = sinus(ph * 1.7f + q2);
      const V r = minus(plus(gange(luft, alle(1.f + gust * f1)), gange(alle(sg * f2), wasm_f32x4_make(0.35f, 0.3f * f1, -0.35f, 0))), gange(v, ih));
      const float un = dot3(r, N);
      const float pr = klem(un * num(un) * (un > 0 ? 0.5225f : 0.95f), -170.f, 170.f); // læsiden: suget er svagere end trykket
      p[i] = X;
      x[i] = plus(plus(X, v), gange(plus(plus(g, gange(N, alle(pr))), gange(r, halv)), alle(w[i] * h2)));
    }
    // tråde
    for (const Traad *e = e0; e < e1; e++) {
      const V P = x[e->a], Q = x[e->b], d = minus(Q, P);
      const float l = rod(dot3(d, d)) + 1e-9f, c = (l - e->l) / l * (e->k > 0.9f && l < e->l ? 0.55f : e->k);
      x[e->a] = plus(P, gange(d, alle(c * e->wa)));
      x[e->b] = minus(Q, gange(d, alle(c * e->wb)));
    }
    // krop og længste afstand
    for (int i = 0; i < n; i++) {
      const V S = plus(s0[i], gange(minus(s1[i], s0[i]), va));
      if (w[i] == 0) {
        x[i] = p[i] = S;
        continue;
      }
      V X = x[i];
      const V d = minus(X, S);
      const float d2 = dot3(d, d), L = dm[i];
      if (d2 > L * L) X = plus(S, gange(d, alle(L / rod(d2))));
      for (int q = i * 3, e = q + an[i]; q < e; q++) {
        const int c = hc[q];
        const float r = hr[q];
        V o;
        const float l2 = akse(X, B[c], D[c], inv[c], &o);
        if (l2 >= r * r || l2 <= 1e-10f) continue;
        const float l = rod(l2);
        if (dot3(o, hd[q]) < -0.25f * l) {
          // forkert side af kapslen: tilbage til den side, stoffet hører til, uden at give det fart
          X = plus(minus(X, o), gange(hd[q], alle(r)));
          p[i] = X;
          continue;
        }
        X = plus(X, gange(o, alle((r - l) / l)));
        p[i] = plus(p[i], gange(minus(X, p[i]), taet)); // friktion mod kroppen
      }
      // En arm tæt på et ben (greb): hvert stykke stof bliver på sin egen lems side af mellemrummet, så ærme og bukseben ikke går ind i hinanden.
      if (na && (bukser || zone[i] == 1 || zone[i] == 2))
        for (int q = 0; q < na; q++) {
          const int min = k->arm[q * 2], anden = k->arm[q * 2 + 1];
          if ((!bukser || zone[i]) && side[min] != zone[i]) continue;
          const V O = plus(B[anden], gange(D[anden], alle(klem(dot3(minus(X, B[anden]), D[anden]) * inv[anden], 0, 1.2f)))), P = minus(X, O);
          const float r = R[anden] + (bukser ? 0.03f : 0.034f);
          if (dot3(P, P) > r * r * 2.2f) continue;
          const V T = minus(plus(B[min], gange(D[min], alle(klem(dot3(minus(O, B[min]), D[min]) * inv[min], 0, 1)))), O);
          float l = rod(dot3(T, T));
          if (l == 0) l = 1;
          const float vil = mindst(r, stoerst(0.02f, l * (r / (r + R[min])))), er = dot3(P, T) / l; // deler pladsen, hvis der ikke er nok til begge
          if (er < vil) X = plus(X, gange(T, alle(mindst(0.03f, (vil - er) * 0.7f) / l)));
        }
      x[i] = X;
    }
  }
}

/** Fladens retning i hvert punkt, og punkter og retninger pakket til grafikkortet (tre tal pr. punkt). */
UD void normaler(K *k) {
  const int n = k->n, nt = k->nt;
  const V *x = k->x;
  V *nr = k->nr;
  const u16 *t = k->tri;
  for (int i = 0; i < n; i++) nr[i] = alle(0);
  for (int i = 0; i < nt; i++, t += 3) {
    const V A = x[t[0]], U = minus(x[t[1]], A), W = minus(x[t[2]], A);
    const V c = minus(gange(U, wasm_i32x4_shuffle(W, W, 1, 2, 0, 3)), gange(wasm_i32x4_shuffle(U, U, 1, 2, 0, 3), W)), N = wasm_i32x4_shuffle(c, c, 1, 2, 0, 3);
    nr[t[0]] = plus(nr[t[0]], N);
    nr[t[1]] = plus(nr[t[1]], N);
    nr[t[2]] = plus(nr[t[2]], N);
  }
  float *ud = k->ud, *un = k->un;
  for (int i = 0; i < n; i++, ud += 3, un += 3) {
    const float l = rod(dot3(nr[i], nr[i]));
    const V N = gange(nr[i], alle(1.f / (l > 0 ? l : 1))), X = x[i];
    nr[i] = N;
    wasm_v128_store64_lane(ud, X, 0);
    wasm_v128_store32_lane(ud + 2, X, 2);
    wasm_v128_store64_lane(un, N, 0);
    wasm_v128_store32_lane(un + 2, N, 2);
  }
}
