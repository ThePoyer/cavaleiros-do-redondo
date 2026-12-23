# icone.py: gera o ícone do app (build/icon.ico, icon.png, icone.svg), as imagens da bandeja e os arquivos da marca, inclusive a versão Plus.
#   python build/icone.py        (usa o Chrome instalado pelo Playwright, e o Pillow)
# A marca (Afterglow): o rastro da última passada do radar. O trecho mais novo é grosso e aceso; os outros afinam. No Plus, o miolo vira +.
import io, math, os
from PIL import Image
from playwright.sync_api import sync_playwright

AQUI = os.path.dirname(os.path.abspath(__file__))
PUBLICO = os.path.join(AQUI, '..', 'renderer', 'public')
MARCA = os.path.join(AQUI, '..', '..', 'docs', 'marca')
FUNDO, BORDA, CLARO, ACENTO = '#0e1114', '#38424a', '#e7ebec', '#6fc1d6'
# Cada trecho: (de, até, raio de fora, raio de dentro), em graus a partir do topo, no sentido do relógio.
GRANDE = dict(trechos=[(0, 62, 112, 70), (70, 138, 110, 78), (140, 202, 107, 85), (210, 272, 104, 90), (280, 342, 101, 94)], miolo=22, mais=(33, 11))
# Em 32 px ou menos: três trechos e miolo maior. Com cinco, os finos somem e o que sobra parece ícone de carregando.
PEQUENO = dict(trechos=[(0, 84, 122, 66), (108, 196, 116, 80), (220, 300, 110, 88)], miolo=32, mais=(44, 16))


def setor(de, ate, fora, dentro):
    p = lambda r, g: (128 + r * math.sin(math.radians(g)), 128 - r * math.cos(math.radians(g)))
    (x1, y1), (x2, y2), (x3, y3), (x4, y4) = p(fora, de), p(fora, ate), p(dentro, ate), p(dentro, de)
    return f'M{x1:.2f} {y1:.2f}A{fora} {fora} 0 0 1 {x2:.2f} {y2:.2f}L{x3:.2f} {y3:.2f}A{dentro} {dentro} 0 0 0 {x4:.2f} {y4:.2f}Z'


def simbolo(g, plus, claro, acento):
    novo, *velhos = [setor(*t) for t in g['trechos']]
    c, t = g['mais']
    miolo = (f'<path d="M{128 - t} {128 - c}h{2 * t}v{c - t}h{c - t}v{2 * t}h{t - c}v{c - t}h{-2 * t}v{t - c}h{t - c}v{-2 * t}h{c - t}Z" fill="{acento}"/>'
             if plus else f'<circle cx="128" cy="128" r="{g["miolo"]}" fill="{claro}"/>')
    return f'<path d="{"".join(velhos)}" fill="{claro}"/><path d="{novo}" fill="{acento}"/>{miolo}'


def svg(miolo):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">{miolo}</svg>'


def icone(g, plus, pequeno):
    raio, escala = (44, 0.8) if pequeno else (56, 0.68)
    m = 128 * (1 - escala)
    return svg(f'<rect x="3" y="3" width="250" height="250" rx="{raio}" fill="{FUNDO}" stroke="{BORDA}" stroke-width="6"/><g transform="translate({m:.1f} {m:.1f}) scale({escala})">{simbolo(g, plus, CLARO, ACENTO)}</g>')


with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome')

    def png(s, n):
        pg = b.new_page(viewport={'width': n, 'height': n})
        pg.set_content(f'<body style="margin:0"><div style="width:{n}px;height:{n}px">{s}</div></body>')
        im = Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert('RGBA')
        pg.close()
        return im

    os.makedirs(MARCA, exist_ok=True)
    folha = Image.new('RGBA', (760, 560), '#2a2f33')
    for linha, plus in enumerate((False, True)):
        nome = 'icone-plus' if plus else 'icone'
        grande, pequeno = icone(GRANDE, plus, False), icone(PEQUENO, plus, True)
        imagens = {n: png(pequeno if n <= 32 else grande, n) for n in (16, 20, 24, 32, 48, 64, 128, 256)}
        destino = MARCA if plus else AQUI
        ico = os.path.join(destino, nome + '.ico' if plus else 'icon.ico')
        imagens[256].save(ico, sizes=[(n, n) for n in imagens], append_images=[imagens[n] for n in imagens if n != 256])
        imagens[256].save(os.path.join(destino, nome + '.png' if plus else 'icon.png'))
        open(os.path.join(destino, nome + '.svg'), 'w', encoding='utf-8').write(grande)
        sufixo = '-plus' if plus else ''
        open(os.path.join(MARCA, f'simbolo{sufixo}.svg'), 'w', encoding='utf-8').write(svg(simbolo(GRANDE, plus, CLARO, ACENTO)))
        open(os.path.join(MARCA, f'simbolo{sufixo}-uma-cor.svg'), 'w', encoding='utf-8').write(svg(simbolo(GRANDE, plus, '#000', '#000')))
        if not plus:
            imagens[32].save(os.path.join(PUBLICO, 'bandeja.png'))
            imagens[32].save(os.path.join(PUBLICO, 'favicon.png'))
        x = 12
        for n in (256, 128, 64, 48, 32, 24, 20, 16):
            folha.paste(imagens[n], (x, 12 + linha * 270), imagens[n])
            x += n + 12
    b.close()
folha.save(os.path.join(MARCA, 'folha.png'))
print('ícones gravados')
