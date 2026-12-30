# RFC Bridge 目的地（SAProuter / NI-only 接入）设计与实施计划

> **状态**：🚧 M1–M3 已实施（2026-10-29，实现记录见各节 ✅）；M4（PROG 直写）待做
> **问题**：目标系统只能经 SAProuter 的 NI 路由（DIAG / RFC）到达，SAProuter 不放行到 ICM 的 HTTP 路由时，ADT REST 直连不可达；Eclipse ADT 能连是因为它走 RFC。
> **方案**：给目的地增加**一条连接解析分支**——配置里出现 `bridge` 块时，插件在自身进程内启动 ADT-over-RFC bridge（Node 原生实现，基于 [open-rfc](https://github.com/marianfoo/open-rfc)），把 `SADT_REST_RFC_ENDPOINT` 当作传输层；其余目的地继续直连 ADT HTTP。
> **协议参考**：[`adt-rfc-bridge`](../../abap/connect/SideProject-10-BBA/adt-rfc-bridge/README.md)（Python + PyRFC + `SADT_REST_RFC_ENDPOINT`，MIT）——请求映射与已知限制以其为参照，**实现不复用 Python**（选型分析见第 9 节）。
> **现状**：BBA 两个系统的 `destinations.yaml` 已经把 `http://127.0.0.1:8410/8411` 当普通 HTTP 目的地用，bridge 由 `start-bridges.ps1` 手工拉起。本计划把这段"手工运维"收进核心。

---

## 1. 目标与非目标

### 目标

1. **多一条数据路径**：`bridge` 目的地由插件进程内托管 bridge，工具层无感知（拿到的仍是一个 `http://127.0.0.1:<port>` 基址）。
2. **SAProuter 场景零手工**：配好 `bridge.ashost / sysnr / saprouter` 即可用，不需要另开终端跑脚本、不需要固定端口。
3. **显式优先于探测**：用户主动写 `bridge` 块（哪怕网络直连 RFC 可达）就走桥；不写就走 ADT HTTP。不做"探测到 saprouter 就偷偷换路径"。
4. **失败要响**：依赖缺失 / saprouter 能力缺失 / 端口 / 登录失败都有可操作报错；激活这类 RFC 通道做不到的动作**不得报成功**。

### 非目标

- 不自研 RFC/NI 协议实现——协议层交给 [`open-rfc`](https://github.com/marianfoo/open-rfc)（纯 JS、零原生依赖、无 NW RFC SDK），插件只做 HTTP↔RFC 映射。
- 不引入第二套运行时（Python）与原生依赖（node-rfc / NW RFC SDK）。宿主即 Node，bridge 与插件同进程。
- 不改工具语义（参数、策略、OCC 链不变），只增加传输解析与激活校验。
- 不做 SAProuter 自动发现或路由串解析。

---

## 2. 事实基线

| 事实 | 依据 |
|---|---|
| SAProuter 只承载 NI（DIAG / RFC）；ADT REST 是 HTTP，两者不是同一种路由 | 目标环境的 `saprouttab` 只放行 NI |
| Eclipse ADT 在 RFC-only 环境可用，是因为它把 ADT 请求打包走 `SADT_REST_RFC_ENDPOINT` | bridge README |
| bridge 把每个 HTTP 请求映射为一次 RFC 调用；请求行/头/体进 `SADT_REST_REQUEST`，响应反向还原 | `adt_rfc_bridge.py` |
| 该 FM **每次调用是独立 ADT 会话**（没有 HTTP 会话），所以 CSRF 由 bridge 伪造、HEAD 被改写为 GET | bridge README |
| 因此 **activation 可能返回 200 但实际 no-op**（先 UNLOCK 后激活，inactive worklist 已空） | bridge README「Activation does NOT work」 |
| 日志中 LOCK→PUT→UNLOCK→ACTIVATE(200)→读 `?version=active` 的序列**不能反证激活生效**，与 no-op 相容 | `adt_bridge.log` 09:10 / 10:27 |
| 读、搜索、LOCK/PUT/UNLOCK、check、只读 `$batch` 在该通道上可用 | 日志与 README |
| ABAP Unit 的异步 run 可能不可用，客户端会回退同步 `/abapunit/testruns` | 日志中的 runs→testruns 序列 |
| 调试器依赖会话（断点/长轮询），预计不可用 | 会话模型推断，待实测 |

> **结论**：bridge 路径定位为「读 + 存草稿 + 检查」；激活/调试器需要单独的准入控制。这条边界必须写进工具行为，而不是留给 agent 猜。

---

## 3. 配置

### 3.1 形态

目的地新增可选 `bridge` 块；`url` 变为条件必填（有 `bridge` 时可省略）。

```yaml
- name: bba-d01
  description: 开发环境（SAProuter 只放行 NI，走本地 RFC bridge）
  client: "101"
  username: <user>
  passwordEnv: ADT_BBA_D01_PASSWORD   # 沿用现有凭证链
  bridge:
    ashost: 192.168.2.25              # SAP 侧看到的应用服务器地址
    sysnr: "00"
    saprouter: /H/<router>/S/3299     # 只放行 NI 时必填；直连 RFC 可省略
    # saprouterPasswordEnv: ADT_BBA_SAPROUTER_PASSWORD
    # mode: managed                   # 默认 managed；给 url 则 external
    # idleTimeoutMinutes: 10          # 无活动则断 RFC 连接（0 = 不断开）
```

### 3.2 判定矩阵

| `url` | `bridge` | 结果 |
|---|---|---|
| 有 | 无 | 直连 ADT HTTP（现状，完全不变） |
| 无 | 有，无 `bridge.url` | 托管 bridge：插件进程内启动 listener，使用其随机端口 |
| 有/无 | 有 `bridge.url` | 外部 bridge：不启动，直接用该 URL |
| 无 | 无 | 配置错误（`url` required） |

`bridge.url` 与顶层 `url` 同时存在时，`bridge.url` 优先（顶层 `url` 只服务直连路径）。`mode` 与 `url` 二选一，显式 `mode: external` 但缺 `url` 视为配置错误。

### 3.3 字段语义

| 字段 | 必填 | 说明 |
|---|---|---|
| `ashost` | managed 必填 | 应用服务器主机（SAP 视角，可经 VPN） |
| `sysnr` | 否 | 实例号，默认 `00` |
| `saprouter` | 否 | `/H/.../S/3299`；存在即表示 HTTP 进不去 |
| `saprouterPasswordEnv` | 否 | SAProuter `/W/<口令>` 的口令引用；**禁止**把口令写进 YAML |
| `mode` | 否 | `managed`（默认，插件进程内启动）/ `external` |
| `url` | external 必填 | 已运行的 bridge 地址 |
| `idleTimeoutMinutes` | 否 | 默认 10；`0` = 不断开（复用 open-rfc 连接池的空闲回收） |
| `port` | 否 | 仅调试用；默认 0（随机端口） |

---

## 4. 设计

### 4.1 解析路径（唯一改动点）

`AdtRegistry.buildEntry()` 已经是 async 的（[registry.ts](../packages/adt-core/src/registry.ts)，`private async buildEntry`），在构造 `AdtClient` 前插入 URL 解析：

```ts
const url = dest.bridge
  ? dest.bridge.url ?? await this.bridges.ensure(dest)   // managed 返回 127.0.0.1:<port>
  : dest.url!;
const adtDest: AdtDestination = { name, url, client, language, auth, ... };
```

- `adt-protocol` **零改动**：`AdtClient` 仍只认 http(s) URL（[client.ts](../packages/adt-protocol/src/client.ts) 构造器），bridge 对它是透明的。
- 工具层零改动：所有 `adt_*` 拿到的是同一个 `RegistryDestination`。
- 单测/回归不需要 SAP：`ensure()` 可注入 stub。

### 4.2 BridgeManager（新增 `packages/adt-core/src/bridge.ts`，open-rfc in-process）

```ts
interface BridgeHandle { url: string; port: number }

class BridgeManager {
  ensure(dest: DestinationConfig): Promise<BridgeHandle>;
  status(name: string): BridgeHandle | undefined;
  stop(name: string): Promise<void>;
  dispose(): Promise<void>;
}
```

职责（相比子进程方案大幅缩减——无 spawn、无 ready 握手、无孤儿进程、无 taskkill；bridge 与插件同进程）：

1. **HTTP listener**：每目的地一个 `http.createServer` 绑 `127.0.0.1:0`（随机端口，仅回环）；请求处理即 HTTP→`SADT_REST_RFC_ENDPOINT` 映射（4.3）。
2. **RFC 连接**：`open-rfc` Client 按目的地持有，lazy connect（首次请求才登录 SAP）；参数 `ashost/sysnr/client/user/passwd/saprouter`。
3. **健康**：端口即 listener 存活；RFC 层错误原样上抛，无子进程崩溃状态机。
4. **重试语义**：open-rfc 的超时/取消/不确定发送会退役物理连接但**绝不自动重放**——与"认证失败不重试（防锁用户）"天然一致；Manager 只在新请求上重建连接。
5. **空闲**：`idleTimeoutMinutes` 到期关闭 RFC 连接（移植原 `bridge_idle.py` 逻辑；`0` = 关闭该行为）。
6. **退出**：registry `dispose()` → `stop()` 全部；纯进程内清理，无残留进程问题。
7. **日志**：前缀 `abap-adt bridge[<dest>]` 接入插件 logger。

### 4.3 HTTP↔RFC 映射（从 `adt_rfc_bridge.py` 移植，约 200 行 TS）

上游 MIT 实现的映射逻辑逐条移植并保持行为一致：

- 请求行/头/体打包进 `SADT_REST_REQUEST` 结构，调 `SADT_REST_RFC_ENDPOINT`，响应（status/header/body）反向还原；
- CSRF token 由 bridge 伪造（每次调用独立会话，无 HTTP 会话）；HEAD 改写为 GET；
- 纯 TS；open-rfc 本身零依赖，映射层可直接单测。

### 4.4 依赖与前置检查

`open-rfc` 作为插件 npm 依赖直接引入（纯 JS 包，`npm i` 即完成，无解释器发现流程、无原生构建、无 SDK 安装）。前置检查仅剩两项：

| 检查 | 时机 | 失败报错（示意） |
|---|---|---|
| `saprouter` 存在但所装 open-rfc 版本不支持 SAProuter | `ensure()` 时 | `[BRIDGE] saprouter 路由需要 open-rfc ≥ <版本>（当前 <版本>）；升级插件，或该目的地改用直连 RFC` |
| SAP 登录失败 | 首次 RFC 调用 | 原样透传 FM 错误；不重试，提示检查 RFC 用户/口令/权限 |

### 4.5 生命周期与缓存

- bridge listener 按**目的地名**复用；`reload()` 时比较 `name + bridge 配置 + 凭证引用的哈希`，变化则 stop 旧的重新 `ensure()`；删除目的地则 stop。
- `clientCache` 的 key 加入实际端口；bridge 重建后端口变化不会命中旧 client。
- managed bridge 在 registry 创建（插件加载）时只创建 listener（绑端口、不登录 SAP，成本为零），RFC 连接保持 lazy。

### 4.6 能力标注与激活校验

`RegistryDestination` 增加：

```ts
transport: 'http' | 'bridge';
capabilities: {
  activate: boolean;
  debugger: boolean;
  asyncRuns: boolean | 'unknown';
};
```

- `http` → 全部 `true`（保持现状）。
- `bridge` → `activate: false`、`debugger: false`（暂定；实测可用再按目的地放开）、`asyncRuns: 'unknown'`。

**激活入口统一走一个断言**（`lifecycle.ts`、写 TABL 的隐式激活、`adt_release_gate` 都收口到同一 helper）：

1. 读 `?version=active` 的源（对象不存在则为空）；
2. 调 `client.activate(...)`；
3. 再读 active 源，与写入源做归一化比对：
   - 变了 → 成功；
   - 没变 → 抛 `AdtError("[TRANSPORT] RFC 通道保存成功但未激活（SADT_REST_RFC_ENDPOINT 无会话）；改用 ICM HTTP 目的地，或对 PROG 使用直写路径")`，同时附 note：对象已保存为 inactive。
4. 首次成功后可缓存该目的地 `activate: true`（避免每次多两次读）。

> 这一步是本计划的**正确性底线**：宁可报"存了没激活"，也不能让 agent 把未激活的代码当成已发布。

### 4.7 工具面影响

| 工具 | 变化 |
|---|---|
| `adt_list_destinations` | 显示 `transport: bridge` + 端口/pid/状态（不显示口令） |
| `adt_selfcheck` | 报告 transport、`activate` 能力、激活校验结果；不新增写探测 |
| `adt_activate` / 释放门禁 | 走 4.6 的校验，bridge 上失败即报 `[TRANSPORT]` |
| 其余工具 | 无改动 |

权限策略、OCC、锁账本、目的地 profile 全部沿用，不因 transport 改变。

---

## 5. 错误处理

| 场景 | 行为 |
|---|---|
| open-rfc 缺失/不可用 | 属安装问题，`npm i` 即修复；报可操作错误，其余目的地不受影响 |
| `saprouter` 配置但 open-rfc 不支持 | `ensure()` 时报 `[BRIDGE]`，目的地不可用 |
| 端口占用 | listener 绑 `:0` 随机端口，天然规避 |
| SAP 登录失败 | 原样透传 FM 错误；**不重试**，提示检查 RFC 用户/口令/权限 |
| RFC 连接异常/超时 | open-rfc 退役该连接；下一请求重建；**绝不自动重放写操作** |
| 激活 no-op | `[TRANSPORT]` + "已保存 inactive" + 两条补救路径 |
| 调试器 | 直接拒绝（`[TRANSPORT]`），避免长轮询挂死 |

---

## 6. 测试

| 类型 | 内容 |
|---|---|
| 单元 | `resolveTransport()` 判定矩阵（url/bridge/mode 组合）；schema 校验（缺 ashost/url） |
| 单元 | `BridgeManager`：mock open-rfc Client → listener 绑定/lazy connect/idle 回收/stop/dispose；HTTP↔RFC 映射（含 HEAD→GET、CSRF 伪造） |
| 单元 | 缓存键：bridge 端口变化 → 不命中旧 client |
| 单元 | 激活校验：mock 客户端 active 前后不变 → 工具抛 `[TRANSPORT]`；变化 → 成功 |
| 集成 | `registry` 用 stub manager，断言 `buildEntry` 选用 bridge URL 且 `transport` 标注正确 |
| 手工验收 | BBA d01/q01：零手工启动，搜索/读/写/check/激活失败提示全通；插件卸载后无残留 listener |

CI 不触达 SAP；真实链路验收用错误凭据/不可达地址验证失败路径。

---

## 7. 分阶段

### M0 · open-rfc spike（约 0.5 天，前置闸门）——✅ 已完成（2026-10-29）

- [x] Windows + DSH Node 运行时下引入 `open-rfc`（0.2.5，`pnpm i` 7s，纯 JS 无原生构建），直连 **bba-d01**（192.168.2.25 / sysnr 00 / client 101）：RFC 登录、`RFC_PING`、`SADT_REST_RFC_ENDPOINT` GET `/sap/bc/adt/discovery`（HTTP 200，54KB XML）全通。spike 代码：[`spike-open-rfc/spike.mjs`](../spike-open-rfc/spike.mjs)。
- [x] **实测发现（实现要点）**：deep 结构 FM（`SADT_REST_REQUEST`）必须显式提供 live serializer policy：`new Client(params, { recursiveSerializerPolicy: { profile: 'abap-7.50', observation: { defaultSerializer: 'classic-xrfc', basxmlDisabledSerializer: 'classic-xrfc' } } })`，否则报 `live-decision-required`。NW 7.5x + pyrfc 先例证明 classic-xRFC 观测值成立；BridgeManager 需内置此 policy。
- [x] **SAProuter**：open-rfc 0.2.5 将 `saprouter` 连接参数列为 unsupported（compat/connection-parameters.js），确认走第 8 节待确认 4 的 external 过渡方案。
- [x] **deloitte-kic 不适用于 bridge 测试**：该系统只开放 ICM HTTPS（44304），NI 端口（3200/3300/3299/3304…）全部关闭——它属于"直连 ADT HTTP"型目的地，RFC 通道网络层即不可达；bridge 实测环境应为 BBA d01/q01。
- 产出：可行性结论 **通过**；锁定 open-rfc 0.2.5。

### M1 · 配置 + manager + 解析分支（约 3 天）——✅ 已实施（2026-10-29）

- [x] `config.ts`：`bridge` schema（`ashost/sysnr/saprouter/mode/url/idleTimeoutMinutes/port`）、`url` 条件必填、判定矩阵 `resolveTransport` + `validateDestinationTransport`、未知键校验（注意：schemastery 会为嵌套 object 铸造空 `{}` 默认——`bridgeOf()` 将空块视同无 bridge）。
- [x] `bridge.ts`：BridgeManager（in-process listener + open-rfc lazy connect + idle 回收）+ HTTP↔RFC 映射移植 + `recursiveSerializerPolicy` 内置；`open-rfc@0.2.5` 进入 adt-core 依赖。
- [x] `registry.ts`：`buildEntry` 解析分支、reload 剪枝（`prune`）、dispose、缓存键含 bridge 块与解析后 URL；插件接线 `bridgeLogger`。
- [x] 测试：`test/bridge.test.ts` + `test/registry_bridge.test.ts` 23 项（判定矩阵/映射/HEAD→GET/CSRF/复用/剪枝/502/[TRANSPORT] 门禁）。

### M2 · 能力标注 + 激活校验（约 1 天）——✅ 已实施（2026-10-29）

- [x] `transport`/`capabilities` 字段进 `RegistryDestination`；`adt_list_destinations`（transport/activate 列 + 渲染标注）与 `adt_selfcheck`（transport/transportNote）展示。
- [x] 激活收口：`assertTransportCanActivate`（adt_activate 硬失败 `[TRANSPORT]`）+ write.ts 隐式激活在 bridge 上如实报"已保存 inactive"；调试器 `assertTransportDebugger` 拒绝。
- [x] 验收：HTTP 目的地行为不变（393 项全量测试绿）。

### M3 · 创建与文档（约 1 天）——✅ 已实施（2026-10-29）

- [x] `adt_create_destination` 支持 `bridgeAshost/bridgeSysnr/bridgeSaprouter/bridgeUrl` 参数（managed/external 两形态；saprouter 提示 external 过渡）。
- [x] workspace 自文档模板：`bridge:` 注释模板 + bridge 目的地渲染（url 可省）。
- [x] `docs/architecture.md` 增加"第二条接入路径"决策（第 2 条，注明第 1 条决策仍成立——桥接的是 RFC 传输，不是 IDE）。

### M4 ·（可选）PROG 直写（约 2 天）

- [ ] `RPY_PROGRAM_INSERT`（`SAVE_INACTIVE=' '`）+ textelements `PUT`（active 直写）。
- [ ] 仅对 `PROG` 生效；bridge 侧增加受控的 FM 端点或独立 one-shot 脚本。
- [ ] 验收：RFC-only 系统上新建/覆盖报表后 active 版本立即生效，无需 ICM。

---

## 8. 风险与未决

| 风险 | 说明 | 缓解 |
|---|---|---|
| 激活 no-op 判定 | active hash 比对受格式化/空行影响；create 场景无"前值" | 归一化（去尾空白/BOM）；create 以"激活后源非空且等于写入源"判定 |
| open-rfc 成熟度 | beta（0.x，无生产 SLA）；**SAProuter 尚未支持**（1.0 条件候选）；Windows 未官方验证 | M0 前置 spike（见第 7 节）：Windows + BBA 直连 RFC 调 `SADT_REST_RFC_ENDPOINT`；saprouter 场景在 spike 中实测，不行则跟踪 [release status](https://marianfoo.github.io/open-rfc/status/) 并锁定版本升级 |
| open-rfc 协议兼容 | 协议为逆向实现，个别系统/参数组合可能有差异 | 固定插件内版本；映射层保留协议细节日志开关，便于上报 |
| 安全 | 随机端口 + 无鉴权 = 本机进程可用 SAP 身份；`start-bridges.ps1` 明文口令 | 仅 127.0.0.1 + 随机端口；后续加 `X-Bridge-Token`（需要 destination 级 headers）；迁移到 `passwordEnv`/凭证库 |
| saprouter `/W/` 口令 | 路由串里带口令，易泄进日志/YAML | 独立 `saprouterPasswordEnv`，日志脱敏 `/W/****` |
| 打包 | open-rfc 为普通 npm 依赖，无资产打包问题 | 锁定版本；映射层代码头保留上游 MIT 出处（移植自 `adt_rfc_bridge.py`） |
| 能力误判 | 某些后端 async run 可能可用 | 首次实测后按目的地缓存能力，不写死全局 |

### 待确认

1. **托管为默认、给 `bridge.url` 即 external** —— 是否符合预期？
2. **激活策略**：硬失败（推荐）还是"警告 + 标记未激活"？
3. `bridge` 块存在但 `saprouter` 为空时，是否允许（直连 RFC 场景）？本计划：允许。
4. open-rfc SAProuter 支持落地前，`saprouter` 目的地的过渡策略：等 open-rfc，还是临时用 `bridge.url` 指向现有 Python bridge（external 模式本来就不关心后端）？

---

## 9. 备选分析：用 Node.js 原生实现 bridge（替代 Python）

> 问题：能否去掉 Python + pyrfc 依赖，直接在插件进程（Node/Electron）里实现 bridge？
>
> **2026-10 事实更新**（来源：[open-rfc 发布文](https://blog.zeis.de/posts/2026-08-10-open-rfc/)、[node-rfc 维护终止公告](https://github.com/SAP-archive/node-rfc/issues/329)、[PyRFC 维护终止公告](https://github.com/SAP-archive/PyRFC/issues/372)）：
> - **node-rfc 与 PyRFC 仓库均已归档**（2026-05）。注：这是 SAP 重心转向 ADT 后停止维护连接器所致，协议本身仍是 ABAP 基础设施；已装 pyrfc 环境继续可用，不视为本计划的风险项。
> - **`open-rfc`**（[repo](https://github.com/marianfoo/open-rfc) / [docs](https://marianfoo.github.io/open-rfc/)）出现：纯 JS/TS、零运行时依赖、无原生插件、无 NW RFC SDK 的 RFC 客户端（beta 0.2.3，Apache 2.0），直接实现 NI/RFC 协议，提供 `node-rfc` 兼容 facade。

### 9.1 可选路线

| 路线 | 说明 | 可行性 |
|---|---|---|
| A. `node-rfc` 绑定 | SAP 官方 Node 绑定（npm 已 deprecated，仓库已归档） | **不建议**：无维护 + 本机安装链实测失败 + 仍是 SDK 绑定 |
| B. `open-rfc`（纯 JS 协议实现） | 零依赖 npm 包，无需 Python、无需 NW RFC SDK、无原生编译 | **结构性最优，但当前 beta 未覆盖 SAProuter**（SAProuter 是其 1.0 的"条件候选"），且 Windows 不在官方验证矩阵（包是纯 JS，预期可跑，需实测） |
| C. Node 子进程 + A/B | 与本计划同构，把 `python adt_rfc_bridge.py` 换成 `node bridge.mjs` | 若走 open-rfc，可直接 in-process（见 D）；单独做子进程意义不大 |
| D. open-rfc in-process | 插件进程内 `import` open-rfc，直接把 `SADT_REST_RFC_ENDPOINT` 映射到本地 HTTP | 无 ready 握手、无子进程、无孤儿进程、无 SDK 安装；崩溃为 JS 异常不段错误。是**终态目标** |
| ~~纯 JS 手写协议~~ | 自行实现 NI/RFC | 已被 open-rfc 取代，无需自研 |

### 9.2 依赖对比

| | Python + pyrfc | node-rfc | open-rfc |
|---|---|---|---|
| NW RFC SDK | 需要（`sdkLibPath`） | 需要 | **不需要** |
| 额外运行时 | Python x64 | 无 | 无（纯 JS） |
| 原生编译/二进制下载 | 无（pip wheel） | 需要（失败高发） | 无 |
| 维护状态 | **已归档**（2026-05） | **已归档 + deprecated** | 活跃开发，beta |
| SAProuter | 支持（SDK 内建） | 支持（SDK 内建） | **beta 未含**，1.0 条件候选 |
| Windows x64 | 实测可用 | 安装失败 | 未官方验证，预期可跑 |
| 崩溃半径 | 子进程（隔离好） | 进程内为段错误 | JS 异常 |

### 9.3 关键阻塞：SAProuter

本计划的核心场景是 "SAProuter 只放行 NI"。open-rfc 当前 beta 明确不含 SAProuter 支持，因此**现在还不能整体替换**；但 `ashost` 直连 RFC 场景（无 `saprouter` 字段，第 8 节待确认第 4 条允许的情形）已可先行试点。SAProuter 是其 1.0 路线图的条件项，需跟踪 [release status](https://marianfoo.github.io/open-rfc/status/)。

### 9.4 结论（已决策）

**采用路线 D：open-rfc in-process，Node 原生实现，不引入 Python。** 理由：宿主即 Node，无需第二套运行时；无原生编译、无 SDK 安装、无子进程管理；崩溃为 JS 异常；安装即 `npm i`。

配套决策：

1. **唯一待验证项是 SAProuter**：open-rfc beta 未含。以 M0 spike 实测（含 saprouter 路由串），可行则全线 Node；暂不可行则带 saprouter 的目的地过渡走 `external` 模式（`bridge.url` 指向任意已有 bridge，含现有 Python bridge——external 模式本就不关心后端），其余目的地走 Node managed。
2. **不做 `bridge.backend` 多后端**：单一后端，避免长期背 Python 兼容面。现有 `start-bridges.ps1` + Python bridge 仅作为 external 模式的过渡逃生口保留，不进核心。
3. **能力标注（4.6）与激活校验与传输实现无关**：`SADT_REST_RFC_ENDPOINT` 的无会话限制是 FM 层语义，换实现不改变。
4. open-rfc 锁定插件内版本，升级视为受控变更（含协议回归）。

---

## 10. 参考

- bridge 实现与限制：[`adt-rfc-bridge/README.md`](../../abap/connect/SideProject-10-BBA/adt-rfc-bridge/README.md)、`adt_rfc_bridge.py`。
- 本地 idle 包装：`SideProject-10-BBA/tools/bridge_idle.py`。
- 现有接入点：[`config.ts`](../packages/adt-core/src/config.ts)（destinationSchema）、[`registry.ts`](../packages/adt-core/src/registry.ts)（buildEntry / reload / dispose）、[`client.ts`](../packages/adt-protocol/src/client.ts)（构造器要求 http(s) URL）。
- 相关既有决策：[`architecture.md`](architecture.md) 第 57 行「直接实现协议，而非桥接任何 IDE」。
