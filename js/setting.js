document.addEventListener('DOMContentLoaded', async () => {
    // 1. Cek Akses
    const user = API.checkAuth();
    if (!user || (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN')) {
        return API.logout();
    }

    // 2. Isi nama sementara dari Local Storage biar form tidak kosong total saat loading
    document.getElementById('setNama').value = user.perusahaan || user.nama || "";

    // FIX: sebelumnya field hp/alamat/rekening/prefix dibaca dari localStorage,
    // padahal AuthService.login (backend) tidak pernah mengirim field itu -> form selalu kosong.
    // Sekarang ambil data asli dari backend via endpoint setting_perusahaan/get.
    try {
        const setting = await API.request('setting_perusahaan/get');
        document.getElementById('setNama').value = setting.namaPerusahaan || user.perusahaan || "";
        document.getElementById('setHp').value = setting.noHp && setting.noHp !== '-' ? setting.noHp : "";
        document.getElementById('setAlamat').value = setting.alamat && setting.alamat !== '-' ? setting.alamat : "";
        document.getElementById('setRekening').value = setting.rekeningTransfer && setting.rekeningTransfer !== '-' ? setting.rekeningTransfer : "";
        document.getElementById('setPrefixInv').value = setting.prefixInv || "INV";
        document.getElementById('setPrefixSj').value = setting.prefixSj || "SJ";
    } catch (error) {
        console.error("Gagal memuat data setting perusahaan:", error);
    }
});

// ==========================================
// FUNGSI SIMPAN PENGATURAN
// ==========================================
window.simpanPengaturan = async function() {
    const user = JSON.parse(localStorage.getItem('r22_user'));
    
    // 3. Kumpulkan data dari form (Nama variabel HARUS sesuai dengan Code.gs)
    const payload = {
        id: user.id, // Wajib dikirim agar backend tahu punya siapa
        nama: document.getElementById('setNama').value,
        hp: document.getElementById('setHp').value,
        alamat: document.getElementById('setAlamat').value,
        rekening: document.getElementById('setRekening').value,
        prefixInv: document.getElementById('setPrefixInv').value,
        prefixSj: document.getElementById('setPrefixSj').value
    };

    if (!payload.nama || !payload.hp) {
        return Swal.fire('Oops!', 'Nama Pangkalan dan Nomor HP tidak boleh kosong.', 'warning');
    }

    Swal.fire({ title: 'Menyimpan...', didOpen: () => Swal.showLoading() });

    try {
        // 4. Tembak API aslinya (bukan dummy loading lagi)
        await API.request('users/update-profile', payload);
        
        // 5. Update data di Local Storage agar tampilan berubah tanpa perlu login ulang
        user.perusahaan = payload.nama;
        user.nama = payload.nama; 
        user.hp = payload.hp;
        user.noHp = payload.hp;
        user.alamat = payload.alamat;
        user.rekening = payload.rekening;
        user.prefixInv = payload.prefixInv;
        user.prefixSj = payload.prefixSj;
        
        localStorage.setItem('r22_user', JSON.stringify(user));

        Swal.fire('Berhasil!', 'Pengaturan Pangkalan telah disimpan.', 'success').then(() => {
            window.location.reload(); // Refresh halaman agar data baru ter-render
        });
    } catch (error) {
        Swal.fire('Error', error.message || 'Gagal menyimpan pengaturan ke database.', 'error');
    }
};
