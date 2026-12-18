-- 청구기호(책 등 라벨 번호). 설정 call_number_scheme ('lcc' | 'kdc') 이 켜진 사이트에서만 화면에 보이고 저장한다.
-- NULL 허용이라 기존 화면에는 영향 없음. LCC 사이트는 ISBN 조회 때 Open Library 의 LC 분류로 자동으로 채운다.
ALTER TABLE books ADD COLUMN IF NOT EXISTS call_number text;

NOTIFY pgrst, 'reload schema';
