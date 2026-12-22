#!/usr/bin/env python3
"""Prepara um GEDCOM público mínimo a partir do mestre privado.

O arquivo resultante contém somente pessoas elegíveis e campos usados pelo
catálogo público. A saída só é gravada se o catálogo reconstruído a partir
dela for idêntico ao catálogo calculado diretamente do mestre.
"""
import argparse
import json
import re
from pathlib import Path

from gerar_catalogo import (
    build, records, shared_notes, person, private_mark,
    PublicIdentityError, ROOT_FS,
)
from validar_publicacao import PublicationIntegrityError

INDIVIDUAL_TAGS = {"NAME", "SEX", "BIRT", "DEAT", "BURI", "NICK", "_AKA",
                   "REFN", "FAMC", "FAMS", "_FSFTID", "_ATLASID"}
EVENT_TAGS = {"BIRT", "DEAT", "BURI"}
BASE = Path(__file__).resolve().parent
EMAIL_VALUE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
PHONE_VALUE = re.compile(r"(?<!\d)(?:\+?55[ .-]*)?\(?\d{2}\)?[ .-]*9?\d{4}[ .-]?\d{4}(?!\d)")
ADDRESS_VALUE = re.compile(r"\b(?:rua|avenida|av\.?|travessa|alameda|rodovia|estrada|praça)\b.*\b\d{1,5}\b|\bCEP\b", re.I)


def validate_public_value(tag, value):
    if EMAIL_VALUE.search(value):
        raise ValueError("Campo público contém endereço de e-mail; revise o GEDCOM mestre.")
    if tag in {"NAME", "NICK", "_AKA", "PLAC"} and PHONE_VALUE.search(value):
        raise ValueError("Campo público contém possível telefone; revise o GEDCOM mestre.")
    if tag == "PLAC" and ADDRESS_VALUE.search(value):
        raise ValueError("Localidade contém possível endereço; mantenha apenas município/localidade histórica.")


def _line(level, tag, value=""):
    return f"{level} {tag}" + (f" {value}" if value else "")


def _event_block(lines, index):
    level, tag, value = lines[index]
    result = [(level, tag, value)]
    for child_level, child_tag, child_value in lines[index + 1:]:
        if child_level <= level:
            break
        if child_level == level + 1 and child_tag in ("DATE", "PLAC"):
            result.append((child_level, child_tag, child_value))
    return result


def _eligible_people(all_records, notes):
    eligible = {}
    issues = []
    for xref, tag, lines in all_records:
        if tag != "INDI":
            continue
        try:
            projected = person(xref, lines, notes)
        except PublicIdentityError as exc:
            issues.extend(exc.issues)
            continue
        if projected is not None:
            eligible[xref] = projected
    if issues:
        raise PublicIdentityError(issues)
    return eligible


def _previous_identity(previous, public_id, field):
    person_data = previous.get("individuals", {}).get(public_id, {})
    return person_data.get(field, "")


def sanitize(source, previous):
    all_records = records(source)
    notes = shared_notes(all_records)
    for _, record_type, lines in all_records:
        if record_type in {"INDI", "FAM"}:
            for _, tag, value in lines:
                if tag in {"NAME", "NICK", "_AKA", "PLAC", "DATE"}:
                    validate_public_value(tag, value)
    eligible = _eligible_people(all_records, notes)
    if "0" not in {p["id"] for p in eligible.values()}:
        raise ValueError("Capitão Reinaldo não está elegível no recorte público.")

    eligible_xrefs = set(eligible)
    family_records = {
        xref: lines for xref, tag, lines in all_records
        if tag == "FAM" and xref
    }
    family_roles = {}
    for xref, lines in family_records.items():
        roles = {"HUSB": [], "WIFE": [], "CHIL": []}
        for level, tag, value in lines:
            if level == 1 and tag in roles and value in eligible_xrefs:
                roles[tag].append(value)
        if any(roles.values()):
            family_roles[xref] = roles

    # Pointers are retained only when the matching family role is retained.
    valid_pointers = {}
    for xref, tag, lines in all_records:
        if tag != "INDI" or xref not in eligible_xrefs:
            continue
        valid = set()
        for level, key, value in lines:
            if level != 1 or key not in ("FAMC", "FAMS"):
                continue
            roles = family_roles.get(value)
            if not roles:
                continue
            members = roles["CHIL"] if key == "FAMC" else roles["HUSB"] + roles["WIFE"]
            if xref in members:
                valid.add((key, value))
        valid_pointers[xref] = valid

    output = [
        "0 HEAD",
        "1 SOUR Endogamia Barbalhense",
        "1 GEDC",
        "2 VERS 5.5.1",
        "1 CHAR UTF-8",
    ]

    for xref, tag, lines in all_records:
        if tag == "INDI" and xref in eligible_xrefs:
            public_id = eligible[xref]["id"]
            previous_fs = _previous_identity(previous, public_id, "familySearchId")
            previous_atlas = _previous_identity(previous, public_id, "atlasId")
            output.append(f"0 {xref} INDI")
            wrote_fs = False
            index = 0
            while index < len(lines):
                level, key, value = lines[index]
                if level != 1:
                    index += 1
                    continue
                if key in ("NAME", "BIRT", "DEAT", "BURI"):
                    block = _event_block(lines, index) if key in EVENT_TAGS else [(level, key, value)]
                    output.extend(_line(*item) for item in block)
                    index += len(block) if key in EVENT_TAGS else 1
                    # NAME aliases can be nested under NAME in some exports.
                    if key == "NAME":
                        cursor = index
                        while cursor < len(lines) and lines[cursor][0] > 1:
                            child_level, child_tag, child_value = lines[cursor]
                            if child_level == 2 and child_tag in ("NICK", "_AKA") and child_value:
                                output.append(_line(child_level, child_tag, child_value))
                            cursor += 1
                        index = cursor
                    continue
                if key == "SEX" and value:
                    output.append(_line(level, key, value))
                elif key in ("NICK", "_AKA") and value:
                    output.append(_line(level, key, value))
                elif key == "REFN" and re.fullmatch(r"(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)", value):
                    output.append(_line(level, key, value))
                elif key == "_FSFTID" and ((previous_fs and value.upper() == previous_fs.upper()) or public_id == "0" and value.upper() == ROOT_FS):
                    output.append(_line(level, key, value.upper()))
                    wrote_fs = True
                elif key == "_ATLASID" and previous_atlas and value == previous_atlas:
                    output.append(_line(level, key, value))
                elif key in ("FAMC", "FAMS") and (key, value) in valid_pointers.get(xref, set()):
                    output.append(_line(level, key, value))
                    cursor = index + 1
                    while cursor < len(lines) and lines[cursor][0] > 1:
                        child_level, child_tag, child_value = lines[cursor]
                        if child_level == 2 and child_tag in ("PEDI", "STAT"):
                            output.append(_line(child_level, child_tag, child_value))
                        cursor += 1
                    index = cursor
                    continue
                index += 1
            projected_fs = eligible[xref].get("familySearchId", "")
            if not wrote_fs and (
                previous_fs and projected_fs.upper() == previous_fs.upper()
                or public_id == "0" and projected_fs.upper() == ROOT_FS
            ):
                output.append(_line(1, "_FSFTID", projected_fs.upper()))

        elif tag == "FAM" and xref in family_roles:
            roles = family_roles[xref]
            output.append(f"0 {xref} FAM")
            active_event = None
            for level, key, value in lines:
                if level == 1:
                    active_event = key if key == "MARR" else None
                    if key in ("HUSB", "WIFE", "CHIL") and value in roles[key]:
                        output.append(_line(level, key, value))
                    elif key == "MARR":
                        output.append(_line(level, key, value))
                    elif private_mark(key, value):
                        # Preserve restrictive family markers so build() can fail closed.
                        output.append(_line(level, key, value))
                elif level == 2 and active_event == "MARR" and key == "DATE":
                    # Marriage date is used only to order spouses.
                    output.append(_line(level, key, value))
    output.append("0 TRLR")
    sanitized = "\n".join(output) + "\n"

    # The public GEDCOM must reproduce every public field, ID, alias and link.
    master_catalog = build(source, previous, allow_historical_graph=True)
    public_catalog = build(sanitized, previous, allow_historical_graph=True)
    if master_catalog != public_catalog:
        old_people = master_catalog.get("individuals", {})
        new_people = public_catalog.get("individuals", {})
        changed = sorted(set(old_people) | set(new_people))
        details = []
        for ident in changed:
            if old_people.get(ident) != new_people.get(ident):
                details.append(ident)
        raise ValueError(
            "A sanitização alterou o catálogo público; nenhum arquivo foi gravado. "
            "IDs para revisão: " + ", ".join(details[:30])
        )
    return sanitized, master_catalog


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mestre", type=Path, help="GEDCOM mestre privado, mantido localmente.")
    parser.add_argument("saida", type=Path, nargs="?", default=Path("entrada/gedcom-publico.ged"))
    parser.add_argument("--previous", type=Path, default=Path("data/catalogo-publico.json"))
    args = parser.parse_args(argv)
    try:
        master_path = args.mestre.resolve()
        if master_path.is_relative_to(BASE):
            raise ValueError("O GEDCOM mestre deve ficar fora da pasta do repositório público.")
        if args.saida.exists():
            raise ValueError(f"A saída já existe: {args.saida}. Revise ou mova o arquivo antes de gerar outro.")
        previous = json.loads(args.previous.read_text(encoding="utf-8"))
        source = master_path.read_text(encoding="utf-8-sig")
        sanitized, catalog = sanitize(source, previous)
        args.saida.parent.mkdir(parents=True, exist_ok=True)
        temporary = args.saida.with_name(args.saida.name + ".tmp")
        temporary.write_text(sanitized, encoding="utf-8", newline="\n")
        temporary.replace(args.saida)
    except (OSError, ValueError, PublicIdentityError, PublicationIntegrityError) as exc:
        print(f"GEDCOM público não gerado: {exc}")
        if isinstance(exc, (PublicIdentityError, PublicationIntegrityError)):
            print(exc.report())
        return 1
    print(f"GEDCOM público preparado: {args.saida}")
    print(f"{catalog['meta']['totalIndividuals']} pessoas e {catalog['meta']['totalFamilies']} famílias.")
    print("Comparação com o mestre: catálogo público idêntico.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
