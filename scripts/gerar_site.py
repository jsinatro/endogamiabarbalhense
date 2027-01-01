#!/usr/bin/env python3
"""Gera a pagina do Ramo do Autor sem alterar sua moldura aprovada."""
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re

try:
    import markdown
except ImportError:
    raise SystemExit("Dependencia ausente: instale python3-markdown (Fedora: sudo dnf install python3-markdown).")

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "conteudo/ramo-do-autor.md"
PAGE = ROOT / "ramo-do-autor/index.html"
ROMANS = ("I", "II", "III", "IV", "V", "VI", "VII")
SECTION_IDS = (
    "secao-i-pais-e-irmaos",
    "secao-ii-avos-tios-primos-paternos",
    "secao-iii-avos-tios-primos-maternos",
    "secao-iv-bisavos-tios-avos-paternos",
    "secao-v-bisavos-tios-avos-maternos",
    "secao-vi-trisavos-tios-bisavos-paternos",
    "secao-vii-trisavos-tios-bisavos-maternos",
)
STORIES = (
    "historia-mariano-aleixo",
    "historia-frei-murilo",
    "historia-joao-severino",
    "historia-jose-severino",
)
URL_ATTRIBUTES = re.compile(
    r'(?P<prefix>(?<![\w:-])(?:href|src|srcset)\s*=\s*)'
    r'(?P<quote>["\'])(?P<value>.*?)(?P=quote)',
    re.I | re.S,
)


def root_relative_url(value):
    lowered = value.lower()
    if value.startswith(("/", "#", "//")) or lowered.startswith(
        ("http://", "https://", "mailto:", "tel:", "data:")
    ):
        return value
    return "/" + value.removeprefix("./")


def root_relative_srcset(value):
    parts = []
    position = 0
    while position < len(value):
        separator_start = position
        while position < len(value) and (value[position].isspace() or value[position] == ","):
            position += 1
        parts.append(value[separator_start:position])
        if position == len(value):
            break

        url_start = position
        while position < len(value) and not value[position].isspace():
            position += 1
        candidate = value[url_start:position]
        trailing_commas = len(candidate) - len(candidate.rstrip(","))
        url = candidate[:-trailing_commas] if trailing_commas else candidate
        parts.append(root_relative_url(url) + "," * trailing_commas)
        if not trailing_commas:
            descriptor_start = position
            while position < len(value) and value[position] != ",":
                position += 1
            parts.append(value[descriptor_start:position])
    return "".join(parts)


def normalize_page_shell(html):
    html = re.sub(r"<base\b[^>]*>", "", html, flags=re.I)

    def normalize_attribute(match):
        name = match.group("prefix").split("=", 1)[0].strip().lower()
        value = match.group("value")
        if name == "srcset":
            value = root_relative_srcset(value)
        else:
            value = root_relative_url(value)
        return f'{match.group("prefix")}{match.group("quote")}{value}{match.group("quote")}'

    return URL_ATTRIBUTES.sub(normalize_attribute, html)


class TextoHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def texto_visivel(fragmento):
    parser = TextoHTML()
    parser.feed(fragmento)
    return re.sub(r"\s+", " ", "".join(parser.parts)).strip()


def replace_inner(html, start_marker, end_marker, replacement):
    start = html.index(start_marker) + len(start_marker)
    end = html.index(end_marker, start)
    return html[:start] + replacement + html[end:]


def main():
    if not SOURCE.is_file():
        raise SystemExit("Erro: conteudo/ramo-do-autor.md nao existe; pagina preservada.")
    source = SOURCE.read_text(encoding="utf-8")
    if not source.strip():
        raise SystemExit("Erro: conteudo/ramo-do-autor.md esta vazio; pagina preservada.")

    matches = list(re.finditer(r"(?m)^## (I|II|III|IV|V|VI|VII)\s*[–—-]\s*(.+)$", source))
    if len(re.findall(r"(?m)^##\s+", source)) != 7 or tuple(match.group(1) for match in matches) != ROMANS:
        raise SystemExit("Erro: o Markdown precisa conter as secoes I a VII; pagina preservada.")
    if len(re.findall(r"(?m)^\[Ver .+\]\(#[^)]+\)$", source)) != 18:
        raise SystemExit("Erro: eram esperados 18 links [Ver]; pagina preservada.")
    if not PAGE.is_file():
        raise SystemExit("Erro: pagina aprovada ausente para preservar a moldura; nenhum arquivo alterado.")

    # So permite as ancora numericas usadas pelo Markdown; rejeita HTML ativo.
    safe_source = re.sub(r'<a id="[0-9]+"></a>', "", source)
    if re.search(r"</?[A-Za-z][^>]*>", safe_source):
        raise SystemExit("Erro: HTML fora das ancoras numericas permitidas; pagina preservada.")

    approved = normalize_page_shell(PAGE.read_text(encoding="utf-8"))
    chapter_start = '<h2 id="secao-i-pais-e-irmaos">'
    closing_marker = '<p class="ramo-collaboration ramo-closing">'
    old_start = approved.index(chapter_start)
    old_end = approved.index(closing_marker, old_start)
    approved_chapters = approved[old_start:old_end]
    prefix = source[:matches[0].start()]
    prefix = re.sub(r"\A# [^\n]+\n+\*[^*\n]+\*\n*", "", prefix, count=1)
    intro = markdown.markdown(prefix.strip(), extensions=["extra"])
    chapters = markdown.markdown(source[matches[0].start():], extensions=["extra"])

    # IDs das secoes e das pessoas continuam permanentes e compartilhaveis.
    for match, section_id in zip(matches, SECTION_IDS):
        roman, title = match.groups()
        label = escape(f"{roman} – {title}")
        old = f"<h2>{label}</h2>"
        new = f'<h2 id="{section_id}">{label}</h2>'
        if old not in chapters:
            raise SystemExit(f"Erro: nao foi possivel gerar a secao {roman}; pagina preservada.")
        chapters = chapters.replace(old, new, 1)
    chapters = re.sub(
        r'(?:<p>\s*)?<a id="([0-9]+)"></a>(?:\s*</p>)?\s*<h([3-6])>(.*?)</h\2>',
        r'<h\2 id="\1">\3</h\2>',
        chapters,
        flags=re.S,
    )

    # Copia IDs de cabecalhos aprovados que nao estao escritos no Markdown.
    for old_heading in re.finditer(r'<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</h\1>', approved_chapters, re.S):
        anchor, title = old_heading.group(2), texto_visivel(old_heading.group(3))
        if f'id="{anchor}"' in chapters:
            continue
        candidates = list(re.finditer(r"<h([1-6])>(.*?)</h\1>", chapters, re.S))
        target = next((m for m in candidates if texto_visivel(m.group(2)) == title), None)
        if not target:
            raise SystemExit(f"Erro: destino do ID aprovado nao encontrado: {anchor}; pagina preservada.")
        heading = target.group(0).replace(f"<h{target.group(1)}>", f'<h{target.group(1)} id="{anchor}">', 1)
        chapters = chapters[:target.start()] + heading + chapters[target.end():]

    mariano = re.search(r'<p\b[^>]*\bid="historia-mariano-aleixo"[^>]*>.*?</p>', approved, re.S)
    marker = "Segundo o jornal "
    if not mariano or chapters.count(marker) != 1:
        raise SystemExit("Erro: nao foi possivel preservar a historia de Mariano; pagina preservada.")
    position = chapters.index(marker)
    paragraph = chapters.rfind("<p>", 0, position)
    chapters = chapters[:paragraph] + mariano.group(0) + "\n" + chapters[paragraph:]

    toc = "".join(
        f'<li><a href="#{section_id}">{escape(f"{match.group(1)} – {match.group(2)}")}</a></li>'
        for match, section_id in zip(matches, SECTION_IDS)
    )
    result = replace_inner(approved, '<div class="ramo-introduction-copy">', "</div>", intro)
    result = replace_inner(result, '<ol>', "</ol>", toc)
    result = replace_inner(
        result,
        '<details class="ramo-index-mobile"><summary>Índice das seções</summary><ol>',
        "</ol>",
        toc,
    )
    start = result.index(chapter_start)
    end = result.index(closing_marker, start)
    result = result[:start] + chapters + "\n      " + result[end:]
    result = normalize_page_shell(result)

    # A diferenca de texto bloquearia a gravacao, evitando regressao ou exposicao.
    old_intro = approved.split('<div class="ramo-introduction-copy">', 1)[1].split("</div>", 1)[0]
    new_intro = result.split('<div class="ramo-introduction-copy">', 1)[1].split("</div>", 1)[0]
    new_start = result.index(chapter_start)
    new_end = result.index('<p class="ramo-collaboration ramo-closing">', new_start)
    if texto_visivel(old_intro) != texto_visivel(new_intro):
        raise SystemExit("Erro: o texto introdutorio difere da pagina aprovada; pagina preservada.")
    if texto_visivel(approved[old_start:old_end]) != texto_visivel(result[new_start:new_end]):
        raise SystemExit("Erro: o Markdown difere do texto aprovado; pagina preservada.")
    if approved.split("</head>", 1)[0] != result.split("</head>", 1)[0]:
        raise SystemExit("Erro: o cabecalho SEO foi alterado; pagina preservada.")
    if re.search(r"<base\b", result, re.I):
        raise SystemExit("Erro: a pagina nao pode conter elemento base; pagina preservada.")
    if re.search(r"\blivro\b", texto_visivel(result), re.I):
        raise SystemExit("Erro: termo proibido no texto publico; pagina preservada.")
    if any(f'id="{story}"' not in result for story in STORIES):
        raise SystemExit("Erro: uma das quatro ancoras de historias esta ausente; pagina preservada.")
    ver_links = re.findall(r'<a\b[^>]*href="#([^"]+)"[^>]*>\s*Ver\b', result)
    target_ids = set(re.findall(r'\bid="([^"]+)"', result))
    missing_targets = sorted(set(ver_links) - target_ids)
    if len(ver_links) != 18 or missing_targets:
        raise SystemExit(f"Erro: foram gerados {len(ver_links)} links [Ver]; destinos ausentes: {missing_targets}; pagina preservada.")

    temporary = PAGE.with_name(PAGE.name + ".tmp")
    temporary.write_text(result, encoding="utf-8")
    temporary.replace(PAGE)
    print("Pagina gerada: 18 links [Ver] e 4 ancoras de historias.")


if __name__ == "__main__":
    main()
