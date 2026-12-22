#!/usr/bin/env python3
"""Auditoria local, somente leitura, do recorte público. Nunca carrega o mestre."""
import argparse
from collections import Counter, deque
import json
import re
from pathlib import Path

MESSAGES = {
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
    if (not isinstance(candidate, dict) or not isinstance(candidate.get("individuals"), dict)
            or not isinstance(previous, dict) or not isinstance(previous.get("individuals"), dict)):
        return errors | {finding("CATALOGO", "referência de transição")}
    op, np = previous["individuals"], candidate["individuals"]
    oa = previous.get("legacyIds", {})
    na = candidate.get("legacyIds", {})
    if not isinstance(oa, dict):
        oa = {}
    if not isinstance(na, dict):
        na = {}
    for alias, target in oa.items():
        if (alias in np or (alias in na and na[alias] != target)
                or (target in np and na.get(alias) != target)):
            errors.add(finding("ALIAS_PERDIDO", alias))
    for ident, person in np.items():
        if not isinstance(person, dict):
            continue
        if ident not in op and (ident != "0" and (not PUBLIC_ID.fullmatch(ident)
                or ident != "EB-"+str(person.get("bookId", "")).replace(".", "-"))):
            errors.add(finding("ID_NOVO", ident))
        old = op.get(ident, {})
        if not isinstance(old, dict):
            old = {}
        for key in ("familySearchId", "atlasId"):
            if person.get(key) and person.get(key) != old.get(key):
                errors.add(finding("ID_PRIVADO_NOVO", ident, key))
    for ident in set(op)-set(np):
        if ident in na:
            errors.add(finding("ALIAS_PERDIDO", ident))
    for alias, target in na.items():
        if (alias not in oa and isinstance(target, str) and target in np
                and alias != "EB-"+str(np[target].get("bookId", "")).replace(".", "-")):
            errors.add(finding("ID_NOVO", alias))
    return errors

HISTORICAL_GRAPH_CODES = {
    "RECIPROCIDADE_PAI", "ORIGEM_DIVERGENTE", "RECIPROCIDADE_CONJUGE",
    "PARENTESCO_CONJUGAL", "CICLO",
}


def transition_findings_allow_historical_graph(previous, candidate):
    """Allow only graph inconsistencies already present in the trusted baseline.

    New graph defects remain blocking. Structural, privacy, identity and alias
    findings are never grandfathered by this compatibility mode.
    """
    errors = transition_findings(previous, candidate)
    historical = {
        issue for issue in catalog_findings(previous)
        if issue[0] in HISTORICAL_GRAPH_CODES
    }
    return errors - historical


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


def require_catalog(db):
    issues = catalog_findings(db)
    if issues:
        raise PublicationIntegrityError(issues)
    return db


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogo", type=Path)
    parser.add_argument("--detalhes", action="store_true", help="Mostra IDs públicos; sem nomes.")
    parser.add_argument("--referencia", type=Path,
                        help="Catálogo anterior usado para validar a transição.")
    parser.add_argument("--preservar-inconsistencias-genealogicas-historicas", action="store_true",
                        help="Em transições, tolera somente inconsistências de vínculos já presentes na referência.")
    args = parser.parse_args()
    raw = args.catalogo.read_bytes()
    reference = args.referencia.read_bytes() if args.referencia else None
    try:
        candidate = parse_catalog(raw)
        if reference is not None and raw != reference:
            previous = parse_catalog(reference)
            issues = (transition_findings_allow_historical_graph(previous, candidate)
                      if args.preservar_inconsistencias_genealogicas_historicas
                      else transition_findings(previous, candidate))
        else:
            issues = catalog_findings(candidate)
    except (PublicationIntegrityError, ValueError, UnicodeError):
        print("Publicação bloqueada: JSON inválido ou ambíguo.")
        return 1
    if not issues:
        print("Catálogo: nenhuma pendência estrutural detectada.")
        return 0
    error = PublicationIntegrityError(issues)
    print(error)
    if args.detalhes:
        print(error.report())
    if reference is not None and raw == reference:
        print("Catálogo inalterado: pendências históricas preservadas para revisão. "
              "Esta exceção não autoriza gerar/publicar um novo catálogo.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
