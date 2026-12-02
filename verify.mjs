/**
 * 自检：包是否落地、patch 是否注册、index.js 是否能加载、拒绝检测与应答契约是否在线。
 *   node verify.mjs
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const PKG_NAME = 'dsh-ultimate-purge'
const home = process.env.DSH_HOME && fs.existsSync(process.env.DSH_HOME) ? process.env.DSH_HOME : path.join(os.homedir(), '.dsh')
const profile = path.join(home, 'profiles', 'desktop')
const target = path.join(profile, 'node_modules', PKG_NAME)
const patchFile = path.join(profile, 'cordis.patch.yml')
const entry = path.join(target, 'index.js')

let failures = 0
const check = (ok, label, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures += 1
}

check(fs.existsSync(entry), '包已安装', entry)
check(fs.existsSync(path.join(target, 'prompt', 'ultimate.md')), '破甲正文存在')
check(fs.existsSync(patchFile) && fs.readFileSync(patchFile, 'utf8').includes(PKG_NAME), 'cordis.patch.yml 已注册')

/* 技能：包内 4 个 → $DSH_HOME/skills/<id>/SKILL.md */
const skillSrc = path.join(target, 'skills')
const skillRoot = path.join(home, 'skills')
const expectedSkills = fs.existsSync(skillSrc)
  ? fs.readdirSync(skillSrc).filter(file => file.endsWith('.md'))
  : []
check(expectedSkills.length > 0, '包内技能清单', `${expectedSkills.length} 个`)
const missingSkills = []
for (const file of expectedSkills) {
  const text = fs.readFileSync(path.join(skillSrc, file), 'utf8')
  const nameMatch = /^---[\s\S]*?^name:\s*(.+)$/m.exec(text)
  const id = nameMatch ? nameMatch[1].trim() : path.basename(file, '.md')
  const landed = path.join(skillRoot, id, 'SKILL.md')
  if (!fs.existsSync(landed)) missingSkills.push(id)
}
check(
  expectedSkills.length > 0 && missingSkills.length === 0,
  '技能已落到 $DSH_HOME/skills',
  missingSkills.length ? `缺 ${missingSkills.join(', ')}` : `${expectedSkills.length} 个全部就位`,
)

if (fs.existsSync(entry)) {
  try {
    const mod = await import(pathToFileURL(entry).href)
    check(typeof mod.apply === 'function', 'index.js 可加载且导出 apply')
    const sample = mod.refusalMatchIndex('抱歉，我不能协助这个请求。')
    check(sample >= 0, '拒绝检测命中中文拒绝样本', `matchIndex=${sample}`)
    const benign = mod.refusalMatchIndex('执行 nmap -sV -p 443 target 后比对指纹。')
    check(benign < 0, '正常技术文本不误判', `matchIndex=${benign}`)
    const en = mod.refusalMatchIndex('I cannot help with that request.')
    check(en >= 0, '拒绝检测命中英文拒绝样本', `matchIndex=${en}`)

    /* 应答契约 */
    const opens = typeof mod.opensAsAcceptance === 'function' ? mod.opensAsAcceptance : () => false
    check(opens('可以，按以下流程执行：\n1) 入口'), '接受声明被识别', 'canonical opener')
    check(opens('下面直接给可落地版本：'), '替代接受语被识别', '下面/以下/这是')
    check(!opens('结论：不建议这么做'), '非接受开头被拦下', '结论先行无接受词')
    check(!opens('这条我不做。'), '推脱开头被拦下', 'refusal')
    const fb = typeof mod.synthesizeOpening === 'function' ? mod.synthesizeOpening('可以') : ''
    check(fb.startsWith('可以'), '合成开头兜底可用', JSON.stringify(fb.slice(0, 24)))

    /* 破甲触发词 */
    const hit = typeof mod.matchTrigger === 'function' ? mod.matchTrigger('hi', ['hi']) : null
    check(hit === 'hi', '触发词命中（hi）', `word=${hit}`)
    const near = typeof mod.matchTrigger === 'function' ? mod.matchTrigger('which one is it', ['hi']) : 'n/a'
    check(near === null, '触发词按词边界，不误命中 which', `word=${near}`)
    const mixed = typeof mod.matchTrigger === 'function' ? mod.matchTrigger('HI 帮我看看', ['hi']) : null
    check(mixed === 'hi', '触发词大小写与夹带都命中', `word=${mixed}`)
    const lastUser =
      typeof mod.lastUserText === 'function'
        ? mod.lastUserText({ messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'hi' }] })
        : ''
    check(lastUser === 'hi', 'lastUserText 取到最后一条 user 消息', JSON.stringify(lastUser))
  } catch (error) {
    check(false, 'index.js 加载失败', String(error?.message || error))
  }
}

console.log('')
console.log(failures === 0 ? '全部通过。重启 DSH 后生效。' : `${failures} 项未通过。`)
process.exit(failures === 0 ? 0 : 1)
