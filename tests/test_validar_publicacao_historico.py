import copy
import unittest

from validar_publicacao import (
    finding,
    transition_findings,
    transition_findings_allow_historical_graph,
)


def public_person(ident, book_id, name):
    return {
        "id": ident,
        "gedcomId": "I" + book_id,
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


def baseline_with_historical_graph_issue():
    parent = public_person("0", "1", "Pessoa de referência")
    child = public_person("EB-2", "2", "Filho")
    parent["childrenIds"] = ["EB-2"]
    return {
        "meta": {
            "familyName": "Teste",
            "generatedAt": "2026-01-01",
            "totalIndividuals": 2,
            "totalFamilies": 0,
            "rootId": "0",
            "source": "fixture.ged",
            "privacyPolicy": "Teste",
        },
        "legacyIds": {},
        "individuals": {"0": parent, "EB-2": child},
    }


class HistoricalGraphTransitionTests(unittest.TestCase):
    def test_keeps_existing_graph_warning_but_blocks_a_new_one(self):
        previous = baseline_with_historical_graph_issue()
        candidate = copy.deepcopy(previous)
        candidate["individuals"]["EB-3"] = public_person("EB-3", "3", "Outro filho")
        candidate["individuals"]["0"]["childrenIds"].append("EB-3")
        candidate["meta"]["totalIndividuals"] = 3

        self.assertEqual(
            transition_findings(previous, candidate),
            {
                finding("ORIGEM_DIVERGENTE", "0", "EB-2"),
                finding("ORIGEM_DIVERGENTE", "0", "EB-3"),
            },
        )
        self.assertEqual(
            transition_findings_allow_historical_graph(previous, candidate),
            {finding("ORIGEM_DIVERGENTE", "0", "EB-3")},
        )

    def test_does_not_grandfather_privacy_or_identity_findings(self):
        previous = baseline_with_historical_graph_issue()
        candidate = copy.deepcopy(previous)
        candidate["individuals"]["EB-2"]["isLiving"] = True

        issues = transition_findings_allow_historical_graph(previous, candidate)
        self.assertIn(finding("PRIVACIDADE", "EB-2"), issues)


if __name__ == "__main__":
    unittest.main()
