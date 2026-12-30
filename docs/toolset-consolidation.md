# 工具集收敛精简分析 — 41 工具盘点 / 方案（2026-12-30）

> 状态：**分析方案（本轮不改实现）**。底稿为 `docs/tool-reference.md`（41 个注册工具全清单 + §12–§15 的「收敛备料」）、
> `packages/adt-core/src/tools/*`、测试 pin（`agent_extras` / `docs_catalog` / `fsmatrix`）以及 AgentChat 会话日志的调用频次样本。
> 前两次精简批次见 `docs/ddic-fsops-matrix-plan.md`（A 组：9 CRUD → 4，40 → 32）、`docs/tool-consolidation-plan.md`（C/D/E 组：32 → 32 中的 8 项合并，最终 32）。本文件是**第三批（收敛）候选评估**，不含任何代码改动。

## 0. 结论摘要

| 档位 | 变更 | 工具数 |
|---|---|---|
| 现状 | — | **41** |
| **推荐档（建议先做）** | C1 `adt_element_info` → `adt_object_read {part:'elementInfo'}`；C2 `adt_format` → `adt_object_read {part:'formatted'}`；C3 `adt_transport_diff` → `adt_transports {number, diff:true}` | **41 → 38**（−3） |
| 可选扩档（需产品裁决） | O1 `adt_dumps` + `adt_gateway_errors` → `adt_error_log {source:'dump'\|'gateway'}`；O2 `adt_run_unit_tests` + `adt_run_atc` → `adt_run_tests {kind:'unit'\|'atc'}` | 38 → 36（−2） |
| 明确不并/不删 | 其余 36（含 `adt_keyword_doc`、`adt_call`、`adt_selfcheck`、`adt_debug`、ATC 族、锁族、目的地族等）— 理由见 §4.3 | 保持 |

**推荐先做的一步**：Phase 1 = C1（`adt_element_info` 并入 `adt_object_read {part:'elementInfo'}`）。
理由：① `adt_object_read` 已是「一对象一门」的 part 聚合面（`textelements`/`meta`/`outline`/`boStructure`/`validation`/`dynpro`/`cua`/`dependencies` 先例齐备）；② 它是 B0 新工具（零历史调用，无存量迁移面）；③ 纯只读、零策略门、wire 形态不变（无真机回归负担）；④ 单步可回滚（单 commit revert）。C2/C3 依序跟进即可，三步都做完后进入 38。

---

## 1. 方法与数据口径

- **现状清单**：`node scripts/count-tools.mjs` → `registered: 41`；逐工具参数/返回/策略取自 `docs/tool-reference.md` 与源码 `packages/adt-core/src/tools/*.ts`。
- **调用频次样本**：AgentChat 数据根 `agents/*/sessions/**/messages.jsonl`（新版 `step/tool-call` 记录）与 `subcalls.jsonl.migrated`（旧版 `tool-result` 记录）全量扫描，按 `name` 以 `adt_` 开头的调用计数。
  - 口径与局限：**仅 `__abap_dev__` 一个 Agent 的会话日志**，跨 3,202 个 messages 文件 / 4,062 个 jsonl；两代格式合并后共 **2,890 条 `adt_*` 调用记录**（新版 275 + 旧版迁移 2,615）；`subcalls` 为历史迁移档案，未做会话去重，只用于**相对频次排序**，不是生产遥测。
  - B0 四工具（`adt_keyword_doc`/`adt_element_info`/`adt_format`/`adt_call`）是 2026-12-30 当天新增，样本里 0 调用属正常。
- **落选判例**：`docs/tool-consolidation-plan.md` §2（ping/versions/check-activate/gate/锁/cochange 等已作过评审结论），本文件继承而不翻烧饼。

### 1.1 调用频次样本（合并两代日志，降序）

| # | 工具 | 调用 | # | 工具 | 调用 |
|---|---|---|---|---|---|
| 1 | `adt_object_read` | 1190 | 15 | `adt_system_info` | 24 |
| 2 | `adt_data_preview` | 575 | 16 | `adt_batch` | 21 |
| 3 | `adt_search` | 220 | 17 | `adt_object_versions` | 18 |
| 4 | `adt_activate` | 177 | 18 | `adt_check` | 16 |
| 5 | `adt_object_edit` | 175 | 19 | `adt_unlock_all` | 12 |
| 6 | `adt_execute` | 91 | 20 | `adt_lock_info` | 10 |
| 7 | `adt_version_diff` | 62 | 21 | `adt_permissions` | 10 |
| 8 | `adt_object_write` | 61 | 22 | `adt_create_destination` | 10 |
| 9 | `adt_object_delete` | 45 | 23 | `adt_where_used` | 7 |
| 10 | `adt_list_destinations` | 38 | 24 | `adt_release_gate` | 3 |
| 11 | `adt_transports` | 34 | 25 | `adt_run_atc` | 2 |
| 12 | `adt_export_objects` | 30 | 26 | `adt_cochange` | 2 |
| 13 | `adt_dumps` | 28 | 27 | `adt_run_unit_tests` | 1 |
| 14 | `adt_ping` | 27 | 28 | `adt_local_check` | 1 |

**0 调用（13 个，样本内）**：`adt_atc_exemption`、`adt_atc_runs`、`adt_call`、`adt_debug`、`adt_element_info`、`adt_format`、`adt_gateway_errors`、`adt_keyword_doc`、`adt_list_gui_connections`、`adt_object_types`、`adt_quickfix`、`adt_selfcheck`、`adt_transport_diff`。
（其中 4 个是当天新增；其余 9 个是低频治理/运维/质量面。**低频 ≠ 可删**——每个都覆盖了唯一的 SAP 服务面或策略边界，见 §4.3。）

**读法**：高频主干集中在「对象四件套 + 数据预览 + 搜索 + 激活 + 执行 + 版本 diff」；收敛收益不在砍掉低频入口，而在**把同一对象/同一事实面的零散小工具折回已有聚合面**（part / 模式参数 / action 枚举），减少模型在扁平目录里选错工具的代价。

---

## 2. 全量 41 工具盘点

> 列：「权限」= access 标注（read/write）+ 策略门；「场景」= 典型调用场景；「调用」= §1.1 样本计数（`—` = 0）；
> 「可并点」= 与其它工具的参数/事实面重叠；「建议」= §4 方案编号或「保留」。

### 2.1 系统与连接（7）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_list_destinations` | 枚举并 ping 全部目的地（无参） | 连接摸底/第一诊断 | 38 | 与 `adt_ping`（单目的地）同事实面，但一个无参多目的地、一个单点；`adt_permissions` 无参 | 保留（落选先例见 consolidation-plan §2） |
| `adt_list_gui_connections` | 搜本机 SAP Logon 清单 + 端口探测（query/limit/probe） | 对话式建连：从 GUI 导入 | — | 与 `adt_create_destination {guiUuid}` 配套；输出是建连输入 | 保留（建连链路唯一入口） |
| `adt_create_destination` | 写工作区 destinations.yaml（guiUuid 或 name+url+策略键） | 建连/改策略 | 10 | 与 `adt_permissions`/`adt_ping` 同属运维面 | 保留 |
| `adt_system_info` | SID/release/abapCloud/features（destination） | 版本适配判断/巡检 | 24 | 与 `adt_ping`（可达性）互补；落选先例「ping 并入 system_info 不划算」 | 保留 |
| `adt_ping` | 单目的地可达性+认证 | 凭证/网络第一诊断 | 27 | 同上 | 保留（先例落选） |
| `adt_permissions` | 生效策略快照（无参） | 写前确认策略 | 10 | 无参自省，与 system_info 的 destination 入参不同 | 保留 |
| `adt_selfcheck` | 只读能力巡检 sweep（可选探针对象） | 新系统接入/升级回归 | — | 覆盖工具名清单（COVERED_TOOLS / UNPROBED_TOOLS）随目录联动 | 保留（诊断 oracle，不可省） |

### 2.2 搜索与浏览（3，含 where_used / cochange）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_search` | 对象名+源码全文双通道（query/operation/packageName/objectType/maxResults/offset） | 找对象、找代码 | 220 | `adt_call` 不替代（结构化解析+分页+包过滤） | 保留 |
| `adt_where_used` | 引用分析（对象三元组/enableAllTypes） | 改前影响面 | 7 | 与 `adt_cochange` 同为「影响分析」但数据面不同（usageReferences vs 版本+传输） | 保留（可选 O3，不推荐） |
| `adt_cochange` | 传输共变（objects/top/maxTransports） | 改前回归范围 | 2 | 同上；受 enableTransports 门 | 保留 |

### 2.3 创建侧发现（1）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_object_types` | 四形合一：无 name=可创建类型目录；name+type=创建前校验；`bindingTypes:true`=F12 绑定类型；`packageValueHelp`=A28 包价值帮助 | 建前发现/校验 | — | 已吸收 F12/A28（§13/§15 收敛备料已落地）；`adt_object_read {type:'DEVC', name}` 是包成员读取，非发现 | 保留（发现面聚合点；不再并入其它） |

### 2.4 对象 CRUD — fs_ops 四工具（4）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_object_read` | 源码/结构化/包成员；无 name=能力矩阵卡；`part`: source(默认)/textelements/meta/outline/boStructure/validation/dynpro/cua/dependencies；window/method/context/raw | 读对象、读各 face | 1190 | **已是本族 part 聚合面**；B0 的 `elementInfo`/`formatted` 可并入（C1/C2） | **扩 part（C1/C2 承接点）** |
| `adt_object_write` | 创建/覆盖；source/fields/properties/...；`part:'dynpro'`；SRVB bindingType+serviceDefinition；activate/override/transport | 新建/覆盖 | 61 | 与 `adt_object_edit` 同为写面（create vs modify 语义已定） | 保留（可加 `pretty`? 见 §4.4 否决） |
| `adt_object_edit` | 既有对象 read-then-patch；OCC；mode block/method；结构化补丁；不接 `part:'dynpro'`（提示用 write+override） | 改既有对象 | 175 | 同上 | 保留 |
| `adt_object_delete` | 删除（现代服务+legacy 回退）；`part:'dynpro'` | 拆除误建 | 45 | — | 保留 |

### 2.5 激活与语法（2）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_check` | checkrun（objects）；read-only 无策略门；每条消息带 objectName | 改后/写前语法检查 | 16 | `adt_activate {checkOnly:true}` 是激活预审形态（范围更宽，受策略门） | 保留（先例落选：语义区分是教学重点） |
| `adt_activate` | 激活（objects）；无 objects=未激活清单；`checkOnly`；SRVB `action:'publish'\|'unpublish'`+serviceVersion | 激活、未激活巡检、发布绑定 | 177 | 四形合一（激活/清单/预审/发布）已是聚合面 | 保留 |

### 2.6 测试、ATC 与自动修正（5）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_run_unit_tests` | ABAP Unit 提交→轮询→JUnit（objects；超时 330s） | 单测 | 1 | 与 `adt_run_atc` 同输入形状（objects[]）+ 同异步轮询模式；输出结构不同 | 可选 O2（默认保留） |
| `adt_run_atc` | 启动 ATC run（objects/variant；超时 660s） | 质量扫描 | 2 | 同上；与 `adt_atc_runs` 是「跑」vs「查」 | 保留（可选 O2） |
| `adt_atc_runs` | 无 displayId=列表 / 带 displayId=详情形（includeExemptedFindings） | ATC 结果自省 | — | 与 `adt_run_atc` 输出互补（P1–P4 以列表为准） | 保留（先例：run vs list/detail 分工） |
| `adt_quickfix` | evaluate（line/column→proposals）/ apply（proposalUri+userContent→deltas+patchedSource）；绝不落库 | ATC/语法 finding 自动修正 | — | 与 `adt_atc_exemption` 同为「finding 后续动作」但一个是修、一个是豁免申请（含 confirm 门） | 保留 |
| `adt_atc_exemption` | action: findings/proposal/approvers/reasons/submit（submit 需 confirm）；治理流 | 误报豁免申请 | — | 同上 | 保留（治理流，不与修正引擎合并） |

### 2.7 传输与版本（4）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_object_versions` | 版本历史 Atom feed（对象三元组） | 查变更/传输号 | 18 | 与 `adt_version_diff`（先例落选：diff 已带 versions[] 发现入口） | 保留 |
| `adt_transports` | 无 number=列表（allUsers/status）/ 带 number=详情（含 items[]） | 查/选请求、请求终检 | 34 | **`adt_transport_diff` 入参同为 `number`，策略门同族（enableTransports+allowedTransports）** | 扩 mode（C3 承接点） |
| `adt_version_diff` | from/to（默认 saved vs active）；unified diff；带 versions[] | 写后/激活后复核 | 62 | 与 object_versions 先例落选 | 保留 |
| `adt_transport_diff` | number* + objects? + context?；逐对象版本 diff（客户端合成）；策略 enableTransports + allowedTransports | 人工释放前评审材料 | — | **与 `adt_transports {number}` 同键、同门、同族** | **并参 C3 → `adt_transports {number, diff:true}`** |

### 2.8 锁（2）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_lock_info` | 查后端锁状态（只读） | 排查编辑锁 | 10 | 与 `adt_unlock_all` 数据面不同（后端锁 vs 插件账本） | 保留（先例落选） |
| `adt_unlock_all` | 重放持久锁账本 + 显式 objects；dryRun | 清理残留锁 | 12 | 同上 | 保留 |

### 2.9 批量与门禁（4）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_batch` | 协议级 $batch（requests≤50；GET 默认，POST/PUT 需 allowWrites+allowBatchWrites） | 只读扇出 | 21 | 与 `adt_call`（单 GET）不同 wire；不可互替 | 保留 |
| `adt_export_objects` | 显式对象清单→本地 .abap（targetDir/maxObjects；600s） | 落盘给本地工具链 | 30 | objects[] 形状与 release_gate/run_* 相同（参数面统一机会，不并工具） | 保留 |
| `adt_local_check` | 离线 abaplint（dir/configPath/severity；无 destination） | 推前离线检查 | 1 | 纯本地，无 ADT 面 | 保留 |
| `adt_release_gate` | 语法+单测+ATC 三段一次出 verdict（packageName 或 objects；1200s） | 发布前门禁 | 3 | 与 run_unit/run_atc 是「编排+裁决」vs「全明细」先例落选 | 保留 |

### 2.10 执行与错误分析（3）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_execute` | 跑 PROG/CLAS（if_oo_adt_classrun）取控制台 | 行为验证 | 91 | 受 allowExecution；prd 硬拒 | 保留 |
| `adt_dumps` | ST22：无 dumpId=列表（user/from/to/top/skip）/ 带 dumpId=详情（view） | 运行期排障 | 28 | **与 `adt_gateway_errors` 参数/两形结构几乎同构**（user/from/to/top/skip ↔ 详情键 dumpId vs type+transactionId） | 保留（可选 O1） |
| `adt_gateway_errors` | /gw/errorlog：单工具两形（无 type+txId=列表 / 两者都传=详情） | OData/ICF 失败（无 dump 时） | — | 同上 | 保留（可选 O1） |

### 2.11 协变/数据/调试（3）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_cochange` | 见 §2.2 | — | 2 | — | 保留 |
| `adt_data_preview` | kind=TABL/VIEW/STRU/DDLS 或 sql；length/offset/associations；blockedTables 读侧治理 | SE16 式数据验证 | 575 | 唯一 row-returning 工具，独立引擎（sql-lint/compiler） | 保留 |
| `adt_debug` | 单工具九 action（listen/status/detach/.../setVariable） | 在线调试 | — | 已是合并成品（E 组） | 保留 |

### 2.12 B0 只读补全（4）

| 工具 | 职责/关键入参 | 场景 | 调用 | 可并点 | 建议 |
|---|---|---|---|---|---|
| `adt_keyword_doc` | 版本内语言文档（query/family/topic/language） | 写法对照目标 release | — | 无对象上下文；与 `adt_element_info` 同属「查语义」但语料不同（语言文档 vs 元素信息） | **保留独立**（合并会造出不诚实的名字，见 §4.3） |
| `adt_element_info` | 元素信息 D6：位置形（type+name/objectUri+line+column+source?）/ 全名形（fullName） | 编辑器 hover/F2：类型/长度/数据元素 | — | **与 `adt_object_read` 的 part 模式同构**；参数 line/column/source 与 read 的窗口互补 | **并参 C1 → `adt_object_read {part:'elementInfo'}`** |
| `adt_format` | 服务端美化器 I7（source 或 type+name；只读不写回） | 格式化源码/对象 | — | 只读变换，无对象也可用（source 形）；**不宜并入 write/edit（写工具带策略门/OCC，见 §4.4）** | **并参 C2 → `adt_object_read {part:'formatted'}`** |
| `adt_call` | 只读 GET 逃生口（path*/accept/maxBytes；拒 datapreview/$batch 路径） | 长尾只读端点（SQLM/跟踪列表等，§15） | — | 通用逃生口——**不并入 batch、也不把专用工具折进去** | **保留（唯一通用只读逃生口）** |

---

## 3. 收敛原则（沿用前两批判例）

1. **只动门面，不动引擎**：旧工具名不再注册，实现作为现有工具的 part/mode/引擎分支原样保留（与 A 组/C 组处置一致）。
2. **一对象一门、一事实面一门**：同一对象/同一事实的多个读面 → `part`；同一事实的列表/详情/变体 → 单工具形态；多个动作 → `action` 枚举。
3. **不为减数埋掉唯一入口/可发现性**：
   - 工具描述必须保留旧工具的核心关键词（RAG 检索选工具靠描述，不靠名字）——如 elementInfo 描述保留「element info / F2 / hover / 类型/长度/数据元素」，formatted 保留「pretty printer / 格式化」，diff 保留「unified diff / 传输评审」。
   - 语义不同的门（读 vs 写、策略门 vs 免门、短超时 vs 长超时）不合并。
   - 通用逃生口（`adt_call`）保持独立、保持只读 GET 收口；专用工具不折进逃生口。
4. **行为等价**：合并只改门面路由，不产生新 wire 形态（不新增协议端点）→ 不需要真机回归；单测覆盖路由即可。
5. **诚实矩阵/诚实报错**：不支持的 part/mode 按矩阵文案拒绝（现有 `fsUnsupportedMessage` 机制）。
6. **旧名可迁移**：并入 `index.ts` 的 `REMOVED_*_TOOLS` 与 `CONSOLIDATION_MIGRATION`（旧名 → 新面指针），文档留「已合并」索引。

---

## 4. 收敛方案明细

### 4.1 推荐档（41 → 38）

#### C1：`adt_element_info` → `adt_object_read {part:'elementInfo'}`

- **before**：`adt_element_info {type?, name?, objectUri?, fullName?, line?, column?, source?, destination?}`（独立工具，read，🔒）
- **after**：`adt_object_read {type?, name?, part:'elementInfo', line?, column?, fullName?, source?, destination?}`
  - 位置形：`type`+`name`（或 `objectUri`）+ `line`+`column`（+`source` 覆盖未保存文本）
  - 全名形：`part:'elementInfo'` + `fullName`（**允许省略 name**——这是 read 工具首次出现「无 name 但非矩阵卡」的 part，需在 §5 说明优先级规则并加测试）
- **返回**：与旧工具一致 `{mode, name?, elementType?, properties, empty, note?}`；fsops 路由层附加 `{verb:'read', type}`（read 输出 schema `additionalProperties: true`，兼容）。
- **路由**：`b0.ts` 的 elementInfo 引擎保留，作为 fsops read 路由的 `elementInfo` 分支；`part` 白名单在 fsops 路由处加 `'elementInfo'`。
- **可发现性**：`adt_object_read` 描述与 `part` 描述写入完整关键词；`REMOVED_*` + `CONSOLIDATION_MIGRATION` 给旧名指针。
- **风险**：无 name 的 part 优先级（`fullName` 存在 → elementInfo；否则仍矩阵卡）；schema 里 `part` 目前是自由 string，建议顺手在描述中列全（或改 enum，评估见 §5）。

#### C2：`adt_format` → `adt_object_read {part:'formatted'}`

- **before**：`adt_format {type?, name?, objectUri?, source?, destination?}`（独立工具，read，🔒）
- **after**：`adt_object_read {type?, name?, part:'formatted', source?, destination?}`
  - 对象形：`type`+`name`（读 ACTIVE 源码）→ 美化；文本形：`part:'formatted'` + `source`（**可无 name**）
- **返回**：与旧工具一致 `{via, name?, changed, inputLines, outputLines, source}`（+ 路由附加 verb/type）。
- **为什么不是 `adt_object_edit/write {pretty:true}`**：§12 收敛备料写过「可并入 edit/write 的 pretty:true」——**本轮否掉**：write/edit 是 policy-gated 写工具（OCC/锁/策略链路），format 是零策略门只读变换（可格式化手中文本，不落库）。并入写工具会让「只想格式化」的调用先撞写策略门，违反「读侧治理不误伤」。放在 `adt_object_read` 的 part 上保持 read 语义。
- **可发现性**：`part` 描述与工具描述保留「pretty printer / format / 美化」；输出 `source` 与 read 的主字段同名——文档需说明 `part:'formatted'` 时 `source` 是**格式化结果**而非对象原文。
- **风险**：`adt_object_read` 的输出 schema 里 `source` 语义复用（可接受，字段形状一致）；文本形无 name 的优先级同上。

#### C3：`adt_transport_diff` → `adt_transports {number, diff:true}`

- **before**：`adt_transport_diff {number*, objects?, context?, destination?}`（独立工具，read，🔒；策略 enableTransports + allowedTransports）
- **after**：`adt_transports {number?, allUsers?, status?, diff?, objects?, context?, destination?}`
  - 无 `number` → 列表形（不变）
  - `number` + `diff:true`（或 `mode:'diff'`）→ 传输内容 diff 形（原 `adt_transport_diff` 语义：任务号→父请求解析 + note；`objects` 白名单；`context` 0–10）
  - `number`（无 diff）→ 详情形（不变）
- **策略**：`diff` 分支必须保留 `assertTransportsEnabled` + `assertTransportAllowed`（旧 `adt_transport_diff` 的两道断言）；列表/详情形只受 enableTransports（现状 §6 说明）。
- **返回**：diff 形与原一致 `{number, objectCount, diffed, results[], note?}`。
- **可发现性**：`adt_transports` 描述写明「diff 形 = 请求内容的 unified diff（释放前评审材料）」——保留「unified diff / review / release」关键词。
- **风险**：`adt_transports` 描述/参数面进一步变宽（已有两形）；`OBJECT/context` 与详情形的参数共存需文档表格化；无。

### 4.2 可选扩档（38 → 36，需产品裁决，默认不做）

#### O1：`adt_dumps` + `adt_gateway_errors` → `adt_error_log {source:'dump'|'gateway', ...}`

> **2026-12-30 更新（已被取代）**：风栗 11:20 提议统一入口，经 kic 真机探测后扩展并更名为 **`adt_log_read`**（v1 = dump+gateway，v1.1 加 trace/sqlm；只读、零策略门）——见 [`docs/log-error-consolidation.md`](log-error-consolidation.md)。本文 O1 由该文取代（计数结论不变：推荐档 38 → 并入后 37）。

- 两工具参数几乎同构（list: `user/from/to/top/skip`；detail: `dumpId+view` vs `type+transactionId`），返回都有 list/detail 两形，都是只读无门。
- 合并后：`source` 必填（`dump`=ST22 / `gateway`=/gw/errorlog），其余参数按 source 分支条件必填。
- **风险**：两个 SAP 服务的输出细节差异大（ST22 分节 vs 网关错误服务信息/异常/源码摘录/调用栈）；RAG 检索关键词需要两个都写全；曾长期是两个独立「ST22 / OData 错误日志」概念。若工具预算不紧，**建议保留**（本次不推荐）。
- 若采纳：41 → 38 → 37（再叠加 O2 → 36）。

#### O2：`adt_run_unit_tests` + `adt_run_atc` → `adt_run_tests {kind:'unit'|'atc', objects, variant?}`

- 同输入（objects[]）+ 同异步模式（提交→轮询→解析）；不同超时预算（330s vs 660s）与结果形状（JUnit 方法级 vs findings/aggregates）。
- 合并后工具超时取 660s；输出按 kind 分支（schema 并集）。
- **风险**：`release_gate` 与两者的分工是已落选先例（编排 vs 明细）；合并两个「跑」工具会削弱「单测/ATC」两个明确检索词，且 `adt_run_unit_tests` 目前几乎无人调用（1 次）——收益 < 可发现性损失。**建议保留**（如采纳，属可选扩档）。

#### O3（评估后否）：`adt_where_used` + `adt_cochange` → `adt_impact`

- 同为影响分析但数据面不同（usageReferences vs 版本历史+传输条目），且 cochange 受 enableTransports 门。合并属于「为减数而混合不同数据面」——**不推荐**。

### 4.3 明确不并 / 不删（保留现状，附理由）

| 候选 | 结论 | 理由 |
|---|---|---|
| `adt_ping` + `adt_system_info` | 不并 | 已落选先例（consolidation-plan §2）；运维第一诊断步、参数面最小 |
| `adt_check` + `adt_activate {checkOnly}` | 不并 | 范围与门不同（checkrun 窄/无门 vs preaudit 宽/有门）；教学重点 |
| `adt_run_atc` / `adt_atc_runs` / `adt_release_gate` | 不并 | 「跑」/「查（list+detail）」/「编排+裁决」三种职责，先例落选 |
| `adt_quickfix` + `adt_atc_exemption` | 不并 | 修正引擎（不落库）vs 豁免治理流（submit 需 confirm） |
| `adt_object_versions` + `adt_version_diff` | 不并 | 先例落选（diff 已带回 versions[] 发现入口） |
| `adt_lock_info` + `adt_unlock_all` | 不并 | 后端锁（只读）vs 插件锁账本重放（有副作用），先例落选 |
| `adt_list_destinations` + `adt_system_info` + `adt_permissions` | 不并 | 无参 vs destination 入参 vs 无参策略快照；建连学习路径的三个独立入口 |
| `adt_keyword_doc` | 保留独立 | 语言文档无对象上下文；并入 `adt_object_read` 语义不诚实（非对象），并入 `adt_element_info` 又会随 C1 一起失去独立名字——而它才是「语义查询面」里真正独立的一个。**如产品偏好「一个查询面」，备选方案是 `adt_element_info {kind:'element'|'keyword'}` 不并入 read**（但这样两方案二选一，不能同时减 2） |
| `adt_call` | 保留独立 | 唯一通用只读 GET 逃生口（§15 的 SQLM/跟踪列表等都走它）；只读收口（拒 datapreview/$batch、路径前缀校验）是安全边界，不能被合并稀释 |
| `adt_object_types` | 保留 | 发现面聚合点（已吞 F12/A28），不再继续吞包成员读取（那是对象事实面，属 object_read DEVC） |
| `adt_selfcheck` | 保留 | oracle 交叉验证诊断，覆盖声明（COVERED/UNPROBED）必须跟目录联动 |
| `adt_debug` | 保留 | 已是九 action 合并成品（E 组） |
| `adt_batch` / `adt_export_objects` / `adt_local_check` / `adt_data_preview` | 保留 | 各自独立 wire/本地/治理面（batch=POST $batch，preview=受控 datapreview） |
| `adt_selfcheck`/`adt_permissions`/`adt_system_info` 收成 `adt_system {section}` | 否 | 无参/有 destination、诊断 vs 自省语义不同，收益不抵教学面损失 |

### 4.4 参数面一致性（不减少工具数，顺带记录）

| 重叠/不一致点 | 现状 | 建议（后续可做，本轮不落地） |
|---|---|---|
| `objects[]` 元素形状 | `adt_check`/`adt_activate` 接受 `{objectUri}` 或 `{name,type}`；`export_objects`/`cochange`/`release_gate`/`run_unit_tests`/`run_atc` 仅 `{name,type}` | 统一接受 `{objectUri}`（加法兼容），描述同步 |
| `raw` vs `rawXml` | `adt_object_read.raw`（结构化 wire XML）vs `adt_atc_runs`/`adt_dumps` 的 `rawXml` | 保留现状，描述交叉说明（改名属破坏性） |
| `top` / `maxResults` / `length` / `maxObjects` / `maxBytes` | 各工具上限参数命名不同，均有钳制 note | 保留；文档术语表统一说明（模型按工具描述选参，不跨工具拼接） |
| `packageName` 语义 | write=目标包；search=过滤；selfcheck=探针范围；edit=策略 hint；object_read validation=包 | 描述逐工具写清（现状已写）；不改名 |
| `source` | object_edit/write=新源码；element_info=覆盖文本；format=输入文本 | C1/C2 并入后：`adt_object_read {source}` 仅在 `part:'elementInfo'|'formatted'` 生效（对象源码仍走主读），描述明示 |
| `action` 枚举纪律 | `adt_activate.action`（publish/unpublish）、`adt_atc_exemption.action`、`adt_debug.action` | 保持「只有多动作才开 action」；C3 的 diff 可用 `diff:true` 布尔（同 `bindingTypes`/`packageValueHelp`/`addMetrics` 风格） |
| `pretty:true` on edit/write | §12 备料提过 | **否决**（见 C2）：写工具带策略门/OCC，只读美化放 read part |

---

## 5. before → after 工具面与逐工具去向

### 5.1 推荐档 after 工具面（38）

```
系统与连接 (7)  adt_list_destinations adt_list_gui_connections adt_create_destination adt_system_info adt_ping adt_permissions adt_selfcheck
搜索/影响 (3)   adt_search adt_where_used adt_cochange
创建侧发现 (1)  adt_object_types
对象 CRUD (4)   adt_object_write adt_object_read[/part: source·textelements·meta·outline·boStructure·validation·dynpro·cua·dependencies·elementInfo·formatted] adt_object_edit adt_object_delete
激活/语法 (2)   adt_activate adt_check
质量/修正 (5)   adt_run_unit_tests adt_run_atc adt_atc_runs adt_quickfix adt_atc_exemption
传输/版本 (3)   adt_object_versions adt_transports[/diff:true] adt_version_diff
锁 (2)          adt_lock_info adt_unlock_all
批量/门禁 (4)   adt_batch adt_export_objects adt_local_check adt_release_gate
执行/错误 (3)   adt_execute adt_dumps adt_gateway_errors
数据/调试 (2)   adt_data_preview adt_debug
B0 只读 (2)     adt_keyword_doc adt_call
```

### 5.2 逐工具去向映射（41 → 38）

| 旧工具 | 处置 | 去向/说明 |
|---|---|---|
| `adt_element_info` | **并参（C1）** | `adt_object_read {part:'elementInfo', line, column, fullName?, source?}`；旧名入 `REMOVED_*` + `CONSOLIDATION_MIGRATION`（不再注册） |
| `adt_format` | **并参（C2）** | `adt_object_read {part:'formatted', source?}`（对象形 `type+name`）；旧名入 `REMOVED_*` + migration |
| `adt_transport_diff` | **并参（C3）** | `adt_transports {number, diff:true, objects?, context?}`；旧名入 `REMOVED_*` + migration |
| `adt_object_read` / `adt_object_write` / `adt_object_edit` / `adt_object_delete` | 保留 | read 增 2 个 part；其余不变 |
| `adt_transports` | 保留 | 增 `diff` 形（+ objects/context） |
| `adt_keyword_doc` | 保留 | 独立（见 §4.3） |
| `adt_call` | 保留 | 唯一只读 GET 逃生口 |
| `adt_object_types` | 保留 | 四形不变 |
| `adt_activate` | 保留 | 四形不变（清单/激活/预审/publish·unpublish） |
| `adt_debug` | 保留 | 九 action 不变 |
| 其余 28 个（§5.1 全表所列未被点名者） | 保留 | 无变更 |

（可选扩档 O1/O2 若采纳：`adt_dumps` + `adt_gateway_errors` → `adt_error_log {source}`；`adt_run_unit_tests` + `adt_run_atc` → `adt_run_tests {kind}`；映射同样进 `REMOVED_*` + migration。）

### 5.3 迁移指针（拟新增 `CONSOLIDATION_MIGRATION` 条目）

```
adt_element_info    → adt_object_read {part:'elementInfo', line, column, fullName?, source?}
adt_format          → adt_object_read {part:'formatted', source?}
adt_transport_diff  → adt_transports {number, diff:true, objects?, context?}
```

---

## 6. 对测试与文档的影响面（按文件）

| 层 | 文件 | 影响 | 动作 |
|---|---|---|---|
| 注册 pin | `packages/adt-core/test/agent_extras.test.ts:330` | `names.length, 41` → `38`；注释同步（28 + 4 = 32 → 37 → 41 → 38） | 改数字 + 注释 |
| 注册 pin | `packages/adt-core/test/agent_extras.test.ts:343` | 断言 `covered.has(name) \|\| UNPROBED_TOOLS.includes(name)` | `selfcheck.ts` 的 `UNPROBED_TOOLS` 删 3 个名（`adt_element_info`/`adt_format`/`adt_transport_diff`） |
| 注册 pin | `packages/adt-core/src/tools/selfcheck.ts:57` `UNPROBED_TOOLS` | 3 个名不再注册 | 删；`COVERED_TOOLS` 不变（不涉及） |
| 退役名清单 | `packages/adt-core/src/index.ts` `REMOVED_A/C/D/E_*`、`REMOVED_CONSOLIDATED_TOOLS`、`CONSOLIDATION_MIGRATION` | 新增第三批数组（如 `REMOVED_CONSOLIDATION_B3_TOOLS` / 并入 `REMOVED_CONSOLIDATED_TOOLS`）+ 3 条 migration | 新增导出；`agent_extras` 已有循环断言自动覆盖 |
| docs 门禁 | `packages/adt-core/test/docs_catalog.test.ts:72` `RETIRED` | `RETIRED` 展开 `REMOVED_CONSOLIDATED_TOOLS` → 3 个旧名自动成为合法旧名 | 无需改（前提：新数组并入 `REMOVED_CONSOLIDATED_TOOLS`） |
| docs 门禁 | `docs_catalog.test.ts:117/123/133` | ① tool-reference 每个注册工具要有 `### adt_*` 条目（删 3 个节，改 `### adt_object_read`/`### adt_transports` 节说明 part/mode；旧名可在「已合并」段出现，因在 RETIRED 中）；② `docs/dev-workflow.md` 头部 `## 工具 → 阶段映射（41 个全部入图）` → 38，且所有注册名必须在映射表出现（`adt_element_info`/`adt_format`/`adt_transport_diff` 从映射行替换为 `adt_object_read {part:'elementInfo'|'formatted'}` / `adt_transports {number, diff:true}`）；③ `packages/dsh-plugin-abap-adt/README.md` 族清单行改去 3 个名 | 逐文件改 |
| docs 门禁 | `docs_catalog.test.ts:139` count claims | `N 个 \`adt_*\` 工具` / `N … tools` / `Tool family (N tools)` / `全部 **N 个工具**` 全量扫描（含 `docs/architecture.md`）；含 `→` 的行豁免 | 改 README.md:71、208；docs/tool-reference.md:3；architecture.md 计数；plugin README 如有 |
| 死引用扫描 | `packages/adt-core/test/fsmatrix.test.ts:351` | 扫描 `agent-guide.md`/`tool-reference.md`/`README.md` 的 REMOVED 列表 | 若把 3 个旧名加进该列表：三份 living 文档里不得出现旧名（tool-reference 的「已合并」段会撞）——**二选一**：要么不加进 fsmatrix 列表（靠 docs_catalog RETIRED 管），要么把旧名只留在 `index.ts` migration 与专门 plans 文档。推荐前者 |
| 单测 | `packages/adt-core/test/b0.test.ts:98-115` | 直接 `by.get('adt_element_info')`/`by.get('adt_format')` 调旧名 | 改走 `adt_object_read {part:'elementInfo'}` / `{part:'formatted'}` 路由；断言返回形状不变（+verb/type 键） |
| 单测 | `packages/adt-core/test/sap_mcp_absorb.test.ts:181-198` | `adt_transport_diff` 2 例 | 改走 `adt_transports {number, diff:true}`；策略断言用例保留 |
| 单测 | `packages/adt-core/test/b1.test.ts` | `adt_object_read` part 路由已有覆盖 | 新增 part 路由用例（elementInfo 位置/全名、formatted 对象/文本、无 name 优先级、矩阵卡仍正常） |
| mock | `packages/adt-mock/*` | 无 wire 变化（elementinfo/prettyprinter/organizer 端点早已具备） | 不改 |
| 脚本 | `scripts/smoke-tools.mjs`、`scripts/verify-mcp-absorb-real.mjs:167-176`、`.research/verify-b0-live.mjs` | 旧名调用 | 更新（scripts 不进 pnpm test，但发布前 smoke 会跑） |
| 预设/人设 | `presets/abap-dev/cordis.patch.yml` | grep 无 3 个旧名引用 | 不改 |
| 文档卫生（顺带发现，非本批引入） | `README.md:8` / `:82` 写 **37**（`37 \`adt_*\` tools` / `37 工具`），因行内含 `→` 被 docs_catalog 计数规则豁免 | 建议顺手统一为当前数（不属收敛内容，单列提醒） |

**测试总量**：新增/改写用例后重新跑 `pnpm build && pnpm test`，README `tests-N` 徽章按实际总数改（当前 492）。

---

## 7. 分步执行与回滚建议

每步 = 1 个本地 commit（不 push），步末跑 `pnpm build && pnpm test` + `node scripts/count-tools.mjs` 断言数；`.research/verify-*.mjs` 可作真机冒烟（wire 不变，非必须）。

| 步 | 内容 | 工具数 | 改动面 | 回滚 |
|---|---|---|---|---|
| 0 | 本文件（docs-only 提交） | 41 | `docs/toolset-consolidation.md` | revert commit |
| 1 | **C1** `adt_element_info` → `adt_object_read {part:'elementInfo'}` | 41 → 40 | `b0.ts`（拆出引擎/不再返回该工具或由 fsops 接管）+ `fsops.ts`（part 白名单/分支/描述/无-name 优先级）+ `index.ts`（REMOVED/migration）+ 测试 + 文档 + 计数 | `git revert <commit>`（引擎逻辑未删，秒恢复注册） |
| 2 | **C2** `adt_format` → `adt_object_read {part:'formatted'}` | 40 → 39 | 同上（b0 剩 keyword_doc/call；fsops read 增分支） | 同上 |
| 3 | **C3** `adt_transport_diff` → `adt_transports {number, diff:true}` | 39 → 38 | `transports.ts`（diff 分支合并进 adt_transports，保持两道策略断言）+ `index.ts` + 测试（`sap_mcp_absorb`）+ 文档 + 计数 | 同上 |
| 4（可选，先获产品裁决） | O1 `adt_dumps`+`adt_gateway_errors` → `adt_error_log`；O2 `adt_run_unit_tests`+`adt_run_atc` → `adt_run_tests` | 38 → 36 | 各自模块 + 测试 + 文档 + 计数 | 独立 commit 逐个 revert |

**完成判据（每步）**：`count-tools.mjs` 数相符；`agent_extras` 41→目标 pin 通过；`docs_catalog` 4 项断言全绿；`fsmatrix` 死引用扫描不为红；旧名在 `CONSOLIDATION_MIGRATION` 有指针；被并工具的描述关键词在新工具描述中可见；mock 全量测试不新增失败。

**回滚保证**：不删协议客户端方法、不删引擎文件、不改 mock 端点、不改策略语义 → revert 单 commit 即回到上一档；最坏情况 3 个 commit 顺序 revert 回 41。

---

## 8. 风险与对策

| 风险 | 说明 | 对策 |
|---|---|---|
| 可发现性损失（并为减数） | 扁平目录里模型靠工具名+描述检索；旧名消失后若新描述缺关键词，模型不会想到用 part/mode | 新工具描述逐一保留旧关键词（element info/F2/hover、pretty printer/格式化、unified diff/释放评审）；旧名进 `CONSOLIDATION_MIGRATION` 迁移指针；`docs_catalog` 的 living 文档门禁保证文档同步 |
| 无-name part 语义分叉 | `adt_object_read` 无 `name` 原本=矩阵卡；C1/C2 引入「无 name + part」的两条合法路径 | 规则写死并单测：`part` 为 `elementInfo` 且 `fullName` 存在 → elementInfo；`part` 为 `formatted` 且 `source` 存在 → formatted；否则无 name → 矩阵卡；参数缺失给出引导文案 |
| 策略门错位 | C2 若按旧备料并入 write/edit 会把只读美化拖进写策略/OCC 链路；C3 若漏掉 `assertTransportAllowed` 会让 diff 绕过白名单 | C2 放 `adt_object_read`（read，零策略门）；C3 分支保留 `assertTransportsEnabled` + `assertTransportAllowed`，单测覆盖拒绝路径 |
| 输出 schema/字段重名 | `formatted` 的 `source`（结果）与 read 的 `source`（对象原文）同名；路由层追加 `verb/type` | read 输出 schema `additionalProperties:true`；文档写明 `part:'formatted'` 时 `source` 是格式化结果；测试断言形状 |
| `part` 参数面变宽 | read 的 part 从 9 个变 11 个，自由 string 易猜错 | 描述列全全部取值（或后续升 enum；升 enum 前确认旧值无兼容调用——当前单测用字面量） |
| 测试 pin 连锁 | `agent_extras` 计数、`docs_catalog`（4 项 + RETIRED + 计数）、`fsmatrix` 死引用、`selfcheck` UNPROBED、`b0`/`sap_mcp_absorb` 直调 | §6 清单逐项改；每步全量 `pnpm test` 红绿门；旧名只放 `REMOVED_*`/migration/plans 文档（不进 living 文档的当前面） |
| 工具面「减数不减负」 | 若模型仍需在 38 个里选，用户体感不变 | 本轮目标是先把同事实面的零散小工具收拢（B0 面 4 → 2 个入口：一个 read part 面 + keyword_doc + call 独立），大幅减数（如并系统族/质量族）经评估收益不抵风险，明确不做 |
| 可选档 O1/O2 的语义混淆 | `adt_error_log {source}` / `adt_run_tests {kind}` 需必填选择器，且两个源的输出结构差异大 | 默认不采纳；若采纳需单独评审（先做描述关键词与 schema 并集评测） |
| 误删唯一入口 | 低频 0 调用工具（debug/selfcheck/exemption/quickfix/gateway_errors）各自唯一 | 本轮**不删任何能力面**，只把已备料的 3 个 part/mode 并参；§4.3 全部落选记录在案 |

---

## 9. 收敛备料汇总（§12–§15 的处置状态）

| 备料出处 | 备料内容 | 本方案处置 |
|---|---|---|
| §12 B0 | `adt_keyword_doc` 可并 `adt_element_info` 或 `adt_call` | **保持独立**（语言文档面；不并 object_read——无对象上下文；并 call 会埋掉结构解析） |
| §12 B0 | `adt_element_info` 可并 `adt_object_read` 新 part 或与 keyword_doc 合成查询面 | **C1 推荐**：并入 `adt_object_read {part:'elementInfo'}`（不合成「查询面」，避免为 1 个减数造新名） |
| §12 B0 | `adt_format` 可并 `adt_object_edit/write {pretty:true}` | **C2 推荐**：改并 `adt_object_read {part:'formatted'}`；否决 pretty:true（写工具策略门错位） |
| §12 B0 | `adt_call` 可保留为唯一通用只读逃生口，或与 batch 只读 GET 面合并 | **保留独立**（wire 不同、安全收口不同；§15 的 SQLM/跟踪列表走它） |
| §13 B1 | F12 bindingTypes / A28 packageValueHelp 留 `adt_object_types` | 已落地，保持 |
| §13 B1 | F11 DDLA、F9 BDEF boStructure/validation、F13 SRVB 读、F2 DDLS dependencies 并入 `adt_object_read` part / 类型矩阵 | 已落地，保持 |
| §13 B1 | F13 SRVB 写/删/发布并入 `adt_object_write`/`adt_object_delete`/`adt_activate {action}` | 已落地，保持 |
| §14 RFC | dynpro/cua 并入 `adt_object_read/write/delete {part:'dynpro'|'cua'}` | 已落地，保持 |
| §15 B2 | A28、SQLM/跟踪列表走 `adt_call` | 已落地，保持 |
| §15 B2 | 网关注册行清理（IWSG/IWOM/IWSV）需新增白名单 FM | 非工具面；若日后自动化，收敛口径 = `adt_activate {action:'publish'}` 的清理附注 / 独立 action，不再单开工具 |

---

## 附：推荐执行清单（给实施者的最小改动包）

- Phase 1（C1）：`b0.ts` 保留 elementInfo 实现为引擎 → `fsops.ts` read 路由加 `'elementInfo'` → 旧名退役进 `index.ts` → 测试/文档/计数（`docs/tool-reference.md` §3 read 条目 + §12 B0 条目改写；`dev-workflow.md` 映射行；`packages/dsh-plugin-abap-adt/README.md` 族清单）→ `pnpm test`。
- Phase 2（C2）：同法处理 formatted；注意 `source` 语义说明。
- Phase 3（C3）：`transports.ts` 合并 diff 分支（保留两道策略断言）→ `sap_mcp_absorb.test.ts` 改调用 → 文档/计数。
- 全量完成后：`README.md` 计数（71/208 行）、`docs/tool-reference.md` 头部（全部 **N 个工具**）、`docs/architecture.md` 计数、`tests-N` 徽章按实际总数；doc-only 提交本文件。
