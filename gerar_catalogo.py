#!/usr/bin/env python3
"""Gera recorte público do GEDCOM oficial; não publica notas, fontes ou dados privados."""
import argparse, datetime, json, re
from collections import defaultdict, deque
from pathlib import Path
from validar_publicacao import (PublicationIntegrityError, finding, require_catalog,
                                transition_findings_allow_historical_graph)

ROOT_FS = "KZJS-B46"
ATLAS_ID = re.compile(r"ATLAS-[0-9A-F]{32}")
FS_ID = re.compile(r"[A-Z0-9]+-[A-Z0-9]+")
IDENTITY_VERSION = 3
BOOK_ID = re.compile(r"(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)")

class PublicIdentityError(ValueError):
    """Pendências locais de identificação, sem exportar registros."""
    def __init__(self, issues):
        self.issues = tuple(issues)
        super().__init__(f"{len(self.issues)} registro(s) elegível(is) com identificação pendente. Abra o GEDCOM no Atlas, gere IDs permanentes e exporte a versão atualizada.")

    def report(self):
        return "\n".join(f"{xref} — {name} — {reason}" for xref, name, reason in self.issues)


def records(text):
    result = []
    current = None
    for line in text.splitlines():
        m = re.match(r"^(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?:\s+(.*))?$", line.strip())
        if not m:
            continue
        level, ident, tag, value = int(m[1]), m[2], m[3], (m[4] or "").strip()
        if level == 0:
            current = (ident, tag, [])
            result.append(current)
            # Shared GEDCOM notes carry their initial text on the record header.
            if tag in ("NOTE", "SNOTE"):
                current[2].append((0, tag, value))
        elif current:
            current[2].append((level, tag, value))
    return result

def year(date):
    if re.search(r"\b(?:BET|FROM|ENTRE|BEF|AFT|ANTES|DEPOIS|ABT|CAL|EST|CIRCA)\b",date,re.I):
        return None
    ys = re.findall(r"(?<!\d)(\d{4})(?!\d)", date)
    return int(ys[0]) if len(ys)==1 and 1000 <= int(ys[0]) <= datetime.date.today().year else None

def note_value(lines, start):
    """Read a note and its direct continuation lines, ignoring nested metadata."""
    level, _, value = lines[start]
    for child_level, child_tag, child_value in lines[start+1:]:
        if child_level <= level:
            break
        if child_level == level+1 and child_tag in ("CONT", "CONC"):
            value += ("\n" if child_tag == "CONT" else "") + child_value
    return value

def shared_notes(allrecs):
    """Index shared notes locally; never add their text to the public catalog."""
    notes = {}
    for xref, tag, lines in allrecs:
        if xref and tag in ("NOTE", "SNOTE") and lines:
            if xref in notes:
                raise ValueError("Referência de nota duplicada no GEDCOM.")
            notes[xref] = note_value(lines, 0)
    return notes

def identity_values(lines, notes):
    """Collect every permanent identity locally, even for non-public persons."""
    fs_values = set()
    atlas_values = set()
    book_values = set()
    for i, (level, tag, val) in enumerate(lines):
        if level != 1:
            continue
        if tag == "_FSFTID" and FS_ID.fullmatch(val.upper()):
            fs_values.add(val.upper())
        elif tag == "_ATLASID" and val:
            atlas_values.add(val)
        elif tag == "REFN" and BOOK_ID.fullmatch(val):
            book_values.add(val)
        elif tag in ("NOTE", "SNOTE"):
            note = notes.get(val, "") if re.fullmatch(r"@[^@]+@", val) else note_value(lines, i)
            match = re.fullmatch(r"FamilySearch ID:\s*([A-Z0-9]+-[A-Z0-9]+)", note, re.I)
            if match:
                fs_values.add(match.group(1).upper())
    return fs_values, atlas_values, book_values


def validate_source_identities(allrecs, notes):
    """Do not allow ambiguous indexes before public filtering or legacy matching."""
    errors = set()
    seen_xrefs = set()
    owners = {}
    for xref, tag, lines in allrecs:
        if not xref:
            if tag in ("INDI", "FAM"):
                errors.add(finding("XREF_AUSENTE", tag))
            continue
        if xref in seen_xrefs:
            errors.add(finding("XREF_DUPLICADO", xref))
        seen_xrefs.add(xref)
        if tag != "INDI":
            continue
        fs, atlas, book = identity_values(lines, notes)
        if any(len(values) > 1 for values in (fs, atlas, book)):
            errors.add(finding("IDENTIDADE_CONFLITANTE", xref))
        keys = fs | atlas | {"EB-" + value.replace(".", "-") for value in book}
        if ROOT_FS in fs:
            keys.add("0")
        for key in keys:
            owner = owners.setdefault(key, xref)
            if owner != xref:
                errors.add(finding("IDENTIDADE_DUPLICADA", *sorted((owner, xref))))
    if errors:
        raise PublicationIntegrityError(errors)


def private_mark(tag, value):
    return (tag in ("RESN", "_NEXO_PRIVACY")
            or (tag in ("_LIVING", "LIVING") and value.upper() not in ("N", "NO", "FALSE", "0"))
            or (tag == "_NEXO_ALT" and bool(re.match(r"DEAT\s+N(?:\s|$)|RESN(?:\s|$)", value, re.I))))


def restricted_public_field(lines):
    # Only fields used in the projection or its eligibility. Notes/sources
    # themselves are not copied. A restriction on metadata inside a projected
    # field is conservatively a review signal, not permission to discard it.
    active = False
    for level, tag, value in lines:
        if level == 1:
            active = tag in ("NAME", "NICK", "_AKA", "SEX", "BIRT", "DEAT", "BURI", "FAMC", "FAMS",
                             "_FSFTID", "_ATLASID", "REFN")
        elif active and private_mark(tag, value):
            return True
    return False


def person(xref, lines, notes=None):
    tags = defaultdict(list)
    events = defaultdict(dict)
    event = None
    for level, tag, val in lines:
        if level == 1:
            tags[tag].append(val)
            event = tag if tag in ("BIRT","DEAT","BURI","CHR","BAPM") else None
        elif level == 2 and event and tag in ("DATE","PLAC"):
            # Match the private Atlas: a blank placeholder must not hide a later value.
            if val and not events[event].get(tag):
                events[event][tag] = val
    # Older masters used _FSFTID; the new private master stores the same ID in NOTE.
    fs_values, _, _ = identity_values(lines, notes or {})
    if len(fs_values)>1: raise PublicIdentityError([(xref or "(sem referência)", "", "IDs FamilySearch conflitantes")])
    fs = next(iter(fs_values), "")
    atlas = next(iter(tags["_ATLASID"]), "")
    name = re.sub(r"\s+", " ", next(iter(tags["NAME"]), "").replace("/", " ")).strip()
    aliases = []
    in_name = False
    for level, tag, val in lines:
        if level == 1:
            in_name = tag == "NAME"
        if (level == 1 and tag in ("NAME", "NICK", "_AKA")) or (level == 2 and in_name and tag in ("NICK", "_AKA")):
            alt = re.sub(r"\s+", " ", val.replace("/", " ")).strip()
            if alt and alt != name and alt not in aliases and not re.fullmatch(r"@[^@]+@",alt):
                aliases.append(alt)
    b, d = events["BIRT"], events["DEAT"]
    by, dy = year(b.get("DATE","")), year(d.get("DATE",""))
    # DEAT Y, a documented death event (including approximate date/place), or a burial
    # event with date/place are affirmative evidence. Age alone is never evidence.
    death = ("Y" in [x.upper() for x in tags["DEAT"]] or
             ("DEAT" in tags and any(d.get(k) for k in ("DATE","PLAC"))) or
             ("Y" in [x.upper() for x in tags["BURI"]] or any(events["BURI"].get(k) for k in ("DATE","PLAC"))))
    if tags["_NEXO_PRIVACY"] or any(re.match(r"DEAT\s+N(?:\s|$)|RESN(?:\s|$)", v, re.I) for v in tags["_NEXO_ALT"]) or "N" in [v.upper() for v in tags["DEAT"]] or tags["RESN"] or any(v.upper() not in ("N","NO","FALSE","0") for v in tags["_LIVING"]+tags["LIVING"]):
        return None
    if not name or name.casefold() in ("pessoa protegida","living","private","vivo","viva"):
        return None
    if not death:
        return None
    if restricted_public_field(lines):
        raise PublicationIntegrityError([finding("CAMPO_RESTRITO", xref)])
    if any(int(y)>datetime.date.today().year for y in re.findall(r"(?<!\d)\d{4}(?!\d)", d.get("DATE", ""))):
        return None
    if by and dy and dy<by:
        return None
    if atlas and (not ATLAS_ID.fullmatch(atlas) or len(set(tags["_ATLASID"])) != 1):
        raise PublicIdentityError([(xref or "(sem referência)", name, "ID Atlas inválido ou conflitante")])
    fs = fs if FS_ID.fullmatch(fs) and not fs.startswith("ATLAS-") else ""
    # The new reference number is the primary identity of the master.
    # Prior published links are resolved using the old catalog below; new records
    # use the stable numbered ID rather than exposing a private note.
    book_id = next((v for v in tags["REFN"] if BOOK_ID.fullmatch(v)), "")
    numbered = "EB-"+book_id.replace(".","-") if book_id else ""
    if not (numbered or atlas or fs):
        raise PublicIdentityError([(xref or "(sem referência)", name, "Numeração do livro/ID permanente ausente")])
    ident="0" if fs==ROOT_FS else numbered or atlas or fs
    return dict(id=ident,gedcomId=xref.strip("@"),bookId=book_id, familySearchId=fs,**({"atlasId": atlas} if atlas else {}),name=name,alternateNames=aliases,sex=next(iter(tags["SEX"]), "U"),birthYear=by,deathYear=dy,birthDate=b.get("DATE",""),deathDate=d.get("DATE",""),deathRecorded=bool(death),isLiving=False,birthPlace=b.get("PLAC",""),deathPlace=d.get("PLAC",""),place=b.get("PLAC","") or d.get("PLAC",""),fatherId=None,motherId=None,spouseIds=[],childrenIds=[])

def marriage_year(lines):
    """Year of a marriage event, including a single approximate year.
    Never infer an order from ranges, before/after dates or unrelated events.
    This value is used locally for sorting and is not published.
    """
    active = False
    for level, tag, value in lines:
        if level == 1:
            active = tag == "MARR"
        elif active and level == 2 and tag == "DATE":
            clean = re.sub(r"^(?:ABT|CAL|EST|CIRCA|ABOUT|CERCA DE|POR VOLTA DE)\s+", "", value, flags=re.I)
            return year(clean)
    return None


def ordered_spouses(entries, fams):
    """Prefer distinct documented marriage years; otherwise preserve FAMS order.
    FAM record order is only the fallback for families not listed in FAMS.
    """
    ranks = {ref: i for i, ref in reversed(list(enumerate(fams)))}
    years = [entry[2] for entry in entries]
    if entries and all(y is not None for y in years) and len(set(years)) == len(years):
        ordered = sorted(entries, key=lambda entry: entry[2])
    else:
        ordered = sorted(entries, key=lambda entry: ranks.get(entry[0], len(fams)))
    return list(dict.fromkeys(spouse for _, spouse, _ in ordered))


def build(source, previous=None, allow_historical_graph=False):
    allrecs=records(source)
    # The shared-note index already rejects duplicate note records. The source
    # guard additionally checks all XREFs before public projection.
    notes=shared_notes(allrecs)
    validate_source_identities(allrecs, notes)
    people={}; xrefs={}; issues=[]
    previous = previous or {}
    old_keys = {}
    current_keys = {}
    # A previously published canonical ID remains unchanged. Never match by name or GEDCOM xref.
    for key, old in previous.get("individuals", {}).items():
        for value in (key, old.get("atlasId"), old.get("familySearchId")):
            if value:
                if value in old_keys and old_keys[value] != key:
                    raise ValueError("Identificadores conflitantes no catálogo anterior.")
                old_keys[value] = key
    for alias, key in previous.get("legacyIds", {}).items():
        if key in previous.get("individuals", {}):
            if alias in old_keys and old_keys[alias] != key:
                raise ValueError("Identificadores conflitantes no catálogo anterior.")
            old_keys[alias] = key
    for xref, tag, lines in allrecs:
        if tag!="INDI": continue
        try:
            p=person(xref,lines,notes)
        except PublicIdentityError as exc:
            issues.extend(exc.issues)
            continue
        if p:
            keys = {v for v in (p["id"], p.get("atlasId"), p["familySearchId"]) if v}
            known = {old_keys[v] for v in keys if v in old_keys}
            if len(known) > 1:
                raise ValueError(f'IDs Atlas e FamilySearch apontam para pessoas diferentes: {p["name"]}. Revise os vínculos.')
            if known:
                candidate = next(iter(known))
                if (p["familySearchId"] == ROOT_FS) != (candidate == "0"):
                    raise ValueError("O identificador reservado à pessoa central não pode ser transferido.")
                # If a known Atlas ID was lost by an external export, require recovery from the master.
                old_atlas = previous["individuals"][candidate].get("atlasId")
                if old_atlas and p.get("atlasId") != old_atlas:
                    raise ValueError(f'ID Atlas permanente ausente ou alterado: {p["name"]}. Use o GEDCOM mestre atualizado.')
                p["id"] = candidate
            elif p["id"] != "0" and not p["bookId"]:
                # A private FS or Atlas ID is useful for matching, not a new URL.
                # Previously published canonical URLs above are preserved.
                raise PublicIdentityError([(xref, p["name"], "Numeração pública ausente; atribua REFN estável no mestre")])
            # Retain previously public identifiers, never expose new FamilySearch
            # note values or internal Atlas IDs in the public payload/aliases.
            previous_person = previous.get("individuals",{}).get(p["id"],{})
            if previous_person.get("familySearchId") != p["familySearchId"]:
                p["familySearchId"] = ""
            if not previous_person.get("atlasId"): p.pop("atlasId",None)
            if p.get("bookId"): keys.add("EB-"+p["bookId"].replace(".","-"))
            keys = {v for v in (p["id"], p.get("atlasId"), p.get("familySearchId"), "EB-"+p["bookId"].replace(".","-") if p.get("bookId") else "") if v}
            if p["id"] in people or any(k in current_keys for k in keys):
                raise ValueError(f'ID público duplicado: {p["name"]}. Revise os identificadores.')
            for k in keys:
                current_keys[k] = p["id"]
            people[p["id"]]=p; xrefs[xref]=p["id"]
    if issues: raise PublicIdentityError(issues)
    if "0" not in people: raise ValueError("Capitão Reinaldo não encontrado no recorte público.")
    families=0
    assigned_origin=set()
    # Gramps stores a person's family order in level-1 FAMS pointers.
    fams_by_person = {xrefs[xref]: [v for level,k,v in lines if level==1 and k=='FAMS']
                      for xref,tag,lines in allrecs if tag=='INDI' and xref in xrefs}
    spouse_entries = defaultdict(list)
    family_issues = set()
    indi_xrefs = {xref for xref, tag, _ in allrecs if tag == "INDI"}
    def add(p,k,v):
        if v not in p[k]: p[k].append(v)
    # Only explicit pointers are checked; absent inverse declarations are not
    # fabricated. The v1 graph cannot represent non-birth or disputed origin.
    family_members = {}
    for family_xref, family_tag, family_lines in allrecs:
        if family_tag == "FAM":
            roles = defaultdict(list)
            for level, tag, value in family_lines:
                if level == 1 and tag in ("HUSB", "WIFE", "CHIL"):
                    roles[tag].append(value)
            family_members[family_xref] = roles
    for xref, tag, lines in allrecs:
        if tag != "INDI" or xref not in xrefs:
            continue
        origin = None
        for level, key, value in lines:
            if level == 1:
                origin = value if key == "FAMC" else None
                if key in ("FAMC", "FAMS"):
                    roles = family_members.get(value)
                    expected = ((roles["CHIL"] if key == "FAMC" else roles["HUSB"] + roles["WIFE"])
                                if roles is not None else [])
                    if xref not in expected:
                        family_issues.add(finding("FAMILIA_PONTEIRO", xref, value))
            elif level == 2 and origin and key in ("PEDI", "STAT"):
                roles = family_members.get(origin)
                if roles and any(ref in xrefs for ref in roles["HUSB"]+roles["WIFE"]):
                    if (key == "PEDI" and value.upper() != "BIRTH"
                            or key == "STAT" and value.upper() != "PROVEN"):
                        family_issues.add(finding("ORIGEM_QUALIFICADA", xref, origin))
    for xref,tag,lines in allrecs:
        if tag!="FAM": continue
        t=defaultdict(list)
        for level,k,v in lines:
            if level==1: t[k].append(v)
        partners = t["HUSB"] + t["WIFE"]
        if (len(t["HUSB"]) > 1 or len(t["WIFE"]) > 1
                or len(set(partners)) != len(partners)
                or len(set(t["CHIL"])) != len(t["CHIL"])
                or set(partners) & set(t["CHIL"])
                or any(ref not in indi_xrefs for ref in partners + t["CHIL"])):
            family_issues.add(finding("FAMILIA_INVALIDA", xref))
            continue
        dad=xrefs.get(next(iter(t["HUSB"]),None)); mom=xrefs.get(next(iter(t["WIFE"]),None))
        children=[xrefs[c] for c in t["CHIL"] if c in xrefs]
        if any(private_mark(k, v) for _, k, v in lines):
            if (dad and mom) or ((dad or mom) and children):
                # Do not silently withdraw a relationship or publish it.
                # User must review the restriction and prepare an authorized
                # projection. No output is written on this path.
                family_issues.add(finding("FAMILIA_RESTRITA", xref))
            continue
        if dad and mom:
            families+=1
            married = marriage_year(lines)
            spouse_entries[dad].append((xref,mom,married))
            spouse_entries[mom].append((xref,dad,married))
        for child in children:
            # Escolher um único núcleo de origem, sem misturar pai e mãe de famílias diferentes.
            if child not in assigned_origin and (dad or mom):
                people[child]["fatherId"]=dad if dad!=child else None
                people[child]["motherId"]=mom if mom!=child else None
                assigned_origin.add(child)
            for parent in (dad,mom):
                if parent and parent!=child:
                    add(people[parent],"childrenIds",child)
    if family_issues:
        raise PublicationIntegrityError(family_issues)
    for ident, entries in spouse_entries.items():
        people[ident]['spouseIds'] = ordered_spouses(entries, fams_by_person.get(ident, []))
    aliases={}
    for old,new in previous.get("legacyIds",{}).items():
        if new in people and old not in people:
            if old in current_keys and current_keys[old] != new:
                raise ValueError("Um identificador legado foi atribuído a outra pessoa.")
            aliases[old]=new
    for alias, canonical in current_keys.items():
        if alias != canonical and alias not in people:
            aliases[alias] = canonical
    db = {"meta":{"familyName":"Acervo genealógico do Endogamia Barbalhense","generatedAt":datetime.date.today().isoformat(),"totalIndividuals":len(people),"totalFamilies":families,"rootId":"0","source":"Endogamia_Barbalhense_Base_Privada.ged","privacyPolicy":"Apenas pessoas com falecimento ou sepultamento registrado e sem marca de pessoa viva/protegida. Pessoas vivas ou sem evidência de óbito são excluídas, inclusive vínculos, notas e fontes. IDs antigos preservados; novos IDs derivados da numeração do livro; 0 reservado ao Capitão Reinaldo."},"legacyIds":aliases,"individuals":people}
    if allow_historical_graph:
        issues = transition_findings_allow_historical_graph(previous, db)
        if issues:
            raise PublicationIntegrityError(issues)
        return db
    return require_catalog(db)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("gedcom",type=Path)
    ap.add_argument("output",type=Path,nargs="?")
    ap.add_argument("--previous",type=Path)
    ap.add_argument("--somente-validar",action="store_true",help="Valida em memória; não grava catálogo.")
    args=ap.parse_args()
    if args.somente_validar == bool(args.output):
        ap.error("Informe um arquivo de saída OU --somente-validar, sem saída.")
    if args.output and (args.output.resolve() == args.gedcom.resolve()
                        or (args.output.exists() and args.gedcom.exists() and args.output.samefile(args.gedcom))):
        ap.error("O catálogo de saída não pode sobrescrever o GEDCOM mestre.")
    previous=json.loads(args.previous.read_text(encoding="utf-8")) if args.previous else None
    try:
        db=build(args.gedcom.read_text(encoding="utf-8-sig"),previous)
    except (PublicIdentityError, PublicationIntegrityError) as exc:
        ap.exit(1, f"{exc}\n{exc.report()}\n")
    if not args.somente_validar:
        args.output.write_text(json.dumps(db,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(f"{db['meta']['totalIndividuals']} registros públicos, {db['meta']['totalFamilies']} famílias com ambos os cônjuges públicos.")
if __name__=="__main__": main()

