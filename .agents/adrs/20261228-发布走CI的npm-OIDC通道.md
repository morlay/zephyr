# npmjs 发布走 CI 的 OIDC 通道，只在版本 tag 上触发

状态：已采纳——CI 在版本 tag（`v*`）上经 npm trusted publishing 发 npmjs，本地 `just publish-npm` 只作演练与手动入口
背景：公开消费方装的是 npmjs 上的包；发布要有人工卡点（版本号确定、预发布不落 `latest`），但长期 npm token 不该进 CI。npm 的 trusted publishing 用 OIDC 让 GitHub Actions 拿短时凭证发布，npmjs 上把 trusted publisher 指到这个 workflow 就限定了来源；版本 tag 是天然的卡点。约束：发布命令仍只能经 `just publish-npm`（不自己拼 `pnpm publish`），清单覆盖与 dist-tag 规则不变。

## 决定

发布通道只有 npmjs 与本地模拟 registry：npmjs 由 CI 在版本 tag（`refs/tags/v*`）上经 OIDC（`id-token: write`）发布；本地 `just publish-npm` 默认落本地模拟 registry，显式 `--registry https://registry.npmjs.org/` 仍可手动发 npmjs。

## 考虑过的选项

1. **CI 在 `main` / `next` 推送时自动发别的 registry**：公开消费方装的是 npmjs，两条 registry 要人保证同版本；推送即发也没有卡点。
2. **长期 npm token 进 CI（secret）**：可被读日志、被窃取，要轮换；OIDC 的凭证短时、绑定 workflow 与仓库。
3. **只留本地 `just publish-npm` 发 npmjs**：仍保留为手动通道，但主通道走 CI 才能跟 tag 绑定。

## 后果

- CI 的 publish job 只在版本 tag 上运行、需要 `id-token: write`，不写 `.npmrc` token；发布步只调 `just publish-npm --registry https://registry.npmjs.org/`，前置 `just prepare` / `just dts` / `just build` 与 `needs: check` 保留。
- npmjs 上每个包要配 trusted publisher（用户 `morlay`、仓库 `zephyr`、workflow `ci.yml`）；没配的包 OIDC 交换失败。
- pnpm 在可信发布下自动给公开包附 provenance。
- 本地发布默认仍落本地模拟 registry；`--force-republish` 仍只对 loopback 开放。

## 判据

1. `.github/workflows/ci.yml` 的 publish job 只在 `refs/tags/v*` 上运行、带 `id-token: write`、发布步只调 `just publish-npm --registry https://registry.npmjs.org/`，流程里不写 `.npmrc` token。
2. `justfile` 里没有直接拼 `pnpm publish` 的配方，发布只经 `just publish-npm`。
3. npmjs 上由该 workflow 发布的版本带 provenance（可观察结果）。
