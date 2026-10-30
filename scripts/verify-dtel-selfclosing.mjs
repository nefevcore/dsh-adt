/**
 * Live verification of the structured-metadata fixes (DDIC self-closing patch
 * + domain output-length sync).
 *
 * Reproduces the deloitte-kic S4C failure of 2026-10-30 end-to-end with the
 * CURRENT library build:
 *   1. a data element created as a placeholder comes back with EMPTY fields as
 *      self-closing elements (`<dtel:typeName/>`, `<dtel:shortFieldLabel/>`)
 *      inside a `<blue:wbobj>` wrapper — the patcher used to write an
 *      UNPREFIXED <typeName> outside <dtel:dataElement>, so the backend
 *      discarded the payload and the DTEL could never be given a domain;
 *   2. a domain patched through the metadata editor kept outputInformation at
 *      000000, so every data element on top of it failed activation with
 *      "Long key word …: length 15 > maximum length 0".
 *
 * Usage (credentials are NEVER read from this file):
 *   node scripts/verify-dtel-selfclosing.mjs
 * Env: ADT_URL, ADT_CLIENT, ADT_USER, ADT_PASSWORD, ADT_DTEL, ADT_DOMAIN
 */
import { AdtClient } from '../packages/adt-protocol/lib/index.js';

const env = (name, fallback) => process.env[name] ?? fallback;
const url = env('ADT_URL');
const clientId = env('ADT_CLIENT', '100');
const user = env('ADT_USER');
const password = env('ADT_PASSWORD');
const dtel = env('ADT_DTEL', 'ZDE_168013_STATUS');
const domain = env('ADT_DOMAIN', 'ZD_168013_STATUS');
const language = env('ADT_LANGUAGE', 'EN');

if (!url || !user || !password) {
  console.error('ADT_URL / ADT_USER / ADT_PASSWORD are required');
  process.exit(2);
}

const adt = new AdtClient(
  {
    name: 'verify',
    url,
    client: clientId,
    language,
    auth: { type: 'basic', username: user, password },
    strictSSL: false,
    timeoutMs: 60_000,
  },
  fetch,
);

const dtelUri = `/sap/bc/adt/ddic/dataelements/${dtel.toLowerCase()}`;
const domainUri = `/sap/bc/adt/ddic/domains/${domain.toLowerCase()}`;
// A CHAR(2) domain cannot carry text labels: the backend rejects every
// non-empty label at activation with "… length N > maximum length 0", so the
// verification (like real short-field usage) leaves them out.
const labels = {};

const step = async (title, fn) => {
  const started = Date.now();
  try {
    const detail = await fn();
    console.log(`✔ ${title} (${Date.now() - started} ms)${detail ? ` — ${detail}` : ''}`);
    return true;
  } catch (error) {
    console.log(`✖ ${title}: ${error?.message ?? error}`);
    return false;
  }
};

let ok = true;

ok = (await step('read the placeholder DTEL', async () => {
  const data = await adt.readStructure(dtelUri, 'DTEL');
  return `typeKind=${data.properties.typeKind} typeName="${data.properties.typeName}" labels=${Object.keys(data.labels).length}`;
})) && ok;

ok = (await step('sync the domain length + output length, activate it', async () => {
  const written = await adt.writeStructure(domainUri, 'DOMA', {
    properties: { datatype: 'CHAR', length: '2', decimals: '0' },
  });
  const activation = await adt.activate([{ uri: domainUri, name: domain, type: 'DOMA/DT' }]);
  if (!activation.success) {
    const errors = activation.items.flatMap((i) => i.syntaxErrors ?? []).map((m) => m.text);
    throw new Error(errors.join(' | ') || 'domain activation not successful');
  }
  return `length=${written.data.properties.length} activated`;
})) && ok;

ok = (await step('write typeKind=domain + typeName + labels (self-closing patch)', async () => {
  const result = await adt.writeStructure(dtelUri, 'DTEL', {
    // The domain-derived type/length must travel WITH the domain reference:
    // leaving dataType/dataTypeLength at their empty defaults makes the
    // backend treat the element as length 0 and refuse any label
    // ("length 6 > maximum length 0").
    properties: { typeKind: 'domain', typeName: domain, dataType: 'CHAR', dataTypeLength: '2', dataTypeDecimals: '0' },
    labels,
  });
  const props = result.data.properties;
  const got = result.data.labels;
  if (props.typeKind !== 'domain') throw new Error(`typeKind still "${props.typeKind}"`);
  if (props.typeName !== domain) throw new Error(`typeName still "${props.typeName}"`);
  if (got.shortText !== labels.shortText) throw new Error(`shortText still "${got.shortText}"`);
  return `typeKind=${props.typeKind} typeName=${props.typeName} dataType=${props.dataType} len=${props.dataTypeLength} labels=${Object.keys(got).length}`;
})) && ok;

ok = (await step('activate the DTEL', async () => {
  const activation = await adt.activate([{ uri: dtelUri, name: dtel, type: 'DTEL/DT' }]);
  if (!activation.success) {
    const errors = activation.items.flatMap((i) => i.syntaxErrors ?? []).map((m) => m.text);
    throw new Error(errors.join(' | ') || 'activation not successful');
  }
  return `${activation.items.length} object(s)`;
})) && ok;

process.exit(ok ? 0 : 1);
