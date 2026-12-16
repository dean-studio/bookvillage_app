-- 책 주문(구매 요청): 관리자가 교보문고 검색 결과에서 책을 장바구니에 담고 '구매 요청'을 보낸다.
-- 딘웍스가 요청 내역을 보고 대신 주문해 보낸다 (학교장터 S2B 납품 준비). 2026-12-15 h2books 먼저.
-- 켜기: library_settings 'book_order_enabled' = 'on' (키가 없으면 메뉴가 안 보이고 이 테이블도 안 읽는다)

CREATE TABLE IF NOT EXISTS book_purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status varchar(20) NOT NULL DEFAULT 'requested',  -- requested(요청함) / ordered(주문함) / received(받음) / canceled(취소)
  memo text NOT NULL DEFAULT '',
  requested_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_book_purchase_requests_created ON book_purchase_requests(created_at DESC);

-- request_id 가 비어 있으면 장바구니에 담긴 책, 있으면 그 요청에 들어간 책
CREATE TABLE IF NOT EXISTS book_purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES book_purchase_requests(id) ON DELETE CASCADE,
  kyobo_pid varchar(30),            -- 교보 상품 id (S000…)
  isbn varchar(20),
  title text NOT NULL,
  author text NOT NULL DEFAULT '',
  publisher text,
  cover_url text,
  list_price integer,               -- 정가
  sale_price integer,               -- 담을 때 교보 판매가
  stock_label varchar(60),          -- 담을 때 재고 안내 (예: 내일(수) 도착)
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
  added_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_book_purchase_items_request ON book_purchase_items(request_id);
CREATE INDEX IF NOT EXISTS idx_book_purchase_items_cart ON book_purchase_items(created_at) WHERE request_id IS NULL;

-- 서버(service role)에서만 다룸: RLS만 켜고 정책은 두지 않음
ALTER TABLE book_purchase_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_purchase_items ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
