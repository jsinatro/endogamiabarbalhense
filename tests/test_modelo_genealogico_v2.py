"""Synthetic research model tests. No actual private master or network access."""
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from gerar_catalogo import build
from modelo_genealogico_v2 import (ModelError, read_gedcom, gedcom_model, v1_model, summary,
                                     validate_model, export_private, record_review, PRIVATE_SUFFIX)
from publicacao_transacional import PublicationTransaction

PRIVATE="""0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Genitor /Fictício/
1 REFN EXT.1
1 FAMS @F1@
1 _FSFTID abcd-123
0 @I2@ INDI
1 NAME Pessoa /Fictícia/
1 REFN EXT.2
1 NOTE @N1@
1 _NEXO_PRIVACY Y
1 FAMC @F1@
2 PEDI birth
2 SOUR @S1@
3 PAGE linha 2
1 FAMC @F2@
2 PEDI adopted
2 STAT challenged
1 BIRT
2 DATE ABT 1900
2 PLAC Local fictício
2 SOUR @S1@
3 PAGE folha 3
3 DATA
4 TEXT Transcrição
5 CONT segunda linha
1 _EXTENSAO valor original
0 @I3@ INDI
1 NAME Outro /Fictício/
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
1 MARR
2 DATE BET 1880 AND 1890
2 SOUR @S1@
3 PAGE folha 4
0 @F2@ FAM
1 WIFE @I3@
1 CHIL @I2@
0 @N1@ NOTE FamilySearch ID: ABCD-123
0 @S1@ SOUR
1 TITL Registro fictício
1 REPO @R1@
0 @R1@ REPO
1 NAME Repositório fictício
0 TRLR
"""

V1="""0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Centro /Fictício/
1 _FSFTID KZJS-B46
1 DEAT Y
0 @I2@ INDI
1 NAME Pessoa /Fictícia/
1 REFN EXT.2
1 DEAT Y
0 @I3@ INDI
1 NAME Terceira /Fictícia/
1 REFN EXT.3
1 DEAT Y
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I3@
1 CHIL @I2@
0 TRLR
"""


def encode(value):
    return json.dumps(value,ensure_ascii=False).encode()


def private_model():
    return gedcom_model(read_gedcom(PRIVATE.encode()))


class ResearchModelTests(unittest.TestCase):
    def test_exact_round_trip_bom_mixed_endings_unknown_tag_and_no_final_newline(self):
        raw=b"\xef\xbb\xbf"+PRIVATE.rstrip("\n").replace("\n","\r\n",5).encode()
        document=read_gedcom(raw)
        self.assertEqual(document.original_bytes(),raw)
        self.assertEqual(document.sha256,hashlib.sha256(raw).hexdigest())
        original=document.original_bytes()
        model=gedcom_model(document)
        person=next(p for p in model["people"] if p["id"]=="@I2@")
        self.assertTrue(any(a["tag"]=="_EXTENSAO" and a["value"]=="valor original" for a in person["attributes"]))
        person["attributes"].clear()
        self.assertEqual(document.original_bytes(),original)

    def test_explicit_memberships_and_multiple_origins_never_infer_spouse_or_parent(self):
        model=private_model()
        self.assertEqual((len(model["people"]),len(model["families"])),(3,2))
        self.assertEqual(len(model["relations"]),8) # reciprocal assertions remain separate
        self.assertTrue(all({r["from"]["kind"],r["to"]["kind"]}=={"person","family"} for r in model["relations"]))
        origins=[r for r in model["relations"] if r["from"]["id"]=="@I2@" and r["tag"]=="FAMC"]
        self.assertEqual({r["to"]["id"] for r in origins},{"@F1@","@F2@"})
        qualifiers={r["to"]["id"]:{q["tag"]:q["value"] for q in r["qualifiers"]} for r in origins}
        self.assertEqual(qualifiers["@F1@"]["PEDI"],"birth")
        self.assertEqual(qualifiers["@F2@"]["PEDI"],"adopted")
        self.assertEqual(qualifiers["@F2@"]["STAT"],"challenged")
        self.assertEqual(next(r["state"] for r in origins if r["to"]["id"]=="@F2@"),"conflicting")
        issues=summary(model)["issues"]
        self.assertEqual(issues["MULTIPLE_FAMILY_ORIGINS"],1)
        self.assertEqual(issues["ORIGIN_EXPLICITLY_DISPUTED"],1)
        self.assertFalse(model["publicationReady"])

    def test_sources_citations_event_context_and_literal_dates(self):
        model=private_model()
        self.assertEqual((len(model["sources"]),len(model["repositories"]),len(model["events"]),len(model["citations"])),(1,1,2,3))
        birth=next(e for e in model["events"] if e["tag"]=="BIRT")
        marriage=next(e for e in model["events"] if e["tag"]=="MARR")
        self.assertIn("ABT 1900",[a["value"] for a in birth["attributes"]])
        self.assertIn("BET 1880 AND 1890",[a["value"] for a in marriage["attributes"]])
        citation=next(c for c in model["citations"] if c["subjectId"]==birth["id"])
        self.assertEqual(citation["sourceId"],"@S1@")
        self.assertEqual(citation["context"],["BIRT","SOUR"])
        self.assertEqual(citation["contextLine"],birth["provenance"]["line"])
        self.assertIn("Transcrição\nsegunda linha",[a["value"] for a in citation["attributes"]])
        member=next(r for r in model["relations"] if r["from"]["id"]=="@I2@" and r["to"]["id"]=="@F1@")
        self.assertEqual(next(c["subjectId"] for c in model["citations"] if c["context"]==["FAMC","SOUR"]),member["id"])
        self.assertTrue(all(c["state"]=="recorded" for c in model["citations"]))

    def test_familysearch_shared_note_identity_kept_with_two_anchors_not_merged(self):
        model=private_model()
        fs=[i for i in model["identities"] if i["scheme"]=="familysearch"]
        self.assertEqual({i["normalized"] for i in fs},{"ABCD-123"})
        self.assertEqual({i["personId"] for i in fs},{"@I1@","@I2@"})
        self.assertEqual(len(next(i for i in fs if i["personId"]=="@I2@")["provenance"]),2)
        self.assertEqual(summary(model)["issues"]["IDENTIFIER_SHARED"],1)
        self.assertEqual(len(model["people"]),3)
        self.assertEqual(model["aliases"],{})

    def test_missing_targets_and_inline_sources_preserved_without_fake_records(self):
        raw=PRIVATE.replace("1 FAMC @F1@","1 FAMC @ABSENT@").replace("2 SOUR @S1@","2 SOUR @ABSENTSOURCE@",1)
        raw=raw.replace("1 REPO @R1@","1 REPO @ABSENTREPO@").replace("1 _EXTENSAO valor original","1 SOUR Caderno particular")
        model=gedcom_model(read_gedcom(raw.encode()))
        self.assertEqual(len(model["people"]),3)
        self.assertEqual(len(model["families"]),2)
        self.assertEqual(len(model["sources"]),1)
        self.assertTrue(any(r["to"]["id"]=="@ABSENT@" and r["state"]=="unresolved" for r in model["relations"]))
        self.assertTrue(any(c["sourceId"] is None and c["state"]=="unresolved" for c in model["citations"]))
        self.assertTrue(any(c["reference"]=="Caderno particular" and c["state"]=="recorded" and c["sourceId"] is None for c in model["citations"]))
        self.assertIn("REPOSITORY_TARGET_MISSING",summary(model)["issues"])

    def test_role_conflicts_and_repeated_memberships_remain_observations(self):
        raw=PRIVATE.replace("1 CHIL @I2@\n1 MARR","1 CHIL @I2@\n1 CHIL @I2@\n1 WIFE @I2@\n1 MARR")
        model=gedcom_model(read_gedcom(raw.encode()))
        self.assertIn("FAMILY_ROLE_CONFLICT",summary(model)["issues"])
        self.assertIn("MEMBERSHIP_REPEATED",summary(model)["issues"])
        self.assertEqual(len(model["relations"]),10)
        self.assertTrue(any(r["state"]=="conflicting" for r in model["relations"]))

    def test_malformed_gedcom_and_unsupported_encoding_rejected(self):
        for raw in (PRIVATE.replace("@I3@ INDI","@I1@ INDI").encode(),
                    PRIVATE.replace("1 CHAR UTF-8","1 CHAR ANSEL").encode(),
                    PRIVATE.replace("1 CHAR UTF-8","3 CHAR UTF-8").encode(),
                    PRIVATE.replace("0 TRLR","").encode(),b"\xff\x00"):
            with self.subTest(size=len(raw)),self.assertRaises(ModelError):
                read_gedcom(raw)

    def test_v1_adapter_preserves_ids_aliases_and_directed_claims(self):
        db=build(V1)
        db["legacyIds"]["LEGACY-A"]="EB-EXT-2"
        before=copy.deepcopy(db)
        raw=encode(db)
        model=v1_model(raw)
        self.assertEqual(db,before)
        self.assertEqual(model["origin"]["sha256"],hashlib.sha256(raw).hexdigest())
        self.assertEqual({p["id"] for p in model["people"]},set(db["individuals"]))
        self.assertEqual(model["aliases"],db["legacyIds"])
        self.assertEqual(model["origin"]["reportedFamilyCount"],1)
        self.assertEqual(len(model["relations"]),6)
        for k in ("families","sources","citations","repositories","events"):
            self.assertEqual(model[k],[])
        self.assertEqual(summary(model)["issues"],{})
        self.assertTrue(all(r["qualifiers"]==[] and "pointer" in r["provenance"] for r in model["relations"]))

    def test_v1_conflicting_origin_preserved_and_source_not_manufactured(self):
        db=build(V1)
        db["individuals"]["EB-EXT-2"]["fatherId"]=None
        model=v1_model(encode(db))
        issue_codes=summary(model)["issues"]
        self.assertEqual(issue_codes["ORIGEM_DIVERGENTE"],1)
        rel=next(r for r in model["relations"] if r["from"]["id"]=="0" and r["to"]["id"]=="EB-EXT-2" and r["tag"]=="childrenIds")
        self.assertEqual(rel["state"],"conflicting")
        self.assertNotIn("fatherId",[r["tag"] for r in model["relations"] if r["from"]["id"]=="EB-EXT-2"])
        self.assertEqual(model["citations"],[])

    def test_v1_rejects_unapproved_field_or_living_person(self):
        for key,value in (("note","texto privado"),("isLiving",True)):
            db=build(V1);db["individuals"]["EB-EXT-2"][key]=value
            with self.assertRaises(ModelError):v1_model(encode(db))

    def test_model_invariants_reject_publication_broken_reference_and_hypothetical_proof(self):
        for mutation in (
            lambda m:m.update(publicationReady=True),
            lambda m:m["relations"][0].update(state="confirmed"),
            lambda m:m["relations"][0]["to"].update(id="@MISSING@"),
            lambda m:m["citations"][0].update(subjectId="g:999999"),
            lambda m:m["identities"][0].update(personId="@MISSING@")
        ):
            model=private_model();mutation(model)
            with self.assertRaises(ModelError):validate_model(model)

    def test_private_export_is_exclusive_restricted_and_not_a_publication_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source.ged";source.write_bytes(PRIVATE.encode())
            before=source.read_bytes();model=gedcom_model(read_gedcom(before))
            target=root/("research"+PRIVATE_SUFFIX)
            export_private(model,target)
            self.assertEqual(source.read_bytes(),before)
            self.assertEqual(json.loads(target.read_text()),model)
            if os.name=="posix":self.assertEqual(target.stat().st_mode & 0o777,0o600)
            with self.assertRaises((ModelError,FileExistsError)):export_private(model,target)
            self.assertFalse(PublicationTransaction._allowed("data/"+target.name,set()))
            with self.assertRaises(ModelError):export_private(model,root/"catalogo-publico.json")
            repo=root/"repo";repo.mkdir();(repo/".git").mkdir()
            with self.assertRaises(ValueError):export_private(model,repo/target.name)
            bare=root/"bare";bare.mkdir()
            subprocess.run(["git","-C",str(bare),"init","--bare"],check=True,capture_output=True)
            with self.assertRaises(ModelError):export_private(model,bare/target.name)

    def test_cli_aggregate_only_and_never_writes_by_default(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"test.ged";source.write_text(PRIVATE)
            result=subprocess.run([sys.executable,str(ROOT/"modelo_genealogico_v2.py"),"gedcom",str(source)],
                                  capture_output=True,text=True,check=True)
            self.assertEqual(json.loads(result.stdout)["people"],3)
            self.assertNotIn("Genitor",result.stdout)
            self.assertNotIn("ABCD-123",result.stdout)
            self.assertEqual(list(root.iterdir()),[source])

    def test_review_append_only_and_confirmation_requires_linked_source(self):
        model=private_model()
        self.assertEqual(model["reviews"],[])
        event=next(e for e in model["events"] if e["tag"]=="BIRT")
        cite=next(c for c in model["citations"] if c["subjectId"]==event["id"])
        kwargs={"reviewer":"Revisor fictício","reviewed_at":"2020-01-01","rationale":"Justificativa de teste"}
        with self.assertRaises(ModelError):record_review(model,event["id"],status="confirmed",**kwargs)
        wrong=next(c for c in model["citations"] if c["subjectId"]!=event["id"])
        with self.assertRaises(ModelError):record_review(model,event["id"],status="confirmed",citation_ids=[wrong["id"]],**kwargs)
        hypothesis=record_review(model,event["id"],status="hypothesis",**kwargs)
        approved=record_review(hypothesis,event["id"],status="confirmed",citation_ids=[cite["id"]],**kwargs)
        self.assertEqual(model["reviews"],[])
        self.assertEqual([r["status"] for r in approved["reviews"]],["hypothesis","confirmed"])
        self.assertEqual(approved["events"],model["events"])
        self.assertFalse(approved["publicationReady"])
        self.assertEqual(len(hypothesis["reviews"]),1)

    def test_review_does_not_convert_v1_or_disputed_claim_into_confirmed_evidence(self):
        kwargs={"reviewer":"Revisor fictício","reviewed_at":"2020-01-01","rationale":"Justificativa de teste"}
        observed=v1_model(encode(build(V1)))
        with self.assertRaises(ModelError):record_review(observed,observed["relations"][0]["id"],status="hypothesis",**kwargs)
        model=gedcom_model(read_gedcom(PRIVATE.replace("1 FAMC @F2@\n2 PEDI adopted\n2 STAT challenged","1 FAMC @F2@\n2 PEDI adopted\n2 STAT challenged\n2 SOUR @S1@").encode()))
        subject=next(r for r in model["relations"] if r["state"]=="conflicting")
        cite=next(c for c in model["citations"] if c["subjectId"]==subject["id"])
        with self.assertRaises(ModelError):
            record_review(model,subject["id"],status="confirmed",citation_ids=[cite["id"]],**kwargs)
        refuted=record_review(model,subject["id"],status="refuted",citation_ids=[cite["id"]],**kwargs)
        self.assertEqual(len(refuted["relations"]),len(model["relations"]))
        self.assertEqual(refuted["reviews"][0]["status"],"refuted")

    def test_formal_json_schema(self):
        try:
            from jsonschema import Draft202012Validator
        except ImportError:
            self.skipTest("jsonschema não instalado (validação estrutural interna continua ativa)")
        schema=json.loads((ROOT/"schemas/genealogia-v2.schema.json").read_text())
        Draft202012Validator.check_schema(schema)
        validator=Draft202012Validator(schema)
        validator.validate(private_model())
        validator.validate(v1_model(encode(build(V1))))
        bad=private_model();bad["publicationReady"]=True
        self.assertFalse(validator.is_valid(bad))


if __name__=="__main__":unittest.main()
