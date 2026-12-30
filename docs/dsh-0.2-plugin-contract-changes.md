# DSH v0.2 插件契约变化报告

> **适用范围**：DSH（DeepSeek Harness）`0.1.2-rc.1` → `0.2.0-rc.2`，面向插件/预设作者。
> **0.2.1 增补**：DSH `0.2.0-rc.2` → `0.2.1-rc.2` 的变化见文末第 11 节；**0.2.2 增补**（`0.2.1-rc.2` → `0.2.2-rc.1`，主要是 standard 预设漂移）见第 12 节；第 1–10 节仍描述 0.1.2 → 0.2.0。
> **证据来源**：dsh-abap-adt 0.12.1 迁移实操（本仓库，362 项测试全绿）+ 对 dsh 0.2.0-rc.2 安装内源码、类型声明与各包 README 的逐点核验。标注「文档依据」的条目引自 dsh 随包文档；其余均为运行时实测。
> **日期**：2026-09-30。

---

## 1. 摘要

v0.2 的核心方向：插件从「**命令式注册**」转向「**声明式组合**」。配置怎么被编辑、预设怎么被定义、插件怎么被安装，全部从"插件主动调用宿主 API"改为"插件声明数据、宿主统一驱动"。

| 契约面 | v0.1.x | v0.2.0 | 破坏性 |
|---|---|---|---|
| 预设（preset） | 目录 `~/.dsh/.agent-presets/<id>/`（`preset.yml` + `agent.cordis.yml`） | bundle patch 中的 `@deepseek-ai/dsh-agent-preset` 声明行 | **完全不兼容**：旧目录不再被读取 |
| 插件配置 / Settings | `ctx.settings.installSection(...)` 注册命名空间，用户层 `~/.dsh/settings.yaml` | Config schema 标记 `.volatile()`，表单由 schema 投影，持久化进 profile patch | **API 移除** |
| 配置热更新 | settings `onChange` 钩子 | `loader/volatile-update` 事件（Loader 原地提交） | 机制更换 |
| 安装 / 分发 | `dsh plugin add/update/exec`（带 reconcile 语义） | `plugin_manager` `install_bundle`（bundle 目录）；CLI 退化为 pnpm 透传 | CLI 语义层移除 |
| Host 插件导出 | `apply` / `inject` / `Config` | 不变 | 无 |
| 工具 / 凭证服务 | `ctx.tools.register` / `ctx.get('credentials')` | 不变 | 无 |

---

## 2. 预设契约（最大破坏性变更）

### 2.1 载体变化

- **v0.1**：预设是一个目录 `$DSH_HOME/.agent-presets/<id>/`，内含 `preset.yml`（显示名/描述/排序）与 `agent.cordis.yml`（插件行列表）。宿主扫描目录发现预设。
- **v0.2**：预设是 bundle patch 中的一条**声明行**，由 `@deepseek-ai/dsh-agent-preset` 插件挂载。旧目录**完全不被读取**——dsh 安装内也不再提供 `config/agent-presets` 源目录（v0.1 时代 `abap-adt-preset` CLI 的拷贝源，实测已不存在）。

### 2.2 声明行格式

```yaml
- insert:
    - id: preset-<id>                    # Loader 行 id 约定
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: <id>                          # 必填：小写字母/数字/连字符
        name: <显示名>                    # 可选
        description: <描述>               # 可选
        order: <排序>                     # 可选（shipped：standard=1/ptc=2/minimal=3/cordis=4）
        plugins:                          # 必填：Cordis entry 列表
          - id: persona
            name: '@deepseek-ai/dsh-persona'
            config: { ... }
          - id: <你的插件行>
            name: '<包名或相对路径>'
```

要点（本仓库实测）：

- `config` 是**整体替换**语义：覆盖已有声明行时要完整重述全部字段，不做深合并。
- `plugins` 里的行 `name` 支持相对路径，**以 patch 文件所在目录为锚点**解析——仓库检出内安装时可指向 `../../packages/<插件包>`，无需发布 npm。
- 基座选择：shipped `standard.patch.yml`（`@deepseek-ai/dsh-web-app` 包内）是完整编码代理且不含插件开发工具集，是自定义预设的推荐基底。

### 2.3 plugins 列表能力

- `cordis:group` + `group: true`：嵌套插件组（shipped standard 的 planning/compaction/delegation 都是这样组织的）。
- `isolate: { <service>: true }`：服务隔离域——同组插件与其消费者共享独立的服务实例（如 `planMode`、`workflowEngine`）。
- `disabled: !!js <表达式>`：挂载时求值的平台条件（如 `process.platform === 'win32'` 切换 bash/pwsh 工具行）。
- 预设声明的插件是**按会话挂载**的：只有选择该预设的会话加载这些行，全局会话不受影响（standing mount 跨会话共享一份激活）。

### 2.4 编辑与持久化

Web 预设编辑器保存的修改，以行为单位写进 **profile patch**（按 id 覆盖该声明行的 `config.plugins`），不再是手工编辑目录文件。

### 2.5 预设服务面（Host）

`agentPresets` 服务（运行时实测目录）：`register` / `list` / `resolve` / `mount` / `recompose` / `select` / `acquireScope` / `compositionInventory` 等。配套 `agent-preset-registry` 插件持有 `default` / `selectedDefault`（volatile 配置）。

---

## 3. 配置与 Settings 契约（第二破坏性变更）

### 3.1 移除面

v0.1 的接线方式：

```ts
ctx.inject(['settings'], (settingsCtx) => {
  settingsCtx.settings.installSection(ctx, 'my-ns', Config, config, {
    setSource: (current) => { source = current; },
    onChange: () => { void rebuild(); },
  });
});
```

v0.2 中 `settings` 服务**不再有 `installSection`**，现存方法仅 `configure` / `prepareDocument` / `describe` / `update` / `replace` / `mutate`（表单编辑入口）。`~/.dsh/settings.yaml` 被**一次性导入**（仅映射 shipped 的段，如 `ui-onboarding → ui-settings-general`）后改名为 `settings.yaml.imported`——自定义命名空间的段**不会**被导入，需自行迁移。

### 3.2 volatile 管线（替代机制，四步）

1. **schema 声明**：schemastery `z.object({...}).volatile()`。字段级（如 `apiKey: z.string().volatile()`）或根对象级均可；根级 volatile 由 cosmokit `volatileEntries` 显式支持（"including an empty path for a root reference"，文档依据）。
2. **表单投影**：settings 服务用 `volatileForm()` 从 schema 投影出可编辑表单，按 **Loader entry id** 寻址（id 在组合中唯一即可见）。非 volatile 字段不出现在表单里，普通配置仍走 Cordis 配置文件。
3. **写入路径**：表单保存 → config-editor → 验证完整候选值 → **原子写入当前 profile 的 Cordis patch**（行覆盖）。更高层（home patch / 命令行 overlay）已覆盖的写会被拒绝（文档依据）。
4. **更新提交**（cordis-plugin-loader `_commitVolatile`，源码核验）：
   - 配置 diff 走 `equalExceptVolatile`——volatile 字段位于固定对象路径，**仅 volatile 字段变化 ⇒ 不重挂载**；
   - Loader 解析新配置为候选，逐路径把新值**原地提交**进运行中 fiber 的引用（`updateVolatile`，引用对象不变、快照替换）；
   - 提交完成后向**该 fiber** 发 `loader/volatile-update` 事件，携带变更路径 `readonly (readonly string[])[]`；
   - 监听器抛错只记日志、不会使更新失败（值已提交）；
   - 普通字段变化 ⇒ 走常规重挂载（dispose + 重新 apply）。

### 3.3 消费方编程模型

`.volatile()` 在**类型上**把解析值变为 `Volatile<T>` 引用：`{ get(): 深冻结只读快照 }`。标准消费姿势（对照 dsh-llm-pi-ai 的 `config.providers.get()` 与本仓库实现）：

```ts
import type { Volatile } from '@deepseek-ai/cosmokit';

async function apply(ctx: Context, config: Volatile<MyConfig>) {
  // 持有引用；每次操作取一次快照；需要可变副本时 structuredClone
  const current = (): MyConfig => structuredClone(config.get()) as MyConfig;

  ctx.on('loader/volatile-update', () => { void rebuild(); });  // 值已提交，直接重读引用
}
```

- 快照是 `Object.freeze` 深冻结的普通对象：可安全读取/遍历/JSON 序列化，但**不可原地修改**。
- 引用识别是鸭子判断（cosmokit `isVolatile`：`'write' in value`），跨 ESM/CJS、跨包副本安全（源码注释明示设计意图）。

### 3.4 schema 约束

volatile 字段必须在**固定对象路径**上，且**不能嵌套在另一个 volatile 字段内**——违反时 schemastery 解析直接抛 `ValidationError`（源码核验）。另注意（loader README）：普通字段若每次解析都构造新的类实例（URL/Date/RegExp 之外按对象身份比较），即使值等价也会触发重挂载。

---

## 4. 安装与分发契约

| 事项 | v0.2 契约 |
|---|---|
| 管理入口 | 宿主服务 `plugin_manager`（Web UI Plugins 面板 / agent 工具）；核心动作 `install_bundle`，target = bundle 包的**绝对目录** |
| bundle 定义 | `package.json` 声明 `dsh: { bundle: { patch: "./cordis.patch.yml" } }`；Host-only bundle 无需依赖/构建（两文件即成立） |
| 安装形态 | 以 `link:` 进入 profile 的 pnpm 工作区（实测 profile deps 记录 `link:<目录>`）；链接包版本号实时读取，改版本无需重装 |
| 结果判定 | 看返回的 `application: "applied"` 与 `warnings`，不看日志/进程；`list_plugins` 确认行状态（`enabled` + `fiberPhase: active`） |
| 热更新边界 | 新 bundle 安装可经 HMR 生效；**替换已装包的 JS 代码需重启**（模块代际缓存，文档依据） |
| peer 依赖 | **硬门禁**：不兼容的 DSH peer 依赖直接阻断安装与激活（文档依据；本仓库 `^0.1.2-rc.1` 不接受 `0.2.0-rc.2` 即此类） |
| CLI 现状 | `dsh plugin --profile <name> <pnpm-args...>` 退化为**裸 pnpm 透传**（实测 `--help`）；v0.1 的 `add/update/exec` reconcile 语义命令不复存在 |
| 自装保护 | 对已 `link:` 安装的 bundle 目录重复 `install_bundle` 会被 `ambiguous-install` 拒绝（实测），属预期安全拦截 |

---

## 5. Loader 与事件

**延续不变**：patch 方言（`insert` / 按 id 整体覆盖 / `cordis:group` 嵌套 / `isolate` / `!!js` 仅限 `config` 与 `disabled`）、行 `name` 相对路径锚定、`cordis:include`。

**新增事件**：

```ts
declare module '@deepseek-ai/cordis' {
  interface Events {
    /** volatile 配置已提交进运行中 fiber（无重挂载）；仅发给 owning fiber，值在分发前已全部提交。 */
    'loader/volatile-update'(paths: readonly (readonly string[])[]): void;
  }
}
```

插件包不必依赖 `cordis-plugin-loader`——在自己包内做同样的接口增强即可获得类型（本仓库做法）。

---

## 6. 保持不变的契约面

- **Host 插件导出形式**：`export function apply(ctx, config)` + 可选 `export const inject` / `export const Config`；资源注册走 `ctx.effect` / `ctx.on` 并返回清理函数。v0.2 完全沿用。
- **工具注册**：`ctx.tools.register({ name, description, parameters, execute, presentResult? })` 签名不变（含 PTC 呈现联合）。
- **凭证服务**：`ctx.get('credentials')` 的 `resolve/describe/set/unset` 及 `~/.dsh/.credentials.yaml` 分层（进程环境变量 > 凭证文件 > `.env`）不变——密码管理层零迁移成本。
- **可选服务注入模式**：`ctx.get('fs')` 逐调用解析、可选服务缺失时优雅降级的写法依旧成立。

---

## 7. 版本坐标与已知陷阱

### 7.1 依赖面对齐（dsh 0.2.0-rc.2 实测坐标）

| 包 | 版本 | 备注 |
|---|---|---|
| `@deepseek-ai/cordis` | 4.0.4 | peer 建议 `^4.0.4` |
| `@deepseek-ai/schemastery` | 3.18.4 | **`.volatile()` 首个可用线**；3.18.1 无此 API |
| `@deepseek-ai/cosmokit` | 1.8.5 | `Volatile<T>` / `isVolatile` / `volatileEntries` / `updateVolatile` |
| `@deepseek-ai/dsh-*` | 0.2.0-rc.2 | 全家 lockstep |

### 7.2 陷阱清单（本仓库实际踩到或规避）

1. **schemastery `^` 范围分裂**：pnpm 锁文件里可能同时存在 3.18.1 与 3.18.4。范围不收紧（`^3.0.0`）时，某个工作区包会链接到 3.18.1——出现"**类型检查通过、运行时 `volatile is not a function`**"的分裂。所有引用点统一 `^3.18.4`。
2. **不要在共享内核标记 volatile**：`.volatile()` 改变 `TypeT<>` 推导（变为 `Volatile<T>`），会把 volatile 词汇泄漏给所有宿主。正确做法：宿主中立内核保持普通 schema，在**宿主适配层**包装 `CoreConfig.volatile()`（本仓库 adt-core vs dsh-plugin 的分层）。
3. **声明可移植性（TS2742）**：包装后的 schema 需显式注解 `const Config: ReturnType<typeof CoreConfig.volatile> = CoreConfig.volatile();`，否则声明文件无法命名类型。
4. **`verbatimModuleSyntax` 下的类型导入**：`import { Context } from '@deepseek-ai/cordis'` 若仅作类型使用也要写 `import type`，否则运行时保留导入、在宿主外多加载一份 cordis 实例。
5. **值提交先于事件**：`loader/volatile-update` 到达时新值**已经**在引用里——监听器直接重读 `config.get()` 即可，不要缓存旧快照再"等同步"。
6. **快照不可变**：volatile 快照深冻结，任何想原地修改配置树的下游代码会抛错；需要可变数据用 `structuredClone`。

---

## 8. 本仓库（dsh-abap-adt 0.12.1）迁移对照

| 变更点 | 位置 | 说明 |
|---|---|---|
| settings 接线移除 → volatile 事件 | `packages/dsh-plugin-abap-adt/src/index.ts` | 删 `ctx.inject(['settings'])` + `installSection`；改为 `ctx.on('loader/volatile-update')` + 引用快照重建注册表；D4 销毁竞态防护保留 |
| Config volatile 包装 | 同上 | `const Config = CoreConfig.volatile()`（宿主层包装，内核保持中立） |
| 预设 bundle | `presets/abap-dev/`（`package.json` + `cordis.patch.yml`） | `preset-abap-adt` 声明行：standard 基底 + ABAP persona + `abap-adt` 插件行（相对路径锚定） |
| CLI 移除 | 删除 `src/cli.ts` / `bin` 字段 / `test/cli.test.ts` | 机制（拷贝 `config/agent-presets` + 写 `.agent-presets`）在 v0.2 完全失效 |
| 依赖对齐 | 各 `package.json` | cordis `^4.0.4`；schemastery `^3.18.4`；cosmokit `^1.8.5`；dsh-tools `^0.2.0-rc.2`；移除 dsh-settings peer |
| 测试 | `test/reload.test.ts` | volatile 接线正/负用例（提交后原地重建 / 销毁竞态 D4），362 项全绿 |
| 遗留清理 | `~/.dsh/.agent-presets/abap-adt/` 删除 | 迁移完成后按规范清理死目录 |

## 9. 通用迁移检查清单（其他插件作者适用）

1. [ ] peer 依赖对齐 `cordis ^4.0.4`、`dsh-* ^0.2.0`；删除 `dsh-settings` 运行依赖（如仅用其类型，改自带增强）
2. [ ] 配置：schema 决定哪些字段热更——在宿主适配层 `.volatile()` 包装；插件 `apply` 的 config 参数类型改为 `Volatile<Config>`；订阅 `loader/volatile-update` 重建状态；保留销毁竞态防护（先置 disposed 标志再排空队列）
3. [ ] 曾用 `settings.yaml` 命名空间的配置：迁入插件行 `config:` / profile patch / 团队 `configFile`（旧文件不会被自动导入）
4. [ ] 预设：目录式改 bundle 声明行；以 shipped `standard.patch.yml` 为基底；插件行可用相对路径锚定仓库检出
5. [ ] 分发文档：`dsh plugin add/exec` 流程改写为 `install_bundle`；说明重启边界（装新 bundle 可 HMR，换包代码需重启）
6. [ ] 版本陷阱自查：schemastery/cosmokit 范围收紧；`import type`；TS2742 注解
7. [ ] 全量测试 + 在真实 profile 安装验证（`application: "applied"` + `list_plugins` 行状态 + 新会话实际选择预设）

## 10. 证据索引

| 结论 | 核验方式 |
|---|---|
| `.agent-presets` 不再被读取 / `config/agent-presets` 不存在 | dsh 安装目录实测 + dsh-agent-preset 技能文档 |
| settings 服务方法面（无 `installSection`） | `cordis_inspect` Service 目录（运行时） |
| settings.yaml 一次性导入并改名 `.imported` | dsh-settings README + 本机 `~/.dsh/settings.yaml.imported` 实存 |
| `_commitVolatile` 流程 / 事件契约 / 监听器容错 | `cordis-plugin-loader` `src/config/entry.ts` 源码 |
| `equalExceptVolatile` 语义 / 重挂载边界 | cordis-plugin-loader README |
| `Volatile<T>` 形态 / 深冻结 / 跨副本识别 | cosmokit `lib/index.js` + `lib/types/volatile.d.ts` 源码 |
| `.volatile()` 类型变换与嵌套限制 | schemastery 3.18.4 `src/index.ts` 源码 |
| 声明行格式 / patch 方言 / 相对路径锚定 | dsh-web-app `presets/*.patch.yml` + 本仓库 `presets/abap-dev` 实装并挂载成功 |
| `install_bundle` 行为 / `ambiguous-install` / `link:` 安装 / `application` 字段 | 本机 web profile 实际安装与 `list_plugins` 验证 |
| CLI 退化为 pnpm 透传 | `dsh --help` / `dsh plugin --help` 实测 |
| schemastery `^` 范围分裂陷阱 | 本仓库迁移实测（运行时 `volatile is not a function` 后修复） |

---

## 11. 0.2.1 增补（0.2.0-rc.2 → 0.2.1-rc.2）

> **证据来源**：dsh-abap-adt 0.13.0 迁移实操（本仓库，全量测试全绿）+ 对桌面版 0.2.1-rc.2 安装内
> （`app.asar`）源码、`@deepseek-ai/dsh-app-boot` / `dsh-plugin-manager` / `dsh-tools` /
> `dsh-agent-preset` / `dsh-agent-preset-registry` 包源码与 README，以及 npm 上 0.2.0-rc.2 /
> 0.2.1-rc.2 对应 tarball 的逐文件对比。**日期**：2026-10-27。

### 11.1 摘要

0.2.1 **没有**改动 0.2.0 的运行时插件契约：`apply` / `inject` / `Config`、volatile 配置与
`loader/volatile-update`、`ctx.tools.register({ name, description, parameters, execute, presentResult? })`
以及 `Volatile<T>` / `.volatile()` 的语义全部沿用。破坏面集中在**分发与展示**：包清单新增
展示元数据/图标约定，安装与激活新增 `engines.dsh` 兼容性硬门禁，插件管理器动作面扩大并区分
“立即生效 / 需重启”，shipped `standard` 预设同步漂移。

| 契约面 | 0.2.0-rc.2 | 0.2.1-rc.2 | 破坏性 |
|---|---|---|---|
| Host 插件导出 / 工具注册 / volatile | 不变 | 不变 | 无 |
| 展示元数据（标题/描述/图标） | 无约定，插件面板回退包名/默认图 | `locale/*.json` 的 `meta.title`/`meta.description` + 导出的 `./icon`（或顶层 `icon`） | **新增要求**（缺失仅回退，不阻断） |
| 版本兼容门禁 | 主要看 bundle 的 DSH peer | `engines.dsh` 优先（命中则单独决定），否则检查全部 `@deepseek-ai/dsh*` peer；**安装与激活都检查** | **新增硬门禁** |
| 安装/管理 | `install_bundle` / `list_plugins` | 增加 `list_bundles` / `set_bundle` / `set_plugin` / `remove_bundle` / 版本豁免动作；`application` 增加 `restart-required` / `overridden` / `cancelled` | 兼容扩展 |
| 标准预设行 | 无 time-context / schedule / plugin-market | 增加这些行；`tool-subagent` 去掉 `backgroundMode`；codex/claude-code/ralph 行移除 | **预设需重基线** |
| 依赖坐标 | cordis 4.0.4 / cosmokit 1.8.5 / schemastery 3.18.4 / dsh 0.2.0-rc.2 | cordis **4.0.5** / cosmokit **1.8.6** / schemastery **3.18.5** / dsh **0.2.1-rc.2** | 范围可兼容 |

### 11.2 展示元数据与图标（Plugins 面板）

0.2.1 的 Plugin Manager / Settings 在**不激活插件**的前提下读取展示信息（`dsh-app-boot` 的
`readPluginMeta(specifier, parentURL)`）：

- **文本**：从 `<specifier>/locale/en.json` 起读取同目录全部 `<language>.json`；字段为
  `{ "meta": { "title": ..., "description": ... } }`。英语缺失时标题回退 `package.json` 的 `name`、
  描述回退 `description`；没有 locale 时标题最终回退完整模块名。
- **图标**：包根说明符可声明 `package.json` 顶层 `icon`（相对路径，优先级最高），或导出
  `<specifier>/icon`。SVG / PNG / JPEG / WebP，≤ 256 KiB，必须留在包目录内（绝对路径、URL、
  越界符号链接都被拒绝）。
- **必需导出**：`./locale/*.json`、`./icon`；并建议导出 `./package.json`——`readPluginMeta`
  只在**包根说明符**下读取它（用于 name/description 回退），子路径说明符永远不读。
- **文件清单**：patch、locale、icon 与全部运行时文件都要在 `files` 里；npm 打包后需核对实际
  tarball 文件列表（本地目录安装走链接，`files` 不生效）。
- **注意**：`file:///…` 形式的预设行（本仓库检出内的安装路径）不是包说明符，`barePackageName`
  直接返回 undefined ⇒ 该行没有包级展示元数据。要显示包标题/图标，行名应使用包名
  （如 `@nefevcore/abap-adt-dsh-plugin`），或接受行 id/默认图标回退。
- shipped **optional bundle** 的准入约定（`OPTIONAL_BUNDLES` 注释）：同时声明
  `dsh.bundle.patch`、`icon` 与 `./locale/*.json`。第三方 bundle 虽不必进入该名单，
  但同一套元数据是 Plugins 页可读展示的最低要求。

### 11.3 兼容性门禁（engines.dsh / DSH peer）

`dsh-app-boot` 的 `evaluatePluginCompatibility(manifest, exemptions, runtimeVersion)`：

1. 清单有 `engines.dsh` 时**只**看它，忽略 peerDependencies；无 `engines.dsh` 时检查
   `peerDependencies` 中所有 `@deepseek-ai/dsh` 或 `@deepseek-ai/dsh-*` 的 range。
2. 匹配使用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`：
   预发布版本参与匹配；空 range / 非法 range 视为不满足；peer 写法为
   `workspace:^|~|*` 时按“当前 runtime”放行（`engines.dsh` 不接受 workspace 写法）。
3. 代价：普通行不满足 → 预检直接 `disabled`（日志写明包名/版本/requirements）；bundle 不满足 →
   `install_bundle` 以 `incompatible-version` 拒绝；激活也被阻断。
4. 逃生门：`plugin_manager { action: "set_version_exemption", target: "<name>@<version>",
   runtimeVersion, enabled, acceptRisk: true }` —— 必须对**精确版本对**逐条授予，并且是显式的
   崩溃/数据丢失风险接受；`list_version_exemptions` 查看当前 runtime 与已授予项。
5. 实践：插件/bundle 声明 `"engines": { "dsh": "^0.2.1-rc.2" }`（`^0.x.y` 在 0.3 前封闭，
   预发布也能命中）；**不要**给插件声明一堆 `@deepseek-ai/dsh-*` peer 来“表达”兼容性，
   它们会和 runtime 的 lockstep 版本硬绑定。

### 11.4 插件管理器（0.2.1 动作面）

`plugin_manager` 工具与 Web Plugins 面板现在共用：

- 动作：`list_plugins`、`list_bundles`、`install_bundle`、`remove_bundle`、`set_plugin`、
  `set_bundle`、`list_version_exemptions`、`set_version_exemption`。分页参数 `offset` / `limit`
  （1–100）。
- `install_bundle`：target 支持 npm 包名/范围、git URL、tarball URL、**绝对本地目录**；返回
  `application` ∈ `applied | restart-required | overridden | failed | cancelled`，并可能附
  `restartReason`（`no-hmr` / `package-moved` / `host-module` / `unmanaged-plugin` /
  `module-comparison`）、`pendingBuilds`、`requirements`、`nextStep`。
- **权限**：该工具要求 danger-full-access（或逐次审批），审批不改变会话权限模式。
- **构建脚本**：非交互 pnpm 不执行未知构建脚本；返回 `pendingBuilds` 时，只有用户明确同意后
  才能传 `approvedBuilds`（名字必须仍然 pending，否则 `stale-approval`）。
- **重启边界**：安装**新** bundle 可经 HMR 生效；替换已安装包的 JS 代码（`package-moved` /
  `host-module` / 模块代际）需要重启进程。
- 对预设安装的意义：`already-installed` / `ambiguous-install` 不是失败（重复安装同一目录会被
  安全拒绝）；验证应查 `list_bundles` 的 `enabled` 与 `list_plugins` 行的 `fiberPhase: active`。

### 11.5 标准预设漂移（0.2.0 → 0.2.1）

自定义预设若以 shipped `standard` 为基线，需要同步以下差异（本仓库 0.13.0 已同步）：

| 变更 | 行 |
|---|---|
| 新增 | `time-context`（`@deepseek-ai/dsh-time-context`，当前时间上下文） |
| 新增 | `tool-schedule`（`@deepseek-ai/dsh-tool-schedule`，`schedule_*`） |
| 新增（默认 disabled） | `tool-plugin-market`（`@deepseek-ai/dsh-plugin-market/tools`） |
| 移除 | `tool-subagent-codex`、`tool-subagent-claude-code`、`tool-ralph` |
| 配置移除 | `tool-subagent` 的 `backgroundMode`（0.2.1 的 Config 已无此字段；schemastery 保留未知键但不生效） |
| 文本更新 | `plan-mode` 的 section：`until the user approves your plan through exit_plan_mode` |
| 文本移除 | `persona` 的 `suffix: Your working directory is {{cwd}}.`（标准预设已不再设置） |
| 变量注册面 | 仅 `{{provider}}` / `{{model}}`；`{{cwd}}` **不再注册**——自定义 persona 残留它会在首轮组装 `deployment:persona-prefix` 时抛 `unknown prompt variable` |

### 11.6 其他运行时观察

- **system-prompt**：`renderPrompt` 对 sections 做严格的 `{{variable}}` 插值，未注册变量直接抛错
  （`unknown prompt variable ...; registered variables: ...`）；0.2.1 composition 只注册
  `provider` / `model`。工作目录改由 `dsh-working-directory` / `time-context` 的运行时上下文提供，
  所以 persona 里不能再写 `{{cwd}}`。

- **Loader**：`cordis-plugin-loader` 1.0.6 为 HMR 新增 `entry.moduleNamespace`（原始 import
  结果），不影响 `apply` / 事件 / 配置语义。
- **agent-preset-registry**：内部改为 “retained revisions + composition inventory”，新增/调整
  `inspectCompositions`、`serviceForMount` 等；RPC 面出现 `agentPresets/list`、`agentPresets/read`、
  `agentPresets/select`。预设**声明格式**（`config.id/name/description/order/plugins`）未变。
- **dsh-tools**：`ToolPresentationMode` 去掉 `'both'`（只剩 `native | ptc`），PTC 相关签名有调整；
  `ToolDefinition` / `ToolRunContext` / `ToolResultView` 均未变，普通 native 工具（本仓库 32 个
  `adt_*`）零改动。
- **schemastery / cosmokit / cordis**：0.2.1 线分别为 3.18.5 / 1.8.6 / 4.0.5；`.volatile()`、
  `Volatile<T>`、`isVolatile` 的 API 与 0.2.0 线逐字相同（tarball 对比无差异）。

### 11.7 迁移检查清单（0.2.0 → 0.2.1）

1. [ ] 依赖坐标对齐：cordis `^4.0.5`、cosmokit `^1.8.6`、schemastery `^3.18.5`、dsh-tools `^0.2.1-rc.2`
2. [ ] bundle / 插件包补 `engines.dsh`（建议 `^0.2.1-rc.2`）；不要靠 DSH peer 表达兼容性
3. [ ] 包补 `locale/en.json` + `locale/zh.json`（`meta.title`/`meta.description`）与 `icon.svg`；
      `exports` 加 `./package.json`、`./locale/*.json`、`./icon`；`files` 覆盖它们
4. [ ] 以 shipped `standard` 为基线的预设重新对齐行（见 11.5）；核对每行包名仍存在
5. [ ] 自检 persona / plan-mode 模板变量：只允许 `{{provider}}` / `{{model}}`；`{{cwd}}` 及自定义
      变量在 0.2.1 会在首轮组装时报错（本仓库用 `preset.test.ts` 锁定白名单）
6. [ ] 安装/升级脚本改用 `list_bundles` + `list_plugins`（或 `cordis_inspect_query`）验证；
      区分 `applied` / `restart-required` / `incompatible-version`；不要擅自授版本豁免
7. [ ] 全量测试 + 在真实 0.2.1 profile 安装验证（含实际渲染一次 system prompt）

### 11.8 证据索引（0.2.1）

| 结论 | 核验方式 |
|---|---|
| 运行时契约未变（普通 native 工具） | dsh-tools 0.2.0-rc.2 vs 0.2.1-rc.2 tarball 的 `lib/types` 逐文件 diff：`ToolDefinition` / `ToolRunContext` / `ToolResultView` 无变化，差异集中在 PTC（`ToolPresentationMode` 去掉 `both`、`createRunCodeTool` 签名、dispatch `meta`） |
| `readPluginMeta` 的 locale/icon 规则 | `dsh-app-boot` 0.2.1 `lib/index.js` 的 `readPluginMeta` / `dictionariesOf` / `barePackageName` |
| `engines.dsh` 优先与预发布匹配 | 同上 `evaluatePluginCompatibility` / `unmetRequirements` / `satisfies` |
| `plugin_manager` 动作、`application` 状态、`pendingBuilds` | `dsh-plugin-manager` 0.2.1 `lib/types/tools.js` + `lib/index.js` |
| optional bundle 的 icon/locale 约定 | `dsh-app-boot` `OPTIONAL_BUNDLES` 注释 |
| 标准预设漂移 | `dsh-web-app` 0.2.0-rc.2 vs 0.2.1-rc.2 `presets/standard.patch.yml` diff |
| `backgroundMode` 已移除 | `dsh-tool-subagent` 0.2.1 `Config` schema 与 README 配置表 |
| `{{cwd}}` 不再注册 / 未知变量抛错 | `dsh-system-prompt` 0.2.1 `interpolate` + 真实 0.2.1 进程内 `assemble({scope, agent})` → `renderPrompt` 实测（variables 仅 `provider`/`model`） |
| Loader `moduleNamespace` | `cordis-plugin-loader` 1.0.6 tarball diff |
| schemastery/cosmokit/cordis 无 API 差异 | 对应版本 tarball 逐文件 diff |
| 桌面版运行时坐标 | 安装内 `app.asar`：`dsh/package.json` 与 `dsh/node_modules/@deepseek-ai/*/package.json`（0.2.1-rc.2 / cordis 4.0.5 / cosmokit 1.8.6 / schemastery 3.18.5） |

---

## 12. 0.2.2 增补（0.2.1-rc.2 → 0.2.2-rc.1）

> **证据来源**：桌面版 0.2.2-rc.1 安装内 `app.asar`——`dsh/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml`、
> `dsh-tool-subagent` / `dsh-tool-subagent-control` 的 `lib/index.js` 与 `package.json` 的 `exports`；以及本仓库预设改造后的行级 diff 实测。
> **日期**：2026-11-05。

0.2.2 **没有**改动 0.2.1 的运行时插件契约：`apply` / `inject` / `Config`、volatile 配置与
`loader/volatile-update`、`ctx.tools.register`、声明式预设格式（`config.id/name/description/order/plugins`）均不变。
变化集中在 shipped `standard` 的组成与两个工具的配置键：

### 12.1 标准预设漂移（0.2.1 → 0.2.2）

| 变更 | 行 |
|---|---|
| 配置新增 | `tool-fs` 的 `config.applyPatch: false`（`apply_patch` 工具默认关闭，编辑走 `edit`） |
| 行移除 | `delegation` 组的 `tool-subagent-list-agents`（`@deepseek-ai/dsh-tool-subagent-control/list-agents`）——0.2.2 把 `list_agents` 注册进 `tool-subagent-control` 主入口；该子路径已不在 `exports`，**保留该行会让预设激活失败** |
| 配置改名 | `tool-subagent`：`modelSelectionSettings: true` → `modelSelection: true` + `modelDiscovery: true`（后者注册 `list_subagent_models` 工具） |
| 禁用表达式 | `tool-plugin-manager`：`disabled: true` → `disabled: !!js "!ctx.get('profileContext')"`（只在有 profile 上下文的宿主挂载） |
| 文本更新 | `plan-mode` section：`the plan itself belongs in exit_plan_mode`（0.2.1 为 `belongs to`） |

### 12.2 迁移检查清单（0.2.1 → 0.2.2）

1. [ ] 删除预设里 `@deepseek-ai/dsh-tool-subagent-control/list-agents` 行（`list_agents` 由 `tool-subagent-control` 自带）
2. [ ] `tool-subagent` 的 `modelSelectionSettings` 换成 `modelSelection` / `modelDiscovery`
3. [ ] `tool-fs` 行与 `tool-plugin-manager` 的 `disabled` 与 shipped 模板逐字对齐
4. [ ] `engines.dsh` 升到 `^0.2.2-rc.1`（bundle 与插件包保持一致）
5. [ ] 预设测试的基线断言同步（本仓库 `preset.test.ts` 已更新）

### 12.3 证据索引（0.2.2）

| 结论 | 核验方式 |
|---|---|
| 标准预设漂移 | 安装内 `app.asar` 的 `dsh/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml` 与本仓库 `presets/abap-dev/cordis.patch.yml` 的 YAML 行级 diff（仅剩 persona、`skill-filesystem` 剔除与 `abap-adt` 行三处刻意差异） |
| `list-agents` 子路径已移除 | `dsh-tool-subagent-control` 0.2.2 `package.json` 的 `exports`（仅 `.` / `./src/*` / `./package.json` / `./locale/*.json`）与 `lib/index.js` 的 `registerListAgents` |
| `modelSelection` / `modelDiscovery` | `dsh-tool-subagent` 0.2.2 `lib/index.js` 的 Config schema（`z.boolean().default(false)`） |
| 运行时版本坐标 | 安装内 `dsh/package.json`（`@deepseek-ai/dsh-desktop-runtime` 0.2.2-rc.1）与 `node_modules/@deepseek-ai/dsh-web-app/package.json` |