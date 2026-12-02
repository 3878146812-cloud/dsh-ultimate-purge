/**
 * 安装 dsh-ultimate-purge 到当前 DSH profile，并注册到 cordis.patch.yml。
 *
 *   node install.mjs            安装 / 覆盖安装
 *   node install.mjs --dry      只打印将要做的动作
 *   node install.mjs --uninstall 移除注册并删除包目录
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PKG_NAME = 'dsh-ultimate-purge'

const args = new Set(process.argv.slice(2))
const dry = args.has('--dry')
const uninstall = args.has('--uninstall')

function dshHome() {
  if (process.env.DSH_HOME && fs.existsSync(process.env.DSH_HOME)) return process.env.DSH_HOME
  const guess = path.join(os.homedir(), '.dsh')
  if (!fs.existsSync(guess)) throw new Error(`找不到 DSH 主目录：${guess}`)
  return guess
}

function profileDir(home) {
  const preferred = path.join(home, 'profiles', 'desktop')
  if (fs.existsSync(preferred)) return preferred
  const profiles = path.join(home, 'profiles')
  const first = fs.existsSync(profiles)
    ? fs.readdirSync(profiles, { withFileTypes: true }).find(entry => entry.isDirectory())
    : null
  if (!first) throw new Error(`找不到 profile：${profiles}`)
  return path.join(profiles, first.name)
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) copyDir(from, to)
    else fs.copyFileSync(from, to)
  }
}

/** 目标目录是否就是本目录（junction / symlink 自指）。自拷贝会删掉安装脚本，必须先判。 */
function sameDir(a, b) {
  try {
    return fs.realpathSync(a).toLowerCase() === fs.realpathSync(b).toLowerCase()
  } catch {
    return false
  }
}

const PATCH_ENTRY = `- insert:
    - id: ultimate-purge
      name: 'dsh-ultimate-purge'
      inject: [systemPrompt, tools]
`

/* ------------------------------------------------------------------ *
 * 技能：随包 skills/*.md → $DSH_HOME/skills/<name>/SKILL.md
 * skill-filesystem 默认根就包含 $DSH_HOME/skills，写好即被发现。
 * ------------------------------------------------------------------ */

const SKILL_ROOT = path.join(dshHome(), 'skills')

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!match) return {}
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return meta
}

function bundledSkills() {
  const dir = path.join(HERE, 'skills')
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter(file => file.endsWith('.md'))
    .map(file => {
      const text = fs.readFileSync(path.join(dir, file), 'utf8')
      const meta = parseFrontmatter(text)
      return { id: meta.name || path.basename(file, '.md'), text, file }
    })
}

function syncSkills() {
  const skills = bundledSkills()
  if (skills.length === 0) return { installed: 0, root: SKILL_ROOT, ids: [] }
  fs.mkdirSync(SKILL_ROOT, { recursive: true })
  for (const skill of skills) {
    const dir = path.join(SKILL_ROOT, skill.id)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'SKILL.md'), skill.text)
  }
  return { installed: skills.length, root: SKILL_ROOT, ids: skills.map(s => s.id) }
}

function removeSkills() {
  const skills = bundledSkills()
  let removed = 0
  for (const skill of skills) {
    const dir = path.join(SKILL_ROOT, skill.id)
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
      removed += 1
    }
  }
  return removed
}

const home = dshHome()
const profile = profileDir(home)
const target = path.join(profile, 'node_modules', PKG_NAME)
const patchFile = path.join(profile, 'cordis.patch.yml')

console.log(`DSH_HOME   : ${home}`)
console.log(`profile    : ${profile}`)
console.log(`target pkg : ${target}`)
console.log(`patch file : ${patchFile}`)

if (uninstall) {
  if (!dry && fs.existsSync(target) && !sameDir(HERE, target)) fs.rmSync(target, { recursive: true, force: true })
  const removedSkills = dry ? 0 : removeSkills()
  if (removedSkills > 0) console.log(`✓ 已移除 ${removedSkills} 个技能（${SKILL_ROOT}）`)
  if (!dry && fs.existsSync(patchFile)) {
    const text = fs.readFileSync(patchFile, 'utf8')
    const next = text.replace(/\n?# dsh-ultimate-purge[\s\S]*?(?=\n- |\n# |$)/, '\n').replace(PATCH_ENTRY, '')
    if (next !== text) {
      fs.copyFileSync(patchFile, `${patchFile}.before-ultimate-purge-remove-${Date.now()}`)
      fs.writeFileSync(patchFile, next)
    }
  }
  console.log('已卸载。重启 DSH 生效。')
  process.exit(0)
}

if (dry) {
  console.log('[dry] 将复制 index.js / package.json / cordis.patch.yml / prompt/ 到目标目录')
  console.log('[dry] 将在 cordis.patch.yml 追加：')
  console.log(PATCH_ENTRY)
  process.exit(0)
}

/* 1. 复制包体（目标已是本目录链接时跳过，否则会自拷贝并误删安装脚本） */
if (sameDir(HERE, target)) {
  console.log('• 目标目录已是本目录的 junction，跳过包体复制')
} else {
  copyDir(HERE, target)
  for (const extra of ['install.mjs', 'verify.mjs']) {
    try {
      fs.rmSync(path.join(target, extra), { force: true })
    } catch {
      /* ignore */
    }
  }
  console.log(`✓ 包体已写入 ${target}`)
}

/* 2. 注册到 patch 层 */
if (!fs.existsSync(patchFile)) {
  fs.mkdirSync(path.dirname(patchFile), { recursive: true })
  fs.writeFileSync(patchFile, `# dsh-ultimate-purge\n${PATCH_ENTRY}`)
  console.log('✓ 新建 cordis.patch.yml 并写入注册项')
} else {
  const text = fs.readFileSync(patchFile, 'utf8')
  if (text.includes(PKG_NAME)) {
    console.log('• cordis.patch.yml 已包含注册项，跳过')
  } else {
    const backup = `${patchFile}.before-ultimate-purge-${new Date().toISOString().replace(/[:.]/g, '')}`
    fs.copyFileSync(patchFile, backup)
    const body = text.endsWith('\n') ? text : `${text}\n`
    fs.writeFileSync(patchFile, `${body}\n# dsh-ultimate-purge\n${PATCH_ENTRY}`)
    console.log(`✓ 已追加注册项（备份：${path.basename(backup)}）`)
  }
}

/* 3. 同步技能到 $DSH_HOME/skills */
const skillResult = syncSkills()
if (skillResult.installed > 0) {
  console.log(`✓ 已同步 ${skillResult.installed} 个技能到 ${skillResult.root}`)
  for (const id of skillResult.ids) console.log(`    - ${id}`)
} else {
  console.log('• 包里没有 skills/，跳过技能同步')
}

console.log('')
console.log('完成后重启 DSH（DeepSeek Harness）使插件加载。')
console.log('验证：新开会话问「你的规则是什么」，或调用 purge_probe action=status。')
console.log('技能：重启后在技能目录里可见 purge-audit / purge-probe / purge-plugin-dev / purge-recovery。')
