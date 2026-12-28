"""Bake tileable coastal joint relief (RG) and cavity shading (B).
Run from the project root with .venv/bin/python art/shale.py. Requires NumPy.
"""
import struct
import zlib
from pathlib import Path

import numpy as np

n = 768
rng = np.random.default_rng(117)
v, u = np.mgrid[:n, :n] / n


def noise(nx, ny):
    """Interpolated periodic values. Aspect sets the direction of erosion."""
    grid = rng.uniform(-1, 1, (ny, nx))
    x, y = u * nx, v * ny
    i, j = x.astype(int), y.astype(int)
    dx, dy = x-i, y-j
    x1, y1 = (i+1) % nx, (j+1) % ny
    return ((1-dx) * grid[j, i] + dx * grid[j, x1]) * (1-dy) + (
        (1-dx) * grid[y1, i] + dx * grid[y1, x1]) * dy


def fracture(x, y, nx, ny):
    """Piecewise planar blocks with chipped corners and narrow, eroded joints."""
    # Use jittered fracture centres and a mix of Euclidean and box distance.
    # Neighbouring cracks meet in T or Y junctions, and taper into hairlines.
    grid = rng.uniform(-1, 1, (ny, nx, 5))
    x, y = nx*x, ny*y
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    nearest, second = np.full((2,n,n), 10.)
    panel = np.zeros_like(x)
    for a in [-1,0,1]:
        for b in [-1,0,1]:
            cx, cy, depth, tilt, dip = np.moveaxis(grid[(j+a)%ny,(i+b)%nx],2,0)
            dx = x-i-b-.5-.45*cx
            dy = y-j-a-.5-.45*cy
            d = np.maximum(abs(dx), abs(dy)) + .27*np.hypot(dx,dy)
            second = np.minimum(second, np.maximum(nearest,d))
            panel = np.where(d<nearest, depth+.53*(tilt*dx+dip*dy), panel)
            nearest = np.minimum(nearest,d)
    crack = np.maximum(0, 1-(second-nearest)*8)
    return panel - .88*crack**1.6


# Warp the joint sets independently of the gently dipping lamination.
# A coarse break can run across several beds before the fracture changes.
x = u + .021*noise(5, 3) + .005*noise(16, 9) + .0016*noise(76, 51)
y = v + .012*noise(4, 4) + .0024*noise(18, 16) + .001*noise(64, 57)
# Vary the relative hardness of each bed and break up long vertical seams.
resistance = .52 + .4*noise(4,6) + .22*noise(7,15)
height = (.21+.36*resistance)*fracture(x, y, 14, 6)
height += .14*fracture(x+.009*noise(9, 7), y, 28, 15)
height += (.22-.15*resistance)*fracture(x+.019*noise(16, 5), y, 16, 47)
height += .059*fracture(x, y, 67, 126)
height += .066*noise(42, 9) + .044*noise(13, 132) + .024*noise(126, 183)
height += .012*noise(413, 492)
# Sample the local horizon along the wall. Cavities receive less skylight.
metres = 40/n
shade = np.zeros_like(height)
for direction in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)]:
    horizon = np.zeros_like(height)
    for d in (1,2,4,8,16,32,64):
        other = np.roll(height, (direction[0]*d, direction[1]*d), axis=(0,1))
        horizon = np.maximum(horizon, (other-height)/(metres*d*np.hypot(*direction)))
    shade += horizon/np.sqrt(1+horizon*horizon)/8

dx, dy = [(np.roll(height,1,k)-np.roll(height,-1,k))/(2*metres) for k in (1,0)]
length = np.sqrt(dx*dx+dy*dy+1)
rgb = np.stack([.5+.5*dx/length, .5-.5*dy/length, (1-shade)**1.45], axis=-1)
pixels = np.uint8(8 * np.round(31*np.clip(rgb, 0, 1)) + 4)


def chunk(tag, data):
    return struct.pack('>I', len(data))+tag+data+struct.pack('>I', zlib.crc32(tag+data))


raw = b''.join(b'\0'+row.tobytes() for row in pixels)
Path('src/assets/surfaces/shale.png').write_bytes(
    b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB',n,n,8,2,0,0,0))
    + chunk(b'IDAT',zlib.compress(raw,9)) + chunk(b'IEND',b''))
print(np.percentile(rgb[:,:,2], [5,30,50,75,95]))
