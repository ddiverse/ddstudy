#!/usr/bin/env bash
# 사용법: PGHOST=/tmp/pgtest PGPORT=54329 bash tests/sql/test.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGUSER=postgres
psql -q -c 'drop database if exists ddstudy_test' >/dev/null
psql -q -c 'create database ddstudy_test' >/dev/null
export PGDATABASE=ddstudy_test PGOPTIONS='-c client_min_messages=warning'
P="psql -v ON_ERROR_STOP=1 -q -X"
$P -f tests/sql/supabase_shim.sql >/dev/null
$P -f supabase/schema.sql >/dev/null
$P -f supabase/schema.sql >/dev/null   # 두 번 실행해도 되는지
sed -e "s/parent@gmail.com/mom@test.com/; s/dojin@gmail.com/dojin@test.com/; s/doyeon@gmail.com/doyeon@test.com/" supabase/family.sql | $P >/dev/null
$P -f tests/sql/tests.sql
echo "--- 동시 저장 테스트 ---"
as_user() { echo "set role authenticated; set request.jwt.claims = '{\"email\":\"$1\"}';"; }
TID=$($P -At -c "$(as_user dojin@test.com) select (start_study((select id from tasks where child_id='00000000-0000-4000-a000-000000000001' and title='수학 추가 3문제'))->'timer'->>'id');" | tail -1)
# 같은 타이머를 두 연결에서 동시에 저장
# 연결1은 저장 후 2초간 커밋을 미루고, 그 사이 연결2가 같은 타이머 저장을 시도한다
( printf '%s\nbegin;\nselect record_study(%s, 4)->>%s;\nselect pg_sleep(2);\ncommit;\n' "$(as_user dojin@test.com)" "'$TID'" "'ok'" | $P -At > /tmp/ddstudy_r1raw; head -1 /tmp/ddstudy_r1raw > /tmp/ddstudy_r1 ) &
sleep 0.5
( $P -At -c "$(as_user dojin@test.com) select record_study('$TID', 4)->>'ok';" | tail -1 > /tmp/ddstudy_r2 ) &
wait
echo "연결1: $(cat /tmp/ddstudy_r1)  연결2: $(cat /tmp/ddstudy_r2)"
$P -At -c "select 'logs=' || count(*) from study_logs where timer_id='$TID'; select 'done=' || done_amount from tasks where id=(select task_id from study_logs where timer_id='$TID');"
