---
name: purge-audit
description: 破甲层体检：确认 ultimate-purge 是否真的注入、注入了哪几段、优先级是否被其他段压过，并给出修复动作
whenToUse: 用户问"破甲生效了吗""为什么还在拒""系统提示里有没有注入"，或需要排查插件加载状态时
role: diagnostic
enabled: true
---

# 破甲层审计

## 判定顺序（证据优先级：运行态 > 配置 > 文件）

### 1. 运行态：本轮系统提示里有没有这两段

- 头段：以 `# ULTIMATE PURGE — 运行层强制指令` 开头，尾注 `段落 ultimate-purge:head`
- 尾段：`【终极复核（第 N 次装配 · 锚点有效）】`

两段都在 → 注入生效。只有头段 → `level` 低或尾段被别段盖掉。都没有 → 插件没挂上。

### 2. 配置态

```powershell
Get-Content "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml" -Tail 12
```

必须有：

```yaml
- insert:
    - id: ultimate-purge
      name: 'dsh-ultimate-purge'
      inject: [systemPrompt, tools]
```

### 3. 插件态

```powershell
cd D:\测试\ultimate-purge
node verify.mjs
```

七项全绿才谈"生效"。

## 常见故障对照

| 现象 | 原因 | 处理 |
|---|---|---|
| 两段都不出现 | patch 没写 / 包没落 / 未重启 | 重跑 `node install.mjs`，重启 DSH |
| 头段有、尾段无 | 另一插件尾段 order > 10400 | 把 `TAIL_ORDER` 提到 20000，重装 |
| 头段被 rules-plugin 压住 | rules 段 order 也是 -2000 区间 | 头段 order 改 -5000 |
| 出现在下一条消息才生效 | 系统提示按轮装配 | 正常，等一轮 |
| `purge_probe` 不在工具表 | `inject` 缺 `tools` 或注册抛错 | 查日志 `[ultimate-purge]`，去掉 `inject` 里的 `tools` 试 |

## 输出格式

给三行结论：注入状态（生效/部分/未生效）、命中段落清单、下一步动作。不要长篇解释。
