# 任务：安装「ABAP Development」agent 预设（DSH ≥ 0.2.2-rc.1）

> 使用方法（人类）：在 DSH 桌面应用用 **cordis（创造模式）预设**新建会话，
> 把本文件内容整段粘贴给 Agent。前提：机器能访问 npm 源（`npm -v` 可用），
> 且 DSH 版本 ≥ 0.2.2-rc.1。

---

请帮我安装 ABAP 开发插件并配置「ABAP Development」agent 预设。资源全部从 npm 获取（包 `@nefevcore/abap-adt-dsh-plugin`，当前 `^0.13.0`）。严格按以下步骤执行，**除第 4 步指定的那一行外，不要改动任何文件内容**（persona 文本必须逐字保留）：

1. 前置检查：`npm -v` 可用（不可用则停止并告诉我）；确认 DSH 运行时版本 ≥ 0.2.2-rc.1（`plugin_manager { "action": "list_version_exemptions" }` 返回的 `runtimeVersion`，或 Settings 的 About）。创建目录 `~/.dsh/abap-adt-preset/`（Windows 即 `%USERPROFILE%\.dsh\abap-adt-preset`）。
2. 安装插件（npm 会连依赖一起装进该目录的 `node_modules/`）：
   `npm install --prefix <~/.dsh/abap-adt-preset 的绝对路径> @nefevcore/abap-adt-dsh-plugin@^0.13.0`
3. 复制预设 bundle（含 DSH 0.2.1 起需要的展示元数据与图标）：把
   `~/.dsh/abap-adt-preset/node_modules/@nefevcore/abap-adt-dsh-plugin/preset/` 下的
   `package.json`、`cordis.patch.yml`、`icon.svg`、`locale/en.json`、`locale/zh.json`
   原样复制到 `~/.dsh/abap-adt-preset/`（`locale/` 子目录保持）。
4. 改写插件行：编辑 `~/.dsh/abap-adt-preset/cordis.patch.yml` 中 `id: abap-adt` 的行，把 `name:` 值替换为插件入口的**绝对 file URL**——`file:///` + `~/.dsh/abap-adt-preset/node_modules/@nefevcore/abap-adt-dsh-plugin/lib/index.js` 的绝对路径（正斜杠形式）。保留引号与缩进，其余内容一字不动。
5. 安装 bundle：调用 `plugin_manager { "action": "install_bundle", "target": "<~/.dsh/abap-adt-preset 的绝对路径>" }`，按返回的 `application` 处理：
   - `applied`：继续；
   - `restart-required`：正常（替换已装包代码、或变更触及宿主已加载模块时），继续，并在最后提醒我重启；
   - `ambiguous-install` 或 `already-installed`：该 profile 已装过，直接进入验证；
   - `incompatible-version`：**停止并报告** `requirements`。不要调用 `set_version_exemption`——版本豁免接受崩溃与数据丢失风险，必须由我本人明确同意。
6. 验证：
   - `plugin_manager { "action": "list_bundles" }` 分页找到 `@nefevcore/abap-adt-preset`，且 `enabled: true`；
   - `plugin_manager { "action": "list_plugins" }` 分页翻到末尾，应存在 `preset-abap-adt` 行且 `enabled: true`、`fiberPhase: "active"`；若 `cordis_inspect_query` 可用，再用它确认 `abap-adt` 行为 active；
   - （可选强验证）8123 端口出现监听 = demo mock 已启动；若 8123 被其他进程占用，插件会自动换随机端口，监听不到不代表失败，以行状态为准。
7. 向我报告结果（`application`、bundle/插件行状态、是否出现 `incompatible-version` 或需要重启），并提醒我：
   - 若 `application` 为 `restart-required`，或插件页仍显示旧代码/旧图标：**完全退出 DSH（含系统托盘）后重启**；
   - 重启后新建会话 → 预设 chip 选「ABAP Development」；
   - 连真实 SAP 系统：直接在会话里说"帮我建 xxx 的连接"（可从本机 SAP GUI 导入），或在工件区根目录建 `.dsh-abap-adt/destinations.yaml`；均保存即热生效。

## 已知约束（照做即可，勿自行变通）

- **预设插件行的解析锚点在 dsh 安装内部**（agent-preset registry 的上下文），不在 patch 文件旁——**相对路径必然失败**，第 4 步的绝对 file URL 是唯一可靠形式（已实测验证）。
- **版本门禁**：bundle 与插件包都声明 `engines.dsh: ^0.2.2-rc.1`。低于该版本时 DSH 会以 `incompatible-version` 拒绝安装/激活——正确做法是升级 DSH，而不是申请版本豁免。
- **预设按 profile 隔离**：本次安装只进入当前会话所在宿主的 profile。若我同时使用 `dsh web`（web profile），需要在**那个宿主的会话里**对同一目录再执行一次第 5 步。
- **配置不在预设里**：最近层是工作区 `<工作区>/.dsh-abap-adt/destinations.yaml`，全局层是 DSH Settings 的 Plugins 页 `abap-adt` 表单，均保存即热生效。
- **`adt_*` 工具只出现在用「ABAP Development」预设创建的会话**——其他会话不受影响，这是刻意设计。
- **安装权限**：`plugin_manager` 需要 danger-full-access 或逐次审批。若安装返回 `pendingBuilds`，不要自行传 `approvedBuilds`；先告诉我包名与风险，得到明确同意后再重试。
- **展示元数据**：DSH 0.2.1 起从 bundle/包导出的 `locale/*.json` 与 `icon` 读取标题、描述与图标。第 3 步已复制；若缺失，UI 会回退到包名/包描述与默认图标。
- **以后更新**：重跑第 2 步（`npm install ... @latest`）与第 3、5 步，然后**完全重启 DSH**。bundle 以 `link:` 目录安装，版本号实时读取；替换已加载的插件 JS 代码必须重启进程才能加载新的模块代际。
