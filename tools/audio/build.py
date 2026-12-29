"""街道環境聲：把錄音剪成無縫循環。
用法：python tools/audio/build.py <放原始錄音的資料夾> [輸出資料夾]
需要 ffmpeg 和 numpy。原始錄音的網址在 docs/聲音來源.md，檔名就是 archive.org 的編號。
"""
import glob, os, subprocess, sys
import numpy as np

SR, PAD = 44100, .5          # PAD、LOOP 要和 js/audio.js 相同
SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'audio')


def load(name, start, dur, af):
    f = glob.glob(os.path.join(SRC, name + '.*'))[0]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(dur), '-i', f, '-af', af, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, 'f4').reshape(-1, 2).astype('f8')[:int(dur * SR)]


def level(x, k, sec=1.5):
    """k > 0：把平均音量往中間拉，忽大忽小會讓循環聽得出來；k < 0：拉開差距，讓經過的車更突出"""
    n = int(sec * SR); c = np.concatenate([[0], np.cumsum(np.pad((x ** 2).mean(1), (n // 2, n - n // 2 - 1), 'edge'))]); p = (c[n:] - c[:-n]) / n
    return x * ((np.median(p) / np.maximum(p, 1e-12)) ** (k / 2))[:, None]


def loop(x, sec, fade):
    """結尾和開頭用等功率交叉淡化接起來"""
    n, f = int(sec * SR), int(fade * SR); t = np.linspace(0, np.pi / 2, f)[:, None]; y = x[:n].copy()
    y[:f] = x[:f] * np.sin(t) + x[n:n + f] * np.cos(t); return y


def rms(x, db): return x * 10 ** (db / 20) / np.sqrt((x ** 2).mean())


def save(name, y, db):
    y = rms(y, db); y = np.tanh(y * 1.1) / 1.1; p = int(PAD * SR); y = np.vstack([y[-p:], y, y[:p]])
    out = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '96k', out], input=y.astype('f4').tobytes(), check=True)
    print(name, round(os.path.getsize(out) / 1024), 'KB  peak', round(float(np.abs(y).max()), 2))


def band(y):
    """每秒的中頻（800 Hz～5 kHz）能量：手機喇叭聽得到、最能代表「有車經過」的部分"""
    n = y.shape[0] // SR; f = np.fft.rfftfreq(SR, 1 / SR); m = (f > 800) & (f < 5000)
    return np.array([(np.abs(np.fft.rfft(y[i * SR:(i + 1) * SR].mean(1))[m]) ** 2).sum() for i in range(n)])


def soften(x):
    """壓低突然的一聲「啪」：10 毫秒的音量超過前後半秒中位數太多就拉回來。每次循環都聽到同一聲會很明顯"""
    n = SR // 100; m = len(x) // n; e = np.sqrt((x[:m * n] ** 2).reshape(m, n, 2).mean((1, 2))); w = np.pad(e, 25, 'wrap')
    mid = np.array([np.median(w[i:i + 51]) for i in range(m)]); g = np.minimum(1, 1.8 * mid / e); g = np.minimum(g, np.minimum(np.roll(g, 1), np.roll(g, -1)))
    print('壓低的短促聲響：', int((g < .7).sum()), '格'); t = (np.arange(len(x)) / n) - .5; return x * np.interp(t, np.arange(m), g)[:, None]


# 車聲：五段都不同的路口錄音疊在一起（同一段不重複用，才不會有回音感），每段先各自做成循環
CARS = 44
EQ = 'highpass=f=80,highpass=f=80,equalizer=f=2200:t=q:w=0.7:g=5'      # 少一點低頻轟聲，多一點引擎和輪胎聲
TAKES = [('aporee_19573_22731', 72), ('aporee_17594_20472', 38), ('aporee_17594_20472', 152), ('aporee_17594_20472', 298), ('aporee_19624_22794', 8)]
mix = None
for k, (name, at) in enumerate(TAKES):
    y = load(name, at, CARS + 3, EQ); y = loop(level(y, .4) if k == 0 else np.clip(level(y, -.7, .8), -9, 9), CARS, 3); y = y / np.sqrt(band(y).mean()) * (.6 if k == 0 else 1)   # 第一段是持續的車流，其他是一台一台經過
    if k % 2: y = y[:, ::-1]                                              # 左右對調，車子兩個方向都有
    if mix is None: mix = y; continue
    e, own = band(mix), band(y)                                          # 挑錯開幾秒，讓最安靜的時候也有車經過
    best = max(range(CARS), key=lambda t: np.sort(e + np.roll(own, t))[:12].mean()); mix = mix + np.roll(y, best * SR, 0); print(name, at, '錯開', best, '秒')
mix = level(soften(mix), .3); e = 10 * np.log10(band(mix)); print('車聲每秒起伏（最小、中位、最大，dB）', np.round([e.min() - np.median(e), 0, e.max() - np.median(e)], 1))
save('traffic', mix, -18)
# 人聲：擠滿人的大廳當底，加一點台灣學生聊天（錯開疊三層，聽不出內容）
base = rms(level(load('aporee_64542_74486', 20, 27, 'highpass=f=180'), .6), -20)
kids = sum(rms(level(load('aporee_18766_21777', s, 27, 'highpass=f=250,lowpass=f=5000'), .8), -20) for s in (14, 38, 62)) / 3 ** .5
save('crowd', loop(base + kids * .4, 24, 3), -20)
