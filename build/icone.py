# icone.py: gera build/icon.ico, build/icone.svg e as imagens da bandeja a partir do mesmo desenho da távola.
#   python build/icone.py        (usa o Chrome instalado pelo Playwright, e o Pillow)
import io, math, os
from PIL import Image
from playwright.sync_api import sync_playwright

AQUI = os.path.dirname(os.path.abspath(__file__))
PUBLICO = os.path.join(AQUI, '..', 'renderer', 'public')
ACO, ARO, MARFIM, CELESTE, FUNDO = '#39414b', '#5d6875', '#ede8dc', '#86bed8', '#15181c'


def ponto(g, r):
    a = math.radians(g - 90)
    return 100 + r * math.cos(a), 100 + r * math.sin(a)


def desenho(fatias, folga, miolo, rosa):
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="97" fill="{FUNDO}" stroke="{ARO}" stroke-width="6"/>']
    for i in range(fatias):
        m = i * 360 / fatias
        a, b = m - 180 / fatias + folga / 2, m + 180 / fatias - folga / 2
        (x1, y1), (x2, y2), (x3, y3), (x4, y4) = ponto(a, 87), ponto(b, 87), ponto(b, miolo + 6), ponto(a, miolo + 6)
        cor = MARFIM if i % 2 == 0 else ACO
        p.append(f'<path d="M{x1:.2f} {y1:.2f}A87 87 0 0 1 {x2:.2f} {y2:.2f}L{x3:.2f} {y3:.2f}A{miolo+6} {miolo+6} 0 0 0 {x4:.2f} {y4:.2f}Z" fill="{cor}"/>')
    if rosa:
        p.append(''.join(f'<ellipse cx="100" cy="{100-miolo*.55:.1f}" rx="{miolo*.36:.1f}" ry="{miolo*.42:.1f}" fill="{CELESTE}" transform="rotate({g} 100 100)"/>' for g in range(0, 360, 72)))
        p.append(f'<circle cx="100" cy="100" r="{miolo*.24:.1f}" fill="{MARFIM}"/>')
    else:
        p.append(f'<circle cx="100" cy="100" r="{miolo}" fill="{CELESTE}"/>')
    return ''.join(p) + '</svg>'


GRANDE, PEQUENO = desenho(12, 2.4, 30, True), desenho(8, 7, 24, False)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome')
    def png(svg, n):
        pg = b.new_page(viewport={'width': n, 'height': n})
        pg.set_content(f'<body style="margin:0"><div style="width:{n}px;height:{n}px">{svg}</div></body>')
        im = Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert('RGBA')
        pg.close()
        return im
    imagens = {n: png(PEQUENO if n <= 32 else GRANDE, n) for n in (16, 20, 24, 32, 48, 64, 128, 256)}
    b.close()
imagens[256].save(os.path.join(AQUI, 'icon.ico'), sizes=[(n, n) for n in imagens], append_images=[imagens[n] for n in imagens if n != 256])
imagens[256].save(os.path.join(AQUI, 'icon.png'))
imagens[32].save(os.path.join(PUBLICO, 'bandeja.png'))
imagens[32].save(os.path.join(PUBLICO, 'favicon.png'))
open(os.path.join(AQUI, 'icone.svg'), 'w', encoding='utf-8').write(GRANDE)
folha = Image.new('RGBA', (560, 280), '#2a2a2a')
x = 8
for n in (256, 128, 64, 48, 32, 24, 16):
    folha.paste(imagens[n], (x, 12), imagens[n]); x += n + 8 if n > 16 else 0
    if x > 520: break
folha.save(os.path.join(AQUI, '..', '.teste', 'icones.png'))
print('icone gravado')
