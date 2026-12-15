import { AlgorithmDef, Step, Visual } from '../core/models';
import { erfc, igamc, nistApEn, nistDft, nistFrequency, nistRuns, nistSerial, blockCounts } from '../core/stats';
import { val } from '../core/util';
import { NIST_PY } from './t12-python';

/* ---------------------------------------------------------------
 * 12-MAVZU: Kriptografik kalitlarning bardoshliligini baholash
 *   1) bitlar ketma-ketligining grafik va statistik tahlili
 *   2) χ², 0/1 balansi va seriyalar testi
 *   3) entropiya va brute-force
 *   4) NIST SP 800-22 testlari
 * ------------------------------------------------------------- */

const f = (x: number, d = 4): string => (Number.isInteger(x) ? String(x) : x.toFixed(d));
const pass = (ok: boolean): string => (ok ? 'o‘tdi ✓' : 'o‘tmadi ✗');
const CHI2_1 = 3.8415, CHI2_2 = 5.9915, Z_95 = 1.96;

function parseBits(s: string, name = 'Ketma-ketlik'): number[] {
  const t = s.replace(/[\s,]/g, '');
  if (!t) throw new Error(`${name}: bitlarni kiriting`);
  if (!/^[01]+$/.test(t)) throw new Error(`${name}: faqat 0 va 1 belgilaridan iborat bo‘lishi kerak`);
  return [...t].map(Number);
}

const runsOf = (e: number[]): { bit: number; len: number; start: number }[] => {
  const out: { bit: number; len: number; start: number }[] = [];
  e.forEach((b, i) => { if (i && b === e[i - 1]) out[out.length - 1].len++; else out.push({ bit: b, len: 1, start: i }); });
  return out;
};

/* ======================= 1-topshiriq ======================= */
export const bitStats: AlgorithmDef = {
  id: 'bit-stats', topic: 12, name: 'Amaliy №1: grafik va statistik tahlil',
  short: 'Bitlar soni, gistogramma, avtokorrelyatsiya, seriyalar va 2 bitli bloklar',
  theory: [
    'Kalit yoki tasodifiy ketma-ketlik sifatli bo‘lishi uchun unda 0 va 1 lar teng taqsimlangan, qo‘shni bitlar bog‘liq bo‘lmagan va hech qanday takrorlanuvchi qolip bo‘lmasligi kerak.',
    'Bu yerda Menezes va boshq. “Handbook of Applied Cryptography” (5.4.4) dagi beshta asosiy test qo‘llaniladi: chastota, seriyali (2 bitli), seriyalar va avtokorrelyatsiya testi.',
    'Qisqa ketma-ketlikda (n = 16) testlar faqat yo‘nalish beradi: statistik xulosa uchun n ≥ 1000 tavsiya etiladi.',
  ],
  formulas: [
    'X₁ = (n₀ − n₁)² / n  ~  χ²(1)',
    'A(d) = Σ sᵢ ⊕ sᵢ₊d,  X₅ = 2(A(d) − (n − d)/2) / √(n − d)',
    'X₂ = 4/(n−1)·Σ nᵢⱼ² − 2/n·Σ nᵢ² + 1  ~  χ²(2)',
    'E(V) = 2n₀n₁ / n + 1',
  ],
  fields: [
    { key: 'bits', label: 'Ketma-ketlik B', type: 'text', default: '1011010010110101' },
    { key: 'd', label: 'Siljish d (avtokorrelyatsiya)', type: 'number', default: '1' },
  ],
  examples: [
    { label: 'Slayddagi B', values: { bits: '1011010010110101', d: '1' } },
    { label: 'Davriy 0101…', values: { bits: '0101010101010101', d: '1' } },
    { label: 'Uzun seriyalar', values: { bits: '0000000011111111', d: '1' } },
  ],
  run(v) {
    const e = parseBits(val(v, 'bits'), 'B');
    const n = e.length;
    if (n < 4) throw new Error('Kamida 4 ta bit kiriting');
    const d = Number(val(v, 'd'));
    if (!Number.isInteger(d) || d < 1 || d >= n) throw new Error(`d 1 dan ${n - 1} gacha bo‘lgan butun son bo‘lsin`);
    const n1 = e.reduce((s, b) => s + b, 0), n0 = n - n1;
    const steps: Step[] = [];
    const bs = e.join('');

    steps.push({ title: 'Ketma-ketlik va pozitsiyalar', text: `B ning uzunligi n = ${n}. Har bir bit o‘z tartib raqami bilan ko‘rsatilgan.`, visuals: [
      { kind: 'bytes', bytes: e.map(String), labels: e.map((_, i) => String(i + 1)), hl: e.map((b, i) => (b ? i : -1)).filter((i) => i >= 0) },
      { kind: 'note', tone: 'info', text: 'Sariq kataklar — 1 lar, oddiy kataklar — 0 lar.' },
    ] });

    const X1 = (n0 - n1) ** 2 / n;
    steps.push({ title: '1. 0 va 1 lar soni', text: 'Ideal tasodifiy ketma-ketlikda har birining ulushi 1/2 ga yaqin bo‘ladi.', visuals: [
      { kind: 'kv', items: [
        { label: 'n₀ (nollar)', value: `${n0}  (${f((n0 / n) * 100, 1)}%)` },
        { label: 'n₁ (birlar)', value: `${n1}  (${f((n1 / n) * 100, 1)}%)` },
        { label: 'Kutilgan', value: `${f(n / 2, 1)} va ${f(n / 2, 1)}` },
      ] },
      { kind: 'formula', text: `X₁ = (n₀ − n₁)² / n = (${n0} − ${n1})² / ${n} = ${f(X1)}` },
      { kind: 'note', tone: X1 <= CHI2_1 ? 'ok' : 'warn', text: `X₁ = ${f(X1)} ${X1 <= CHI2_1 ? '≤' : '>'} χ²(1; 0,05) = ${CHI2_1} — chastota testi ${pass(X1 <= CHI2_1)}` },
    ] });

    steps.push({ title: '2. Gistogramma', text: 'Ustunlar 0 va 1 lar sonini, punktir chiziq kutilgan qiymatni (n/2) ko‘rsatadi.', visuals: [
      { kind: 'bars', title: `B dagi 0 va 1 lar soni (n = ${n})`, bars: [{ label: '0', value: n0 }, { label: '1', value: n1 }], ref: { value: n / 2, label: `n/2 = ${f(n / 2, 1)}` } },
    ] });

    const xs: number[] = [];
    for (let i = 0; i < n - d; i++) xs.push(e[i] ^ e[i + d]);
    const A = xs.reduce((s, x) => s + x, 0);
    const agree = n - d - A;
    const C = (agree - A) / (n - d);
    const X5 = (2 * (A - (n - d) / 2)) / Math.sqrt(n - d);
    steps.push({ title: `3. Avtokorrelyatsiya (d = ${d})`, text: `Ketma-ketlik o‘zining ${d} bitga surilgan nusxasi bilan solishtiriladi. Farq qilgan juftliklar (XOR = 1) soni A(${d}) ga teng.`, visuals: [
      { kind: 'bits', rows: [
        { label: 'sᵢ', bits: bs.slice(0, n - d) },
        { label: `sᵢ₊${d}`, bits: bs.slice(d) },
        { label: 'sᵢ ⊕ sᵢ₊d', bits: xs.join(''), hl: xs.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), sep: true },
      ] },
      { kind: 'kv', items: [
        { label: `A(${d}) — farqlar`, value: String(A), hl: true },
        { label: 'Mosliklar', value: String(agree) },
        { label: `C(${d}) = (mos − farq)/(n − d)`, value: f(C) },
      ] },
      { kind: 'formula', text: `X₅ = 2·(A(d) − (n − d)/2)/√(n − d) = 2·(${A} − ${f((n - d) / 2, 1)})/√${n - d} = ${f(X5)}` },
      { kind: 'note', tone: Math.abs(X5) < Z_95 ? 'ok' : 'warn', text: `|X₅| = ${f(Math.abs(X5))} ${Math.abs(X5) < Z_95 ? '<' : '≥'} 1,96 — avtokorrelyatsiya testi ${pass(Math.abs(X5) < Z_95)}. ${C < -0.3 ? 'C(d) manfiy: bitlar tez-tez almashadi.' : C > 0.3 ? 'C(d) musbat: bitlar takrorlanishga moyil.' : ''}` },
    ] });

    const rs = runsOf(e);
    const EV = (2 * n0 * n1) / n + 1;
    const maxLen = Math.max(...rs.map((r) => r.len));
    const byLen: (string | number)[][] = [];
    for (let i = 1; i <= maxLen; i++) {
      const exp = (n - i + 3) / 2 ** (i + 2);
      byLen.push([i, rs.filter((r) => r.bit === 1 && r.len === i).length, rs.filter((r) => r.bit === 0 && r.len === i).length, f(exp, 2)]);
    }
    steps.push({ title: '4. Seriyalar soni', text: 'Seriya — bir xil bitlarning uzluksiz ketma-ketligi. 1 lar seriyasi “blok”, 0 lar seriyasi “tirqish” deyiladi.', visuals: [
      { kind: 'chars', rows: [{ label: 'Seriyalar', chars: rs.map((r) => String(r.bit).repeat(r.len)), hl: rs.map((r, i) => (r.bit ? i : -1)).filter((i) => i >= 0) }] },
      { kind: 'table', caption: 'Uzunlik bo‘yicha taqsimot', headers: ['Uzunlik i', 'Bloklar (1)', 'Tirqishlar (0)', 'Kutilgan eᵢ'], rows: byLen },
      { kind: 'kv', items: [
        { label: 'Seriyalar soni V', value: String(rs.length), hl: true },
        { label: 'Bloklar / tirqishlar', value: `${rs.filter((r) => r.bit).length} / ${rs.filter((r) => !r.bit).length}` },
        { label: 'E(V) = 2n₀n₁/n + 1', value: f(EV, 2) },
        { label: 'Eng uzun seriya', value: String(maxLen) },
      ] },
      { kind: 'note', tone: 'info', text: `eᵢ = (n − i + 3)/2^(i+2) — tasodifiy ketma-ketlikda i uzunlikdagi bloklar (va tirqishlar) kutilgan soni.` },
    ] });

    const pairs: number[] = [0, 0, 0, 0];
    for (let i = 0; i < n - 1; i++) pairs[e[i] * 2 + e[i + 1]]++;
    const nonOv: number[] = [0, 0, 0, 0];
    for (let i = 0; i + 1 < n; i += 2) nonOv[e[i] * 2 + e[i + 1]]++;
    const X2 = (4 / (n - 1)) * pairs.reduce((s, c) => s + c * c, 0) - (2 / n) * (n0 * n0 + n1 * n1) + 1;
    const labels = ['00', '01', '10', '11'];
    steps.push({ title: '5. 2 bitli bloklar chastotasi', text: `Ustma-ust tushuvchi juftliklar: (s₁s₂), (s₂s₃), … — jami n − 1 = ${n - 1} ta. Har bir blok kutilgan ehtimoli 1/4.`, visuals: [
      { kind: 'bars', title: `Ustma-ust juftliklar (n − 1 = ${n - 1})`, bars: labels.map((l, i) => ({ label: l, value: pairs[i] })), ref: { value: (n - 1) / 4, label: `kutilgan ${f((n - 1) / 4, 2)}` } },
      { kind: 'table', headers: ['Blok', 'Ustma-ust', 'Ulushi', 'Kesishmaydigan'], rows: labels.map((l, i) => [l, pairs[i], f(pairs[i] / (n - 1), 3), nonOv[i]]) },
      { kind: 'formula', text: `X₂ = 4/${n - 1}·(${pairs.join('² + ')}²) − 2/${n}·(${n0}² + ${n1}²) + 1 = ${f(X2)}` },
      { kind: 'note', tone: X2 <= CHI2_2 ? 'ok' : 'warn', text: `X₂ = ${f(X2)} ${X2 <= CHI2_2 ? '≤' : '>'} χ²(2; 0,05) = ${CHI2_2} — seriyali test ${pass(X2 <= CHI2_2)}` },
    ] });

    const tests: [string, string, string, boolean][] = [
      ['Chastota (X₁)', f(X1), `≤ ${CHI2_1}`, X1 <= CHI2_1],
      ['Seriyali, 2 bitli (X₂)', f(X2), `≤ ${CHI2_2}`, X2 <= CHI2_2],
      [`Avtokorrelyatsiya, d = ${d} (|X₅|)`, f(Math.abs(X5)), '< 1,96', Math.abs(X5) < Z_95],
      ['Seriyalar soni V', String(rs.length), `E(V) ≈ ${f(EV, 2)}`, Math.abs(rs.length - EV) <= 2 * Math.sqrt(Math.max(1e-9, (2 * n0 * n1 * (2 * n0 * n1 - n)) / (n * n * (n - 1))))],
    ];
    const passed = tests.filter((t) => t[3]).length;
    steps.push({ title: '6. Tahlil va xulosa', visuals: [
      { kind: 'table', headers: ['Test', 'Statistika', 'Chegara (α = 0,05)', 'Natija'], rows: tests.map((t) => [t[0], t[1], t[2], pass(t[3])]), hlRows: tests.map((t, i) => (t[3] ? -1 : i)).filter((i) => i >= 0) },
      { kind: 'note', tone: passed === tests.length ? 'ok' : 'warn', text: `${tests.length} ta testdan ${passed} tasi o‘tdi. ${n < 100 ? `Ammo n = ${n} juda qisqa: bunday uzunlikda testlarning statistik kuchi past va xulosa faqat taxminiy. Kalit sifati haqida ishonchli xulosa uchun kamida 1000 bit kerak.` : ''}` },
      ...(rs.length === n ? [{ kind: 'note', tone: 'warn', text: 'Bitlar har qadamda almashadi (0101…): balans ideal bo‘lsa ham, ketma-ketlik to‘liq bashorat qilinadi.' } as Visual] : []),
    ] });

    return { steps, output: [
      { label: 'n₀ / n₁', value: `${n0} / ${n1}` },
      { label: `A(${d})`, value: String(A) },
      { label: 'Seriyalar V', value: String(rs.length) },
      { label: '00 / 01 / 10 / 11', value: pairs.join(' / ') },
      { label: 'O‘tgan testlar', value: `${passed} / ${tests.length}` },
    ] };
  },
};

/* ======================= 2-topshiriq ======================= */
export const statTests: AlgorithmDef = {
  id: 'stat-tests', topic: 12, name: 'Amaliy №2: statistik baholash',
  short: 'χ² testi, 0/1 balansi (Z) va seriyalar testi',
  theory: [
    'Ketma-ketlik haqida faqat n₀ va n₁ ma’lum bo‘lsa ham, ikkita mustaqil baho olish mumkin: χ² testi va normal taqsimotga asoslangan Z balansi. Ular aslida bitta testning ikki ko‘rinishi: χ² = Z².',
    'Seriyalar testi bitlar tartibini tekshiradi: juda kam seriya — bitlar to‘planib qolgan, juda ko‘p seriya — bitlar haddan tashqari tez almashgan.',
  ],
  formulas: ['χ² = Σ (Oᵢ − Eᵢ)² / Eᵢ,  df = 1', 'Z = (n₁ − n₀) / √N', 'E(V) = 2n₀n₁/N + 1', 'D(V) = 2n₀n₁(2n₀n₁ − N) / (N²(N − 1))'],
  fields: [
    { key: 'n0', label: 'n₀ (nollar soni)', type: 'number', default: '520' },
    { key: 'n1', label: 'n₁ (birlar soni)', type: 'number', default: '480' },
    { key: 'V', label: 'Kuzatilgan seriyalar soni V (ixtiyoriy)', type: 'number', default: '', hint: 'Bo‘sh bo‘lsa, V ning kutilgan qiymati va ruxsat etilgan oralig‘i hisoblanadi' },
    { key: 'alpha', label: 'Ahamiyatlilik darajasi α', type: 'select', default: '0.05', options: [{ value: '0.05', label: '0,05' }, { value: '0.01', label: '0,01' }] },
  ],
  examples: [
    { label: 'Slayd: 520 / 480', values: { n0: '520', n1: '480', V: '' } },
    { label: 'V = 470 bilan', values: { n0: '520', n1: '480', V: '470' } },
    { label: 'Nomutanosib: 560 / 440', values: { n0: '560', n1: '440', V: '' } },
  ],
  run(v) {
    const n0 = Number(val(v, 'n0')), n1 = Number(val(v, 'n1'));
    if (![n0, n1].every((x) => Number.isInteger(x) && x > 0)) throw new Error('n₀ va n₁ musbat butun son bo‘lsin');
    const N = n0 + n1, E = N / 2, alpha = Number(val(v, 'alpha') || '0.05');
    const chiCrit = alpha === 0.01 ? 6.6349 : CHI2_1, zCrit = alpha === 0.01 ? 2.5758 : Z_95;
    const steps: Step[] = [];

    const c0 = (n0 - E) ** 2 / E, c1 = (n1 - E) ** 2 / E, chi = c0 + c1, pChi = igamc(0.5, chi / 2);
    steps.push({ title: 'χ² testi (2 kategoriya)', text: `Gipoteza H₀: 0 va 1 teng ehtimolli. Kutilgan chastota Eᵢ = N/2 = ${E}.`, visuals: [
      { kind: 'table', headers: ['Kategoriya', 'Kuzatilgan Oᵢ', 'Kutilgan Eᵢ', 'Oᵢ − Eᵢ', '(Oᵢ − Eᵢ)²/Eᵢ'], rows: [['0', n0, E, n0 - E, f(c0)], ['1', n1, E, n1 - E, f(c1)]] },
      { kind: 'formula', text: `χ² = ${f(c0)} + ${f(c1)} = ${f(chi)},  df = 2 − 1 = 1` },
      { kind: 'bars', title: 'Kuzatilgan chastotalar', bars: [{ label: '0', value: n0 }, { label: '1', value: n1 }], ref: { value: E, label: `E = ${E}` } },
      { kind: 'note', tone: chi <= chiCrit ? 'ok' : 'warn', text: `χ² = ${f(chi)} ${chi <= chiCrit ? '≤' : '>'} χ²kr(1; ${alpha}) = ${chiCrit}, p = ${f(pChi)} — H₀ ${chi <= chiCrit ? 'rad etilmaydi: balans qoniqarli ✓' : 'rad etiladi: balans buzilgan ✗'}` },
    ] });

    const Z = (n1 - n0) / Math.sqrt(N), pZ = erfc(Math.abs(Z) / Math.SQRT2);
    steps.push({ title: '0/1 balansi (Z statistikasi)', text: 'Har bir bit ±1 deb olinsa, ularning yig‘indisi S = n₁ − n₀ bo‘ladi. Katta N da S/√N standart normal taqsimotga yaqinlashadi.', visuals: [
      { kind: 'formula', text: `Z = (n₁ − n₀)/√N = (${n1} − ${n0})/√${N} = ${n1 - n0}/${f(Math.sqrt(N))} = ${f(Z)}` },
      { kind: 'formula', text: `Ikki tomonlama chegaralar: −${zCrit} < Z < ${zCrit},   p = erfc(|Z|/√2) = ${f(pZ)}` },
      { kind: 'formula', text: `Tekshiruv: Z² = ${f(Z * Z)} = χ²` },
      { kind: 'note', tone: Math.abs(Z) < zCrit ? 'ok' : 'warn', text: `|Z| = ${f(Math.abs(Z))} ${Math.abs(Z) < zCrit ? '<' : '≥'} ${zCrit} — ${Math.abs(Z) < zCrit ? 'normal taqsimot chegaralari ichida ✓' : 'chegaradan tashqarida ✗'}` },
    ] });

    const EV = (2 * n0 * n1) / N + 1;
    const DV = (2 * n0 * n1 * (2 * n0 * n1 - N)) / (N * N * (N - 1));
    const sV = Math.sqrt(DV);
    const lo = EV - zCrit * sV, hi = EV + zCrit * sV;
    const pi = n1 / N, tau = 2 / Math.sqrt(N);
    const runVis: Visual[] = [
      { kind: 'formula', text: `E(V) = 2·${n0}·${n1}/${N} + 1 = ${f(EV, 2)}` },
      { kind: 'formula', text: `D(V) = 2n₀n₁(2n₀n₁ − N)/(N²(N − 1)) = ${f(DV, 3)},  σ = ${f(sV, 3)}` },
      { kind: 'kv', items: [
        { label: 'V ning taxminiy qiymati', value: `≈ ${Math.round(EV)}`, hl: true },
        { label: `Ruxsat etilgan oraliq (${(1 - alpha) * 100}%)`, value: `${Math.ceil(lo)} … ${Math.floor(hi)}` },
        { label: 'NIST shart: |π − 1/2| < τ', value: `|${f(pi, 3)} − 0,5| = ${f(Math.abs(pi - 0.5), 3)} < ${f(tau, 4)} ${Math.abs(pi - 0.5) < tau ? '✓' : '✗'}` },
      ] },
    ];
    let vRes = 'kutilgan';
    if (val(v, 'V')) {
      const V = Number(val(v, 'V'));
      if (!Number.isInteger(V) || V < 1 || V > N) throw new Error(`V 1 dan ${N} gacha bo‘lsin`);
      const zv = (V - EV) / sV, pv = erfc(Math.abs(zv) / Math.SQRT2);
      runVis.push({ kind: 'formula', text: `Z_V = (V − E(V))/σ = (${V} − ${f(EV, 2)})/${f(sV, 3)} = ${f(zv)},  p = ${f(pv)}` });
      runVis.push({ kind: 'note', tone: Math.abs(zv) < zCrit ? 'ok' : 'warn', text: `|Z_V| ${Math.abs(zv) < zCrit ? '<' : '≥'} ${zCrit} — seriyalar testi ${pass(Math.abs(zv) < zCrit)}${zv < -zCrit ? ' (seriyalar juda kam: bitlar to‘planib qolgan)' : zv > zCrit ? ' (seriyalar juda ko‘p: bitlar tez almashmoqda)' : ''}` });
      vRes = Math.abs(zv) < zCrit ? 'o‘tdi' : 'o‘tmadi';
    } else {
      runVis.push({ kind: 'note', tone: 'info', text: `Haqiqiy ketma-ketlikda seriyalar soni V ≈ ${Math.round(EV)} atrofida va ${Math.ceil(lo)}…${Math.floor(hi)} oralig‘ida bo‘lishi kutiladi. Kuzatilgan V ni kiritsangiz, test natijasi hisoblanadi.` });
    }
    steps.push({ title: 'Seriyalar testi (Runs test)', text: 'Valda–Volfovits mezoni: n₀ va n₁ berilganda tasodifiy tartiblangan bitlardagi seriyalar soni V ning o‘rtacha qiymati va dispersiyasi.', visuals: runVis });

    steps.push({ title: 'Xulosa', visuals: [
      { kind: 'table', headers: ['Test', 'Statistika', 'Kritik qiymat', 'Natija'], rows: [
        ['χ² (df = 1)', f(chi), String(chiCrit), pass(chi <= chiCrit)],
        ['Z balansi', f(Z), `±${zCrit}`, pass(Math.abs(Z) < zCrit)],
        ['Seriyalar', val(v, 'V') ? val(v, 'V') : `E(V) ≈ ${f(EV, 1)}`, `${Math.ceil(lo)}…${Math.floor(hi)}`, val(v, 'V') ? vRes : 'V kiritilmagan'],
      ] },
      { kind: 'note', tone: 'info', text: `N = ${N} bitda 0 lar ${f((n0 / N) * 100, 1)}%, 1 lar ${f((n1 / N) * 100, 1)}%. ${chi <= chiCrit ? 'Bu farq tasodifiy tebranish chegarasida: ketma-ketlik balans bo‘yicha tasodifiydan farqlanmaydi.' : 'Bu farq tasodifiy tebranish bilan tushuntirilmaydi: generator 0 yoki 1 ga og‘gan.'}` },
    ] });

    return { steps, output: [
      { label: 'χ²', value: f(chi) }, { label: 'p (χ²)', value: f(pChi) }, { label: 'Z', value: f(Z) },
      { label: 'E(V)', value: f(EV, 2) }, { label: 'σ(V)', value: f(sV, 3) },
    ] };
  },
};

/* ======================= 3-topshiriq ======================= */
function human(sec: number): string {
  if (!isFinite(sec)) return '∞';
  const units: [number, string][] = [[31557600, 'yil'], [86400, 'kun'], [3600, 'soat'], [60, 'daqiqa'], [1, 'soniya']];
  if (sec < 1e-6) return `${(sec * 1e9).toPrecision(3)} ns`;
  if (sec < 1e-3) return `${(sec * 1e6).toPrecision(3)} µs`;
  if (sec < 1) return `${(sec * 1000).toPrecision(3)} ms`;
  if (sec > 31557600 * 1e6) return `${(sec / 31557600).toExponential(2)} yil`;
  for (const [s, u] of units) if (sec >= s) return `${Number((sec / s).toFixed(2)).toLocaleString('en-US').replace(/,/g, ' ')} ${u}`;
  return `${sec} soniya`;
}

export const keyEntropy: AlgorithmDef = {
  id: 'key-entropy', topic: 12, name: 'Amaliy №3: entropiya va brute-force',
  short: 'Kalitlar soni, Shannon va min-entropiya, brute-force vaqti',
  theory: [
    'Kalitning haqiqiy kuchi uning bit uzunligi bilan emas, balki entropiyasi bilan o‘lchanadi. 16 bitli maydonga faqat 0000–9999 raqamlari yozilsa, kalitlar soni 2¹⁶ emas, 10⁴ ta bo‘ladi.',
    'Shannon entropiyasi o‘rtacha noaniqlikni, min-entropiya esa eng yomon holatni — hujumchi birinchi urinishda topish ehtimolini baholaydi. Teng ehtimolli taqsimotda ikkalasi teng.',
  ],
  formulas: ['N = kᴸ', 'H = −Σ pᵢ·log₂ pᵢ = log₂ N', 'H∞ = −log₂ max pᵢ', 'Urinishlar (o‘rtacha) = (N + 1)/2', 't = urinishlar / R'],
  fields: [
    { key: 'bits', label: 'Kalit maydoni, bit', type: 'number', default: '16' },
    { key: 'k', label: 'Har bir belgi variantlari (alifbo)', type: 'number', default: '10' },
    { key: 'len', label: 'Belgilar soni', type: 'number', default: '4' },
    { key: 'R', label: 'Tezlik R, kalit/soniya', type: 'number', default: '1000' },
    { key: 'pmax', label: 'Eng mashhur kalit ehtimoli, % (ixtiyoriy)', type: 'text', default: '', hint: 'Masalan 1234 PIN-kodi uchun ~10%. Bo‘sh — barcha kalitlar teng ehtimolli' },
  ],
  examples: [
    { label: 'Slayd: 0000–9999', values: { bits: '16', k: '10', len: '4', R: '1000', pmax: '' } },
    { label: '“1234” 10% ehtimol', values: { bits: '16', k: '10', len: '4', R: '1000', pmax: '10' } },
    { label: '6 xonali PIN', values: { bits: '24', k: '10', len: '6', R: '1000', pmax: '' } },
  ],
  run(v) {
    const L = Number(val(v, 'bits')), k = Number(val(v, 'k')), len = Number(val(v, 'len')), R = Number(val(v, 'R'));
    if (![L, k, len].every((x) => Number.isInteger(x) && x > 0)) throw new Error('Bit, alifbo va belgilar soni musbat butun son bo‘lsin');
    if (!(R > 0)) throw new Error('R musbat son bo‘lsin');
    if (L > 1024) throw new Error('Kalit maydoni 1024 bitdan oshmasin');
    const N = k ** len, Nfull = 2 ** L;
    const steps: Step[] = [];
    const bitsPerSym = Math.log2(k);
    steps.push({ title: '1. Mumkin bo‘lgan kalitlar soni N', text: `Har bir belgi ${k} ta qiymatdan birini oladi, belgilar mustaqil. Ko‘paytirish qoidasi bo‘yicha:`, visuals: [
      { kind: 'formula', text: `N = ${k}^${len} = ${N.toLocaleString('en-US').replace(/,/g, ' ')}` },
      { kind: 'formula', text: `${len} ta belgi × ${Math.ceil(bitsPerSym)} bit = ${len * Math.ceil(bitsPerSym)} bit kerak (${L} bitli maydon ${len * Math.ceil(bitsPerSym) <= L ? 'yetarli ✓' : 'yetmaydi ✗'})` },
      { kind: 'note', tone: 'info', text: `${L} bitli maydonda 2^${L} = ${Nfull.toLocaleString('en-US').replace(/,/g, ' ')} ta kombinatsiya bo‘lishi mumkin edi, ammo ulardan faqat ${N.toLocaleString('en-US').replace(/,/g, ' ')} tasi (${f((N / Nfull) * 100, 2)}%) ishlatiladi.` },
    ] });

    const H = Math.log2(N);
    let pmax = 1 / N, Hs = H;
    const pIn = val(v, 'pmax');
    if (pIn) {
      const pp = Number(pIn.replace(',', '.')) / 100;
      if (!(pp > 0 && pp < 1)) throw new Error('Ehtimol 0 dan 100 gacha bo‘lsin');
      if (pp < 1 / N) throw new Error(`Eng mashhur kalit ehtimoli 1/N = ${f(100 / N, 6)}% dan kam bo‘lishi mumkin emas`);
      pmax = pp;
      const rest = (1 - pp) / (N - 1);
      Hs = -pp * Math.log2(pp) - (1 - pp) * Math.log2(rest);
    }
    steps.push({ title: '2. Shannon entropiyasi', text: pIn ? `Bir kalit ehtimoli ${pIn}%, qolgan ${N - 1} tasi teng ehtimolli deb olindi.` : 'Barcha kalitlar teng ehtimolli: pᵢ = 1/N.', visuals: [
      pIn
        ? { kind: 'formula', text: `H = −p·log₂p − (1 − p)·log₂((1 − p)/(N − 1)) = ${f(Hs)} bit` }
        : { kind: 'formula', text: `H = −Σ (1/N)·log₂(1/N) = log₂ ${N} = ${f(H)} bit` },
      { kind: 'formula', text: `Har bir belgi: log₂ ${k} = ${f(bitsPerSym)} bit,  ${len} × ${f(bitsPerSym)} = ${f(len * bitsPerSym)} bit` },
    ] });

    const Hmin = -Math.log2(pmax);
    steps.push({ title: '3. Min-entropiya', text: 'Hujumchi eng ehtimolli kalitdan boshlaydi. Min-entropiya uning birinchi urinishda muvaffaqiyat qozonish ehtimolini bildiradi.', visuals: [
      { kind: 'formula', text: `H∞ = −log₂ max pᵢ = −log₂ ${pIn ? f(pmax, 4) : `(1/${N})`} = ${f(Hmin)} bit` },
      { kind: 'note', tone: pIn ? 'warn' : 'ok', text: pIn ? `Min-entropiya ${f(Hmin, 2)} bit — Shannon entropiyasidan (${f(Hs, 2)}) ancha kam. Hujumchi har ${f(1 / pmax, 0)} ta foydalanuvchidan birining kalitini birinchi urinishda topadi.` : 'Teng ehtimolli taqsimotda H∞ = H. Bu entropiyaning eng yuqori mumkin bo‘lgan qiymati.' },
    ] });

    const avg = (N + 1) / 2, avgFull = (Nfull + 1) / 2;
    steps.push({ title: '4. O‘rtacha brute-force urinishlari', text: 'Kalit tasodifiy joylashgan bo‘lsa, hujumchi uni o‘rtacha ro‘yxatning yarmida topadi.', visuals: [
      { kind: 'formula', text: `Eng yaxshi holat: 1,   o‘rtacha: (N + 1)/2 = ${avg.toLocaleString('en-US').replace(/,/g, ' ')},   eng yomon: N = ${N.toLocaleString('en-US').replace(/,/g, ' ')}` },
    ] });

    steps.push({ title: '5. Kalitni topish vaqti', text: `Hujumchi soniyasiga R = ${R.toLocaleString('en-US').replace(/,/g, ' ')} ta kalitni tekshiradi.`, visuals: [
      { kind: 'table', headers: ['Holat', 'Urinishlar', 'Vaqt'], rows: [
        ['O‘rtacha', avg.toLocaleString('en-US').replace(/,/g, ' '), `${f(avg / R, 3)} s = ${human(avg / R)}`],
        ['Eng yomon', N.toLocaleString('en-US').replace(/,/g, ' '), `${f(N / R, 3)} s = ${human(N / R)}`],
      ], hlRows: [0] },
    ] });

    const ratio = Nfull / N;
    steps.push({ title: `6. To‘liq ${L} bitli tasodifiy kalit bilan farq`, visuals: [
      { kind: 'table', headers: ['Ko‘rsatkich', `${len} ta raqam (${k}^${len})`, `To‘liq ${L} bit`], rows: [
        ['Kalitlar soni', N.toLocaleString('en-US').replace(/,/g, ' '), Nfull.toLocaleString('en-US').replace(/,/g, ' ')],
        ['Shannon entropiyasi', `${f(Hs)} bit`, `${L} bit`],
        ['Min-entropiya', `${f(Hmin)} bit`, `${L} bit`],
        ['O‘rtacha urinishlar', avg.toLocaleString('en-US').replace(/,/g, ' '), avgFull.toLocaleString('en-US').replace(/,/g, ' ')],
        ['O‘rtacha vaqt', human(avg / R), human(avgFull / R)],
        ['Eng yomon vaqt', human(N / R), human(Nfull / R)],
      ] },
      ...(L <= 40 ? [{ kind: 'bars', title: 'Kalitlar soni', bars: [{ label: `${k}^${len}`, value: N }, { label: `2^${L}`, value: Nfull }] } as Visual] : []),
      { kind: 'note', tone: 'warn', text: `Cheklangan alifbo kalitlar sonini ${f(ratio, 2)} marta kamaytirdi va ${f(L - Hs, 2)} bit entropiya yo‘qotildi. Bit uzunligi bir xil bo‘lsa ham, kalit ${f(ratio, 2)} marta tezroq topiladi.` },
      { kind: 'table', caption: 'Taqqoslash uchun: soniyasiga 10¹² kalit tekshiruvchi hujumchi', headers: ['Kalit', 'Entropiya', 'O‘rtacha vaqt'], rows: [
        ['4 xonali PIN', '13,29 bit', human(5000.5 / 1e12)],
        ['8 belgili parol (62 belgi)', '47,63 bit', human((62 ** 8 / 2) / 1e12)],
        ['80 bit tasodifiy', '80 bit', human(2 ** 79 / 1e12)],
        ['AES-128 kaliti', '128 bit', human(2 ** 127 / 1e12)],
      ] },
    ] });

    return { steps, output: [
      { label: 'N', value: N.toLocaleString('en-US').replace(/,/g, ' ') }, { label: 'H (Shannon)', value: `${f(Hs)} bit` }, { label: 'H∞', value: `${f(Hmin)} bit` },
      { label: 'O‘rtacha urinish', value: avg.toLocaleString('en-US').replace(/,/g, ' ') }, { label: 'O‘rtacha vaqt', value: human(avg / R) }, { label: `2^${L} bilan nisbat`, value: `${f(ratio, 2)}×` },
    ] };
  },
};

/* ======================= 4-topshiriq ======================= */
function randomBits(n: number): number[] {
  const bytes = new Uint8Array(Math.ceil(n / 8));
  for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
  const out: number[] = [];
  for (const b of bytes) for (let k = 7; k >= 0; k--) out.push((b >> k) & 1);
  return out.slice(0, n);
}

export const nistTests: AlgorithmDef = {
  id: 'nist-tests', topic: 12, name: 'Amaliy №4: NIST testlari',
  short: 'Frequency, Runs, Serial, ApEn va DFT testlari (NIST SP 800-22)',
  theory: [
    'NIST SP 800-22 to‘plami tasodifiy sonlar generatorlarini tekshirish uchun 15 ta testdan iborat. Bu yerda ulardan beshtasi bajariladi.',
    'Har bir test p-value qaytaradi: H₀ (ketma-ketlik tasodifiy) to‘g‘ri bo‘lganda kuzatilgandek yoki undan ham chetga chiqqan natija olish ehtimoli. p-value > α (odatda 0,01) bo‘lsa, test o‘tgan hisoblanadi.',
    'Bitlar brauzerning kriptografik generatori crypto.getRandomValues bilan olinadi — u Python dagi secrets va os.urandom bilan bir xil operatsion tizim manbaidan foydalanadi.',
    'Barcha testlardan o‘tish kalit xavfsiz ekanini kafolatlamaydi: masalan, ma’lum bir algoritm bilan yaratilgan, ammo boshlang‘ich qiymati oshkor bo‘lgan ketma-ketlik ham testlardan o‘tadi.',
  ],
  formulas: [
    'Frequency: s = |Σ(2εᵢ − 1)|/√n,  p = erfc(s/√2)',
    'Runs: p = erfc(|V − 2nπ(1−π)| / (2√(2n)·π(1−π)))',
    'Serial: ∇ψ²ₘ = ψ²ₘ − ψ²ₘ₋₁,  p₁ = igamc(2^(m−2), ∇ψ²ₘ/2)',
    'ApEn = φ(m) − φ(m+1),  χ² = 2n(ln 2 − ApEn)',
    'DFT: T = √(n·ln 20),  d = (N₁ − N₀)/√(0,95·0,05·n/4)',
  ],
  fields: [
    { key: 'src', label: 'Manba', type: 'select', default: 'random', options: [{ value: 'random', label: 'Tasodifiy (crypto.getRandomValues)' }, { value: 'input', label: 'O‘zim kiritaman' }, { value: 'lcg', label: 'Zaif generator (LCG, kichik bitlar)' }] },
    { key: 'n', label: 'Bitlar soni n', type: 'number', default: '10000', hint: '1000 … 200000' },
    { key: 'bits', label: 'Bitlar (manba “O‘zim kiritaman” bo‘lsa)', type: 'textarea', default: '' },
    { key: 'm', label: 'Serial testi uchun m', type: 'number', default: '2' },
    { key: 'ma', label: 'ApEn testi uchun m', type: 'number', default: '2' },
    { key: 'alpha', label: 'α', type: 'select', default: '0.01', options: [{ value: '0.01', label: '0,01' }, { value: '0.05', label: '0,05' }] },
  ],
  examples: [
    { label: 'Yangi tasodifiy 10 000 bit', values: { src: 'random', n: '10000' } },
    { label: 'Zaif LCG generatori', values: { src: 'lcg', n: '10000' } },
    { label: 'π ning 100 biti (NIST misoli)', values: { src: 'input', bits: '1100100100001111110110101010001000100001011010001100001000110100110001001100011001100010100010111000' } },
  ],
  run(v) {
    const src = val(v, 'src') || 'random';
    const alpha = Number(val(v, 'alpha') || '0.01');
    let e: number[];
    let srcText: string;
    if (src === 'input') {
      e = parseBits(val(v, 'bits'), 'Bitlar');
      srcText = 'foydalanuvchi kiritgan ketma-ketlik';
    } else {
      const n = Number(val(v, 'n'));
      if (!Number.isInteger(n) || n < 100 || n > 200000) throw new Error('n 100 dan 200 000 gacha bo‘lsin');
      if (src === 'lcg') {
        // x ← (a·x + c) mod 2³², har bir chiqishning eng kichik biti olinadi — bu bit davri juda qisqa
        let x = 12345;
        e = [];
        for (let i = 0; i < n; i++) { x = (Math.imul(1103515245, x) + 12345) >>> 0; e.push(x & 1); }
        srcText = 'LCG xₖ₊₁ = (1103515245·xₖ + 12345) mod 2³², eng kichik bit';
      } else {
        e = randomBits(n);
        srcText = 'crypto.getRandomValues (operatsion tizimning kriptografik generatori)';
      }
    }
    const n = e.length;
    if (n < 8) throw new Error('Kamida 8 bit kerak');
    const m = Number(val(v, 'm') || '2'), ma = Number(val(v, 'ma') || '2');
    const lg = Math.floor(Math.log2(n));
    if (!Number.isInteger(m) || m < 2 || m > 16) throw new Error('Serial testi uchun m 2…16 oralig‘ida bo‘lsin');
    if (!Number.isInteger(ma) || ma < 1 || ma > 14) throw new Error('ApEn uchun m 1…14 oralig‘ida bo‘lsin');
    const steps: Step[] = [];
    const ok = (p: number) => p > alpha;

    const ones = e.reduce((s, b) => s + b, 0);
    const shown = e.slice(0, 128).join('');
    steps.push({ title: 'Bitlar ketma-ketligi', text: `Manba: ${srcText}.`, visuals: [
      { kind: 'bits', rows: shown.match(/.{1,64}/g)!.map((r, i) => ({ label: `${i * 64 + 1}–${i * 64 + r.length}`, bits: r.replace(/(.{8})/g, '$1 ').trim() })) },
      { kind: 'kv', items: [{ label: 'n', value: n.toLocaleString('en-US').replace(/,/g, ' ') }, { label: 'Birlar', value: `${ones} (${f((ones / n) * 100, 2)}%)` }, { label: 'Nollar', value: `${n - ones}` }] },
      ...(n < 1000 ? [{ kind: 'note', tone: 'warn', text: `n = ${n}: NIST testlar uchun n ≥ 100, DFT uchun n ≥ 1000 tavsiya etadi. Natijalar taxminiy.` } as Visual] : []),
    ] });

    const fr = nistFrequency(e);
    steps.push({ title: '1. Frequency (monobit) testi', text: 'Bitlar ±1 ga o‘tkaziladi va yig‘iladi. Tasodifiy ketma-ketlikda yig‘indi nolga yaqin bo‘ladi.', visuals: [
      { kind: 'formula', text: `Sₙ = Σ(2εᵢ − 1) = ${fr.stat['S']},   s_obs = |Sₙ|/√n = ${f(fr.stat['sObs'], 6)}` },
      { kind: 'formula', text: `p-value = erfc(s_obs/√2) = ${f(fr.p, 6)}` },
      { kind: 'note', tone: ok(fr.p) ? 'ok' : 'warn', text: `p = ${f(fr.p, 6)} ${ok(fr.p) ? '>' : '≤'} α = ${alpha} — ${pass(ok(fr.p))}` },
    ] });

    const ru = nistRuns(e);
    steps.push({ title: '2. Runs testi', text: 'Seriyalar soni V hisoblanadi. Old shart: birlar ulushi π yarimdan juda uzoq bo‘lmasligi kerak.', visuals: [
      { kind: 'formula', text: `π = ${f(ru.stat['pi'], 6)},   τ = 2/√n = ${f(ru.stat['tau'], 6)},   |π − 1/2| ${ru.stat['applicable'] ? '<' : '≥'} τ` },
      ...(ru.stat['applicable']
        ? [{ kind: 'formula', text: `Vₙ(obs) = ${ru.stat['V']},   2nπ(1 − π) = ${f(2 * n * ru.stat['pi'] * (1 - ru.stat['pi']), 2)},   p-value = ${f(ru.p, 6)}` } as Visual]
        : [{ kind: 'note', tone: 'warn', text: 'Old shart bajarilmadi: frequency testi o‘tmagani uchun runs testi o‘tkazilmaydi (p = 0).' } as Visual]),
      { kind: 'note', tone: ok(ru.p) ? 'ok' : 'warn', text: `p = ${f(ru.p, 6)} — ${pass(ok(ru.p))}` },
    ] });

    const se = nistSerial(e, m);
    const serVis: Visual[] = [];
    if (m <= 4) {
      const cm = blockCounts(e, m);
      serVis.push({ kind: 'bars', title: `${m} bitli bloklar chastotasi (halqasimon, n = ${n})`, bars: cm.map((c, i) => ({ label: i.toString(2).padStart(m, '0'), value: c })), ref: { value: n / 2 ** m, label: `kutilgan ${f(n / 2 ** m, 1)}` } });
    }
    if (m >= lg - 2) serVis.push({ kind: 'note', tone: 'warn', text: `NIST talabi: m < ⌊log₂ n⌋ − 2 = ${lg - 2}` });
    steps.push({ title: `3. Serial testi (m = ${m})`, text: `Barcha ${2 ** m} ta ${m} bitli blok bir xil chastotada uchrashi kerak. Ketma-ketlik boshidan ${m - 1} bit oxiriga ulanadi.`, visuals: [
      ...serVis,
      { kind: 'formula', text: `ψ²ₘ = ${f(se.stat['psi_m'], 4)},   ψ²ₘ₋₁ = ${f(se.stat['psi_m1'], 4)},   ψ²ₘ₋₂ = ${f(se.stat['psi_m2'], 4)}` },
      { kind: 'formula', text: `∇ψ² = ${f(se.stat['del1'], 4)},  ∇²ψ² = ${f(se.stat['del2'], 4)},   p₁ = ${f(se.p, 6)},  p₂ = ${f(se.p2!, 6)}` },
      { kind: 'note', tone: ok(se.p) && ok(se.p2!) ? 'ok' : 'warn', text: `p₁ va p₂ ikkalasi α dan katta bo‘lishi kerak — ${pass(ok(se.p) && ok(se.p2!))}` },
    ] });

    const ap = nistApEn(e, ma);
    steps.push({ title: `4. Approximate Entropy testi (m = ${ma})`, text: `Uzunligi m va m + 1 bo‘lgan bloklar chastotalari solishtiriladi. Tasodifiy ketma-ketlikda ApEn ln 2 ≈ 0,693147 ga yaqin.`, visuals: [
      { kind: 'formula', text: `φ(${ma}) = ${f(ap.stat['phi_m'], 6)},   φ(${ma + 1}) = ${f(ap.stat['phi_m1'], 6)},   ApEn = ${f(ap.stat['apen'], 6)}` },
      { kind: 'formula', text: `χ² = 2n(ln 2 − ApEn) = ${f(ap.stat['chi2'], 4)},   p-value = igamc(2^(m−1), χ²/2) = ${f(ap.p, 6)}` },
      ...(ma >= lg - 5 ? [{ kind: 'note', tone: 'warn', text: `NIST talabi: m < ⌊log₂ n⌋ − 5 = ${lg - 5}` } as Visual] : []),
      { kind: 'note', tone: ok(ap.p) ? 'ok' : 'warn', text: `p = ${f(ap.p, 6)} — ${pass(ok(ap.p))}` },
    ] });

    const df = nistDft(e);
    steps.push({ title: '5. DFT (spektral) testi', text: 'Diskret Furye almashtirishida davriy qoliplar baland cho‘qqilar hosil qiladi. Tasodifiy ketma-ketlikda cho‘qqilarning 95% i T chegarasidan past bo‘ladi.', visuals: [
      { kind: 'formula', text: `T = √(n·ln 20) = ${f(df.T, 4)},   N₀ = 0,95·n/2 = ${f(df.stat['N0'], 2)},   N₁ = ${df.stat['N1']}` },
      { kind: 'bars', title: 'T dan past cho‘qqilar soni', bars: [{ label: 'Kutilgan N₀', value: Math.round(df.stat['N0']) }, { label: 'Kuzatilgan N₁', value: df.stat['N1'], hl: true }] },
      { kind: 'formula', text: `d = (N₁ − N₀)/√(0,95·0,05·n/4) = ${f(df.stat['d'], 4)},   p-value = erfc(|d|/√2) = ${f(df.p, 6)}` },
      ...(n < 1000 ? [{ kind: 'note', tone: 'warn', text: 'DFT testi uchun n ≥ 1000 tavsiya etiladi.' } as Visual] : []),
      { kind: 'note', tone: ok(df.p) ? 'ok' : 'warn', text: `p = ${f(df.p, 6)} — ${pass(ok(df.p))}` },
    ] });

    const res: [string, number][] = [['Frequency', fr.p], ['Runs', ru.p], ['Serial p₁', se.p], ['Serial p₂', se.p2!], ['ApEn', ap.p], ['DFT', df.p]];
    const passed = res.filter((r) => ok(r[1])).length;
    steps.push({ title: 'Natijalar jadvali', visuals: [
      { kind: 'table', headers: ['Test', 'p-value', `p > ${alpha}?`], rows: res.map(([t, p]) => [t, f(p, 6), pass(ok(p))]), hlRows: res.map((r, i) => (ok(r[1]) ? -1 : i)).filter((i) => i >= 0) },
      { kind: 'bars', title: 'p-value qiymatlari', bars: res.map(([t, p]) => ({ label: t, value: Number(p.toFixed(4)), hl: !ok(p) })), ref: { value: alpha, label: `α = ${alpha}` } },
      { kind: 'note', tone: passed === res.length ? 'ok' : 'warn', text: `${res.length} ta p-value dan ${passed} tasi α dan katta. ${passed === res.length ? 'Ketma-ketlik tanlangan testlar bo‘yicha tasodifiydan farqlanmaydi.' : 'Ketma-ketlikda tasodifiylikdan chetlanish aniqlandi: bunday manbadan kalit yaratish mumkin emas.'}` },
      { kind: 'note', tone: 'info', text: 'Eslatma: tasodifiy ketma-ketlik ham har bir testda α ehtimol bilan tasodifan o‘tmay qolishi mumkin. Shuning uchun NIST bir nechta ketma-ketlikni tekshirib, o‘tganlar ulushini baholaydi. Testlardan o‘tish kalitning mutlaq xavfsizligini kafolatlamaydi.' },
    ] });

    steps.push({ title: 'Python dasturi', text: 'Xuddi shu testlar Python da standart kutubxona bilan. Bitlar secrets.token_bytes (os.urandom) orqali olinadi.', visuals: [
      { kind: 'code', lang: 'Python 3', text: NIST_PY },
    ] });

    return { steps, output: [
      { label: 'n', value: n.toLocaleString('en-US').replace(/,/g, ' ') }, ...res.map(([t, p]) => ({ label: t, value: f(p, 6) })), { label: 'O‘tgan', value: `${passed} / ${res.length}` },
    ] };
  },
};

export const T12 = [bitStats, statTests, keyEntropy, nistTests];
