#!/usr/bin/env python3
"""Auditoria local, somente leitura, do recorte público. Nunca carrega o mestre."""
import argparse
from collections import Counter, defaultdict, deque
from datetime import date
import json
import re
from pathlib import Path

MESSAGES = {
    "PESSOA_COLETIVA": "Possível registro coletivo sem datas ou locais.",
    "GENITOR_JOVEM": "Genitor e filho com intervalo inferior a 13 anos (pode ser aproximado).",
    "LONGEVIDADE": "Possível longevidade superior a 110 anos.",
    "POSSIVEL_DUPLICATA": "Mesmo nome, nascimento completo e pais. Verificar possível gemelaridade.",
    "FAMILIA_PONTEIRO": "Ponteiro explícito FAMC/FAMS incompatível com a família.",
    "ORIGEM_QUALIFICADA": "Filiação qualificada ou contestada que o catálogo v1 não consegue representar.",
    "CAMPO_NAO_PUBLICO": "Campo fora do esquema público autorizado.",
    "ALIAS_PERDIDO": "Alias público anterior perdido ou reatribuído.",
    "ID_NOVO": "Nova identidade sem numeração pública autorizada.",
    "ID_PRIVADO_NOVO": "Novo identificador privado não autorizado no recorte.",
    "CATALOGO": "Estrutura ou totais do catálogo incompatíveis.",
    "PRIVACIDADE": "Pessoa pública sem elegibilidade explícita.",
    "ID": "Identificador canônico inconsistente.",
    "ALIAS": "Alias público inválido ou conflitante.",
    "REFERENCIA": "Referência sem destino público.",
    "AUTO_VINCULO": "Pessoa vinculada a si própria.",
    "DUPLO_PAPEL": "Pai e mãe apontam para a mesma pessoa.",
    "RECIPROCIDADE_PAI": "Pai/mãe não contém o filho.",
    "ORIGEM_DIVERGENTE": "Filho não reconhece o progenitor na origem projetada.",
    "RECIPROCIDADE_CONJUGE": "Relação conjugal não recíproca.",
    "PARENTESCO_CONJUGAL": "Vínculo simultâneo de progenitor e cônjuge.",
    "CICLO": "Ciclo no grafo de filiação (ou registro dependente do ciclo).",
    "XREF_DUPLICADO": "Referência interna do GEDCOM repetida.",
    "XREF_AUSENTE": "Registro INDI/FAM sem referência interna.",
    "IDENTIDADE_DUPLICADA": "Identidade permanente repetida em pessoas distintas.",
    "IDENTIDADE_CONFLITANTE": "Identificadores permanentes concorrentes na mesma pessoa.",
    "FAMILIA_RESTRITA": "Família restrita produziria vínculo público; revisar localmente.",
    "FAMILIA_INVALIDA": "Família contém referências ou papéis incompatíveis.",
    "CAMPO_RESTRITO": "Campo pessoal restrito produziria informação pública; revisar localmente.",
}
# Tuples contain only a code and identifiers (not names, notes or dates).
def finding(code, *refs):
    return (code, *map(str, refs))


class PublicationIntegrityError(ValueError):
    """Falha de validação; o gerador não deve escrever uma saída."""
    def __init__(self, findings):
        self.findings = tuple(sorted(set(findings)))
        counts = Counter(f[0] for f in self.findings)
        summary = "; ".join(f"{MESSAGES.get(code, code)} ({n})" for code, n in sorted(counts.items()))
        super().__init__(f"Publicação bloqueada: {len(self.findings)} pendência(s). {summary} "
                         "Revise no GEDCOM mestre; nenhum vínculo foi corrigido automaticamente.")

    def report(self):
        # Private/local report: identifiers may correspond to protected records.
        return "\n".join(f"{code}: {', '.join(refs)} — {MESSAGES.get(code, code)}"
                         for code, *refs in self.findings)



META_FIELDS = {"familyName", "generatedAt", "totalIndividuals", "totalFamilies",
               "rootId", "source", "privacyPolicy"}
PERSON_TEXT = {"id", "gedcomId", "bookId", "familySearchId", "atlasId", "name",
               "sex", "birthDate", "deathDate", "birthPlace", "deathPlace", "place"}
PERSON_FIELDS = PERSON_TEXT | {"alternateNames", "birthYear", "deathYear", "deathRecorded",
                              "isLiving", "fatherId", "motherId", "childrenIds", "spouseIds"}
PUBLIC_ID = re.compile(r"EB-(?:[0-9]+(?:-[A-Z0-9]+)*|EXT-[0-9]+)")


def parse_catalog(raw):
    """Reject duplicate JSON keys and non-JSON numbers without echoing contents."""
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise PublicationIntegrityError([finding("CATALOGO", "chave duplicada")])
            result[key] = value
        return result
    def invalid_number(_):
        raise PublicationIntegrityError([finding("CATALOGO", "número inválido")])
    return json.loads(raw, object_pairs_hook=unique, parse_constant=invalid_number)


def transition_findings(previous, candidate):
    """Compare two public projections, without guessing a person's identity."""
    errors = catalog_findings(candidate)
    if errors:
        return errors
    op, np = previous["individuals"], candidate["individuals"]
    oa, na = previous.get("legacyIds", {}), candidate.get("legacyIds", {})
    for alias, target in oa.items():
        if (alias in np or (alias in na and na[alias] != target)
                or (target in np and na.get(alias) != target)):
            errors.add(finding("ALIAS_PERDIDO", alias))
    for ident, person in np.items():
        if ident not in op and (ident != "0" and (not PUBLIC_ID.fullmatch(ident)
                or ident != "EB-"+str(person.get("bookId", "")).replace(".", "-"))):
            errors.add(finding("ID_NOVO", ident))
        old = op.get(ident, {})
        for key in ("familySearchId", "atlasId"):
            if person.get(key) and person.get(key) != old.get(key):
                errors.add(finding("ID_PRIVADO_NOVO", ident, key))
    for ident in set(op)-set(np):
        if ident in na:
            errors.add(finding("ALIAS_PERDIDO", ident))
    for alias, target in na.items():
        if alias not in oa and alias != "EB-"+str(np[target].get("bookId", "")).replace(".", "-"):
            errors.add(finding("ID_NOVO", alias))
    return errors

def catalog_findings(db):
    """Return deterministic structural findings, without mutating the input."""
    if not isinstance(db, dict) or not isinstance(db.get("individuals"), dict):
        return {finding("CATALOGO")}
    people = db["individuals"]
    aliases = db.get("legacyIds", {})
    meta = db.get("meta", {})
    errors = set()
    if set(db) - {"meta", "legacyIds", "individuals"}:
        errors.add(finding("CAMPO_NAO_PUBLICO", "catalogo"))
    if isinstance(meta, dict) and (set(meta) - META_FIELDS or
            any(not isinstance(meta.get(k), str) for k in META_FIELDS-{"totalIndividuals", "totalFamilies"}) or
            type(meta.get("totalFamilies")) is not int or meta.get("totalFamilies", -1) < 0):
        errors.add(finding("CATALOGO", "meta"))
    if (not isinstance(meta, dict) or meta.get("rootId") != "0" or "0" not in people
            or type(meta.get("totalIndividuals")) is not int or meta.get("totalIndividuals") != len(people)):
        errors.add(finding("CATALOGO"))
    if not isinstance(aliases, dict):
        errors.add(finding("CATALOGO", "legacyIds"))
    else:
        for alias, target in aliases.items():
            if not isinstance(target, str) or target not in people or alias in people:
                errors.add(finding("ALIAS", alias))
    # Normalize only structurally valid references for the following graph checks.
    parents, children, spouses = {}, {}, {}
    owners = {}
    for ident, p in people.items():
        if not isinstance(p, dict):
            errors.add(finding("CATALOGO", ident))
            p = {}
        if set(p) - PERSON_FIELDS:
            errors.add(finding("CAMPO_NAO_PUBLICO", ident))
        if ((PERSON_FIELDS-{"atlasId"}) - set(p)
                or not all(isinstance(p.get(k), str) for k in PERSON_TEXT-{"atlasId"})
                or ("atlasId" in p and not isinstance(p["atlasId"], str))
                or not p.get("name")
                or not isinstance(p.get("alternateNames"), list)
                or any(not isinstance(x, str) for x in p.get("alternateNames", []))
                or any(p.get(k) is not None and type(p[k]) is not int for k in ("birthYear", "deathYear"))):
            errors.add(finding("CATALOGO", ident))
        if not re.fullmatch(r"[A-Za-z0-9-]+", ident):
            errors.add(finding("ID", ident))
        keys = {ident}
        for field in ("familySearchId", "atlasId", "bookId"):
            value = p.get(field)
            if isinstance(value, str) and value:
                keys.add("EB-"+value.replace(".", "-") if field == "bookId" else value)
        for key in keys:
            if owners.setdefault(key, ident) != ident:
                errors.add(finding("IDENTIDADE_DUPLICADA", owners[key], ident))
            if isinstance(aliases, dict) and key in aliases and aliases[key] != ident:
                errors.add(finding("ALIAS", key))
        if p.get("id") != ident:
            errors.add(finding("ID", ident))
        if p.get("deathRecorded") is not True or p.get("isLiving") is not False:
            errors.add(finding("PRIVACIDADE", ident))
        pair = []
        for role in ("fatherId", "motherId"):
            ref = p.get(role)
            if ref is None:
                continue
            if not isinstance(ref, str) or ref not in people:
                errors.add(finding("REFERENCIA", ident, role))
            else:
                pair.append(ref)
        if len(pair) == 2 and pair[0] == pair[1]:
            errors.add(finding("DUPLO_PAPEL", ident, pair[0]))
        parents[ident] = set(pair)
        for field, edges in (("childrenIds", children), ("spouseIds", spouses)):
            values = p.get(field, [])
            edges[ident] = set()
            if not isinstance(values, list):
                errors.add(finding("CATALOGO", ident, field))
                continue
            for ref in values:
                if not isinstance(ref, str) or ref not in people:
                    errors.add(finding("REFERENCIA", ident, field))
                elif ref in edges[ident]:
                    errors.add(finding("CATALOGO", ident, field, ref))
                else:
                    edges[ident].add(ref)
        if ident in parents[ident] | children[ident] | spouses[ident]:
            errors.add(finding("AUTO_VINCULO", ident))
    for ident in people:
        for parent in parents[ident]:
            if ident not in children[parent]:
                errors.add(finding("RECIPROCIDADE_PAI", parent, ident))
            if parent in spouses[ident] or ident in spouses[parent]:
                errors.add(finding("PARENTESCO_CONJUGAL", parent, ident))
        for child in children[ident]:
            if ident not in parents[child]:
                errors.add(finding("ORIGEM_DIVERGENTE", ident, child))
        for spouse in spouses[ident]:
            if ident not in spouses[spouse]:
                errors.add(finding("RECIPROCIDADE_CONJUGE", ident, spouse))
    # Kahn: linear and iterative, so deep pedigrees do not exhaust recursion.
    # Include both representations to detect cycles concealed by a conflicting origin.
    outgoing = {ident: set(children[ident]) for ident in people}
    for child, refs in parents.items():
        for parent in refs:
            outgoing[parent].add(child)
    indegree = dict.fromkeys(people, 0)
    for refs in outgoing.values():
        for child in refs:
            indegree[child] += 1
    queue = deque(ident for ident, degree in indegree.items() if degree == 0)
    while queue:
        parent = queue.popleft()
        for child in outgoing[parent]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    for ident, degree in indegree.items():
        if degree:
            errors.add(finding("CICLO", ident))
    return errors


MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()
COLLECTIVE_CHILDREN = 10


def event_date(person, event):
    """Retorna ano e data exata opcional. ABT só serve para triagem por ano."""
    value = person[event + "Date"].strip().upper()
    year = person[event + "Year"]
    match = re.fullmatch(r"(?:(\d{1,2})\s+([A-Z]{3})\s+)?(\d{4})", value)
    if match:
        day, month, number = match.groups()
        year = int(number)
        if day and month in MONTHS:
            try:
                return year, date(year, MONTHS.index(month) + 1, int(day))
            except ValueError:
                return None, None
    elif value:
        approx = re.fullmatch(r"ABT\s+(?:[A-Z]{3}\s+)?(\d{4})", value)
        if approx:
            year = int(approx[1])
        elif re.match(r"(BEF|AFT|BET|FROM|TO)\b", value):
            return None, None
    return year, None


def elapsed_years(start, end):
    a, b = start[1], end[1]
    if a and b:
        return b.year - a.year - ((b.month, b.day) < (a.month, a.day))
    if start[0] is not None and end[0] is not None:
        return end[0] - start[0]
    return None


def genealogy_warnings(db):
    """Triagem do catálogo já verificado. Não infere filiação de listas divergentes."""
    people = db["individuals"]
    births = {key: event_date(p, "birth") for key, p in people.items()}
    warnings = set()
    duplicates = defaultdict(list)
    groups = defaultdict(dict)
    couples = {frozenset((key, spouse)) for key, p in people.items()
               for spouse in p["spouseIds"]}
    for key, p in people.items():
        birth = births[key]
        age = elapsed_years(birth, event_date(p, "death"))
        if age is not None and age > 110:
            warnings.add(finding("LONGEVIDADE", key))

        parents = p["fatherId"], p["motherId"]
        for child in p["childrenIds"]:
            if frozenset((key, child)) in couples:
                warnings.add(finding("PARENTESCO_CONJUGAL", key, child))
        for parent in parents:
            if frozenset((key, parent)) in couples:
                warnings.add(finding("PARENTESCO_CONJUGAL", parent, key))
            if parent not in people:
                continue
            gap = elapsed_years(births[parent], birth)
            if gap is not None and gap < 13:
                warnings.add(finding("GENITOR_JOVEM", parent, key))

        name = " ".join(p["name"].casefold().split())
        if (name and birth[1] and parents[0] != parents[1]
                and all(parent in people for parent in parents)):
            duplicates[name, birth[1], parents].append(key)

        if (p["birthYear"] is None and p["deathYear"] is None
                and not any(p[field].strip() for field in
                            ("birthDate", "deathDate", "birthPlace", "deathPlace", "place"))):
            if len(set(p["childrenIds"])) >= COLLECTIVE_CHILDREN:
                warnings.add(finding("PESSOA_COLETIVA", key))
            # Inclui ramos sem filhos quando há vários rótulos do mesmo grupo.
            label = re.fullmatch(r"(\w+s) d[ao]s? .+", name)
            if label:
                groups[label[1]][key] = name

    for labels in groups.values():
        if len(set(labels.values())) > 1:
            warnings.update(finding("PESSOA_COLETIVA", key) for key in labels)
    for keys in duplicates.values():
        if len(keys) > 1:
            warnings.add(finding("POSSIVEL_DUPLICATA", *sorted(keys)))
    return warnings


def require_catalog(db):
    issues = catalog_findings(db)
    if issues:
        raise PublicationIntegrityError(issues)
    return db


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogo", type=Path)
    parser.add_argument("--detalhes", action="store_true", help="Mostra IDs públicos; sem nomes.")
    parser.add_argument("--estrito", action="store_true",
                        help="Trata avisos genealógicos como erros, inclusive com referência idêntica.")
    parser.add_argument("--referencia", type=Path,
                        help="Aceita alertas históricos apenas se o catálogo for idêntico byte a byte.")
    args = parser.parse_args()
    raw = args.catalogo.read_bytes()
    reference = args.referencia.read_bytes() if args.referencia else None
    try:
        candidate = parse_catalog(raw)
        issues = (transition_findings(parse_catalog(reference), candidate)
                  if reference is not None and raw != reference else catalog_findings(candidate))
    except (PublicationIntegrityError, ValueError, UnicodeError):
        print("Publicação bloqueada: JSON inválido ou ambíguo.")
        return 1
    # Preserva os bloqueios estruturais do gerador e da publicação.
    warnings = set()
    if not any(item[0] in {"CATALOGO", "REFERENCIA", "PRIVACIDADE", "ID"} for item in issues):
        warnings = genealogy_warnings(candidate)
        # Somente na auditoria avulsa. A transição para outro catálogo
        # e require_catalog continuam bloqueando parentesco conjugal.
        overlap = {item for item in issues if item[0] == "PARENTESCO_CONJUGAL"}
        if reference is None or raw == reference:
            issues -= overlap
        else:
            warnings -= overlap
    if warnings:
        level = "Erros" if args.estrito else "Avisos"
        print(f"{level} de integridade genealógica ({len(warnings)}):")
        for code, count in sorted(Counter(item[0] for item in warnings).items()):
            print(f"{code} ({count}) — {MESSAGES[code]}")
        if args.detalhes:
            print(PublicationIntegrityError(warnings).report())
    strict_failure = args.estrito and bool(warnings)
    if not issues:
        if not warnings:
            print("Catálogo: nenhuma pendência estrutural detectada.")
        return 1 if strict_failure else 0
    error = PublicationIntegrityError(issues)
    print(error)
    if args.detalhes:
        print(error.report())
    if reference is not None and raw == reference and not strict_failure:
        print("Catálogo inalterado: pendências históricas preservadas para revisão. "
              "Esta exceção não autoriza gerar/publicar um novo catálogo.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
