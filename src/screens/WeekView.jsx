import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import {
  addDays, isoWeekday, kstToday, minutesText, progressText, timeLabel, weekStart, WEEKDAYS,
} from '../lib/util.js'

// 부모용 주간 요약 : 요일별 완료 현황, 공부 시간, 하교 시간, 주간 완료 여부
export default function WeekView({ child, onOpenDay, onError }) {
  const [start, setStart] = useState(() => weekStart(kstToday()))
  const [tasks, setTasks] = useState(null)
  const [school, setSchool] = useState({})
  const end = addDays(start, 6)
  const today = kstToday()

  const load = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([api.getWeek(child.id, start, end), api.getSchoolTimes(child.id)])
      setTasks(t)
      setSchool(Object.fromEntries(s.map((r) => [r.weekday, r.dismiss_time])))
    } catch (e) { onError(e.message) }
  }, [child.id, start, end])
  useEffect(() => { setTasks(null); load() }, [load])
  useEffect(() => api.subscribe(child.id, load), [child.id, load])

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const list = tasks || []
  const isDone = (t) => t.done_amount >= t.target_amount
  const doneCount = list.filter(isDone).length
  const secs = list.reduce((s, t) => s + t.study_seconds, 0)
  const planned = list.reduce((s, t) => s + t.study_min * 60, 0)
  const pct = list.length ? Math.round((doneCount / list.length) * 100) : 0
  // 지난 날에 못 끝낸 과제 (오늘 과제는 아직 할 시간이 있으니 제외)
  const missed = list.filter((t) => t.task_date < today && !isDone(t))
  const weekOver = end < today
  const allDone = list.length > 0 && doneCount === list.length

  const bySubject = {}
  list.forEach((t) => {
    const s = (bySubject[t.subject] ||= { n: 0, done: 0, secs: 0 })
    s.n++; s.secs += t.study_seconds; if (isDone(t)) s.done++
  })

  let verdict
  if (!list.length) verdict = { cls: 'v-none', text: '이번 주에 등록된 과제가 없어요' }
  else if (allDone) verdict = { cls: 'v-done', text: '이번 주 학습 모두 완료 ✅' }
  else if (weekOver) verdict = { cls: 'v-miss', text: `끝내지 못한 과제 ${list.length - doneCount}개` }
  else if (missed.length) verdict = { cls: 'v-miss', text: `지난 날 못 끝낸 과제 ${missed.length}개` }
  else verdict = { cls: 'v-ok', text: '오늘까지 계획대로 하고 있어요' }

  return (
    <div className="week col gap">
      <div className="row between wrap gap">
        <div className="date-nav">
          <button className="btn btn-icon" aria-label="지난주" onClick={() => setStart(addDays(start, -7))}>‹</button>
          <span className="week-label">{fmt(start)} ~ {fmt(end)}</span>
          <button className="btn btn-icon" aria-label="다음 주" onClick={() => setStart(addDays(start, 7))}>›</button>
          {start !== weekStart(today) && <button className="btn" onClick={() => setStart(weekStart(today))}>이번 주</button>}
        </div>
      </div>

      <div className={`card verdict ${verdict.cls}`} data-testid="week-verdict">{verdict.text}</div>

      <div className="summary">
        <div><b data-testid="week-rate">{pct}%</b><span>완료율 ({doneCount}/{list.length})</span></div>
        <div><b>{minutesText(secs)}</b><span>실제 공부</span></div>
        <div><b>{minutesText(planned)}</b><span>계획 시간</span></div>
      </div>

      <ul className="week-days">
        {days.map((d) => {
          const dt = list.filter((t) => t.task_date === d)
          const dd = dt.filter(isDone).length
          const ds = dt.reduce((s, t) => s + t.study_seconds, 0)
          const wd = isoWeekday(d)
          let st = '과제 없음', cls = 'st-todo'
          if (dt.length) {
            if (dd === dt.length) { st = '완료'; cls = 'st-done' }
            else if (d > today) { st = '예정'; cls = 'st-todo' }
            else if (dd > 0 || ds > 0) { st = d === today ? '하는 중' : '일부 완료'; cls = d === today ? 'st-doing' : 'st-part' }
            else { st = d === today ? '시작 전' : '못 함'; cls = d === today ? 'st-todo' : 'st-miss' }
          }
          return (
            <li key={d}>
              <button className={`card week-day ${d === today ? 'today' : ''}`} onClick={() => onOpenDay(d)}>
                <span className="wd">{WEEKDAYS[wd - 1]}<small>{Number(d.slice(8))}일</small></span>
                <span className="wd-body">
                  <span className="wd-line">
                    <b>{dt.length ? `${dd}/${dt.length} 완료` : '—'}</b>
                    <span className="muted">{ds ? minutesText(ds) : ''}</span>
                  </span>
                  <span className="muted small">{school[wd] ? `하교 ${timeLabel(school[wd])}` : '하교 시간 없음'}</span>
                  {dt.length > 0 && <span className="bar"><span style={{ width: `${(dd / dt.length) * 100}%` }} /></span>}
                </span>
                <span className={`status ${cls}`}>{st}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {Object.keys(bySubject).length > 0 && (
        <div className="card">
          <h3>과목별</h3>
          <table className="subj">
            <thead><tr><th>과목</th><th>완료</th><th>공부 시간</th></tr></thead>
            <tbody>
              {Object.entries(bySubject).map(([s, v]) => (
                <tr key={s}><td>{s}</td><td>{v.done}/{v.n}</td><td>{minutesText(v.secs)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {missed.length > 0 && (
        <div className="card">
          <h3>지난 날 못 끝낸 과제</h3>
          <ul className="plain">
            {missed.map((t) => (
              <li key={t.id}>
                <button className="btn-link" onClick={() => onOpenDay(t.task_date)}>
                  {fmt(t.task_date)} · {t.title} · {progressText(t)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tasks === null && <p className="muted">불러오는 중…</p>}
    </div>
  )
}

function fmt(ymd) {
  return `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}(${WEEKDAYS[isoWeekday(ymd) - 1]})`
}

// 하교 시간 설정 (요일마다, 비우면 없음)
export function SchoolTimesForm({ child, onSaved, onError }) {
  const [times, setTimes] = useState(null)
  useEffect(() => {
    api.getSchoolTimes(child.id)
      .then((rows) => setTimes(Object.fromEntries(rows.map((r) => [r.weekday, r.dismiss_time.slice(0, 5)]))))
      .catch((e) => onError(e.message))
  }, [child.id])
  if (!times) return null
  return (
    <form className="card col gap" onSubmit={async (e) => {
      e.preventDefault()
      try { await api.saveSchoolTimes(child.id, times); onSaved() } catch (err) { onError(`저장하지 못했어요: ${err.message}`) }
    }}>
      <h3>{child.name} 하교 시간</h3>
      <p className="muted small">요일마다 정해 두면 아이 화면과 주간 요약에 보여요. 없는 날은 비워 두세요.</p>
      <div className="school-grid">
        {WEEKDAYS.map((w, i) => (
          <label key={w}>{w}
            <input type="time" aria-label={`${w}요일 하교 시간`} value={times[i + 1] || ''}
              onChange={(e) => setTimes({ ...times, [i + 1]: e.target.value })} />
          </label>
        ))}
      </div>
      <button className="btn btn-primary">하교 시간 저장</button>
    </form>
  )
}
