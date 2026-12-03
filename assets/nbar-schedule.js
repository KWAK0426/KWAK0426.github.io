(() => {
  const target = document.getElementById('nbar-schedule');
  if (!target) return;
  const source = document.createElement('script');
  source.src = '/NBAR/site/data/nbar-data.js';
  source.onload = () => {
    if (!Array.isArray(window.NBAR_OBSERVATIONS)) { target.textContent = 'NBAR 관측 일정을 읽지 못했습니다.'; return; }
    const rows = [...window.NBAR_OBSERVATIONS].sort((a, b) => a.date.localeCompare(b.date) || a.site.localeCompare(b.site));
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `NBAR 관측 일정 · 회차 (${rows.length}건) 보기`;
    summary.style.cssText = 'cursor:pointer;font-weight:700;font-size:16px';
    details.append(summary);
    const note = document.createElement('p');
    note.textContent = 'NBAR의 관측 기록입니다. 관측 회차는 Photos 처리 완료 회차와 다릅니다. 2026-08-24 김해 논 1회차 자료 유실.';
    details.append(note);
    const box = document.createElement('div');
    box.style.overflowX = 'auto';
    const table = document.createElement('table');
    table.style.cssText = 'width:100%;border-collapse:collapse;text-align:left;font-size:13px';
    const head = document.createElement('tr');
    for (const label of ['날짜', '관측기관', '피복', '장소', '회차', '관측 시간']) {
      const th = document.createElement('th'); th.textContent = label; th.style.cssText = 'padding:8px;border-bottom:1px solid #ccd5d5;white-space:nowrap'; head.append(th);
    }
    const thead = document.createElement('thead'); thead.append(head); table.append(thead);
    const body = document.createElement('tbody');
    for (const o of rows) {
      const tr = document.createElement('tr');
      for (const value of [o.date, o.agency, o.coverType, o.site, o.cycle, o.observationTime]) {
        const td = document.createElement('td'); td.textContent = value || '미확인'; td.style.cssText = 'padding:8px;border-bottom:1px solid #e4e8e8;white-space:nowrap'; tr.append(td);
      }
      body.append(tr);
    }
    table.append(body); box.append(table); details.append(box);
    const link = document.createElement('a');
    link.href = '/NBAR/site/field_observation.html'; link.textContent = 'NBAR 현장관측 원본 보기';
    link.style.cssText = 'display:inline-block;margin-top:10px';
    details.append(link); target.replaceChildren(details);
  };
  source.onerror = () => { target.textContent = 'NBAR 관측 일정을 불러오지 못했습니다. NBAR 현장관측 페이지에서 확인해 주세요.'; };
  document.head.append(source);
})();
