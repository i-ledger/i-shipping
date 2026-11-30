// ===== HELPER KEAMANAN (anti-XSS) =====
// esc(): escape semua data dari server/user sebelum masuk template innerHTML / Swal html.
function esc(v) {
    return String(v === undefined || v === null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// jsArg(): argumen string aman untuk atribut onclick="fn(${jsArg(x)})".
function jsArg(v) {
    return esc(JSON.stringify(String(v === undefined || v === null ? '' : v)));
}
// getFreshLocation(): ambil posisi GPS REALTIME saat ini (bukan cache / bukan lokasi terdaftar).
// maximumAge:0 = dilarang memakai posisi lama; error dibuat ramah supaya bisa ditampilkan ke driver.
function getFreshLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error('Perangkat tidak mendukung GPS.'));
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude, lng = pos.coords.longitude;
                if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) {
                    return reject(new Error('Posisi GPS tidak valid. Coba lagi di area terbuka.'));
                }
                resolve({ lat: lat.toFixed(6), lng: lng.toFixed(6), accuracy: Math.round(pos.coords.accuracy || 0) });
            },
            (err) => {
                const msg = err.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi untuk browser ini lalu coba lagi.'
                          : err.code === 3 ? 'GPS terlalu lama merespons. Pastikan GPS aktif lalu coba lagi.'
                          : 'Lokasi tidak bisa ditentukan. Aktifkan GPS lalu coba lagi.';
                reject(new Error(msg));
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
        );
    });
}

// safeUrl(): hanya izinkan http/https (blokir javascript:, data:, dll).
function safeUrl(u) {
    try {
        const x = new URL(String(u), location.href);
        return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : '';
    } catch (e) { return ''; }
}

const API_URL = "https://script.google.com/macros/s/AKfycbwaiWV-CYnqzKy7pVUnZHfgzk263T49EcqnbaQfputa_VjPTRZNQWU34eHyu0C6_M5G/exec";

const API = {
    request: async function(action, payload = {}, opts = {}) {
        const token = localStorage.getItem('r22_token');

        // Hanya masukkan token login JIKA payload.token belum diisi manual
        // (mencegah Token Reset dari email tertimpa oleh token login lama)
        if (token && !payload.token) {
            payload.token = token;
        }

        payload.action = action;
        try {
            const response = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
            const result = await response.json();

            // FIX: sebelumnya token expired/invalid cuma nongolin popup error generic,
            // token lama tetap tersimpan di localStorage sehingga user "kelihatan" tetap login
            // padahal setiap request berikutnya bakal gagal terus dengan error yang sama.
            // Sekarang dideteksi khusus dan otomatis logout + redirect ke halaman login.
            const isAuthError = result.status !== 200 && this._isTokenError(result.message);
            if (isAuthError) {
                this._forceLogoutExpired();
                // throw supaya pemanggil (mis. await API.request(...)) tetap berhenti di sini
                throw new Error(result.message || "Sesi Anda telah berakhir.");
            }

            if (result.status !== 200) throw new Error(result.message || "Terjadi kesalahan pada server.");
            return result.data;
        } catch (error) {
            // Untuk error auth, popup sudah/akan ditangani oleh _forceLogoutExpired,
            // jadi tidak perlu dobel Swal di sini.
            if (!opts.silent && !this._isTokenError(error.message)) {
                Swal.fire({ icon: 'error', title: 'Request Gagal', text: error.message, confirmButtonColor: '#ff4fa3' });
            }
            throw error;
        }
    },

    // FIX: helper baru untuk mendeteksi pesan error yang berkaitan dengan sesi/token
    _isTokenError: function(message) {
        if (!message) return false;
        // Catatan: "Akses ditolak: Role tidak diizinkan" SENGAJA tidak dimasukkan di sini,
        // karena itu masalah hak akses (role kurang), bukan sesi/token yang habis —
        // user tetap login sah, cuma tidak berhak mengakses fitur tsb.
        const msg = String(message).toLowerCase();
        return msg.includes("token tidak ditemukan") ||
               msg.includes("token tidak valid") ||
               msg.includes("expired");
    },

    // FIX: fungsi baru — auto logout ketika sesi terdeteksi habis/tidak valid
    _forceLogoutExpired: function() {
        // Hindari munculnya popup dobel kalau beberapa request gagal bersamaan
        if (this._loggingOut) return;
        this._loggingOut = true;

        localStorage.removeItem('r22_token');
        localStorage.removeItem('r22_user');

        Swal.fire({
            icon: 'warning',
            title: 'Sesi Berakhir',
            text: 'Sesi login Anda telah berakhir. Silakan login kembali.',
            confirmButtonColor: '#ff4fa3',
            allowOutsideClick: false
        }).then(() => {
            window.location.href = 'index.html';
        });
    },

    // FUNGSI: LUPA KATA SANDI
    forgotPassword: async function(email) {
        try {
            Swal.fire({ title: 'Memproses...', didOpen: () => Swal.showLoading() });
            const response = await this.request('auth/forgot-password', { email });
            Swal.fire({ icon: 'success', title: 'Berhasil!', text: 'Instruksi pemulihan kata sandi telah dikirim ke email Anda.', confirmButtonColor: '#ff4fa3' });
            return response;
        } catch (error) {
            return null;
        }
    },

    // FUNGSI: RESET KATA SANDI (DIPANGGIL DI HALAMAN RESET)
    resetPassword: async function(tokenReset, newPassword) {
        try {
            Swal.fire({ title: 'Menyimpan Sandi Baru...', didOpen: () => Swal.showLoading() });

            const response = await this.request('auth/reset-password', {
                token: tokenReset,
                newPassword: newPassword
            });

            Swal.fire({
                icon: 'success',
                title: 'Berhasil!',
                text: 'Kata sandi berhasil diperbarui. Silakan login dengan sandi baru.',
                confirmButtonColor: '#ff4fa3'
            }).then(() => {
                window.location.href = "index.html";
            });
            return response;
        } catch (error) {
            return null;
        }
    },

    checkAuth: function() {
        const token = localStorage.getItem('r22_token');
        const user = localStorage.getItem('r22_user');
        if (!token || !user) { window.location.href = 'index.html'; return null; }
        return JSON.parse(user);
    },

    logout: function() {
        localStorage.removeItem('r22_token');
        localStorage.removeItem('r22_user');
        window.location.href = 'index.html';
    }
};

// ==========================================
// FUNGSI PENCARIAN / FILTER TABEL REALTIME
// ==========================================
function filterTable(inputId, tbodyId) {
    const input = document.getElementById(inputId);
    const filter = input.value.toLowerCase();
    const tbody = document.getElementById(tbodyId);
    const trs = tbody.getElementsByTagName('tr');

    for (let i = 0; i < trs.length; i++) {
        if (trs[i].cells.length === 1 && trs[i].cells[0].colSpan > 1) continue;

        let rowText = trs[i].textContent.toLowerCase();

        if (rowText.includes(filter)) {
            trs[i].style.display = '';
        } else {
            trs[i].style.display = 'none';
        }
    }
}

async function genericDelete(action, id, refreshFunc) {
    const r = await Swal.fire({ title: 'Hapus data ini?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33' });
    if (r.isConfirmed) {
        await API.request(action, { id });
        Swal.fire('Terhapus!', '', 'success');
        refreshFunc();
    }
}
