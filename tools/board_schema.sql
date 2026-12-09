-- 질문·건의 게시판 표 (Cloudflare D1)
--   wrangler d1 execute tc-board --remote --file=tools/board_schema.sql
CREATE TABLE IF NOT EXISTS posts (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT    NOT NULL DEFAULT '',     -- 이름·닉네임(선택, 12자)
  cat       TEXT    NOT NULL,                -- use 사용법 질문 / bug 오류 신고 / idea 기능 건의
  text      TEXT    NOT NULL,                -- 내용(500자)
  at        INTEGER NOT NULL,                -- 올린 때(밀리초)
  answer    TEXT    NOT NULL DEFAULT '',     -- 관리자 답변(1000자). 비어 있으면 「확인중」
  answer_at INTEGER,                         -- 답변 단 때
  ip        TEXT    NOT NULL DEFAULT ''      -- 올린 사람의 IP 를 섞어 되돌릴 수 없게 만든 값(도배 막기용)
);
CREATE INDEX IF NOT EXISTS posts_ip_at ON posts (ip, at);
CREATE INDEX IF NOT EXISTS posts_at ON posts (at);

-- 관리자 키를 틀리게 넣은 횟수(맞히려는 시도 막기)
CREATE TABLE IF NOT EXISTS fails (
  ip TEXT PRIMARY KEY,
  n  INTEGER NOT NULL,
  t  INTEGER NOT NULL
);

-- 사용 횟수(통계) — 한국 시간 1시간 단위로 횟수만 더해요. 내용·금액·이름·번호는 저장하지 않아요.
CREATE TABLE IF NOT EXISTS stats (
  ts   TEXT    NOT NULL,                     -- 'YYYY-MM-DD HH' (한국 시간)
  site TEXT    NOT NULL,                     -- 사이트 주소(+사용 번호)
  ev   TEXT    NOT NULL,                     -- save 저장 / share 스캔본 보내기 / pdf / print 인쇄
  n    INTEGER NOT NULL,
  PRIMARY KEY (ts, site, ev)
);
-- 통계 도배 막기(IP 해시, 1시간 단위 — 지난 것은 지워요)
CREATE TABLE IF NOT EXISTS statlim (
  ip TEXT NOT NULL,
  h  TEXT NOT NULL,
  n  INTEGER NOT NULL,
  PRIMARY KEY (ip, h)
);
