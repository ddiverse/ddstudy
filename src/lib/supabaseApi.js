// 실제 서버(Supabase) 연결
import { createClient } from '@supabase/supabase-js'

export function createSupabaseApi(url, key) {
  const sb = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  })

  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args)
    if (error) throw new Error(error.message)
    return data
  }
  function check({ data, error }) {
    if (error) throw new Error(error.message)
    return data
  }

  return {
    isDemo: false,
    async getSession() {
      const { data } = await sb.auth.getSession()
      return data.session ? { email: data.session.user.email } : null
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(session ? { email: session.user.email } : null))
      return () => data.subscription.unsubscribe()
    },
    async signInWithGoogle() {
      const redirectTo = window.location.origin + window.location.pathname
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, queryParams: { prompt: 'select_account' } },
      })
      if (error) throw new Error(error.message)
    },
    async signOut() { await sb.auth.signOut() },

    getMe: () => rpc('get_me'),
    getDay: (childId, date) => rpc('get_day', { p_child: childId, p_date: date }),
    // 타이머가 가리키는 과제 하나 (전날 과제일 수도 있음). RLS 로 자기 과제만 보임
    async getTask(id) { return check(await sb.from('tasks').select('*').eq('id', id).maybeSingle()) },
    startStudy: (taskId) => rpc('start_study', { p_task: taskId }),
    startBreak: (taskId) => rpc('start_break', { p_task: taskId }),
    setTimerState: (timerId, action) => rpc('set_timer_state', { p_timer: timerId, p_action: action }),
    recordStudy: (timerId, amount) => rpc('record_study', { p_timer: timerId, p_amount: amount }),
    finishBreak: (timerId) => rpc('finish_break', { p_timer: timerId }),
    startHomeBreak: (childId) => rpc('start_home_break', { p_child: childId }),

    async saveTask(task) {
      const row = {
        child_id: task.child_id, task_date: task.task_date, subject: task.subject, title: task.title,
        target_amount: task.target_amount, unit: task.unit, study_min: task.study_min, break_min: task.break_min,
        sort: task.sort ?? 0, updated_at: new Date().toISOString(),
      }
      if (task.id) return check(await sb.from('tasks').update(row).eq('id', task.id).select().single())
      return check(await sb.from('tasks').insert(row).select().single())
    },
    async deleteTask(id) { check(await sb.from('tasks').delete().eq('id', id)) },
    // 일주일 과제 (부모: 모든 아이, 아이: 자기 것만 — RLS)
    async getWeek(childId, from, to) {
      return check(await sb.from('tasks').select('*').eq('child_id', childId).gte('task_date', from).lte('task_date', to)
        .order('task_date').order('sort'))
    },
    async getSchoolTimes(childId) {
      return check(await sb.from('school_times').select('weekday, dismiss_time').eq('child_id', childId))
    },
    // times: { 1: '15:10', 2: '', ... } 빈 값은 삭제
    async saveSchoolTimes(childId, times) {
      const set = [], del = []
      for (let d = 1; d <= 7; d++) (times[d] ? set : del).push(d)
      if (set.length) check(await sb.from('school_times').upsert(set.map((d) => ({ child_id: childId, weekday: d, dismiss_time: times[d] }))))
      if (del.length) check(await sb.from('school_times').delete().eq('child_id', childId).in('weekday', del))
    },
    // 집 도착 시간 (오늘, 한국 날짜). time 이 없으면 지금
    setArrival: (childId, time) => rpc('set_arrival', { p_child: childId, p_time: time || null }),
    async getArrivals(childId, from, to) {
      return check(await sb.from('arrivals').select('arrive_date, arrived_at').eq('child_id', childId).gte('arrive_date', from).lte('arrive_date', to))
    },
    // 문제집
    async getBooks(childId) {
      return check(await sb.from('books').select('*').eq('child_id', childId).order('sort').order('created_at'))
    },
    async saveBook(b) {
      const row = { child_id: b.child_id, subject: b.subject || '', name: b.name.trim() }
      if (b.id) return check(await sb.from('books').update(row).eq('id', b.id).select().single())
      return check(await sb.from('books').insert(row).select().single())
    },
    async deleteBook(id) { check(await sb.from('books').delete().eq('id', id)) },
    // 틀린 문제
    addWrongItems: (taskId, source, page, numbers) =>
      rpc('add_wrong_items', { p_task: taskId, p_source: source, p_page: page || '', p_numbers: numbers }),
    async getWrongItems(childId) {
      return check(await sb.from('wrong_items').select('*').eq('child_id', childId)
        .order('item_date', { ascending: false }).order('created_at').limit(1000))
    },
    async setWrongStatus(ids, status) {
      check(await sb.from('wrong_items').update({ status, checked_at: status === 'pending' ? null : new Date().toISOString() }).in('id', ids))
    },
    async deleteWrongItem(id) { check(await sb.from('wrong_items').delete().eq('id', id)) },
    // 요일별 기본 과제
    async getDayEvents(childId) {
      return check(await sb.from('day_events').select('*').eq('child_id', childId).order('weekday').order('start_time'))
    },
    async getPlan(childId) {
      return check(await sb.from('plan_items').select('*').eq('child_id', childId).order('weekday').order('sort').order('created_at'))
    },
    async savePlanItem(it) {
      const row = {
        child_id: it.child_id, weekday: it.weekday, sort: it.sort ?? 0, subject: it.subject, title: it.title,
        target_amount: it.target_amount, unit: it.unit, study_min: it.study_min, break_min: it.break_min, fill_daily: !!it.fill_daily,
      }
      if (it.id) return check(await sb.from('plan_items').update(row).eq('id', it.id).select().single())
      return check(await sb.from('plan_items').insert(row).select().single())
    },
    async deletePlanItem(id) { check(await sb.from('plan_items').delete().eq('id', id)) },
    async updateChild(id, patch) { return check(await sb.from('children').update(patch).eq('id', id).select().single()) },

    // 다른 기기에서 바뀌면 cb 호출 (과제, 타이머)
    subscribe(childId, cb) {
      const ch = sb.channel(`day-${childId}-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'active_timers' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'wrong_items' }, cb)
        .subscribe()
      return () => { sb.removeChannel(ch) }
    },
  }
}
