# Twitter/X 站点实现说明

极简支持 Twitter/X 推文媒体下载，仅提供单条推文的媒体下载按钮；不包含预览、批量下载、下载历史与 Monloader 队列。

## 支持域名

`twitter.com`、`x.com`、`mobile.x.com`、`mobile.twitter.com`。

## 入口与脚本启动

- `src/main.ts`：匹配到 Twitter/X 域名时，先在 `document-start` 安装网络监听，再在 DOM 就绪后实例化 `Twitter`。
- `src/sites/twitter/index.ts`：继承 `SiteInject`，匹配推文 `article`（兼容旧版 `data-testid` 与新版 `data-engagement-action` DOM），在操作栏注入下载全部媒体的按钮，并在每个媒体右上角注入对应媒体的下载按钮。
- `src/sites/twitter/network.ts`：监听 `fetch` 与 `XMLHttpRequest` 的 GraphQL 响应，并兼容链式接管已有的 `fetch`/`XHR` 与 `self.$R.tsr`；可与 `twitter-web-exporter` 同时运行。
- `src/sites/twitter/capture.ts`：递归提取推文对象与媒体信息，维护 `tweetId -> TwitterTweetMeta` 缓存；支持新/旧推文结构与图片、视频最高码率。
- `src/sites/twitter/downloadConfig.ts`：复用 `MediaDownloadConfig`，支持 `{platform}`、`{id}`、`{artist}`、`{artistID}`、`{date}`、`{page}`、`{tags}`、`{title}` 模板；Twitter/X 的 `{platform}` 为 `twitter`，默认目录模板 `{platform}/{artist}`。
- `src/sites/twitter/monbooru.ts`：使用通用 `uploadConfigsToMonbooru()` 直传，`source=twitter`、`via=pic-viewer-downloader`。

## 下载路由

- `saveDestination = local`：使用 `downloader.download()` 本地保存。
- `saveDestination = monbooru`：使用 Monbooru 直传（需启用 Monbooru 直传；Twitter/X 不支持 Monloader 队列，不受 Monbooru 页面里的 Monloader 连接配置影响）。
- 操作栏按钮下载当前推文的全部媒体；媒体右上角按钮下载对应的单个媒体；若网络响应尚未捕获，会主动调用 X 的 `TweetResultByRestId` GraphQL 兜底获取推文数据（仅作为捕获失败时的兜底，不依赖固定 query 完成正常流程）；仍失败时提示滚动或刷新后重试。图片在缺少捕获数据时回退为 DOM 提取。
- 推文同时包含原推媒体与引用推媒体时，会弹窗选择下载原推还是引用推；只有引用推有媒体时自动下载引用推。
- 视频仅从 `video/mp4` 变体中取最高码率。
- 支持自动展开敏感内容（Twitter/X 设置 tab 中开关，默认关闭；开启后扫描推文时自动点击敏感内容展开按钮）。
- 支持下载同时点赞（Twitter/X 设置 tab 中开关，默认关闭；下载时在推文容器内查找未点赞按钮并点击）。
- 除 `article` 推文外，还会为媒体列表项 `li/div[role="listitem"]` 注入媒体下载按钮。

## 开发与 CSP

X 站点的 Content-Security-Policy 不允许加载 `http://127.0.0.1:5173`，因此 Vite dev server 注入的 `__vite-plugin-monkey.entry.js` 在 X 上会被拦截，表现为没有设置按钮。调试 X 时请使用 `bun run build` 后的 `dist/pic-viewer-downloader.user.js`；Pixiv 可继续使用开发模式。

## 下载历史

- Twitter/X 下载或 Monbooru 直传成功后写入 `site=twitter` 历史，推文级下载记录整条，单媒体下载记录对应媒体索引。
- 历史库按 `site:pid` 区分站点；X 站点设置弹窗仅展示 Twitter/X 历史，并按该站点导出 / 导入 / 清理。
- X 站点设置弹窗展示“保存至 / Twitter / X / 下载历史”，并隐藏 Pixiv 专用的“预览”Tab；“Twitter / X”Tab 提供“自动展开敏感内容”与“下载同时点赞”开关（均默认关闭）。

## 共存约定

- `pdl-` 前缀的 Shadow DOM、按钮、设置面板与 `#twe-root` 不冲突。
- 网络钩子保存并调用前一个 `fetch` / `XHR.open`，不覆盖已有钩子；SSR 钩子对已有属性描述符做链式包装。
- 不修改 `twitter-web-exporter` 的数据库、localStorage 与界面节点。

## 致谢

媒体解析与 GraphQL 捕获思路参考 [twitter-web-exporter](https://github.com/prinsss/twitter-web-exporter)。
