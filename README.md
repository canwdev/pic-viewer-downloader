# Pic Viewer Downloader

支持 Pixiv 与 Twitter/X 的媒体下载用户脚本，基于 Vite + Vue 3 构建。开发说明见 `AGENTS.md`。

## 功能

- Pixiv 图片悬停预览（多图、动图）。
- 下载 Pixiv 单张图片，批量下载收藏与标签作品。
- 下载 Twitter/X 推文中的图片与视频，支持引用推文选择与敏感内容自动展开。
- 保存到本地，或上传到 Monbooru / Monloader（Twitter/X 仅本地与 Monbooru 直传）。
- 自定义保存目录、文件名模板、标签语言与图片画质。
- 管理下载历史：按站点查看，并按站点导出 / 导入 / 清除。
- Pixiv 动图自动转为 MP4。

## 使用

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 点击安装最新构建：[安装 Pic Viewer Downloader](https://github.com/canwdev/pic-viewer-downloader/releases/latest/download/pic-viewer-downloader.user.js)

或本地构建后导入 `dist/pic-viewer-downloader.user.js`：

```bash
bun install
bun run build
bun run preview
```

## 致谢

- [monbooru/monbooru: Self-hosted local booru for a personal collection. Tag, auto-tag and search your images, videos and manga in a local Danbooru-style gallery.](https://github.com/monbooru/monbooru)

参考了以下开源项目：

- [Pixiv-Downloader](https://github.com/drunkg00se/Pixiv-Downloader)
- [PixivPreviewer](https://github.com/Ocrosoft/PixivPreviewer)
- [twitter-web-exporter](https://github.com/prinsss/twitter-web-exporter)
