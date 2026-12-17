// 연구 현황 통합 페이지: 업무 게시판(data.json)과 드론 현황판(summary.json)을 읽어 요약한다.
// 두 자료는 따로 불러오며, 하나가 실패해도 다른 쪽은 그대로 보여 준다.

const LIVE_HOST = 'kwak0426.github.io';
const BASE = location.hostname === LIVE_HOST ? '' : 'https://kwak0426.github.io';
const BOARD = `${BASE}/work-board/`;
const DRONE = 'drone/';
const HORIZON_DAYS = 14;
const STALE_DAYS = 7;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const EVENT_KIND = { trip: '출장', conference: '학회·행사', meeting: '회의', personal: '개인', other: '기타' };
const DRONE_STATE = { complete: '3종 있음', partial: '일부 있음', empty: '자료 미확인' };
const TIME_STATES = [
  ['기존 기록 확정', '기존 기록 확정', '--t1'],
  ['기존 기록 · 회차 대응 재확인', '회차 대응 재확인', '--t2'],
  ['원영상 표본 · UTC 가정', '원영상 표본 (UTC 가정)', '--t3'],
  ['시간 미확인', '시간 미확인', '--t4'],
];

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => Number(n).toLocaleString('ko-KR');
const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const dayMs = (d) => Date.parse(d + 'T00:00:00Z');
const diffDays = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 86400000);
const addDays = (d, n) => new Date(dayMs(d) + n * 86400000).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const weekday = (d) => WEEK[new Date(dayMs(d)).getUTCDay()];
const stamp = (iso) => {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return String(iso ?? '');
  const p = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(t);
  const g = (k) => p.find((x) => x.type === k)?.value;
  return `${g('month')}/${g('day')} ${g('hour')}:${g('minute')}`;
};
const ddayText = (left) => (left === 0 ? '오늘' : left > 0 ? `D-${left}` : `${-left}일 지남`);

const today = kstToday();
const state = { board: null, drone: null };

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

// ---- 일정·업무 ---------------------------------------------------------------
async function loadBoard() {
  const [site, rules] = await Promise.all([getJson(BOARD + 'data.json'), import(BOARD + 'shared.js')]);
  const t0 = rules.todayKst();
  const tasks = (site.tasks ?? []).map((t) => ({ ...t, derived: rules.derive(t, t.latest_review ?? null, t0) }));
  const active = tasks.filter((t) => rules.ACTIVE_STATUSES.includes(t.status));
  const until = addDays(t0, HORIZON_DAYS);
  const items = [];
  for (const e of site.events ?? []) {
    const start = e.start_date ?? e.date;
    const end = e.end_date ?? start;
    if (!start || end < t0 || start > until) continue;
    const ongoing = start < t0;
    items.push({ date: ongoing ? t0 : start, title: e.title, tag: EVENT_KIND[e.kind] ?? '일정', task: false,
      meta: [ongoing || end !== start ? `${md(start)}~${md(end)}` : '', e.all_day ? '' : e.start_time, e.location].filter(Boolean).join(' · ') });
  }
  const projects = new Map((site.projects ?? []).map((p) => [p.id, p]));
  for (const t of active) {
    const due = t.derived.effective_due;
    if (!due || due.date > until) continue;
    items.push({ date: due.date, title: t.title, tag: due.label, task: true,
      meta: [t.task_code, projects.get(t.project_id)?.title, rules.STATUS[t.status]].filter(Boolean).join(' · ') });
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.task - b.task));
  return {
    site, rules, items,
    owner: site.owner_name,
    generated: site.generated_at,
    active: active.length,
    inProgress: active.filter((t) => t.status === 'in_progress').length,
    overdue: active.filter((t) => t.derived.due_flag === 'overdue').length,
    soon: active.filter((t) => t.derived.due_flag === 'upcoming').length,
    unseenMail: (site.mails ?? []).filter((m) => !m.hidden && !m.seen).length,
    projects: (site.projects ?? []).filter((p) => p.status === 'active'),
    events: site.events ?? [],
  };
}

function renderBoard(b) {
  $('#board-link').href = BOARD;
  $('#board-tiles').innerHTML = [
    tile('진행 중 업무', b.active, '건', `작업 중 ${b.inProgress}건`),
    tile('기한 경과', b.overdue, '건', '내 마감·확인된 기한 기준', b.overdue ? 'alert' : ''),
    tile(`${b.rules.UPCOMING_DAYS}일 안 마감`, b.soon, '건', '진행 중 업무', b.soon ? 'soon' : ''),
    tile('확인 안 한 메일', b.unseenMail, '건', '게시된 목록 기준'),
  ].join('');
  $('#agenda').innerHTML = b.items.length
    ? b.items.slice(0, 8).map((it) => {
      const left = diffDays(today, it.date);
      return `<li><div class="when"><b>${md(it.date)}</b><span>${weekday(it.date)}요일</span></div>
        <div class="what"><div class="title">${esc(it.title)}</div><div class="meta"><span class="tag ${it.task ? 'task' : ''}">${esc(it.tag)}</span>${esc(it.meta)}</div></div>
        <span class="dday ${left === 0 ? 'today' : left < 0 ? 'late' : ''}">${ddayText(left)}</span></li>`;
    }).join('') + (b.items.length > 8 ? `<li class="empty"><a href="${BOARD}#/calendar">${b.items.length - 8}건 더 보기</a></li>` : '')
    : `<li class="empty"><b>${HORIZON_DAYS}일 안에 등록된 일정·마감이 없습니다</b>업무 게시판에서 일정을 게시하면 여기에 함께 표시됩니다.</li>`;
  $('#projects').innerHTML = b.projects.map((p) => `<span class="chip"><b>${esc(p.code ?? '')}</b>${esc(p.title)}</span>`).join('');
}

// ---- 드론 데이터 ---------------------------------------------------------------
// 현황판 아래 모자이크 뷰어(drone/viewer/catalog.json)에서 부산 강서구 논 회차 항목을 찾는다: project "gimhae-paddy" + date + round
// 광학(RGB)·다분광(RE) 중 하나라도 있으면 그 칸을 누를 수 있다. PC가 매일 05:00 Drive를 확인해 목록을 갱신한다.
const MOSAIC = `${DRONE}viewer/`;
async function loadMosaics() {
  try {
    const catalog = await getJson(MOSAIC + 'catalog.json');
    const map = new Map();
    for (const o of catalog.observations ?? []) {
      if (o.project === 'gimhae-paddy' && ['RGB', 'RE'].includes(o.kind) && o.date && Number.isInteger(o.round)) {
        const key = `${o.date}#${o.round}`;
        map.set(key, [...(map.get(key) ?? []), o]);
      }
    }
    return map;
  } catch (e) {
    console.warn('모자이크 뷰어 목록을 읽지 못함', e);
    return null;
  }
}
const mosaicUrl = (o) => `${MOSAIC}?date=${o.date}&round=${o.round}&kind=${o.kind ?? 'RGB'}`;

async function loadDrone() {
  const s = await getJson(DRONE + 'summary.json');
  s.mosaics = await loadMosaics();
  if (s.format !== 'gimhae-drone-summary-v1') throw new Error('알 수 없는 요약 형식');
  return s;
}

function renderDrone(s) {
  const t = s.totals;
  const recorded = s.rounds.filter((r) => r.drive?.length);
  const confirmed = recorded.filter((r) => r.drive.some((d) => ['확인', '확인됨', '업로드 완료', 'confirmed', 'uploaded'].includes(d.status))).length;
  const drive = recorded.length ? Math.round(confirmed / t.rounds * 100) : '—';
  $('#drone-tiles').innerHTML = [
    tile('관측 회차', t.rounds, '회차', `${s.dates.length}개 날짜 · 사용자 확정`, 'hero-tile'),
    tile('구글 드라이브', drive, '%', recorded.length ? `현황판 확인 ${confirmed}/${t.rounds}회차` : `${t.rounds}회차 기준 · 업로드 기록 미확인`),
  ].join('');
  const STATUS_PARTS = [['complete', '3종 있음', 'Photos·DEM·GPS'], ['partial', '일부 있음', '누락 자료 확인'], ['empty', '자료 미확인', '0개·없음 아님']];
  $('#status-total').textContent = `패널 반사도 기준 · ${t.rounds}회차`;
  $('#status-meter').innerHTML = `<div class="meter" role="img" aria-label="${STATUS_PARTS.map(([k, l]) => `${l} ${t[k]}회차`).join(', ')}">`
    + STATUS_PARTS.filter(([k]) => t[k]).map(([k]) => `<i style="flex:${t[k]};background:var(--st-${k})"></i>`).join('')
    + '</div><div class="meter-legend three">'
    + STATUS_PARTS.map(([k, l, sub]) => `<span><i style="background:var(--st-${k})"></i>${l}<small>${sub}</small><b>${t[k]}</b></span>`).join('') + '</div>';

  renderMatrix(s, 'panel');
  document.querySelectorAll('#ref-switch button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#ref-switch button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    hideTip();
    renderMatrix(s, b.dataset.mode);
  }));

  const total = TIME_STATES.reduce((n, [k]) => n + (s.time_counts[k] ?? 0), 0);
  $('#time-total').textContent = `${total}회차`;
  $('#time-meter').outerHTML = `<div class="meter" id="time-meter" role="img" aria-label="관측 시간 근거 ${TIME_STATES.map(([k, l]) => `${l} ${s.time_counts[k] ?? 0}회차`).join(', ')}">`
    + TIME_STATES.filter(([k]) => s.time_counts[k]).map(([k, , c]) => `<i style="flex:${s.time_counts[k]};background:var(${c})"></i>`).join('')
    + '</div><div class="meter-legend">'
    + TIME_STATES.map(([k, l, c]) => `<span><i style="background:var(${c})"></i>${l}<b>${s.time_counts[k] ?? 0}</b></span>`).join('') + '</div>';
  $('#drone-notes').innerHTML = s.notes.map((n) => `<li>${esc(n)}</li>`).join('');
  setupDroneFilters(s);
}

function setupDroneFilters(s) {
  const cover = $('#hub-cover'), observer = $('#hub-observer'), site = $('#hub-site');
  const gimhae = { cover: 'farmland', observer: '부산대', site: '부산 강서구 논', original: true };
  const datasets = [gimhae, ...(s.additional_datasets ?? [])];
  const group = () => datasets.filter((d) => (cover.value === 'all' || d.cover === cover.value) && (observer.value === 'all' || d.observer === observer.value));
  const val = (v) => v == null ? '미확인' : v ? '있음' : '미발견';
  function render() {
    const matches = group().filter((d) => site.value === 'all' || d.site === site.value);
    $('#gimhae-drone-detail').hidden = !matches.some((d) => d.original);
    const others = matches.filter((d) => !d.original);
    const sites = new Map();
    for (const d of others) {
      const key = JSON.stringify([d.site]);
      if (!sites.has(key)) sites.set(key, []);
      sites.get(key).push(d);
    }
    $('#other-drone-datasets').innerHTML = [...sites.values()].map((dates) => {
      dates.sort((a, b) => a.date.localeCompare(b.date));
      const headings = ['<div class="mx-h"></div>', ...[1, 2, 3, 4, 5, 6].map((n) => `<div class="mx-h">${n}차</div>`)].join('');
      const cells = dates.map((d) => {
        const byRound = new Map(d.rounds.map((r) => [r.round, r]));
        return [`<div class="mx-date">${md(d.date)}<small>${esc(d.date.slice(0, 4))}</small></div>`, ...[1, 2, 3, 4, 5, 6].map((n) => {
          const r = byRound.get(n);
          const skyCount = d.observer === '농업위성센터' ? SKY_ROUNDS[d.date] : null;
          if ((d.round_count && n > d.round_count) || (skyCount && n > skyCount)) return `<div class="cell none" role="gridcell" aria-label="${n}차: 빈칸"></div>`;
          if (d.observer === '농업위성센터' && d.date === '2026-08-26' && [2, 4, 5, 6].includes(n)) {
            const why = `${d.date} ${n}차 · 기상 문제로 자료 미수신`;
            return `<div class="cell unreceived" role="gridcell" aria-disabled="true" aria-label="${esc(why)}" title="${esc(why)}">⊗ 미수신</div>`;
          }
          const complete = r && r.photos != null && r.dem === true && r.gps === true;
          const partial = r && !complete && (r.photos != null || r.dem === true || r.gps === true || r.products === true || r.raw === true);
          const cls = complete ? 'complete' : partial ? 'partial' : 'empty';
          const label = r?.products ? '산출물' : '';
          const description = `${d.date} ${n}${d.kind}${r?.products ? ' · 분석 산출물 확인' : ''} · Photos ${r?.photos == null ? '미확인' : num(r.photos) + '장'} · DEM ${val(r?.dem)} · GPS ${val(r?.gps)}`;
          return `<div class="cell ${cls}${d.observer === '농업위성센터' ? ' satellite-received' : ''}" style="display:grid;place-items:center;cursor:default" role="gridcell" aria-label="${esc(description)}" title="${esc(description)}">${esc(label)}</div>`;
        })].join('');
      }).join('');
      const details = dates.map((d) => {
        const rows = d.rounds.map((r) => `<tr><td>${r.round}${esc(d.kind)}</td><td>${r.photos == null ? '미확인' : `${num(r.photos)}장`}</td><td>${val(r.dem)}</td><td>${val(r.gps)}</td></tr>`).join('');
        const note = d.observer === '농업위성센터' && ['2026-07-14', '2026-07-31'].includes(d.date) ? '1~6차 원영상 구글 드라이브 보유 (사용자 확인) · Photos 수와 DEM·GPS는 별도 확인 중' : d.note;
        return `<details><summary>${esc(d.date)} · ${esc(d.observer)} · 회차별 상세</summary><p>${esc(note)}</p>${d.observer === '농업위성센터' && SKY_ROUNDS[d.date] ? `<p>하늘사진 기록: 1~${SKY_ROUNDS[d.date]}차</p>` : ''}${d.observer === '농업위성센터' && BACKUP_NOTES[d.date] ? `<p>${esc(BACKUP_NOTES[d.date])}</p>` : ''}<table><thead><tr><th>${esc(d.kind)}</th><th>Photos</th><th>DEM</th><th>GPS</th></tr></thead><tbody>${rows}</tbody></table></details>`;
      }).join('');
      return `<section class="other-dataset"><h3>${esc(dates[0].site)} · ${esc([...new Set(dates.map((d) => d.observer))].join(' · '))}</h3><p class="mode-cap">Photos 수와 수신 내역은 아래 상세보기 · 산출물 = 분석 결과${new Set(dates.map((d) => d.observer)).size > 1 ? ' · 관측자는 날짜별 상세 참고' : ''}</p><div class="matrix" role="grid" aria-label="${esc(dates[0].site)} 날짜·회차별 자료 현황">${headings}${cells}</div><div class="legend">${dates.some(d => d.observer === '농업위성센터') ? '<span>회색 = 원영상 보유 (사용자 확인)</span>' : ''}<span>⊗ 기상 문제로 자료 미수신</span><span>그 밖의 칸은 기상 상태를 뜻하지 않음</span><span>빈 자리 = 회차 없음</span></div>${details}</section>`;
    }).join('') || (matches.length ? '' : `<p class="drone-empty">관측 날짜와 회차 수가 아직 확인되지 않았습니다.</p><div class="matrix" role="grid" aria-label="관측 날짜 및 회차 미확인"><div class="mx-h"></div>${[1,2,3,4,5,6].map(n => `<div class="mx-h">${n}차</div>`).join('')}<div class="mx-date">날짜<small>미확인</small></div>${[1,2,3,4,5,6].map(() => '<div class="cell empty" style="display:grid;place-items:center;cursor:default">미확인</div>').join('')}</div>`);
    const hash = new URLSearchParams({ cover: cover.value, observer: observer.value, site: site.value });
    $('#drone-detail-link').href = '/NBAR/site/field_observation.html';
  }
  function sites(preferred = 'all') {
    const names = [...new Set(group().map((d) => d.site))].sort();
    site.replaceChildren(new Option('전체 장소', 'all'), ...names.map((name) => new Option(name, name)));
    site.value = names.includes(preferred) ? preferred : 'all';
    site.disabled = !names.length;
    render();
  }
  cover.addEventListener('change', () => { observer.value = 'all'; sites(); });
  observer.addEventListener('change', () => sites());
  site.addEventListener('change', render);
  sites('부산 강서구 논');
}

// ---- 회차 행렬: 패널/타프 반사도 전환. 회차 구성(1~6차, 초과 칸 없음)은 두 모드가 같다 ----
const MODE_CAP = {
  panel: '패널 Photos 수는 회차 상세에서 확인 · 초록 칸은 사용자 지정 정사영상 있음 · 뷰어 등록은 별도',
  tarp: '주황 △: 처리 대상 · 방사보정 확인 여부는 회차 선택 · 초록 칸: 반사도 전체 생성 확인',
};
const SKY_ROUNDS = { '2026-07-13': 5, '2026-07-14': 6, '2026-07-31': 6, '2026-08-26': 6, '2026-08-27': 5, '2026-09-22': 6 };
const BACKUP_NOTES = { '2026-08-26': '1·3차 자료 수신 · 2·4·5·6차는 기상 문제로 자료 미수신 (사용자 확인) · 수신 여부는 다른 회차의 기상 상태를 뜻하지 않음' };
// 2026-12-17 연구실 저장 산출물 대조. 개수는 TIFF 파일 수이며 회차 전체 완결성과 품질은 별도다.
const TARP_PROCESSING = {
  '2026-06-30#1': { radiance: 7680 },
  '2026-06-30#2': { radiance: 8340, radianceRunComplete: true },
  '2026-07-16#1': { radiance: 5890, radianceRunComplete: true },
  '2026-07-16#2': { radiance: 8680, radianceRunComplete: true },
  '2026-07-16#3': { radiance: 9070, radianceRunComplete: true },
  '2026-07-31#1': { radiance: 6990, radianceRunComplete: true, saturated: true, note: '기준 영상 IMG_0645의 타프 ROI에서 일부 밴드 포화 확인. 누락 밴드는 패널 반사도로 대체할 예정이며, 적용 및 검증은 미완료.' },
  '2026-07-31#2': { radiance: 7670, radianceRunComplete: true, reflectance: 'partial', note: 'ELC TIFF 4,660개 확인. 기존 결과 오류 및 수정본 재검증 필요. 원영상 포화 픽셀 검출 · 타프 ROI 포화 여부 미확인.' },
  '2026-07-31#3': { radiance: 7310, radianceRunComplete: true, note: '원영상 포화 픽셀 검출 · 타프 ROI 포화 여부 미확인.' },
  '2026-07-31#4': { radiance: 5750, radianceRunComplete: true },
  '2026-07-31#5': { radiance: 7960, radianceRunComplete: true, note: '원영상 포화 픽셀 검출 · 타프 ROI 포화 여부 미확인.' },
  '2026-08-24#2': { radiance: 3235 },
  '2026-09-08#1': { radiance: 7110, radianceRunComplete: true },
  '2026-09-08#2': { radiance: 7370, radianceRunComplete: true, reflectance: 'partial', note: '별도 6밴드 반사도 산출물 확인. 통합 실행 중단·실패 기록, 전체 완료 미확인.' },
  '2026-09-08#3': { radiance: 7330, radianceRunComplete: true, reflectance: 'partial', note: 'ELC 적용 완료 기록과 반사도 TIFF 5,068개 확인. 회차 전체 완결성과 품질 미확인.' },
  '2026-09-08#4': { radiance: 6240, radianceRunComplete: true },
  '2026-09-21#3': { radiance: 8950, radianceRunComplete: true, note: '센서 A·B 각각 4,475개 처리 완료 기록. 물리 파장과 반사도 정확도는 별도 검증.' },
  '2026-09-21#4': { radiance: 8680, radianceRunComplete: true, note: '센서 A·B 각각 4,340개 처리 완료 기록. 물리 파장과 반사도 정확도는 별도 검증.' },
  '2026-09-23#1': { radiance: 6330, radianceRunComplete: true },
  '2026-09-23#2': { radiance: 6570, radianceRunComplete: true },
  '2026-09-23#3': { radiance: 6960, radianceRunComplete: true },
  '2026-10-07#1': { radiance: 7070, radianceRunComplete: true },
};
const TARP_STATE = { present: '타프 Photos 있음', notmade: '미생성 (확인됨)', unknown: '미확인' };
const srcLabel = (k) => (k ? ` (${+k.slice(0, 2)}/${+k.slice(2)} 기록)` : '');

function cellFor(r, mode) {
  if (r.date === '2026-08-24' && r.round === 1) return { cls: 'file-damaged', flag: false, sel: false, text: '파일 손상', label: '파일 손상 · 사용자 확인', tip: `<b>${md(r.date)} ${r.round}차 · 파일 손상</b><span>관측은 수행했으며 파일이 손상됨 · 사용자 확인. 기존 수량과 처리 상태는 과거 기록입니다.</span>` };
  if (mode === 'panel') {
    const partialRead = r.photo_label.startsWith('일부 읽기');
    return {
      cls: r.state, flag: partialRead, sel: false, tip: roundTip(r),
      text: partialRead ? '일부' : r.photos ? num(r.photos) : r.state === 'empty' ? '미확인' : '—',
      label: `패널 · ${DRONE_STATE[r.state]} · Photos ${r.photo_label} · DEM ${r.dem ? '있음' : '미발견'} · GPS ${r.gps ? '있음' : '미발견'} · 관측 ${r.time_label}`,
    };
  }
  const p = TARP_PROCESSING[`${r.date}#${r.round}`] || {};
  const finished = p.reflectance === 'complete';
  const stage = finished ? '반사도 생성 확인' : p.reflectance === 'partial' ? '방사보정 확인 · 반사도 산출물 검토 중' : p.radiance ? '방사보정 TIFF 확인 · 반사도 미확인' : '방사보정·반사도 미확인';
  return {
    cls: finished ? 'tarp-reflectance' : p.radiance ? 'tarp-radiance' : 'tarp-pending',
    flag: false, sel: false, text: finished ? '완료' : '△',
    ortho: p.ortho === true, saturated: p.saturated === true, label: stage + (p.saturated ? ' · 일부 밴드 포화' : ''), tip: tarpTip(r),
  };
}

function tarpTip(r) {
  const t = r.tarp;
  const p = TARP_PROCESSING[`${r.date}#${r.round}`] || {};
  const lines = [
    p.radiance ? `방사보정: TIFF ${num(p.radiance)}개 확인 · ${p.radianceRunComplete ? '선택한 처리 대상 완료 기록 (실패 0) · 대상 밖 영상 별도 확인' : '전체 완료 여부 미확인'}` : '방사보정: 미확인',
    p.reflectance === 'complete' ? '타프 반사도: 전체 생성 확인' : p.reflectance === 'partial' ? '타프 반사도: 산출물 확인 · 전체 완료 및 품질 미확인' : '타프 반사도: 미확인',
    p.ortho === true ? '타프 정사영상: 확인' : '타프 정사영상: 미확인',
    '대조: 2026-12-17 · 파일 존재와 반사도 정확도 검증은 별개',
    t.state === 'unknown' ? '타프 Photos: 미확인 · 기록 없음 (0개 아님)' : `타프 Photos: ${num(t.photos)}장${srcLabel(t.photos_source)}`,
  ];
  if (p.note) lines.push(p.note);
  if (t.elc_images_total) lines.push(`참고 · 타프 ELC 영상 ${num(t.elc_images_done)} / ${num(t.elc_images_total)}장${srcLabel(t.elc_source)}`);
  if (t.selection) lines.push(`타프 선정 기록 ${t.selection}개${srcLabel(t.selection_source)}`);
  if (t.note) lines.push(t.note);
  return `<b>${md(r.date)} ${r.round}차 · 타프 반사도</b>${lines.map((l) => `<span>${esc(l)}</span>`).join('')}`;
}

function renderMatrix(s, mode) {
  const byKey = new Map(s.rounds.map((r) => [`${r.date}#${r.round}`, r]));
  const cells = ['<div class="mx-h"></div>', ...[1, 2, 3, 4, 5, 6].map((n) => `<div class="mx-h">${n}차</div>`)];
  for (const date of s.dates) {
    const count = s.fixed_round_counts[date];
    cells.push(`<div class="mx-date">${md(date)}<small>${count}회차</small></div>`);
    for (let n = 1; n <= 6; n++) {
      const r = byKey.get(`${date}#${n}`);
      if (!r) { cells.push(`<div class="cell none" aria-label="${md(date)} ${n}차: 회차 없음"></div>`); continue; }
      const c = cellFor(r, mode);
      const tarpUnavailable = mode === 'tarp' && ['2026-05-10', '2026-06-30'].includes(r.date);
      const mosaics = mode === 'panel' && !tarpUnavailable ? (s.mosaics?.get(`${date}#${n}`) ?? []) : [];
      if (tarpUnavailable) { c.cls = 'tarp-unavailable'; c.label = '타프 미설치 · 타프 반사도 대상 아님'; }
      if (mode === 'panel') c.tip += mosaicTipLine(mosaics, s.mosaics);
      if (mode === 'panel' && !(r.date === '2026-08-24' && r.round === 1)) c.cls += ' has-mosaic';
      if (mode === 'panel') c.text = r.date === '2026-08-24' && r.round === 1 ? '파일 손상' : '';
      const panelOrtho = mode === 'panel' && !(r.date === '2026-08-24' && r.round === 1);
      const tarpOrtho = mode === 'tarp' && c.ortho === true;
      const cellContent = tarpUnavailable ? '<svg class="tarp-na-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6m0-6l-6 6"/></svg>' : panelOrtho || tarpOrtho ? '<svg class="ortho-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/></svg>' : esc(c.text);
      cells.push(`<button type="button" class="cell ${c.cls}" data-key="${date}#${n}" ${tarpUnavailable ? 'disabled title="타프 미설치 · 타프 반사도 대상 아님"' : ''} aria-label="${esc(`${md(date)} ${n}차 · ${c.label}${panelOrtho ? ' · 패널 정사영상 있음, 사용자 지정' : ''}${tarpOrtho ? ' · 타프 정사영상 확인' : ''}${mosaics.length ? ' · 공통 뷰어 등록, 누르면 열림' : ''}`)}">${cellContent}`
        + `${c.flag ? '<span class="flag" aria-hidden="true"></span>' : ''}${c.sel ? '<span class="sel" aria-hidden="true"></span>' : ''}${c.saturated && mode === 'tarp' ? '<span class="sat-tag" aria-hidden="true">포화</span>' : ''}${mosaics.length ? '<span class="mz" aria-hidden="true">↗</span>' : ''}</button>`);
    }
  }
  const mx = $('#matrix');
  mx.innerHTML = cells.join('');
  mx.querySelectorAll('button.cell').forEach((el) => {
    if (el.disabled) return;
    const r = byKey.get(el.dataset.key);
    const mosaics = mode === 'panel' ? (s.mosaics?.get(el.dataset.key) ?? []) : [];
    const show = () => showTip(el, cellFor(r, mode).tip + (mode === 'panel' ? mosaicTipLine(mosaics, s.mosaics) : ''));
    el.addEventListener('pointerenter', show);
    el.addEventListener('focus', show);
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('blur', hideTip);
    if (mosaics.length) el.addEventListener('click', () => { location.href = mosaicUrl(mosaics.find((o) => o.kind === 'RGB') ?? mosaics[0]); });
    else { el.classList.add('no-link'); el.addEventListener('click', show); }
  });
  const photoRows = s.rounds.map((r) => {
    const count = r.date === '2026-08-24' && r.round === 1 ? '파일 손상'
      : mode === 'tarp' && ['2026-05-10', '2026-06-30'].includes(r.date) ? '타프 미설치 · 대상 아님'
      : mode === 'panel' ? r.photo_label : r.tarp.state === 'present' ? num(r.tarp.photos) + '장' : TARP_STATE[r.tarp.state];
    return `<tr><td>${esc(r.date)} · ${r.round}차</td><td>${esc(count)}</td></tr>`;
  }).join('');
  $('#photos-details').innerHTML = `<summary>${mode === 'panel' ? '패널' : '타프'} Photos 상세보기</summary><div class="table-scroll"><table><thead><tr><th>날짜 · 회차</th><th>Photos</th></tr></thead><tbody>${photoRows}</tbody></table></div>`;
  $('#mode-cap').textContent = MODE_CAP[mode];
  $('#matrix-legend').innerHTML = (mode === 'panel' ? '<span><i style="background:var(--st-complete)"></i>패널 정사영상 있음 · 사용자 지정</span>' : '<span><i class="tarp-radiance-key"></i>주황 △ 처리 대상 · 방사보정 확인 여부는 회차 선택</span><span><i class="tarp-reflectance-key"></i>완료: 반사도 전체 생성 확인</span><span><i class="tarp-reflectance-key"></i>포화 꼬리표: 일부 밴드 포화 (완료 아님)</span><span>지도: 타프 정사영상 확인</span><span>⊗ 타프 미설치</span>')
    + (mode === 'panel' ? '<span>↗ 공통 뷰어 등록</span>' : '')
    + '<span>빈 자리 = 회차 없음</span>'
    + '<span>칸을 선택하면 Photos 등 상세 확인</span>';
}

function mosaicTipLine(list, all) {
  if (all === null) return '<span>모자이크 뷰어 목록을 읽지 못함</span>';
  if (!list.length) return '<span>모자이크 뷰어: 미등록</span>';
  const kinds = ['RGB', 'RE'].filter((k) => list.some((o) => o.kind === k)).map((k) => ({ RGB: '광학', RE: '다분광' })[k]);
  return `<span>◩ 누르면 모자이크 뷰어로 이동 (${kinds.join('·') || '모자이크'})</span>`;
}

function roundTip(r) {
  const lines = [
    `Photos ${r.photo_label}${r.additional_photos ? ` (+ 하위 ${num(r.additional_photos)})` : ''}`,
    `DEM ${r.dem ? '있음' : '미발견'} · GPS ${r.gps ? '있음' : '미발견'} · 모자이크 후보 ${r.mosaics}`,
    `관측 ${r.time_label} · ${r.time_status}`,
    `패널 보정 출처: ${r.calibration_status}`,
  ];
  if (r.rgb_start_kst && r.rgb_end_kst) lines.push(`RGB ${r.rgb_start_kst.slice(-8)} ~ ${r.rgb_end_kst.slice(-8)} · KST 가정`);
  if (r.drive?.length) lines.push(`드라이브: ${r.drive.map((d) => `${d.role} ${d.status}`).join(', ')}`);
  return `<b>${md(r.date)} ${r.round}차 · ${DRONE_STATE[r.state]}</b>${lines.map((l) => `<span>${esc(l)}</span>`).join('')}`;
}

// ---- 공통 표시 ---------------------------------------------------------------
function tile(label, value, unit, sub, cls = '', textValue = false) {
  return `<div class="tile ${cls}"><div class="label">${label}</div><div class="value${textValue ? ' text' : ''}">${value}${unit ? `<small>${unit}</small>` : ''}</div><div class="sub">${esc(sub)}</div></div>`;
}

const tip = $('#tip');
function showTip(el, htmlText) {
  tip.innerHTML = htmlText;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const y = r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}
function hideTip() { tip.hidden = true; }
addEventListener('scroll', hideTip, { passive: true });

function failCard(where, what, err) {
  console.error(what, err);
  $(where).innerHTML = `<div class="error">${esc(what)}을(를) 불러오지 못했습니다. 잠시 후 새로고침해 주세요. 0건으로 간주하지 않습니다.</div>`;
}

function renderHero() {
  const parts = [];
  const b = state.board, s = state.drone;
  if (b) {
    parts.push(`진행 중 업무 <b>${b.active}건</b>${b.overdue ? `, 기한 경과 <b>${b.overdue}건</b>` : ''}`);
    const week = b.items.filter((it) => !it.task && diffDays(today, it.date) <= 7).length;
    parts.push(`이번 주 일정 <b>${week}건</b>`);
  }
  if (s) parts.push(`부산 강서구 논 드론 관측 <b>${s.totals.rounds}회차</b> 중 3종 자료 <b>${s.totals.complete}회차</b>`);
  $('#hero-sum').innerHTML = parts.length ? parts.join(' · ') + '.' : '현황 자료를 불러오지 못했습니다.';
  const chip = (name, iso, verb, ok) => {
    if (!ok) return `<span class="chip err"><i></i>${name} · 불러오기 실패</span>`;
    const age = diffDays(new Date(iso).toISOString().slice(0, 10), today);
    return `<span class="chip ${age > STALE_DAYS ? 'stale' : ''}"><i></i>${name} · ${stamp(iso)} ${verb}${age > STALE_DAYS ? ` · ${age}일 전` : ''}</span>`;
  };
  $('#sources').innerHTML = chip('업무 게시판', b?.generated, '게시', !!b) + chip('드론 현황판', s?.published_at_iso, '발행', !!s);
}

// ---- 타임라인 ---------------------------------------------------------------
function renderTimeline() {
  const s = state.drone, b = state.board;
  const droneDates = s ? s.dates.map((d) => ({ date: d, n: s.fixed_round_counts[d] })) : [];
  const events = (b?.events ?? []).map((e) => ({ date: e.start_date ?? e.date, title: e.title, kind: EVENT_KIND[e.kind] ?? '일정' })).filter((e) => e.date);
  const all = [...droneDates.map((x) => x.date), ...events.map((x) => x.date), today];
  const first = all.reduce((a, c) => (c < a ? c : a)).slice(0, 7) + '-01';
  const lastDay = all.reduce((a, c) => (c > a ? c : a), addDays(today, 45));
  const end = addDays(addDays(lastDay.slice(0, 7) + '-01', 32).slice(0, 7) + '-01', -1);
  const span = diffDays(first, end);
  const pos = (d) => (diffDays(first, d) / span) * 100;
  const out = ['<div class="tl-axis"></div>'];
  for (let m = first; m <= end; m = addDays(m, 32).slice(0, 7) + '-01') {
    out.push(`<div class="tl-tick" style="left:${pos(m)}%"></div><div class="tl-month" style="left:${pos(addDays(m, 14))}%">${+m.slice(5, 7)}월</div>`);
  }
  out.push(`<div class="tl-today" style="left:${pos(today)}%"><span>오늘</span></div>`);
  let prev = -100, level = 0;
  for (const x of droneDates) {
    const p = pos(x.date);
    level = p - prev < 4 ? 1 - level : 0;
    prev = p;
    out.push(`<div class="tl-pin drone" style="left:${p}%;--n:${x.n};--lv:${level}" data-tip="${esc(`<b>${md(x.date)} 드론 관측</b><span>${x.n}회차</span>`)}" tabindex="0"><b>${md(x.date)}</b><i></i></div>`);
  }
  prev = -100; level = 0;
  for (const e of events) {
    const p = pos(e.date);
    level = p - prev < 6 ? 1 - level : 0;
    prev = p;
    out.push(`<div class="tl-pin event" style="left:${p}%;top:${level ? 112 : 102}px" data-tip="${esc(`<b>${md(e.date)} ${esc(e.title)}</b><span>${esc(e.kind)}</span>`)}" tabindex="0"><i></i></div>`);
  }
  const tl = $('#tl');
  tl.classList.toggle('no-events', !events.length);
  tl.innerHTML = out.join('');
  tl.querySelectorAll('[data-tip]').forEach((el) => {
    const show = () => showTip(el, el.dataset.tip);
    el.addEventListener('pointerenter', show);
    el.addEventListener('focus', show);
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('blur', hideTip);
  });
  $('#timeline-legend').innerHTML = '<span><i style="background:var(--drone);border-radius:50%"></i>부산 강서구 논 드론 관측일 (크기 = 회차 수)</span>'
    + (events.length ? '<span><i style="background:var(--accent)"></i>게시판 일정</span>' : '<span class="muted">게시판 일정 없음</span>');
}

function renderLinks() {
  const links = [
    ['board', '☑', '오늘 할 일', '업무 게시판 · 오늘', `${BOARD}#/today`],
    ['board', '▦', '달력', '업무 게시판 · 일정·마감', `${BOARD}#/calendar`],
    ['board', '≡', '전체 업무', '업무 게시판 · 진행 상태', `${BOARD}#/tasks`],
    ['board', '✉', '받은 메일', '업무 게시판 · 회신 상태', `${BOARD}#/mail`],
    ['drone', '◫', '드론 관측자료 현황판', '날짜·회차별 상세 (공개본)', DRONE],
    ['drone', '{ }', '드론 요약 자료', 'summary.json · 경로·좌표 없음', DRONE + 'summary.json'],
  ];
  $('#links').innerHTML = links.map(([k, ic, t, s, href]) => `<a class="link-card ${k}" href="${href}"><span class="ic" aria-hidden="true">${ic}</span><b>${t}</b><span>${s}</span></a>`).join('');
}

async function renderPages() {
  const { pages } = await getJson('pages.json');
  const url = (href) => (href.startsWith('/') && href !== '/drone/' ? BASE + href : href.startsWith('/') ? '.' + href : href);
  $('#pages').innerHTML = pages.filter((p) => !['/work-board/', '/drone/'].includes(p.href)).map((p) => `<a class="page-card ${esc(p.color ?? 'gray')}" href="${esc(url(p.href))}">
    <span class="ic" aria-hidden="true">${esc(p.icon ?? '→')}</span><span><b>${esc(p.title)}</b><span class="d">${esc(p.desc ?? '')}</span></span><span class="go" aria-hidden="true">→</span></a>`).join('');
}

async function renderUpdates() {
  const { entries } = await getJson('changelog.json');
  $('#updates-list').innerHTML = entries.slice(0, 6).map((e) => `<li><time datetime="${esc(e.time)}">${md(e.date)} (${esc(e.weekday)}) ${esc(e.time.slice(11))}</time>`
    + `<span class="pc ${e.pc === 'GitHub 웹' || e.pc === '이전 기록' ? 'web' : ''}">${esc(e.pc)}</span><span class="t" title="${esc(e.title)}">${esc(e.title)}</span></li>`).join('');
}

// ---- 시작 ---------------------------------------------------------------
renderLinks();
renderPages().catch((e) => { console.error(e); $('#pages').hidden = true; });
renderUpdates().catch(() => { $('#updates-list').innerHTML = '<li class="muted small">업데이트 기록이 아직 없습니다. 첫 업로드 후 1~2분 뒤 표시됩니다.</li>'; });
$('#today-date').textContent = `${today.slice(0, 4)}년 ${+today.slice(5, 7)}월 ${+today.slice(8, 10)}일 ${weekday(today)}요일`;
$('#theme-btn').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  const next = dark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('hub-theme', next); } catch (e) { /* 저장 불가해도 화면은 바뀜 */ }
});

const [board, drone] = await Promise.allSettled([loadBoard(), loadDrone()]);
if (board.status === 'fulfilled') { state.board = board.value; renderBoard(state.board); } else { failCard('#board-tiles', '업무 게시판 자료', board.reason); $('#agenda').innerHTML = ''; }
if (drone.status === 'fulfilled') { state.drone = drone.value; renderDrone(state.drone); } else { failCard('#drone-tiles', '드론 현황 요약', drone.reason); }
renderHero();
renderTimeline();



