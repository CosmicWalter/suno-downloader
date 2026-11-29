# Suno Downloader

免费、开源的 Chrome 扩展，用于下载你在 Suno 已获授权下载的歌曲。支持简体中文和 English。

- 打开 Suno 歌曲的「⋯」菜单，在原生「Download」下方选择「Suno Downloader」，然后选择格式。
- 在 Suno 曲库点击「批量下载」，勾选当前页面的曲目。切换筛选后重新打开批量面板，可以继续添加曲目。
- 支持 Suno 提供的 M4A、MP3，以及从已授权的 M4A 在本机转换的 48 kHz、16-bit PCM WAV。
- 文件默认保存到 Chrome 下载目录内的 `Suno Downloader`。Suno 页面会提示下载是否完成。工具栏弹窗提供使用指引和自愿赞助入口。

需要在同一 Chrome 中登录 Suno。遇到标记「需在 Suno 解锁」的歌曲，请先在 Suno 网页确认下载或适用额度，再回来操作。扩展免费，下载资格和格式由 Suno 决定。请仅下载有权保存的作品。

## 安装

1. 从 [GitHub Releases](https://github.com/CosmicWalter/suno-downloader/releases) 下载 ZIP 并解压。
2. 打开 `chrome://extensions`，启用「开发者模式」，选择「加载已解压的扩展程序」并选中解压目录。
3. 刷新已经打开的 Suno 标签页。建议将扩展固定到工具栏。

## 开发

需要 Node.js 20+、Python 3 和 Chrome 122+。浏览器测试还需要 Playwright Chromium、FFmpeg 和 OpenSSL。

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
npm run build
```

构建生成可提交 Chrome 网上应用店的 ZIP。模拟测试使用合成曲目及测试环境中的 Suno 响应。

## 赞助与支持

所有功能免费开放。扩展弹窗底部的「赞助这个项目」可展开支付宝、微信支付收款码。反馈问题请使用 [GitHub Issues](https://github.com/CosmicWalter/suno-downloader/issues)。

本项目由 CosmicWalter 独立维护，与 Suno 无隶属关系。采用 [MIT 许可证](LICENSE)。查看[隐私政策](PRIVACY.md)。

商店提交与 GitHub Actions 发布配置见[商店发布说明](store/release.md)。
