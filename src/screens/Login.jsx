import { useState } from 'react'
import { api } from '../lib/api.js'
import { DEMO_USERS } from '../lib/demoApi.js'

export default function Login() {
  const [err, setErr] = useState(null)
  return (
    <div className="login">
      <img src="./icon.svg" alt="" width="88" height="88" />
      <h1>우리집 공부</h1>
      <p className="muted">오늘 할 공부를 확인하고, 내가 고른 순서대로 시작해요.</p>
      {!api.isDemo && (
        <button className="btn btn-primary btn-xl" onClick={() => api.signInWithGoogle().catch((e) => setErr(e.message))}>
          Google로 로그인
        </button>
      )}
      {api.isDemo && (
        <div className="demo-box">
          <p><b>미리보기 모드</b>예요. 서버를 연결하기 전이라 이 브라우저 안에만 저장돼요.</p>
          <div className="row gap wrap">
            {DEMO_USERS.map((u) => (
              <button key={u.email} className="btn btn-primary" onClick={() => api.demoSignIn(u.email)}>
                {u.label} 화면 보기
              </button>
            ))}
          </div>
          <button className="btn-link" onClick={() => { api.resetDemo(); setErr('예시 데이터로 초기화했어요.') }}>예시 데이터로 초기화</button>
        </div>
      )}
      {err && <p className="muted">{err}</p>}
    </div>
  )
}
