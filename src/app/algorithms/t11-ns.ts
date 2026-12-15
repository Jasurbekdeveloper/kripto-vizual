import { AlgorithmDef, SeqRow, Step, Visual } from '../core/models';
import { modInv, modPow, utf8, val } from '../core/util';
import { sha256 } from './t6-sha';

/* ---------------------------------------------------------------
 * 11-MAVZU: Needham–Schroeder protokollari (R. Needham, M. Schroeder, 1978)
 *   Ochiq kalitli:  1) A→B {N_A, A}pk_B   2) B→A {N_A, N_B}pk_A   3) A→B {N_B}pk_B
 *     Lowe hujumi (1995) va Needham–Schroeder–Lowe tuzatmasi: 2) {N_A, N_B, B}pk_A
 *   Simmetrik (server T bilan): 5 ta xabar, Denning–Sacco takroriy yuborish hujumi
 * ------------------------------------------------------------- */

/** O'quv RSA kalitlari: tuplamdagi har bir son alohida shifrlanadi */
interface Rsa { name: string; p: bigint; q: bigint; n: bigint; e: bigint; d: bigint }
const mk = (name: string, p: bigint, q: bigint, e = 17n): Rsa => ({ name, p, q, n: p * q, e, d: modInv(e, (p - 1n) * (q - 1n)) });
const KEYS = { A: mk('Alisa', 61n, 53n), B: mk('Bob', 67n, 71n), M: mk('Mallori', 59n, 47n) };
/** Ismlar ASCII kodi bilan sonlarga aylanadi: A = 65, B = 66, M = 77 */
const ID = { A: 65n, B: 66n, M: 77n } as const;
const NAME: Record<string, string> = { '65': 'A', '66': 'B', '77': 'M' };

const enc = (k: Rsa, xs: bigint[]): bigint[] => xs.map((x) => modPow(x, k.e, k.n));
const dec = (k: Rsa, cs: bigint[]): bigint[] => cs.map((c) => modPow(c, k.d, k.n));
const show = (xs: bigint[]) => `(${xs.join(', ')})`;
const label = (xs: bigint[]) => xs.map((x) => NAME[String(x)] ?? String(x)).join(', ');

function cryptoVis(from: string, key: Rsa, plain: bigint[], plainTxt: string): Visual[] {
  const c = enc(key, plain);
  return [
    { kind: 'table', caption: `${from}: {${plainTxt}} ni ${key.name}ning ochiq kaliti (e = ${key.e}, n = ${key.n}) bilan shifrlash`, headers: ['Element', 'Son', `x^${key.e} mod ${key.n}`], rows: plain.map((x, i) => [plainTxt.split(', ')[i] ?? '', String(x), String(c[i])]) },
  ];
}

function nsPublic(scenario: string, NA: bigint, NB: bigint): Step[] {
  const steps: Step[] = [];
  const { A, B, M } = KEYS;
  steps.push({ title: 'Ishtirokchilar va kalitlar', text: 'Har bir ishtirokchining RSA kalit juftligi bor. Ochiq kalitlar hammaga ma’lum (masalan, sertifikat orqali). Tuplamdagi har bir son alohida shifrlanadi, ismlar ASCII kodi bilan yoziladi: A = 65, B = 66, M = 77.', visuals: [
    { kind: 'table', headers: ['Ishtirokchi', 'p, q', 'n', 'e (ochiq)', 'd (maxfiy)'], rows: [A, B, M].map((k) => [k.name, `${k.p}, ${k.q}`, String(k.n), String(k.e), String(k.d)]) },
    { kind: 'note', tone: 'info', text: `Nonce (bir martalik son) — har bir seans uchun yangi tasodifiy son: N_A = ${NA} (Alisaniki), N_B = ${NB} (Bobniki).` },
  ] });

  if (scenario === 'normal') {
    const c1 = enc(B, [NA, ID.A]);
    const d1 = dec(B, c1);
    steps.push({ title: '1-xabar: A → B : {N_A, A}pk_B', text: 'Alisa seans boshlaydi: o‘z nonce’i va ismini Bobning ochiq kaliti bilan shifrlaydi. Uni faqat Bob o‘qiy oladi.', visuals: [
      ...cryptoVis('Alisa', B, [NA, ID.A], 'N_A, A'),
      { kind: 'seq', actors: ['Alisa', 'Bob'], rows: [{ type: 'msg', from: 0, to: 1, label: `{N_A, A}pk_B = ${show(c1)}` }, { type: 'note', at: 1, text: `d_B bilan ochadi: ${show(d1)} → N_A = ${d1[0]}, A` }] },
    ] });
    const c2 = enc(A, [NA, NB]);
    const d2 = dec(A, c2);
    steps.push({ title: '2-xabar: B → A : {N_A, N_B}pk_A', text: 'Bob Alisaning nonce’ini qaytaradi va o‘zinikini qo‘shadi. N_A ning qaytishi Alisaga javob aynan uning so‘roviga ekanini ko‘rsatadi.', visuals: [
      ...cryptoVis('Bob', A, [NA, NB], 'N_A, N_B'),
      { kind: 'seq', actors: ['Alisa', 'Bob'], rows: [{ type: 'msg', from: 1, to: 0, label: `{N_A, N_B}pk_A = ${show(c2)}` }, { type: 'note', at: 0, text: `ochadi: N_A = ${d2[0]} ✓ (o‘ziniki), N_B = ${d2[1]}`, tone: 'ok' }] },
    ] });
    const c3 = enc(B, [NB]);
    const d3 = dec(B, c3);
    steps.push({ title: '3-xabar: A → B : {N_B}pk_B', text: 'Alisa Bobning nonce’ini qaytaradi. Uni faqat Alisa ocha olgani uchun Bob suhbatdosh haqiqatan Alisa ekaniga ishonch hosil qiladi.', visuals: [
      ...cryptoVis('Alisa', B, [NB], 'N_B'),
      { kind: 'seq', actors: ['Alisa', 'Bob'], rows: [{ type: 'msg', from: 0, to: 1, label: `{N_B}pk_B = ${show(c3)}` }, { type: 'note', at: 1, text: `ochadi: N_B = ${d3[0]} ✓ (o‘ziniki)`, tone: 'ok' }] },
    ] });
    const key = sha256(utf8(`${NA}|${NB}`)).slice(0, 32);
    steps.push({ title: 'Natija: o‘zaro autentifikatsiya va umumiy sir', visuals: [
      { kind: 'seq', actors: ['Alisa', 'Bob'], rows: [
        { type: 'msg', from: 0, to: 1, label: '1. {N_A, A}pk_B' },
        { type: 'msg', from: 1, to: 0, label: '2. {N_A, N_B}pk_A' },
        { type: 'msg', from: 0, to: 1, label: '3. {N_B}pk_B' },
        { type: 'note', at: 0, text: 'Bob bilan gaplashyapman ✓', tone: 'ok' },
        { type: 'note', at: 1, text: 'Alisa bilan gaplashyapman ✓', tone: 'ok' },
      ] },
      { kind: 'kv', items: [{ label: 'Umumiy sir', value: `N_A = ${NA}, N_B = ${NB}` }, { label: 'Seans kaliti SHA-256(N_A‖N_B) (128 bit)', value: key, hl: true }] },
      { kind: 'note', tone: 'warn', text: 'Bu sxema 17 yil xavfsiz deb hisoblangan. 1995-yilda G. Lowe unga hujum topdi: “Senariy” maydonidan “Lowe hujumi” ni tanlang.' },
    ] });
    return steps;
  }

  // Lowe hujumi: Alisa Mallori bilan halol seans boshlaydi, Mallori uni Bobga qarshi ishlatadi
  const fixed = scenario === 'nsl';
  const m1 = enc(M, [NA, ID.A]);
  const m1d = dec(M, m1);
  const m1b = enc(B, m1d);
  const bd = dec(B, m1b);
  steps.push({ title: '1-qadam: Alisa Mallori bilan seans boshlaydi', text: 'Mallori — tizimning qonuniy foydalanuvchisi (o‘z sertifikati bor). Alisa unga ishonib, oddiy seans boshlaydi. Mallori xabarni ochadi va Bobga Alisa nomidan yuboradi.', visuals: [
    { kind: 'seq', actors: ['Alisa', 'Mallori', 'Bob'], rows: [
      { type: 'msg', from: 0, to: 1, label: `1. {N_A, A}pk_M = ${show(m1)}` },
      { type: 'note', at: 1, text: `d_M bilan ochadi: N_A = ${m1d[0]}, A`, tone: 'secret' },
      { type: 'msg', from: 1, to: 2, label: `1′. {N_A, A}pk_B = ${show(m1b)}`, sub: 'Alisa nomidan', tone: 'warn' },
      { type: 'note', at: 2, text: `ochadi: N_A = ${bd[0]}, ${label([bd[1]])} → “Alisa yozmoqda”` },
    ] },
  ] });

  const msg2 = fixed ? [NA, NB, ID.B] : [NA, NB];
  const c2 = enc(A, msg2);
  const a2 = dec(A, c2);
  const rows2: SeqRow[] = [
    { type: 'msg', from: 2, to: 1, label: `2′. {${fixed ? 'N_A, N_B, B' : 'N_A, N_B'}}pk_A = ${show(c2)}`, tone: 'warn' },
    { type: 'note', at: 1, text: 'pk_A bilan shifrlangan — ocha olmaydi, lekin o‘zgarishsiz uzatadi', tone: 'secret' },
    { type: 'msg', from: 1, to: 0, label: `2. ${show(c2)}`, sub: 'o‘zgarishsiz', tone: 'warn' },
  ];
  if (fixed) {
    rows2.push({ type: 'note', at: 0, text: `ochadi: N_A ✓, N_B, ism = ${label([a2[2]])} ≠ M → seans bekor qilinadi ✗`, tone: 'warn' });
    steps.push({ title: '2-qadam: Bob javobi (NSL tuzatmasi)', text: 'Needham–Schroeder–Lowe (NSL) varianti: Bob 2-xabarga o‘z ismini qo‘shadi. Alisa Mallori bilan gaplashayotgan edi, lekin javobda B ismi turibdi.', visuals: [
      ...cryptoVis('Bob', A, msg2, 'N_A, N_B, B'),
      { kind: 'seq', actors: ['Alisa', 'Mallori', 'Bob'], rows: rows2 },
      { kind: 'note', tone: 'ok', text: 'Mallori ismni almashtira olmaydi: xabar pk_A bilan shifrlangan va uni ochib qayta shifrlash uchun d_A kerak. Hujum to‘xtatildi ✓' },
    ] });
    steps.push({ title: 'Tuzatilgan protokol (Needham–Schroeder–Lowe)', visuals: [
      { kind: 'table', headers: ['Xabar', 'Needham–Schroeder (1978)', 'NSL (1995)'], rows: [
        ['1', 'A → B : {N_A, A}pk_B', 'A → B : {N_A, A}pk_B'],
        ['2', 'B → A : {N_A, N_B}pk_A', 'B → A : {N_A, N_B, B}pk_A'],
        ['3', 'A → B : {N_B}pk_B', 'A → B : {N_B}pk_B'],
      ], hlRows: [1] },
      { kind: 'note', tone: 'info', text: 'Xulosa: kriptografik xabarda kim yozayotgani va kimga yozilayotgani aniq ko‘rsatilishi kerak. Bitta ism protokolni xavfsiz qildi.' },
    ] });
    return steps;
  }

  rows2.push({ type: 'note', at: 0, text: `ochadi: N_A ✓, N_B = ${a2[1]} — hammasi joyida deb o‘ylaydi`, tone: 'ok' });
  steps.push({ title: '2-qadam: Bob javobi Mallori orqali o‘tadi', text: 'Bob Alisaga javob beryapman deb o‘ylaydi. Mallori xabarni ocha olmaydi, ammo unga kerak emas: Alisa uni o‘zi ochib beradi.', visuals: [
    ...cryptoVis('Bob', A, msg2, 'N_A, N_B'),
    { kind: 'seq', actors: ['Alisa', 'Mallori', 'Bob'], rows: rows2 },
  ] });

  const c3 = enc(M, [NB]);
  const md = dec(M, c3);
  const c3b = enc(B, md);
  steps.push({ title: '3-qadam: Alisa N_B ni Malloriga ochib beradi', text: 'Alisa protokol bo‘yicha N_B ni o‘z suhbatdoshi — Malloriga qaytaradi. Mallori uni ochadi va Bobga yuboradi.', visuals: [
    { kind: 'seq', actors: ['Alisa', 'Mallori', 'Bob'], rows: [
      { type: 'msg', from: 0, to: 1, label: `3. {N_B}pk_M = ${show(c3)}` },
      { type: 'note', at: 1, text: `ochadi: N_B = ${md[0]}`, tone: 'secret' },
      { type: 'msg', from: 1, to: 2, label: `3′. {N_B}pk_B = ${show(c3b)}`, sub: 'Alisa nomidan', tone: 'warn' },
      { type: 'note', at: 2, text: `N_B = ${dec(B, c3b)[0]} ✓ → “Alisa bilan gaplashyapman”`, tone: 'warn' },
    ] },
  ] });

  const key = sha256(utf8(`${NA}|${NB}`)).slice(0, 32);
  steps.push({ title: 'Hujum natijasi', visuals: [
    { kind: 'table', headers: ['Ishtirokchi', 'O‘ylaydiki', 'Haqiqatda', 'N_A, N_B ni biladimi?'], rows: [
      ['Alisa', 'Mallori bilan gaplashyapti', 'to‘g‘ri', 'ha'],
      ['Bob', 'Alisa bilan gaplashyapti', 'Mallori bilan ✗', 'ha'],
      ['Mallori', '—', 'Alisa nomidan Bob bilan gaplashyapti', `ha: ${NA}, ${NB}`],
    ], hlRows: [1, 2] },
    { kind: 'kv', items: [{ label: 'Bob ishlatadigan seans kaliti', value: key }, { label: 'Malloriga ma’lummi?', value: 'ha — u N_A va N_B ni biladi', hl: true }] },
    { kind: 'note', tone: 'warn', text: 'Mallori hech qanday shifrni buzmadi: barcha shifrlash to‘g‘ri ishladi. Zaiflik protokol mantig‘ida — 2-xabarda Bob ismi yo‘q. Masalan, Bob bank bo‘lsa, Mallori “Alisaning hisobidan pul o‘tkazilsin” deb buyruq bera oladi.' },
    { kind: 'note', tone: 'info', text: 'Tuzatmani ko‘rish uchun “Senariy” maydonidan “NSL: tuzatilgan protokol” ni tanlang.' },
  ] });
  return steps;
}

function nsSymmetric(scenario: string, NA: bigint, NB: bigint): Step[] {
  const steps: Step[] = [];
  const hex = (s: string) => sha256(utf8(s)).slice(0, 16);
  const KAS = hex('K_AS'), KBS = hex('K_BS'), KAB = hex(`K_AB|${NA}`), KOLD = hex('eski seans kaliti');
  steps.push({ title: 'Ishtirokchilar va uzoq muddatli kalitlar', text: 'Trent (T) — ishonchli kalit taqsimlash markazi. U har bir foydalanuvchi bilan oldindan umumiy simmetrik kalitga ega. {X}K yozuvi X ni K kalit bilan simmetrik shifrlashni bildiradi.', visuals: [
    { kind: 'table', headers: ['Kalit', 'Kimda bor', 'Qiymati (64 bit, misol)'], rows: [
      ['K_AS', 'Alisa va Trent', KAS], ['K_BS', 'Bob va Trent', KBS], ['K_AB', 'Trent yaratadi, seans uchun', KAB],
    ] },
  ] });

  if (scenario === 'normal') {
    const full: SeqRow[] = [
      { type: 'msg', from: 0, to: 1, label: `1. A, B, N_A = ${NA}` },
      { type: 'note', at: 1, text: `K_AB = ${KAB} yaratadi`, tone: 'secret' },
      { type: 'msg', from: 1, to: 0, label: '2. {N_A, K_AB, B, {K_AB, A}K_BS}K_AS' },
      { type: 'note', at: 0, text: `K_AS bilan ochadi: N_A = ${NA} ✓, B ✓, K_AB`, tone: 'ok' },
      { type: 'msg', from: 0, to: 2, label: '3. {K_AB, A}K_BS', sub: '“chipta”' },
      { type: 'note', at: 2, text: 'K_BS bilan ochadi: K_AB, “A”' },
      { type: 'msg', from: 2, to: 0, label: `4. {N_B = ${NB}}K_AB` },
      { type: 'msg', from: 0, to: 2, label: `5. {N_B − 1 = ${NB - 1n}}K_AB` },
      { type: 'note', at: 2, text: `${NB - 1n} = N_B − 1 ✓ — Alisada K_AB bor`, tone: 'ok' },
    ];
    steps.push({ title: '1–2-xabarlar: Alisa Trentdan kalit so‘raydi', text: 'N_A javob yangi ekanini kafolatlaydi: Trent javobi N_A ni o‘z ichiga oladi va K_AS bilan shifrlangan, uni faqat Trent yarata oladi.', visuals: [{ kind: 'seq', actors: ['Alisa', 'Trent', 'Bob'], rows: full.slice(0, 4) }] });
    steps.push({ title: '3-xabar: Alisa “chipta”ni Bobga uzatadi', text: '{K_AB, A}K_BS ni Alisa ocha olmaydi — u Bob uchun. Bob undan seans kaliti va suhbatdosh ismini oladi.', visuals: [{ kind: 'seq', actors: ['Alisa', 'Trent', 'Bob'], rows: full.slice(4, 6) }] });
    steps.push({ title: '4–5-xabarlar: kalitni tasdiqlash', text: 'Bob yangi nonce yuboradi. Alisa undan 1 ayirib qaytaradi: bu uning K_AB ga ega ekanini va javob eski xabar takrori emasligini ko‘rsatadi.', visuals: [{ kind: 'seq', actors: ['Alisa', 'Trent', 'Bob'], rows: full.slice(6) }] });
    steps.push({ title: 'To‘liq sxema', visuals: [
      { kind: 'seq', actors: ['Alisa', 'Trent', 'Bob'], rows: full },
      { kind: 'note', tone: 'warn', text: 'Zaif joy: Bob 3-xabarning yangi ekanini tekshira olmaydi — unda Bobning nonce’i ham, vaqt belgisi ham yo‘q. Hujumni ko‘rish uchun “Denning–Sacco hujumi” senariysini tanlang.' },
    ] });
    return steps;
  }

  steps.push({ title: 'Faraz: eski seans kaliti oshkor bo‘lgan', text: `Bir necha oy oldin Alisa va Bob K′_AB = ${KOLD} kaliti bilan gaplashgan. Mallori o‘sha seansning 3-xabarini yozib olgan va keyinroq K′_AB ni qo‘lga kiritgan (masalan, eski kompyuterdan).`, visuals: [
    { kind: 'kv', items: [{ label: 'Yozib olingan xabar', value: '{K′_AB, A}K_BS' }, { label: 'Malloriga ma’lum', value: `K′_AB = ${KOLD}`, hl: true }] },
  ] });
  steps.push({ title: 'Denning–Sacco hujumi (1981)', text: 'Mallori Trentga umuman murojaat qilmaydi: eski chiptani takror yuboradi. Bob chiptaning yangi ekanini tekshira olmaydi.', visuals: [
    { kind: 'seq', actors: ['Mallori', 'Bob'], rows: [
      { type: 'msg', from: 0, to: 1, label: '3. {K′_AB, A}K_BS', sub: 'eski xabar takrori', tone: 'warn' },
      { type: 'note', at: 1, text: 'K_BS bilan ochadi: K′_AB, “A” → “Alisa yozmoqda”' },
      { type: 'msg', from: 1, to: 0, label: `4. {N_B = ${NB}}K′_AB` },
      { type: 'note', at: 0, text: `K′_AB ni biladi → N_B = ${NB}`, tone: 'secret' },
      { type: 'msg', from: 0, to: 1, label: `5. {${NB - 1n}}K′_AB`, tone: 'warn' },
      { type: 'note', at: 1, text: 'N_B − 1 ✓ → Alisa bilan gaplashyapman', tone: 'warn' },
    ] },
    { kind: 'note', tone: 'warn', text: 'Bob Mallorini Alisa deb qabul qildi. Bitta eski kalit oshkor bo‘lishi abadiy xavf tug‘diradi.' },
  ] });
  steps.push({ title: 'Tuzatish: vaqt belgilari (Kerberos)', visuals: [
    { kind: 'table', headers: ['Xabar', 'Needham–Schroeder (1978)', 'Denning–Sacco / Kerberos'], rows: [
      ['2', '{N_A, K_AB, B, {K_AB, A}K_BS}K_AS', '{B, K_AB, T, {A, K_AB, T}K_BS}K_AS'],
      ['3', '{K_AB, A}K_BS', '{A, K_AB, T}K_BS — Bob T ni tekshiradi'],
    ], hlRows: [1] },
    { kind: 'note', tone: 'info', text: 'T — Trent qo‘ygan vaqt belgisi. Bob |hozirgi vaqt − T| kichik ekanini tekshiradi, eski chipta rad etiladi. Shu g‘oya Kerberos protokoliga asos bo‘lgan. Muqobil yechim — Bob nonce’ini 3-xabarga kiritish (Needham–Schroeder, 1987).' },
  ] });
  return steps;
}

export const needhamSchroeder: AlgorithmDef = {
  id: 'needham-schroeder', topic: 11, name: 'Needham–Schroeder protokollari',
  short: 'A → B : {N_A, A}pk_B,  B → A : {N_A, N_B}pk_A,  A → B : {N_B}pk_B',
  theory: [
    'R. Needham va M. Schroeder 1978-yilda ikkita autentifikatsiya va kalit almashish protokolini taklif qilgan: ochiq kalitli va simmetrik (ishonchli server orqali).',
    'Ikkalasi ham nonce’larga — har bir seans uchun yangi tasodifiy sonlarga — tayanadi: javobda o‘z nonce’ini ko‘rgan tomon javob yangi ekaniga ishonch hosil qiladi.',
    'Ochiq kalitli varianti 1995-yilda G. Lowe tomonidan rasmiy tekshirish (model checking) yordamida buzilgan. Simmetrik variantdagi zaiflikni 1981-yilda D. Denning va G. Sacco ko‘rsatgan.',
    'Bu yerda RSA o‘quv kalitlari bilan haqiqiy shifrlash bajariladi, shuning uchun har bir xabarni sonlar darajasida tekshirish mumkin.',
  ],
  formulas: ['1. A → B : {N_A, A}pk_B', '2. B → A : {N_A, N_B}pk_A   (NSL: {N_A, N_B, B}pk_A)', '3. A → B : {N_B}pk_B', 'Simmetrik: A → T : A, B, N_A;  T → A : {N_A, K_AB, B, {K_AB, A}K_BS}K_AS'],
  fields: [
    { key: 'variant', label: 'Protokol', type: 'select', default: 'pk', options: [{ value: 'pk', label: 'Ochiq kalitli (RSA)' }, { value: 'sym', label: 'Simmetrik (Trent serveri bilan)' }] },
    { key: 'scenario', label: 'Senariy', type: 'select', default: 'normal', options: [
      { value: 'normal', label: 'Oddiy ishlash' }, { value: 'lowe', label: 'Lowe hujumi (ochiq kalitli)' }, { value: 'nsl', label: 'NSL: tuzatilgan protokol (ochiq kalitli)' }, { value: 'replay', label: 'Denning–Sacco hujumi (simmetrik)' },
    ] },
    { key: 'na', label: 'N_A (Alisaning nonce’i)', type: 'number', default: '1095', hint: '2 … 2700' },
    { key: 'nb', label: 'N_B (Bobning nonce’i)', type: 'number', default: '2021', hint: '2 … 2700' },
  ],
  examples: [
    { label: 'Ochiq kalitli: oddiy', values: { variant: 'pk', scenario: 'normal' } },
    { label: 'Lowe hujumi', values: { variant: 'pk', scenario: 'lowe' } },
    { label: 'NSL tuzatmasi', values: { variant: 'pk', scenario: 'nsl' } },
    { label: 'Simmetrik: oddiy', values: { variant: 'sym', scenario: 'normal' } },
    { label: 'Denning–Sacco hujumi', values: { variant: 'sym', scenario: 'replay' } },
  ],
  run(v) {
    const NA = BigInt(val(v, 'na') || '0'), NB = BigInt(val(v, 'nb') || '0');
    for (const [x, n] of [[NA, 'N_A'], [NB, 'N_B']] as [bigint, string][]) if (x < 2n || x > 2700n) throw new Error(`${n} 2 dan 2700 gacha bo‘lsin (eng kichik RSA moduli n = 2773)`);
    if (NA === NB) throw new Error('N_A va N_B har xil bo‘lishi kerak');
    let variant = val(v, 'variant') || 'pk';
    let scenario = val(v, 'scenario') || 'normal';
    // Senariy protokolga mos bo'lmasa — mosini tanlaymiz
    if (scenario === 'replay') variant = 'sym';
    if (scenario === 'lowe' || scenario === 'nsl') variant = 'pk';
    if (variant === 'sym' && scenario !== 'replay') scenario = 'normal';
    const steps = variant === 'pk' ? nsPublic(scenario, NA, NB) : nsSymmetric(scenario, NA, NB);
    const titles: Record<string, string> = { normal: 'oddiy ishlash', lowe: 'Lowe hujumi', nsl: 'NSL tuzatmasi', replay: 'Denning–Sacco hujumi' };
    const verdict: Record<string, string> = { normal: 'autentifikatsiya muvaffaqiyatli', lowe: 'hujum muvaffaqiyatli: Bob aldandi', nsl: 'hujum aniqlandi va to‘xtatildi', replay: 'hujum muvaffaqiyatli: eski chipta qabul qilindi' };
    return { steps, output: [
      { label: 'Protokol', value: variant === 'pk' ? 'ochiq kalitli' : 'simmetrik' },
      { label: 'Senariy', value: titles[scenario] },
      { label: 'Natija', value: verdict[scenario] },
      { label: 'Seans kaliti (N_A‖N_B)', value: variant === 'pk' ? sha256(utf8(`${NA}|${NB}`)).slice(0, 32) : '—' },
    ] };
  },
};

export const TNS = [needhamSchroeder];
