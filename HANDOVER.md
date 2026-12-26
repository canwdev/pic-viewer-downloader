# 交接文档

## 项目状态

- 项目：Pixiv Downloader 用户脚本
- 技术栈：Vite 5 + Vue 3 + TypeScript + `vite-plugin-monkey`
- 当前范围：**仅 Pixiv**
- 文案：**仅中文**
- 备份分支：`backup/master-20251226`（重写前原始 `master`）

## 已完成改造

### 1. 技术栈重写

- 移除 Svelte / Skeleton / Tailwind / 旧构建配置。
- UI 层使用 Vue 3，应用以 `<pdl-app>` 自定义元素挂载到 Shadow DOM。
- 状态管理改为 Vue `reactive` + `localStorage` 持久化（`src/lib/store/storage.ts`）。
- 保留核心依赖：`vue`、`dayjs`、`mp4-muxer`；已移除 `dexie`（改用原生 IndexedDB）、`jszip`（改用内置 ZIP 解析 + `DecompressionStream`）、`p-queue`（改用 `src/lib/queue.ts`）。

### 2. 仅保留 Pixiv

- 删除所有非 Pixiv 站点目录与对应解析器、API、下载配置和页面适配。
- `src/main.ts` 只注入 Pixiv。
- 删除跨站点认证设置（`Auth` 面板与认证 store）。
- userscript 的 `match` 仅保留 `https://www.pixiv.net/*`，`connect` 仅保留 `i.pximg.net`。

### 3. 精简设置与功能

保留设置页：

- 保存至：目录模板、文件名模板、FileSystemAccess API、文件名冲突策略、标签语言、下载画质。
- 预览：鼠标悬停预览、动图预览、延迟、Ctrl 控制、全屏、滚动锁定。
- 下载历史：导出 JSON（显示条数）、导入 JSON、清除历史。

已删除：

- Ugoira 格式转换设置面板（但保留默认 MP4 下载能力）
- Button 位置设置及自定义位置逻辑
- Others：自动收藏/点赞、多页打包 ZIP、季节特效等
- Feedback、赞赏码、Changelog 弹窗
- 网站认证面板

### 4. 动图下载

- 默认格式：**MP4**
- 下载官方 ugoira ZIP 后，复用悬浮预览的提取逻辑解帧：
  - `src/sites/pixiv/preview/ugoira.ts`：`extractUgoiraFrameBlobs`、`getCachedUgoiraFrames`
  - `src/sites/pixiv/downloadConfig.ts`：`createUgoiraMp4`
  - `src/lib/converter/mp4.ts`：WebCodecs `VideoEncoder` + `mp4-muxer`
- 优先复用悬浮预览缓存的帧，否则从下载的 ZIP 解帧。
- 编码失败时回退为 ZIP 下载。
- 使用默认保存目录与文件名模板，无需额外设置。

### 5. 图标与文案

- 全部 UI 文案只保留中文，删除 `en.json` 与多语言切换逻辑。
- 页面注入按钮、弹窗关闭、下载器按钮、设置按钮等改用 Emoji。
- 删除 SVG 图标资源与 `?src` 运行时内联，修复页面下载按钮乱码问题。

## 目录说明

```text
src/
  main.ts                         # 仅 Pixiv 注入入口
  sites/
    base/                         # 基础下载配置、API、MediaMeta
    pixiv/
      index.ts                    # Pixiv 站点入口
      parser.ts                   # 解析与批量生成器
      api.ts / types.ts           # API 与类型
      downloadConfig.ts           # 文件名模板、多图、ugoira MP4/ZIP
      preview/                    # 悬浮预览、ugoira 解帧、ZIP 流解析
      observerCB/                 # 页面动态 DOM 按钮注入
  lib/
    components/
      App.ts / App.vue            # pdl-app 自定义元素与 Vue 应用
      Downloader/                 # 批量下载器与面板
      Modal/Config/               # 设置弹窗与三个面板
      Button/                     # 页面下载按钮组件
      Pixiv/                      # Pixiv 标签按钮、工具栏等
      app.css / ToastHost.vue     # 样式与 Toast
    converter/mp4.ts              # MP4 编码
    downloader/                   # 下载队列、请求、文件保存、缓存
    store/                        # 响应式持久化 store
    db.ts                         # 原生 IndexedDB 下载历史
    queue.ts                      # 内部并发限速任务队列
    util.ts / env.ts / i18n.ts    # 通用工具、环境判断、中文文案
  locales/zh-CN.json              # 唯一语言包
  tests/                          # Vitest 测试
```

## 关键调用关系

1. `main.ts` 在 Pixiv 域名下创建 `new Pixiv().inject()`。
2. `Pixiv` 继承 `SiteInject`，构造时通过 `PdlApp` 创建 `<pdl-app>`，并调用 `initBatchDownloader()` 注册 Pixiv 批量下载配置。
3. `App.vue` 挂载设置按钮、`<Config>`、`<Downloader>`、`<ToastHost>`。
4. 页面缩略图/工具栏按钮通过自定义元素注入 Shadow DOM。
5. 下载统一走 `src/lib/downloader/` 队列；历史写入 `historyDb`。
6. 悬浮预览通过 `PixivPreview` 监听鼠标事件，使用 `loadUgoiraFrames` 流式读取动图 ZIP 并缓存帧。

## 验证命令

```bash
bun run build
bun run test
bunx tsc --noEmit
```

本次交接前验证结果：

- `bun run build` 通过
- `bun run test` 通过（4 个测试文件，28 个通过，1 个跳过）
- `bunx tsc --noEmit` 通过

## 已知注意事项

- MP4 编码依赖浏览器 WebCodecs（`VideoEncoder`、`VideoFrame`）和 `mp4-muxer`；不支持时可能回退失败或需要 ZIP 回退路径。
- `dist/pixiv-downloader.user.js` 是构建产物且被 `.gitignore` 忽略；构建已开启 `esbuild` 压缩。
- 修改站点注入逻辑时注意 Shadow DOM 样式通过 `?inline` 注入，不要再引用不存在的 SVG `?src` 模块。
- 用户脚本依赖 `vite-plugin-monkey` 的 `GM_*` 注入和外部全局变量映射（仅 `dayjs`）。
- README 致谢中仅保留原作者 GitHub：`https://github.com/drunkg00se/Pixiv-Downloader`。
