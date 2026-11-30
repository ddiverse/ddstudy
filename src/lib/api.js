import { createSupabaseApi } from './supabaseApi.js'
import { createDemoApi } from './demoApi.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Supabase 값이 없으면 미리보기(데모) 모드로 실행
export const api = url && key ? createSupabaseApi(url, key) : createDemoApi()
