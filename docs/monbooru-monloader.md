# Monbooru / Monloader

本文是 Monbooru、Monloader 服务、配置与接口的唯一真相。UI 与下载路由见 `docs/save-to.md`。

## 服务

| 服务 | 作用 | 默认端口 | 官方项目 |
|---|---|---:|---|
| Monbooru | 图库本体，REST API `/api/v1/*`，Bearer token（`read`/`write`/`delete`） | 8455 | <https://github.com/monbooru/monbooru> |
| Monloader | 下载/入库器，自带 WebUI 与队列，调用 gallery-dl 并向 Monbooru 推送 | 8456 | <https://github.com/monbooru/monloader> |

- Monloader 通过配对 token 连接 Monbooru；Pixiv 抓取还需要 gallery-dl 的 Pixiv OAuth `refresh-token`。
- 插件直传 Monbooru 需要 `read` + `write` token；调用 Monloader 队列需要其 `read` + `write` token。
- 当前部署：
  - Monbooru：`http://127.0.0.1:8455` / `http://192.168.0.100:8455`
  - Monloader：`http://127.0.0.1:8456` / `http://192.168.0.100:8456`
  - 目录：`I:\projects\monbooru`
  - 敏感凭据：`I:\projects\monbooru\monloader-credentials.txt`（勿提交）
  - 启停：`start-all.bat`、`stop-all.bat`、`restart-all.bat`、`status-all.bat`

## 插件配置（`monloaderSetting`）

持久化 key：`pvd-monloader-setting`；优先 `GM_getValue/GM_setValue`，回退 localStorage。

| 字段 | 说明 |
|---|---|
| `monbooruEnabled` | 是否启用 Monbooru 直传，默认 `true` |
| `monbooruBaseUrl` | Monbooru 直传地址 |
| `monbooruToken` | Monbooru API token（`read`+`write`） |
| `monbooruGallery` | Monbooru 直传图库；留空用默认图库 |
| `monbooruFolderTemplate` | Monbooru 直传子目录模板，默认 `{platform}/{artist}` |
| `monloaderEnabled` | 是否启用 Monloader 连接，默认 `false` |
| `baseUrl` | Monloader 地址 |
| `token` | Monloader API token（`read`+`write`） |
| `monloaderGallery` | Monloader 图库；留空用默认图库 |
| `monloaderFolderTemplate` | Monloader 子目录模板，默认 `{platform}/{artist}` |

- 地址支持不带协议输入，自动补 `http://`；支持局域网地址。
- 目录模板支持 `{platform}`、`{id}`、`{artist}`、`{artistID}`、`{title}`、`{tags}`、`{date}` / `{date(format)}`；`{platform}` 按当前站点解析为 `pixiv` / `twitter`，用户修改后的模板原样保留。
- Monbooru 直传与 Monloader 连接可分别填写，两者互不依赖；对应开关至少启用一个（UI 禁止取消最后一个已启用开关）。
- 两者图库（`monbooruGallery` / `monloaderGallery`）与目录模板分别配置，互不影响。
- `monbooruEnabled && monbooruBaseUrl && monbooruToken` 三者齐全时优先使用 Monbooru 直传；仅当未走直传且 `monloaderEnabled && baseUrl && token` 三者齐全时才使用 Monloader 队列。

## 接口

### Monbooru

| 方法 | 路径 | 权限 | 用途 |
|---|---|---|---|
| GET | `/health` | 无 | 健康检查/版本 |
| GET | `/api/v1/galleries` | read | 图库列表 |
| POST | `/api/v1/images?gallery=<name>` | write | multipart 上传 |

上传字段：`file`、`tags`（JSON 数组字符串）、`folder`、`source`、`post_id`、`url`、`via`、`commentary`（可选）、`autotag`（可选）。
响应：`201` 新建；`200` 文件 SHA 重复并合并标签/来源（按成功处理）。
- Pixiv：`source=pixiv`，`url` 为作品链接。
- Twitter/X：`source=twitter`，`url` 为推文链接（仅本地 / Monbooru 直传，不使用 Monloader 队列）。

### Monloader

| 方法 | 路径 | 权限 | 用途 |
|---|---|---|---|
| GET | `/health` | 无 | 健康检查/版本/gallery-dl 版本 |
| GET | `/api/v1/galleries` | read | 已配对 Monbooru 的图库列表 |
| POST | `/api/v1/queue` | write | 作品 URL 入队 |

入队 body：

```json
{
  "url": "https://www.pixiv.net/artworks/<id>",
  "options": {
    "gallery": "gallery_st",
    "folder": "pixiv/artist",
    "via": "pic-viewer-downloader",
    "max_items": 1
  }
}
```

- `max_items` 省略/0：整部作品；正整数：只取从第 1 项开始的前 N 项。
- `folder` 必须相对路径，不能以 `/` 开头或含 `..`。
- `via` 用于标记调用来源。

## 网络与安全

- 插件使用 `GM_xmlhttpRequest`，不受页面混合内容/CORS 限制；用户脚本 `@connect *` 支持任意局域网地址。
- 其他局域网设备访问需在 Windows 防火墙放行 TCP 8455/8456。
- Monloader 仅适合受信任局域网，不要直接暴露公网；令牌不要写入源码或文档。

## 故障排查

| 现象 | 原因/处理 |
|---|---|
| `auth_required: Run gallery-dl oauth:pixiv to get one.` | Monloader 缺少 Pixiv `refresh-token`；用 gallery-dl 完成 OAuth 后写入 Monloader `Settings → Sites → pixiv` 私有选项并重启 |
| Monbooru“API 令牌无效”/401 | 重新创建 token |
| `insufficient_scope`/403 | 补足 `read`+`write` |
| `api_disabled` | 服务尚未创建任何 API token |
| `monbooru_unconfigured` / `monbooru_paused` | Monloader 未配对 Monbooru 或配对已暂停 |
| 连接失败/超时 | 检查地址、进程、防火墙；先测两边 `/health` |
| 上传返回 200 | SHA 重复并已合并，不是失败 |
