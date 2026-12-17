import { state, cfg, INIT_ROWS, getArrangementDataForSave, saveAutoState, loadAutoState } from './state.js';
import { initSeats, updateSelectLogic, onSeatCountChange, onColCountChange, onLayoutChange, onAlgoChange } from './layout.js';
import { renderSeats, updateBadge, toggleTeacherView, executeArrangement, resetArrangement, preloadCountdownImages, initBoardText } from './view.js';
import { downloadTemplate, loadStudentExcel, exportToExcel, saveAsImage, printScreen, saveFile, loadFile, onLoadFile, addStudentRow, initGrid, processLoadedData, resetStudentList } from './io.js';

window.getArrangementDataForSave = getArrangementDataForSave;
window.saveAutoState = saveAutoState;

window.onSeatCountChange = () => { onSeatCountChange(); renderSeats(); updateBadge(); saveAutoState(); };
window.onColCountChange = () => { onColCountChange(); renderSeats(); updateBadge(); saveAutoState(); };
window.onLayoutChange = () => { onLayoutChange(); renderSeats(); updateBadge(); saveAutoState(); };
window.onAlgoChange = () => { onAlgoChange(); saveAutoState(); };
window.toggleTeacherView = () => { toggleTeacherView(); saveAutoState(); };

window.downloadTemplate = downloadTemplate;
window.loadStudentExcel = loadStudentExcel;
window.resetStudentList = resetStudentList;
window.exportToExcel = exportToExcel;
window.saveAsImage = saveAsImage;
window.printScreen = printScreen;
window.saveFile = saveFile;
window.loadFile = loadFile;
window.onLoadFile = onLoadFile;

window.executeArrangement = () => { executeArrangement(); saveAutoState(); };
window.resetArrangement = () => { resetArrangement(); saveAutoState(); };
window.addStudentRow = addStudentRow;
window.processLoadedData = (data) => { processLoadedData(data); saveAutoState(); };

// 자동 로드 복원 실행
const loaded = loadAutoState();

if (loaded) {
  // 저장된 명단으로 모달 그리드 채우기
  initGrid(Math.max(INIT_ROWS, state.students.length + 3));
  const rows = document.querySelectorAll('#student-grid-body .student-row');
  state.students.forEach((st, i) => {
    if (rows[i]) {
      const inputs = rows[i].querySelectorAll('input');
      inputs[0].value = st.id || '';
      inputs[1].value = st.name || '';
      inputs[2].value = st.gender || '';
    }
  });

  // UI 컨트롤 입력값 복원
  const seatInput = document.getElementById('seat-count');
  const colInput = document.getElementById('col-count');
  const layoutSelect = document.getElementById('layout-type');
  const teacherToggle = document.getElementById('teacher-view-toggle');

  if (seatInput) seatInput.value = cfg.seatCount;
  if (colInput) colInput.value = cfg.colCount;
  if (layoutSelect) layoutSelect.value = cfg.layoutType;
  if (teacherToggle) teacherToggle.checked = state.teacherView;
  const boardArea = document.getElementById('board-area');
  if (boardArea) {
    if (state.teacherView) boardArea.classList.add('teacher-mode');
    else boardArea.classList.remove('teacher-mode');
  }

  updateSelectLogic();
  updateBadge();
  renderSeats();
} else {
  initGrid(INIT_ROWS);
  updateSelectLogic();
  initSeats();
  updateBadge();
  renderSeats();
}

document.documentElement.style.setProperty('--seat-font', cfg.fontFamily);
initBoardText();

// 카운트다운 옵션 변경 시 이미지 사전 로드 보장
const countdownOptEl = document.getElementById('countdown-opt');
if (countdownOptEl) {
  countdownOptEl.addEventListener('change', () => {
    if (countdownOptEl.checked) preloadCountdownImages();
  });
}

// 창 닫기/새로그침 전 자동 저장
window.addEventListener('beforeunload', () => {
  saveAutoState();
});


document.getElementById('privacy-button').addEventListener('click', async () => {
  const modal = document.getElementById('privacy-modal');
  const content = document.getElementById('privacy-content');
  modal.showModal();
  content.scrollTop = 0;
  if (content.children.length) return;
  content.textContent = '불러오는 중…';
  try {
    let html;
    if (location.protocol === 'file:' && window.pywebview?.api) {
      html = await window.pywebview.api.read_privacy_policy();
    } else {
      const response = await fetch('privacy.html');
      if (!response.ok) throw new Error(response.status);
      html = await response.text();
    }
    const policy = new DOMParser().parseFromString(html, 'text/html').querySelector('.privacy-container');
    policy.querySelector('h1')?.remove();
    content.replaceChildren(...policy.children);
  } catch {
    content.textContent = '개인정보처리방침을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
});
