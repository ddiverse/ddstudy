import { useState } from 'react'
import { api } from '../lib/api.js'
import { isoWeekday, sourceLabel, WEEKDAYS } from '../lib/util.js'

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
  const pending = items.filter((w) => w.status === 'pending')
  const retry = items.filter((w) => w.status === 'retry')
  const done = items.filter((w) => w.status === 'ok' || w.status === 'solved')
    .sort((a, b) => (b.checked_at || '').localeCompare(a.checked_at || '')).slice(0, 30)

  async function set(ids, status, msg) {
    if (busy) return
    setBusy(true)
    try { await api.setWrongStatus(ids, status); if (msg) onToast(msg) } catch (e) { onToast(e.message) } finally { setBusy(false); reload() }
  }

  // 다시 풀 문제: 교재·쪽별로 번호 모음 → 매쓰플랫 복습지 만들 때 참고
  const retryGroups = groupBy(retry, (w) => sourceLabel(w))
  const retryText = retryGroups.map(([src, ws]) => `${src}: ${ws.map((w) => w.problem_no).join(', ')}번`).join('\n')

  return (
    <div className="col gap review">
      <section className="col gap">
        <h2>같이 확인할 문제 {pending.length}개</h2>
        {!pending.length && <div className="card muted">{child.name}가 적은 틀린 문제가 여기에 모여요. 지금은 없어요.</div>}
        {groupBy(pending, (w) => `${w.item_date}|${w.subject}|${sourceLabel(w)}`).map(([k, ws]) => (
          <div key={k} className="card col gap" data-testid="pending-group">
            <div className="row between wrap gap">
              <b>{fmt(ws[0].item_date)} · {ws[0].subject} · {sourceLabel(ws[0])}</b>
              <button className="btn" disabled={busy} onClick={() => set(ws.map((w) => w.id), 'ok', `${ws.length}문제 확인 완료`)}>모두 확인</button>
            </div>
            <ul className="wrong-list">
              {ws.map((w) => (
                <li key={w.id}>
                  <span className="no">{w.problem_no}번</span>
                  <button className="btn" disabled={busy} onClick={() => set([w.id], 'ok')}>✓ 확인</button>
                  <button className="btn btn-retry" disabled={busy} onClick={() => set([w.id], 'retry')}>다시 풀기</button>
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
          <div key={src} className="card col gap">
            <b>{src}</b>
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
