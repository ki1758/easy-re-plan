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
from scipy.ndimage import gaussian_filter, binary_fill_holes, binary_closing, label, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'paint')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(33)


def save(im, name, **kw):
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', method=6, **kw)
    print(name, im.size, os.path.getsize(p), 'bytes')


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
    paint(short(t), short(a), f's{i}', *sh); paint(t, a, f'l{i}', *sh)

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
for name, hi, sh in (('slab.webp', 3.4, 0.62), ('slab-d.webp', 0.5, 1.0)):
    g = 0.5 + np.where(acc > 0, acc * hi, acc * sh)
    save(Image.fromarray((np.clip(g, 0, 1) * 255).round().astype('uint8'), 'L').convert('RGB'), name, quality=80)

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
