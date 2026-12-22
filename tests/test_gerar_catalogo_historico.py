import unittest

from gerar_catalogo import build
from validar_publicacao import PublicationIntegrityError


SOURCE = """0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Reinaldo /Sousa/
1 SEX M
1 REFN 1
1 _FSFTID KZJS-B46
1 DEAT Y
1 FAMS @F1@
0 @I2@ INDI
1 NAME Maria /Castro/
1 SEX F
1 REFN 2
1 DEAT Y
1 FAMS @F1@
0 @I3@ INDI
1 NAME Filho /Sousa/
1 SEX U
1 REFN 3
1 DEAT Y
1 FAMC @F1@
1 FAMC @F2@
0 @I4@ INDI
1 NAME Outra /Pessoa/
1 SEX M
1 REFN 4
1 DEAT Y
1 FAMS @F2@
0 @I5@ INDI
1 NAME Cônjuge /Pessoa/
1 SEX F
1 REFN 5
1 DEAT Y
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
0 @F2@ FAM
1 HUSB @I4@
1 WIFE @I5@
1 CHIL @I3@
0 TRLR
"""


def person(ident, book_id, gedcom_id, name):
    return {
        "id": ident,
        "gedcomId": gedcom_id,
        "bookId": book_id,
        "familySearchId": "",
        "name": name,
        "alternateNames": [],
        "sex": "U",
        "birthYear": None,
        "deathYear": None,
        "birthDate": "",
        "deathDate": "",
        "deathRecorded": True,
        "isLiving": False,
        "birthPlace": "",
        "deathPlace": "",
        "place": "",
        "fatherId": None,
        "motherId": None,
        "spouseIds": [],
        "childrenIds": [],
    }


def previous_catalog():
    people = {
        "0": person("0", "1", "I1", "Reinaldo Sousa"),
        "EB-2": person("EB-2", "2", "I2", "Maria Castro"),
        "EB-3": person("EB-3", "3", "I3", "Filho Sousa"),
        "EB-4": person("EB-4", "4", "I4", "Outra Pessoa"),
        "EB-5": person("EB-5", "5", "I5", "Cônjuge Pessoa"),
    }
    people["0"]["spouseIds"] = ["EB-2"]
    people["EB-2"]["spouseIds"] = ["0"]
    people["EB-4"]["spouseIds"] = ["EB-5"]
    people["EB-5"]["spouseIds"] = ["EB-4"]
    people["0"]["childrenIds"] = ["EB-3"]
    people["EB-2"]["childrenIds"] = ["EB-3"]
    people["EB-4"]["childrenIds"] = ["EB-3"]
    people["EB-5"]["childrenIds"] = ["EB-3"]
    people["EB-3"]["fatherId"] = "0"
    people["EB-3"]["motherId"] = "EB-2"
    return {
        "meta": {
            "familyName": "Teste",
            "generatedAt": "2026-01-01",
            "totalIndividuals": 5,
            "totalFamilies": 2,
            "rootId": "0",
            "source": "fixture.ged",
            "privacyPolicy": "Teste",
        },
        "legacyIds": {},
        "individuals": people,
    }


class BuildHistoricalGraphTests(unittest.TestCase):
    def test_build_can_preserve_only_the_same_historical_graph_findings(self):
        previous = previous_catalog()

        with self.assertRaises(PublicationIntegrityError):
            build(SOURCE, previous)

        candidate = build(SOURCE, previous, allow_historical_graph=True)
        self.assertEqual(candidate["meta"]["totalIndividuals"], 5)
        self.assertEqual(candidate["individuals"]["EB-4"]["childrenIds"], ["EB-3"])
        self.assertEqual(candidate["individuals"]["EB-3"]["fatherId"], "0")


if __name__ == "__main__":
    unittest.main()
