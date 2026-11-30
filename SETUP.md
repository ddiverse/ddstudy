# 실제 연결 설정 (약 20~30분)

직접 입력해야 하는 값은 **굵게** 표시했습니다. 비밀번호나 Client Secret 은 채팅에 붙여넣지 말고 아래 위치에만 입력하세요.

## 1. Supabase 프로젝트 만들기

1. https://supabase.com 에 가입(구글 계정으로 가능) → **New project**
2. 이름: `ddstudy`, Region: **Northeast Asia (Seoul)**, Database password: **직접 정한 비밀번호**(따로 보관)
3. 만들어지면 왼쪽 메뉴 **SQL Editor** → New query
   - `supabase/schema.sql` 전체를 붙여넣고 **Run**
   - `supabase/family.sql` 을 열어 ▼ 표시된 곳의 이메일 세 개를 **부모·도진·도연의 실제 구글 주소**로 바꾼 뒤 붙여넣고 **Run**

## 2. 구글 로그인 키 만들기 (Google Cloud)

1. https://console.cloud.google.com → 위쪽 프로젝트 선택 → **새 프로젝트** (`ddstudy`)
2. **API 및 서비스 → OAuth 동의 화면**(Google Auth Platform)
   - 앱 이름: `우리집 공부`, 지원 이메일: 부모 이메일, 대상: **외부(External)**
   - **대상(Audience) → 테스트 사용자**에 가족 구글 주소 3개 추가 (테스트 상태로 두면 이 3명만 로그인 가능해서 더 안전합니다)
3. **사용자 인증 정보(Clients) → 만들기 → OAuth 클라이언트 ID**
   - 유형: **웹 애플리케이션**
   - 승인된 리디렉션 URI: **`https://<프로젝트ID>.supabase.co/auth/v1/callback`**
     (Supabase → Authentication → Sign In / Providers → Google 화면에 정확한 주소가 나와 있으니 복사해서 쓰세요)
4. 만들어진 **클라이언트 ID** 와 **클라이언트 보안 비밀번호(Secret)** 를 복사

## 3. Supabase 에 구글 로그인 켜기

1. Supabase → **Authentication → Sign In / Providers → Google** → Enable
2. 위에서 복사한 **Client ID**, **Client Secret** 붙여넣기 → Save
3. **Authentication → URL Configuration**
   - Site URL: **`https://ddiverse.github.io/ddstudy/`**
   - Redirect URLs 에 추가: `https://ddiverse.github.io/ddstudy/` , `http://localhost:5173/`

## 4. 앱에 Supabase 주소 넣고 배포 (GitHub Pages)

1. Supabase → **Project Settings → API Keys / Data API** 에서
   - Project URL (예: `https://abcd.supabase.co`)
   - **anon public** 키 (새 화면에서는 **Publishable key**) — 공개돼도 되는 키입니다. `service_role`/secret 키는 쓰지 마세요.
2. GitHub 저장소 `ddiverse/ddstudy` → **Settings → Secrets and variables → Actions → Variables 탭 → New repository variable**
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon / publishable 키
3. **Settings → Pages → Build and deployment → Source: GitHub Actions**
4. **Actions** 탭에서 ‘Deploy to GitHub Pages’ 가 끝나면 `https://ddiverse.github.io/ddstudy/` 에서 열립니다.
   (저장소가 비공개이고 무료 요금제면 Pages 가 안 될 수 있어요. 그럴 땐 Vercel 에 같은 두 값을 넣어 배포하면 됩니다.)

## 5. 아이폰·아이패드에 설치

Safari 로 주소를 열고 **공유 버튼 → 홈 화면에 추가**. 아이마다 자기 구글 계정으로 한 번 로그인하면 유지됩니다.

## 내 컴퓨터에서 실제 서버로 실행해 보기 (선택)

`.env.example` 을 `.env.local` 로 복사해 두 값을 넣고 `npm run dev`.

---

## 무엇이 어디서 확인되나요?

| 항목 | 미리보기 모드 (지금 바로) | 실제 연결 후 |
| --- | --- | --- |
| 아이 화면 흐름 (시작·일시정지·끝내기·기록·쉬기) | ✅ | ✅ |
| 부모 과제 등록·수정·삭제, 기본 시간 | ✅ | ✅ |
| 탭/기기 간 동기화 | 같은 브라우저 탭끼리만 | 아이폰 ↔ 아이패드 |
| 구글 로그인 | ❌ (버튼으로 역할 선택) | ✅ |
| 등록된 가족만 접근, 아이 간 기록 차단 | ❌ (화면에서만 구분) | ✅ 서버에서 검사 |
| 데이터 보관 | 그 브라우저 안 | Supabase 서버 |
