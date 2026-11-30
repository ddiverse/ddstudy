import { useEffect, useState } from 'react'
import { api } from './lib/api.js'
import Login from './screens/Login.jsx'
import ChildApp from './screens/ChildApp.jsx'
import ParentApp from './screens/ParentApp.jsx'

export default function App() {
  const [session, setSession] = useState(undefined)
  const [me, setMe] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.getSession().then(setSession)
    return api.onAuthChange(setSession)
  }, [])

  useEffect(() => {
    setMe(null)
    setError(null)
    if (!session) return
    api.getMe().then(setMe).catch((e) => setError(e.message))
  }, [session?.email])

  if (session === undefined) return <div className="center muted">불러오는 중…</div>
  if (!session) return <Login />
  if (error) return <Problem text={`정보를 불러오지 못했어요. (${error})`} />
  if (!me) return <div className="center muted">불러오는 중…</div>
  if (!me.registered) {
    return <Problem text={`${session.email} 계정은 가족으로 등록되지 않았어요. 부모님께 등록을 부탁하세요.`} />
  }
  if (me.role === 'child') return <ChildApp me={me} />
  return <ParentApp me={me} />
}

function Problem({ text }) {
  return (
    <div className="center col gap">
      <p className="big-text">{text}</p>
      <button className="btn" onClick={() => api.signOut()}>다른 계정으로 로그인</button>
    </div>
  )
}
