"""The landscapes outside the windows: Poly Haven panoramas (CC0) -> assets/views/<id>.webp + a small picture for the chooser.
The photo's own sky is cut out (alpha), because src/world/scenery.js paints the sky for every hour and weather.
Usage: python tools/build_views.py [id ...]      needs numpy, scipy, pillow, opencv-python-headless
Rows are not even: elevation = 34 - 84 * s^1.5 (s = 0 top .. 1 bottom), so the horizon gets most of the pixels.
"""
import os, sys, urllib.request
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); CACHE = os.path.join(ROOT, 'blender', 'cache', 'views'); OUT = os.path.join(ROOT, 'assets', 'views')
URL = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/{}.jpg'
# land_below: always land under this elevation; edge: how sharp an outline is; gaps: (u0, u1, lowest elevation) where the bright strip at the horizon is sky
VIEWS = {
    'desert': dict(src='klippad_sunrise_2', thumb=(.36, .60)),
    'sea': dict(src='simons_town_rocks', land_below=0.0, thumb=(.47, .71)),
    'snow': dict(src='stierberg_sunrise', land_below=-0.5, edge=30, gaps=[(.50, .61, -2.2)], thumb=(.55, .79)),
    'city': dict(src='sunset_jhbcentral', gaps=[(.355, .50, -.4), (.55, .71, 0.2)], thumb=(.28, .52)),
}
W, H = 6144, 1152

def load(src):
    os.makedirs(CACHE, exist_ok=True); p = os.path.join(CACHE, src + '.jpg')
    if not os.path.exists(p):
        with urllib.request.urlopen(urllib.request.Request(URL.format(src), headers={'User-Agent': 'vr-lab-build/0.1'}), timeout=120) as r, open(p, 'wb') as f: f.write(r.read())
    return cv2.cvtColor(np.asarray(Image.open(p).convert('RGB')), cv2.COLOR_RGB2BGR)

def land_mask(pano, land_below=None, edge=46, gaps=(), **_):
    """Land = 1 on a 3072 x 660 strip (rows 300..960 of 1536): flood the smooth sky from the top, then GrabCut the outline."""
    im = cv2.resize(pano, (3072, 1536), interpolation=cv2.INTER_AREA)[300:960]; h, w = im.shape[:2]
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32)
    g = np.max([np.hypot(cv2.Sobel(lab[:, :, k], cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(lab[:, :, k], cv2.CV_32F, 0, 1, ksize=3)) for k in range(3)], 0)
    el = (90 - (np.arange(h) + 300) * 180 / 1536)[:, None] * np.ones((1, w))
    free = cv2.erode((g < edge).astype(np.uint8), np.ones((3, 3))); free[:25] = 1; free[el < (-0.5 if land_below is None else land_below)] = 0
    _, l = cv2.connectedComponents(free, connectivity=4); sky = (l == l[0, 0]).astype(np.uint8)
    m = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    m[cv2.dilate(sky, np.ones((7, 7))) > 0] = cv2.GC_PR_BGD; m[cv2.erode(sky, np.ones((9, 9))) > 0] = cv2.GC_BGD
    m[el < (-3 if land_below is None else land_below)] = cv2.GC_FGD
    out, T = np.zeros((h, w), np.uint8), 512
    pad, mp = np.concatenate([im, im[:, :T]], 1), np.concatenate([m, m[:, :T]], 1)
    for x in range(0, w, T // 2):                      # tile by tile: the colour models stay local
        a, b = pad[:, x:x + T].copy(), mp[:, x:x + T].copy()
        cv2.grabCut(a, b, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK)
        k = ((b == 1) | (b == 3)).astype(np.uint8)
        for c in range(T // 4, 3 * T // 4): out[:, (x + c) % w] = k[:, c]
    for u0, u1, lo in gaps:
        a, b = int(u0 * w), int(u1 * w); L, B = lab[:, a:b, 0], lab[:, a:b, 2]
        cand = ((L > 172) & (B > 126) & (el[:, a:b] > lo)) | (out[:, a:b] == 0)
        _, l = cv2.connectedComponents(cand.astype(np.uint8), connectivity=4); out[:, a:b][l == l[0, 0]] = 0
    _, l = cv2.connectedComponents(1 - out, connectivity=8); land = (l != np.bincount(l[0]).argmax()).astype(np.uint8)
    n, l, st, _ = cv2.connectedComponentsWithStats(land, connectivity=8)
    return np.isin(l, [i for i in range(1, n) if st[i, 4] > 4000]).astype(np.float32)

def build(name):
    o = VIEWS[name]; pano = load(o['src']); land = land_mask(pano, **o); ph, pw = pano.shape[:2]
    s = (np.arange(H) + .5) / H; el = 34 - 84 * s ** 1.5
    mx = ((np.arange(W, dtype=np.float32) + .5) / W)[None, :].repeat(H, 0); my = ((90 - el) / 180).astype(np.float32)[:, None].repeat(W, 1)
    rgb = cv2.remap(cv2.GaussianBlur(pano, (0, 0), pw / W * .35), mx * pw - .5, my * ph - .5, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
    full = np.concatenate([np.zeros((300, 3072)), land, np.ones((576, 3072))]).astype(np.float32)
    a = np.clip((cv2.remap(gaussian_filter(full, .8, mode=('nearest', 'wrap')), mx * 3072 - .5, my * 1536 - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) - .5) / .5, 0, 1)
    idx = distance_transform_edt(a < .95, return_distances=False, return_indices=True); rgb = rgb[idx[0], idx[1]]     # land colours grow into the sky: no halo
    # alpha never reaches 0, so no browser throws the colours under it away
    rgba = np.dstack([cv2.cvtColor(rgb, cv2.COLOR_BGR2RGB), np.round((.1 + .9 * a) * 255).astype(np.uint8)])
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, name + '.webp')
    Image.fromarray(rgba, 'RGBA').save(p, quality=76, alpha_quality=80, method=4, exact=True)
    u0, u1 = o['thumb']; y0, y1 = int(.40 * ph), int((.40 + (u1 - u0) * 2 * .52) * ph)
    Image.fromarray(cv2.cvtColor(cv2.resize(pano[y0:y1, int(u0 * pw):int(u1 * pw)], (400, 208), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)).save(os.path.join(OUT, name + '_s.webp'), quality=80)
    print(name, os.path.getsize(p) // 1024, 'KB')

for n in sys.argv[1:] or VIEWS: build(n)
