// ==========================================================
// ADMIN: MASTER HARGA (database harga + harga bertingkat + pengingat update)
// ==========================================================
(function () {
    const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);
    const S = { data: null, hist: [] };

    // Harus SAMA dengan perhitungan di backend (HargaService._calc) — backend tetap yang menentukan.
    function hitung(row, qty) {
        const satuan = Number(row.hargaSatuan) || 0, n = parseInt(row.paketQty) || 0, hp = Number(row.hargaPaket) || 0;
        if (!(n >= 2 && hp > 0)) return [{ qty, harga: satuan }];
        if (row.mode === 'MINIMAL') return [{ qty, harga: qty >= n ? hp : satuan }];
        const paket = Math.floor(qty / n) * n, sisa = qty - paket, out = [];
        if (paket > 0) out.push({ qty: paket, harga: hp });
        if (sisa > 0) out.push({ qty: sisa, harga: satuan });
        return out;
    }

    document.addEventListener('DOMContentLoaded', async () => {
        const user = API.checkAuth();
        if (!user) return;
        if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') return API.logout();
        document.getElementById('userName').textContent = user.nama;
        document.getElementById('userRole').textContent = user.role;
        const cn = document.getElementById('companyName');
        if (cn) cn.textContent = user.perusahaan || '';

        document.getElementById('btnSimpan').addEventListener('click', simpan);
        document.getElementById('btnKonfirmasi').addEventListener('click', konfirmasi);
        document.getElementById('btnLimit').addEventListener('click', simpanLimit);
        document.getElementById('simBarang').addEventListener('change', simulasi);
        document.getElementById('simQty').addEventListener('input', simulasi);
        await load();
    });

    async function load() {
        const [data, hist] = await Promise.all([API.request('harga/get'), API.request('harga/riwayat').catch(() => [])]);
        S.data = data; S.hist = hist || [];
        render();
    }

    function badgeHari(i) {
        if (i.belumAda) return '<span class="px-2 py-1 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">BELUM ADA HARGA</span>';
        const cls = i.usang ? 'bg-red-100 text-red-700' : (i.hariLalu >= Math.max(1, S.data.limitHari - 2) ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700');
        const t = i.hariLalu === 0 ? 'hari ini' : i.hariLalu + ' hari lalu';
        return `<span class="px-2 py-1 rounded-full ${cls} text-[10px] font-bold">${esc(t)}</span>`;
    }

    function render() {
        const d = S.data;
        const banner = document.getElementById('statusBanner');
        if (d.adaUsang) {
            banner.className = 'mb-6 rounded-2xl p-4 border bg-red-50 border-red-200 text-red-800';
            banner.innerHTML = `<b>⚠️ Harga perlu dicek!</b> ` + d.bermasalah.map(b => `${esc(b.barang)} (${esc(b.alasan)})`).join(', ') +
                `.<br><span class="text-xs">Ubah harga yang berubah lalu <b>Simpan</b>, atau klik <b>Harga Tidak Berubah</b> bila semuanya masih sama.</span>`;
        } else {
            banner.className = 'mb-6 rounded-2xl p-4 border bg-green-50 border-green-200 text-green-800';
            banner.innerHTML = `✅ Harga sudah diperbarui/dikonfirmasi dalam ${esc(d.limitHari)} hari terakhir.`;
        }
        document.getElementById('limitHari').value = d.limitHari;

        document.getElementById('hargaBody').innerHTML = d.items.map((i, idx) => `
            <tr class="border-b border-slate-100" data-barang="${esc(i.barang)}">
                <td class="p-3 font-extrabold text-pink-600 whitespace-nowrap">${esc(i.barang)}</td>
                <td class="p-3"><input type="number" min="0" class="h-satuan input-elegant w-36 text-sm" value="${esc(i.hargaSatuan || '')}" placeholder="Rp / tbg"></td>
                <td class="p-3"><input type="number" min="2" class="h-pqty input-elegant w-20 text-sm" value="${esc(i.paketQty || '')}" placeholder="mis. 2"></td>
                <td class="p-3"><input type="number" min="0" class="h-ppaket input-elegant w-36 text-sm" value="${esc(i.hargaPaket || '')}" placeholder="Rp / tbg"></td>
                <td class="p-3"><select class="h-mode input-elegant text-sm">
                    <option value="KELIPATAN" ${i.mode === 'KELIPATAN' ? 'selected' : ''}>Per kelipatan</option>
                    <option value="MINIMAL" ${i.mode === 'MINIMAL' ? 'selected' : ''}>Mulai qty ≥ isi</option></select></td>
                <td class="p-3">${badgeHari(i)}</td>
            </tr>`).join('') || '<tr><td colspan="6" class="p-6 text-center text-slate-400 font-bold">Belum ada barang di stok.</td></tr>';

        document.getElementById('simBarang').innerHTML = d.items.map(i => `<option value="${esc(i.barang)}">${esc(i.barang)}</option>`).join('');
        simulasi();

        document.getElementById('riwayatBody').innerHTML = S.hist.length ? S.hist.map(h => `
            <tr class="border-b border-slate-100 text-sm">
                <td class="p-2 text-slate-500 whitespace-nowrap">${esc(h.tanggal)}</td>
                <td class="p-2 font-bold">${esc(h.barang)}</td>
                <td class="p-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${h.aksi === 'KONFIRMASI' ? 'bg-slate-100 text-slate-600' : h.aksi === 'BARU' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}">${esc(h.aksi)}</span></td>
                <td class="p-2">${esc(rupiah(h.hargaSatuan))}</td>
                <td class="p-2 text-slate-500">${h.paketQty ? esc(h.paketQty) + ' tbg @ ' + esc(rupiah(h.hargaPaket)) : '-'}</td>
            </tr>`).join('') : '<tr><td colspan="5" class="p-4 text-center text-slate-400">Belum ada riwayat.</td></tr>';
    }

    function readTable() {
        return Array.from(document.querySelectorAll('#hargaBody tr[data-barang]')).map(tr => ({
            barang: tr.dataset.barang,
            hargaSatuan: parseFloat(tr.querySelector('.h-satuan').value) || 0,
            paketQty: parseInt(tr.querySelector('.h-pqty').value) || 0,
            hargaPaket: parseFloat(tr.querySelector('.h-ppaket').value) || 0,
            mode: tr.querySelector('.h-mode').value
        }));
    }

    function simulasi() {
        const nama = document.getElementById('simBarang').value;
        const qty = parseInt(document.getElementById('simQty').value) || 0;
        const out = document.getElementById('simHasil');
        const row = readTable().find(r => r.barang === nama);
        if (!row || !(row.hargaSatuan > 0) || qty <= 0) { out.textContent = 'Isi harga & qty untuk melihat contoh perhitungan.'; return; }
        const lines = hitung(row, qty);
        const total = lines.reduce((t, l) => t + l.qty * l.harga, 0);
        out.innerHTML = lines.map(l => `${esc(l.qty)} tbg × <b>${esc(rupiah(l.harga))}</b> / tbg`).join(' &nbsp;+&nbsp; ') +
            `<br><span class="text-slate-500">Subtotal ${esc(rupiah(total))}</span>`;
    }
    document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#hargaBody')) simulasi(); });
    document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('#hargaBody')) simulasi(); });

    async function simpan() {
        const items = readTable();
        const kosong = items.filter(i => !(i.hargaSatuan > 0)).map(i => i.barang);
        if (kosong.length) {
            const c = await Swal.fire({ icon: 'warning', title: 'Ada barang tanpa harga', text: kosong.join(', ') + ' belum diisi. Lanjut simpan yang lain?', showCancelButton: true, confirmButtonText: 'Simpan yang terisi', cancelButtonText: 'Batal', confirmButtonColor: '#ff4fa3' });
            if (!c.isConfirmed) return;
        }
        try {
            const res = await API.request('harga/save', { items: items.filter(i => i.hargaSatuan > 0) });
            await Swal.fire({ icon: 'success', title: 'Tersimpan', text: res.message, confirmButtonColor: '#ff4fa3' });
            await load();
        } catch (e) {}
    }

    async function konfirmasi() {
        const c = await Swal.fire({ icon: 'question', title: 'Harga tidak berubah?', text: 'Semua harga tersimpan dinyatakan masih berlaku. Pengingat dihitung ulang dari hari ini.', showCancelButton: true, confirmButtonText: 'Ya, masih berlaku', cancelButtonText: 'Batal', confirmButtonColor: '#22c55e' });
        if (!c.isConfirmed) return;
        try {
            const res = await API.request('harga/konfirmasi');
            await Swal.fire({ icon: 'success', title: 'Dikonfirmasi', text: res.message, confirmButtonColor: '#ff4fa3' });
            await load();
        } catch (e) {}
    }

    async function simpanLimit() {
        try {
            const res = await API.request('harga/setting', { limitHari: document.getElementById('limitHari').value });
            await Swal.fire({ icon: 'success', title: 'Tersimpan', text: res.message, confirmButtonColor: '#ff4fa3' });
            await load();
        } catch (e) {}
    }
})();
