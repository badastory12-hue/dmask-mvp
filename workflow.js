'use strict';

const scenarios = [
  { id: 'A-101', lot: 'SIM-A01', material: 'MAT-024', machine: '성형기 01', time: '09:42', shift: '09:15–10:05', risk: '높음', reason: '융착 조건이 표준 범위를 벗어난 모의 신호', produced: 9000 },
  { id: 'A-102', lot: 'SIM-B01', material: 'MAT-025', machine: '성형기 02', time: '09:18', shift: '08:55–09:40', risk: '주의', reason: '설비 운전 조건 변동이 증가한 모의 신호', produced: 8000 },
  { id: 'A-103', lot: 'SIM-C01', material: 'MAT-026', machine: '성형기 03', time: '08:56', shift: '08:20–09:10', risk: '주의', reason: '원단 교체 직후의 모의 점검 알림', produced: 7500 },
];

function createAlert(scenario) {
  return {...scenario, status: 'new', first: null, effective: null, history: []};
}

function seed() {
  return {available: true, alerts: scenarios.map(createAlert)};
}

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function countFor(value, produced) {
  requireCondition(Number.isInteger(value) && value >= 0 && value <= produced, '불량수는 생산수량 이내의 정수로 입력하세요.');
  return value;
}

function update(state, action) {
  const {id, type, role = 'production'} = action;
  const row = state.alerts.find(alert => alert.id === id);
  if (type === 'availability') return {...state, available: action.available === true};
  if (type === 'receive') {
    if (row) return state;
    const scenario = scenarios.find(item => item.id === id);
    requireCondition(scenario, '등록된 모의 경보가 없습니다.');
    return {...state, alerts: [...state.alerts, createAlert(scenario)]};
  }

  requireCondition(row, '경보를 먼저 선택하세요.');
  const qualityAction = ['verdict', 'retest', 'correct', 'release'].includes(type);
  requireCondition(qualityAction ? role === 'quality' : role === 'production', '이 작업은 선택한 담당자의 권한으로 처리할 수 없어요.');
  const note = String(action.note ?? '').trim();
  requireCondition(type === 'ack' || note, '무엇을 확인했는지, 또는 왜 이렇게 처리했는지 적어 주세요.');
  const event = {type, note, actor: role === 'quality' ? '품질 담당자' : '생산 담당자', at: new Date().toISOString()};
  const next = {...row, history: [...row.history, event]};

  switch (type) {
    case 'ack':
      requireCondition(row.status === 'new' && state.available, '지금은 이 경보를 확인할 수 없어요. 경보가 켜져 있는지, 이미 확인한 건인지 살펴봐 주세요.');
      next.status = 'acknowledged';
      break;
    case 'request':
      requireCondition(row.status === 'acknowledged', '먼저 경보를 확인하세요.');
      next.status = 'requested';
      break;
    case 'manual':
      requireCondition(!state.available, '경보가 끊긴 상황에서는 직접 점검한 결과를 여기에 남길 수 있어요.');
      break;
    case 'verdict':
      requireCondition(row.status === 'requested', '추가검사 요청을 먼저 등록하세요.');
      requireCondition(['hold', 'close'].includes(action.decision), '격리 여부를 선택하세요.');
      event.count = countFor(action.count, row.produced);
      event.decision = action.decision;
      next.first = next.effective = event.count;
      next.status = action.decision === 'hold' ? 'held' : 'closed';
      break;
    case 'retest':
      requireCondition(row.status === 'held', '격리 상태에서 재검 결과를 기록할 수 있습니다.');
      event.count = countFor(action.count, row.produced);
      break;
    case 'correct':
      requireCondition(row.first !== null, '최초 판정을 먼저 등록하세요.');
      next.effective = countFor(action.count, row.produced);
      event.change = {from: row.effective, to: next.effective};
      break;
    case 'release':
      requireCondition(row.status === 'held', '격리가 걸려 있는 로트만 해제할 수 있어요.');
      next.status = 'closed';
      break;
    default:
      throw new Error('지원하지 않는 작업입니다.');
  }
  return {...state, alerts: state.alerts.map(alert => alert.id === id ? next : alert)};
}

if (typeof module === 'object') module.exports = {seed, update};
else window.Workflow = {seed, update};
