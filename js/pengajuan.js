// ==========================================================
// ADMIN: Revisi & Approval Pengajuan Penjualan dari Pemasaran
// - Harga OTOMATIS dari Master Harga (bertingkat per qty). Pemasaran tidak input harga.
// - Admin boleh merevisi (barang, qty, pilihan harga, ongkir, driver, tanggal) sebelum approve.
// - Stok baru berkurang saat admin menekan "Setujui".
// - Pengaman: bila harga di Master Harga sudah lama tidak diperbarui, admin diminta konfirmasi.
// ==========================================================
(function () {
    const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);
    function fmtTgl(v) {
        if (!v || v === '-') return '-';
        const s = String(v);
        if (!/T.*Z$/.test(s)) {
            const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (m) return `${m[3]}/${m[2]}/${m[1]}`;
        }
        const d = new Date(s);
        return isNaN(d.getTime()) ? s : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }
    function todayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const STATUS = {
        PENDING:  { t: 'Menunggu', c: 'bg-amber-100 text-amber-700 border-amber-200' },
        APPROVED: { t: 'Disetujui', c: 'bg-green-100 text-green-700 border-green-200' },
        REJECTED: { t: 'Ditolak', c: 'bg-red-100 text-red-700 border-red-200' }
    };
    const S = { rows: [], drivers: [], barang: [], stok: {}, harga: { items: [] }, filter: 'PENDING' };

    // Sama dengan HargaService._calc di backend (backend tetap yang menentukan angka final)
    function hitungMaster(row, qty) {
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
        document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { S.filter = b.dataset.filter; render(); }));
        await load();
    });

    async function load() {
        const [rows, opts, stok, harga] = await Promise.all([
            API.request('pemasaran/get').catch(() => []),
            API.request('pemasaran/options').catch(() => ({ drivers: [], barang: [] })),
            API.request('stok/get').catch(() => []),
            API.request('harga/get', {}, { silent: true }).catch(() => ({ items: [] }))
        ]);
        S.rows = rows || [];
        S.drivers = (opts && opts.drivers) || [];
        S.barang = (opts && opts.barang) || [];
        S.harga = harga || { items: [] };
        S.stok = {};
        (stok || []).forEach(s => { S.stok[String(s.NamaBarang || '').trim().toLowerCase()] = parseInt(s.StokAkhir) || 0; });
        render();
    }

    function stokCheck(items) {
        const need = {}, nama = {};
        (items || []).forEach(i => { const k = String(i.barang).trim().toLowerCase(); need[k] = (need[k] || 0) + (parseInt(i.qty) || 0); nama[k] = i.barang; });
        return Object.keys(need).map(k => ({ nama: nama[k], butuh: need[k], ada: S.stok[k] || 0 }));
    }

    function hargaHtml(p) {
        const r = p.rincian;
        if (!r) return (p.items || []).map(i => `${esc(i.qty)} tbg ${esc(i.barang)}`).join('<br>');
        const ok = (r.lines || []).map(l => `${esc(l.qty)} tbg ${esc(l.barang)} — <b>${esc(rupiah(l.harga))} / tbg</b>`);
        const bad = (r.missing || []).map(m => `<span class="text-red-500 font-bold">${esc(m)} — harga belum tersedia</span>`);
        return ok.concat(bad).join('<br>');
    }

    function render() {
        const count = (st) => S.rows.filter(p => p.status === st).length;
        document.querySelectorAll('[data-filter]').forEach(b => {
            const f = b.dataset.filter, on = f === S.filter;
            b.querySelector('.cnt').textContent = f === 'ALL' ? S.rows.length : count(f);
            b.className = 'px-4 py-2 rounded-full text-xs font-bold border transition ' +
                (on ? 'bg-pink-500 text-white border-pink-500' : 'bg-white text-slate-500 border-slate-200 hover:bg-pink-50');
        });

        const list = S.rows.filter(p => S.filter === 'ALL' || p.status === S.filter);
        const box = document.getElementById('listBox');
        if (!list.length) { box.innerHTML = '<p class="text-center text-slate-400 font-bold p-10">Tidak ada pengajuan.</p>'; return; }

        box.innerHTML = list.map(p => {
            const st = STATUS[p.status] || { t: p.status, c: 'bg-slate-100 text-slate-600 border-slate-200' };
            const cek = stokCheck(p.items);
            const kurang = cek.some(c => c.ada < c.butuh);
            const stokHtml = p.status === 'PENDING' ? `
                <div class="mt-3 text-xs rounded-xl p-3 border ${kurang ? 'bg-red-50 border-red-100 text-red-700' : 'bg-slate-50 border-slate-100 text-slate-600'}">
                    <b>Cek stok sekarang:</b><br>
                    ${cek.map(c => `${esc(c.nama)}: butuh ${esc(c.butuh)}, tersedia ${esc(c.ada)} ${c.ada < c.butuh ? '⚠️ KURANG' : '✅'}`).join('<br>')}
                </div>` : '';
            const totalTbg = (p.items || []).reduce((t, i) => t + (parseInt(i.qty) || 0), 0);
            let hasil = '';
            if (p.status === 'APPROVED') hasil = `<p class="mt-3 text-xs text-green-700">✅ Kirim: <b>${esc(fmtTgl(p.tanggalDisetujui))}</b> • Penjualan: <b>${esc(p.idPenjualan)}</b> • harga terkunci saat disetujui${p.catatanAdmin ? ' • ' + esc(p.catatanAdmin) : ''}</p>`;
            if (p.status === 'REJECTED') hasil = `<p class="mt-3 text-xs text-red-700">❌ Alasan: ${esc(p.catatanAdmin)}</p>`;
            const peringatan = (p.status === 'PENDING' && p.rincian && p.rincian.missing.length)
                ? '<p class="mt-3 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3">💰 Ada barang yang harganya belum tersedia. Isi di <a href="harga.html" class="underline">Master Harga</a> atau pilih harga Manual lewat "Revisi / Setujui".</p>' : '';
            const actions = p.status === 'PENDING' ? `
                <div class="mt-4 flex gap-2">
                    <button onclick="editorPengajuan(${jsArg(p.id)})" class="px-4 py-2 rounded-xl bg-green-500 hover:bg-green-600 text-white text-sm font-bold">✏️ Revisi / Setujui</button>
                    <button onclick="tolakPengajuan(${jsArg(p.id)})" class="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold">✖ Tolak</button>
                </div>` : '';
            return `<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div class="flex justify-between items-start gap-3">
                    <div><p class="text-[10px] font-bold text-slate-400">${esc(p.id)} • diajukan ${esc(fmtTgl(p.createdAt))} oleh <b>${esc(p.namaPemasaran)}</b></p>
                    <p class="font-extrabold text-slate-800 text-lg">${esc(p.customer)}</p></div>
                    <div class="flex flex-col items-end gap-1">
                        <span class="px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${st.c}">${esc(st.t)}</span>
                        ${p.direvisi ? '<span class="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full">✏️ Direvisi</span>' : ''}
                    </div>
                </div>
                <p class="text-sm text-slate-600 mt-2">${hargaHtml(p)}</p>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3 text-xs">
                    <div><p class="text-slate-400">Ongkir</p><p class="font-bold">${esc(rupiah(p.ongkir))}</p></div>
                    <div><p class="text-slate-400">Jumlah Tabung</p><p class="font-bold text-pink-600">${esc(totalTbg)} tbg</p></div>
                    <div><p class="text-slate-400">Target Kirim</p><p class="font-bold">${esc(fmtTgl(p.targetKirim))}</p></div>
                    <div><p class="text-slate-400">Driver usulan</p><p class="font-bold">${esc(p.driver)}</p></div>
                </div>
                ${p.catatan ? `<p class="mt-2 text-xs text-slate-400">Catatan pemasaran: ${esc(p.catatan)}</p>` : ''}
                ${peringatan}${stokHtml}${hasil}${actions}
            </div>`;
        }).join('');
    }

    // ---------- Editor ----------
    const MODE_LABEL = { AUTO: 'Otomatis (Master Harga)', SATUAN: 'Harga satuan', PAKET: 'Harga paket', MANUAL: 'Manual…' };

    function itemRowHtml(it) {
        const names = S.barang.length ? S.barang : ['LPG 50 Kg', 'LPG 12 Kg', 'LPG 5.5 Kg'];
        const mode = it.mode || (parseFloat(it.harga) > 0 ? 'MANUAL' : 'AUTO');
        return `<div class="ed-row" style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed #e2e8f0">
            <div style="display:flex;gap:6px;align-items:center">
                <select class="ed-barang swal2-select" style="margin:0;flex:1;min-width:0;font-size:13px">${names.map(n => `<option value="${esc(n)}" ${n === it.barang ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
                <input type="number" min="1" class="ed-qty swal2-input" style="margin:0;width:70px;font-size:13px" placeholder="Qty" value="${esc(it.qty || '')}">
                <button type="button" class="ed-del" style="color:#ef4444;font-size:20px;background:none;border:none;cursor:pointer">×</button>
            </div>
            <div style="display:flex;gap:6px;align-items:center;margin-top:6px">
                <select class="ed-mode swal2-select" style="margin:0;flex:1;min-width:0;font-size:12px">
                    ${Object.keys(MODE_LABEL).map(m => `<option value="${m}" ${m === mode ? 'selected' : ''}>${MODE_LABEL[m]}</option>`).join('')}</select>
                <input type="number" min="0" class="ed-harga swal2-input" style="margin:0;width:130px;font-size:13px;${mode === 'MANUAL' ? '' : 'display:none'}" placeholder="Harga / tbg" value="${esc(parseFloat(it.harga) > 0 ? it.harga : '')}">
            </div>
            <div class="ed-prev" style="font-size:12px;margin-top:4px"></div>
        </div>`;
    }

    function previewRow(row) {
        const prev = row.querySelector('.ed-prev');
        const barang = row.querySelector('.ed-barang').value;
        const qty = parseInt(row.querySelector('.ed-qty').value) || 0;
        const mode = row.querySelector('.ed-mode').value;
        row.querySelector('.ed-harga').style.display = mode === 'MANUAL' ? '' : 'none';
        if (qty <= 0) { prev.innerHTML = ''; return; }

        if (mode === 'MANUAL') {
            const h = parseFloat(row.querySelector('.ed-harga').value) || 0;
            prev.innerHTML = h > 0 ? `${esc(qty)} tbg × <b>${esc(rupiah(h))}</b> / tbg` : '<span style="color:#dc2626">Isi harga manual</span>';
            return;
        }
        const m = (S.harga.items || []).find(i => String(i.barang).toLowerCase() === barang.toLowerCase());
        if (!m || !(m.hargaSatuan > 0)) { prev.innerHTML = '<span style="color:#dc2626">Harga belum ada di Master Harga — isi dulu atau pilih Manual</span>'; return; }
        let lines;
        if (mode === 'SATUAN') lines = [{ qty, harga: m.hargaSatuan }];
        else if (mode === 'PAKET') {
            if (!(m.paketQty >= 2 && m.hargaPaket > 0)) { prev.innerHTML = '<span style="color:#dc2626">Barang ini tidak punya harga paket</span>'; return; }
            lines = [{ qty, harga: m.hargaPaket }];
        } else lines = hitungMaster(m, qty);
        prev.innerHTML = lines.map(l => `${esc(l.qty)} tbg × <b>${esc(rupiah(l.harga))}</b> / tbg`).join(' + ') +
            (m.usang ? ' <span style="color:#d97706">⚠️ harga master sudah lama</span>' : '');
    }

    function readEditor() {
        const items = Array.from(document.querySelectorAll('.ed-row')).map(r => ({
            barang: r.querySelector('.ed-barang').value,
            qty: parseInt(r.querySelector('.ed-qty').value) || 0,
            mode: r.querySelector('.ed-mode').value,
            harga: parseFloat(r.querySelector('.ed-harga').value) || 0
        }));
        if (!items.length || items.some(i => i.qty <= 0)) { Swal.showValidationMessage('Qty setiap barang harus lebih dari 0'); return false; }
        const manualKosong = items.find(i => i.mode === 'MANUAL' && i.harga <= 0);
        if (manualKosong) { Swal.showValidationMessage('Harga manual untuk ' + manualKosong.barang + ' wajib diisi'); return false; }
        const tgl = document.getElementById('edTgl').value;
        if (!tgl) { Swal.showValidationMessage('Tanggal kirim wajib diisi'); return false; }
        return {
            items,
            ongkir: parseFloat(document.getElementById('edOngkir').value) || 0,
            driver: document.getElementById('edDriver').value,
            tanggal: tgl,
            catatanAdmin: document.getElementById('edCatatan').value
        };
    }

    async function kirimApprove(id, v, konfirmasiHarga) {
        const payload = { id, items: v.items, ongkir: v.ongkir, driver: v.driver, tanggalKirim: v.tanggal, catatanAdmin: v.catatanAdmin };
        if (konfirmasiHarga) payload.konfirmasiHarga = true;
        try {
            const r = await API.request('pemasaran/approve', payload, { silent: true });
            await Swal.fire({ icon: 'success', title: 'Disetujui', text: r.message, confirmButtonColor: '#ff4fa3' });
        } catch (e) {
            if (/^HARGA_USANG\|/.test(e.message)) {
                const daftar = e.message.split('|')[1] || '';
                const c = await Swal.fire({
                    icon: 'warning', title: 'Harga mungkin sudah lama',
                    html: `Harga <b>${esc(daftar)}</b> belum diperbarui sesuai batas pengingat.<br>Apakah harga di Master Harga masih benar?`,
                    showDenyButton: true, showCancelButton: true,
                    confirmButtonText: 'Ya, harga masih benar — Setujui', confirmButtonColor: '#22c55e',
                    denyButtonText: 'Cek Master Harga', cancelButtonText: 'Batal'
                });
                if (c.isConfirmed) return kirimApprove(id, v, true);
                if (c.isDenied) window.location.href = 'harga.html';
            } else {
                await Swal.fire({ icon: 'error', title: 'Gagal', text: e.message, confirmButtonColor: '#ff4fa3' });
            }
        }
    }

    window.editorPengajuan = async function (id) {
        const p = S.rows.find(x => x.id === id);
        if (!p) return;
        const driverOpts = '<option value="">- Tanpa driver -</option>' + S.drivers.map(d =>
            `<option value="${esc(d.nama)}" ${d.nama === p.driver ? 'selected' : ''}>${esc(d.nama)}</option>`).join('');
        const lbl = 'font-weight:700;display:block;margin-top:10px';

        const res = await Swal.fire({
            title: 'Revisi / Setujui Pesanan', width: 660,
            showDenyButton: true, showCancelButton: true,
            confirmButtonText: 'Setujui & Potong Stok', confirmButtonColor: '#22c55e',
            denyButtonText: 'Simpan Revisi', denyButtonColor: '#3b82f6', cancelButtonText: 'Batal',
            html: `<div style="text-align:left;font-size:13px">
                <p><b>${esc(p.customer)}</b> • diajukan ${esc(p.namaPemasaran)}</p>
                <label style="${lbl}">Barang & jumlah — harga otomatis dari Master Harga</label>
                <div id="edItems" style="margin-top:6px">${(p.items && p.items.length ? p.items : [{}]).map(itemRowHtml).join('')}</div>
                <button type="button" id="edAdd" style="color:#e11d48;font-weight:700;background:none;border:none;cursor:pointer;padding:0">+ Tambah barang</button>
                <div style="display:flex;gap:10px">
                  <div style="flex:1"><label style="${lbl}">Ongkir (Rp)</label>
                    <input id="edOngkir" type="number" min="0" class="swal2-input" style="margin:6px 0;width:100%" value="${esc(p.ongkir || '')}"></div>
                  <div style="flex:1"><label style="${lbl}">Tanggal kirim (target: ${esc(fmtTgl(p.targetKirim))})</label>
                    <input id="edTgl" type="date" class="swal2-input" style="margin:6px 0;width:100%" min="${todayStr()}" value="${esc(String(p.targetKirim).slice(0, 10))}"></div>
                </div>
                <label style="${lbl}">Driver</label>
                <select id="edDriver" class="swal2-select" style="margin:6px 0;width:100%">${driverOpts}</select>
                <label style="${lbl}">Catatan untuk pemasaran (opsional)</label>
                <textarea id="edCatatan" class="swal2-textarea" style="margin:6px 0;width:100%" placeholder="mis. qty dikurangi karena stok terbatas">${esc(p.catatanAdmin || '')}</textarea>
                <p style="color:#64748b;margin-top:6px">• <b>Simpan Revisi</b>: simpan perubahan, pesanan tetap menunggu.<br>• <b>Setujui</b>: harga dihitung dari Master Harga &amp; <b>dikunci</b>; penjualan dibuat &amp; stok terpotong.</p>
            </div>`,
            didOpen: () => {
                const box = document.getElementById('edItems');
                const wire = () => box.querySelectorAll('.ed-row').forEach(r => {
                    if (r.dataset.w) return; r.dataset.w = '1';
                    r.querySelectorAll('select,input').forEach(el => { el.addEventListener('input', () => previewRow(r)); el.addEventListener('change', () => previewRow(r)); });
                    r.querySelector('.ed-del').onclick = () => { if (box.querySelectorAll('.ed-row').length > 1) r.remove(); };
                    previewRow(r);
                });
                wire();
                document.getElementById('edAdd').onclick = () => { box.insertAdjacentHTML('beforeend', itemRowHtml({})); wire(); };
            },
            preConfirm: readEditor,
            preDeny: readEditor
        });

        if (res.isDismissed || !res.value) return;
        const v = res.value;

        Swal.fire({ title: 'Memproses...', didOpen: () => Swal.showLoading(), allowOutsideClick: false });
        if (res.isConfirmed) {
            await kirimApprove(id, v, false);
        } else if (res.isDenied) {
            try {
                const r = await API.request('pemasaran/revise', { id, items: v.items, ongkir: v.ongkir, driver: v.driver, targetKirim: v.tanggal, catatanAdmin: v.catatanAdmin });
                await Swal.fire({ icon: 'success', title: 'Revisi tersimpan', text: r.message, confirmButtonColor: '#ff4fa3' });
            } catch (e) {}
        }
        await load();
    };

    window.tolakPengajuan = async function (id) {
        const p = S.rows.find(x => x.id === id);
        if (!p) return;
        const res = await Swal.fire({
            title: 'Tolak pengajuan?', text: `${p.customer} — target kirim ${fmtTgl(p.targetKirim)}`,
            input: 'textarea', inputPlaceholder: 'Alasan (mis. tidak bisa dikirim di tanggal tersebut)',
            inputValidator: (v) => (!v || !v.trim()) ? 'Alasan penolakan wajib diisi' : null,
            showCancelButton: true, confirmButtonText: 'Tolak', confirmButtonColor: '#ef4444', cancelButtonText: 'Batal'
        });
        if (!res.isConfirmed) return;
        try { await API.request('pemasaran/reject', { id, catatanAdmin: res.value }); } catch (e) {}
        await load();
    };
})();
