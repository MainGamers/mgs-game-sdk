import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { open } from "node:fs/promises"
import { posix } from "node:path"
import { Readable } from "node:stream"
import { crc32, createInflateRaw } from "node:zlib"

// 本地零依赖校验脚本，与 MainGamers 平台入库校验规则保持一致。
const LIMITS = {
  compressed: Number(process.env.GAME_LIMIT_MIB || 30) * 1024 ** 2,
  expanded: Number(process.env.GAME_EXPANDED_LIMIT_MIB || 60) * 1024 ** 2,
  files: 500,
}

const ALLOWED_EXTS = new Set([
  "html",
  "js",
  "mjs",
  "css",
  "json",
  "wasm",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "mp3",
  "ogg",
  "wav",
  "woff2",
  "ttf",
  "glb",
  "gltf",
  "bin",
])

const CAPABILITIES = new Set(["leaderboard", "cloud_save", "multiplayer"])
const BROWSER_FEATURES = new Set(["fullscreen", "gamepad", "autoplay", "pointer-lock", "wasm"])
const ORIENTATIONS = new Set(["any", "portrait", "landscape"])

function fail(message) {
  throw new Error(message)
}

function assert(ok, message) {
  if (!ok) fail(message)
}

function pathOK(name) {
  if (name.length > 200) return false
  const parts = name.split("/")
  if (parts.length > 10) return false
  if (!parts.every((s) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(s) && !s.endsWith("."))) return false
  return ALLOWED_EXTS.has(posix.extname(name).slice(1))
}

function isPositiveInt32(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647
}

function validateManifest(m) {
  assert(m && typeof m === "object" && !Array.isArray(m), "manifest.json 必须是 JSON 对象")
  const allowedKeys = new Set([
    "schemaVersion",
    "protocolVersion",
    "slug",
    "version",
    "sdkVersion",
    "entry",
    "orientation",
    "aspectRatio",
    "defaultLocale",
    "i18n",
    "capabilities",
    "browserFeatures",
    "saveSchemaVersion",
    "readableSaveVersions",
  ])
  for (const key of Object.keys(m)) {
    assert(allowedKeys.has(key), `manifest.json 包含未知字段: ${key}`)
  }
  assert(m.schemaVersion === 1, "manifest.schemaVersion 必须为 1")
  assert(m.protocolVersion === 1, "manifest.protocolVersion 必须为 1")
  assert(typeof m.slug === "string" && /^[a-z0-9-]{2,100}$/.test(m.slug), "manifest.slug 格式不合法")
  assert(typeof m.version === "string" && /^\d+\.\d+\.\d+$/.test(m.version), "manifest.version 必须为 x.y.z")
  assert(typeof m.sdkVersion === "string" && /^\d+\.\d+\.\d+$/.test(m.sdkVersion), "manifest.sdkVersion 必须为 x.y.z")
  assert(typeof m.entry === "string" && m.entry.endsWith(".html") && pathOK(m.entry), "manifest.entry 必须是合法的 HTML 相对路径")
  assert(ORIENTATIONS.has(m.orientation), "manifest.orientation 仅支持 any | portrait | landscape")
  if (m.aspectRatio !== undefined) {
    assert(
      typeof m.aspectRatio === "string" && /^[1-9]\d{0,3}\/[1-9]\d{0,3}$/.test(m.aspectRatio),
      "manifest.aspectRatio 格式应为 宽/高 正整数（如 16/9）",
    )
  }
  assert(typeof m.defaultLocale === "string" && m.defaultLocale.length > 0, "manifest.defaultLocale 不能为空")
  assert(
    Array.isArray(m.i18n) &&
      m.i18n.length >= 1 &&
      m.i18n.every((code) => typeof code === "string" && /^[a-zA-Z-]{2,12}$/.test(code)),
    "manifest.i18n 必须是非空语言代码数组",
  )
  assert(m.i18n.includes(m.defaultLocale), "manifest.i18n 必须包含 defaultLocale")
  assert(new Set(m.i18n).size === m.i18n.length, "manifest.i18n 不能有重复项")

  assert(
    m.capabilities &&
      typeof m.capabilities === "object" &&
      !Array.isArray(m.capabilities) &&
      Object.keys(m.capabilities).every((k) => k === "required" || k === "optional") &&
      Array.isArray(m.capabilities.required) &&
      Array.isArray(m.capabilities.optional),
    "manifest.capabilities 必须包含 required 和 optional 数组",
  )
  const allCaps = [...m.capabilities.required, ...m.capabilities.optional]
  assert(allCaps.every((c) => CAPABILITIES.has(c)), "manifest.capabilities 包含未知能力")
  assert(new Set(allCaps).size === allCaps.length, "manifest.capabilities 不能重复声明同一能力")

  assert(
    Array.isArray(m.browserFeatures) && m.browserFeatures.every((f) => BROWSER_FEATURES.has(f)),
    "manifest.browserFeatures 包含未知项",
  )
  assert(new Set(m.browserFeatures).size === m.browserFeatures.length, "manifest.browserFeatures 不能重复")

  if (allCaps.includes("cloud_save")) {
    assert(isPositiveInt32(m.saveSchemaVersion), "声明 cloud_save 时必须提供正整数 saveSchemaVersion")
    assert(
      Array.isArray(m.readableSaveVersions) &&
        m.readableSaveVersions.every(isPositiveInt32) &&
        new Set(m.readableSaveVersions).size === m.readableSaveVersions.length &&
        m.readableSaveVersions.includes(m.saveSchemaVersion),
      "声明 cloud_save 时 readableSaveVersions 必须包含 saveSchemaVersion 且无重复",
    )
  } else {
    assert(
      m.saveSchemaVersion === undefined && m.readableSaveVersions === undefined,
      "未声明 cloud_save 时禁止填写 saveSchemaVersion 或 readableSaveVersions",
    )
  }
}

async function verifyZip(filePath) {
  const fd = await open(filePath, "r")
  const deadline = Date.now() + 90000
  async function readAt(offset, size) {
    assert(offset >= 0 && size >= 0 && size <= LIMITS.compressed, "ZIP 偏移量或长度越界")
    const buf = Buffer.alloc(size)
    const { bytesRead } = await fd.read(buf, 0, size, offset)
    assert(bytesRead === size, "ZIP 文件截断或读取失败")
    return buf
  }

  try {
    const stat = await fd.stat()
    assert(stat.size >= 22 && stat.size <= LIMITS.compressed, `压缩包大小超限: ${stat.size} bytes`)
    const end = await readAt(stat.size - 22, 22)
    const count = end.readUInt16LE(10)
    const start = end.readUInt32LE(16)
    assert(
      end.readUInt32LE(0) === 0x06054b50 &&
        end.readUInt32LE(4) === 0 &&
        count === end.readUInt16LE(8) &&
        count > 0 &&
        count <= LIMITS.files &&
        start + end.readUInt32LE(12) === stat.size - 22,
      `ZIP 中心目录不合法或文件数超限（count=${count}，上限=${LIMITS.files}）`,
    )

    let cursor = start
    let totalExpanded = 0
    let offset = 0
    const seenLower = new Set()
    const files = []
    const refs = []
    let manifestInfo

    for (let i = 0; i < count; i++) {
      const c = await readAt(cursor, 46)
      const flags = c.readUInt16LE(8)
      const method = c.readUInt16LE(10)
      const compressedSize = c.readUInt32LE(20)
      const rawSize = c.readUInt32LE(24)
      const nameLen = c.readUInt16LE(28)
      const kind = (c.readUInt32LE(38) >>> 16) & 0xf000
      assert(Date.now() < deadline, "校验超时")
      assert(
        c.readUInt32LE(0) === 0x02014b50 &&
          (method === 0 || method === 8) &&
          (flags & ~0x800) === 0 &&
          (kind === 0 || kind === 0x8000) &&
          (c.readUInt32LE(38) & 16) === 0 &&
          nameLen <= 200,
        "检测到不支持的 ZIP 条目（请使用 sdk/pack.mjs 生成无目录条目、无数据描述符的单卷 ZIP）",
      )

      const name = (await readAt(cursor + 46, nameLen)).toString("utf8")
      assert(pathOK(name), `非法文件路径或不允许的扩展名: ${name}`)
      assert(!seenLower.has(name.toLowerCase()), `存在重复或大小写冲突路径: ${name}`)
      seenLower.add(name.toLowerCase())

      cursor += 46 + nameLen + c.readUInt16LE(30) + c.readUInt16LE(32)
      assert(offset === c.readUInt32LE(42), `ZIP 条目偏移量不连续: ${name}`)
      assert(rawSize <= Math.max(1024, compressedSize * 150), `异常压缩比: ${name}`)
      totalExpanded += rawSize
      assert(totalExpanded <= LIMITS.expanded, `展开总大小超过限制: ${totalExpanded} bytes`)

      const local = await readAt(offset, 30)
      assert(
        local.readUInt32LE(0) === 0x04034b50 &&
          local.subarray(6, 28).equals(c.subarray(8, 30)) &&
          (await readAt(offset + 30, nameLen)).toString("utf8") === name,
        `ZIP 本地头与中心目录不一致: ${name}`,
      )

      offset += 30 + nameLen + local.readUInt16LE(28)
      assert(offset + compressedSize <= start, `ZIP 数据越界: ${name}`)

      const stream = compressedSize
        ? createReadStream(filePath, { start: offset, end: offset + compressedSize - 1 })
        : Readable.from([])
      const body = Buffer.alloc(rawSize)
      let used = 0
      for await (const chunk of method === 8 ? stream.pipe(createInflateRaw()) : stream) {
        assert(used + chunk.length <= rawSize && Date.now() < deadline, `解压长度超限: ${name}`)
        body.set(chunk, used)
        used += chunk.length
      }
      assert(used === rawSize && crc32(body) === c.readUInt32LE(16), `CRC32 校验失败: ${name}`)
      assert(body.subarray(0, 4).toString("hex") !== "504b0304", `禁止嵌套 ZIP 文件: ${name}`)
      offset += compressedSize

      if (name === "manifest.json") {
        assert(rawSize <= 65536, "manifest.json 超过 64 KiB")
        manifestInfo = JSON.parse(body.toString("utf8"))
        validateManifest(manifestInfo)
      }

      if (/\.(html|css|m?js)$/.test(name)) {
        const text = body.toString("utf8")
        assert(!/navigator\.serviceWorker\.register\s*\(/.test(text), `禁止注册 Service Worker: ${name}`)
        const pattern = name.endsWith(".html")
          ? /<(?:script|link|img|source|audio|video)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi
          : name.endsWith(".css")
            ? /url\(\s*["']?([^"')\s]+)/gi
            : /\bimport\s*\(\s*["']([^"']+)["']/g
        for (const match of text.matchAll(pattern)) {
          const url = match[1]
          if (/^(data:|#)/.test(url)) continue
          assert(!/^(\/|[a-z]+:)/i.test(url), `禁止绝对路径或外链引用 (${name} -> ${url})`)
          refs.push({ from: name, target: posix.join(posix.dirname(name), url.split(/[?#]/)[0]) })
        }
      }

      files.push({
        path: name,
        size: rawSize,
        sha256: createHash("sha256").update(body).digest("hex"),
      })
    }

    assert(manifestInfo, "缺少根目录 manifest.json")
    assert(cursor === stat.size - 22 && offset === start, "ZIP 尾部存在未识别数据")

    const fileSet = new Set(files.map((f) => f.path))
    assert(fileSet.has(manifestInfo.entry), `找不到入口文件: ${manifestInfo.entry}`)
    for (const ref of refs) {
      assert(fileSet.has(ref.target), `缺少被引用资源: ${ref.from} -> ${ref.target}`)
    }

    return { manifest: manifestInfo, files, compressedSize: stat.size, expandedSize: totalExpanded }
  } finally {
    await fd.close()
  }
}

const target = process.argv[2] || "game.zip"
try {
  const result = await verifyZip(target)
  console.log("✔ 校验通过")
  console.log(`  slug: ${result.manifest.slug}  version: ${result.manifest.version}  entry: ${result.manifest.entry}`)
  console.log(
    `  files: ${result.files.length}  compressed: ${(result.compressedSize / 1024).toFixed(1)} KiB  expanded: ${(result.expandedSize / 1024).toFixed(1)} KiB`,
  )
} catch (error) {
  console.error(`✖ 校验失败: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
