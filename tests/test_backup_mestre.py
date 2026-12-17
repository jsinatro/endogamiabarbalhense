"""Backup/restore tests on fictional data inside temporary directories."""
import tempfile
import unittest
from pathlib import Path
from backup_mestre import create_backup, verify_backup, restore_backup


class TestBackupMestre(unittest.TestCase):
    def test_create_verify_and_restore_without_overwriting(self):
        with tempfile.TemporaryDirectory() as folder:
            private=Path(folder)
            master=private/"ficticio.ged"
            original=b"0 HEAD\n0 @I1@ INDI\n1 NAME Pessoa /Ficticia/\n0 TRLR\n"
            master.write_bytes(original)
            backup=create_backup(master, private)
            meta=verify_backup(backup)
            copy=private/"restaurado.ged"
            self.assertEqual(restore_backup(backup, copy), meta)
            self.assertEqual(copy.read_bytes(), original)
            self.assertEqual(master.read_bytes(), original)
            with self.assertRaises(FileExistsError):
                restore_backup(backup, master)
            self.assertEqual(master.read_bytes(), original)
            self.assertEqual((backup/"mestre.ged").stat().st_mode & 0o777, 0o600)

    def test_reject_corrupt_backup_and_repository_destination(self):
        with tempfile.TemporaryDirectory() as folder:
            private=Path(folder)
            master=private/"ficticio.ged"
            master.write_text("0 HEAD\n0 TRLR\n")
            backup=create_backup(master, private)
            (backup/"mestre.ged").write_text("corrupted")
            with self.assertRaises(ValueError):
                verify_backup(backup)
            with self.assertRaises(ValueError):
                restore_backup(backup, private/"invalido.ged")
            self.assertFalse((private/"invalido.ged").exists())
            repo=private/"git"
            repo.mkdir()
            (repo/".git").mkdir()
            with self.assertRaises(ValueError):
                create_backup(master, repo)


if __name__ == "__main__":
    unittest.main()
