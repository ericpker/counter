"""Check the real product art against a disposable Android runner."""
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree as ET

from install_icon import ROOT, install


def manifest(application):
    return (b'<manifest xmlns:android="http://schemas.android.com/apk/res/android">\r\n'
            + application + b'</manifest>\r\n')


class LauncherTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        shutil.copytree(ROOT / 'art', self.root / 'art')
        main = self.root / 'android/app/src/main'
        main.mkdir(parents=True)
        self.manifest = main / 'AndroidManifest.xml'
        self.manifest.write_bytes(manifest(b'<application android:icon="@mipmap/ic_launcher"\r\n'
                                  b' android:label="Local name"/>\r\n'))
        self.res = main / 'res'

    def test_assets_and_idempotent_install(self):
        expected = self.manifest.read_bytes().replace(b'ic_launcher', b'product_launcher')
        install(self.root)
        files = {f: f.read_bytes() for f in self.res.rglob('*.xml')}
        self.assertEqual(len(files), 5)
        adaptive = ET.parse(self.res / 'mipmap-anydpi-v26/product_launcher.xml')
        self.assertEqual([node.tag for node in adaptive.getroot()],
                         ['background', 'foreground', 'monochrome'])
        ns = '{http://schemas.android.com/apk/res/android}'
        for node in adaptive.getroot():
            ref = node.attrib[ns + 'drawable']
            self.assertTrue(ref.startswith('@drawable/'))
            vector = ET.parse(self.res / (ref[1:] + '.xml')).getroot()
            if node.tag == 'background':
                self.assertRegex(vector.find('solid').attrib[ns + 'color'], '^#[A-Fa-f0-9]{6}$')
            else:
                self.assertEqual(vector.attrib[ns + 'viewportWidth'], '108')
                self.assertTrue(vector.find('path').attrib[ns + 'pathData'])
        legacy = ET.parse(self.res / 'mipmap-anydpi/product_launcher.xml')
        self.assertTrue(legacy.findall('group/path'))
        install(self.root)
        self.assertEqual(files, {f: f.read_bytes() for f in self.res.rglob('*.xml')})
        self.assertEqual(self.manifest.read_bytes(), expected)

    def test_keep_custom_art(self):
        for app in [
            b'<application android:icon="@drawable/custom"/>',
            b'<application android:icon="@drawable/custom">'
            b'<activity android:name=".Other" android:icon="@mipmap/ic_launcher"/></application>',
            b'<!-- android:icon="@mipmap/ic_launcher" --><application/>',
            b'<!-- android:icon="@mipmap/ic_launcher" -->'
            b'<application android:icon = "@mipmap/ic_launcher"/>',
        ]:
            with self.subTest(app=app):
                original = manifest(app)
                self.manifest.write_bytes(original)
                with self.assertRaises(ValueError):
                    install(self.root)
                self.assertFalse(self.res.exists())
                self.assertEqual(self.manifest.read_bytes(), original)

    def test_existing_color_is_preserved_without_a_duplicate_name(self):
        existing = self.res / 'values/colors.xml'
        existing.parent.mkdir(parents=True)
        original = b'<resources><color name="product_background">#EE1122</color></resources>'
        existing.write_bytes(original)
        install(self.root)
        self.assertEqual(existing.read_bytes(), original)
        self.assertEqual([existing], list(existing.parent.glob('*.xml')))

    def test_keep_existing_unmanaged_file(self):
        path = self.res / 'mipmap-anydpi-v26/product_launcher.xml'
        path.parent.mkdir(parents=True)
        path.write_bytes(b'local')
        with self.assertRaises(ValueError):
            install(self.root)
        self.assertEqual(path.read_bytes(), b'local')
        self.assertIn(b'ic_launcher', self.manifest.read_bytes())
        self.assertEqual([path], list(self.res.rglob('*.xml')))
