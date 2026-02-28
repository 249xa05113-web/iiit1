/* ═══════════════════════════════════════════
   SeedGuard AI – Frontend Logic
   ═══════════════════════════════════════════ */

const API_BASE = 'http://localhost:5050';
let selectedFile = null;
let currentResults = null;

// ── DOM refs ─────────────────────────────
const dropZone      = document.getElementById('drop-zone');
const fileInput     = document.getElementById('file-input');
const dropContent   = document.getElementById('drop-content');
const dropPreview   = document.getElementById('drop-preview');
const previewImg    = document.getElementById('preview-img');
const previewName   = document.getElementById('preview-name');
const previewSize   = document.getElementById('preview-size');
const btnBrowse     = document.getElementById('btn-browse');
const btnClear      = document.getElementById('btn-clear');
const btnAnalyze    = document.getElementById('btn-analyze');
const btnLoader     = document.getElementById('btn-loader');
const btnReset      = document.getElementById('btn-reset');
const statusDot     = document.getElementById('status-dot');
const statusText    = document.getElementById('status-text');
const resultsIdle   = document.getElementById('results-idle');
const resultsLoad   = document.getElementById('results-loading');
const resultsCont   = document.getElementById('results-content');
const scanImg       = document.getElementById('scan-img');

// ── Health Check ─────────────────────────
async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      statusDot.className  = 'status-dot online';
      statusText.textContent = 'AI Model Online';
    } else {
      throw new Error('not ok');
    }
  } catch {
    statusDot.className  = 'status-dot offline';
    statusText.textContent = 'Backend Offline';
  }
}
checkHealth();
setInterval(checkHealth, 15000);

// ── Nav scroll ───────────────────────────
document.getElementById('nav-how').addEventListener('click', () => {
  document.getElementById('how-section').scrollIntoView({ behavior: 'smooth' });
});

// ── Drop Zone events ──────────────────────
dropZone.addEventListener('click', e => {
  if (!e.target.closest('.btn-clear') && !e.target.closest('#drop-preview img')) {
    fileInput.click();
  }
});
btnBrowse.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
fileInput.addEventListener('change', e => { if (e.target.files[0]) setFile(e.target.files[0]); });

dropZone.addEventListener('dragover',  e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', ()  => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop',      e  => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) setFile(file);
});

btnClear.addEventListener('click', e => { e.stopPropagation(); clearFile(); });

function setFile(file) {
  selectedFile = file;
  const reader = new FileReader();
  reader.onload = ev => {
    previewImg.src      = ev.target.result;
    previewName.textContent = file.name.length > 30 ? file.name.slice(0, 27) + '…' : file.name;
    previewSize.textContent = formatBytes(file.size);
    dropContent.classList.add('hidden');
    dropPreview.classList.remove('hidden');
    btnAnalyze.disabled = false;
  };
  reader.readAsDataURL(file);
}

function clearFile() {
  selectedFile = null;
  fileInput.value = '';
  previewImg.src = '';
  dropContent.classList.remove('hidden');
  dropPreview.classList.add('hidden');
  btnAnalyze.disabled = true;
}

function formatBytes(b) {
  if (b < 1024)         return b + ' B';
  if (b < 1024 * 1024)  return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(2) + ' MB';
}

// ── Sample seeds ─────────────────────────
document.querySelectorAll('.sample-card').forEach(card => {
  card.addEventListener('click', () => simulateSampleUpload(card.dataset.type));
});

function simulateSampleUpload(type) {
  // Create a synthetic canvas image to simulate a sample
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const palettes = {
    wheat:   { bg: '#c8a86b', spots: ['#a07840','#d4b880','#8b6330'] },
    maize:   { bg: '#f5c842', spots: ['#d4a82a','#e8b835','#ffd060'] },
    rice:    { bg: '#e8e0cc', spots: ['#d0c8ac','#f0e8d0','#c0b898'] },
    soybean: { bg: '#8b9e52', spots: ['#6b7e3a','#a0b060','#707a40'] },
  };
  const pal = palettes[type] || palettes.wheat;

  // Background
  ctx.fillStyle = '#e8e0d0';
  ctx.fillRect(0,0,256,256);

  // Draw 5-7 seed shapes
  for (let i = 0; i < 7; i++) {
    const x = 30 + Math.random() * 200;
    const y = 30 + Math.random() * 200;
    const w = 28 + Math.random() * 20;
    const h = 14 + Math.random() * 10;
    const angle = Math.random() * Math.PI;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, w/2, h/2, 0, 0, Math.PI*2);
    const grad = ctx.createRadialGradient(-w*0.1, -h*0.1, 0, 0, 0, w/1.8);
    grad.addColorStop(0, pal.spots[0]);
    grad.addColorStop(0.5, pal.bg);
    grad.addColorStop(1, pal.spots[2]);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.restore();
  }

  canvas.toBlob(blob => {
    const file = new File([blob], `${type}_sample.png`, { type: 'image/png' });
    setFile(file);
  }, 'image/png');
}

// ── Analyze ───────────────────────────────
btnAnalyze.addEventListener('click', analyzeImage);

async function analyzeImage() {
  if (!selectedFile) return;

  setLoadingState(true);
  animateLoadingSteps();

  const formData = new FormData();
  formData.append('image', selectedFile);

  try {
    const res = await fetch(`${API_BASE}/analyze`, { method: 'POST', body: formData });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Analysis failed');
    }
    const data = await res.json();
    currentResults = data;
    // ===== SIMPLE REAL / FAKE DISPLAY =====
// ===== SIMPLE REAL / FAKE DISPLAY =====
const verdictLabel = document.getElementById("verdict-label");
const verdictIcon = document.getElementById("verdict-icon");

// backend may send result OR verdict
const verdict = data.verdict || data.result || "unknown";

if (verdict.toLowerCase().includes("authentic")) {
    verdictLabel.textContent = "✅ REAL SEED";
    verdictIcon.textContent = "🌱";
} else {
    verdictLabel.textContent = "❌ FAKE SEED";
    verdictIcon.textContent = "⚠️";
}
    await delay(2400); // Let animation complete
    showResults(data);
  } catch (err) {
    setLoadingState(false);
    showError(err.message);
  }
}

// ── Loading animation ─────────────────────
function animateLoadingSteps() {
  const steps = ['step-1','step-2','step-3','step-4'];
  steps.forEach(id => {
    const el = document.getElementById(id);
    el.classList.remove('active','done');
  });

  let i = 0;
  const interval = setInterval(() => {
    if (i > 0) {
      document.getElementById(steps[i-1]).classList.remove('active');
      document.getElementById(steps[i-1]).classList.add('done');
    }
    if (i < steps.length) {
      document.getElementById(steps[i]).classList.add('active');
      i++;
    } else {
      clearInterval(interval);
    }
  }, 550);
}

function setLoadingState(loading) {
  if (loading) {
    resultsIdle.classList.add('hidden');
    resultsCont.classList.add('hidden');
    resultsLoad.classList.remove('hidden');
    scanImg.src = previewImg.src;
    btnAnalyze.disabled = true;
    document.getElementById('btn-loader').classList.remove('hidden');
    document.querySelector('.btn-icon').classList.add('hidden');
    document.querySelector('.btn-text').textContent = 'Analyzing…';
  } else {
    resultsLoad.classList.add('hidden');
    document.getElementById('btn-loader').classList.add('hidden');
    document.querySelector('.btn-icon').classList.remove('hidden');
    document.querySelector('.btn-text').textContent = 'Analyze Seed';
    btnAnalyze.disabled = false;
  }
}

// ── Show Results ──────────────────────────
function showResults(data) {
  resultsLoad.classList.add('hidden');
  document.getElementById('btn-loader').classList.add('hidden');
  document.querySelector('.btn-icon').classList.remove('hidden');
  document.querySelector('.btn-text').textContent = 'Analyze Seed';

  const isGenuine = data.label === 'Genuine';
  const score     = data.authenticity_score;
  const color     = isGenuine ? '#22c55e' : '#ef4444';

  // Verdict badge
  const badge = document.getElementById('verdict-badge');
  badge.className = 'verdict-badge ' + (isGenuine ? 'genuine' : 'counterfeit');
  document.getElementById('verdict-icon').textContent = isGenuine ? '✅' : '❌';
  document.getElementById('verdict-label').textContent = data.label;
const finalResult = document.getElementById("finalResult");

const verdict = data.verdict || data.label || "unknown";

if (verdict.toLowerCase().includes("authentic") ||
    verdict.toLowerCase().includes("genuine")) {

    finalResult.innerText = "✅ REAL SEED";
    finalResult.style.color = "#22c55e";

} else {

    finalResult.innerText = "❌ FAKE SEED";
    finalResult.style.color = "#ef4444";
}

  // Confidence
  document.getElementById('confidence-chip').textContent = data.confidence_band;

  // Meta
  document.getElementById('meta-filename').textContent  = data.filename;
  document.getElementById('meta-verdict').textContent   = data.label;
  document.getElementById('meta-confidence').textContent = data.confidence_band;

  // Score ring
  const ringFill  = document.getElementById('ring-fill');
  const scoreNum  = document.getElementById('score-num');
  const circumference = 2 * Math.PI * 56; // ≈ 352
  ringFill.style.stroke = color;
  const offset = circumference - (score / 100) * circumference;
  ringFill.style.strokeDashoffset = offset;
  scoreNum.style.color = color;
  animateCount(scoreNum, 0, Math.round(score), 1400);

  // Images
  document.getElementById('heatmap-original').src = `data:image/png;base64,${data.thumbnail_b64}`;
  document.getElementById('heatmap-img').src       = `data:image/png;base64,${data.heatmap_b64}`;

  // Feature bars
  renderFeatureBars(data.feature_scores, color);

  // Radar
  renderRadar(data.feature_scores, color);

  resultsCont.classList.remove('hidden');
  btnAnalyze.disabled = false;
}

function showError(msg) {
  resultsIdle.classList.remove('hidden');
  resultsIdle.querySelector('h3').textContent = 'Analysis Failed';
  resultsIdle.querySelector('p').innerHTML =
    `<span style="color:#ef4444">${msg}</span><br/><br/>Make sure the Python backend is running on port 5050.`;
}

// ── Feature Bars ──────────────────────────
function renderFeatureBars(features, accentColor) {
  const container = document.getElementById('feature-bars');
  container.innerHTML = '';

  const featureColors = {
    'Color Uniformity':   '#6ee7b7',
    'Shape Regularity':   '#60a5fa',
    'Texture Uniformity': '#a78bfa',
    'Edge Sharpness':     '#fbbf24',
    'Surface Quality':    '#34d399',
  };

  Object.entries(features).forEach(([name, value]) => {
    const row = document.createElement('div');
    row.className = 'feature-bar-row';

    const col = featureColors[name] || accentColor;
    const quality = value >= 75 ? '✓' : value >= 50 ? '~' : '✗';
    const qualColor = value >= 75 ? '#22c55e' : value >= 50 ? '#f59e0b' : '#ef4444';

    row.innerHTML = `
      <div class="feature-bar-label">
        <span>${name}</span>
        <span style="color:${qualColor};font-size:0.85rem">${quality} ${value}%</span>
      </div>
      <div class="feature-bar-track">
        <div class="feature-bar-fill" style="background:linear-gradient(90deg,${col}99,${col});width:0%"
             data-target="${value}"></div>
      </div>`;
    container.appendChild(row);
  });

  // Animate bars after paint
  requestAnimationFrame(() => {
    setTimeout(() => {
      container.querySelectorAll('.feature-bar-fill').forEach(bar => {
        bar.style.width = bar.dataset.target + '%';
      });
    }, 80);
  });
}

// ── Radar Chart ───────────────────────────
function renderRadar(features, accentColor) {
  const canvas = document.getElementById('radar-canvas');
  const ctx    = canvas.getContext('2d');
  const labels = Object.keys(features);
  const values = Object.values(features).map(v => v / 100);
  const N      = labels.length;
  const cx     = canvas.width / 2;
  const cy     = canvas.height / 2;
  const R      = 100;

  function angleFor(i) { return (i / N) * Math.PI * 2 - Math.PI / 2; }
  function point(i, r) {
    const a = angleFor(i);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Grid rings
  [0.25, 0.5, 0.75, 1].forEach(fraction => {
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const [x, y] = point(i, R * fraction);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Spokes
  for (let i = 0; i < N; i++) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const [x, y] = point(i, R);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Data polygon
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    const [x, y] = point(i, R * values[i]);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  grad.addColorStop(0, accentColor + '55');
  grad.addColorStop(1, accentColor + '18');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Dots
  for (let i = 0; i < N; i++) {
    const [x, y] = point(i, R * values[i]);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();
    ctx.strokeStyle = '#0e1420';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Labels
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  ctx.font = '10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < N; i++) {
    const [x, y] = point(i, R + 18);
    const short = labels[i].replace(' Uniformity','').replace(' Regularity','').replace(' Sharpness','');
    ctx.fillText(short, x, y);
  }
}

// ── Reset ─────────────────────────────────
btnReset.addEventListener('click', () => {
  resultsCont.classList.add('hidden');
  resultsIdle.classList.remove('hidden');
  resultsIdle.querySelector('h3').textContent = 'Awaiting Analysis';
  resultsIdle.querySelector('p').innerHTML = 'Upload a seed image and click <strong>Analyze Seed</strong> to get your authenticity report.';
  clearFile();
  currentResults = null;

  // Reset ring
  document.getElementById('ring-fill').style.strokeDashoffset = '352';
  document.getElementById('score-num').textContent = '0';
});

// ── Helpers ───────────────────────────────
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function animateCount(el, from, to, duration) {
  const start = performance.now();
  function update(now) {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}
