import concurrent.futures
import hashlib
import json
import os
import pathlib
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

CHUNK_SIZE = 1024 * 1024
PYTHON_INSTALLER_URL = 'https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe'
# messageSignature.messageDigest from the publisher's matching .exe.sigstore bundle.
PYTHON_INSTALLER_SHA256 = '5ee42c4eee1e6b4464bb23722f90b45303f79442df63083f05322f1785f5fdde'


def file_hash(file, kind='sha256'):
    digest = hashlib.new(kind)
    with file.open('rb') as source:
        while chunk := source.read(CHUNK_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def fetch(url, dest, checksum, kind='sha256'):
    if dest.exists() and file_hash(dest, kind) == checksum:
        return dest
    staged = None
    try:
        with urllib.request.urlopen(url, timeout=90) as response, tempfile.NamedTemporaryFile(
            dir=dest.parent, prefix=dest.name + '.', suffix='.part', delete=False
        ) as out:
            staged = pathlib.Path(out.name)
            digest = hashlib.new(kind)
            while chunk := response.read(CHUNK_SIZE):
                out.write(chunk)
                digest.update(chunk)
        if digest.hexdigest() != checksum:
            raise RuntimeError('Published checksum did not match: ' + dest.name)
        staged.replace(dest)
        return dest
    finally:
        if staged is not None:
            staged.unlink(missing_ok=True)


def main():
    root = pathlib.Path(os.environ['LOCALAPPDATA']) / 'TurboSaveBuildTools'
    root.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen('https://dl.google.com/android/repository/repository2-3.xml', timeout=60) as response:
        repo = ET.fromstring(response.read())
    packages = []
    for pkg in repo.findall('.//{*}remotePackage'):
        if not pkg.attrib.get('path', '').startswith('cmdline-tools;'):
            continue
        if pkg.find('{*}obsolete') is not None:
            continue
        rev = pkg.find('{*}revision')
        version = tuple(int(rev.findtext('{*}' + key, '0')) for key in ['major', 'minor', 'micro'])
        for archive in pkg.findall('.//{*}archive'):
            if archive.findtext('{*}host-os') != 'windows':
                continue
            complete = archive.find('{*}complete')
            ch = complete.find('{*}checksum')
            packages.append((version, complete.findtext('{*}url'), ch.text.strip(), ch.attrib.get('type', 'sha1')))
    version, url, digest, kind = max(packages)
    if not url.startswith('https://'):
        url = 'https://dl.google.com/android/repository/' + url
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        android = pool.submit(fetch, url, root / 'android-commandline-tools.zip', digest, kind)
        python = pool.submit(fetch, PYTHON_INSTALLER_URL, root / 'python-3.11.9-amd64.exe', PYTHON_INSTALLER_SHA256)
        android_path = android.result()
        python_path = python.result()
    sdk = root / 'android-sdk'
    target = sdk / 'cmdline-tools' / 'latest'
    if not (target / 'bin' / 'sdkmanager.bat').exists():
        with zipfile.ZipFile(android_path) as archive:
            for item in archive.infolist():
                if item.is_dir():
                    continue
                name = pathlib.PurePosixPath(item.filename)
                if name.parts[0] != 'cmdline-tools' or '..' in name.parts:
                    raise RuntimeError('Unexpected SDK archive entry')
                dest = target.joinpath(*name.parts[1:])
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(archive.read(item))
    (root / 'downloads.json').write_text(json.dumps({
        'sdkVersion': version,
        'sdkArchive': url,
        'sdkPublishedChecksum': digest,
        'sdkChecksumType': kind,
        'pythonInstallerSHA256': PYTHON_INSTALLER_SHA256,
    }, indent=2))
    print(json.dumps({'sdk': str(sdk), 'sdkVersion': version, 'pythonInstaller': str(python_path)}))


if __name__ == '__main__':
    main()
