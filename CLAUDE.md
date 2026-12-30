# CLAUDE.md

先读 [AGENTS.md](AGENTS.md)。它是仓库规则的单一真相，这里不重复任何规则。

Claude Code 的操作要点：

- 用 Read / Edit / Write 工具改文件，不要凭记忆重新生成整个文件。
- `packages/*/lib` 是入库的编译产物：改了 `src/` 之后跑 `pnpm build`，测试 import 的是 `lib/`。
- `node --test <文件>` 跑单个测试文件；只改协议客户端时，先用 `pnpm exec tsc -p packages/adt-protocol` 重建再跑。
