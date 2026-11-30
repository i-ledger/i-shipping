// Variabel global untuk menyimpan cache data user agar tidak perlu di-pass lewat HTML string
window.cachedUsers = [];

document.addEventListener('DOMContentLoaded', async () => {
    const user = API.checkAuth();
    if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') return API.logout();

    // Setup identitas di Header
    document.getElementById('userName').textContent = user.nama;
    document.getElementById('userRole').textContent = user.role;
    if(document.getElementById('companyName')) {
        document.getElementById('companyName').textContent = user.perusahaan || "Perusahaan Saya";
    }

    // Cek Notifikasi Approval
    try {
        const pending = await API.request('users/pending');
        if (pending && pending.length > 0) {
            const badge = document.getElementById('notifBadge');
            if(badge) badge.classList.remove('hidden');
        }
    } catch (e) {
        console.log("Gagal cek notifikasi");
    }

    // Load data tabel
    loadUsers();
});

// ==========================================
// 1. RENDER DATA PENGGUNA
// ==========================================
window.loadUsers = async function() {
    const driverBody = document.getElementById('driverBody');
    const customerBody = document.getElementById('customerBody');
    
    try {
        const users = await API.request('users/approved');
        
        // Simpan ke dalam cache global agar bisa diakses instant oleh fungsi Edit & Hapus
        window.cachedUsers = users;
        
        const drivers = users.filter(u => u.role === 'DRIVER' || u.role === 'MARKETING');
        const customers = users.filter(u => u.role === 'CUSTOMER');

        // Helper untuk render baris
        const renderRow = (u, colorClass, isDriver) => {
            // PERBAIKAN: Perbaikan sintaks URL ke format Google Maps resmi (q=lat,lng)
            const mapLink = (u.latitude && u.longitude && u.latitude !== '-' && u.longitude !== '-') 
                ? `<a href="https://www.google.com/maps?q=${encodeURIComponent(u.latitude)},${encodeURIComponent(u.longitude)}" 
                     target="_blank" 
                     class="text-blue-600 font-bold hover:underline">📍 Buka Peta</a>` 
                : '<span class="text-gray-400">-</span>';

            // Ringan & Cepat: Hanya melempar u.id ke dalam parameter function HTML
            return `
            <tr class="border-b border-gray-100 hover:bg-${colorClass}-50 transition">
                <td class="p-3 text-center">
                    <input type="checkbox" value="${esc(u.id)}" class="${colorClass === 'blue' ? 'driver' : 'customer'}-checkbox w-4 h-4 ${colorClass === 'blue' ? 'text-blue-600' : 'text-purple-600'} rounded">
                </td>
                <td class="p-3 font-bold text-gray-800">${esc(u.nama)}${u.role === 'MARKETING' ? ' <span class="ml-1 text-[9px] font-bold bg-pink-100 text-pink-600 px-2 py-0.5 rounded-full uppercase">Pemasaran</span>' : ''}</td>
                <td class="p-3">
                    <p class="text-gray-600">${esc(u.email)}</p>
                    <p class="text-xs font-bold text-gray-400">${esc(u.noHp || '-')}</p>
                </td>
                <td class="p-3 text-sm text-gray-600 truncate max-w-[150px]" title="${esc(u.alamat || '-')}">${esc(u.alamat || '-')}</td>
                
                ${!isDriver ? `<td class="p-3 text-sm">${mapLink}</td>` : ''}
                
                <td class="p-3 text-center space-x-2">
                    <button onclick="bukaEditModal(${jsArg(u.id)})" class="text-blue-500 hover:text-blue-700 bg-blue-50 p-2 rounded transition" title="Edit">
                        ✏️ Edit
                    </button>
                    <button onclick="hapusUser(${jsArg(u.id)})" class="text-red-500 hover:text-red-700 bg-red-50 p-2 rounded transition" title="Hapus">
                        🗑️ Hapus
                    </button>
                </td>
            </tr>`;
        };

        // RENDER DRIVER (Tanpa Peta)
        if (drivers.length === 0) {
            driverBody.innerHTML = `<tr><td colspan="4" class="text-center p-6 text-gray-500 font-bold">Belum ada Driver aktif.</td></tr>`;
        } else {
            driverBody.innerHTML = drivers.map(u => renderRow(u, 'blue', true)).join('');
        }

        // RENDER CUSTOMER (Dengan Peta)
        if (customers.length === 0) {
            customerBody.innerHTML = `<tr><td colspan="6" class="text-center p-6 text-gray-500 font-bold">Belum ada Customer aktif.</td></tr>`;
        } else {
            customerBody.innerHTML = customers.map(u => renderRow(u, 'purple', false)).join('');
        }

        // Reset checkbox Check All
        if(document.getElementById('checkAllDriver')) document.getElementById('checkAllDriver').checked = false;
        if(document.getElementById('checkAllCustomer')) document.getElementById('checkAllCustomer').checked = false;

    } catch (error) {
        driverBody.innerHTML = `<tr><td colspan="4" class="text-center p-6 text-red-500 font-bold">Gagal memuat data.</td></tr>`;
        customerBody.innerHTML = `<tr><td colspan="6" class="text-center p-6 text-red-500 font-bold">Gagal memuat data.</td></tr>`;
    }
};

// ==========================================
// 2. FUNGSI PENCARIAN
// ==========================================
window.filterTable = function(inputId, tbodyId) {
    const input = document.getElementById(inputId).value.toLowerCase();
    const rows = document.getElementById(tbodyId).getElementsByTagName('tr');
    
    for (let i = 0; i < rows.length; i++) {
        if (rows[i].getElementsByTagName('td').length < 2) continue; 
        const text = rows[i].innerText.toLowerCase();
        rows[i].style.display = text.includes(input) ? '' : 'none';
    }
};

// ==========================================
// 3. FUNGSI HAPUS (SATUAN & BANYAK)
// ==========================================
window.hapusUser = async function(userId) {
    const user = window.cachedUsers.find(u => u.id === userId);
    const namaUser = user ? user.nama : 'Pengguna';

    const result = await Swal.fire({
        title: 'Hapus Permanen?',
        text: `Data ${namaUser} akan dihapus dari sistem.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#EF4444',
        cancelButtonColor: '#9CA3AF',
        confirmButtonText: 'Ya, Hapus!'
    });

    if (result.isConfirmed) {
        Swal.fire({ title: 'Memproses...', didOpen: () => Swal.showLoading() });
        try {
            await API.request('users/delete', { id: userId });
            Swal.fire('Berhasil!', `Data ${esc(namaUser)} telah dihapus.`, 'success').then(() => loadUsers());
        } catch (error) {
            Swal.fire('Gagal', 'Gagal menghapus data. Sila cek koneksi atau sesi login Anda.', 'error');
        }
    }
};

window.centangSemua = function(tipe) {
    const isChecked = document.getElementById(`checkAll${tipe.charAt(0).toUpperCase() + tipe.slice(1)}`).checked;
    const checkboxes = document.querySelectorAll(`.${tipe}-checkbox`);
    checkboxes.forEach(cb => cb.checked = isChecked);
};

window.hapusBanyakData = async function(tipe) {
    const checkboxes = document.querySelectorAll(`.${tipe}-checkbox:checked`);
    if (checkboxes.length === 0) return Swal.fire({icon: 'warning', title: 'Pilih Data', text: 'Pilih minimal satu data!'});

    const ids = Array.from(checkboxes).map(cb => cb.value);
    const konfirmasi = await Swal.fire({
        title: 'Hapus Terpilih?',
        text: `Menghapus ${ids.length} pengguna secara permanen!`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#3085d6',
        confirmButtonText: 'Ya, Hapus!'
    });

    if (konfirmasi.isConfirmed) {
        Swal.fire({ title: 'Menghapus...', didOpen: () => Swal.showLoading() });
        try {
            await Promise.all(ids.map(id => API.request('users/delete', { id: id })));
            
            Swal.fire('Terhapus!', `${ids.length} data berhasil dihapus.`, 'success');
            loadUsers();
        } catch (error) {
            Swal.fire('Gagal', 'Gagal menghapus beberapa data. Pastikan koneksi aman.', 'error');
        }
    }
};

// ==========================================
// 4. FUNGSI MODAL EDIT (DIOPTIMALKAN)
// ==========================================
window.bukaEditModal = function(id) {
    const user = window.cachedUsers.find(u => u.id === id);
    if (!user) return;

    // Set nilai form utama
    document.getElementById('editId').value = user.id;
    document.getElementById('editNama').value = user.nama;
    document.getElementById('editEmail').value = user.email;
    document.getElementById('editHp').value = user.noHp && user.noHp !== '-' ? user.noHp : '';
    
    // UPDATE: Set nilai field Alamat
    const inputAlamat = document.getElementById('editAlamat');
    if(inputAlamat) inputAlamat.value = user.alamat && user.alamat !== '-' ? user.alamat : '';
    
    // UPDATE: Set nilai field Latitude & Longitude jika ada
    const inputLat = document.getElementById('editLat');
    const inputLng = document.getElementById('editLng');
    if(inputLat) inputLat.value = user.latitude && user.latitude !== '-' ? user.latitude : '';
    if(inputLng) inputLng.value = user.longitude && user.longitude !== '-' ? user.longitude : '';
    
    // Tampilkan modal
    document.getElementById('modalEdit').classList.remove('hidden');
    setTimeout(() => document.getElementById('modalContent').classList.remove('scale-95'), 10);
};

window.tutupModal = function() {
    document.getElementById('modalContent').classList.add('scale-95');
    setTimeout(() => document.getElementById('modalEdit').classList.add('hidden'), 200);
};

window.simpanEditUser = async function(e) {
    e.preventDefault();
    
    // UPDATE: Payload sekarang menyertakan alamat, latitude, dan longitude
    const payload = {
        id: document.getElementById('editId').value,
        nama: document.getElementById('editNama').value,
        hp: document.getElementById('editHp').value,
        alamat: document.getElementById('editAlamat') ? document.getElementById('editAlamat').value : '',
        latitude: document.getElementById('editLat') ? document.getElementById('editLat').value : '',
        longitude: document.getElementById('editLng') ? document.getElementById('editLng').value : ''
    };

    try {
        Swal.fire({ title: 'Menyimpan...', didOpen: () => Swal.showLoading() });
        await API.request('users/update-profile', payload);
        tutupModal();
        Swal.fire('Berhasil!', 'Data berhasil diperbarui.', 'success');
        loadUsers();
    } catch (error) {
        Swal.fire('Gagal', 'Gagal memperbarui data pengguna.', 'error');
    }
};
