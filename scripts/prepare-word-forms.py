"""Prepare local-only CRM templates from the five reviewed Word originals.

The digest pins the coordinate map. Never put source or output DOCX files in Git.
Uses Python's standard library only. Unchanged layout parts are copied verbatim.
"""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from unicodedata import normalize
import re
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape, unescape
import zipfile


ORIGINALS = {
    'upoważnienie pobyt stały.docx': ('poa_permanent', '90b881225bc19db6f0d0a37e9292b18ec3cab228e5aefdadb6f3f9fd7192d740'),
    'upoważnienie pobyt czasowy.docx': ('poa_temporary', '0d6e0f63c916c080620c47c6ebf88a2b30d2b8b6e8695398c1a8b25308b3979a'),
    'upoważnienie pobyt rezydenta.docx': ('poa_eu_resident', 'f5be95b2d067a2431e1e12c54633b24225b4b6c9716e95c05e7c397b80ecdafb'),
    'oświadczenia o rodzinie.docx': ('family_declaration', '439ea541cf1f38c025dc77a4a4e88914878c9e958fa4c0fbc0c0c2fc20e74125'),
    'oswiadczenie_praca_tabelka.docx': ('work_declaration', 'cd88b06f75eba1961195f830d858105e42cb960983bc097cadf383dfd6e99636'),
}
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
PARAGRAPH = re.compile(r'<w:p(?=[\s>/])(?:[^>]*?/>|[^>]*>.*?</w:p>)', re.DOTALL)
TEXT = re.compile(r'(<w:t(?=[\s>])[^>]*>)(.*?)(</w:t>)', re.DOTALL)


def tag(name):
    return '{{form.' + name + '}}'


def replace_spans(paragraph, edits):
    nodes = list(TEXT.finditer(paragraph))
    values = [unescape(node[2]) for node in nodes]
    original = ''.join(values)
    if not edits:
        return paragraph
    for (a, b, _), (c, _, _) in zip(sorted(edits), sorted(edits)[1:]):
        if a >= b or b > c:
            raise ValueError('Overlapping fields')
    offset = 0
    updated = []
    for value in values:
        end = offset + len(value)
        for start, stop, replacement in sorted(edits, reverse=True):
            if not 0 <= start < stop <= len(original):
                raise ValueError('Invalid field coordinate')
            if start < end and stop > offset:
                left = max(start - offset, 0)
                right = min(stop, end) - offset
                value = value[:left] + (replacement if start >= offset else '') + value[right:]
        updated.append(value)
        offset = end
    for node, value in reversed(list(zip(nodes, updated))):
        prefix = node[1]
        if value and (value[0].isspace() or value[-1].isspace()) and 'xml:space=' not in prefix:
            prefix = prefix[:-1] + ' xml:space="preserve">'
        paragraph = paragraph[:node.start()] + prefix + escape(value) + node[3] + paragraph[node.end():]
    return paragraph


def map_fields(kind, index, line):
    whole = lambda key: [(0, len(line.rstrip()), tag(key))]
    at = lambda start, end, key: (start, end, tag(key))
    if kind.startswith('poa_'):
        full = {3: 'birthDate', 5: 'street', 6: 'postalCity', 21: 'repContactName',
                22: 'repPostalCity', 23: 'repStreet', 25: 'repEmail'}
        if index == 2:
            return [(0, len(line.rstrip()), tag('firstName') + ' ' + tag('lastName'))]
        if index in full:
            return whole(full[index])
        if index == 1:
            return [at(0, 8, 'city'), at(10, 20, 'date')]
        if index == 4:
            return [at(14, 21, 'citizenship')]
        if index == 12:
            return [at(35, 39, 'repTitlePl'), at(40, 63, 'repNamePl'), at(64, 78, 'repHolderPl'),
                    at(111, 120, 'repDocument'), at(160, 171, 'voivodePl')]
        if index == 15:
            return [at(24, 28, 'repTitleUk'), at(29, 50, 'repNameUk'), at(52, 60, 'repHolderUk'),
                    at(90, 99, 'repDocument'), at(133, 144, 'voivodeUk')]
        if index == 24:
            return [at(5, len(line), 'repPhone')]
        if index == 26:
            return [at(20, len(line), 'repDelivery')]
    elif kind == 'family_declaration':
        if index == 1:
            return [at(10, 17, 'lastName'), at(17, 25, 'city'), at(27, 37, 'date')]
        starts = {2: (6, 'firstName'), 3: (14, 'citizenship'), 4: (15, 'passport')}
        if index in starts:
            start, key = starts[index]
            return [at(start, len(line.rstrip()), key)]
        if index == 12:
            pos = line.index('mam/nie mam')
            return [at(pos, pos + len('mam/nie mam'), 'dependents')]
        if 14 <= index <= 18:
            return whole(f'family{index - 13}')
    else:
        starts = {6: (9, 'lastName'), 7: (5, 'firstName'), 11: (13, 'citizenship'), 12: (21, 'passport')}
        if index in starts:
            start, key = starts[index]
            return [at(start, len(line.rstrip()), key)]
        if index == 1:
            return [at(0, 8, 'city'), at(15, 25, 'date')]
        if index in (9, 10):
            return whole('postalCity' if index == 9 else 'street')
        if index in (33, 39):
            pos = line.index('202_')
            return [at(pos, pos + 4, 'workYear' if index == 33 else 'taxYear')]
        boxes = {25: 'shares', 30: 'board', 37: 'worked', 42: 'taxFiled',
                 49: 'taxDebt', 54: 'workStatement', 61: 'startedWork'}
        if index in boxes:
            return [at(0, 1, boxes[index] + 'Yes'), at(1, 2, boxes[index] + 'No')]
    return []


def prepare(source, target, kind):
    with zipfile.ZipFile(BytesIO(source)) as src:
        xml = src.read('word/document.xml').decode('utf-8')
        count = len(ET.fromstring(xml).findall('.//' + W + 'p'))
        if count != len(PARAGRAPH.findall(xml)):
            raise ValueError('Unexpected paragraph structure')
        index = 0

        def patch(match):
            nonlocal index
            index += 1
            paragraph = match[0]
            line = ''.join(unescape(node[2]) for node in TEXT.finditer(paragraph))
            result = replace_spans(paragraph, map_fields(kind, index, line))
            if kind.startswith('poa_') and index == 25:
                # Preserve the run and its style, not the original person's mailto target.
                result, removed = re.subn(r'<w:hyperlink\b[^>]*>(.*?)</w:hyperlink>', r'\1', result, flags=re.DOTALL)
                if removed != 1:
                    raise ValueError('Unexpected correspondence hyperlink')
            return result

        body = PARAGRAPH.sub(patch, xml)
        # A document with the originals' private metadata must never be published.
        # Drop the work form's custom property and its package references.
        with zipfile.ZipFile(target, 'x', compression=zipfile.ZIP_DEFLATED) as dst:
            for name in src.namelist():
                if name == 'docProps/custom.xml':
                    continue
                data = src.read(name)
                if name == 'word/document.xml':
                    data = body.encode()
                elif name in ('docProps/core.xml', 'docProps/app.xml'):
                    root = ET.fromstring(data)
                    for child in list(root):
                        root.remove(child)
                    data = ET.tostring(root, encoding='utf-8', xml_declaration=True)
                elif name in ('[Content_Types].xml', '_rels/.rels') and 'docProps/custom.xml' in src.namelist():
                    patched, removed = re.subn(r'<(?:Override|Relationship)\s+[^>]*"[^"]*(?:docProps/custom\.xml)"[^>]*/>',
                                               '', data.decode('utf-8'))
                    if removed != 1:
                        raise ValueError('Unexpected custom property declarations')
                    data = patched.encode()
                elif name == 'word/_rels/document.xml.rels' and kind.startswith('poa_'):
                    patched, removed = re.subn(r'<Relationship\s+[^>]*"mailto:[^"]*"[^>]*/>', '', data.decode('utf-8'))
                    if removed != 1 or 'TargetMode="External"' in patched:
                        raise ValueError('Unexpected external relationship')
                    data = patched.encode()
                dst.writestr(name, data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source_directory', type=Path)
    parser.add_argument('new_output_directory', type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    output = args.new_output_directory.resolve()
    if output == repo or repo in output.parents or any((p / '.git').exists() for p in (output, *output.parents)):
        parser.error('Output must be outside any Git checkout')
    paths = {normalize('NFC', path.name): path for path in args.source_directory.glob('*.docx')}
    inputs = []
    for name, (kind, digest) in ORIGINALS.items():
        if name not in paths:
            parser.error('Missing input: ' + name)
        source = paths[name].read_bytes()
        if sha256(source).hexdigest() != digest:
            parser.error('Different revision: ' + name)
        inputs.append((kind, source))
    output.mkdir()
    output.chmod(0o700)
    for kind, source in inputs:
        prepare(source, output / (kind + '.docx'), kind)
        print('Prepared ' + kind)


if __name__ == '__main__':
    main()
