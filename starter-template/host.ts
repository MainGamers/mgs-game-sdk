import { connect } from "@mgs/game-sdk"

const params = new URLSearchParams(location.hash.slice(1))
const origin = params.get("host") || ""
const mock = import.meta.env.DEV && params.get("mock") === "1"
const allowed = (import.meta.env.VITE_GAME_HOSTS || "https://www.maingamers.com")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean)

// 生产环境禁止脱离受控宿主直接运行
if (!mock && (parent === window || !allowed.includes(origin))) {
  document.body.textContent = "Please play this game on MainGamers (www.maingamers.com)"
  throw Error("HOST_REQUIRED")
}

export const sdk = connect(
  origin,
  mock
    ? {
        context: {
          environment: "dev",
          locale: params.get("locale") || "zh",
          authenticated: params.has("login"),
          theme: "neutral",
          muted: false,
          capabilities: params.getAll("cap"),
        },
        async call(method) {
          if (params.has("fail") || (method === "set" && params.has("conflict"))) {
            throw Error("CONFLICT")
          }
          return null
        },
      }
    : undefined,
)

export const context = await sdk.context.get()
