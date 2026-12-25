"""붓터치 스타일(data-ui=paint)의 붓질 무늬를 만든다. 필요: numpy, pillow
  python3 scripts/gen-paint.py
paint/tex.webp  : 이어 붙여도 티 안 나는 붓결(흰 빛·어두운 그늘만, 바탕색은 CSS가 정함)
paint/edge.webp : 울퉁불퉁한 가장자리 모양(마스크, 9조각)
paint/rim.webp  : 가장자리에 물감이 모인 줄(9조각)
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', 'paint')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(27)


def noise(h, w, sx, sy, ang=0.0):
    """가로 sx, 세로 sy 만큼 번진 잡음. FFT라서 상하좌우가 이어진다."""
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


def save(im, name, q=70):
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', quality=q, alpha_quality=q, method=6)
    print(name, im.size, os.path.getsize(p), 'bytes')


# --- 붓결: 방향이 조금씩 다른 붓질을 부드러운 얼룩으로 섞는다
H, W = 420, 720
strokes = [noise(H, W, 95, 3.4, a) for a in (-0.04, 0.05, -0.10)]
blot = [noise(H, W, 60, 26, a) * 2.2 for a in (0.1, -0.1, 0.0)]
wts = np.exp(np.array(blot)); wts /= wts.sum(0)
hgt = sum(w * s for w, s in zip(wts, strokes))
# 물감 칼 자국: 얼룩의 경계에서 높이가 살짝 꺾인다
step = np.tanh(3 * noise(H, W, 60, 15, 0.05)) + np.tanh(3 * noise(H, W, 42, 20, -0.08)) * 0.8
hgt = hgt * 0.5 + step * 1.3
gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) / 2
gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) / 2
lit = gy * 1.0 + gx * 0.6
lit = lit / lit.std() * 0.20 + noise(H, W, 80, 34) * 0.17
save(rgba(lit, (92, 84, 110), 0.55, 0.085), 'tex.webp', 50)

# --- 가장자리: 둥근 네모를 잡음으로 흔든 거리장
N, R, PAD = 240, 26, 9
yy, xx = np.mgrid[0:N, 0:N] + 0.5
qx, qy = np.abs(xx - N / 2) - (N / 2 - PAD - R), np.abs(yy - N / 2) - (N / 2 - PAD - R)
sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - R
wob = noise(N, N, 18, 18) * 1.3 + noise(N, N, 5, 5) * 0.6 + noise(N, N, 1.6, 1.6) * 0.25
sd = sd + wob
mask = np.clip(0.5 - sd / 1.6, 0, 1)
save(Image.fromarray(np.dstack([np.zeros((N, N, 3)), mask * 255]).round().astype('uint8'), 'RGBA'), 'edge.webp', 80)

# 가장자리에서 약 2px 안은 어둡고 약 6px 안은 밝게(물감이 모여 솟은 느낌)
rim = np.exp(-((sd + 6.5) / 2.2) ** 2) * 0.75 - np.exp(-((sd + 1.8) / 2.0) ** 2) * (0.75 + 0.25 * np.tanh(noise(N, N, 14, 14)))
save(rgba(rim * np.clip(mask * 1.2, 0, 1), (86, 78, 104), 0.7, 0.17), 'rim.webp', 80)
