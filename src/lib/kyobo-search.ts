// 교보문고 검색 결과 페이지(search.kyobobook.co.kr/search) 읽기 — 책 주문(구매 요청) 화면에서 쓴다.
// 교보는 공개 검색 API 가 없고, 예전 내부 API(store.kyobobook.co.kr/api/gw)는 2026-11 부터 403(라이센스 키) 이다.
// 검색 결과 페이지는 서버에서 그린 HTML 이라 한 번 받으면 제목·저자·출판사·가격·판매 상태가 다 들어 있다.
// (보니 서버 workbook_search.ts 의 parseKyoboSearch 와 같은 방식. robots.txt 는 검색 페이지를 막지 않는다)
// 교보가 화면 구조를 바꾸면 결과가 0건이 될 수 있다 → 화면에 "교보 검색 결과를 읽지 못했어요" 로 알린다.
// 순수 함수만 둔다 ("use server" 없음).

export const KYOBO_SEARCH_URL = "https://search.kyobobook.co.kr/search";
export const KYOBO_PAGE_SIZE = 20;

/** 판매 상태 — 교보 상품 상태 코드(CMDT_CDTN_CODE): 001 판매중 · 002 품절 · 003 절판 · 004 출시예정 · 010/011 일시품절 · 008 주문 후 수입 등 */
export type KyoboStock = "available" | "soldout" | "outofprint" | "paused" | "upcoming" | "unknown";

export type KyoboBook = {
  pid: string; // 교보 상품 id (S000…)
  isbn: string | null;
  title: string;
  author: string;
  publisher: string | null;
  pubDate: string | null; // '2024년 11월 13일' 그대로
  coverUrl: string | null;
  listPrice: number | null; // 정가
  salePrice: number | null; // 교보 판매가
  stock: KyoboStock;
  stockLabel: string; // 화면용: '내일(수) 도착' · '12/16(수) 출고예정' · '품절' …
  category: string; // '국내도서' · '서양도서'
};

const KEEP_CATEGORIES = ["[국내도서]", "[서양도서]"];

export function kyoboSearchUrl(keyword: string, page = 1): string {
  return `${KYOBO_SEARCH_URL}?keyword=${encodeURIComponent(keyword)}&gbCode=TOT&target=total&len=${KYOBO_PAGE_SIZE}&page=${page}`;
}

export function kyoboDetailUrl(pid: string | null | undefined): string | null {
  return pid && /^S\d{6,15}$/.test(pid) ? `https://product.kyobobook.co.kr/detail/${pid}` : null;
}

/** ISBN 으로 교보 검색 (상품 id 가 없을 때 '자세히 보기') */
export function kyoboIsbnSearchUrl(isbn: string): string {
  return `${KYOBO_SEARCH_URL}?keyword=${encodeURIComponent(isbn)}`;
}

export function kyoboCoverUrl(bid: string | null | undefined): string | null {
  return bid && /^[0-9X]{10,13}$/i.test(bid) ? `https://contents.kyobobook.co.kr/sih/fit-in/200x0/pdt/${bid}.jpg` : null;
}

const ENT: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&nbsp;": " " };
function unescapeHtml(s: string): string {
  return s
    .replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (m) => ENT[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
function text(s: string): string {
  return unescapeHtml(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
function toInt(s: string | undefined): number | null {
  const n = Number(String(s ?? "").replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const STOCK_TEXT: Record<Exclude<KyoboStock, "available">, string> = {
  soldout: "품절",
  outofprint: "절판",
  paused: "일시품절",
  upcoming: "출시예정",
  unknown: "구매 불가",
};

function stockOf(code: string | undefined, canCart: boolean): KyoboStock {
  if (canCart) return "available";
  if (code === "002") return "soldout";
  if (code === "003") return "outofprint";
  if (code === "010" || code === "011") return "paused";
  if (code === "004") return "upcoming";
  return "unknown";
}

/** 검색 결과 HTML → 국내도서·서양도서만 (eBook·기프트·음반 제외), 성인 제한 상품 제외 */
export function parseKyoboSearch(html: string): KyoboBook[] {
  const parts = String(html ?? "").split('class="prod_item"').slice(1);
  const out: KyoboBook[] = [];
  const seen = new Set<string>();
  for (const raw of parts) {
    // 주석 처리된 템플릿(품절일 때 버튼 등)이 섞여 있어 먼저 지운다
    const it = raw.replace(/<!--[\s\S]*?-->/g, "");
    const cat = [...it.matchAll(/class="prod_category">([^<]*)</g)].map((m) => m[1].trim()).join("");
    if (!KEEP_CATEGORIES.includes(cat)) continue;
    if ((it.match(/data-prhb-age="(\d+)"/)?.[1] ?? "0") !== "0") continue;

    const pid = it.match(/data-pid="(S\d{6,15})"/)?.[1] ?? it.match(/detail\/(S\d{6,15})/)?.[1];
    const title = unescapeHtml(it.match(/data-name="([^"]*)"/)?.[1] ?? "").replace(/\s+/g, " ").trim();
    if (!pid || !title || seen.has(pid)) continue;
    seen.add(pid);

    const bid = it.match(/data-kbbfn-bid="([^"]*)"/)?.[1] ?? it.match(/data-bid="([^"]*)"/)?.[1] ?? null;
    const isbn = bid && /^97[89]\d{10}$/.test(bid) ? bid : null;

    const authorBlock = it.match(/class="auto_overflow_wrap prod_author_group"[\s\S]*?class="auto_overflow_footer"/)?.[0] ?? "";
    const authors = [...authorBlock.matchAll(/class="author[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => text(m[1])).filter(Boolean);
    const more = authors.length > 2 || /class="count">\s*외/.test(authorBlock);
    const author = authors.slice(0, 2).join(", ") + (more ? " 외" : "");

    const pubBlock = it.match(/class="prod_publish"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    const publisher = text(pubBlock.match(/class="text"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "") || null;
    const pubDate = text(pubBlock.match(/class="date"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "") || null;

    const priceBlock = it.match(/class="prod_price"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    const salePrice = toInt(priceBlock.match(/class="price">\s*<span class="val">([\d,]+)/)?.[1]);
    const listPrice = toInt(priceBlock.match(/class="price_normal">[\s\S]*?class="val">([\d,]+)/)?.[1]) ?? salePrice;

    const code = it.match(/data-cdtn-code="(\d+)"/)?.[1];
    const canCart = /<span class="text">장바구니<\/span>/.test(it);
    const stock = stockOf(code, canCart);
    const orderState = text(it.match(/class="prod_order_state"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "")
      .replace(/\s*툴팁열기.*$/, "")
      .trim();
    const stockLabel = stock === "available" ? orderState || "구매 가능" : STOCK_TEXT[stock];

    out.push({
      pid,
      isbn,
      title,
      author,
      publisher,
      pubDate,
      coverUrl: kyoboCoverUrl(bid),
      listPrice,
      salePrice,
      stock,
      stockLabel,
      category: cat.replace(/[[\]]/g, ""),
    });
  }
  return out;
}

/** 교보 검색 결과 상품 칸 수 (국내도서 외 상품 포함) — 다음 쪽이 있는지 가늠 */
export function kyoboResultCount(html: string): number {
  return String(html ?? "").split('class="prod_item"').length - 1;
}
