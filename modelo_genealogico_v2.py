#!/usr/bin/env python3
"""Modelo de pesquisa v2, somente leitura. Nunca gera um catálogo publicável.

Duas entradas distintas: GEDCOM privado e observações já publicadas no v1.
O arquivo original é a autoridade. Ausência de uma relação/tipo/fonte não
autoriza inferência, mesclagem, qualificação biológica ou publicação.
"""
import argparse
from collections import Counter, defaultdict
from copy import deepcopy
from datetime import date
from dataclasses import dataclass, field
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from uuid import uuid4

from backup_mestre import outside_git
from validar_publicacao import catalog_findings, parse_catalog
from gerar_catalogo import BOOK_ID, FS_ID, ATLAS_ID

VERSION = 2
PRIVATE_SUFFIX = ".genealogia-privada.json"
LINE = re.compile(r"^(\d+) +(?:(@[^@\s]+@) +)?([A-Za-z0-9_]+)(?: (.*))?$")
POINTER = re.compile(r"@[^@\s]+@")
RECORD_KIND = {"INDI": "person", "FAM": "family", "SOUR": "source", "REPO": "repository"}
EVENTS = {"BIRT", "DEAT", "BURI", "CHR", "CHRA", "BAPM", "ADOP", "MARR", "MARB",
          "MARC", "MARL", "MARS", "DIV", "DIVF", "ANUL", "ENGA", "RESI", "CENS",
          "EMIG", "IMMI", "NATU", "GRAD", "RETI", "PROB", "WILL", "CREM", "ORDN",
          "EVEN", "FACT"}
MEMBERSHIPS = {"INDI": {"FAMC": "child", "FAMS": "partner"},
               "FAM": {"CHIL": "child", "HUSB": "partner", "WIFE": "partner"}}
V1_GRAPH_FINDINGS = {"ORIGEM_DIVERGENTE", "PARENTESCO_CONJUGAL", "RECIPROCIDADE_PAI",
                     "RECIPROCIDADE_CONJUGE", "CICLO", "AUTO_VINCULO", "DUPLO_PAPEL",
                     "REFERENCIA"}
GROUPS = {"person": "people", "family": "families", "source": "sources",
          "repository": "repositories"}


class ModelError(ValueError):
    """Safe diagnostic: no record values, names or personal data."""

    def __init__(self, code, line=None):
        self.code = code
        self.line = line
        super().__init__(code + (f" (linha {line})" if line is not None else ""))


@dataclass
class Node:
    level: int
    xref: str | None
    tag: str
    value: str
    line: int
    children: list = field(default_factory=list)

    def text(self):
        # Preserve explicitly encoded continuation text, including empty lines.
        values = [self.value]
        for child in self.children:
            if child.tag == "CONT":
                values.append("\n"+child.text())
            elif child.tag == "CONC":
                values.append(child.text())
        return "".join(values)


@dataclass(frozen=True)
class GedcomDocument:
    """Immutable original physical lines, separate from editable observations.

    Reassembly reproduces the original bytes, including BOM, separators, tags
    and continuations. This is NOT an edited export from the v2 graph.
    """
    physical_lines: tuple
    records: list

    def original_bytes(self):
        return b"".join(self.physical_lines)

    @property
    def sha256(self):
        return hashlib.sha256(self.original_bytes()).hexdigest()


def read_gedcom(raw):
    """Parse UTF-8 hierarchy without silently dropping malformed records."""
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeError as exc:
        raise ModelError("CODIFICACAO_NAO_SUPORTADA") from exc
    # Keep physical line endings independently of Unicode text processing.
    physical = tuple(re.findall(rb"[^\r\n]*(?:\r\n|\n|\r|$)", raw))
    records, stack, xrefs = [], [], set()
    for number, line in enumerate(re.split(r"\r\n|\n|\r", decoded), 1):
        if not line.strip():
            continue
        match = LINE.fullmatch(line)
        if not match:
            raise ModelError("LINHA_GEDCOM_INVALIDA", number)
        level, xref, tag, value = match.groups()
        level = int(level)
        if level > 99 or (level > 0 and level > len(stack)):
            raise ModelError("HIERARQUIA_INVALIDA", number)
        if xref:
            if level != 0 or xref in xrefs:
                raise ModelError("XREF_DUPLICADO_OU_INVALIDO", number)
            xrefs.add(xref)
        node = Node(level, xref, tag.upper(), value or "", number)
        if level == 0:
            if tag.upper() in RECORD_KIND and not xref:
                raise ModelError("XREF_AUSENTE", number)
            records.append(node)
            stack = [node]
        else:
            if level > len(stack):
                raise ModelError("HIERARQUIA_INVALIDA", number)
            stack[level-1].children.append(node)
            stack = stack[:level]+[node]
    if (not records or records[0].tag != "HEAD" or records[-1].tag != "TRLR"
            or sum(r.tag == "HEAD" for r in records) != 1
            or sum(r.tag == "TRLR" for r in records) != 1):
        raise ModelError("CABECALHO_OU_TERMINADOR_INVALIDO")
    declared = [n.value.upper() for n in records[0].children if n.tag == "CHAR"]
    if (len(set(declared)) > 1 or any(c not in ("UTF-8","UTF8","ASCII") for c in declared)
            or ("ASCII" in declared and not decoded.isascii()) or "\x00" in decoded):
        raise ModelError("CODIFICACAO_NAO_SUPORTADA")
    doc = GedcomDocument(physical, records)
    if doc.original_bytes() != raw:
        raise ModelError("RECONSTRUCAO_INCOMPATIVEL")
    return doc


def walk_context(nodes):
    """Yield nodes and their exact source ancestors, in physical order."""
    pending = [(n, ()) for n in reversed(list(nodes))]
    while pending:
        node, ancestors = pending.pop()
        yield node, ancestors
        pending.extend((n, ancestors+(node,)) for n in reversed(node.children))


def walk(nodes):
    for node, ancestors in walk_context(nodes):
        yield node, tuple(n.tag for n in ancestors)+(node.tag,)


def line_evidence(node):
    return {"line": node.line}


def pointer_evidence(*parts):
    return {"pointer": "/"+"/".join(str(p).replace("~", "~0").replace("/", "~1") for p in parts)}


def attribute(tag, value, provenance, path=None):
    return {"tag": tag, "path": list(path or [tag]), "value": value, "provenance": provenance}


def attributes(nodes, excluded=()):
    """Keep the literal values/qualifiers from the source, not normalized dates."""
    return [attribute(n.tag, n.text(), line_evidence(n), path)
            for n, path in walk(n for n in list(nodes) if n.tag not in excluded)
            if n.tag not in ("CONT", "CONC")]


def endpoint(kind, ident):
    return {"kind": kind, "id": ident}


def entity(record):
    excluded = set(MEMBERSHIPS.get(record.tag, {}))|{"SOUR"}
    if record.tag in ("INDI","FAM"):
        excluded |= EVENTS
    return {"id": record.xref, "provenance": line_evidence(record),
            "attributes": attributes(record.children, excluded)}


def empty_model(scope, sha, family_count=None):
    return {"schemaVersion": VERSION, "scope": scope, "publicationReady": False,
            "origin": {"sha256": sha, "reportedFamilyCount": family_count},
            "people": [], "identities": [], "families": [], "relations": [], "events": [], "sources": [],
            "repositories": [], "citations": [], "aliases": {}, "issues": [], "reviews": []}


def issue(model, code, refs, evidence=()):
    model["issues"].append({"code": code, "references": list(refs), "provenance": list(evidence)})


def record_endpoint(record):
    return endpoint(RECORD_KIND.get(record.tag, "record"), record.xref or f"line:{record.line}")


def identifier_normalized(scheme, value):
    if scheme == "familysearch":
        upper = value.upper()
        return upper if FS_ID.fullmatch(upper) and not upper.startswith("ATLAS-") else None
    if scheme == "atlas":
        return value if ATLAS_ID.fullmatch(value) else None
    if scheme == "reference-number":
        return value if BOOK_ID.fullmatch(value) else None
    return None


def identity_claim(ident, owner, scheme, value, provenance):
    return {"id": ident, "personId": owner, "scheme": scheme, "value": value,
            "normalized": identifier_normalized(scheme,value), "provenance": provenance}


def gedcom_identities(record, records):
    direct = {"REFN": "reference-number", "_FSFTID": "familysearch", "_ATLASID": "atlas"}
    for n in record.children:
        if n.tag in direct and n.value:
            yield identity_claim(f"i:{n.line}", record.xref, direct[n.tag], n.text(), [line_evidence(n)])
        elif n.tag in ("NOTE", "SNOTE"):
            # Only recognize the explicit bridge notation, never arbitrary text
            # or a similar person's identity. Shared notes retain both anchors.
            target = records.get(n.value) if POINTER.fullmatch(n.value) else None
            notes = target if target is not None and target.tag in ("NOTE","SNOTE") else n
            m = re.fullmatch(r"FamilySearch ID:\s*([A-Za-z0-9]+-[A-Za-z0-9]+)", notes.text(), re.I)
            if m:
                evidence = [line_evidence(n)] + ([line_evidence(notes)] if notes is not n else [])
                yield identity_claim(f"i:{n.line}",record.xref,"familysearch",m.group(1),evidence)

def gedcom_model(doc):
    """Build a PRIVATE, source-linked model; no publication or relationship inference."""
    model = empty_model("private-gedcom", doc.sha256)
    records = {r.xref: r for r in doc.records if r.xref}
    relations = model["relations"]
    membership = defaultdict(list)
    identities = defaultdict(list)
    for r in doc.records:
        kind = RECORD_KIND.get(r.tag)
        if kind:
            model[GROUPS[kind]].append(entity(r))
        owner = record_endpoint(r)
        if r.tag in ("HEAD", "TRLR"):
            continue
        if r.tag == "INDI":
            for claim in gedcom_identities(r,records):
                model["identities"].append(claim)
                if claim["normalized"]:
                    identities[(claim["scheme"],claim["normalized"])].append(
                        (r.xref,claim["provenance"]))
        for n in r.children:
            role = MEMBERSHIPS.get(r.tag, {}).get(n.tag)
            if role:
                target_kind = "family" if r.tag == "INDI" else "person"
                target = endpoint(target_kind, n.value)
                expected = "FAM" if target_kind == "family" else "INDI"
                resolved = n.value in records and records[n.value].tag == expected
                state = "recorded" if resolved else "unresolved"
                relation = {"id": f"g:{n.line}", "from": owner, "to": target, "tag": n.tag,
                            "role": role, "state": state, "qualifiers": attributes(n.children),
                            "provenance": line_evidence(n)}
                relations.append(relation)
                if not resolved:
                    issue(model, "MEMBERSHIP_TARGET_MISSING", (r.xref, n.value), (line_evidence(n),))
                else:
                    family, person = (n.value, r.xref) if r.tag == "INDI" else (r.xref, n.value)
                    membership[(family, person, role)].append(relation)
                if any(c.tag == "STAT" and c.value.casefold() in ("challenged", "disproven")
                       for c in n.children):
                    if resolved:
                        relation["state"] = "conflicting"
                    issue(model, "ORIGIN_EXPLICITLY_DISPUTED", (r.xref, n.value), (line_evidence(n),))
            if n.tag in EVENTS and r.tag in ("INDI", "FAM"):
                model["events"].append({"id": f"g:{n.line}", "owner": owner,
                    "tag": n.tag, "value": n.text(), "attributes": attributes(n.children),
                    "provenance": line_evidence(n)})
            if r.tag == "SOUR" and n.tag == "REPO" and POINTER.fullmatch(n.value):
                if n.value not in records or records[n.value].tag != "REPO":
                    issue(model, "REPOSITORY_TARGET_MISSING", (r.xref,n.value), (line_evidence(n),))
        # Source citations anywhere in a non-header record keep the line and
        # context path, including person/event/family/member citations.
        for n, ancestors in walk_context(r.children):
            if n.tag != "SOUR":
                continue
            is_pointer = bool(POINTER.fullmatch(n.value))
            target = records.get(n.value) if is_pointer else None
            resolved = target is not None and target.tag == "SOUR"
            state = "unresolved" if (is_pointer and not resolved) or not n.value else "recorded"
            top = ancestors[0] if ancestors else None
            subject = (f"g:{top.line}" if top and (top.tag in MEMBERSHIPS.get(r.tag,{})
                        or (r.tag in ("INDI","FAM") and top.tag in EVENTS)) else None)
            model["citations"].append({"id": f"c:{n.line}", "owner": owner,
                "context": [a.tag for a in ancestors]+["SOUR"],
                "contextLine": ancestors[-1].line if ancestors else r.line,
                "subjectId": subject, "sourceId": target.xref if resolved else None,
                "reference": n.text(), "attributes": attributes(n.children),
                "state": state, "provenance": line_evidence(n)})
            if state == "unresolved":
                issue(model, "CITATION_SOURCE_UNRESOLVED", (owner["id"], n.value), (line_evidence(n),))
    for refs in identities.values():
        owners = sorted({ident for ident,_ in refs})
        if len(owners) > 1:
            issue(model, "IDENTIFIER_SHARED", owners, (loc for _,locations in refs for loc in locations))
    origins = defaultdict(set)
    for (family, person, role), observed in sorted(membership.items()):
        forward = [r for r in observed if r["from"]["kind"] == "family"]
        inverse = [r for r in observed if r["from"]["kind"] == "person"]
        if not forward or not inverse:
            issue(model, "INVERSE_MEMBERSHIP_NOT_RECORDED", (family, person, role),
                  (r["provenance"] for r in observed))
        # Repeated children/roles are not silently deduplicated.
        if len(forward) > 1 or len(inverse) > 1:
            for r in observed:
                r["state"] = "conflicting"
            issue(model, "MEMBERSHIP_REPEATED", (family, person, role),
                  (r["provenance"] for r in observed))
        if role == "child":
            origins[person].add(family)
        opposite = "partner" if role == "child" else "child"
        if opposite == "partner" and (family, person, opposite) in membership:
            other = membership[(family, person, opposite)]
            for r in observed+other:
                r["state"] = "conflicting"
            issue(model, "FAMILY_ROLE_CONFLICT", (family, person),
                  (r["provenance"] for r in observed+other))
    for person, families in sorted(origins.items()):
        if len(families) > 1:
            issue(model, "MULTIPLE_FAMILY_ORIGINS", (person,*sorted(families)),
                  (r["provenance"] for family in sorted(families)
                   for r in membership[(family,person,"child")]))
    validate_model(model)
    return model


def v1_model(raw):
    """Adapt the public catalogue as observations, never fabricate FAM/SOUR."""
    db = parse_catalog(raw)
    findings = catalog_findings(db)
    if any(f[0] not in V1_GRAPH_FINDINGS for f in findings):
        raise ModelError("CATALOGO_V1_INVALIDO")
    people = db["individuals"]
    model = empty_model("v1-observation", hashlib.sha256(raw).hexdigest(), db["meta"]["totalFamilies"])
    model["aliases"] = dict(db.get("legacyIds", {}))
    # Structural graph flags use only existing data. Directions remain distinct.
    for f in sorted(findings):
        issue(model, f[0], f[1:])
    relevant = {"fatherId": "parent", "motherId": "parent", "spouseIds": "spouse", "childrenIds": "child"}
    for ident, p in people.items():
        model["people"].append({"id": ident, "provenance": pointer_evidence("individuals", ident),
            "attributes": [attribute(k, v, pointer_evidence("individuals", ident, k))
                           for k,v in p.items() if k not in relevant and k != "id"]})
        for key, scheme in (("bookId","reference-number"),("familySearchId","familysearch"),("atlasId","atlas")):
            if p.get(key):
                provenance = pointer_evidence("individuals",ident,key)
                model["identities"].append(identity_claim("i:v:"+provenance["pointer"],ident,scheme,p[key],[provenance]))
        for key, role in relevant.items():
            values = p.get(key)
            refs = values if isinstance(values,list) else ([] if values is None else [values])
            for i, target in enumerate(refs):
                provenance = (pointer_evidence("individuals", ident, key, i) if isinstance(values,list)
                              else pointer_evidence("individuals", ident, key))
                # The existing v1 validator permits us to observe a missing target,
                # but never creates a placeholder person or a guessed family.
                if not isinstance(target,str) or not target:
                    raise ModelError("REFERENCIA_V1_MALFORMADA")
                q = people.get(target)
                state = "recorded"
                if q is None:
                    state = "unresolved"
                elif role == "parent":
                    if ident not in q["childrenIds"] or target in p["spouseIds"] or ident in q["spouseIds"]:
                        state = "conflicting"
                elif role == "child":
                    if ident not in (q["fatherId"],q["motherId"]) or target in p["spouseIds"] or ident in q["spouseIds"]:
                        state = "conflicting"
                elif ident not in q["spouseIds"] or target in [p["fatherId"],p["motherId"],*p["childrenIds"]] or ident in [q["fatherId"],q["motherId"],*q["childrenIds"]]:
                    state = "conflicting"
                if q is not None and (target == ident or (role == "parent" and p.get("fatherId") == p.get("motherId"))):
                    state = "conflicting"
                model["relations"].append({"id": "v:"+provenance["pointer"],
                    "from": endpoint("person", ident), "to": endpoint("person", target),
                    "tag": key, "role": role, "state": state, "qualifiers": [],
                    "provenance": provenance})
    validate_model(model)
    return model


def validate_model(model):
    """Domain invariants independent of external JSON-schema libraries."""
    fields = {"schemaVersion","scope","publicationReady","origin","people","identities",
              "families","relations","events","sources","repositories","citations","aliases","issues","reviews"}
    if not isinstance(model,dict) or set(model) != fields:
        raise ModelError("ESTRUTURA_V2_INVALIDA")
    if model.get("schemaVersion") != VERSION or model.get("publicationReady") is not False:
        raise ModelError("MODELO_NAO_PUBLICAVEL")
    scope = model.get("scope")
    if scope not in ("private-gedcom", "v1-observation"):
        raise ModelError("ESCOPO_INVALIDO")
    origin = model["origin"]
    if (not isinstance(origin,dict) or set(origin) != {"sha256","reportedFamilyCount"}
            or not isinstance(origin["sha256"],str) or not re.fullmatch(r"[0-9a-f]{64}",origin["sha256"])
            or (scope == "private-gedcom" and origin["reportedFamilyCount"] is not None)
            or (scope == "v1-observation" and (type(origin["reportedFamilyCount"]) is not int
                or origin["reportedFamilyCount"] < 0))):
        raise ModelError("ORIGEM_V2_INVALIDA")
    groups = fields-{"schemaVersion","scope","publicationReady","origin","aliases"}
    if not isinstance(model["aliases"],dict) or any(not isinstance(model[k],list) for k in groups):
        raise ModelError("ESTRUTURA_V2_INVALIDA")
    def provenance(loc):
        if not isinstance(loc,dict):
            raise ModelError("PROVENIENCIA_INVALIDA")
        if scope == "private-gedcom":
            valid = set(loc)=={"line"} and type(loc["line"]) is int and loc["line"]>0
        else:
            valid = set(loc)=={"pointer"} and isinstance(loc["pointer"],str) and loc["pointer"].startswith("/")
        if not valid:
            raise ModelError("PROVENIENCIA_INVALIDA")
    for group in groups-{"reviews","issues"}:
        for item in model[group]:
            if not isinstance(item,dict) or not isinstance(item.get("id"),str) or not item["id"]:
                raise ModelError("ESTRUTURA_V2_INVALIDA")
            locations = item.get("provenance")
            if group == "identities":
                if not isinstance(locations,list) or not locations:
                    raise ModelError("PROVENIENCIA_INVALIDA")
                for loc in locations:provenance(loc)
            else:
                provenance(locations)
            for attr in item.get("attributes",[])+item.get("qualifiers",[]):
                provenance(attr.get("provenance"))
    for item in model["issues"]:
        for loc in item["provenance"]:provenance(loc)
    indexes = {}
    for kind, group in GROUPS.items():
        indexed = {item["id"] for item in model[group]}
        if len(indexed) != len(model[group]):
            raise ModelError("IDENTIDADE_DUPLICADA")
        indexes[kind] = indexed
    for group in ("identities", "relations", "events", "citations", "reviews"):
        if len({item["id"] for item in model[group]}) != len(model[group]):
            raise ModelError("ASSERCAO_DUPLICADA")
    def exists(ref):
        return isinstance(ref["id"],str) and ref["kind"] in indexes and ref["id"] in indexes[ref["kind"]]
    for identity in model["identities"]:
        if (identity["personId"] not in indexes["person"]
                or not identity["provenance"]
                or identity["normalized"] != identifier_normalized(identity["scheme"],identity["value"])):
            raise ModelError("IDENTIDADE_SEM_PROVENIENCIA")
    for rel in model["relations"]:
        if rel["state"] not in ("recorded", "conflicting", "unresolved"):
            raise ModelError("ESTADO_NAO_DOCUMENTAL")
        if not exists(rel["from"]) or (not exists(rel["to"]) and rel["state"] != "unresolved"):
            raise ModelError("REFERENCIA_SEM_DESTINO")
    for event in model["events"]:
        if not exists(event["owner"]):
            raise ModelError("EVENTO_SEM_TITULAR")
    subjects = {r["id"]:r["from"] for r in model["relations"]}
    subjects.update({e["id"]:e["owner"] for e in model["events"]})
    for citation in model["citations"]:
        if citation["state"] not in ("recorded","unresolved"):
            raise ModelError("ESTADO_NAO_DOCUMENTAL")
        if citation["subjectId"] is not None and subjects.get(citation["subjectId"]) != citation["owner"]:
            raise ModelError("CITACAO_SEM_CONTEXTO")
        if citation["owner"]["kind"] != "record" and not exists(citation["owner"]):
            raise ModelError("CITACAO_SEM_TITULAR")
        if citation["sourceId"] is not None and citation["sourceId"] not in indexes["source"]:
            raise ModelError("CITACAO_SEM_FONTE")
    if scope == "v1-observation":
        if any(r["from"]["kind"] != "person" or r["to"]["kind"] != "person" for r in model["relations"]):
            raise ModelError("INFERENCIA_V1_NAO_AUTORIZADA")
        if any(model[k] for k in ("families","events","sources","repositories","citations","reviews")):
            raise ModelError("INFERENCIA_V1_NAO_AUTORIZADA")
        if any(target not in indexes["person"] or alias in indexes["person"]
               for alias,target in model["aliases"].items()):
            raise ModelError("ALIAS_INVALIDO")
    elif any(r["from"]["kind"] == r["to"]["kind"] or
             {r["from"]["kind"], r["to"]["kind"]} != {"person","family"}
             for r in model["relations"]):
        raise ModelError("MEMBRO_FORA_DE_FAMILIA")
    elif model["aliases"]:
        raise ModelError("ALIAS_NAO_PUBLICADO")
    validate_reviews(model)
    return model


def validate_reviews(model):
    """Decisions are explicit private annotations, never generated by import."""
    subjects = {r["id"]: r for r in model["relations"]}
    subjects.update({e["id"]: e for e in model["events"]})
    citations = {c["id"]: c for c in model["citations"]}
    for review in model["reviews"]:
        status = review["status"]
        subject = subjects.get(review["subjectId"])
        ids = review["citationIds"]
        if (model["scope"] != "private-gedcom" or subject is None
                or status not in ("confirmed","hypothesis","refuted","pending")
                or not isinstance(review["reviewer"],str) or not review["reviewer"].strip()
                or not isinstance(review["rationale"],str) or not review["rationale"].strip()
                or not isinstance(ids,list) or len(ids) != len(set(ids))):
            raise ModelError("REVISAO_DOCUMENTAL_INVALIDA")
        try:
            valid_date = date.fromisoformat(review["reviewedAt"]).isoformat() == review["reviewedAt"]
        except (ValueError,TypeError):
            valid_date = False
        if not valid_date:
            raise ModelError("DATA_DE_REVISAO_INVALIDA")
        if any(i not in citations or citations[i]["subjectId"] != review["subjectId"] for i in ids):
            raise ModelError("CITACAO_NAO_VINCULADA_A_ASSERTIVA")
        if status in ("confirmed","refuted"):
            if not ids or any(citations[i]["sourceId"] is None or citations[i]["state"] != "recorded" for i in ids):
                raise ModelError("DECISAO_SEM_FONTE_IDENTIFICADA")
        if status == "confirmed" and subject.get("state","recorded") != "recorded":
            raise ModelError("ASSERTIVA_ESTRUTURALMENTE_PENDENTE")


def record_review(model, subject_id, *, status, citation_ids=(), reviewer, reviewed_at, rationale):
    """Append a human-supplied revision, returning a new model; no source edits.

    A citation is a necessary condition for a confirmation/refutation, not
    proof of truth. The reviewer must inspect the original document.
    """
    validate_model(model)
    revised = deepcopy(model)
    revised["reviews"].append({"id": str(uuid4()), "subjectId": subject_id,
        "status": status, "citationIds": list(citation_ids), "reviewer": reviewer,
        "reviewedAt": reviewed_at, "rationale": rationale})
    return validate_model(revised)


def summary(model):
    return {"schemaVersion": VERSION, "scope": model["scope"], "publicationReady": False,
            **{key: len(model[key]) for key in ("people","identities","families","relations","events","sources",
                                                "repositories","citations","aliases","reviews")},
            "reportedFamilyCount": model["origin"]["reportedFamilyCount"],
            "issues": dict(sorted(Counter(i["code"] for i in model["issues"]).items()))}


def private_path(value):
    path = outside_git(value)
    for parent in (path, *path.parents):
        if ((parent/"HEAD").is_file() and (parent/"objects").is_dir()
                and (parent/"refs").is_dir()):
            raise ModelError("DESTINO_EM_REPOSITORIO_GIT")
    return path


def export_private(model, destination):
    """Explicit exclusive write outside a Git worktree, with restricted mode."""
    validate_model(model)
    path = Path(destination).expanduser()
    if path.is_symlink() or not path.name.endswith(PRIVATE_SUFFIX):
        raise ModelError("NOME_DE_SAIDA_PRIVADA_INVALIDO")
    path = private_path(path)
    if not path.parent.is_dir() or path.exists():
        raise ModelError("DESTINO_NAO_EXISTENTE_OU_OCUPADO")
    fd, temporary = tempfile.mkstemp(prefix=".genealogia-v2-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            json.dump(model, output, ensure_ascii=False, indent=2, allow_nan=False)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        # Atomic exclusive publication of the complete file in this private
        # directory, never replaces a pre-existing path/hard link.
        os.link(temporary, path)
    finally:
        os.unlink(temporary)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("entrada", choices=("gedcom", "catalogo-v1"))
    p.add_argument("arquivo", type=Path)
    p.add_argument("--saida-privada", type=Path,
                   help=f"Opcional: novo arquivo {PRIVATE_SUFFIX} fora de qualquer Git; nunca enviar.")
    args = p.parse_args(argv)
    try:
        source = private_path(args.arquivo) if args.entrada == "gedcom" else args.arquivo
        raw = source.read_bytes()
        model = gedcom_model(read_gedcom(raw)) if args.entrada == "gedcom" else v1_model(raw)
        if args.saida_privada is not None:
            export_private(model, args.saida_privada)
        print(json.dumps(summary(model), ensure_ascii=False, indent=2))
    except ModelError as exc:
        p.exit(1, f"Análise não concluída: {exc}\n")
    except (OSError, ValueError, TypeError, KeyError):
        p.exit(1, "Análise não concluída: entrada inválida ou destino privado indisponível.\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
