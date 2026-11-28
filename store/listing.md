# Suno Downloader

## English description

Download songs that your Suno account is authorized to download. Use the button beside a song on Suno, or open the toolbar popup to browse your library, filter by workspace, and download a selection. Pick M4A, MP3 or a WAV copy converted locally from M4A. Chrome shows the download progress and saves your files.

All extension features are free and open source. Some songs may require you to unlock downloads on Suno first. Suno Downloader is an independent project and is not affiliated with Suno.

## 简体中文说明

在 Suno 歌曲旁直接点下载，或打开工具栏弹窗，按工作空间筛选歌曲并批量保存。支持 Suno 已授权的 M4A、MP3，以及由 M4A 在本机转换的 WAV。可以在弹窗查看进度和结果。

扩展完全免费、开源。歌曲下载资格由 Suno 决定，部分歌曲需在 Suno 确认解锁。此扩展是独立项目，与 Suno 无隶属关系。

## Review notes

Sign in on suno.com and keep that tab open. In the extension popup, select a completed song whose download was previously unlocked in Suno. Click Download and verify Chrome saves the file. The same action is available beside song titles on Suno. Choose WAV to test local conversion. The optional sponsorship area is in the footer.

| Permission | Purpose |
| --- | --- |
| storage | Save the output format locally and hold the current browser session's download queue. |
| downloads | Save requested audio and confirm its transfer status. |
| scripting and suno.com | Run fixed read-only library and authorized export requests in the signed-in Suno tab. Inject the download button beside songs. |
| Download media origins | Fetch the authorized M4A for WAV conversion. |
| offscreen | Decode authorized audio and create the WAV file in the browser. |
| alarms | Recheck pending download tasks if the extension worker is suspended. |

Privacy policy: https://github.com/CosmicWalter/suno-downloader/blob/main/PRIVACY.md

Chrome Dashboard category: Productivity or Tools, according to the catalog's available categories. Listing screenshots show the actual extension against demonstration songs.
