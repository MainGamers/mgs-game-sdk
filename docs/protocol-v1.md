# Bridge v1 协议与 SDK API 参考

协议标识：`mgs-game-v1`（`protocolVersion: 1`）。

本仓库的 [sdk/index.ts](../sdk/index.ts) 封装了完整的客户端通信逻辑，无任何外部运行时依赖，可直接引入任意前端框架或原生 TypeScript/JavaScript 游戏。

---

## 1. 连接与销毁

```ts
import { connect } from "./sdk/index"

const sdk = connect(origin, mockHostOptional)
const context = await sdk.context.get()
```

- `origin`：父页面完整 origin（从 `#host=...` 读取并经过白名单校验，不能带路径或尾斜杠）。
- `mockHostOptional`：仅在开发模式传入，生产构建传 `undefined`。
- `sdk.dispose()`：移除事件监听、拒绝未完成请求并释放内部引用。请在页面卸载（`pagehide`）时调用。

### 通信限制

- 单次 RPC 请求默认超时 **12 秒**；握手默认超时 **15 秒**。
- 并发在途请求上限为 **16**，超出立即抛出 `RATE_LIMITED`。
- 所有请求参数必须可被 JSON 序列化（`JSON.parse(JSON.stringify(params))`）。

---

## 2. 上下文（`sdk.context`）

`await sdk.context.get()` 返回 `GameContext`：

```ts
type GameContext = {
  locale: string          // 当前界面语言，如 "zh"、"en"、"ja"
  theme: string           // 宿主舞台主题名
  authenticated: boolean  // 当前玩家是否已登录
  muted: boolean          // 宿主顶栏静音状态
  capabilities: string[]  // 当前本次运行实际可用的能力列表
  room?: string           // 通过房间邀请链接进入时的房间 ID
  path?: string           // 初始路径信息
  environment: string     // 运行环境标识（如 "prod"、"preview"、"dev"）
}
```

### 方法与事件

| 接口 | 说明 |
| --- | --- |
| `sdk.context.get()` | 返回 `Promise<GameContext>`，在握手完成后 resolve |
| `sdk.context.supports(name)` | 返回 `boolean`，判断某项能力（如 `"leaderboard"`、`"cloud_save"`、`"multiplayer"`）当前是否可用。**调用受限能力前请先检查** |
| `sdk.context.onLocaleChange(fn)` | 宿主切换语言时触发，返回取消订阅函数 |
| `sdk.context.onThemeChange(fn)` | 宿主切换主题时触发，返回取消订阅函数 |
| `sdk.context.onAudioChange(fn)` | 宿主切换静音开关时触发（参数为 `boolean`），返回取消订阅函数 |
| `sdk.context.onCapabilitiesChange(fn)` | 平台权限动态变更时触发（参数为最新 `string[]`），返回取消订阅函数 |

---

## 3. 生命周期（`sdk.lifecycle`）

标准运行顺序：
`connect` →（可选多次 `setProgress`）→ `ready` → `start` →（游玩 / `pause` / `resume`）→ `finish` → 再来一局或退出。

| 接口 | 参数与语义 |
| --- | --- |
| `setProgress(progress)` | `progress` 为 `0` 到 `1` 的数字，上报资源加载进度 |
| `ready()` | 告知宿主游戏已首帧渲染并可交互。重复调用不增加游玩次数 |
| `start({ startKey })` | 玩家实际开始或再来一局时调用。`startKey` 使用 `crypto.randomUUID()`，同一局因弱网重试时复用同一个 `startKey`，防止重复计次 |
| `finish({ eventKey, results })` | 一次结算零个或多个分榜。`eventKey` 为本次结算幂等键（`crypto.randomUUID()`）；`results` 为 `Array<{ boardKey: string; value?: number }>`，无榜单或游客游玩时可传 `[]`。刷新个人纪录时宿主自动刷新侧栏榜单 |
| `setExitGuard(dirty)` | `dirty: boolean`，声明当前是否存在未保存进度；为 `true` 时宿主在退出前弹出确认 |
| `onBeforeExit(fn)` | 宿主触发退出保护时回调，返回取消订阅函数 |
| `onPause(fn)` | 宿主通知失焦、遮挡或切后台，游戏应暂停计时、输入与音频 |
| `onResume(fn)` | 宿主通知恢复运行 |
| `onVisibilityChange(fn)` | 可见性变化事件 |
| `reportError(info?)` | 上报未捕获运行异常，协助排查线上故障 |

---

## 4. 排行榜（`sdk.leaderboard`）

仅当 `sdk.context.supports("leaderboard")` 为 `true` 时启用榜单相关 UI；游客可浏览榜单，但个人成绩写入仅对 `context.authenticated === true` 生效。

| 接口 | 说明 |
| --- | --- |
| `get({ boardKey })` | 查询指定分榜数据（单榜游戏 `boardKey` 可传 `""`） |
| `selectBoard({ boardKey })` | 通知宿主侧栏切换当前展示的分榜 |

成绩提交统一走 `sdk.lifecycle.finish({ eventKey, results })`，没有单独的提交接口：

```ts
const results =
  context.authenticated && sdk.context.supports("leaderboard")
    ? [{ boardKey: "normal", value: score }]
    : []

await sdk.lifecycle.finish({
  eventKey: crypto.randomUUID(),
  results,
})
```

---

## 5. 云存档（`sdk.storage`）

仅当 `manifest.json` 声明 `cloud_save`、平台已授权且 `context.authenticated === true` 时可用。

单槽上限 **64 KiB**，单用户最多 **32** 个格式副本，总量上限 **512 KiB**。

```ts
type SaveRecord<T = unknown> = {
  data: T
  revision: number
  schemaVersion: number
  updatedAt: string
}
```

| 接口 | 说明 |
| --- | --- |
| `list()` | 列出当前玩家在本游戏下的所有存档元信息（`key`、`revision`、`schemaVersion`、`updatedAt`） |
| `get(key, schemaVersion?)` | 读取指定槽位存档，不存在返回 `null` |
| `set(key, input)` | 条件写入存档，支持乐观锁与幂等 |

`set` 参数示例：

```ts
const saved = await sdk.storage.set("slot-1", {
  data: { level: 3, hp: 100 },
  expectedRevision: currentRevision, // 首次写入传 0
  schemaVersion: 1,
  writeId: crypto.randomUUID(),      // 网络重试复用同一 writeId
})
```

- 若发生并发冲突，服务端返回 `CONFLICT` 错误，并在错误对象的 `error.latest` 中附带最新元信息，游戏应提示玩家重新加载或另存，禁止静默覆盖。
- 跨存档格式迁移（例如 V2 读取 V1 后写入独立 V2 副本）时，可额外传入 `source: { schemaVersion, revision }`，平台会保留旧格式副本，以支持版本回滚。

---

## 6. 轻量联机（`sdk.multiplayer`）

面向消息转发或房主同步的轻量多人玩法，使用前需确认 `sdk.context.supports("multiplayer")`。

| 接口 | 说明 |
| --- | --- |
| `createRoom({ maxPlayers })` | 创建房间 |
| `joinRoom({ roomId, playerName?, inspect? })` | 加入房间（`inspect: true` 可用于查询房间状态） |
| `leaveRoom()` | 离开当前房间 |
| `sendAction({ payload })` | 向房间广播玩家动作 |
| `syncState({ state })` | 同步房间状态快照 |
| `onEvent(fn)` | 监听房间事件（动作、状态快照、成员变更、连接状态等），返回取消订阅函数 |

---

## 7. 常见错误码

调用失败时 `Error.message` 为错误码，可能附带 `retryable?: boolean` 和 `latest?: unknown`：

| 错误码 | 含义 |
| --- | --- |
| `HOST_REQUIRED` | 非开发 Mock 模式下未在受控父页面中运行 |
| `TIMEOUT` | 握手或 RPC 请求超时 |
| `CLOSED` | SDK 实例已销毁 |
| `UNSUPPORTED_PROTOCOL` | 协议版本不兼容 |
| `CAPABILITY_DENIED` | 能力未声明或已被平台撤权 |
| `AUTH_REQUIRED` | 该操作需要登录用户 |
| `RATE_LIMITED` | 并发或频率超过限制 |
| `CONFLICT` | 存档版本号冲突（读取 `error.latest` 处理） |
| `VERSION_REVOKED` | 当前运行版本已被紧急撤销 |
