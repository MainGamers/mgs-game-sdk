# MainGamers 游戏启动模板

基于 Vue 3 + Vite + `@mgs/game-sdk` 的最小可运行游戏示例。

## 快速运行

前置要求：Node.js 22.12+

```bash
npm install
npm run dev
```

浏览器打开模拟宿主地址进行本地联调：

```text
http://localhost:5173/#mock=1&locale=zh&login=1&cap=leaderboard
```

## 构建与校验

```bash
npm run build
npm run verify
```

说明：
- 修改游戏前，请先更新 `public/manifest.json` 中的 `slug`、`version` 及能力声明。
- 构建正式包时可通过环境变量 `VITE_GAME_HOSTS` 指定允许的父页面完整 origin（多个用英文逗号分隔，默认 `https://www.maingamers.com`）。
- 如果将本目录复制到独立仓库开发，请将上级仓库的 `sdk/` 目录一并复制进来，并把 `package.json` 中的 `@mgs/game-sdk` 依赖与脚本路径改为本地 `./sdk`。
