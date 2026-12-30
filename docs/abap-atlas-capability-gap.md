# abap-atlas 能力矩阵差距表（③a 调研）

> 调研日期：2026-12-30
> 范围：**只做调研，不实现**；本文件只记录差距与实现路径，供 ③b 排期。
> 引擎仓基线：`1558148`（`chore(release): commit 0.13.0 release tree + fix publish workflow OIDC`），当前注册 **37 个 `adt_*` 工具**。
> 对照对象：`rogerix4/abap-atlas` v1.0.0（本地快照 `f34d008`，2026-12-11 推送；当前 `docs/CAPABILITY.zh-CN.md` 共 130 条能力 A1–M1）。

---

## 0. 资料、证据边界与口径

### 0.1 找到的本地资料

| 资料 | 位置 | 用途 |
|---|---|---|
| 12-03 调研报告 `abap-atlas_lessons.md` | 引擎仓 `.research/abap-atlas_lessons.md`（已找到；正文带 12-12 增量注记） | 能力面对照、协议事实 (a)–(t)、不建议跟进的结论 |
| 12-12 源码级补充（`abap-atlas_source_lessons.md`） | 引擎仓 `.research/abap-atlas_source_lessons.md` | 公开源码边界、错误契约、宿主层/工程闸门对照、协议事实 (u)–(ag) |
| 12-03 atlas 能力清单快照 | 引擎仓 `.research/abap-atlas-capability-zh.md` | 12-03 版本对照底稿 |
| atlas v1.0.0 源码/文档快照 | 引擎仓 `.research/repos/abap-atlas/`（`git log -1` = `f34d008 abap-atlas 1.0.0`） | 本次主对照：`docs/CAPABILITY.zh-CN.md`、`docs/DIAGRAMS.zh-CN.md`、`docs/ARCHITECTURE.zh-CN.md`、`docs/RELEASE-PROFILE.zh-CN.md`、`README.zh-CN.md` |

> `.research/` 在 `.gitignore` 中，是本地调研材料，不入库；本报告把结论落进 `docs/`，但引用路径仍写 `.research/...` 便于回查。

### 0.2 atlas 公开源码的边界（不要把文档写成源码）

- **已公开**：Node 薄宿主层（`src/` 11 个 TS 文件：CLI、配置、入站鉴权、Streamable HTTP、出站 HTTP 代理、日志、与内核 IPC、MCP 适配），以及 `gates/`、`scripts/`、CI/发布工作流和全部文档。
- **未公开**：原生内核（Rust 预编译二进制 `src/native/<platform>/atlas-server.single[.exe]`）——工具目录、ADT 协议调用、策略求值、执行、加密凭据存储、**in-system ABAP bridge 的 ABAP 代码**均只存在于二进制里，没有可读源码。
- 本次**没有运行 atlas 二进制**，也没有从二进制提取嵌入内容。因此下文所有 atlas 能力均来自其文档声明（含 7.50 / 8.16 实测表、15 章验证状态），不声称读过 atlas 的内核实现。
- 版本口径：README 写 **67 工具 / 206 actions**；12-03 lessons 记的是 65/208，属于两版文档漂移。以当前 v1.0.0 文档为准。
- `docs/RELEASE-PROFILE.zh-CN.md` 说明公开试用版按风险收窄了若干章节（包、CDS/RAP 数据模型、RAP 与服务、增强、传输请求、GUI 状态与标题、SmartForm/Smart Style、事务码）；矩阵仍完整记录设计能力。**下表按完整矩阵对照**，并把这些受发布开关影响的章节标为「atlas 文档声明」。

### 0.3 我方基线（37 个 `adt_*` 工具的能力面）

当前 37 个工具（`docs/tool-reference.md`，计数由 `test/agent_extras.test.ts` 锁定）：

- **系统/连接（7）**：`adt_list_destinations`、`adt_list_gui_connections`、`adt_create_destination`、`adt_system_info`、`adt_ping`、`adt_permissions`、`adt_selfcheck`
- **搜索与浏览（2）**：`adt_search`、`adt_where_used`
- **创建侧发现（1）**：`adt_object_types`
- **对象 CRUD（4）**：`adt_object_read`、`adt_object_write`、`adt_object_edit`、`adt_object_delete`
- **激活与语法（2）**：`adt_check`、`adt_activate`
- **测试/ATC/自动修正（5）**：`adt_run_unit_tests`、`adt_run_atc`、`adt_atc_runs`、`adt_quickfix`、`adt_atc_exemption`
- **传输与版本（4）**：`adt_object_versions`、`adt_transports`、`adt_version_diff`、`adt_transport_diff`
- **锁（2）**：`adt_lock_info`、`adt_unlock_all`
- **批量/导出/门禁（4）**：`adt_batch`、`adt_export_objects`、`adt_local_check`、`adt_release_gate`
- **执行/错误分析/协变/数据/调试（6）**：`adt_execute`、`adt_dumps`、`adt_gateway_errors`、`adt_cochange`、`adt_data_preview`、`adt_debug`（注：`adt_selfcheck` 已归入系统/连接组，37 个不重复计数）
- **对象类型矩阵（`src/typeregistry.ts`）**：已有源码/结构化读写的类型包括 `DOMA`、`DTEL`、`STRU`、`TABL`、`TTYP`、`DDLS`、`DCLS`、`DDLX`、`PROG`、`INCL`、`CLAS`、`INTF`、`FUNC`、`BDEF`、`SRVD`、`MSAG`、`DEVC`；`SRVB` 仍是 P3 planned，`ENQU`/`VIEW`/`SHLP`/`TYPE`/`INDX`/`DRAS..DTEB` 是 P4 planned/unverified/SE11-only。
- **我们的强项（atlas 明确不做或更弱）**：调试器（`adt_debug` 九动作）、`adt_execute`、`adt_quickfix` 的 apply 阶段、ATC 豁免申请、协议级 `adt_batch`、导出 + 离线 abaplint（`adt_local_check`）、`adt_release_gate`、SQL 编译器/聚合降级、GUI 连接导入与探测、`adt_selfcheck` 只读能力巡检、敏感表读侧治理、只读工作台。
- **我们没有的现有机制**：没有 atlas 那样的**服务端 in-system ABAP bridge**。本仓的 `bridge`（`docs/rfc-bridge-destination-plan.md`）是 **ADT-over-RFC 传输层**（把 HTTP 请求经 `SADT_REST_RFC_ENDPOINT` 走 RFC），不是部署到 `$TMP` 的 ABAP 函数组，不能做 ADT 没有资源的对象能力。

### 0.4 表内口径

| 列 | 含义 |
|---|---|
| **atlas 里有啥** | atlas 的能力 ID（A1–M1）、工具/action、ADT 集合、7.50/8.16 层（ADT / Bridge / ADT+Bridge / ADT+MCP） |
| **我方现状** | 现有 37 个 `adt_*` 工具能否覆盖；✅ 已有 / ◐ 部分 / ❌ 无 |
| **ADT REST 可行性** | ✅ 原生可做 / ◐ 版本受限或需客户端封装 / ❌ ADT 无资源（只能桥或不做） |
| **工作量** | **S** = 单个工具的小扩展或只读端点，约一次提交/小时级；**M** = 跨工具或需新工具/协议封装，数小时到 1 天；**L** = 跨层（含新增 in-system bridge/ABAP 代码、部署与真机验证）或数天级 |
| **依赖** | 「无（纯 ADT）」= 不需要新桥；「RFC 传输桥（现有）」= 仅走现有 `bridge` 配置；「需新增 in-system ABAP bridge」= 需部署 `$TMP` 函数组/ABAP 模块（atlas 的 Bridge 路线）；「真机」= 需要 8.16/7.50 实测确认 |

> 工作量是**在引擎仓内实现并含基本测试/验证的相对量级**，不是承诺排期；未计真机账号与后端差异造成的返工。

> 2026-12-30 补：本表新增「Eclipse 插件证据」回填见 **§6**（来源：本机两处 SAP ADT 插件集的 279 个最新 bundle 常量抽取 + kic 只读实测，明细在 `docs/eclipse-adt-plugin-analysis.md` §8）。§3 行内不逐格改标记，以 §6 汇总为准。

---

## 1. 结论摘要（给 ③b 排期）

### 1.1 一句话结论

- **最大差距集中在「经典 GUI 资产」**（Dynpro、GUI Status/Title、SmartForm/Smart Style、事务码）和**增强（ENHS/ENHO）**：这些在 atlas 中要么 **ADT 无任何资源**，要么 **7.50 需 bridge**；atlas 之所以能做，是因为它内置了一套部署到客户系统 `$TMP` 的 ABAP bridge。我们现有 RFC bridge 只是传输层，**不能复用**。
- **RAP 是纯 ADT 性价比最高的缺口**：我们已有 `DDLS/DCLS/DDLX/SRVD/BDEF` 源码 CRUD 与 `SRVB` 的矩阵占位（P3 planned），缺的是 RAP 的「验证/BO 结构/处理器骨架/服务绑定发布」等 **ADT REST 原生可做**（8.16）的闭环。
- **大量长尾只读能力纯 ADT 即可补**（未激活清单、ABAP 关键字文档、美化器、outline、元素信息、CDS 验证、ATC 变体清单、版本内容、包树等），无需桥、代价 S–M。

### 1.2 建议的 ③b 分批（不动实现，仅排序建议）

| 批次 | 内容 | 依赖 | 量级 |
|---|---|---|---|
| **B0 先做（纯 ADT、便宜、高频）** | `adt_activate` 无 objects 返回未激活清单（B8）；`adt_keyword_doc`（C9）；美化器（I7，`adt_object_edit/write {pretty:true}`）；`adt_object_read {part:outline}`（D4）；元素信息（D6）；DDLS 验证（F4）；ATC 变体清单（I1）；文本元素写（B2，8.16）；`adt_call` 只读 GET（A4）；`adt_object_meta`（D1）；版本内容读取（D3） | 无 | S × 10 左右 |
| **B1 RAP 闭环（纯 ADT，8.16）** | BDEF 验证 + BO 结构读取（F9 补全）；RAP handler 骨架（F10）；DDLA 读取（F11）；SRVB types（F12）；SRVB create/publish/unpublish（F13）及 gateway 行清理；CDS 依赖/字段信息（F2/F3） | 无（7.50 无 RAP 对象模型） | S–M |
| **B2 开发流补全（纯 ADT）** | 传输 create/check/arm（H2/H3）；类方法声明 CRUD（D19）；重命名重构与迁包 preview（D13/D14）；AFF 文件集（D9–D11）；包约定/约束/树（A28/A31）；覆盖率（I5）；源码清理（I6）；运输/跟踪/SQLM/日志点（J2–J6，按需）；Cloud 契约（M1） | 无 | M |
| **B3 增强 ENHS/ENHO（8.16 可纯 ADT；7.50 要桥）** | 先做 8.16 的 `enhancements/enhsxs`、`enhsxsb`、`enhoxhb`、`enhoxhh` 的读/列表/改/删；7.50 不承诺；文档本身对「写走 ADT 还是 bridge」有口径冲突，落地前必须真机验证 | 8.16 无；7.50 需新增 in-system ABAP bridge | M–L |
| **B4 经典 GUI 资产（需先决策）** | Dynpro 屏幕（L1）、GUI 状态/标题（L2/L3）、SmartForm/Smart Style（L4/L5）、事务码（L6）、搜索帮助写（E8）：**全部 ADT 无资源**，atlas 走 in-system bridge | **需新增 in-system ABAP bridge**（独立 ADR/安全评审） | L（或先做桥框架） |
| **C 暂不做/不追** | 搜索帮助、BOPF、独立 HTTP MCP/JWT/CORS、JSONL 审计台账（宿主已有日志面）、把 atlas 的 Rust 内核/二进制分发方式搬过来；atlas 的 7.50 桥补位整体不复制 | — | — |

### 1.3 关键判断

1. **不要直接照搬 atlas 的全部能力面**：atlas 的 12 章（Bridge 章节）把「客户系统内装 ABAP」作为默认前提；我们的产品定位是零服务端安装、MIT 可审计。是否为了 Dynpro/CUA/SmartForm/事务码/7.50 增强而部署 `$TMP` 函数组，是产品架构决策，不是一个 ③b 小改动。
2. **atlas 文档内部有口径冲突**：第 7 章 G1–G5 的版本表多处标 `ADT ✅`，但同节项目符号又写「建/改/删答在 bridge 模块（`ENHIMPL.CREATE` / `ENHANCEMENT.DELETE`）」；G3 7.50 行同时出现 `删除 ADT ✅ / Bridge ✅`。因此 ENHO 的「哪些动作纯 ADT 可做」**必须真机复核**，不能直接拿版本表当实现依据。
3. **atlas 的源码公开度不改变结论**：公开的是宿主层 TS；ADT 内核与 bridge ABAP 代码未公开。可借鉴的是错误契约、discovery 校验、回读/激活 oracle、配置拒绝、闸门等机制（12-12 报告已列），不是能力实现代码。
4. **我们的差异化面应保持**：调试器、执行、quickfix apply、ATC 豁免、`$batch`、导出/离线检查/门禁、SQL 编译器与读侧治理，atlas 明确不做或不如我们。

---

## 2. 重点能力详析

### 2.1 Enhancement / ENHS / ENHO（atlas G1–G5）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| G1 | BAdI 定义（ENHS） | `adt_enhancement` `badi_definition_list/create/update/delete`；集合 `enhancements/enhsxsb`；8.16 建读改删 ADT，7.50 读 ADT/建改删 Bridge；接口带 EXPORTING/RETURNING 时必须 single-use；update = 删+建 | ❌ 无 ENHS 工具/类型 | 8.16 ✅；7.50 部分 ✅（读）/ 写需桥 | 8.16 加 `adt_enhancement`（或并入新 `adt_object_*` 矩阵行）走 `enhancements/enhsxsb`；7.50 需 in-system bridge（增强框架） | L（全套）；只做 8.16 读/列可 M | 8.16 无；7.50 需新增 in-system ABAP bridge | 文档称 `enhsxsb/validation` 存在但 0 GET/0 POST，无独立校验动作；SE19 经典 BAdI 实现无 ADT 集合，不在其中 |
| G2 | 增强点（ENHS） | `adt_enhancement` `spot_list/get/create/update/delete`；`enhancements/enhsxs`；8.16 建读删 ADT，7.50 建改删 Bridge；删除只对空点生效；`spot_list` 7.50 404 | ❌ 无 | 8.16 ✅；7.50 读/列受限、写需桥 | 同上；8.16 走 `enhancements/enhsxs`，7.50 走增强框架 bridge；列表/详情可先做 8.16 ADT 只读 | L（全套）；只读 M | 同上 | 7.50 `spot_get` 对 HOOK_DEF 类点被 500 拒 |
| G3 | 增强点内容守卫（删除） | 删点前读该点 BAdI 定义清单，非空即拒绝并点名；删实现/删点在 8.16 与 7.50 分别答在框架/ bridge（文档口径有冲突） | ❌ 无（与 G1/G2 同批） | 与 G1/G2 同 | 在 `spot_delete`/`implementation_delete` 先查定义清单，再删；输出 `deleted`/`gone` 自证 | M（随 G1/G2） | 随 G1/G2 | 删除顺序：先实现→再定义→最后点 |
| G4 | BAdI 实现（ENHO） | `adt_enhancement` `implementation_list/get/create/update/delete`；7.50 `enhoxh`，8.16 `enhoxhb`；接口实现类由创建生成；`implementation_update` 改 active/绑定类；删除以模块 `exists` 判定 | ❌ 无 | 8.16 ✅（文档表）；7.50 读 ADT ✅、创建需桥（文档表与项目符号有冲突） | 8.16 走 `enhancements/enhoxhb`；7.50 走增强框架 bridge；实现类生成/绑定类需处理 `active` 切换语义 | L（全套）；8.16 读/列表 M | 8.16 无；7.50 需 in-system bridge | 文档写「两版 create/update/delete 都答在 `ENHIMPL.CREATE`/`ENHIMPL.UPDATE`/`ENHANCEMENT.DELETE`」——落地前真机实测哪些是 ADT |
| G5 | 隐式增强钩子（ENHO） | `adt_enhancement` `hook_options_list/source_get/source_save` + `implementation_create`（program+option+source）；7.50 `enhoxhh` 不存在，桥走增强框架；8.16 `hook_options`/`source_get` ADT | ❌ 无 | 8.16 ✅（读/选项）；7.50 ❌ 需桥 | 8.16 走 `enhancements/enhoxhh` 读选项/主体；7.50 用增强框架 bridge；写入需处理 `ENHANCEMENT <id>. ... ENDENHANCEMENT.` 包装 | L | 8.16 无；7.50 需 in-system bridge | 文档根元素必须是 `{http://www.sap.com/adt/enhancements/enho}enhancement`；7.50 无 `hook_options`，需调用方给 option 或报错引导 |

**ENHS/ENHO 结论**：
- 纯 ADT 能拿到的最有价值子集是 **8.16 上的列表/读取/部分修改**（G1/G2/G4/G5），可支撑「读增强点/BAdI 实现、解释代码」；完整 CRUD 与 7.50 必须引入 in-system bridge。
- 若 ③b 决定不引入 in-system bridge，则 ENHS/ENHO 只能做 **8.16 只读 + 矩阵行占位（P 计划）**，并在错误文案里指向 SE18/SE19/SE24。不要在 7.50 上做成半可用。

### 2.2 经典 Dynpro 屏幕（atlas L1）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| L1 | 经典屏幕（DYNP） | `adt_screen` `list/read/create/update/delete`；层 **Bridge（7.50 & 8.16）**；屏幕字段类型受域 `SCRNTYPE` 十种限制（TEXT/TEMPLATE/RADIO/CHECK/FRAME/FRAME_TMPL/PUSH/PUSH_TMPL/INFOBUTTON/OKCODE）；`create/update` 后激活；字段名/流程逻辑整屏读写；不接受 `transportRequest`（随程序请求）；8.16 清单可走数据预览 | ❌ 无（`docs/dev-workflow.md` 已写明：经典 Dynpro 不走 ADT REST，SE51/选择屏幕/ALV 替代） | ❌ 任何版本无 ADT 集合 | 需新增 in-system ABAP bridge（调用屏幕 in-system API，写/读/删并激活），上层再封装 `adt_screen`（并入 `adt_object_*` 矩阵行 `DYNP`）；或维持现状，引导 SE51 | L（桥框架 + 工具）；若已有桥则 M | **需新增 in-system ABAP bridge**；真机 | 屏幕清单 7.50 也要 in-system API；8.16 清单可数据预览；写入答复带 `VERSION` facet，未激活时保留 `nextAction` |
**结论**：在当前「零服务端安装」定位下，**不进入 ③b**；如果业务确实要经典屏幕，先单独立项「服务端 bridge」的架构与安全评审。纯代码替代（选择屏幕/ALV）继续作为 agent 默认建议。

### 2.3 GUI Status 与 GUI Title（atlas L2–L3）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| L2 | GUI 状态（CUA） | `adt_gui_status` `list/read/create/update/delete/copy/function_read/function_delete`；层 **Bridge（两版）**；支持功能码追踪（赋值/工具栏/热键/文本）与整条删除；同程序复制是追加状态、跨程序是整份替换；写后程序可能 `INACTIVE`，需 `adt_object_activate type=CUAD` | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system ABAP bridge；上层封装 `adt_gui_status` 或并入对象矩阵 `CUAD`；激活语义接到 `adt_activate`（需支持 CUAD 类型） | L（桥 + 工具） | **需新增 in-system ABAP bridge** | 无 ADT 资源；atlas 明确两版都是 `ADT ➖ / Bridge ✅`；读操作不问系统、少一轮往返是其性能设计 |
| L3 | GUI 标题（CUA） | `adt_gui_title` `list/read/create/update/delete`；层 **Bridge（两版）**；与状态共用 CUA 读写模块，同样经 `adt_object_activate type=CUAD` | ❌ 无 | ❌ 无 ADT 集合 | 同 L2，共用同一个 CUA bridge 模块；`adt_activate` 增加 CUAD 激活入口 | M（随 L2 桥） | **需新增 in-system ABAP bridge** | 不存在标题返回 subrc 4 是干净答复而非错误 |

### 2.4 SmartForms 与 Smart Style（atlas L4–L5）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| L4 | SmartForm（SSFO） | `adt_smartform` `function_module_get/xml_get/activate/save/delete` + `adt_object_activate type=SSFO`；层 **Bridge（两版）**；`xml_get` 分页取 Form Builder XML；`save` 从 XML 建 `$TMP` 表单；无 ADT 激活资源；`adt_object_read/delete type=SSFO` 等价走桥 | ❌ 无（类型矩阵无 SSFO） | ❌ 无 ADT 集合/激活资源 | 需 in-system ABAP bridge（SmartForm 读写 API）；上层加 SSFO 矩阵行/工具；`adt_object_activate` 增加 SSFO 单列语义（未激活表单没有可生成激活版，直说） | L | **需新增 in-system ABAP bridge** | 读取不存在表单也答一份文档（`xmlSubrc` 2 / `fmSubrc` 1），工具需转成拒绝；两版都经 in-system API |
| L5 | Smart Style（SSST） | `adt_smartform` `style_get/style_save/style_delete`（+ style_activate）；层 **Bridge（两版）**；asXML（抬头/段落/字符串/制表位），默认非活动版，`activate:true` 写后激活 | ❌ 无 | ❌ 无 ADT 集合 | 与 L4 共用 bridge 的 SmartForm/Style 模块；加 SSST 类型 | M（随 L4 桥） | **需新增 in-system ABAP bridge** | 两版都无 ADT 资源；写删需 `overwrite` 语义 |

### 2.5 RAP 与服务（atlas F2–F13）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| F2 | CDS 依赖图 | `adt_cds dependencies_get`；`ddic/ddl/dependencies`；两版 ADT（8.16 带 `dbExists`/`acState`） | ❌ 无 | ✅ 两版 ADT | 新增只读 action（并入对象读取或新 `adt_cds` 工具），走 `/ddic/ddl/dependencies`；解析 depth/direct/associations | S–M | 无（纯 ADT） | 8.16 的 `RELATED_OBJECTS_TREE` 节点不算依赖 |
| F3 | CDS 字段信息 | `adt_cds element_get`；`ddic/ddl/elementinfo`；两版 ADT | ✅ 已实现（2026-12-30 第三轮）：`adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}`（GET `/ddic/ddl/elementinfo?path=<实体>.<字段>`，`$node.` 改写 `DDDDL_HIERARCHY.`） | ✅ 两版 ADT（kic 真机 GET 200：STOB/DOF / TABL/DTF elementInfo） | 并入 D6 元素信息只读工具，或 `adt_data_preview kind:DDLS` 旁路；返回类型/长度/标签/嵌套 members | S | 无 | 表达式字段无 `ddicDataElement`；POST 带源模式必须 `$node.` 前缀且只对层次节点伪实体有效 |
| F4 | DDLS 校验 / 迁移检查 | `ddl_validation_check`（`ddic/ddl/validation`，需 packageName+description）；`migration_check`（7.50 无）；校验两版 ADT | ❌ 无 | ✅ 8.16；7.50 校验 ✅ / 迁移 ❌ | 并入 `adt_object_types` 的 validation 分支（DDLS）；`packageName`/`description` 作条件必填 | S | 无（7.50 迁移检查无公开入口，别硬做） | 7.50 的 DDLS 检查类方法非 public，桥也调不到；atlas 也标记 7.50 检查不可用 |
| F6 | 访问控制定义（DCLS） | `acm/dcl/sources` 源码 CRUD；两版 ADT | ✅ 已在矩阵 `DCLS` 源码读写 | ✅ | 已有 | — | 无 | 7.50 激活对 `@MappingRole` 源码有语法限制，需按 atlas 事实给提示 |
| F7 | CDS 元数据扩展（DDLX） | `ddic/ddlx/sources` 源码 CRUD；8.16 ADT，7.50 无资源 | ✅ 已在矩阵 `DDLX` 源码读写 | ✅ 8.16 | 已有；补 8.16 限制提示（基础视图需 allowExtensions、至少一条注解） | — | 无 | 7.50 未公布集合 |
| F8 | 服务定义（SRVD） | `ddic/srvd/sources` 源码 CRUD；8.16 ADT，7.50 无资源 | ✅ 已在矩阵 `SRVD` 源码读写 | ✅ 8.16 | 已有；补 `srvdSourceType` 与 expose 约束提示 | — | 无 | 同一实体重复 expose 警告 010；DDLX 不能暴露 004 |
| F9 | 行为定义（BDEF）+ 校验 + BO 结构 | `bo/behaviordefinitions` 8.16 建读改删 + `bdef_validation_check` + `rap_bo_structure_get`；7.50 无 | ◐ 源码 CRUD 已有；**无 validation、无 BO 结构读取** | ✅ 8.16 ADT；7.50 无对象模型 | 给 `adt_object_read` 加 `part:validation`/独立只读 action；POST `bo/behaviordefinitions/validation`；读 BO 结构；BDEF 名=根视图实体名、managed 需持久表+lock master 的提示 | S–M | 无（纯 ADT，8.16） | 8.16 新建 BDEF 激活可能答 `Type <自身> is unknown`，需用 validation 资源（12-03 笔记事实 j）；7.50 不支持 |
| F10 | RAP 处理器骨架（behaviorPool + lhc_*） | `adt_cds rap_handler_skeleton_create`；`adt_object_create classCategory=behaviorPool behaviorDefinition=<BDEF>` 写 `CLASS ... PUBLIC ABSTRACT FINAL FOR BEHAVIOR OF <bdef>.`；随后生成 `lhc_*` 并激活行为池；8.16 ADT+MCP，7.50 无 | ◐ behaviorPool 创建**已实现**（`bc38bdc`：`adt_object_write {type:'CLAS', behaviorDefinition}`，stateless）；**lhc_* 不落**：第三轮 kic 实测（合法已激活 BDEF + wizard 原样 `IF_BEHAVIOR_CLASS_GENERATION` 模板）服务端只产 146 字符最小骨架、不产 `lhc_*`，再激活/quickfix/生成器都无 | ✅ 8.16 ADT 创建；lhc 生成 ❌ kic 实证无 | 已有 behaviorPool 创建；lhc 骨架若需要只能客户端 scaffold（写类本地类型 include），不依赖后端 | M | 无（8.16）；真机 | 8.16 实测：只传 behaviorPool 不传 behaviorDefinition 会留 PUBLIC 骨架，生成器随后 404 `CLASS_INCLUDE <name> does not exist`；BDEF 名必须=根视图实体名（否则激活 `Type "<BDEF>" is unknown`） |
| F11 | CDS 注解定义（DDLA）读 | `adt_ddic annotation_definition_get`；`ddic/ddla/sources`；8.16 只读 ADT；写删不提供；7.50 无 | ❌ 无 | ✅ 8.16 只读；写删无路（atlas 也不做） | 加只读 action（源码 + 描述 + 运行期元素）；明确写删不支持，指向 Eclipse | S | 无（8.16） | 写需 `S_DDLACRUD`，字典持久化类 8.16 已不存在；7.53 起才有 DDLA |
| F12 | 服务绑定类型（SRVB types） | `adt_cds srvb_types_list`；`businessservices/bindings/bindingtypes`；8.16 ADT，7.50 404 | ❌ 无 | ✅ 8.16 ADT | 加只读 action；返回 binding types（8.16 六行：INA、OData V2/V4、SQL） | S | 无（8.16） | 7.50 无 `SRV*` 类型 |
| F13 | 服务绑定（SRVB）发布/撤销/清理 | `adt_release_service publish/unpublish/cleanup` + `adt_object_create/read/delete SRVB`；`businessservices/bindings`；8.16 ADT，7.50 无 | ❌/◐ 仅矩阵 P3 planned，无工具实现 | ✅ 8.16 ADT（publish/unpublish 之前需先激活绑定）；cleanup 涉及网关注册行（atlas 走 `adt_any_object delete IWMO/IWSV/IWSG/IWOM/OA2S` 或系统内 `/IWFND/MAINT_SERVICE`，需实测） | 实现 SRVB 矩阵行（create/read/delete）；新增 publish/unpublish action，策略写门禁；gateway 行清理按 8.16 通用删除服务实现，否则标注仅支持 ADT 可删行；发布失败残留行需要说明 | M–L | 无（8.16）；清理能力可能需要真机/桥 | 8.16 实测 Customizing Client 上 OData V4 publish 被 `RAP_SERVICES_ADT 021` 拒；V2 unpublish OK；新建绑定必须先激活才能 publish；删绑定先撤销发布再清行 |

**RAP 结论**：
- **不需要 in-system bridge** 就能补齐 8.16 的 RAP 主干（F2–F4、F9–F13）。
- 现有 `BDEF/SRVD/DDLX/DCLS/DDLS` 已可读写；③b 重点是把「验证、BO 结构、处理器骨架、服务绑定发布」接起来，而非重写对象 CRUD。
- 7.50 没有 BDEF/DDLX/SRVD/SRVB 的对象模型，atlas 也直接标不可用；不要在 7.50 上承诺 RAP。

### 2.6 事务码（atlas L6，附带说明）

| atlas ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| L6 | 事务码（TRAN，SE93） | `adt_transaction list/read/create/update/delete`；层 **Bridge（两版）**；支持 R/D/P 三类、程序/屏幕/被调事务、请求号；无 ADT 资源 | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system ABAP bridge；上层加 `TRAN` 类型/工具；非 `$TMP` 需 `transportRequest`，未给时提示 `transportIgnored`；`adt_object_delete type=TRAN` 走同一删除 | L | **需新增 in-system ABAP bridge** | 两版实测 `version: ACTIVE`；`update` 只给描述时保持类型/程序；atlas 也把它归到 Bridge 章 |

---

## 3. 全量差距表（A1–M1）

> 图例：我方现状 ✅ 已有 / ◐ 部分 / ❌ 无；可行性 ✅ 原生 ADT / ◐ 版本受限或需封装 / ❌ ADT 无资源。**所有「需新增 in-system ABAP bridge」均不是本仓现有的 `SADT_REST_RFC_ENDPOINT` 传输桥。**

### 3.1 平台与治理（A1–A32）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| A1 | 服务器配置 | `adt_system_list` 配置/策略/端点 | ✅ `adt_list_destinations` + `adt_permissions` | ✅ | 已有 | — | 无 | |
| A2 | 系统 ADT 能力（discovery） | `adt_system_capabilities` filter/withTemplates/分页 | ◐ `adt_system_info`/`selfcheck` 有部分；无过滤能力清单 | ✅ | 新增只读 action 或 `adt_system_info {discovery:true}` | S | 无 | 协议层已有 `discover()` |
| A3 | 会话状态/重置 | `adt_system_info`（不连系统报 opened/cookies/csrf）+ `adt_session_reset` | ◐ `adt_system_info`/`adt_ping`；`resetSession` 在客户端但无工具入口 | ✅（MCP/客户端） | 暴露 `adt_system_info {reset:true}` 或新 action；丢弃 cookie/token 并回显 | S | 无 | 低风险 |
| A4 | 任意集合调用 | `adt_call`：按已公布集合调 GET，未公布以 `E_NOT_ADVERTISED` 拒绝；accept/maxBytes/raw | ◐ `adt_batch` 可发任意 `/sap/bc/adt/` GET（≤50，无 discovery 校验/单请求语义） | ✅ | 新增只读 GET 呼出工具（或 `adt_batch` 加 discovery 校验的单条形）；排除 datapreview 受控路径 | S–M | 无 | atlas 把 discovery 作为唯一真相，长尾只读的杠杆点 |
| A5 | 请求日志 | `adt_http_log` 最近 5000 条，脱敏/解析/分页 | ❌ 只有宿主日志，无工具 | ✅（本地） | 可选新增 `adt_http_log` 读本地 ring buffer | S–M | 无 | 低优先 |
| A6 | 能力目录检索 | `adt_catalog_search` 按 group/kind/query 匹配工具/action | ◐ 文档 `tool-reference.md` + `selfcheck`，无运行时检索 | ✅（本地） | 可选加只读目录查询 | S | 无 | 低优先 |
| A7 | 服务器自省 | `adt_manage object_types_list/discovery_raw_get/cache_clear/feature_probe` | ◐ `adt_object_types` + `selfcheck` | ✅（本地） | 补 discovery_raw/cache_clear/feature_probe 只读 action | S | 无 | |
| A8 | 系统环境 | `adt_system_facts` components/clients/users/servers | ◐ `adt_system_info` 仅基础 SID/release/features | ✅ | 扩展只读 action 列 components/clients/users/servers | S–M | 无 | 7.50 端点可用性需真机 |
| A9 | 运行时与安全事实 | `package_settings_get`/`reentrancy_ticket_get`/`abap_release_get` | ◐ `system_info` 有 release，其余无 | ✅ | 并入系统信息/只读 action | S | 无 | 低风险 |
| A10 | 口令认证 | Basic 登录 + 凭据存储 | ✅ Basic + 凭据解析 | ✅ | 已有 | — | 无 | |
| A11 | OAuth2 与 bearer | `auth.type=oauth2` 客户端凭据、`bearer` 原样 Authorization | ❌ `client.ts` 仅 Basic | ✅（客户端认证层） | 扩展 config/credential + 令牌刷新，注意与宿主凭据存储整合 | M | 无（认证配置） | BTP/网关场景真实缺口；7.50 无影响 |
| A12 | JWT 转发 | 入站 JWT 兑换每调用方独立会话 | ❌ 宿主内插件无此需求 | ◐（宿主职责） | 若未来有独立 HTTP 模式再做；当前不追 | — | 宿主 | atlas 自身默认关闭 |
| A13 | Cookie 与 CSRF | 会话 cookie + CSRF 令牌维护、403 刷新重试 | ✅ 已有会话 cookie/CSRF/403 重试 | ✅ | 已有 | — | 无 | 12-12 笔记 (x) 有冷启动取 token 的验证项 |
| A14 | 超时、重试与限流 | 并发上限、令牌桶、429 Retry-After | ◐ 有超时/重试/401 熔断/outcomeUnknown；无限流令牌桶 | ✅（客户端） | 可选加 429 退避/并发上限 | S–M | 无 | 单用户插件场景收益有限 |
| A15 | 入站校验与 CORS | API key/JWT/Origin/Host 校验、安全响应头 | —（宿主承担） | — | 不适用 | — | 宿主 | |
| A16 | MCP 传输 | stdio / HTTP / `/health` | —（宿主承担） | — | 不适用 | — | 宿主 | |
| A17 | 能力开关 | read/write/activate/data_preview/sql 五开关 | ✅ 六键策略 + 开关；无独立「整体只读」总闸（可由 profile 组合表达） | ✅（本地） | 已有；可按需加只读总开关 | — | 无 | |
| A18 | 部署模式限制 | dev/qas/prd 模式 | ✅ `profile: dev/qa/prd`（prd 硬拒执行/批写/调试器） | ✅（本地） | 已有 | — | 无 | |
| A19 | 可写包与对象名白名单 | `writePackages` + `writeObjects` | ◐ 有 `allowedPackages`；无对象名白名单 | ✅（本地） | 策略层加 `allowedObjects` 匹配（写前解析对象名） | S | 无 | |
| A20 | SQL 关键字白名单 | 只放行单条 SELECT/WITH，动词白名单 | ✅ 更严：只放行 SELECT/只读 lint | ✅ | 已有 | — | 无 | 我们 sql-lint 已覆盖 255/DESC/alias.col 等 |
| A21 | 传输绑定 | `arm`/`check`（needsRequest）/`create` | ❌ 只有 `adt_transports` list/detail；无 create/arm/check | ✅ | `adt_transports` 加 `action:create|check|arm`，写门禁；创建后读回任务，避免 SCTS_ADT_MSG 009 | M | 无 | 7.50 的属性值帮助可能需桥（见 H2） |
| A22 | 写入审计与撤销 | `adt_edit_review` list/diff/undo/keep，写前记录旧源码 | ◐ OCC snapshot + 工作台 diff；无 undo/list/diff 工具 | ✅（本地） | 复用 snapshot 记录加 `adt_edit_review`/action；undo 走 `adt_object_write` | M | 无 | 注意 OCC 冲突与锁链 |
| A23 | 源码基线 | `adt_workspace pin/status/diff/list/drop` | ◐ 协议层 snapshot + `adt_version_diff`；无 pin/status 工具 | ✅（本地） | 可新增本地基线 action | S–M | 无 | |
| A24 | JSONL 审计台账与备份 | 每次变更追加 JSONL，删除前备份 AFF | ❌ 无本地台账工具 | ✅（本地） | 可在写工具统一追加（注意脱敏与源码不入账） | S–M | 无 | 低优先，宿主日志已覆盖部分 |
| A25 | 应答格式/日志 | md/json 输出格式与日志级别 | —（宿主） | — | 不适用 | — | 宿主 | |
| A26 | 删除的依赖检查/cascade/purgeOrphan | `delete check`、cascade、purgeOrphan（清理 TADIR 行） | ◐ 现代+legacy 删除与源码证人已有；无 `check`/cascade/purgeOrphan | ✅（check✅；purgeOrphan 需桥/字典路由） | `adt_object_delete` 加 `check`/`cascade`；purgeOrphan 视桥决策，否则只报残留 | M | purgeOrphan 视方案：可能需 in-system bridge | 删除顺序/多证人已有 |
| A27 | 包元数据 | `packages` get（类型/软件组件/传输层/父包/owner 等） | ◐ `adt_object_read type:DEVC` 是包成员清单；无完整元数据 | ✅ 8.16；7.50 需桥（atlas） | 加 `DEVC` 元数据读取/并入 `adt_object_read`；7.50 不承诺 | S–M | 7.50 需 in-system bridge | 8.16 才有 `packages` 集合 |
| A28 | 包约定与创建约束 | `conventions_get`/`constraints_get`；读 `$constraints` 与五个 value help | ❌ 无 | ✅ 8.16；7.50 需桥 | 加只读 action；返回软件组件/传输层/约束 | S | 7.50 需 in-system bridge | 7.50 无 `packages` 集合 |
| A29 | 包创建前检查 | `packages/validation`（不写入） | ❌ 无（`adt_object_types` 只有通用对象 validation） | ✅ 8.16；7.50 需桥 | 加包 validation action；8.16 读 SEVERITY；7.50 经包 API | S | 7.50 需 in-system bridge | |
| A30 | 包创建/删除（请求中） | 在传输层建包、删包、读回；`$constraints` 判定 | ✅ `adt_object_write/delete DEVC` 已有（建/读成员/删）；注意 `$constraints` 与 TADIR 陷阱 | ✅ | 已有；补 8.16 校验/约束提示 | — | 无 | 删包陷阱：未释放请求中的对象留 `TADIR DELFLAG=X` |
| A31 | 包树 | `packages tree_get`（按类型分组，本地包按用户） | ❌ 无（只有包成员清单） | ✅ 8.16；7.50 需桥 | 加只读 `tree` action；8.16 走 packages，7.50 走包 API | S | 7.50 需 in-system bridge | |
| A32 | BOPF 业务对象 | `bopf/businessobjects` model/document | ❌ 无 | ✅ 两版 ADT | 只读 action（model/document） | S–M | 无 | 低优先 |

### 3.2 生命周期（B1–B10）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| B1 | 创建前名称校验 | `adt_validate_name`；类另有语法/存在性检查 | ✅ `adt_object_types` validation | ✅ | 已有 | — | 无 | |
| B2 | 文本元素（PROG/P） | `textelements/programs` 读写删；8.16 ADT，7.50 Bridge；`sap-language`、超长补 `@MaxLength` | ◐ 读 ✅（`adt_object_read {part:'textelements'}`）；写/删未开放 | ✅ 8.16；7.50 需桥 | 在 `adt_object_edit`/`adt_object_write` 加 `part:textelements` 写；读回校验；7.50 不承诺 | S–M | 7.50 需 in-system bridge | 8.16 实测：写含 headings 语法差异、须带 `corrNr` |
| B3 | 创建 + 回读校验 | `adt_object_create` 写后读回哈希 | ✅ `adt_object_write` 创建 + `persisted`/hash | ✅ | 已有 | — | 无 | |
| B4 | 锁内写 + 回读 | `adt_object_write` LOCK→PUT→readback→UNLOCK | ✅ 已有 | ✅ | 已有 | — | 无 | |
| B5 | 行/字符范围/find 正则编辑 | `adt_object_patch`（fromLine/toLine、find regex/occurrence） | ◐ `adt_object_edit` 有 block/method/oldText；无正则/occurrence | ✅（本地编辑） | 扩 `adt_object_edit` 参数（regex/occurrence） | S | 无 | 不新增协议 |
| B6 | 语法/一致性检查 + 报告器 | `adt_object_check` 支持 reporter/listReporters | ◐ `adt_check` 有 checkruns；无 reporter 选择与列表 | ✅ | 扩 `adt_check` 参数与 listReporters 形；按对象类型提示支持面 | S | 无 | |
| B7 | 激活 forced/preaudit | `adt_object_activate` preaudit/forced；以未激活清单为判据 | ◐ `adt_activate` 有 `checkOnly`（预审）/激活；无 `forced` | ✅ | 扩 `forced` 参数；激活后读未激活清单复核 | S | 无 | 8.16 激活整批事务：任一语法错整批不激活 |
| B8 | 已保存未激活清单 | `adt_inactive_list`（名称/类型/uri/用户/请求，可按名称过滤） | ❌ 无；`adt_activate` 必须传 objects | ✅ 两版 ADT | `adt_activate` 无 objects 时返回 `activation/inactiveobjects` 清单；或独立只读工具；标出本次运行变更项 | S | 无 | 激活 oracle，高价值 |
| B9 | 删除并证明 | `adt_object_delete` 先备份、双证人 404、check/cascade、purge | ✅ 现代+legacy 删除 + 源码证人已有；无 check/cascade | ✅ | 已有主体；补 A26 的 check/cascade 可选 | — | 无 | |
| B10 | 锁 list/gc/probe | `adt_lock` list/gc/probe（含 lock-orphan/TK117） | ◐ `adt_lock_info` 只读 + `adt_unlock_all`；无 probe/gc orphan | ✅（部分需系统锁查询） | 扩 `adt_lock_info` probe 字段（锁持有人/请求状态）；gc 经 `unlock_all` | S–M | 无 | 残余锁需 SM12/会话超时 |

### 3.3 仓库、检索与上下文（C1–C14）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| C1 | 仓库快速搜索 | `adt_search` objectSearch/quickSearch | ✅ `adt_search` | ✅ | 已有 | — | 无 | |
| C2 | 源码文本搜索 | `adt_text_search` 正则/上下文行/候选上限 | ✅ `adt_search operation:quickSearchSource`（服务端搜索；无本地正则上下文行） | ✅（服务端） | 已有；可补本地上下文片段 | — | 无 | atlas 是本地读候选源码匹配 |
| C3 | 对象类型注册表 | `object_types_list` 类型/标签/模板/能力直方图 | ◐ `adt_object_types`（创建侧）；无 capabilities/authorizations 直方图 | ✅（discovery/typestructure） | 扩 `adt_object_types` 输出字段/过滤 | S | 无 | |
| C4 | 仓库分面与虚拟文件夹 | `adt_repository facets_get/property_values_get/virtual_folders_list` | ❌ 无 | ✅ 8.16（分面可能 7.50 无） | 只读 action；不常用可先放 `adt_call` | S | 无 | 低优先 |
| C5 | 仓库词表 | `release_states_list`/`abap_language_versions_list`/`executable_object_types_list`/`transport_properties_get`/`generators_list` | ❌ 无 | ◐ 8.16 全；7.50 部分 | 只读 action；7.50 按 discovery 拒绝 | S–M | 无 | |
| C6 | 对象 URI | `adt_object_uri` 给 URI 与 adt:// 链接、存在性 | ◐ 搜索结果/读取输出带 URI；无独立 URI 解析工具 | ✅（本地/协议） | 可加只读 URI 解析或保持内嵌 | S | 无 | |
| C7 | URI 反查仓库标识 | `fullnamemapping` → TADIR 四字段/工作台类型 | ❌ 无 | ✅ 两版 ADT | 只读 action（走 `repository/informationsystem/fullnamemapping`） | S | 无 | |
| C8 | nodepath | `repository/nodepath` 返回对象树位置 | ❌ 无 | ✅ 两版 ADT | 只读 action | S | 无 | |
| C9 | ABAP 关键字文档 + CDS/DCL 帮助 | `adt_keyword_doc`：`docu/abap/langu`、`docu/dcl`、`docu/ddl`、8.16 `ddla/ddlx/dras` | ❌ 无 | ◐ 8.16 ✅；7.50 服务未激活/404 | 新增只读 `adt_keyword_doc`（query/topic/language/family） | S | 无 | **agent 价值高**（版本内语法、压低幻觉） |
| C10 | 对象关系图 | `relations_components_list` | ❌ 无 | ◐ 8.x 有；7.50 无 | 只读 action；7.50 返回 capability missing | M | 无 | |
| C11 | 关系网络 | `relations_network_get`（上下文/节点边） | ❌ 无 | ◐ 8.x 有；7.50 无 | 同 C10 | M | 无 | |
| C12 | 对象分类（含发布状态） | `classification_get` | ❌ 无 | ✅ 两版 ADT | 只读 action | S | 无 | |
| C13 | ABAP Doc / KTD | `documentation_get`（源码 `"!` 注释或 KTD） | ❌ 无 | ✅ 两版 ADT | 只读 action，先读 KTD；无则本地解析 `"!` | S–M | 无 | |
| C14 | 权限对象 APS/IAM | `authorization_get` object/field/default/external | ❌ 无 | ✅ 8.16；7.50 无集合 | 只读 action；7.50 返回缺失 | M | 无 | 低–中 |

### 3.4 源码对象（D1–D20）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| D1 | 对象元数据 | `adt_object_meta` 名称/类型/描述/负责人/包/创建修改人时间/版本状态 | ◐ `adt_object_read` 有源码/uri；无元数据 part | ✅ | `adt_object_read {part:'meta'}` 解析对象文档 | S | 无 | 低风险 |
| D2 | 元数据+源码+大纲一次取 | `adt_object_bundle` + inactive/sha256 | ◐ 源码/元数据有，大纲 ❌ | ✅ | 在 `adt_object_read` 加 `part:outline` 后组合输出 | S–M | 无 | |
| D3 | 按版本读源码 | `adt_object_read version active/inactive/workingArea` | ◐ 协议层有 `getVersionSource`；工具面仅 `version_diff` | ✅ | 暴露 `adt_object_read {version}` 或版本内容读取 action | S | 无 | 8.16 版本号按 feed 给，不猜新旧 |
| D4 | 大纲/对象结构 | `adt_outline` 符号+行号；structure 资源带嵌套/可见性 | ❌ 无 | ✅（structure 资源/本地解析） | 新增只读 `adt_outline` 或 `adt_object_read {part:'outline'}`；本地解析兜底 | M | 无 | 大类省 token，高价值 |
| D5 | 类型层级 | `adt_codeintel type_hierarchy_get` | ❌ 无 | ✅ 两版 ADT | 只读 action（type/name/line/column） | S–M | 无 | 7.50 忽略 depth |
| D6 | 元素信息 | `adt_element_info` 位置/全名 → 类型/长度/数据元素/标签/文档 | ❌ 无 | ✅ 两版 ADT | 新增只读 `adt_element_info`；表字段用 `表.字段`；空位置答 `empty:true` | M | 无 | 高价值 |
| D7 | 使用位置（where-used） | `adt_where_used` + 可选 snippets | ◐ `adt_where_used` 已有；无 snippets | ✅ | 扩 snippets/maxSnippets 参数 | S | 无 | 服务端不给片段时 note 说明 |
| D8 | 版本历史/content/diff | `adt_versions list/content_get/diff_get` + `adt_diff` | ◐ `adt_object_versions` + `adt_version_diff`；无版本内容读取 action | ✅ | 加版本内容读取（带 maxLines/nextAction） | S | 无 | |
| D9 | AFF 文件集列表 | `adt_aff files_list`（exists/readable/语言分片） | ❌ 无 | ✅ 两版 ADT | 只读 action（官方 AFF 名称） | M | 无 | 与导出/快照命名互通 |
| D10 | AFF 单文件读 | `adt_aff read`（分页/行号/字节/sha） | ❌ 无 | ✅ 两版 ADT | 只读 action | S（随 D9） | 无 | |
| D11 | AFF specification | `adt_aff specification_get`（JSON 模式/表单配置） | ❌ 无 | ✅ 两版 ADT | 只读 action | S（随 D9） | 无 | 普通对象答 null |
| D12 | 任意已注册类型 resolve/get/set/delete | `adt_any_object` 四动作（通用对象文档写、必须 packageName；delete 走删除服务） | ◐ 对象矩阵覆盖 17 主类型及部分长尾；缺 SHLP/DYNP/CUAD/SSFO/SSST/TRAN/ENHS/ENHO 与动态任意类型 | ✅（ADT 对象）；GUI-only 类型 ❌ | 加 `adt_any_object` 通用 resolve/get/set/delete；GUI-only 保持矩阵拒绝或走桥 | M–L | 纯 ADT 类型无；GUI-only 需桥 | 8.16 无通用删除服务的类型要在错误里指出替代 |
| D13 | 重命名重构（跨对象，preview） | `adt_refactor rename` preview/execute，逐范围读回验证 | ❌ 无 | ✅ 两版 ADT（`refactorings`） | 新增 `adt_refactor`（preview 先行、锁链、策略 write、读回验证） | M | 无 | 7.50 请求号元素特殊行为 |
| D14 | 迁包 | `adt_refactor move` evaluate/preview/execute | ❌ 无 | ✅ 两版 ADT | 同 D13 action | M | 无 | `$TMP` 免请求 |
| D15 | 符号出现位置 | `adt_codeintel occurrences_get` | ❌ 无 | ✅ 两版 ADT | 只读 action | S | 无 | 列号 0 基换 1 基 |
| D16 | 代码补全 | `adt_codeintel completion_get` | ❌ 无 | ✅ 两版 ADT | 只读 action | S | 无 | LLM 场景低优先 |
| D17 | 跳转定义 | `adt_codeintel definition_get` | ❌ 无 | ✅ 两版 ADT | 只读 action；处理 7.50 裸 objectReference | S–M | 无 | |
| D18 | 类包含文件读写 | `oo/classes` includes 读/写 | ✅ `adt_object_read/write` 已支持类 include 面 | ✅ | 已有 | — | 无 | |
| D19 | 类方法声明 CRUD | `adt_class_method list/create/update/delete`（声明+实现桩/改签名/删） | ◐ `adt_object_edit {mode:method}` 改实现；无声明级 CRUD | ✅（本地源码解析/编辑） | 在 `adt_object_edit` 加 method 声明 create/update/delete；处理类包含段 | M | 无 | 需解析声明与实现段 |
| D20 | 函数组/模块 | `adt_function group_get/module_get/include_list`；建改删走对象工具 | ◐ `FUNC` 组源码 CRUD 已有；无模块级读取/清单 | ✅（functions/groups） | 给 `adt_object_read` 加 module/include 面或新 action | M | 无 | 工作台会重排内联签名（verified:false 是规范化） |

### 3.5 字典（E1–E9）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| E1 | 表（TABL/DT） | `ddic/tables` 建读改删 + `table_fields_get`；7.50 建改删 Bridge/读 ADT，8.16 ADT | ✅ `adt_object_read/write/edit/delete` + fields 一步 DDL | ✅ | 已有；补 7.50 字典路线不在本表范围（本仓目前以 ADT 为主） | — | 无 | 8.16 POST 只建骨架需二次写并激活（我们已有 fields 流） |
| E2 | 表技术设置读 | `ddic/db/settings`；8.16 ADT，7.50 经 DD09L/Bridge | ❌ 无 | ✅ 8.16；7.50 需字典/桥 | 只读 action `table_settings_get` | S | 7.50 需 in-system bridge（或字典路由） | 7.50 不要把 SPEICHPUFF 当大小类别 |
| E3 | 结构（TABL/DS） | `ddic/structures` CRUD；两版 ADT | ✅ 矩阵 `STRU` 源码读写 | ✅ | 已有 | — | 无 | 7.50 骨架关键字不同 |
| E4 | 数据元素（DTEL） | `ddic/dataelements` CRUD；两版 ADT | ✅ 矩阵 `DTEL` 结构化读写 | ✅ | 已有 | — | 无 | 创建用 XML；7.50/8.16 形状不同 |
| E5 | 域（DOMA） | `ddic/domains` CRUD；8.16 ADT，7.50 Bridge | ✅ 矩阵 `DOMA` 结构化读写 | ✅ 8.16；7.50 需桥 | 已有（8.16/ADT）；7.50 由字典路线另行处理 | — | 7.50 需 in-system bridge | 固定值嵌套位置在 8.16 是 content/valueInformation |
| E6 | 表类型（TTYP） | `ddic/tabletypes` CRUD；8.16 ADT，7.50 Bridge | ✅ 矩阵 `TTYP` 结构化读写 | ✅ 8.16 | 已有 | — | 无 | 8.16 POST 只存骨架需二次写 |
| E7 | 锁对象（ENQU） | `ddic/lockobjects/sources` 读/建/删 + 模式清单；8.16 ADT，7.50 字典/Bridge | ◐ 矩阵 `ENQU` 仅 unverified/P4，未落地 | ✅ 8.16；7.50 字典/桥 | 实现 ENQU 矩阵行动词；8.16 用 `ddic/lockobjects/sources`；名字必须 E 开头 | M | 7.50 需 in-system bridge（或字典路由） | atlas 不提供修改（写无法读回验证），要改先删再建 |
| E8 | 搜索帮助（SHLP） | 读/建/改/删；8.16 读 ADT，写/改与 7.50 全 Bridge；无搜索帮助 ADT 集合 | ◐ 矩阵标 SE11-only（写/改 ✗，读未实现） | ❌ 两版都无 ADT 写；8.16 读有? 文档说读 8.16 ADT ✅（但称两版都无集合，实为 DDIF） | 不建议追；若要做需 in-system bridge（DDIF 读写） | L | **需新增 in-system ABAP bridge** | 12-03 结论「不追」 |
| E9 | 消息类（MSAG） | `messageclass` 建读改删 + 长文本；两版 ADT | ✅ 矩阵 `MSAG` 结构化读写；无长文本读取 | ✅ | 已有；可加 `message_class_longtext_get` | S（长文本） | 无 | `adt_object_create` 建类留骨架，需再写 |

### 3.6 CDS / RAP / 服务（F1–F13）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| F1 | 数据定义（DDLS） | `ddic/ddl/sources` CRUD + `ddl_create_statements_get`；两版 ADT | ✅ DDLS 源码 CRUD；无 ddl 建视图 SQL 生成 | ✅ | 扩 `adt_ddic`/`adt_cds` 只读 action（DDL→CREATE VIEW SQL） | S | 无 | 低优先 |
| F2 | CDS 依赖图 | `ddic/ddl/dependencies` depth/associations/dbExists/acState | ❌ 无 | ✅ 两版 ADT | 只读 action | S–M | 无 | 详见 §2.5 |
| F3 | CDS 字段信息 | `ddic/ddl/elementinfo` | ❌ 无 | ✅ 两版 ADT | 只读 action（可与 D6 合并） | S | 无 | |
| F4 | DDLS 校验/迁移 | `ddic/ddl/validation` + migration；8.16 全，7.50 校验 ADT/迁移无 | ❌ 无 | ✅ 8.16；7.50 校验 ✅ 迁移 ❌ | 并入 `adt_object_types` validation 的 DDLS 分支 | S | 无 | 7.50 无 public 入口，桥也调不到 |
| F5 | CDS 测试替身 | `aunit/dbtestdoubles/cds` 依赖/字段/校验/用例；8.16 ADT，7.50 无 | ❌ 无 | ✅ 8.16；7.50 ❌ | 只读 action（可选） | M | 无 | 低优先 |
| F6 | 访问控制（DCLS） | `acm/dcl/sources` CRUD；两版 ADT | ✅ 矩阵 `DCLS` 源码读写 | ✅ | 已有 | — | 无 | 7.50 需 PFCG_AUTH aspect 语法提示 |
| F7 | 元数据扩展（DDLX） | `ddic/ddlx/sources` CRUD；8.16 ADT，7.50 无 | ✅ 矩阵 `DDLX` 源码读写 | ✅ 8.16 | 已有 | — | 无 | |
| F8 | 服务定义（SRVD） | `ddic/srvd/sources` CRUD；8.16 ADT，7.50 无 | ✅ 矩阵 `SRVD` 源码读写 | ✅ 8.16 | 已有 | — | 无 | 创建 body 需 srvdSourceType |
| F9 | 行为定义（BDEF）+BO 结构+校验 | `bo/behaviordefinitions` CRUD/validation/rap_bo_structure_get；8.16 ADT，7.50 无 | ◐ 源码 CRUD 已有；validation/BO 结构无 | ✅ 8.16 | 加 validation/BO 结构只读 action | S–M | 无 | 详见 §2.5 |
| F10 | RAP 处理器骨架 | behaviorPool 创建 + rap_handler_skeleton_create（lhc_*）；8.16 ADT+MCP | ❌ 无 | ✅ 8.16 | 扩 class create + 生成器 action | M | 无 | 详见 §2.5 |
| F11 | 注解定义（DDLA）读 | `ddic/ddla/sources` 只读；8.16 ADT，7.50 无 | ❌ 无 | ✅ 8.16 只读 | 只读 action；写删不做 | S | 无 | |
| F12 | 服务绑定类型 | `businessservices/bindings/bindingtypes`；8.16 ADT，7.50 404 | ❌ 无 | ✅ 8.16 | 只读 action | S | 无 | |
| F13 | 服务绑定发布/撤销/清理 | `adt_release_service publish/unpublish/cleanup` + SRVB 对象；8.16 ADT，7.50 无 | ❌/◐ SRVB P3 planned | ✅ 8.16 | 实现 SRVB 对象 + publish/unpublish；gateway 行清理走 ADT 通用删除/系统内清扫 | M–L | 无（核心）；清理需真机 | 详见 §2.5 |

### 3.7 增强（G1–G5）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| G1 | BAdI 定义（ENHS） | `enhancements/enhsxsb`；8.16 ADT 建读改删，7.50 建改删 Bridge | ❌ 无 | ✅ 8.16；7.50 写需桥 | 8.16 走 ADT；7.50 bridge | L | 7.50 需 in-system bridge | 详见 §2.1 |
| G2 | 增强点（ENHS） | `enhancements/enhsxs`；8.16 ADT，7.50 建改删 Bridge | ❌ 无 | ✅ 8.16；7.50 写需桥 | 同上 | L | 7.50 需 in-system bridge | |
| G3 | 增强点内容守卫（删除） | 先查定义清单、非空拒绝；删实现/点 | ❌ 无 | ✅ 8.16；7.50 读/写桥 | 随 G1/G2 | M（随 G1/G2） | 同上 | |
| G4 | BAdI 实现（ENHO） | `enhancements/enhoxhb`(8.16)/`enhoxh`(7.50)；实现 CRUD/绑定类 | ❌ 无 | ✅ 8.16；7.50 读 ADT/建需桥（文档有冲突） | 8.16 ADT；7.50 bridge | L | 7.50 需 in-system bridge | 真机确认写入层 |
| G5 | 隐式增强钩子（ENHO） | `enhancements/enhoxhh`；hook_options/source_get/source_save；8.16 ADT 读写，7.50 桥 | ❌ 无 | ✅ 8.16；7.50 ❌ 需桥 | 8.16 ADT；7.50 bridge | L | 7.50 需 in-system bridge | |

### 3.8 传输请求（H1–H4）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| H1 | 传输请求与任务 | `adt_transport list/get`，按状态/用户/日期过滤 | ✅ `adt_transports` list/detail | ✅ | 已有 | — | 无 | |
| H2 | 请求创建/属性/目标/项目 | `adt_transport create/attributes_get/targets_list/projects_list`；8.16 ADT，7.50 属性值帮助 Bridge | ❌/◐ 无 create/属性/目标 | ✅ 8.16；7.50 属性值帮助需桥 | `adt_transports` 加 `create`/`attributes`/`targets`/`projects` action；创建后读任务并在读不到时报错撤回 | M | 7.50 需 in-system bridge（仅 value help） | `SCTS_ADT_MSG 009` 需丢弃会话重投；不要暴露释放 |
| H3 | 传输请求 diff / needsRequest 检查 | `adt_transport diff_get/check`（needsRequest/package） | ◐ `adt_transport_diff` ✅；无 `check` | ✅ | 加 `check` action（对象→是否需要请求/包名） | S | 无 | 对写前决策有用 |
| H4 | 传输释放/删除 | `release`（可任务）/`delete`；8.16 ADT，7.50 释放 Bridge | — 释放有意不暴露（人设/审计决定）；删除无工具 | ✅ 协议客户端有 release；delete 需取舍 | 保持不做 release 工具；delete 视策略决定是否增加（仍建议人工） | — | 无 | 现有设计决定不改变 |

### 3.9 质量（I1–I7）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| I1 | ATC run/result/finding/变体 | `adt_atc run/result_get/finding_get/variants_list` | ◐ `adt_run_atc`/`adt_atc_runs` 有 run/结果；**无 variants_list** | ✅ | `adt_run_atc` 加 `variants:true` 或 `adt_atc_runs` 扩 action；列变体并给 total | S | 无 | 7.50/8.16 变体数不同 |
| I2 | ATC 自动修正工作清单 | `adt_atc quickfixes_list`（`atc/autoqf/worklist`）；8.16 ADT，7.50 404 | ❌ 无（现有 `adt_quickfix` 走 `quickfixes/evaluation`） | ✅ 8.16；7.50 404 | 加只读 action 返回 `checkMessages`/`selections` | M | 无 | 7.50 返回 E_CAPABILITY_MISSING |
| I3 | 持久快速修正 | `adt_atc quickfix_get/quickfix_apply`；两版 ADT | ✅ `adt_quickfix` evaluate+apply（且不落库） | ✅ | 已有；比 atlas 多做 apply 落库验证链 | — | 无 | |
| I4 | ABAP Unit | `adt_quality unit_run`；两版 ADT | ✅ `adt_run_unit_tests` | ✅ | 已有 | — | 无 | |
| I5 | 覆盖率 | `adt_quality coverage_run`（语句/分支/过程） | ❌ 无 | ✅ 两版 ADT | 新增只读/运行 action（复用 unit 配置，取覆盖率度量） | M | 无 | 7.50 执行被关闭时返回全 0 + alerts |
| I6 | 源码清理（删未用变量） | `adt_quality cleanup_run`（`abapsource/cleanup/source`）；两版 ADT | ❌ 无 | ✅ 两版 ADT | 新增只读 action；返回 changed/inputLines/outputLines；不自动写 | S | 无 | 可接 `adt_object_write` 写回 |
| I7 | ABAP 美化器 | `adt_format`（`abapsource/prettyprinter`）；两版 ADT | ❌ 无 | ✅ 两版 ADT | `adt_object_edit/write {pretty:true}` 或 `adt_format` 只读工具 | S | 无 | 高频、低风险 |

### 3.10 运行时诊断（J1–J6）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| J1 | 短转储（ST22） | `adt_dump list/get`，feed 分页 | ✅ `adt_dumps` list/detail/三视图 | ✅ | 已有 | — | 无 | |
| J2 | ABAP 跟踪（ST12） | `adt_trace list/hitlist_get` | ❌ 无 | ✅ 两版 ADT | 加只读 trace action（list/hitlist） | M | 无 | |
| J3 | ABAP Cross Trace | `adt_crosstrace list/get`；8.16 ADT，7.50 无 | ❌ 无 | ✅ 8.16；7.50 ❌ | 加只读 action（7.50 按 discovery 拒绝） | M | 无 | |
| J4 | SQL Monitor | `adt_sql_monitor snapshots_list/object_get` | ❌ 无 | ✅ 两版 ADT | 只读 action | M | 无 | 空清单不是缺失 |
| J5 | 动态日志点（DLP） | `adt_logpoint` 列/读/检查/建/改/删/停用/servers；8.16 ADT，7.50 部分桥 | ❌ 无 | ✅ 8.16；7.50 部分需桥 | 只读/写 action（8.16 纯 ADT；7.50 视桥决策） | M–L | 7.50 需 in-system bridge | 契约有官方 xsd 线索；低-中优先 |
| J6 | 应用日志（SLG1） | `adt_application_log logs_list/messages_list/objects_list`；ADT/Bridge | ❌ 无 | ◐ 目录/头表可数据预览；BALDAT 簇表需日志 API/桥 | 只读 action；消息读用已发布日志 API；7.50 可能需要桥 | M–L | 7.50 可能需 in-system bridge | 依赖 data_preview 权限 |

### 3.11 数据（K1–K3）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| K1 | 数据预览（DDIC） | `datapreview` 按实体名读列/行；`rowNumber` 上限、多答一行 | ✅ `adt_data_preview`（kind TABL/VIEW/STRU） | ✅ | 已有 | — | 无 | 我们有客户端 SQL 编译/聚合降级，强于 atlas |
| K2 | 自由式 SQL | `datapreview/freestyle` 单条只读 SELECT；改写/拒绝规则 | ✅ `adt_data_preview {sql}` + sql-lint 改写/硬拒 | ✅ | 已有 | — | 无 | 7.50 255 字符/group-by 改写已处理 |
| K3 | 按 DDL 源名读 CDS 数据 | `datapreview/cds`（`ddlSourceName`） | ◐ `adt_data_preview` 支持 `kind:DDLS`（是否走 `/datapreview/cds` 端点需真机确认） | ✅ | 确认/补齐 `kind:DDLS` 路由与 `ddlSourceName` 参数 | S | 无 | |

### 3.12 Bridge 专属：经典屏幕/CUA/SmartForm/事务码（L1–L6）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| L1 | 经典屏幕（DYNP） | `adt_screen` CRUD；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system bridge + `adt_screen`；或维持 SE51 指引 | L | **需新增 in-system ABAP bridge** | 详见 §2.2 |
| L2 | GUI 状态（CUA） | `adt_gui_status` CRUD/copy/function 追踪；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system bridge + `adt_gui_status`；`adt_activate` 支持 CUAD | L | **需新增 in-system ABAP bridge** | 详见 §2.3 |
| L3 | GUI 标题（CUA） | `adt_gui_title` CRUD；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 与 L2 共用 CUA bridge | M（随 L2） | **需新增 in-system ABAP bridge** | 详见 §2.3 |
| L4 | SmartForm（SSFO） | `adt_smartform` 函数模块/XML/激活/保存/删除；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system bridge + SSFO 类型/工具 | L | **需新增 in-system ABAP bridge** | 详见 §2.4 |
| L5 | Smart Style（SSST） | `adt_smartform` style_get/save/delete（+activate）；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 与 L4 共用 bridge 模块 + SSST 类型 | M（随 L4） | **需新增 in-system ABAP bridge** | 详见 §2.4 |
| L6 | 事务码（TRAN） | `adt_transaction` CRUD + list；Bridge 两版 | ❌ 无 | ❌ 无 ADT 集合 | 需 in-system bridge + TRAN 类型；`$TMP` 免请求、其它需请求 | L | **需新增 in-system ABAP bridge** | 详见 §2.6 |

### 3.13 ABAP Cloud（M1）

| ID | 能力 | atlas 里有啥 | 我方现状 | ADT REST 可行性 | 实现路径 | 工作量 | 依赖 | 备注 |
|---|---|---|---|---|---|---|---|---|
| M1 | Cloud 就绪性与 API 发布契约 | `adt_cloud readiness_get/state_get`；`apireleases` 8.16 ADT，7.50 退到分类 | ❌ 无 | ✅ 8.16；7.50 分类/无集合 | 只读 action（readiness / state）；7.50 按 discovery 给缺失/分类说明 | S–M | 无 | S4C 场景有用 |

---

## 4. 对 ③b 的实施建议（只排期，不改实现）

1. **先补「纯 ADT、只读/低风险、高频」的 10 项**：B8、C9、D4、D6、F4、I1、I7、D1、D3、A4。它们都无需桥、改动面小，且直接把 agent 的开发闭环补齐（未激活 oracle、语法文档、代码大纲、元素信息、DDLS 校验、变体、格式化、版本读取、只读逃生口）。
2. **再做 RAP 闭环（8.16）**：F9 的 validation/BO 结构、F10 handler 骨架、F11/F12/F13（SRVB 全流程）。注意先确认 `adt_object_types` 建 `behaviorPool` 参数与 `srvdSourceType` 的现有实现是否可复用；SRVB publish 的网关行清理要按 8.16 实测结果决定是否需要桥。
3. **传输与重构类**：H2/H3、D13/D14、D19 按开发流价值排；均走纯 ADT + 策略门禁，需补 preview/锁/回读测试。
4. **ENHS/ENHO**：如果 ③b 不引入 in-system bridge，仅做 8.16 只读/列表 + 矩阵行占位；不要把 7.50 桥路径写进承诺。若决定引入桥，先做「in-system ABAP bridge」独立 ADR（安全评审、部署边界、`$TMP` 清理、ABAP 语法下限、版本检测），再谈 G/L 章能力。
5. **经典 GUI 资产（L1–L6）与 E8**：**默认不做**；维持 `docs/dev-workflow.md` 现有「SE51/选择屏幕/ALV」指引，并明确 agent 遇到 Dynpro/SmartForm 请求时的拒绝文案与替代建议。若业务强需求，再按桥项目单独立项。
6. **保留设计决定**：`adt_release_transport` 不开放（人工释放）；不复制 atlas 的 Rust 内核/二进制分发、独立 HTTP MCP/JWT/CORS、JSONL 台账工具（宿主已有日志面）。`adt_call` 只做只读 GET 且 discovery 校验，避免绕过策略。

---

## 5. 未验证与存疑点清单

| # | 点 | 说明 |
|---|---|---|
| 1 | atlas 内核实现 | 未公开、未运行、未提取；所有 atlas 能力来自文档声明，不代表已在真机验证 |
| 2 | atlas 文档自相矛盾处 | G1–G5 版本表标 ADT ✅ 与项目符号「写走 bridge」冲突；G3 版本格同时标 ADT/Bridge；落地 ENHS/ENHO 前必须按后端抓请求确认 |
| 3 | atlas 公开发布版受限章节 | `RELEASE-PROFILE.zh-CN.md` 明确关闭包/CDS-RAP/增强/传输/GUI/SmartForm/事务码等章节，见到的「能力」是完整矩阵设计，不等于公开试用版可调用 |
| 4 | 我方 37 工具的能力口径 | 来自 `docs/tool-reference.md`、`docs/dev-workflow.md`、`src/typeregistry.ts` 与测试 pin；未在本次对真机重新逐项实测 |
| 5 | 7.50 vs 8.16 差异 | 本仓已有后端验证记录集中在 deloitte-kic / impc-dev（4.x/S4C）与 DELHI 等；7.50 的 DDIC/包/增强桥路径在 atlas 文档中大量依赖 bridge，我仓如不做桥，应在错误里按 discovery 如实报缺失 |
| 6 | RAP 8.16 激活/清理 | F9 的 BDEF 激活 `Type <自身> is unknown` 与 F13 的 OData V4 publish `RAP_SERVICES_ADT 021` 是 atlas 文档记录的 8.16 实测陷阱，仍需本仓在自己目的地复核 |
| 7 | 清理 gateway 行 | atlas 文档称 cleanup 走系统内 `/IWFND/MAINT_SERVICE` 或通用删除 `IWMO/IWSV/IWSG/IWOM/OA2S`；是否需要桥取决于后端是否暴露通用删除，需真机确认 |

---

## 6. Eclipse 插件证据回填（2026-12-30）

> 来源：两处本机 SAP ADT 插件集（`~/.p2/pool/plugins` 1,867 个 `com.sap.adt.*.jar` + AmazonQ 插件目录 535 个）按 bundle 取最高版本 → **279 个 bundle**；抽取去重得 278 条 `/sap/bc/adt/...` 路径字面量、17 条 URI 模板、506 个 `application/vnd.sap.adt.*` 媒体类型、702 条 `sap.com/adt|wbobj` 关系 URI。完整端点总表与 kic 只读实测见 `docs/eclipse-adt-plugin-analysis.md` §8。
> 标记：**插件有证据** = bundle 常量里有端点/模板/媒体/关系（插件里有证据，不代表后端一定实现）；**kic 已实测** = 2026-12-30 对 kic 做只读 GET 得到 200/405/406/400/404（结果见分析文档 §8.6）；**kic 未实测** = 仅插件证据。
> **2026-12-30 第二批已落地（零新工具，并入现有 adt_object_types / adt_system_info）**：① B1 校验扩展参数 `behaviorDefinition/superClass/template`（`adt_object_types` validate 形，4eda962）；② BDEF implementationtypevalues（`adt_object_types {bdefImplementationTypes:true, entityName}`，2b41f11）；③ classification supportedTypes（`adt_object_types {classificationTypes:true}`，2efba8e）；④ compatibility graph（`adt_system_info {compatibility:true}`，d26ed0d）；⑤ RAP 对象生成器 list + content/schema/uiconfig（`adt_object_types {generators:true}` / `{generator, generatorPart, referencedObject}`，aa312a3）。下文对应行状态已标「✅ 已实现」。

### 6.1 新坐实的差距项（57 条）

| ID | 能力 | 端点 / 参数 / 媒体 + 来源 bundle/类 | 状态 |
|---|---|---|---|
| A3 | 会话状态/重置 | `/sap/bc/adt/core/http/sessions` + `core.http.session.v1/v2/v3+xml`（communication / IHttpSystemConnection） | 插件有证据；kic 406（需专用 Accept） |
| A8 | 系统环境 | `/sap/bc/adt/system/users`（communication / LogContentFiltersForConnectivity） | 插件有证据；kic 406 |
| A9 | 运行时与安全事实 | `/sap/bc/adt/core/http/reentranceticket`（destinations / SamlWithReentranceTicketAuthenticationHandler） | 插件有证据；kic 未实测 |
| A26 | 删除 check/cascade | `/sap/bc/adt/deletion/check`、`/deletion/delete`（compatibility / DiscoveryContentHandler） | 插件有证据；kic 405（check，POST-only） |
| A27 | 包元数据 | `/sap/bc/adt/pak/packages`、`/pak/packages/`、`/packages`（packages / PackageUriBuilder、plugin.xml） | 插件有证据；kic 未实测 |
| A28 | 包约定与创建约束 | `/sap/bc/adt/packages/valuehelps/{transportlayers,softwarecomponents,applicationcomponents,translationrelevances,abaplanguageversions}`（compatibility） | 插件有证据；kic 200（transportlayers 1 项、softwarecomponents 98 项） |
| A31 | 包树 | `/pak/packages/` + `/vit/wb/object_type/devck/object_name/`（PackageUriBuilder）；`/repository/nodestructure`（ris.search / RepositoryTreeService，候选） | 插件有证据；nodestructure kic 405 |
| A32 | BOPF 业务对象 | `/sap/bc/adt/bopf/{businessobjects,extension/businessobjects,draftObject,nodeProperty,newAttributeBinding,actionExportingParameter}`（bopf.businessobject / plugin.xml；compatibility） | 插件有证据 |
| B1 | 创建前名称校验 | `POST /sap/bc/adt/oo/validation/objectname`，参数 `objname,objtype,packagename,description,superClass,behaviorDefinition,template`（oo / AbapClifCheckService）；`/messageclass/validation{?objname,description}` | 插件有证据；kic 405（GET） — **✅ 已实现（4eda962）**：`adt_object_types` validate 形增 `behaviorDefinition/superClass/template`（kic：错误 BDEF → 400 BehaviorImplementationGenerationError、不存在超类 → 400 InvalidClifName、模板不可用 → 400，均转为校验失败结果） |
| B2 | 文本元素 | `/sap/bc/adt/textelements/{programs,classes,functiongroups}`（textelements / plugin.xml） | 插件有证据 |
| B6 | 语法检查 + 报告器 | relation `http://www.sap.com/adt/categories/check/relations/reporters` | 插件有证据 |
| B8 | 未激活清单 | relation `http://www.sap.com/adt/relations/activation/inactiveobjects/update` + `inactivectsobjects.v1/v2+xml` | 插件有证据 |
| C4 | 仓库分面/虚拟文件夹 | `/repository/informationsystem/virtualfolders`（POST）+ `repository.virtualfolders.request/result.v1+xml` + `categories/repository/virtualfolders/{contents,facetvalidation}` | 插件有证据；kic 405 |
| C5 | 仓库词表 | `/repository/informationsystem/metadata`（405）+ `/packages/valuehelps/abaplanguageversions` + `ris/facets` + `facets.v1+xml` | 插件有证据；kic 405 |
| C6 | 对象 URI | `/sap/bc/adt/navigation/target`（tools.core / AbapNavigationServices）+ 通用 `vit/wb/object_type/<t>/object_name/<n>` 形态 | 插件有证据 |
| C7 | URI 反查仓库标识 | `/repository/informationsystem/fullnamemapping`（ris.whereused / RisWhereUsedMapper） | 插件有证据 |
| C8 | nodepath | `/repository/nodepath`（ris.search / RepositoryTreePathService） | 插件有证据 |
| C9 | 关键字文档 | relations `docu/abap/langu/docu`、`docu/abap/langu/docu/query`、`docu/{bdef,dcl,ddl,ddla,ddlx,srvd}/langu` + `docu.v1+html` | 插件有证据 |
| C10 | 对象关系图 | `/sap/bc/adt/objectrelations/components`（bdef.ui tour；compatibility） | 插件有证据 |
| C11 | 关系网络 | `/sap/bc/adt/objectrelations/network`（compatibility；tools.core） | 插件有证据 |
| C12 | 对象分类 | `/sap/bc/adt/classifications`、`/classifications/{0}`、`/classifications/api/supportedTypes`（classification / plugin.xml；featuretoggle.ui / AddToggledObjectWizard） | 插件有证据；kic supportedTypes 200（18 项）、裸列表 400 — **✅ 已实现（2efba8e）**：`adt_object_types {classificationTypes:true}`（kic：18 个类型名 BADI_DEF/CDS_STOB/CLAS/DOMA/DTEL/FUNC/INTF/MSAG/SHLP/TABL/TTYP/TYPE/XSLT/AUTH/BDEF/SUSO/ENHS/DDLS）；分类写操作不在本批范围 |
| C13 | ABAP Doc / KTD | `/sap/bc/adt/documentation/ktd/documents/{...}`（bdef.ui tour）；`/sap/bc/adt/abapsource/abapdoc` relation；`abapsource.abapdoc.exportjobs.v1+xml` / `exportresults.v1+zip`；`sktdv2+xml`；`dita/documentation` | 插件有证据 |
| C14 | 权限对象 APS/IAM | media `aps.common.{actvtdetail,authdetail,restrictionsvh}+xml`、`aps.iam.appcreationtypes+xml`、`auth.{authabaplanguageversion,authcolsearchhelp,authdtelallowed,objfldsearchhelp}+xml` | 插件有证据（仅媒体；kic 未实测） |
| D5 | 类型层级 | `/sap/bc/adt/abapsource/typehierarchy`（tools.abapsource / HierachyDiscovery）+ `typehierachy.result.v1+xml` | 插件有证据；kic 405 |
| D6 | 元素信息 | `/sap/bc/adt/abapsource/codecompletion/elementinfo?uri`（tools.abapsource / AdtCodeElementInformationDiscovery） | 插件有证据 |
| D7 | where-used snippets | `/repository/informationsystem/usageSnippets`（compatibility） | 插件有证据；kic 405 |
| D13 | 重命名重构 | `/sap/bc/adt/refactorings?step=evaluate` + `refactorings` genericrefactoring 媒体 + 提供者 ID（`quickfixes/proposals/providers/refactoring/quickfixes/qf_rename` 等） | 插件有证据 |
| D14 | 迁包 | `/sap/bc/adt/refactorings`（refactoring / RefactoringService） | 插件有证据 |
| D15 | 符号出现位置 | `/sap/bc/adt/abapsource/occurencemarkers`（tools.abapsource / OccurrenceFinderServices）+ `occurrencemarkers` relation | 插件有证据 |
| D16 | 代码补全 | `/sap/bc/adt/abapsource/codecompletion/{proposal,insertion}`（CodeCompletionService）+ `codeCompletionProposals.v1–v4+xml` | 插件有证据 |
| D17 | 跳转定义 | `/sap/bc/adt/navigation/target` | 插件有证据 |
| D20 | 函数组/模块 | `/sap/bc/adt/functions/groups/{...}`（functions / plugin.xml） | 插件有证据 |
| E2 | 表技术设置 | media `ddic.technicalsettings.v1+xml` | 插件有证据（仅媒体） |
| E9 | 消息类长文本 | `/sap/bc/adt/longtextdoc/messageclass/{...}`、`longtextdoc/codecompletion/templates`、`messageclass/validation{?objname,description}`（messageclass.ui / ShowPreviewForMarkDown、LongTextSourceService、MessageClassCheckNameService） | 插件有证据；kic 空尾 404（需对象名） |
| F1 | DDLS CREATE VIEW SQL | media `ddl.createStatements+xml`、`ddl.ddlObjectReferences.v2–v4+xml` | 插件有证据（仅媒体） |
| F2 | CDS 依赖图 | `/sap/bc/adt/ddic/ddl/dependencies/graphdata.*`（cds.ddl.ui/plugin.xml）+ relation `categories/ddic/ddl/dependencies/graphdata` + `cds.dependencies.{analysis,objectinfo}.v1+xml` | 插件有证据 |
| F3 | CDS 字段信息 | `/sap/bc/adt/ddic/ddl/elementinfo`（`path` 多值 + 5 flags；cds.ddl / DdlElementInfoService、DdlPathQualificationService、BaseDdlCodeElementInfoService） | 插件有证据；kic GET 模式 `<实体>.<字段>` 200 非空（STOB/DOF / TABL/DTF） — **✅ 已实现（第三轮）**：`adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}`；POST 带源必须 `$node.` 且仅层次伪实体有效 |
| F5 | CDS 测试替身 | relations `aunit/dbtestdoubles/cds/{dependencies,dependencies/info,testcases,testclass/source,validation}` + `aunit.dbtestdoubles.cds.*` 媒体 + `aunit.cds.dependencies.*` | 插件有证据 |
| F11 | DDLA 注解定义 | `/sap/bc/adt/ddic/ddla/sources/...`（cds.ddla / plugin.xml）+ `cds.annotation.definitions.v1/v2+xml` | 插件有证据 |
| F12 | 服务绑定类型 | relations `http://www.sap.com/adt/businessservices/servicebinding/bindingtypes/{release,schema,uiconfig}`（cds.servicebinding） | 插件有证据 |
| F13 | 服务绑定发布/撤销/清理 | `/sap/bc/adt/businessservices/bindings`（cds.servicebinding / plugin.xml）+ `odatav2/{publishjobs,unpublishjobs,feap,fiorielementspreview}`、`odatav4/{publishjobs,unpublishjobs}`（ServiceBindingServices、FioriElementsPreviewBackEndCall）+ `businessservices/release/{?objectname,bindtype,bindtypeversion,repositoryid,servicename,serviceversion}` 模板 | 插件有证据 |
| G1 | BAdI 定义（ENHS） | `enh.enhancementimplementations.v1+xml`、`enh.enhancements.v2/v3+xml`、`enhancements/enho`、`abapsource/enhancements` | 插件有证据（路径为 discovery relation 动态取） |
| G2 | 增强点（ENHS） | `enh.enhancements.v2/v3`、`enh.enhancementoptions.v2`、`enhancements/enhs`、`enhancements/enhsxs/.+`（tools.abapsource.ui/plugin.xml） | 插件有证据 |
| G4 | BAdI 实现（ENHO） | `enh.enhoxhb.v3/v4+xml` + `enhancements/enhoxh/.+`（plugin.xml） | 插件有证据 |
| G5 | 隐式增强钩子（ENHO） | `enh.enhoxhh.v1/v2/v3+xml` + relation `enhancementOptions/enho` | 插件有证据 |
| H2 | 传输创建/目标/项目 | `/sap/bc/adt/cts/transportrequests?targets=true`、`/cts/transportrequests/searchconfiguration`、`/cts/transportrequests/{id}/objectkeys?*`（tm.ui tour；tm.model / ObjectsWithKeysUtil）+ `cts/transportrequests/valuehelp/{attribute,ctsproject,object,target}` | 插件有证据 |
| I1 | ATC 变体 | relation `atc/relations/variants/referenceVariant` + `atc/relations/results/*` | 插件有证据 |
| I2 | ATC 自动修正工作清单 | `atc.autoqf.{preview,proposal,selection}.v1+xml` + relation `http://www.sap.com/adt/atc/autoquickfix` | 插件有证据（媒体/关系） |
| I5 | 覆盖率 | `coverage.{cope,coveredobjects,measurements}.v1+xml` + `runtime/traces/coverage/results/{statements,bulkstatements}`、`measurements/coveredobjects` | 插件有证据（媒体/关系） |
| I6 | 源码清理 | `/sap/bc/adt/abapsource/cleanup/source`（tools.abapsource / AbapSourceCleanupService） | 插件有证据 |
| I7 | ABAP 美化器 | relation `categories/abapsource/prettyprinter` + `prettyprintersettings` + `ppsettings.v2–v5+xml` + `ddl.prettyPrinterConfiguration.v1+xml` | 插件有证据 |
| J2 | ABAP 跟踪（ST12） | `/sap/bc/adt/runtime/traces/abaptraces` + `requests` + `objecttypes/*`（9 值）+ `processtypes/*`（8 值）（profiler / ProfilerUriDiscovery、BufferedObjectTypes、BufferedProcessTypes） | 插件有证据 |
| J3 | Cross Trace | `/sap/bc/adt/crosstrace/traces/...`（crosstrace.ui）+ `crosstrace.{traces,records,activations,urimapping}.v1+xml`、`trace.full.v1+json` | 插件有证据 |
| J4 | SQL Monitor | `/sap/bc/adt/sqlm`（tools.sqlm.model / ISqlmDiscovery）+ tools.sqlm 视图跳转 | 插件有证据 |
| J5 | 动态日志点 | `/sap/bc/adt/dlp/logpoints`（compatibility / DiscoveryContentHandler） | 插件有证据 |
| K3 | 按 DDL 源名读 CDS 数据 | `/sap/bc/adt/datapreview/cds`（compatibility）+ `ddlSourceName`/`rowNumber` 参数惯例 | 插件有证据；kic 400（参数名口径待核） |
| M1 | Cloud 就绪性与 API 发布契约 | `/sap/bc/adt/apireleases/{meta,meta/features,meta/supportedcontracts,apis/...}`（apireleasestate/plugin.xml；compatibility）+ `apirelease.v2–v11+xml` 系列 + `apireleasecontract*` | 插件有证据；kic meta 400（需参数） |

**计数**：上表 57 条 gap ID 有新增插件证据（其中 20 条同时有 kic 只读路由/结果实测：A3、A8、A26、A28、A31(nodestructure)、C4、C5、C12、D5、D7、B1、E9、F3、K3、M1 等）。A2/A4/A7/C1/I3/I4/J1 等既有已实现或已覆盖项不重复计入。

### 6.2 130 条之外的新候选（插件里有证据，可评为新能力）

| 候选 | 端点 / 媒体（来源） | 状态 |
|---|---|---|
| N1 兼容性图 | `/sap/bc/adt/compatibility/graph`（compatibility / GraphProviderFactory） | kic 200（32,008 B） — **✅ 已实现（d26ed0d）**：`adt_system_info {compatibility:true}`（kic：207 节点 / 105 边 / 67 命名空间） |
| N2 代理 URI 映射 | `/sap/bc/adt/repository/proxyurimappings`（tools.core / ProxyUri） | kic 405（POST-only） |
| N3 仓库树节点 | `/sap/bc/adt/repository/nodestructure`（ris.search / RepositoryTreeService） | kic 405 |
| N4 类型结构 | `/sap/bc/adt/repository/typestructure`（tools.core / RepositoryWbTypeService） | 插件有证据；kic 未实测 |
| N5 参数清单 | `/sap/bc/adt/params/all/` | kic 404 |
| N6 RFC 目标清单 | `/sap/bc/adt/rfc/destinations`（RfcDestinationsUriDiscovery） | kic 404 |
| N7 AQD/ATO | `/sap/bc/adt/ana/aqd/{ddlsource/{object_name}/source/main,ato/settings}` | 插件有证据；kic 未实测 |
| N8 NHI | `/sap/bc/adt/nhi/{dbprocedures,deliveryunits,deliveryunitproxies,validation,vendors}`（nhi.core） | 插件有证据；kic 未实测 |
| N9 SQL 脚本/DB 过程代理 | `/sap/bc/adt/ddic/sqlscripts/validation`、`/ddic/dbprocedureproxies/` | 插件有证据；kic 未实测 |
| N10 传输长描述 IDE 动作 | `/sap/bc/adt/ideactions/{objects,runtime}/scts_gen_long_desc[/runs]`（tm.ui） | 插件有证据；kic 未实测 |
| N11 通用 feed | `/sap/bc/adt/feeds`（FeedReaderUriDiscovery） | 插件有证据 |
| N12 长文本补全模板 | `longtextdoc/codecompletion/templates` | 插件有证据 |
| N13 DDIC 经典视图 | `/sap/bc/adt/ddic/views`、`/ddic/views/`（ddic.view） | 插件有证据 |
| N14 类型组 | `/sap/bc/adt/ddic/typegroups/...` | 插件有证据 |
| N15 XSLT 转换 | `/sap/bc/adt/xslt/transformations`（transformation） | 插件有证据 |
| N16 内存快照 | `/sap/bc/adt/runtime/memory/{snapshots/,snapshots/{id},snapdelta}`（memoryanalysis.ui） | 插件有证据 |
| N17 AMDP 数据预览 | `/sap/bc/adt/datapreview/amdp`（及 `amdp/amdp`）+ `datapreview.amdp.v1+xml` | 插件有证据 |
| N18 Web Dynpro（WDY）对象族 | 20+ `/sap/bc/adt/wdy/{applications,views,windows,componentcontrollers,customcontrollers,interfacecontrollers,componentinterfaces,components,applicationconfig,componentconfig,fpm*,interfaceviews,launchconfiguration,search}` | 插件有证据；kic 未实测 |
| N19 ADT Chat / AI 面 | `chat.*`/`ai.mark.code.v1+json` 媒体 + `/atc/findings/itemid/{32hex}/index/...`（chatassistant / ChatAgentsClient） | 插件有证据；不是开发对象能力 |
| N20 Quickfix 提供者 ID | `quickfixes/proposals/providers/<provider>/quickfixes/<id>`（如 `qf_rename`、`nf_create_cdstest_fill_testdat`） | 插件有证据 |
| N21 FEAP/消费模型 | `businessservices/odatav2/{feap,fiorielementspreview}`、`businessservices/consmodels`、`serviceconsumptionmodel.v4–v6+xml` | 插件有证据 |
| N22 传输日志文件 | `/sap/bc/adt/logs/file/{...}`（tm.ui / DisplayTransportLogs） | 插件有证据 |
| N23 RAP 对象生成器读取 | `/sap/bc/adt/repository/generators`（feed）+ 各生成器 `…/{content,schema,uiconfig}`（objectgenerator / IObjectGeneratorConstants；业务配置 smbc 同构） | kic 200（3 生成器 × content/schema/uiconfig 全 200） — **✅ 已实现（aa312a3）**：`adt_object_types {generators:true}` / `{generator, generatorPart, referencedObject}`；生成 POST（generationLink）仍未验证/不做 |

### 6.3 重点结论（与 `docs/eclipse-adt-plugin-analysis.md` §8.8 同步）

- **F3（第三轮已落地）**：`DdlElementInfoService.getElementInfoInternal` 的 predicate 只把 `$node*` 路径送去 POST/改写分支；**普通限定路径走 GET**（无正文）——`<实体或数据源>.<字段>`（`I_SALESORDERITEM.SalesOrder`、`ZADT_LHC_ROOT.Id`、`zadt_lhc_tab.id`）在 kic 200 返回 STOB/DOF / TABL/DTF elementInfo（key/type/length/dataElement/labels + `getFullTypeFieldInformation` 的 ddicBaseTable*；`$node.<field>` 改写 `DDDDL_HIERARCHY.<field>` 后取层次节点字段）。POST 带源仍要求 `$node.` 开头（否则 400 `Path does not start with $node`），且只对层次节点伪实体有效。**✅ 已实现**：`adt_object_read {part:'elementInfo', ddlPath, ddlFlags?}` + `client.ddlElementInfo()` + mock `hDdlElementInfo` + 测试（b1.test.ts）。
- **F10 / lhc_*（结论文档：kic 服务端不生成）**：279 个 bundle 无 `lhc` 字面量；Eclipse 向导只做 behaviorPool 创建 + `IF_BEHAVIOR_CLASS_GENERATION` 模板。第三轮在 kic 用合法已激活 BDEF（同名根视图实体 + `managed implementation in class … unique; strict(2)` + entity 级 impl/持久表/lock master/auth master instance/create·update·delete/mapping）按 wizard 原样（含 template + include(testclasses) + rootEntityRef，XSD 顺序 packageRef→template→include→rootEntityRef）建池类：模板生效（骨架 211→146 字符）但**无 `CLASS lhc_*`**；BDEF 再激活/类激活均成功、quickfix 无提案 → 无服务端端点可打，lhc 需客户端 scaffold。**behaviorPool 创建已实现（`bc38bdc`）**；**lhc 不落**。
- **RAP 生成器**：`uiservice`/`webapiservice`/`smbc` 的 content/schema/uiconfig 均可在 kic 只读取得（200）；content 默认 JSON 结构已记录（`general/businessObject.dataModelEntity/behavior{implementationType,implementationClass,draftTable}/serviceProjection/businessService.serviceDefinition+serviceBinding.bindingType`；`smbc` 另一套结构）；schema 为 JSON Schema（`rapassistant.json` / `mbcassistant.json`）。生成 POST 未验证（遵守只读）。
- **BDEF implementationtypevalues**：discovery relation `http://www.sap.com/adt/categories/bdef/implementationtypevalues`；`NewBdefWizard` 模板 property `implementation_type`（候选值来自该 named-item 服务），`BdefValidationService` 同读该 key；BDEF 编辑器补全/元素信息查询参数 `uri`、`searchWord`。 — **✅ 已实现（2b41f11）**：`adt_object_types {bdefImplementationTypes:true, entityName?}`（kic：无 name → 0 项；`I_SALESORDERITEM` → 1 项 `Managed;Unmanaged`；不适合实体 → 422 转带引导错误）。

---

## 附：本次对照资料清单

- 本地：`.research/abap-atlas_lessons.md`、`.research/abap-atlas_source_lessons.md`、`.research/abap-atlas-capability-zh.md`、`.research/repos/abap-atlas/`（v1.0.0 @ `f34d008`）
- 引擎仓：`docs/tool-reference.md`、`docs/dev-workflow.md`、`docs/architecture.md`、`docs/adt-protocol-notes.md`、`packages/adt-core/src/typeregistry.ts`、`packages/adt-core/test/agent_extras.test.ts`
- 本报告不修改任何实现代码；只新增本文件（本地提交，不 push）。
