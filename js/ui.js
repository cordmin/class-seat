let toastTimer;

// 날아간 알림을 움직임 없이 가운데 숨은 자리로 되돌림
function resetToastFly(el) {
  if (!el.classList.contains('fly')) return;
  el.style.transition = 'none';
  el.classList.remove('fly');
  el.offsetWidth;
  el.style.transition = '';
}

// 알림이 도착한 버튼을 잠깐 반짝이게 함
function flashTarget(btn) {
  btn.classList.remove('fly-target-flash');
  btn.offsetWidth;
  btn.classList.add('fly-target-flash');
  btn.addEventListener('animationend', () => btn.classList.remove('fly-target-flash'), { once: true });
}

// flyTo: 알림이 사라질 때 날아갈 버튼 (없으면 제자리에서 사라짐)
export function toast(msg, isError = false, flyTo = null) {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);
  resetToastFly(el);
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.add('show');
  // 버튼으로 날아가는 알림은 2.5초만 기다림
  const duration = flyTo ? 2500 : Math.min(10000, Math.max(isError ? 4500 : 3200, msg.length * 110));
  toastTimer = setTimeout(() => {
    const to = flyTo?.getBoundingClientRect();
    const fly = to && to.width > 0;
    if (fly) {
      const from = el.getBoundingClientRect();
      el.style.setProperty('--fly-x', `${to.left + to.width / 2 - (from.left + from.width / 2)}px`);
      el.style.setProperty('--fly-y', `${to.top + to.height / 2 - (from.top + from.height / 2)}px`);
      el.classList.add('fly');
      setTimeout(() => flashTarget(flyTo), 550);
    }
    el.classList.remove('show');
    toastTimer = setTimeout(() => { el.textContent = ''; resetToastFly(el); }, fly ? 700 : 220);
  }, duration);
}

// okLabel을 주면 빨간 "초기화" 대신 그 이름의 갈색 버튼이 됨
export function customConfirm(title, message, onReset, okLabel) {
  const modal = document.getElementById('confirm-modal');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-msg').textContent = message;
  modal.querySelector('button[value="reset"]').textContent = okLabel || '초기화';
  modal.classList.toggle('safe', !!okLabel);
  modal.returnValue = '';
  modal.addEventListener('close', () => {
    if (modal.returnValue === 'reset') onReset();
  }, { once: true });
  modal.showModal();
}
