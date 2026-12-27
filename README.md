# Pic Viewer Downloader

仅支持 Pixiv 的图片预览与下载用户脚本，基于 Vite + Vue 3 构建。开发说明见 `AGENTS.md`。

## 功能

- 鼠标悬停预览 Pixiv 图片（多图、动图）。
- 下载单张图片，批量下载画师作品、收藏与标签作品。
- 保存到本地，或上传到 Monbooru / Monloader。
- 自定义保存目录、文件名模板、标签语言与图片画质。
- 管理下载历史：导出 / 导入 / 清除。
- 动图自动转为 MP4。

## 使用

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 构建后在脚本管理器中导入 `dist/pic-viewer-downloader.user.js`：

```bash
bun install
bun run build
```

## 致谢

参考了以下开源项目：

- [Pixiv-Downloader](https://github.com/drunkg00se/Pixiv-Downloader)
- [PixivPreviewer](https://github.com/Ocrosoft/PixivPreviewer)
