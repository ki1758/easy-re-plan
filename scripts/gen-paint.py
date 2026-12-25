"""붓터치 스타일(data-ui=paint)의 아크릴 물감 무늬를 만든다. 필요: numpy, scipy, pillow
  python3 scripts/gen-paint.py

물감 칼로 한 겹씩 펴 바르는 것을 높이 지도로 흉내 내고, 왼쪽 위에서 빛을 비춘다.
paint/slab.webp : 카드용 무늬. 상하좌우가 이어짐
paint/bar.webp  : 묶음 제목·버튼용 띠 3가지를 세로로 쌓은 것. 글씨가 놓이는 왼쪽은 잔잔하고 오른쪽에 칼자국. 좌우가 이어짐
  두 그림은 회색 불투명. CSS에서 background-blend-mode:hard-light 로 물감색 위에 얹는다(0.5 = 그대로, 밝으면 빛, 어두우면 같은 색의 그늘)
paint/tex.webp  : 다이어리·칠판 배경에 쓰는 옅은 붓결
paint/edge.webp : 가장자리 모양(마스크, 9조각)
paint/rim.webp, rim-d.webp : 두껍게 솟은 가장자리의 빛과 그늘(9조각). -d는 어두운 화면용
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

OUT = os.path.join(os.path.dirname(__file__), '..', 'paint')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(30)


def noise(h, w, sx, sy):
    n = gaussian_filter(rng.standard_normal((h, w)), (sy, sx), mode='wrap')
    return n / n.std()


def save(im, name, **kw):
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', method=6, **kw)
    print(name, im.size, os.path.getsize(p), 'bytes')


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


def gray(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255).round().astype('uint8'), 'L').convert('RGB')


# ---- 카드용 넓은 무늬 (2.5배 크기로 그려 432x528px로 보여줌) ----
W, H = 1080, 1320
p = Paint(H, W)
for i in range(40):                                    # 큰 칼로 넓고 길게. 글씨가 위에 놓이므로 작은 자국은 조금만
    p.stroke(rng.uniform(0, W), H * i * 0.382 % H, rng.normal(0, 0.07) + (np.pi if i % 2 else 0), rng.uniform(520, 980), rng.uniform(150, 270),
             rng.uniform(-0.8, 1.2), rng.uniform(-0.014, 0.016), grain=0.34, ridge=0.62, rag=0.55)
for i in range(4):
    p.stroke(W * (0.12 + 0.25 * i), H * ((0.1 + 0.29 * i) % 1), rng.normal(0, 0.16) + (np.pi if i % 2 else 0), rng.uniform(300, 480), rng.uniform(90, 140),
             rng.uniform(0.2, 1.4), rng.uniform(-0.012, 0.018), grain=0.4, ridge=0.8)
save(gray(p.light(k=0.36, gloss=0.13)), 'slab.webp', quality=78)

# ---- 묶음 제목·버튼용 띠 3가지 (2.5배, 432x66px) ----
BH, M = 165, 24                                       # M: 위아래 여유(그린 뒤 잘라 냄)
bars = []
for seed, marks in ((1, 5), (2, 6), (3, 6)):
    rng = np.random.default_rng(300 + seed)
    p = Paint(BH + 2 * M, W, wrap_y=False)
    for y in (BH * 0.2, BH * 0.8, BH * 0.5):            # 전체를 가로로 길게
        p.stroke(rng.uniform(0, W), M + y + rng.uniform(-8, 8), rng.normal(0, 0.012), W * 0.98, BH * rng.uniform(0.55, 0.8), rng.uniform(-0.5, 0.9), rng.uniform(-0.01, 0.01), grain=0.34, ridge=0.5, rag=0.4)
    for i in range(marks):                              # 오른쪽 60%에 칼자국
        x = W * (0.46 + 0.5 * (i + rng.uniform(0.1, 0.9)) / marks)
        p.stroke(x, M + BH * rng.uniform(0.22, 0.80), rng.normal(0, 0.16) + (np.pi if rng.random() < 0.45 else 0), rng.uniform(130, 330), BH * rng.uniform(0.28, 0.52),
                 rng.uniform(0.3, 2.0), rng.uniform(-0.016, 0.022), grain=0.42, ridge=1.15)
    if seed != 1:                                       # 끝을 세로로 한 번 눌러 마무리
        p.stroke(W * 0.945, M + BH * 0.5, np.pi / 2 + rng.normal(0, 0.05), BH * 0.62, 78, 0.9, 0.006, grain=0.45, ridge=0.8, rag=0.5)
    bars.append(p.light(k=0.42, gloss=0.16)[M:-M])
save(gray(np.vstack(bars)), 'bar.webp', quality=84)

# ---- 가장자리: 둥글고 매끈한 턱, 가끔 물감이 삐져나옴 (9조각, 60px씩) ----
rng = np.random.default_rng(31)
N, R, PAD = 300, 46, 9
yy, xx = np.mgrid[0:N, 0:N] + 0.5
qx, qy = np.abs(xx - N / 2) - (N / 2 - PAD - R), np.abs(yy - N / 2) - (N / 2 - PAD - R)
sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - R
sd += noise(N, N, 30, 30) * 1.0 + noise(N, N, 12, 12) * 0.45
body = np.clip(0.5 - sd / 1.8, 0, 1)
below = np.roll(gaussian_filter(body, 2.6), (4, 1), (0, 1))        # 아래쪽으로 드리운 옅은 그림자
mask = np.maximum(body, below * 0.30)
save(Image.fromarray(np.dstack([np.zeros((N, N, 3)), mask * 255]).round().astype('uint8'), 'RGBA'), 'edge.webp', quality=80, alpha_quality=85)

dep = np.clip(-sd, 0, None)
lip = np.clip(0.75 + 0.55 * noise(N, N, 22, 22), 0.15, 1.8)        # 턱의 도톰함이 곳곳이 다름
z = 9.5 * (1 - np.exp(-dep / 5.5)) + lip * 3.4 * np.exp(-((dep - 7.5) / 4.2) ** 2)
z = gaussian_filter(z, 0.8)
gy, gx = np.gradient(z)
n = np.dstack([-gx, -gy, np.ones_like(z) * 1.1]); n /= np.linalg.norm(n, axis=2, keepdims=True)
L = np.array([-0.38, -0.66, 0.65]); L /= np.linalg.norm(L)
lit = np.clip(n @ L, 0, None) / L[2] - 1
lit *= np.clip((26 - dep) / 12, 0, 1)                              # 안쪽은 무늬에 맡긴다
rgb = np.where(((lit > 0) & (body >= 0.5))[..., None], 255, np.array((88, 48, 72)))
for name, hi in (('rim.webp', 0.78), ('rim-d.webp', 0.30)):        # rim-d: 어두운 화면용(빛을 약하게)
    a = np.where(lit > 0, np.clip(lit * 1.5 * hi / 0.78, 0, hi), np.clip(-lit * 0.30, 0, 0.22))
    a = np.where(body < 0.5, 0.12, a)
    save(Image.fromarray(np.dstack([rgb, a * 255]).round().astype('uint8'), 'RGBA'), name, quality=80, alpha_quality=85)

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
