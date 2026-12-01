import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { chime, unlockAudio, useWakeLock } from '../lib/alert.js'
import { useDay, useNow, useToast, useWide } from '../lib/hooks.js'
import {
  buildTimeline, kstMinutes, minLabel, weekdayOf,
  clock, dateLabel, kstToday, timeLabel, minutesText, progressText, taskStatus, timerInfo, STATUS_CLASS, amountText,
} from '../lib/util.js'

export default function ChildApp({ me }) {
  const now = useNow(500)
  const date = kstToday(now)
  const day = useDay(me.child_id, date)
  const wide = useWide()
  const [selected, setSelected] = useState(null)
  const [after, setAfter] = useState(null) // 기록 직후 '쉬기 시작' 화면
  const [busy, setBusy] = useState(false)
  const [toast, showToast] = useToast()
  const [arrival, setArrival] = useState(undefined) // undefined=불러오는 중, null=기록 없음
  const [events, setEvents] = useState([])
  useEffect(() => { api.getDayEvents(me.child_id).then(setEvents).catch(() => setEvents([])) }, [me.child_id])
  // 엄마가 그날 범위를 적어야 하는 카드(수학 등) 이름. 아직 안 적었으면 아이에게 안내
  const [fillTitles, setFillTitles] = useState(() => new Set())
  useEffect(() => {
    api.getPlan(me.child_id).then((p) => setFillTitles(new Set(p.filter((x) => x.fill_daily).map((x) => x.title)))).catch(() => {})
  }, [me.child_id])
  // 첫 터치 때 소리 장치 깨우기 (아이폰은 터치 전에는 소리를 못 냄)
  useEffect(() => {
    const f = () => unlockAudio()
    document.addEventListener('pointerdown', f)
    return () => document.removeEventListener('pointerdown', f)
  }, [])
  const loadArrival = () => api.getArrivals(me.child_id, date, date)
    .then((rows) => setArrival(rows[0]?.arrived_at || null)).catch(() => setArrival(null))
  useEffect(() => { loadArrival() }, [me.child_id, date])

  const timer = timerInfo(day.timer, now + day.offset)
  // 어제 켜 두고 기록하지 않은 타이머도 그 과제를 불러와서 기록할 수 있게 함
  const timerTask = timer && (day.tasks.find((t) => t.id === timer.task_id) || (day.timerTask?.id === timer.task_id ? day.timerTask : null))
  useEffect(() => { if (day.timer) setAfter(null) }, [day.timer?.id])

  // 분량 적는 화면이 (다른 기기에서 기록해서) 사라지면 알려 줌
  const lastRecord = useRef(null)
  const savedHere = useRef(null)
  useEffect(() => {
    if (timer?.kind === 'study' && timerTask && (timer.status === 'stopped' || timer.expired)) lastRecord.current = timer.id
    else if (lastRecord.current && (!day.timer || day.timer.id !== lastRecord.current)) {
      const id = lastRecord.current
      lastRecord.current = null
      if (!day.timer && savedHere.current !== id) showToast('다른 기기에서 기록했어요.')
    }
  })

  // 타이머가 끝나는 순간 소리 (화면이 켜져 있을 때)
  const wasRunning = useRef(null)
  useEffect(() => {
    const key = timer && timer.status === 'running' ? timer.id : null
    if (timer && timer.status === 'running' && !timer.expired) wasRunning.current = timer.id
    else if (wasRunning.current && timer && wasRunning.current === timer.id && timer.expired) {
      wasRunning.current = null
      if (document.visibilityState === 'visible') chime(timer.kind)
    } else if (!key) wasRunning.current = null
  })
  // 공부·쉬는 중에는 화면이 꺼지지 않게
  useWakeLock(!!timer && timer.status === 'running' && !timer.expired)

  async function act(fn) {
    if (busy) return
    setBusy(true)
    try { return await fn() } catch (e) { showToast(`문제가 생겼어요: ${e.message}`) } finally { setBusy(false); day.reload() }
  }

  const start = (task) => act(async () => {
    const r = await api.startStudy(task.id)
    if (!r.ok) showToast('이미 켜진 타이머가 있어요.')
    setSelected(null)
  })

  let panel = null
  if (timer?.kind === 'study' && timerTask && (timer.status === 'stopped' || timer.expired)) {
    panel = <RecordPanel key={timer.id} timer={timer} task={timerTask} busy={busy} today={date}
      onSave={(amount) => act(async () => {
        savedHere.current = timer.id
        const r = await api.recordStudy(timer.id, amount)
        if (r.ok) setAfter({ taskId: r.task.id, task: r.task })
        else { setAfter({ taskId: timerTask.id, task: timerTask }); showToast('다른 기기에서 이미 기록했어요.') }
      })} />
  } else if (timer?.kind === 'study' && timerTask) {
    panel = <StudyPanel timer={timer} task={timerTask} busy={busy}
      onPause={() => act(() => api.setTimerState(timer.id, 'pause'))}
      onResume={() => act(() => api.setTimerState(timer.id, 'resume'))}
      onStop={() => act(() => api.setTimerState(timer.id, 'stop'))} />
  } else if (timer?.kind === 'break') {
    panel = <BreakPanel timer={timer} busy={busy} onDone={() => act(() => api.finishBreak(timer.id))} />
  } else if (after) {
    const afterTask = day.tasks.find((t) => t.id === after.taskId) || after.task
    panel = <AfterPanel task={afterTask} busy={busy}
      onBreak={() => act(async () => { await api.startBreak(afterTask.id); setAfter(null) })}
      onSkip={() => setAfter(null)} />
  }

  const listLocked = !!panel
  const tl = buildTimeline({ date, tasks: day.tasks, events, arrival })
  const allRows = [...tl.free, ...tl.rows]
  const selRow = allRows.find((r) => r.key === selected)
  const nowMin = kstMinutes(now + day.offset)

  const detail = selRow && (
    <DetailCard row={selRow} timer={timer} busy={busy} locked={listLocked} fillTitles={fillTitles}
      onStart={(task) => start(task)} onClose={() => setSelected(null)} />
  )
  const list = day.loading && !day.tasks.length ? <p className="muted">불러오는 중…</p> : (
    <Timeline tl={tl} timer={timer} selected={selected} nowMin={nowMin} hasTasks={day.tasks.length > 0}
      onSelect={(key) => setSelected(key === selected ? null : key)} />
  )

  return (
    <div className="child-app">
      <header className="top">
        <div>
          <div className="muted small">{dateLabel(date)}{arrival && <> · <span data-testid="arrival">집 도착 {timeLabel(arrival)}</span></>}</div>
          <h1>{me.display_name}의 오늘의 공부</h1>
        </div>
        <button className="btn-link" onClick={() => api.signOut()}>로그아웃</button>
      </header>
      {arrival !== undefined && !panel && (weekdayOf(date) <= 5 || arrival) && (
        <ArrivalBar arrival={arrival} onSave={async (t) => {
          const first = !arrival
          try {
            await api.setArrival(me.child_id, t)
            await loadArrival()
            // 평일 첫 도착이면 30분 쉬기 시작 (주말이거나 도착 후 30분이 지났으면 서버가 켜지 않음)
            const r = first ? await api.startHomeBreak(me.child_id) : null
            if (r?.ok) { day.reload(); showToast('어서 와요! 30분 쉬고 공부해요.') }
            else showToast(first ? '집 도착을 기록했어요. 어서 와요!' : '도착 시간을 고쳤어요.')
          } catch (e) { showToast(e.message) }
        }} />
      )}
      <Summary tasks={day.tasks} />
      {day.error && <p className="error">불러오기 실패: {day.error}</p>}

      {wide ? (
        <div className="split">
          <section className="split-left">{list}</section>
          <section className="split-right">
            {panel || detail || (
              <div className="card panel center col gap">
                <p className="big-text">시간표에서 할 일을 눌러 보세요</p>
              </div>
            )}
          </section>
        </div>
      ) : panel ? (
        <section>{panel}</section>
      ) : (
        <>
          {list}
          {detail && (
            <div className="sheet-backdrop" onClick={() => setSelected(null)}>
              <div className="sheet" role="dialog" aria-label="자세히 보기" onClick={(e) => e.stopPropagation()}>{detail}</div>
            </div>
          )}
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

// 집에 오면 누르는 버튼. 시간을 직접 넣거나 고칠 수도 있음
function ArrivalBar({ arrival, onSave }) {
  const [editing, setEditing] = useState(false)
  const [t, setT] = useState('')
  if (editing) {
    return (
      <form className="arrival card row gap wrap" onSubmit={(e) => { e.preventDefault(); if (t) { onSave(t); setEditing(false) } }}>
        <label className="row gap grow">집 도착 시간
          <input type="time" aria-label="집 도착 시간" value={t} onChange={(e) => setT(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={!t}>저장</button>
        <button type="button" className="btn" onClick={() => setEditing(false)}>취소</button>
      </form>
    )
  }
  if (arrival) {
    return (
      <div className="arrival card row between gap">
        <span>🏠 오늘 <b>{timeLabel(arrival)}</b>에 집에 왔어요</span>
        <button className="btn-link" onClick={() => { setT(arrival.slice(0, 5)); setEditing(true) }}>고치기</button>
      </div>
    )
  }
  return (
    <div className="arrival row gap">
      <button className="btn btn-home grow" onClick={() => onSave(null)}>🏠 집에 왔어요</button>
      <button className="btn" onClick={() => setEditing(true)}>시간 입력</button>
    </div>
  )
}

function Summary({ tasks }) {
  const done = tasks.filter((t) => t.done_amount >= t.target_amount).length
  const secs = tasks.reduce((s, t) => s + t.study_seconds, 0)
  return (
    <div className="summary">
      <div><b>{done}</b><span>끝낸 과제</span></div>
      <div><b>{tasks.length - done}</b><span>남은 과제</span></div>
      <div><b>{minutesText(secs)}</b><span>오늘 공부 시간</span></div>
    </div>
  )
}

const EVENT_ICON = { arrive: '🏠', fixed: '🏛️', meal: '🍚', fun: '📺', sleep: '🌙' }

function rangeText(r) {
  if (r.start == null) return '편한 시간에'
  return r.end != null ? `${minLabel(r.start)} ~ ${minLabel(r.end).replace(/^오[전후] /, '')}` : minLabel(r.start)
}

// 오늘 시간표: 시각 순서대로 카드. 할 일·일정 카드를 누르면 세부 카드가 열림
function Timeline({ tl, timer, selected, nowMin, onSelect, hasTasks }) {
  const rows = tl.rows
  const nowAt = rows.findIndex((r) => r.start > nowMin)
  const nowLine = (
    <li key="now" className="tl-now" data-testid="now-line"><span>지금 {minLabel(nowMin)}</span></li>
  )
  const items = []
  if (!hasTasks) items.push(<li key="empty" className="card muted tl-empty" data-testid="no-tasks">오늘은 엄마가 정한 공부가 아직 없어요.</li>)
  if (tl.free.length) {
    items.push(<li key="free-h" className="tl-head">편한 시간에 해요</li>)
    for (const r of tl.free) items.push(<TimelineRow key={r.key} r={r} timer={timer} selected={selected} onSelect={onSelect} nowMin={nowMin} />)
    if (rows.length) items.push(<li key="day-h" className="tl-head">오늘 일정</li>)
  }
  rows.forEach((r, i) => {
    if (i === nowAt) items.push(nowLine)
    items.push(<TimelineRow key={r.key} r={r} timer={timer} selected={selected} onSelect={onSelect} nowMin={nowMin} />)
  })
  if (nowAt === -1 && rows.length) items.push(nowLine)
  if (!items.length) return <div className="card muted">오늘은 등록된 공부가 없어요.</div>
  return <ul className="timeline" data-testid="timeline">{items}</ul>
}

function TimelineRow({ r, timer, selected, onSelect, nowMin }) {
  const time = <div className="tl-time">{r.start != null ? minLabel(r.start).replace(' ', '\n') : ''}</div>
  if (r.type === 'rest' || r.type === 'break') {
    const home = r.type === 'rest'
    return (
      <li className="tl-row tl-thin">
        {home ? <div className="tl-time" /> : time}
        <div className="tl-rest">☕ {home ? `집에 와서 쉬기 ${r.end - r.start}분` : `쉬기 ${r.end - r.start}분`}</div>
      </li>
    )
  }
  if (r.type === 'task') {
    const t = r.task
    const st = taskStatus(t, timer)
    const pct = Math.min(100, Math.round((t.done_amount / t.target_amount) * 100))
    return (
      <li className="tl-row">
        {time}
        <button className={`card task tl-card ${selected === r.key ? 'selected' : ''} ${st === '완료' ? 'is-done' : ''}`}
          aria-pressed={selected === r.key} onClick={() => onSelect(r.key)}>
          <div className="row between">
            <span className="chip">{t.subject}</span>
            <span className={`status ${STATUS_CLASS[st]}`}>{st}</span>
          </div>
          <div className="task-title">{t.title}</div>
          <div className="muted small">{r.start != null ? `${rangeText(r)} · ` : ''}공부 {t.study_min}분</div>
          {(t.done_amount > 0 || t.study_seconds > 0) && (
            <>
              <div className="bar"><div style={{ width: `${pct}%` }} /></div>
              <div className="small">{minutesText(t.study_seconds)} 공부 · {progressText(t)}</div>
            </>
          )}
        </button>
      </li>
    )
  }
  const e = r.event
  const title = r.type === 'arrive' ? (r.actual ? '집에 왔어요' : '집에 와요') : e.title
  const kind = r.type === 'arrive' ? 'arrive' : e.kind
  const isNow = r.end != null && r.start <= nowMin && nowMin < r.end
  return (
    <li className="tl-row">
      {time}
      <button className={`card tl-card tl-event ev-${kind} ${selected === r.key ? 'selected' : ''} ${isNow ? 'is-now' : ''}`}
        aria-pressed={selected === r.key} onClick={() => onSelect(r.key)}>
        <span className="tl-icon" aria-hidden="true">{EVENT_ICON[kind]}</span>
        <span className="grow">
          <b>{title}</b>
          <span className="muted small"> {rangeText(r)}</span>
        </span>
      </button>
    </li>
  )
}

// 세부 카드: 할 일이면 공부 시작, 일정이면 시간과 메모
function DetailCard({ row, timer, busy, locked, fillTitles, onStart, onClose }) {
  const close = <button className="btn-link sheet-close" onClick={onClose}>닫기</button>
  if (row.type === 'task') {
    const t = row.task
    const st = taskStatus(t, timer)
    const other = timer && !(timer.kind === 'study' && timer.task_id === t.id)
    return (
      <div className="card panel col gap detail" data-testid="detail">
        <div className="row between"><span className="chip">{t.subject}</span>{close}</div>
        <h2 className="detail-title">{t.title}</h2>
        {fillTitles?.has(t.title) && <p className="fill-hint" data-testid="ask-range">📝 오늘 어디까지 할지 엄마께 물어보고 시작해요.</p>}
        <div className="detail-facts">
          <div><span>언제</span><b>{rangeText(row)}</b></div>
          <div><span>목표</span><b>{amountText(t.target_amount, t.unit)}</b></div>
          <div><span>공부</span><b>{t.study_min}분</b></div>
          <div><span>쉬기</span><b>{t.break_min}분</b></div>
        </div>
        {(t.done_amount > 0 || t.study_seconds > 0) && (
          <div className="muted">{minutesText(t.study_seconds)} 공부 · {progressText(t)} · {st}</div>
        )}
        {isNotebookTask(t) && <NotebookGuide startOpen />}
        <button className="btn btn-primary btn-xl" disabled={busy || locked || !!other} onClick={() => onStart(t)}>
          {st === '완료' ? '한 번 더 공부하기' : st === '일부 완료' ? '이어서 공부 시작' : '공부 시작'}
        </button>
        {other && <p className="muted small center-text">다른 타이머가 켜져 있어요.</p>}
      </div>
    )
  }
  const e = row.event
  const kind = row.type === 'arrive' ? 'arrive' : e.kind
  const title = row.type === 'arrive' ? (row.actual ? '집에 왔어요' : '집에 와요') : e.title
  const extra = {
    arrive: '집에 오면 30분 쉬고 첫 공부를 시작해요.',
    meal: '맛있게 먹어요!',
    fun: '공부를 다 했으면 마음 편히 봐요.',
    sleep: '내일을 위해 푹 자요.',
  }[kind]
  return (
    <div className="card panel col gap detail center-text" data-testid="detail">
      <div className="row between"><span /> {close}</div>
      <div className="detail-icon" aria-hidden="true">{EVENT_ICON[kind]}</div>
      <h2 className="detail-title">{title}</h2>
      <p className="big-text">{rangeText(row)}</p>
      {e?.note && <p>{e.note}</p>}
      {extra && <p className="muted">{extra}</p>}
    </div>
  )
}

function Ring({ fraction, children, tone }) {
  const r = 88, c = 2 * Math.PI * r
  return (
    <div className="ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={r} className="ring-bg" />
        <circle cx="100" cy="100" r={r} className={`ring-fg ${tone || ''}`}
          strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} transform="rotate(-90 100 100)" />
      </svg>
      <div className="ring-text">{children}</div>
    </div>
  )
}

function StudyPanel({ timer, task, busy, onPause, onResume, onStop }) {
  const paused = timer.status === 'paused'
  const [confirm, setConfirm] = useState(false) // '공부 끝내기'는 한 번 더 물어봄 (실수로 누르는 것 방지)
  return (
    <div className="card panel col gap center-text">
      <div className="chip">{task.subject}</div>
      <h2>{task.title}</h2>
      <Ring fraction={timer.remaining / timer.duration_seconds} tone={paused ? 'paused' : ''}>
        <div className="time" data-testid="remaining">{clock(timer.remaining)}</div>
        <div className="muted">{paused ? '잠깐 멈췄어요' : '공부 중'}</div>
      </Ring>
      {task.done_amount > 0 && <div className="muted">지금까지 {progressText(task)}</div>}
      {isNotebookTask(task) && <NotebookGuide />}
      {confirm ? (
        <div className="col gap confirm-box" data-testid="stop-confirm">
          <b className="big-text">공부를 끝낼까요?</b>
          <div className="row gap">
            <button className="btn btn-big grow" disabled={busy} onClick={() => setConfirm(false)}>더 할래요</button>
            <button className="btn btn-primary btn-big grow" disabled={busy} onClick={() => { setConfirm(false); onStop() }}>끝낼래요</button>
          </div>
        </div>
      ) : (
        <div className="row gap">
          {paused
            ? <button className="btn btn-big grow" disabled={busy} onClick={onResume}>이어서 하기</button>
            : <button className="btn btn-big grow" disabled={busy} onClick={onPause}>일시정지</button>}
          <button className="btn btn-primary btn-big grow" disabled={busy} onClick={() => setConfirm(true)}>공부 끝내기</button>
        </div>
      )}
    </div>
  )
}

function RecordPanel({ timer, task, busy, today, onSave }) {
  const left = Math.max(0, task.target_amount - task.done_amount)
  const byMinutes = task.unit === '분' // '분' 과제는 타이머가 잰 시간을 미리 채워 둠
  const [n, setN] = useState(() => (byMinutes ? Math.max(0, Math.round(timer.elapsed / 60)) : 0))
  const unit = task.unit === '단어' ? '개' : task.unit
  const otherDay = task.task_date && today && task.task_date !== today
  return (
    <div className="card panel col gap center-text">
      {otherDay && <p className="fill-hint" data-testid="other-day">📅 {dateLabel(task.task_date)}에 하던 공부가 아직 기록되지 않았어요. 기록하고 오늘 공부를 시작해요.</p>}
      <h2>{timer.expired && timer.status !== 'stopped' ? '공부 시간이 끝났어요!' : '수고했어요!'}</h2>
      <p className="big-text">{byMinutes ? '몇 분 했는지 확인해요' : `이번에 몇 ${unit} 했나요?`}</p>
      <div className="muted">{task.title} · 이번에 {minutesText(timer.elapsed)} 공부</div>
      {byMinutes && <div className="muted small">타이머로 잰 시간을 넣어 두었어요. 다르면 고쳐요.</div>}
      <div className="stepper">
        <button className="btn btn-round" aria-label="하나 빼기" disabled={n <= 0} onClick={() => setN(n - 1)}>−</button>
        <input type="number" inputMode="numeric" min="0" aria-label="끝낸 분량" value={n}
          onChange={(e) => setN(Math.max(0, Math.min(10000, parseInt(e.target.value || '0', 10) || 0)))} />
        <span className="unit">{unit}</span>
        <button className="btn btn-round" aria-label="하나 더하기" onClick={() => setN(n + 1)}>+</button>
      </div>
      {left > 0 && <button className="btn" onClick={() => setN(left)}>남은 {amountText(left, task.unit)} 다 했어요</button>}
      <div className="muted">기록하면 {task.done_amount + n}/{task.target_amount}{unit}</div>
      <button className="btn btn-primary btn-xl" disabled={busy} onClick={() => onSave(n)}>{n === 0 ? '아직 못 했어요 (0으로 기록)' : '기록하기'}</button>
    </div>
  )
}

function AfterPanel({ task: t, busy, onBreak, onSkip }) {
  const done = t.done_amount >= t.target_amount
  return (
    <div className="card panel col gap center-text">
      <h2>{done ? '완료! 잘했어요 🎉' : '기록했어요!'}</h2>
      <p className="big-text" data-testid="result">
        {minutesText(t.study_seconds)} 공부 · {progressText(t)} · {done ? '완료' : '일부 완료'}
      </p>
      {t.break_min > 0 && (
        <button className="btn btn-primary btn-xl" disabled={busy} onClick={onBreak}>쉬기 시작 ({t.break_min}분)</button>
      )}
      <button className="btn" onClick={onSkip}>오늘 할 일로 돌아가기</button>
    </div>
  )
}

function BreakPanel({ timer, busy, onDone }) {
  const home = !timer.task_id // '집에 왔어요' 뒤 쉬기
  return (
    <div className="card panel col gap center-text">
      <h2>{timer.expired ? (home ? '이제 공부할 시간이에요!' : '쉬는 시간 끝!') : (home ? '🏠 어서 와요! 푹 쉬어요' : '쉬는 중이에요')}</h2>
      <Ring fraction={timer.remaining / timer.duration_seconds} tone="rest">
        <div className="time" data-testid="remaining">{clock(timer.remaining)}</div>
        <div className="muted">{home ? '집에 와서 쉬기' : '쉬기'}</div>
      </Ring>
      <button className="btn btn-primary btn-xl" disabled={busy} onClick={onDone}>
        {timer.expired ? (home ? '첫 공부 고르기' : '다음 공부 고르기') : '쉬기 끝내기'}
      </button>
    </div>
  )
}

// 글책 읽고 공책에 쓰는 과제: 아이가 질문 하나를 골라 공책에 써요
export function isNotebookTask(task) {
  return task.subject === '책 읽기' && task.title.includes('공책')
}

export const NOTEBOOK_QUESTIONS = [
  ['오늘 읽은 부분은 어떤 내용이었나요?', '가장 중요한 내용을 한 문장으로 써 보세요.'],
  ['누가 어떤 일을 했나요?', '그 인물이 왜 그렇게 했는지도 써 보세요.'],
  ['새로 알게 된 사실은 무엇인가요?', '그중 가장 흥미로웠던 것 한 가지를 써 보세요.'],
  ['기억에 남는 문장이나 장면은 무엇인가요?', '왜 기억에 남았는지 써 보세요.'],
  ['읽고 나서 더 궁금해진 것은 무엇인가요?', '어떤 부분을 읽다가 그게 궁금해졌는지 써 보세요.'],
]

function NotebookGuide({ startOpen = false }) {
  const [open, setOpen] = useState(startOpen)
  if (!open) {
    return <button className="btn btn-big" onClick={() => setOpen(true)}>📒 다 읽었으면 공책에 쓸 질문 보기</button>
  }
  return (
    <div className="notebook col gap" data-testid="notebook">
      <b>질문 하나를 골라 공책에 써요</b>
      <ol className="nb-questions">
        {NOTEBOOK_QUESTIONS.map(([q, more], i) => (
          <li key={i}><b>{q}</b><span>{more}</span></li>
        ))}
      </ol>
      <div className="nb-format">
        <b>공책에 쓸 것</b>
        <div>날짜 · 책 제목 · 질문 번호 · 답 1~2문장</div>
      </div>
      <p className="muted small">한 문장이면 충분해요. 생각이 안 나면 책을 다시 펼쳐 그 부분을 찾아보고, 내 말로 써도 돼요.</p>
      <button className="btn-link" onClick={() => setOpen(false)}>접기</button>
    </div>
  )
}
