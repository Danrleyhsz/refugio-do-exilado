# Gera os assets visuais a partir de logo-sem-texto.png (arte do cristal espectral).
# Uso: python scripts/make-logo-assets.py
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC = os.path.join(ROOT, "logo-sem-texto.png")
im = Image.open(SRC).convert("RGBA")
w, h = im.size

def save(img, path, size=None):
    if size:
        img = img.resize(size, Image.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    print(path, img.size, os.path.getsize(path) // 1024, "KB")

# Icone do app (512) e favicon (64): a arte quadrada inteira
save(im, os.path.join(ROOT, "build", "icon.png"), (512, 512))
save(im, os.path.join(ROOT, "renderer", "public", "favicon.png"), (64, 64))

# Brasao do topo: recorte do cristal (proporcao vertical, igual ao slot 52x104)
box = (int(w * 0.165), int(h * 0.105), int(w * 0.845), int(h * 0.875))
crystal = im.crop(box)
save(crystal, os.path.join(ROOT, "renderer", "public", "brand", "crystal.png"), (512, 594))

# Splash: arte inteira reduzida (carregada em base64 pela splash-page.cjs)
save(im, os.path.join(ROOT, "main", "src", "windowing", "splash", "crystal-splash.png"), (800, 800))

# Fundo sutil do app: faixa superior de pedras (sem o cristal), para usar com opacidade baixa
stones = im.crop((0, 0, w, int(h * 0.30))).convert("RGB")
save(stones, os.path.join(ROOT, "renderer", "public", "brand", "stones.jpg"), (1200, 336))
print("OK")
