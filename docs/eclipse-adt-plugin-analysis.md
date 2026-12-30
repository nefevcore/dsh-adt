# 本机 Eclipse SAP ADT 插件解包分析（F10 / F3 / RAP 线索）— 2026-12-30

> 状态：**分析记录 + F10 创建已落地（2026-12-30 实施）**：`adt_object_write {type:'CLAS', behaviorDefinition}` 已实现（stateless 创建 + `class:category="behaviorPool"` + `class:rootEntityRef`；kic $TMP 正例已验并清零）；`lhc_*` 与 F3 仍为调研。
> 目的：回应风栗 11:22 的要求——解包本机 Eclipse SAP ADT 插件，为两处「需看 Eclipse 实际请求」的卡点找答案：
> ① F10 RAP 处理器骨架（behaviorPool 创建时 behaviorDefinition 的传递方式、`lhc_*` 生成器端点）；
> ② F3 CDS 字段信息（`POST /sap/bc/adt/ddic/ddl/elementinfo?path=…` 的 path 语法）。
> 另记录顺带找到的 RAP 相关端点线索，供后续 B1 剩余参考。
> 厂商 jar 只在 `%TEMP%` 解包（`%TEMP%\sap-adt-jars\`），**未提交进仓库**；本文件只含笔记、证据摘录与结论。

## 0. 结论速览

| 项 | 结论 | 状态 |
|---|---|---|
| **F10 behaviorDefinition 传递方式** | **已解**：不是查询参数，也不是根属性，而是 class 创建 XML 的子元素 **`<class:rootEntityRef adtcore:name="<BDEF>" adtcore:type="BDEF/BDO" adtcore:uri="/sap/bc/adt/bo/behaviordefinitions/<小写>"/>`**（与根属性 `class:category="behaviorPool"` 同时给）。kic 真机 POST `/sap/bc/adt/oo/classes?package=$TMP` → 200，服务器生成 `CLASS … PUBLIC ABSTRACT FINAL FOR BEHAVIOR OF <bdef> .`。 | ✅ 真机验证（临时类已删） |
| **F10 `lhc_*` 生成** | **未完全解**。插件里没有任何 `lhc` 字面量；行为实现创建走 Eclipse 类向导（`NewBehaviorClassWizard`）：`category=behaviorPool` + `rootEntityRef=BDEF` + 在类数据上挂模板 **`abapsource:template name="IF_BEHAVIOR_CLASS_GENERATION"`（property key `Dummy`）**。kic 真机带模板建 $TMP 类（`ZADT_F10_BP3`）仍只生成空骨架、无 `lhc_*`（已删，404）→ 触发条件另在（BDEF 内容/激活状态/后续服务端生成动作），未决。 | ◐ 线索已找到，未复现 |
| **F3 elementinfo 请求形态** | **已确认**：`/sap/bc/adt/ddic/ddl/elementinfo`，`path` 参数（可多值）+ 5 个可选布尔（`getFullTypeFieldInformation` / `getLabelTextsOfDataElementForFields` / `getTargetForAssociation` / `getSecondaryObjects` / `getExtensionViews`）；**POST 模式**（带 `text/plain` DDL 源正文）`path` 必须 `$node` 开头（`DDDDL_HIERARCHY…` → 400 `Path does not start with $node`）；只有**无源 GET 模式**客户端才会把 `$node.<rest>` 改写成 `DDDDL_HIERARCHY<rest>`。 | ✅ 结构性确认 |
| **F3 字段 path 的合格写法** | **仍未成功**：`$node` → 200 返回 `DDDDL_HIERARCHY` 的 elementInfo（7,216 B）；`$node->X` / `$node.0` / `$node.1` / `$node.-1` → 同样回退到 DDDDL_HIERARCHY；`$node.<字段>`（试过 `DisplayId`/`display_id`/`status`/`SalesOrder`/`I_SALESORDERITEM->SalesOrder`/`SATC_AC_RSTIS_DV.display_id` 等）→ 200 但空 `<abapsource:properties/>`。完整合格 path 由客户端 `DdlPathQualificationService` 生成（parser + 别名解析），未完整复刻。 | ◐ 请求面无误，值域未决 |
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
   - 生成的是空骨架（无 `lhc_*`）；「生成处理器/`lhc_*`」仍需后续调研（模板 `IF_BEHAVIOR_CLASS_GENERATION` 已确认但未在 kic 触发，可能与 BDEF 内容/激活有关）。
2. **F3 暂不落**：请求面已确认，但字段 path 未命中；继续解 `DdlPathQualificationService` 或用 Eclipse 实际请求抓包，拿到一个真实非空 `path` 再实现。
3. **新线索可入下一批调研**：RAP 生成器集合端点（kic 有 `uiservice`/`webapiservice`/`smbc`）、BDEF `codecompletion/elementinfo` 与 `implementationtypevalues`、类名校验的 `behaviorDefinition/superClass/template` 参数。

---

## 6. 未决清单

| 未决项 | 现状 | 下一步 |
|---|---|---|
| `lhc_*` 本地处理器类生成 | 客户端无 `lhc` 字面量；模板 `IF_BEHAVIOR_CLASS_GENERATION` 已找到但带模板建类仍无 `lhc_*` | 换一个含未实现方法/动作的 BDEF、或激活后再看；或解码 BDEF 编辑器“生成行为实现”动作的服务端请求 |
| F3 字段级 `path` | 请求形态确认；字段路径均为空 properties | 反编译 `DdlPathQualificationService.qualifyPathAndReplaceAliases` 的产出字符串，或抓 Eclipse 实际请求 |
| RAP 对象生成器生成动作 | 集合/链接已知，content 需 `referencedObject`；生成 POST 未试 | 取一个 `referencedObject`（如 DDLS）走 schema/content/preview 流程 |
| BDEF implementationtypevalues / template 流程 | 关系名已知，未调用 | 按 nameditem 模板取实现类型值，尝试带 `implementation_type` 模板建 BDEF |

---

## 7. 现场状态

- 本机解包目录：`%TEMP%\sap-adt-jars\`（临时；未入库）；分析脚本在 `.research/`（gitignored）。
- kic 临时对象：`ZADT_F10_BP2`、`ZADT_F10_BP3` 已删除（GET 404 确认）；未改其它任何 SAP 对象。
- 引擎仓：本轮仅新增本文件（docs-only 提交），未动代码，测试保持 492 绿。
