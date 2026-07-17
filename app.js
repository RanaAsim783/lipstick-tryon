// ═══════════════════════════════════════════════════════════════════
//  VIRTUAL LIPSTICK TRY-ON — app.js
//  Core principles:
//  - MediaPipe Face Mesh 468-point model
//  - Multiply blend: result = (original × shade_color) / 255
//  - Gloss simulation: radial white gradient on lip highlights
//  - Original photo never overwritten
// ═══════════════════════════════════════════════════════════════════

// ── Lip landmark indices ─────────────────────────────────────────
const OUTER_LIP = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409,
  291, 375, 321, 405, 314, 17, 84, 181, 91, 146
];
const UPPER_LIP_CENTER = 0;
const LOWER_LIP_CENTER = 17;

// ── DOM elements ─────────────────────────────────────────────────
const productGrid    = document.getElementById('product-grid');
const modalOverlay   = document.getElementById('modal-overlay');
const modalClose     = document.getElementById('modal-close');
const modalShadeName = document.getElementById('modal-shade-name');
const modalOptions   = document.getElementById('modal-options');
const modalCamera    = document.getElementById('modal-camera');
const modalResult    = document.getElementById('modal-result');
const optUpload      = document.getElementById('opt-upload');
const optCamera      = document.getElementById('opt-camera');
const uploadInput    = document.getElementById('upload-input');
const video          = document.getElementById('video');
const captureBtn     = document.getElementById('capture-btn');
const canvas         = document.getElementById('canvas');
const ctx            = canvas.getContext('2d');
const retakeBtn      = document.getElementById('retake-btn');
const statusMsg      = document.getElementById('status-msg');

// ── App state ────────────────────────────────────────────────────
let currentShade      = null;
let capturedImageData = null;
let lastLandmarks     = null;
let faceMesh          = null;

// ═══════════════════════════════════════════════════════════════════
//  1. MEDIAPIPE FACE MESH
// ═══════════════════════════════════════════════════════════════════
function initFaceMesh() {
  faceMesh = new FaceMesh({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
  });

  faceMesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });

  faceMesh.onResults(onFaceMeshResults);
}

function onFaceMeshResults(results) {
  if (
    results.multiFaceLandmarks &&
    results.multiFaceLandmarks.length > 0
  ) {
    lastLandmarks = results.multiFaceLandmarks[0];
    setStatus('');
    applyLipColor();
  } else {
    if (capturedImageData) ctx.putImageData(capturedImageData, 0, 0);
    setStatus('No face detected. Please try a clearer, well-lit photo.');
  }
}

// ═══════════════════════════════════════════════════════════════════
//  2. PRODUCT GRID — built from shades.json
// ═══════════════════════════════════════════════════════════════════
async function loadShades() {
  try {
    const res  = await fetch('shades.json');
    const data = await res.json();
    buildProductGrid(data.shades);
  } catch (err) {
    console.error('Could not load shades.json:', err);
  }
}

function buildProductGrid(shades) {
  shades.forEach(shade => {
    const card = document.createElement('div');
    card.className = 'product-card';

    // Lipstick SVG with shade color on bullet
    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'lipstick-img-wrapper';
    imgWrapper.innerHTML = lipstickSVG(shade.hex);

    // Try Shade button
    const btn = document.createElement('button');
    btn.className = 'try-shade-btn';
    btn.textContent = 'Try Shade';
    btn.addEventListener('click', () => openModal(shade));

    // Product name
    const name = document.createElement('div');
    name.className = 'product-name';
    name.textContent = shade.name;

    card.appendChild(imgWrapper);
    card.appendChild(btn);
    card.appendChild(name);
    productGrid.appendChild(card);
  });
}

// ── Lipstick SVG icon — bullet color matches shade ───────────────
function lipstickSVG(hex) {
  return `
    <svg viewBox="0 0 100 160" xmlns="http://www.w3.org/2000/svg">
      <!-- Tube body -->
      <rect x="35" y="90" width="30" height="55" rx="4" fill="#1a1a1a"/>
      <!-- Tube band -->
      <rect x="33" y="85" width="34" height="12" rx="3" fill="#2d2d2d"/>
      <!-- Silver collar -->
      <rect x="32" y="78" width="36" height="10" rx="2" fill="#c0c0c0"/>
      <!-- Bullet body -->
      <rect x="36" y="30" width="28" height="50" fill="${hex}"/>
      <!-- Bullet tip -->
      <polygon points="36,30 64,30 64,18 50,8" fill="${hex}" opacity="0.9"/>
      <!-- Highlight -->
      <rect x="38" y="20" width="6" height="35" rx="3"
            fill="rgba(255,255,255,0.2)"/>
    </svg>
  `;
}

// ═══════════════════════════════════════════════════════════════════
//  3. MODAL — open / close
// ═══════════════════════════════════════════════════════════════════
function openModal(shade) {
  currentShade = shade;
  modalShadeName.textContent = shade.name;
  showModalSection('options');
  modalOverlay.classList.add('active');
}

function closeModal() {
  modalOverlay.classList.remove('active');
  stopCamera();
  resetModalState();
}

function showModalSection(section) {
  modalOptions.style.display = section === 'options' ? 'flex' : 'none';
  modalCamera.classList.toggle('active', section === 'camera');
  modalResult.classList.toggle('active', section === 'result');
}

// Close on X button
modalClose.addEventListener('click', closeModal);

// Close on clicking dark overlay background
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

// ═══════════════════════════════════════════════════════════════════
//  4. UPLOAD OPTION
// ═══════════════════════════════════════════════════════════════════
optUpload.addEventListener('click', () => {
  uploadInput.click();
});

uploadInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      const { w, h } = constrainSize(img.width, img.height);
      canvas.width  = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      capturedImageData = ctx.getImageData(0, 0, w, h);
      showModalSection('result');
      setStatus('Detecting your face...');
      runFaceMesh();
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
  uploadInput.value = '';
});

// ═══════════════════════════════════════════════════════════════════
//  5. CAMERA OPTION
// ═══════════════════════════════════════════════════════════════════
optCamera.addEventListener('click', async () => {
  showModalSection('camera');
  await startCamera();
});

async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720, facingMode: 'user' }
    });
    video.srcObject = stream;
  } catch (err) {
    console.error('Camera error:', err);
    showModalSection('options');
    setStatus('Camera access denied. Please upload a photo instead.');
  }
}

function stopCamera() {
  if (video.srcObject) {
    video.srcObject.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  }
}

captureBtn.addEventListener('click', () => {
  if (!video.videoWidth) return;

  const { w, h } = constrainSize(video.videoWidth, video.videoHeight);
  canvas.width  = w;
  canvas.height = h;
  ctx.drawImage(video, 0, 0, w, h);
  capturedImageData = ctx.getImageData(0, 0, w, h);

  stopCamera();
  showModalSection('result');
  setStatus('Detecting your face...');
  runFaceMesh();
});

// ═══════════════════════════════════════════════════════════════════
//  6. RUN FACE MESH ON PHOTO
// ═══════════════════════════════════════════════════════════════════
async function runFaceMesh() {
  ctx.putImageData(capturedImageData, 0, 0);
  await faceMesh.send({ image: canvas });
}

// ═══════════════════════════════════════════════════════════════════
//  7. LIP MASK + MULTIPLY BLEND
//  Formula: result = (original × shade_color) / 255
// ═══════════════════════════════════════════════════════════════════
function applyLipColor() {
  if (!capturedImageData || !lastLandmarks || !currentShade) return;

  const W = canvas.width;
  const H = canvas.height;

  // Always restore original untouched photo first
  ctx.putImageData(capturedImageData, 0, 0);

  // Clip to lip outline polygon
  ctx.save();
  traceLipPolygon(OUTER_LIP, W, H);
  ctx.clip();

  // Multiply blend — preserves skin texture and lip shadows
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle  = currentShade.hex;
  ctx.globalAlpha = 0.88;
  ctx.fill();

  ctx.restore();

  // Gloss overlay for gloss finish only
  if (currentShade.finish === 'gloss') {
    applyGloss(W, H);
  }

  setStatus('');
}

function traceLipPolygon(indices, W, H) {
  ctx.beginPath();
  indices.forEach((index, i) => {
    const pt = lastLandmarks[index];
    i === 0
      ? ctx.moveTo(pt.x * W, pt.y * H)
      : ctx.lineTo(pt.x * W, pt.y * H);
  });
  ctx.closePath();
}

// ═══════════════════════════════════════════════════════════════════
//  8. GLOSS SIMULATION
//  Screen blend radial white gradient at lip highlight points
// ═══════════════════════════════════════════════════════════════════
function applyGloss(W, H) {
  const upper = lastLandmarks[UPPER_LIP_CENTER];
  const lower = lastLandmarks[LOWER_LIP_CENTER];

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  drawGlossSpot(upper.x * W, upper.y * H, 18, 8,  0.45);
  drawGlossSpot(lower.x * W, lower.y * H, 24, 11, 0.35);
  ctx.restore();
}

function drawGlossSpot(cx, cy, rx, ry, opacity) {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
  grad.addColorStop(0, `rgba(255,255,255,${opacity})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// ═══════════════════════════════════════════════════════════════════
//  9. RETAKE
// ═══════════════════════════════════════════════════════════════════
retakeBtn.addEventListener('click', () => {
  capturedImageData = null;
  lastLandmarks     = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  setStatus('');
  showModalSection('options');
  uploadInput.value = '';
});

// ═══════════════════════════════════════════════════════════════════
//  10. HELPERS
// ═══════════════════════════════════════════════════════════════════
function constrainSize(w, h, maxW = 1280) {
  if (w <= maxW) return { w, h };
  const ratio = maxW / w;
  return { w: maxW, h: Math.round(h * ratio) };
}

function setStatus(msg) {
  statusMsg.textContent = msg;
}

function resetModalState() {
  capturedImageData = null;
  lastLandmarks     = null;
  currentShade      = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  setStatus('');
  uploadInput.value = '';
  showModalSection('options');
}

// ═══════════════════════════════════════════════════════════════════
//  BOOT
// ═══════════════════════════════════════════════════════════════════
initFaceMesh();
loadShades();