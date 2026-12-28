"""Bake the short, directional sea into a looping 3D texture. Requires NumPy."""
from pathlib import Path
import numpy as np

SIZE, FRAMES, PERIOD, WIDTH = 96, 72, 9, 36
rng = np.random.default_rng(617)
frequency = np.fft.fftfreq(SIZE, WIDTH / SIZE) * 2 * np.pi
kx, kz = np.meshgrid(frequency, frequency)
k = np.hypot(kx, kz)
k[0, 0] = 1  # The zero component is removed below.
direction = (kx * 0.54 + kz * 0.842) / k

# A band of the Phillips spectrum. Long waves live in swell.ts. Capillary
# detail comes from chop.png. Snap omega to complete cycles for a seamless loop.
power = (0.06 + np.maximum(direction, 0) ** 3) / k**4
power *= np.exp(-(0.84/k)**4 - (k/4.8)**4)
power[0, 0] = 0
modes = np.sqrt(power) * (rng.normal(size=k.shape) + 1j*rng.normal(size=k.shape))
modes *= 0.133 / np.fft.ifft2(modes).real.std()
cycles = np.rint(np.sqrt(9.81*k) * PERIOD / (2*np.pi))

def sample(frame):
    h = modes * np.exp(-2j*np.pi*cycles*frame/FRAMES)

    def field(multiplier):
        return np.fft.ifft2(h*multiplier).real

    # Horizontal orbital convergence. Compressing both axes also
    # steepens the slopes, which are stored in world coordinates.
    a = 1 - field(kx*kx/k)
    b = 1 - field(kz*kz/k)
    c = -field(kx*kz/k)
    determinant = a*b - c*c
    dx, dz = field(1j*kx), field(1j*kz)
    limit = np.maximum(0.38, determinant)
    slope_x = (b*dx - c*dz) / limit
    slope_z = (a*dz - c*dx) / limit
    breaking = np.clip((0.558 - determinant) / 0.21, 0, 1)
    return field(1), slope_x, slope_z, breaking

frames = [sample(i) for i in range(FRAMES)]
foam = np.zeros_like(k)
output = []
# Warm up for a full period so a breaker in the final frame leaves
# foam in the first. Drift downwind and disperse the aerated patches.
for i, (y, dx, dz, breaking) in enumerate(frames*2):
    foam = 0.61*foam + 0.15*np.roll(foam, 1, 1) + 0.24*np.roll(foam, 1, 0)
    foam = np.maximum(breaking, foam * np.exp(-PERIOD / FRAMES / 1.57))
    if i >= FRAMES:
        output.append(np.stack([dx*0.74 + 0.5, dz*0.74 + 0.5, y + 0.5, foam], axis=-1))

pixels = np.uint8(np.clip(np.rint(np.stack(output)*255), 0, 255))
Path('src/assets/windsea.bin').write_bytes(pixels.tobytes())
