#!/usr/bin/env python3
"""Processa fotos, biografias e artigos recebidos em entrada/.

O script não lê nem envia GEDCOM. Os arquivos aprovados são incorporados
às estruturas públicas existentes; recusas permanecem na pasta de entrada.
"""
import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

from atualizar import upsert_bio
from blog_editorial import load_posts
from gerar_seo import ARTICLES, changes as seo_changes

BASE = Path(__file__).resolve().parent
MAX_PHOTO_BYTES = 20 * 1024 * 1024
MAX_PHOTO_PIXELS = 40_000_000
MAX_TEXT_BYTES = 300 * 1024
PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,63}\Z")


def read_json(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


def slug(value, limit=72):
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_value).strip("-")[:limit].rstrip("-") or "foto"


def resolve_id(value, people, aliases):
    if not ID_PATTERN.fullmatch(value):
        raise ValueError(f"ID inválido: {value}")
    canonical = aliases.get(value, value)
    if canonical not in people:
        raise ValueError(f"ID não encontrado no catálogo público: {value}")
    return canonical


def read_credits(path):
    credits = {}
    malformed = []
    if not path.is_file():
        return credits, malformed
    for number, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        filename, separator, credit = line.partition("=")
        filename, credit = filename.strip(), credit.strip()
        if not separator or not filename or not credit or "\n" in credit or "\r" in credit:
            malformed.append(f"creditos.txt, linha {number}: use arquivo = crédito.")
            continue
        credits[filename] = credit
    return credits, malformed


def convert_photo(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("O arquivo precisa ser uma fotografia normal, não um atalho.")
    if path.suffix.lower() not in PHOTO_EXTENSIONS:
        raise ValueError("Formato não aceito. Use JPG, JPEG, PNG ou WebP.")
    size = path.stat().st_size
    if size <= 0 or size > MAX_PHOTO_BYTES:
        raise ValueError("A fotografia deve ter até 20 MB.")
    try:
        from io import BytesIO
        from PIL import Image, ImageOps, UnidentifiedImageError
        with Image.open(path) as probe:
            if probe.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("O conteúdo não é uma imagem JPG, PNG ou WebP válida.")
            width, height = probe.size
            if width <= 0 or height <= 0 or width * height > MAX_PHOTO_PIXELS:
                raise ValueError("A fotografia ultrapassa o limite de 40 megapixels.")
            probe.verify()
        with Image.open(path) as image:
            image = ImageOps.exif_transpose(image).convert("RGB")
            image.thumbnail((1600, 1600))
            image.info.clear()
            buffer = BytesIO()
            image.save(buffer, "WEBP", quality=85, method=5)
            data = buffer.getvalue()
    except ImportError as exc:
        raise ValueError("A biblioteca Pillow não está instalada.") from exc
    except (OSError, UnidentifiedImageError) as exc:
        raise ValueError("Não foi possível ler a fotografia. Verifique o arquivo.") from exc
    if not (data[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        raise ValueError("A conversão para WebP não foi confirmada.")
    return data


def next_photo_name(gallery_dir, index, first_id, caption, reserved):
    stem = f"{first_id}--{slug(caption)}"
    existing = {item.get("file") for item in index if isinstance(item, dict)}
    name = stem + ".webp"
    suffix = 2
    while name in existing or name in reserved or (gallery_dir / name).exists():
        name = f"{stem}-{suffix}.webp"
        suffix += 1
    return name


def atomic_write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".entrada-tmp")
    temporary.write_bytes(data)
    temporary.replace(path)


def process(base=BASE):
    base = Path(base).resolve()
    entry = base / "entrada"
    photo_dir = entry / "fotos"
    history_dir = entry / "historias"
    blog_dir = entry / "blog"
    catalog = read_json(base / "data/catalogo-publico.json", {})
    people = catalog.get("individuals", {}) if isinstance(catalog, dict) else {}
    aliases = catalog.get("legacyIds", {}) if isinstance(catalog, dict) else {}
    if not isinstance(people, dict) or not people:
        raise ValueError("Catálogo público ausente ou inválido.")
    bio_path = base / "biografias.md"
    index_path = base / "galeria/indice.json"
    bio_text = bio_path.read_text(encoding="utf-8")
    gallery = read_json(index_path, [])
    if not isinstance(gallery, list):
        raise ValueError("O índice da galeria não contém uma lista válida.")

    accepted = []
    refused = []
    output_files = {}
    successful_inputs = []
    processed_credit_names = set()
    reserved_photo_names = set()

    # Fotos: ID--legenda.ext. O ID pode conter vários IDs separados por +.
    credits_path = photo_dir / "creditos.txt"
    credits, credit_errors = read_credits(credits_path)
    refused.extend(credit_errors)
    for path in sorted(photo_dir.iterdir()) if photo_dir.is_dir() else []:
        if not path.is_file() or path.name == "creditos.txt" or path.name.startswith("_EXEMPLO"):
            continue
        try:
            if path.suffix.lower() not in PHOTO_EXTENSIONS:
                raise ValueError("Formato não aceito. Use JPG, JPEG, PNG ou WebP.")
            if "--" not in path.stem:
                raise ValueError("Nome inválido. Use ID--legenda.ext.")
            raw_ids, caption = path.stem.split("--", 1)
            if not caption.strip():
                raise ValueError("Informe uma legenda depois de --.")
            supplied_ids = raw_ids.split("+")
            if not supplied_ids or any(not item for item in supplied_ids):
                raise ValueError("Informe um ou mais IDs separados por +.")
            canonical_ids = []
            for supplied in supplied_ids:
                canonical = resolve_id(supplied, people, aliases)
                if canonical not in canonical_ids:
                    canonical_ids.append(canonical)
            if len(canonical_ids) != len(supplied_ids):
                raise ValueError("O mesmo ID foi informado mais de uma vez.")
            filename = next_photo_name(base / "galeria", gallery,
                                       canonical_ids[0], caption, reserved_photo_names)
            image_bytes = convert_photo(path)
            reserved_photo_names.add(filename)
            gallery.append({
                "file": filename,
                "ids": canonical_ids,
                "title": caption.strip(),
                "caption": caption.strip(),
                "credit": credits.get(path.name, ""),
                "portrait": len(canonical_ids) == 1,
            })
            output_files[base / "galeria" / filename] = image_bytes
            successful_inputs.append(path)
            processed_credit_names.add(path.name)
            accepted.append(f"Foto: {path.name} → galeria/{filename}")
        except Exception as exc:
            refused.append(f"Foto {path.name}: {exc}")

    # Histórias: o nome do arquivo é o ID público da pessoa.
    bio_ids = set()
    for path in sorted(history_dir.iterdir()) if history_dir.is_dir() else []:
        if not path.is_file() or path.name.startswith("_EXEMPLO"):
            continue
        try:
            if path.suffix.lower() != ".md" or not re.fullmatch(r"[A-Za-z0-9-]+\.md", path.name):
                raise ValueError("Nome inválido. Use ID.md.")
            ident = resolve_id(path.stem, people, aliases)
            if ident in bio_ids:
                raise ValueError("Há mais de um arquivo para o mesmo ID público.")
            if path.stat().st_size > MAX_TEXT_BYTES:
                raise ValueError("O texto ultrapassa o limite de 300 KB.")
            body = path.read_text(encoding="utf-8-sig").strip()
            if not body:
                raise ValueError("O texto está vazio.")
            if re.search(r"^##[ \t]+ID:", body, re.I | re.M):
                raise ValueError("O texto não pode conter outro título ## ID:. Use ### nos subtítulos.")
            bio_text = upsert_bio(bio_text, ident, body)
            bio_ids.add(ident)
            successful_inputs.append(path)
            accepted.append(f"História: {path.name} → biografias.md ({ident})")
        except Exception as exc:
            refused.append(f"História {path.name}: {exc}")

    # Artigos: o formato e as categorias são os mesmos dos posts existentes.
    post_overrides = {}
    for path in sorted(blog_dir.iterdir()) if blog_dir.is_dir() else []:
        if not path.is_file() or path.name.startswith("_EXEMPLO"):
            continue
        try:
            if path.suffix.lower() != ".md" or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*\.md", path.name):
                raise ValueError("Nome inválido. Use letras minúsculas, números e hífens.")
            if path.stem == "index" or (base / "blog/posts" / path.name).exists():
                raise ValueError("Já existe um artigo com esse nome. Não sobrescrevi o original.")
            if path.stat().st_size > MAX_TEXT_BYTES:
                raise ValueError("O artigo ultrapassa o limite de 300 KB.")
            text = path.read_text(encoding="utf-8-sig")
            load_posts(base, ARTICLES, {path.name: text})
            image_match = re.search(r"^image:\s*(.*?)\s*$", text, re.M)
            if image_match and image_match.group(1):
                image_ref = image_match.group(1)
                if not re.fullmatch(r"/galeria/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g)", image_ref, re.I) or ".." in image_ref:
                    raise ValueError("A imagem do artigo deve apontar para um arquivo autorizado em /galeria/.")
                image_path = base / image_ref.lstrip("/")
                if not image_path.is_file() and image_path.name not in reserved_photo_names:
                    raise ValueError("A fotografia indicada no artigo não existe na galeria.")
            post_overrides[path.name] = text
            successful_inputs.append(path)
            accepted.append(f"Artigo: {path.name} → blog/posts/{path.name}")
        except Exception as exc:
            refused.append(f"Artigo {path.name}: {exc}")

    # Gera SEO uma única vez, usando os dados já preparados em memória.
    if accepted:
        try:
            seo = seo_changes(catalog, bio_text, gallery, base, post_overrides)
            output_files.update(seo)
            if bio_text != bio_path.read_text(encoding="utf-8"):
                output_files[bio_path] = bio_text.encode("utf-8")
            if gallery != read_json(index_path, []):
                output_files[index_path] = (json.dumps(gallery, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
            for filename, text in post_overrides.items():
                output_files[base / "blog/posts" / filename] = text.encode("utf-8")
            # Outputs are written before source files are removed. If a write
            # fails, the original uploads remain available for another attempt.
            for path, data in output_files.items():
                if data is None:
                    Path(path).unlink(missing_ok=True)
                else:
                    atomic_write(path, data)
        except Exception as exc:
            refused.append(f"Processamento final: não foi possível gerar/gravar as páginas públicas: {exc}")
            accepted = []
            successful_inputs = []
            output_files = {}

    # Consome somente as linhas de crédito e os envios que foram processados.
    changed_paths = {p.relative_to(base).as_posix() for p in output_files}
    if successful_inputs:
        for path in successful_inputs:
            path.unlink(missing_ok=True)
            changed_paths.add(path.relative_to(base).as_posix())
        if processed_credit_names and credits_path.is_file():
            remaining = []
            for raw in credits_path.read_text(encoding="utf-8-sig").splitlines():
                stripped = raw.strip()
                filename = stripped.partition("=")[0].strip()
                if not stripped or stripped.startswith("#") or filename not in processed_credit_names:
                    remaining.append(raw)
            if any(line.strip() and not line.lstrip().startswith("#") for line in remaining):
                atomic_write(credits_path, ("\n".join(remaining).rstrip() + "\n").encode("utf-8"))
            else:
                credits_path.unlink(missing_ok=True)
            changed_paths.add(credits_path.relative_to(base).as_posix())

    report_lines = [
        "# Relatório de entrada",
        "",
        f"Processados com sucesso: {len(accepted)}",
        f"Recusados: {len(refused)}",
        "",
        "## Entraram",
    ]
    report_lines.extend(f"- {item}" for item in accepted) if accepted else report_lines.append("- Nenhum arquivo processado.")
    report_lines.extend(["", "## Recusados — permanecem em entrada/"])
    report_lines.extend(f"- {item}" for item in refused) if refused else report_lines.append("- Nenhuma recusa.")
    report_lines.extend(["", "Arquivos \`_EXEMPLO\` são ignorados e nunca são processados."])
    return "\n".join(report_lines) + "\n", sorted(changed_paths)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Processa fotos, histórias e artigos da pasta entrada/.")
    parser.add_argument("--relatorio", help="Grava o relatório em Markdown neste caminho.")
    parser.add_argument("--lista-alteracoes", help="Grava a lista JSON dos caminhos alterados.")
    args = parser.parse_args(argv)
    try:
        report, changed = process(BASE)
        if args.relatorio:
            atomic_write(Path(args.relatorio), report.encode("utf-8"))
        else:
            print(report, end="")
        if args.lista_alteracoes:
            atomic_write(Path(args.lista_alteracoes), (json.dumps(changed, ensure_ascii=False) + "\n").encode("utf-8"))
        return 2 if "Recusados: 0" not in report else 0
    except Exception as exc:
        report = f"# Relatório de entrada\n\n**Falha grave:** {exc}\n"
        if args.relatorio:
            atomic_write(Path(args.relatorio), report.encode("utf-8"))
        else:
            print(report, file=sys.stderr, end="")
        if args.lista_alteracoes:
            atomic_write(Path(args.lista_alteracoes), "[]\n".encode("utf-8"))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
