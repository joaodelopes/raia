import sys, tifffile, numpy as np, json
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
a = tifffile.imread(src).astype(np.float32)
h, w = a.shape  # tile N39..N40, W8..W7; row0 = lat 40
lat0, lat1, lon0, lon1 = 39.355, 39.445, -7.49, -7.33
def r(lat): return int(round((40 - lat) * (h)))
def c(lon): return int(round((lon + 8) * (w)))
sub = a[r(lat1):r(lat0), c(lon0):c(lon1)]
print(sub.shape, sub.min(), sub.max())
N = 512
img = Image.fromarray(sub, mode='F').resize((N, N), Image.BICUBIC)
arr = np.asarray(img, dtype=np.float32)
arr.astype('<f4').tofile(out + '/terrain.f32')
# size in metres
mlat = 111320.0
mlon = 111320.0 * np.cos(np.radians((lat0 + lat1) / 2))
meta = dict(n=N, widthM=(lon1 - lon0) * mlon, depthM=(lat1 - lat0) * mlat,
            minH=float(arr.min()), maxH=float(arr.max()),
            lat0=lat0, lat1=lat1, lon0=lon0, lon1=lon1,
            source='Copernicus DEM GLO-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA')
json.dump(meta, open(out + '/terrain.json', 'w'), indent=1)
print(meta)
# preview
p = ((arr - arr.min()) / (arr.max() - arr.min()) * 255).astype(np.uint8)
Image.fromarray(p).save('/root/dem/preview.png')
