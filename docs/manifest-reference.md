# `manifest.json` 字段规范

每个游戏包根目录（即构建输出目录 `dist/manifest.json`）必须包含一份符合 [manifest-v1.schema.json](../sdk/manifest-v1.schema.json) 的 `manifest.json`，文件大小不超过 64 KiB，且不允许包含未定义的额外字段（`additionalProperties: false`）。

---

## 完整示例

```json
{
  "schemaVersion": 1,
  "protocolVersion": 1,
  "slug": "orbit-tap",
  "version": "1.0.0",
  "sdkVersion": "1.0.0",
  "entry": "index.html",
  "orientation": "landscape",
  "aspectRatio": "16/9",
  "defaultLocale": "zh",
  "i18n": ["zh", "en"],
  "capabilities": {
    "required": [],
    "optional": ["leaderboard", "cloud_save"]
  },
  "browserFeatures": ["fullscreen"],
  "saveSchemaVersion": 1,
  "readableSaveVersions": [1]
}
```

---

## 字段说明

| 字段 | 必填 | 类型 / 约束 | 说明 |
| --- | --- | --- | --- |
| `schemaVersion` | 是 | 常量 `1` | 清单格式版本 |
| `protocolVersion` | 是 | 常量 `1` | 通信协议主版本（对应 `mgs-game-v1`） |
| `slug` | 是 | `/^[a-z0-9-]{2,100}$/` | 游戏唯一标识，与主站路径 `/play/{slug}` 对应，上架后不可更改 |
| `version` | 是 | `/^\d+\.\d+\.\d+$/` | 游戏发行版本号（SemVer），每次重新打包提交都必须递增 |
| `sdkVersion` | 是 | `/^\d+\.\d+\.\d+$/` | 当前构建使用的 SDK 版本 |
| `entry` | 是 | 合法相对路径且以 `.html` 结尾 | 包内入口 HTML 文件，通常为 `"index.html"` |
| `orientation` | 是 | `"any"` \| `"portrait"` \| `"landscape"` | 推荐屏幕方向，方向不符时宿主向移动端玩家给出旋转提示 |
| `aspectRatio` | 否 | `/^[1-9]\d{0,3}\/[1-9]\d{0,3}$/` | 推荐舞台宽高比，如 `"16/9"`、`"4/3"`、`"9/16"` |
| `defaultLocale` | 是 | 非空字符串 | 游戏内缺译时的回退语言，**必须出现在 `i18n` 数组中** |
| `i18n` | 是 | 非空去重数组，每项 `/^[a-zA-Z-]{2,12}$/` | 游戏内已实现的语言代码列表（如 `["zh", "en", "ja"]`） |
| `capabilities` | 是 | `{ required: string[], optional: string[] }` | 声明所需平台能力，可选值：`leaderboard`、`cloud_save`、`multiplayer`，两个数组合并后不能重复 |
| `browserFeatures` | 是 | 去重数组 | 声明需要的浏览器特性，可选值：`fullscreen`、`gamepad`、`autoplay`、`pointer-lock`、`wasm` |
| `saveSchemaVersion` | 条件必填 | 正整数（`1 ~ 2147483647`） | 仅在声明 `cloud_save` 时必填，当前版本写入云存档使用的格式版本号 |
| `readableSaveVersions` | 条件必填 | 去重正整数数组 | 仅在声明 `cloud_save` 时必填，当前版本能够读取的存档格式版本号列表，必须包含 `saveSchemaVersion` |

---

## 常见校验错误排查

1. **未声明 `cloud_save` 却填写了 `saveSchemaVersion`**
   只要 `capabilities.required` 和 `capabilities.optional` 中都不含 `"cloud_save"`，就必须省略 `saveSchemaVersion` 和 `readableSaveVersions`。
2. **`defaultLocale` 不在 `i18n` 中**
   例如 `defaultLocale: "zh"`，则 `i18n` 至少包含 `"zh"`。
3. **能力在 `required` 和 `optional` 中重复出现**
   每项能力只能放进其中一个数组。若你的游戏在无榜单或游客状态下依然可正常游玩，请放进 `optional` 而不是 `required`。
4. **修改内容后忘记递增 `version`**
   同一游戏不允许用不同包内容覆盖已有 `version`，每次发版请递增版本号。
