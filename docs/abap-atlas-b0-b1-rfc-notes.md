# ③b 实施记录：B0 已交付 / B1 探测 / RFC·Dynpro 调研（2026-12-30）

> 承接 `docs/abap-atlas-capability-gap.md`（③a）。本文件记录第一批 B0 的落地与真机结果、B1 资源探测结果，以及按风栗指示对 BBA 项目 RFC 工具的只读调研。本地提交，不 push。

## 1. 实证环境

- 目的地：`deloitte-kic`，配置在引擎仓 `.dsh-abap-adt/destinations.yaml`：
  `https://180.167.68.213:44304`，client `100`，user `168013`，`strictSSL: false`，`profile: dev`，密码引用 `ADT_DELOITTE_KIC_PASSWORD`（值在 `~/.dsh/.credentials.yaml`，不入库）。
- 连接实测：`/sap/bc/adt/core/discovery` 可达（无服务索引/0 services，属该后端受限 profile；ping 仍 ok），`systemInfo` 返回 `S4C / 100 / 168013`，release 未暴露。
- 注意：该后端 discovery 不列服务（serviceCount=0），所以 `adt_call` 的 discovery 白名单模式不适用；当前 `adt_call` 采取 **路径前缀 + 只读 GET + 受控路径拒绝** 的收口方式。

## 2. B0 已交付（提交 `9b40e73`）

工具目录 37 → 41；新增 4 个只读工具；`adt_object_read/adt_activate/adt_atc_runs/adt_object_types` 扩展。全部有 mock 单测（`packages/adt-core/test/b0.test.ts`）与真机实测。

真机实测（2026-12-30，`deloitte-kic`，assembled tools 直接调用）：

| 报告项 | 工具/形态 | 真机返回 |
|---|---|---|
| B8 | `adt_activate {}`（无 objects） | HTTP 200，返回 11 个未激活对象，首条 `Z_168013_DTEL (DTEL/DE)`；即激活 oracle |
| C9 | `adt_keyword_doc {query:'SELECT'}` | HTTP 200，`ABAP Help`，正文 2634 字符（`query=` 参数形式；`dcl/ddl` 家族 GET 405 → 客户端自动重试 POST，服务按版本可用性如实回答） |
| I7 | `adt_format {source}` | HTTP 200；`changed=true`，5 行 → 5 行，`WRITE:lv_b.` 被缩进为 `  WRITE:lv_b.`；POST `/abapsource/prettyprinter` text/plain |
| D4 | `adt_object_read {part:'outline'}` | 本地解析器返回声明符号+行号（`ZCL_DEMO` 首符号 `CLASS ZCL_DEMO line 1`；支持链式 DATA/TYPES 与 BEGIN OF 结构名） |
| D6 | `adt_element_info` 位置形式 | POST `/abapsource/codecompletion/elementinfo?uri=…#start=8,12` + 源码 body → `IV_A (CLAS/OOP)`，`abapType=TYPE I, paramType=importing` |
| D6 | `adt_element_info {fullName:'SFLIGHT.CARRID'}` | **该后端支持 fullname**：返回 `carrid (TABL/DTF)`，key/dataElement `s_carr_id`/char/000003/四档标签（比 atlas 7.50 记录更强） |
| F4 | `adt_object_types {type:'DDLS', …}` | 修复了 `validateCreation` 对 `DDLS/DF` 归一化后仍落到 CLAS 端点的缺陷；POST `/ddic/ddl/validation` 返回 `SEVERITY=OK` |
| I1 | `adt_atc_runs {variants:true}` | GET `/atc/variants` HTTP 200，`totalItemCount=0`（该后端/用户下变体为空，属合法空答案） |
| D1 | `adt_object_read {part:'meta'}` | 返回 `ZCL_DEMO` 元数据：type CLAS/OC、responsible 193300、language ZH、abapLanguageVersion X、version active、created/changed 时间等 |
| D3 | `adt_object_read {version:'active'}` | `versionLabel=active`，读到 active 源码 22 行 |
| D3 | `adt_object_read {version:'00001'}`（历史版本 id） | 该后端 `…/versions` 与 `…/source/main/versions` 对本对象均 404 → 现改为明确错误（版本历史不可用），不会伪装成功 |
| A4 | `adt_call {path:'/sap/bc/adt/activation/inactiveobjects'}` | HTTP 200，1582 字节，`application/xml`；只读 GET；`datapreview` / `$batch` 被拒 |

测试：`pnpm test` 472/472 通过（新增 b0 用例 11 条）；README `tests-472` 徽章已更新；`docs_catalog` 的 37→41 文档同步门全绿。

### B0 遗留（明确未做）

- **B2 文本元素写（8.16）**：读侧已有（`adt_object_read {part:'textelements'}`）；写侧 PUT 报文（headings 语法差异、`corrNr`、读回校验）尚未在真机验证，本批刻意未开放，留给下一批（避免未验证写链）。
- **A4 discovery 校验**：因 deloitte-kic discovery 服务索引为空，当前未做 E_NOT_ADVERTISED 拒绝，仅做路径/只读/受控路径收口；若要按 atlas 严格 discovery 校验，需要为「无 discovery 索引的后端」设计旁路（默认拒绝会导致该后端完全不可用）。

## 3. B1（RAP 闭环）资源探测（只读，未实现）

对 `deloitte-kic`（S4C，8.16 级对象模型）的只读探测：

- `GET /sap/bc/adt/businessservices/bindings/bindingtypes` → **200**，6 行 namedItem（F12 可直接实现，`adt_cds`/新只读工具或并入 `adt_object_types`）。
- `GET /sap/bc/adt/bo/behaviordefinitions/validation` → **405 GET**（POST-only）；GET 集合 `/bo/behaviordefinitions` 返回 `uriMappingError`（需要对象名），说明 F9 的 BDEF validation/BO 结构需要按对象文档资源实现（POST validation，读 BO 结构走 `/bo/behaviordefinitions/<name>` 对应媒体类型）。
- `GET /sap/bc/adt/ddic/ddla/sources/<name>` → **406**（需要 DDLA 专用 Accept 媒体类型），说明 F11 的 DDLA 读可做，但要补对象类型媒体类型/typeregistry。
- `GET /sap/bc/adt/ddic/ddl/sources/zatc_findings` → **406**（同样需要 DDLS 专用媒体类型；现有 DDLS 源码 CRUD 走的是对应媒体类型，复用即可）。

建议下一批（B1-1，纯只读、风险低）：F12 binding types、F11 DDLA 读、F9 BDEF validation/BO 结构与 F2/F3 CDS 依赖/字段信息；再下一批（B1-2）：SRVB 创建/发布/撤销（写策略门禁 + 真机需谨慎，先做 dry/校验路径）。

## 4. RFC / Dynpro 调研（按风栗指示，只读）

### 4.1 BBA 项目现状（SideProject-10-BBA）

- 位置：`C:\Users\xiaofeng\Documents\Dev\WorkDev\abap\connect\SideProject-10-BBA`（本会话沙箱外，经 `..\abap\connect\SideProject-10-BBA` 相对路径只读访问）。
- 昨晚（2026-12-29）新增的 RFC 工具是：
  - `tools/sap/adt_rfc.py`（薄封装）
  - `sandbox/adt_rfc_tools/`（ABAP 侧函数组 `ZADT_RFC_TOOLS`，`$TMP` 本地对象，不传输）：
    - `Z_ADT_ABAP_RUN`：把一段 ABAP（无 REPORT 行）放进临时程序执行并返回输出/编译诊断；
    - `Z_ADT_OBJECT_DELETE`：无对话删除 CLAS/INTF/PROG/INCL/FUGR/FUNC/MSAG/TABL/DTEL/DOMA/VIEW（默认 dry-run，非 `$` 包必须给请求号）；
    - `Z_ADT_OBJECT_ACTIVATE`：激活单个 DDIC 对象（走 `DDIF_*_ACTIVATE`）。
  - 设计要点：FM 不抛经典异常（pyrfc 下拿不到 EXPORTING），统一 `EV_STATUS` + `ET_MESSAGES`；安装脚本 `install.py` 走 `RS_FUNCTION_POOL_INSERT` + `RS_FUNCTIONMODULE_INSERT`；README 记录了 740 的踩坑（DDIC 类型限制、`NEW_SOURCE` 只放函数体、`PROGRAM_TYPE`、Open SQL `@DATA`、TADIR 缺失等）。
- **结论：BBA 现有 RFC 工具不是 Dynpro 工具**，它补的是 NW 7.40 上 ADT 缺的「跑 ABAP / 删对象 / 激活 DDIC」；没有任何屏幕/CUA/SmartForm 的 FM 或调用封装。
- BBA 的 `adt-rfc-bridge`（Python + PyRFC）是已有引擎仓 `bridge.ts` 的协议参考；引擎仓已用 Node `open-rfc` 在进程内托管 bridge，已知限制不变：SADT_REST_RFC_ENDPOINT 每次调用独立会话 → **activation 可能 200 但 no-op（工具层已硬拒）**、debugger 不可用（已硬拒）。

### 4.2 Dynpro 走 RFC 的可落地路径（建议，未动手）

1. **ABAP 侧（新增，需真机安装与安全评审）**：沿用 `ZADT_RFC_TOOLS` 模式新增 FMs，而非在引擎里直接跑任意 ABAP：
   - `Z_ADT_DYNPRO_READ`（程序 + 屏幕号 → 字段清单/流程逻辑/属性）——系统内调用 `RPY_DYNPRO_READ`（或 `RPY_DYNPRO_...` 系列标准内部 FM；需在目标版本核对是否存在及是否远程可用）；
   - `Z_ADT_DYNPRO_WRITE` / `Z_ADT_DYNPRO_DELETE`（先读后写、生成头/字段/流程表并写回）；
   - CUA（GUI Status/Title）可共用 `RS_CUA_INTERFACE` 系列，SmartForm/Style 走 `SSF_*` / `SSF_FUNCTION_MODULE_NAME` 相关 FM（需逐版本核对）。
2. **引擎仓**：在 `BridgeManager`（open-rfc）之上加一层「通用 RFC FM 调用」能力，只对 bridge 目的地开放、按 FM 白名单调用（先只允许 `ZADT_RFC_TOOLS` 下的白名单 FM），输出与现有 `adt_*` 一致的结构化结果与错误；**不要**用任意 `Z_ADT_ABAP_RUN` 暴露给 agent 直接执行（代码执行权限/审计风险）。
3. **验证前提**：需要在目标系统（如 BBA DEV D01 或 deloitte-kic）安装 `ZADT_RFC_TOOLS` + 新 Dynpro FMs；BBA 的 `ZADT_RFC_TOOLS` 只确认装在 BBA DEV，deloitte-kic 未安装。建议先在 BBA DEV 用只读 `Z_ADT_DYNPRO_READ` 验证，再决定是否在引擎仓实现工具。

### 4.3 本批未做 RFC 改动的原因

- 引擎仓当前无「通用 RFC FM 调用」面，BBA 工具是 Python + PyRFC 且只面向 BBA DEV；直接移植到 Node/open-rfc 需要真机与安装动作（写客户系统 `$TMP` 对象），超出 B0 低风险范围；按「先只读调研再决定」执行。

## 5. 下一步建议（优先级）

1. **B1-1（纯只读）**：F12 binding types、F11 DDLA 读、F9 BDEF validation/BO 结构、F2/F3 CDS 依赖/字段信息；全部可在 deloitte-kic 真机验证。
2. **B2 文本元素写**：先在 deloitte-kic 用 `$TMP` 程序验证 PUT 报文与读回，再开放到 `adt_object_write`。
3. **RFC/Dynpro**：先做「引擎仓 bridge 通用 FM 调用（白名单）」+ BBA DEV 只读验证，再在 BBA 项目补 Dynpro FMs（或评估已有 SAP 标准远程 FM 是否可直接调）；涉及客户系统安装与写操作，先与风栗确认目标系统与回滚方案。
4. **A4 discovery 校验**：为无 discovery 索引的后端设计显式能力声明（如目的地配置 `discoveryMode: none`）后再上 E_NOT_ADVERTISED 拒绝。
