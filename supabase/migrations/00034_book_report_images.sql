-- 독서록 사진: 노트에 손으로 쓴 독서록을 사진으로 올린다 (최대 3장, images 버킷 reports/ 폴더의 공개 URL)
ALTER TABLE book_reports ADD COLUMN IF NOT EXISTS image_urls text[] NOT NULL DEFAULT '{}';

NOTIFY pgrst, 'reload schema';
