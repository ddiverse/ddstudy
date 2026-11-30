// 시간표 계산 확인: node tests/unit/timeline.mjs
import { buildTimeline, minLabel } from '../../src/lib/util.js'

let fail = 0
const check = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); if (!cond) fail++ }
const ev = (weekday, kind, title, s, e = null) => ({ id: `${weekday}${kind}${s}`, weekday, kind, title, note: '', start_time: s + ':00', end_time: e && e + ':00' })
const task = (id, title, study_min, sort, break_min = 10) => ({ id, title, subject: '수학', study_min, break_min, sort, done_amount: 0, target_amount: 1, unit: '쪽', study_seconds: 0 })
const plan = (tl) => tl.rows.filter((r) => r.type === 'task').map((r) => `${r.task.title} ${minLabel(r.start)}~${minLabel(r.end)}`)

// 2026-11-30 = 월요일, 2026-12-03 = 목요일, 2026-12-05 = 토요일
const dojin = [
  ev(1, 'arrive', '집에 와요', '15:00'), ev(1, 'fixed', '역사 수업', '17:30', '19:10'), ev(1, 'meal', '저녁 식사', '19:10', '20:00'),
  ev(4, 'arrive', '집에 와요', '18:00'), ev(4, 'meal', '저녁 식사', '19:00', '20:00'),
  ev(1, 'fun', '넷플릭스', '20:30', '21:30'), ev(4, 'fun', '넷플릭스', '20:30', '21:30'), ev(6, 'fun', '넷플릭스', '20:30', '21:30'),
]
const mon = buildTimeline({ date: '2026-11-30', events: dojin, arrival: null,
  tasks: [task('m', '수학', 40, 1), task('v', '영단어', 30, 2), task('g', '문법', 20, 3)] })
check('도진 월: 3:30 수학 → 영단어 → 문법, 5:20 끝', plan(mon).join(' / ') === '수학 오후 3:30~오후 4:10 / 영단어 오후 4:20~오후 4:50 / 문법 오후 5:00~오후 5:20', plan(mon).join(' / '))
const thu = buildTimeline({ date: '2026-12-03', events: dojin, arrival: null,
  tasks: [task('m', '수학', 30, 1), task('v', '영단어', 30, 2)] })
check('도진 목: 6:30 수학, 저녁 먹고 8:00 영단어', plan(thu).join(' / ') === '수학 오후 6:30~오후 7:00 / 영단어 오후 8:00~오후 8:30', plan(thu).join(' / '))
const late = buildTimeline({ date: '2026-11-30', events: dojin, arrival: '15:20:00',
  tasks: [task('m', '수학', 40, 1)] })
check('실제 도착 3:20 → 30분 쉬고 3:50 시작', plan(late)[0] === '수학 오후 3:50~오후 4:30', plan(late)[0])
const sat = buildTimeline({ date: '2026-12-05', events: dojin, arrival: null, tasks: [task('m', '수학', 60, 1)] })
check('주말: 과제는 편한 시간에, 일정은 시각대로', !sat.timed && sat.free.length === 1 && sat.rows.length === 1 && sat.rows[0].event.title === '넷플릭스')
process.exit(fail ? 1 : 0)
