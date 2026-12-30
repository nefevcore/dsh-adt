# ABAP Development 预设 bundle（DSH ≥ 0.2.2-rc.1）

本目录是一个可安装的 DSH **预设 bundle**：`package.json` 声明 `dsh.bundle.patch`，
`cordis.patch.yml` 插入一条 `@deepseek-ai/dsh-agent-preset` 声明行（`preset-abap-adt`）。

预设内容（基于 DSH 0.2.2-rc.1 的 shipped `standard` 预设——完整编码代理、不含插件开发工具集）：

- **persona 替换为 ABAP 专属人设**：常用工具使用指引、开发流程指引
  （prepare → request → DDIC → code → check/activate → test → release-ready），
  以及传输请求纪律——修改前必须向用户索取请求号并显式传 `transport`，
  绝不省略让后端自行建任务；释放传输保持人工决策。persona 是提示词模板，
  **只使用 DSH 注册的 `{{model}}`（`{{provider}}` 也合法）**；0.2.1 起不再注册
  `{{cwd}}`，未注册变量会在首轮组装时报 `unknown prompt variable`。
- **剔除 `skill-filesystem` 行**（ABAP 会话用不上的插件开发机械，沿承审计 D2 结论）。
- **其余行与 `standard` 对齐**：含 `time-context`（当前时间上下文）、`tool-schedule`
  （`schedule_*` 提醒工具）、默认关闭的 `tool-plugin-market`；0.2.2-rc.1 的漂移已同步：
  `tool-fs` 固定 `applyPatch: false`；`list_agents` 并入 `tool-subagent-control`
  （独立的 `.../list-agents` 子路径行已删除，留着会导致预设激活失败）；
  `tool-subagent` 用 `modelSelection` + `modelDiscovery`（后者注册
  `list_subagent_models` 工具，替代 0.2.1 的 `modelSelectionSettings`）；
  `tool-plugin-manager` 改为按 profile 上下文禁用（`!ctx.get('profileContext')`）。
- **末尾追加 `abap-adt` 插件行**：只有本预设的会话加载 `adt_*` 工具；
  其他会话（standard/ptc/minimal/cordis）完全不受影响。

## 展示元数据（DSH ≥ 0.2.1）

Plugins 面板与 Settings 不加载插件即可读取展示信息：

- `locale/en.json`、`locale/zh.json` 的 `meta.title` / `meta.description`；
- `icon.svg`（`package.json` 顶层 `icon` 字段 + `./icon` 导出）；
- `package.json` 导出 `./package.json`、`./locale/*.json`、`./icon`，
  且 `files` 覆盖 patch、locale 与 icon。

缺失时 UI 会回退到包名/包描述与默认图标；本目录与 npm tarball 均已自带。

## 安装（仓库检出内）

```bash
# 1. 构建插件包（预设行以绝对 file URL 指向 <仓库>/packages/dsh-plugin-abap-adt/lib/index.js）
pnpm install && pnpm build

# 2. 安装 bundle —— 让代理执行，或用 Web UI 的 Plugins 面板从目录安装
#    plugin_manager { action: "install_bundle", target: "<本目录绝对路径>" }

# 3. 若返回 application: "restart-required"（或插件页仍显示旧代码），重启 DSH，
#    新建会话时在预设 chip 选「ABAP Development」
```

> ⚠️ **预设插件行的解析锚点在 dsh 安装内**（agent-preset registry 的上下文），
> 不在 本 patch 文件旁——相对路径行**无法**用于预设 plugins 列表。行名必须是
> 自足的**绝对 file URL**（如本仓库的 `cordis.patch.yml` 所写）；**换检出路径时
> 改 `abap-adt` 行的 `name`**。该行始终加载当前 `pnpm build` 产物——改代码后
> 重新 `pnpm build`，重启会话宿主即生效。

安装结果以返回的 `application` 为准：
`applied` / `restart-required` 表示已写入；`incompatible-version` 表示运行中的 DSH
不满足 `engines.dsh`（本 bundle 为 `^0.2.2-rc.1`），应升级 DSH 而不是申请版本豁免。
`plugin_manager list_bundles` 应出现 `@nefevcore/abap-adt-preset` 且 `enabled: true`，
`plugin_manager list_plugins` 应出现 `preset-abap-adt` 行（`enabled: true, fiberPhase: active`）。

> ⚠️ **每个 profile 独立安装**：`dsh web`（web profile）与桌面应用（desktop
> profile）是**不同的 profile**——`plugin_manager install_bundle` 只装入当前会话
> 所在宿主的 profile。桌面与 CLI 交替使用时，需要在**对应宿主的会话里**各执行
> 一次安装（`~/.dsh/profiles/<name>/package.json` 的 `dsh.profile.bundles` 即
> 安装凭证）。

从 npm 使用（0.13.0 发布后）：让接收方在 cordis（创造模式）会话里粘贴
[INSTALL-PROMPT.md](./INSTALL-PROMPT.md)，Agent 自动从 npm 完成下载、落盘与
安装（插件 tarball 自带完整的 `preset/` 目录：`package.json`、patch、locale 与 icon）。

## 配置放哪里

连接与权限配置**不写在预设里**（预设文件保持稳定，换系统/改权限只动配置层）：

- **工作区**（推荐，随项目进 git）：
  `<工作区>/.dsh-abap-adt/destinations.yaml` —— 也可直接在对话里让代理调
  `adt_create_destination` 创建（支持从本机 SAP GUI 连接列表导入）。
  模板见 [destinations.example](./destinations.example)。
- **全局兜底 / 权限开关**：`abap-adt` 条目的 volatile 配置——DSH Settings
  Plugins 页的 `abap-adt` 表单（写入当前 profile 的 patch 覆盖），或直接改
  预设行 `config:`。保存即热生效（Loader 原地提交 + 插件重建目的地表）。
- **团队共享一份**：任意层写 `configFile: '~/.dsh/abap-adt-team.yml'`，
  文件格式同 [destinations.example](./destinations.example)。

分层优先级与密码（凭证存储）说明见仓库主 README 的「配置分层」一节。
