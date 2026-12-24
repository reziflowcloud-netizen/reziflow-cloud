import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rootCertificates } from 'node:tls';
import test from 'node:test';
import { compareCaCertificateSets } from '../scripts/security/mcp-ca-certificate-set.mjs';

const approved = readFileSync(new URL('../certs/supabase-prod-ca-2021.pem', import.meta.url));
const lf = approved.toString('utf8').replace(/\r\n/g, '\n').trim() + '\n';
const unrelated = rootCertificates.find(pem => !compareCaCertificateSets(pem, approved).derSetEqual);
assert.ok(unrelated, 'A bundled public root certificate is required for the unrelated-root negative');

test('LF and CRLF CA files preserve the exact DER trust set while retaining their actual byte pins', () => {
  const crlf = lf.replace(/\n/g, '\r\n');
  const result = compareCaCertificateSets(crlf, lf);
  assert.equal(result.derSetEqual, true);
  assert.equal(result.certificateCount, 1);
  assert.equal(result.approvedCertificateCount, 1);
  assert.notEqual(result.actualFileSha256, result.approvedFileSha256);
  assert.equal(compareCaCertificateSets(approved, approved).actualFileSha256,
    compareCaCertificateSets(approved, approved).approvedFileSha256);
});

test('UTF8 BOM and safe PEM rewrapping leave the approved DER unchanged', () => {
  const body = lf.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g, '');
  const wrapped = '\uFEFF-----BEGIN CERTIFICATE-----\r\n' + body.match(/.{1,48}/g).join('\r\n') + '\r\n-----END CERTIFICATE-----\r\n';
  const result = compareCaCertificateSets(wrapped, approved);
  assert.equal(result.derSetEqual, true);
  assert.notEqual(result.actualFileSha256, result.approvedFileSha256);
});

test('an unrelated root or an extra trust anchor fails exact-set equality', () => {
  assert.equal(compareCaCertificateSets(unrelated, approved).derSetEqual, false);
  const result = compareCaCertificateSets(lf + '\n' + unrelated, approved);
  assert.equal(result.derSetEqual, false);
  assert.equal(result.certificateCount, 2);
  assert.equal(result.approvedCertificateCount, 1);
});

test('certificate ordering does not alter an explicitly approved multi-certificate set', () => {
  assert.equal(compareCaCertificateSets(lf + '\n' + unrelated, unrelated + '\n' + lf).derSetEqual, true);
});

test('duplicate certificates, non-certificate content and malformed encodings are refused', () => {
  const invalid = [
    '', lf + lf, lf + '\nnot a certificate\n',
    '-----BEGIN PRIVATE KEY-----\nAA==\n-----END PRIVATE KEY-----\n' + lf,
    lf.replace('MIID', '!!!!'),
    '-----BEGIN CERTIFICATE-----\nAA==\n-----END CERTIFICATE-----\n',
    Buffer.from([0xff, 0xfe, 0x00]),
  ];
  for (const value of invalid) {
    assert.throws(() => compareCaCertificateSets(value, approved), { message: 'MCP_CA_CERTIFICATE_SET_REFUSED' });
  }
});
