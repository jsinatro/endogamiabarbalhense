#!/usr/bin/env python3
"""Valida e incorpora o GEDCOM público ao catálogo e às páginas públicas."""
import argparse
import json
from pathlib import Path

from gerar_catalogo import build, records, person, shared_notes, ROOT_FS, BOOK_ID
from preparar_gedcom_publico import validate_public_value
from gerar_seo import changes as seo_changes
from atualizar import catalog_preview
from validar_publicacao import PublicationIntegrityError, transition_findings_allow_historical_graph

BASE = Path(__file__).resolve().parent
INPUT = BASE / "entrada/gedcom-publico.ged"
DESTINATION = BASE / "fonte/gedcom-publico.ged"
CATALOG = BASE / "data/catalogo-publico.json"
BIO = BASE / "biografias.md"
GALLERY = BASE / "galeria/indice.json"

INDI_LEVEL1 = {"NAME", "SEX", "BIRT", "DEAT", "BURI", "NICK", "_AKA",
               "REFN", "_FSFTID", "_ATLASID", "FAMC", "FAMS"}
FAM_LEVEL1 = {"HUSB", "WIFE", "CHIL", "MARR", "RESN", "_NEXO_PRIVACY",
              "_LIVING", "LIVING", "_NEXO_ALT"}


def atomic_write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".gedcom-publico-tmp")
    temporary.write_bytes(data)
    temporary.replace(path)


def validate_public_source(source, catalog, previous):
    all_records = records(source)
    notes = shared_notes(all_records)
    indi_count = 0
    public_by_xref = {
        item.get("gedcomId"): (ident, item)
        for ident, item in catalog.get("individuals", {}).items()
    }
    for xref, record_type, lines in all_records:
        if record_type not in {"HEAD", "INDI", "FAM", "TRLR"}:
            raise ValueError("O GEDCOM público contém um tipo de registro não permitido.")
        if record_type == "INDI":
            indi_count += 1
            for level, tag, value in lines:
                validate_public_value(tag, value)
                if level == 1 and tag == "REFN" and not BOOK_ID.fullmatch(value):
                    raise ValueError("Numeração REFN inválida no GEDCOM público.")
                allowed = (tag in INDI_LEVEL1 if level == 1 else
                           tag in {"DATE", "PLAC", "NICK", "_AKA", "PEDI", "STAT"} if level == 2 else False)
                if not allowed:
                    raise ValueError(f"Campo não permitido no GEDCOM público: {tag}.")
            projected = person(xref, lines, notes)
            if projected is None:
                raise ValueError("O GEDCOM público contém pessoa sem óbito documentado ou protegida.")
            public_record = public_by_xref.get(str(xref or "").strip("@"))
            if not public_record:
                raise ValueError("Pessoa do GEDCOM público sem correspondência no catálogo.")
            public_id, _ = public_record
            old_identity = previous.get("individuals", {}).get(public_id, {})
            for level, tag, value in lines:
                if level != 1:
                    continue
                if tag == "_FSFTID":
                    allowed_fs = old_identity.get("familySearchId", "")
                    if value.upper() != (allowed_fs or "").upper() and not (
                        public_id == "0" and value.upper() == ROOT_FS
                    ):
                        raise ValueError("O GEDCOM público contém ID FamilySearch que não estava autorizado no catálogo anterior.")
                elif tag == "_ATLASID" and value != old_identity.get("atlasId", ""):
                    raise ValueError("O GEDCOM público contém ID Atlas que não estava autorizado no catálogo anterior.")
        elif record_type == "FAM":
            for level, tag, value in lines:
                validate_public_value(tag, value)
                allowed = (tag in FAM_LEVEL1 if level == 1 else tag == "DATE" if level == 2 else False)
                if not allowed:
                    raise ValueError(f"Campo não permitido em família no GEDCOM público: {tag}.")
        elif record_type == "HEAD":
            for level, tag, value in lines:
                if not (level == 1 and tag in {"SOUR", "GEDC", "CHAR"}
                        or level == 2 and tag == "VERS"):
                    raise ValueError(f"Metadado não permitido no cabeçalho GEDCOM: {tag}.")
    if indi_count != len(catalog.get("individuals", {})):
        raise ValueError("O GEDCOM público contém registros individuais extras ou não elegíveis.")


def _person_rows(old, new, ids):
    return [f"- {new.get(i, old.get(i, {})).get('name', '(sem nome)')} — {i}" for i in sorted(ids)]


def process(relatorio=None, lista_alteracoes=None):
    if not INPUT.is_file():
        report = "# Relatório do GEDCOM público\n\nNenhum arquivo de entrada enviado nesta contribuição.\n"
        if relatorio:
            atomic_write(relatorio, report.encode("utf-8"))
        if lista_alteracoes:
            atomic_write(lista_alteracoes, b"[]\n")
        return report, []
    previous = json.loads(CATALOG.read_text(encoding="utf-8"))
    source = INPUT.read_text(encoding="utf-8-sig")
    candidate = build(source, previous, allow_historical_graph=True)
    validate_public_source(source, candidate, previous)

    old_people = previous.get("individuals", {})
    new_people = candidate.get("individuals", {})
    old_ids, new_ids = set(old_people), set(new_people)
    added, removed = new_ids - old_ids, old_ids - new_ids
    modified = {
        ident for ident in old_ids & new_ids
        if {k: v for k, v in old_people[ident].items() if k != "gedcomId"}
        != {k: v for k, v in new_people[ident].items() if k != "gedcomId"}
    }

    integrity = transition_findings_allow_historical_graph(previous, candidate)
    if integrity:
        raise PublicationIntegrityError(integrity)

    bio_text = BIO.read_text(encoding="utf-8")
    gallery = json.loads(GALLERY.read_text(encoding="utf-8"))
    summary = catalog_preview(previous, candidate, bio_text, gallery)
    if summary["orphaned"]:
        rows = "\n".join(f"- {ident} — {kind}" for ident, kind in summary["orphaned"])
        raise ValueError(
            "Retirada bloqueada: existem fotografias ou biografias vinculadas às pessoas. "
            "Corrija os vínculos antes de reenviar.\n" + rows
        )

    confirmation = BASE / "entrada/CONFIRMAR-RETIRADAS.txt"
    if removed:
        expected = str(len(removed))
        supplied = confirmation.read_text(encoding="utf-8-sig").strip() if confirmation.is_file() else ""
        if supplied != expected:
            raise ValueError(
                f"Retirada de {len(removed)} pessoa(s) bloqueada. Para autorizar esta contribuição, "
                f"crie entrada/CONFIRMAR-RETIRADAS.txt contendo somente: {expected}"
            )
    elif confirmation.is_file() and confirmation.read_text(encoding="utf-8-sig").strip():
        raise ValueError("Há confirmação de retiradas, mas nenhuma pessoa será retirada. Remova o arquivo de confirmação.")

    seo = seo_changes(candidate, bio_text, gallery, BASE)
    outputs = {CATALOG: (json.dumps(candidate, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")}
    outputs.update(seo)
    changed = []
    for path, data in outputs.items():
        relative = Path(path).relative_to(BASE).as_posix()
        if data is None:
            Path(path).unlink(missing_ok=True)
        else:
            atomic_write(path, data)
        changed.append(relative)

    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    temporary = DESTINATION.with_name(DESTINATION.name + ".tmp")
    temporary.write_bytes(INPUT.read_bytes())
    temporary.replace(DESTINATION)
    INPUT.unlink()
    changed.extend(["fonte/gedcom-publico.ged", "entrada/gedcom-publico.ged"])

    lines = [
        "# Relatório do GEDCOM público",
        "",
        f"Pessoas: {len(old_people)} → {len(new_people)}",
        f"Famílias: {previous.get('meta', {}).get('totalFamilies', 0)} → {candidate.get('meta', {}).get('totalFamilies', 0)}",
        f"Novas: {len(added)} · alteradas: {len(modified)} · retiradas: {len(removed)}",
        "",
        "## Novas pessoas",
        *(_person_rows({}, new_people, added) or ["- Nenhuma."]),
        "",
        "## Pessoas alteradas",
        *(_person_rows(old_people, new_people, modified) or ["- Nenhuma."]),
        "",
        "## Pessoas retiradas",
        *(_person_rows(old_people, {}, removed) or ["- Nenhuma."]),
        "",
        "## Proteções",
        "- GEDCOM público validado: somente falecidos/sepultados elegíveis e campos permitidos.",
        "- Catálogo validado contra IDs, aliases e vínculos anteriores.",
        "- Nenhuma foto ou biografia órfã.",
        "- O mestre privado não é usado pelo workflow.",
    ]
    report = "\n".join(lines) + "\n"
    if relatorio:
        atomic_write(relatorio, report.encode("utf-8"))
    if lista_alteracoes:
        atomic_write(lista_alteracoes, (json.dumps(sorted(set(changed)), ensure_ascii=False) + "\n").encode("utf-8"))
    return report, sorted(set(changed))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--relatorio")
    parser.add_argument("--lista-alteracoes")
    args = parser.parse_args(argv)
    try:
        report, _ = process(args.relatorio, args.lista_alteracoes)
        if not args.relatorio:
            print(report, end="")
        return 0
    except Exception as exc:
        message = f"# GEDCOM público\n\n**Publicação bloqueada:** {exc}\n"
        if args.relatorio:
            atomic_write(args.relatorio, message.encode("utf-8"))
        else:
            print(message, end="")
        if args.lista_alteracoes:
            atomic_write(args.lista_alteracoes, b"[]\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
