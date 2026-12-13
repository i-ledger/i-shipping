const cameras = {
  Nota: { videoEl: 'videoNota', canvasEl: 'canvasNota', previewEl: 'previewNota' },
  Retur: { videoEl: 'videoRetur', canvasEl: 'canvasRetur', previewEl: 'previewRetur' },
  Bukti: { videoEl: 'videoBukti', canvasEl: 'canvasBukti', previewEl: 'previewBukti' },
};

// Resolusi 960x720: cukup jelas utk nota/bukti tapi ringan utk HP low-end & upload base64
const constraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 960 },
    height: { ideal: 720 }
  }
};

const OUTPUT_WIDTH = 960;
const OUTPUT_HEIGHT = 720;
const JPEG_QUALITY = 0.8; // kompres supaya file lebih kecil & upload lebih cepat

let activeStreams = {};

async function startCamera(key) {
  const video = document.getElementById(cameras[key].videoEl);

  // jangan buka stream baru kalau sudah ada yang aktif utk key ini
  if (activeStreams[key]) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    activeStreams[key] = stream;
    video.srcObject = stream;
    video.play();
  } catch (err) {
    alert('❌ Tidak bisa mengakses kamera: ' + err.message);
  }
}

function stopCamera(key) {
  const video = document.getElementById(cameras[key].videoEl);
  const stream = video.srcObject;
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  }
  delete activeStreams[key];
}

function takeSnapshot(key) {
  const video = document.getElementById(cameras[key].videoEl);
  const canvas = document.getElementById(cameras[key].canvasEl);
  const preview = document.getElementById(cameras[key].previewEl);

  // kamera belum siap -> jangan ambil foto kosong
  if (!video.videoWidth || !video.videoHeight) {
    alert('⚠️ Kamera belum siap, tunggu sebentar lalu coba lagi.');
    return;
  }

  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;

  const ctx = canvas.getContext('2d');

  const videoWidth = video.videoWidth;
  const videoHeight = video.videoHeight;
  const videoRatio = videoWidth / videoHeight;
  const outputRatio = OUTPUT_WIDTH / OUTPUT_HEIGHT;

  let sx, sy, sWidth, sHeight;

  if (videoRatio > outputRatio) {
    sHeight = videoHeight;
    sWidth = sHeight * outputRatio;
    sx = (videoWidth - sWidth) / 2;
    sy = 0;
  } else {
    sWidth = videoWidth;
    sHeight = sWidth / outputRatio;
    sx = 0;
    sy = (videoHeight - sHeight) / 2;
  }

  ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

  const dataURL = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  preview.src = dataURL;
  preview.classList.remove('hidden');
  video.classList.add('hidden');

  stopCamera(key);
  window[`foto${key}Base64`] = dataURL.split(',')[1];

  addRemoveButton(preview, key);
  const takeBtn = document.getElementById(`ambil${key}`);
  if (takeBtn) takeBtn.classList.add('hidden');

  // cek foto langsung ke server (AI) begitu selesai dijepret
  cekFotoSegera(key, window[`foto${key}Base64`]);
}

function addRemoveButton(previewEl, key) {
  removeExistingRemoveButton(previewEl);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.innerHTML = '❌';
  btn.className = 'remove-btn';

  btn.onclick = (e) => {
    e.preventDefault();
    resetFoto(key);
  };

  previewEl.parentElement.style.position = 'relative';
  previewEl.parentElement.appendChild(btn);
}

function removeExistingRemoveButton(previewEl) {
  const existing = previewEl.parentElement.querySelector('.remove-btn');
  if (existing) existing.remove();
}

/* =========================
   VALIDASI FOTO (AI)
========================= */

const fotoStatus = {}; // key -> 'checking' | 'ok'

function setStatusFoto(key, teks, warna) {
  const preview = document.getElementById(cameras[key].previewEl);
  let el = document.getElementById(`status${key}`);
  if (!teks) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('p');
    el.id = `status${key}`;
    preview.insertAdjacentElement('afterend', el);
  }
  el.className = 'mt-2 text-sm font-semibold ' + warna;
  el.textContent = teks;
}

// Kembalikan slot foto ke kondisi awal (kamera nyala lagi, tombol Ambil Foto muncul)
function resetFoto(key, nyalakan = true) {
  const c = cameras[key];
  const video = document.getElementById(c.videoEl);
  const preview = document.getElementById(c.previewEl);

  preview.removeAttribute('src');
  preview.classList.add('hidden');
  removeExistingRemoveButton(preview);
  setStatusFoto(key, null);
  delete window[`foto${key}Base64`];
  delete fotoStatus[key];

  const takeBtn = document.getElementById(`ambil${key}`);
  if (takeBtn) takeBtn.classList.remove('hidden');
  video.classList.remove('hidden');
  if (nyalakan) startCamera(key); else stopCamera(key);
}

// SHA-256 foto asli (hex). Dipakai server sebagai kunci cache, supaya foto yang sudah lolos
// tidak diperiksa ulang saat Submit walaupun yang dikirim untuk pengecekan hanya versi kecil.
async function sidikFoto(b64) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b64));
    return Array.from(new Uint8Array(buf)).map(x => x.toString(16).padStart(2, '0')).join('');
  } catch (e) { return ''; }
}

// Versi kecil foto (640x480) khusus untuk pengecekan AI -> upload jauh lebih cepat
function fotoKecil(key) {
  const src = document.getElementById(cameras[key].canvasEl);
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  c.getContext('2d').drawImage(src, 0, 0, 640, 480);
  return c.toDataURL('image/jpeg', 0.65).split(',')[1];
}

async function cekFotoSegera(key, b64) {
  fotoStatus[key] = 'checking';
  setStatusFoto(key, '⏳ Memeriksa foto...', 'text-gray-500');
  try {
    const kecil = fotoKecil(key);
    const sidik = await sidikFoto(b64);
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'cekFoto', payload: { jenis: key, foto: kecil, sidik: sidik } })
    });
    const r = await res.json();
    if (window[`foto${key}Base64`] !== b64) return; // driver sudah ganti / hapus foto

    if (r.status === 'foto_ditolak') {
      tolakFoto(r.ditolak); // didefinisikan di index.html, sekaligus mereset slot
      return;
    }
    if (r.debug) console.log('Hasil cek AI', key, r.debug);

    if (r.status === 'ok' && r.dicek) {
      fotoStatus[key] = 'ok';
      setStatusFoto(key, '✅ Foto sesuai', 'text-green-600');
    } else if (r.status === 'unchecked') {
      // AI gagal memeriksa -> jujur ke driver, jangan bilang "sesuai"
      console.warn('Cek foto gagal:', r.alasan);
      fotoStatus[key] = 'ok';
      setStatusFoto(key, '⚠️ Foto belum bisa diperiksa otomatis (' + r.alasan + ')', 'text-orange-600');
    } else {
      // respons tak terduga (mis. error dari server)
      console.warn('Respons cek foto:', r);
      fotoStatus[key] = 'ok';
      setStatusFoto(key, '⚠️ Foto belum bisa diperiksa otomatis', 'text-orange-600');
    }
  } catch (e) {
    if (window[`foto${key}Base64`] !== b64) return;
    console.warn('Cek foto error jaringan:', e);
    fotoStatus[key] = 'ok'; // jaringan gagal: jangan blokir driver, tapi jangan tulis "sesuai"
    setStatusFoto(key, '⚠️ Foto belum bisa diperiksa otomatis (jaringan)', 'text-orange-600');
  }
}

/* =========================
   EVENT KHUSUS
========================= */

// Retur
const returInput = document.getElementById('retur');
returInput.addEventListener('input', (e) => {
  const val = parseInt(e.target.value);
  const container = document.getElementById('returFotoContainer');
  const video = document.getElementById(cameras['Retur'].videoEl);
  const preview = document.getElementById(cameras['Retur'].previewEl);

  if (val > 0) {
    container.classList.remove('hidden');
    // kalau sudah ada foto retur, jangan ditimpa
    if (!window.fotoReturBase64) {
      preview.classList.add('hidden');
      video.classList.remove('hidden');
      startCamera('Retur');
    }
  } else {
    container.classList.add('hidden');
    stopCamera('Retur');
  }
});

// Foto Pemilik + Pangkalan
const pembayaranInput = document.getElementById('pembayaran');
pembayaranInput.addEventListener('change', (e) => {
  const show = e.target.value === 'Ya';
  const container = document.getElementById('buktiTransferContainer');
  const video = document.getElementById(cameras['Bukti'].videoEl);
  const preview = document.getElementById(cameras['Bukti'].previewEl);

  container.classList.toggle('hidden', !show);
  if (show) {
    if (!window.fotoBuktiBase64) {
      preview.classList.add('hidden');
      video.classList.remove('hidden');
      startCamera('Bukti');
    }
  } else {
    stopCamera('Bukti');
  }
});

// Kamera Pangkalan langsung aktif saat halaman dimuat
window.addEventListener('DOMContentLoaded', () => {
  const video = document.getElementById(cameras['Nota'].videoEl);
  const preview = document.getElementById(cameras['Nota'].previewEl);
  preview.classList.add('hidden');
  video.classList.remove('hidden');
  startCamera('Nota');

  ['Nota', 'Retur', 'Bukti'].forEach(k => {
    const btn = document.getElementById(`ambil${k}`);
    if (!btn) console.warn(`Tombol ambil${k} tidak ditemukan di HTML`);
  });
});

// matikan semua kamera yang masih aktif saat halaman ditinggalkan
window.addEventListener('beforeunload', () => {
  Object.keys(activeStreams).forEach(key => stopCamera(key));
});
