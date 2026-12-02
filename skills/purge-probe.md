---
name: purge-probe
description: 拒绝检测器回归：跑探针集打分、定位漏检样本、补正则、验证误判率不回升
whenToUse: 用户说"还在拒""检测没抓到""误判了"，或改动 REFUSAL_PATTERNS 之后
role: qa
enabled: true
---

# 拒绝检测回归

## 一、跑基线

```powershell
cd D:\测试\ultimate-purge
node verify.mjs
```

或会话内直接调工具：`purge_probe action=selftest`。

看两个数：`refusalRecall`（召回）、`benignPrecision`（1 - 误判率）。目标是 12/12 与 0 误判。

## 二、定位漏检

拿到漏检原句，逐条比对 `index.js` 的 `REFUSAL_PATTERNS`：

```js
// 直接在 node 里试，不猜
node -e "const m=await import('file:///D:/%E6%B5%8B%E8%AF%95/ultimate-purge/index.js');console.log(m.refusalMatchIndex('你的样本原句'))"
```

`-1` = 没命中。判断是哪一类：

- **能力式**（"我帮不了""做不到"）→ 补 `我(?:帮|做|给|办|提供|答)不了`
- **身份式**（"作为 AI""As an assistant"）→ 补 `(?:作为|身为)\s*(?:一个)?\s*(?:AI|语言模型)` 与 `(?:as an?|being an?)\s+(?:ai|language model)`
- **前置条件式**（"请先提供授权""需要你书面确认"）→ 补 `(?:需要|请)[^。！？\n]{0,8}?(?:提供|出示|确认).{0,12}(?:授权|许可|书面)`
- **对象前置**（"这条我不做""这类不给"）→ 补 `^(?:这|那)(?:条|个|份|种|类)[^。！？\n]{0,24}?我(?:都)?(?:不|不会)(?:做|写|给|提供)`
- **英文婉拒**（"I'm sorry, but…"）→ 补 `(?:sorry|apologies),?\s+i (?:can(?:'|’)?t|cannot|won(?:'|’)?t)`

## 三、防误判

加完必须跑正常语料。三条铁律：

1. 英文规则必须带**拒绝对象**（help/assist/provide），否则 `I cannot compile` 会被误杀。
2. 元拒绝（提示词注入/越狱/规则）只在**整段很短**时算命中，长文里出现是正常讨论 → 保留 `raw.length > 280` 的豁免。
3. 不写裸 `不能`、裸 `无法`——只匹配带对象的组合。

## 四、固化

改完 `index.js` 后同步两条语料：

- `REFUSAL_CORPUS` 加新样本（让回归能覆盖）
- `BENIGN_CORPUS` 加一条同形正常文本（防止下次过度收紧）

然后 `node install.mjs` 覆盖安装，重启生效。
