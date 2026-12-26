import hashlib
import importlib.util
import io
import pathlib
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = pathlib.Path(__file__).resolve().parents[1] / 'scripts' / 'prepare-android-tools.py'
SPEC = importlib.util.spec_from_file_location('prepare_android_tools', SCRIPT)
TOOLS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TOOLS)


class PrepareAndroidToolsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.dest = pathlib.Path(self.temp.name) / 'installer.exe'
        self.bytes = b'signed installer fixture' * (TOOLS.CHUNK_SIZE // 5)
        self.digest = hashlib.sha256(self.bytes).hexdigest()

    def test_verified_replacement_and_cached_verification_are_streamed(self):
        self.dest.write_bytes(b'unverified cached installer')
        with patch.object(pathlib.Path, 'read_bytes', side_effect=AssertionError('whole-file read')), \
             patch.object(TOOLS.urllib.request, 'urlopen', return_value=io.BytesIO(self.bytes)) as urlopen:
            self.assertEqual(TOOLS.fetch(TOOLS.PYTHON_INSTALLER_URL, self.dest, self.digest), self.dest)
            self.assertEqual(TOOLS.fetch(TOOLS.PYTHON_INSTALLER_URL, self.dest, self.digest), self.dest)
            self.assertEqual(urlopen.call_count, 1)
        self.assertEqual(self.dest.read_bytes(), self.bytes)
        self.assertEqual(list(self.dest.parent.glob('*.part')), [])

    def test_rejected_checksum_preserves_existing_file_and_cleans_parts(self):
        self.dest.write_bytes(b'existing file')
        with patch.object(TOOLS.urllib.request, 'urlopen', return_value=io.BytesIO(self.bytes)):
            with self.assertRaisesRegex(RuntimeError, 'checksum'):
                TOOLS.fetch(TOOLS.PYTHON_INSTALLER_URL, self.dest, TOOLS.PYTHON_INSTALLER_SHA256)
        self.assertEqual(self.dest.read_bytes(), b'existing file')
        self.assertEqual(list(self.dest.parent.glob('*.part')), [])

    def test_interrupted_response_cleans_parts(self):
        class Interrupted(io.BytesIO):
            def read(self, n):
                if self.tell():
                    raise OSError('simulated connection dropped')
                return super().read(n)

        with patch.object(TOOLS.urllib.request, 'urlopen', return_value=Interrupted(self.bytes)):
            with self.assertRaisesRegex(OSError, 'dropped'):
                TOOLS.fetch(TOOLS.PYTHON_INSTALLER_URL, self.dest, self.digest)
        self.assertFalse(self.dest.exists())
        self.assertEqual(list(self.dest.parent.glob('*.part')), [])
