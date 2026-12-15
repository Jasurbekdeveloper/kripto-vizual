/* ===================== Statistik funksiyalar va NIST SP 800-22 testlari ===================== */

/** ln Γ(x), Lanczos approksimatsiyasi (x > 0) */
export function lgamma(x: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Yuqori to'liqsiz gamma funksiya Q(a, x) = Γ(a, x)/Γ(a) — NIST dagi igamc */
export function igamc(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) {
    // qator: P(a, x)
    let sum = 1 / a, del = sum, ap = a;
    for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
    return Math.max(0, 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a)));
  }
  // uzluksiz kasr (Lentz usuli)
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Qo'shimcha xatolik funksiyasi: erfc(x) = Q(1/2, x²), x ≥ 0 */
export const erfc = (x: number): number => (x < 0 ? 2 - erfc(-x) : igamc(0.5, x * x));

export const log2 = Math.log2;

/* ---------- FFT (ixtiyoriy uzunlik uchun Bluestein usuli) ---------- */
function fft2(re: Float64Array, im: Float64Array, inv = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** |DFT(x)| — x haqiqiy sonlar ketma-ketligi */
export function dftAbs(x: number[]): number[] {
  const n = x.length;
  if ((n & (n - 1)) === 0) {
    const re = Float64Array.from(x), im = new Float64Array(n);
    fft2(re, im);
    return Array.from(re, (r, i) => Math.hypot(r, im[i]));
  }
  let m = 1;
  while (m < 2 * n - 1) m <<= 1;
  const wr = new Float64Array(n), wi = new Float64Array(n);
  for (let k = 0; k < n; k++) { const a = (Math.PI * ((k * k) % (2 * n))) / n; wr[k] = Math.cos(a); wi[k] = -Math.sin(a); }
  const ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m);
  for (let k = 0; k < n; k++) { ar[k] = x[k] * wr[k]; ai[k] = x[k] * wi[k]; }
  br[0] = wr[0]; bi[0] = -wi[0];
  for (let k = 1; k < n; k++) { br[k] = br[m - k] = wr[k]; bi[k] = bi[m - k] = -wi[k]; }
  fft2(ar, ai); fft2(br, bi);
  for (let i = 0; i < m; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; }
  fft2(ar, ai, true);
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(Math.hypot(ar[k] * wr[k] - ai[k] * wi[k], ar[k] * wi[k] + ai[k] * wr[k]));
  return out;
}

/* ---------- NIST SP 800-22 testlari ---------- */
export interface NistResult { name: string; stat: Record<string, number>; p: number; p2?: number }

export function nistFrequency(e: number[]): NistResult {
  const n = e.length;
  const S = e.reduce((s, b) => s + (b ? 1 : -1), 0);
  const sObs = Math.abs(S) / Math.sqrt(n);
  return { name: 'Frequency (monobit)', stat: { n, S, sObs }, p: erfc(sObs / Math.SQRT2) };
}

export function nistRuns(e: number[]): NistResult {
  const n = e.length;
  const pi = e.reduce((s, b) => s + b, 0) / n;
  const tau = 2 / Math.sqrt(n);
  let V = 1;
  for (let k = 0; k < n - 1; k++) if (e[k] !== e[k + 1]) V++;
  if (Math.abs(pi - 0.5) >= tau) return { name: 'Runs', stat: { n, pi, tau, V, applicable: 0 }, p: 0 };
  const p = erfc(Math.abs(V - 2 * n * pi * (1 - pi)) / (2 * Math.sqrt(2 * n) * pi * (1 - pi)));
  return { name: 'Runs', stat: { n, pi, tau, V, applicable: 1 }, p };
}

/** Uzunligi m bo'lgan bloklar chastotasi (halqasimon, ketma-ketlik boshi oxiriga ulanadi) */
export function blockCounts(e: number[], m: number): number[] {
  const n = e.length, cnt = new Array(1 << m).fill(0);
  if (m === 0) return cnt;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let j = 0; j < m; j++) v = (v << 1) | e[(i + j) % n];
    cnt[v]++;
  }
  return cnt;
}

const psi2 = (e: number[], m: number): number => {
  if (m <= 0) return 0;
  const n = e.length;
  return (2 ** m / n) * blockCounts(e, m).reduce((s, v) => s + v * v, 0) - n;
};

export function nistSerial(e: number[], m: number): NistResult {
  const p0 = psi2(e, m), p1 = psi2(e, m - 1), p2 = psi2(e, m - 2);
  const d1 = p0 - p1, d2 = p0 - 2 * p1 + p2;
  return { name: 'Serial', stat: { m, psi_m: p0, psi_m1: p1, psi_m2: p2, del1: d1, del2: d2 }, p: igamc(2 ** (m - 2), d1 / 2), p2: igamc(2 ** (m - 3), d2 / 2) };
}

const phi = (e: number[], m: number): number => {
  const n = e.length;
  return blockCounts(e, m).reduce((s, c) => (c ? s + (c / n) * Math.log(c / n) : s), 0);
};

export function nistApEn(e: number[], m: number): NistResult {
  const n = e.length;
  const f0 = phi(e, m), f1 = phi(e, m + 1);
  const apen = f0 - f1;
  const chi2 = 2 * n * (Math.LN2 - apen);
  return { name: 'Approximate Entropy', stat: { m, phi_m: f0, phi_m1: f1, apen, chi2 }, p: igamc(2 ** (m - 1), chi2 / 2) };
}

export function nistDft(e: number[]): NistResult & { mod: number[]; T: number } {
  const n = e.length;
  const mod = dftAbs(e.map((b) => 2 * b - 1)).slice(0, Math.floor(n / 2));
  const T = Math.sqrt(Math.log(1 / 0.05) * n);
  const N0 = (0.95 * n) / 2;
  const N1 = mod.filter((v) => v < T).length;
  const d = (N1 - N0) / Math.sqrt((n * 0.95 * 0.05) / 4);
  return { name: 'DFT (spektral)', stat: { n, T, N0, N1, d }, p: erfc(Math.abs(d) / Math.SQRT2), mod, T };
}
