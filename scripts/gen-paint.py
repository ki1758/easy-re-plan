"""아크릴 디자인(data-ui=paint)의 물감 무늬를 만든다. 필요: numpy, scipy, pillow
  python3 scripts/gen-paint.py

사용자가 고른 시안의 물감 띠(scripts/src/paint-bars.webp)에서 물감 자국만 뽑는다. 색은 빼고 빛(흰색)과 그늘만 남기므로
CSS에서 --pt 로 준 어떤 색 위에도 얹을 수 있다. -d 는 어두운 화면용(빛을 약하게).
paint/s1~3.webp : 짧은 묶음 제목 띠(가장자리 포함, 9조각)
paint/l1~3.webp : 긴 띠(설정 화면, 큰 버튼)
paint/rim.webp  : 카드·버튼의 가장자리(9조각, 가운데는 비움)
paint/m*.webp   : 위 그림들의 모양(마스크)
paint/slab.webp : 카드 안쪽 무늬. 회색 불투명, background-blend-mode:hard-light, 상하좌우가 이어짐
paint/tex.webp  : 다이어리·칠판 배경에 쓰는 옅은 붓결
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, binary_fill_holes, binary_closing, label, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'paint')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(33)


def save(im, name, **kw):
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', method=6, **kw)
    print(name, im.size, os.path.getsize(p), 'bytes')


# ---- 물감 칼 흉내: 높이 지도에 한 번씩 긋고 왼쪽 위에서 빛을 비춘다 ----
def noise(h, w, sx, sy):
    n = gaussian_filter(rng.standard_normal((h, w)), (sy, sx), mode='wrap')
    return n / n.std()


# 붓털 자국: 칼이 지나간 방향으로 길고 가는 골. (u 방향 길게, v 방향 가늘게)
GRAIN = (noise(1024, 2048, 70, 1.5) * 0.42 + noise(1024, 2048, 110, 4) * 0.5) * np.clip(noise(1024, 2048, 90, 22) * 0.6 + 0.45, 0, 1.6) \
    + noise(1024, 2048, 130, 13) * 1.5 + noise(1024, 2048, 50, 30) * 1.1
line1d = lambda s: (lambda n: n / n.std())(gaussian_filter1d(rng.standard_normal(4096), s, mode='wrap'))


class Paint:
    def __init__(self, h, w, wrap_y=True):
        self.h, self.w, self.wrap_y = h, w, wrap_y
        self.z = np.zeros((h, w)); self.tone = np.zeros((h, w))
        self.yy, self.xx = np.mgrid[0:h, 0:w].astype(float)

    def stroke(self, cx, cy, ang, length, width, lift, tone=0.0, grain=0.35, ridge=1.0, rag=1.0):
        """물감 칼로 한 번 긋기. 옆과 끝으로 밀려난 물감이 얇은 턱으로 남는다."""
        dx = (self.xx - cx + self.w / 2) % self.w - self.w / 2
        dy = self.yy - cy
        if self.wrap_y: dy = (dy + self.h / 2) % self.h - self.h / 2
        c, s = np.cos(ang), np.sin(ang)
        u, v = dx * c + dy * s, -dx * s + dy * c
        ui, vi = (u.astype(int) % 4096), (v.astype(int) % 4096)
        side1, side2 = line1d(38), line1d(38)
        end, end2 = line1d(15), line1d(4.5)
        hw = width / 2
        top = hw * (1 + 0.10 * side1[ui]) + v
        bot = hw * (1 + 0.10 * side2[ui]) - v
        start = u + length / 2 - 0.30 * width * np.abs(v / hw) ** 2.4   # 칼을 댄 쪽은 둥글게
        stop = length / 2 + rag * width * (0.15 * end[vi] + 0.022 * end2[vi]) - u  # 뗀 쪽은 거칠게
        d = np.minimum(np.minimum(top, bot), np.minimum(start, stop))
        a = np.clip(d / 2.6 + 0.5, 0, 1); a = a * a * (3 - 2 * a)
        g = map_coordinates(GRAIN, [(v + rng.uniform(0, 1024)) % 1024, (u + rng.uniform(0, 2048)) % 2048], order=1, mode='wrap')
        base = gaussian_filter(self.z, 14, mode='wrap') * 0.35
        self.z = self.z * (1 - a) + (base + lift + g * grain + 0.6 * v / hw + 0.7 * np.clip(np.abs(v / hw), 0, 1.2) ** 3) * a
        # 밀려난 턱: 옆은 끊어졌다 이어지고, 뗀 쪽은 도톰하다
        r1 = np.clip(line1d(55)[ui] * 0.8 + 0.25, 0, 2); r2 = np.clip(line1d(55)[ui] * 0.8 + 0.25, 0, 2); r3 = np.clip(line1d(16)[vi] * 0.7 + 0.7, 0, 2)
        bump = lambda q, sg: np.exp(-(q / sg) ** 2)
        inside = lambda *q: np.clip(np.minimum.reduce(q) / 8 + 0.6, 0, 1)
        self.z += ridge * (2.6 * r1 * bump(top + 1, 3.2) * inside(start, stop) + 2.6 * r2 * bump(bot + 1, 3.2) * inside(start, stop)
                           + 3.0 * r3 * bump(stop + 1, 3.6) * inside(top, bot))
        self.tone = self.tone * (1 - a) + tone * a

    def light(self, k=0.42, gloss=0.16, tone=1.0):
        z = gaussian_filter(self.z, 0.7, mode='wrap') * k
        # 넓은 그늘(두께)과 날카로운 턱을 함께
        gy = (np.roll(z, -1, 0) - np.roll(z, 1, 0)) / 2; gx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2
        n = np.dstack([-gx, -gy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
        L = np.array([-0.38, -0.66, 0.65]); L /= np.linalg.norm(L)
        Hv = L + np.array([0, 0, 1]); Hv /= np.linalg.norm(Hv)
        dif = np.clip(n @ L, 0, None) / L[2]
        spec = np.clip(n @ Hv, 0, 1) ** 26; s0 = Hv[2] ** 26
        ao = np.clip(z - gaussian_filter(z, 7, mode='wrap'), -3, 0) * 0.05     # 골에 고인 그늘
        return 0.5 + (np.clip(dif, 0.35, 1.5) - 1) * 0.36 + (spec - s0) * gloss + ao + self.tone * tone



SRC = np.asarray(Image.open(os.path.join(HERE, 'src', 'paint-bars.webp')).convert('RGB')).astype(float)
smooth = lambda t: t * t * (3 - 2 * t)


def bar(y0, y1, x0=8, x1=814):
    """띠 하나 → (높낮이 t: 0 = 물감색 그대로, + 빛, - 그늘), 모양 a"""
    c = SRC[y0:y1, x0:x1]
    base = np.median(c[40:90, 400:560].reshape(-1, 3), 0)
    d = np.sqrt(((254 - c) ** 2).sum(2)) / np.sqrt(((254 - base) ** 2).sum())
    core = binary_fill_holes(binary_closing(np.pad(d > 0.42, 8), iterations=5))[8:-8, 8:-8]
    lab, n = label(core); core = lab == 1 + np.argmax(np.bincount(lab.ravel())[1:])
    a = np.clip((gaussian_filter(core.astype(float), 1.0) - 0.25) * 2, 0, 1)
    t = (c.mean(2) - base.mean()) / 255
    t[~core] = 0
    # 글씨가 있던 자리는 같은 띠의 잔잔한 곳으로 메움
    H, W = t.shape
    bad = np.zeros_like(t); bad[28:H - 28, 34:352] = 1
    fill = np.zeros_like(t)
    calm = SRC[y0:y0 + H, 440:600].mean(2) if y0 == 0 else CALM[:H] if H <= len(CALM) else np.pad(CALM, ((0, H - len(CALM)), (0, 0)), mode='edge')
    if y0 == 0: calm = calm / 255; calm = calm - gaussian_filter(calm, 26); globals()['CALM'] = calm
    for x, fl in ((20, 0), (128, 1), (236, 0)):
        q = calm[:, ::-1] if fl else calm
        w = np.clip(np.minimum(np.arange(160), np.arange(160)[::-1]) / 50, 0, 1)
        fill[:, x:x + 160] += (q * smooth(w))[:, :W - x]
    m = np.clip(gaussian_filter(bad, 5) * 1.6 - 0.3, 0, 1)
    t = t * (1 - m) + fill * m
    return gaussian_filter(t, 0.5), a


BARS = [bar(0, 134), bar(134, 272), bar(272, 408)]


def detail(H, W, n, k):
    """붓털 결과 얇은 칼자국. 시안 사진은 확대하면 뭉개지므로 잔결을 여기서 보탠다. 평균 0, t 와 같은 단위"""
    p = Paint(H, W, wrap_y=False)
    for y in (0.15, 0.85, 0.5):
        p.stroke(rng.uniform(0, W), H * y, rng.normal(0, 0.02), W * 0.98, H * rng.uniform(0.5, 0.75), rng.uniform(-0.4, 0.8), rng.uniform(-0.012, 0.012), grain=0.62, ridge=0.5, rag=0.4)
    for i in range(n):
        p.stroke(W * ((0.12 + i * 0.618) % 1), H * rng.uniform(0.18, 0.82), rng.normal(0, 0.18) + (np.pi if i % 2 else 0), rng.uniform(110, 260), H * rng.uniform(0.25, 0.5),
                 rng.uniform(0.2, 1.6), rng.uniform(-0.014, 0.02), grain=0.75, ridge=0.95)
    g = p.light(k=0.42, gloss=0.16) - 0.5
    g -= np.median(g)
    return np.where(g > 0, g * 0.28, g) * k                 # 빛은 약하게. 세면 비닐처럼 번들거림


def paint(t, a, name, dark, base, lo=1.0, q=50):
    """높낮이를 흰빛·그늘 그림으로. dark: 그늘 색(회색이면 때 탄 것처럼 보여서 물감과 같은 계열), base: 물감 밝기. GAIN: 시안보다 자국을 조금 또렷하게"""
    GAIN = 1.15
    for tag, hi, sh in (('', 9.0, 255 / (base - np.mean(dark))), ('-d', 1.3, 3.0)):
        al = np.where(t > 0, np.clip(t * GAIN * hi, 0, 0.85 if not tag else 0.3), np.clip(-t * GAIN * sh, 0, 0.5)) * lo
        rgb = np.where((t > 0)[..., None], 255, np.array(dark if not tag else (10, 10, 16)))
        save(Image.fromarray(np.dstack([rgb, al * 255]).round().astype('uint8'), 'RGBA'), f'{name}{tag}.webp', quality=q, alpha_quality=60)
    z = np.zeros(a.shape + (3,))
    save(Image.fromarray(np.dstack([z, a * 255]).round().astype('uint8'), 'RGBA'), f'm{name}.webp', quality=50, alpha_quality=70)


def short(t):
    """왼쪽 끝 70px + 자국이 있는 오른쪽 350px 을 부드럽게 이어 붙임"""
    W = t.shape[1]; L, R, F = 90, 350, 50
    w = smooth(np.linspace(0, 1, F))
    r = t[:, W - R - F:]
    return np.hstack([t[:, :L - F], t[:, L - F:L] * (1 - w) + r[:, :F] * w, r[:, F:]])


SHADE = ((186, 112, 84), 232), ((158, 92, 138), 229), ((62, 112, 148), 226)      # 살구·분홍·하늘
for i, ((t, a), sh) in enumerate(zip(BARS, SHADE), 1):
    ts, as_ = short(t), short(a)
    paint(ts + detail(*ts.shape, 3, 0.55) * as_, as_, f's{i}', *sh); paint(t + detail(*t.shape, 6, 0.55) * a, a, f'l{i}', *sh)

# ---- 카드 가장자리: 가운데 띠의 테두리만. 안쪽 24px부터 사라져 slab 무늬로 이어짐 ----
t, a = BARS[1]
H, W = a.shape
yy, xx = np.mgrid[0:H, 0:W]
box = np.where(a > 0.5); T, B, Lx, Rx = box[0].min(), box[0].max(), box[1].min(), box[1].max()
dep = np.minimum.reduce([yy - T, B - yy, xx - Lx, Rx - xx]).astype(float)
paint(short(t), short(a), 'rim', (160, 104, 96), 232, lo=short(np.clip((30 - dep) / 16, 0, 1)))

# ---- 카드 안쪽: 세 띠의 물감 자국을 크고 작게 겹쳐 이어 붙인 넓은 무늬 (2.5배, 432x528px) ----
W, H = 1080, 1320
acc = np.zeros((H, W)); wt = np.full((H, W), 0.02)
clean = [b[0][20:-20, 365:775] for b in BARS]
clean = [c - gaussian_filter(c, 45) for c in clean]
for i in range(130):
    c = clean[i % 3]
    if rng.random() < 0.5: c = c[:, ::-1]
    c = zoom(c, (rng.uniform(1.5, 2.3), rng.uniform(1.2, 1.9)), order=1)
    h, w = c.shape
    gy = np.clip(np.minimum(np.arange(h), np.arange(h)[::-1]) / 34, 0, 1); gx = np.clip(np.minimum(np.arange(w), np.arange(w)[::-1]) / (w * 0.42), 0, 1)
    k = smooth(gy)[:, None] * smooth(gx)[None, :]
    ys = (int(H * ((i * 0.618) % 1)) + np.arange(h)) % H; xs = (int(rng.uniform(0, W)) + np.arange(w)) % W
    ix = np.ix_(ys, xs)
    acc[ix] = acc[ix] * (1 - k) + c * k
acc -= gaussian_filter(acc, 120, mode='wrap')
p = Paint(H, W)
for i in range(46):                                    # 넓게 바른 바탕. 붓털 결이 보이게
    p.stroke(rng.uniform(0, W), H * i * 0.382 % H, rng.normal(0, 0.08) + (np.pi if i % 2 else 0), rng.uniform(480, 900), rng.uniform(110, 220),
             rng.uniform(-0.8, 1.2), rng.uniform(-0.016, 0.016), grain=0.60, ridge=0.7, rag=0.55)
for i in range(12):                                    # 짧은 칼자국
    p.stroke(W * ((0.12 + 0.618 * i) % 1), H * ((0.1 + 0.29 * i) % 1), rng.normal(0, 0.2) + (np.pi if i % 2 else 0), rng.uniform(170, 380), rng.uniform(55, 115),
             rng.uniform(0.3, 1.6), rng.uniform(-0.014, 0.02), grain=0.72, ridge=1.0)
eng = p.light(k=0.40, gloss=0.15) - 0.5; eng -= np.median(eng)
for name, hi, sh in (('slab.webp', 3.4, 0.62), ('slab-d.webp', 0.5, 1.0)):
    g = 0.5 + np.where(acc > 0, acc * hi, acc * sh) * 0.6 + eng * (0.80 if name == 'slab.webp' else 0.62)
    save(Image.fromarray((np.clip(g, 0, 1) * 255).round().astype('uint8'), 'L').convert('RGB'), name, quality=82)

# ---- 다이어리·칠판 배경용 옅은 붓결 (v27 그대로) ----
rng = np.random.default_rng(27)


def fnoise(h, w, sx, sy, ang=0.0):
    """기울기를 줄 수 있는 잡음. FFT라서 상하좌우가 이어진다."""
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None, :]
    c, s = np.cos(ang), np.sin(ang)
    u, v = fx * c + fy * s, -fx * s + fy * c
    g = np.exp(-2 * np.pi ** 2 * ((u * sx) ** 2 + (v * sy) ** 2))
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * g).real
    return n / n.std()


def rgba(light, dark_rgb, la, da):
    """light>0 은 흰색, <0 은 dark_rgb 로. 값의 크기가 투명도."""
    a = np.where(light > 0, np.clip(light, 0, 1) * la, np.clip(-light, 0, 1) * da)
    rgb = np.where((light > 0)[..., None], 255, np.array(dark_rgb))
    return Image.fromarray(np.dstack([rgb, a * 255]).round().astype('uint8'), 'RGBA')


# 방향이 조금씩 다른 붓질을 부드러운 얼룩으로 섞는다
H, W = 420, 720
strokes = [fnoise(H, W, 95, 3.4, a) for a in (-0.04, 0.05, -0.10)]
blot = [fnoise(H, W, 60, 26, a) * 2.2 for a in (0.1, -0.1, 0.0)]
wts = np.exp(np.array(blot)); wts /= wts.sum(0)
hgt = sum(w * s for w, s in zip(wts, strokes))
# 물감 칼 자국: 얼룩의 경계에서 높이가 살짝 꺾인다
step = np.tanh(3 * fnoise(H, W, 60, 15, 0.05)) + np.tanh(3 * fnoise(H, W, 42, 20, -0.08)) * 0.8
hgt = hgt * 0.5 + step * 1.3
gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) / 2
gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) / 2
lit = gy * 1.0 + gx * 0.6
lit = lit / lit.std() * 0.20 + fnoise(H, W, 80, 34) * 0.17
save(rgba(lit, (92, 84, 110), 0.55, 0.085), 'tex.webp', quality=50, alpha_quality=50)
