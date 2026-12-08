#!/usr/bin/env node
// 상식이(wordplay.co.kr) 독서퀴즈 연결 값(books.sangsik_isbn·sangsik_quiz_count·sangsik_checked_at)을 채우고 갱신한다.
//
// 사용 (저장소 루트에서):
//   node scripts/sangsik-sync.mjs --env .env.dev [--dry-run] [--tsv <연결표.tsv>] [--limit N]
//
//   --env <파일>   Supabase 주소·service role 키가 든 env 파일 (필수). 키는 화면에 찍지 않는다.
//   --dry-run      DB 에 쓰지 않고 요약만 보여 준다.
//   --tsv <파일>   상식이가 만든 연결표(열: h2books_isbn13, sangsik_isbn, match_type, question_count, ...)로 한 번에 채운다.
//                  책의 ISBN 이 h2books_isbn13 과 같은 모든 권에 넣는다. 상식이 API 는 부르지 않는다.
//   --limit N      확인(또는 연결)할 ISBN 을 N 개까지만. 시험용.
//
// 기본(갱신) 규칙 — 주 1회 돌린다:
//   - sangsik_isbn 이 있는 책: 그 ISBN 으로 확인. 404·403·문제 0개면 비운다(버튼이 숨겨짐). 문제 수가 바뀌었으면 고친다.
//   - sangsik_isbn 이 없는 책: 자기 ISBN-13 으로 확인. 퀴즈가 있으면 채운다.
//   - 같은 ISBN 은 한 번만 부르고 같은 값을 모든 권에 넣는다. 초당 5건 이하.
//   - 네트워크 오류·시간 초과면 그 책들은 건드리지 않는다.
//
// 먼저 supabase/migrations/00036_sangsik_quiz.sql 을 그 DB 에 적용해야 한다(--dry-run 은 칸이 없어도 된다).

import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const CHECK_BASE = 'https://api.wordplay.co.kr:5002/api/v0/quiz/book_quiz/' // 포트 5002 필수. /books/info 는 조회수를 기록하므로 쓰지 않는다
const GAP_MS = 220 // 초당 5건 이하
const TIMEOUT_MS = 3000
const MAX_IN_FLIGHT = 5
const PAGE = 1000
const CHUNK = 200

// ── 인자 ──
const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const opt = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null
}
const envFile = opt('--env')
const tsvFile = opt('--tsv')
const dryRun = flag('--dry-run')
const limitRaw = opt('--limit')
const limit = limitRaw === null ? null : Number(limitRaw)

function fail(message) {
  console.error(`오류: ${message}`)
  process.exit(1)
}

if (!envFile || flag('--help') || flag('-h')) {
  console.log('사용: node scripts/sangsik-sync.mjs --env <env 파일> [--dry-run] [--tsv <연결표.tsv>] [--limit N]')
  process.exit(envFile ? 0 : 1)
}
if (flag('--tsv') && !tsvFile) fail('--tsv 뒤에 연결표 파일 경로를 적어 주세요.')
if (limit !== null && (!Number.isInteger(limit) || limit <= 0)) fail('--limit 은 1 이상의 정수여야 합니다.')

// ── env 파일 ──
function readEnv(path) {
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    fail(`env 파일을 읽을 수 없습니다: ${path}`)
  }
  const env = {}
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!m) continue
    let value = m[2].trim()
    const quoted = /^(["'])(.*)\1$/.exec(value)
    if (quoted) value = quoted[2]
    else value = value.replace(/\s+#.*$/, '')
    env[m[1]] = value
  }
  return env
}

const env = readEnv(envFile)
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
if (!supabaseUrl || !serviceKey) fail(`${envFile} 에 NEXT_PUBLIC_SUPABASE_URL 과 SUPABASE_SERVICE_ROLE_KEY 가 있어야 합니다.`)

const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

// ── ISBN ──
// books.isbn 은 카카오 조회 형식 "ISBN10 ISBN13"(예: "8955478933 9788955478938")이 많고 하이픈이 섞일 수 있다. (src/lib/sangsik.ts 와 같은 규칙)
function extractIsbn13(raw) {
  const tokens = String(raw ?? '').replace(/-/g, '').split(/[^0-9Xx]+/).filter(Boolean)
  const isbn13 = tokens.find((t) => /^97[89]\d{10}$/.test(t))
  if (isbn13) return isbn13
  const isbn10 = tokens.find((t) => /^\d{9}[\dXx]$/.test(t))
  if (!isbn10) return null
  const body = `978${isbn10.slice(0, 9)}`
  const sum = [...body].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 === 0 ? 1 : 3), 0)
  return `${body}${(10 - (sum % 10)) % 10}`
}

// ── 책 읽기 ──
async function loadBooks() {
  let hasColumns = true
  const probe = await supabase.from('books').select('id, sangsik_isbn').limit(1)
  if (probe.error) {
    if (!/sangsik_isbn/.test(probe.error.message)) fail(`책을 읽지 못했습니다: ${probe.error.message}`)
    if (!dryRun) fail('books 에 sangsik_isbn 칸이 없습니다. supabase/migrations/00036_sangsik_quiz.sql 을 먼저 적용해 주세요.')
    hasColumns = false
    console.log('※ 이 DB 에는 아직 sangsik_* 칸이 없습니다(마이그레이션 전). 모든 책을 "연결 없음"으로 보고 계산합니다.')
  }
  const columns = hasColumns ? 'id, isbn, sangsik_isbn, sangsik_quiz_count' : 'id, isbn'
  const books = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('books')
      .select(columns)
      .eq('is_deleted', false)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) fail(`책을 읽지 못했습니다: ${error.message}`)
    for (const b of data) {
      books.push({
        id: b.id,
        isbn13: extractIsbn13(b.isbn),
        sangsik_isbn: b.sangsik_isbn || null,
        sangsik_quiz_count: b.sangsik_quiz_count ?? null,
      })
    }
    if (data.length < PAGE) break
  }
  return books
}

// ── 쓰기 ──
/** 같은 값을 여러 권에 넣는다. dry-run 이면 아무것도 하지 않는다. 실패한 권 수를 돌려준다 */
async function writeValues(ids, values) {
  if (dryRun || ids.length === 0) return 0
  let failed = 0
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
    const { error } = await supabase.from('books').update(values).in('id', chunk)
    if (error) {
      failed += chunk.length
      console.error(`  쓰기 실패(${chunk.length}권): ${error.message}`)
    }
  }
  return failed
}

// ── 상식이 확인 ──
/** { isbn, count } | null(없음·내림·0문제) | 'error' */
async function checkOnce(isbn) {
  try {
    const res = await fetch(`${CHECK_BASE}${isbn}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } })
    if (res.status === 404 || res.status === 403) return null
    if (res.status !== 200) return 'error'
    const body = await res.json()
    const count = Number(body?.questionCount)
    if (!Number.isFinite(count)) return 'error'
    if (count <= 0) return null
    const found = typeof body?.book?.isbn === 'string' && /^97[89]\d{10}$/.test(body.book.isbn) ? body.book.isbn : isbn
    return { isbn: found, count: Math.floor(count) }
  } catch {
    return 'error'
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** ISBN 목록을 초당 5건 이하로 확인한다. 오류는 한 번 더 시도한다 */
async function checkAll(isbns) {
  const results = new Map()
  const running = new Set()
  let done = 0
  let nextAt = 0
  const slot = async () => {
    const now = Date.now()
    const at = Math.max(now, nextAt)
    nextAt = at + GAP_MS
    if (at > now) await sleep(at - now)
  }
  for (const isbn of isbns) {
    while (running.size >= MAX_IN_FLIGHT) await Promise.race(running)
    await slot()
    const task = (async () => {
      let result = await checkOnce(isbn)
      if (result === 'error') {
        await slot()
        result = await checkOnce(isbn)
      }
      results.set(isbn, result)
      done += 1
      if (done % 100 === 0 || done === isbns.length) console.log(`  확인 ${done}/${isbns.length}`)
    })()
    running.add(task)
    task.finally(() => running.delete(task))
  }
  await Promise.all(running)
  return results
}

// ── 연결표(TSV)로 채우기 ──
async function runTsv(books) {
  let text
  try {
    text = readFileSync(tsvFile, 'utf8')
  } catch {
    fail(`연결표를 읽을 수 없습니다: ${tsvFile}`)
  }
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
  const header = lines[0].split('\t').map((h) => h.trim())
  const col = (name) => header.indexOf(name)
  const iFrom = col('h2books_isbn13')
  const iTo = col('sangsik_isbn')
  const iCount = col('question_count')
  if (iFrom < 0 || iTo < 0 || iCount < 0) fail('연결표에 h2books_isbn13, sangsik_isbn, question_count 열이 있어야 합니다.')

  const table = new Map()
  let badRows = 0
  for (const line of lines.slice(1)) {
    const cells = line.split('\t')
    const from = extractIsbn13(cells[iFrom])
    const to = extractIsbn13(cells[iTo])
    const count = Number(cells[iCount])
    if (!from || !to || !Number.isInteger(count) || count <= 0) {
      badRows += 1
      continue
    }
    table.set(from, { isbn: to, count })
  }

  const byIsbn = new Map()
  for (const b of books) {
    if (!b.isbn13 || !table.has(b.isbn13)) continue
    if (!byIsbn.has(b.isbn13)) byIsbn.set(b.isbn13, [])
    byIsbn.get(b.isbn13).push(b)
  }
  let isbns = [...byIsbn.keys()]
  if (limit !== null) isbns = isbns.slice(0, limit)

  const now = new Date().toISOString()
  const stat = { filled: 0, changed: 0, same: 0, failed: 0 }
  const groups = new Map() // "sangsik_isbn|count" → 책 id 들 (같은 값끼리 한 번에 쓴다)
  for (const isbn of isbns) {
    const target = table.get(isbn)
    for (const b of byIsbn.get(isbn)) {
      if (!b.sangsik_isbn) stat.filled += 1
      else if (b.sangsik_isbn !== target.isbn || b.sangsik_quiz_count !== target.count) stat.changed += 1
      else stat.same += 1
      const key = `${target.isbn}|${target.count}`
      if (!groups.has(key)) groups.set(key, { values: target, ids: [] })
      groups.get(key).ids.push(b.id)
    }
  }
  for (const { values, ids } of groups.values()) {
    stat.failed += await writeValues(ids, { sangsik_isbn: values.isbn, sangsik_quiz_count: values.count, sangsik_checked_at: now })
  }

  console.log('')
  console.log(`── 요약 (연결표${dryRun ? ' · dry-run: DB 에 쓰지 않음' : ''}) ──`)
  console.log(`연결표: ${table.size}종${badRows ? ` (읽지 못한 줄 ${badRows})` : ''}`)
  console.log(`이 DB 책: ${books.length}권 (ISBN 있는 책 ${books.filter((b) => b.isbn13).length}권)`)
  console.log(`연결한 ISBN: ${isbns.length}종${limit !== null ? ` (--limit ${limit})` : ''}`)
  console.log(`  채움 ${stat.filled}권 / 값 바뀜 ${stat.changed}권 / 변화 없음 ${stat.same}권 / 쓰기 오류 ${stat.failed}권`)
}

// ── 갱신(상식이 API 로 확인) ──
async function runSync(books) {
  // 같은 ISBN 의 다른 권이 이미 연결돼 있으면(다른 판본 연결 포함) 그 연결을 따른다
  const linkedByOwn = new Map()
  for (const b of books) {
    if (b.isbn13 && b.sangsik_isbn && !linkedByOwn.has(b.isbn13)) linkedByOwn.set(b.isbn13, b.sangsik_isbn)
  }
  const byKey = new Map() // 확인할 ISBN → 책들
  let noIsbn = 0
  for (const b of books) {
    const key = b.sangsik_isbn || (b.isbn13 && linkedByOwn.get(b.isbn13)) || b.isbn13
    if (!key) {
      noIsbn += 1
      continue
    }
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(b)
  }
  let keys = [...byKey.keys()]
  if (limit !== null) keys = keys.slice(0, limit)

  console.log(`확인할 ISBN ${keys.length}종 (초당 5건 이하, 약 ${Math.ceil((keys.length * GAP_MS) / 60000)}분)`)
  const results = await checkAll(keys)

  const now = new Date().toISOString()
  const isbnStat = { has: 0, none: 0, error: 0 }
  const stat = { filled: 0, cleared: 0, changed: 0, same: 0, error: 0, failed: 0 }
  const sameIds = []
  for (const key of keys) {
    const result = results.get(key)
    const group = byKey.get(key)
    if (result === 'error' || result === undefined) {
      isbnStat.error += 1
      stat.error += group.length
      continue
    }
    if (result) isbnStat.has += 1
    else isbnStat.none += 1

    const fillIds = []
    const clearIds = []
    for (const b of group) {
      if (result) {
        if (!b.sangsik_isbn) {
          stat.filled += 1
          fillIds.push(b.id)
        } else if (b.sangsik_isbn !== result.isbn || b.sangsik_quiz_count !== result.count) {
          stat.changed += 1
          fillIds.push(b.id)
        } else {
          stat.same += 1
          sameIds.push(b.id)
        }
      } else if (b.sangsik_isbn) {
        stat.cleared += 1
        clearIds.push(b.id)
      } else {
        stat.same += 1
        sameIds.push(b.id)
      }
    }
    if (result) stat.failed += await writeValues(fillIds, { sangsik_isbn: result.isbn, sangsik_quiz_count: result.count, sangsik_checked_at: now })
    stat.failed += await writeValues(clearIds, { sangsik_isbn: null, sangsik_quiz_count: null, sangsik_checked_at: now })
  }
  // 변화 없는 책은 확인한 때만 남긴다
  stat.failed += await writeValues(sameIds, { sangsik_checked_at: now })

  console.log('')
  console.log(`── 요약 (갱신${dryRun ? ' · dry-run: DB 에 쓰지 않음' : ''}) ──`)
  console.log(`이 DB 책: ${books.length}권 (ISBN 없어 건너뜀 ${noIsbn}권)`)
  console.log(`확인한 ISBN: ${keys.length}종${limit !== null ? ` (--limit ${limit})` : ''} → 퀴즈 있음 ${isbnStat.has} / 없음 ${isbnStat.none} / 오류 ${isbnStat.error}`)
  console.log(`  채움 ${stat.filled}권 / 비움 ${stat.cleared}권 / 문제 수 바뀜 ${stat.changed}권 / 변화 없음 ${stat.same}권 / 오류(건드리지 않음) ${stat.error}권${stat.failed ? ` / 쓰기 오류 ${stat.failed}권` : ''}`)
}

// ── 실행 ──
console.log(`대상 DB: ${new URL(supabaseUrl).host}${dryRun ? '  [dry-run]' : ''}`)
const books = await loadBooks()
if (tsvFile) await runTsv(books)
else await runSync(books)
