// 타이머가 끝날 때 알림 소리 + 공부·쉬는 중에는 화면이 꺼지지 않게
import { useEffect } from 'react'

let ctx = null

// 아이폰은 사용자가 화면을 누른 뒤에만 소리를 낼 수 있어서, 첫 터치 때 소리 장치를 깨워 둠
export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!ctx) ctx = new AC()
    if (ctx.state === 'suspended') ctx.resume()
    // 아주 짧은 무음 재생으로 잠금 해제
    const o = ctx.createOscillator(), g = ctx.createGain()
    g.gain.value = 0
    o.connect(g).connect(ctx.destination)
    o.start(); o.stop(ctx.currentTime + 0.01)
  } catch { /* 소리를 못 내는 기기면 무시 */ }
}

// '띵-띵-띵' 세 번
export function chime(kind = 'study') {
  try {
    if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300])
    if (!ctx) return
    if (ctx.state === 'suspended') ctx.resume()
    const notes = kind === 'study' ? [880, 1047, 1319] : [660, 784, 988]
    notes.forEach((f, i) => {
      const t = ctx.currentTime + i * 0.45
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
      o.connect(g).connect(ctx.destination)
      o.start(t); o.stop(t + 0.42)
    })
  } catch { /* 무시 */ }
}

// active 인 동안 화면 꺼짐 막기 (지원하는 기기에서만). 앱으로 돌아오면 다시 요청
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock = null, live = true
    const req = async () => {
      try {
        if (document.visibilityState !== 'visible' || lock) return
        lock = await navigator.wakeLock.request('screen')
        lock.addEventListener('release', () => { lock = null })
        if (!live) { lock.release(); lock = null }
      } catch { lock = null }
    }
    req()
    document.addEventListener('visibilitychange', req)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', req)
      if (lock) lock.release().catch(() => {})
    }
  }, [active])
}
