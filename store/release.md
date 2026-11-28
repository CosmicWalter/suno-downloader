# Chrome 和 Edge 商店发布

## 首次上架

两家商店的 API 都需要已有商品。首版使用 GitHub Releases 中的同一份 ZIP，在 [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole) 和 [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview) 分别建商品、上传和提交审核。

- 商店详情和权限说明见 [listing.md](listing.md)，截图位于 [screenshots](screenshots)，宣传图为 [440 × 280 PNG](promo-440x280.png)。
- 商店隐私声明填写公开的 [PRIVACY.md 地址](https://github.com/CosmicWalter/suno-downloader/blob/main/PRIVACY.md)。
- 使用授权 Suno 下载的审核步骤，并按商店要求填写发布者信息。Edge 审核通过且首版上线后，再启用对应 API 的自动提交。

## 启用 GitHub Actions

在仓库 Settings → Environments 中，为以下环境填入对应凭据。凭据仅放在环境 Secrets 中。

| 环境 | Secrets | 来源 |
| --- | --- | --- |
| `chrome-web-store` | `CWS_PUBLISHER_ID`、`CWS_EXTENSION_ID`、`CWS_CLIENT_ID`、`CWS_CLIENT_SECRET`、`CWS_REFRESH_TOKEN` | Chrome 开发者后台和 [Chrome Web Store OAuth 配置](https://developer.chrome.com/docs/webstore/using-api) |
| `edge-addons` | `EDGE_PRODUCT_ID`、`EDGE_CLIENT_ID`、`EDGE_API_KEY` | [Partner Center 发布 API](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api) |

完成对应商店首版上架并填入凭据后，在 Settings → Secrets and variables → Actions → Variables 中，将 `CHROME_PUBLISH_ENABLED` 或 `EDGE_PUBLISH_ENABLED` 设为 `true`。两家商店独立启用。

## 发布更新

1. 更新 `extension/manifest.json`、`package.json` 和 `package-lock.json` 中的版本号。可用 `npm version <version> --no-git-tag-version` 更新 npm 文件；随后更新 manifest。
2. 提交到 `main`，推送与包版本一致的新标签，例如 `v0.1.1`。
3. 打开 [GitHub Actions](https://github.com/CosmicWalter/suno-downloader/actions/workflows/release.yml) 查看构建和提审状态。普通提交和拉取请求运行测试及构建。匹配版本的标签自动提审已启用的商店。
4. 如需手动提交，先确认商店中没有在途审核或已生效的同版本。用 Actions 的 **Run workflow** 从 `main` 选择 `chrome`、`edge` 或 `both`。

API 请求超时后，先到对应商店后台核对状态，再决定是否重跑。工作流提交审核，最终发版由商店审核和商品的发布设置决定。
