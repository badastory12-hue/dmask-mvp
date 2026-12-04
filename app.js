'use strict';
(() => {
const {seed, update} = window.Workflow;
const key = 'dmask-risk-mvp-v1';
const statusNames = {new:'확인 전', acknowledged:'점검 중', requested:'추가검사 대기', held:'격리 중', closed:'처리 완료'};
const eventNames = {ack:'경보 확인', request:'추가검사 요청', manual:'수기 점검', verdict:'최초 판정', retest:'재검', correct:'수량 정정', release:'격리 해제'};
const byId = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let state = seed();
let persistent = true;
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && Array.isArray(saved.alerts) && saved.alerts.length) state = saved;
} catch {
  persistent = false;
}
let selected = state.alerts[0].id;

function show(message, error = false) {
  byId('notice').textContent = message;
  byId('notice').classList.toggle('error', error);
}

function dispatch(type, payload = {}) {
  try {
    const next = update(state, {type, id:selected, role:byId('role').value, ...payload});
    const duplicate = state === next;
    state = next;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      persistent = false;
    }
    render();
    const message = duplicate ? '같은 경보가 다시 들어왔어요. 앞서 남긴 기록을 그대로 확인할 수 있습니다.' : '기록에 반영했습니다.';
    show(persistent ? message : message + ' 브라우저에 저장할 수 없어 지금 열린 탭에서만 기록을 볼 수 있어요.');
    return true;
  } catch (error) {
    show(error.message, true);
    return false;
  }
}

function form(type, label, {count = false, decision = false, max} = {}) {
  return `<form data-action="${type}"><h3>${label}</h3>
    ${count ? `<label class="field">불량 수량 <input type="number" name="count" min="0" max="${max}" step="1" required></label>` : ''}
    ${decision ? '<label class="field">조치 <select name="decision"><option value="hold">격리 유지</option><option value="close">격리 없이 마감</option></select></label>' : ''}
    <label class="field">무엇을 확인했는지, 또는 왜 이렇게 처리했는지 적어 주세요.<textarea name="note" maxlength="500" required></textarea></label><button>${({request:'추가검사 요청하기',manual:'수기 점검 저장',verdict:'첫 검사 결과 저장',retest:'재검사 결과 저장',correct:'바꾼 수량 저장',release:'격리 해제하기'})[type]}</button></form>`;
}

function roleActions(row) {
  const count = {count:true, max:row.produced};
  if (byId('role').value === 'production') {
    return [
      row.status === 'new' && state.available ? '<button data-ack>경보 확인</button>' : '',
      row.status === 'acknowledged' ? form('request', '점검 결과를 적고 추가검사를 요청하세요') : '',
      !state.available ? form('manual', '직접 점검한 결과를 적어 주세요') : ''
    ].join('') || '<p>지금까지 남긴 요청과 처리 내용은 아래 기록에서 볼 수 있어요.</p>';
  }
  if (row.status === 'requested') return form('verdict', '첫 검사 결과를 기록하세요', {...count, decision:true});
  if (row.status === 'held') return form('retest', '다시 검사한 결과를 기록하세요', count) + form('release', '격리를 풀 수 있는지 확인하세요') + form('correct', '첫 검사에서 집계한 불량 수량을 고치세요', count);
  if (row.first !== null) return form('correct', '첫 검사에서 집계한 불량 수량을 고치세요', count);
  return '<p>생산 담당자가 추가검사를 요청하면 여기에서 검사 결과를 입력할 수 있어요.</p>';
}

function render() {
  const ordered = [...state.alerts].sort((a,b) => Number(b.status === 'new') - Number(a.status === 'new') || Number(b.risk === '높음') - Number(a.risk === '높음') || b.time.localeCompare(a.time));
  byId('summary').innerHTML = [['확인 전','new'], ['추가검사 대기','requested'], ['격리 중','held']].map(([label,value]) => `<div class="metric"><span>${label}</span><strong>${ordered.filter(item=>item.status===value).length}</strong></div>`).join('');
  byId('alert-count').textContent = ordered.length + '건';
  byId('availability').textContent = state.available ? '경보가 끊긴 상황 연습' : '모의 경보 다시 켜기';
  byId('list').innerHTML = ordered.map(row => `<button class="alert" data-id="${row.id}" aria-pressed="${selected===row.id}"><span class="line"><strong>${row.lot}</strong><span class="pill ${row.risk==='높음'?'high':''}">${row.risk}</span></span><span class="line muted"><span>${row.machine} · ${row.time}</span><span>${statusNames[row.status]}</span></span></button>`).join('');
  const row = state.alerts.find(item=>item.id===selected);
  const history = row.history.map(event => {
    const amount = event.change ? ` · ${event.change.from} → ${event.change.to}개` : event.count !== undefined ? ` · 불량 ${event.count}개` : '';
    return `<li><strong>${eventNames[event.type]}</strong><time datetime="${event.at}">${new Date(event.at).toLocaleString('ko-KR')}</time><div class="muted">${event.actor}${amount}</div>${escapeHtml(event.note)}</li>`;
  }).join('');
  byId('detail').innerHTML = `<div class="block"><h2>로트 상세 <span class="pill" data-status="${row.status}">${statusNames[row.status]}</span></h2>
    ${!state.available ? '<p class="reason">지금은 경보를 받을 수 없어요. 평소 검사 절차대로 확인하고, 직접 점검한 결과를 아래에 남겨 주세요.</p>' : ''}
    <dl class="facts"><div><dt>생산 로트</dt><dd>${row.lot}</dd></div><div><dt>원단 로트</dt><dd>${row.material}</dd></div><div><dt>설비</dt><dd>${row.machine}</dd></div><div><dt>작업 시간</dt><dd>${row.shift}</dd></div><div><dt>모의 생산량</dt><dd>${row.produced.toLocaleString('ko-KR')}개</dd></div><div><dt>경보 ID</dt><dd>${row.id}</dd></div></dl><p class="reason">${row.reason}</p></div>
    <div class="block"><h2>점검과 품질 판정</h2>
    ${row.first === null ? '' : `<p>최초 판정 불량 ${row.first}개 · 현재 집계 ${row.effective}개</p>`}
    ${roleActions(row)}</div><div class="block"><h2>지금까지 한 일</h2>${history ? `<ol class="history">${history}</ol>` : '<p>아직 남긴 기록이 없어요.</p>'}</div>`;
}

byId('role').addEventListener('change', () => {render(); show('선택한 담당자가 할 수 있는 일이 화면에 표시됩니다.');});
byId('availability').addEventListener('click', () => dispatch('availability', {available:!state.available}));
byId('receive').addEventListener('click', () => dispatch('receive'));
byId('list').addEventListener('click', event => {
  const button = event.target.closest('[data-id]');
  if (!button) return;
  selected = button.dataset.id;
  render();
  byId('list').querySelector('[aria-pressed=true]').focus();
});
byId('detail').addEventListener('click', event => {
  if (event.target.closest('[data-ack]')) dispatch('ack');
});
byId('detail').addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(event.target);
  const count = fields.get('count');
  dispatch(event.target.dataset.action, {note:fields.get('note'), decision:fields.get('decision'), count:count === null || count === '' ? null : Number(count)});
});
render();
if (!persistent) show('브라우저 저장소에 접근할 수 없어 현재 탭에서 시연합니다.');
})();
