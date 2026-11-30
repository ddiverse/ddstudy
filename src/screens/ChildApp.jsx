import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useDay, useNow, useToast, useWide } from '../lib/hooks.js'
import {
  clock, dateLabel, isoWeekday, MATHFLAT, parseNumbers, kstToday, timeLabel, minutesText, progressText, taskStatus, timerInfo, STATUS_CLASS, amountText,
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
  const [school, setSchool] = useState({})
  useEffect(() => {
    api.getSchoolTimes(me.child_id)
      .then((rows) => setSchool(Object.fromEntries(rows.map((r) => [r.weekday, r.dismiss_time]))))
      .catch(() => {})
  }, [me.child_id, date])
  const dismiss = school[isoWeekday(date)]

  const timer = timerInfo(day.timer, now + day.offset)
  const timerTask = timer && day.tasks.find((t) => t.id === timer.task_id)
  useEffect(() => { if (day.timer) setAfter(null) }, [day.timer?.id])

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
    panel = <RecordPanel key={timer.id} timer={timer} task={timerTask} busy={busy}
      onSave={(amount, groups) => act(async () => {
        const r = await api.recordStudy(timer.id, amount)
        // 틀린 문제는 다른 기기에서 먼저 기록했더라도 이 기기에서 적은 것을 저장
        let wrong = 0
        for (const g of groups) wrong += await api.addWrongItems(timerTask.id, g.source, g.page, g.numbers)
        if (r.ok) setAfter({ task: r.task, secs: r.study_seconds, amount, wrong })
        else showToast(`다른 기기에서 이미 기록했어요.${wrong ? ` 틀린 문제 ${wrong}개는 저장했어요.` : ''}`)
      })} />
  } else if (timer?.kind === 'study' && timerTask) {
    panel = <StudyPanel timer={timer} task={timerTask} busy={busy}
      onPause={() => act(() => api.setTimerState(timer.id, 'pause'))}
      onResume={() => act(() => api.setTimerState(timer.id, 'resume'))}
      onStop={() => act(() => api.setTimerState(timer.id, 'stop'))} />
  } else if (timer?.kind === 'break') {
    panel = <BreakPanel timer={timer} busy={busy} onDone={() => act(() => api.finishBreak(timer.id))} />
  } else if (after) {
    panel = <AfterPanel after={after} busy={busy}
      onBreak={() => act(async () => { await api.startBreak(after.task.id); setAfter(null) })}
      onSkip={() => setAfter(null)} />
  }

  const listLocked = !!panel
  const sel = day.tasks.find((t) => t.id === selected)

  const list = (
    <TaskList tasks={day.tasks} timer={timer} selected={selected} locked={listLocked}
      onSelect={(id) => setSelected(id === selected ? null : id)} />
  )

  return (
    <div className="child-app">
      <header className="top">
        <div>
          <div className="muted small">{dateLabel(date)}{dismiss && <> · <span data-testid="dismiss">하교 {timeLabel(dismiss)}</span></>}</div>
          <h1>{me.display_name}의 오늘의 공부</h1>
        </div>
        <button className="btn-link" onClick={() => api.signOut()}>로그아웃</button>
      </header>
      <Summary tasks={day.tasks} />
      {day.error && <p className="error">불러오기 실패: {day.error}</p>}

      {wide ? (
        <div className="split">
          <section className="split-left">{day.loading && !day.tasks.length ? <p className="muted">불러오는 중…</p> : list}</section>
          <section className="split-right">
            {panel || (
              <div className="card panel center col gap">
                <p className="big-text">{sel ? sel.title : '먼저 할 공부를 골라요'}</p>
                <button className="btn btn-primary btn-xl" disabled={!sel || busy} onClick={() => start(sel)}>공부 시작</button>
              </div>
            )}
          </section>
        </div>
      ) : panel ? (
        <section>{panel}</section>
      ) : (
        <>
          {day.loading && !day.tasks.length ? <p className="muted">불러오는 중…</p> : list}
          <div className="bottom-bar">
            <button className="btn btn-primary btn-xl" disabled={!sel || busy} onClick={() => start(sel)}>
              {sel ? `${sel.subject} 공부 시작` : '할 공부를 골라요'}
            </button>
          </div>
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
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

function TaskList({ tasks, timer, selected, locked, onSelect }) {
  if (!tasks.length) return <div className="card muted">오늘은 등록된 공부가 없어요.</div>
  return (
    <ul className="task-list">
      {tasks.map((t) => {
        const st = taskStatus(t, timer)
        const pct = Math.min(100, Math.round((t.done_amount / t.target_amount) * 100))
        return (
          <li key={t.id}>
            <button className={`card task ${selected === t.id ? 'selected' : ''}`} disabled={locked}
              aria-pressed={selected === t.id} onClick={() => onSelect(t.id)}>
              <div className="row between">
                <span className="chip">{t.subject}</span>
                <span className={`status ${STATUS_CLASS[st]}`}>{st}</span>
              </div>
              <div className="task-title">{t.title}</div>
              <div className="muted small">공부 {t.study_min}분 · 쉬기 {t.break_min}분</div>
              {(t.done_amount > 0 || t.study_seconds > 0) && (
                <>
                  <div className="bar"><div style={{ width: `${pct}%` }} /></div>
                  <div className="small">{minutesText(t.study_seconds)} 공부 · {progressText(t)}</div>
                </>
              )}
            </button>
          </li>
        )
      })}
    </ul>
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
  return (
    <div className="card panel col gap center-text">
      <div className="chip">{task.subject}</div>
      <h2>{task.title}</h2>
      <Ring fraction={timer.remaining / timer.duration_seconds} tone={paused ? 'paused' : ''}>
        <div className="time" data-testid="remaining">{clock(timer.remaining)}</div>
        <div className="muted">{paused ? '잠깐 멈췄어요' : '공부 중'}</div>
      </Ring>
      {task.done_amount > 0 && <div className="muted">지금까지 {progressText(task)}</div>}
      <div className="row gap">
        {paused
          ? <button className="btn btn-big grow" disabled={busy} onClick={onResume}>이어서 하기</button>
          : <button className="btn btn-big grow" disabled={busy} onClick={onPause}>일시정지</button>}
        <button className="btn btn-primary btn-big grow" disabled={busy} onClick={onStop}>공부 끝내기</button>
      </div>
    </div>
  )
}

function RecordPanel({ timer, task, busy, onSave }) {
  const left = Math.max(0, task.target_amount - task.done_amount)
  const [n, setN] = useState(0)
  const unit = task.unit === '단어' ? '개' : task.unit
  const [wrong, setWrong] = useState(null) // null = 닫힘, 아니면 { groups, draft }
  function save() {
    let groups = wrong ? [...wrong.groups] : []
    const d = wrong?.draft
    if (d && d.source && parseNumbers(d.numbers).length) groups.push({ ...d, numbers: parseNumbers(d.numbers) })
    onSave(n, groups)
  }
  return (
    <div className="card panel col gap center-text">
      <h2>{timer.expired && timer.status !== 'stopped' ? '공부 시간이 끝났어요!' : '수고했어요!'}</h2>
      <p className="big-text">이번에 몇 {unit} 했나요?</p>
      <div className="muted">{task.title} · 이번에 {minutesText(timer.elapsed)} 공부</div>
      <div className="stepper">
        <button className="btn btn-round" aria-label="하나 빼기" disabled={n <= 0} onClick={() => setN(n - 1)}>−</button>
        <input type="number" inputMode="numeric" min="0" aria-label="끝낸 분량" value={n}
          onChange={(e) => setN(Math.max(0, Math.min(10000, parseInt(e.target.value || '0', 10) || 0)))} />
        <span className="unit">{unit}</span>
        <button className="btn btn-round" aria-label="하나 더하기" onClick={() => setN(n + 1)}>+</button>
      </div>
      {left > 0 && <button className="btn" onClick={() => setN(left)}>남은 {amountText(left, task.unit)} 다 했어요</button>}
      <div className="muted">기록하면 {task.done_amount + n}/{task.target_amount}{unit}</div>
      {wrong
        ? <WrongInput childKey={task.child_id} subject={task.subject} value={wrong} onChange={setWrong} />
        : <button className="btn" onClick={() => setWrong({ groups: [], draft: null })}>✏️ 틀린 문제 적기</button>}
      <button className="btn btn-primary btn-xl" disabled={busy} onClick={save}>기록하기</button>
    </div>
  )
}

// 틀린 문제: 교재 고르기 → (문제집이면 쪽) → 번호. 문제집 이름은 이 기기에 기억
function WrongInput({ childKey, subject, value, onChange }) {
  const key = `ddstudy-books-${childKey}-${subject}`
  const [books, setBooks] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || [] } catch { return [] } })
  const [newBook, setNewBook] = useState('')
  const d = value.draft || { source: '', page: '', numbers: '' }
  const setD = (patch) => onChange({ ...value, draft: { ...d, ...patch } })
  const nums = parseNumbers(d.numbers)
  function remember(name) {
    const next = [name, ...books.filter((b) => b !== name)].slice(0, 6)
    setBooks(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* ignore */ }
  }
  function addGroup() {
    if (!d.source || !nums.length) return
    if (d.source !== MATHFLAT) remember(d.source)
    onChange({ groups: [...value.groups, { source: d.source, page: d.page, numbers: nums }], draft: { source: d.source, page: '', numbers: '' } })
  }
  return (
    <div className="wrong-box col gap">
      <b>틀린 문제 (엄마랑 같이 볼 거예요)</b>
      {value.groups.map((g, i) => (
        <div key={i} className="wrong-chip">
          {g.source}{g.page ? ` ${g.page}쪽` : ''} · {g.numbers.join(', ')}번
          <button className="btn-link" aria-label="지우기" onClick={() => onChange({ ...value, groups: value.groups.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <div className="row gap wrap center-row">
        {[MATHFLAT, ...books].map((b) => (
          <button key={b} type="button" className={`pill ${d.source === b ? 'on' : ''}`} onClick={() => setD({ source: b })}>{b}</button>
        ))}
      </div>
      <div className="row gap">
        <input className="grow" aria-label="문제집 이름" placeholder="다른 문제집 이름" value={newBook} onChange={(e) => setNewBook(e.target.value)} />
        <button type="button" className="btn" disabled={!newBook.trim()} onClick={() => { const b = newBook.trim(); remember(b); setD({ source: b }); setNewBook('') }}>추가</button>
      </div>
      {d.source && (
        <>
          {d.source !== MATHFLAT && (
            <label className="row gap">쪽<input className="mini" inputMode="numeric" aria-label="쪽" value={d.page} onChange={(e) => setD({ page: e.target.value })} /></label>
          )}
          <input aria-label="틀린 문제 번호" inputMode="decimal" placeholder="번호 예: 3, 7, 12" value={d.numbers} onChange={(e) => setD({ numbers: e.target.value })} />
          {nums.length > 0 && <div className="muted small">{d.source}{d.page ? ` ${d.page}쪽` : ''} · {nums.join(', ')}번 ({nums.length}문제)</div>}
          <button type="button" className="btn" disabled={!nums.length} onClick={addGroup}>+ 다른 교재·쪽도 적기</button>
        </>
      )}
    </div>
  )
}

function AfterPanel({ after, busy, onBreak, onSkip }) {
  const t = after.task
  const done = t.done_amount >= t.target_amount
  return (
    <div className="card panel col gap center-text">
      <h2>{done ? '완료! 잘했어요 🎉' : '기록했어요!'}</h2>
      <p className="big-text" data-testid="result">
        {minutesText(t.study_seconds)} 공부 · {progressText(t)} · {done ? '완료' : '일부 완료'}
      </p>
      {after.wrong > 0 && <p className="muted" data-testid="wrong-saved">틀린 문제 {after.wrong}개는 엄마랑 같이 확인해요</p>}
      {t.break_min > 0 && (
        <button className="btn btn-primary btn-xl" disabled={busy} onClick={onBreak}>쉬기 시작 ({t.break_min}분)</button>
      )}
      <button className="btn" onClick={onSkip}>오늘 할 일로 돌아가기</button>
    </div>
  )
}

function BreakPanel({ timer, busy, onDone }) {
  return (
    <div className="card panel col gap center-text">
      <h2>{timer.expired ? '쉬는 시간 끝!' : '쉬는 중이에요'}</h2>
      <Ring fraction={timer.remaining / timer.duration_seconds} tone="rest">
        <div className="time" data-testid="remaining">{clock(timer.remaining)}</div>
        <div className="muted">쉬기</div>
      </Ring>
      <button className="btn btn-primary btn-xl" disabled={busy} onClick={onDone}>
        {timer.expired ? '다음 공부 고르기' : '쉬기 끝내기'}
      </button>
    </div>
  )
}
