// Banner pengingat "harga belum diperbarui" — dipasang di halaman admin.
// Hanya tampil untuk ADMIN/SUPER_ADMIN dan hanya jika ada harga usang / belum ada.
(function () {
    document.addEventListener('DOMContentLoaded', async () => {
        let u = null;
        try { u = JSON.parse(localStorage.getItem('r22_user') || 'null'); } catch (e) {}
        if (!u || (u.role !== 'ADMIN' && u.role !== 'SUPER_ADMIN')) return;
        try {
            const d = await API.request('harga/get', {}, { silent: true });
            if (!d || !d.adaUsang) return;

            const link = document.querySelector('a[href="harga.html"]');
            if (link && !link.querySelector('.harga-dot')) {
                link.insertAdjacentHTML('beforeend', '<span class="harga-dot ml-auto w-2.5 h-2.5 rounded-full bg-red-500"></span>');
            }

            const header = document.querySelector('main > header');
            if (!header) return;
            const bar = document.createElement('div');
            bar.style.cssText = 'background:#fef2f2;border-bottom:1px solid #fecaca;color:#991b1b;padding:10px 24px;font-size:13px;font-weight:600;display:flex;gap:12px;align-items:center;flex-wrap:wrap';
            bar.innerHTML = '<span>⚠️ Harga perlu dicek: ' + d.bermasalah.map(b => esc(b.barang) + ' (' + esc(b.alasan) + ')').join(', ') + '</span>' +
                '<a href="harga.html" style="margin-left:auto;background:#dc2626;color:#fff;padding:6px 14px;border-radius:999px;text-decoration:none;font-weight:700">Buka Master Harga</a>';
            header.insertAdjacentElement('afterend', bar);
        } catch (e) { /* diam: pengingat tidak boleh mengganggu halaman */ }
    });
})();
