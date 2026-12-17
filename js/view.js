import { state, cfg, LAYOUTS, saveAutoState } from './state.js';
import { getLayoutRows, applyAlgo } from './layout.js';
import { toast, customConfirm } from './ui.js';
import { cleanId } from './io.js';

// 카운트다운 루피 이미지 WebP 캐시 및 프리로드 관리
const COUNTDOWN_IMAGES = {};
let countdownPreloadPromise = null;

export function preloadCountdownImages() {
  if (countdownPreloadPromise) return countdownPreloadPromise;

  const counts = [5, 4, 3, 2, 1];
  const promises = counts.map(n => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        COUNTDOWN_IMAGES[n] = img.src;
        resolve(img.src);
      };
      img.onerror = () => {
        // WebP 미지원 또는 로드 실패 시 PNG 폴백
        const fallback = new Image();
        fallback.onload = () => {
          COUNTDOWN_IMAGES[n] = fallback.src;
          resolve(fallback.src);
        };
        fallback.onerror = () => {
          COUNTDOWN_IMAGES[n] = `loopy/${n}.png`;
          resolve(COUNTDOWN_IMAGES[n]);
        };
        fallback.src = `loopy/${n}.png`;
      };
      img.src = `loopy/${n}.webp`;
    });
  });

  countdownPreloadPromise = Promise.all(promises);
  return countdownPreloadPromise;
}

// 스크립트 로드 즉시 백그라운드 프리로드 시작
preloadCountdownImages();

export function renderSeats() {
  const container = document.getElementById('seats-container');
  if (!container) return;
  container.innerHTML = '';

  if (state.seats.length === 0) {
    container.innerHTML = '<div style="padding:40px;color:#9ca3af;text-align:center;">학생 명단을 등록하고<br>자리 배치를 실행하세요.</div>';
    return;
  }

  const cols = cfg.colCount;
  const rowPattern = getLayoutRows(cfg.layoutType);
  const colGroups = {};

  for (const seat of state.seats) {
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

  fitToWorkspace();
}

export function createSeatEl(seat) {
  const el = document.createElement('div');
  el.dataset.id = seat.id;

  let cls = 'seat';
  if (seat.isGhost) cls += ' ghost';
  else if (seat.excluded) cls += ' excluded';
  else {
    cls += seat.student ? ' desk occupied' : ' desk'; // 책상·의자 그림
    if (state.teacherView) cls += ' tv'; // 교사 시점: 의자가 위쪽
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
  const GAP = 6, M = 8, w = menu.offsetWidth;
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
    left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px`,
  });
}

function spotlightSeat(seatEl) {
  spotSeatEl = seatEl;
  placeCtx();
  const dim = document.getElementById('ctx-dim');
  dim.oncontextmenu = (e) => { e.preventDefault(); closeCtx(); };
  dim.classList.add('open');
}

export function closeCtx() {
  spotSeatEl = null;
  document.getElementById('ctx-menu')?.classList.remove('open');
  document.getElementById('ctx-dim')?.classList.remove('open');
}

export function executeArrangement() {
  if (state.students.length === 0) {
    toast('먼저 학생 명단을 불러와 주세요.', true, document.getElementById('btn-open-list'));
    return;
  }

  const previousSeatsState = JSON.stringify(state.seats);
  const availSeats = state.seats.filter(s => !s.isGhost && !s.excluded);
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
  state.seats.filter(s => s.isGhost || s.excluded).forEach(s => s.student = null);

  if (window.matchMedia('(max-width: 960px)').matches) {
    document.getElementById('main').scrollIntoView({ block: 'start' });
  }
  const useCountdown = document.getElementById('countdown-opt').checked;
  if (useCountdown) {
    // 카운트다운 완료 후 renderSeats()가 실행되도록 카운트다운 시작
    startArrangeCountdown(previousSeatsState);
  } else {
    renderSeats();
  }
}

let currentCancelClickHandler = null;

export function cleanupCountdownEvents() {
  if (currentCancelClickHandler) {
    window.removeEventListener('click', currentCancelClickHandler, true);
    currentCancelClickHandler = null;
  }
  const overlay = document.getElementById('countdown-overlay');
  if (overlay) {
    overlay.style.display = 'none';
  }
}

export function cancelArrangement() {
  state.isArrangementCancelled = true;
  clearInterval(state.countdownTimer);
  state.countdownTimer = null;
  cleanupCountdownEvents();
  if (state.prevStateJson) {
    state.seats = JSON.parse(state.prevStateJson);
  }
  renderSeats();
  toast('자리 배치를 취소했습니다.');
}

export function playMarimbaStep(n) {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const freqs = [523.25, 587.33, 659.25, 698.46, 783.99];
    const idx = 5 - n;
    const freq = freqs[Math.max(0, Math.min(idx, freqs.length - 1))];

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.42, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.25);
  } catch (e) {}
}

export function playMarimbaFanfare() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const freqs = [523.25, 659.25, 783.99, 1046.50];
    freqs.forEach((f, i) => {
      setTimeout(() => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.36, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.4);
      }, i * 70);
    });
  } catch (e) {}
}

export async function startArrangeCountdown(prevState) {
  state.isArrangementCancelled = false;
  state.prevStateJson = prevState;
  cleanupCountdownEvents();

  // 이미지가 아직 로딩 중이라면 로드 완료를 보장한 뒤 카운트다운 시작
  if (!COUNTDOWN_IMAGES[5]) {
    await preloadCountdownImages();
    if (state.isArrangementCancelled) return;
  }

  let n = 5;

  const overlay = document.getElementById('countdown-overlay');
  const charImg = document.getElementById('countdown-char-img');
  const numText = document.getElementById('countdown-num-text');

  const updateCountdownDisplay = (count) => {
    if (overlay && charImg && numText) {
      charImg.style.animation = 'none';
      numText.style.animation = 'none';
      void charImg.offsetWidth;
      void numText.offsetWidth;

      charImg.src = COUNTDOWN_IMAGES[count] || `loopy/${count}.webp`;
      numText.textContent = count;

      charImg.style.animation = 'countdownPop 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards';
      numText.style.animation = 'countdownPop 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards';
      overlay.style.display = 'flex';
    }
  };

  updateCountdownDisplay(n);
  playMarimbaStep(n);

  setTimeout(() => {
    if (state.countdownTimer && !state.isArrangementCancelled) {
      currentCancelClickHandler = (e) => {
        if (state.countdownTimer && !state.isArrangementCancelled) {
          cancelArrangement();
        }
      };
      window.addEventListener('click', currentCancelClickHandler, true);
    }
  }, 50);

  state.countdownTimer = setInterval(() => {
    if (state.isArrangementCancelled) {
      cleanupCountdownEvents();
      return;
    }
    n--;
    if (n <= 0) {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      cleanupCountdownEvents();
      playMarimbaFanfare();
      renderSeats();
    } else {
      playMarimbaStep(n);
      updateCountdownDisplay(n);
    }
  }, 1000);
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
const BOARD_DEFAULT = '자리 바꾼 학생이 있으면\n알려주세요';
const BOARD_TILTS = [-2, 1.5, -1, 2, -1.5, 1, -2.5, 1.5, 0, -1, 2, -1.5]; // 글자마다 살짝 기울여 손글씨 느낌

function boardText() {
  return localStorage.getItem(BOARD_KEY) ?? BOARD_DEFAULT;
}

function fitBoardText(el) {
  let size = el.innerText.trim().includes('\n') ? 21 : 27;
  el.style.fontSize = size + 'px';
  while ((el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) && size > 9) {
    el.style.fontSize = --size + 'px';
  }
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
  el.contentEditable = 'plaintext-only';
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.spellcheck = false;
  drawBoardText(el);
  document.fonts?.ready.then(() => fitBoardText(el));
  el.addEventListener('focus', () => {
    el.textContent = boardText(); // 고치는 동안은 그냥 글자로
    fitBoardText(el);
    const sel = getSelection();
    sel.selectAllChildren(el);
    sel.collapseToEnd();
  });
  el.addEventListener('beforeinput', e => { // 2줄이 넘으면 줄바꿈 막기
    if ((e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') && el.innerText.trim().includes('\n')) e.preventDefault();
  });
  el.addEventListener('input', () => fitBoardText(el));
  el.addEventListener('keydown', e => { if (e.key === 'Escape') el.blur(); });
  el.addEventListener('blur', () => {
    const text = el.innerText.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 2).join('\n');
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

  // 좌석표만 창에 맞춰 확대하고 메뉴 글자 크기는 유지한다.
  const mobile = window.matchMedia('(max-width: 960px)').matches;
  const scale = Math.min(window.innerWidth / 1560, window.innerHeight / 900);
  const fitWidth = (workspace.clientWidth - 24) / boardArea.offsetWidth;
  const fitHeight = (workspace.clientHeight - 32) / boardArea.offsetHeight;
  boardArea.style.zoom = mobile
    ? Math.max(0.45, Math.min(1, fitWidth))
    : Math.max(0.35, Math.min(scale * 1.32, fitWidth, fitHeight));
}

export function playBeep(freq, duration, vol) {
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeCtx();
  if (e.key === 'Escape' && state.countdownTimer && !state.isArrangementCancelled) {
    cancelArrangement();
  }
});

window.addEventListener('resize', fitToWorkspace);
window.addEventListener('resize', () => { if (spotSeatEl) placeCtx(); }); // 창 크기가 바뀌어도 메뉴와 비추는 자리가 책상을 따라감
document.fonts.ready.then(fitToWorkspace);
