// ==========================================================
// ROLE PEMASARAN (MARKETING) — satu file untuk 5 halaman
// Halaman dipilih lewat <body data-page="...">
// ==========================================================
(function () {
    const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);

    function fmtTgl(v) {
        if (!v || v === '-') return '-';
        const s = String(v);
        if (!/T.*Z$/.test(s)) {
            const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (m) return `${m[3]}/${m[2]}/${m[1]}`;
            if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return s.slice(0, 10);
        }
        const d = new Date(s);
        if (isNaN(d.getTime())) return s;
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }
    function todayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    const STATUS = {
        PENDING:  { t: 'Menunggu Admin', c: 'bg-amber-100 text-amber-700 border-amber-200' },
        APPROVED: { t: 'Disetujui',      c: 'bg-green-100 text-green-700 border-green-200' },
        REJECTED: { t: 'Ditolak',        c: 'bg-red-100 text-red-700 border-red-200' }
    };
    const badge = (s) => {
        const x = STATUS[s] || { t: s, c: 'bg-slate-100 text-slate-600 border-slate-200' };
        return `<span class="px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${x.c}">${esc(x.t)}</span>`;
    };
    const emptyRow = (cols, text) => `<tr><td colspan="${cols}" class="text-center p-6 text-slate-400 font-bold">${esc(text)}</td></tr>`;

    document.addEventListener('DOMContentLoaded', () => {
        const user = API.checkAuth();
        if (!user) return;
        if (user.role !== 'MARKETING') return API.logout();

        document.getElementById('userName').textContent = user.nama;
        document.getElementById('userRole').textContent = 'PEMASARAN';
        const cn = document.getElementById('companyName');
        if (cn) cn.textContent = user.perusahaan || '';

        const page = document.body.dataset.page;
        const init = { dashboard: initDashboard, stok: initStok, penjualan: initPenjualan, pengiriman: initPengiriman, customer: initCustomer }[page];
        if (init) init(user);
    });

    // ------------------------------------------------------
    // DASHBOARD
    // ------------------------------------------------------
    async function initDashboard() {
        const [stok, pj, kirim] = await Promise.all([
            API.request('stok/get').catch(() => []),
            API.request('pemasaran/get').catch(() => []),
            API.request('pengiriman/get').catch(() => [])
        ]);

        document.getElementById('stokCards').innerHTML = (stok || []).map(s => {
            const n = parseInt(s.StokAkhir) || 0;
            return `<div class="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
                <p class="text-xs font-bold text-slate-400 uppercase tracking-widest">${esc(s.NamaBarang)}</p>
                <p class="text-4xl font-extrabold mt-2 ${n < 10 ? 'text-red-500' : 'text-slate-800'}">${esc(n)}</p>
                <p class="text-xs text-slate-400 mt-1">tabung tersedia</p></div>`;
        }).join('') || '<p class="text-slate-400">Data stok kosong.</p>';

        const count = (st) => (pj || []).filter(p => p.status === st).length;
        document.getElementById('cPending').textContent = count('PENDING');
        document.getElementById('cApproved').textContent = count('APPROVED');
        document.getElementById('cRejected').textContent = count('REJECTED');
        document.getElementById('cKirim').textContent = (kirim || []).filter(k => String(k.status).toUpperCase() !== 'SELESAI').length;

        const recent = (pj || []).slice(0, 5);
        document.getElementById('recentBody').innerHTML = recent.length ? recent.map(p => `
            <tr class="border-b border-slate-100">
                <td class="p-3 font-bold text-slate-700">${esc(p.customer)}</td>
                <td class="p-3 text-sm text-slate-500">${esc(p.barang)}</td>
                <td class="p-3 text-sm">${esc(fmtTgl(p.targetKirim))}</td>
                <td class="p-3">${badge(p.status)}</td>
            </tr>`).join('') : emptyRow(4, 'Belum ada pengajuan.');
    }

    // ------------------------------------------------------
    // STOK (read-only)
    // ------------------------------------------------------
    async function initStok() {
        const tbody = document.getElementById('stokBody');
        try {
            const data = await API.request('stok/get');
            tbody.innerHTML = (data && data.length) ? data.map(s => {
                const n = parseInt(s.StokAkhir) || 0;
                return `<tr class="border-b border-slate-100">
                    <td class="p-3 font-bold text-pink-600">${esc(s.NamaBarang)}</td>
                    <td class="p-3 text-center font-extrabold text-xl ${n < 10 ? 'text-red-500' : 'text-slate-800'}">${esc(n)}</td>
                    <td class="p-3 text-sm text-slate-500">${esc(s.Satuan || 'Tabung')}</td>
                    <td class="p-3 text-xs text-slate-400">${esc(fmtTgl(s.UpdatedAt))}</td>
                </tr>`;
            }).join('') : emptyRow(4, 'Data stok kosong.');
        } catch (e) { tbody.innerHTML = emptyRow(4, 'Gagal memuat stok.'); }
    }

    // ------------------------------------------------------
    // PENGAJUAN PENJUALAN
    // ------------------------------------------------------
    const S = { opts: { customers: [], drivers: [], barang: [] }, rows: [], editingId: null, filter: 'ALL' };

    async function initPenjualan() {
        document.getElementById('fTarget').min = todayStr();
        try { S.opts = await API.request('pemasaran/options'); } catch (e) {}

        document.getElementById('fCustomer').innerHTML = '<option value="">-- Pilih Customer --</option>' +
            S.opts.customers.map(c => `<option value="${esc(c.nama)}">${esc(c.nama)}${c.alamat && c.alamat !== '-' ? ' — ' + esc(c.alamat) : ''}</option>`).join('');
        document.getElementById('fDriver').innerHTML = '<option value="">- Belum ditentukan -</option>' +
            S.opts.drivers.map(d => `<option value="${esc(d.nama)}">${esc(d.nama)}</option>`).join('');

        addRow();
        document.getElementById('btnAddRow').addEventListener('click', () => addRow());
        document.getElementById('fOngkir').addEventListener('input', recalc);
        document.getElementById('btnSubmit').addEventListener('click', submitForm);
        document.getElementById('btnCancelEdit').addEventListener('click', resetForm);
        document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
            S.filter = b.dataset.filter; renderList();
        }));
        await loadList();
    }

    function addRow(it) {
        it = it || {};
        const names = S.opts.barang.length ? S.opts.barang : ['LPG 50 Kg', 'LPG 12 Kg', 'LPG 5.5 Kg'];
        const row = document.createElement('div');
        row.className = 'item-row flex gap-2 items-center';
        row.innerHTML = `
            <select class="item-barang input-elegant flex-1 text-sm">${names.map(n => `<option value="${esc(n)}" ${n === it.barang ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
            <input type="number" min="1" class="item-qty input-elegant w-28 text-sm" placeholder="Jumlah tbg" value="${esc(it.qty || '')}">
            <button type="button" class="item-del text-red-400 hover:text-red-600 text-xl px-1" title="Hapus baris">×</button>`;
        row.querySelector('.item-del').addEventListener('click', () => {
            if (document.querySelectorAll('.item-row').length > 1) { row.remove(); recalc(); }
        });
        row.querySelectorAll('input').forEach(i => i.addEventListener('input', recalc));
        document.getElementById('itemsBox').appendChild(row);
        recalc();
    }

    function readItems() {
        return Array.from(document.querySelectorAll('.item-row')).map(r => ({
            barang: r.querySelector('.item-barang').value,
            qty: parseInt(r.querySelector('.item-qty').value) || 0
        }));
    }

    // Ringkasan jumlah tabung (harga diisi admin)
    function recalc() {
        const n = readItems().reduce((t, i) => t + i.qty, 0);
        document.getElementById('totalPreview').textContent = n + ' tbg';
    }

    function resetForm() {
        S.editingId = null;
        document.getElementById('fCustomer').value = '';
        document.getElementById('fOngkir').value = '';
        document.getElementById('fDriver').value = '';
        document.getElementById('fTarget').value = '';
        document.getElementById('fCatatan').value = '';
        document.getElementById('itemsBox').innerHTML = '';
        addRow();
        document.getElementById('formTitle').textContent = 'Input Pengajuan Penjualan';
        document.getElementById('btnSubmit').textContent = 'Ajukan ke Admin';
        document.getElementById('btnCancelEdit').classList.add('hidden');
    }

    async function submitForm() {
        const customer = document.getElementById('fCustomer').value;
        const items = readItems();
        const targetKirim = document.getElementById('fTarget').value;

        if (!customer) return Swal.fire({ icon: 'warning', title: 'Customer belum dipilih', confirmButtonColor: '#ff4fa3' });
        if (items.some(i => i.qty <= 0)) return Swal.fire({ icon: 'warning', title: 'Lengkapi item', text: 'Jumlah tabung setiap barang wajib diisi (lebih dari 0).', confirmButtonColor: '#ff4fa3' });
        if (!targetKirim) return Swal.fire({ icon: 'warning', title: 'Target kirim wajib diisi', confirmButtonColor: '#ff4fa3' });

        const payload = {
            customer, items, targetKirim,
            ongkir: parseFloat(document.getElementById('fOngkir').value) || 0,
            driver: document.getElementById('fDriver').value,
            catatan: document.getElementById('fCatatan').value
        };
        const btn = document.getElementById('btnSubmit');
        btn.disabled = true;
        try {
            let res;
            if (S.editingId) { payload.id = S.editingId; res = await API.request('pemasaran/update', payload); }
            else res = await API.request('pemasaran/create', payload);
            await Swal.fire({ icon: 'success', title: 'Berhasil', text: res.message, confirmButtonColor: '#ff4fa3' });
            resetForm();
            await loadList();
        } catch (e) { /* popup error sudah ditangani api.js */ }
        finally { btn.disabled = false; }
    }

    async function loadList() {
        try { S.rows = await API.request('pemasaran/get') || []; } catch (e) { S.rows = []; }
        renderList();
    }

    function renderList() {
        document.querySelectorAll('[data-filter]').forEach(b => {
            const on = b.dataset.filter === S.filter;
            b.className = 'px-4 py-2 rounded-full text-xs font-bold border transition ' +
                (on ? 'bg-pink-500 text-white border-pink-500' : 'bg-white text-slate-500 border-slate-200 hover:bg-pink-50');
        });
        const list = S.rows.filter(p => S.filter === 'ALL' || p.status === S.filter);
        const box = document.getElementById('listBox');
        if (!list.length) { box.innerHTML = '<p class="text-center text-slate-400 font-bold p-8">Belum ada pengajuan.</p>'; return; }

        box.innerHTML = list.map(p => {
            const items = (p.rincian && p.rincian.lines && p.rincian.lines.length)
                ? p.rincian.lines.map(l => `${esc(l.qty)} tbg ${esc(l.barang)} — <b>${esc(rupiah(l.harga))} / tbg</b>`).join('<br>')
                : (p.items || []).map(i => `${esc(i.qty)} tbg ${esc(i.barang)} <span class="text-slate-400">(harga ditentukan admin)</span>`).join('<br>');
            let info = '';
            if (p.status === 'APPROVED') {
                info = `<div class="mt-3 text-xs bg-green-50 border border-green-100 text-green-700 rounded-xl p-3">
                    ✅ Disetujui — kirim tanggal <b>${esc(fmtTgl(p.tanggalDisetujui))}</b>
                    ${p.tanggalDisetujui && p.tanggalDisetujui !== p.targetKirim ? ' <i>(digeser dari ' + esc(fmtTgl(p.targetKirim)) + ')</i>' : ''}
                    ${p.idPenjualan ? '<br>No. Penjualan: <b>' + esc(p.idPenjualan) + '</b>' : ''}
                    ${p.catatanAdmin ? '<br>Catatan admin: ' + esc(p.catatanAdmin) : ''}</div>`;
            } else if (p.status === 'REJECTED') {
                info = `<div class="mt-3 text-xs bg-red-50 border border-red-100 text-red-700 rounded-xl p-3">
                    ❌ Ditolak admin${p.catatanAdmin ? ': ' + esc(p.catatanAdmin) : ''}</div>`;
            }
            const actions = p.status === 'PENDING' ? `
                <div class="mt-3 flex gap-2">
                    <button onclick="editPengajuan(${jsArg(p.id)})" class="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 text-xs font-bold hover:bg-blue-100">✏️ Edit</button>
                    <button onclick="batalPengajuan(${jsArg(p.id)})" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100">🗑️ Batalkan</button>
                </div>` : '';
            return `<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div class="flex justify-between items-start gap-3">
                    <div><p class="text-[10px] font-bold text-slate-400">${esc(p.id)} • ${esc(fmtTgl(p.createdAt))}</p>
                    <p class="font-extrabold text-slate-800 text-lg">${esc(p.customer)}</p></div>
                    <div class="flex flex-col items-end gap-1">${badge(p.status)}${p.direvisi ? '<span class="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full">✏️ Direvisi admin</span>' : ''}</div>
                </div>
                <p class="text-sm text-slate-600 mt-2">${items}</p>
                <div class="grid grid-cols-3 gap-2 mt-3 text-xs">
                    <div><p class="text-slate-400">Ongkir</p><p class="font-bold">${esc(rupiah(p.ongkir))}</p></div>
                    <div><p class="text-slate-400">Target Kirim</p><p class="font-bold">${esc(fmtTgl(p.targetKirim))}</p></div>
                    <div><p class="text-slate-400">Driver</p><p class="font-bold">${esc(p.driver)}</p></div>
                </div>
                ${p.catatan ? `<p class="mt-1 text-xs text-slate-400">Catatan: ${esc(p.catatan)}</p>` : ''}
                ${info}${actions}
            </div>`;
        }).join('');
    }

    window.editPengajuan = function (id) {
        const p = S.rows.find(x => x.id === id);
        if (!p) return;
        S.editingId = id;
        document.getElementById('fCustomer').value = p.customer;
        document.getElementById('fOngkir').value = p.ongkir || '';
        document.getElementById('fDriver').value = p.driver && p.driver !== '-' ? p.driver : '';
        document.getElementById('fTarget').value = String(p.targetKirim || '').slice(0, 10);
        document.getElementById('fCatatan').value = p.catatan || '';
        document.getElementById('itemsBox').innerHTML = '';
        (p.items && p.items.length ? p.items : [{}]).forEach(i => addRow(i));
        document.getElementById('formTitle').textContent = 'Edit Pengajuan ' + p.id;
        document.getElementById('btnSubmit').textContent = 'Simpan Perubahan';
        document.getElementById('btnCancelEdit').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.batalPengajuan = async function (id) {
        const c = await Swal.fire({ icon: 'warning', title: 'Batalkan pengajuan?', text: 'Pengajuan akan dihapus.', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'Ya, batalkan', cancelButtonText: 'Kembali' });
        if (!c.isConfirmed) return;
        try {
            await API.request('pemasaran/delete', { id });
            if (S.editingId === id) resetForm();
            await loadList();
        } catch (e) {}
    };

    // ------------------------------------------------------
    // PENGIRIMAN (read-only)
    // ------------------------------------------------------
    let kirimData = [];
    async function initPengiriman() {
        try { kirimData = await API.request('pengiriman/get') || []; } catch (e) { kirimData = []; }
        document.getElementById('kSearch').addEventListener('input', renderKirim);
        document.getElementById('kStatus').addEventListener('change', renderKirim);
        renderKirim();
    }
    function renderKirim() {
        const q = document.getElementById('kSearch').value.trim().toLowerCase();
        const st = document.getElementById('kStatus').value;
        const rows = kirimData.filter(k => {
            if (st && String(k.status).toUpperCase() !== st) return false;
            return !q || [k.idPengiriman, k.idPenjualan, k.customer, k.driver].join(' ').toLowerCase().includes(q);
        });
        const color = { SELESAI: 'bg-green-100 text-green-700', PROSES: 'bg-amber-100 text-amber-700' };
        document.getElementById('kirimBody').innerHTML = rows.length ? rows.map(k => `
            <tr class="border-b border-slate-100 hover:bg-pink-50/40">
                <td class="p-3 text-xs"><p class="font-bold text-slate-700">${esc(k.idPengiriman)}</p><p class="text-slate-400">${esc(k.idPenjualan)}</p></td>
                <td class="p-3 text-sm text-slate-600">${esc(k.tanggal)}</td>
                <td class="p-3 font-bold text-slate-700">${esc(k.customer)}</td>
                <td class="p-3 text-sm">${esc(k.driver)}</td>
                <td class="p-3"><span class="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${color[String(k.status).toUpperCase()] || 'bg-slate-100 text-slate-600'}">${esc(k.status)}</span></td>
                <td class="p-3 text-center text-xs font-bold text-slate-600">${esc(k.cyl5_5kg || 0)} / ${esc(k.cyl12kg || 0)} / ${esc(k.cyl50kg || 0)}</td>
                <td class="p-3 text-xs text-slate-500 max-w-[200px] truncate" title="${esc(k.catatan)}">${esc(k.catatan)}</td>
                <td class="p-3 text-center text-xs">
                    ${(k.reportLat && k.reportLng) ? `<a class="text-pink-600 font-bold hover:underline" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.reportLat)},${encodeURIComponent(k.reportLng)}">📍 Lokasi</a>` : '<span class="text-slate-300">-</span>'}
                    ${safeUrl(k.foto) ? ` <a class="text-blue-600 font-bold hover:underline" target="_blank" rel="noopener" href="${esc(safeUrl(k.foto))}">🖼️ Foto</a>` : ''}
                </td>
            </tr>`).join('') : emptyRow(8, 'Tidak ada data pengiriman.');
    }

    // ------------------------------------------------------
    // CUSTOMER BARU
    // ------------------------------------------------------
    let custData = [];
    async function initCustomer() {
        document.getElementById('cSearch').addEventListener('input', renderCust);
        document.getElementById('btnLokasi').addEventListener('click', async () => {
            const b = document.getElementById('btnLokasi');
            b.disabled = true; b.textContent = 'Mengambil lokasi...';
            try {
                const loc = await getFreshLocation();
                document.getElementById('cLat').value = loc.lat;
                document.getElementById('cLng').value = loc.lng;
            } catch (e) { Swal.fire({ icon: 'error', title: 'Lokasi Gagal', text: e.message, confirmButtonColor: '#ff4fa3' }); }
            b.disabled = false; b.textContent = '📍 Pakai lokasi saya sekarang';
        });
        document.getElementById('btnSimpanCust').addEventListener('click', simpanCustomer);
        await loadCust();
    }
    async function loadCust() {
        try { custData = (await API.request('pemasaran/options')).customers || []; } catch (e) { custData = []; }
        renderCust();
    }
    function renderCust() {
        const q = document.getElementById('cSearch').value.trim().toLowerCase();
        const rows = custData.filter(c => !q || (c.nama + ' ' + c.alamat + ' ' + c.noHp).toLowerCase().includes(q));
        document.getElementById('custBody').innerHTML = rows.length ? rows.map(c => `
            <tr class="border-b border-slate-100">
                <td class="p-3 font-bold text-slate-700">${esc(c.nama)}</td>
                <td class="p-3 text-sm text-slate-500">${esc(c.noHp)}</td>
                <td class="p-3 text-sm text-slate-500">${esc(c.alamat)}</td>
                <td class="p-3 text-xs">${(c.latitude && c.latitude !== '-' && c.longitude && c.longitude !== '-')
                    ? `<a class="text-pink-600 font-bold hover:underline" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${encodeURIComponent(c.latitude)},${encodeURIComponent(c.longitude)}">📍 Peta</a>` : '<span class="text-slate-300">-</span>'}</td>
            </tr>`).join('') : emptyRow(4, 'Belum ada customer.');
    }
    async function simpanCustomer() {
        const nama = document.getElementById('cNama').value.trim();
        if (!nama) return Swal.fire({ icon: 'warning', title: 'Nama customer wajib diisi', confirmButtonColor: '#ff4fa3' });
        const btn = document.getElementById('btnSimpanCust');
        btn.disabled = true;
        try {
            const res = await API.request('pemasaran/create-customer', {
                nama,
                noHP: document.getElementById('cHp').value.trim(),
                alamat: document.getElementById('cAlamat').value.trim(),
                email: document.getElementById('cEmail').value.trim(),
                latitude: document.getElementById('cLat').value.trim(),
                longitude: document.getElementById('cLng').value.trim()
            });
            await Swal.fire({ icon: 'success', title: 'Customer tersimpan', text: res.message, confirmButtonColor: '#ff4fa3' });
            ['cNama', 'cHp', 'cAlamat', 'cEmail', 'cLat', 'cLng'].forEach(id => document.getElementById(id).value = '');
            await loadCust();
        } catch (e) {}
        finally { btn.disabled = false; }
    }
})();
