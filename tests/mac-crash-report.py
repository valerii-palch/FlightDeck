"""Print only FlightDesk crash stacks from the ephemeral macOS CI runner."""
import json
from pathlib import Path

folder = Path.home() / 'Library/Logs/DiagnosticReports'
reports = sorted(folder.glob('FlightDesk*.ips'), key=lambda p: p.stat().st_mtime)[-3:]
if not reports:
    print('No FlightDesk crash report available')
for path in reports:
    try:
        text = path.read_text()
        decoder = json.JSONDecoder()
        report, end = decoder.raw_decode(text)
        if text[end:].strip():
            report, _ = decoder.raw_decode(text[end:].lstrip())
        print('CRASH:', path.name, report.get('exception'), report.get('termination'))
        images = report.get('usedImages', [])
        threads = report.get('threads', [])
        index = report.get('faultingThread', 0)
        if 0 <= index < len(threads):
            for frame in threads[index].get('frames', [])[:32]:
                image_index = frame.get('imageIndex', -1)
                name = images[image_index].get('name') if 0 <= image_index < len(images) else '?'
                print('FRAME:', name, frame.get('symbol', '?'), frame.get('imageOffset'))
    except (OSError, ValueError, TypeError) as error:
        print('Could not read crash report:', path.name, error)
