# Pixiv Downloader

<img width='1080' src='https://p.sda1.dev/19/c6a3e925e3d274972c1b20c7831762cc/output-90.webp' />

基于 Vite + Vue 3 的极简重写版本。

## 功能

- 一键下载 Pixiv 各页面图片。
- Pixiv 鼠标悬停预览（支持多图、动图），悬停即显示缩略图并后台加载目标画质。
- 批量下载画师作品、收藏、标签作品等。
- 自定义保存目录与文件名模板。
- 选择 Pixiv 图片下载画质（原图 / 1200px / 540px / 250px）。
- 保存、导出、导入、清除下载历史。
- 动图（ugoira）默认转换为 MP4，使用默认保存路径，无需额外设置；解帧逻辑复用悬浮预览实现。

## 安装

1. 安装用户脚本管理器，如 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 构建或获取 `dist/pixiv-downloader.user.js` 后导入脚本管理器。

```bash
bun install
bun run build
```

## 设置

仅保留核心设置：

- 保存至：保存目录、文件名模板、FileSystemAccess API、标签语言、下载画质。
- 预览：鼠标悬停预览相关选项。
- 下载历史：定期备份、导出 JSON / CSV、导入 JSON、清除历史。

已移除多余设置与功能：Ugoira 格式转换设置、按钮位置、其它功能、反馈页面，以及非 Pixiv 站点支持。

## 使用前

1. 如需保存到子文件夹，请确保浏览器允许下载到子目录，或在设置中开启 FileSystemAccess API。
2. 建议关闭浏览器的“下载前询问每个文件的保存位置”。

## 支持网站

仅支持 Pixiv：关注用户新作、画师 / 个人主页、收藏、按用户作品标签下载。

## 致谢

原作者 GitHub：[drunkg00se/Pixiv-Downloader](https://github.com/drunkg00se/Pixiv-Downloader)
