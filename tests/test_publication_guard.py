"""Regression guard with synthetic data only; no repository writes."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from atualizar import missing_master_ids
from gerar_catalogo import build

HEAD='0 HEAD\n1 CHAR UTF-8\n'
ROOT='0 @I1@ INDI\n1 NAME Pessoa /Central/\n1 _FSFTID KZJS-B46\n1 DEAT Y\n'
BRANCH='0 @I2@ INDI\n1 NAME Pessoa /Fictícia/\n1 REFN EXT.2\n1 DEAT Y\n'
TAIL='0 TRLR\n'

class TestPublicationGuard(unittest.TestCase):
    def test_missing_vs_privacy(self):
        current=build(HEAD+ROOT+BRANCH+TAIL)
        older=HEAD+ROOT+TAIL
        self.assertEqual(missing_master_ids(current,build(older,current),older),['EB-EXT-2'])
        protected=HEAD+ROOT+BRANCH.replace('1 DEAT Y','1 DEAT Y\n1 _LIVING Y')+TAIL
        self.assertEqual(missing_master_ids(current,build(protected,current),protected),[])
    def test_private_note_and_renumbered_record(self):
        source=HEAD+ROOT+'0 @I2@ INDI\n1 NAME Pessoa /Fictícia/\n1 _FSFTID ABCD-123\n1 DEAT Y\n'+TAIL
        # Model an already published legacy URL; new publications must use
        # a numbered ID instead of an unapproved private FS identifier.
        current=build(source.replace('1 _FSFTID ABCD-123','1 REFN EXT.2\n1 _FSFTID ABCD-123'))
        p=current['individuals'].pop('EB-EXT-2')
        p.update(id='ABCD-123',bookId='',familySearchId='ABCD-123')
        current['individuals']['ABCD-123']=p
        changed=source.replace('@I2@','@I777@').replace('1 _FSFTID ABCD-123','1 NOTE @N1@').replace('1 DEAT Y\n0 TRLR','1 DEAT Y\n1 RESN confidential\n0 @N1@ NOTE FamilySearch ID: ABCD-123\n0 TRLR')
        new=build(changed,current)
        # The generator can use the stable public identity for a protected record.
        # A different xref alone does not mean that the person was deleted.
        self.assertEqual(missing_master_ids(current,new,changed),[])
if __name__=='__main__':unittest.main()
