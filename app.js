'use strict';

const sceneEl = document.querySelector('a-scene');
const fpsDisplay = document.getElementById('fps-counter');

// --- FPS ---
let frames = 0;
let lastTime = performance.now();
function updateFPS(now) {
  frames++;
  if (now - lastTime >= 1000) {
    fpsDisplay.textContent = 'FPS: ' + frames;
    frames = 0; lastTime = now;
  }
  requestAnimationFrame(updateFPS);
}
requestAnimationFrame(updateFPS);

function place(id, x, y, z, rx, ry, rz) {
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute('position', { x, y, z });
  if (rx !== undefined || ry !== undefined || rz !== undefined) {
    el.setAttribute('rotation', { x: rx || 0, y: ry || 0, z: rz || 0 });
  }
}

const panelCache = new Map();
function setPanelText(elementId, textLines, color, fontSize) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let entry = panelCache.get(elementId);
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter;
    entry = { canvas, ctx: canvas.getContext('2d'), texture };
    panelCache.set(elementId, entry);
  }
  const { canvas, ctx, texture } = entry;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color || '#FFFFFF';
  ctx.font = 'bold ' + (fontSize || 36) + 'px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lineHeight = (fontSize || 36) * 1.35;
  const startY = (canvas.height - (textLines.length - 1) * lineHeight) / 2;
  textLines.forEach((line, idx) => ctx.fillText(line, canvas.width / 2, startY + idx * lineHeight));
  texture.needsUpdate = true;
  el.setAttribute('material', 'src', texture);
}

let audioCtx = null;
function playTone(freq, type, duration) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + duration);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  } catch (e) { /* ignore */ }
}

// --- Уровни ---
const LEVELS = [
  { id: 1, title: 'УРОВЕНЬ 1: Классика', description: 'Обесточьте щиток и потушите огонь на столе (ОУ).', requiresPowerOff: true, requiresExtinguisher: 'co2', fireLocation: 'table' },
  { id: 2, title: 'УРОВЕНЬ 2: Вода!', description: 'Возгорание бумаги! Электричество не трогаем.', requiresPowerOff: false, requiresExtinguisher: 'water', fireLocation: 'table' },
  { id: 3, title: 'УРОВЕНЬ 3: Блокировка', description: 'Огонь на полу. Нужен ОУ, а затем обесточьте щиток.', requiresPowerOff: true, requiresExtinguisher: 'co2', fireLocation: 'floor' },
  { id: 4, title: 'УРОВЕНЬ 4: Ложная тревога', description: 'Пожара нет! Ничего не трогайте и просто уходите.', requiresPowerOff: false, requiresExtinguisher: null, fireLocation: 'none' },
  { id: 5, title: 'УРОВЕНЬ 5: Финал', description: 'Огонь на полу и на столе. Сначала ОУ, потом ток.', requiresPowerOff: true, requiresExtinguisher: 'co2', fireLocation: 'both' }
];

const urlParams = new URLSearchParams(window.location.search);
let currentLevelIndex = parseInt(urlParams.get('level')) || 1;
if (currentLevelIndex < 1 || currentLevelIndex > LEVELS.length) currentLevelIndex = 1;
const currentLevel = LEVELS[currentLevelIndex - 1];

let initialized = false;
let powerOff = false, hasCO2 = false, hasWater = false, fireOut = false;

// --- Анимация ---
const fireAnimations = { '1': { active: false, id: null }, '2': { active: false, id: null } };

function startFireEffect(zoneNum, containerId, lightId) {
  const container = document.getElementById(containerId);
  const fireLight = document.getElementById(lightId);
  if (!container) return;
  while (container.firstChild) container.removeChild(container.firstChild);

  const fireColors = ['#E53E3E', '#DD6B20', '#ECC94B'];
  const particles = [];

  for (let i = 0; i < 14; i++) {
    const el = document.createElement('a-icosahedron');
    el.setAttribute('radius', 0.14); el.setAttribute('material', 'shader: flat');
    container.appendChild(el);
    particles.push({ el, isSmoke: false, progress: Math.random(), speed: 0.015 + Math.random() * 0.015, offsetX: (Math.random() - 0.5) * 0.25, offsetZ: (Math.random() - 0.5) * 0.25, maxHeight: 0.65 + Math.random() * 0.25 });
  }
  for (let i = 0; i < 5; i++) {
    const el = document.createElement('a-icosahedron');
    el.setAttribute('radius', 0.16); el.setAttribute('color', '#2D3748');
    el.setAttribute('material', 'shader: flat; transparent: true; opacity: 0.45');
    container.appendChild(el);
    particles.push({ el, isSmoke: true, progress: Math.random(), speed: 0.008 + Math.random() * 0.006, offsetX: (Math.random() - 0.5) * 0.2, offsetZ: (Math.random() - 0.5) * 0.2, maxHeight: 1.2 + Math.random() * 0.3 });
  }

  fireAnimations[zoneNum].active = true;

  function animateFire() {
    if (!fireAnimations[zoneNum].active) return;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.progress += p.speed;
      if (p.progress >= 1) {
        p.progress = 0; p.offsetX = (Math.random() - 0.5) * 0.25; p.offsetZ = (Math.random() - 0.5) * 0.25;
        if (!p.isSmoke) p.el.setAttribute('color', fireColors[Math.floor(Math.random() * fireColors.length)]);
      }
      const y = (p.isSmoke ? 0.5 : 0) + p.progress * p.maxHeight;
      const sway = Math.sin(p.progress * Math.PI * 2 + i) * 0.04;
      const scale = p.isSmoke ? 0.5 + p.progress * 0.8 : Math.max(0.01, (1 - p.progress) * 1.2);
      p.el.object3D.position.set(p.offsetX * (1 - p.progress * 0.5) + sway, y, p.offsetZ * (1 - p.progress * 0.5));
      p.el.object3D.scale.set(scale, scale * 1.3, scale);
      p.el.object3D.rotation.y += 0.03;
    }
    if (fireLight) fireLight.setAttribute('intensity', 1.3 + Math.random() * 0.5);
    fireAnimations[zoneNum].id = requestAnimationFrame(animateFire);
  }
  if (fireAnimations[zoneNum].id) cancelAnimationFrame(fireAnimations[zoneNum].id);
  animateFire();
}

function stopFireEffect(zoneNum) {
  fireAnimations[zoneNum].active = false;
  if (fireAnimations[zoneNum].id) { cancelAnimationFrame(fireAnimations[zoneNum].id); fireAnimations[zoneNum].id = null; }
}

// --- Инициализация комнаты под конкретный уровень ---
function setupLevel() {
  setPanelText('btn-start-text', ['НАЧАТЬ'], '#FFFFFF', 64);
  setPanelText('shield-label', ['ВЫБЕРИТЕ ОГНЕТУШИТЕЛЬ'], '#FFFFFF', 46);
  setPanelText('lbl-water', ['ВОДА'], '#FFFFFF', 64);
  setPanelText('lbl-co2', ['ОУ (CO2)'], '#FFFFFF', 56);
  setPanelText('exit-label', ['ВЫХОД'], '#68D391', 64);

  powerOff = false; hasCO2 = false; hasWater = false; fireOut = false;
  document.getElementById('breaker-switch').setAttribute('color', '#E53E3E');
  setPanelText('breaker-label', ['ЩИТОК: ВКЛ'], '#FEB2B2', 52);
  
  if (currentLevel.fireLocation === 'table' || currentLevel.fireLocation === 'both') {
    document.getElementById('table-group').setAttribute('visible', 'true');
    startFireEffect('1', 'fire-particles-1', 'fire-light-1');
  }
  if (currentLevel.fireLocation === 'floor' || currentLevel.fireLocation === 'both') {
    document.getElementById('floor-fire-group').setAttribute('visible', 'true');
    startFireEffect('2', 'fire-particles-2', 'fire-light-2');
  }

  setPanelText('tutorial-text-plane', [
    currentLevel.title, currentLevel.description, '1. Изучите обстановку.', '2. Возьмите правильный инвентарь.', '3. Выполните действия и уходите.'
  ], '#FFFFFF', 30);
  setPanelText('status-text-plane', [currentLevel.title], '#FBD38D', 34);
  
  document.getElementById('tutorial-group').setAttribute('visible', 'true');
  refreshClickables();
}

// --- ИСПРАВЛЕНИЕ: Появление огнетушителя в руке ---
function takeExtinguisher(type) {
  const handSlot = document.getElementById('hand-slot');
  const extElement = document.getElementById(type === 'co2' ? 'ext-co2' : 'ext-water');
  
  if (!handSlot || !extElement) return;

  // 1. Скрываем его на щите
  extElement.setAttribute('visible', 'false');
  
  // 2. Создаем клон и прикрепляем к руке (камере)
  const clone = extElement.cloneNode(true);
  clone.setAttribute('visible', 'true');
  clone.setAttribute('id', 'held-extinguisher');
  clone.classList.remove('clickable'); // Чтобы по нему нельзя было кликнуть в руке
  
  // Задаем позицию прямо перед камерой
  clone.setAttribute('position', '0.5 -0.5 -1.2'); 
  clone.setAttribute('rotation', '0 0 0');
  clone.setAttribute('scale', '0.6 0.6 0.6'); 
  
  handSlot.appendChild(clone);
}

// --- Raycast ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downX = 0, downY = 0, pointerDown = false;
let clickableCache = [];

function refreshClickables() {
  clickableCache = [];
  document.querySelectorAll('.clickable').forEach(el => {
    if (!el.object3D) return;
    if (el.getAttribute('visible') === 'false' || el.getAttribute('visible') === false) return;
    let parent = el.parentElement; let isHidden = false;
    while (parent) {
      if (parent.getAttribute && (parent.getAttribute('visible') === 'false' || parent.getAttribute('visible') === false)) { isHidden = true; break; }
      parent = parent.parentElement;
    }
    if (!isHidden) clickableCache.push(el.object3D);
  });
}

sceneEl.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; pointerDown = true; }, { passive: true });
sceneEl.addEventListener('pointercancel', () => { pointerDown = false; }, { passive: true });

sceneEl.addEventListener('pointerup', (e) => {
  if (!pointerDown) return;
  pointerDown = false;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) return;
  const camEl = document.getElementById('camera');
  const camera = camEl ? camEl.getObject3D('camera') : null;
  if (!camera) return;
  if (e.pointerType === 'mouse') {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  } else { pointer.set(0, 0); }
  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObjects(clickableCache, true);
  if (intersects.length === 0) return;
  let obj = intersects[0].object;
  while (obj && (!obj.el || !obj.el.classList.contains('clickable'))) { obj = obj.parent; }
  if (obj && obj.el) handleInteract(obj.el.id, obj.el);
}, { passive: true });

function handleInteract(id, el) {
  if (id === 'btn-start') {
    document.getElementById('tutorial-group').setAttribute('visible', 'false');
    refreshClickables(); return;
  }
  if (el.classList.contains('teleport-pad')) {
    const p = el.object3D.position; place('rig', p.x, 0, p.z); playTone(320, 'triangle', 0.15); return;
  }
  if (id === 'breaker-switch') {
    if (powerOff) return;
    powerOff = true; el.setAttribute('color', '#48BB78');
    setPanelText('breaker-label', ['ЩИТОК: ОТКЛ'], '#68D391', 52);
    playTone(600, 'sine', 0.25);
    setPanelText('status-text-plane', ['Ток отключен.'], '#90CDF4', 34); return;
  }
  
  // --- Взятие огнетушителя ---
  if (id === 'ext-water' || id === 'ext-co2') {
    const isWater = id === 'ext-water';
    const correctExt = currentLevel.requiresExtinguisher;
    if ((isWater && correctExt === 'water') || (!isWater && correctExt === 'co2')) {
      if (isWater ? hasWater : hasCO2) return;
      if (isWater) hasWater = true; else hasCO2 = true;
      
      takeExtinguisher(isWater ? 'water' : 'co2'); // Вызываем функцию появления в руке
      
      setPanelText('status-text-plane', [(isWater ? 'Водяной взят!' : 'ОУ взят!') + ' Тушите огонь.'], '#90CDF4', 34);
      playTone(660, 'sine', 0.25); refreshClickables();
    } else {
      setPanelText('status-text-plane', ['ОШИБКА! На этом уровне нужен другой инвентарь.'], '#FC8181', 32);
      playTone(150, 'sawtooth', 0.4);
    } return;
  }
  
  if (el.classList.contains('fire-hitbox')) {
    if (fireOut) return;
    const correctExt = currentLevel.requiresExtinguisher;
    const hasCorrect = (correctExt === 'co2' && hasCO2) || (correctExt === 'water' && hasWater);
    if (!hasCorrect) {
      setPanelText('status-text-plane', ['ОПАСНО! Сначала возьмите правильный огнетушитель!'], '#FC8181', 34);
      playTone(150, 'sawtooth', 0.4); return;
    }
    fireOut = true;
    document.getElementById('table-group').setAttribute('visible', 'false');
    document.getElementById('floor-fire-group').setAttribute('visible', 'false');
    setPanelText('status-text-plane', ['Огонь потушен!'], '#68D391', 32);
    playTone(780, 'sine', 0.35); refreshClickables(); return;
  }
  
  if (id === 'exit-door') {
    let canExit = true;
    if (currentLevel.requiresExtinguisher && !fireOut) { canExit = false; setPanelText('status-text-plane', ['Сначала потушите огонь!'], '#FC8181', 32); }
    else if (currentLevel.requiresPowerOff && !powerOff) { canExit = false; setPanelText('status-text-plane', ['Дверь заперта! Обесточьте щиток.'], '#FC8181', 32); }
    if (!canExit) { playTone(150, 'sawtooth', 0.35); return; }
    
    place('exit-door', -0.5, 1.1, 0.5, 0, 75, 0);
    if (currentLevel.id < LEVELS.length) {
      setPanelText('status-text-plane', ['УРОВЕНЬ ПРОЙДЕН! Переход...'], '#68D391', 34);
      playTone(980, 'sine', 0.6);
      setTimeout(() => {
        window.location.href = `?level=${currentLevel.id + 1}`;
      }, 2000);
    } else {
      setPanelText('status-text-plane', ['ПОБЕДА! Все сценарии пройдены!'], '#68D391', 34);
      playTone(980, 'sine', 0.6);
    }
  }
}

function whenSceneReady(cb) {
  if (sceneEl.hasLoaded) { requestAnimationFrame(() => requestAnimationFrame(cb)); return; }
  sceneEl.addEventListener('loaded', () => { requestAnimationFrame(() => requestAnimationFrame(cb)); }, { once: true });
}

whenSceneReady(() => {
  if (initialized) return;
  initialized = true;
  setupLevel();
});
