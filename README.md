# MainGamers Game Developer Kit (`@mgs/game-sdk`)

MainGamers 小游戏平台的官方集成指南、客户端 SDK（`mgs-game-v1` 协议）、打包与本地自检工具，以及最小可运行模板。

如果你是游戏开发者，希望将自己的 HTML5 / Web 游戏集成并发布到 MainGamers，请从本仓库开始。

> English summary: Official integration guide, Bridge v1 SDK (`mgs-game-v1`), package builder & validator, and minimal starter template for publishing HTML5/Web games on MainGamers.

---

## 运行模型概览

MainGamers 主站负责账号、游戏详情页、SEO、导航、排行榜展示、评论与云存档存储；游戏本身作为独立的静态 Web 包，运行在跨源隔离的 `iframe` 沙箱中，通过 `postMessage`（`mgs-game-v1` 协议）与主站宿主通信。

```text
开发者独立仓库
  └─ 构建纯静态资源 (dist/) + manifest.json
       └─ 打包为规范单卷 ZIP (game.zip)
            └─ 本地自检 (verify.mjs) + MockHost 联调
                 └─ 提交审核并上架至 MainGamers
                      └─ 玩家在跨源 iframe 中游玩 ⇄ SDK Bridge ⇄ 主站平台能力
```

### 平台支持与限制一览

| 维度 | 说明 |
| --- | --- |
| 运行形态 | 纯前端 HTML5 静态包（支持 Canvas / WebGL / SVG / Vue / React / 原生 JS / Godot / Phaser 等） |
| 平台能力 | 生命周期、游玩计数、动态多榜排行榜、版本化云存档、轻量房间联机、宿主静音/语言/主题联动 |
| 默认包体配额 | 压缩后 ≤ 30 MiB，展开后 ≤ 60 MiB，文件数 ≤ 500（大型剧情/素材类项目可在审核时申请提高配额） |
| 网络与安全限制 | 严格 CSP（默认仅允许同源静态资源，禁止外链脚本/接口、禁止 Service Worker、禁止顶层跳转） |
| WebAssembly | 支持，需在 `manifest.json` 的 `browserFeatures` 中显式声明 `"wasm"` |
| 暂不支持 | 服务端插件、依赖自定义独立游戏后端服务器的项目、未开源闭源包的自助直接上传 |

---

## 仓库目录结构

```text
mgs-game-sdk/
├── sdk/
│   ├── index.ts                 # Bridge v1 客户端 SDK 源码（TypeScript）
│   ├── manifest-v1.schema.json  # manifest.json JSON Schema 校验规则
│   ├── pack.mjs                 # 确定性单卷 ZIP 打包脚本（零依赖）
│   └── verify.mjs               # 本地合规自检脚本（零依赖，对齐平台校验规则）
├── docs/
│   ├── integration-guide.md     # 完整集成指南（沙箱、CSP、调试、构建、适配）
│   ├── protocol-v1.md           # mgs-game-v1 协议与 SDK API 参考
│   ├── manifest-reference.md    # manifest.json 字段规范与能力声明
│   └── submission-checklist.md  # 投稿提交清单与审核标准
└── starter-template/            # 可直接复制起步的最小可运行游戏模板
```

---

## 5 分钟快速开始

前置要求：**Node.js 22.12+**

1. 复制 `starter-template/` 为你的新游戏目录，安装依赖：

```bash
cp -r starter-template my-awesome-game
cd my-awesome-game
npm install
```

2. 启动开发服务器，并通过 URL Hash 开启内置 MockHost 本地联调：

```bash
npm run dev
```

在浏览器打开：

```text
http://localhost:5173/#mock=1&locale=zh&login=1&cap=leaderboard
```

MockHost 支持通过 Hash 参数模拟不同运行环境（仅开发模式生效）：
- `mock=1`：开启模拟宿主
- `locale=zh` / `en` / `ja`：模拟当前语言
- `login=1`：模拟已登录用户（不传则为游客）
- `cap=leaderboard&cap=cloud_save&cap=multiplayer`：模拟平台已授予的能力（可重复传多个）
- `fail=1`：模拟宿主接口异常
- `conflict=1`：模拟云存档写入版本冲突

3. 构建并本地校验游戏包：

```bash
npm run build
node ../sdk/verify.mjs ./game.zip
```

当终端输出校验通过及文件统计时，说明你的游戏包结构、清单与资源引用均已符合平台规范。

---

## 文档导航

- [完整集成指南](docs/integration-guide.md)：沙箱规则、CSP、相对路径、MockHost 调试、构建与移动端适配
- [SDK 与协议参考（v1）](docs/protocol-v1.md)：握手流程、生命周期、排行榜、云存档、联机 API 与错误码
- [manifest.json 规范](docs/manifest-reference.md)：全部字段约束、能力声明与存档版本迁移
- [提交与审核清单](docs/submission-checklist.md)：如何向 MainGamers 提交游戏、开源要求与上架前核对项

---

## 如何向 MainGamers 提交游戏

当前阶段平台**尚未开放外部开发者自助上传后台**，采取**开源代码审核 + 站方构建/上架**的合作模式：

1. 将你的游戏按本仓库规范完成接入，并通过 `verify.mjs` 本地校验。
2. 确认代码开源协议清晰，且不包含外部追踪脚本、广告 SDK 或未经授权的版权素材。
3. 准备好 [提交清单](docs/submission-checklist.md) 中的信息（仓库地址、游戏简介、榜单/存档需求、试玩说明）后，通过 MainGamers 官方渠道提交收录申请。

---

## 开源协议

本仓库代码与文档基于 [MIT License](LICENSE) 开源。
