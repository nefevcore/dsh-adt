import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { AdtClient, AdtError } from '../lib/index.js';

/**
 * Client transport-level regressions (request() lifecycle): the caller's
 * AbortSignal is a long-lived DSH session signal — one request must not
 * leave listeners (or their closures) behind on it. Plus credential-safety
 * and SQL-interpolation regressions from the audit (M1/M3/M7).
 */

const destination = {
  name: 'test',
  url: 'https://sap.example.com:44300/',
  client: '110',
  language: 'EN',
  auth: { type: 'basic' as const, username: 'ABAP04', password: 'pw' },
  strictSSL: true,
};

const abortError = (): Error => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });

/**
 * fetch stand-in that behaves like undici for our purposes: rejects on an
 * (already-)aborted init signal and resolves successfully after a short
 * in-flight window otherwise.
 */
function signalAwareFetch(): typeof fetch {
  return ((_url: string | URL, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      signal?.addEventListener('abort', () => reject(abortError()), { once: true });
      setTimeout(() => {
        if (signal?.aborted) reject(abortError());
        else resolve(new Response('<ok/>', { status: 200, headers: { 'content-type': 'application/xml' } }));
      }, 5);
    })) as unknown as typeof fetch;
}

test('request(): caller-signal abort listeners do not accumulate on the success path (H3)', async () => {
  const client = new AdtClient(destination, signalAwareFetch());
  const controller = new AbortController();
  const signal = controller.signal;
  const abortListeners = (): number => getEventListeners(signal, 'abort').length;

  const before = abortListeners();
  // Well past Node's ~10-listener AbortSignal leak warning threshold: every
  // request must clean up after itself once the fetch settles.
  for (let i = 0; i < 25; i++) {
    const res = await client.request({ path: '/sap/bc/adt/foo', signal });
    assert.equal(res.status, 200);
  }
  assert.equal(abortListeners(), before, 'abort listeners leaked onto the caller signal');
});

test('request(): caller signal still aborts an in-flight request', async () => {
  const client = new AdtClient(destination, signalAwareFetch());
  const controller = new AbortController();
  const pending = client.request({ path: '/sap/bc/adt/foo', signal: controller.signal });
  controller.abort(new Error('session cancelled'));
  await assert.rejects(pending, /aborted/);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0, 'listener fired once and was removed');
});

test('request(): a pre-aborted signal rejects without registering any listener', async () => {
  const client = new AdtClient(destination, signalAwareFetch());
  const controller = new AbortController();
  controller.abort(new Error('already gone'));
  await assert.rejects(
    () => client.request({ path: '/sap/bc/adt/foo', signal: controller.signal }),
    (error: unknown) => {
      assert.match((error as Error).message, /aborted|fetch failed/i);
      return true;
    },
  );
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});

/** fetch stand-in that records every URL it serves and answers via handler. */
function recordingFetch(handler: (url: string) => Response): { fetch: typeof fetch; urls: string[] } {
  const urls: string[] = [];
  const fn = async (_url: string | URL): Promise<Response> => {
    const url = String(_url);
    urls.push(url);
    return handler(url);
  };
  return { fetch: fn as unknown as typeof fetch, urls };
}

const xml = (body: string, type = 'application/xml') =>
  new Response(body, { status: 200, headers: { 'content-type': type } });

test('request(): absolute URLs must be same-origin — credentials never leave the destination host (M1)', async () => {
  const { fetch, urls } = recordingFetch(() => xml('<ok/>'));
  const client = new AdtClient(destination, fetch);

  // Same-origin absolute URLs pass through untouched.
  const res = await client.request({ path: 'https://sap.example.com:44300/sap/bc/adt/foo' });
  assert.equal(res.status, 200);
  assert.equal(urls.at(-1), 'https://sap.example.com:44300/sap/bc/adt/foo');

  // Cross-origin URLs are rejected BEFORE any fetch — no Authorization
  // header, no session cookie, no request at all.
  await assert.rejects(
    () => client.request({ path: 'https://evil.example.com/exfil?user=ABAP04' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError);
      assert.match(error.message, /refusing to send credentials to https:\/\/evil\.example\.com/);
      return true;
    },
  );
  // A different port on the same host is a different origin too.
  await assert.rejects(() => client.request({ path: 'https://sap.example.com:44301/sap/bc/adt/foo' }), /refusing/);
  // Nothing but the same-origin call ever hit the wire.
  assert.equal(urls.filter((u) => !u.startsWith('https://sap.example.com:44300/')).length, 0);
});

test('dataPreview: the SQL fallback refuses entity names with non-DDIC characters (M3)', async () => {
  const { fetch } = recordingFetch(() => new Response('no such service', { status: 404 }));
  const client = new AdtClient(destination, fetch);

  await assert.rejects(
    () => client.dataPreview('t001; DROP TABLE', 'ddic'),
    (error: unknown) => {
      assert.ok(error instanceof AdtError);
      assert.match(error.message, /refusing to build a SQL fallback/);
      return true;
    },
  );
  await assert.rejects(() => client.dataPreview("t001' OR '1'='1", 'ddic'), /refusing to build a SQL fallback/);
  // A plain DDIC name does not trip the guard (it proceeds to the SQL route;
  // this stub 404s everything, so the expected error is the route failure).
  await assert.rejects(() => client.dataPreview('T001', 'ddic'), (error: unknown) => {
    assert.ok(error instanceof AdtError);
    assert.doesNotMatch(error.message, /refusing to build a SQL fallback/);
    return true;
  });
});

test('runSqlQuery: self-closing <data/> empty cells keep their row position (wire truth from IMPC D01)', async () => {
  // Verbatim wire shape captured from an on-prem 7.5x backend (ZFIT_MONI_01):
  // empty cells serialize as <dataPreview:data/> and MUST parse as '' in
  // place — the old paired-tag regex skipped them and shifted every later
  // value of the column up (rows silently misaligned vs the GUI preview).
  const wire = `<?xml version="1.0" encoding="utf-8"?>
<dataPreview:tableData xmlns:dataPreview="http://www.sap.com/adt/dataPreview">
<dataPreview:totalRows>0</dataPreview:totalRows>
<dataPreview:columns><dataPreview:metadata dataPreview:name="ZID" dataPreview:type="C"/><dataPreview:dataSet>
<dataPreview:data>CONFIG</dataPreview:data><dataPreview:data>S06_01</dataPreview:data>
</dataPreview:dataSet></dataPreview:columns>
<dataPreview:columns><dataPreview:metadata dataPreview:name="ZTEXT" dataPreview:type="C"/><dataPreview:dataSet>
<dataPreview:data>通用配置信息</dataPreview:data><dataPreview:data/><dataPreview:data>今日支付金额/笔数</dataPreview:data>
</dataPreview:dataSet></dataPreview:columns>
</dataPreview:tableData>`;
  const { fetch } = recordingFetch(() => xml(wire));
  const client = new AdtClient(destination, fetch);

  const result = await client.runSqlQuery('SELECT ZID, ZTEXT FROM ZFIT_MONI_01');
  // Row count follows the longest column (ZTEXT: 3 cells).
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0]?.ZTEXT, '通用配置信息');
  // The self-closing cell stays an in-place empty string…
  assert.equal(result.rows[1]?.ZTEXT, '');
  // …and does NOT swallow the next value (今日支付金额/笔数 lands on row 3,
  // not shifted onto S06_01's row).
  assert.equal(result.rows[1]?.ZID, 'S06_01');
  assert.equal(result.rows[2]?.ZTEXT, '今日支付金额/笔数');
  assert.equal(result.rows[2]?.ZID, null); // ZID column ran out of cells
});

test('createObject: surfaces the CORRNR reported in the create response (M7)', async () => {
  // The POST flows through the CSRF probe first — serve a token there.
  const { fetch } = recordingFetch((url) => {
    if (url.includes('/core/discovery')) {
      return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    }
    return xml(
      `<adtcore:objectReference xmlns:adtcore="http://www.sap.com/adt/core" ` +
        `adtcore:uri="/sap/bc/adt/oo/classes/zcl_auto" adtcore:type="CLAS/OC" adtcore:name="ZCL_AUTO" ` +
        `adtcore:packageName="ZPACK_DEMO" adtcore:corrNr="D01K961234"/>`,
    );
  });
  const client = new AdtClient(destination, fetch);
  const result = await client.createObject({
    destination: 'test',
    type: 'CLAS/OC',
    name: 'ZCL_AUTO',
    description: 'x',
    packageName: 'ZPACK_DEMO',
  });
  assert.equal(result.success, true);
  assert.equal(result.transport, 'D01K961234');

  // Element spelling is recognized too; an explicit transport wins over it.
  const { fetch: fetch2 } = recordingFetch((url) => {
    if (url.includes('/core/discovery')) {
      return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    }
    return xml('<obj:created><transportNumber>S4HK900001</transportNumber></obj:created>');
  });
  const client2 = new AdtClient(destination, fetch2);
  const explicit = await client2.createObject({
    destination: 'test',
    type: 'CLAS/OC',
    name: 'ZCL_AUTO',
    description: 'x',
    packageName: 'ZPACK_DEMO',
    transport: 'S4HK900009',
  });
  assert.equal(explicit.transport, 'S4HK900009');
});

test('createObject: behaviorDefinition emits behaviorPool category + rootEntityRef (F10)', async () => {
  const bodies: string[] = [];
  const headers: Array<Record<string, string>> = [];
  const fetchFn = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const u = String(url);
    if (u.includes('/core/discovery')) return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    if (init?.body) bodies.push(String(init.body));
    headers.push((init?.headers ?? {}) as Record<string, string>);
    return xml(
      '<adtcore:objectReference xmlns:adtcore="http://www.sap.com/adt/core" ' +
        'adtcore:uri="/sap/bc/adt/oo/classes/zcl_f10_bp" adtcore:type="CLAS/OC" adtcore:name="ZCL_F10_BP" ' +
        'adtcore:packageName="$TMP"/>',
    );
  };
  const client = new AdtClient(destination, fetchFn as unknown as typeof fetch);
  const result = await client.createObject({
    destination: 'test',
    type: 'CLAS/OC',
    name: 'ZCL_F10_BP',
    description: 'behavior pool',
    packageName: '$TMP',
    behaviorDefinition: 'Z162969_DEMO1',
  });
  assert.equal(result.success, true);
  const body = bodies.find((b) => b.includes('abapClass')) ?? '';
  assert.match(body, /class:category="behaviorPool"/);
  assert.match(
    body,
    /<class:rootEntityRef adtcore:name="Z162969_DEMO1" adtcore:type="BDEF\/BDO" adtcore:uri="\/sap\/bc\/adt\/bo\/behaviordefinitions\/z162969_demo1"\/>/,
  );
  assert.match(body, /<adtcore:packageRef adtcore:name="\$TMP"\/>/);
  // F10 evidence: the behaviorPool create must be STATELESS (a stateful
  // create leaves the fresh pool class unreadable on kic).
  assert.equal(headers.find((h) => h['Content-Type'] === 'application/vnd.sap.adt.oo.classes.v4+xml')?.['x-sap-adt-sessiontype'], undefined);

  // Without behaviorDefinition the class root keeps no behaviorPool category
  // (and keeps the verified stateful create chain).
  bodies.length = 0;
  headers.length = 0;
  const toggled = await client.createObject({
    destination: 'test',
    type: 'CLAS/OC',
    name: 'ZCL_PLAIN',
    description: 'plain class',
    packageName: '$TMP',
  });
  assert.equal(toggled.success, true);
  const plainBody = bodies.find((b) => b.includes('abapClass')) ?? '';
  assert.ok(!plainBody.includes('behaviorPool'));
  assert.ok(!plainBody.includes('rootEntityRef'));
  assert.equal(headers.find((h) => h['Content-Type'] === 'application/vnd.sap.adt.oo.classes.v4+xml')?.['x-sap-adt-sessiontype'], 'stateful');
});

test('request(): the timeout window covers the response BODY, not only the headers (M8)', async () => {
  // Headers arrive instantly; the body never settles. It must reject once
  // the (short) timeout elapses — not hang on undici's 300 s bodyTimeout.
  const hangingBodyFetch = (async (_url: string | URL, init?: RequestInit) => {
    const signal = init?.signal;
    const text = new Promise<string>((_resolve, reject) => {
      const onAbort = () => reject(abortError());
      if (signal?.aborted) reject(abortError());
      else signal?.addEventListener('abort', onAbort, { once: true });
    });
    return {
      status: 200,
      ok: true,
      headers: new Headers({ 'content-type': 'application/xml' }),
      text: () => text,
    } as unknown as Response;
  }) as unknown as typeof fetch;
  const client = new AdtClient(destination, hangingBodyFetch);
  await assert.rejects(
    () => client.request({ path: '/sap/bc/adt/foo', timeoutMs: 40 }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.match((error as Error).message, /timed out after 40 ms/);
      assert.match((error as Error).message, /response body/);
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Rejected-logon breaker (three 401s in a row stop the destination)
// ---------------------------------------------------------------------------

/** Fetch stand-in: every call (the CSRF probe included) answers `status()`. */
function answering(status: () => number): { fetch: typeof fetch; calls: () => number } {
  let calls = 0;
  const fn = (async () => {
    calls += 1;
    return new Response('', { status: status() });
  }) as unknown as typeof fetch;
  return { fetch: fn, calls: () => calls };
}

test('request(): three rejected logons in a row block the destination — the next request is not sent', async () => {
  const { fetch, calls } = answering(() => 401);
  const client = new AdtClient(destination, fetch);
  for (let attempt = 1; attempt < 3; attempt++) {
    await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /HTTP 401/);
  }
  // The third rejection is the one that trips the breaker — its error says so.
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /logon rejected 3 times in a row/);
  assert.equal(calls(), 3);
  await assert.rejects(
    () => client.request({ path: '/sap/bc/adt/foo' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.match(error.message, /logon was rejected 3 times in a row — request NOT sent/);
      return true;
    },
  );
  assert.equal(calls(), 3, 'the blocked request never reached the transport');
});

test('request(): a destination that sends no credentials is never blocked (no account to lock)', async () => {
  const { fetch, calls } = answering(() => 401);
  const client = new AdtClient({ ...destination, auth: { type: 'none' } }, fetch);
  for (let attempt = 0; attempt < 5; attempt++) {
    await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /HTTP 401/);
  }
  assert.equal(calls(), 5, 'every request was sent');
});

test('request(): an expired session on a write is a recovered 401, not a rejected logon', async () => {
  let rejectLogons = true;
  let writes = 0;
  const fetch = (async (url: string | URL) => {
    if (rejectLogons) return new Response('', { status: 401 });
    if (String(url).includes('/discovery')) {
      return new Response('<?xml version="1.0"?><app:service/>', {
        status: 200,
        headers: { 'x-csrf-token': 'TESTTOKEN' },
      });
    }
    writes += 1;
    return writes === 1 ? new Response('', { status: 401 }) : new Response('<ok/>', { status: 200 });
  }) as unknown as typeof fetch;
  const client = new AdtClient(destination, fetch);
  // Two rejections: one more in a row would trip the breaker.
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /HTTP 401/);
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /HTTP 401/);
  rejectLogons = false;
  // The write loses its stateful session once, is replayed on a fresh one and succeeds.
  const res = await client.request({ method: 'PUT', path: '/sap/bc/adt/foo', body: 'x' });
  assert.equal(res.status, 200);
  assert.equal(writes, 2, 'one 401, one replay');
  rejectLogons = true;
  // The authenticated answer reset the count: this is a FIRST rejection again, not the third.
  await assert.rejects(
    () => client.request({ path: '/sap/bc/adt/foo' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError, `expected AdtError, got ${error}`);
      assert.match(error.message, /HTTP 401/);
      assert.doesNotMatch(error.message, /3 times in a row/);
      return true;
    },
  );
});

test('ping(): the deliberate probe re-arms a blocked destination and costs exactly one logon attempt', async () => {
  let reject = true;
  let calls = 0;
  const fetch = (async () => {
    calls += 1;
    return new Response('<?xml version="1.0"?><app:service/>', { status: reject ? 401 : 200 });
  }) as unknown as typeof fetch;
  const client = new AdtClient(destination, fetch);
  for (let attempt = 0; attempt < 3; attempt++) {
    await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /HTTP 401/);
  }
  await assert.rejects(() => client.request({ path: '/sap/bc/adt/foo' }), /request NOT sent/);
  assert.equal(calls, 3);
  // The credential is fixed: one ping lifts the block…
  reject = false;
  const status = await client.ping();
  assert.equal(status.ok, true);
  assert.equal(calls, 4, 'the ping was the only request sent');
  // …and ordinary calls flow again.
  assert.equal((await client.request({ path: '/sap/bc/adt/foo' })).status, 200);
  assert.equal(calls, 5);
});

test('patchStructureXml: property/label keys are matched literally, never as patterns (M4)', async () => {
  const { patchStructureXml } = await import('../lib/structure.js');
  const dtel = `<?xml version="1.0"?><dtel:dataElement xmlns:dtel="http://www.sap.com/adt/dtel" dtel:description="d">
  <dtel:shortText>keep me</dtel:shortText>
</dtel:dataElement>`;

  // Pre-fix, `sho.rtText` acted as a REGEX (`.` matches any char) and
  // silently patched the WRONG element (shortText) — the exact audit
  // scenario. Now the key is literal: it matches nothing.
  const dotted = patchStructureXml(dtel, 'DTEL', { properties: { 'sho.rtText': 'HACKED' } });
  assert.match(dotted, /<dtel:shortText>keep me<\/dtel:shortText>/, 'existing element untouched');

  // Pre-fix, an unbalanced `(` threw a SyntaxError from RegExp construction.
  const paren = patchStructureXml(dtel, 'DTEL', { properties: { 'sho(rtText': 'X' } });
  assert.match(paren, /<dtel:shortText>keep me<\/dtel:shortText>/, 'no throw, no mispatch');

  // Sanity: the legitimate key still patches — with a SINGLE colon (the
  // prefix group already carries its colon; appending another produced
  // <doma::length>, silently corrupting the XML sent to the backend —
  // adjacent bug found and fixed with audit M4).
  const legit = patchStructureXml(dtel, 'DTEL', { properties: { shortText: 'new text' } });
  assert.match(legit, /<dtel:shortText>new text<\/dtel:shortText>/);
  assert.doesNotMatch(legit, /::/);

  // Label types get the same treatment (they were XML-escaped, not
  // regex-escaped, before entering the RegExp source).
  const labeled = `<?xml version="1.0"?><dtel:dataElement xmlns:dtel="http://www.sap.com/adt/dtel">
  <dtel:labels><dtel:label type="shortText">short</dtel:label></dtel:labels>
</dtel:dataElement>`;
  const dottedLabel = patchStructureXml(labeled, 'DTEL', { labels: { 'sho.rtText': 'INJECTED' } });
  assert.match(dottedLabel, /<dtel:label type="shortText">short<\/dtel:label>/, 'existing label untouched');
  const okLabel = patchStructureXml(labeled, 'DTEL', { labels: { shortText: 'replaced' } });
  assert.match(okLabel, /<dtel:label type="shortText">replaced<\/dtel:label>/);
  assert.doesNotMatch(okLabel, /::/);
});

test('P3: MSAG patches never leave stale deletedmessages blocks behind', async () => {
  const { patchStructureXml, parseStructure } = await import('../lib/structure.js');
  const seed = `<?xml version="1.0"?><mc:messageClass xmlns:mc="http://www.sap.com/adt/MessageClass" adtcore:description="d" xmlns:adtcore="http://www.sap.com/adt/core">
  <mc:messages mc:msgno="001" mc:msgtext="one"/>
  <mc:messages mc:msgno="002" mc:msgtext="two"/>
</mc:messageClass>`;
  // Round 1: drop 002 → a deletedmessages block for 002 appears.
  const round1 = patchStructureXml(seed, 'MSAG', { messages: [{ number: '001', text: 'one' }] });
  assert.match(round1, /mc:deletedmessages mc:msgno="002"/);
  // Round 2 (on the ROUND-1 XML, like the backend echo): keep 001+002 —
  // the stale 002-deletion must be gone (previously it survived and
  // contradicted the kept block; audit P3).
  const round2 = patchStructureXml(round1, 'MSAG', {
    messages: [
      { number: '001', text: 'one' },
      { number: '002', text: 'two again' },
    ],
  });
  assert.doesNotMatch(round2, /mc:deletedmessages mc:msgno="002"/, 'stale deletion removed');
  const parsed = parseStructure(round2, 'MSAG') as { messages: Array<{ number: string }> };
  assert.deepEqual(parsed.messages.map((m) => m.number), ['001', '002']);
});

test('P3: constructor rejects non-http(s) destination URLs up front', () => {
  assert.throws(
    () => new AdtClient({ name: 'bad', url: 'ftp://sap.example.com' } as never),
    (error: unknown) => {
      assert.ok(error instanceof AdtError);
      assert.match(error.message, /not a valid http\(s\) URL/);
      return true;
    },
  );
  assert.throws(() => new AdtClient({ name: 'bad', url: 'gibberish' } as never), /not a valid http\(s\) URL/);
});

test('P3: writeSource merges an existing query instead of producing "?…?…"', async () => {
  const { fetch, urls } = recordingFetch((url) => {
    if (url.includes('/core/discovery')) {
      return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    }
    return xml('<ok/>');
  });
  const client = new AdtClient(destination, fetch);
  await client.writeSource('/sap/bc/adt/oo/classes/zcl_x?foo=1', 'src', { lockHandle: 'h1' });
  const target = urls.find((u) => u.includes('/source/main'));
  assert.ok(target, `no source/main URL in ${urls.join(', ')}`);
  assert.equal(target.split('?').length, 2, 'exactly one "?" in the request URL');
  assert.match(target, /foo=1/);
  assert.match(target, /lockHandle=h1/);
});

test('P3: readSource no longer turns a 404 into empty-source success via the bare-URI fallback', async () => {
  // /source/main answers 404; the bare object URI answers 200 with object
  // METADATA (XML without a code node) — that must fail, not "succeed" empty.
  const { fetch } = recordingFetch((url) => {
    if (url.includes('/source/main')) return new Response('not found', { status: 404 });
    return xml('<adtcore:objectReference xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="X"/>');
  });
  const client = new AdtClient(destination, fetch);
  await assert.rejects(() => client.readSource('/sap/bc/adt/oo/classes/zcl_ghost'), (error: unknown) => {
    assert.ok(error instanceof AdtError);
    assert.match(error.message, /not a source representation|HTTP 404/);
    return true;
  });
});

test('P3: $batch accepts a quoted multipart boundary', async () => {
  const { fetch } = recordingFetch((url) => {
    if (url.includes('/core/discovery')) {
      return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    }
    const body =
      '--batch_xyz\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\n' +
      'HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\n\r\nhello\r\n--batch_xyz--\r\n';
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'multipart/mixed; boundary="batch_xyz"' },
    });
  });
  const client = new AdtClient(destination, fetch);
  const parts = await client.batch([{ method: 'GET', path: '/sap/bc/adt/foo' }]);
  assert.equal(parts.length, 1);
  assert.equal(parts[0]!.status, 200);
  assert.equal(parts[0]!.body, 'hello');
});

test('P3: session cookies honor Max-Age instead of replaying expired ones', async () => {
  const seen: Array<Record<string, string> | undefined> = [];
  let call = 0;
  const fetchStub = (async (_url: string | URL, init?: RequestInit) => {
    seen.push(init?.headers as Record<string, string> | undefined);
    call++;
    if (call === 1) {
      return new Response('<ok/>', {
        status: 200,
        headers: { 'content-type': 'application/xml', 'set-cookie': 'sap-session=abc; Max-Age=0; Path=/' },
      });
    }
    return xml('<ok/>');
  }) as unknown as typeof fetch;
  const client = new AdtClient(destination, fetchStub);
  await client.request({ path: '/sap/bc/adt/one' });
  await client.request({ path: '/sap/bc/adt/two' });
  assert.equal(seen[1]?.Cookie, undefined, 'expired cookie must not be replayed');
});

test('P3: listDumps user filter is whitelisted — predicate metacharacters cannot enter the $query', async () => {
  const client = new AdtClient(destination, recordingFetch(() => xml('<feed/>')).fetch);
  await assert.rejects(
    () => client.listDumps({ user: 'X) or equals( user, Y' }),
    (error: unknown) => {
      assert.ok(error instanceof AdtError);
      assert.match(error.message, /refusing to build a dumps \$query filter/);
      return true;
    },
  );
  await assert.rejects(() => client.listDumps({ user: 'A,B' }), /refusing to build a dumps \$query filter/);
  await assert.rejects(() => client.listDumps({ user: "'DEMO'" }), /refusing to build a dumps \$query filter/);
  // A plain SAP username still builds the field-verified unquoted filter.
  const { fetch, urls } = recordingFetch(() => xml('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>'));
  const c2 = new AdtClient(destination, fetch);
  await c2.listDumps({ user: 'DEMO' });
  assert.match(
    decodeURIComponent(urls.at(-1) ?? ''),
    /\$query=and\( equals\( user, DEMO \) \)/,
  );
});

test('P3: a global activation error no longer marks healthy objects ERROR', async () => {
  // One object failed (own E message, no status); the other activated fine
  // (explicit ACTIVATED status) while a GLOBAL E message is also present —
  // the healthy object must stay ACTIVATED/severity S (audit P3).
  const { fetch } = recordingFetch((url) => {
    if (url.includes('/core/discovery')) {
      return new Response('', { status: 200, headers: { 'x-csrf-token': 'tok' } });
    }
    return xml(`<?xml version="1.0"?>
<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core" xmlns:chkl="http://www.sap.com/adt/checkresult">
  <adtcore:objectReference adtcore:uri="/bad" adtcore:name="Z_BAD">
    <chkl:messages><chkl:msg type="E"><chkl:shortText><chkl:txt>Syntax error</chkl:txt></chkl:shortText></chkl:msg></chkl:messages>
  </adtcore:objectReference>
  <adtcore:objectReference adtcore:uri="/good" adtcore:name="Z_GOOD" adtcore:status="ACTIVATED"/>
</adtcore:objectReferences>
<chkl:messages><chkl:msg type="E"><chkl:shortText><chkl:txt>Activation failed for one or more objects</chkl:txt></chkl:shortText></chkl:msg></chkl:messages>`);
  });
  const client = new AdtClient(destination, fetch);
  const result = await client.activate([
    { uri: '/bad', type: 'PROG/P', name: 'Z_BAD' },
    { uri: '/good', type: 'PROG/P', name: 'Z_GOOD' },
  ]);
  assert.equal(result.success, false);
  const bad = result.items.find((i) => i.name === 'Z_BAD')!;
  const good = result.items.find((i) => i.name === 'Z_GOOD')!;
  assert.equal(bad.status, 'ERROR');
  assert.equal(good.status, 'ACTIVATED', 'explicit per-object status is authoritative');
  assert.equal(good.severity, 'S', 'a global E message must not taint healthy objects');
});
