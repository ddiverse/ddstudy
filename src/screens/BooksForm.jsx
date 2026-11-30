import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { SUBJECTS } from '../lib/util.js'

// 부모: 아이별 문제집 등록 (아이는 틀린 문제를 적을 때 여기서 고름)
export default function BooksForm({ child, onToast }) {
  const [books, setBooks] = useState(null)
  const [subject, setSubject] = useState('수학')
  const [name, setName] = useState('')
  const [confirmDel, setConfirmDel] = useState(null)
  const load = () => api.getBooks(child.id).then(setBooks).catch((e) => onToast(e.message))
  useEffect(() => { load() }, [child.id])

  async function add(e) {
    e.preventDefault()
    if (!name.trim()) return
    try { await api.saveBook({ child_id: child.id, subject, name }); setName(''); onToast('문제집을 등록했어요.'); load() } catch (err) { onToast(`저장하지 못했어요: ${err.message}`) }
  }
  async function remove(b) {
    if (confirmDel !== b.id) { setConfirmDel(b.id); return }
    setConfirmDel(null)
    try { await api.deleteBook(b.id); load() } catch (err) { onToast(err.message) }
  }

  const groups = [...SUBJECTS, '']
    .map((s) => [s, (books || []).filter((b) => (b.subject || '') === s)])
    .concat([['기타', (books || []).filter((b) => b.subject && !SUBJECTS.includes(b.subject))]])
    .filter(([, list]) => list.length)

  return (
    <div className="card col gap" data-testid="books-form">
      <h3>{child.name} 문제집</h3>
      <p className="muted small">등록한 문제집은 아이가 틀린 문제를 적을 때 버튼으로 나와요. 수학에는 '매쓰플랫'이 항상 함께 나와요.</p>
      {books && !books.length && <p className="muted">아직 등록한 문제집이 없어요.</p>}
      {groups.map(([s, list]) => (
        <div key={s || 'all'} className="col gap">
          <b className="small">{s || '모든 과목'}</b>
          <ul className="wrong-list">
            {list.map((b) => (
              <li key={b.id}>
                <span className="no">{b.name}</span>
                <button className="btn btn-danger" onClick={() => remove(b)}>{confirmDel === b.id ? '한 번 더 누르면 삭제' : '삭제'}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form className="col gap form" onSubmit={add}>
        <div className="row gap wrap">
          {[...SUBJECTS, ''].map((s) => (
            <button type="button" key={s || 'all'} className={`pill ${subject === s ? 'on' : ''}`} onClick={() => setSubject(s)}>{s || '모든 과목'}</button>
          ))}
        </div>
        <div className="row gap">
          <input className="grow" aria-label="문제집 이름" placeholder="예: 쎈 수학 3-1" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-primary no-shrink" disabled={!name.trim()}>등록</button>
        </div>
      </form>
    </div>
  )
}
