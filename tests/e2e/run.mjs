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
    if (who === '부모') await p.getByRole('tab', { name: '하루 과제' }).click()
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
  async function studyStart(p, title) {
    await card(p, title).click()
    await p.locator('.bottom-bar button, .split-right .btn-xl').first().click()
    await p.getByRole('button', { name: '공부 끝내기' }).waitFor()
  }
  function isWeekdayKst() {
    const w = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' }).format(new Date())
    return w !== 'Sat' && w !== 'Sun'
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
  // 평일이면 30분 쉬기가 먼저 켜짐 → 끄고 도착 시간 고치기 확인
  if (isWeekdayKst()) {
    await kid8.getByRole('button', { name: '쉬기 끝내기' }).click()
    await kid8.getByRole('button', { name: '고치기' }).waitFor()
  }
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
  const noWrong = (await kid9.getByRole('button', { name: /틀린 문제/ }).count()) === 0
  await kid9.screenshot({ path: `${SHOTS}/iphone-record.png`, fullPage: true })
  await kid9.getByRole('button', { name: '기록하기' }).click()
  await kid9.getByTestId('result').waitFor()
  check('9-1. 아이 분량 기록 화면에 틀린 문제 적기가 없음 (분량만 기록)', noWrong)
  // 부모 '같이 볼 문제' 화면은 그대로 동작하는지 (데이터를 직접 넣어 확인)
  await kid9.evaluate(() => {
    const k = 'ddstudy-demo-db-v1'
    const d = JSON.parse(localStorage.getItem(k))
    const t = d.tasks.find((x) => x.child_id === d.children[1].id && x.subject === '수학')
    const w = (src, page, n) => ({ id: 'w' + src + n, child_id: t.child_id, task_id: t.id, item_date: t.task_date, subject: '수학', source: src, page, problem_no: n, status: 'pending', checked_at: null, created_at: new Date().toISOString() })
    d.wrong = [w('쎈 수학 3-1', '40', '3'), w('쎈 수학 3-1', '40', '7'), w('기탄 수학 3-1', '12', '5'), w('기탄 수학 3-1', '12', '6')]
    localStorage.setItem(k, JSON.stringify(d))
  })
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

  // ===== 추가 : 부모 화면 (오늘 한눈에, 과제 불러오기·반복, 틀린 문제 과제로 내기) =====
  const ctx10 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx10)
  const kid10 = await open(ctx10, '도진')
  await card(kid10, '수학 6문제 풀기').click()
  await kid10.locator('.bottom-bar button, .split-right .btn-xl').first().click()
  await kid10.getByTestId('remaining').waitFor()
  const mom10 = await ctx10.newPage()
  await mom10.goto(URL)
  await mom10.getByRole('button', { name: '부모 화면 보기' }).click()
  await mom10.getByTestId('today-도진').waitFor()
  await mom10.waitForTimeout(500)
  const nowDj = await mom10.getByTestId('today-도진').getByTestId('today-now').textContent()
  const nowDy = await mom10.getByTestId('today-도연').getByTestId('today-now').textContent()
  await mom10.screenshot({ path: `${SHOTS}/iphone-parent-today.png`, fullPage: true })
  check('10-1. 오늘 한눈에: 두 아이가 함께 보이고, 도진이 공부 중 표시', nowDj.includes('수학 6문제 풀기') && nowDj.includes('공부 중') && nowDy.includes('공부하지 않아요'), `${nowDj} / ${nowDy}`)
  await mom10.getByTestId('today-도연').getByRole('button', { name: '과제 관리' }).click()
  await mom10.getByRole('button', { name: '다음날' }).click()
  await mom10.getByRole('button', { name: '📋 다른 날 과제 불러오기' }).click()
  await mom10.getByTestId('copy-panel').locator('li').first().waitFor()
  await mom10.getByTestId('copy-panel').locator('li', { hasText: '책 15분' }).locator('input').uncheck()
  await mom10.screenshot({ path: `${SHOTS}/iphone-parent-copy.png`, fullPage: true })
  await mom10.getByRole('button', { name: /2개 .*불러오기/ }).click()
  await mom10.locator('.ptask', { hasText: '영어 단어 5개 읽기' }).waitFor()
  const copied = await mom10.locator('.ptask').count()
  check('10-2. 어제(=보고 있는 날 전날) 과제 중 고른 2개만 불러오기', copied === 2, `${copied}개`)
  await mom10.getByRole('button', { name: '+ 과제 추가' }).click()
  await mom10.getByRole('button', { name: '책 읽기' }).click()
  await mom10.getByRole('button', { name: '평일' }).click()
  await mom10.getByLabel('반복 기간').selectOption('2')
  const rc = await mom10.getByTestId('repeat-count').textContent()
  await mom10.screenshot({ path: `${SHOTS}/iphone-parent-repeat.png`, fullPage: true })
  await mom10.getByRole('button', { name: /일에 저장/ }).click()
  await mom10.waitForTimeout(400)
  const d10 = await db(mom10)
  const reps = d10.tasks.filter((t) => t.child_id === 'demo-child-doyeon' && t.title === '책 15분 읽기').length
  const wds = new Set(d10.tasks.filter((t) => t.child_id === 'demo-child-doyeon' && t.title === '책 15분 읽기').map((t) => new Date(t.task_date + 'T00:00:00Z').getUTCDay()))
  check('10-3. 평일 2주 반복 → 평일에만 과제 생성 (원래 1개 + 새로 10개)', reps === 11 && !wds.has(0) && !wds.has(6), `${rc}, 총 ${reps}개`)
  // 틀린 문제 → 다시 풀기 → 과제로 내기
  await mom10.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ddstudy-demo-db-v1'))
    const t = db.tasks.find((x) => x.child_id === 'demo-child-doyeon' && x.subject === '수학')
    db.wrong = ['3', '7', '9'].map((n, i) => ({ id: 'w' + i, child_id: t.child_id, task_id: t.id, item_date: t.task_date, subject: '수학', source: '쎈 수학 3-1', page: '40', problem_no: n, status: 'pending', checked_at: null, created_at: new Date().toISOString() }))
    localStorage.setItem('ddstudy-demo-db-v1', JSON.stringify(db))
  })
  await mom10.reload()
  await mom10.getByRole('tab', { name: /같이 볼 문제/ }).click()
  await mom10.getByRole('tab', { name: '도연' }).click()
  const grp = mom10.getByTestId('pending-group').first()
  await grp.locator('li', { hasText: '9번' }).getByRole('button', { name: '9번 지우기' }).click()
  await grp.locator('li', { hasText: '9번' }).getByRole('button', { name: '9번 지우기' }).click()
  await mom10.waitForTimeout(300)
  await mom10.getByRole('button', { name: '모두 다시 풀기' }).click()
  await mom10.getByTestId('retry-group').waitFor()
  await mom10.getByRole('button', { name: '과제로 내기' }).click()
  await mom10.screenshot({ path: `${SHOTS}/iphone-review-assign.png`, fullPage: true })
  await mom10.getByTestId('assign-form').getByRole('button', { name: /과제로 넣기/ }).click()
  await mom10.waitForTimeout(400)
  const d10b = await db(mom10)
  const asg = d10b.tasks.find((t) => t.title === '쎈 수학 3-1 40쪽 3, 7번 다시 풀기')
  check('10-4. 잘못 적은 번호 지우기 + 모두 다시 풀기 + 내일 과제로 내기', d10b.wrong.length === 2 && asg && asg.target_amount === 2 && asg.child_id === 'demo-child-doyeon', asg ? `${asg.task_date} ${asg.title} ${asg.target_amount}문제` : '과제 없음')
  const ovf10 = await mom10.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check('10-5. 새 부모 화면 가로 스크롤 없음 (아이폰)', !ovf10)
  await ctx10.close()
  for (const [name, dev] of [['ipad-landscape', devices['iPad (gen 7) landscape']], ['ipad-portrait', devices['iPad (gen 7)']]]) {
    const c = await browser.newContext({ ...dev })
    await resetDemo(c)
    const p = await c.newPage()
    await p.goto(URL)
    await p.getByRole('button', { name: '부모 화면 보기' }).click()
    await p.getByTestId('today-도연').waitFor()
    await p.waitForTimeout(300)
    const a = await p.getByTestId('today-도진').boundingBox(), b = await p.getByTestId('today-도연').boundingBox()
    await p.screenshot({ path: `${SHOTS}/${name}-parent-today.png` })
    check(`10-6. ${name} 오늘 한눈에: 두 아이 나란히`, Math.abs(a.y - b.y) < 2 && b.x > a.x)
    await c.close()
  }

  // ===== 추가 : 요일별 기본 과제 (도진이 기본 세트) =====
  const ctx11 = await browser.newContext({ ...devices['iPhone 15'] })
  await resetDemo(ctx11)
  const mom11 = await open(ctx11, '부모')
  await mom11.getByRole('tab', { name: '기본 과제' }).click()
  await mom11.getByRole('tab', { name: /^월/ }).click()
  const monCards = await mom11.getByTestId('plan-day').locator('.plan-item').count()
  const monTot = await mom11.getByTestId('plan-total').textContent()
  await mom11.screenshot({ path: `${SHOTS}/iphone-plan-monday.png`, fullPage: true })
  check('11-1. 도진 월요일 3장(수학→영단어→문법), 공부 1시간 30분 + 쉬기 20분 = 1시간 50분 (3:30~5:20)', monCards === 3 && monTot.includes('1시간 30분') && monTot.includes('쉬기 20분') && monTot.includes('1시간 50분'), `${monCards}장 / ${monTot}`)
  await mom11.getByRole('tab', { name: /^목/ }).click()
  const thu = await mom11.getByTestId('plan-day').locator('.task-title').allTextContents()
  check('11-2. 목요일: 수학 복습 → 영단어 2장', thu.length === 2 && thu[0].startsWith('수학 복습') && thu[1].startsWith('영단어'), thu.join(' / '))
  await mom11.getByTestId('apply-panel').getByRole('button', { name: /넣기/ }).click()
  await mom11.waitForTimeout(500)
  const d11 = await db(mom11)
  const n1 = d11.tasks.filter((t) => t.child_id === 'demo-child-dojin').length
  await mom11.getByTestId('apply-panel').getByRole('button', { name: /넣기/ }).click()
  await mom11.waitForTimeout(500)
  const n2 = (await db(mom11)).tasks.filter((t) => t.child_id === 'demo-child-dojin').length
  check('11-3. 그 주 일요일까지 한 번에 넣기, 두 번 눌러도 겹치지 않음', n1 > 3 && n1 === n2, `${n1} → ${n2}`)
  await mom11.getByRole('tab', { name: '하루 과제' }).click()
  const hint = await mom11.locator('.ptask .fill-hint').count()
  // 비어 있는 날 → 기본 과제 넣기
  for (let i = 0; i < 9; i++) await mom11.getByRole('button', { name: '다음날' }).click()
  await mom11.getByTestId('apply-day').getByRole('button').click()
  await mom11.locator('.ptask').first().waitFor()
  const filled = await mom11.locator('.ptask').count()
  await mom11.screenshot({ path: `${SHOTS}/iphone-plan-applied.png`, fullPage: true })
  check('11-4. 범위 입력 표시 + 빈 날에 기본 과제 버튼으로 채우기', hint === 1 && filled >= 3, `표시 ${hint}, ${filled}개`)
  await mom11.getByRole('tab', { name: '도연' }).click()
  await mom11.getByRole('tab', { name: '기본 과제' }).click()
  await mom11.getByRole('tab', { name: /^목/ }).click()
  const dyThu = await mom11.getByTestId('plan-total').textContent()
  const dyThuN = await mom11.getByTestId('plan-day').locator('.plan-item').count()
  await mom11.screenshot({ path: `${SHOTS}/iphone-plan-doyeon-thu.png`, fullPage: true })
  check('11-6. 도연 목요일 기본 과제 5장 (수학·파닉스·한자·타자·글책), 공부 1시간 25분', dyThuN === 5 && dyThu.includes('공부 1시간 25분'), `${dyThuN}장 / ${dyThu}`)
  const ovf11 = await mom11.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check('11-5. 기본 과제 화면 가로 스크롤 없음 (아이폰)', !ovf11)
  await ctx11.close()

  // ===== 추가 : 평일 '집에 왔어요' 뒤 30분 쉬기 (아이폰 + 아이패드 동기화) =====
  {
    const ctxH = await browser.newContext()
    await resetDemo(ctxH)
    const phone = await open(ctxH, '도진', { width: 393, height: 852 })
    const pad = await open(ctxH, '도진', { width: 1180, height: 820 })
    await phone.getByRole('button', { name: '🏠 집에 왔어요' }).click()
    if (isWeekdayKst()) {
      await phone.getByText('어서 와요! 푹 쉬어요').waitFor()
      const t1 = await phone.getByTestId('remaining').textContent()
      await pad.getByText('어서 와요! 푹 쉬어요').waitFor()
      const t2 = await pad.getByTestId('remaining').textContent()
      await phone.screenshot({ path: `${SHOTS}/iphone-home-break.png` })
      await pad.screenshot({ path: `${SHOTS}/ipad-home-break.png` })
      check('H-1. 평일 집에 왔어요 → 30분 쉬기가 아이폰·아이패드에 같이 보임', /^(30:00|29:\d\d)$/.test(t1) && t1 === t2, `${t1} / ${t2}`)
      await pad.getByRole('button', { name: '쉬기 끝내기' }).click()
      await phone.getByRole('button', { name: '할 공부를 골라요' }).waitFor()
      check('H-2. 아이패드에서 쉬기 끝내기 → 아이폰도 오늘 할 일로', true)
      // 도착 시간을 다시 고쳐도 쉬기가 또 켜지지 않음
      await phone.getByRole('button', { name: '고치기' }).click()
      await phone.getByLabel('집 도착 시간').fill('15:00')
      await phone.getByRole('button', { name: '저장' }).click()
      await phone.getByText('오후 3:00에 집에 왔어요').waitFor()
      check('H-3. 도착 시간을 고쳐도 쉬기가 다시 켜지지 않음', !(await phone.getByText('어서 와요! 푹 쉬어요').isVisible()))
    } else {
      await phone.getByRole('button', { name: '고치기' }).waitFor()
      check('H-1. 주말에는 집에 왔어요를 눌러도 쉬기가 켜지지 않음', !(await phone.getByText('어서 와요! 푹 쉬어요').isVisible()))
    }
    await ctxH.close()
  }

  // ===== 추가 : 도연 '글책 읽고 공책에 쓰기' 질문 5개 =====
  {
    const ctxN = await browser.newContext({ ...devices['iPhone 15'] })
    await resetDemo(ctxN)
    const kid = await open(ctxN, '도연')
    await kid.evaluate(() => {
      const k = 'ddstudy-demo-db-v1'
      const d = JSON.parse(localStorage.getItem(k))
      const t = d.tasks.find((x) => x.child_id === d.children[1].id)
      d.tasks.push({ ...t, id: 'nb-1', subject: '책 읽기', title: '글책 읽고 공책에 1~2문장 쓰기', target_amount: 20, unit: '분', study_min: 20, sort: 99 })
      localStorage.setItem(k, JSON.stringify(d))
    })
    await kid.reload(); await kid.waitForSelector('h1')
    await studyStart(kid, '글책 읽고 공책에')
    await kid.getByRole('button', { name: /공책에 쓸 질문 보기/ }).click()
    const n = await kid.locator('.nb-questions li').count()
    const fmt = await kid.locator('.nb-format').textContent()
    await kid.screenshot({ path: `${SHOTS}/iphone-notebook.png`, fullPage: true })
    check('N-1. 공부 중에 질문 5개와 공책 쓰는 방법이 보임', n === 5 && fmt.includes('질문 번호'), `질문 ${n}개`)
    const endVisible = await kid.getByRole('button', { name: '공부 끝내기' }).isVisible()
    check('N-2. 질문을 펼쳐도 공부 끝내기 버튼을 누를 수 있음', endVisible)
    await ctxN.close()
  }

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
