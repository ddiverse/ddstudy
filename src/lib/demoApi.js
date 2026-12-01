// 미리보기(데모) 모드 : 서버 대신 이 브라우저 안에 데이터를 저장한다.
// 같은 브라우저의 여러 탭이 "서로 다른 기기"처럼 동기화된다. 실제 가족 사용은 Supabase 연결이 필요하다.
// 규칙은 supabase/schema.sql 의 서버 함수와 같게 맞췄다.
import { kstToday } from './util.js'

// 시안(미리보기) 빌드: 오늘 요일의 실제 기본 과제로 시작하고, 예전 시안 데이터와 섞이지 않게 따로 저장
const PREVIEW_PLAN = import.meta.env.VITE_PREVIEW_PLAN === '1'
const KEY = PREVIEW_PLAN ? 'ddstudy-preview-db-v3' : 'ddstudy-demo-db-v1'
const SESSION_KEY = 'ddstudy-demo-user'
const DOJIN = 'demo-child-dojin'
const DOYEON = 'demo-child-doyeon'
export const DEMO_USERS = [
  { email: 'parent@demo', label: '부모' },
  { email: 'dojin@demo', label: '도진' },
  { email: 'doyeon@demo', label: '도연' },
]

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
const nowIso = () => new Date().toISOString()

function seed() {
  const today = kstToday()
  const t = (child_id, subject, title, target_amount, unit, study_min, sort) => ({
    id: uid(), child_id, task_date: today, subject, title, target_amount, unit, study_min, break_min: 10,
    done_amount: 0, study_seconds: 0, sort, created_at: nowIso(), updated_at: nowIso(),
  })
  const db = {
    children: [
      { id: DOJIN, name: '도진', default_study_min: 45, default_break_min: 10, sort: 1 },
      { id: DOYEON, name: '도연', default_study_min: 45, default_break_min: 10, sort: 2 },
    ],
    members: [
      { email: 'parent@demo', role: 'parent', child_id: null, display_name: '엄마' },
      { email: 'dojin@demo', role: 'child', child_id: DOJIN, display_name: '도진' },
      { email: 'doyeon@demo', role: 'child', child_id: DOYEON, display_name: '도연' },
    ],
    tasks: [
      t(DOJIN, '수학', '수학 6문제 풀기', 6, '문제', 45, 1),
      t(DOJIN, '영어', '영어 단어 20개 외우기', 20, '단어', 20, 2),
      t(DOJIN, '국어 독해', '국어 독해 2지문 풀기', 2, '지문', 40, 3),
      t(DOYEON, '수학', '수학 6문제 풀기', 6, '문제', 40, 1),
      t(DOYEON, '영어', '영어 단어 5개 읽기', 5, '단어', 15, 2),
      t(DOYEON, '책 읽기', '책 15분 읽기', 15, '분', 15, 3),
    ],
    logs: [],
    timers: [],
    books: [
      { id: uid(), child_id: DOJIN, subject: '수학', name: '최상위 수학 6-1', sort: 0, created_at: nowIso() },
      { id: uid(), child_id: DOJIN, subject: '국어 독해', name: '빠작 비문학 독해', sort: 0, created_at: nowIso() },
      { id: uid(), child_id: DOYEON, subject: '수학', name: '쎈 수학 3-1', sort: 0, created_at: nowIso() },
      { id: uid(), child_id: DOYEON, subject: '수학', name: '디딤돌 기본 3-1', sort: 0, created_at: nowIso() },
    ],
    plan: [...dojinPlan(DOJIN), ...doyeonPlan(DOYEON)],
    events: dayEvents(DOJIN, DOYEON),
    school: [1, 2, 3, 4, 5].flatMap((d) => [
      { child_id: DOJIN, weekday: d, dismiss_time: d === 3 ? '14:30' : '15:20' },
      { child_id: DOYEON, weekday: d, dismiss_time: d === 3 ? '12:40' : '13:40' },
    ]),
  }
  if (PREVIEW_PLAN) {
    const [y, m, d] = today.split('-').map(Number)
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7
    db.tasks = db.plan.filter((p) => p.weekday === wd).map((p) => ({
      ...t(p.child_id, p.subject, p.title, p.target_amount, p.unit, p.study_min, p.sort), break_min: p.break_min,
    }))
  }
  return db
}

// 고정 일정 (supabase/008_day_events.sql 과 같은 내용)
function dayEvents(DJ, DY) {
  const out = []
  const ev = (child_id, weekday, kind, title, note, start_time, end_time = null) =>
    out.push({ id: uid(), child_id, weekday, kind, title, note, start_time: start_time + ':00', end_time: end_time && end_time + ':00' })
  ev(DJ, 1, 'arrive', '집에 와요', '', '15:00')
  ev(DJ, 1, 'fixed', '역사 수업', '5:20에 공부를 끝내고 10분 동안 출발 준비', '17:30', '19:10')
  ev(DJ, 1, 'meal', '저녁 식사', '역사 수업 끝나고 와서 먹어요', '19:10', '20:00')
  ev(DJ, 2, 'arrive', '집에 와요', '줄넘기 끝나고', '16:10')
  ev(DJ, 3, 'arrive', '집에 와요', '1:40 하교, 줄넘기 끝나고', '16:10')
  ev(DJ, 4, 'arrive', '집에 와요', '줄넘기, 논술 끝나고', '18:00')
  ev(DJ, 5, 'arrive', '집에 와요', '방과후 수업 끝나고', '16:20')
  for (let d = 2; d <= 7; d++) ev(DJ, d, 'meal', '저녁 식사', '30분~1시간', '19:00', '20:00')
  for (let d = 1; d <= 7; d++) { ev(DJ, d, 'fun', '넷플릭스', '', '20:30', '21:30'); ev(DJ, d, 'sleep', '잘 시간', '', '22:30') }
  for (let d = 1; d <= 3; d++) ev(DY, d, 'arrive', '집에 와요', '줄넘기 끝나고', '16:00')
  ev(DY, 4, 'arrive', '집에 와요', '', '13:40')
  ev(DY, 5, 'arrive', '집에 와요', '오빠와 함께', '16:20')
  for (let d = 1; d <= 7; d++) { ev(DY, d, 'meal', '저녁 식사', '30분~1시간', '19:00', '20:00'); ev(DY, d, 'fun', '넷플릭스', '', '20:30', '21:30') }
  return out
}

// 도연이 기본 세트 (supabase/006_plan.sql 과 같은 내용)
function doyeonPlan(child_id) {
  const M = { 1: 25, 2: 20, 3: 25, 4: 25, 5: 20, 6: 25, 7: 15 }
  const out = []
  const add = (weekday, sort, subject, title, target_amount, unit, study_min, fill_daily = false) =>
    out.push({ id: uid(), child_id, weekday, sort, subject, title, target_amount, unit, study_min, break_min: 10, fill_daily, created_at: nowIso() })
  for (let d = 1; d <= 7; d++) {
    if (d === 7) add(d, 1, '수학', '수학 3-1 이번 주 틀린 문제 복습', 5, '문제', M[d], true)
    else add(d, 1, '수학', '수학 3-1', 2, '쪽', M[d], true)
    if (d <= 5) add(d, 2, '영어', '영어 파닉스 · 처음 보는 단어 3개 혼자 읽기', 3, '단어', 20)
    else add(d, 2, '영어', '영어 파닉스 · 배운 규칙 복습', 20, '분', 20)
    if (d === 2 || d === 6) add(d, 3, '국어 독해', '국어 독해 지문 1개 읽고 문제 풀기', 1, '지문', 15)
    if (d === 4 || d === 6) add(d, 4, '한자', '한자 음과 뜻 읽고 써보기', 10, '분', 10)
    if (d === 4 || d === 5) add(d, 5, '타자', '컴퓨터 타자 연습', 10, '분', 10)
    add(d, 6, '책 읽기', '글책 읽고 공책에 1~2문장 쓰기', 20, '분', 20)
  }
  return out
}

// 도진이 기본 세트 (supabase/006_plan.sql 과 같은 내용)
function dojinPlan(child_id) {
  const M = { 1: 40, 2: 60, 3: 60, 4: 30, 5: 50, 6: 60, 7: 40 } // 수학 6-2 현행 + 중1 선행 한 카드
  const out = []
  const add = (weekday, sort, subject, title, target_amount, unit, study_min, fill_daily = false) =>
    out.push({ id: uid(), child_id, weekday, sort, subject, title, target_amount, unit, study_min, break_min: 10, fill_daily, created_at: nowIso() })
  for (let d = 1; d <= 7; d++) {
    if (d === 4 || d === 7) add(d, 1, '수학', '수학 복습 (오답·대표 문제)', 5, '문제', M[d], true)
    else add(d, 1, '수학', '수학 6-2 현행 + 중1 선행', 4, '쪽', M[d], true)
    add(d, 2, '영어', '영단어 12개 익히고 예문에 써보기', 12, '단어', 30)
    if (d === 1 || d === 3) add(d, 3, '영어', '영어 문법 개념 1개와 문제 풀이', d === 1 ? 20 : 25, '분', d === 1 ? 20 : 25)
    if (d === 5) add(d, 3, '영어', '영어 문법 이번 주 오답 다시 풀기', 25, '분', 25)
    if (d === 2 || d === 6) add(d, 3, '국어 독해', '국어 독해 지문 1개, 답의 근거에 밑줄', 1, '지문', 20)
  }
  return out
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const db = JSON.parse(raw)
      if (!db.plan) db.plan = [...dojinPlan(DOJIN), ...doyeonPlan(DOYEON)]
      if (!db.plan.some((x) => x.child_id === DOYEON)) db.plan.push(...doyeonPlan(DOYEON)) // 예전 미리보기 데이터에도 기본 세트 넣기
      if (!db.events) db.events = dayEvents(DOJIN, DOYEON)
      return db
    }
  } catch { /* ignore */ }
  const db = seed()
  save(db)
  return db
}
function save(db) { localStorage.setItem(KEY, JSON.stringify(db)) }

const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ddstudy-demo') : null
const listeners = new Set()
function notifyAll() {
  bc?.postMessage('changed')
  listeners.forEach((f) => f())
}
bc && (bc.onmessage = () => listeners.forEach((f) => f()))

// 여러 탭에서 동시에 눌러도 한 번에 하나씩 처리 (서버의 행 잠금 역할)
async function tx(fn) {
  const run = () => {
    const db = load()
    const out = fn(db)
    save(db)
    return out
  }
  const result = navigator.locks ? await navigator.locks.request(KEY, run) : run()
  notifyAll()
  return result
}

function forbidden() { const e = new Error('forbidden'); e.code = '42501'; throw e }
function meOf(db) {
  const email = sessionStorage.getItem(SESSION_KEY)
  return db.members.find((m) => m.email === email) || null
}
function canAccess(db, childId) {
  const m = meOf(db)
  return !!m && (m.role === 'parent' || m.child_id === childId)
}
function elapsedOf(a) {
  let e = a.elapsed_before
  if (a.status === 'running' && a.run_started_at) e += Math.max(0, Math.floor((Date.now() - new Date(a.run_started_at)) / 1000))
  return Math.min(a.duration_seconds, e)
}

export function createDemoApi() {
  const authCbs = new Set()
  const emitAuth = () => authCbs.forEach((cb) => cb(sessionStorage.getItem(SESSION_KEY) ? { email: sessionStorage.getItem(SESSION_KEY) } : null))

  const startTimer = (kind) => (taskId) => tx((db) => {
    const t = db.tasks.find((x) => x.id === taskId)
    if (!t || !canAccess(db, t.child_id)) forbidden()
    if (db.timers.some((a) => a.child_id === t.child_id)) return { ok: false, reason: 'timer_exists' }
    const a = {
      child_id: t.child_id, id: uid(), kind, task_id: t.id, status: 'running',
      duration_seconds: (kind === 'study' ? t.study_min : Math.max(1, t.break_min)) * 60,
      elapsed_before: 0, run_started_at: nowIso(), created_at: nowIso(), updated_at: nowIso(),
    }
    db.timers.push(a)
    return { ok: true, timer: a }
  })

  return {
    isDemo: true,
    async getSession() {
      const e = sessionStorage.getItem(SESSION_KEY)
      return e ? { email: e } : null
    },
    onAuthChange(cb) { authCbs.add(cb); return () => authCbs.delete(cb) },
    async demoSignIn(email) { sessionStorage.setItem(SESSION_KEY, email); emitAuth() },
    async signInWithGoogle() { throw new Error('미리보기 모드에서는 구글 로그인 대신 아래 버튼으로 들어가요.') },
    async signOut() { sessionStorage.removeItem(SESSION_KEY); emitAuth() },
    resetDemo() { localStorage.removeItem(KEY); notifyAll() },

    async getMe() {
      const db = load()
      const m = meOf(db)
      if (!m) return { registered: false }
      return { registered: true, ...m, children: db.children.filter((c) => canAccess(db, c.id)) }
    },
    async getDay(childId, date) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return {
        server_now: nowIso(),
        tasks: db.tasks.filter((t) => t.child_id === childId && t.task_date === date)
          .sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at)),
        timer: db.timers.find((a) => a.child_id === childId) || null,
      }
    },
    // 타이머가 가리키는 과제 하나 (전날 과제일 수도 있음)
    async getTask(id) {
      const db = load()
      const t = db.tasks.find((x) => x.id === id)
      if (!t) return null
      if (!canAccess(db, t.child_id)) forbidden()
      return t
    },
    startStudy: startTimer('study'),
    startBreak: startTimer('break'),
    setTimerState: (timerId, action) => tx((db) => {
      const a = db.timers.find((x) => x.id === timerId)
      if (!a) return { ok: false, reason: 'no_timer' }
      if (!canAccess(db, a.child_id)) forbidden()
      if (action === 'pause' && a.status === 'running') Object.assign(a, { elapsed_before: elapsedOf(a), run_started_at: null, status: 'paused' })
      else if (action === 'resume' && a.status === 'paused') Object.assign(a, { run_started_at: nowIso(), status: 'running' })
      else if (action === 'stop' && a.status !== 'stopped') Object.assign(a, { elapsed_before: elapsedOf(a), run_started_at: null, status: 'stopped' })
      a.updated_at = nowIso()
      return { ok: true, timer: a }
    }),
    recordStudy: (timerId, amount) => tx((db) => {
      const a = db.timers.find((x) => x.id === timerId && x.kind === 'study')
      if (!a || db.logs.some((l) => l.timer_id === timerId)) return { ok: false, reason: 'already_saved' }
      if (!canAccess(db, a.child_id)) forbidden()
      const secs = elapsedOf(a)
      db.logs.push({ id: uid(), timer_id: a.id, task_id: a.task_id, child_id: a.child_id, study_seconds: secs, amount, created_at: nowIso() })
      const t = db.tasks.find((x) => x.id === a.task_id)
      t.done_amount += amount
      t.study_seconds += secs
      t.updated_at = nowIso()
      db.timers = db.timers.filter((x) => x.id !== a.id)
      return { ok: true, task: t, study_seconds: secs, amount }
    }),
    finishBreak: (timerId) => tx((db) => {
      const a = db.timers.find((x) => x.id === timerId && x.kind === 'break')
      if (a && !canAccess(db, a.child_id)) forbidden()
      db.timers = db.timers.filter((x) => x.id !== timerId)
      return { ok: true }
    }),

    saveTask: (task) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      const fields = ['child_id', 'task_date', 'subject', 'title', 'target_amount', 'unit', 'study_min', 'break_min', 'sort']
      if (task.id) {
        const t = db.tasks.find((x) => x.id === task.id)
        fields.forEach((f) => { if (task[f] !== undefined) t[f] = task[f] })
        t.updated_at = nowIso()
        return t
      }
      const t = { id: uid(), done_amount: 0, study_seconds: 0, created_at: nowIso(), updated_at: nowIso(), sort: 0 }
      fields.forEach((f) => { if (task[f] !== undefined) t[f] = task[f] })
      db.tasks.push(t)
      return t
    }),
    deleteTask: (id) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.tasks = db.tasks.filter((t) => t.id !== id)
      db.timers = db.timers.filter((a) => a.task_id !== id)
      db.logs = db.logs.filter((l) => l.task_id !== id)
    }),
    async getWeek(childId, from, to) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return db.tasks.filter((t) => t.child_id === childId && t.task_date >= from && t.task_date <= to)
        .sort((a, b) => a.task_date.localeCompare(b.task_date) || a.sort - b.sort)
    },
    async getSchoolTimes(childId) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.school || []).filter((r) => r.child_id === childId)
    },
    saveSchoolTimes: (childId, times) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.school = (db.school || []).filter((r) => r.child_id !== childId)
      for (let d = 1; d <= 7; d++) if (times[d]) db.school.push({ child_id: childId, weekday: d, dismiss_time: times[d] })
    }),
    setArrival: (childId, time) => tx((db) => {
      if (!canAccess(db, childId)) forbidden()
      const d = kstToday()
      const t = time || new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
      db.arrivals = (db.arrivals || []).filter((a) => !(a.child_id === childId && a.arrive_date === d))
      db.arrivals.push({ child_id: childId, arrive_date: d, arrived_at: `${t.slice(0, 5)}:00` })
      return { arrive_date: d, arrived_at: `${t.slice(0, 5)}:00` }
    }),
    // 평일 '집에 왔어요' 뒤 30분 쉬기 (supabase/007_home_break.sql 과 같은 규칙)
    startHomeBreak: (childId) => tx((db) => {
      if (!canAccess(db, childId)) forbidden()
      const d = kstToday()
      const [y, m, dd] = d.split('-').map(Number)
      const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay()
      if (dow === 0 || dow === 6) return { ok: false, reason: 'weekend' }
      const arr = (db.arrivals || []).find((a) => a.child_id === childId && a.arrive_date === d)
      if (!arr) return { ok: false, reason: 'no_arrival' }
      const nowHm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date())
      const sec = (t) => { const [h, mi, s] = t.split(':').map(Number); return h * 3600 + mi * 60 + (s || 0) }
      const used = Math.max(0, sec(nowHm) - sec(arr.arrived_at))
      if (used >= 30 * 60 - 60) return { ok: false, reason: 'over' }
      if (db.timers.some((a) => a.child_id === childId)) return { ok: false, reason: 'timer_exists' }
      const a = {
        child_id: childId, id: uid(), kind: 'break', task_id: null, status: 'running',
        duration_seconds: 30 * 60, elapsed_before: used, run_started_at: nowIso(), created_at: nowIso(), updated_at: nowIso(),
      }
      db.timers.push(a)
      return { ok: true, timer: a }
    }),
    async getDayEvents(childId) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.events || []).filter((e) => e.child_id === childId)
    },
    async getArrivals(childId, from, to) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.arrivals || []).filter((a) => a.child_id === childId && a.arrive_date >= from && a.arrive_date <= to)
    },
    async getBooks(childId) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.books || []).filter((b) => b.child_id === childId)
    },
    saveBook: (b) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.books = db.books || []
      if (b.id) { const x = db.books.find((y) => y.id === b.id); Object.assign(x, { subject: b.subject || '', name: b.name.trim() }); return x }
      const x = { id: uid(), child_id: b.child_id, subject: b.subject || '', name: b.name.trim(), sort: 0, created_at: nowIso() }
      db.books.push(x)
      return x
    }),
    deleteBook: (id) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.books = (db.books || []).filter((b) => b.id !== id)
    }),
    addWrongItems: (taskId, source, page, numbers) => tx((db) => {
      const t = db.tasks.find((x) => x.id === taskId)
      if (!t || !canAccess(db, t.child_id)) forbidden()
      db.wrong = db.wrong || []
      let n = 0
      for (const raw of numbers) {
        const no = String(raw).trim()
        if (!no || no.length > 20) continue
        db.wrong.push({ id: uid(), child_id: t.child_id, task_id: t.id, item_date: t.task_date, subject: t.subject,
          source: source.trim().slice(0, 40), page: (page || '').trim().slice(0, 20), problem_no: no,
          status: 'pending', checked_at: null, created_at: nowIso() })
        if (++n >= 100) break
      }
      return n
    }),
    async getWrongItems(childId) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.wrong || []).filter((w) => w.child_id === childId)
        .sort((a, b) => b.item_date.localeCompare(a.item_date) || a.created_at.localeCompare(b.created_at))
    },
    setWrongStatus: (ids, status) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      ;(db.wrong || []).forEach((w) => { if (ids.includes(w.id)) Object.assign(w, { status, checked_at: status === 'pending' ? null : nowIso() }) })
    }),
    deleteWrongItem: (id) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.wrong = (db.wrong || []).filter((w) => w.id !== id)
    }),
    async getPlan(childId) {
      const db = load()
      if (!canAccess(db, childId)) forbidden()
      return (db.plan || []).filter((x) => x.child_id === childId)
        .sort((a, b) => a.weekday - b.weekday || a.sort - b.sort || a.created_at.localeCompare(b.created_at))
    },
    savePlanItem: (it) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.plan = db.plan || []
      const f = ['child_id', 'weekday', 'sort', 'subject', 'title', 'target_amount', 'unit', 'study_min', 'break_min', 'fill_daily']
      let x = it.id && db.plan.find((y) => y.id === it.id)
      if (!x) { x = { id: uid(), created_at: nowIso(), sort: 0, fill_daily: false }; db.plan.push(x) }
      f.forEach((k) => { if (it[k] !== undefined) x[k] = it[k] })
      return x
    }),
    deletePlanItem: (id) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      db.plan = (db.plan || []).filter((x) => x.id !== id)
    }),
    updateChild: (id, patch) => tx((db) => {
      if (meOf(db)?.role !== 'parent') forbidden()
      const c = db.children.find((x) => x.id === id)
      Object.assign(c, patch)
      return c
    }),

    subscribe(_childId, cb) {
      listeners.add(cb)
      const onStorage = (e) => { if (e.key === KEY) cb() }
      window.addEventListener('storage', onStorage)
      return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage) }
    },
  }
}
