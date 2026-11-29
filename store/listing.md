# Suno Downloader

## English description

Download songs that your Suno account is authorized to download. On Suno, open the song’s More options menu and choose Suno Downloader. On the Library page, open Batch downloads to save a selection. Pick M4A, MP3 or a WAV copy converted locally from M4A. The Suno page shows the result, and the browser saves your files.

All extension features are free and open source. Some songs may require you to unlock downloads on Suno first. Suno Downloader is an independent project and is not affiliated with Suno.

## 简体中文说明

在 Suno 歌曲的「⋯」原生菜单里选择 Suno Downloader，然后选择格式。也可以在 Suno 曲库打开「批量下载」，从当前页面勾选多首歌曲。支持 Suno 已授权的 M4A、MP3，以及在本机由 M4A 转换的 WAV。Suno 页面会显示下载结果，文件可从浏览器的下载记录打开。

扩展完全免费、开源。歌曲下载资格由 Suno 决定，部分歌曲需在 Suno 确认解锁。此扩展是独立项目，与 Suno 无隶属关系。安装后先在同一浏览器中登录 Suno，再刷新已打开的 Suno 标签页。操作在 Suno 网页内完成，扩展工具栏里可以查看使用指引。

## Review notes

Sign in on suno.com and keep that tab open. Open the More options menu for a completed song whose download was previously unlocked in Suno. Choose Suno Downloader, then M4A, and verify that the browser saves the file. Choose WAV in the same menu to test local conversion. On the Suno Library page, use Batch downloads to queue several songs. The optional sponsorship area is in the toolbar popup.

| Permission | Purpose |
| --- | --- |
| storage | Save the output format locally and hold the current browser session's download queue. |
| downloads | Save requested audio and confirm its transfer status. |
| scripting and suno.com | Read a song’s download eligibility and request its authorized export inside the signed-in Suno tab. Add the extension’s download option to Suno song menus. |
| Download media origins | Fetch the authorized M4A for WAV conversion. |
| offscreen | Decode authorized audio and create the WAV file in the browser. |
| alarms | Recheck pending download tasks if the extension worker is suspended. |

Privacy policy: https://github.com/CosmicWalter/suno-downloader/blob/main/PRIVACY.md

Chrome Dashboard category: Productivity or Tools, according to the catalog's available categories. Listing screenshots show the actual extension controls with demonstration songs. The English and simplified Chinese sets are in the corresponding screenshots subdirectories.
