import { state, cfg, LAYOUTS, saveAutoState } from './state.js';
import { getLayoutRows, applyAlgo } from './layout.js';
import { toast, customConfirm } from './ui.js';
import { cleanId } from './io.js';

export function renderSeats() {
  fillSeats(document.getElementById('seats-container'), state.seats);
  fitToWorkspace();
}

function fillSeats(container, seats) {
  container.innerHTML = '';

  if (seats.length === 0) {
    container.innerHTML = '<div style="padding:40px;color:#9ca3af;text-align:center;">학생 명단을 등록하고<br>자리 배치를 실행하세요.</div>';
    return;
  }

  const cols = cfg.colCount;
  const rowPattern = getLayoutRows(cfg.layoutType);
  const colGroups = {};

  for (const seat of seats) {
    if (!colGroups[seat.colIdx]) colGroups[seat.colIdx] = [];
    colGroups[seat.colIdx].push(seat);
  }

  let globalGroupCounter = 1;

  for (let c = 0; c < cols; c++) {
    const colSeats = colGroups[c] || [];
    const colDiv = document.createElement('div');
    colDiv.className = 'col-group';

    let slotI = 0;
    while (slotI < colSeats.length) {
      const blockDiv = document.createElement('div');
      blockDiv.style.cssText = 'display:flex; flex-direction:column; gap:2px;';

      if (cfg.layoutType === 'group' || cfg.layoutType === 'group6') {
        const blockSeats = colSeats.slice(slotI, slotI + rowPattern.reduce((a, r) => a + r.length, 0));
        const hasValidSeat = blockSeats.some(s => !s.isGhost);
        const gLabel = document.createElement('div');
        gLabel.className = 'group-label';
        if (hasValidSeat) {
          gLabel.textContent = `${globalGroupCounter}모둠`;
          globalGroupCounter++;
        } else {
          gLabel.innerHTML = '&nbsp;';
          gLabel.style.visibility = 'hidden';
        }
        blockDiv.appendChild(gLabel);
      }

      for (const rowCells of rowPattern) {
        if (slotI >= colSeats.length) break;
        const rowDiv = document.createElement('div');
        rowDiv.style.cssText = 'display:flex; gap:2px;';
        for (let ci = 0; ci < rowCells.length; ci++) {
          const seat = colSeats[slotI++];
          if (!seat) break;
          rowDiv.appendChild(createSeatEl(seat));
        }
        blockDiv.appendChild(rowDiv);
        if (slotI >= colSeats.length) break;
      }

      colDiv.appendChild(blockDiv);
    }
    container.appendChild(colDiv);
  }

  if (state.teacherView) {
    const colGroupsArray = [...container.querySelectorAll('.col-group')];
    colGroupsArray.reverse().forEach(c => {
      const blocks = [...c.children];

      blocks.reverse().forEach(block => {
        const gLabel = block.querySelector('.group-label');
        if (gLabel) block.removeChild(gLabel);

        const rows = [...block.children];
        rows.reverse().forEach(r => {
          const rSeats = [...r.children];
          rSeats.reverse().forEach(s => r.appendChild(s));
          block.appendChild(r);
        });

        if (gLabel) {
          gLabel.style.marginTop = '4px';
          gLabel.style.marginBottom = '0';
          block.appendChild(gLabel);
        }
      });

      c.innerHTML = '';
      blocks.forEach(b => c.appendChild(b));
      container.appendChild(c);
    });
  }

}

export function createSeatEl(seat) {
  const el = document.createElement('div');
  el.dataset.id = seat.id;

  let cls = 'seat';
  if (seat.isGhost) cls += ' ghost';
  else if (seat.excluded) cls += ' excluded';
  else {
    cls += seat.student ? ' desk occupied' : ' desk'; // 책상·의자 그림
  }
  if (seat.isLocked && !seat.isGhost && !seat.excluded) cls += ' locked';

  if (seat.student) {
    if (seat.student.gender === '남') cls += ' male';
    else if (seat.student.gender === '여') cls += ' female';
  }

  el.className = cls;

  if (seat.isGhost) {
    el.innerHTML = '';
  } else if (seat.excluded) {
    el.innerHTML = '<span class="seat-empty-mark" style="font-size:16px;color:#fca5a5;">✕</span>';
  } else if (seat.student) {
    for (const key of ['id', 'name']) {
      const span = document.createElement('span');
      span.className = 'seat-' + key;
      span.textContent = seat.student[key];
      el.appendChild(span);
    }
  }

  el.addEventListener('click', () => onSeatClick(seat.id));
  el.addEventListener('contextmenu', (e) => onSeatRightClick(seat.id, e));
  el.addEventListener('pointerdown', (e) => onSeatPointerDown(seat.id, e));
  return el;
}

function swapSeats(srcId, dstId) {
  if (!srcId || !dstId || srcId === dstId) return false;
  const src = state.seats.find(s => s.id === srcId);
  const dst = state.seats.find(s => s.id === dstId);
  if (!src || !dst || src.isGhost || dst.isGhost) return false;

  if (src.isLocked || dst.isLocked) {
    toast('잠긴 자리는 교환할 수 없습니다.', true);
    renderSeats();
    return false;
  }

  [src.student, dst.student] = [dst.student, src.student];
  if (dst.student) dst.excluded = false;
  if (src.student) src.excluded = false;
  src.isLocked = false; dst.isLocked = false;
  src.fixedFor = null; dst.fixedFor = null;

  renderSeats();
  updateBadge();
  saveAutoState();
  return true;
}

// 책상을 한 번 누르면 자물쇠, 한 번 더 누르면 풀림. 빈자리는 '사용 안 함'을 켜고 끔
function onSeatClick(id) {
  if (dragJustEnded) return;
  const seat = state.seats.find(s => s.id === id);
  if (!seat || seat.isGhost) return;
  if (seat.student) {
    seat.isLocked = !seat.isLocked;
    seat.fixedFor = seat.isLocked ? seat.student.id : null;
  } else {
    seat.excluded = !seat.excluded;
    updateBadge();
  }
  renderSeats();
  saveAutoState();
}

function onSeatRightClick(id, e) {
  e.preventDefault();
  const seat = state.seats.find(s => s.id === id);
  if (!seat || seat.isGhost) return;
  state.ctxTarget = seat;
  openContextMenu(seat, e.currentTarget);
}

// ── 드래그: 카드를 들어 올려 다른 책상에 놓으면 서로 바뀜 (마우스·손가락 같이 씀) ──
let drag = null;
let dragJustEnded = false;
const seatElById = (id) => document.querySelector(`#board-area .seat[data-id="${id}"]`);

function onSeatPointerDown(id, e) {
  if (e.button !== 0 || drag) return;
  const seat = state.seats.find(s => s.id === id);
  if (!seat || seat.isGhost || seat.excluded) return;
  drag = { id, seat, el: e.currentTarget, x0: e.clientX, y0: e.clientY, moved: false, card: null, over: null, tilt: 0 };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
  window.addEventListener('pointercancel', onDragEnd);
}

function onDragMove(e) {
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    drag.moved = true;
    if (drag.seat.isLocked) { toast('잠긴 자리는 이동할 수 없습니다.', true); return; }
    liftCard(e);
  }
  if (!drag.card) return;
  e.preventDefault();

  // 손을 따라 움직이고, 옆으로 끌면 그쪽으로 살짝 기울어짐
  drag.card.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px)`;
  drag.tilt = Math.max(-10, Math.min(10, drag.tilt * 0.7 + (e.clientX - drag.lastX) * 0.6));
  drag.lastX = e.clientX;
  drag.card.style.setProperty('--tilt', `${drag.tilt}deg`);
  clearTimeout(drag.still);
  drag.still = setTimeout(() => { if (drag?.card) { drag.tilt = 0; drag.card.style.setProperty('--tilt', '0deg'); } }, 90);

  // 손 아래 책상은 자리를 내주듯 살짝 작아짐
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('#board-area .seat:not(.ghost)');
  const over = under && under !== drag.el ? under : null;
  if (over !== drag.over) {
    drag.over?.classList.remove('over');
    over?.classList.add('over');
    drag.over = over;
  }
}

function liftCard(e) {
  const r = drag.el.getBoundingClientRect();
  const inner = drag.el.cloneNode(true);
  inner.style.zoom = r.width / drag.el.offsetWidth || 1; // 좌석표 확대 비율 그대로
  drag.card = document.createElement('div');
  drag.card.className = 'drag-card';
  drag.card.appendChild(inner);
  document.body.appendChild(drag.card);
  drag.dx = e.clientX - r.left;
  drag.dy = e.clientY - r.top;
  drag.lastX = e.clientX;
  drag.el.classList.add('lifting');
  document.body.classList.add('seat-dragging');
  requestAnimationFrame(() => drag?.card?.classList.add('up'));
}

function onDragEnd(e) {
  const { id, el, card, over, moved, tilt } = drag;
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  window.removeEventListener('pointercancel', onDragEnd);
  clearTimeout(drag.still);
  drag = null;
  document.body.classList.remove('seat-dragging');
  if (moved) { dragJustEnded = true; setTimeout(() => { dragJustEnded = false; }, 0); }
  if (!card) return;

  const cardFrom = card.firstChild.getBoundingClientRect();
  const otherFrom = over?.getBoundingClientRect();
  card.remove();
  over?.classList.remove('over');
  el.classList.remove('lifting');
  const dstId = e.type === 'pointerup' ? over?.dataset.id : null;
  if (dstId && swapSeats(id, dstId)) {
    landCard(seatElById(dstId), cardFrom, `scale(1.08) rotate(${tilt}deg)`);
    landCard(seatElById(id), otherFrom, '');
  } else {
    landCard(seatElById(id), cardFrom, `scale(1.08) rotate(${tilt}deg)`); // 놓을 곳이 없으면 제자리로
  }
}

// 카드가 있던 곳에서 새 자리로 미끄러져 내려앉는 움직임
function landCard(el, from, lift) {
  if (!el || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = el.getBoundingClientRect();
  const z = to.width / el.offsetWidth || 1; // 좌석표가 확대돼 있으면 움직임도 같이 커지므로 나눠 줌
  const dx = (from.left + from.width / 2 - to.left - to.width / 2) / z;
  const dy = (from.top + from.height / 2 - to.top - to.height / 2) / z;
  el.style.zIndex = 30;
  el.animate([
    { transform: `translate(${dx}px, ${dy}px) ${lift}`, ...(lift && { filter: 'drop-shadow(0 14px 12px #3e241059)' }) },
    { transform: 'none' },
  ], { duration: 340, easing: 'cubic-bezier(.2, 1.25, .4, 1)' }).onfinish = () => { el.style.zIndex = ''; };
}

function openContextMenu(seat, seatEl) {
  const menu = document.getElementById('ctx-menu');
  const itemsEl = document.getElementById('ctx-items');
  itemsEl.innerHTML = '';

  if (seat.fixedFor) {
    const btn = document.createElement('div');
    btn.className = 'ctx-item danger';
    btn.textContent = '고정 해제';
    btn.onclick = () => { seat.fixedFor = null; seat.isLocked = false; closeCtx(); renderSeats(); };
    itemsEl.appendChild(btn);
    itemsEl.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' }));
  }

  const lbl = document.createElement('div');
  lbl.className = 'ctx-head';
  lbl.textContent = '고정석으로 지정할 학생';
  itemsEl.appendChild(lbl);

  const sl = document.createElement('div');
  sl.className = 'ctx-grid';
  state.students.forEach(st => {
    const btn = document.createElement('div');
    btn.className = 'ctx-item';
    btn.append(
      Object.assign(document.createElement('span'), { className: 'ctx-badge', textContent: cleanId(st.id) }),
      Object.assign(document.createElement('span'), { className: 'ctx-name', textContent: st.name })
    );
    btn.onclick = () => {
      seat.fixedFor = st.id;
      seat.isLocked = false;
      toast(`${st.name}의 고정석이 지정되었습니다.`);
      closeCtx();
      renderSeats();
    };
    sl.appendChild(btn);
  });
  itemsEl.appendChild(sl);
  menu.classList.add('open');
  menu.scrollTop = 0;
  spotlightSeat(seatEl);
  setTimeout(() => document.addEventListener('click', closeCtx, { once: true }), 10);
}

let spotSeatEl = null;

// 메뉴는 늘 누른 책상의 오른쪽 아래 꼭짓점에서 펼쳐짐.
// 오른쪽에 들어갈 자리가 없으면 왼쪽 아래 꼭짓점에서, 아래가 모자라면 화면 안으로 올려 줌
function placeCtx() {
  const menu = document.getElementById('ctx-menu');
  const r = spotSeatEl.getBoundingClientRect();
  const padding = 4;
  const GAP = padding + 6, M = 8, w = menu.offsetWidth;
  menu.style.maxHeight = '';
  let h = menu.offsetHeight;
  const fitsRight = r.right + GAP + w <= innerWidth - M;
  const toLeft = !fitsRight && r.left - GAP - w >= M;
  const ax = toLeft ? r.left - GAP : r.right + GAP;
  let ay = r.bottom + GAP;
  let top = Math.max(M, Math.min(ay, innerHeight - h - M));
  if (!fitsRight && !toLeft) {
    // 휴대폰처럼 옆에 자리가 없으면 책상 아래에, 아래가 모자라면 더 넓은 위쪽에 펼치고 넘치는 만큼은 메뉴 안에서 스크롤
    const below = innerHeight - M - ay, above = r.top - GAP - M;
    if (h > below && above > below) { ay = r.top - GAP; h = Math.min(h, above); top = ay - h; }
    else { h = Math.min(h, below); top = ay; }
    menu.style.maxHeight = `${h}px`;
  }
  const left = Math.max(M, Math.min(toLeft ? ax - w : ax, innerWidth - w - M));
  Object.assign(menu.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${ax - left}px ${ay - top}px` });
  // 누른 책상만 밝게 비추고 나머지는 어둡게
  Object.assign(document.getElementById('ctx-spot').style, {
    left: `${r.left - padding}px`, top: `${r.top - padding}px`,
    width: `${r.width + 2 * padding}px`, height: `${r.height + 2 * padding}px`,
  });
}

function spotlightSeat(seatEl) {
  spotSeatEl = seatEl;
  // 마우스를 올렸을 때의 움직임을 해제한 뒤 실제 책상 위치를 잰다.
  seatEl.classList.add('ctx-target');
  placeCtx();
  const dim = document.getElementById('ctx-dim');
  dim.oncontextmenu = (e) => { e.preventDefault(); closeCtx(); };
  dim.classList.add('open');
}

export function closeCtx() {
  spotSeatEl?.classList.remove('ctx-target');
  spotSeatEl = null;
  document.getElementById('ctx-menu')?.classList.remove('open');
  document.getElementById('ctx-dim')?.classList.remove('open');
}

export function executeArrangement() {
  if (state.students.length === 0) {
    toast('먼저 학생 명단을 불러와 주세요.', true, document.getElementById('btn-open-list'));
    return;
  }

  if (document.getElementById('countdown-overlay').open) return;
  const seats = state.seats.map(seat => ({ ...seat }));
  const availSeats = seats.filter(s => !s.isGhost && !s.excluded);
  const lockedSeats = availSeats.filter(s => s.fixedFor);
  const freeSeats = availSeats.filter(s => !s.fixedFor);

  lockedSeats.forEach(seat => { seat.student = state.students.find(s => s.id === seat.fixedFor) || null; });
  const lockedIds = new Set(lockedSeats.map(s => s.fixedFor));
  let freeStudents = state.students.filter(s => !lockedIds.has(s.id));
  freeStudents = applyAlgo(freeStudents, cfg.algo, freeSeats);

  let assignTargetSeats = [...freeSeats];
  const layoutVal = document.getElementById('layout-type').value;
  if (cfg.algo === 'idAsc') {
    if (layoutVal === 'single') {
      assignTargetSeats.sort((a, b) => {
        if (a.colIdx !== b.colIdx) return a.colIdx - b.colIdx;
        return a.rowIdx - b.rowIdx;
      });
    } else {
      assignTargetSeats.sort((a, b) => {
        if (a.colIdx !== b.colIdx) return a.colIdx - b.colIdx;
        if (a.groupIdx !== b.groupIdx) return a.groupIdx - b.groupIdx;
        if (a.rowIdx !== b.rowIdx) return a.rowIdx - b.rowIdx;
        return a.orderIdx - b.orderIdx;
      });
    }
  }

  assignTargetSeats.forEach((seat, i) => { seat.student = freeStudents[i] || null; seat.isLocked = false; });
  seats.filter(s => s.isGhost || s.excluded).forEach(s => s.student = null);

  const useCountdown = document.getElementById('countdown-opt').checked;
  if (useCountdown) {
    startArrangeCountdown(seats);
  } else {
    state.seats = seats;
    renderSeats();
    saveAutoState();
  }
  if (window.matchMedia('(max-width: 960px)').matches) {
    document.getElementById('main').scrollIntoView({ block: 'start' });
  }
}

// 캉캉 후렴의 박 시각(초). css/cancan.mp3에서 librosa로 박을 찾고 실제 음 시작에 맞췄다.
// 연주 템포가 조금씩 흔들려서 일정한 간격 대신 이 표를 쓴다. 음원을 바꾸면 다시 뽑아야 한다.
// 2/4박자라 짝수 번째가 '쿵'(마디 첫 박, 저음이 셈), 홀수 번째가 '짝'이다.
// 16마디가 8마디씩 두 구절이고, 맨 끝 값은 마지막 화음이다.
const BEATS = [
  0.052, 0.374, 0.691, 0.998, 1.300, 1.637, 1.968, 2.258, 2.566, 2.891, 3.210,
  3.512, 3.820, 4.122, 4.423, 4.719, 5.050, 5.393, 5.712, 5.997, 6.310, 6.641,
  6.960, 7.262, 7.570, 7.895, 8.214, 8.510, 8.818, 9.108, 9.416, 9.752, 10.083
];
const BARS = 16;
const FINALE = BEATS[BARS * 2];
const DOWN = new Set(BEATS.filter((_, i) => i % 2 === 0));
// 화면이 소리보다 늦어 보이면 +, 빨라 보이면 - 쪽으로 조절한다(초).
const NUDGE = 0;
const COLORS = ['#ff93b6', '#ffd875', '#93eac8', '#a3cfff', '#ffffff', '#d3a6ff'];

// 0..n-1(n은 2의 거듭제곱)을 비트를 뒤집은 차례로 늘어놓는다. 앞에서 몇 개를 골라도 고르게 흩어진다.
function spread(n) {
  const rev = x => {
    let r = 0;
    for (let m = 1; m < n; m <<= 1, x >>= 1) r = r << 1 | x & 1;
    return r;
  };
  return [...Array(n).keys()].sort((a, b) => rev(a) - rev(b));
}

// from번째 박부터 bars마디 안에서 학생 count명이 나올 시각을 고른다.
// 쿵 → 짝 → 반 박 순서로 채우고 같은 종류 안에서는 고르게 흩어 고르므로,
// 24명이면 '쿵 · 쿵 짝', 32명이면 모든 박, 그보다 많으면 '쿵 짝짝' 같은 일정한 무늬가 된다.
function pickBeats(count, from, bars) {
  const order = spread(bars);
  const slots = [
    ...order.map(b => BEATS[from + 2 * b]),
    // 짝은 한 마디씩 밀어 고른다. 그래야 구절 첫 '쾅' 뒤의 쉼표가 맨 나중에 채워진다.
    ...order.map(b => BEATS[from + 2 * ((b + 1) % bars) + 1]),
    // 반 박은 구절 끝, 다음 구절로 넘어가는 자리부터 채운다.
    ...spread(bars * 2).map(j => {
      const k = from + bars * 2 - 1 - j;
      return (BEATS[k] + BEATS[k + 1]) / 2;
    })
  ];
  return Array.from({ length: count }, (_, i) => slots[i % slots.length]).sort((a, b) => a - b);
}

// 처음 들어올 때 캉캉 음원을 통째로 받아 브라우저 보관함(Cache Storage)에 넣고,
// 다음부터는 보관함에서 꺼내 쓴다. 그래서 START를 누를 때 인터넷을 기다리지 않는다.
// 음원 파일을 바꾸면 v1 숫자를 올려야 새로 받는다.
// 자리 공개 음악 소리: 누를 때마다 켬 ↔ 끔. 고른 상태는 다음에 열어도 그대로다.
const SOUND_KEY = 'seat-sound-level';
const SOUND_LEVELS = [{ volume: 0, label: '소리 끔' }, { volume: 1, label: '소리 켬' }];
function setSoundLevel(level) {
  const btn = document.getElementById('sound-btn');
  const { volume, label } = SOUND_LEVELS[level];
  document.getElementById('countdown-music').volume = volume;
  btn.dataset.level = level;
  btn.title = `${label} (누르면 바뀜)`;
  btn.setAttribute('aria-label', `자리 공개 음악 ${label}`);
  localStorage.setItem(SOUND_KEY, level);
}
export function initSoundButton() {
  const saved = Number(localStorage.getItem(SOUND_KEY) ?? 1);
  setSoundLevel(SOUND_LEVELS[saved] ? saved : 1);
}
export function cycleSound() {
  setSoundLevel(document.getElementById('sound-btn').dataset.level === '0' ? 1 : 0);
}

const MUSIC_CACHE = 'seat-music-v1';
export async function preloadSeatMusic() {
  const music = document.getElementById('countdown-music');
  const url = music.getAttribute('src');
  try {
    const cache = await caches.open(MUSIC_CACHE);
    if (!await cache.match(url)) await cache.add(url);
    const blob = await (await cache.match(url)).blob();
    // 공연 중에 소리를 바꿔 끼우면 끊기므로 그때는 원래 주소로 둔다.
    if (!document.getElementById('countdown-overlay').open) music.src = URL.createObjectURL(blob);
    for (const key of await caches.keys()) {
      if (key.startsWith('seat-music-') && key !== MUSIC_CACHE) caches.delete(key);
    }
  } catch (err) {
    // file://로 여는 EXE처럼 보관함을 못 쓰면 <audio>가 직접 미리 받는다.
    console.warn('음원 미리 받기', err);
    music.preload = 'auto';
  }
}

// Musopen 공개 녹음에서 후렴과 종지를 편집하고 저음과 잔향을 보강했다.
// https://commons.wikimedia.org/wiki/File:Offenbach_-_Orpheus_in_the_Underworld_-_Overture,_Can_Can_section.ogg
// 소리가 실제로 나기 시작한 순간을 0초로 삼는 음악 시계를 돌려준다.
function playSeatMusic() {
  const music = document.getElementById('countdown-music');
  let anchor = null;
  music.currentTime = 0;
  music.play().then(() => { anchor = performance.now() - music.currentTime * 1000; }).catch(err => {
    if (err.name !== 'AbortError') console.warn('카운트다운 오디오', err);
    anchor = performance.now();
  });
  // 음원이 늦게 오면 2초 뒤 화면부터 시작하고, 소리가 나면 그 시각으로 다시 맞춘다.
  setTimeout(() => { anchor ??= performance.now(); }, 2000);
  return {
    now: () => anchor === null ? -1
      : (music.paused ? (performance.now() - anchor) / 1000 : music.currentTime) + NUDGE,
    stop: () => music.pause()
  };
}

const center = el => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2, r.width];
};

// 한 점에서 색 알갱이가 사방으로 터진다.
function burst(layer, x, y, count, reach) {
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('i');
    dot.className = 'burst';
    dot.style.cssText = `left:${x}px;top:${y}px;color:${COLORS[i % COLORS.length]}`;
    layer.appendChild(dot);
    const a = (i + Math.random() * .6) / count * 2 * Math.PI;
    const d = reach * (.6 + Math.random() * .5);
    dot.animate([
      { transform: 'scale(1.4)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }
    ], { duration: 560, easing: 'cubic-bezier(.15,.8,.3,1)' }).onfinish = () => dot.remove();
  }
}

// 별이 숫자에서 책상까지 일직선으로 점점 빨라지며 날아가 박 순간에 꽂힌다(초).
const FLY = .16;
const HIT = .12; // 꽂힌 뒤 터지며 사라지는 시간

function sendSpark(number, desk) {
  const from = number.getBoundingClientRect();
  const to = desk.getBoundingClientRect();
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.bottom - to.top - to.height / 2;
  const spark = document.createElement('span');
  spark.className = 'seat-spark';
  spark.textContent = '♥︎'; // 그림 글자(이모지)가 아닌 보통 글자로 그려 색을 입힌다
  spark.style.left = `${to.left + to.width / 2}px`;
  spark.style.top = `${to.top + to.height / 2}px`;
  document.getElementById('countdown-overlay').appendChild(spark);
  spark.animate([
    { transform: `translate(${x}px,${y}px) scale(.8)`, easing: 'cubic-bezier(.7,0,1,.5)' },
    { transform: 'translate(0px,0px) scale(1.4)', opacity: 1, offset: FLY / (FLY + HIT), easing: 'ease-out' },
    { transform: 'translate(0px,0px) scale(3)', opacity: 0 }
  ], { duration: (FLY + HIT) * 1000 }).onfinish = () => spark.remove();
}

function startArrangeCountdown(seats) {
  const dialog = document.getElementById('countdown-overlay');
  const grid = document.getElementById('seats-container');
  const wrap = document.getElementById('seats-wrap');
  const number = document.getElementById('countdown-num-text');
  const lights = dialog.querySelector('.stage-lights');
  const bars = [...document.querySelectorAll('.show-wave i')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 모든 연출은 음악 시계의 시각(초)에 묶어 두고 화면을 그릴 때마다 지난 것을 실행한다.
  const events = [];
  const at = (t, fn) => events.push({ t, fn });

  // 실제 좌석표에 미리 그리되 완료 전까지 저장된 배치는 바꾸지 않는다.
  fillSeats(grid, seats);
  grid.classList.add('show-stage');
  fitToWorkspace();
  number.textContent = '10';
  // 조명은 왼쪽 메뉴를 빼고 오른쪽 화면 위에만 비춘다.
  const main = document.getElementById('main').getBoundingClientRect();
  lights.style.left = `${main.left}px`;
  lights.style.width = `${main.width}px`;
  dialog.showModal();
  const desks = [...grid.querySelectorAll('.desk.occupied')];
  desks.forEach(el => el.classList.add('waiting'));
  const music = playSeatMusic();
  let frame;
  const cleanup = () => {
    cancelAnimationFrame(frame);
    dialog.onclick = dialog.oncancel = null;
    dialog.close();
    grid.classList.remove('show-stage');
    dialog.classList.remove('finale');
    lights.classList.remove('on');
    dialog.querySelector('.confetti').replaceChildren();
    dialog.querySelectorAll('.seat-spark, .burst').forEach(el => el.remove());
    renderSeats();
  };
  dialog.onclick = dialog.oncancel = e => {
    e.preventDefault();
    music.stop();
    cleanup();
    toast('자리 배치를 취소했습니다.');
  };

  // 고른 박 시각을 앞자리부터 차례로 나눠 준다. 박이 모자라면 한 박에 여러 명이 함께 나온다.
  function reveal(group, times) {
    group.forEach((el, i) => {
      const t = times[i];
      if (!reduced && t > FLY) at(t - FLY, () => sendSpark(number, el));
      at(t, () => {
        el.classList.remove('waiting');
        if (reduced) return;
        el.classList.add('landed');
        const [x, y, w] = center(el);
        const down = DOWN.has(t);
        burst(dialog, x, y, down ? 12 : 7, w * (down ? .9 : .6));
      });
    });
  }
  if (cfg.layoutType === 'pair') {
    const first = [], second = [];
    // 각 행이 한 쌍이다. 제외석, 빈자리와 짝이 된 학생도 전반에 공개한다.
    for (const row of new Set(desks.map(el => el.parentElement))) {
      const pair = [...row.querySelectorAll('.desk.occupied')];
      if (Math.random() < .5) pair.reverse();
      first.push(pair[0]);
      if (pair[1]) second.push(pair[1]);
    }
    reveal(first, pickBeats(first.length, 0, BARS / 2));
    reveal(second, pickBeats(second.length, BARS, BARS / 2));
  } else {
    const wave = desks.map(el => {
      const r = el.getBoundingClientRect();
      return { el, order: r.top + r.left * .64 };
    }).sort((a, b) => a.order - b.order);
    reveal(wave.map(item => item.el), pickBeats(wave.length, 0, BARS));
  }

  // 박마다 소리 막대와 숫자가 쿵(크게)·짝(작게)으로 튄다. 숫자는 쿵에서만 넘어간다.
  // 조명도 첫 박에 맞춰 흔들기 시작해 4박마다 한 번 왕복한다.
  at(BEATS[0], () => lights.classList.add('on'));
  let shown = 10;
  BEATS.slice(0, BARS * 2).forEach((t, i) => at(t, () => {
    const down = i % 2 === 0;
    const n = 10 - Math.floor(t);
    if (down && n !== shown) {
      shown = n;
      number.textContent = n;
    }
    if (reduced) return;
    bars.forEach(bar => bar.animate(
      { transform: [`scaleY(${down ? 1.25 : .7})`, 'scaleY(.25)'] },
      { duration: 260, easing: 'ease-out' }));
    number.animate({ transform: [`scale(${down ? 1.2 : 1.08})`, 'none'] }, { duration: 240, easing: 'ease-out' });
    if (down) number.animate(
      { opacity: [.95, 0], transform: ['none', 'scale(1.4)'] },
      { duration: 500, easing: 'ease-out', pseudoElement: '::before' });
  }));

  at(FINALE, () => {
    state.seats = seats;
    saveAutoState();
    dialog.classList.add('finale');
    number.textContent = '배치 완료!';
    dialog.onclick = dialog.oncancel = cleanup;
    if (reduced) return;
    number.animate([
      { transform: 'scale(.4)' }, { transform: 'scale(1.25)', offset: .4 }, { transform: 'scale(1)' }
    ], { duration: 500, easing: 'ease-out' });
    // 모든 책상이 왼쪽 위부터 파도처럼 한 번씩 뛰어오른다.
    const g = grid.getBoundingClientRect();
    desks.forEach(el => {
      const [x, y] = center(el);
      el.animate([
        { transform: 'none' }, { transform: 'translateY(-12px) scale(1.07)', offset: .4 }, { transform: 'none' }
      ], { duration: 420, delay: (x - g.left + y - g.top) * .3, easing: 'ease-out' });
    });
    const confetti = dialog.querySelector('.confetti');
    for (let i = 0; i < 110; i++) {
      const piece = document.createElement('i');
      piece.style.background = COLORS[i % COLORS.length];
      piece.style.left = Math.random() * 100 + '%';
      confetti.appendChild(piece);
      piece.animate([{ transform: 'translateY(-5vh)' },
        { transform: `translate(${Math.random() * 30 - 15}vw, 110vh) rotateX(700deg) rotateZ(${360 + i * 11}deg)` }],
        { duration: 950 + Math.random() * 650, delay: Math.random() * 300, fill: 'both' });
    }
    // 마지막 화음과 함께 무대 곳곳에서 폭죽이 한꺼번에 터진다.
    const r = wrap.getBoundingClientRect();
    for (let k = 0; k < 6; k++) {
      burst(dialog, r.left + Math.random() * r.width, r.top + Math.random() * r.height * .8, 22, 120);
    }
  });
  at(FINALE + 1.4, cleanup);

  events.sort((a, b) => a.t - b.t);
  let next = 0;
  const tick = () => {
    const t = music.now();
    while (next < events.length && events[next].t <= t) events[next++].fn();
    if (next < events.length) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

export function toggleTeacherView() {
  const checkbox = document.getElementById('teacher-view-toggle');
  if (checkbox) {
    state.teacherView = checkbox.checked;
  } else {
    state.teacherView = !state.teacherView;
  }
  const boardArea = document.getElementById('board-area');
  if (checkbox) checkbox.checked = state.teacherView;
  if (boardArea) {
    if (state.teacherView) boardArea.classList.add('teacher-mode');
    else boardArea.classList.remove('teacher-mode');
  }
  renderSeats();
}

// 칠판 글씨: 눌러서 고치기 (최대 2줄, 글씨 크기는 칸에 맞게 자동으로 줄임)
const BOARD_KEY = 'board_text';
const BOARD_DEFAULT = '[ Ο 월 자리 배치 ]\n칠판 안내문은 수정이 가능해요';
const BOARD_TILTS = [-2, 1.5, -1, 2, -1.5, 1, -2.5, 1.5, 0, -1, 2, -1.5]; // 글자마다 살짝 기울여 손글씨 느낌

const BOARD_LINE_LIMIT = 22;
function wrapBoardText(text) {
  if (text.includes('\n')) return text;
  const chars = [...text];
  if (chars.length <= BOARD_LINE_LIMIT) return text;
  chars.splice(BOARD_LINE_LIMIT, 0, '\n');
  return chars.join('');
}

function limitBoardLines(text) {
  return wrapBoardText(text.replace(/\r\n?/g, '\n')).split('\n', 2)
    .map(line => [...line].slice(0, BOARD_LINE_LIMIT).join('')).join('\n');
}

function boardText() {
  return limitBoardLines(localStorage.getItem(BOARD_KEY) ?? BOARD_DEFAULT);
}

function fitBoardText(el) {
  const field = el.querySelector('textarea');
  const lines = field ? field.value.split('\n').length : el.childElementCount;
  let size = field && !field.value ? 18 : lines > 1 ? 27 : 37;
  if (field) field.style.height = (lines * 1.12) + 'em';
  // 가운데 정렬된 긴 행은 양쪽으로 넘칠 수 있어 행 자체의 폭도 검사한다.
  const tooWide = () => field
    ? field.scrollWidth > field.clientWidth
    : [...el.children].some(row => row.offsetWidth > el.clientWidth - 2);
  el.style.fontSize = size + 'px';
  while (size > 9 && (tooWide() || el.scrollHeight > el.clientHeight)) {
    el.style.fontSize = --size + 'px';
  }
  if (field) field.scrollLeft = field.scrollTop = 0;
}

function drawBoardText(el, text = boardText()) {
  el.replaceChildren(...(text ? text.split('\n') : []).map(line => {
    const row = document.createElement('div');
    [...line].forEach((ch, i) => {
      const s = document.createElement('span');
      s.textContent = ch;
      s.style.transform = `rotate(${BOARD_TILTS[i % BOARD_TILTS.length]}deg)`;
      row.appendChild(s);
    });
    return row;
  }));
  fitBoardText(el);
}

export function initBoardText() {
  const el = document.getElementById('board-text');
  if (!el) return;
  el.tabIndex = 0;
  drawBoardText(el);
  document.fonts.ready.then(() => fitBoardText(el));

  const field = document.createElement('textarea');
  field.wrap = 'off';
  field.spellcheck = false;
  field.placeholder = '입력하세요 (최대 2줄)';
  field.setAttribute('aria-label', `칠판 글씨, 한 줄 ${BOARD_LINE_LIMIT}자, 최대 2줄`);
  let previous, cursor;
  el.addEventListener('focus', () => {
    previous = field.value = boardText();
    cursor = previous.length;
    el.replaceChildren(field);
    fitBoardText(el);
    field.focus({ preventScroll: true });
    field.setSelectionRange(cursor, cursor);
  });

  function withInsertion(text) {
    return field.value.slice(0, field.selectionStart) + text + field.value.slice(field.selectionEnd);
  }
  field.addEventListener('beforeinput', e => {
    if (e.isComposing) return;
    cursor = field.selectionStart;
    const inserted = e.inputType === 'insertLineBreak' ? '\n' : e.data;
    if (inserted && e.inputType.startsWith('insert')) {
      const next = wrapBoardText(withInsertion(inserted));
      if (next !== limitBoardLines(next)) e.preventDefault();
    }
  });
  field.addEventListener('paste', e => {
    e.preventDefault();
    const raw = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    const text = raw.includes('\n') ? limitBoardLines(raw) : raw;
    let accepted = '';
    for (const ch of text) {
      const next = withInsertion(accepted + ch);
      if (text.includes('\n') && !next.includes('\n') && [...next].length > BOARD_LINE_LIMIT) continue;
      if (wrapBoardText(next) !== limitBoardLines(next)) {
        if (ch === '\n' || !text.includes('\n')) break;
        continue;
      }
      accepted += ch;
    }
    if (!accepted) return;
    field.setRangeText(accepted, field.selectionStart, field.selectionEnd, 'end');
    validate();
  });
  function validate() {
    const wrapped = wrapBoardText(field.value);
    if (wrapped !== limitBoardLines(wrapped)) {
      field.value = previous;
      field.setSelectionRange(cursor, cursor);
    } else if (wrapped !== field.value) {
      const end = field.selectionStart;
      const caret = end > wrapped.indexOf('\n') ? end + 1 : end;
      field.value = wrapped;
      field.setSelectionRange(caret, caret);
    }
    previous = field.value;
    cursor = field.selectionStart;
    fitBoardText(el);
  }
  // 초과된 한글 조합은 즉시 종료해 다음 Backspace가 실제 글자를 지우도록 한다.
  let cancellingComposition = false;
  field.addEventListener('compositionstart', () => { cursor = field.selectionStart; });
  field.addEventListener('compositionend', () => {
    if (!cancellingComposition) validate();
  });
  field.addEventListener('input', e => {
    if (cancellingComposition) return;
    if (!e.isComposing) return validate();
    const wrapped = wrapBoardText(field.value);
    if (wrapped !== limitBoardLines(wrapped)) {
      cancellingComposition = true;
      field.blur();
      field.value = previous;
      field.focus({ preventScroll: true });
      field.setSelectionRange(cursor, cursor);
      cancellingComposition = false;
    } else {
      previous = wrapped;
      cursor = field.selectionStart + wrapped.length - field.value.length;
    }
    fitBoardText(el);
  });
  field.addEventListener('keydown', e => { if (e.key === 'Escape') field.blur(); });
  field.addEventListener('blur', () => {
    if (cancellingComposition) return;
    const text = limitBoardLines(field.value).split('\n').map(s => s.trim()).filter(Boolean).join('\n');
    localStorage.setItem(BOARD_KEY, text);
    drawBoardText(el, text);
  });
}

export function updateBadge() {
  const badge = document.getElementById('avail-badge');
  if (badge) {
    badge.textContent = `${state.seats.filter(s => !s.isGhost && !s.excluded).length}석`;
  }
}

export function resetArrangement() {
  customConfirm('자리 배치를 초기화할까요?', '자리 배치와 고정석, 제외석 설정이 지워집니다. 학생 명단은 그대로 남습니다.', () => {
    state.seats.forEach(s => {
      s.student = null;
      s.isLocked = false;
      s.fixedFor = null;
      s.excluded = false;
    });
    renderSeats();
    updateBadge();
    toast('자리 배치가 초기화되었습니다.');
    if (typeof saveAutoState === 'function') saveAutoState();
  });
}

export function fitToWorkspace() {
  const workspace = document.getElementById('workspace');
  const boardArea = document.getElementById('board-area');
  if (!workspace || !boardArea) return;

  // 사진 기준 폭 350px을 넘으면 사이드바 전체를 확대하고, 세로 공간도 확보한다.
  const mobile = window.matchMedia('(max-width: 960px)').matches;
  const sidebarScale = Math.min(Math.max(1, window.innerWidth * 0.23077 / 350), window.innerHeight / 705);
  document.getElementById('sidebar').style.setProperty('--sidebar-scale', Math.max(.9, sidebarScale));

  const scale = Math.min(window.innerWidth / 1560, window.innerHeight / 900);
  const fitWidth = (workspace.clientWidth - 24) / boardArea.offsetWidth;
  const fitHeight = (workspace.clientHeight - 32) / boardArea.offsetHeight;
  boardArea.style.zoom = mobile
    ? Math.max(0.45, Math.min(1, fitWidth))
    : Math.max(0.35, Math.min(scale * 1.32, fitWidth, fitHeight));
}

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeCtx();
});

window.addEventListener('resize', fitToWorkspace);
window.addEventListener('resize', () => { if (spotSeatEl) placeCtx(); }); // 창 크기가 바뀌어도 메뉴와 비추는 자리가 책상을 따라감
document.fonts.ready.then(fitToWorkspace);
