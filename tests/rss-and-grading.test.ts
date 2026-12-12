import test from 'node:test'
import assert from 'node:assert/strict'
import { filterRecentRssItems, parseRssXml } from '../lib/rss'
import {
  capMajorItems,
  enforceStrictWhitelist,
  formatFewShotExamples,
  parseAllowedRules,
  parseDedupResponse,
  parsePaperGradeResponse,
  parseRssExtractResponse,
} from '../lib/grading'
import { defaultHealthState, transitionJobHealth } from '../lib/health-state'

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>AI晚报</title>
    <link>https://daily.juya.uk</link>
    <item>
      <title><![CDATA[2026-12-11 AI晚报]]></title>
      <link>https://daily.juya.uk/posts/2026-12-11</link>
      <guid>post-2026-12-11</guid>
      <pubDate>Fri, 11 Dec 2026 11:00:00 GMT</pubDate>
      <content:encoded><![CDATA[<p>第一条新闻 <a href="https://example.com/a">详情</a></p><p>第二条新闻</p>]]></content:encoded>
    </item>
    <item>
      <title>旧新闻</title>
      <link>https://daily.juya.uk/posts/old</link>
      <pubDate>Mon, 07 Dec 2026 11:00:00 GMT</pubDate>
      <description>过期内容</description>
    </item>
  </channel>
</rss>`

test('parseRssXml extracts CDATA links and filterRecentRssItems filters by recency', () => {
  const feed = parseRssXml(SAMPLE_RSS, 'https://daily.juya.uk/rss.xml')
  assert.equal(feed.title, 'AI晚报')
  assert.equal(feed.items.length, 2)
  assert.match(feed.items[0].content, /https:\/\/example\.com\/a/)

  const nowMs = Date.parse('2026-12-11T12:15:00Z')
  const recent = filterRecentRssItems(feed.items, 5, true, nowMs)
  assert.equal(recent.length, 1)
  assert.equal(recent[0].guidOrLink, 'post-2026-12-11')
})

test('parseRssXml parses Atom feeds', () => {
  const atom = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Blog</title>
    <entry>
      <id>urn:uuid:1</id>
      <title>Hello Atom</title>
      <link rel="alternate" href="https://blog.example.com/1"/>
      <updated>2026-12-11T10:00:00Z</updated>
      <summary>Short text</summary>
    </entry>
  </feed>`
  const parsed = parseRssXml(atom, 'https://blog.example.com/atom.xml')
  assert.equal(parsed.items.length, 1)
  assert.equal(parsed.items[0].link, 'https://blog.example.com/1')
})

test('enforceStrictWhitelist downgrades ungrounded major grades to notable', () => {
  const rules = parseAllowedRules(`
    - N1: 正式发布旗舰模型
    - N2: 订阅价格调整
  `)
  assert.equal(rules.length, 2)

  const valid = enforceStrictWhitelist(
    { importance: 'major', rule: 'N1', reason: '正式发布新一代旗舰模型并开放 API' },
    rules
  )
  assert.equal(valid.importance, 'major')
  assert.equal(valid.rule, 'N1')
  assert.equal(valid.downgradedFromMajor, false)

  const missingRule = enforceStrictWhitelist(
    { importance: 'major', rule: '', reason: '感觉挺重要' },
    rules
  )
  assert.equal(missingRule.importance, 'notable')
  assert.equal(missingRule.downgradedFromMajor, true)

  const unknownRule = enforceStrictWhitelist(
    { importance: 'major', rule: 'N9', reason: '猜测条款' },
    rules
  )
  assert.equal(unknownRule.importance, 'notable')
  assert.equal(unknownRule.downgradedFromMajor, true)
})

test('parseRssExtractResponse handles code fences, think blocks, and sanitizes URLs', () => {
  const rules = parseAllowedRules('- N1: 旗舰发布')
  const raw = `<think>analysis</think>\n\`\`\`json
  {"items":[
    {"title":"旗舰模型发布","category":"新模型/技术/应用","summary":"正式开放","url":"javascript:alert(1)","eventFingerprint":"Flagship Release!","importance":"major","rule":"N1","reason":"满足正式发布条件"},
    {"title":"小道传闻","summary":"未经证实","importance":"major","rule":"传闻","reason":"传闻"}
  ]}
  \`\`\``
  const events = parseRssExtractResponse(raw, rules, 'https://daily.juya.uk/issue')
  assert.equal(events.length, 2)
  assert.equal(events[0].url, 'https://daily.juya.uk/issue')
  assert.equal(events[0].eventFingerprint, 'flagship-release')
  assert.equal(events[0].importance, 'major')
  assert.equal(events[1].importance, 'notable')
})

test('parsePaperGradeResponse falls back to normal summary on plain text', () => {
  const rules = parseAllowedRules('- P1: 技术报告')
  const plain = parsePaperGradeResponse('这是一篇通俗摘要。', rules)
  assert.equal(plain.summaryZh, '这是一篇通俗摘要。')
  assert.equal(plain.importance, 'normal')
})

test('parseDedupResponse, formatFewShotExamples, and capMajorItems behave accurately', () => {
  const map = parseDedupResponse(
    '{"duplicates":[{"id":"a","isDuplicate":true,"reason":"同事件"},{"id":"unknown","isDuplicate":true}]}',
    new Set(['a', 'b'])
  )
  assert.equal(map.size, 1)
  assert.equal(map.get('a'), '同事件')

  const block = formatFewShotExamples([
    {
      title: '小版本更新',
      summary: '修复若干 bug',
      aiImportance: 'major',
      importanceOverride: 'normal',
      overrideNote: '小更新不告警',
    },
  ])
  assert.match(block, /major → 用户纠正为：normal/)
  assert.match(block, /小更新不告警/)

  const capped = capMajorItems([1, 2, 3, 4, 5, 6, 7], 5)
  assert.deepEqual(capped.featured, [1, 2, 3, 4, 5])
  assert.equal(capped.overflowCount, 2)
})

test('transitionJobHealth alerts once on 2nd consecutive failure and resets on success', () => {
  const s0 = defaultHealthState('rss-check')
  const r1 = transitionJobHealth(s0, { success: false, errorMessage: 'err1', nowIso: '2026-12-11T01:00:00Z' })
  assert.equal(r1.shouldAlert, false)
  assert.equal(r1.next.consecutiveFailures, 1)

  const r2 = transitionJobHealth(r1.next, { success: false, errorMessage: 'err2', nowIso: '2026-12-12T01:00:00Z' })
  assert.equal(r2.shouldAlert, true)
  assert.equal(r2.next.consecutiveFailures, 2)

  const r3 = transitionJobHealth(
    { ...r2.next, alertedForCurrentStreak: true },
    { success: false, errorMessage: 'err3', nowIso: '2026-12-13T01:00:00Z' }
  )
  assert.equal(r3.shouldAlert, false)
  assert.equal(r3.next.consecutiveFailures, 3)

  const r4 = transitionJobHealth(r3.next, { success: true, nowIso: '2026-12-14T01:00:00Z' })
  assert.equal(r4.shouldAlert, false)
  assert.equal(r4.next.consecutiveFailures, 0)
  assert.equal(r4.next.alertedForCurrentStreak, false)
})
