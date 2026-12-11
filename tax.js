/* 세무 자료로 저장 — 서류함의 계산서를 기간·입금 상태로 골라 엑셀(.xlsx)로 내보낸다.
   · 세무사 사무실 / 파일 저장: 일자·상대방·공급가액·부가세·합계를 한 장에 모은 표
   · 홈택스 일괄발급: 홈택스 「전자세금계산서 일괄발급」 양식(59칸, 시트 이름 「엑셀업로드양식」)에 맞춘 파일
   서버로는 아무것도 보내지 않는다. 파일은 이 폰에서 만들고, 보내는 건 폰의 공유 화면을 쓴다.
   금액은 합계(부가세 포함)에서 공급가액 = 합계 ÷ 1.1 (반올림), 세액 = 합계 − 공급가액 으로 나눈다. */
(function () {
  'use strict';

  /* ── 순수 계산(화면 없이도 시험할 수 있게 먼저 만든다) ── */
  const digits = s => String(s == null ? '' : s).replace(/\D/g, '');
  const split = total => { const t = Math.round(Number(total) || 0), sup = Math.round(t / 1.1); return { supply: sup, tax: t - sup, total: t }; };
  function bizValid(s) {
    const d = digits(s); if (d.length !== 10) return false;
    const w = [1, 3, 7, 1, 3, 7, 1, 3, 5], n = d.split('').map(Number);
    let sum = 0; for (let i = 0; i < 9; i++) sum += n[i] * w[i];
    sum += Math.floor(n[8] * 5 / 10);
    return (10 - sum % 10) % 10 === n[9];
  }
  const fmtBiz = s => { const d = digits(s).slice(0, 10); return d.length > 5 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d; };
  const nameKey = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  /* 상대방 정보를 묶는 열쇠: 청구기관 이름이 있으면 그 이름(같은 곳은 한 번만 적음), 없으면 그 계산서 한 장 */
  const keyOf = b => nameKey(b.insurer) || 'bill:' + b.id;
  const nameOf = (b, cpMap) => nameKey(b.insurer) || nameKey(((cpMap || {})[keyOf(b)] || {}).name);
  const p2 = n => String(n).padStart(2, '0');
  const ymd = ts => { const d = new Date(ts); return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()); };

  /* xlsx 파일 만들기: ZIP(저장 방식) + SpreadsheetML. 라이브러리 없이 폰에서 바로 만든다. */
  const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = s => new TextEncoder().encode(s);
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  function zipBytes(files) {
    const parts = [], cen = []; let off = 0;
    files.forEach(f => {
      const nm = enc(f.name), crc = crc32(f.data), sz = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(lh.buffer), nm, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      cen.push(new Uint8Array(ch.buffer), nm);
      off += 30 + nm.length + sz;
    });
    const cl = cen.reduce((s, a) => s + a.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cl, true); e.setUint32(16, off, true);
    return parts.concat(cen, [new Uint8Array(e.buffer)]);
  }
  const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const xe = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  /* rows: 칸 값의 배열들. 문자열 / 숫자 / null. opt.text = 모든 칸을 서식 「텍스트(@)」로(홈택스 양식), opt.head = 첫 줄을 굵게, opt.widths = 열 너비 */
  function xlsx(sheetName, rows, opt) {
    opt = opt || {};
    const sst = [], idx = {};
    const si = s => { if (idx[s] == null) { idx[s] = sst.length; sst.push(s); } return idx[s]; };
    const sd = rows.map((r, ri) => {
      const cs = r.map((v, ci) => {
        const ref = colName(ci) + (ri + 1);
        if (opt.text) {
          const t = v == null ? '' : String(v);
          return t === '' ? '<c r="' + ref + '" s="1"/>' : '<c r="' + ref + '" s="1" t="s"><v>' + si(t) + '</v></c>';
        }
        if (v == null || v === '') return '';
        if (typeof v === 'number') return '<c r="' + ref + '" s="3"><v>' + v + '</v></c>';
        return '<c r="' + ref + '"' + (opt.head && ri === 0 ? ' s="2"' : '') + ' t="s"><v>' + si(String(v)) + '</v></c>';
      }).join('');
      return '<row r="' + (ri + 1) + '">' + cs + '</row>';
    }).join('');
    const cols = opt.widths ? '<cols>' + opt.widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' : '';
    const hdr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const files = [
      ['[Content_Types].xml', hdr + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'],
      ['_rels/.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', hdr + '<workbook xmlns="' + NS + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xe(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
      ['xl/styles.xml', hdr + '<styleSheet xmlns="' + NS + '"><fonts count="2"><font><sz val="11"/><name val="Malgun Gothic"/></font><font><b/><sz val="11"/><name val="Malgun Gothic"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
      ['xl/worksheets/sheet1.xml', hdr + '<worksheet xmlns="' + NS + '">' + cols + '<sheetData>' + sd + '</sheetData></worksheet>'],
      ['xl/sharedStrings.xml', hdr + '<sst xmlns="' + NS + '" count="' + sst.length + '" uniqueCount="' + sst.length + '">' + sst.map(s => '<si><t xml:space="preserve">' + xe(s) + '</t></si>').join('') + '</sst>']
    ].map(f => ({ name: f[0], data: enc(f[1]) }));
    return zipBytes(files);
  }

  /* 홈택스 일괄발급 양식 — 59칸(A~BG). 6행이 제목줄, 7행부터 자료(한 번에 100건까지). */
  const HT_MAX = 100;
  const HT_HEAD = ["전자(세금)계산서 종류\n(01:일반, 02:영세율)", "작성일자", "공급자 등록번호\n(\"-\" 없이 입력)", "공급자\n 종사업장번호", "공급자 상호", "공급자 성명", "공급자 사업장주소", "공급자 업태", "공급자 종목", "공급자 이메일", "공급받는자 등록번호\n(\"-\" 없이 입력)", "공급받는자 \n종사업장번호", "공급받는자 상호", "공급받는자 성명", "공급받는자 사업장주소", "공급받는자 업태", "공급받는자 종목", "공급받는자 이메일1", "공급받는자 이메일2", "공급가액\n합계", "세액\n합계", "비고", "일자1\n(2자리, 작성년월 제외)", "품목1", "규격1", "수량1", "단가1", "공급가액1", "세액1", "품목비고1", "일자2\n(2자리, 작성년월 제외)", "품목2", "규격2", "수량2", "단가2", "공급가액2", "세액2", "품목비고2", "일자3\n(2자리, 작성년월 제외)", "품목3", "규격3", "수량3", "단가3", "공급가액3", "세액3", "품목비고3", "일자4\n(2자리, 작성년월 제외)", "품목4", "규격4", "수량4", "단가4", "공급가액4", "세액4", "품목비고4", "현금", "수표", "어음", "외상미수금", "영수(01),\n청구(02)"];
  /* 1~5행: 국세청 원본 양식의 안내문(한 칸에 여러 줄). 원본과 같은 글자로 둔다 — 홈택스는 임의로 양식을 바꾸면 오류가 날 수 있다고 안내한다. */
  const HT_NOTE = ["엑셀 업로드 양식(전자세금계산서-일반(영세율)) - 100건 이하", "○ 필수항목(주황색)은 반드시 입력하셔야 합니다.\n     > 아래 '항목설명' 및 '올바른 예시' 시트를 참고하여 작성하시기 바랍니다.", "○ 임의로 양식을 변경[행 또는 열 추가 삭제 등]하는 경우 발급시 오류가 발생할 수 있으므로, 정해진 양식으로 작성하시기 바랍니다\n     > 실제 업로드할 DATA는 7행부터 입력하여야 하며, 최대 100건까지 입력이 가능합니다.(100건 초과 자료는 처리 안되며, 발급은 최대 50건씩 처리가능합니다)", "     > 거래한 재화 또는 용역에 맞는 전자(세금)계산서 종류코드(01, 02)를 정확히 입력하셔야 합니다.\n     > 품목은 1건 이상 입력해야 합니다.\n     > 공급받는자 등록번호는 사업자등록번호, 주민등록번호를 입력할 수 있습니다. \n        외국인의 경우 공급받는자 등록번호(C열)에 '9999999999999'를 입력하시고, 비고란(N열)에  외국인등록번호 또는 여권번호를 입력하시기 바랍니다.\n     > 마지막 열(오른쪽 끝)의 '영수(01), 청구(02)'는 필수 항목이니 누락하지 마시기 바랍니다.(영수 : 대가를 받은 경우, 청구 : 대가를 아직 못 받은 경우)", "○ 처음 사용자께서는 '올바른 예시' 시트에 있는 내용을 복사ᆞ붙여넣기 하신 후 내용을 수정하시면 오류 없이 쉽게 발급하실 수 있습니다.\n     > 오류발생시 '잘못된 예시' 시트에 있는 내용들을 참고하시면 대표적인 오류 원인을 확인할 수 있습니다. \n○ 발급가능한 파일 확장자는 XLS, XLSX 입니다.\n○ 일괄발급에 도움을 받고자 하시면 국세상담센터(국번없이 126번→ 1번 → 2번)로 문의주시기 바랍니다."];
  const sheetPad = r => { const a = r.slice(); while (a.length < 59) a.push(''); return a; };
  const ITEM = '구난·견인 용역';

  /* 한 건 → 홈택스 한 줄. sup = 공급자(우리 회사), cp = 상대방 정보 */
  function hometaxRow(b, sup, cp) {
    const s = split(b.total), paid = !!b.paid;
    const r = new Array(59).fill('');
    r[0] = '01'; r[1] = ymd(b.ts);
    r[2] = digits(sup.sReg); r[4] = sup.sName || ''; r[5] = sup.sRep || ''; r[6] = sup.sAddr || ''; r[7] = sup.sBiz || ''; r[8] = sup.sItem || ''; r[9] = sup.sEmail || '';
    r[10] = digits(cp.reg); r[12] = nameKey(b.insurer) || nameKey(cp.name); r[13] = cp.rep || ''; r[14] = cp.addr || ''; r[15] = cp.biz || ''; r[16] = cp.item || ''; r[17] = cp.email || '';
    r[19] = String(s.supply); r[20] = String(s.tax);
    r[21] = [b.carNo, b.carName].filter(Boolean).join(' ').slice(0, 150);
    r[22] = p2(new Date(b.ts).getDate()); r[23] = ITEM; r[25] = '1'; r[26] = String(s.supply); r[27] = String(s.supply); r[28] = String(s.tax); r[29] = String(b.carNo || '').slice(0, 100);
    r[54] = paid ? String(s.total) : ''; r[57] = paid ? '' : String(s.total); r[58] = paid ? '01' : '02';
    return r;
  }
  /* 건별로 홈택스에 올릴 수 있는지 — 안 되면 이유를 돌려준다 */
  function hometaxWhy(b, cpMap) {
    const cp = cpMap[keyOf(b)];
    if (!nameOf(b, cpMap)) return '상대 상호(이름) 필요';
    if (!cp || !bizValid(cp.reg)) return '상대 사업자번호 필요';
    if (!String(cp.rep || '').trim()) return '상대 대표자 이름 필요';
    return '';
  }
  function hometaxRows(bills, sup, cpMap) {
    const rows = [], used = [], skipped = [];
    bills.forEach(b => {
      const why = hometaxWhy(b, cpMap);
      if (why) { skipped.push({ b, why }); return; }
      rows.push(hometaxRow(b, sup, cpMap[keyOf(b)])); used.push(b);
    });
    return { rows, used, skipped };
  }
  function hometaxSheet(rows) { return HT_NOTE.map(t => sheetPad([t])).concat([sheetPad(HT_HEAD)], rows); }

  /* 세무사·파일 저장용 표 */
  const GEN_HEAD = ['작성일', '상대방(청구기관)', '사업자번호', '대표자', '차량번호', '차명', '공급가액', '부가세', '합계', '입금', '입금일'];
  function genericRows(bills, cpMap) {
    let a = 0, t = 0, g = 0;
    const rows = bills.map(b => {
      const s = split(b.total), cp = cpMap[keyOf(b)] || {};
      a += s.supply; t += s.tax; g += s.total;
      const d = new Date(b.ts), pd = b.paidAt ? new Date(b.paidAt) : null;
      return [d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), nameOf(b, cpMap), cp.reg ? fmtBiz(cp.reg) : '', cp.rep || '', b.carNo || '', b.carName || '', s.supply, s.tax, s.total,
        b.paid ? '입금완료' : '미입금', pd ? pd.getFullYear() + '-' + p2(pd.getMonth() + 1) + '-' + p2(pd.getDate()) : ''];
    });
    return [GEN_HEAD].concat(rows, [['합계', bills.length + '건', '', '', '', '', a, t, g, '', '']]);
  }

  window.TowTaxCore = { keyOf, nameOf, split, bizValid, fmtBiz, digits, nameKey, crc32, xlsx, HT_HEAD, HT_NOTE, HT_MAX, hometaxRow, hometaxWhy, hometaxRows, hometaxSheet, genericRows, GEN_HEAD };

  /* ───────────── 화면 ───────────── */
  const A = window.TowApp, D = window.TowDoc;
  if (!A || !D || !D.util || typeof document === 'undefined') return;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const num = n => Number(n).toLocaleString('ko-KR');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const closeSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';

  /* 폰에 저장되는 것: 과세유형, 마지막으로 고른 보낼 곳, 상대방(청구기관)별 사업자 정보, 세무사 연락처 */
  const KEY = 'tc.tax';
  let st = {};
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') st = o; } catch (e) {}
  st.cp = st.cp && typeof st.cp === 'object' ? st.cp : {};
  st.acct = st.acct && typeof st.acct === 'object' ? st.acct : {};
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const getType = () => (st.type === 'simple' ? 'simple' : 'general');
  const setType = v => { st.type = v === 'simple' ? 'simple' : 'general'; persist(); };

  let panel = null, view = null, recs = [], per = 'this', paidOnly = true, dest = st.dest || 'hometax', cFrom = '', cTo = '', chosen = new Set();
  if (['tax', 'hometax', 'file'].indexOf(dest) < 0) dest = 'hometax';
  const DEST = { tax: '세무사 사무실', hometax: '홈택스 일괄발급', file: '파일로 저장' };

  function range() {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    if (per === 'all') return [0, Infinity];
    if (per === 'last') return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime() - 1];
    if (per === 'custom') return [cFrom ? new Date(cFrom + 'T00:00:00').getTime() : 0, cTo ? new Date(cTo + 'T23:59:59').getTime() : Infinity];
    return [new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime() - 1];
  }
  const rangeText = () => { const [a, b] = range(); return per === 'all' ? '전체' : per === 'custom' ? (a ? ymd(a) : '처음') + '-' + (isFinite(b) ? ymd(b) : '끝') : ymd(a).slice(0, 6); };
  const filtered = () => { const [a, b] = range(); return recs.filter(m => m.type === 'bill' && m.ts >= a && m.ts <= b && (!paidOnly || m.paid)).sort((x, y) => y.ts - x.ts); };
  const picked = () => filtered().filter(b => chosen.has(b.id)).sort((x, y) => x.ts - y.ts);
  const pickAll = () => { chosen = new Set(filtered().map(b => b.id)); };
  const supplier = () => D.P;
  const cpOf = k => st.cp[k] || {};
  const dstr = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };

  function build() {
    panel = document.createElement('section');
    panel.id = 'tx'; panel.className = 'docpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '세무 자료');
    panel.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="txClose" aria-label="닫기">${closeSvg}</button><h2>세무 자료</h2></header>
      <div class="dbody"><div class="dform txf">
        <p class="dnote">고르면 엑셀 파일이 만들어져요.<br>홈택스나 세무서로 저절로 보내지지는 않고, 만든 파일을 직접 올리거나 세무사에게 보내요.</p>
        <div class="txcard">
          <div class="fld"><span class="fl">어디에 쓸까요</span><div class="pick" id="txDest" role="group" aria-label="보낼 곳"><button type="button" data-d="hometax" aria-pressed="false">홈택스 발급</button><button type="button" data-d="tax" aria-pressed="false">세무사</button><button type="button" data-d="file" aria-pressed="false">파일 저장</button></div></div>
          <div class="fld"><span class="fl">기간</span><div class="pick" id="txPer" role="group" aria-label="기간"><button type="button" data-p="this" aria-pressed="true">이번 달</button><button type="button" data-p="last" aria-pressed="false">지난달</button><button type="button" data-p="all" aria-pressed="false">전체</button><button type="button" data-p="custom" aria-pressed="false">직접</button></div></div>
          <div class="dg open" id="txCustom" hidden><div class="dfs"><label class="fld" for="txFrom"><span class="fl">시작일</span><span class="fi"><input id="txFrom" type="date"></span></label><label class="fld" for="txTo"><span class="fl">끝일</span><span class="fi"><input id="txTo" type="date"></span></label></div></div>
          <div class="fld txlist">
            <div class="txhead"><h3 class="suh">보낼 계산서 <small id="txCnt"></small></h3><span class="txbtns"><button type="button" id="txAllOn">전체 선택</button><button type="button" id="txAllOff">전체 해제</button></span></div>
            <div class="txsw"><span id="txPaidL">입금된 것만 보기</span><button type="button" id="txPaid" role="switch" aria-labelledby="txPaidL" aria-checked="true" aria-pressed="true"><i></i></button></div>
            <div id="txList"></div>
          </div>
          <div class="bxsum txs" id="txSum"></div>
          <div class="txfmt" id="txFmt" hidden><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg><span><b>홈택스 59칸 양식</b><small>7행부터 · 한 번에 100건까지</small></span></div>
        </div>
        <div class="dg open" id="txAcct" hidden><div class="dfs">
          <label class="fld" for="tx_an"><span class="fl">세무사 사무실 이름</span><span class="fi"><input id="tx_an" data-a="n" type="text" autocomplete="off"></span></label>
          <label class="fld" for="tx_ae"><span class="fl">이메일</span><span class="fi"><input id="tx_ae" data-a="e" type="email" autocomplete="off" autocapitalize="off"></span></label>
          <label class="fld" for="tx_at"><span class="fl">전화</span><span class="fi"><input id="tx_at" data-a="t" type="tel" inputmode="tel" autocomplete="off"></span></label>
          <p class="hint">적어 두면 이 폰에 저장돼요. 다음에는 그대로 나와요.</p>
        </div></div>
        <div id="txCp"></div>
        <div class="dnote" id="txWarn"></div>
        <p class="dnote txfine">받는 쪽 정보는 한 번 적으면 이 폰에 저장돼요(보험사처럼 이름이 있는 곳은 이름별로). 이 앱은 세무·회계 전문 서비스가 아니에요. 신고·발급 전에 세무사나 홈택스 안내로 꼭 확인해 주세요.</p>
      </div></div>
      <footer class="dact one"><button type="button" class="btn bxbtn" id="txGo">미리보기</button></footer>`;
    document.body.appendChild(panel);

    view = document.createElement('section');
    view.id = 'txView'; view.className = 'docpanel'; view.hidden = true;
    view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', '세무 자료 미리보기');
    view.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="txvClose" aria-label="뒤로">${closeSvg}</button><h2>미리보기</h2></header>
      <div class="dbody"><div class="dform" id="txvBody"></div></div>
      <footer class="dact two"><button type="button" class="btn ghost" id="txvBack">고치러 돌아가기</button><button type="button" class="btn" id="txvMake">엑셀 만들어 보내기</button></footer>`;
    document.body.appendChild(view);

    $('#txClose', panel).addEventListener('click', close);
    $('#txDest', panel).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; dest = b.dataset.d; st.dest = dest; persist(); paintAll(); });
    $('#txPer', panel).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; per = b.dataset.p; pickAll(); paintAll(); });
    $('#txFrom', panel).addEventListener('input', e => { cFrom = e.target.value; pickAll(); paintAll(); });
    $('#txTo', panel).addEventListener('input', e => { cTo = e.target.value; pickAll(); paintAll(); });
    $('#txPaid', panel).addEventListener('click', () => { paidOnly = !paidOnly; pickAll(); paintAll(); });
    $('#txAllOn', panel).addEventListener('click', () => { pickAll(); paintAll(); });
    $('#txAllOff', panel).addEventListener('click', () => { chosen = new Set(); paintAll(); });
    $('#txList', panel).addEventListener('change', e => { const c = e.target.closest('input[data-id]'); if (!c) return; if (c.checked) chosen.add(c.dataset.id); else chosen.delete(c.dataset.id); paintRest(); });
    $('#txAcct', panel).addEventListener('input', e => { const k = e.target.dataset.a; if (!k) return; st.acct[k] = e.target.value.trim(); persist(); });
    $('#txCp', panel).addEventListener('input', onCp);
    $('#txGo', panel).addEventListener('click', openView);
    $('#txvClose', view).addEventListener('click', closeView);
    $('#txvBack', view).addEventListener('click', closeView);
    $('#txvMake', view).addEventListener('click', e => busy(e.currentTarget, '만드는 중…', make));
    $('#txvBody', view).addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (b) contact(b.dataset.c); });
    window.addEventListener('popstate', () => {
      const s = history.state || {};
      if (view && !view.hidden && s.tx !== 2) hideView();
      if (panel && !panel.hidden && !s.tx) hide();
    });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }
  async function busy(btn, label, fn) {
    if (!btn || btn.disabled) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    try { await fn(); } finally { btn.disabled = false; btn.textContent = old; }
  }

  /* 상대방 칸 — 입력하면 바로 저장하고, 칸을 다시 그리지 않아 입력이 끊기지 않는다 */
  function onCp(e) {
    const el = e.target, k = el.dataset.k, f = el.dataset.f; if (!k || !f) return;
    let v = el.value;
    if (f === 'reg') { const raw = v, nd = digits(raw).length; v = fmtBiz(raw); if (/-$/.test(raw) && (nd === 3 || nd === 5)) v += '-'; if (el.value !== v) el.value = v; }   // 하이픈을 직접 쳐도 그대로 남는다(자리 수가 맞을 때)
    const o = st.cp[k] || (st.cp[k] = {});
    o[f] = f === 'reg' ? v : v.trim();
    persist();
    const hint = $('.txok', el.closest('.txcp'));
    if (hint && f === 'reg') { const d = digits(v), good = d.length === 10 && bizValid(v); hint.textContent = d.length === 10 ? (good ? '확인됨' : '번호를 다시 확인해 주세요') : ''; hint.classList.toggle('bad', d.length === 10 && !good); }
    paintList(); info();
  }
  const cpHtml = keys => keys.map(k => {
    const o = cpOf(k), d = digits(o.reg), good = d.length === 10 && bizValid(o.reg), ok = d.length === 10 ? (good ? '확인됨' : '번호를 다시 확인해 주세요') : '';
    const fl = (f, label, ph, extra) => `<label class="fld" for="tx_${esc(k)}_${f}"><span class="fl">${label}</span><span class="fi"><input id="tx_${esc(k)}_${f}" data-k="${esc(k)}" data-f="${f}" type="${f === 'email' ? 'email' : 'text'}" value="${esc(o[f] || '')}" placeholder="${ph}" autocomplete="off"${extra || ''}></span></label>`;
    const own = k.indexOf('bill:') === 0, bb = own ? recs.find(r => 'bill:' + r.id === k) : null;
    const title = own ? esc(bb ? [bb.carNo || '차량번호 없음', dstr(bb.ts), num(bb.total) + '원'].join(' · ') : '이 계산서') : esc(k);
    return `<div class="dg open txcp"><div class="dfs"><h3 class="suh">${title}</h3>
      ${own ? fl('name', '상호 (받는 회사 이름)', '예: ○○보험, ○○상사') : ''}
      ${fl('reg', '사업자번호', '000-00-00000', ' inputmode="numeric" maxlength="12"')}<p class="hint txok${d.length === 10 && !good ? ' bad' : ''}">${ok}</p>
      ${fl('rep', '대표자 이름', '홈택스 양식에 필요해요')}
      <details class="txmore"><summary>주소·업태·종목·이메일 (선택)</summary>${fl('addr', '사업장 주소', '')}${fl('biz', '업태', '')}${fl('item', '종목', '')}${fl('email', '이메일', '')}</details></div></div>`;
  }).join('');

  function rowHtml(b) {
    const k = nameOf(b, st.cp), why = dest === 'hometax' ? hometaxWhy(b, st.cp) : '';
    return `<label class="cs-ck txrow"><input type="checkbox" data-id="${esc(b.id)}"${chosen.has(b.id) ? ' checked' : ''}><span class="ckb" aria-hidden="true"></span><span class="cst">${esc([b.carNo, k || '(상대방 이름 아직 없음)'].filter(Boolean).join(' · '))}<small>${dstr(b.ts)} · ${b.paid ? '입금완료' : '미입금'}${why ? ' · <i class="txneed">' + esc(why) + '</i>' : ''}</small></span><b class="txamt">${num(b.total)}원</b></label>`;
  }
  function paintList() {
    const f = filtered();
    $('#txList', panel).innerHTML = f.length ? f.map(rowHtml).join('') : '<p class="rempty">이 조건에 맞는 계산서가 없어요. 기간이나 「입금완료만」을 바꿔 보세요.</p>';
  }
  function info() {
    const bills = picked(), sum = { supply: 0, tax: 0, total: 0 };
    bills.forEach(b => { const s = split(b.total); sum.supply += s.supply; sum.tax += s.tax; sum.total += s.total; });
    $('#txSum', panel).innerHTML = bills.length ? `<span><i>공급가액</i><b>${num(sum.supply)}원</b></span><span><i>부가세</i><b>${num(sum.tax)}원</b></span><span class="tot"><i>고른 ${bills.length}건 합계</i><b>${num(sum.total)}원</b></span>` : '고른 계산서가 없어요.';
    $('#txCnt', panel).textContent = bills.length ? bills.length + '건' : '';
    $('#txFmt', panel).hidden = dest !== 'hometax';
    $('#txGo', panel).textContent = dest === 'hometax' ? '홈택스 양식 미리보기' : '미리보기';
    const warn = [], sup = supplier(), ht = dest === 'hometax';
    let can = bills.length > 0;
    if (ht) {
      const miss = [];
      if (!bizValid(sup.sReg)) miss.push('사업자번호'); if (!String(sup.sName || '').trim()) miss.push('상호'); if (!String(sup.sRep || '').trim()) miss.push('대표자');
      if (miss.length) { warn.push('홈 화면 아래 「회사 정보」에서 우리 회사 ' + miss.join('·') + '를 먼저 적어 주세요.'); can = false; }
      if (getType() === 'simple') warn.push('간이과세자는 직전 연도 공급대가가 4,800만원 미만이면 세금계산서를 발급하지 않아요. 해당되는지 세무사에게 먼저 확인해 주세요.');
      const r = hometaxRows(bills, sup, st.cp);
      if (r.skipped.length) warn.push(r.skipped.length + '건은 받는 쪽 정보가 모자라 양식에서 빠져요. 바로 아래 「받는 쪽 정보」 칸에 적으면 들어가요.');
      if (bills.length && !r.used.length) can = false;
    } else if (bills.some(b => !nameOf(b, st.cp))) warn.push('상대방 이름이 없는 계산서가 있어요. 아래 「받는 쪽 정보」에 적으면 표에 같이 나와요.');
    $('#txWarn', panel).innerHTML = warn.map(w => '<p>' + esc(w) + '</p>').join('');
    $('#txWarn', panel).hidden = !warn.length;
    $('#txGo', panel).disabled = !can;
  }
  function paintRest() {
    const keys = Array.from(new Set(picked().map(keyOf)));
    $('#txCp', panel).innerHTML = keys.length ? '<h3 class="suh">받는 쪽(상대방) 정보 — 여기에 직접 적어요</h3>' + cpHtml(keys) : '';
    paintList(); info();
  }
  function paintAll() {
    $$('#txPer button', panel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.p === per)));
    $$('#txDest button', panel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.d === dest)));
    $('#txPaid', panel).setAttribute('aria-pressed', String(paidOnly)); $('#txPaid', panel).setAttribute('aria-checked', String(paidOnly));
    $('#txCustom', panel).hidden = per !== 'custom';
    $('#txAcct', panel).hidden = dest !== 'tax';
    ['n', 'e', 't'].forEach(k => { const el = $('[data-a="' + k + '"]', panel); if (el) el.value = st.acct[k] || ''; });
    paintRest();
  }

  /* ── 미리보기: 실제로 만들 내용을 파일을 만들기 전에 한눈에 ── */
  function openView() {
    const bills = picked(); if (!bills.length) return;
    const sup = supplier(), ht = dest === 'hometax', r = ht ? hometaxRows(bills, sup, st.cp) : { used: bills, skipped: [] };
    const used = r.used, files = ht ? Math.max(1, Math.ceil(used.length / HT_MAX)) : 1;
    const t = { supply: 0, tax: 0, total: 0 }; used.forEach(b => { const s = split(b.total); t.supply += s.supply; t.tax += s.tax; t.total += s.total; });
    const lines = [];
    const note = '※ 이 화면은 내용 확인용 미리보기 서식입니다. 실제로 내려받는 엑셀(.xlsx)은 국세청 홈택스 일괄발급(59칸) 양식에 맞춰 만들어져요.';
    lines.push(`<p class="txnote">${note}</p>`);
    lines.push(`<p class="dnote"><b>${DEST[dest]}</b> · ${esc(rangeText())} · 파일 ${files}개 (엑셀 .xlsx)</p>`);
    lines.push(`<p class="bxsum">보낼 계산서 <b>${used.length}건</b> · 합계 <b>${num(t.total)}원</b><br>공급가액 <b>${num(t.supply)}원</b> + 부가세 <b>${num(t.tax)}원</b></p>`);
    const row = (l, v) => `<tr><th>${l}</th><td>${v ? esc(v) : '<i class="txblank">-</i>'}</td></tr>`;
    const party = (cls, title, o) => `<table class="txp ${cls}"><caption>${title}</caption>${row('등록번호', o.reg ? fmtBiz(o.reg) : '')}${row('상호', o.name)}${row('성명(대표)', o.rep)}${row('사업장 주소', o.addr)}${row('업태 · 종목', [o.biz, o.item].filter(Boolean).join(' · '))}${o.email ? row('이메일', o.email) : ''}</table>`;
    used.forEach(b => {
      const s = split(b.total), cp = cpOf(keyOf(b)), d = new Date(b.ts);
      const ymdS = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      lines.push(`<article class="txinv"><h3>전자세금계산서 <small>(일반)</small></h3>
        ${party('sup', '공급자', { reg: sup.sReg, name: sup.sName, rep: sup.sRep, addr: sup.sAddr, biz: sup.sBiz, item: sup.sItem, email: sup.sEmail })}
        ${party('rcv', '공급받는자', { reg: cp.reg, name: nameOf(b, st.cp), rep: cp.rep, addr: cp.addr, biz: cp.biz, item: cp.item, email: cp.email })}
        <table class="txsum"><tr><th>작성일자</th><th>공급가액</th><th>세액</th></tr><tr><td>${ymdS}</td><td>${num(s.supply)}</td><td>${num(s.tax)}</td></tr></table>
        <table class="txit"><tr><th>일</th><th>품목</th><th>수량</th><th>단가</th><th>공급가액</th><th>세액</th></tr><tr><td>${String(d.getDate()).padStart(2, '0')}</td><td>${esc(ITEM)}</td><td>1</td><td>${num(s.supply)}</td><td>${num(s.supply)}</td><td>${num(s.tax)}</td></tr></table>
        <p class="txbik">비고 · ${esc([b.carNo, b.carName].filter(Boolean).join(' ')) || '-'}</p>
        <table class="txtot"><tr><th>합계금액</th><td class="big">${num(s.total)}원</td></tr><tr><th>${b.paid ? '현금' : '외상미수금'}</th><td>${num(s.total)}원 · 이 금액을 <b>${b.paid ? '영수' : '청구'}</b>함${ht ? ' (' + (b.paid ? '01' : '02') + ')' : ''}</td></tr></table></article>`);
    });
    lines.push(`<p class="txnote">${note}</p>`);
    if (r.skipped.length) lines.push(`<div class="dg open txpv"><div class="dfs"><h3 class="suh">양식에서 빠지는 계산서 ${r.skipped.length}건</h3>${r.skipped.map(x => `<p>${dstr(x.b.ts)} · ${esc([x.b.carNo, nameOf(x.b, st.cp)].filter(Boolean).join(' · '))} — <i class="txneed">${esc(x.why)}</i></p>`).join('')}</div></div>`);
    if (dest === 'tax') lines.push(`<div class="pick" id="txCon"><button type="button" data-c="mail"${st.acct.e ? '' : ' disabled'}>메일 쓰기</button><button type="button" data-c="sms"${st.acct.t ? '' : ' disabled'}>문자 쓰기</button><button type="button" data-c="tel"${st.acct.t ? '' : ' disabled'}>전화 걸기</button></div><p class="hint">파일을 만든 뒤 메일·문자로 보내거나, 위 버튼으로 세무사에게 먼저 알릴 수 있어요.</p>`);
    $('#txvBody', view).innerHTML = lines.join('');
    $('#txvMake', view).disabled = !used.length;
    $('#txvMake', view).textContent = ht ? '홈택스 양식 만들어 보내기' : '엑셀 만들어 보내기';
    document.body.appendChild(view); view.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState(Object.assign({}, history.state || {}, { tx: 2 }), ''); } catch (e) {}
    $('.dbody', view).scrollTop = 0;
  }
  function hideView() { view.hidden = true; }
  function closeView() { if (history.state && history.state.tx === 2) history.back(); else hideView(); }

  /* 파일 보내기: 폰의 공유 화면(여러 파일도 한 번에). 안 되면 내려받기 */
  async function shareFiles(files, title) {
    try {
      if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files, title }); return 'shared'; }
    } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    files.forEach((f, i) => setTimeout(() => {
      const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    }, i * 400));
    return 'saved';
  }
  const mkFile = (bytes, name) => new File(bytes, name, { type: XLSX_MIME });
  async function make() {
    const bills = picked(); if (!bills.length) return;
    const tag = rangeText().replace(/[^0-9A-Za-z가-힣-]/g, '');
    try {
      const files = [];
      if (dest === 'hometax') {
        const r = hometaxRows(bills, supplier(), st.cp);
        for (let i = 0; i * HT_MAX < r.rows.length; i++) {
          const chunk = r.rows.slice(i * HT_MAX, (i + 1) * HT_MAX);
          files.push(mkFile(xlsx('엑셀업로드양식', hometaxSheet(chunk), { text: true }), '홈택스일괄발급_' + tag + (r.rows.length > HT_MAX ? '_' + (i + 1) : '') + '.xlsx'));
        }
      } else {
        files.push(mkFile(xlsx('세무자료', genericRows(bills, st.cp), { head: true, widths: [12, 22, 14, 10, 12, 14, 12, 10, 12, 10, 12] }), '세무자료_' + tag + '.xlsx'));
      }
      if (!files.length) return;
      const r = await shareFiles(files, dest === 'hometax' ? '홈택스 일괄발급 양식' : '세무 자료');
      if (r === 'saved') A.toast(files.length > 1 ? '파일 ' + files.length + '개를 저장했습니다' : '엑셀 파일을 저장했습니다');
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  function contact(k) {
    const a = st.acct, bills = picked(), total = bills.reduce((s, b) => s + split(b.total).total, 0);
    const msg = (supplier().sName ? '[' + supplier().sName + '] ' : '') + '세무 자료(' + rangeText() + ', 계산서 ' + bills.length + '건, 합계 ' + num(total) + '원 부가세 포함) 보냅니다. 엑셀 파일은 따로 보내 드릴게요.';
    const x = document.createElement('a');
    if (k === 'mail') x.href = 'mailto:' + (a.e || '') + '?subject=' + encodeURIComponent('세무 자료 ' + rangeText()) + '&body=' + encodeURIComponent(msg);
    else if (k === 'sms') x.href = 'sms:' + String(a.t || '').replace(/[^\d+]/g, '') + '?body=' + encodeURIComponent(msg);
    else x.href = 'tel:' + String(a.t || '').replace(/[^\d+]/g, '');
    document.body.appendChild(x); x.click(); x.remove();
  }

  /* 열기: 홈의 「세무 자료」 / 서류함의 한 장 보기(opts.ids = 그 한 건만) */
  async function open(opts) {
    if (!panel) build();
    recs = window.TowBox && TowBox.list ? await TowBox.list() : [];
    const ids = opts && Array.isArray(opts.ids) ? opts.ids : null;
    per = ids ? 'all' : 'this';
    if (ids) { paidOnly = false; chosen = new Set(ids); } else { paidOnly = true; pickAll(); }
    paintAll();
    document.body.appendChild(panel); document.body.appendChild(view); // 서류함 위로 올린다(나중에 붙인 패널이 위에 보임)
    panel.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState(Object.assign({}, history.state || {}, { tx: 1 }), ''); } catch (e) {}
    $('.dbody', panel).scrollTop = 0;
  }
  function hide() { panel.hidden = true; if (!document.querySelector('.docpanel:not([hidden])')) document.documentElement.classList.remove('doc-open'); }
  function close() { if (history.state && history.state.tx) history.back(); else hide(); }

  window.TowTax = { open, getType, setType };
})();
