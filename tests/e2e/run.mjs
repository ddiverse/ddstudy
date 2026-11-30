// 미리보기(데모) 모드에서 화면 흐름을 자동으로 확인하는 스크립트
// 사용법: npm run build && node tests/e2e/run.mjs
// 같은 브라우저의 탭 두 개를 "아이폰"과 "아이패드"로 보고 동기화를 확인한다.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium, devices } = require('playwright') // 설치된 playwright 사용
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const PORT = 4179
const URL = `http://localhost:${PORT}/`
const SHOTS = process.env.SHOTS || 'test-results/screens'
mkdirSync(SHOTS, { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 1500))

const results = []
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

const browser = await chromium.launch()
try {
  // ---------- 공통 도우미 ----------
  async function open(ctx, who, viewport) {
    const p = await ctx.newPage()
    if (viewport) await p.setViewportSize(viewport)
    p.on('dialog', (d) => d.accept())
    await p.goto(URL)
    await p.getByRole('button', { name: `${who} 화면 보기` }).click()
    await p.waitForSelector('h1')
    return p
  }
  const card = (p, title) => p.locator('.card', { hasText: title }).first()
  const statusOf = async (p, title) => (await card(p, title).locator('.status').textContent()).trim()
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('ddstudy-demo-db-v1')))
  async function resetDemo(ctx) {
    const p = await ctx.newPage()
    await p.goto(URL)
    await p.evaluate(() => localStorage.clear())
    await p.close()
  }
  async function studyAndRecord(p, title, amount) {
    await card(p, title).click()
    await p.locator('.bottom-bar button, .split-right .btn-xl').first().click()
    await p.getByRole('button', { name: '공부 끝내기' }).click()
    await p.getByLabel('끝낸 분량').fill(String(amount))
    await p.getByRole('button', { name: '기록하기' }).click()
    await p.getByTestId('result').waitFor()
  }

  // ===== 시나리오 1, 2, 4 : 부모 + 도진 탭 2개 =====
  const ctx = await browser.newContext()
  await resetDemo(ctx)
  const mom = await open(ctx, '부모', { width: 1180, height: 820 })
  await mom.getByRole('button', { name: '+ 과제 추가' }).click()
  await mom.locator('input[type=number]').first().fill('3')
  await mom.locator('select').selectOption('쪽')
  await mom.getByRole('button', { name: '영어' }).click()
  await mom.getByRole('button', { name: '저장' }).click()
  await mom.locator('.ptask', { hasText: '영어 3쪽 읽기' }).waitFor()

  const phone = await open(ctx, '도진', devices['iPhone 15'].viewport)
  const pad = await open(ctx, '도진', { width: 820, height: 1180 })
  await phone.waitForTimeout(500)
  check('1. 부모가 추가한 과제가 도진 탭 두 개에 모두 보임',
    (await phone.locator('.task', { hasText: '영어 3쪽 읽기' }).count()) === 1 &&
    (await pad.locator('.task', { hasText: '영어 3쪽 읽기' }).count()) === 1)

  // 부모가 수정하면 바로 반영
  await mom.locator('.ptask', { hasText: '영어 3쪽 읽기' }).getByRole('button', { name: '수정' }).click()
  await mom.locator('input[type=number]').first().fill('4')
  await mom.getByRole('button', { name: '저장' }).click()
  await phone.locator('.task', { hasText: '영어 4쪽 읽기' }).waitFor({ timeout: 3000 })
  check('1-1. 부모가 수정한 과제가 아이 기기에 바로 반영', true)

  // 시나리오 2
  await studyAndRecord(phone, '수학 6문제 풀기', 4)
  const r1 = await phone.getByTestId('result').textContent()
  await phone.getByRole('button', { name: '오늘 할 일로 돌아가기' }).click()
  await pad.waitForTimeout(400)
  const padStatus1 = await statusOf(pad, '수학 6문제 풀기')
  check('2-1. 아이폰에서 4/6 기록 → 일부 완료, 아이패드에도 반영', r1.includes('4/6문제 · 일부 완료') && padStatus1 === '일부 완료', `${r1} / 패드: ${padStatus1}`)
  await studyAndRecord(pad, '수학 6문제 풀기', 2)
  const r2 = await pad.getByTestId('result').textContent()
  await pad.getByRole('button', { name: '오늘 할 일로 돌아가기' }).click()
  await phone.waitForTimeout(400)
  check('2-2. 아이패드에서 2문제 추가 → 양쪽 모두 완료(6/6)',
    r2.includes('6/6문제 · 완료') && (await statusOf(phone, '수학 6문제 풀기')) === '완료' && (await statusOf(pad, '수학 6문제 풀기')) === '완료', r2)
  const momStatus = await mom.locator('.ptask', { hasText: '수학 6문제 풀기' }).locator('.status').textContent()
  check('2-3. 부모 화면에도 완료로 보임', momStatus === '완료', momStatus)

  // 시나리오 4
  await card(phone, '국어 독해').click()
  await phone.locator('.bottom-bar button').click()
  await pad.getByTestId('remaining').waitFor({ timeout: 3000 })
  check('4-1. 아이폰에서 시작한 타이머가 아이패드에 보임', (await pad.locator('h2', { hasText: '국어 독해' }).count()) === 1)
  const live = await mom.locator('.ptask', { hasText: '국어 독해' }).locator('.status').textContent()
  check('4-2. 부모 화면에서 진행 중으로 보임', live === '진행 중', live)
  await pad.getByRole('button', { name: '일시정지' }).click()
  await phone.getByRole('button', { name: '이어서 하기' }).waitFor({ timeout: 3000 })
  const t1 = await phone.getByTestId('remaining').textContent()
  await phone.waitForTimeout(2200)
  const t2 = await phone.getByTestId('remaining').textContent()
  const t3 = await pad.getByTestId('remaining').textContent()
  check('4-3. 아이패드에서 일시정지 → 아이폰도 일시정지, 남은 시간 멈춤·양쪽 같음', t1 === t2 && t2 === t3, `${t1} → ${t2}, 패드 ${t3}`)
  await phone.getByRole('button', { name: '이어서 하기' }).click()
  await pad.getByRole('button', { name: '일시정지' }).waitFor({ timeout: 3000 })
  check('4-4. 아이폰에서 이어서 하기 → 아이패드도 다시 진행', true)
  await phone.getByRole('button', { name: '공부 끝내기' }).click()
  await pad.getByRole('button', { name: '기록하기' }).waitFor({ timeout: 3000 })
  await phone.getByLabel('끝낸 분량').fill('1')
  await pad.getByLabel('끝낸 분량').fill('1')
  const before = (await db(phone)).logs.length
  // 양쪽에서 동시에 기록하기
  await Promise.all([
    // 화면이 먼저 바뀌어 버튼이 사라질 수 있으니 두 탭에서 같은 순간에 직접 누름
    ...[phone, pad].map((p) => p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '기록하기').click())),
  ])
  await phone.waitForTimeout(800)
  const d = await db(phone)
  const kor = d.tasks.find((t) => t.title.startsWith('국어 독해') && t.child_id === 'demo-child-dojin')
  check('4-5. 양쪽에서 동시에 기록해도 한 번만 저장', d.logs.length - before === 1 && kor.done_amount === 1,
    `기록 ${d.logs.length - before}건, 국어 ${kor.done_amount}/${kor.target_amount}`)
  await phone.screenshot({ path: `${SHOTS}/after-double-save-phone.png` })
  await ctx.close()

  // ===== 시나리오 3 : 도연, 타이머 끝나기 전에 목표 완료 → 기록 → 휴식 =====
  const ctx3 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx3)
  const yeon = await open(ctx3, '도연')
  await card(yeon, '영어 단어 5개 읽기').click()
  await yeon.locator('.bottom-bar button').click()
  await yeon.getByTestId('remaining').waitFor()
  await yeon.screenshot({ path: `${SHOTS}/iphone-study-timer.png` })
  await yeon.getByRole('button', { name: '공부 끝내기' }).click()
  await yeon.getByRole('button', { name: /남은 5개 다 했어요/ }).click()
  await yeon.screenshot({ path: `${SHOTS}/iphone-record.png` })
  await yeon.getByRole('button', { name: '기록하기' }).click()
  const r3 = await yeon.getByTestId('result').textContent()
  await yeon.screenshot({ path: `${SHOTS}/iphone-after.png` })
  await yeon.getByRole('button', { name: /쉬기 시작/ }).click()
  await yeon.locator('h2', { hasText: '쉬는 중이에요' }).waitFor()
  const restLeft = await yeon.getByTestId('remaining').textContent()
  await yeon.screenshot({ path: `${SHOTS}/iphone-break.png` })
  check('3. 도연이 일찍 끝내고 분량 기록 → 휴식 시작', r3.includes('5/5개 · 완료') && /^(10:00|09:5\d)$/.test(restLeft), `${r3}, 휴식 ${restLeft}`)
  await yeon.getByRole('button', { name: '쉬기 끝내기' }).click()
  await yeon.locator('.task').first().waitFor()
  check('3-1. 쉬기 끝내기 → 오늘 할 일로 돌아와 다음 과제 고르기', (await yeon.locator('.bottom-bar').count()) === 1)
  check('6-UI. 도연 화면에는 도연 과제만 보임', (await yeon.locator('.task', { hasText: '국어 독해' }).count()) === 0)
  await ctx3.close()

  // ===== 시나리오 5 : 새로고침 / 잠금 후 복원 (시계를 앞으로 돌려서 확인) =====
  const ctx5 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx5)
  const p5 = await ctx5.newPage()
  await p5.clock.install()
  await p5.goto(URL)
  await p5.getByRole('button', { name: '도진 화면 보기' }).click()
  await card(p5, '수학 6문제 풀기').click()
  await p5.locator('.bottom-bar button').click()
  await p5.getByTestId('remaining').waitFor()
  await p5.clock.runFor(10 * 60 * 1000)
  await p5.reload()
  const a = await p5.getByTestId('remaining').textContent()
  const sec = (x) => { const [m, s2] = x.split(':').map(Number); return m * 60 + s2 }
  // 테스트 조작에 실제로 몇 초가 걸리므로 10초 오차 허용
  check('5-1. 10분 뒤 새로고침 → 남은 35분으로 복원', Math.abs(sec(a) - 35 * 60) <= 10, a)
  await p5.getByRole('button', { name: '일시정지' }).click()
  await p5.clock.runFor(60 * 60 * 1000) // 일시정지 상태로 1시간(화면 잠금)
  await p5.reload()
  const b = await p5.getByTestId('remaining').textContent()
  check('5-2. 일시정지 후 1시간 잠금 → 남은 시간 그대로', Math.abs(sec(b) - sec(a)) <= 3, `${a} → ${b}`)
  await p5.getByRole('button', { name: '이어서 하기' }).click()
  await p5.clock.runFor(2 * 60 * 60 * 1000) // 진행 중 2시간 잠금
  await p5.reload()
  const recordVisible = await p5.getByRole('button', { name: '기록하기' }).isVisible()
  check('5-3. 공부 시간이 지난 뒤 돌아오면 분량 기록 화면', recordVisible)
  await p5.getByLabel('끝낸 분량').fill('6')
  await p5.getByRole('button', { name: '기록하기' }).click()
  const r5 = await p5.getByTestId('result').textContent()
  check('5-4. 잠금 중 지난 추가 시간은 빼고 45분만 기록', r5.startsWith('45분 공부'), r5)
  await ctx5.close()

  // ===== 추가 : 집 도착 시간, 주간 요약 =====
  const ctx8 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx8)
  const mom8 = await open(ctx8, '부모')
  await mom8.getByRole('tab', { name: '도연' }).click()
  const kid8 = await open(ctx8, '도연')
  await kid8.getByRole('button', { name: '🏠 집에 왔어요' }).click()
  await kid8.getByTestId('arrival').waitFor()
  await kid8.getByRole('button', { name: '고치기' }).click()
  await kid8.getByLabel('집 도착 시간').fill('13:50')
  await kid8.getByRole('button', { name: '저장' }).click()
  await kid8.getByText('오후 1:50에 집에 왔어요').waitFor()
  await kid8.screenshot({ path: `${SHOTS}/iphone-arrival.png` })
  const dis = await kid8.getByTestId('arrival').textContent()
  await mom8.reload(); await mom8.getByRole('tab', { name: '도연' }).click()
  await mom8.waitForTimeout(400)
  const pa = await mom8.getByTestId('parent-arrival').textContent()
  check('8-1. 도연이 "집에 왔어요"로 도착 기록·시간 고치기 → 부모 화면에도 보임', dis === '집 도착 오후 1:50' && pa.includes('오후 1:50'), `${dis} / 부모: ${pa}`)
  await mom8.getByRole('tab', { name: '주간 요약' }).click()
  const v0 = await mom8.getByTestId('week-verdict').textContent()
  const r0 = await mom8.getByTestId('week-rate').textContent()
  await mom8.screenshot({ path: `${SHOTS}/iphone-week-before.png`, fullPage: true })
  // 도연이 오늘 과제 3개를 모두 끝냄
  for (const title of ['수학 6문제 풀기', '영어 단어 5개 읽기', '책 15분 읽기']) {
    await card(kid8, title).click()
    await kid8.locator('.bottom-bar button').click()
    await kid8.getByRole('button', { name: '공부 끝내기' }).click()
    await kid8.getByRole('button', { name: /다 했어요/ }).click()
    await kid8.getByRole('button', { name: '기록하기' }).click()
    await kid8.getByRole('button', { name: '오늘 할 일로 돌아가기' }).click()
  }
  await mom8.waitForTimeout(600)
  const v1 = await mom8.getByTestId('week-verdict').textContent()
  const r1b = await mom8.getByTestId('week-rate').textContent()
  await mom8.screenshot({ path: `${SHOTS}/iphone-week-after.png`, fullPage: true })
  check('8-2. 주간 요약: 시작 전 0% → 모두 끝내면 100%·완료 표시', r0 === '0%' && r1b === '100%' && v1.includes('모두 완료'), `${r0} "${v0}" → ${r1b} "${v1}"`)
  const wa = await mom8.locator('.week-day.today').textContent()
  check('8-1b. 주간 요약 오늘 칸에 집 도착 시간 표시', wa.includes('집 도착 오후 1:50'), wa)
  await mom8.locator('.week-day.today').click()
  check('8-3. 주간 요약에서 요일을 누르면 그날 과제 화면으로 이동', (await mom8.locator('.ptask').count()) === 3)
  const pad8 = await ctx8.newPage()
  await pad8.setViewportSize({ width: 1180, height: 820 })
  await pad8.goto(URL)
  await pad8.getByRole('button', { name: '부모 화면 보기' }).click()
  await pad8.getByRole('tab', { name: '주간 요약' }).click()
  await pad8.getByTestId('week-verdict').waitFor()
  await pad8.screenshot({ path: `${SHOTS}/ipad-landscape-week.png` })
  const ovf = await pad8.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  const ovf2 = await mom8.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check('8-4. 주간 요약 화면 가로 스크롤 없음 (아이폰, 아이패드 가로)', !ovf && !ovf2)
  await ctx8.close()

  // ===== 추가 : 틀린 문제 함께 확인 =====
  const ctx9 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx9)
  // 부모가 도연 문제집 등록
  const mom9a = await open(ctx9, '부모')
  await mom9a.getByRole('tab', { name: '도연' }).click()
  await mom9a.getByRole('button', { name: '문제집', exact: true }).click()
  await mom9a.getByTestId('books-form').getByLabel('문제집 이름').fill('기탄 수학 3-1')
  await mom9a.getByRole('button', { name: '등록' }).click()
  await mom9a.getByTestId('books-form').getByText('기탄 수학 3-1').waitFor()
  await mom9a.screenshot({ path: `${SHOTS}/iphone-books.png`, fullPage: true })
  await mom9a.close()
  const kid9 = await open(ctx9, '도연')
  await card(kid9, '수학 6문제 풀기').click()
  await kid9.locator('.bottom-bar button').click()
  await kid9.getByRole('button', { name: '공부 끝내기' }).click()
  await kid9.getByLabel('끝낸 분량').fill('6')
  await kid9.getByRole('button', { name: /틀린 문제 적기/ }).click()
  const opts = await kid9.locator('.wrong-box .pill').allTextContents()
  check('9-0. 아이 화면에는 부모가 등록한 문제집만 나옴(매쓰플랫·직접 입력 없음)', opts.includes('기탄 수학 3-1') && !opts.includes('매쓰플랫') && (await kid9.getByLabel('문제집 이름').count()) === 0, opts.join(', '))
  await kid9.getByRole('button', { name: '쎈 수학 3-1' }).click()
  await kid9.getByLabel('쪽').fill('40')
  await kid9.getByLabel('틀린 문제 번호').fill('3, 7')
  await kid9.getByRole('button', { name: '+ 다른 문제집·쪽도 적기' }).click()
  await kid9.getByRole('button', { name: '기탄 수학 3-1' }).click()
  await kid9.getByLabel('쪽').fill('12')
  await kid9.getByLabel('틀린 문제 번호').fill('5-6')
  await kid9.screenshot({ path: `${SHOTS}/iphone-wrong-input.png`, fullPage: true })
  await kid9.getByRole('button', { name: '기록하기' }).click()
  const ws = await kid9.getByTestId('wrong-saved').textContent()
  check('9-1. 도연이 분량 기록하면서 틀린 문제 4개(쎈 수학 40쪽 3·7번, 기탄 수학 12쪽 5·6번) 저장', ws.includes('4개'), ws)
  const mom9 = await open(ctx9, '부모')
  await mom9.getByRole('tab', { name: '도연' }).click()
  const badge = await mom9.getByTestId('pending-count').textContent()
  await mom9.getByRole('tab', { name: /같이 볼 문제/ }).click()
  const groups = await mom9.getByTestId('pending-group').count()
  await mom9.screenshot({ path: `${SHOTS}/iphone-review-pending.png`, fullPage: true })
  check('9-2. 부모 화면 "같이 볼 문제"에 4개, 교재별 2묶음', badge === '4' && groups === 2, `배지 ${badge}, 묶음 ${groups}`)
  const g1 = mom9.getByTestId('pending-group').filter({ hasText: '쎈 수학 3-1 40쪽' })
  await g1.getByRole('button', { name: '모두 확인' }).click()
  await mom9.waitForTimeout(300)
  const g2 = mom9.getByTestId('pending-group').filter({ hasText: '기탄 수학 3-1 12쪽' })
  await g2.locator('li', { hasText: '5번' }).getByRole('button', { name: '다시 풀기' }).click()
  await mom9.waitForTimeout(300)
  await g2.locator('li', { hasText: '6번' }).getByRole('button', { name: '✓ 확인' }).click()
  await mom9.waitForTimeout(300)
  const rt = await mom9.getByTestId('retry-text').textContent()
  const left9 = await mom9.getByTestId('pending-group').count()
  await mom9.screenshot({ path: `${SHOTS}/iphone-review-retry.png`, fullPage: true })
  check('9-3. 함께 확인 후 체크 → 목록에서 빠지고, 다시 풀 문제는 교재별로 모임', left9 === 0 && rt.trim() === '기탄 수학 3-1 12쪽: 5번', `남은 묶음 ${left9}, 다시 풀 문제 "${rt}"`)
  const ovf9 = await mom9.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  const ovf9k = await kid9.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check('9-4. 틀린 문제 화면 가로 스크롤 없음 (아이폰)', !ovf9 && !ovf9k)
  await ctx9.close()

  // ===== 시나리오 7 : 화면 크기 모의 테스트 =====
  const sizes = [
    ['iphone-portrait', devices['iPhone 15']],
    ['iphone-se', devices['iPhone SE']],
    ['ipad-portrait', devices['iPad (gen 7)']],
    ['ipad-landscape', devices['iPad (gen 7) landscape']],
  ]
  for (const [name, dev] of sizes) {
    const c = await browser.newContext({ ...dev })
    await resetDemo(c)
    const kid = await open(c, '도진')
    await kid.screenshot({ path: `${SHOTS}/${name}-child-list.png` })
    await card(kid, '수학 6문제 풀기').click()
    const startBtn = kid.locator('.bottom-bar button, .split-right .btn-xl').first()
    const sb = await startBtn.boundingBox()
    const vp = kid.viewportSize()
    await startBtn.click()
    await kid.getByTestId('remaining').waitFor()
    await kid.screenshot({ path: `${SHOTS}/${name}-child-timer.png` })
    const sideBySide = (await kid.locator('.split .task').count()) > 0 && (await kid.locator('.split-right [data-testid=remaining]').count()) === 1
    const parent = await open(c, '부모')
    await parent.getByRole('button', { name: '+ 과제 추가' }).click()
    await parent.screenshot({ path: `${SHOTS}/${name}-parent-form.png` })
    // 작은 버튼 / 가로 스크롤 검사
    const issues = await parent.evaluate(() => {
      const out = []
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('가로 스크롤')
      document.querySelectorAll('button, input, select').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.width && r.height && r.height < 44 && el.type !== 'date') out.push(`${el.textContent || el.ariaLabel || el.tagName} ${Math.round(r.height)}px`)
      })
      return out
    })
    const kidIssues = await kid.evaluate(() => {
      const out = []
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('가로 스크롤')
      document.querySelectorAll('button').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.width && r.height < 44) out.push(`${el.textContent} ${Math.round(r.height)}px`)
      })
      return out
    })
    const thumb = sb && (vp.width >= 760 || sb.y > vp.height * 0.7)
    check(`7. ${name} (${vp.width}×${vp.height}) 버튼 44px 이상·가로 스크롤 없음${vp.width < 760 ? '·공부 시작 버튼이 화면 아래쪽' : '·목록과 타이머 나란히'}`,
      issues.length === 0 && kidIssues.length === 0 && thumb && (vp.width < 760 || sideBySide),
      [...issues, ...kidIssues].join(', ') || `공부 시작 버튼 y=${Math.round(sb.y)}`)
    await c.close()
  }
} finally {
  await browser.close()
  server.kill()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 통과`)
process.exit(failed.length ? 1 : 0)
