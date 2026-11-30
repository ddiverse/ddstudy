# 우리집 공부 (ddstudy)

도진이(예비 중1)와 도연이(예비 초3)가 아이폰·아이패드에서 매일 쓰는 가족용 학습관리 웹앱입니다.
부모가 아이별로 하루 과제를 정하면, 아이가 순서를 골라 공부·휴식 타이머를 쓰고 끝낸 분량을 기록합니다.

- 화면: React + Vite 웹앱 (아이폰·아이패드 Safari에서 ‘홈 화면에 추가’하면 앱처럼 열림)
- 서버: Supabase (구글 로그인, 가족 권한 검사, 데이터 저장, 기기 간 실시간 동기화)
- 날짜: 모두 한국 시간(Asia/Seoul) 기준

## 바로 미리보기 (서버 연결 없이)

```bash
npm install
npm run dev
```

`.env.local` 이 없으면 **미리보기 모드**로 열립니다. 로그인 화면에서 ‘부모 / 도진 / 도연 화면 보기’를 눌러 들어갑니다.
데이터는 그 브라우저 안에만 저장되고, 같은 브라우저의 탭끼리 동기화됩니다(탭 두 개 = 기기 두 대처럼 확인 가능).

## 실제로 가족이 쓰려면

[SETUP.md](SETUP.md) 의 순서대로 Supabase와 구글 로그인을 연결하세요.

## 폴더

| 위치 | 내용 |
| --- | --- |
| `src/screens/ChildApp.jsx` | 아이 화면: 오늘의 공부, 공부 타이머, 분량 기록, 휴식 |
| `src/screens/ParentApp.jsx` | 부모 화면: 아이·날짜 선택, 과제 등록·수정·삭제, 기본 시간 |
| `src/lib/supabaseApi.js` | 실제 서버 연결 |
| `src/lib/demoApi.js` | 미리보기 모드(브라우저 저장) |
| `supabase/schema.sql` | 테이블, 권한(RLS), 타이머·기록 서버 함수, 실시간 설정 |
| `supabase/family.sql` | 가족 이메일 등록 + 예시 과제 |
| `tests/sql/` | 로컬 Postgres로 권한·타이머·동시 저장 검사 |
| `tests/e2e/run.mjs` | 미리보기 모드에서 화면 흐름·화면 크기 검사 |

## 타이머 규칙 (서버가 계산)

- 아이 한 명당 활성 타이머는 공부·휴식 합쳐 하나뿐입니다(`active_timers.child_id` 기본키).
- 서버에 `상태, 쌓인 시간, 마지막 시작 시각, 설정 시간`을 저장하고, 남은 시간은 언제나 이 값으로 다시 계산합니다.
  그래서 새로고침·화면 잠금·다른 기기에서도 같은 시간이 보입니다.
- 공부 시간 = 일시정지 제외 경과 시간, **최대 설정 시간까지**. 잠금 중 더 지난 시간은 더하지 않습니다.
- 분량 저장은 행 잠금 + `study_logs.timer_id unique` 로 한 번만 저장됩니다.

## 테스트

```bash
# 서버 규칙 (로컬 Postgres 16 필요)
PGHOST=/tmp/pgtest PGPORT=54329 npm run test:sql
# 화면 흐름 (Playwright 필요)
npm run build && npm run test:e2e
```
