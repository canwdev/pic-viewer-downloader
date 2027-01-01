# Pixiv 站点实现说明（新增站点参考）

本文以 Pixiv 为参考，说明一个站点的接入点与实现约定。服务与“保存至”细节分别见 `docs/monbooru-monloader.md`、`docs/save-to.md`。

## 入口与骨架

- `src/main.ts`：按 `location.hostname` 匹配站点类并调用 `new Xxx().inject()`。
- 站点类继承 `SiteInject`（`src/sites/base/index.ts`）：
  - `static get hostname()`：匹配域名（字符串或数组）。
  - `protected getSupportedTemplate()`：声明文件名/目录模板可用字段。
  - `inject()`：调用 `super.inject()`（注册菜单、挂载 `PdlApp`），再启动页面按钮与预览。
  - `protected app`：可调用 `initBatchDownloader()`、`toast()`、`showSetting()`、`hasModalOpen()`。
- `PdlApp`（`src/lib/components/App.ts`）注册 `<pdl-app>`，在 Shadow DOM 中挂载 Vue；设置弹窗、批量下载面板、Toast 都由它承载。

Pixiv 目录：

```text
src/sites/pixiv/
├── index.ts              # 站点类、下载/批量下载组装、页面注入
├── parser.ts             # 作品解析与批量列表生成器
├── api.ts                # Pixiv Ajax API 封装（继承 ApiBase）
├── downloadConfig.ts     # 文件名模板、多页、ugoira ZIP/MP4/首帧
├── types.ts              # Pixiv 数据结构与枚举
├── monbooru.ts           # Monbooru 直传（取 Blob → 上传）
├── monloader.ts          # Monloader 队列（整部 / 连续前缀）
├── helpers/              # 页面 DOM/ID/页码/预览修复
├── observerCB/           # 页面 MutationObserver 回调与按钮注入
└── preview/              # 悬浮预览、ugoira 解帧、样式
```

## 核心抽象

### `MediaMeta`

`src/sites/base/parser.ts`：

```ts
interface MediaMeta<T extends string | string[] = string> {
  id: string;
  src: T;            // 单媒体或媒体 URL 数组
  extendName: T;     // 对应扩展名
  artist: string;
  title: string;
  tags: string[];
  createDate: string;
}
```

站点可扩展字段（Pixiv 扩展了 `userId`、`comment`、`tagsTranslated`、`ugoiraMeta`、`illustType` 等）。

### `MediaDownloadConfig`

`src/sites/base/downloadConfig.ts`：

- 模板字段：`{platform}`、`{id}`、`{artist}`、`{artistID}`、`{date}`、`{score}`、`{tags}`、`{title}`、`{page}`，支持 `{date(YYYY-MM-DD)}`；Pixiv 的 `{platform}` 为 `pixiv`，默认目录模板 `{platform}/{artist}`。
- 负责生成 `DownloadConfig`（`src/lib/downloader`）：`src`、`path`、`headers`、`timeout`、`onProgress`。
- 可用 hooks：
  - `beforeFileSave(blob, config, signal)`：保存前转换/跳过。
  - `fallback()`：失败回退配置。
  - `onFileSaved`、`onError`、`onAbort`。
- 多页/多文件通过 `src`、`extendName` 数组及 `create()`/`createMulti()` 表达。

### `ApiBase`

`src/sites/base/api.ts`：

- 带速率限制的 `fetch` 队列（默认 4 次/秒）。
- `getHtml()`、`getDoc()`、`getJSON()`，统一抛 `RequestError`。
- 新站点的 API 封装应继承它，避免绕过限流。

### 下载器

`src/lib/downloader`：

- `downloader.download(configs, { signal, priority })` 负责队列、重试、GM 请求、保存适配。
- `fetchBlob(url, { signal, cache, onProgress })`（`resourceCache.ts`）用于预览与直传；内部 `GM_xmlhttpRequest` 可设置站点 `Referer`（Pixiv 必须 `https://www.pixiv.net`）。

## Pixiv 实现要点

### 解析（`parser.ts` / `api.ts`）

- 数据来源：Ajax API（默认）、作品 HTML、unlisted 页面；统一产出 `PixivMeta`。
- 元数据：`id`、`src`、`extendName`、`artist`、`userId`、`title`、`tags`、`tagsTranslated`、`comment`、`createDate`、`bookmarkCount` 等。
- 多页作品：`src`/`extendName` 转为数组，页码按索引 0-based 访问。
- 动图（ugoira）：额外取 `ugoira_meta`，`src` 为帧/资源数组，`ugoiraMeta` 保留帧时长与 ZIP 信息。
- 批量列表：`bookmarkGenerator`、`followLatestGenerator`、`seriesGenerator`、`taggedArtworkGenerator`，通过 `checkValidity` 回调过滤/判重。

### 下载配置（`downloadConfig.ts`）

- `getHeaders()` 返回 `referer: 'https://www.pixiv.net'`。
- `create()`：单页/指定页。
- `createMulti()`：全部页。
- `createUgoiraMp4()`：下载 ZIP，`beforeFileSave` 中解帧并转 MP4（失败回退 ZIP）。
- `createUgoiraZip()`：ZIP 原包。
- `createFirstFrame()`：只取第一帧静态图。

### 单作品与批量（`index.ts`）

- `downloadArtworkById(id, option)`：页面按钮/预览调用，支持 `page`（0-based）、`pages`（1-based 自定义页）、`firstFrameOnly`、`unlistedId`。
- `downloadArtworkByMeta(meta, signal)`：批量队列调用。
- 两种模式：
  - 本地：`downloader.download()`。
  - Monbooru（`downloadSetting.saveDestination === 'monbooru'`，界面名 `Monbooru`）：
    - 启用且完整配置 Monbooru 直传时，优先走 `uploadPixivConfigsToMonbooru()`（整部作品、连续前 N 页、动图、批量均直传）；
    - 未走直传且开启、完整配置 Monloader 时，整部作品和连续前 N 页走 `enqueuePixivArtwork()`（`max_items = N`）；
    - 指定页/非连续页/动图第一帧直传（需 Monbooru 直传可用）；
    - Monbooru 直传与 Monloader 连接可分别配置，开关至少启用一个；详见 `docs/save-to.md`。
- 历史：`historyDb.add()`；整部写作品级，部分页写 `page`；动图首帧不写历史；设置弹窗仅展示 Pixiv 历史，并按站点导出 / 导入 / 清理。

### 页面注入与按钮

`observerCB/` + `helpers/`：

- `inject()` 中 `MutationObserver` 监听 DOM 变化，分别处理缩略图、作品页、用户页、历史页、首页推荐等。
- `createThumbnailBtn()`：给作品链接注入 `<pdl-button>`，记录作品 ID，支持自定义页码。
- `artworksPage/`：工具栏、展开视图、幻灯片、预览弹窗、漫画阅读器、unlisted 等按钮。
- `userPage/`：频繁标签/标签列表入口，点击后调用批量下载 `batchDownload('tagged_artwork', ...)`。
- `ThumbnailButton`（`src/lib/components/Button/thumbnailButton.ts`）：按钮状态机（加载/进度/完成/错误）并订阅 `historyDb` 判断已下载。
- `ArtworkButton`：通用作品按钮包装（当前 `site?: 'pixiv'`，新增站点可扩展）。

### 悬浮预览（`preview/`）

- `PixivPreview` 处理鼠标悬停预览、多页切换、全屏、动图播放；预览可见时 `←`/`↑` 与 `→`/`↓` 切换上下页，按 `D` 或右 `Ctrl` 下载当前预览（多图按当前页，动图按整部或第一帧）。
- 视觉样式通过 `style.css?inline` 注入 Shadow DOM。
- `ugoira.ts`：`loadUgoiraFrames` / `extractUgoiraFrameBlobs` 负责流式解 ZIP 帧，下载器 MP4 转换复用该能力。

### 站点专属设置

`siteFeature.ts` 保存 Pixiv 专属的标签状态：

- `tagLocale`：Pixiv 标签语言

`pixivSetting.ts` 保存 Pixiv 下载画质：

- `downloadQuality`：`original | regular | small | thumb`，默认 `regular`（1200px）；保存至面板顶部展示（仅 Pixiv），本地下载、预览与 Monbooru 直传共用；Monloader 队列由 Monloader/gallery-dl 拉取原图，不受此设置控制。

`SaveTo.vue` 中这些 UI 通过 `env.isPixiv()` / 站点字段控制；新增站点时应：

- 要么新增站点自己的 store/字段与设置 UI；
- 要么把 `siteFeature` 通用化（注意兼容旧 localStorage）。

## 新增站点检查清单

1. 新建 `src/sites/<site>/`，定义自己的 `XxxMeta extends MediaMeta` 与 `types.ts`。
2. 实现 `api.ts`（继承 `ApiBase`）与 `parser.ts`（单作品解析、批量生成器、`checkValidity`）。
3. 实现 `downloadConfig.ts`（继承 `MediaDownloadConfig`），声明模板字段、请求头（Referer/UA）与特殊媒体处理。
4. 实现站点类（继承 `SiteInject`）：
   - 配置 `initBatchDownloader()`：`parseMetaByArtworkId`、`downloadArtworkByMeta`、`filterOption`、`pageOption`。
   - `inject()`：`super.inject()` + MutationObserver/按钮注入（+ 可选预览）。
5. 在 `src/main.ts` 注册域名入口（若多站点，保持“按 hostname 选择站点实例”）。
6. 添加 `zh-CN.json` 中文文案；按钮使用 Emoji。
7. 接入“保存至”：
   - 本地已有通用 `downloader` 可直接复用；
   - Monbooru 直传已抽出通用 `uploadConfigsToMonbooru()`（`src/lib/monbooru/upload.ts`），新站点只需按需传入 `source`、URL、folder/tags/comment 映射；Monloader 队列目前仍仅用于 Pixiv。
8. 历史去重：
   - `historyDb` 已支持多站点：`HistoryData.site` 标识站点，DB 键为 `site:pid`（缺省 `pixiv`）；新增站点应设置唯一的 `site` 值并传入对应站点参数。历史导出 / 导入 / 清理按站点进行。
9. 测试：新增站点解析/模板/URL 生成测试；运行 `bunx tsc --noEmit`、`bun run test`、`bun run build`。

Twitter/X 的极简实现见 `docs/twitter-site.md`，可作为第二个站点接入示例。

## 约定与注意事项

- 只做中文文案；界面/日志走 `zh-CN.json` 与 `i18n`。
- 页面注入样式用 `?inline`，保持 Shadow DOM 隔离；不要引入图标库。
- 跨域媒体请求统一走 `GM_xmlhttpRequest`；用户脚本 `@connect *` 已允许任意站点，但仍需为需要防盗链的站点带 `Referer`/`User-Agent`。
- API 请求遵守 `ApiBase` 限流；批量解析走生成器 + `AbortSignal`。
- 不要把站点专属逻辑写进 `src/lib` 通用层；通用层只放下载、存储、UI 基座和客户端。
- 新增站点会影响 `src/sites/base`、`siteFeature`、`HistoryData` 与保存至上传层时，先更新文档并保持旧 Pixiv 行为不变。
