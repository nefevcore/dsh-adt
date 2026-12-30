# ABAP Workbench → ABAP IDE 路线图

> 状态基线：2026-11-06；`dsh-abap-workbench` 0.14.0，DSH 0.2.1-rc.2，448 项测试全绿。
> 本文是规划文档，不是承诺清单：它把「已经有什么」「离 IDE 还差什么」「先做哪一步最划算」和「必须先拍板的架构问题」分开写清楚。

## 1. 目标与边界

### 1.1 最终目标

在 DSH Web UI 内提供一个 **session-native 的 ABAP IDE**：

- 以右侧边栏 tab 为入口，按会话打开，不离开对话；
- 能浏览 SAP 系统、打开源码、编辑并保存对象、看到校验/测试结果、比较版本；
- 代理的 `adt_*` 编辑与人类在 IDE 里的编辑使用**同一套** destination / policy / lock / OCC / transport 链路；
- 最终覆盖 ABAP 日常开发闭环：浏览 → 阅读 → 编辑 → 激活 → 检查/测试 → 传输 → 调试。

### 1.2 明确不做的事

- 不替代 SAP GUI 的纯 GUI 维护对象（经典 View、SHLP、部分 ENQU 等）；这些继续引导到 SAP GUI。
- 不把「释放传输」做成 IDE 按钮或代理工具——释放仍是人的决策。
- 不在客户端直接说 ADT 协议；UI 只能走 Host provider，避免绕过治理。
- 不在第一版追求 Eclipse ADT 的全部能力（尤其是完整 LSP 级补全/重构）。

### 1.3 设计原则

1. **Agent-first，human-in-the-loop**：代理编辑是一等公民；人类可以审阅、修改、保存、拒绝。
2. **写路径必须统一**：UI 保存不能绕开 `adt_*` 工具的 policy / lock / OCC / transport。宁可先只读，也不要先做一个绕过治理的编辑器。
3. **Session 是边界**：账本、打开的文件、diff 以会话为范围；收藏等 UI 偏好按 destination 持久化。
4. **ADT 是唯一系统接口**：所有系统读写经过 `AdtRegistry` / `AdtClient`，不新增第二套 SAP 访问。
5. **渐进式**：每个阶段都能独立交付、可验证、可回退。

## 2. 现状盘点

### 2.1 运行时形态

```text
DSH Web (browser)
  └─ 右侧边栏 tab「ABAP 工作台」
       ├─ 活动栏（变更 / 阅读 / 资源管理器 / 搜索）
       ├─ 工作台侧边栏（160–240px，可收起）
       └─ 编辑器（tabs / 面包屑 / 源码 / diff）
                 │  POST /api/abap-workbench（Connection 鉴权）
                 ▼
dsh-abap-workbench Host（profile-level bundle）
  ├─ WorkbenchService：按 session 的 read/change 账本、diff、package 列表
  └─ provider 注册表
                 ▲ attach（live AdtRegistry）
                 │
abap-adt preset plugin（session-scoped）
  ├─ AdtRegistry → AdtClient → SAP ADT
  └─ 工具包装：adt_object_read 记录阅读；write/edit/delete 前后读源码生成 diff
```

### 2.2 已实现能力

| 能力 | 状态 | 说明 |
|---|---|---|
| 右侧边栏 tab 入口 | ✅ | 只在右侧栏「开始」页的 ABAP 工作台卡片；会话标题栏入口已移除 |
| 原生 tab 管理 | ✅ | 关闭 / 拖宽 / 分屏 / 全屏由 DSH 右侧栏提供 |
| 活动栏 + 工作台侧边栏 | ✅ | 类 VSCode 三栏；侧边栏可收起；没有右上角按钮/抽屉 |
| 包树 | ✅ | `packages/` → `$TMP` / 发现或手输包 → 类型文件夹 → 对象；懒加载 |
| 包发现 | ⚠️ | ADT search `DEVC/K` 尽力而为；失败时手输包名；mock 预置 `ZPACK_DEMO` |
| 类型过滤 / 截断提示 | ✅ | 请求 2000 条；达到上限显示截断；可按对象类型逐类加载 |
| 搜索 | ✅ | 扁平对象名搜索 |
| 系统源码预览 | ✅ | 只读，ABAP 关键字/字符串/注释高亮，行号，虚拟滚动 |
| 会话阅读列表 | ✅ | `adt_object_read` 记录对象/类型/目的地/行数/时间；点击打开 |
| 编辑 diff | ✅ | `adt_object_write/edit/delete` 前后源码捕获；unified / 并排 |
| Active ↔ Saved 对比 | ✅ | 当前保存版本 vs 最后激活版本 |
| 收藏 | ✅ | 包/对象星标；顶部 favourites；按 destination 存 localStorage |
| 会话标题栏入口 | ❌ | 已按需求移除；唯一入口是「开始」页卡片 |
| 写入 / 保存 | ❌ | UI 只读；所有写操作仍由代理 `adt_*` 完成 |
| 代码智能 | ❌ | 无 LSP、补全、跳转、outline、引用 |
| 诊断 / 测试 / 调试 UI | ❌ | 工具层已有 ATC/Unit/Debugger，UI 未接 |

### 2.3 当前数据通道

`POST /api/abap-workbench` 的动作：

| action | 作用 |
|---|---|
| `bootstrap` | 目的地、本会话 changes/reads 摘要、可用性 |
| `changes` / `change` | 会话变更摘要 / 单个变更的 before/after/unified |
| `read` | 读取系统源码，并记录到阅读账本 |
| `search` | 对象搜索 |
| `package` | 包直接成员（可选 `objectType`，返回 `truncated/limit`） |
| `packages` | 包根列表（ADT search 尽力而为） |
| `versions` | 版本 feed（预留） |
| `diffActive` | Active vs Saved 对比 |

Provider 接口（由 `abap-adt` 预设插件实现）：

```text
destinations, read, search, packageContent, listPackages,
versions, diffVersions
```

### 2.4 代码地图

| 文件 | 职责 |
|---|---|
| `packages/dsh-abap-workbench/src/index.ts` | Host service、账本、鉴权路由、provider 调度 |
| `packages/dsh-abap-workbench/src/types.ts` | Host/provider 数据结构 |
| `packages/dsh-abap-workbench/client.js` | 右侧栏 tab 类型、pane body、树/编辑/diff/favourites |
| `packages/dsh-plugin-abap-adt/src/workbench.ts` | 预设插件侧 provider、read/write 捕获、late attach |
| `packages/dsh-plugin-abap-adt/src/index.ts` | 工具注册包装、workbench 接线 |
| `packages/adt-protocol/src/client.ts` | ADT 协议（search/read/write/lock/activate/check/unit/ATC/versions/where-used/debugger） |
| `packages/adt-core/src/tools/*` | 工具层、policy、OCC、transport、activation 引擎 |

### 2.5 已验证 / 未验证

- 已验证：448 项测试（含 workbench ledger/route/plugin 装配、客户端注册契约、捕获桥、空文件 diff）。
- 已验证：右侧栏 tab body 注册、guide 卡片、会话标题栏入口移除（Client Slots 检查）。
- 未验证：真实 SAP 系统上的完整 UI 交互、大包性能、包发现行为、不同后端兼容性；这些需要目标系统清单和验收脚本。

## 3. 「ABAP IDE」能力矩阵

图例：✅ 已有；🟡 部分/工具层已有但 UI 没接；❌ 缺；优先级 P0/P1/P2；工作量 S/M/L。

### 3.1 工作区与导航

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 包树 / 类型分组 | ✅ | 加子包层级、包搜索 | P1 | M |
| 对象搜索 | ✅ | 搜索历史、按类型过滤、搜索中预览 | P1 | S |
| 打开编辑器列表（Open Editors） | ❌ | 常驻列表，可关闭/切换 | P1 | S |
| 面包屑 / 大纲（Outline） | 🟡 面包屑有，大纲无 | 类/方法/表单/DDL 符号树 | P1 | M |
| 跳转到定义 / 查找引用 | ❌ | 基于 abaplint AST + ADT where-used | P1 | L |
| 最近 / 收藏 | ✅ | 跨 destination 收藏视图、固定包 | P2 | S |
| 本地文件与 SAP 对象混合工作区 | ❌ | 本地快照/导出与系统对象并列 | P2 | M |
| 多 tab / 分屏编辑器 | 🟡 单编辑器组 | 编辑器组、拖拽拆分 | P2 | M |

### 3.2 编辑器

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 只读源码 + 高亮 | ✅ | 保留 | — | — |
| 可编辑 buffer + dirty | ❌ | 本地 buffer、保存、Save All | **P0** | L |
| 保存到 SAP | ❌ | 走统一写路径（lock/OCC/policy/transport） | **P0** | L |
| Undo/Redo / 多光标 | ❌ | 编辑器引擎提供 | P0 | S（随引擎） |
| 查找替换 | ❌ | 文件内查找、替换 | P1 | S |
| 括号匹配 / 折叠 | ❌ | 基础编辑体验 | P1 | S |
| 格式化 | ❌ | 先做本地格式化（可配置），不依赖后端 | P2 | M |
| 代码补全 / 签名帮助 | ❌ | 关键字 + 本地符号 + DDIC 元数据；无 SAP LSP | P2 | L |
| Hover / 文档 | ❌ | DDIC/类型/方法签名 | P2 | M |
| 重构 / 重命名 | ❌ | 先做对象级重命名，方法级后置 | P2 | L |

> 编辑器引擎是必须先定的技术选型：当前是只读轻量渲染；可编辑后建议 CodeMirror 6（体积小、扩展好）或 Monaco（体验完整但重）。选型会影响构建链（当前 `client.js` 是手写 plain JS，没有打包步骤）。

### 3.3 Diff / 历史

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 会话编辑 diff | ✅ | 保留 | — | — |
| Active ↔ Saved | ✅ | 保留 | — | — |
| 任意版本对比 | 🟡 provider 有 `versions`，UI 未用 | 版本选择器、历史源码 | P1 | M |
| 传输内容 diff | 🟡 工具层已有 `adt_transport_diff` | UI 传输审阅 | P2 | M |
| 三方合并 / 冲突解决 | ❌ | OCC 冲突时展示 base/current/mine | P1 | L |
| 本地历史 / 自动草稿 | ❌ | 会话内版本、恢复 | P2 | M |

### 3.4 校验、测试、诊断

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 语法检查 | 🟡 `adt_check` 工具 | 保存前/后 Problems | P1 | M |
| ATC | 🟡 `adt_run_atc` 工具 | Problems 面板、跳转行、豁免 | P2 | M |
| ABAP Unit | 🟡 `adt_run_unit_tests` 工具 | 测试面板、通过/失败定位 | P2 | M |
| Quickfix | 🟡 `adt_quickfix` 工具 | 灯泡/Apply fix | P2 | M |
| 离线 abaplint | 🟡 `adt_local_check` 工具 | 本地诊断，保存前 | P2 | M |
| 依赖契约 / 上下文 | 🟡 `adt_read_object context` | 大纲/悬浮 | P2 | S |

### 3.5 运行时与调试

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 执行程序/类 | 🟡 `adt_execute` | 运行配置、输出面板 | P2 | M |
| 调试器 | 🟡 `adt_debug_*` 工具、会话态 | 断点、栈、变量、单步 UI | P2 | L |
| Dump / Gateway 错误 | 🟡 工具 | 错误面板、跳转 | P2 | M |

### 3.6 生命周期与传输

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 创建/删除对象 | 🟡 工具 | UI 表单、类型矩阵 | P1 | M |
| 激活 | 🟡 工具 | Save & Activate、激活结果 | P0 | M |
| 传输选择 | 🟡 工具 | 保存时选择 transport、校验策略 | **P0** | M |
| 释放传输 | ❌（设计上不做） | 保持人工 | — | — |
| 传输内容审阅 | 🟡 工具 | 传输面板 | P2 | M |
| DDIC 结构化编辑 | 🟡 工具 | DOMA/DTEL/TTYP/MSAG/TABL 表单 | P2 | L |

### 3.7 Agent 协作

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 代理编辑实时出现在 Changes | ✅ | 保留 | — | — |
| 代理读取出现在 Reads | ✅ | 保留 | — | — |
| 从聊天定位到工作台 | ❌ | 点击工具结果/引用打开对象 | P1 | S |
| 代理提出的修改先审阅后应用 | ❌ | propose → diff → accept/reject | P1 | M |
| 在选区上问代理 | ❌ | 右键/命令“Ask agent about selection” | P2 | S |
| 代理/人类编辑冲突提示 | ❌ | 同一对象的并发修改提示 | P1 | M |

### 3.8 平台与体验

| 能力 | 现状 | 目标 | 优先级 | 工作量 |
|---|---|---|---|---|
| 命令面板 | ❌ | 打开对象/命令/设置 | P1 | S |
| 快捷键 | ❌ | Save、Find、Quick Open、切换视图 | P1 | S |
| 右键菜单 | ❌ | 对象/包/编辑器操作 | P1 | S |
| 设置页 | ❌ | 格式化、保存行为、限制 | P2 | S |
| 主题/i18n | 🟡 | 跟随 DSH token；文案已有中英 | P2 | S |
| 性能（大源码/大包） | 🟡 | 虚拟滚动、分页/类型过滤 | P1 | M |
| 可维护性（构建/类型） | ❌ | client.js 迁移到 TypeScript + bundler | P1 | M |

## 4. 必须先拍板的架构问题

### 4.1 写路径：IDE 保存如何复用治理链路

这是「只读工作台」变成「IDE」的门槛，建议优先解决。

**推荐：抽出 core 的「对象写服务」**

现状：`packages/adt-core/src/tools/write.ts` 里的 `lockedWritePipeline` 已经包含 lock → OCC → write → verify → snapshot → activation 的完整流程；工具只是它的调用方。

目标：把这条流水线抽成可被工具和 Host provider 共同调用的引擎函数，例如：

```text
core/objectWriteService:
  inspect(ref)             → 当前源码、hash、锁状态、包、transport 候选
  save(ref, text, options) → { ok, persisted, transport, activation, conflict? }
  activate(refs, transport)
  validate(refs)           → check 结果
```

- UI 的「保存」调用 provider 的 `save`，provider 调用同一 core 引擎；
- 工具 `adt_object_write/edit` 也调用它；
- 策略检查、锁、OCC、transport、持久化验证、审计全部在 core 内，只有一份。

**明确拒绝**：
- UI 直接调 `AdtClient.writeSource`（绕过 policy/OCC/transport）；
- UI 通过伪造用户消息让代理去写（异步、不可控、体验差）；
- 在 workbench 包里复制一份写流水线（两套规则必然漂移）。

**配套语义**：
- `save` 与 `save + activate` 分开；
- 保存前必须拿到 `expectedBaseHash`（打开时的源码 hash）；冲突返回结构化 `conflict`，UI 进入三方合并；
- transport 在保存时显式选择（包可传 `transport`；不允许后端静默建请求，除非用户明确选择“自动”）；
- 锁的生命周期：打开不锁，首次保存前锁；保存失败/关闭时释放；未保存关闭要提示；
- 所有写操作在 UI 上有明确的「保存」动作，不做自动保存到 SAP（本地草稿可以自动）。

### 4.2 编辑器引擎与构建链

当前 `client.js` 是手写 plain JS，没有打包。可编辑后需要：

- 引擎：**CodeMirror 6**（推荐）或 Monaco。评估点：ABAP 语法高亮/折叠/查找替换、体积、主题 token、与 React 集成、是否支持 LSP 风格扩展。
- 构建：把 `client.js` 迁移到 TS + bundler（esbuild/rolldown），输出仍是 `window.__ModuleLoader__` 工厂；保留零依赖回退。
- 语法解析：abaplint 已在 core 依赖中，可作为 outline/括号/基础诊断的解析器；不必自写 ABAP parser。

### 4.3 工作台承载面

- 现在固定在右侧边栏 tab；默认宽度 380，IDE 编辑区偏窄。
- 选项：
  1. 保持右侧栏，强化全屏/拖宽 + 可收起工作台侧边栏（现状）；
  2. 增加「在主面板打开」：同一工作台内容作为 main panel，获得整页宽度；
  3. 独立窗口（DSH 桌面端多窗口）；
  4. 编辑器组/分屏。
- 建议短期保持右侧栏（对话并排），中期增加「Open in main panel」，不急于独立窗口。

### 4.4 状态与持久化

- 账本：目前在 Host 进程内存，按 session；重启丢失。IDE 需要明确哪些状态要持久化：
  - 打开 tabs / dirty buffers / 光标 / 折叠：建议 localStorage（按 session/destination）；
  - 本地草稿：localStorage 或 Host 工作区文件；
  - 收藏：localStorage（现状）；
  - 变更账本：是否需要跨重启保留？若需要，落 `.dsh-abap-adt/workbench/<session>.json` 或 session 事件投影。
- 多窗口/多 tab 的共享 store：当前是单例，跨会话分屏同时打开会串状态；若支持多编辑器组，需要 per-session store。

### 4.5 ADT 后端差异与限制

必须在规划里显式承认：

| 限制 | 影响 | 缓解 |
|---|---|---|
| search 有 `maxResults` 上限 | 大包/大结果截断 | 类型过滤、分页/前缀枚举、node structure |
| 包根列表无标准目录接口 | 包发现不可靠 | `$TMP` + 手输 + ADT search 尝试 |
| 部分对象仅 GUI | 无法源码编辑 | 识别并引导 SAP GUI，UI 标灰 |
| DDIC 结构化对象非源码 | 不能当文本编辑 | 结构化表单/属性 diff |
| 无 SAP LSP / 补全服务 | 代码智能受限 | abaplint AST + 本地索引 + ADT where-used/元数据 |
| 激活/传输行为因系统 profile 而异 | 保存流程差异 | capability probe + 明确错误 |
| 调试器会话有状态、可能被策略禁用 | UI 复杂度 | 工具层已有；按需开启 |

## 5. 路线图

按「先能改，再能看懂，再能验证/调试」的顺序；每阶段独立可验收。

### Phase 0 — 只读工作台（已完成）

- 右侧栏 tab、活动栏 + 工作台侧边栏 + 编辑器；
- 包树、搜索、源码预览、阅读/变更账本、diff、Active↔Saved、收藏、类型过滤/截断提示。

**退出标准**：已满足；448 tests。

### Phase 1 — IDE 外壳与编辑基础（建议下一阶段）

范围：
- Open Editors、命令面板、快捷键（Quick Open / Save / Find / 切换视图）；
- 右键菜单（对象/包/编辑器）；
- 编辑器引擎迁移（CodeMirror 6）+ TS/bundler；
- 文件内查找/替换、括号匹配、折叠；
- 打开 tabs/光标/折叠状态持久化；
- 主面板打开选项（可选）。

**退出标准**：只读体验达到「像 IDE」，编辑引擎可承载后续写入；无 Host 写路径变更。

**风险**：构建链改造；右侧栏宽度。

### Phase 2 — 可编辑 + 保存（IDE 的分水岭）

前置：core 抽出 `objectWriteService`（4.1）。

范围：
- 可编辑 buffer、dirty 标记、Save / Save All；
- 保存前 `inspect`（hash、包、policy、transport 候选）；
- 保存时 lock/OCC/write/verify/snapshot；
- Save & Activate；
- 冲突结构化返回 + 基础冲突提示（三方合并可后置）；
- 关闭未保存提示、锁释放；
- 写操作确认/审计。

**退出标准**：
- UI 保存与 `adt_object_edit` 对同一对象产生一致结果；
- 策略拒绝、并发冲突、持久化失败都能在 UI 看到明确错误；
- 没有任何客户端直写 ADT 的旁路。

**风险**：写路径重构、锁/传输安全、误保存。建议先只对 `$TMP` 开放写，再放开 transportable 包。

### Phase 3 — 导航与诊断

范围：
- Outline（类/方法/表单/DDL 段）；
- 跳转到定义、查找引用（ADT where-used）；
- 文件内符号/快速跳转；
- `adt_check` Problems 面板；
- ATC / ABAP Unit 面板（先只读结果，后 quickfix）；
- 保存前 check（可选）。

**退出标准**：常见对象能在大纲/问题/引用之间跳转；ATC/Unit 结果可定位到行。

### Phase 4 — 版本、diff、合并

范围：
- 版本选择器（versions feed）、历史源码只读打开；
- 任意两版本 diff；
- 传输内容 diff；
- 三方合并/冲突解决；
- 本地历史/草稿恢复。

**退出标准**：OCC 冲突可在 UI 内解决；传输审阅不需要切回聊天。

### Phase 5 — 运行时与调试

范围：
- 执行配置/输出面板；
- 调试器 UI（断点、栈、变量、单步、写值）；
- Dump / Gateway 错误面板。

**退出标准**：在 IDE 内完成一次断点调试；策略禁用时明确提示。

### Phase 6 — 项目与生命周期

范围：
- 创建/删除对象（类型矩阵表单）；
- DDIC 结构化编辑器（属性/fixed values/labels）；
- 传输选择/创建/内容审阅；
- 本地导出/导入、离线 abaplint；
- 子包层级、包搜索。

**退出标准**：日常「建对象 → 改 → 激活 → 传输」可在 IDE 内完成（释放除外）。

### Phase 7 — Agent 协作深化

范围：
- 聊天中的对象/行引用一键打开工作台；
- 代理提出修改 → 工作台 diff → Accept/Reject；
- 在选区上问代理；
- 人类/代理并发修改提示；
- 工作台内命令调用同一 Host service（与工具 parity）。

**退出标准**：人类编辑与代理编辑互不踩踏，审阅路径清晰。

## 6. 验收与度量

每个阶段至少包含：

- **功能验收**：mock 端到端 + 目标 SAP 系统 smoke（列出系统/版本/profile）。
- **治理验收**：策略拒绝、锁冲突、OCC 冲突、transport 缺失、持久化失败各有测试。
- **性能验收**：2000 行源码打开 < 300ms（本地），大包按类型加载可接受；不阻塞 UI。
- **安全验收**：无客户端直写；写操作有确认/审计；不暴露密码；不自动释放传输。
- **回归**：现有 448 项测试保持全绿；新增能力有对应测试。

## 7. 风险清单

| 风险 | 影响 | 缓解 |
|---|---|---|
| 写路径重构破坏工具行为 | 高 | 先抽引擎 + parity 测试（UI save vs tool edit 同结果） |
| 保存误操作（锁/传输） | 高 | 显式保存、transport 选择、确认、只对允许包开放 |
| 编辑器引擎迁移成本 | 中 | 先只读 CodeMirror，保留旧渲染回退 |
| ADT 后端差异 | 高 | capability probe、mock 覆盖、明确错误文案 |
| 大包/大源码性能 | 中 | 虚拟滚动、类型过滤、分页 |
| 右侧栏宽度 | 中 | 主面板打开选项、可收起侧边栏、全屏 |
| client.js 无构建/类型 | 中 | Phase 1 迁移 TS + bundler |
| 多会话 store 串状态 | 中 | per-session store（若支持多编辑器组） |

## 8. 需要你拍板的决策（规划输入）

1. **UI 是否允许人类直接编辑并保存？** 还是保持「代理写、人类审阅」？
   - 若允许：Phase 2 是分水岭，必须先做 4.1 写路径。
2. **工作台承载面**：右侧栏并排（现状）/ 可切主面板 / 独立窗口？
3. **编辑器引擎**：CodeMirror 6（轻、推荐）还是 Monaco（重、完整）？
4. **代码智能深度**：Outline/跳转/引用优先，还是补全/重构优先？
5. **调试器优先级**：Phase 5 还是更早？
6. **持久化范围**：dirty buffer/草稿/变更账本是否跨 DSH 重启保留？
7. **目标系统**：先支持哪些 SAP 版本/后端（S/4、ECC、BTP、RFC bridge）？验收环境清单。
8. **写权限策略**：UI 保存是否先只允许 `$TMP`，transportable 包需要额外开关/确认？
9. **本地工作区**：是否需要与本地文件/Git 双向同步，还是只做 SAP 远程对象？

## 9. 附录

### 9.1 当前 UI 入口与快捷键（建议）

- 入口：右侧栏「开始」页 → ABAP 工作台卡片。
- 建议快捷键（Phase 1）：Quick Open、Save、Find、Toggle Sidebar、Toggle Panel。
- 原生关闭：右侧栏 tab 的 `×`。

### 9.2 现有工具与 IDE 能力的对应

| IDE 动作 | 现有工具/接口 | UI 状态 |
|---|---|---|
| 读源码 | `adt_object_read` / provider.read | ✅ |
| 编辑 | `adt_object_edit` / core write pipeline | 🟡 仅代理 |
| 覆盖写 | `adt_object_write` | 🟡 仅代理 |
| 删除 | `adt_object_delete` | 🟡 仅代理 |
| 激活 | `adt_activate` | 🟡 仅代理 |
| 检查 | `adt_check` | 🟡 仅代理 |
| ATC | `adt_run_atc` | 🟡 仅代理 |
| Unit | `adt_run_unit_tests` | 🟡 仅代理 |
| 版本 | `adt_object_versions` / `adt_version_diff` | 🟡 provider 预留 |
| 引用 | `adt_where_used` | ❌ |
| 调试 | `adt_debug_*` | 🟡 仅代理 |
| 传输 | `adt_transports` / `adt_transport_diff` | 🟡 仅代理 |

### 9.3 规划建议（一句话）

**先做 Phase 1 把编辑器/构建/命令层打磨到“像 IDE”，同时并行设计 4.1 的统一写路径；Phase 2 的保存能力一旦落地，这个项目才真正从“代码审阅器”变成“ABAP IDE”。**
