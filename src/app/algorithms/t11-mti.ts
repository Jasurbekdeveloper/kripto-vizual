import { AlgorithmDef, Step } from '../core/models';
import { isPrime, mod, modPow, utf8, val } from '../core/util';
import { sha256 } from './t6-sha';

/* ---------------------------------------------------------------
 * 11-MAVZU: MTI/A0 kalit kelishish protokoli
 * (Matsumoto, Takashima, Imai, 1986)
 *   Uzoq muddatli kalitlar: y_A = g^x_A, y_B = g^x_B
 *   Seans: z_A = g^a, z_B = g^b
 *   K_A = z_B^x_A · y_B^a,  K_B = z_A^x_B · y_A^b  =  g^(b·x_A + a·x_B)
 * ------------------------------------------------------------- */

function factorize(n: bigint): bigint[] {
  const out: bigint[] = [];
  for (let d = 2n; d * d <= n; d++) {
    if (d > 2_000_000n) break;
    if (n % d === 0n) { out.push(d); while (n % d === 0n) n /= d; }
  }
  if (n > 1n) out.push(n);
  return out;
}

const num = (v: Record<string, string>, k: string, name: string): bigint => {
  const s = val(v, k);
  if (!/^\d+$/.test(s)) throw new Error(`${name}: musbat butun son kiriting`);
  return BigInt(s);
};

export const mtiA0: AlgorithmDef = {
  id: 'mti-a0', topic: 11, name: 'MTI/A0 kalit kelishish protokoli',
  short: 'K = z_B^x_A · y_B^a = z_A^x_B · y_A^b = g^(b·x_A + a·x_B) mod p',
  theory: [
    'MTI/A0 (T. Matsumoto, Y. Takashima, H. Imai, 1986) — Diffie–Hellman protokolining autentifikatsiyalangan varianti. Har bir tomonning sertifikatlangan uzoq muddatli kaliti bor va u har bir seansda yangi tasodifiy kalit bilan birlashtiriladi.',
    'Natijada umumiy kalitni faqat maxfiy x_A yoki x_B egasi hisoblay oladi. Bu yashirin autentifikatsiya: tomonlar bir-birini kalitni ishlatish jarayonida tasdiqlaydi, qo‘shimcha imzo yoki xabar kerak emas.',
    'Protokol ikkita xabardan iborat va oddiy DH dagi “o‘rtadagi odam” hujumiga bardoshli. Ammo kalitni tasdiqlash (key confirmation) va to‘liq oldinga maxfiylik (PFS) yo‘q — bu sahifaning oxirgi qadamlarida ko‘rsatilgan.',
  ],
  formulas: ['y_A = g^x_A, y_B = g^x_B (sertifikat)', 'z_A = g^a, z_B = g^b (seans xabarlari)', 'K_A = z_B^x_A · y_B^a mod p', 'K_B = z_A^x_B · y_A^b mod p', 'K = g^(b·x_A + a·x_B) mod p'],
  fields: [
    { key: 'p', label: 'p (tub son)', type: 'number', default: '467' },
    { key: 'g', label: 'g (generator)', type: 'number', default: '2' },
    { key: 'xa', label: 'Alisa: uzoq muddatli x_A', type: 'number', default: '127' },
    { key: 'xb', label: 'Bob: uzoq muddatli x_B', type: 'number', default: '228' },
    { key: 'a', label: 'Alisa: seans kaliti a', type: 'number', default: '57' },
    { key: 'b', label: 'Bob: seans kaliti b', type: 'number', default: '313' },
    { key: 'm', label: 'Mallori: o‘z soni m (hujum uchun)', type: 'number', default: '99' },
  ],
  examples: [
    { label: 'p = 467, g = 2', values: { p: '467', g: '2', xa: '127', xb: '228', a: '57', b: '313', m: '99' } },
    { label: 'p = 23, g = 5 (qo‘lda tekshirish uchun)', values: { p: '23', g: '5', xa: '6', xb: '15', a: '3', b: '7', m: '4' } },
    { label: 'p = 2579, g = 2', values: { p: '2579', g: '2', xa: '765', xb: '1009', a: '853', b: '1517', m: '41' } },
  ],
  run(v) {
    const p = num(v, 'p', 'p'), g = num(v, 'g', 'g');
    const xa = num(v, 'xa', 'x_A'), xb = num(v, 'xb', 'x_B'), a = num(v, 'a', 'a'), b = num(v, 'b', 'b'), m = num(v, 'm', 'm');
    if (p < 5n || !isPrime(p)) throw new Error(`p = ${p} tub son emas (p ≥ 5 bo‘lsin)`);
    if (g < 2n || g >= p - 1n) throw new Error(`g 2 dan ${p - 2n} gacha bo‘lsin`);
    for (const [x, n] of [[xa, 'x_A'], [xb, 'x_B'], [a, 'a'], [b, 'b'], [m, 'm']] as [bigint, string][]) {
      if (x < 1n || x > p - 2n) throw new Error(`${n} 1 dan ${p - 2n} gacha bo‘lsin`);
    }
    const P = (x: bigint, e: bigint) => modPow(x, e, p);
    const steps: Step[] = [];
    const A = 'Alisa', B = 'Bob';

    // 1. parametrlar
    const fac = factorize(p - 1n);
    const checks = fac.map((q) => [q, P(g, (p - 1n) / q)] as const);
    const gen = checks.every(([, r]) => r !== 1n);
    steps.push({ title: 'Ochiq parametrlar', text: 'Barcha foydalanuvchilar uchun umumiy p va g. g generator bo‘lishi uchun p − 1 ning har bir tub bo‘luvchisi q da g^((p−1)/q) ≠ 1 bo‘lishi kerak.', visuals: [
      { kind: 'formula', text: `p = ${p} — tub son ✓,   p − 1 = ${p - 1n}, tub bo‘luvchilari: ${fac.join(', ')}` },
      { kind: 'table', headers: ['q', '(p−1)/q', `g^((p−1)/q) mod ${p}`, 'Natija'], rows: checks.map(([q, r]) => [String(q), String((p - 1n) / q), String(r), r === 1n ? '= 1 ✗' : '≠ 1 ✓']) },
      { kind: 'note', tone: gen ? 'ok' : 'warn', text: gen ? `g = ${g} — Z*_${p} guruhining generatori, uning darajalari barcha ${p - 1n} ta elementni beradi.` : `g = ${g} generator emas: u kichikroq guruh hosil qiladi. Protokol ishlaydi, ammo kalitlar soni kamayadi.` },
    ] });

    // 2. uzoq muddatli kalitlar
    const ya = P(g, xa), yb = P(g, xb);
    steps.push({ title: 'Uzoq muddatli kalitlar va sertifikatlar', text: 'Har bir tomon bir marta maxfiy kalit tanlaydi. Ochiq kalit ishonchli markaz (CA) tomonidan sertifikatlanadi va oldindan almashiladi.', visuals: [
      { kind: 'seq', actors: [A, B], rows: [
        { type: 'note', at: 0, text: `x_A = ${xa} (maxfiy)`, tone: 'secret' },
        { type: 'note', at: 1, text: `x_B = ${xb} (maxfiy)`, tone: 'secret' },
        { type: 'note', at: 0, text: `y_A = ${g}^${xa} mod ${p} = ${ya}` },
        { type: 'note', at: 1, text: `y_B = ${g}^${xb} mod ${p} = ${yb}` },
        { type: 'msg', from: 0, to: 1, label: `sertifikat: y_A = ${ya}` },
        { type: 'msg', from: 1, to: 0, label: `sertifikat: y_B = ${yb}` },
      ] },
      { kind: 'note', tone: 'info', text: 'Sertifikat y_A haqiqatan Alisaga tegishli ekanini kafolatlaydi. MTI/A0 ning autentifikatsiyasi aynan shunga tayanadi.' },
    ] });

    // 3-4. seans xabarlari
    const za = P(g, a), zb = P(g, b);
    steps.push({ title: 'Seans xabarlari', text: 'Har bir seansda tomonlar yangi tasodifiy son tanlab, uning darajasini ochiq kanal orqali yuboradi. Bu oddiy Diffie–Hellman xabarlari bilan bir xil.', visuals: [
      { kind: 'seq', actors: [A, B], rows: [
        { type: 'note', at: 0, text: `a = ${a} tanlaydi`, tone: 'secret' },
        { type: 'note', at: 0, text: `z_A = ${g}^${a} mod ${p} = ${za}` },
        { type: 'msg', from: 0, to: 1, label: `z_A = ${za}`, sub: 'ochiq kanal' },
        { type: 'note', at: 1, text: `b = ${b} tanlaydi`, tone: 'secret' },
        { type: 'note', at: 1, text: `z_B = ${g}^${b} mod ${p} = ${zb}` },
        { type: 'msg', from: 1, to: 0, label: `z_B = ${zb}`, sub: 'ochiq kanal' },
      ] },
    ] });

    // 5. Alisa kaliti
    const ka1 = P(zb, xa), ka2 = P(yb, a), KA = mod(ka1 * ka2, p);
    steps.push({ title: 'Alisa kalitni hisoblaydi', text: 'Alisa Bobning seans xabarini o‘zining uzoq muddatli kaliti bilan, Bobning ochiq kalitini esa o‘zining seans kaliti bilan darajaga ko‘taradi.', visuals: [
      { kind: 'formula', text: `z_B^x_A = ${zb}^${xa} mod ${p} = ${ka1}` },
      { kind: 'formula', text: `y_B^a = ${yb}^${a} mod ${p} = ${ka2}` },
      { kind: 'formula', text: `K_A = ${ka1} · ${ka2} mod ${p} = ${ka1 * ka2} mod ${p} = ${KA}` },
    ] });

    // 6. Bob kaliti
    const kb1 = P(za, xb), kb2 = P(ya, b), KB = mod(kb1 * kb2, p);
    steps.push({ title: 'Bob kalitni hisoblaydi', text: 'Bob ham xuddi shunday, lekin rollar almashgan holda hisoblaydi.', visuals: [
      { kind: 'formula', text: `z_A^x_B = ${za}^${xb} mod ${p} = ${kb1}` },
      { kind: 'formula', text: `y_A^b = ${ya}^${b} mod ${p} = ${kb2}` },
      { kind: 'formula', text: `K_B = ${kb1} · ${kb2} mod ${p} = ${kb1 * kb2} mod ${p} = ${KB}` },
      { kind: 'note', tone: KA === KB ? 'ok' : 'warn', text: KA === KB ? `K_A = K_B = ${KA} — umumiy kalit kelishildi ✓` : 'Kalitlar mos kelmadi' },
    ] });

    // 7. isbot
    const exp = mod(b * xa + a * xb, p - 1n);
    steps.push({ title: 'Nima uchun kalitlar teng?', text: 'Ikkala ko‘paytmaning har bir qismini g ning darajasi sifatida yozamiz:', visuals: [
      { kind: 'formula', text: 'K_A = (g^b)^x_A · (g^x_B)^a = g^(b·x_A) · g^(a·x_B) = g^(b·x_A + a·x_B)' },
      { kind: 'formula', text: 'K_B = (g^a)^x_B · (g^x_A)^b = g^(a·x_B) · g^(b·x_A) = g^(b·x_A + a·x_B)' },
      { kind: 'formula', text: `b·x_A + a·x_B = ${b}·${xa} + ${a}·${xb} = ${b * xa + a * xb} ≡ ${exp} (mod ${p - 1n}),   ${g}^${exp} mod ${p} = ${P(g, exp)}` },
      { kind: 'note', tone: 'info', text: 'Kalit to‘rtta sirdan ikkitasiga bog‘liq: har bir tomon bittasini biladi. Ochiq kanalni tinglovchi z_A, z_B, y_A, y_B ni ko‘radi, lekin x_A, x_B, a, b dan birortasini bilmaydi.' },
    ] });

    // 8. seans kaliti
    const keyHex = sha256(utf8(String(KA)));
    steps.push({ title: 'Seans kalitini olish', text: 'Guruh elementi K bevosita shifr kaliti sifatida ishlatilmaydi: undan kalit hosil qilish funksiyasi (KDF) yordamida bir xil uzunlikdagi bitlar olinadi.', visuals: [
      { kind: 'kv', items: [
        { label: 'K', value: String(KA) },
        { label: 'SHA-256(K)', value: keyHex },
        { label: 'AES-128 kaliti (birinchi 16 bayt)', value: keyHex.slice(0, 32), hl: true },
      ] },
    ] });

    // 9. to'liq sxema
    steps.push({ title: 'Protokolning to‘liq sxemasi', visuals: [
      { kind: 'seq', actors: [A, B], rows: [
        { type: 'note', at: 0, text: `maxfiy: x_A = ${xa}, a = ${a}`, tone: 'secret' },
        { type: 'note', at: 1, text: `maxfiy: x_B = ${xb}, b = ${b}`, tone: 'secret' },
        { type: 'msg', from: 0, to: 1, label: `z_A = g^a = ${za}` },
        { type: 'msg', from: 1, to: 0, label: `z_B = g^b = ${zb}` },
        { type: 'note', at: 0, text: `K = z_B^x_A · y_B^a = ${KA}`, tone: 'ok' },
        { type: 'note', at: 1, text: `K = z_A^x_B · y_A^b = ${KB}`, tone: 'ok' },
      ] },
    ] });

    // 10. MITM hujumi
    const zm = P(g, m);
    const kbFake = mod(P(zm, xb) * P(ya, b), p);
    const kaFake = mod(P(zm, xa) * P(yb, a), p);
    const malB = P(yb, m), malA = P(ya, m);
    const dhMal = P(zb, m);
    steps.push({ title: 'Hujum: o‘rtadagi odam (Mallori)', text: `Mallori ikkala xabarni ushlab, o‘rniga z_M = g^m = ${g}^${m} mod ${p} = ${zm} yuboradi. Oddiy DH da u ikkala tomon bilan alohida kalit kelishib, barcha trafikni o‘qiy olardi.`, visuals: [
      { kind: 'seq', actors: [A, 'Mallori', B], rows: [
        { type: 'msg', from: 0, to: 1, label: `z_A = ${za}`, tone: 'warn' },
        { type: 'msg', from: 1, to: 2, label: `z_M = ${zm}`, sub: 'soxta', tone: 'warn' },
        { type: 'msg', from: 2, to: 1, label: `z_B = ${zb}`, tone: 'warn' },
        { type: 'msg', from: 1, to: 0, label: `z_M = ${zm}`, sub: 'soxta', tone: 'warn' },
        { type: 'note', at: 2, text: `K_B = z_M^x_B · y_A^b = ${kbFake}` },
        { type: 'note', at: 1, text: `bilgani: y_B^m = ${malB}, lekin y_A^b = ?`, tone: 'secret' },
        { type: 'note', at: 0, text: `K_A = z_M^x_A · y_B^a = ${kaFake}` },
      ] },
      { kind: 'table', headers: ['Kalit qismi', 'Mallori hisoblay oladimi?', 'Sababi'], rows: [
        ['z_M^x_B = y_B^m', 'ha', `m ni biladi: ${yb}^${m} mod ${p} = ${malB}`],
        ['y_A^b = g^(x_A·b)', 'yo‘q', 'x_A yoki b kerak — diskret logarifm masalasi'],
        ['z_M^x_A = y_A^m', 'ha', `${ya}^${m} mod ${p} = ${malA}`],
        ['y_B^a = g^(x_B·a)', 'yo‘q', 'x_B yoki a kerak'],
      ] },
      { kind: 'note', tone: 'ok', text: `Oddiy DH da Mallori Bob bilan K = z_B^m = ${dhMal} kalitini kelishib olgan bo‘lardi. MTI/A0 da esa K_B ni hisoblash uchun unga y_A^b yetishmaydi: hujum muvaffaqiyatsiz ✓` },
      { kind: 'note', tone: 'info', text: `Alisa (${kaFake}) va Bob (${kbFake}) turli kalit oldi. Bu birinchi shifrlangan xabardayoq aniqlanadi, ammo protokolning o‘zida kalitni tasdiqlash bosqichi yo‘q.` },
    ] });

    // 11. PFS
    const leaked = mod(P(zb, xa) * P(za, xb), p);
    steps.push({ title: 'Cheklov: to‘liq oldinga maxfiylik yo‘q', text: 'Faraz qilaylik, keyinchalik ikkala uzoq muddatli kalit x_A va x_B oshkor bo‘ldi. Hujumchi oldin yozib olgan z_A va z_B dan o‘tgan seans kalitini tiklay oladimi?', visuals: [
      { kind: 'formula', text: `y_B^a = (g^x_B)^a = (g^a)^x_B = z_A^x_B — a ni bilish shart emas` },
      { kind: 'formula', text: `K = z_B^x_A · z_A^x_B = ${zb}^${xa} · ${za}^${xb} mod ${p} = ${leaked}` },
      { kind: 'note', tone: leaked === KA ? 'warn' : 'ok', text: leaked === KA ? `Tiklangan kalit ${leaked} = K. Ikkala uzoq muddatli kalit oshkor bo‘lsa, barcha o‘tgan seanslar ochiladi. Bitta kalit oshkor bo‘lishi esa yetarli emas.` : 'Kalit tiklanmadi.' },
      { kind: 'table', headers: ['Xususiyat', 'Oddiy DH', 'MTI/A0'], rows: [
        ['Xabarlar soni', '2', '2'],
        ['Yashirin autentifikatsiya', 'yo‘q', 'bor (sertifikat orqali)'],
        ['O‘rtadagi odam hujumi', 'zaif', 'bardoshli'],
        ['Kalitni tasdiqlash', 'yo‘q', 'yo‘q'],
        ['Oldinga maxfiylik (PFS)', 'bor (kalitlar bir martalik)', 'to‘liq emas'],
      ] },
    ] });

    return { steps, output: [
      { label: 'y_A / y_B', value: `${ya} / ${yb}` }, { label: 'z_A / z_B', value: `${za} / ${zb}` },
      { label: 'K_A', value: String(KA) }, { label: 'K_B', value: String(KB) }, { label: 'AES-128 kaliti', value: keyHex.slice(0, 32) },
    ] };
  },
};

export const TMTI = [mtiA0];

