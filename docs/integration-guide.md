# MainGamers 游戏集成指南

本文介绍如何将任意 HTML5 / Web 游戏改造或新建为符合 MainGamers 平台规范的独立游戏包，并在本地完成联调与校验。

---

## 1. 运行环境与沙箱约束

你的游戏会被托管在独立跨站资源域下的版本子路径中，并由 MainGamers 主站通过跨源 `iframe` 加载。

### 1.1 iframe 权限与 CSP

- iframe 基线沙箱为 `sandbox="allow-scripts allow-same-origin"`，附加 `referrerpolicy="no-referrer"`。
- 平台响应头默认施加严格 CSP：

```http
Content-Security-Policy: default-src 'none'; frame-ancestors <host>; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; worker-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

这意味着：
1. **禁止加载外部 CDN 脚本、字体、图片、音频或第三方统计/广告代码**。所有资源必须随包打包。
2. **禁止内联 `<script>` 和内联 `<style>`**（Vite/Webpack 构建出的外置 JS/CSS 均符合要求）。
3. **WebAssembly**：如引擎依赖 WASM（如 Godot、Unity WebGL、Cocos 或物理引擎），请在 `manifest.json` 的 `browserFeatures` 中声明 `"wasm"`，平台会自动在 `script-src` 中放行 `'wasm-unsafe-eval'`。
4. **浏览器特性**：全屏（`fullscreen`）、手柄（`gamepad`）、自动播放（`autoplay`）、鼠标锁定（`pointer-lock`）需在 `browserFeatures` 中声明，宿主按权限策略放行。
5. **禁止注册 Service Worker**，禁止顶层页面跳转和弹窗。

### 1.2 纯相对路径约束

游戏包在正式环境和预览环境均挂载在**动态子路径**下，禁止假设自身位于域名根目录：

- 构建工具必须设置相对基路径（例如 Vite 的 `base: "./"`）。
- HTML、CSS、动态 `import()` 中禁止出现以 `/` 开头的绝对路径或 `http(s)://` 外链。
- 禁止使用依赖服务端回退的 History API 路由（如需多视图，请使用内存状态或 Hash）。
- 建议将 `assetsInlineLimit` 设为 `0` 或合理较小值，保证资源按常规文件打包。

---

## 2. 打包与文件限制

使用本仓库提供的 `sdk/pack.mjs` 从构建产物目录（默认 `dist/`）生成 `game.zip`。

| 规则项 | 默认限制 |
| --- | --- |
| 压缩包格式 | 无目录条目、无数据描述符的单卷 ZIP（推荐直接用 `sdk/pack.mjs` 生成） |
| 压缩后体积 | ≤ 30 MiB（大型素材/剧情游戏可在提交审核时申请放宽） |
| 展开后总体积 | ≤ 60 MiB |
| 文件总数 | ≤ 500 个 |
| 路径规范 | 长度 ≤ 200 字符，目录深度 ≤ 10，仅允许字母、数字、`_`、`-`、`.`、`/`，禁止大小写冲突 |
| 允许的扩展名 | `html` `js` `mjs` `css` `json` `wasm` `png` `jpg` `jpeg` `webp` `gif` `mp3` `ogg` `wav` `woff2` `ttf` `glb` `gltf` `bin` |
| 禁止内容 | 嵌套 ZIP、符号链接、`navigator.serviceWorker.register(...)`、缺失引用文件 |

打包完成后，务必运行本地自检：

```bash
node path/to/sdk/verify.mjs ./game.zip
```

---

## 3. 宿主握手与生产环境校验

正式包必须通过父页面握手才能运行，**禁止在生产包里检测到 `window.parent === window` 时自动假装成功**：

1. 宿主在挂载 iframe 时，通过 URL Hash 传入父页来源，例如 `#host=https://www.maingamers.com`。
2. 游戏读取 `host` 参数，核对是否在允许的父源白名单（`VITE_GAME_HOSTS`，默认 `https://www.maingamers.com`，多个源用英文逗号分隔）中。
3. 校验不通过且非开发模式 MockHost 时，展示友好提示（如引导玩家前往 `www.maingamers.com` 游玩）并中止初始化。
4. 校验通过后调用 `connect(origin)` 完成握手，挂载画面并在首帧可交互后调用 `await sdk.lifecycle.ready()`。

超时说明：
- 握手阶段超过 15 秒未收到宿主 `welcome` 会抛出 `TIMEOUT`。
- 加载耗时较长的游戏，建议在资源加载过程中持续调用 `sdk.lifecycle.setProgress(0..1)`，避免被宿主判定为加载停滞。

---

## 4. 本地调试（MockHost）

在 `npm run dev` 开发模式下，通过 URL Hash 启用模拟宿主，无需启动主站即可联调所有状态：

```text
http://localhost:5173/#mock=1&locale=zh&login=1&cap=leaderboard&cap=cloud_save
```

支持的 Hash 参数：

| 参数 | 说明 |
| --- | --- |
| `mock=1` | 启用 MockHost（仅 `import.meta.env.DEV` 生效） |
| `locale=zh` | 初始语言代码（如 `zh`、`en`、`ja`） |
| `login=1` | 模拟已登录玩家；不传则模拟游客 |
| `cap=<name>` | 模拟平台已授权的能力（`leaderboard` / `cloud_save` / `multiplayer`），可重复传入 |
| `fail=1` | 模拟宿主 RPC 调用失败，用于测试降级与重试逻辑 |
| `conflict=1` | 模拟云存档写入 `CONFLICT` 冲突，用于测试冲突处理 |

---

## 5. 体验与移动端适配建议

- **响应式与安全区**：舞台容器按 `manifest.json` 的 `orientation` 和 `aspectRatio` 适配，移动端注意预留安全区与触控热区，避免页面滚动误触（可设置 `touch-action: none`）。
- **静音联动**：启动时读取 `context.muted`，并监听 `sdk.context.onAudioChange(muted => ...)` 实时静音或恢复音频；音频上下文（`AudioContext`）应在玩家首次交互后解锁。
- **暂停与恢复**：监听 `sdk.lifecycle.onPause` 和 `sdk.lifecycle.onResume`，暂停时停止游戏主循环计时、锁定输入并暂停音频；若玩家手动点了游戏内暂停，宿主恢复时不要强制继续。
- **退出保护**：对局开始或存在未保存进度时调用 `sdk.lifecycle.setExitGuard(true)`，结算完成或保存完毕后调用 `sdk.lifecycle.setExitGuard(false)`。
- **资源清理**：在 `pagehide` 或组件卸载时取消 `requestAnimationFrame`、关闭 `AudioContext`、解绑事件并调用 `sdk.dispose()`。
