# AGENTS.md

本仓库是 **Pixiv Downloader** 用户脚本，已重写为 **Vite + Vue 3 + TypeScript** 极简版本。

## 当前约束

- **仅支持 Pixiv**（`https://www.pixiv.net/*`），不要重新加入其他站点适配。
- **仅中文文案**，不做多语言；界面与日志使用 `src/locales/zh-CN.json` 与 `src/lib/i18n.ts`。
- **极简设置**，当前仅有：
  - 保存至（目录/文件名/FileSystemAccess API/标签语言/下载画质）
  - 预览
  - 下载历史
- 不恢复已删除功能：Ugoira 转换设置、按钮位置设置、Others、Feedback、Changelog、网站认证。
- 动图（ugoira）默认转换为 **MP4**，使用默认保存目录/文件名模板，不需要额外设置。
- 图标统一使用 **Emoji**，不要引入图标库，也不要恢复 SVG `?src` 内联方式。
- 优先使用 Web 标准 API 和现有依赖能力，不重复造轮子。
- README 致谢中仅保留原作者 GitHub；不要把其他 GitHub 链接写进 README。

## 常用命令

```bash
bun install
bun run build    # 构建 dist/pixiv-downloader.user.js
bun run test     # Vitest + jsdom
bunx tsc --noEmit
```

## 核心结构

- `src/main.ts`：仅检查 Pixiv 域名并注入 `Pixiv`。
- `src/sites/pixiv/`：Pixiv 解析、API、页面按钮注入、下载配置、悬浮预览。
  - `index.ts`：站点入口与下载/批量下载组装。
  - `parser.ts`：Pixiv 数据解析与批量生成器。
  - `downloadConfig.ts`：文件名模板、多图下载、ugoira ZIP / MP4。
  - `preview/`：悬浮预览、流式 ZIP 解帧、`loadUgoiraFrames`。
- `src/lib/components/`：
  - `App.ts` / `App.vue`：`<pdl-app>` 自定义元素，Shadow DOM 内挂载 Vue。
  - `Downloader/`：批量下载面板与队列。
  - `Modal/Config/`：设置弹窗（保存至、预览、下载历史）。
  - `Button/`、`Pixiv/`：页面注入按钮组件。
- `src/lib/store/`：Vue `reactive` + localStorage 持久化；`storage.ts` 是通用工厂。
- `src/lib/downloader/`：下载队列、GM 请求、文件保存适配、资源缓存。
- `src/lib/db.ts`：Dexie 下载历史与目录句柄。
- `src/lib/converter/mp4.ts`：WebCodecs + `mp4-muxer` 编码 MP4。

## 实现注意点

- `src/lib/components/App.ts` 注册 `pdl-app` 自定义元素，站点通过 `this.app` 调用 `initBatchDownloader()`、`toast()`、`showSetting()`、`hasModalOpen()`。
- 页面注入按钮使用 Shadow DOM；样式通过 `?inline` 注入，不要改回依赖外部 SVG 资源。
- 动图 MP4 复用悬浮预览的 ZIP 解帧实现：`src/sites/pixiv/downloadConfig.ts` 使用 `extractUgoiraFrameBlobs` / `getCachedUgoiraFrames`，失败回退 ZIP。
- 保存与历史测试使用 jsdom，`src/tests/setup.ts` 提供 `fake-indexeddb` 与 localStorage polyfill。
- 构建产物 `dist/` 被 `.gitignore` 忽略；当前 `vite-plugin-monkey` 默认不压缩，产物行数不代表源码规模。
