# 日志 / 错误统一读取入口分析（`adt_log_read`）— 2026-12-30

> 状态：**Phase A / v1.1 已实施**（2026-12-30；`adt_log_read {source:'dump'|'gateway'|'trace'|'sqlm'}`，工具数保持 37）+ 分析底稿。回应风栗 11:20 的提问：「是否可创建 `adt_(log/error)_read`，来将各种错误或日志合并到一个文件中处理」。
> 底稿：`docs/toolset-consolidation.md`（其中 O1 提出 `adt_dumps` + `adt_gateway_errors` → `adt_error_log`）、
> `docs/tool-reference.md` §8a/§15、`docs/abap-atlas-capability-gap.md` §3.10（J1–J6）；
> 真机探测：deloitte-kic（S4C，`https://180.167.68.213:44304`，client 100，user 168013，2026-12-30），探测脚本 `.research/probe-log-sources.mjs` / `.research/probe-log-sources2.mjs`（只读 GET + data_preview，未写任何对象）。

## 0. 结论摘要

| 问题 | 结论 |
|---|---|
| 能否建统一入口 | **可以**。推荐名 **`adt_log_read`**（不推荐 `adt_error_read`，理由见 §2.1）；只读、零策略门（与现有 `adt_dumps` / `adt_gateway_errors` 一致）。 |
| 首批能收哪些源 | **v1 = `dump`（ST22）+ `gateway`（SAP Gateway 错误日志）**——两个已有工具并进来，行为/输出结构对齐。**v1.1 = `trace`（ST12 列表）+ `sqlm`（SQL Monitor）**（现仅经 `adt_call` 可达、无专用工具，加进来不多占工具名额）。 |
| 收不进来的源 | `applog`（SLG1）：无 ADT REST 端点；头表 `BALHDR` 可经 `adt_data_preview` 读（605,426 行），消息体在 `BALDAT` 簇表里需系统内日志 API（`BAL_DB_LOAD`/`BAL_LOG_READ`，桥 + 白名单审批）→ 暂缓（M–L）。`syslog`（SM21）：无 ADT 端点、kic 无 `SYSLOG` 表 → 不做。DLP 日志点：kic 服务存在（`/dlp/logpoints` 200，需专用 Accept）但只有日志点配置、没有日志条目读取资源 → 不算日志读源。 |
| 「合并到一个文件」 | 分两层：①**统一返回结构**（`entries[]` 统一字段）——必做，是最主要价值；②**可选本地落盘**（`targetFile`，NDJSON）——**后置、默认不落盘**（对 agent 消费统一结构更划算；文件只在超量/跨源取证/人审有价值）。 |
| 与收敛方案 | **取代 O1**（`adt_error_log` 改名 `adt_log_read` 并扩源）；推荐档 C1–C3 落地后 **38 → 37**（若不做 C1–C3：41 → 40）。不入推荐档首三步，放 **Phase 4**（可选扩档位置，但优先级高于 O2）。 |
| 成本 | 推荐第一步（v1：并两工具 + 统一结构 + 迁移 + 测试文档）：**S–M**；v1.1 trace/sqlm：**M**；applog 头表：**M**、含消息需 **L**（桥+白名单审批）；落盘：**S–M**；syslog：**L/不可达**。 |
| 建议先做什么 | 采纳 `adt_log_read` 命名与统一结构 → 先做 v1（`source:'dump'|'gateway'`），把 `adt_dumps`/`adt_gateway_errors` 并掉；v1.1 再加 `trace`/`sqlm`；applog/syslog/落盘先记档不实现。 |

---

## 1. 现有错误 / 日志能力与数据源盘点

### 1.1 工具侧现状（41 工具中与「错误/日志」相关的部分）

| 工具 | 数据源 | 形态 | 权限/门 | 样本调用（§toolset-consolidation §1.1） | 是否「日志 feed」 |
|---|---|---|---|---|---|
| `adt_dumps` | ST22 短转储 feed `/runtime/dumps` + 单条 dump 三视图 | 无 `dumpId`=列表 / 带 `dumpId`=详情（default/summary/formatted） | read，零策略门 | 28 | ✅ 持续日志 feed（运行时错误） |
| `adt_gateway_errors` | Gateway 错误日志 `/gw/errorlog` feed + `errorlog:errorEntry` | 无 `type`+`transactionId`=列表 / 两者都传=详情 | read，零策略门 | 0 | ✅ 持续日志 feed（OData/ICF 错误） |
| `adt_atc_runs` | ATC run 库 `/atc/runs`、结果 `/atc/results`、worklist `/atc/worklists/<id>` | 无 `displayId`=列表 / 带 `displayId`=详情 | read，零策略门 | 0 | ❌ 执行结果库（按 run 查，不是时间/用户 feed） |
| `adt_run_atc` / `adt_run_unit_tests` | 启动并轮询 ATC / ABAP Unit run | 执行 + 结果回传 | 执行面 | 2 / 1 | ❌ 执行动作，不是读日志 |
| `adt_quickfix` / `adt_atc_exemption` | quickfix 服务 / 豁免申请 | finding 后续动作 | read（submit 需 confirm） | 0 / 0 | ❌ |
| `adt_execute` | 程序/类 console 输出（programrun/classrun） | 运行输出 | allowExecution 门 | 91 | ❌ run 输出（不是可查询日志） |
| 激活 / 检查 / 传输 / 策略错误 | 工具响应内联（`errors[]`、`[POLICY]`、HTTP 异常） | 随调用返回 | — | — | ❌ 无独立端点可查 |
| trace / SQLM | 仅 `adt_call` 可达（无专用工具） | 原始 XML/Atom | read，零策略门 | — | ◐ 诊断清单（§15 已记） |

### 1.2 SAP 侧日志 / 错误源 × ADT 端点可达性（kic 真机，2026-12-30）

| 源（事务） | 候选机制 | kic 实测结果 | 判定 |
|---|---|---|---|
| **ST22 短转储** | `GET /sap/bc/adt/runtime/dumps`（Atom，`$top/$skip/$query`+`from/to`）；单条 `/runtime/dump/<id>[/summary|/formatted]` | `$top=2` → **200**，35,894 B（≈18 KB/条）；带 `$query=and( equals( user, 168013 ) )` → 200；**不带 `$top` → 1,430,102 B**（必须钳）；`adt_dumps top=2` 实测返回 2 条（`OBJECTS_OBJREF_NOT_ASSIGNED_NO`，user 168013） | ✅ 可用（已实现） |
| **Gateway 错误日志**（`/IWFND/ERROR_LOG` 的 ADT 面） | `GET /sap/bc/adt/gw/errorlog`（Atom，过滤键 `username`）+ 详情 `/gw/errorlog/<type>/<txId>` | 200 Atom 250 B（空 feed）；`adt_gateway_errors top=2` → count 0 | ✅ 服务在、kic 当前无错误 |
| **ABAP Trace (ST12) 列表** | `GET /sap/bc/adt/runtime/traces/abaptraces`（Atom） | **200** Atom 313 B（空 feed「ABAP Traces in S4C」）；`/runtime/traces` → 404 | ✅ 列表可用（当前无 trace）；hitlist 详情端点未确证（atlas J2） |
| **SQL Monitor (SQLM)** | `GET /sap/bc/adt/sqlm/data?object_type=SQLM&source_name=ALL`（Accept sqlm marker） | **200** 196 B `<sqlmAdtData><aggregatedData/><nonAggregatedData/></sqlmAdtData>`（无快照） | ✅ 可达（当前空）；无快照属「空」非缺失 |
| **动态日志点 (DLP)** | `GET /sap/bc/adt/dlp/logpoints` | 默认 `Accept: application/xml` → **406**；`Accept: application/vnd.sap.adt.dlp.logpointlist+xml`（或 `…listfull+xml`）→ **200** 空 `<logpoints:logpointList/>` 217 B | ◐ 服务在（kic 支持，且需专用 Accept），但只是**日志点配置**；atlas 记录日志条目本身无读取资源 → 不是日志读源 |
| **应用日志 (SLG1)** | 无 ADT REST 端点：`/applicationlog`、`/applicationlog/logs`、`/runtime/applicationlog`、`/businesslog` → 全 **404** | 头表 `BALHDR` 经 `adt_data_preview {sql:'SELECT * FROM BALHDR'}` **可读**（totalRows **605,426**；列：`MANDANT/LOGNUMBER/OBJECT/SUBOBJECT/EXTNUMBER/ALDATE/ALTIME/ALUSER/ALTCODE/ALPROG/ALMODE/ALTEXT/PROBCLASS/MSG_CNT_AL/A/E/W/I/S/LOG_HANDLE/TIM_STMP/MSG_CNT_P1..P4/CLIENT_CRE…`；DDIC 路径 `kind:'TABL'` 也可，605,427）；`BALDAT` 簇存储块物理可读（1,565,846 行，`RELID/LOG_HANDLE/BLOCK/SRTF2`，载荷需簇解码）；SQL 方言坑：`WHERE MSG_CNT_E <> '000000'` → 400 `A Boolean expression was expected in MSG_CNT_E` | ◐ 仅头表可读（预览）；**消息正文需系统内日志 API**（`BAL_DB_LOAD` → `BAL_LOG_READ`，即 atlas J6 的 bridge/BUSINESSLOG.MESSAGES 路径）→ 暂缓 |
| **系统日志 (SM21)** | 无 ADT 端点：`/syslog`、`/runtime/syslog`、`/system/syslog`、`/runtime/systemlog` → 全 **404** | `adt_data_preview {sql:'SELECT * FROM SYSLOG'}` → **400 `I: Cannot find 'SYSLOG'`**（该 S4C 无可读 SQL 表；对照 `T000` 预览正常 5 行） | ❌ 不可达（需内核文件/系统内 API），不做 |
| **HTTP / ICM 日志** | 无 ADT 端点（`/runtime/httplog` 404）；atlas 的 `adt_http_log` 是**客户端本地**交换日志，不是 SAP 源 | — | ❌ 不做 |
| **ATC findings** | `/atc/runs`、`/atc/results`、`/atc/worklists` | 现有 `adt_run_atc` / `adt_atc_runs`（mock/真机已验证） | ❌ 不进 log_read（结果库语义） |
| **ABAP Unit 结果** | `/abapunit/runs`、`/abapunit/results`（及 legacy `/abapunit/testruns`） | 现有 `adt_run_unit_tests` | ❌ 不进 log_read |
| **激活 / 传输 / 策略错误** | 无独立端点；随调用响应内联 | — | ❌ 不进 log_read |

**其它关键事实**：
- `/sap/bc/adt/core/discovery` 在 kic 上只有 `Accept: */*` 才 200，body 是**空** `<app:service/>`（`adt_system_info` 的 `serviceCount=0`，release 不暴露）→ **不能靠 discovery 预检能力**；统一工具必须按 source 探测/按 404/406 给出定向提示（与现有 `adt_dumps` 的 `isAdtServiceUnavailable` 文案一致）。
- `adt_dumps` / `adt_gateway_errors` 均为纯只读、**零策略门**；`adt_data_preview` 才有读侧 `blockedTables` 治理（若 applog 走预览，会自动继承该治理）。

---

## 2. 统一入口设计

### 2.1 命名：推荐 `adt_log_read`

| 候选 | 评 | 理由 |
|---|---|---|
| **`adt_log_read`** | ✅ 推荐 | 覆盖面诚实的伞名：ST22 dump、Gateway error、trace、SQLM、SLG1 应用日志（含 info/warning/success）、SM21 系统日志都是「日志/记录」。动词式 `adt_*_read` 与 `adt_object_read` 同风格。描述里写全「log / error / dump (ST22) / gateway error log / trace / SQLM / application log (SLG1)」即可保住两类检索词。 |
| `adt_error_read` | ❌ | 只贴合错误源（dump/gateway/ATC）；SLG1 有 info 级日志、trace/SQLM 根本不是错误 → 名不副实；后续加 source 会自相矛盾。 |
| `adt_error_log`（O1 旧名） | ❌ | 同上；且 `log` 更宽，连 `error` 都显得窄。 |

**旧工具迁移指针**（拟入 `CONSOLIDATION_MIGRATION`）：
```
adt_dumps           → adt_log_read {source:'dump', user?, from?, to?, top?, skip?}
                     或 adt_log_read {source:'dump', id:<dumpId>, view?}
adt_gateway_errors  → adt_log_read {source:'gateway', user?, from?, to?, top?, skip?}
                     或 adt_log_read {source:'gateway', id:'<type>/<transactionId>'}
```

### 2.2 参数形态

| 参数 | 类型 | 适用源 | 说明 |
|---|---|---|---|
| `source`* | enum：`dump` \| `gateway`（v1）；预留 `trace` \| `sqlm` \| `applog`（v1.1/暂缓） | 全部 | 必填（不设默认，避免误读源；或默认 `dump`？**建议必填**——各源返回差异大，显式更好）。 |
| `id` | string | dump / gateway | 详情形主键：dump = dumpId（原样回传 feed 的 id）；gateway = `<type>/<transactionId>`（统一拼接，解析回 type + transactionId）。与 `addMetrics` 的布尔风格相比，这是既有 list/detail 两形惯例的延续。 |
| `dumpId` / `type`+`transactionId` | string | 兼容别名 | 迁移期接受旧字段（`dumpId` ↔ `source:'dump', id`；`type`+`transactionId` ↔ `source:'gateway', id:'type/tx'`）；同时给 `id` 与别名以 `id` 为准（或报错，实现时定，文档写死）。 |
| `view` | enum `default`\|`summary`\|`formatted` | dump 详情 | 原 `adt_dumps` 三视图（含受限后端的 metadata-only → formatted 回退）。 |
| `user` | string | dump / gateway / applog | 用户过滤（dumps 用 `$query=and(equals(user,X))`；gateway 用 `username`；字符集白名单 fail-closed 沿用现有实现）。 |
| `from` / `to` | string `YYYYMMDD` 或 `YYYYMMDDHHMMSS` | dump / gateway / applog | 时间窗（沿用现有 `normalizeStamp` 校验；server-side）。 |
| `top` | integer | 全部 | 默认 20，钳 1–100；沿用「多取一行」满页判定与 `note`（raised top / skip=… 提示）。 |
| `skip` | integer | 全部 | 跳过前 N 条（server-side `$skip`；客户端分页边界说明）。 |
| `severity` | enum `error`\|`warning`\|`info`\|`all` | 可选 | dump/gateway 全为 error（传其他值给 note「此源只含 error」）；applog 用 `MSG_CNT_E/W/I/S` / `PROBCLASS`，后续实现。 |
| `object` | string | 可选（best-effort） | dump/gateway feed **无服务端对象过滤**：可做客户端标题/消息匹配并 `note` 说明（非服务端过滤）；applog 对应 `OBJECT`/`SUBOBJECT`/`ALPROG`。 |
| `targetFile` | string | 可选（P2，见 §3） | 本地文件落盘（默认不传=只回结构）。 |
| `destination` | string | 全部 | 通用目的地参数（现约定）。 |

**治理**：`access:'read'`、零策略门、`isConcurrencySafe: true`、client 超时 60s（与现有 dumps/gateway 客户端一致）。不写任何 SAP 对象。

### 2.3 统一返回结构（核心）

```
{
  source: 'dump' | 'gateway' | 'trace' | 'sqlm' | ...,
  mode: 'list' | 'detail',
  count: number,                 // list 形：本页条数；detail 形：1
  note?: string,                 // 钳制/满页/源能力说明（沿用「raise top / skip=N / narrow by user/from/to」）
  entries: [                     // list 形（detail 形亦可给 1 条摘要，视实现）
    {
      id: string,                // dump=dumpId；gateway='type/transactionId'
      source: string,
      severity?: 'error' | 'warning' | 'info',
      timestamp?: string,        // 源原样（updatedAt / dateTime ISO；applog 为 ALDATE+ALTIME）
      user?: string,
      object?: string,           // 源提供时（dump 的程序名/异常；applog 的 ALPROG/OBJECT）
      code?: string,             // dump category / gateway type
      message: string,           // dump=title / gateway=shortText
      extra?: { ... }            // 源特有字段（gateway: transactionId/package/applicationComponent/client/requestKind；dump: category/title…）
    }
  ],
  detail?: { ... }               // detail 形：统一头（id/source/severity/timestamp/user/object/message/code）+ 源特有正文
}
```

不变量（与现有两工具一致，逐条保留）：
- 满页判定用「多取一行」`top+1`，不编造总数——`note` 文案沿用 `showing N, and there may be more; raise top, or page with skip=N or narrow by user / from / to`。
- dump 详情 raw 截断（8,000 字符 + `rawTruncated:true`）；受限后端 `default` 视图空 → 自动回退 `formatted` + `note`。
- gateway 详情需 `type`+`transactionId` 两者（缺一报 `needs BOTH type and transactionId` 的同义文案）；服务缺失（404/405）给定向提示。
- **源特有字段全部保留**（不丢 dumps 的 `category`、gateway 的 `service/exceptions/sourceLines/callStack`），只是并入 `entries[].extra` / `detail` 命名空间——避免「统一结构」吞掉本来能用的细节。

字段映射（实现对照表）：

| 源 | 旧字段 | 统一字段 |
|---|---|---|
| dump list | `id, title, category, user, updatedAt` | `id, message=title, code=category, user, timestamp=updatedAt, severity:'error', extra:{category,title}` |
| dump detail | `id, view, title, sections[], raw?, rawTruncated?, note?` | `detail:{id, source:'dump', message:title, view, sections[], raw?, rawTruncated?, note?}` |
| gateway list | `type, transactionId, shortText, package, applicationComponent, dateTime, user, client, requestKind` | `id='type/transactionId', code=type, message=shortText, timestamp=dateTime, user, severity:'error', extra:{transactionId,package,applicationComponent,client,requestKind}` |
| gateway detail | `detail{...}`（服务信息/异常/源码/调用栈） | `detail:{id, source:'gateway', severity:'error', message:shortText, ...原 detail 字段}` |

---

## 3. 「合并到一个文件」这层评估

风栗原话「合并到一个文件中处理」有两层解读——**统一工具/统一结构**与**落盘到本地一个文件**：

1. **统一返回结构（必做，第一批）**：所有源同一 `entries[]`/`detail` 契约 → agent 用一套代码/一套阅读方式消费，这才是「合并处理」的主要收益。inline 返回直接可读（默认 20 条，与现有工具同量级），无需文件。
2. **本地文件落盘（可选，后置）**：
   - **对 agent 消费是否更划算？** 一般**不**：写文件 + 再 read 回来 = 多一次工具往返、上下文成本不变（除非窗口化读），还会在工作区留垃圾；只有三类场景划算：(a) 结果超出上下文（>50–100 条，或 dump 详情 raw 多）；(b) 跨源/跨时间窗取证合并成一份交接材料；(c) CI/审计/人审留档。
   - **若做，设计要点**：
     - 参数 `targetFile`（会话工作区相对路径，或经 `AdtFileSystem` 缝允许的绝对路径；与 `adt_export_objects` 同一 fs 缝；拒 `..` 穿越；已存在须 `overwrite:true`）。
     - 格式 **NDJSON**（一行一条 `entry` 的统一 JSON；首行可选 header `{kind:'header', schemaVersion, source, destination, generatedAt, query, count}`）；支持 append 可选。比单 JSON 好：可 grep/流式/分页拼。
     - 上限：单文件 ≤ 500 条 / ≤ 1 MB（超出截断 + `file.truncated:true` + note）；单条 `message` ≤ 2 KB；dump detail `raw` ≤ 8 KB（现有上限）。
     - 返回：`{source, mode, count, file:{path, bytes, format:'ndjson', truncated}, note}`（未传 `targetFile` 则返回 `entries` inline，`file` 字段缺省）。
     - 安全：不落凭据/Authorization/密码；路径受 fs 缝白名单；文件仅写本地不自动外传。
   - **结论**：**第一批不做落盘**（只做统一结构）；`targetFile` 记 P2，先看真实消费形态再定（成本 S–M）。

---

## 4. 与收敛方案（`docs/toolset-consolidation.md`）的关系

- **取代 O1**：旧 O1 = `adt_dumps` + `adt_gateway_errors` → `adt_error_log {source:'dump'|'gateway'}`；本文升级为 `adt_log_read`（更名 + 扩源：v1.1 加 trace/sqlm，applog 预留）。
- **并掉多少**：
  - 现状 41 →（仅做 log_read v1，并 dump+gateway）**40**；
  - 推荐档 C1–C3 落地（41→38）后再做 → **37**（v1.1 加 trace/sqlm **仍 37**，不新增工具；applog 若将来落地也在同一 source 分支，仍 37）。
  - `adt_atc_runs` / ATC / 单元测试不动（结果库语义，属执行结果不属日志 feed）。
- **是否进收敛 Phase**：进。建议位置：**Phase 4（可选扩档首位）**——在 C1–C3 之后；若产品想提前，可作为 Phase 3.5 单独 commit（与 C 组互不影响）。替换 `toolset-consolidation.md` 的 O1 条目（已加注指针指向本文）。O2（run_tests）维持「默认不做」。
- **影响面（若实施）**：
  - 测试：`agent_extras.test.ts`（pin 41→40/37 + `SWEPT_TOOLS` 里 `adt_dumps` 改 `adt_log_read`）、`selfcheck.ts`（`COVERED_TOOLS` 的 `adt_dumps` 改名；`UNPROBED_TOOLS` 删 `adt_gateway_errors` 并加/换 `adt_log_read`（若覆盖））、`index.ts`（`REMOVED_*` + `CONSOLIDATION_MIGRATION`）、`agent_tools.test.ts:92-98`（`adt_dumps` 用例）、`sap_mcp_absorb.test.ts:59-82`（`adt_gateway_errors` 用例）、mock 测试（`adt-mock` wire 不变，仅工具名/输出字段映射）。
  - 文档：`docs/tool-reference.md`（§8a `adt_dumps`/`adt_gateway_errors` 两节合并改写为 `adt_log_read`；头部工具数）、`docs/dev-workflow.md`（映射行 + 标题计数）、`docs/agent-guide.md:183-188`（错误分析回路段）、`docs/architecture.md:71`、`packages/dsh-plugin-abap-adt/README.md:14/123`、`README.md`（计数/描述）、`presets/abap-dev/cordis.patch.yml:61` 与 `packages/dsh-plugin-abap-adt/preset/cordis.patch.yml:61`（persona 提 `adt_dumps` → 改 `adt_log_read {source:'dump'}`）。
  - 脚本：`scripts/verify-consolidation-real.mjs`、`scripts/verify-mcp-absorb-real.mjs`（旧名调用）、`.research/verify-*.mjs`。
  - **迁移工具**：`adt_dumps` / `adt_gateway_errors` 旧名不再注册，指针走 `CONSOLIDATION_MIGRATION`。

---

## 5. 成本估算、风险与建议

### 5.1 成本（S/M/L）

| 项 | 量 | 说明 |
|---|---|---|
| **v1：`adt_log_read {source:'dump'|'gateway'}`（并两工具 + 统一 entries + 详情 + 迁移 + 测试文档）** | **S–M** | 两个引擎实现都已存在（client 方法与解析已落地）；主要是门面/结构映射/测试/文档/pin。零 wire 变化 → 无需真机回归。 |
| v1.1：`source:'trace'` / `'sqlm'`（列表，经既有端点） | **M** | 需解析 Atom feed / SQLM marker XML（当前仅 adt_call 可达）；且 trace hitlist 详情端点未确证。 |
| v2a：`source:'applog'` 头表读（BALHDR via data preview，605k 行需强过滤） | **M** | 需数据预览 SQL 方言适配（`MSG_CNT_E` 比较报错已见）+ 默认时间窗/条数限制；只给头表，无消息正文。 |
| v2b：SLG1 消息正文 | **L** | `BALDAT` 簇表需日志 API（`BAL_DB_LOAD`+`BAL_LOG_READ`）→ 需新白名单 FM（`ALLOWED_RFC_FUNCTIONS` 扩，须先获准）+ bridge（kic 走 SAProuter）；非纯 ADT。 |
| `source:'syslog'`（SM21） | **L / 不可达** | 无 ADT 端点；kic 无 `SYSLOG` 表；需内核/系统内接口。不做。 |
| `targetFile` NDJSON 落盘（P2） | **S–M** | fs 缝复用 + 上限 + 文档/测试。 |
| 整体推荐路径 | **M** | v1 + v1.1；applog/syslog/落盘另立项。 |

### 5.2 风险清单

| 风险 | 说明 | 对策 |
|---|---|---|
| 权限/授权 | ST22 feed 可能返回他人 dump（取决于 SAP 授权）；SLG1 需表/S_LOG 授权；`adt_data_preview` 有读侧 `blockedTables` 门（默认 off） | 维持 read/零策略门（与现状一致）；applog 走预览时明确继承 blockedTables；文档提醒跨用户 dump/日志可含他人数据；不主动扩权 |
| 数据量 | dumps 每条 ≈18 KB 原始 XML（`$top=2` → 35.9 KB；不带 `$top` → 1.43 MB！）；BALHDR 605k 行、BALDAT 1.57M 行 | 强制默认 `top=20`、钳 1–100、多取一行满页判定、绝不无 `$top` 拉全量；详情 raw 保留 8 KB 截断；applog 强制时间窗/过滤 |
| 分页稳定性 | feed 无总数（`note` 只能提示）；时间窗内新事件会让 `skip` 页漂移 | 沿用 `showing N … raise top / skip=N` 诚实文案；不编造总数；大范围取证建议按 `from/to` 收窗（+ P2 落盘） |
| 脱敏/敏感内容 | dump 可能含变量内容/用户数据/会话标识；gateway 错误含请求路径/查询串；SLG1 消息为自由文本（可能含 PII） | 不在输出/文件写凭据或会话头（现有代码已保证）；文档提示日志内容敏感性；P2 落盘只写工作区、不自动外传；必要时可加字段级脱敏（未做） |
| 接口/版本差异 | kic discovery 空（不能预检）；`/dlp/logpoints` 需专用 Accept（否则 406）；7.5x 的 dump 单条文档形态不同（现有 formatted 回退已处理）；trace/SQLM 可能为空 | 按 source 探测 + 对 404/405/406 给定向提示；空清单 = 真空（非故障）`note` 说明；不靠 discovery |
| 语义混淆 | 「错误」vs「日志」：dump/gateway 全是 error，SLG1 含 info，trace/SQLM 非事件日志 | 用 `adt_log_read` 伞名 + description 写全源关键词；schema 中 `severity` 可缺省（源无分级时不造值） |
| 迁移面 | 旧名被 docs/tests/persona/scripts 引用（§4 清单） | 按收敛先例做 `REMOVED_*` + `CONSOLIDATION_MIGRATION` + `docs_catalog` RETIRED；一步一测试 |
| 命名/可发现性 | 去掉 `adt_dumps`/`adt_gateway_errors` 名字后，检索「ST22」「gateway error」靠描述 | 新 tool description 必须包含：dumps / ST22 / short dump / gateway error log / OData / ICF / trace / SQLM / application log 等关键词 |

### 5.3 建议先做什么

1. **拍板命名与契约**：采用 `adt_log_read`（`adt_error_read` 否定）；定 §2.2 参数表与 §2.3 返回结构。
2. **Phase A（v1，S–M）**：实现 `adt_log_read {source:'dump'|'gateway'}`，把 `adt_dumps` / `adt_gateway_errors` 收进来（旧名退役 + migration）；沿用现有 client 方法与解析、满页判定、详情三视图、服务缺失文案；单测/文档/pin 同步；`pnpm test` 绿。
3. **Phase B（v1.1，M）**：加 `source:'trace'`（Atom list）与 `source:'sqlm'`（marker XML，空快照=空清单+note）——不加新工具。
4. 暂缓：`applog`（先评估是否值得走桥 + 白名单 FM 审批）、`syslog`（无接口，不做）、`targetFile` 落盘（按需 P2）。

---

## 6. 实施状态（2026-12-30）

- **Phase A（v1）已落地**：`adt_log_read {source:'dump'|'gateway'}`，原 `adt_dumps` + `adt_gateway_errors` 退役（`REMOVED_LOG_GROUP_TOOLS` + `CONSOLIDATION_MIGRATION`）；统一返回结构，dump 三视图/回退/8k raw 截断、gateway type+transactionId/详情、满页多取一行、`severity`/`object` 说明 note。kic 真机：dump 列表/详情（formatted 8k 截断、default sections=7）、gateway 空 feed 返回 count 0。
- **v1.1（trace / sqlm）已落地**：`source:'trace'`（`/runtime/traces/abaptraces` Atom feed + `/{id}/{hitlist|statements|dbAccesses}` 分析，hitlist entry 属性解析；空 feed 返回 count 0 + 提示先在 ST12 录制并保留）；`source:'sqlm'`（`/sqlm/data` marker XML 的 `aggregatedData`/`nonAggregatedData` 子元素映射；空快照返回 count 0 + 提示先跑 SQLM 并保留快照）。mock 覆盖 list/detail/分页/空/错误路径；kic 真机两个源当前均 200 空（trace 无文件、SQLM 无快照），均如实返回空 entries + note。
- **未做**：`applog`（SLG1，需日志 API/白名单 FM，暂缓）、`syslog`（SM21，不可达，不做）、`targetFile` NDJSON 落盘（P2，默认不做）。
