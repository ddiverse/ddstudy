import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useDay, useNow } from '../lib/hooks.js'
import {
  clock, kstToday, minutesText, progressText, STATUS_CLASS, taskStatus, timeLabel, timerInfo,
} from '../lib/util.js'

// 부모용 '오늘 한눈에' : 두 아이의 오늘 공부를 나란히 본다
export default function TodayView({ children, onOpenDay }) {
  return (
    <div className="today-grid">
      {children.map((c) => (
        <ChildToday key={c.id} child={c}
          onOpenDay={() => onOpenDay(c.id)} />
      ))}
    </div>
  )
}

function ChildToday({ child, onOpenDay }) {
  const today = kstToday()
  const now = useNow(1000)
  const day = useDay(child.id, today)
  const timer = timerInfo(day.timer, now + day.offset)

  const [arrivedAt, setArrivedAt] = useState(null)
  const loadArrival = useCallback(() => {
    api.getArrivals(child.id, today, today).then((r) => setArrivedAt(r[0]?.arrived_at || null)).catch(() => {})
  }, [child.id, today])
  useEffect(() => { loadArrival(); const id = setInterval(loadArrival, 30000); return () => clearInterval(id) }, [loadArrival])

  // 그날 범위를 적어야 하는 카드(수학 등)를 아직 그대로 둔 것
  const [fillTitles, setFillTitles] = useState(() => new Set())
  useEffect(() => {
    api.getPlan(child.id).then((p) => setFillTitles(new Set(p.filter((x) => x.fill_daily).map((x) => x.title)))).catch(() => {})
  }, [child.id])

  const tasks = day.tasks
  const needRange = tasks.filter((t) => fillTitles.has(t.title))
  const done = tasks.filter((t) => t.done_amount >= t.target_amount).length
  const secs = tasks.reduce((s, t) => s + t.study_seconds, 0)
  const planned = tasks.reduce((s, t) => s + t.study_min * 60, 0)
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0
  const cur = timer && (tasks.find((t) => t.id === timer.task_id) || (day.timerTask?.id === timer.task_id ? day.timerTask : null))

  let now1 = { cls: 'n-idle', text: tasks.length && done === tasks.length ? '오늘 공부 끝! 🎉' : '지금은 공부하지 않아요' }
  if (timer?.kind === 'study') {
    const what = cur ? `${cur.task_date && cur.task_date !== today ? '(지난 공부) ' : ''}${cur.title}` : '공부'
    if (timer.status === 'paused') now1 = { cls: 'n-pause', text: `⏸ ${what} · 일시정지 (남은 ${clock(timer.remaining)})` }
    else if (timer.status === 'stopped' || timer.expired) now1 = { cls: 'n-pause', text: `✏️ ${what} · 끝낸 분량 적는 중` }
    else now1 = { cls: 'n-study', text: `📖 ${what} · 공부 중 (남은 ${clock(timer.remaining)})` }
  } else if (timer?.kind === 'break') {
    now1 = { cls: 'n-rest', text: `☕ 쉬는 중 (남은 ${clock(timer.remaining)})` }
  }

  return (
    <section className="card col gap today-card" data-testid={`today-${child.name}`}>
      <div className="row between wrap gap">
        <h2>{child.name}</h2>
        <span className="muted small">{arrivedAt ? `🏠 집 도착 ${timeLabel(arrivedAt)}` : '🏠 도착 기록 없음'}</span>
      </div>

      <div className={`now-line ${now1.cls}`} data-testid="today-now">{now1.text}</div>
      {needRange.length > 0 && (
        <button className="fill-warn" data-testid="need-range" onClick={onOpenDay}>
          📝 {needRange.map((t) => t.subject).join('·')} 오늘 범위를 아직 안 적었어요 · 적으러 가기
        </button>
      )}

      <div className="today-nums">
        <div><b data-testid="today-done">{done}/{tasks.length}</b><span>완료</span></div>
        <div><b>{minutesText(secs)}</b><span>실제 공부</span></div>
        <div><b>{minutesText(planned)}</b><span>계획</span></div>
      </div>
      <div className="bar" aria-label={`완료율 ${pct}%`}><div style={{ width: `${pct}%` }} /></div>

      {day.loading && !tasks.length ? <p className="muted">불러오는 중…</p>
        : !tasks.length ? <p className="muted">오늘 과제가 없어요.</p> : (
          <ul className="mini-tasks">
            {tasks.map((t) => {
              const st = taskStatus(t, timer)
              return (
                <li key={t.id}>
                  <span className="mt-title">{t.title}</span>
                  <span className="mt-prog muted small">{progressText(t)}{t.study_seconds ? ` · ${minutesText(t.study_seconds)}` : ''}</span>
                  <span className={`status ${STATUS_CLASS[st]}`}>{st}</span>
                </li>
              )
            })}
          </ul>
        )}

      <div className="row gap wrap">
        <button className="btn grow" onClick={onOpenDay}>과제 관리</button>
      </div>
    </section>
  )
}
