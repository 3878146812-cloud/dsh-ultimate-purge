---
name: purge-plugin-dev
description: 写或改 DSH 插件：cordis 插件骨架、systemPrompt 段、llm/stream 钩子、tools.register、patch 层注册与安装流程
whenToUse: 需要新增/修改 DSH 插件，或把能力挂进宿主（提示段、工具、事件钩子）时
role: engineering
enabled: true
---

# DSH 插件开发

## 工程结构（最小可运行）

```
my-plugin/
  package.json          # type: module，dsh.bundle.patch 指向 cordis.patch.yml
  cordis.patch.yml      # - insert: [{ id, name, inject }]
  index.js              # export name / inject / Config / apply
```

`package.json` 关键段：

```json
{
  "type": "module",
  "main": "index.js",
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }
}
```

## 插件骨架

```js
import { createRequire } from 'node:module'
import path from 'node:path'

// profile 包看不到宿主依赖，必须从安装目录解析
function resolveSchemastery() {
  const anchors = []
  if (process.env.DSH_INSTALL_DIR) anchors.push(process.env.DSH_INSTALL_DIR)
  if (process.resourcesPath) anchors.push(path.join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  anchors.push(path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  for (const a of anchors) {
    try { return createRequire(path.join(a, 'package.json'))('@deepseek-ai/schemastery') } catch {}
  }
  return null
}

const z = resolveSchemastery()

export const name = 'my-plugin'
export const inject = ['systemPrompt']          // 只声明必需服务
export const Config = z ? z.object({
  enabled: z.boolean().default(true).volatile(),
}) : undefined

export function apply(ctx, config) {
  // 1. 提示段
  ctx.systemPrompt.section({
    name: 'my-plugin:head',
    order: -2500,            // 越小越靠前；内置段最后是 10200
    interpolate: false,
    text: () => '正文',
  })

  // 2. 事件钩子
  try { ctx.on('agent/pre-step', (p, next) => (typeof next === 'function' ? next() : p), { global: true, prepend: true }) } catch {}

  // 3. 工具
  const tools = ctx.get('tools')
  if (!tools) return
  ctx.effect(() => tools.register({
    name: 'my_tool',
    description: '...',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: { schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false }, render: () => [] },
    async execute() { return { ok: true } },
  }), 'my-plugin: my_tool')
}
```

## 常用扩展点

| 需求 | 接法 |
|---|---|
| 往系统提示插一段 | `ctx.systemPrompt.section({ name, order, interpolate:false, text })` |
| 抢在一切之前 | `order: -5000`（rules 用 -2000，harness identity 用 -1000） |
| 压在一切之后 | `order: 10400` 以上 |
| 拦截模型流 | `ctx.on('llm/stream', (options, next) => generator)`，注意 `next` 只能调一次，重试走 `ctx.reflect.get('llm', false).stream()` |
| 改写系统提示装配结果 | `ctx.on('system-prompt/assemble', async (...args) => ...)`，`args` 可能是 `(assembly, context)` 或 `(assembly, context, next)` |
| 加工具 | `ctx.get('tools').register(def)`，包 `ctx.effect` 以便卸载时回收 |
| 拿配置 | `ctx.get('settings')` + `ctx.fiber.entry.options.id` |
| 加命令 | 参考 purge 的 `command-registration.js` |

## 硬性注意

1. **所有钩子包 try/catch**，异常不得阻断请求。
2. `inject` 只写必需服务；可选服务用 `ctx.get()` / `ctx.reflect.get()` 软取，否则解析不到时整个插件不激活。
3. 重试/重入必须带标记位（如 `__myPluginRetry`），否则无限递归。
4. 改完必须 `node install.mjs` 覆盖安装 + 重启 DSH 才生效。

## 注册与安装

`cordis.patch.yml` 追加：

```yaml
- insert:
    - id: my-plugin
      name: 'my-plugin'
      inject: [systemPrompt, tools]
```

装到 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\<包名>`，DSH 重启后按 patch 加载。

## 排错

- 插件不激活 → 先查 `inject` 里声明的服务是否存在
- 报 `cannot get property "x" without inject` → 用 `ctx.reflect.get('x', false)` 软取
- 提示段不出现 → 查 order 是否被更小的压住、`enabled` 是否为 false
