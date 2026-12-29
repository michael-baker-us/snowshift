"""Make the mono Web Audio bank from CC0 field recordings. See docs/foley.md.
Run with numpy, scipy and soundfile in a separate venv. Cache lives outside git.
"""
from hashlib import sha256
from pathlib import Path
import sys
from urllib.request import urlopen

import numpy as np
from scipy.signal import butter, resample_poly, sosfilt
import soundfile as sf

sources = {
    612662: (9250976, "f2ebbd60e0cf082e1c1aa1908b5e28aaf7d8e1fb9517388f0aecde5ec03065b1"),
    612665: (9250976, "b87b574d661c93c28602d9ba7751b91d6bd11cc176eb8a70b79a759121982f65"),
    450943: (612689, "a98be6e36ca9135a06c5a3d66719a7a4667bb6182704869d1ee4502bb97317b3"),
    592379: (3728489, "342085da22ff566a83acd2896175e71af57e2e9c200d2b49dea0c7f94456473e"),
    683786: (14876768, "430512d94d5caac170ce3e1a95f671cea3f54f3d68b9700a75114bc8b457f0fe"),
}
cache = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/".cache"/"wildline-foley"
cache.mkdir(parents=True, exist_ok=True)
rate = 24000
clips = []

def add(name, recording, start, seconds, highpass, lowpass, seam=0):
    user, expected = sources[recording]
    path = cache / f"{recording}.mp3"
    if not path.exists():
        url = f"https://cdn.freesound.org/previews/{recording//1000}/{recording}_{user}-hq.mp3"
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    if sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Check source and license before replacing {path}")
    audio, hz = sf.read(path, always_2d=True)
    take = audio[round(start*hz):round((start+seconds+seam)*hz)].mean(axis=1)
    samples = resample_poly(take, rate, hz)
    samples = sosfilt(butter(3, (highpass, lowpass), 'band', fs=rate, output='sos'), samples)
    if seam:
        # Blend the tail into the head at constant power. A wrap now
        # crosses two consecutive PCM samples, even at variable speed.
        n = round(seam*rate)
        phase = np.linspace(0,np.pi/2,n)
        samples[:n] = samples[-n:]*np.cos(phase)+samples[:n]*np.sin(phase)
        samples = samples[:-n]
        samples *= .145/np.std(samples)
    else:
        samples[:120] *= np.linspace(0,1,120)
        samples[-2400:] *= np.linspace(1,0,2400)
        samples *= 1.45/np.max(abs(samples))
    assert len(samples)==round(seconds*rate)
    print(name, sum(map(len, clips))/rate, seconds)
    clips.extend([np.tanh(samples), np.zeros(rate//20)])

# Loop starts and lengths are in seconds in src/snow/audio/foley.ts.
add("glide", 612665, 2.36, 3.75, 155, 9600, .31)
add("scrape", 612662, .22, 3.15, 275, 10500, .23)
add("coast", 450943, 13.03, 1.55, 65, 2800, .14)
add("drive", 450943, 24.1, 1.95, 55, 7200, .18)
add("sweep", 592379, 3.94, .75, 160, 10500)
add("touch", 683786, 3.04, .55, 62, 9500)
add("slam", 683786, 7.03, .85, 44, 9000)
sf.write(Path(__file__).resolve().parents[1]/'src/assets/foley.flac', np.concatenate(clips),
         rate, subtype='PCM_16')
