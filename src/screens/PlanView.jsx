import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import {
  addDays, amountText, BREAK_PRESETS, dateLabel, isoWeekday, kstToday, minutesText, STUDY_PRESETS, SUBJECTS, UNITS, WEEKDAYS,
} from '../lib/util.js'

// 요일 하루치 시간: 공부 합계 + 카드 사이 쉬는 시간(마지막 카드 뒤는 빼고)
export function dayTotals(items) {
  const study = items.reduce((s, x) => s + x.study_min, 0)
  const rest = items.slice(0, -1).reduce((s, x) => s + x.break_min, 0)
  return { study, rest, all: study + rest }
}

// 기본 과제를 날짜들에 넣기. 같은 날 같은 이름 과제가 있으면 건너뜀
export async function applyPlan(childId, plan, dates) {
  if (!dates.length) return { added: 0, skipped: 0 }
  const from = dates[0], to = dates[dates.length - 1]
  const existing = await api.getWeek(childId, from, to)
  const have = new Set(existing.map((t) => `${t.task_date}|${t.title}`))
  const maxSort = {}
  existing.forEach((t) => { maxSort[t.task_date] = Math.max(maxSort[t.task_date] || 0, t.sort) })
  let added = 0, skipped = 0
  for (const d of dates) {
    const items = plan.filter((x) => x.weekday === isoWeekday(d))
    for (const x of items) {
      if (have.has(`${d}|${x.title}`)) { skipped++; continue }
      await api.saveTask({
        child_id: childId, task_date: d, subject: x.subject, title: x.title, target_amount: x.target_amount,
        unit: x.unit, study_min: x.study_min, break_min: x.break_min, sort: (maxSort[d] || 0) + x.sort,
      })
      added++
    }
  }
  return { added, skipped }
}

// 부모용 '기본 과제' : 요일마다 들어갈 과제 카드를 정해 두고, 날짜에 한 번에 넣는다
export default function PlanView({ child, plan, reload, onToast }) {
  const [wd, setWd] = useState(() => isoWeekday(kstToday()))
  const [editing, setEditing] = useState(null) // null | 'new' | item
  const [confirmDel, setConfirmDel] = useState(null)
  const items = plan.filter((x) => x.weekday === wd)
  const tot = dayTotals(items)

  useEffect(() => { setEditing(null) }, [wd, child.id])

  async function remove(x) {
    if (confirmDel !== x.id) {
      setConfirmDel(x.id)
      setTimeout(() => setConfirmDel((c) => (c === x.id ? null : c)), 4000)
      return
    }
    setConfirmDel(null)
    try { await api.deletePlanItem(x.id); onToast(`${WEEKDAYS[wd - 1]}요일에서 뺐어요.`) } catch (e) { onToast(e.message) }
    reload()
  }

  return (
    <div className="col gap plan">
      <p className="muted small help">요일마다 들어갈 과제를 정해 두면, 아래 ‘날짜에 넣기’로 한 번에 과제가 만들어져요. 이미 만든 과제는 바뀌지 않아요.</p>

      <div className="muted small">요일 아래 숫자는 공부 + 카드 사이 쉬는 시간 합계(시:분)예요.</div>
      <div className="plan-week" role="tablist" aria-label="요일">
        {WEEKDAYS.map((w, i) => {
          const its = plan.filter((x) => x.weekday === i + 1)
          const t = dayTotals(its)
          return (
            <button key={w} role="tab" aria-selected={wd === i + 1} className={`plan-day ${wd === i + 1 ? 'on' : ''}`} onClick={() => setWd(i + 1)}>
              <b>{w}</b>
              <span>{its.length ? `${its.length}개` : '없음'}</span>
              <small>{its.length ? `${Math.floor(t.all / 60)}:${String(t.all % 60).padStart(2, '0')}` : ''}</small>
            </button>
          )
        })}
      </div>

      <div className="card col gap" data-testid="plan-day">
        <div className="row between wrap gap">
          <h2>{WEEKDAYS[wd - 1]}요일 {items.length}개</h2>
          <button className="btn btn-primary" onClick={() => setEditing('new')}>+ 카드 추가</button>
        </div>
        {items.length > 0 && (
          <div className="plan-total" data-testid="plan-total">
            공부 <b>{minutesText(tot.study * 60)}</b> + 카드 사이 쉬기 <b>{minutesText(tot.rest * 60)}</b> = 모두 <b>{minutesText(tot.all * 60)}</b>
          </div>
        )}
        {!items.length && <p className="muted">이 요일엔 기본 과제가 없어요.</p>}
        <ul className="task-list">
          {items.map((x, i) => (
            <li key={x.id} className={`ptask plan-item ${editing?.id === x.id ? 'selected' : ''}`}>
              {editing?.id === x.id ? (
                <PlanForm item={x} child={child} weekday={wd} onCancel={() => setEditing(null)} onToast={onToast}
                  onSaved={() => { setEditing(null); reload(); onToast('바꿨어요. 앞으로 넣는 과제부터 적용돼요.') }} />
              ) : (<>
                <div className="row between gap">
                  <span className="row gap wrap"><span className="chip">{x.subject}</span>{x.fill_daily && <span className="tag-fill">📝 그날 범위 입력</span>}</span>
                  <span className="muted small">{i + 1}번째</span>
                </div>
                <div className="task-title">{x.title}</div>
                <div className="stats">
                  <span>목표 <b>{amountText(x.target_amount, x.unit)}</b></span>
                  <span>공부 <b>{x.study_min}분</b></span>
                  <span>쉬기 <b>{x.break_min}분</b></span>
                </div>
                <div className="row gap">
                  <button className="btn" onClick={() => setEditing(x)}>수정</button>
                  <button className="btn btn-danger" onClick={() => remove(x)}>{confirmDel === x.id ? '한 번 더 누르면 빼기' : '빼기'}</button>
                </div>
              </>)}
            </li>
          ))}
        </ul>
        {editing === 'new' && (
          <PlanForm child={child} weekday={wd} nextSort={items.reduce((m, x) => Math.max(m, x.sort), 0) + 1}
            onCancel={() => setEditing(null)} onToast={onToast}
            onSaved={(n) => { setEditing(null); reload(); onToast(n > 1 ? `${n}개 요일에 넣었어요.` : '넣었어요.') }} />
        )}
      </div>

      <ApplyPanel child={child} plan={plan} onToast={onToast} />
    </div>
  )
}

function ApplyPanel({ child, plan, onToast }) {
  const today = kstToday()
  const [start, setStart] = useState(today)
  const [len, setLen] = useState('week') // week: 그 주 일요일까지 | 7 | 14 | 28
  const [busy, setBusy] = useState(false)
  const days = len === 'week' ? 8 - isoWeekday(start) : Number(len)
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i))
  const count = dates.reduce((s, d) => s + plan.filter((x) => x.weekday === isoWeekday(d)).length, 0)

  async function go() {
    setBusy(true)
    try {
      const r = await applyPlan(child.id, plan, dates)
      onToast(r.added ? `과제 ${r.added}개를 넣었어요.${r.skipped ? ` (이미 있던 ${r.skipped}개는 건너뜀)` : ''}` : '이미 모두 들어가 있어요.')
    } catch (e) { onToast(`넣지 못했어요: ${e.message}`) } finally { setBusy(false) }
  }

  return (
    <div className="card col gap" data-testid="apply-panel">
      <h2>날짜에 넣기</h2>
      <div className="row gap wrap">
        <label className="date-pick">
          <span>{dateLabel(start)}부터</span>
          <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} aria-label="넣기 시작 날짜" />
        </label>
        <select aria-label="넣을 기간" value={len} onChange={(e) => setLen(e.target.value)}>
          <option value="week">그 주 일요일까지</option>
          <option value="7">1주</option>
          <option value="14">2주</option>
          <option value="28">4주</option>
        </select>
      </div>
      <p className="muted small">{dateLabel(start)} ~ {dateLabel(dates[dates.length - 1])} · 같은 날 같은 이름 과제가 있으면 건너뛰어요.</p>
      <button className="btn btn-primary" disabled={busy || !count} onClick={go}>{busy ? '넣는 중…' : `${dates.length}일에 과제 ${count}개 넣기`}</button>
    </div>
  )
}

function PlanForm({ item, child, weekday, nextSort, onCancel, onSaved, onToast }) {
  const [f, setF] = useState(() => item ? { ...item } : {
    subject: SUBJECTS[0], title: '', target_amount: 2, unit: '쪽', study_min: child.default_study_min, break_min: child.default_break_min, fill_daily: false,
  })
  const [days, setDays] = useState([weekday])
  const [saving, setSaving] = useState(false)
  const num = (v) => (v === '' ? '' : Math.max(0, parseInt(v, 10) || 0))

  async function submit(e) {
    e.preventDefault()
    if (!f.subject.trim() || !f.title.trim()) return onToast('과목과 할 일을 입력하세요.')
    if (!(f.target_amount >= 1)) return onToast('목표 분량은 1 이상이에요.')
    if (!(f.study_min >= 1 && f.study_min <= 180)) return onToast('공부 시간은 1~180분이에요.')
    if (!(f.break_min >= 0 && f.break_min <= 60)) return onToast('쉬는 시간은 0~60분이에요.')
    if (!item && !days.length) return onToast('요일을 하나 이상 골라요.')
    setSaving(true)
    try {
      const base = { ...f, child_id: child.id, subject: f.subject.trim(), title: f.title.trim() }
      if (item) { await api.savePlanItem(base); onSaved(1) } else {
        for (const d of days) await api.savePlanItem({ ...base, id: undefined, weekday: d, sort: nextSort })
        onSaved(days.length)
      }
    } catch (err) { onToast(`저장하지 못했어요: ${err.message}`) } finally { setSaving(false) }
  }

  return (
    <form className="form col gap plan-form" onSubmit={submit}>
      <h3>{item ? `${WEEKDAYS[item.weekday - 1]}요일 카드 수정` : '기본 과제 카드 추가'}</h3>
      <fieldset>
        <legend>과목</legend>
        <div className="row gap wrap">
          {SUBJECTS.map((s) => <button type="button" key={s} className={`pill ${f.subject === s ? 'on' : ''}`} onClick={() => setF({ ...f, subject: s })}>{s}</button>)}
        </div>
      </fieldset>
      <label>할 일 (아이에게 보이는 문구)
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="예: 영단어 12개 익히고 예문에 써보기" />
      </label>
      <div className="row gap">
        <label className="grow">목표 분량
          <input type="number" inputMode="numeric" min="1" value={f.target_amount} onChange={(e) => setF({ ...f, target_amount: num(e.target.value) })} />
        </label>
        <label className="grow">단위
          <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
        </label>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={!!f.fill_daily} onChange={(e) => setF({ ...f, fill_daily: e.target.checked })} />
        <span>그날 범위를 제가 적을게요 (과제 화면에 ‘범위 입력’ 표시)</span>
      </label>
      <fieldset>
        <legend>공부 시간 (분)</legend>
        <div className="row gap wrap">
          {STUDY_PRESETS.map((m) => <button type="button" key={m} className={`pill ${f.study_min === m ? 'on' : ''}`} onClick={() => setF({ ...f, study_min: m })}>{m}</button>)}
          <input className="mini" type="number" inputMode="numeric" aria-label="공부 시간 직접 입력" value={f.study_min} onChange={(e) => setF({ ...f, study_min: num(e.target.value) })} />
        </div>
      </fieldset>
      <fieldset>
        <legend>쉬는 시간 (분)</legend>
        <div className="row gap wrap">
          {BREAK_PRESETS.map((m) => <button type="button" key={m} className={`pill ${f.break_min === m ? 'on' : ''}`} onClick={() => setF({ ...f, break_min: m })}>{m}</button>)}
          <input className="mini" type="number" inputMode="numeric" aria-label="쉬는 시간 직접 입력" value={f.break_min} onChange={(e) => setF({ ...f, break_min: num(e.target.value) })} />
        </div>
      </fieldset>
      {!item && (
        <fieldset>
          <legend>요일</legend>
          <div className="row gap wrap">
            {WEEKDAYS.map((w, i) => (
              <button type="button" key={w} className={`pill day-pill ${days.includes(i + 1) ? 'on' : ''}`} aria-pressed={days.includes(i + 1)}
                onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1])}>{w}</button>
            ))}
            <button type="button" className="pill" onClick={() => setDays([1, 2, 3, 4, 5, 6, 7])}>매일</button>
          </div>
        </fieldset>
      )}
      <div className="row gap">
        <button type="button" className="btn grow" onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary grow" disabled={saving}>{saving ? '저장 중…' : '저장'}</button>
      </div>
    </form>
  )
}
