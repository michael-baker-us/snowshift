"""Bake a seamless wind-ripple slope field and aerated foam mask (numpy)."""
from pathlib import Path
import struct
import zlib
import numpy as np

n=512
rng=np.random.default_rng(83)
v,u=np.mgrid[:n,:n]/n
k=np.fft.fftfreq(n)*n
y,x=np.meshgrid(k,k)
freq=np.hypot(x,y)
def normalize(a):
    return (a-a.mean())/a.std()
def band(f):
    spectrum=np.fft.fft2(rng.standard_normal((n,n)))
    return normalize(np.fft.ifft2(spectrum*freq**2*np.exp(-((freq/f)**2))).real)

# Directional power and a short-wave cutoff keep both partials band limited.
k2=(x*.84+y*.54)**2
spectrum=np.fft.fft2(rng.standard_normal((n,n)))*np.sqrt(.12+k2/(1+freq**2))*np.exp(-(freq/104)**2-55/(1+freq**2))/(1+freq**2)
slopes=[normalize(np.fft.ifft2(spectrum*1j*a).real) for a in [x,y]]
# Warp a periodic cellular field to give foam holes, strands and broken edges.
u+=.007*band(8)+.002*band(24)
v+=.007*band(8)+.002*band(24)
cells=31
points=rng.uniform(.12,.88,(2,cells,cells))
r=np.full((2,n,n),4.)
for i in range(-1,2):
    for j in range(-1,2):
        p=np.floor(u*cells).astype(int)+i
        q=np.floor(v*cells).astype(int)+j
        du,dv=points[:,p%cells,q%cells]
        d=np.hypot(p+du-u*cells,q+dv-v*cells)
        r[1]=np.minimum(r[1],np.maximum(d,r[0]))
        r[0]=np.minimum(d,r[0])
lace=np.exp(-6*(r[1]-r[0]))
field=normalize(.62*band(4)+.65*band(11)+.53*band(29)+.33*band(72)+.23*band(154)+1.34*lace)
pixels=np.stack([*slopes,field],axis=2)
rgb=np.uint8(np.clip(128+pixels*43,0,255))
def chunk(tag,data):
    return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
raw=b''.join(b'\0'+row.tobytes() for row in rgb)
Path('src/assets/chop.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b''))
