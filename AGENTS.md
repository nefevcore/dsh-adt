# AGENTS.md

本仓库 `dsh-abap-adt` 直接实现 SAP ADT REST 协议（`/sap/bc/adt`）：一个协议客户端、一个进程内 mock 服务器、一个宿主无关的工具内核（40 个 `adt_*` 工具）和宿主适配（DSH 插件、可选的 Web 工作台）。不依赖 SAP 闭源库，不依赖 IDE，MIT。

本文件是仓库规则的单一真相。其他智能体指令文件（`CLAUDE.md` 等）只指向这里，不重复规则。

## 你要做什么

- **用 `adt_*` 工具做 ABAP 开发**（插件的使用方）：先读 [`docs/agent-guide.md`](docs/agent-guide.md)，"Critical limitations" 在最前；逐工具的入参/返回查 [`docs/tool-reference.md`](docs/tool-reference.md)；按开发阶段找工具看 [`docs/dev-workflow.md`](docs/dev-workflow.md)。
- **改本仓库的代码或文档**：读下文。

## 布局

| 路径 | 内容 |
|---|---|
| `packages/adt-protocol` | 协议客户端 `AdtClient`：认证、CSRF、会话 cookie、瞬时失败重试、被拒登录熔断、XML 解析 |
| `packages/adt-mock` | 进程内 mock ADT 服务器：`demo` 目的地与全部测试的后端 |
| `packages/adt-core` | 宿主无关的内核：工具目录（`assembleAdtTools`）、目的地注册表、权限策略、OCC 快照、锁账本、调试器会话 |
| `packages/dsh-plugin-abap-adt` | DSH（Cordis）宿主适配；`src/index.ts` 注册全部工具 |
| `packages/dsh-abap-workbench` | 可选的 Web 工作台（只读 UI，不含协议代码） |
| `packages/*/lib` | 编译产物，入库；测试 import 的是 `lib/`，改了 `src/` 要先 `pnpm build` |
| `presets/abap-dev` | 智能体预设 bundle：ABAP 人设与传输请求纪律 |
| `docs/` | 在用文档见下；其余是历次计划、评审与交接记录 |

在用文档：`docs/agent-guide.md`（给使用工具的智能体）、`docs/tool-reference.md`（逐工具参考）、`docs/architecture.md`（分层与设计决策）、`docs/dev-workflow.md`（工具 → 开发阶段映射）、`docs/adt-protocol-notes.md`（协议事实，标注在哪个后端量的）。

## 命令

```bash
pnpm install
pnpm build                    # 编译 packages/*/lib
pnpm typecheck
pnpm test                     # build + 全部测试（离线，内置 mock，不需要 SAP 系统）
node scripts/count-tools.mjs  # 打印实际注册的工具数与名单
```

测试直接执行 `.ts` 文件（Node 的类型剥离），用 Node 24——`.github/workflows/ci.yml` 与 `publish.yml` 用的也是它。CI 在 push 到 `main` 和 pull request 时跑 `pnpm test`（ubuntu 与 windows）；`publish.yml` 只在 `v*` 标签上发布。

## 改动规则

1. **工具目录与文档在同一次改动内同步。** 新增、改名或删除一个工具，要一起动：`packages/adt-core/test/agent_extras.test.ts` 的计数 pin；`docs/tool-reference.md`（每个工具一个 `### adt_*` 条目）；`docs/dev-workflow.md`（阶段映射表）；`packages/dsh-plugin-abap-adt/README.md` 与根 `README.md` 里的工具数。`packages/adt-core/test/docs_catalog.test.ts` 在任何一处不一致时失败，报错里写明缺哪个工具。
2. **README 的 `tests-N` 徽章手工维护**：跑 `pnpm test`，把汇总行 `tests` 的数字抄过去。测试数不了自己所在的套件，所以这一项没有闸门。
3. **合并工具沿用既定原则**（`docs/tool-consolidation-plan.md` §0）：只动门面不动引擎，被并工具的 execute 逻辑作为内部引擎保留；名不再注册时同步 `REMOVED_*` 常量与死引用扫描；单工具的多种形态在描述里写明，参数按形态条件必填。
4. **策略先于请求。** 修改类工具先过目的地策略再动 SAP；拒绝是 `[POLICY]` 前缀的消息。绕过策略门的第二条路径是缺陷。
5. **不可证明的结果不上报成成功。** 写后读回校验（`persisted: false` 是硬失败，不要激活）；激活以结果体里的错误为准，HTTP 200 不代表激活成功。非幂等请求的结果未知（504、连接中断、超时）带 `outcome unknown` 上报并提示读回，不自动重放。
6. **协议事实写进 `docs/adt-protocol-notes.md`**，标明在哪个后端或版本上量的；没量过的写成"待验证"，不写成事实。
7. **注释解释为什么**：协议事实、绕行原因、或为什么一个看似不对的调用是对的；不复述代码。带审计标记（M1、P3……）的代码改了也保留标记。
8. **一次性探测脚本与真机凭据不进仓库。** `docs/` 下的计划、评审、交接文档是历史记录，可以提到已不存在的工具名，不要为了改名字去动它们。
9. **文档语言**：仓库文档以中文为主；`docs/agent-guide.md` 是面向模型的英文使用指引。改动时保持所在文档的语言。