import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

// 0.5초마다 다시 그리기용 현재 시각
export function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

// 아이 한 명의 하루 데이터. 실시간 구독 + 앱으로 돌아올 때 + 20초마다 다시 불러옴
export function useDay(childId, date) {
  const [state, setState] = useState({ loading: true, tasks: [], timer: null, timerTask: null, offset: 0, error: null })
  const seq = useRef(0)

  const reload = useCallback(async () => {
    if (!childId) return
    const my = ++seq.current
    const sent = Date.now()
    try {
      const d = await api.getDay(childId, date)
      if (my !== seq.current) return
      const recv = Date.now()
      // 서버 시각과 기기 시각 차이(왕복 시간의 절반 보정)
      const offset = new Date(d.server_now).getTime() - (sent + recv) / 2
      const tasks = d.tasks || []
      const timer = d.timer || null
      // 타이머가 다른 날(예: 어제) 과제에 걸려 있으면 그 과제도 불러와서, 기록하거나 끌 수 있게 함
      let timerTask = timer?.task_id ? tasks.find((t) => t.id === timer.task_id) || null : null
      if (timer?.task_id && !timerTask) timerTask = await api.getTask(timer.task_id).catch(() => null)
      if (my !== seq.current) return
      setState({ loading: false, tasks, timer, timerTask, offset, error: null })
    } catch (e) {
      if (my !== seq.current) return
      setState((s) => ({ ...s, loading: false, error: e.message }))
    }
  }, [childId, date])

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    reload()
    const unsub = api.subscribe(childId, () => reload())
    const onVis = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', reload)
    window.addEventListener('online', reload)
    window.addEventListener('pageshow', reload)
    const poll = setInterval(reload, 20000)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', reload)
      window.removeEventListener('online', reload)
      window.removeEventListener('pageshow', reload)
      clearInterval(poll)
    }
  }, [childId, date, reload])

  return { ...state, reload }
}

export function useWide(query = '(min-width: 760px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const f = () => setWide(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [query])
  return wide
}

export function useToast() {
  const [msg, setMsg] = useState(null)
  const t = useRef()
  const show = useCallback((m) => {
    setMsg(m)
    clearTimeout(t.current)
    t.current = setTimeout(() => setMsg(null), 3000)
  }, [])
  return [msg, show]
}
