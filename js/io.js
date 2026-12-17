import { state, cfg, INIT_ROWS, LAYOUTS, saveAutoState } from './state.js';
import { initSeats, updateSelectLogic, onSeatCountChange, applyAlgo } from './layout.js';
import { renderSeats, updateBadge } from './view.js';
import { toast, customConfirm } from './ui.js';

export function buildGridRow(id = '', name = '', gender = '') {
  const row = document.createElement('div');
  row.className = 'student-row';
  ['번호', '이름', '성별'].forEach((ph, colI) => {
    const cell = document.createElement('div');
    cell.className = 'student-cell';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = ph;
    inp.value = [id, name, gender][colI];
    inp.dataset.col = colI;

    inp.addEventListener('keydown', e => {
      const allRows = [...document.querySelectorAll('#student-grid-body .student-row')];
      const rowIdx = allRows.indexOf(row);
      const totalCols = 3;

      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (rowIdx === allRows.length - 1) addStudentRow();
        const nextRow = document.querySelectorAll('#student-grid-body .student-row')[rowIdx + 1];
        if (nextRow) nextRow.querySelectorAll('input')[colI].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (rowIdx > 0) allRows[rowIdx - 1].querySelectorAll('input')[colI].focus();
      } else if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length) {
        e.preventDefault();
        if (colI < totalCols - 1) {
          row.querySelectorAll('input')[colI + 1].focus();
        } else if (rowIdx < allRows.length - 1) {
          allRows[rowIdx + 1].querySelectorAll('input')[0].focus();
        }
      } else if (e.key === 'ArrowLeft' && inp.selectionStart === 0) {
        e.preventDefault();
        if (colI > 0) {
          row.querySelectorAll('input')[colI - 1].focus();
        } else if (rowIdx > 0) {
          const prevInputs = allRows[rowIdx - 1].querySelectorAll('input');
          prevInputs[prevInputs.length - 1].focus();
        }
      } else if (e.key === 'Tab' && !e.shiftKey && colI === 2) {
        e.preventDefault();
        if (rowIdx === allRows.length - 1) addStudentRow();
        const nextRow2 = document.querySelectorAll('#student-grid-body .student-row')[rowIdx + 1];
        if (nextRow2) nextRow2.querySelector('input').focus();
      }
    });

    cell.appendChild(inp);
    row.appendChild(cell);
  });
  return row;
}

export function initGrid(count = INIT_ROWS) {
  const body = document.getElementById('student-grid-body');
  if (!body) return;
  body.innerHTML = '';
  for (let i = 0; i < count; i++) body.appendChild(buildGridRow());
}

export function addStudentRow() {
  const body = document.getElementById('student-grid-body');
  if (!body) return;
  body.appendChild(buildGridRow());
}

export function cleanId(val) {
  if (val === undefined || val === null) return '';
  let s = String(val).trim();
  if (s.endsWith('.0')) {
    s = s.slice(0, -2);
  }
  return s;
}

function applyLoadedStudents(students) {
  state.students = (students || []).map(st => ({
    ...st,
    id: cleanId(st.id)
  }));
  document.getElementById('seat-count').value = state.students.length;
  onSeatCountChange();

  // 새 책상은 분단과 행 순서로 생성된다. 실행용 배치 방법은 유지한다.
  const seats = state.seats.filter(seat => !seat.isGhost);
  const ordered = applyAlgo(state.students, 'idAsc', seats);
  seats.forEach((seat, i) => { seat.student = ordered[i] ?? null; });
  renderSeats();
  updateBadge();
  saveAutoState();
  if (ordered.length > seats.length) {
    toast(`총 ${ordered.length}명 중 번호순으로 ${seats.length}명만 표시했습니다. 책상은 최대 40개입니다.`, true);
    return;
  }
  toast(`${state.students.length}명의 학생 명단을 불러왔습니다.`);
}

export async function downloadTemplate() {
  if (window.pywebview && window.pywebview.api && window.pywebview.api.download_template) {
    const res = await window.pywebview.api.download_template();
    if (res && res.ok) {
      toast('명단 양식을 내려받았습니다.');
    } else if (res && !res.ok && res.error) {
      toast('명단 양식을 저장하지 못했습니다.', true);
    }
    return;
  }

  // 순수 브라우저 환경 (GitHub Pages / Web App)
  try {
    const a = document.createElement('a');
    a.href = '자리배치명단(양식).xlsx';
    a.download = '자리배치명단(양식).xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast('명단 양식을 내려받았습니다.');
  } catch (e) {
    toast('명단 양식을 내려받지 못했습니다.', true);
  }
}

export async function loadStudentExcel() {
  if (window.pywebview && window.pywebview.api && window.pywebview.api.load_excel) {
    const res = await window.pywebview.api.load_excel();
    if (res && res.ok) {
      applyLoadedStudents(res.students);
    } else if (res && !res.ok && res.error) {
      toast('명단을 불러오는 데 실패했습니다: ' + res.error, true);
    }
    return;
  }

  // 순수 브라우저 환경 (GitHub Pages / Web App - SheetJS)
  if (typeof XLSX === 'undefined') {
    toast('엑셀 파일을 열 수 없습니다. 인터넷 연결을 확인해 주세요.', true);
    return;
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.xlsx, .xls';
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        const students = [];
        for (let i = 1; i < jsonRows.length; i++) {
          const row = jsonRows[i];
          if (!row || row.length === 0) continue;
          const num = cleanId(row[0]);
          const name = row[1] !== undefined && row[1] !== null ? String(row[1]).trim() : '';
          let gender = row[2] !== undefined && row[2] !== null ? String(row[2]).trim() : '';

          if (gender.startsWith('남') || gender.toUpperCase() === 'M') gender = '남';
          else if (gender.startsWith('여') || gender.toUpperCase() === 'F') gender = '여';
          else gender = '';

          if (name) {
            students.push({ id: num, name, gender });
          }
        }
        if (students.length === 0) {
          toast('엑셀 파일에서 학생 명단을 찾을 수 없습니다.', true);
          return;
        }
        applyLoadedStudents(students);
      } catch (err) {
        toast('엑셀 읽기 오류: ' + err.message, true);
      }
    };
    reader.readAsArrayBuffer(file);
  };
  fileInput.click();
}

export async function exportToExcel() {
  if (!state.seats.some(s => s.student)) {
    toast('먼저 자리를 배치해 주세요.', true);
    return;
  }

  let tableHtml = '<table border="1" style="border-collapse:collapse; text-align:center; font-family:\'Malgun Gothic\', sans-serif;">';
  const container = document.getElementById('seats-container');
  const cols = [...container.querySelectorAll('.col-group')];

  const colWidths = cols.map(c => {
    const blockDivs = [...c.children].filter(ch => !ch.classList.contains('col-label'));
    let maxSeats = 0;
    blockDivs.forEach(block => {
      const rowDivs = [...block.children];
      rowDivs.forEach(r => {
        maxSeats = Math.max(maxSeats, r.querySelectorAll('.seat').length);
      });
    });
    return Math.max(1, maxSeats);
  });

  const spacerWidth = Math.max(10, Math.floor(cfg.colGap / 2));
  const extraCols = cfg.colGap > 0 ? (cols.length - 1) : 0;
  const totalColumns = colWidths.reduce((a,b) => a+b, 0) + extraCols;
  const boardText = state.teacherView ? '칠판 — 교사 시점' : '칠판';

  tableHtml += `<tr><th colspan="${totalColumns}" style="background-color:#2d4a2e; color:#a7f3c4; height:50px; font-size:16px;">${boardText}</th></tr>`;
  tableHtml += '<tr><td colspan="' + totalColumns + '" style="height:20px; border:none;"></td></tr>';

  let maxRows = 0;
  const gridData = [];
  cols.forEach((c, colIndex) => {
    const blockDivs = [...c.children].filter(ch => !ch.classList.contains('col-label'));
    let rowIndex = 0;
    blockDivs.forEach(block => {
      const rowDivs = [...block.children];
      rowDivs.forEach(r => {
        if (!gridData[rowIndex]) gridData[rowIndex] = [];
        gridData[rowIndex][colIndex] = r;
        rowIndex++;
      });
      rowIndex++;
    });
    maxRows = Math.max(maxRows, rowIndex);
  });

  for (let r = 0; r < maxRows; r++) {
    tableHtml += '<tr>';
    for (let i = 0; i < cols.length; i++) {
      const seatCount = colWidths[i];
      const rowDiv = gridData[r] ? gridData[r][i] : null;
      if (!rowDiv) {
        for (let s = 0; s < seatCount; s++) tableHtml += '<td style="border:none;"></td>';
      } else {
        const seatEls = [...rowDiv.querySelectorAll('.seat')];
        for (let s = 0; s < seatCount; s++) {
          const seat = seatEls[s];
          if (!seat || seat.classList.contains('ghost')) {
            tableHtml += '<td style="border:none;"></td>';
          } else if (seat.classList.contains('excluded')) {
            tableHtml += '<td style="border:1px dashed #fca5a5; background-color:#fef2f2; color:#fca5a5; width:80px; height:60px; font-size:16px;">✕</td>';
          } else {
            const stId = seat.querySelector('.seat-id')?.textContent || '';
            const stName = seat.querySelector('.seat-name')?.textContent || '';
            const isOccupied = seat.classList.contains('occupied');
            const isMale = seat.classList.contains('male');
            const isFemale = seat.classList.contains('female');
            const bgColor = isOccupied ? '#fdf6ec' : '#d4a76a';
            let borderColor = '#a0714a';
            let borderWidth = '2px';
            let idColor = '#a0714a';
            let finalBgColor = bgColor;
            if (isMale) {
              finalBgColor = '#dbeafe';
              borderColor = '#93c5fd';
              idColor = '#2563eb';
            } else if (isFemale) {
              finalBgColor = '#fce7f3';
              borderColor = '#f9a8d4';
              idColor = '#db2777';
            }
            const textColor = isOccupied ? '#1a1d26' : '#ffffff';
            tableHtml += `<td style="border:${borderWidth} solid ${borderColor}; background-color:${finalBgColor}; color:${textColor}; width:80px; height:60px; font-weight:bold; mso-number-format:'\\@';">`;
            if (stName) {
              tableHtml += `<span style="color:${idColor}; font-size:10px;">${stId}</span><br><span style="font-size:12px;">${stName}</span>`;
            }
            tableHtml += '</td>';
          }
        }
      }
      if (i < cols.length - 1 && cfg.colGap > 0) {
        tableHtml += `<td style="border:none; width:${spacerWidth}px;"></td>`;
      }
    }
    tableHtml += '</tr>';
  }

  tableHtml += '</table>';
  const htmlContent = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"></head><body>${tableHtml}
</body>
</html>`;

  const today = new Date();
  const yy = String(today.getFullYear()).slice(-2);
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const filename = `자리배치(${yy}.${mm}.${dd}).xls`;

  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_excel_file) {
    const result = await window.pywebview.api.save_excel_file(filename, htmlContent);
    if (result.ok) {
      toast('엑셀 파일을 저장했습니다.');
    } else if (result.error) {
      toast('저장 취소 또는 실패: ' + result.error, true);
    }
  } else {
    const blob = new Blob([htmlContent], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    toast('엑셀 파일을 저장했습니다.');
  }
}

function buildPrintContainer() {
  const seatsWrap = document.getElementById('seats-wrap');
  if (!seatsWrap) return null;

  const printWrap = document.createElement('div');
  printWrap.id = 'temp-print-wrap';

  printWrap.style.cssText = 'position:fixed; left:50%; top:50%; width:max-content; max-width:none; background:#ffffff; padding:24px; box-sizing:border-box; display:flex; flex-direction:row; gap:24px; align-items:center; justify-content:center; transform:translate(-50%,-50%); transform-origin:center center; z-index:99999; border-radius:12px; --cell-w:100px; --cell-h:75px; --col-gap:32px; --row-gap:12px; --name-size:15px; --id-size:11px;';

  // 1. 좌측 학생 명렬표
  {
    const listDiv = document.createElement('div');
    listDiv.style.cssText = 'width:145px; flex-shrink:0; box-sizing:border-box;';
    
    let tableHtml = `
      <table style="width:100%; border-collapse:collapse; font-family:'Noto Sans KR', 'Malgun Gothic', sans-serif; font-size:11px; border:2px solid #000000; table-layout:fixed;">
        <thead>
          <tr style="background:#fce7f3; color:#000000; font-size:11.5px; font-weight:900; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
            <th style="border:1px solid #000000; padding:4px 1px; width:34px; text-align:center;">번호</th>
            <th style="border:1px solid #000000; padding:4px 2px; text-align:center;">이 름</th>
            <th style="border:1px solid #000000; padding:4px 1px; width:34px; text-align:center;">성별</th>
          </tr>
        </thead>
        <tbody>
    `;

    const sortedStudents = [...state.students].sort((a, b) => 
      String(a.id || '').localeCompare(String(b.id || ''), 'ko', { numeric: true })
    );

    sortedStudents.forEach(st => {
      tableHtml += `
        <tr style="background:#ffffff;">
          <td style="border:1px solid #000000; padding:3px 1px; text-align:center; font-weight:700; color:#000000;">${st.id || ''}</td>
          <td style="border:1px solid #000000; padding:3px 2px; text-align:center; font-weight:700; color:#000000; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${st.name || ''}</td>
          <td style="border:1px solid #000000; padding:3px 1px; text-align:center; color:#000000;">${st.gender || ''}</td>
        </tr>
      `;
    });
    tableHtml += '</tbody></table>';
    listDiv.innerHTML = tableHtml;
    printWrap.appendChild(listDiv);
  }

  // 2. 우측 칠판 및 분단 배치 영역
  const isTeacher = state.teacherView;
  const rightWrap = document.createElement('div');
  rightWrap.style.cssText = 'flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; box-sizing:border-box; gap:14px;';

  // 화면과 똑같은 화이트보드 칠판 (적어 둔 글씨까지)
  const bbEl = document.getElementById('blackboard-el').cloneNode(true);
  bbEl.removeAttribute('id');
  bbEl.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  bbEl.querySelector('.board-text')?.removeAttribute('contenteditable');
  bbEl.style.cssText = 'margin:0; flex:none; -webkit-print-color-adjust:exact; print-color-adjust:exact;';

  const seatsWrapClone = seatsWrap.cloneNode(true);
  seatsWrapClone.id = 'seats-wrap-print';

  if (isTeacher) {
    seatsWrapClone.style.order = '1';
    bbEl.style.order = '2';
    rightWrap.appendChild(seatsWrapClone);
    rightWrap.appendChild(bbEl);
  } else {
    bbEl.style.order = '1';
    seatsWrapClone.style.order = '2';
    rightWrap.appendChild(bbEl);
    rightWrap.appendChild(seatsWrapClone);
  }
  
  printWrap.appendChild(rightWrap);

  const cleanup = () => {
    printWrap.remove();
  };

  return { printWrap, cleanup };
}

export async function saveAsImage() {
  if (!state.seats.some(s => s.student)) {
    toast('먼저 학생 명단을 불러와 자리를 배치해 주세요.', true, document.querySelector(state.students.length ? '.arrange-btn' : '#btn-open-list'));
    return;
  }
  if (document.getElementById('temp-print-wrap')) return;

  const today = new Date();
  const yy = String(today.getFullYear()).slice(-2);
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const filename = `자리배치(${yy}.${mm}.${dd}).png`;
  const mobile = isMobileOrTablet();

  // 컴퓨터 브라우저: 그림을 만들기 전에 저장할 곳부터 물어봄 (버튼을 누른 직후에만 창을 열 수 있음)
  let fileHandle = null;
  if (!window.pywebview && !mobile && window.showSaveFilePicker) {
    try {
      fileHandle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'PNG 이미지', accept: { 'image/png': ['.png'] } }],
      });
    } catch (err) {
      if (err.name === 'AbortError') return toast('저장을 취소했습니다.');
      // 다른 이유로 못 열면 아래에서 내려받기로 저장
    }
  }

  toast('이미지를 만들고 있습니다.');

  const layout = buildPrintContainer();
  if (!layout) return;

  const { printWrap, cleanup } = layout;
  printWrap.style.position = 'absolute';
  printWrap.style.left = '0';
  printWrap.style.top = '0';
  printWrap.style.zIndex = '-99999';
  printWrap.style.opacity = '1';
  printWrap.style.pointerEvents = 'none';
  printWrap.style.transform = 'none';
  document.body.appendChild(printWrap);

  try {
    const canvas = await html2canvas(printWrap, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    });

    cleanup();

    if (window.pywebview && window.pywebview.api && window.pywebview.api.save_file) {
      // exe 프로그램: 파이썬이 저장 위치를 물어봄
      const result = await window.pywebview.api.save_file(filename, canvas.toDataURL('image/png'));
      if (result.ok) {
        toast('이미지를 저장했습니다.');
      } else if (result.error) {
        toast('저장 취소 또는 실패: ' + result.error, true);
      }
      return;
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const file = new File([blob], filename, { type: 'image/png' });

    if (fileHandle) {
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      toast('이미지를 저장했습니다.');
    } else if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
      await shareImage(file);
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('이미지를 저장했습니다.');
    }
  } catch (err) {
    cleanup();
    toast('이미지 생성 실패: ' + err.message, true);
  }
}

// 휴대폰·태블릿: 공유 창을 열어 "이미지 저장"으로 사진에 저장
async function shareImage(file) {
  try {
    await navigator.share({ files: [file] });
    toast('이미지를 저장했습니다.');
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (err.name !== 'NotAllowedError') throw err;
    // 그림 만드는 데 시간이 걸려 공유 창을 바로 못 열었으면, 버튼을 한 번 더 누르게 함
    customConfirm('이미지가 준비됐어요', '저장하기를 누르면 사진에 저장하거나 다른 곳으로 보낼 수 있어요.', () => shareImage(file), '저장하기');
  }
}

export function isMobileOrTablet() {
  const ua = navigator.userAgent || navigator.vendor || window.opera || '';
  const mobileRegex = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i;
  const isMacTouchTablet = /Macintosh/i.test(ua) && (navigator.maxTouchPoints && navigator.maxTouchPoints > 1);
  return mobileRegex.test(ua) || isMacTouchTablet;
}

export async function printScreen() {
  if (isMobileOrTablet()) {
    toast('휴대폰이나 태블릿에서는 이미지를 저장한 뒤 사진 앱에서 인쇄해 주세요.', true);
    return;
  }

  if (!state.seats.some(s => s.student)) {
    toast('먼저 학생 명단을 불러와 자리를 배치해 주세요.', true, document.querySelector(state.students.length ? '.arrange-btn' : '#btn-open-list'));
    return;
  }

  const oldImgWrap = document.getElementById('print-img-wrap');
  if (oldImgWrap) oldImgWrap.remove();
  const oldPrintWrap = document.getElementById('temp-print-wrap');
  if (oldPrintWrap) oldPrintWrap.remove();

  toast('인쇄를 준비하고 있습니다.');

  const layout = buildPrintContainer();
  if (!layout) return;

  const { printWrap, cleanup } = layout;
  printWrap.style.position = 'absolute';
  printWrap.style.left = '0';
  printWrap.style.top = '0';
  printWrap.style.zIndex = '-99999';
  printWrap.style.opacity = '1';
  printWrap.style.pointerEvents = 'none';
  printWrap.style.transform = 'none';
  document.body.appendChild(printWrap);

  try {
    const canvas = await html2canvas(printWrap, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    });

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const blobUrl = URL.createObjectURL(blob);
    cleanup();

    const imgWrap = document.createElement('div');
    imgWrap.id = 'print-img-wrap';
    
    const img = document.createElement('img');
    img.src = blobUrl;
    img.alt = '자리배치 인쇄 이미지';
    imgWrap.appendChild(img);
    document.body.appendChild(imgWrap);

    if (!img.complete) {
      await new Promise(resolve => {
        img.onload = resolve;
        img.onerror = resolve;
      });
    }
    if (img.decode) {
      try { await img.decode(); } catch (e) {}
    }
    await new Promise(r => setTimeout(r, 250));

    let isCleaned = false;
    const safeCleanup = () => {
      if (isCleaned) return;
      isCleaned = true;
      window.removeEventListener('afterprint', safeCleanup);
      window.removeEventListener('focus', onFocusCleanup);
      URL.revokeObjectURL(blobUrl);
      if (imgWrap) imgWrap.remove();
    };

    const onFocusCleanup = () => {
      setTimeout(safeCleanup, 1000);
    };

    window.addEventListener('afterprint', safeCleanup, { once: true });
    window.addEventListener('focus', onFocusCleanup, { once: true });

    setTimeout(() => {
      window.print();
      setTimeout(safeCleanup, 60000);
    }, 300);
  } catch (err) {
    cleanup();
    toast('인쇄 이미지 생성 실패: ' + err.message, true);
  }
}

export async function saveFile() {
  const jsonStr = window.getArrangementDataForSave();
  const today = new Date();
  const yy = String(today.getFullYear()).slice(-2);
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const filename = `자리배치 정보(${yy}.${mm}.${dd}).rsb`;

  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_data_file) {
    const result = await window.pywebview.api.save_data_file(filename, jsonStr);
    if (result.ok) {
      toast('파일을 저장했습니다.');
    } else if (result.error) {
      toast('저장 취소 또는 실패: ' + result.error, true);
    }
  } else {
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    toast('파일을 저장했습니다.');
  }
}

export async function loadFile() {
  if (window.pywebview && window.pywebview.api && window.pywebview.api.load_data_file) {
    const result = await window.pywebview.api.load_data_file();
    if (result.ok) {
      processLoadedData(result.content);
    } else if (result.error) {
      toast('불러오기 실패: ' + result.error, true);
    }
  } else {
    document.getElementById('load-input')?.click();
  }
}

export function onLoadFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    processLoadedData(ev.target.result);
    e.target.value = '';
  };
  reader.readAsText(file);
}

export function processLoadedData(jsonStr) {
  try {
    const d = JSON.parse(jsonStr);
    if (d.students) {
      state.students = d.students.map(st => ({
        ...st,
        id: cleanId(st.id)
      }));
      initGrid(Math.max(INIT_ROWS, state.students.length + 3));
      const rows = document.querySelectorAll('#student-grid-body .student-row');
      state.students.forEach((st, i) => {
        if (rows[i]) {
          const inputs = rows[i].querySelectorAll('input');
          inputs[0].value = st.id;
          inputs[1].value = st.name;
          inputs[2].value = st.gender || '';
        }
      });
    }
    if (d.cfg) Object.assign(cfg, d.cfg);
    document.getElementById('seat-count').value = cfg.seatCount;
    document.getElementById('col-count').value = cfg.colCount;
    if (LAYOUTS[cfg.layoutType]) {
      document.getElementById('layout-type').value = cfg.layoutType;
    } else {
      cfg.layoutType = 'single';
      document.getElementById('layout-type').value = 'single';
    }
    updateSelectLogic();
    const algoSelect = document.getElementById('sort-algo');
    const isValid = Array.from(algoSelect.options).some(opt => opt.value === cfg.algo);
    if (!isValid) {
      cfg.algo = 'random';
      algoSelect.value = 'random';
    } else {
      algoSelect.value = cfg.algo;
    }

    document.documentElement.style.setProperty('--seat-font', cfg.fontFamily);
    initSeats();
    if (d.seats) {
      d.seats.forEach(saved => {
        const seat = state.seats.find(s => s.id === saved.id);
        if (!seat) return;
        seat.isGhost = saved.isGhost;
        seat.excluded = saved.excluded;
        seat.isLocked = saved.isLocked;
        seat.orderIdx = saved.orderIdx;
        seat.fixedFor = saved.fixedFor;
        seat.student = saved.studentId ? state.students.find(s => s.id === saved.studentId) || null : null;
      });
    }

    renderSeats();
    updateBadge();
    toast('자리 배치를 불러왔습니다.');
  } catch {
    toast('잘못된 파일 형식입니다.', true);
  }
}

export function resetStudentList() {
  customConfirm('학생 명단을 초기화할까요?', '학생 명단과 자리 배치, 고정석 설정이 지워집니다. 책상 배열과 제외석은 그대로 남습니다.', () => {
    state.students = [];
    if (state.seats && Array.isArray(state.seats)) {
      state.seats.forEach(s => {
        s.student = null;
        s.fixedFor = null;
        s.isLocked = false;
      });
    }

    renderSeats();

    const rows = document.querySelectorAll('#student-grid-body .student-row');
    rows.forEach(r => {
      r.querySelectorAll('input').forEach(i => i.value = '');
    });

    toast('학생 명단과 자리 배치를 초기화했습니다.');
    if (typeof saveAutoState === 'function') saveAutoState();
  });
}
