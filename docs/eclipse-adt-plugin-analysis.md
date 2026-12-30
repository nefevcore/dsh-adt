# 本机 Eclipse SAP ADT 插件解包分析（F10 / F3 / RAP 线索）— 2026-12-30

> 状态：**分析记录 + F10 创建已落地（2026-12-30 实施）+ 第三轮（2026-12-30）F3 已落地 / LHC 结论已定**：`adt_object_write {type:'CLAS', behaviorDefinition}` 已实现（stateless 创建 + `class:category="behaviorPool"` + `class:rootEntityRef`；kic $TMP 正例已验并清零）；**F3 已实现** `adt_object_read {part:'elementInfo', ddlPath}`（GET `/ddic/ddl/elementinfo`，`<实体>.<字段>` 路径）；**`lhc_*` 结论：kic 服务端不生成（模板只产 146 字符最小骨架），不落实现**。
> 2026-12-30 第二轮（系统化抽取）：扩展到两处插件集全部 `com.sap.adt.*` jar（279 个最新 bundle），抽出端点/查询参数/媒体类型/关系 URI 总表（§8），回填 130 条差距表 57 条证据，并补齐 RAP 生成器 content 正文结构（§8.8）。
> 目的：回应风栗 11:22 的要求——解包本机 Eclipse SAP ADT 插件，为两处「需看 Eclipse 实际请求」的卡点找答案：
> ① F10 RAP 处理器骨架（behaviorPool 创建时 behaviorDefinition 的传递方式、`lhc_*` 生成器端点）；
> ② F3 CDS 字段信息（`POST /sap/bc/adt/ddic/ddl/elementinfo?path=…` 的 path 语法）。
> 另记录顺带找到的 RAP 相关端点线索，供后续 B1 剩余参考。
> 厂商 jar 只在 `%TEMP%` 解包（`%TEMP%\sap-adt-jars\`），**未提交进仓库**；本文件只含笔记、证据摘录与结论。

## 0. 结论速览

| 项 | 结论 | 状态 |
|---|---|---|
| **F10 behaviorDefinition 传递方式** | **已解**：不是查询参数，也不是根属性，而是 class 创建 XML 的子元素 **`<class:rootEntityRef adtcore:name="<BDEF>" adtcore:type="BDEF/BDO" adtcore:uri="/sap/bc/adt/bo/behaviordefinitions/<小写>"/>`**（与根属性 `class:category="behaviorPool"` 同时给）。kic 真机 POST `/sap/bc/adt/oo/classes?package=$TMP` → 200，服务器生成 `CLASS … PUBLIC ABSTRACT FINAL FOR BEHAVIOR OF <bdef> .`。 | ✅ 真机验证（临时类已删） |
| **F10 `lhc_*` 生成** | **结论：kic 服务端不生成；不落实现**（第三轮 2026-12-30）。按 `NewBehaviorClassWizard` 原样（`category=behaviorPool`、`final=true`、`abapsource:template name="IF_BEHAVIOR_CLASS_GENERATION"` + property `Dummy`、`include(testclasses)`、`rootEntityRef`，XSD 序 packageRef→template→include→rootEntityRef）在 kic 对**合法已激活 BDEF**（根视图实体 `ZADT_LHC_V2` + 同名 BDEF `managed implementation in class zbp_zadt_lhc_v2 unique; strict(2)` + entity 级 `implementation in class` / `persistent table` / `lock master` / `authorization master ( instance )` / create·update·delete / mapping）建 $TMP 行为池类：模板**生效**（骨架从 211 字符变为 146 字符 `CLASS … FOR BEHAVIOR OF … .`），但源码**始终无 `CLASS lhc_*`**；BDEF 再激活 + 类激活均成功无报错，仍是 146 字符；`adt_quickfix` 在 `implementation in class` 行无提案；`IF_BEHAVIOR_CLASS_GENERATION` 在 279 bundle 中零字面量（只有 wizard 用常量）；RAP 生成器 `validation/preview` 需 `referencedObject`/`metadata` 请求体（未走生成）。→ 无服务端端点可打，客户端也无 lhc 模板；要 lhc 骨架只能客户端 scaffold（写类本地类型 include）。 | ⛔ 结论已定（不落实现） |
| **F3 elementinfo 请求形态** | **已确认**：`/sap/bc/adt/ddic/ddl/elementinfo`，`path` 参数（可多值）+ 5 个可选布尔（`getFullTypeFieldInformation` / `getLabelTextsOfDataElementForFields` / `getTargetForAssociation` / `getSecondaryObjects` / `getExtensionViews`）；**POST 模式**（带 `text/plain` DDL 源正文）`path` 必须 `$node` 开头（`DDDDL_HIERARCHY…` → 400 `Path does not start with $node`）；只有**无源 GET 模式**客户端才会把 `$node.<rest>` 改写成 `DDDDL_HIERARCHY<rest>`。 | ✅ 结构性确认 |
| **F3 字段 path 的合格写法** | **已解并落地（第三轮）**：`$node.*` 只属于 **POST 带源码**模式（且只对 CDS 层次节点伪实体 DDDDL_HIERARCHY 有效：`$node.node_id`/`$node.hierarchy_rank` 等有属性；`$node.<普通字段>` 200 空）。**普通字段走 GET 无正文模式**：客户端把 DDL 解析器限定后的 `<实体/数据源>.<字段>`（如 `I_SALESORDERITEM.SalesOrder`、`ZADT_LHC_ROOT.Id`、`zadt_lhc_tab.id`）直接 GET `/sap/bc/adt/ddic/ddl/elementinfo?path=…`（`$node.` 改写为 `DDDDL_HIERARCHY.`）；kic 200 返回 STOB/DOF / TABL/DTF elementInfo。已实现 `adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}`。 | ✅ 已落地 |
| **RAP 新线索** | ① **对象生成器** `GET /sap/bc/adt/repository/generators`（Accept `application/atom+xml;type=feed`）kic 200：`smbc`、`uiservice`（RAP UI Service）、`webapiservice`（RAP Web API Service），各带 `/content|/schema|/uiconfig|/validation|/preview`；② **BDEF 关系清单**（`BdefUriDiscovery`）：`bdef/parserinfo|formatter|validation|codecompletion|elementinfo|implementationtypevalues|extensions|interfaces`、`docu/bdef/langu`；③ BDEF 元素信息端点 `/sap/bc/adt/bo/behaviordefinitions/codecompletion/elementinfo`；④ 类名校验接口参数（含 `behaviorDefinition`）。 | 记录备查 |

---

## 1. 方法与位置

- **插件位置（两处，均只读）**：
  - `C:\Users\xiaofeng\.p2\pool\plugins` —— 279 个 `com.sap.adt.*` bundle，版本最高到 **3.58.0**（增量池，含多版本）；
  - `C:\Users\xiaofeng\Documents\Dev\Work\00.项目\00.Deloitte-德勤\02.AmazonQ\plugins` —— 3.40/3.54 版。
  - 其它：`C:\Program Files\SAP` / `(x86)\SAP` 只有 FrontEnd/NWBC（无 ADT 插件）；`~/.eclipse`、`~/.p2` 为普通工作区元数据。
- **解包**：PowerShell `System.IO.Compression.ZipFile.ExtractToDirectory` → `%TEMP%\sap-adt-jars\<bundle>_<ver>\`（脚本 `.research/extract-sap-jars.ps1`）。提取的主要 bundle（3.58.0，除 rapassistant 3.32.1）：
  `com.sap.adt.cds.behaviordefinition`、`com.sap.adt.cds.behaviordefinition.ui`、`com.sap.adt.cds.common`、`com.sap.adt.cds.ddl`、`com.sap.adt.cds.base.ddl`、`com.sap.adt.cds.servicebinding`、`com.sap.adt.cds.srvd`、`com.sap.adt.cds.ddla`、`com.sap.adt.blues.core`、`com.sap.adt.objectgenerator`、`com.sap.adt.oo`、`com.sap.adt.oo.ui`、`com.sap.adt.rapassistant.ui`、`com.sap.adt.mcp.core`、`com.sap.adt.tools.abapsource`、`com.sap.adt.tools.core`、`com.sap.adt.tools.core.base`、`com.sap.adt.communication`。
- **检索**：`.research/scan-jar-strings.mjs`（ascii 串抽取 + 正则过滤）、`.research/usage-count.mjs` 同类思路；反汇编用 JDK17 `C:\Program Files\Java\jdk-17\bin\javap.exe -p -c -constants` / `-v`。
- **真机探测**：`.research/probe-eclipse-leads.mjs` / `leads2` / `leads3` / `leads4`（kic S4C，client 100，user 168013，`https://180.167.68.213:44304`）；临时类用引擎 `adt_object_delete` 清理（`.research/cleanup-f10*.mjs`）。

---

## 2. F10：RAP 行为池（behaviorPool）创建

### 2.1 来自插件的证据

**类模型 schema（`com.sap.adt.oo_3.58.0/model/classes.xsd`，由 `classes.ecore` 生成）**：

```xml
<xsd:element name="abapClass" type="class:AbapClass" />   <!-- namespace http://www.sap.com/adt/oo/classes -->
<xsd:complexType name="AbapClass">                        <!-- extends abapoo:AbapOoObject -->
  <xsd:sequence>
    <xsd:element ... name="include" .../>                 <!-- includes -->
    <xsd:element name="superClassRef" type="adtcore:AdtObjectReference" .../>
    <xsd:element name="messageClassRef" type="adtcore:AdtObjectReference" .../>
    <xsd:element name="rootEntityRef" type="adtcore:AdtObjectReference" .../>   <!-- ← 就是它 -->
  </xsd:sequence>
  <xsd:attribute name="category" type="xsd:string"/>      <!-- attributeFormDefault="qualified" → class:category -->
  ...
</xsd:complexType>
<xsd:simpleType name="AbapClassCategory"> <xsd:enumeration value="behaviorPool" /> ... </xsd:simpleType>
```

- `AbapClassCategory` 枚举值：`behaviorPool`（`AbapClassCategory.BEHAVIOR_POOL`，ecore value=9）、`entityEventHandler`、`testClass`…；
- `adtcore.xsd` 的 `AdtObjectReference` 带 `uri/type/name/packageName/…` 属性（`attributeFormDefault="qualified"` → `adtcore:*`）。

**行为实现类向导（`com.sap.adt.cds.behaviordefinition.ui`）**：
- `com.sap.adt.bdef.ui.internal.wizards.NewBehaviorClassWizard`（extends `AbstractNewClassWizard`，来自 `com.sap.adt.oo.ui`）的字节码：
  - `classData.setCategory(AbapClassCategory.BEHAVIOR_POOL.getName())` → `"behaviorPool"`；
  - `classData.setRootEntityRef(behaviorDefinition)`（`IAdtObjectReference`，向导构造入参）；
  - `fillTemplateForBehaviorGenerating()`：`IAbapSourceTemplate.setName("IF_BEHAVIOR_CLASS_GENERATION")` + 一个 property `key="Dummy"`（value 未设）→ `classData.setTemplate(...)`。
- `CreateBehaviorImplementationHandler` 走同一个向导（`NewBehaviorClassWizard`），并非单独的后端生成器端点；`CreateBehaviorHandler` 负责创建 BDEF 本身（模板机制见 §4.4）。
- `AbapClifCheckService`（`com.sap.adt.oo`）：类名创建校验走 **`/sap/bc/adt/oo/validation/objectname`**，查询参数 `objtype=CLAS/OC`（接口 `INTF/OI`）、可选 **`superClass`**、**`behaviorDefinition`**（取 `IAbapClass.getRootEntityRef().getName()`）、**`template`**（取模板名）。→ 校验接口用 `behaviorDefinition` **查询参数**，但**创建**用的是 XML 里的 `rootEntityRef` 子元素（下表真机验证）。

### 2.2 kic 真机验证（$TMP，临时对象已清）

请求：`POST /sap/bc/adt/oo/classes?package=%24TMP`，`Content-Type: application/vnd.sap.adt.oo.classes.v2+xml`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<class:abapClass xmlns:class="http://www.sap.com/adt/oo/classes" xmlns:adtcore="http://www.sap.com/adt/core"
       adtcore:description="ADT F10 probe class (to delete)" adtcore:language="EN" adtcore:name="ZADT_F10_BP2"
       adtcore:type="CLAS/OC" adtcore:masterLanguage="EN" class:category="behaviorPool">
  <adtcore:packageRef adtcore:name="$TMP"/>
  <class:rootEntityRef adtcore:name="Z162969_DEMO1" adtcore:type="BDEF/BDO"
                        adtcore:uri="/sap/bc/adt/bo/behaviordefinitions/z162969_demo1"/>
</class:abapClass>
```

结果：
- `POST` → **200**（空 body）。
- `GET /oo/classes/zadt_f10_bp2/source/main`（text/plain）→ **200，222 字符**：

```abap
CLASS zadt_f10_bp2 DEFINITION
  PUBLIC
  ABSTRACT
  FINAL
  FOR BEHAVIOR OF z162969_demo1 .

  PUBLIC SECTION.
  PROTECTED SECTION.
  PRIVATE SECTION.
ENDCLASS.

CLASS zadt_f10_bp2 IMPLEMENTATION.
ENDCLASS.
```

- `GET /oo/classes/zadt_f10_bp2`（元数据）→ `class:category="others"`（带 `FOR BEHAVIOR OF` 的池类在元数据里归一为 `others`）、`adtcore:version="inactive"`、`adtcore:type="CLAS/OC"`。
- 裸 `DELETE` → **423** `Resource CLASS … is not locked (invalid lock handle: )` → 用引擎 `adt_object_delete`（lock→delete→unlock 链）→ `deleted:true`，再 GET → 404。**清理确认**。

### 2.3 带 `IF_BEHAVIOR_CLASS_GENERATION` 模板的追加探针

在 body 追加：

```xml
<abapsource:template abapsource:name="IF_BEHAVIOR_CLASS_GENERATION">
  <abapsource:property abapsource:key="Dummy"/>
</abapsource:template>
```
（`xmlns:abapsource="http://www.sap.com/adt/abapsource"`；schema 见 `abapsource.xsd`：`template/@name` + `property/@key` 带文本值。）

- `POST` → 200；读源码仍是同一个 222 字符空骨架，**无 `lhc_*`**（`has lhc_: false`，`FOR BEHAVIOR OF: true`）。临时类 `ZADT_F10_BP3` 已用引擎删除（404 确认）。
- 解释：模板可能是 Eclipse 侧/后端在特定条件下使用的生成标记（例如 BDEF 含需要实现的方法/动作、BDEF 已激活、或需要后续激活/生成调用）；kic 的 `Z162969_DEMO1` 上未触发。**lhc_* 触发条件未决**。

### 2.4 第三轮（2026-12-30）：合法 BDEF 全流程复测 → 结论：kic 服务端不生成 `lhc_*`

按 `NewBehaviorClassWizard` 字节码原样构造（a) 建根视图实体 + 同名 BDEF（**BDEF 名必须等于根视图实体名**；头行 `managed implementation in class zbp_… unique; strict(2)`；实体级 `implementation in class … unique` / `persistent table` / `lock master` / `authorization master ( instance )` / `create;update;delete;` / `mapping`）→ 激活成功（`adtcore:version="active"`）；(b) 类创建 POST 带 `class:category="behaviorPool"`、`class:final="true"`、`<abapsource:template abapsource:name="IF_BEHAVIOR_CLASS_GENERATION"><abapsource:property abapsource:key="Dummy"/></abapsource:template>`、`<class:include class:includeType="testclasses" adtcore:type="CLAS/OC" adtcore:name="CLAS/OC"/>`、`<class:rootEntityRef>`；XSD 序 `packageRoot → template → include → rootEntityRef`（否则 400 `ExceptionResourceWrongData`）。kic 结果：

| 试验 | 结果 |
|---|---|
| 带模板创建（v4/v3/v2/v1 CT、rootEntityRef 类型 BDEF/BDO、STOB/DO、仅 name 都试） | POST 200；源码 = **146 字符最小骨架** `CLASS <cls> DEFINITION PUBLIC ABSTRACT FINAL FOR BEHAVIOR OF <view>. ENDCLASS. … IMPLEMENTATION. ENDCLASS.`（无模板时 211 字符带 `PUBLIC SECTION/PROTECTED SECTION/PRIVATE SECTION`），**无 `CLASS lhc_*`** |
| BDEF 再激活（类已存在） / 类激活 / 两者同激活 | 成功（items 空）→ 源码仍 146 字符、无 lhc |
| `adt_quickfix` 在 BDEF `implementation in class` 行（4:10 / 4:28 / 4:45） | 提案 0 |
| 局部 `IF_BEHAVIOR_CLASS_GENERATION` 追踪 | 279 bundle 中只有 `NewBehaviorClassWizard` 引用此名（客户端常量）；无 `lhc_` 字面量 |
| RAP 生成器 `uiservice` `validation`/`preview` | validation 需 `?referencedObject=`；preview 需 XML `metadata` 请求体（未走生成，留线索） |

结论：模板合法且生效（产出行为池最小骨架），但 kic（S4C）内核**不生成 `lhc_*` 本地处理器类**；没有可打的生成端点，也无客户端模板 → 引擎不落 lhc 自动生成（需要时客户端 scaffold，把 handler 方法桩写入类本地类型 include）。BDEF 名≠根实体名时激活报 `Type "<BDEF>" is unknown`（另一条可复用的校验规则）。临时对象已清（除 `ZBP_ZADT_LHC_ROOT` 残留编辑锁待过期）。

---

## 3. F3：`/sap/bc/adt/ddic/ddl/elementinfo` 的 path 机制

### 3.1 插件证据（`com.sap.adt.cds.ddl_3.58.0`）

关键类：
- `com.sap.adt.cds.ddl.internal.ddlsources.elementinfo.DdlElementInfoService`（实现 `com.sap.adt.cds.common.IDdlElementInfoService`）；
- `…elementinfo.BaseDdlCodeElementInfoService`（从源码位置/游标构造原始 path）；
- `com.sap.adt.cds.ddl.internal.ddlsources.service.DdlPathQualificationService`（别名替换/规范化）；
- `…ddlsources.discovery.UriDiscovery`（模板关系常量 `http://www.sap.com/adt/categories/ddic/ddl/elementinfo`）；
- `DdlElementInfoTemplate` / `DdlElementInfoDisplayType`（展示层，与请求无关）。

**字节码确认的事实（`DdlElementInfoService`）**：
- 常量：`PATH_PARAM="path"`；布尔查询变量 `getTargetForAssociation` / `getSecondaryObjects` / `getExtensionViews` / `getFullTypeFieldInformation` / `getLabelTextsOfDataElementForFields`（`getUriforSimpleRequest` 把 `path` = `List<String>` 塞进 URI 模板，5 个布尔按模板变量存在与否设置）。
- 私有常量 `DOLLAR_NODE="$node"`、`DDDDL_HIERARCHY="DDDDL_HIERARCHY"`。
- `getElementInfoInternal(project, …, List<String> paths, monitor, sourceCode)` 的两条分支：
  1. **POST 模式**：`acceptedContentTypes` 非空 **且** `sourceCode` 非空 → 直接 `getUriforSimpleRequest(..., paths, ...)`，**path 原样（必须以 `$node` 开头）**，`IRestResource.post(... source …)` 把 DDL 源作为正文提交；
  2. **GET 模式**（没有正文可 post）：若 `paths[0]` 以 `$node` 开头，客户端改写为 `DDDDL_HIERARCHY` + `paths[0].substring("$node".length())`（恰好 `$node` → `DDDDL_HIERARCHY`；bootstrap 常量 `DDDDL_HIERARCHY\u0001`），然后 GET。
- `DdlPathQualificationService`：
  - `PATH_SEPARATOR = "."`；
  - `qualifyPathInternal` 首句：`if (path.startsWithIgnoreQuotesAndCase("$node.")) return;`（已规范 `$node.` 路径直接透传）；
  - 其他前缀常量：`"$projection"` / `"$projection."` / `"$parameters."`；
  - `splitPath`：按**第一个 `.`** 切 `[alias, ".rest"]`（无 `.` → `[null, "."+path]`）；
  - 结果路径以 `..`/`.` 拼接（bootstrap recipes `\u0001.\u0001`、`.\u0001`、`\u0001\u0001`、`\u0001.\u0001.\u0001`），对视图/扩展/association/redefine 做别名→数据源名解析。
- `BaseDdlCodeElementInfoService.getPath(parser, resolver, source, offset)`：从源文本 token 扫描出光标处的路径文本（处理 `.`、`:`、`(`、`)=>`、`#(`、注释、`$projection` 等），再交 `DdlPathQualificationService` 规范化。
- 媒体类型：请求 `Accept: application/vnd.sap.adt.elementinfo+xml`；正文 `text/plain`（POST 模式）。
- 通用元素信息（非 CDS）另见 `com.sap.adt.blues.core` 的 `GenericCodeElementInfoServiceBase`（按对象类型的 restResourceInfo 取 `/elementinfo` 模板）与 `AdtElementInfoUriDiscovery`（relation `http://www.sap.com/adt/relations/informationsystem/elementinfo`）。

### 3.2 kic 真机探测（POST，正文为 DDL 源，CT text/plain，Accept elementinfo+xml）

对 `ZATC_FINDINGS`（`define view entity`）与 `I_SALESORDERITEM`（标准视图）的源正文：

| `path` | HTTP | 响应 | 说明 |
|---|---|---|---|
| `$node` | 200 | 7,216 B，`adtcore:name="DDDDL_HIERARCHY"`、`type="DDLS/STOB"` | 节点根（回退到内置层次实体） |
| `$node->SalesOrder` / `$node->DisplayId` / `$node.1` / `$node.0` / `$node.-1` | 200 | 同 7,216 B DDDDL_HIERARCHY | 非字段路径，回退 |
| `$node.DisplayId` / `$node.display_id` / `$node.DISPLAY_ID` / `$node.status` | 200 | 164 B：`<abapsource:elementInfo><abapsource:properties/></abapsource:elementInfo>`（空，无 name） | 路径被接受但无元素 |
| `$node.SalesOrder` / `$node.SalesOrderItem` / `$node.I_SalesOrderItem.SalesOrder` / `$node.SATC_AC_RSTIS_DV.display_id` / `$node.ZATC_FINDINGS.DisplayId` / `$node.ZATC_FINDINGS->DisplayId` / `$node.I_SALESORDERITEM->SalesOrder` | 200 | 同上 164 B 空 properties | 同上 |
| `path=DDDDL_HIERARCHY` / `DDDDL_HIERARCHY.DisplayId` / `DDDDL_HIERARCHY.ZATC_FINDINGS.DisplayId`（+flags） | **400** | `ElementInfoBadRequest` `Path does not start with $node` | 反证 POST 必须 `$node` 开头 |
| flags（`getFullTypeFieldInformation=true` / `getLabelTextsOfDataElementForFields=true`） | 随 path 生效（不改变结果性质） | — | 参数名确实被接受 |

结论：
1. 请求形态（URL/媒体类型/POST 正文/`path=$node…`/布尔 flags）已完全确认，**不是参数缺失**；
2. 字段级 path 的合格形态仍未复现——`DdlPathQualificationService` 用完整 DDL parser 生成路径，接受 `$node.<…>` 但 kic 上未命中元素（可能是层次/节点专用语法与字段级语法不同，或需带 `$projection.`/完全限定名等，本次试探均未命中）；
3. 后续未决项：用更完整的字节码还原 `qualifyPathAndReplaceAliases` 的输出，或在 Eclipse 侧打印/抓包实际 `path` 值；在拿到一个真实非空 path 之前，**不落 F3 实现**。

### 3.3 第三轮结论（2026-12-30）：GET 模式直接可用 → 已实现

重新对照 `DdlElementInfoService.getElementInfoInternal` 字节码：predicate `lambda$0` 只对 `path.startsWithIgnoreQuotesAndCase("$node")` 的路径走「POST 带源/改写 DDDDL_HIERARCHY」分支；**不含 `$node` 前缀的限定路径走普通 GET**（`getUriforSimpleRequest` 直接塞 `path`），即 `<实体或数据源>.<字段>`（如 `I_SALESORDERITEM.SalesOrder`、`ZADT_LHC_ROOT.Id`、`zadt_lhc_tab.id`）。kic 真机 GET 全部 200：

| path（GET，无正文） | HTTP | 返回 |
|---|---|---|
| `I_SALESORDERITEM.SalesOrder` | 200 | `STOB/DOF SalesOrder`：`ddicIsKey:true`、`ddicDataElement:vdm_sales_order`、`ddicDataType:char`、`ddicLength:000010`、`ddicHeading/LabelShort/LabelMedium/LabelLong`、`parentName:i_salesorderitem` + `documentation: Sales Order`（1,494 B） |
| `ZADT_LHC_ROOT.Id`（+`getFullTypeFieldInformation=true`） | 200 | `STOB/DOF Id`：key/char/000010 + `ddicBaseTable:zadt_lhc_root`、`ddicBaseTableField:id`（816 B） |
| `zadt_lhc_tab.id` | 200 | `TABL/DTF id`：key/char/000010 + `documentation: ID`（758 B） |
| `$node.node_id`（客户端改写成 `DDDDL_HIERARCHY.node_id`） | 200 | `STOB/DOF node_id`：`sstring` 001333、`parentName:ddddl_hierarchy`、shorttext “Node id inferred from hierarchy source” |
| `$node.node_id` **不**改写（直接发给服务端） | 200 | **空** properties（GET 模式服务端不认识 `$node`——改写是客户端职责） |
| 未知字段（`I_SALESORDERITEM.NoSuchFieldX`） | 200 | 空 elementInfo（`properties:{}`，无 name — 判决不是失败） |
| 多条 `path` 参数（`path=a&path=b`） | 200 | 只处理第一条（返回 a 的结果） |
| POST 带源 + `$node.node_id` / `$node.hierarchy_rank` | 200 | 有属性（DDDDL_HIERARCHY 字段）；POST 带源 + 普通字段 `$node.Id` → 200 空；无 `$node` 前缀 → 400 `Path does not start with $node` |

落实现：协议 `ENDPOINTS.ddlElementInfo` + `client.ddlElementInfo(path, flags)`（GET，`$node` 前缀改写为 `DDDDL_HIERARCHY`；flags 仅 true 发送；`parseElementInfo` 增 `uri`/`documentation`）；工具 `adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}`（`mode:'ddlPath'`，省略 name/type）；mock `hDdlElementInfo` + 测试（`b1.test.ts` F3）。

---

## 4. 顺带找到的 RAP 相关端点线索（kic 可达性）

### 4.1 RAP 对象生成器（`com.sap.adt.objectgenerator`）
- 常量（`IObjectGeneratorConstants`）：
  - 集合：`/sap/bc/adt/repository/generators{?referencedObject,fetchAllGenerators,type,generatorid}`；
  - media types：`application/vnd.sap.adt.repository.generator.v1+xml`、`…preview.v1+xml`、`…content.v1+json`、`…schema.v1+json`、`…uiconfig.v1+json`、`…generator.v1+json`；
  - relations：`http://www.sap.com/adt/repository/generator` + `/schema|/uiconfig|/content|/validation|/documentation|/preview`。
- kic 实测：`GET /sap/bc/adt/repository/generators` 需 **`Accept: application/atom+xml;type=feed`**（`application/xml`、`application/vnd.sap.adt.repository.generator.v1+xml` → 406）→ 200，4,578 B，三个 entry：
  - `smbc` — "Business Configuration Maintenance Object"（`/sap/bc/adt/bct/generators/smbc/…`）
  - `uiservice` — "ABAP RESTful Application Programming Model: UI Service"（`/sap/bc/adt/businessservices/generators/uiservice/…`）
  - `webapiservice` — "ABAP RESTful Application Programming Model: Web API Service"（`/sap/bc/adt/businessservices/generators/webapiservice/…`）
  - 各带 `content|schema|uiconfig|validation|preview` 链接；`…/content` 缺 `referencedObject` → 400 `Parameter referencedObject could not be found`（参数名来自 `IObjectGeneratorConstants`/请求模板，与客户端 `AbstractABAPGeneratorsMCPTool` 对应）。
- 未深入：content/schema 返回 JSON（生成器输入 schema），`preview` 返回待生成对象列表 XML；`POST …` 生成动作的内容未验证。**值得作为 RAP 服务/行为定义生成候选后续调研**。

### 4.2 BDEF 关系清单（`com.sap.adt.bdef.internal.BdefUriDiscovery`）
- discovery scheme：`http://www.sap.com/wbobj/raps`；terms：`bdef/parserinfo`、`bdef/formatter`、`bdef/validation`、`bdef`；
- relations：`http://www.sap.com/adt/categories/bdef/codecompletion`、`…/bdef/elementinfo`、`…/bdef/implementationtypevalues`、`…/bdef/extensions`、`…/bdef/interfaces`、`http://www.sap.com/adt/relations/docu/bdef/langu`；
- 查询参数常量：`uri`、`searchWord`；
- 真实路径样例（`RapBoTourConfiguration` 字符串）：
  - `/sap/bc/adt/bo/behaviordefinitions/codecompletion/elementinfo`（BDEF 编辑器元素信息）
  - `/sap/bc/adt/bo/behaviordefinitions/<name>`（已有）
- `NewBdefWizard`：BDEF 创建用 ADT 模板（`ADT_TEMPLATE_IMPLEMENTATION_TYPE_KEY = "implementation_type"`，模板 property `implementation_type`，候选值来自 `bdef/implementationtypevalues` `NamedItemService`）→ 可作 BDEF 创建的后续线索。

### 4.3 类名校验参数（`AbapClifCheckService`）
- `POST /sap/bc/adt/oo/validation/objectname`（**POST**；GET 实测 405 `Resource controller does not support method GET`）；
- 查询参数：`objname`、`objtype=CLAS/OC` 或 `INTF/OI`、`packagename`、`description`、`superClass`（有超类时）、**`behaviorDefinition`**（取 `rootEntityRef` 名）、`template`（有模板时）。
- 现有引擎 `adt_object_types` 校验走 POST 同端点，未带 `behaviorDefinition`/`superClass`/`template`（可后续扩参数，未做）。

### 4.4 其它
- 类创建/读取 XML 模型：`class:abapClass`（`class:category`、`class:rootEntityRef`）、`abapsource:template`（`name` + `property key`）。
- 对象生成器 MCP 工具（`com.sap.adt.objectgenerator.mcp`：`ListGenerators`、`GetSchema`、`GenerateObjects`）说明 SAP 官方 Eclipse 插件自身也把「生成器」暴露为 MCP 工具面——与 `com.sap.adt.mcp.core` 相关；仅记录，不展开。

---

## 5. 对引擎的落地建议（F10 已落地；其余待办）

1. **F10 可落**（小改、纯机械）：**已落地（2026-12-30 实施）**
   - 已实现：`adt_object_write {type:'CLAS'}` 增可选参数 `behaviorDefinition`，在 `buildCreateObjectRequest`（`packages/adt-protocol/src/client.ts`）为 CLAS 增加 `class:category="behaviorPool"` 与子元素 `<class:rootEntityRef adtcore:name=… adtcore:type="BDEF/BDO" adtcore:uri=/sap/bc/adt/bo/behaviordefinitions/<lower>/>`；**新发现并修正**：kic 上 behaviorPool 创建必须走 **stateless**（`stateful: !behaviorDefinition`）——带 `x-sap-adt-sessiontype: stateful` 建池类会 POST 200 但随后 GET 一律 400 `ExceptionResourceWrongData: Resource <name>: wrong input data for processing`。kic 真机：BDEF `Z162969_DEMO1` → `$TMP` 建 `ZADT_F10_ENG1` → 读源码 15 行 `FOR BEHAVIOR OF z162969_demo1 .` → 删除 `deleted:true` → GET 404（ENG1..10 全部 404 确认）。
   - 生成的是空骨架（无 `lhc_*`）；「生成处理器/`lhc_*`」第三轮已定论（见 §2.4：模板只把骨架换成 146 字符最小骨架，服务端不产 `lhc_*`）。
2. **F3 已落（第三轮）**：改用 GET 无正文模式 + 限定路径 `<实体>.<字段>`（见 §3.3）；`adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}` 已实现并经 kic 真机验证。
3. **新线索可入下一批调研**：RAP 生成器集合端点（kic 有 `uiservice`/`webapiservice`/`smbc`）、BDEF `codecompletion/elementinfo` 与 `implementationtypevalues`、类名校验的 `behaviorDefinition/superClass/template` 参数。

---

## 6. 未决清单

| 未决项 | 现状 | 下一步 |
|---|---|---|
| `lhc_*` 本地处理器类生成 | **结论已定（第三轮）**：合法已激活 BDEF + wizard 原样模板建池类，模板生效（146 字符最小骨架）但服务端不产 `lhc_*`；再激活/激活类/quickfix 均无；客户端无 lhc 字面量。→ 不落实现；需要时客户端 scaffold 写类本地类型 include | —（已收口） |
| F3 字段级 `path` | **已落地（第三轮）**：GET `/ddic/ddl/elementinfo?path=<实体>.<字段>`（`$node.` 改写 `DDDDL_HIERARCHY.`）→ `adt_object_read {part:'elementInfo', ddlPath}`；见 §3.3 | —（已收口） |
| RAP 对象生成器生成动作 | 集合/链接已知，content 需 `referencedObject`；生成 POST 未试 | 取一个 `referencedObject`（如 DDLS）走 schema/content/preview 流程 |
| BDEF implementationtypevalues / template 流程 | 关系名已知，未调用 | 按 nameditem 模板取实现类型值，尝试带 `implementation_type` 模板建 BDEF |

---

## 7. 现场状态

- 本机解包目录：`%TEMP%\sap-adt-jars\`（临时；未入库）；分析脚本在 `.research/`（gitignored）。
- kic 临时对象：`ZADT_F10_BP2`、`ZADT_F10_BP3` 已删除（GET 404 确认）；未改其它任何 SAP 对象。
- 引擎仓：本轮仅新增本文件（docs-only 提交），未动代码，测试保持 492 绿。

---

## 8. 端点总表（两处插件集系统化抽取，2026-12-30）

### 8.1 方法与规模

- **来源**：`C:\Users\xiaofeng\.p2\pool\plugins`（1,867 个 `com.sap.adt.*.jar`，多版本）与 `C:\Users\xiaofeng\Documents\Dev\Work\00.项目\00.Deloitte-德勤\02.AmazonQ\plugins`（535 个）。按 bundle 名取最高版本 → **279 个 bundle** 全量扫描（`.class`/`.xml`/`.xsd`/`.properties`/`.json` 条目的 latin1 常量串；脚本 `.research/scan-all-jars.ps1` + `.research/analyze-jar-scan.mjs`，明细 TSV 在 `.research/jar-scan-lines.tsv`，**不入库**）。
- **去重结果**：**278** 条 `/sap/bc/adt/...` 路径字面量（含正则/XML 样例/占位；归并为 **134** 个二级前缀组，下表按业务族整理）；**17** 条含 `{...}`/查询串的 URI 模板；**506** 个 `application/vnd.sap.adt.*` 媒体类型；**702** 条 `http://www.sap.com/{adt,wbobj}/...` 关系/方案 URI。
- **重要口径**：Eclipse 客户端很少硬编码完整路径，多数通过 discovery 的 **relation URI → URI 模板** 取地址（模板在服务端 discovery 文档里）；所以下表里「关系 URI」也是端点证据的一部分。插件常量里带前导长度字节（latin1 非可打印字符）的已剥掉。
- **复现**：在引擎仓 `.research/` 下 `pwsh scan-all-jars.ps1`（只需在脚本里保留两处目录），再 `node analyze-jar-scan.mjs` → `out-paths.txt` / `out-templates.txt` / `out-medias.txt` / `out-rels.txt`。

### 8.2 URL 路径总表（按业务族）

> 列「kic」= 本轮只读 GET 实测（2026-12-30，kic S/4C；详见 §8.6）；「插件证据」= bundle / 类（或 plugin.xml）。

| 路径（或模板） | 查询参数/形态 | 插件来源（bundle / 类） | 关联差距项 | kic |
|---|---|---|---|---|
| `/sap/bc/adt/discovery`、`/sap/bc/adt/core/discovery` | Accept `application/atomsvc+xml, application/xml` | com.sap.adt.tools.core / IAdtCoreDiscovery；compatibility / AdtDiscoveryFactory | A2 | 200 |
| `/sap/bc/adt/core/http/sessions` | media `core.http.session.v1/v2/v3+xml` | communication / IHttpSystemConnection | A3 | 406（Accept） |
| `/sap/bc/adt/core/http/reentranceticket` | — | destinations / SamlWithReentranceTicketAuthenticationHandler | A9 | — |
| `/sap/bc/adt/system/users` | 专用 Accept | communication / LogContentFiltersForConnectivity | A8 | 406（Accept） |
| `/sap/bc/adt/compatibility/graph` | — | compatibility / GraphProviderFactory | 新增 N1（A7 旁证） | 200（32 KB） |
| `/sap/bc/adt/params/all/` | — | compatibility / DiscoveryContentHandler | 新增 N5 | 404 |
| `/sap/bc/adt/rfc/destinations` | — | tools.core / RfcDestinationsUriDiscovery | 新增 N6 | 404 |
| `/sap/bc/adt/repository/informationsystem/search` | operation/query/... | ris.search / RisSearch；featureexplorer tour | C1 | — |
| `/sap/bc/adt/repository/informationsystem/whereused` | — | ris.whereused / RisDataModel | D7 | — |
| `/sap/bc/adt/repository/informationsystem/usageSnippets` | POST | compatibility / DiscoveryContentHandler | D7 | 405（POST-only） |
| `/sap/bc/adt/repository/informationsystem/fullnamemapping` | — | ris.whereused / RisWhereUsedMapper | C7 | — |
| `/sap/bc/adt/repository/informationsystem/metadata` | POST | ris.metadata / RisMetaModel | C4/C5 | 405 |
| `/sap/bc/adt/repository/informationsystem/virtualfolders` | POST | abapunit / RunRequest；compatibility | C4 | 405 |
| `/sap/bc/adt/repository/nodepath` | — | ris.search / RepositoryTreePathService | C8 | — |
| `/sap/bc/adt/repository/nodestructure` | POST | ris.search / RepositoryTreeService | 新增 N3 | 405 |
| `/sap/bc/adt/repository/typestructure` | — | tools.core / RepositoryWbTypeService | 新增 N4 | — |
| `/sap/bc/adt/repository/proxyurimappings` | POST `uri=` | tools.core / ProxyUri | 新增 N2 | 405 |
| `/sap/bc/adt/repository/generators{?referencedObject,fetchAllGenerators,type,generatorid}` | 另有 `{?referencedObject,package,checks*}`（preview/validation） | objectgenerator / IObjectGeneratorConstants | F13/RAP 生成器 | feed 200 |
| `/sap/bc/adt/navigation/target` | — | tools.core / AbapNavigationServices；bdef.ui tour | C6/D17 | — |
| `/sap/bc/adt/classifications`、`/classifications/{id}`、`/classifications/api/supportedTypes` | `{0}` 占位 | classification / plugin.xml；featuretoggle.ui / AddToggledObjectWizard；compatibility | C12 | supportedTypes 200（18 项）；裸列表 400 |
| `/sap/bc/adt/objectrelations/components`、`/objectrelations/network` | — | compatibility；tools.core / AdtContextFetchingAllowList | C10/C11 | — |
| `/sap/bc/adt/feeds` | — | feedreader / FeedReaderUriDiscovery | 新增 N11 | — |
| `/sap/bc/adt/oo/classes`、`/oo/interfaces` | include/source 子路径见既有 | oo / plugin.xml | D18/对象 CRUD | — |
| `/sap/bc/adt/oo/validation/objectname` | **POST**；`objname,objtype,packagename,description,superClass,behaviorDefinition,template` | oo / AbapClifCheckService | B1 | 405（GET） |
| `/sap/bc/adt/programs/programs`、`/programs/includes` | — | programs / plugin.xml | B | — |
| `/sap/bc/adt/functions/groups/{...}` | — | functions / plugin.xml | D20 | — |
| `/sap/bc/adt/textelements/{programs,classes,functiongroups}` | — | textelements / plugin.xml | B2 | — |
| `/sap/bc/adt/abapsource/typehierarchy` | POST（`type,name,line,column` 等） | tools.abapsource / HierachyDiscovery | D5 | 405（GET） |
| `/sap/bc/adt/abapsource/occurencemarkers` | — | tools.abapsource / OccurrenceFinderServices | D15 | — |
| `/sap/bc/adt/abapsource/cleanup/source` | POST | tools.abapsource / AbapSourceCleanupService | I6 | — |
| `/sap/bc/adt/abapsource/codecompletion/{proposal,insertion,elementinfo}` | elementinfo 可带 `?uri` | tools.abapsource / CodeCompletionService、AdtCodeElementInformationDiscovery；datapreview.freestyle.ui | D16 / D6 | — |
| `/sap/bc/adt/refactorings`（`?step=evaluate`） | `step=evaluate`（preview） | refactoring / RefactoringService；featureexplorer tour | D13/D14 | — |
| `/sap/bc/adt/quickfixes/evaluation`、`/quickfixes/proposals/providers/refactoring/quickfixes/{qf_rename,nf_create_cdstest_fill_testdat,nf_create_cdstest_fill_testmet}` | proposal 提供者 ID | refactoring / QuickfixUriDiscovery；testdoubles.cds.ui / ITestDoublesConstants | D13 / I3 | — |
| `/sap/bc/adt/messageclass`、`/messageclass/validation{?objname,description}` | validation 为 POST | messageclass / plugin.xml、MessageClassCheckNameService；messageclass.ui / CopyNewMessageClassWizard | B1 / E9 | — |
| `/sap/bc/adt/longtextdoc/messageclass/{...}`、`/longtextdoc/codecompletion/templates` | — | messageclass.ui / ShowPreviewForMarkDown、LongTextSourceService | E9 | 404（空尾路径） |
| `/sap/bc/adt/ddic/ddl/sources/{object_name}/source/main/{?corrNr,lockHandle,version}` | 模板 | compatibility / DiscoveryContentHandler；cds.ddl | F 系列 | — |
| `/sap/bc/adt/ddic/ddlx/sources/...`、`/ddic/ddla/sources/...`、`/ddic/srvd/sources/...`、`/acm/dcl/sources/{object_name}/source/main/{?corrNr,lockHandle,version}` | 模板 | cds.ddlx / cds.ddla / cds.srvd / cds.dcl | F6/F7/F8/F11 | — |
| `/sap/bc/adt/ddic/ddl/dependencies/graphdata.*` | linkPattern | cds.ddl.ui / plugin.xml | F2 | — |
| `/sap/bc/adt/ddic/ddl/elementinfo` | `path`（可多值）+ 5 个布尔 | cds.ddl / DdlElementInfoService、DdlPathQualificationService | F3 | POST/GET 200（空） |
| `/sap/bc/adt/ddic/views`、`/ddic/views/`、`/ddic/typegroups/...`、`/ddic/sqlscripts/validation`、`/ddic/dbprocedureproxies/` | — | ddic.view；ddic.typegroup；ddic.sqlscripts / DDicUriDiscovery | N13/N14/N9 | — |
| `/sap/bc/adt/bo/behaviordefinitions/{...}`、`/bo/behaviordefinitions/codecompletion/elementinfo` | elementinfo 查询参数 `uri`、`searchWord`；`implementationtypevalues` 为 discovery relation | cds.behaviordefinition / BdefUriDiscovery；bdef.ui tour | F9/F10 | — |
| `/sap/bc/adt/documentation/ktd/documents/{...}` | — | bdef.ui tour（OpenKTD） | C13 | — |
| `/sap/bc/adt/ana/aqd/ddlsource/{object_name}/source/main/{?corrNr,lockHandle,version}`、`/ana/aqd/ato/settings` | 模板 | compatibility / DiscoveryContentHandler | 新增 N7 | — |
| `/sap/bc/adt/nhi/{dbprocedures,deliveryunits,deliveryunitproxies,validation,vendors}` | — | nhi.core / UriDiscovery；ddic.sqlscripts.ui / HanaDbProceduresUriDiscovery | 新增 N8 | — |
| `/sap/bc/adt/enhancements/enhsxs/...`、`/enhancements/enhoxh/...` | — | tools.abapsource.ui / plugin.xml | G1/G2/G4/G5 | — |
| `/sap/bc/adt/xslt/transformations` | — | transformation / plugin.xml | 新增 N15 | — |
| `/sap/bc/adt/wdy/*`（20+：applications、views、windows、componentcontrollers、customcontrollers、interfacecontrollers、componentinterfaces、components、applicationconfig、componentconfig、fpmadaptables/applications/components/floorplans/guibbs/ruibbs、interfaceviews、launchconfiguration、search） | — | wda.* 各 bundle / plugin.xml | 新增 N18 | — |
| `/sap/bc/adt/packages`、`/pak/packages`、`/pak/packages/` | — | packages / plugin.xml、PackageUriBuilder | A27/A31 | — |
| `/sap/bc/adt/packages/valuehelps/{transportlayers,softwarecomponents,applicationcomponents,translationrelevances,abaplanguageversions}` | — | compatibility / DiscoveryContentHandler | A28/C5 | transportlayers 200；softwarecomponents 200 |
| `/sap/bc/adt/cts/transportrequests`（`?targets=true`）、`/cts/transportrequests/searchconfiguration`、`/cts/transportrequests/{id}/objectkeys?*` | 模板/链接 | tm.ui tour；tm.model / ObjectsWithKeysUtil；abapunit / RunRequest | H2 | — |
| `/sap/bc/adt/logs/file/{...}` | — | tm.ui tour（DisplayTransportLogs） | 新增 N22 | — |
| `/sap/bc/adt/ideactions/objects/scts_gen_long_desc`、`/ideactions/runtime/scts_gen_long_desc/runs` | — | tm.ui / TMGenerateLongDescriptionHandler$1 | 新增 N10 | — |
| `/sap/bc/adt/businessservices/bindings` | — | cds.servicebinding / plugin.xml | F13 | — |
| `/sap/bc/adt/businessservices/odatav2/{publishjobs,unpublishjobs,feap,fiorielementspreview}`、`/businessservices/odatav4/{publishjobs,unpublishjobs}` | — | cds.servicebinding / ServiceBindingServices、FioriElementsPreviewBackEndCall；compatibility | F13 | — |
| `/sap/bc/adt/businessservices/release/{?objectname,bindtype,bindtypeversion,repositoryid,servicename,serviceversion}` | 模板 | compatibility / DiscoveryContentHandler | F13 | — |
| `/sap/bc/adt/businessservices/consmodels` | — | conn.serviceconsumptionmodel / plugin.xml | 新增 N22 | — |
| `/sap/bc/adt/bopf/{businessobjects,extension/businessobjects,draftObject,nodeProperty,newAttributeBinding,actionExportingParameter}` | — | bopf.businessobject / plugin.xml；compatibility | A32 | — |
| `/sap/bc/adt/deletion/{delete,check}` | POST | compatibility / DiscoveryContentHandler | A26 | check 405（GET） |
| `/sap/bc/adt/activation` | `preauditRequested` 等 | activation / AdtActivationPlugin | B7/B8 | — |
| `/sap/bc/adt/abapunit/testruns` | — | abapunit / IAbapUnitDiscovery | I4 | — |
| `/sap/bc/adt/runtime/dump/.+`、`/runtime/dumps.*` | — | dump.ui / plugin.xml；feedreader / AbapFeedQuery | J1 | — |
| `/sap/bc/adt/runtime/traces/abaptraces`（`requests`、`objecttypes/{any,report,functionmodule,transaction,url,sqlservice,sharedobjectarea,sharedobjectsarea}`、`processtypes/{any,dialog,batch,rfc,http,smtp,sqlservice,sharedobjectsarea}`） | — | profiler / ProfilerUriDiscovery、BufferedObjectTypes、BufferedProcessTypes、TracedObjectType | J2 | trace 列表 200（既有） |
| `/sap/bc/adt/runtime/memory/snapshots/`、`/snapshots/{id}`、`/snapdelta` | `snapdelta?` 模板 | memoryanalysis.ui / plugin.xml、SnapshotsShareLinkAction | 新增 N16 | — |
| `/sap/bc/adt/crosstrace/traces/...` | — | crosstrace.ui / CrossTraceShareLinkAction、plugin.xml | J3 | — |
| `/sap/bc/adt/sqlm` | marker Accept | tools.sqlm.model / ISqlmDiscovery；tools.sqlm / SqlmViewTableNavigationHandler | J4 | marker 200（既有） |
| `/sap/bc/adt/dlp/logpoints` | 专用 Accept | compatibility / DiscoveryContentHandler | J5 | — |
| `/sap/bc/adt/datapreview/{ddic,cds,freestyle,amdp}`、`/datapreview/amdp/amdp` | `ddlSourceName`、`rowNumber`、`sqlQuery` 等 | datapreview.*.ui / plugin.xml；compatibility | K1/K2/K3、新增 N17 | cds 400（参数口径） |
| `/sap/bc/adt/atc/checks/...`、`/atc/findings/itemid/[0-9A-F]{32}/index/...` | 32 位 hex itemid | tools.abapsource.ui demo；chatassistant / ChatAgentsClient | I1/I2、N19 | — |
| `/sap/bc/adt/apireleases/{meta,meta/features,meta/supportedcontracts,apis/...}` | — | apireleasestate / plugin.xml；compatibility | M1 | meta 400（需参数） |
| `/sap/bc/adt/debugger/watchpoints` | — | compatibility / DiscoveryContentHandler | 调试器（既有扩展面） | — |
| `/sap/bc/adt/vit/wb/object_type/{devck,domadd,dtelde,trant,viewdv,wdynyw}/object_name/{...}` | 通用 URI 形态 | packages / PackageUriBuilder；wda view.xml；ddic.view；tools.sqlm | C6（URI 形态） | — |

### 8.3 查询参数 / URI 模板（17 条，去重后）

| 模板 / 查询串 | 来源（bundle / 类） | 备注 |
|---|---|---|
| `/sap/bc/adt/acm/dcl/sources/{object_name}/source/main/{?corrNr,lockHandle,version}` | compatibility / DiscoveryContentHandler | DCLS 源码读写（版本/锁参） |
| `/sap/bc/adt/ddic/ddl/sources/{object_name}/source/main/{?corrNr,lockHandle,version}` | 同上 | DDLS 源码读写 |
| `/sap/bc/adt/ana/aqd/ddlsource/{object_name}/source/main/{?corrNr,lockHandle,version}` | 同上 | AQD DDLS |
| `/sap/bc/adt/businessservices/release/{?objectname,bindtype,bindtypeversion,repositoryid,servicename,serviceversion}` | 同上 | 服务绑定发布/撤销参数 |
| `/sap/bc/adt/repository/generators{?referencedObject,fetchAllGenerators,type,generatorid}` | objectgenerator / IObjectGeneratorConstants | 生成器 feed；另有常量 `id`（entry id）、`package`、`checks*`（`{?referencedObject,package,checks*}`）、`referencedObjectTypes` |
| `/sap/bc/adt/messageclass/validation{?objname,description}` | messageclass.ui / CopyNewMessageClassWizard | 消息类名校验 |
| `/sap/bc/adt/cts/transportrequests?targets=true` | tm.ui tour / CreateTransportTask | 取传输目标清单 |
| `/sap/bc/adt/cts/transportrequests/[a-zA-Z0-9]+/objectkeys?.*` | tm.model / ObjectsWithKeysUtil | 请求对象键 |
| `/sap/bc/adt/refactorings?step=evaluate` | featureexplorer tour / Rename | 重构 preview |
| `/sap/bc/adt/runtime/memory/snapdelta?.+` | memoryanalysis.ui / plugin.xml | 内存快照 delta（id 走 query） |
| `/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=` | featureexplorer tour / OpenAbapDevelopmentObject | 搜索示例 |
| `/sap/bc/adt/abapsource/codecompletion/elementinfo?uri` | featureexplorer tour / ElementInfo | 元素信息 `uri` 参数 |
| `/sap/bc/adt/classifications/{0}` | featuretoggle.ui / AddToggledObjectWizard | `{0}` 占位 |
| `/sap/bc/adt/ddic/ddl/elementinfo`（`path*` + 5 flags） | cds.ddl / DdlElementInfoService | `path`（多值）、`getTargetForAssociation`、`getSecondaryObjects`、`getExtensionViews`、`getFullTypeFieldInformation`、`getLabelTextsOfDataElementForFields` |
| `/sap/bc/adt/oo/validation/objectname`（POST） | oo / AbapClifCheckService | `objname,objtype,packagename,description,superClass,behaviorDefinition,template` |
| `/sap/bc/adt/bo/behaviordefinitions/...`（`codecompletion/elementinfo`） | cds.behaviordefinition / BdefUriDiscovery | `uri`、`searchWord`；另有 relation `bdef/validation`、`bdef/parserinfo`、`bdef/formatter`、`bdef/implementationtypevalues`、`bdef/extensions`、`bdef/interfaces`、`docu/bdef/langu` |
| `/sap/bc/adt/wdy/(?:.*)/sap/bc/webdynpro/sap/configure_{application,component}` | compatibility / DiscoveryContentHandler | WDY 配置跳转 |

### 8.4 媒体类型（去重 506 个，按族归并）

| 族 | 关键值（摘录） | 用途/证据 |
|---|---|---|
| 生成器 | `application/vnd.sap.adt.repository.generator.content.v1+json`、`...schema.v1+json`、`...uiconfig.v1+json`、`...preview.v1+xml`、`...generator.v1+json`、`...generator.v1+xml`、`...validationMessages.v1+xml`、`serverdriven.content.v1+json; framework=generators.v1` | RAP/对象生成器（objectgenerator）；content/schema/uiconfig 均已 kic 200 |
| 服务绑定 | `businessservices.servicebinding.v1/v2+xml`、`odatav2.v1/v2/v3+xml`、`odatav4.v1/v2+xml`、`serviceconsumptionmodel.v4/v5/v6+xml`、`eventconsumptionmodel.v1+xml`、`businessservices.schema.v1+json`、`uiconfig.v1+json` | F13 |
| 增强 | `enh.enhancements.v2/v3+xml`、`enh.enhancementimplementations.v1+xml`、`enh.enhancementoptions.v2+xml`、`enh.enhoxhb.v3/v4+xml`、`enh.enhoxhh.v1/v2/v3+xml` | G1–G5 |
| 覆盖率 | `coverage.cope.v1+xml`、`coverage.coveredobjects.v1+xml`、`coverage.measurements.v1+xml` | I5 |
| ATC 自动修正 | `atc.autoqf.preview.v1+xml`、`atc.autoqf.proposal.v1+xml`、`atc.autoqf.selection.v1+xml`、`atc.items.v1+xml`、`atc.remarks.v1+xml`、`atc.objectreferences.v1+xml`、`atc.findingreferences.v1+xml` | I1/I2/I3 |
| API 发布 | `apirelease.v2`…`v11+xml`、`apirelease+xml`、`apireleasecontract+xml`、`apireleasecontractsupports.v2/v3`、`apireleasecontractvalidation`、`apireleasefeatures+xml`、`apireleaseapisobject+xml`、`apireleaseapicatalogdata/objects` | M1 |
| CDS/DDL | `cds.annotation.definitions.v1/v2+xml`、`cds.dependencies.analysis.v1+xml`、`cds.dependencies.objectinfo.v1+xml`、`ddl.createStatements+xml`、`ddl.ddlObjectReferences.v2/v3/v4+xml`、`ddl.ddlParserInfo.v1+xml`、`ddl.elementMappings+xml`、`ddic.elementinfo.bulkrequest+xml` | F1–F4/F11/F12 |
| 元素信息 | `application/vnd.sap.adt.elementinfo+xml`、`ddic.elementinfo.bulkrequest+xml` | D6/F3 |
| DDIC/技术设置 | `ddic.technicalsettings.v1+xml`、`ddic.lockobjects.v1+xml`、`ddic.sqlscripts+xml`、`ddic.srvd.v1+xml`、`ddic.ddla.v1+xml`、`ddic.ddlx.v1+xml`、`dataelements.v1/v2+xml` | E2/E7/F11 |
| 补全 | `codeCompletionProposals.v1/v2/v3/v4+xml` | D16 |
| 会话/核心 | `core.http.session.v1/v2/v3+xml`、`core.http.systeminformation.v1+json`、`core.protectedmode.info.v1+xml` | A3/A2 |
| 单元测试/测试替身 | `abapunit.testruns.config.v1..v4+xml`、`abapunit.testruns.result.v1/v2+xml`、`api.abapunit.run.v2+xml`、`aunit.dbtestdoubles.cds.testcases.request/response.v1+xml`、`aunit.dbtestdoubles.cds.testclasssource.request/response.v1+xml`、`aunit.cds.dependencies.info.v1+xml`、`aunit.cds.dependencymodel.v1+xml` | I4/F5 |
| 文档/ABAP Doc | `abapsource.abapdoc.exportjobs.v1+xml`、`abapsource.abapdoc.exportresults.v1+zip`、`docu.v1+html`、`sktdv2+xml`、`outlineconfiguration.transformation.v1+xml` | C13/C9 |
| 类型/杂项 | `typehierachy.result.v1+xml`（插件原拼写）、`ppsettings.v2..v5+xml`、`ddl.prettyPrinterConfiguration.v1+xml`、`inactivectsobjects.v1/v2+xml`、`syntaxconfigurations+xml`、`repository.virtualfolders.request/result.v1+xml`、`facets.v1+xml`、`transportorganizer.facets.v1+xml` | D5/I7/B8/C4/C5 |
| 调试/性能 | `amdp.dbg.*`、`amdp.dbg.main.v1..v4+xml`、`datapreview.amdp.v1+xml`、`datapreview.cds.associationlist.v1+xml`、`datapreview.cds.associationnavigation.v1+xml`、`datapreview.ddic.columnlist.v1+xml`、`datapreview.table.v1+xml`、`datapreview.dbg.amdp.cell.v1+xml` | K1–K3/调试 |
| 轨迹/内存 | `crosstrace.{traces,records,activations,urimapping}.v1+xml`、`crosstrace.trace.full.v1+json` | J3/内存分析 |
| Chat/AI（新面） | `chat.agents.v1+xml`、`chat.conversation.v1..v3+xml`、`chat.message.v1..v3+xml`、`chat.messagepart.v2+xml`、`chat.streamedcontent.v1+xml`、`ai.mark.code.v1+json`、`ai.usagedata.v1+xml` | 新增 N19（Eclipse 内 AI 对话面） |

> 其余 400+ 条主要是 WDA/Web Dynpro 视图控制器、ATC 结果、ABAP Unit 旧字段、授权/ATS 区域等；完整列表见 `.research/out-medias.txt`（不入库）。

### 8.5 关系 URI / discovery scheme（702 条，按族归并）

| 族 | 关键值（摘录） | 用途 |
|---|---|---|
| 生成器（objectgenerator） | `http://www.sap.com/adt/repository/generator` 及 `/schema`、`/uiconfig`、`/content`、`/validation`、`/documentation`、`/preview`、`/filter`、`/chat/provider`；scheme `.../categories/respository`（插件原拼写）；`.../categories/repository/generators` | RAP/对象生成器 |
| BDEF（raps） | scheme `http://www.sap.com/wbobj/raps`；terms `bdef/parserinfo|formatter|validation|bdef`；relations `.../categories/bdef/{codecompletion,elementinfo,implementationtypevalues,extensions,interfaces}`；`.../relations/docu/bdef/langu`；`.../categories/ddic/ddl/elementinfo`；`.../categories/acm/dcl/elementinfo` | F9/F10/F3 |
| 服务绑定 | `http://www.sap.com/adt/businessservices/servicebinding/bindingtypes/{release,schema,uiconfig}`；`.../servicebinding/odatav2`、`/publish`、`/unpublish`、`/odatav2/feap`、`/feap/params/fileredirection`、`/odatav4`、`/odatav4/testclient`、`.../consmodels/filecontent` | F12/F13 |
| 传输（CTS） | `.../categories/cts/transportrequests/{facets,valuehelp/attribute,valuehelp/ctsproject,valuehelp/object,valuehelp/target}` | H2 |
| 检索/仓库 | `.../ris/facets`、`.../ris/virtualFolders`、`.../relations/informationsystem/{virtualfolders/selection,objectProperties/facet}`、`.../categories/repository/virtualfolders/{contents,facetvalidation}`、`.../categories/repository` | C4/C5 |
| 检查 | `.../categories/check`、`.../categories/check/relations/reporters`、`.../categories/chkv/codecompletion` | B6 |
| 激活/非活动 | `.../relations/activation/inactiveobjects/update` | B8 |
| ATC | `.../atc/relations/variants/referenceVariant`、`.../atc/relations/{results/*,runs,runs/action,worklist,objectset,exemptions/apply,template}`、`.../atc/autoquickfix`、`.../atc/{exemption,finding,info,object,result,worklist}` | I1/I2/I3 |
| 覆盖率 | `.../relations/runtime/traces/coverage/results/{statements,bulkstatements}`、`.../coverage/measurements/coveredobjects`；`http://www.sap.com/adt/cov` | I5 |
| 文档/关键字 | `.../relations/docu/abap/langu/docu`、`.../docu/abap/langu/docu/query`、`.../docu/{bdef,dcl,ddl,ddla,ddlx,srvd,drul,dtdc}/langu`、`.../categories/documentation/abap` | C9 |
| 格式/美化 | `.../categories/abapsource/prettyprinter`、`.../prettyprintersettings`、`.../categories/abapsource/syntaxconfigurations`、`.../relations/ddic/ddl/formatter/configurations` | I7 |
| 搜索/代码智能 | `.../categories/abapsource/codecompletion`、`.../occurrencemarkers`、`.../categories/abapunit`、`.../api/aunit`、`.../aunit/dbtestdoubles/cds/{dependencies,dependencies/info,testcases,testclass/source,validation}` | D6/D15/D16/F5 |
| 增强 | `http://www.sap.com/adt/enhancements/{enhs,enho}`、`.../enhancementOptions/enho`、`.../abapsource/enhancements`、`.../relations/source/definitionBlock`、`implementationBlock` | G1–G5 |
| 调试/轨迹 | `.../amdp/debugger` 及 `/relations/*`（start/step/step/over/step/continue/vars/variables/setvars/terminate/resume/lookup/breakpoints、tablefunctions、getContent）；`.../backgroundruns` | 调试/AMDP |
| 其它 | `.../categories/chat/{agents/getall,conversations/addmessage}`、`.../categories/businessobjects/*`、`.../categories/apirelease*`、`.../categories/cdstestcodegeneration`、`.../categories/abapsource/abapdoc`、`.../relations/sources/withabapdocfromshorttexts` | 多 |

> 702 条里含大量带模板参数的 relation 名称（`.../relations/<category>/<name>`），完整清单在 `.research/out-rels.txt`；路径名多以「服务端 discovery 返回模板」方式落到 `/sap/bc/adt/...`（例如 `categories/ddic/ddl/elementinfo` → `/sap/bc/adt/ddic/ddl/elementinfo`）。

### 8.6 本轮 kic 只读实测（GET，2026-12-30）

| 请求 | 结果 | 判别 |
|---|---|---|
| `/sap/bc/adt/classifications/api/supportedTypes` | **200**，`namedItemList`，18 项 | C12 支持类型清单可用 |
| `/sap/bc/adt/packages/valuehelps/transportlayers` | **200**，1 项 | A28 传输层值帮助可用 |
| `/sap/bc/adt/packages/valuehelps/softwarecomponents` | **200**，98 项 | A28 软件组件值帮助可用 |
| `/sap/bc/adt/compatibility/graph` | **200**，32,008 B（`compatibility:graph`，含 `/UI5/COM.SAP.IDE...` 节点） | 新增 N1；不是对象数据 |
| `/sap/bc/adt/repository/informationsystem/{metadata,usageSnippets,virtualfolders}` | **405** | 路径存在、POST-only（C4/C5/D7） |
| `/sap/bc/adt/oo/validation/objectname`（GET） | **405** | 路径存在、POST-only（B1；既知） |
| `/sap/bc/adt/abapsource/typehierarchy`（GET） | **405** | 路径存在、POST-only（D5） |
| `/sap/bc/adt/repository/nodestructure`、`/repository/proxyurimappings`、`/deletion/check`（GET） | **405** | 路径存在、POST-only（N3/N2/A26） |
| `/sap/bc/adt/core/http/sessions`、`/system/users` | **406** | 需专用媒体类型（A3/A8） |
| `/sap/bc/adt/longtextdoc/messageclass/`（空尾）、`/rfc/destinations`、`/params/all/` | **404** | 该 profile 未暴露或需对象名（E9/N6/N5） |
| `/sap/bc/adt/classifications`、`/apireleases/meta`、`/runtime/traces/abaptraces/requests`、`/datapreview/cds?...` | **400** | 路径存在但参数缺失/名称口径不同（C12/M1/J2/K3） |
| `/sap/bc/adt/ddic/ddl/elementinfo?path=$node.SATC_AC_RSTIS_DV.display_id` | **200**，164 B 空 `<properties/>` | 同 §3.2 POST 空结果（F3 未命中） |
| `/sap/bc/adt/repository/generators`（Accept `application/atom+xml;type=feed`） | **200**，4,578 B，3 entry | 既有 |
| `.../generators/{uiservice,webapiservice,smbc}/{content,schema,uiconfig}?referencedObject=/sap/bc/adt/bo/behaviordefinitions/z162969_demo1`（9 个 GET） | 全 **200**（content 566/542/996 B，schema 7,638/7,335/13,423 B，uiconfig 4,109/3,990/1,981 B） | 生成器输入正文结构拿到（§8.8） |
| `POST /sap/bc/adt/ddic/ddl/elementinfo`（正文为 ZATC_FINDINGS 源码，9 个 path 候选） | 不带 `$node.` → **400** `ElementInfoBadRequest`；带 `$node.` → **200** 空 164 B | 证实 path 必须以 `$node.` 开头（§8.8） |

### 8.7 对 `abap-atlas-capability-gap.md` 的逐条证据（57 条）

> 图例：**插件证据** = bundle/类里有端点/模板/媒体/关系常量（不等于后端已实现）；**kic 实测** = 本轮只读 GET 得 200/405/406/400/404 之一（结果见 §8.6）。逐条回填表同文附在该文档 §6。

| 差距 ID | 新增证据（端点/参数/媒体 + 来源 bundle/类） | 状态 |
|---|---|---|
| A3 | `core/http/sessions` + `core.http.session.v1–v3+xml`（communication / IHttpSystemConnection） | 插件证据 + kic 406 |
| A8 | `system/users`（communication / LogContentFiltersForConnectivity） | 插件证据 + kic 406 |
| A9 | `core/http/reentranceticket`（destinations / SamlWithReentranceTicketAuthenticationHandler） | 插件证据 |
| A26 | `deletion/check` + `deletion/delete`（compatibility） | 插件证据 + kic 405 |
| A27 | `pak/packages`、`pak/packages/`、`packages`（packages / PackageUriBuilder、plugin.xml） | 插件证据 |
| A28 | `packages/valuehelps/{transportlayers,softwarecomponents,applicationcomponents,translationrelevances,abaplanguageversions}` | 插件证据 + kic 200（2 个） |
| A31 | `pak/packages/` + `vit/wb/object_type/devck/object_name/`（PackageUriBuilder） | 插件证据 |
| A32 | `bopf/{businessobjects,extension/businessobjects,draftObject,nodeProperty,newAttributeBinding,actionExportingParameter}` | 插件证据 |
| B1 | POST `oo/validation/objectname`（参数 `objname,objtype,packagename,description,superClass,behaviorDefinition,template`；AbapClifCheckService）+ `messageclass/validation{?objname,description}` | 插件证据 + kic 405 |
| B2 | `textelements/{programs,classes,functiongroups}`（textelements / plugin.xml） | 插件证据 |
| B6 | relation `categories/check/relations/reporters` | 插件证据 |
| B8 | relation `relations/activation/inactiveobjects/update` + `inactivectsobjects.v1/v2` | 插件证据 |
| C4 | `repository/informationsystem/virtualfolders` + virtualfolders.request/result media + facets 关系 | 插件证据 + kic 405 |
| C5 | `repository/informationsystem/metadata` + `packages/valuehelps/abaplanguageversions` + `ris/facets` + `facets.v1` | 插件证据 + 405 |
| C6 | `navigation/target`（AbapNavigationServices）+ 通用 `vit/wb/object_type/<t>/object_name/<n>` URI 形态 | 插件证据 |
| C7 | `repository/informationsystem/fullnamemapping`（RisWhereUsedMapper） | 插件证据 |
| C8 | `repository/nodepath`（RepositoryTreePathService） | 插件证据 |
| C9 | relations `docu/abap/langu/docu[/query]`、`docu/{bdef,dcl,ddl,ddla,ddlx,srvd}/langu` + `docu.v1+html` | 插件证据 |
| C10 | `objectrelations/components` | 插件证据 |
| C11 | `objectrelations/network` | 插件证据 |
| C12 | `classifications`、`classifications/{0}`、`classifications/api/supportedTypes`（classification / plugin.xml；featuretoggle.ui） | 插件证据 + kic 200/400 |
| C13 | `documentation/ktd/documents/{...}` + `abapsource/abapdoc` + abapdoc.exportjobs/exportresults + `sktdv2` + dita 关系 | 插件证据 |
| C14 | media `aps.common.{actvtdetail,authdetail,restrictionsvh}`、`aps.iam.appcreationtypes`、`auth.{authabaplanguageversion,authcolsearchhelp,authdtelallowed,objfldsearchhelp}` | 插件证据（仅媒体） |
| D5 | `abapsource/typehierarchy` + `typehierachy.result.v1` | 插件证据 + kic 405 |
| D6 | `abapsource/codecompletion/elementinfo?uri`（AdtCodeElementInformationDiscovery） | 插件证据 |
| D7 | `repository/informationsystem/usageSnippets` | 插件证据 + kic 405 |
| D13 | `refactorings?step=evaluate` + `refactorings` genericrefactoring 媒体 + proposal 提供者 ID（qf_rename 等） | 插件证据 |
| D14 | `refactorings`（RefactoringService） | 插件证据 |
| D15 | `abapsource/occurencemarkers` + `occurrencemarkers` 关系 | 插件证据 |
| D16 | `abapsource/codecompletion/{proposal,insertion}` + `codeCompletionProposals.v1–v4` | 插件证据 |
| D17 | `navigation/target` | 插件证据 |
| D20 | `functions/groups/{...}` | 插件证据 |
| E2 | media `ddic.technicalsettings.v1` | 插件证据（仅媒体） |
| E9 | `longtextdoc/messageclass/{...}`、`longtextdoc/codecompletion/templates`、`messageclass/validation`（LongTextSourceService、ShowPreviewForMarkDown） | 插件证据 + kic 404（空尾） |
| F1 | media `ddl.createStatements`、`ddlObjectReferences.v2–v4` | 插件证据（仅媒体） |
| F2 | `ddic/ddl/dependencies/graphdata.*` + relation `categories/ddic/ddl/dependencies/graphdata` + `cds.dependencies.{analysis,objectinfo}.v1` | 插件证据 |
| F3 | `ddic/ddl/elementinfo`（path+5 flags）+ `DdlElementInfoService`/`DdlPathQualificationService` 路径规则（§8.8） | 插件证据 + kic 200 空 |
| F5 | `aunit/dbtestdoubles/cds/*` 关系 + `aunit.dbtestdoubles.cds.*` 媒体 + `aunit.cds.dependencies.*` | 插件证据 |
| F11 | `ddic/ddla/sources` + `cds.annotation.definitions.v1/v2` | 插件证据 |
| F12 | relations `businessservices/servicebinding/bindingtypes/{release,schema,uiconfig}` | 插件证据 |
| F13 | `businessservices/bindings` + `odatav2/{publishjobs,unpublishjobs,feap,fiorielementspreview}` + `odatav4/{publishjobs,unpublishjobs}` + `businessservices/release/{?...}` 模板 | 插件证据 |
| G1 | `enh.enhancementimplementations.v1`、`enh.enhancements.v2/v3`、`enhancements/enho`、`abapsource/enhancements` | 插件证据 |
| G2 | `enh.enhancements.v2/v3`、`enh.enhancementoptions.v2`、`enhancements/enhs`、`enhancements/enhsxs/.+`（plugin.xml） | 插件证据 |
| G4 | `enh.enhoxhb.v3/v4` + `enhancements/enhoxh/.+`（plugin.xml） | 插件证据 |
| G5 | `enh.enhoxhh.v1–v3` + relation `enhancementOptions/enho` | 插件证据 |
| H2 | `cts/transportrequests?targets=true`、`/searchconfiguration`、`/{id}/objectkeys?*` + `cts/transportrequests/valuehelp/{attribute,ctsproject,object,target}` | 插件证据 |
| I1 | relation `atc/relations/variants/referenceVariant` + `atc/relations/results/*` | 插件证据 |
| I2 | `atc.autoqf.{preview,proposal,selection}.v1` + relation `atc/autoquickfix` | 插件证据（媒体/关系） |
| I5 | `coverage.{cope,coveredobjects,measurements}.v1` + `runtime/traces/coverage/results/{statements,bulkstatements}` | 插件证据（媒体/关系） |
| I6 | `abapsource/cleanup/source`（AbapSourceCleanupService） | 插件证据 |
| I7 | relation `categories/abapsource/prettyprinter` + `prettyprintersettings` + `ppsettings.v2–v5` + `ddl.prettyPrinterConfiguration.v1` | 插件证据 |
| J2 | `runtime/traces/abaptraces`（`requests`、`objecttypes/*` 9 值、`processtypes/*` 8 值；profiler / ProfilerUriDiscovery） | 插件证据 |
| J3 | `crosstrace/traces/...` + `crosstrace.*` 媒体 | 插件证据 |
| J4 | `sqlm`（ISqlmDiscovery）+ tools.sqlm 跳转 | 插件证据 |
| J5 | `dlp/logpoints` | 插件证据 |
| K3 | `datapreview/cds` + `ddlSourceName`/`rowNumber` 惯例 | 插件证据 + kic 400（参数口径） |
| M1 | `apireleases/{meta,meta/features,meta/supportedcontracts,apis/...}` + `apirelease.v2–v11` + contract 媒体 | 插件证据 + kic 400（需参数） |

### 8.7.1 130 条之外的新候选（插件里有证据、差距表尚未列）

| 候选 | 端点/证据 | 说明 |
|---|---|---|
| N1 兼容性图 | `/sap/bc/adt/compatibility/graph`（compatibility / GraphProviderFactory） | kic 200，32 KB `compatibility:graph`（含 UI5/ADT 节点）；可支撑 A7 的运行时可探测面 |
| N2 代理 URI 映射 | `/sap/bc/adt/repository/proxyurimappings`（tools.core / ProxyUri） | kic 405（POST）；URI 与代理对象互查 |
| N3 仓库树节点 | `/sap/bc/adt/repository/nodestructure`（RepositoryTreeService） | kic 405；包/对象树节点（A31 的底层候选） |
| N4 类型结构 | `/sap/bc/adt/repository/typestructure`（RepositoryWbTypeService） | 对象类型结构（C3/C5 扩展） |
| N5 参数清单 | `/sap/bc/adt/params/all/` | kic 404；ADT 系统参数清单 |
| N6 RFC 目标清单 | `/sap/bc/adt/rfc/destinations`（RfcDestinationsUriDiscovery） | kic 404；RFC 目标值帮助候选 |
| N7 AQD/ATO | `/sap/bc/adt/ana/aqd/{ddlsource/{object_name}/source/main,ato/settings}` | 分析查询定义（AQD）与 ATO 设置 |
| N8 NHI（HANA 原生接口） | `/sap/bc/adt/nhi/{dbprocedures,deliveryunits,deliveryunitproxies,validation,vendors}` | HDI 交付单元 / 数据库过程 / 供应商校验 |
| N9 SQL 脚本/DB 过程代理 | `/sap/bc/adt/ddic/sqlscripts/validation`、`/ddic/dbprocedureproxies/` | HANA SQLScript 与 DB procedure proxy |
| N10 传输长描述生成动作 | `/sap/bc/adt/ideactions/{objects,runtime}/scts_gen_long_desc[/runs]` | IDE action 执行面（结构像异步 run） |
| N11 通用 feed | `/sap/bc/adt/feeds`（FeedReaderUriDiscovery） | 通用 Atom feed 入口 |
| N12 消息类长文本模板 | `longtextdoc/codecompletion/templates` | LongText 编辑辅助（E9 扩展） |
| N13 DDIC 视图 | `/sap/bc/adt/ddic/views`、`/ddic/views/` | 经典 DDIC 视图对象创建/读取 |
| N14 类型组 | `/sap/bc/adt/ddic/typegroups/...` | TYPE / 类型组 |
| N15 XSLT 转换 | `/sap/bc/adt/xslt/transformations` | XSLT transformation 对象 |
| N16 内存快照 | `/sap/bc/adt/runtime/memory/{snapshots/,snapdelta}` | ABAP Memory Analysis（Eclipse memoryanalysis） |
| N17 AMDP 数据预览 | `/sap/bc/adt/datapreview/amdp`（及 `amdp/amdp`）+ `datapreview.amdp.v1` | AMDP 执行/预览 |
| N18 Web Dynpro（WDY）对象族 | 20+ `/sap/bc/adt/wdy/{applications,views,windows,componentcontrollers,customcontrollers,interfacecontrollers,componentinterfaces,components,applicationconfig,componentconfig,fpm*,interfaceviews,launchconfiguration,search}` | WDA 对象模型（显式缺口，未在 130 条里） |
| N19 ADT Chat / AI 面 | `/sap/bc/adt/atc/findings/itemid/{32hex}/index/...`（chatassistant / ChatAgentsClient）+ `chat.*`/`ai.mark.code.v1+json` 媒体 | Eclipse 内 AI 对话/代码标记；不是开发对象能力 |
| N20 Quickfix 提供者 ID | `quickfixes/proposals/providers/<provider>/quickfixes/<id>`（如 `refactoring/quickfixes/qf_rename`、`testdoubles/.../nf_create_cdstest_fill_testdat`） | 现有 `adt_quickfix` 可直接枚举的提供者命名 |
| N21 FEAP/消费模型 | `businessservices/odatav2/{feap,fiorielementspreview}`、`businessservices/consmodels`、`serviceconsumptionmodel.v4–v6` | 服务消费/预览面（F13 周边） |
| N22 传输日志文件 | `/sap/bc/adt/logs/file/{...}`（transport logs） | 传输日志下载（H4 周边） |

### 8.8 重点未决项推进（本轮新增结论）

1. **F3 `ddic/ddl/elementinfo` 的 path 规则（字节码已完全抽清，kic 仍未命中非空）**：
   - `DdlElementInfoService`：`path`（可多值）+ 5 个布尔；POST 模式（正文为 `text/plain` 的 DDL 源）要求 **path 必须 `$node.` 开头**（kic 9 个候选实测：不带 → 400 `ElementInfoBadRequest`；带 → 200 但空 `<abapsource:properties/>`）；GET 模式（无源）取 `path` 首个元素，若以 `$node` 开头：长度 > 5 时改写为 `"DDDDL_HIERARCHY" + substring(5)`，正好 `$node` → `DDDDL_HIERARCHY`（走请求模板）。
   - `BaseDdlCodeElementInfoService.getPath(parser,resolver,source,offset)`：对光标处 DDL token 做词法扫描（`.` `:` `(` `)=>` `#(` 注释剔除），组装原始路径，`removeDollarProjection` 把 `$projection.` 剥掉，`removeSingleQuotes` 去引号。
   - `DdlPathQualificationService.qualifyPathAndReplaceAliases`：`splitPath` 按**第一个 `.`** 拆 `[alias, ".rest"]`（无 `.` 时 `alias=null, rest="."+path`）；若原始串以 `$node.` 开头直接透传（`getCodeElementInfo` 会把原 path 补回结果）；否则按当前语句查：
     - 关联（association/redefine）：alias 匹配 → `<targetEntityName> + rest`；
     - 数据源（data source）：alias 匹配 → `<dataSourceName> + rest`；无 alias 匹配时对每个数据源追加 `<dataSourceName> + "." + path`（`\u0001.\u0001` 配方）；
     - select-list 别名：匹配 `alias` 的 entry 若其表达式是 `IPathExpression` 且短描述不是 `$parameters.`/`:param` → 用该表达式的短描述继续拆分/限定；
     - 若路径在 association definition 内：`handleAliasOfAssociations`；`redefine association`：`redirectedTargetEntityPath` 或 `dataSourceName + "." + original`；否则原样加入结果；`$projection.x` 的结果是视图自身或扩展视图名 + rest。
   - `DdlHelper.getQualifiedPathNames`：对投影 select list 的每个 entry 以 entry 起偏移调用 qualifyPathAndReplaceAliases（即 Eclipse 实际请求里的 path 来自这套输出）。
   - **仍未决**：kic 用 `ZATC_FINDINGS` 源码测 `$node.SATC_AC_RSTIS_DV.display_id`、`$node.ZATC_FINDINGS.DisplayId`、`$node.DisplayId` 等均为 164 B 空 properties；`$node` 本身返回 7,216 B `DDDDL_HIERARCHY`。说明该后端只对层级/特殊节点返回实体信息，或普通视图的 path 还差一层根命名（如视图名/`$node.<view>` 之外的语法），**不能仅凭请求面落 F3 实现**。
2. **F10 `lhc_*` 生成**：279 bundle 中**没有任何 `lhc` 字面量**；`CreateBehaviorImplementationHandler` → `NewBehaviorClassWizard` 的创建动作只做「`behaviorPool` + `rootEntityRef` + `abapsource:template name="IF_BEHAVIOR_CLASS_GENERATION"`（`property key="Dummy"`，无值）」；`lhc_*` 只可能由服务端在模板/BDEF 状态满足时生成（客户端无二次调用）。kic 同一 BDEF（`Z162969_DEMO1`）只出空骨架；触发条件仍未决（候选：BDEF 含需实现的行为/动作且已激活，或创建后激活、或 BDEF 声明 `implementation type`）。
3. **RAP 生成器（`uiservice`/`webapiservice`/`smbc`）content 正文结构（kic 200 已取）**：
   - `GET /sap/bc/adt/businessservices/generators/uiservice/content?referencedObject=/sap/bc/adt/bo/behaviordefinitions/z162969_demo1` → 566 B JSON：
     ```json
     { "general": { "referenceObjectName": "Z162969_DEMO1", "description": "" },
       "businessObject": { "dataModelEntity": { "cdsName": "", "entityName": "" },
         "behavior": { "implementationType": "Managed", "implementationClass": "", "draftTable": "" } },
       "serviceProjection": { "name": "" },
       "businessService": { "serviceDefinition": { "name": "" },
         "serviceBinding": { "bindingType": "OData V4 - UI" } } }
     ```
   - `webapiservice` 同构，`bindingType` 默认 `"OData V4 - Web API"`（542 B）；`smbc` 为另一套 `businessConfManagement/options/businessObject.{dataModel.table,textTable,singleton,behaviorImplementation}` 结构（996 B）。
   - `/schema`（uiservice 7,638 B / webapiservice 7,335 B / smbc 13,423 B）为 JSON Schema（`$id`：`http://sap.com/schema/rapassistant.json` / `http://sap.com/schema/mbcassistant.json`）；`/uiconfig`（4,109/3,990/1,981 B）带 `sap.adt.*` 标注；content/schema/uiconfig 的媒体类型分别是 `repository.generator.content/schema/uiconfig.v1+json`；生成/预览/校验使用 `generationLink`/`previewLink`/`validationLink`（feed 中给出），并带 `package`/`corrNr`/`transportRequestNumber` 参数（`AbstractABAPGeneratorsMCPTool` 常量），`preview` 参数模板 `{?referencedObject,package,checks*}`。
   - 未验证的是 `POST generation`（未创建对象，遵守只读约束）；后续可作 F13/F10 周边「RAP 服务生成」调研入口。
4. **BDEF `implementationtypevalues`**：discovery relation `http://www.sap.com/adt/categories/bdef/implementationtypevalues`；`NewBdefWizard` 以模板 property `implementation_type`（候选值来自该 named-item 服务）建 BDEF；`BdefValidationService` 也读 `implementation_type`。BDEF 编辑器元素信息/补全查询参数 `uri`、`searchWord`。

### 8.9 本轮现场状态

- 只改文档（本文件 + `abap-atlas-capability-gap.md` §6），未改代码、未创建/删除任何 SAP 对象；kic 仅只读 GET/HEAD。
- 解包/扫描产物在 `%TEMP%\sap-adt-jars\` 与引擎仓 `.research/`（gitignored），未入库。
- 测试保持全绿（见提交说明）。
