/** 4-amaliy topshiriq uchun Python dasturi (sahifada ko'rsatiladi va nusxa olinadi) */
export const NIST_PY = `# NIST SP 800-22 testlarining 5 tasi: Frequency, Runs, Serial, ApEn, DFT
# Faqat standart kutubxona: secrets, math, cmath
import secrets
import math
import cmath


def random_bits(n):
    """secrets (os.urandom) asosida n ta tasodifiy bit."""
    data = secrets.token_bytes((n + 7) // 8)
    bits = []
    for byte in data:
        for k in range(7, -1, -1):
            bits.append((byte >> k) & 1)
    return bits[:n]


def igamc(a, x):
    """Yuqori to'liqsiz gamma funksiya Q(a, x)."""
    if x <= 0:
        return 1.0
    if x < a + 1:
        total = term = 1.0 / a
        ap = a
        for _ in range(1000):
            ap += 1
            term *= x / ap
            total += term
            if abs(term) < abs(total) * 1e-15:
                break
        return max(0.0, 1 - total * math.exp(-x + a * math.log(x) - math.lgamma(a)))
    b, c, d = x + 1 - a, 1e300, 1 / (x + 1 - a)
    h = d
    for i in range(1, 1000):
        an = -i * (i - a)
        b += 2
        d = an * d + b
        d = 1 / (d if abs(d) > 1e-300 else 1e-300)
        c = b + an / c
        c = c if abs(c) > 1e-300 else 1e-300
        h *= d * c
        if abs(d * c - 1) < 1e-15:
            break
    return math.exp(-x + a * math.log(x) - math.lgamma(a)) * h


def frequency(e):
    n = len(e)
    s_obs = abs(sum(2 * b - 1 for b in e)) / math.sqrt(n)
    return math.erfc(s_obs / math.sqrt(2))


def runs(e):
    n = len(e)
    pi = sum(e) / n
    if abs(pi - 0.5) >= 2 / math.sqrt(n):
        return 0.0
    v = 1 + sum(e[k] != e[k + 1] for k in range(n - 1))
    return math.erfc(abs(v - 2 * n * pi * (1 - pi)) / (2 * math.sqrt(2 * n) * pi * (1 - pi)))


def block_counts(e, m):
    n = len(e)
    counts = [0] * (2 ** m)
    for i in range(n):
        v = 0
        for j in range(m):
            v = (v << 1) | e[(i + j) % n]
        counts[v] += 1
    return counts


def psi2(e, m):
    if m <= 0:
        return 0.0
    n = len(e)
    return 2 ** m / n * sum(c * c for c in block_counts(e, m)) - n


def serial(e, m=2):
    p0, p1, p2 = psi2(e, m), psi2(e, m - 1), psi2(e, m - 2)
    return igamc(2 ** (m - 2), (p0 - p1) / 2), igamc(2 ** (m - 3), (p0 - 2 * p1 + p2) / 2)


def approximate_entropy(e, m=2):
    n = len(e)

    def phi(k):
        return sum(c / n * math.log(c / n) for c in block_counts(e, k) if c)

    apen = phi(m) - phi(m + 1)
    return igamc(2 ** (m - 1), 2 * n * (math.log(2) - apen) / 2)


def dft(e):
    n = len(e)
    x = [2 * b - 1 for b in e]
    half = n // 2
    mod = [abs(sum(x[j] * cmath.exp(-2j * math.pi * j * k / n) for j in range(n))) for k in range(half)]
    t = math.sqrt(math.log(1 / 0.05) * n)
    n0 = 0.95 * n / 2
    n1 = sum(1 for v in mod if v < t)
    d = (n1 - n0) / math.sqrt(n * 0.95 * 0.05 / 4)
    return math.erfc(abs(d) / math.sqrt(2))


if __name__ == "__main__":
    ALPHA = 0.01
    bits = random_bits(2000)
    p_s1, p_s2 = serial(bits, 2)
    results = [
        ("Frequency", frequency(bits)),
        ("Runs", runs(bits)),
        ("Serial (p1)", p_s1),
        ("Serial (p2)", p_s2),
        ("Approximate Entropy", approximate_entropy(bits, 2)),
        ("DFT", dft(bits)),
    ]
    print(f"{'Test':<22}{'p-value':>10}  Natija")
    for name, p in results:
        print(f"{name:<22}{p:>10.6f}  {'o‘tdi' if p > ALPHA else 'o‘tmadi'}")
`;
