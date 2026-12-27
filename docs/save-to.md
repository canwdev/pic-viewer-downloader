# “保存至”架构

服务概念、配置含义、接口、网络与排障以 `docs/monbooru-monloader.md` 为唯一真相。本文只描述保存至 UI、路由和代码职责。

## UI

`SaveTo.vue`：

1. 顶部“保存至选项”：`本地` / `Monbooru`。
2. `本地`：使用原有本地保存设置。`使用FileSystemAccess API` 在“保存位置”卡片内；取消勾选时隐藏该卡片其余 UI。
3. `Monbooru`：渲染 `Monloader.vue`，两个区域可分别填写：
   - **Monbooru 直传（上方）**：地址、令牌（测试连接在输入框右侧）、图库下拉、子目录模板。
   - **Monloader 连接（下方）**：开关默认关闭；开启后显示地址、令牌（测试连接在输入框右侧）、图库下拉、子目录模板。
   - 两个区域的标题行左右布局，右侧分别为 Monbooru / Monloader 项目链接。

`downloadSetting.saveDestination` 内部值 `local` / `monbooru` 分别对应界面 `本地` / `Monbooru`。

## 路由

定义 `useMonloader = monloaderEnabled && baseUrl && token`（见 `isMonloaderEnabledAndConfigured()`）。

| 场景 | `useMonloader = true` | `useMonloader = false` |
|---|---|---|
| 整部作品 | Monloader 队列 | Monbooru 直传全部页 |
| 从第 1 页开始的连续前 N 页 | Monloader 队列，`max_items = N` | Monbooru 直传前 N 页 |
| 指定页/非连续页 | Monbooru 直传目标页 | Monbooru 直传目标页 |
| 动图整部 | Monloader 队列 | Monbooru 直传（ZIP→MP4） |
| 动图第一帧 | Monbooru 直传静态帧 | Monbooru 直传静态帧 |
| 批量下载 | 每个作品入 Monloader 队列 | 每个作品直传全部页 |
| `saveDestination = local` | 本地保存（不走上述链路） | 本地保存 |

- 页码为 0-based 内部索引；连续前缀判断：目标页数组满足 `page === index`。
- 非连续页/指定页/动图第一帧强制直传。
- 只填写 Monloader 的地址与令牌、Monbooru 留空时，整部作品、连续前 N 页和批量下载可走 Monloader；指定页、非连续页、动图第一帧必须先填写 Monbooru 的地址与令牌，否则会提示错误。

## 实现

### 直传

入口 `uploadPixivConfigsToMonbooru()`（`src/sites/pixiv/monbooru.ts`）：

1. 取 `DownloadConfig` 对应 URL，用 `fetchBlob()`（带 Pixiv Referer）获取 Blob。
2. 有 `beforeFileSave` 时先转换（ugoira ZIP→MP4）。
3. 调用 `uploadMonbooruImage()`（`src/lib/monbooru/client.ts`）上传；文件名取 `config.path` 最后一段。
4. 标签：`meta.tags`，含 `R-18`/`R-18G` 时追加 `rating:explicit`；另带 `folder`、`source=pixiv`、`post_id`、`url`、`via=pic-viewer-downloader`、`commentary`。
5. 进度按 `fetchBlob` 进度折算；重复上传按 200 成功处理。
6. 图库取 `monbooruGallery`，目录模板取 `monbooruFolderTemplate`。

### Monloader

`enqueuePixivArtwork()`（`src/sites/pixiv/monloader.ts`）调用 `enqueueUrl()`（`src/lib/monloader/client.ts`），传入作品 URL、`monloaderGallery`、由 `monloaderFolderTemplate` 渲染的目录和可选 `maxItems`。

### 历史

- 整部作品：作品级历史。
- 部分页：按页写入 `page`。
- 动图第一帧：不写历史。
- 批量：每个成功作品写作品级历史。

### 设置存储

- `src/lib/store/downloadSetting.ts`：`saveDestination` 与本地设置。
- `src/lib/store/monloaderSetting.ts`：Monbooru/Monloader 地址令牌、各自图库与目录模板、开关。

## 注意

- Monbooru 直传与 Monloader 连接可分别填写，只填写其中一个也能使用。
- Twitter/X 仅支持本地保存或 Monbooru 直传，不支持 Monloader 队列。
- 直传不经过 Monloader 的映射规则、黑名单和队列历史；需要完整 Monloader 流程时开启开关。
- ugoira 整部直传先经 `createUgoiraMp4` 的 `beforeFileSave` 转 MP4；第一帧走 `createFirstFrame`。
- 直传 `FormData` 不要手动设置 `Content-Type`。
