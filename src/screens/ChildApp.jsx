import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useDay, useNow, useToast, useWide } from '../lib/hooks.js'
import {
  clock, dateLabel, parseNumbers, kstToday, timeLabel, minutesText, progressText, taskStatus, timerInfo, STATUS_CLASS, amountText,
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
  const loadArrival = () => api.getArrivals(me.child_id, date, date)
    .then((rows) => setArrival(rows[0]?.arrived_at || null)).catch(() => setArrival(null))
  useEffect(() => { loadArrival() }, [me.child_id, date])
  const [books, setBooks] = useState([])
  useEffect(() => { api.getBooks(me.child_id).then(setBooks).catch(() => {}) }, [me.child_id])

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
    panel = <RecordPanel key={timer.id} timer={timer} task={timerTask} busy={busy} books={books}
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
          <div className="muted small">{dateLabel(date)}{arrival && <> · <span data-testid="arrival">집 도착 {timeLabel(arrival)}</span></>}</div>
          <h1>{me.display_name}의 오늘의 공부</h1>
        </div>
        <button className="btn-link" onClick={() => api.signOut()}>로그아웃</button>
      </header>
      {arrival !== undefined && !panel && (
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
      {isNotebookTask(task) && <NotebookGuide />}
      <div className="row gap">
        {paused
          ? <button className="btn btn-big grow" disabled={busy} onClick={onResume}>이어서 하기</button>
          : <button className="btn btn-big grow" disabled={busy} onClick={onPause}>일시정지</button>}
        <button className="btn btn-primary btn-big grow" disabled={busy} onClick={onStop}>공부 끝내기</button>
      </div>
    </div>
  )
}

function RecordPanel({ timer, task, busy, books, onSave }) {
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
        ? <WrongInput subject={task.subject} books={books} value={wrong} onChange={setWrong} />
        : <button className="btn" onClick={() => setWrong({ groups: [], draft: null })}>✏️ 틀린 문제 적기</button>}
      <button className="btn btn-primary btn-xl" disabled={busy} onClick={save}>기록하기</button>
    </div>
  )
}

// 틀린 문제: 엄마가 등록한 문제집을 고르고 → 쪽 → 번호
function WrongInput({ subject, books, value, onChange }) {
  const options = books.filter((b) => !b.subject || b.subject === subject).map((b) => b.name)
  const d = value.draft || { source: options.length === 1 ? options[0] : '', page: '', numbers: '' }
  const setD = (patch) => onChange({ ...value, draft: { ...d, ...patch } })
  const nums = parseNumbers(d.numbers)
  function addGroup() {
    if (!d.source || !nums.length) return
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
      {!options.length && <p className="muted small">아직 등록된 {subject} 문제집이 없어요. 엄마에게 등록해 달라고 하세요.</p>}
      <div className="row gap wrap center-row">
        {options.map((b) => (
          <button key={b} type="button" className={`pill ${d.source === b ? 'on' : ''}`} onClick={() => setD({ source: b })}>{b}</button>
        ))}
      </div>
      {d.source && (
        <>
          <div className="row gap wrap">
            <label className="row gap"><input className="mini" inputMode="numeric" aria-label="쪽" value={d.page} onChange={(e) => setD({ page: e.target.value })} />쪽</label>
            <input className="grow" aria-label="틀린 문제 번호" inputMode="decimal" placeholder="번호 예: 3, 7, 12" value={d.numbers} onChange={(e) => setD({ numbers: e.target.value })} />
          </div>
          {nums.length > 0 && <div className="muted small">{d.source}{d.page ? ` ${d.page}쪽` : ''} · {nums.join(', ')}번 ({nums.length}문제)</div>}
          <button type="button" className="btn" disabled={!nums.length} onClick={addGroup}>+ 다른 문제집·쪽도 적기</button>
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

function NotebookGuide() {
  const [open, setOpen] = useState(false)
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
