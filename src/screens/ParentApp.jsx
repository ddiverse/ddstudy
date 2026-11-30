import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import WeekView from './WeekView.jsx'
import ReviewView from './ReviewView.jsx'
import BooksForm from './BooksForm.jsx'
import TodayView from './TodayView.jsx'
import PlanView, { applyPlan } from './PlanView.jsx'
import { useDay, useNow, useToast, useWide } from '../lib/hooks.js'
import {
  addDays, autoTitle, BREAK_PRESETS, clock, dateLabel, isoWeekday, kstToday, minutesText, progressText,
  STATUS_CLASS, STUDY_PRESETS, SUBJECTS, taskStatus, timeLabel, timerInfo, UNITS, WEEKDAYS,
} from '../lib/util.js'

export default function ParentApp({ me }) {
  const now = useNow(1000)
  const [children, setChildren] = useState(me.children)
  const [childId, setChildId] = useState(me.children[0]?.id)
  const [date, setDate] = useState(kstToday())
  const [editing, setEditing] = useState(null) // null | 'new' | task
  const [showDefaults, setShowDefaults] = useState(false)
  const [showBooks, setShowBooks] = useState(false)
  const [view, setViewRaw] = useState(() => { try { return sessionStorage.getItem('ddstudy-parent-view') || 'today' } catch { return 'today' } }) // 'today' | 'day' | 'week' | 'review'
  const setView = (v) => { setViewRaw(v); try { sessionStorage.setItem('ddstudy-parent-view', v) } catch { /* 무시 */ } }
  const [showCopy, setShowCopy] = useState(false)
  const [wrong, setWrong] = useState([])
  const day = useDay(childId, date)
  const wide = useWide()
  const [toast, showToast] = useToast()
  const child = children.find((c) => c.id === childId)
  const timer = timerInfo(day.timer, now + day.offset)

  useEffect(() => { setEditing(null); setShowCopy(false) }, [childId, date])

  // 틀린 문제 (탭 숫자와 '같이 볼 문제' 화면에 사용)
  const loadWrong = useCallback(() => {
    if (!childId) return
    api.getWrongItems(childId).then(setWrong).catch(() => {})
  }, [childId])
  useEffect(() => { setWrong([]); loadWrong() }, [loadWrong])
  useEffect(() => api.subscribe(childId, loadWrong), [childId, loadWrong])
  const pendingCount = wrong.filter((w) => w.status === 'pending').length

  // 요일별 기본 과제
  const [plan, setPlan] = useState([])
  const loadPlan = useCallback(() => {
    if (!childId) return
    api.getPlan(childId).then(setPlan).catch(() => setPlan([]))
  }, [childId])
  useEffect(() => { setPlan([]); loadPlan() }, [loadPlan])
  const fillTitles = new Set(plan.filter((x) => x.fill_daily).map((x) => x.title))
  const dayPlan = plan.filter((x) => x.weekday === isoWeekday(date))
  const [applying, setApplying] = useState(false)
  async function applyDay() {
    setApplying(true)
    try { const r = await applyPlan(childId, plan, [date]); showToast(`기본 과제 ${r.added}개를 넣었어요.`) } catch (e) { showToast(e.message) } finally { setApplying(false); day.reload() }
  }

  // 그날 아이가 기록한 집 도착 시간
  const [arrivedAt, setArrivedAt] = useState(null)
  const loadArrival = useCallback(() => {
    if (!childId) return
    api.getArrivals(childId, date, date).then((r) => setArrivedAt(r[0]?.arrived_at || null)).catch(() => {})
  }, [childId, date])
  useEffect(() => { setArrivedAt(null); loadArrival() }, [loadArrival])
  useEffect(() => { const id = setInterval(loadArrival, 30000); return () => clearInterval(id) }, [loadArrival])

  const [confirmDel, setConfirmDel] = useState(null) // 한 번 더 눌러야 삭제
  async function remove(t) {
    if (confirmDel !== t.id) {
      setConfirmDel(t.id)
      setTimeout(() => setConfirmDel((c) => (c === t.id ? null : c)), 4000)
      return
    }
    setConfirmDel(null)
    try { await api.deleteTask(t.id); showToast('지웠어요.') } catch (e) { showToast(e.message) }
    day.reload()
  }

  const form = editing && child && (
    <TaskForm key={editing === 'new' ? `new-${childId}-${date}` : editing.id}
      task={editing === 'new' ? null : editing} child={child} date={date}
      nextSort={day.tasks.reduce((m, t) => Math.max(m, t.sort), 0) + 1}
      onCancel={() => setEditing(null)}
      onSaved={(n) => { setEditing(null); showToast(n > 1 ? `${n}일에 넣었어요. 아이 기기에도 바로 보여요.` : '저장했어요. 아이 기기에도 바로 보여요.'); day.reload() }}
      onError={(m) => showToast(m)} />
  )

  return (
    <div className="parent-app">
      <header className="top">
        <h1>부모 화면</h1>
        <button className="btn-link" onClick={() => api.signOut()}>로그아웃</button>
      </header>

      <div className="toolbar">
        {view !== 'today' && <div className="seg" role="tablist">
          {children.map((c) => (
            <button key={c.id} role="tab" aria-selected={c.id === childId} className={c.id === childId ? 'on' : ''}
              onClick={() => setChildId(c.id)}>{c.name}</button>
          ))}
        </div>}
        <div className="seg" role="tablist" aria-label="보기">
          <button role="tab" aria-selected={view === 'today'} className={view === 'today' ? 'on' : ''} onClick={() => setView('today')}>오늘 한눈에</button>
          <button role="tab" aria-selected={view === 'day'} className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>하루 과제</button>
          <button role="tab" aria-selected={view === 'week'} className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>주간 요약</button>
          <button role="tab" aria-selected={view === 'plan'} className={view === 'plan' ? 'on' : ''} onClick={() => setView('plan')}>기본 과제</button>
          <button role="tab" aria-selected={view === 'review'} className={view === 'review' ? 'on' : ''} onClick={() => setView('review')}>
            같이 볼 문제{pendingCount > 0 && <span className="badge" data-testid="pending-count">{pendingCount}</span>}
          </button>
        </div>
        {view === 'day' && <div className="date-nav">
          <button className="btn btn-icon" aria-label="전날" onClick={() => setDate(addDays(date, -1))}>‹</button>
          <label className="date-pick">
            <span>{dateLabel(date)}</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜 선택" />
          </label>
          <button className="btn btn-icon" aria-label="다음날" onClick={() => setDate(addDays(date, 1))}>›</button>
          {date !== kstToday() && <button className="btn" onClick={() => setDate(kstToday())}>오늘</button>}
        </div>}
      </div>

      {child && view !== 'today' && (
        <div className="defaults row between wrap">
          <span className="muted">{child.name} 기본값: 공부 {child.default_study_min}분 · 쉬기 {child.default_break_min}분</span>
          <span className="row gap">
            <button className="btn-link" onClick={() => { setShowBooks(!showBooks); setShowDefaults(false) }}>{showBooks ? '닫기' : '문제집'}</button>
            <button className="btn-link" onClick={() => { setShowDefaults(!showDefaults); setShowBooks(false) }}>{showDefaults ? '닫기' : '기본값 바꾸기'}</button>
          </span>
        </div>
      )}
      {showDefaults && child && (
        <DefaultsForm child={child} onSaved={(c) => {
          setChildren(children.map((x) => (x.id === c.id ? c : x)))
          setShowDefaults(false)
          showToast('기본값을 바꿨어요. 새 과제부터 적용돼요.')
        }} onError={showToast} />
      )}

      {showBooks && child && <BooksForm key={child.id} child={child} onToast={showToast} />}

      {view === 'today' ? (
        <TodayView children={children}
          onOpenDay={(id) => { setChildId(id); setDate(kstToday()); setView('day') }}
          onOpenReview={(id) => { setChildId(id); setView('review') }} />
      ) : view === 'plan' && child ? (
        <PlanView key={child.id} child={child} plan={plan} reload={loadPlan} onToast={showToast} />
      ) : view === 'review' && child ? (
        <ReviewView key={child.id} child={child} items={wrong} reload={loadWrong} onToast={showToast} />
      ) : view === 'week' && child ? (
        <WeekView key={child.id} child={child} onError={showToast}
          onOpenDay={(d) => { setDate(d); setView('day') }} />
      ) : <div className={wide ? 'split' : ''}>
        <section className={wide ? 'split-left' : ''}>
          <div className="row between">
            <div>
              <h2>{child?.name}의 과제 {day.tasks.length}개</h2>
              <div className="muted small" data-testid="parent-arrival">{arrivedAt ? `🏠 집 도착 ${timeLabel(arrivedAt)}` : date <= kstToday() ? '집 도착 기록 없음' : ''}</div>
            </div>
            <button className="btn btn-primary" onClick={() => setEditing('new')}>+ 과제 추가</button>
          </div>
          <div className="row gap wrap quick-row">
            <button className="btn" onClick={() => setShowCopy(!showCopy)}>{showCopy ? '닫기' : '📋 다른 날 과제 불러오기'}</button>
          </div>
          {showCopy && child && (
            <CopyPanel key={`${childId}-${date}`} child={child} date={date}
              nextSort={day.tasks.reduce((m, t) => Math.max(m, t.sort), 0) + 1}
              onDone={(n) => { setShowCopy(false); showToast(`${n}개 불러왔어요. 아이 기기에도 바로 보여요.`); day.reload() }}
              onError={showToast} />
          )}
          {day.error && <p className="error">{day.error}</p>}
          {!day.loading && !day.tasks.length && (dayPlan.length ? (
            <div className="card col gap" data-testid="apply-day">
              <span>이 날은 과제가 없어요. {WEEKDAYS[isoWeekday(date) - 1]}요일 기본 과제 {dayPlan.length}개를 넣을까요?</span>
              <button className="btn btn-primary" disabled={applying} onClick={applyDay}>기본 과제 {dayPlan.length}개 넣기</button>
            </div>
          ) : <div className="card muted">이 날은 과제가 없어요. ‘과제 추가’를 눌러 등록하세요.</div>)}
          <ul className="task-list">
            {day.tasks.map((t) => {
              const st = taskStatus(t, timer)
              const running = timer && timer.task_id === t.id && timer.kind === 'study'
              return (
                <li key={t.id} className={`card ptask ${editing?.id === t.id ? 'selected' : ''}`}>
                  <div className="row between">
                    <span className="chip">{t.subject}</span>
                    <span className={`status ${STATUS_CLASS[st]}`}>{st}</span>
                  </div>
                  <div className="task-title">{t.title}</div>
                  {fillTitles.has(t.title) && <div className="small fill-hint">📝 오늘 범위를 적어 주세요 (‘수정’에서 할 일과 분량)</div>}
                  <div className="stats">
                    <span>목표 <b>{t.target_amount}{t.unit === '단어' ? '개' : t.unit}</b></span>
                    <span>완료 <b>{progressText(t)}</b></span>
                    <span>실제 공부 <b>{minutesText(t.study_seconds)}</b></span>
                    <span>설정 {t.study_min}분 / 쉬기 {t.break_min}분</span>
                  </div>
                  {running && (
                    <div className="small live">
                      ● 지금 {timer.status === 'paused' ? '일시정지' : timer.status === 'stopped' || timer.expired ? '분량 입력 중' : '공부 중'} · 남은 {clock(timer.remaining)}
                    </div>
                  )}
                  <div className="row gap">
                    <button className="btn" onClick={() => setEditing(t)}>수정</button>
                    <button className="btn btn-danger" onClick={() => remove(t)}>{confirmDel === t.id ? '한 번 더 누르면 삭제 (기록도 지워져요)' : '삭제'}</button>
                  </div>
                </li>
              )
            })}
          </ul>
          {timer?.kind === 'break' && <p className="muted">지금 {child?.name}는 쉬는 중 · 남은 {clock(timer.remaining)}</p>}
        </section>
        {wide ? (
          <section className="split-right">
            {form || <div className="card muted">과제를 누르고 ‘수정’ 하거나, ‘과제 추가’를 눌러요.</div>}
          </section>
        ) : form && (
          <div className="sheet" role="dialog" aria-modal="true">
            <div className="sheet-inner">{form}</div>
          </div>
        )}
      </div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

function TaskForm({ task, child, date, nextSort, onCancel, onSaved, onError }) {
  const [f, setF] = useState(() => task ? { ...task } : {
    subject: SUBJECTS[0], title: autoTitle(SUBJECTS[0], 6, '문제'), target_amount: 6, unit: '문제',
    study_min: child.default_study_min, break_min: child.default_break_min,
  })
  // 제목이 자동 문구 그대로면 분량·단위를 바꿀 때 같이 바뀜
  const [titleTouched, setTitleTouched] = useState(!!task && task.title !== autoTitle(task.subject, task.target_amount, task.unit))
  const [customSubject, setCustomSubject] = useState(task && !SUBJECTS.includes(task.subject))
  const [saving, setSaving] = useState(false)
  // 반복: 고른 요일마다 몇 주 동안 같은 과제 넣기 (새 과제만)
  const [repeatDays, setRepeatDays] = useState([])
  const [weeks, setWeeks] = useState(4)
  const repeatDates = repeatDays.length ? Array.from({ length: weeks * 7 }, (_, i) => addDays(date, i)).filter((d) => repeatDays.includes(isoWeekday(d))) : [date]

  function set(patch) {
    setF((prev) => {
      const next = { ...prev, ...patch }
      if (!titleTouched) next.title = autoTitle(next.subject, next.target_amount, next.unit)
      return next
    })
  }

  async function submit(e) {
    e.preventDefault()
    if (!f.subject.trim() || !f.title.trim()) return onError('과목과 할 일을 입력하세요.')
    if (!(f.target_amount >= 1)) return onError('목표 분량은 1 이상이에요.')
    if (!(f.study_min >= 1 && f.study_min <= 180)) return onError('공부 시간은 1~180분이에요.')
    if (!(f.break_min >= 0 && f.break_min <= 60)) return onError('쉬는 시간은 0~60분이에요.')
    if (!task && !repeatDates.length) return onError('고른 요일이 기간 안에 없어요.')
    setSaving(true)
    try {
      const base = { ...f, child_id: child.id, subject: f.subject.trim(), title: f.title.trim() }
      if (task) {
        await api.saveTask({ ...base, id: task.id, task_date: task.task_date, sort: task.sort })
        onSaved(1)
      } else {
        for (const d of repeatDates) await api.saveTask({ ...base, id: undefined, task_date: d, sort: d === date ? nextSort : 100 + nextSort })
        onSaved(repeatDates.length)
      }
    } catch (err) { onError(`저장하지 못했어요: ${err.message}`) } finally { setSaving(false) }
  }

  const num = (v) => (v === '' ? '' : Math.max(0, parseInt(v, 10) || 0))

  return (
    <form className="card form col gap" onSubmit={submit}>
      <h2>{task ? '과제 수정' : `${child.name} 과제 추가`} <span className="muted small">{dateLabel(task?.task_date || date)}</span></h2>

      <fieldset>
        <legend>과목</legend>
        <div className="row gap wrap">
          {SUBJECTS.map((s) => (
            <button type="button" key={s} className={`pill ${!customSubject && f.subject === s ? 'on' : ''}`}
              onClick={() => { setCustomSubject(false); set({ subject: s, ...(s === '책 읽기' ? { unit: '분', target_amount: 15, study_min: 15 } : {}) }) }}>{s}</button>
          ))}
          <button type="button" className={`pill ${customSubject ? 'on' : ''}`} onClick={() => { setCustomSubject(true); set({ subject: '' }) }}>직접 입력</button>
        </div>
        {customSubject && <input aria-label="과목 이름" placeholder="예: 한국사" value={f.subject} onChange={(e) => set({ subject: e.target.value })} />}
      </fieldset>

      <div className="row gap">
        <label className="grow">목표 분량
          <input type="number" inputMode="numeric" min="1" value={f.target_amount} onChange={(e) => set({ target_amount: num(e.target.value) })} />
        </label>
        <label className="grow">단위
          <select value={f.unit} onChange={(e) => set({ unit: e.target.value })}>
            {UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
      </div>

      <label>할 일 (아이에게 보이는 문구)
        <input value={f.title} onChange={(e) => { setTitleTouched(true); setF({ ...f, title: e.target.value }) }} placeholder="예: 수학 6문제 풀기" />
      </label>

      <fieldset>
        <legend>공부 시간 (분)</legend>
        <div className="row gap wrap">
          {STUDY_PRESETS.map((m) => <button type="button" key={m} className={`pill ${f.study_min === m ? 'on' : ''}`} onClick={() => set({ study_min: m })}>{m}</button>)}
          <input className="mini" type="number" inputMode="numeric" aria-label="공부 시간 직접 입력" value={f.study_min} onChange={(e) => set({ study_min: num(e.target.value) })} />
        </div>
      </fieldset>
      <fieldset>
        <legend>쉬는 시간 (분)</legend>
        <div className="row gap wrap">
          {BREAK_PRESETS.map((m) => <button type="button" key={m} className={`pill ${f.break_min === m ? 'on' : ''}`} onClick={() => set({ break_min: m })}>{m}</button>)}
          <input className="mini" type="number" inputMode="numeric" aria-label="쉬는 시간 직접 입력" value={f.break_min} onChange={(e) => set({ break_min: num(e.target.value) })} />
        </div>
      </fieldset>

      {!task && (
        <fieldset>
          <legend>반복 <span className="muted small">(고르지 않으면 이 날만)</span></legend>
          <div className="row gap wrap">
            {WEEKDAYS.map((w, i) => (
              <button type="button" key={w} className={`pill day-pill ${repeatDays.includes(i + 1) ? 'on' : ''}`} aria-pressed={repeatDays.includes(i + 1)}
                onClick={() => setRepeatDays(repeatDays.includes(i + 1) ? repeatDays.filter((x) => x !== i + 1) : [...repeatDays, i + 1])}>{w}</button>
            ))}
            <button type="button" className="pill" onClick={() => setRepeatDays([1, 2, 3, 4, 5])}>평일</button>
          </div>
          {repeatDays.length > 0 && (
            <div className="row gap wrap">
              <select aria-label="반복 기간" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
                {[1, 2, 3, 4, 6, 8].map((n) => <option key={n} value={n}>{n}주 동안</option>)}
              </select>
              <span className="muted small" data-testid="repeat-count">{dateLabel(date).replace(/ \(.\)$/, '')}부터 {repeatDates.length}일에 넣어요</span>
            </div>
          )}
        </fieldset>
      )}

      {task && <p className="muted small">지금까지 {progressText(task)} · {minutesText(task.study_seconds)} 공부 (기록은 그대로 유지돼요)</p>}
      <div className="row gap">
        <button type="button" className="btn grow" onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary grow" disabled={saving}>{saving ? '저장 중…' : !task && repeatDates.length > 1 ? `${repeatDates.length}일에 저장` : '저장'}</button>
      </div>
    </form>
  )
}

function DefaultsForm({ child, onSaved, onError }) {
  const [s, setS] = useState(child.default_study_min)
  const [b, setB] = useState(child.default_break_min)
  return (
    <form className="card row gap wrap" onSubmit={async (e) => {
      e.preventDefault()
      try { onSaved(await api.updateChild(child.id, { default_study_min: s, default_break_min: b })) } catch (err) { onError(err.message) }
    }}>
      <label>기본 공부(분)<input className="mini" type="number" min="1" max="180" value={s} onChange={(e) => setS(parseInt(e.target.value, 10) || 0)} /></label>
      <label>기본 쉬기(분)<input className="mini" type="number" min="0" max="60" value={b} onChange={(e) => setB(parseInt(e.target.value, 10) || 0)} /></label>
      <button className="btn btn-primary">저장</button>
    </form>
  )
}

// 다른 날 과제 불러오기 : 어제·지난주 같은 요일·직접 고른 날의 과제를 골라 오늘(보고 있는 날)로 복사
function CopyPanel({ child, date, nextSort, onDone, onError }) {
  const [src, setSrc] = useState(addDays(date, -1))
  const [list, setList] = useState(null)
  const [pick, setPick] = useState([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    setList(null)
    api.getDay(child.id, src).then((d) => {
      if (!live) return
      setList(d.tasks || [])
      setPick((d.tasks || []).map((t) => t.id))
    }).catch((e) => onError(e.message))
    return () => { live = false }
  }, [child.id, src])

  async function copy() {
    const chosen = list.filter((t) => pick.includes(t.id))
    if (!chosen.length) return onError('불러올 과제를 골라요.')
    setBusy(true)
    try {
      let i = 0
      for (const t of chosen) {
        await api.saveTask({
          child_id: child.id, task_date: date, subject: t.subject, title: t.title, target_amount: t.target_amount,
          unit: t.unit, study_min: t.study_min, break_min: t.break_min, sort: nextSort + i++,
        })
      }
      onDone(chosen.length)
    } catch (e) { onError(`불러오지 못했어요: ${e.message}`) } finally { setBusy(false) }
  }

  const choices = [[addDays(date, -1), '어제'], [addDays(date, -7), '지난주 같은 요일']]
  return (
    <div className="card col gap copy-panel" data-testid="copy-panel">
      <b>어느 날 과제를 불러올까요?</b>
      <div className="row gap wrap">
        {choices.map(([d, label]) => (
          <button type="button" key={d} className={`pill ${src === d ? 'on' : ''}`} onClick={() => setSrc(d)}>{label}</button>
        ))}
        <label className="date-pick">
          <span>{dateLabel(src)}</span>
          <input type="date" value={src} onChange={(e) => e.target.value && setSrc(e.target.value)} aria-label="불러올 날짜" />
        </label>
      </div>
      {list === null ? <p className="muted">불러오는 중…</p>
        : !list.length ? <p className="muted">{dateLabel(src)}에는 과제가 없어요.</p> : (
          <ul className="check-list">
            {list.map((t) => (
              <li key={t.id}>
                <label>
                  <input type="checkbox" checked={pick.includes(t.id)}
                    onChange={(e) => setPick(e.target.checked ? [...pick, t.id] : pick.filter((x) => x !== t.id))} />
                  <span><b>{t.title}</b> <span className="muted small">{t.study_min}분</span></span>
                </label>
              </li>
            ))}
          </ul>
        )}
      <p className="muted small">분량과 시간만 가져오고, 완료 기록은 새로 시작해요.</p>
      <button className="btn btn-primary" disabled={busy || !list?.length || !pick.length} onClick={copy}>
        {busy ? '불러오는 중…' : `${pick.length}개 ${dateLabel(date)}로 불러오기`}
      </button>
    </div>
  )
}
