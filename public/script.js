/* ============================================================
   TABLA MORSE
============================================================ */
const MORSE_TO_LATIN = {
  '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E',
  '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J',
  '-.-': 'K', '.-..': 'L', '--': 'M', '-.': 'N', '---': 'O',
  '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T',
  '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y',
  '--..': 'Z',
  '-----': '0', '.----': '1', '..---': '2', '...--': '3',
  '....-': '4', '.....': '5', '-....': '6', '--...': '7',
  '---..': '8', '----.': '9'
};

const LATIN_TO_MORSE = {};
for (const [m, l] of Object.entries(MORSE_TO_LATIN)) LATIN_TO_MORSE[l] = m;

/* ============================================================
   TRADUCCIÓN
============================================================ */
function morseToLatin(text) {
  const normalized = text.replace(/•/g, '.');
  const lines = normalized.split('\n');
  const words = lines.map(line => {
    const letters = line.split(',').map(s => s.trim()).filter(Boolean);
    return letters.map(code => MORSE_TO_LATIN[code] || '').join('');
  });
  return words.join(' ').toUpperCase();
}

function latinToMorse(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.map(word =>
    word.toUpperCase().split('').map(ch => LATIN_TO_MORSE[ch] || '').filter(Boolean).join(' ')
  ).join(' / ').replace(/\./g, '•');
}

/* ============================================================
   ESPACIO MORSE (rápido = •, largo = -)
============================================================ */
function attachMorseSpace(textarea, onUpdate) {
  const state = { down: false, longFired: false, timer: null };
  const LONG_MS = 600;

  function insert(char) {
    const s = textarea.selectionStart, e = textarea.selectionEnd;
    const v = textarea.value;
    textarea.value = v.slice(0, s) + char + v.slice(e);
    textarea.selectionStart = textarea.selectionEnd = s + char.length;
    textarea.focus();
  }

  function onKeyDown(e) {
    if (e.code === 'Space') {
      e.preventDefault();
      if (state.down) return;
      state.down = true;
      state.longFired = false;
      state.timer = setTimeout(() => {
        state.longFired = true;
        insert('-');
        if (onUpdate) onUpdate();
      }, LONG_MS);
      return;
    }
    // Permitir Ctrl+C/V/A/X y teclas de edición
    const allowed = ['Comma','Enter','Backspace','Delete',
      'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Tab'];
    if (e.ctrlKey || e.metaKey) return; // deja pasar atajos
    if (!allowed.includes(e.code) && e.key !== '•' && e.key !== '-') {
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    if (e.code !== 'Space') return;
    e.preventDefault();
    if (!state.down) return;
    state.down = false;
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    if (!state.longFired) {
      insert('•');
      if (onUpdate) onUpdate();
    }
    state.longFired = false;
  }

  function onBlur() {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    state.down = false;
    state.longFired = false;
  }

  textarea.addEventListener('keydown', onKeyDown);
  textarea.addEventListener('keyup', onKeyUp);
  textarea.addEventListener('blur', onBlur);

  return {
    enable() {
      textarea.addEventListener('keydown', onKeyDown);
      textarea.addEventListener('keyup', onKeyUp);
      textarea.addEventListener('blur', onBlur);
    },
    disable() {
      textarea.removeEventListener('keydown', onKeyDown);
      textarea.removeEventListener('keyup', onKeyUp);
      textarea.removeEventListener('blur', onBlur);
      onBlur();
    }
  };
}

/* ============================================================
   SONIDO
============================================================ */
let audioCtx = null;
function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function beep(duration) {
  const ctx = getCtx();
  if (ctx.state === 'suspended') ctx.resume();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 700;
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.25, now + 0.01);
  gain.gain.setValueAtTime(0.25, now + duration - 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playMorseSound(morse) {
  const tokens = morse.replace(/•/g, '.').split('');
  let delay = 0;
  tokens.forEach(ch => {
    if (ch === '.') { setTimeout(() => beep(0.12), delay); delay += 180; }
    else if (ch === '-') { setTimeout(() => beep(0.36), delay); delay += 420; }
    else if (ch === ',' || ch === ' ') delay += 120;
    else if (ch === '\n') delay += 400;
  });
}

/* ============================================================
   CÓDIGO ÚNICO POR DISPOSITIVO
============================================================ */
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function fingerprint() {
  return [
    navigator.userAgent || '',
    navigator.language || '',
    screen.width + 'x' + screen.height,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency || ''
  ].join('|');
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getMyCode() {
  let code = localStorage.getItem('reidimorse_code');
  if (!code || code.length !== 6) {
    const seed = fingerprint() + '|' + Date.now() + '|' + Math.random();
    let h = hash(seed);
    code = '';
    for (let i = 0; i < 6; i++) {
      h = (h * 1664525 + 1013904223) >>> 0;
      code += CODE_CHARS[h % CODE_CHARS.length];
    }
    localStorage.setItem('reidimorse_code', code);
  }
  return code;
}

const MY_CODE = getMyCode();
document.getElementById('myCode').textContent = MY_CODE;

/* ============================================================
   WEBSOCKET
============================================================ */
let ws = null;
let wsReady = false;

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);

  ws.onopen = () => {
    wsReady = true;
    // Registrarse con el propio código para recibir mensajes
    ws.send(JSON.stringify({ type: 'register', code: MY_CODE }));
    console.log('WS conectado, código registrado:', MY_CODE);
  };

  ws.onmessage = (event) => {
    let data;
    try { data = JSON.parse(event.data); } catch { return; }

    if (data.type === 'receive') {
      addReceivedMessage(data);
    }
  };

  ws.onclose = () => {
    wsReady = false;
    console.log('WS cerrado, reconectando en 3s...');
    setTimeout(connectWS, 3000);
  };

  ws.onerror = () => {
    ws.close();
  };
}

/* ============================================================
   RECIBIR MENSAJES + ANIMACIÓN
============================================================ */
const messagesBox = document.getElementById('messagesBox');
const animatedIds = new Set();

function addReceivedMessage(data) {
  // Eliminar el placeholder si existe
  const empty = messagesBox.querySelector('.empty-msg');
  if (empty) empty.remove();

  const card = document.createElement('div');
  card.className = 'message-card';

  const from = document.createElement('div');
  from.className = 'message-from';
  from.textContent = 'De: ' + data.from;

  const morseEl = document.createElement('div');
  morseEl.className = 'message-morse';

  const latinEl = document.createElement('div');
  latinEl.className = 'message-latin';

  card.appendChild(from);
  card.appendChild(morseEl);
  card.appendChild(latinEl);
  messagesBox.appendChild(card);

  // Animación tipo Pokémon
  const chars = data.morse.split('');
  let i = 0;
  morseEl.textContent = '';
  latinEl.textContent = '';

  function step() {
    if (i < chars.length) {
      morseEl.textContent += chars[i];
      i++;
      setTimeout(step, 70);
    } else {
      latinEl.textContent = data.latin;
      playMorseSound(data.morse);
    }
  }
  step();

  messagesBox.scrollTop = messagesBox.scrollHeight;
}

/* ============================================================
   VISTAS (navbar)
============================================================ */
const viewSend = document.getElementById('viewSend');
const viewReceive = document.getElementById('viewReceive');
const navSend = document.getElementById('navSend');
const navReceive = document.getElementById('navReceive');

function showView(which) {
  if (which === 'send') {
    viewSend.classList.remove('hidden');
    viewReceive.classList.add('hidden');
    navSend.classList.add('active');
    navReceive.classList.remove('active');
  } else {
    viewSend.classList.add('hidden');
    viewReceive.classList.remove('hidden');
    navReceive.classList.add('active');
    navSend.classList.remove('active');
  }
}

navSend.addEventListener('click', () => showView('send'));
navReceive.addEventListener('click', () => showView('receive'));

/* ============================================================
   TRADUCTOR DE ENVÍO
============================================================ */
const sendInput = document.getElementById('sendInput');
const sendOutput = document.getElementById('sendOutput');
const sendModeLabel = document.getElementById('sendModeLabel');
const sendHint = document.getElementById('sendHint');
let sendMode = 'morse-to-latin';

function updateSendTranslation() {
  sendOutput.value = sendMode === 'morse-to-latin'
    ? morseToLatin(sendInput.value)
    : latinToMorse(sendInput.value);
}

const sendSpace = attachMorseSpace(sendInput, updateSendTranslation);

sendInput.addEventListener('input', updateSendTranslation);

document.getElementById('sendBtnLeft').addEventListener('click', () => {
  sendMode = sendMode === 'morse-to-latin' ? 'latin-to-morse' : 'morse-to-latin';
  sendModeLabel.textContent = sendMode === 'morse-to-latin' ? 'Morse → Latino' : 'Latino → Morse';
  sendSpace.enable();
  sendInput.value = '';
  sendOutput.value = '';
});

document.getElementById('sendBtnRight').addEventListener('click', () => {
  sendMode = sendMode === 'morse-to-latin' ? 'latin-to-morse' : 'morse-to-latin';
  sendModeLabel.textContent = sendMode === 'morse-to-latin' ? 'Morse → Latino' : 'Latino → Morse';
  sendSpace.enable();
  sendInput.value = '';
  sendOutput.value = '';
});

/* ============================================================
   TRADUCTOR DE RECIBIR (mismo comportamiento)
============================================================ */
const receiveInput = document.getElementById('receiveInput');
const receiveOutput = document.getElementById('receiveOutput');
const receiveModeLabel = document.getElementById('receiveModeLabel');
let receiveMode = 'morse-to-latin';

function updateReceiveTranslation() {
  receiveOutput.value = receiveMode === 'morse-to-latin'
    ? morseToLatin(receiveInput.value)
    : latinToMorse(receiveInput.value);
}

const receiveSpace = attachMorseSpace(receiveInput, updateReceiveTranslation);
receiveInput.addEventListener('input', updateReceiveTranslation);

document.getElementById('receiveBtnLeft').addEventListener('click', () => {
  receiveMode = receiveMode === 'morse-to-latin' ? 'latin-to-morse' : 'morse-to-latin';
  receiveModeLabel.textContent = receiveMode === 'morse-to-latin' ? 'Morse → Latino' : 'Latino → Morse';
  receiveSpace.enable();
  receiveInput.value = '';
  receiveOutput.value = '';
});

document.getElementById('receiveBtnRight').addEventListener('click', () => {
  receiveMode = receiveMode === 'morse-to-latin' ? 'latin-to-morse' : 'morse-to-latin';
  receiveModeLabel.textContent = receiveMode === 'morse-to-latin' ? 'Morse → Latino' : 'Latino → Morse';
  receiveSpace.enable();
  receiveInput.value = '';
  receiveOutput.value = '';
});

/* ============================================================
   BOTONES COPIAR
============================================================ */
function setupCopy(btn, getText) {
  btn.addEventListener('click', () => {
    const text = getText();
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      const orig = btn.textContent;
      btn.textContent = '¡Copiado!';
      setTimeout(() => btn.textContent = orig, 1500);
    }).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(ta);
      const orig = btn.textContent;
      btn.textContent = '¡Copiado!';
      setTimeout(() => btn.textContent = orig, 1500);
    });
  });
}

setupCopy(document.getElementById('sendCopyBtn'), () => sendInput.value);
setupCopy(document.getElementById('receiveCopyBtn'), () => receiveInput.value);

/* ============================================================
   ENVIAR
============================================================ */
document.getElementById('sendBtn').addEventListener('click', () => {
  const morse = sendInput.value.trim();
  const to = document.getElementById('sendTo').value.trim();
  const status = document.getElementById('sendStatus');

  if (!morse) { status.textContent = 'Escribe un mensaje en Morse.'; return; }
  if (to.length !== 6) { status.textContent = 'El código debe tener 6 caracteres.'; return; }
  if (to === MY_CODE) { status.textContent = 'No puedes enviarte a ti mismo.'; return; }
  if (!wsReady || !ws || ws.readyState !== WebSocket.OPEN) {
    status.textContent = 'Sin conexión al servidor. Espera un momento...';
    return;
  }

  const latin = morseToLatin(morse);
  ws.send(JSON.stringify({
    type: 'send',
    from: MY_CODE,
    to: to,
    morse: morse,
    latin: latin
  }));

  playMorseSound(morse);
  status.textContent = 'Mensaje enviado a ' + to;
  sendInput.value = '';
  sendOutput.value = '';
});

/* ============================================================
   INICIO
============================================================ */
sendHint.innerHTML = '<strong>Modo Morse:</strong> pulsación rápida de <code>espacio</code> = <code>•</code> · pulsación larga (≥600ms) = <code>-</code> · <code>,</code> separa letras · <code>Enter</code> separa palabras';
receiveHint.innerHTML = sendHint.innerHTML;

connectWS();
showView('send');
