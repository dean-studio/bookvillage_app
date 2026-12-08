-- 상식이(wordplay.co.kr) 독서퀴즈 연결
-- 모두 NULL 허용이라 기존 화면에는 영향 없음. sangsik_isbn 이 있는 책만 이용자 화면에 '독서퀴즈' 칩·버튼이 보인다.
-- 문제 내용은 저장하지 않는다(링크만). 값은 scripts/sangsik-sync.mjs 와 책 등록 때 채운다.
ALTER TABLE books ADD COLUMN IF NOT EXISTS sangsik_isbn text;               -- 상식이 쪽 ISBN (다른 판본이면 books.isbn 과 다를 수 있음)
ALTER TABLE books ADD COLUMN IF NOT EXISTS sangsik_quiz_count integer;      -- 문제 수
ALTER TABLE books ADD COLUMN IF NOT EXISTS sangsik_checked_at timestamptz;  -- 마지막으로 확인한 때

NOTIFY pgrst, 'reload schema';
