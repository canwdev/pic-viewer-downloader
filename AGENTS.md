# AGENTS.md

本仓库是 **Pic Viewer Downloader** 用户脚本，已重写为 **Vite + Vue 3 + TypeScript** 极简版本。

## 文档（以文档为准）

- `docs/monbooru-monloader.md`：Monbooru / Monloader 服务、配置、接口、网络与排障的唯一真相。
- `docs/save-to.md`：“保存至”UI、路由与实现。
- `docs/pixiv-site.md`：Pixiv 站点实现说明与新增站点参考。
- `docs/twitter-site.md`：Twitter/X 站点实现、共存与限制。

## 当前约束

- **支持 Pixiv 与 Twitter/X**（`twitter.com` / `x.com` 等）；Twitter/X 仅提供推文媒体下载（本地 / Monbooru 直传），不要扩展预览、批量、历史或 Monloader 队列。
- **仅中文文案**，不做多语言；界面与日志使用 `src/locales/zh-CN.json` 与 `src/lib/i18n.ts`。
- **极简设置**，当前仅有：
  - 保存至（本地 / Monbooru；Monbooru 页面含 Monbooru 直传与 Monloader 连接设置）
  - 预览
  - 下载历史
- “保存至选项”顶层只有 `本地` 与 `Monbooru` 两个选项；`downloadSetting.saveDestination` 的内部值为 `local` / `monbooru`。
- 不保留旧版配置迁移（旧 localStorage 兼容逻辑已移除）。
- Monbooru 模式下 **Monbooru 直传**（`POST /api/v1/images`）与 **Monloader 连接** 可分别填写，两者互不依赖；对应开关至少启用一个。Monbooru 直传开关默认开启，且 `monbooruEnabled && monbooruBaseUrl && monbooruToken` 三者齐全时**优先直传**；仅当未走直传且 `monloaderEnabled && baseUrl && token` 三者齐全时才使用 Monloader 队列。
- Monbooru 直传与 Monloader 连接的图库、目录模板分别配置，互不影响。
- API 令牌属于敏感信息，存于 `monloaderSetting`（优先 `GM_getValue/GM_setValue`，回退 localStorage）；不要把真实令牌写进源码、README 或文档。
- 不恢复已删除功能：Ugoira 转换设置、按钮位置设置、Others、Feedback、Changelog、网站认证。
- 动图（ugoira）默认转换为 **MP4**，使用默认保存目录/文件名模板，不需要额外设置。
- 图标统一使用 **Emoji**，不要引入图标库，也不要恢复 SVG `?src` 内联方式。
- 优先使用 Web 标准 API 和现有依赖能力，不重复造轮子。
- README 致谢中仅列出参考的开源项目（Pixiv-Downloader、PixivPreviewer、twitter-web-exporter），不要出现“原作者”字样，不要加入其他 GitHub 链接。

## 常用命令

```bash
bun install
bun run build    # 构建 dist/pic-viewer-downloader.user.js
bun run test     # Vitest + jsdom
bunx tsc --noEmit
```

## 核心结构

- `src/main.ts`：按域名注入 `Pixiv` 或 `Twitter`；Twitter 分支在 `document-start` 安装 GraphQL 捕获钩子。
- `src/sites/twitter/`：Twitter/X 推文媒体捕获与下载。
  - `index.ts`：推文按钮注入与本地 / Monbooru 直传路由。
  - `capture.ts`：推文媒体信息解析与缓存。
  - `network.ts`：可共存的 fetch / XHR / SSR 钩子。
  - `downloadConfig.ts` / `monbooru.ts`：下载模板与 Monbooru 直传。
- `src/sites/pixiv/`：Pixiv 解析、API、页面按钮注入、下载配置、悬浮预览。
  - `index.ts`：站点入口与下载/批量下载组装；按 `saveDestination` 和 monloader 开关路由本地 / monbooru 直传 / monloader。
  - `parser.ts`：Pixiv 数据解析与批量生成器。
  - `downloadConfig.ts`：文件名模板、多图下载、ugoira ZIP / MP4。
  - `monbooru.ts`：Pixiv 的 monbooru 直传参数封装（通用上传见 `src/lib/monbooru/upload.ts`）。
  - `monloader.ts`：monloader 可用性判断、目录模板渲染、队列入队与 `max_items`。
  - `preview/`：悬浮预览、流式 ZIP 解帧、`loadUgoiraFrames`。
- `src/lib/components/`：
  - `App.ts` / `App.vue`：`<pdl-app>` 自定义元素，Shadow DOM 内挂载 Vue。
  - `Downloader/`：批量下载面板与队列。
  - `Modal/Config/`：设置弹窗（保存至、预览、下载历史）。
    - `Panels/SaveTo.vue`：顶层保存至单选、本地设置、Monbooru 面板切换。
    - `Panels/Monloader.vue`：Monbooru 直传与 Monloader 连接（带启用开关），各自配置图库与目录模板。
  - `Button/`、`Pixiv/`：页面注入按钮组件。
- `src/lib/store/`：
  - `downloadSetting.ts`：本地下载设置与 `saveDestination`。
  - `monloaderSetting.ts`：monbooru/monloader 地址、令牌、各自图库与目录模板、monloader 开关。
  - `storage.ts`：Vue `reactive` + localStorage 通用工厂。
- `src/lib/downloader/`：下载队列、GM 请求、文件保存适配、资源缓存（`fetchBlob` 带 Pixiv Referer）。
- `src/lib/monbooru/client.ts`：monbooru `GET /health`、`GET /api/v1/galleries`、`POST /api/v1/images`（multipart）。
- `src/lib/monbooru/upload.ts`：通用 Monbooru 直传（取 Blob、`beforeFileSave`、标签/来源/说明、上传进度）。
- `src/lib/monloader/client.ts`：monloader `GET /health`、`GET /api/v1/galleries`、`POST /api/v1/queue`。
- `src/lib/db.ts`：Dexie 下载历史与目录句柄。
- `src/lib/converter/mp4.ts`：WebCodecs + `mp4-muxer` 编码 MP4。
- `docs/save-to.md`：“保存至”配置模型、路由决策与两种上传链路的详细文档。
- `docs/monbooru-monloader.md`：Monbooru / Monloader 概念、接口、鉴权、路由、网络与故障排查说明。
- `docs/pixiv-site.md`：Pixiv 站点适配实现说明，以及新增其他站点的参考清单。
- `docs/twitter-site.md`：Twitter/X 媒体捕获、下载路由与共存说明。

## 实现注意点

- `src/lib/components/App.ts` 注册 `pdl-app` 自定义元素，站点通过 `this.app` 调用 `initBatchDownloader()`、`toast()`、`showSetting()`、`hasModalOpen()`。
- 页面注入按钮使用 Shadow DOM；样式通过 `?inline` 注入，不要改回依赖外部 SVG 资源。
- 动图 MP4 复用悬浮预览的 ZIP 解帧实现：`src/sites/pixiv/downloadConfig.ts` 使用 `extractUgoiraFrameBlobs` / `getCachedUgoiraFrames`，失败回退 ZIP。
- 保存与历史测试使用 jsdom，`src/tests/setup.ts` 提供 `fake-indexeddb` 与 localStorage polyfill。
- 构建产物 `dist/` 被 `.gitignore` 忽略；当前 `vite-plugin-monkey` 默认不压缩，产物行数不代表源码规模。
- X/Twitter 的 CSP 会拦截 Vite dev server 注入的 `127.0.0.1:5173` 本地脚本，调试 X 请使用 `bun run build` 后的 `dist/pic-viewer-downloader.user.js`。
- “保存至”与 Monbooru/Monloader 的路由、配置、接口和排障不要在本文件重复维护，以 `docs/save-to.md` 和 `docs/monbooru-monloader.md` 为准。
- 修改“保存至”相关代码时同步检查两份文档；`docs/monbooru-monloader.md` 是服务/接口/配置的唯一真相。
