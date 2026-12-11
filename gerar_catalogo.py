#!/usr/bin/env python3
"""Gera recorte público do GEDCOM oficial; não publica notas, fontes ou dados privados."""
import argparse, datetime, json, re
from collections import defaultdict, deque
from pathlib import Path

ROOT_FS = "KZJS-B46"

class PublicIdentityError(ValueError):
    """Pendências locais de identificação, sem exportar registros."""
    def __init__(self, issues):
        self.issues = tuple(issues)
        super().__init__(f"{len(self.issues)} registro(s) elegível(is) sem ID FamilySearch válido. Corrija no GEDCOM mestre antes de publicar.")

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
        elif current:
            current[2].append((level, tag, value))
    return result

def year(date):
    if re.search(r"\b(?:BET|FROM|ENTRE|BEF|AFT|ANTES|DEPOIS|ABT|CAL|EST|CIRCA)\b",date,re.I):
        return None
    ys = re.findall(r"(?<!\d)(\d{4})(?!\d)", date)
    return int(ys[0]) if len(ys)==1 and 1000 <= int(ys[0]) <= datetime.date.today().year else None

def person(xref, lines):
    tags = defaultdict(list)
    events = defaultdict(dict)
    event = None
    for level, tag, val in lines:
        if level == 1:
            tags[tag].append(val)
            event = tag if tag in ("BIRT","DEAT","BURI","CHR","BAPM") else None
        elif level == 2 and event and tag in ("DATE","PLAC"):
            events[event].setdefault(tag,val)
    fs = next(iter(tags["_FSFTID"]), "")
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
    death = "Y" in [x.upper() for x in tags["DEAT"]] or bool(dy)
    if tags["RESN"] or any(v.upper() not in ("N","NO","FALSE","0") for v in tags["_LIVING"]+tags["LIVING"]):
        return None
    if not name or name.casefold() in ("pessoa protegida","living","private","vivo","viva"):
        return None
    if not (death or (by and by < datetime.date.today().year-110)):
        return None
    if not re.fullmatch(r"[A-Z0-9]+-[A-Z0-9]+",fs):
        raise PublicIdentityError([(xref or "(sem referência)", name, "ID ausente" if not fs else "ID inválido: " + fs)])
    ident="0" if fs==ROOT_FS else fs
    return dict(id=ident,gedcomId=xref.strip("@"),familySearchId=fs,name=name,alternateNames=aliases,sex=next(iter(tags["SEX"]), "U"),birthYear=by,deathYear=dy,birthDate=b.get("DATE",""),deathDate=d.get("DATE",""),deathRecorded=bool(death),isLiving=False,birthPlace=b.get("PLAC",""),deathPlace=d.get("PLAC",""),place=b.get("PLAC","") or d.get("PLAC",""),fatherId=None,motherId=None,spouseIds=[],childrenIds=[])

def build(source, previous=None):
    allrecs=records(source)
    people={}; xrefs={}; issues=[]
    for xref, tag, lines in allrecs:
        if tag!="INDI": continue
        try:
            p=person(xref,lines)
        except PublicIdentityError as exc:
            issues.extend(exc.issues)
            continue
        if p:
            if p["id"] in people: raise ValueError("ID público duplicado")
            people[p["id"]]=p; xrefs[xref]=p["id"]
    if issues: raise PublicIdentityError(issues)
    if "0" not in people: raise ValueError("Capitão Reinaldo não encontrado no recorte público.")
    families=0
    assigned_origin=set()
    def add(p,k,v):
        if v not in p[k]: p[k].append(v)
    for xref,tag,lines in allrecs:
        if tag!="FAM": continue
        t=defaultdict(list)
        for level,k,v in lines:
            if level==1: t[k].append(v)
        dad=xrefs.get(next(iter(t["HUSB"]),None)); mom=xrefs.get(next(iter(t["WIFE"]),None))
        children=[xrefs[c] for c in t["CHIL"] if c in xrefs]
        if dad and mom:
            families+=1; add(people[dad],"spouseIds",mom); add(people[mom],"spouseIds",dad)
        for child in children:
            # Escolher um único núcleo de origem, sem misturar pai e mãe de famílias diferentes.
            if child not in assigned_origin and (dad or mom):
                people[child]["fatherId"]=dad if dad!=child else None
                people[child]["motherId"]=mom if mom!=child else None
                assigned_origin.add(child)
            for parent in (dad,mom):
                if parent and parent!=child:
                    add(people[parent],"childrenIds",child)
    aliases={}
    if previous:
        for old,new in previous.get("legacyIds",{}).items():
            if new in people and old not in people: aliases[old]=new
    return {"meta":{"familyName":"Descendentes do Capitão Reinaldo Alves de Sousa","generatedAt":datetime.date.today().isoformat(),"totalIndividuals":len(people),"totalFamilies":families,"rootId":"0","source":"Endogamia Barbalhense.ged","privacyPolicy":"Apenas pessoas com óbito informado ou nascimento anterior ao limite de 110 anos; dados e vínculos de registros não elegíveis excluídos. IDs estáveis FamilySearch; 0 reservado ao Capitão Reinaldo."},"legacyIds":aliases,"individuals":people}

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("gedcom",type=Path);ap.add_argument("output",type=Path);ap.add_argument("--previous",type=Path)
    args=ap.parse_args()
    previous=json.loads(args.previous.read_text(encoding="utf-8")) if args.previous else None
    try:
        db=build(args.gedcom.read_text(encoding="utf-8-sig"),previous)
    except PublicIdentityError as exc:
        ap.exit(1, f"{exc}\n{exc.report()}\n")
    args.output.write_text(json.dumps(db,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(f"{db['meta']['totalIndividuals']} registros públicos, {db['meta']['totalFamilies']} famílias com ambos os cônjuges públicos.")
if __name__=="__main__": main()
