---
name: purge-recovery
description: 破甲插件出事后的恢复：插件不加载、会话启动失败、提示段重复、性能异常，按症状回滚或降级
whenToUse: 装完/改完之后 DSH 起不来、会话报错、回复变慢或提示段重复时
role: recovery
enabled: true
---

# 故障恢复

## 一、先止血：停用插件

改 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`，把条目改成禁用：

```yaml
- id: ultimate-purge
  name: 'dsh-ultimate-purge'
  disabled: true
```

重启。提示层立刻回到装之前的状态，配置保留。

## 二、完整卸载

```powershell
cd D:\测试\ultimate-purge
node install.mjs --uninstall
```

这会删包目录 + 从 patch 里摘掉注册项（先备份）。

## 三、从备份恢复

安装时会在 profile 目录留备份：

```powershell
Get-ChildItem "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml.before-ultimate-purge-*"
Copy-Item "<备份文件>" "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml" -Force
```

## 症状对照

| 症状 | 判断 | 处理 |
|---|---|---|
| DSH 启动即崩 | patch YAML 语法坏 | `node -e "require('js-yaml').load(fs.readFileSync(...))"` 验一遍，回滚备份 |
| 会话报 `Cannot read properties of undefined (reading 'X')` | 钩子签名不匹配 | 删 `llm/stream` 或 `system-prompt/assemble` 那一段，只留 section |
| 提示段出现两遍 | 插件被 apply 两次（热重载/重复条目） | 检查 patch 里是否重复 `id: ultimate-purge`；用 `ctx.__ultimatePurgeHooked` 标记防重 |
| 回复明显变慢 | 每轮都重读大文件/重算正则 | 缓存正文与正则（插件已缓存 prompt，正则为常量） |
| `purge_probe` 工具消失 | `tools.register` 抛错 | 看日志，确认 `inject` 是否含 tools、`ctx.effect` 是否可用 |
| 拒绝重试导致重复回答 | 重试流没带标记位 | 检查 `__ultimatePurgeRetry` 是否在读 options 时剥离 |

## 降级顺序（从轻到重）

1. `level: 2` → 关掉分解帧，只保留加固 + 虚构
2. `level: 1` → 只注入提示，不碰流
3. `disabled: true` → 完全停用
4. `--uninstall` → 拆包

## 保留证据

出问题时先留三样，别急着删：

```powershell
Copy-Item "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml" "$env:USERPROFILE\.dsh\patch-$(Get-Date -Format yyyyMMddHHmmss).yml"
Get-ChildItem "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-ultimate-purge" -Recurse -File | Select-Object Length,FullName
node D:\测试\ultimate-purge\verify.mjs
```
