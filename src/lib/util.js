// 한국 시간(Asia/Seoul) 기준 날짜와 표시용 도우미

const kstFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function kstToday(now = Date.now()) {
  return kstFmt.format(new Date(now)) // YYYY-MM-DD
}

export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
export function dateLabel(ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  const w = WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}월 ${d}일 (${w})`
}

// 타이머 계산. nowMs 는 서버 시각 기준(기기 시계 보정 후)
export function timerInfo(timer, nowMs) {
  if (!timer) return null
  let elapsed = timer.elapsed_before
  if (timer.status === 'running' && timer.run_started_at) {
    elapsed += Math.max(0, (nowMs - new Date(timer.run_started_at).getTime()) / 1000)
  }
  elapsed = Math.min(timer.duration_seconds, elapsed)
  const remaining = Math.max(0, timer.duration_seconds - elapsed)
  return { elapsed, remaining, expired: remaining <= 0, ...timer }
}

export function clock(sec) {
  const s = Math.ceil(sec)
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

export function minutesText(sec) {
  if (!sec) return '0분'
  if (sec < 60) return '1분 미만'
  const m = Math.floor(sec / 60)
  const h = Math.floor(m / 60)
  if (h === 0) return `${m}분`
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`
}

export const SUBJECTS = ['수학', '영어', '국어 독해', '책 읽기']
export const UNITS = ['문제', '쪽', '지문', '단어', '권', '분', '개']
export const STUDY_PRESETS = [10, 15, 20, 30, 40, 45, 50]
export const BREAK_PRESETS = [5, 10, 15]

const VERB = { 문제: '풀기', 지문: '풀기', 쪽: '읽기', 권: '읽기', 분: '읽기', 단어: '외우기', 개: '하기' }

// '수학 6문제 풀기', '영어 단어 5개 읽기', '책 15분 읽기' 같은 제목 자동 만들기
export function autoTitle(subject, n, unit) {
  const subj = subject === '책 읽기' ? '책' : subject
  const amount = unit === '단어' ? `단어 ${n}개` : `${n}${unit}`
  return `${subj} ${amount} ${VERB[unit] || '하기'}`.trim()
}

export function amountText(n, unit) {
  return unit === '단어' ? `${n}개` : `${n}${unit}`
}

export function progressText(task) {
  return `${task.done_amount}/${task.target_amount}${unit2(task.unit)}`
}
function unit2(unit) { return unit === '단어' ? '개' : unit }

export function taskStatus(task, timer) {
  if (timer && timer.kind === 'study' && timer.task_id === task.id) return '진행 중'
  if (task.done_amount >= task.target_amount) return '완료'
  if (task.done_amount > 0 || task.study_seconds > 0) return '일부 완료'
  return '시작 전'
}

export const STATUS_CLASS = { '시작 전': 'st-todo', '진행 중': 'st-doing', '일부 완료': 'st-part', '완료': 'st-done' }

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] // 1..7

// ISO 요일 1=월 … 7=일
export function isoWeekday(ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7
}
export function weekStart(ymd) { return addDays(ymd, 1 - isoWeekday(ymd)) }

// '15:10:00' → '오후 3:10'
export function timeLabel(t) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const ap = h < 12 ? '오전' : '오후'
  const hh = h % 12 || 12
  return `${ap} ${hh}:${String(m).padStart(2, '0')}`
}

// '3, 7, 12' / '3 7 12' / '5-8' → ['3','7','12'] , ['5','6','7','8']
export function parseNumbers(text) {
  const out = []
  for (const part of String(text).split(/[\s,，、/]+/)) {
    if (!part) continue
    const m = part.match(/^(\d+)[-~](\d+)$/)
    if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 50) {
      for (let i = +m[1]; i <= +m[2]; i++) out.push(String(i))
    } else out.push(part.replace(/번$/, ''))
  }
  return [...new Set(out)].filter(Boolean)
}

export const MATHFLAT = '매쓰플랫'
export function sourceLabel(w) {
  return w.page ? `${w.source} ${w.page}쪽` : w.source
}

// ---------- 시간표 ----------
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const minLabel = (m) => timeLabel(`${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`)
export function weekdayOf(ymd) { // 1=월 … 7=일
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7
}
export function kstMinutes(nowMs) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(nowMs)).split(':').map(Number)
  return (h % 24) * 60 + m
}

// 오늘 시간표 만들기
// - 평일: 집 도착(실제 기록 또는 예정 시각) → 30분 쉬기 → 과제를 순서대로, 과제 사이 쉬기
// - 학원·저녁·넷플릭스처럼 끝 시각이 있는 일정과 겹치면 그 일정 뒤로 미룸
// - 주말이나 도착 시각을 모르면 과제는 '편한 시간에'로 시각 없이 보여줌
export function buildTimeline({ date, tasks, events, arrival, homeBreakMin = 30 }) {
  const wd = weekdayOf(date)
  const evs = events.filter((e) => e.weekday === wd)
  const arriveEv = evs.find((e) => e.kind === 'arrive')
  const rows = []
  for (const e of evs) {
    if (e.kind === 'arrive') continue
    rows.push({ key: `e-${e.id}`, type: 'event', start: toMin(e.start_time), end: e.end_time ? toMin(e.end_time) : null, event: e })
  }
  const sorted = [...tasks].sort((a, b) => a.sort - b.sort)
  const arriveMin = wd <= 5 ? (arrival ? toMin(arrival) : arriveEv ? toMin(arriveEv.start_time) : null) : null
  if (arriveMin == null) {
    rows.sort((a, b) => a.start - b.start)
    return { timed: false, free: sorted.map((t) => ({ key: `t-${t.id}`, type: 'task', start: null, end: null, task: t })), rows }
  }
  rows.push({ key: 'arrive', type: 'arrive', start: arriveMin, end: null, actual: !!arrival, event: arriveEv || null })
  rows.push({ key: 'home-rest', type: 'rest', start: arriveMin, end: arriveMin + homeBreakMin })
  const blocks = evs.filter((e) => e.end_time && e.kind !== 'arrive').map((e) => [toMin(e.start_time), toMin(e.end_time)])
  const clash = (s, e) => blocks.find(([bs, be]) => s < be && e > bs)
  let cur = arriveMin + homeBreakMin
  sorted.forEach((t, i) => {
    let s = cur, b
    while ((b = clash(s, s + t.study_min))) s = b[1]
    rows.push({ key: `t-${t.id}`, type: 'task', start: s, end: s + t.study_min, task: t })
    cur = s + t.study_min
    if (i < sorted.length - 1 && t.break_min > 0) {
      if (!clash(cur, cur + t.break_min)) rows.push({ key: `b-${t.id}`, type: 'break', start: cur, end: cur + t.break_min })
      cur += t.break_min
    }
  })
  const order = { arrive: 0, rest: 1 }
  rows.sort((a, b) => a.start - b.start || (order[a.type] ?? 2) - (order[b.type] ?? 2))
  return { timed: true, free: [], rows }
}
