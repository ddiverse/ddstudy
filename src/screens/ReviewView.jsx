import { useState } from 'react'
import { api } from '../lib/api.js'
import { addDays, dateLabel, isoWeekday, kstToday, sourceLabel, WEEKDAYS } from '../lib/util.js'

const fmt = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}(${WEEKDAYS[isoWeekday(ymd) - 1]})`

// 키를 기준으로 순서를 지키며 묶기
function groupBy(list, keyOf) {
  const m = new Map()
  list.forEach((x) => { const k = keyOf(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x) })
  return [...m.entries()]
}

// 부모용 '같이 볼 문제' : 아이가 적은 틀린 문제를 함께 확인하고, 다시 풀 문제를 모아 본다
export default function ReviewView({ child, items, reload, onToast }) {
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(null) // 한 번 더 눌러야 지움
  const [assignFor, setAssignFor] = useState(null) // 과제로 낼 교재 묶음
  const pending = items.filter((w) => w.status === 'pending')
  const retry = items.filter((w) => w.status === 'retry')
  const done = items.filter((w) => w.status === 'ok' || w.status === 'solved')
    .sort((a, b) => (b.checked_at || '').localeCompare(a.checked_at || '')).slice(0, 30)

  async function set(ids, status, msg) {
    if (busy) return
    setBusy(true)
    try { await api.setWrongStatus(ids, status); if (msg) onToast(msg) } catch (e) { onToast(e.message) } finally { setBusy(false); reload() }
  }

  async function removeItem(w) {
    if (confirmDel !== w.id) {
      setConfirmDel(w.id)
      setTimeout(() => setConfirmDel((c) => (c === w.id ? null : c)), 4000)
      return
    }
    setConfirmDel(null)
    setBusy(true)
    try { await api.deleteWrongItem(w.id); onToast('지웠어요.') } catch (e) { onToast(e.message) } finally { setBusy(false); reload() }
  }

  // 다시 풀 문제: 교재·쪽별로 번호 모음 → 매쓰플랫 복습지 만들 때 참고
  const retryGroups = groupBy(retry, (w) => sourceLabel(w))
  const retryText = retryGroups.map(([src, ws]) => `${src}: ${ws.map((w) => w.problem_no).join(', ')}번`).join('\n')

  return (
    <div className="col gap review">
      <section className="col gap">
        <h2>같이 확인할 문제 {pending.length}개</h2>
        {pending.length > 0 && <p className="muted small help">맞게 고쳤으면 ✓ 확인, 한 번 더 풀어야 하면 다시 풀기를 눌러요. 잘못 적은 번호는 지우기.</p>}
        {!pending.length && <div className="card muted">{child.name}가 적은 틀린 문제가 여기에 모여요. 지금은 없어요.</div>}
        {groupBy(pending, (w) => `${w.item_date}|${w.subject}|${sourceLabel(w)}`).map(([k, ws]) => (
          <div key={k} className="card col gap" data-testid="pending-group">
            <div className="row between wrap gap">
              <b>{fmt(ws[0].item_date)} · {ws[0].subject} · {sourceLabel(ws[0])}</b>
              <span className="row gap wrap">
                <button className="btn" disabled={busy} onClick={() => set(ws.map((w) => w.id), 'ok', `${ws.length}문제 확인 완료`)}>모두 확인</button>
                <button className="btn btn-retry" disabled={busy} onClick={() => set(ws.map((w) => w.id), 'retry', `${ws.length}문제를 다시 풀 문제로 옮겼어요.`)}>모두 다시 풀기</button>
              </span>
            </div>
            <ul className="wrong-list">
              {ws.map((w) => (
                <li key={w.id}>
                  <span className="no">{w.problem_no}번</span>
                  <button className="btn" disabled={busy} onClick={() => set([w.id], 'ok')}>✓ 확인</button>
                  <button className="btn btn-retry" disabled={busy} onClick={() => set([w.id], 'retry')}>다시 풀기</button>
                  <button className="btn btn-danger" disabled={busy} aria-label={`${w.problem_no}번 지우기`} onClick={() => removeItem(w)}>{confirmDel === w.id ? '한 번 더' : '지우기'}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="col gap">
        <h2>다시 풀 문제 {retry.length}개</h2>
        {!retry.length && <div className="card muted">'다시 풀기'로 표시한 문제가 교재별로 모여요. 매쓰플랫 복습지를 만들 때 참고하세요.</div>}
        {retry.length > 0 && (
          <div className="card col gap">
            <pre className="retry-text" data-testid="retry-text">{retryText}</pre>
            <button className="btn" onClick={async () => {
              try { await navigator.clipboard.writeText(retryText); onToast('복사했어요.') } catch { onToast('복사가 안 돼요. 길게 눌러 직접 복사하세요.') }
            }}>목록 복사</button>
          </div>
        )}
        {retryGroups.map(([src, ws]) => (
          <div key={src} className="card col gap" data-testid="retry-group">
            <div className="row between wrap gap">
              <b>{src} <span className="muted small">{ws.length}문제</span></b>
              <button className="btn btn-primary" onClick={() => setAssignFor(assignFor === src ? null : src)}>{assignFor === src ? '닫기' : '과제로 내기'}</button>
            </div>
            {assignFor === src && (
              <AssignForm child={child} src={src} items={ws} onToast={onToast}
                onDone={() => setAssignFor(null)} />
            )}
            <ul className="wrong-list">
              {ws.map((w) => (
                <li key={w.id}>
                  <span className="no">{w.problem_no}번 <small className="muted">{fmt(w.item_date)}</small></span>
                  <button className="btn" disabled={busy} onClick={() => set([w.id], 'solved', '해결로 옮겼어요.')}>다시 풀어서 해결</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {done.length > 0 && (
        <details className="card">
          <summary>최근 확인한 문제 {done.length}개</summary>
          <ul className="wrong-list">
            {done.map((w) => (
              <li key={w.id}>
                <span className="no">{fmt(w.item_date)} · {sourceLabel(w)} {w.problem_no}번 <small className="muted">{w.status === 'solved' ? '해결' : '확인'}</small></span>
                <button className="btn" disabled={busy} onClick={() => set([w.id], 'pending')}>되돌리기</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

// 다시 풀 문제를 아이 과제로 내기 : '쎈 수학 3-1 40쪽 3, 7번 다시 풀기' 같은 과제를 원하는 날에 만든다
function AssignForm({ child, src, items, onToast, onDone }) {
  const today = kstToday()
  const [date, setDate] = useState(addDays(today, 1))
  const [busy, setBusy] = useState(false)
  const nums = items.map((w) => w.problem_no).join(', ')
  const title = `${src} ${nums}번 다시 풀기`
  async function make() {
    setBusy(true)
    try {
      await api.saveTask({
        child_id: child.id, task_date: date, subject: items[0].subject, title, target_amount: items.length,
        unit: '문제', study_min: Math.min(child.default_study_min, Math.max(10, items.length * 5)), break_min: child.default_break_min, sort: 99,
      })
      onToast(`${dateLabel(date)} 과제로 넣었어요.`)
      onDone()
    } catch (e) { onToast(`만들지 못했어요: ${e.message}`) } finally { setBusy(false) }
  }
  return (
    <div className="assign col gap" data-testid="assign-form">
      <div className="muted small">아이에게 이렇게 보여요</div>
      <div className="task-title">{title}</div>
      <div className="row gap wrap">
        {[[today, '오늘'], [addDays(today, 1), '내일']].map(([d, l]) => (
          <button type="button" key={d} className={`pill ${date === d ? 'on' : ''}`} onClick={() => setDate(d)}>{l}</button>
        ))}
        <label className="date-pick">
          <span>{dateLabel(date)}</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="과제 날짜" />
        </label>
      </div>
      <button className="btn btn-primary" disabled={busy} onClick={make}>{busy ? '만드는 중…' : `${dateLabel(date)} 과제로 넣기`}</button>
      <p className="muted small">다 풀고 나면 아래 ‘다시 풀어서 해결’을 눌러 정리해요.</p>
    </div>
  )
}
