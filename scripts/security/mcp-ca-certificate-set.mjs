// Pure local certificate comparison. It never rewrites CA files or opens sockets.
import { createHash, X509Certificate } from 'node:crypto';

const MAX_CA_BYTES = 262144;
const MAX_CERTIFICATES = 32;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const refused = () => { throw Error('MCP_CA_CERTIFICATE_SET_REFUSED'); };

function certificateSet(value) {
  if (!(typeof value === 'string' || value instanceof Uint8Array)) refused();
  const bytes = typeof value === 'string' ? Buffer.from(value, 'utf8') : Buffer.from(value);
  if (bytes.length === 0 || bytes.length > MAX_CA_BYTES) refused();
  let pem;
  try { pem = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { refused(); }
  if (pem.startsWith('\uFEFF')) pem = pem.slice(1);
  const pattern = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;
  const blocks = [...pem.matchAll(pattern)];
  if (blocks.length === 0 || blocks.length > MAX_CERTIFICATES
      || pem.replace(pattern, '').replace(/[ \t\r\n]/g, '') !== '') refused();
  const hashes = [];
  for (const block of blocks) {
    const body = block[1].replace(/[ \t\r\n]/g, '');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body) || !body) refused();
    const der = Buffer.from(body, 'base64');
    if (der.toString('base64') !== body) refused();
    let cert;
    try { cert = new X509Certificate(der); } catch { refused(); }
    if (!cert.raw.equals(der)) refused();
    const fingerprint = sha256(der);
    if (hashes.includes(fingerprint)) refused();
    hashes.push(fingerprint);
  }
  return { hashes: hashes.sort(), fileSha256: sha256(bytes) };
}

export function compareCaCertificateSets(actual, approved) {
  const current = certificateSet(actual);
  const expected = certificateSet(approved);
  return {
    derSetEqual: current.hashes.length === expected.hashes.length
      && current.hashes.every((value, index) => value === expected.hashes[index]),
    certificateCount: current.hashes.length,
    approvedCertificateCount: expected.hashes.length,
    actualFileSha256: current.fileSha256,
    approvedFileSha256: expected.fileSha256,
  };
}
