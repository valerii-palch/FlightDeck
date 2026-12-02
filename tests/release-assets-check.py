"""Verify downloaded public assets, signed macOS metadata and Windows update checksum."""
import base64
import hashlib
import json
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile

assets = Path(sys.argv[1])
release = json.loads(Path(sys.argv[2]).read_text())
root = Path(__file__).resolve().parent.parent
settings = plistlib.loads((root / 'FlightDesk/Info.plist').read_bytes())
version = settings['CFBundleShortVersionString']
build = int(settings['CFBundleVersion'])
assert json.loads((root / 'FlightDeck-Windows/package.json').read_text())['version'] == version
expected = {f'FlightDeck-{version}-Windows-Setup.exe', f'FlightDeck-{version}-Windows-Setup.exe.blockmap',
            f'FlightDeck-macOS-{version}.pkg', 'latest.yml', 'macos-update.json'}
assert release['tag_name'] == 'v' + version and not release['draft'] and not release['prerelease']
assert {entry['name'] for entry in release['assets']} == expected, 'Incomplete public asset set'
assert {p.name for p in assets.iterdir() if p.is_file()} == expected, 'Incomplete download'
for entry in release['assets']:
    file = assets / entry['name']
    assert file.stat().st_size == entry['size'] and entry['size'] > 0, entry['name']
    if entry.get('digest'):
        assert entry['digest'] == 'sha256:' + hashlib.sha256(file.read_bytes()).hexdigest(), entry['name']
envelope = json.loads((assets / 'macos-update.json').read_text())
payload_bytes = base64.b64decode(envelope['payload'], validate=True)
payload = json.loads(payload_bytes)
assert payload['version'] == version and payload['build'] == build
assert payload['url'] == f'https://github.com/valerii-palch/FlightDeck/releases/download/v{version}/FlightDeck-macOS-{version}.pkg'
assert payload['sha256'] == hashlib.sha256((assets / f'FlightDeck-macOS-{version}.pkg').read_bytes()).hexdigest()
public = (root / 'tools/update-public-key.txt').read_text().strip()
assert public == settings['FlightDeckUpdatePublicKey']
with tempfile.TemporaryDirectory(prefix='flightdeck-signature-') as name:
    folder = Path(name)
    (folder / 'public.der').write_bytes(bytes.fromhex('302a300506032b6570032100') + base64.b64decode(public, validate=True))
    (folder / 'payload').write_bytes(payload_bytes)
    (folder / 'signature').write_bytes(base64.b64decode(envelope['signature'], validate=True))
    subprocess.run(['openssl', 'pkeyutl', '-verify', '-pubin', '-keyform', 'DER', '-inkey', str(folder / 'public.der'),
                    '-rawin', '-in', str(folder / 'payload'), '-sigfile', str(folder / 'signature')], check=True, capture_output=True)
yml = (assets / 'latest.yml').read_text()
assert re.search(r'^version: ' + re.escape(version) + r'\s*$', yml, re.M)
checksum = re.search(r'^sha512: (\S+)\s*$', yml, re.M)
assert checksum and checksum[1] == base64.b64encode(hashlib.sha512((assets / f'FlightDeck-{version}-Windows-Setup.exe').read_bytes()).digest()).decode()
print(f'PASS: public v{version}, macOS build {build}, five downloaded assets, sizes/SHA-256, Ed25519 signature, Windows SHA-512')
