import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AdtRegistry } from '../lib/registry.js';
import { LockLedger } from '../lib/locks.js';
import { DebuggerManager } from '../lib/debugger.js';
import { builtinDefaults } from '../lib/config.js';
import { assembleAdtTools } from '../lib/index.js';
import { boStructureOf, parseCuaTables, parseCdsDependencies } from '../lib/tools/read.js';
import { dynproFieldLines } from '../lib/tools/fsops.js';
import { ALLOWED_RFC_FUNCTIONS } from '../lib/bridge.js';
import { fsCell } from '../lib/fsmatrix.js';

const exec = { signal: undefined } as never;
const fakeCtx = { get: () => undefined } as never;

let registry: AdtRegistry;
let by: Map<string, { execute: (args: Record<string, unknown>, exec: unknown) => Promise<Record<string, unknown>> }>;

before(async () => {
  registry = await AdtRegistry.create({ ...builtinDefaults(), demo: true, demoPort: 0 });
  const all = assembleAdtTools(
    { registry, ledger: new LockLedger(), debugger: new DebuggerManager(registry) },
    fakeCtx,
  );
  by = new Map(all.map((t) => [t.name, t as never]));
});

after(async () => {
  await registry.dispose();
});

test('boStructureOf parses entities, alias and standard operations', () => {
  const bo = boStructureOf(`managed;
define behavior for ZROOT alias Root
{
  create;
  update;
  delete;
  read;
  lock master;
  authorization master ( instance );
}
define behavior for ZCHILD
{
  read;
}`);
  assert.equal(bo.length, 2);
  assert.equal(bo[0]!.entity, 'ZROOT');
  assert.equal(bo[0]!.alias, 'Root');
  assert.deepEqual(bo[0]!.operations, ['create', 'update', 'delete', 'read', 'lock', 'authorization']);
  assert.deepEqual(bo[1]!.operations, ['read']);
});

test('F12: adt_object_types bindingTypes lists service binding types', async () => {
  const res = await by.get('adt_object_types')!.execute({ bindingTypes: true }, exec);
  assert.equal(res.bindingTypeCount, 3);
  const rows = res.bindingTypes as Array<{ name: string; description?: string; data?: string }>;
  assert.deepEqual(rows.map((r) => r.data), ['INA', 'ODATA V2', 'ODATA V4']);
  assert.equal(rows[1]!.name, 'ODATA');
  assert.equal(rows[1]!.description, '0');
});

test('RAP generators: adt_object_types lists generators and reads content/schema/uiconfig', async () => {
  const list = await by.get('adt_object_types')!.execute({ generators: true }, exec);
  assert.equal(list.generatorCount, 3);
  const gens = list.generators as Array<{ id: string; title?: string; summary?: string; links: Array<{ rel: string; href: string; type?: string }> }>;
  assert.deepEqual(gens.map((g) => g.id).sort(), ['smbc', 'uiservice', 'webapiservice']);
  const ui = gens.find((g) => g.id === 'uiservice')!;
  assert.ok(ui.links.some((l) => l.rel.endsWith('/generator/content') && l.href === '/sap/bc/adt/businessservices/generators/uiservice/content'));

  const read = await by.get('adt_object_types')!.execute(
    { generator: 'uiservice', referencedObject: '/sap/bc/adt/bo/behaviordefinitions/zbdef_demo' },
    exec,
  );
  const g = read.generator as {
    id: string;
    part: string;
    referencedObject?: string;
    contentType: string;
    data: { general: { referenceObjectName: string }; businessService: { serviceBinding: { bindingType: string } } };
  };
  assert.equal(g.id, 'uiservice');
  assert.equal(g.part, 'content');
  assert.equal(g.referencedObject, '/sap/bc/adt/bo/behaviordefinitions/zbdef_demo');
  assert.equal(g.data.general.referenceObjectName, 'ZBDEF_DEMO');
  assert.equal(g.data.businessService.serviceBinding.bindingType, 'OData V4 - UI');

  const schema = await by.get('adt_object_types')!.execute({ generator: 'webapiservice', generatorPart: 'schema' }, exec);
  assert.match((schema.generator as { contentType: string }).contentType, /generator\.schema\.v1\+json/);
  assert.equal((schema.generator as { data: { title: string } }).data.title, 'RAP Layers');

  const ui2 = await by.get('adt_object_types')!.execute(
    { generator: 'smbc', generatorPart: 'uiconfig', referencedObject: '/sap/bc/adt/ddic/tables/srvb_head' },
    exec,
  );
  assert.equal((ui2.generator as { id: string }).id, 'smbc');

  await assert.rejects(
    () => by.get('adt_object_types')!.execute({ generator: 'uiservice' }, exec),
    /needs `referencedObject`/,
  );
  await assert.rejects(
    () => by.get('adt_object_types')!.execute({ generator: 'nope' }, exec),
    /unknown generator 'nope'/,
  );
  await assert.rejects(
    () => by.get('adt_object_types')!.execute({ generator: 'uiservice', generatorPart: 'bogus' }, exec),
    /generatorPart/,
  );
});

test('BDEF implementation types: adt_object_types lists global values and per-entity values', async () => {
  const global = await by.get('adt_object_types')!.execute({ bdefImplementationTypes: true }, exec);
  const g = global.bdefImplementationTypes as { entityName?: string; count: number; items: Array<{ name: string; data?: string }> };
  assert.equal(g.entityName, undefined);
  assert.equal(g.count, 0);
  assert.deepEqual(g.items, []);

  const one = await by.get('adt_object_types')!.execute({ bdefImplementationTypes: true, entityName: 'I_SALESORDERITEM' }, exec);
  const b = one.bdefImplementationTypes as { entityName?: string; count: number; items: Array<{ name: string; data?: string }> };
  assert.equal(b.entityName, 'I_SALESORDERITEM');
  assert.equal(b.count, 1);
  assert.equal(b.items[0]!.name, 'I_SALESORDERITEM');
  assert.equal(b.items[0]!.data, 'Managed;Unmanaged');

  await assert.rejects(
    () => by.get('adt_object_types')!.execute({ bdefImplementationTypes: true, entityName: 'ZATC_FINDINGS' }, exec),
    /HTTP 422.*not a suitable entity/,
  );
});

test('adt_system_info compatibility graph reports nodes/namespaces/edges', async () => {
  const res = await by.get('adt_system_info')!.execute({ compatibility: true }, exec);
  const c = res.compatibility as {
    nodeCount: number;
    edgeCount: number;
    namespaceCount: number;
    namespaces: string[];
    nodes: Array<{ namespace: string; name: string }>;
    edges: Array<{ from: string; to: string; obligatory?: boolean }>;
  };
  assert.equal(c.nodeCount, 3);
  assert.equal(c.edgeCount, 2);
  assert.equal(c.namespaceCount, 2);
  assert.deepEqual(c.namespaces, ['COM.SAP.ADT.CORE', 'COM.SAP.ADT.COVERAGE']);
  assert.equal(c.nodes.find((n) => n.name === 'coverage')?.namespace, 'COM.SAP.ADT.COVERAGE');
  assert.deepEqual(c.edges[0], {
    from: 'COM.SAP.ADT.COVERAGE:coverage',
    to: 'COM.SAP.ADT.CORE:checkruns',
    obligatory: true,
  });
  assert.equal(c.edges[1]!.obligatory, undefined);

  const plain = await by.get('adt_system_info')!.execute({}, exec);
  assert.equal(plain.compatibility, undefined);
});

test('classification supported types: adt_object_types lists the backend classification type names', async () => {
  const res = await by.get('adt_object_types')!.execute({ classificationTypes: true }, exec);
  const c = res.classificationTypes as { count: number; items: Array<{ name: string }> };
  assert.equal(c.count, 3);
  assert.deepEqual(c.items.map((i) => i.name), ['CLAS', 'TABL', 'DTEL']);
});

test('B1: adt_object_types validation forwards behaviorDefinition/superClass/template', async () => {
  const bdef = await by.get('adt_object_types')!.execute(
    { name: 'ZADT_VALIDATE_CLS', type: 'CLAS', behaviorDefinition: 'ZBDEF_DEMO' },
    exec,
  );
  const v1 = bdef.validation as { ok: boolean; severity?: string; shortText?: string };
  assert.equal(v1.ok, false);
  assert.equal(v1.severity, 'ERROR');
  assert.match(String(v1.shortText), /Behavior Definition ZBDEF_DEMO contains errors/);

  const sup = await by.get('adt_object_types')!.execute(
    { name: 'ZADT_VALIDATE_CLS', type: 'CLAS', superClass: 'CL_MISSING' },
    exec,
  );
  const v2 = sup.validation as { ok: boolean; shortText?: string };
  assert.equal(v2.ok, false);
  assert.match(String(v2.shortText), /Class CL_MISSING does not exist/);

  const tpl = await by.get('adt_object_types')!.execute(
    { name: 'ZADT_VALIDATE_CLS', type: 'CLAS', template: 'BAD_TEMPLATE' },
    exec,
  );
  const v3 = tpl.validation as { ok: boolean; shortText?: string };
  assert.equal(v3.ok, false);
  assert.match(String(v3.shortText), /BAD_TEMPLATE is not a valid creation template/);

  const ok = await by.get('adt_object_types')!.execute(
    { name: 'ZADT_VALIDATE_CLS', type: 'CLAS', template: 'IF_BEHAVIOR_CLASS_GENERATION' },
    exec,
  );
  assert.equal((ok.validation as { ok: boolean }).ok, true);
});

test('F11: adt_object_read DDLA reads annotation definition source', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'DDLA', name: 'ABAPCATALOG' }, exec);
  assert.match(String(res.source), /annotation AbapCatalog/);
});

test('F11: DDLA write is refused as read-only', async () => {
  await assert.rejects(
    () => by.get('adt_object_write')!.execute({ type: 'DDLA', name: 'ZTEST_DDLA', description: 'x', packageName: '$TMP' }, exec),
    /read-only/i,
  );
});

test('F9: BDEF boStructure face returns entities and operations', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'BDEF', name: 'ZBDEF_DEMO', part: 'boStructure' }, exec);
  const bo = res.boStructure as Array<{ entity: string; alias?: string; operations: string[] }>;
  assert.equal(bo[0]!.entity, 'ZBDEF_DEMO');
  assert.equal(bo[0]!.alias, 'Demo');
  assert.deepEqual(bo[0]!.operations, ['create', 'update', 'delete', 'read']);
});

test('F9: BDEF validation face posts saved source and reports status', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'BDEF', name: 'ZBDEF_DEMO', part: 'validation' }, exec);
  const v = res.validation as { severity?: string; ok?: boolean };
  assert.equal(v.ok, true);
  assert.equal(v.severity, 'OK');
});

test('dynpro part requires a bridge destination', async () => {
  await assert.rejects(
    () => by.get('adt_object_read')!.execute({ type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', screen: '0100' }, exec),
    /not a bridge destination/,
  );
});

test('F13: SRVB read returns service binding document attributes', async () => {
  const res = await by.get('adt_object_read')!.execute({ type: 'SRVB', name: 'ZSRVB_DEMO' }, exec);
  assert.match(String(res.source), /serviceBinding/);
  assert.equal(res.published, 'false');
  assert.equal(res.allowedAction, 'PUBLISH');
});

test('RFC whitelist: dynpro/CUA wrappers allowed, Z_ADT_ABAP_RUN never', () => {
  for (const fm of ['Z_ADT_DYNPRO_READ', 'Z_ADT_DYNPRO_WRITE', 'Z_ADT_DYNPRO_DELETE', 'Z_ADT_CUA_READ']) {
    assert.equal(ALLOWED_RFC_FUNCTIONS.has(fm), true, fm);
  }
  assert.equal(ALLOWED_RFC_FUNCTIONS.has('Z_ADT_ABAP_RUN'), false);
  assert.equal(ALLOWED_RFC_FUNCTIONS.has('Z_ADT_OBJECT_DELETE'), false);
});

test('dynproFieldLines accepts pipe strings and field objects', () => {
  assert.deepEqual(
    dynproFieldLines(['003|006|TXT_TITLE|TEXT|20|Hello label:', { line: 5, column: 6, name: 'GV_NAME', type: 'TEMPLATE', length: 20 }]),
    ['003|006|TXT_TITLE|TEXT|20|Hello label:', '5|6|GV_NAME|TEMPLATE|20||'],
  );
  assert.deepEqual(dynproFieldLines(undefined), []);
});

test('parseCuaTables parses status/title/function/menu rows', () => {
  const cua = parseCuaTables({
    ET_STATUS: ['STATUS_0100|D|0001|000001|000001|'],
    ET_TITLES: ['TITLE_0100|Orders'],
    ET_FUNCTIONS: ['GO||001||Run||'],
    ET_MENUS: ['000001|List|S'],
    ET_MESSAGES: [{ MESSAGE: 'note' }],
  });
  assert.deepEqual(cua.statuses, [{ code: 'STATUS_0100', modal: 'D', buttonCode: '0001', actCode: '000001', pfkCode: '000001', ctxCode: '' }]);
  assert.deepEqual(cua.titles, [{ code: 'TITLE_0100', text: 'Orders' }]);
  assert.deepEqual(cua.functions, [{ code: 'GO', type: '', textNo: '001', iconId: '', funText: 'Run', infoText: '', iconText: '' }]);
  assert.deepEqual(cua.menus, [{ code: '000001', text: 'List', textType: 'S' }]);
  assert.deepEqual(cua.messages, ['note']);
});

test('cua part requires a bridge destination', async () => {
  await assert.rejects(
    () => by.get('adt_object_read')!.execute({ type: 'PROG', name: 'ZPROG_DEMO', part: 'cua' }, exec),
    /not a bridge destination/,
  );
});

test('dynpro write/delete require a bridge destination (never plain ADT)', async () => {
  await assert.rejects(
    () =>
      by.get('adt_object_write')!.execute(
        { type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', screen: '0100', dynpro: { fields: ['003|006|TXT|TEXT|10|Hi'] } },
        exec,
      ),
    /not a bridge destination/,
  );
  await assert.rejects(
    () => by.get('adt_object_delete')!.execute({ type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', screen: '0100' }, exec),
    /not a bridge destination/,
  );
});

test("dynpro write requires a numeric screen; edit part:'dynpro' points at write+override", async () => {
  await assert.rejects(
    () => by.get('adt_object_write')!.execute({ type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', screen: 'xy' }, exec),
    /screen must be a 1-4 digit/,
  );
  await assert.rejects(
    () =>
      by.get('adt_object_edit')!.execute(
        { type: 'PROG', name: 'ZPROG_DEMO', part: 'dynpro', description: 'x' },
        exec,
      ),
    /part 'dynpro' is not an edit face/,
  );
});

test('parseCdsDependencies parses the nested elementInfo tree with depth', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?><abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/ddl/sources/i_salesorderitem" adtcore:type="DDLS/DF" adtcore:name="I_SALESORDERITEM" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:adtcore="http://www.sap.com/adt/core"><abapsource:properties><abapsource:entry abapsource:key="TYPE">CDS_VIEW</abapsource:entry><abapsource:entry abapsource:key="RELATION"/><abapsource:entry abapsource:key="ENTITY_NAME">I_SalesOrderItem</abapsource:entry><abapsource:entry abapsource:key="DB_EXISTS">X</abapsource:entry><abapsource:entry abapsource:key="AC_STATE">DEFINED</abapsource:entry></abapsource:properties><abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/ddl/sources/i_salesdocumentitem" adtcore:type="DDLS/DF" adtcore:name="I_SALESDOCUMENTITEM"><abapsource:properties><abapsource:entry abapsource:key="TYPE">CDS_VIEW</abapsource:entry><abapsource:entry abapsource:key="RELATION">FROM</abapsource:entry></abapsource:properties><abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/tables/vbap" adtcore:type="TABL/DT" adtcore:name="VBAP"><abapsource:properties><abapsource:entry abapsource:key="TYPE">TABLE</abapsource:entry><abapsource:entry abapsource:key="RELATION">LEFT_OUTER_JOIN</abapsource:entry></abapsource:properties></abapsource:elementInfo></abapsource:elementInfo></abapsource:elementInfo>`;
  const g = parseCdsDependencies(xml);
  assert.equal(g.root, 'I_SALESORDERITEM');
  assert.equal(g.nodes.length, 3);
  assert.equal(g.directCount, 1);
  assert.deepEqual(g.nodes.map((n) => `${n.depth}:${n.name}:${n.relation}`), [
    '0:I_SALESORDERITEM:',
    '1:I_SALESDOCUMENTITEM:FROM',
    '2:VBAP:LEFT_OUTER_JOIN',
  ]);
  assert.equal(g.nodes[0]!.acState, 'DEFINED');
  assert.equal(g.nodes[0]!.dbExists, 'X');
  assert.equal(g.nodes[2]!.type, 'TABL/DT');
});

test('SRVB matrix: write and delete are yes cells (F13), read stays yes', () => {
  assert.equal(fsCell('write', 'SRVB')!.status, 'yes');
  assert.equal(fsCell('write', 'SRVB')!.via, 'binding');
  assert.equal(fsCell('delete', 'SRVB')!.status, 'yes');
  assert.equal(fsCell('read', 'SRVB')!.status, 'yes');
});

test('SRVB write requires serviceDefinition and bindingType ODATA V2/V4', async () => {
  await assert.rejects(
    () => by.get('adt_object_write')!.execute({ type: 'SRVB', name: 'ZSRVB_NEW', description: 'x', packageName: '$TMP' }, exec),
    /needs `serviceDefinition`/,
  );
  await assert.rejects(
    () =>
      by.get('adt_object_write')!.execute(
        { type: 'SRVB', name: 'ZSRVB_NEW', description: 'x', packageName: '$TMP', serviceDefinition: 'ZSRVD', bindingType: 'INA' },
        exec,
      ),
    /must be ODATA V2 or ODATA V4/,
  );
});

test('adt_activate rejects unknown action before touching the backend', async () => {
  await assert.rejects(
    () => by.get('adt_activate')!.execute({ objects: [{ type: 'PROG', name: 'ZPROG_DEMO' }], action: 'bogus' }, exec),
    /unknown action/,
  );
});

test('adt_object_types packageValueHelp rejects unknown kinds (A28)', async () => {
  await assert.rejects(
    () => by.get('adt_object_types')!.execute({ packageValueHelp: 'nope' }, exec),
    /unknown packageValueHelp/,
  );
});

test('F10: adt_object_write CLAS behaviorDefinition creates a behavior-pool class', async () => {
  const created = await by.get('adt_object_write')!.execute(
    {
      type: 'CLAS',
      name: 'ZCL_F10_BP',
      description: 'RAP behavior pool (F10)',
      packageName: '$TMP',
      behaviorDefinition: 'Z162969_DEMO1',
    },
    exec,
  );
  assert.equal(created.success, true);
  assert.equal(created.type, 'CLAS');

  const read = await by.get('adt_object_read')!.execute({ type: 'CLAS', name: 'ZCL_F10_BP' }, exec);
  assert.match(String(read.source), /FOR BEHAVIOR OF z162969_demo1/i);

  // behaviorDefinition is CLAS-only and must be a BDEF name.
  await assert.rejects(
    () =>
      by.get('adt_object_write')!.execute(
        { type: 'PROG', name: 'ZPROG_F10', description: 'x', packageName: '$TMP', behaviorDefinition: 'Z162969_DEMO1' },
        exec,
      ),
    /supported for type CLAS only/,
  );
  await assert.rejects(
    () =>
      by.get('adt_object_write')!.execute(
        { type: 'CLAS', name: 'ZCL_F10_BAD', description: 'x', packageName: '$TMP', behaviorDefinition: 'bad name!' },
        exec,
      ),
    /must be a BDEF name/,
  );
});

test('F3: adt_object_read part elementInfo ddlPath returns CDS field element info', async () => {
  const res = await by.get('adt_object_read')!.execute(
    { part: 'elementInfo', ddlPath: 'I_SALESORDERITEM.SalesOrder' },
    exec,
  );
  assert.equal(res.mode, 'ddlPath');
  assert.equal(res.path, 'I_SALESORDERITEM.SalesOrder');
  assert.equal(res.name, 'SalesOrder');
  assert.equal(res.elementType, 'STOB/DOF');
  assert.equal(res.empty, false);
  assert.equal(res.documentation, 'Sales Order');
  assert.match(String(res.elementUri), /i_salesorderitem\/source\/main#/);
  const props = res.properties as Record<string, string>;
  assert.equal(props.ddicIsKey, 'true');
  assert.equal(props.ddicDataElement, 'vdm_sales_order');
  assert.equal(props.ddicDataType, 'char');

  // getFullTypeFieldInformation adds ddicBaseTable / ddicBaseTableField (and false flags are not sent)
  const withFlag = await by.get('adt_object_read')!.execute(
    { part: 'elementInfo', ddlPath: 'ZADT_LHC_ROOT.Id', ddlFlags: { getFullTypeFieldInformation: true, getTargetForAssociation: false } },
    exec,
  );
  const p2 = withFlag.properties as Record<string, string>;
  assert.equal(p2.ddicBaseTable, 'zadt_lhc_root');
  assert.equal(p2.ddicBaseTableField, 'id');
  assert.equal(p2.ddicIsKey, 'true');

  // a DDIC table field resolves to TABL/DTF
  const tab = await by.get('adt_object_read')!.execute(
    { part: 'elementInfo', ddlPath: 'zadt_lhc_tab.id' },
    exec,
  );
  assert.equal(tab.elementType, 'TABL/DTF');
  assert.equal(tab.name, 'id');

  // $node.<field> is rewritten to the DDDDL_HIERARCHY pseudo entity (GET mode)
  const node = await by.get('adt_object_read')!.execute(
    { part: 'elementInfo', ddlPath: '$node.node_id' },
    exec,
  );
  assert.equal(node.name, 'node_id');
  assert.equal((node.properties as Record<string, string>).parentName, 'ddddl_hierarchy');

  // unknown field answers an empty element info (a verdict, not a failure)
  const miss = await by.get('adt_object_read')!.execute(
    { part: 'elementInfo', ddlPath: 'ZADT_LHC_ROOT.NoSuchField' },
    exec,
  );
  assert.equal(miss.empty, true);
});
