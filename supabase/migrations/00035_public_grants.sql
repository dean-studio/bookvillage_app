-- 2026-11 이후 만든 Supabase 프로젝트는 public 스키마의 새 테이블·시퀀스·함수를
-- anon / authenticated / service_role 에 자동으로 열어 주지 않는다.
-- 그대로 두면 앱이 "permission denied for table ..." 로 아무것도 읽지 못한다 (/api/health unhealthy).
-- 예전 프로젝트(h2books·유치원·데모)가 원래 갖고 있던 기본 권한과 똑같이 맞춘다.
-- 실제 접근 제한은 지금처럼 각 테이블의 RLS 정책이 한다. 기존 DB에서는 바뀌는 것이 없다.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- 앞으로 postgres 역할로 만드는 객체도 같은 권한을 갖게 한다
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
