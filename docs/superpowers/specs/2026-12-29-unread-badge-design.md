# Badge chat belum dibaca pada ikon

## Tujuan
Pengguna tahu ada chat masuk yang belum dibaca tanpa membuka jendela.

## Perilaku (disetujui pengguna)
- Taskbar: overlay bulat merah berisi jumlah chat belum dibaca, maks. "99+".
- Tray: ikon dengan titik merah.
- Dihitung: chat belum dibaca yang tidak di-mute, dari semua akun, di luar arsip.
- Chat tersembunyi (Vault) tidak dihitung.
- Tanda hilang bila jumlahnya nol. Status baca tidak diubah.

Bukan tujuan: mengubah toast, suara, atau pengaturan notifikasi.

## Pendekatan
1. Badge angka di taskbar + titik di tray (dipilih): jumlah terlihat, titik tetap terbaca di 16 px.
2. Titik merah saja: lebih sederhana, tanpa jumlah.
3. Taskbar berkedip: tidak menunjukkan apakah masih ada yang belum dibaca.

## Cara kerja (keputusan pelaksana)
- Halaman menanyakan jumlah ke worker tiap 2 detik untuk setiap akun. Event unread akun lain tidak diteruskan ke tab, sehingga polling lebih andal.
- Daftar chat tersembunyi akun lain dikirim ke worker akun itu sebelum dihitung. Bila Vault akun itu tidak terbaca, akun itu dilewati.
- Gambar angka dibuat di halaman (canvas), dikirim ke Rust sebagai RGBA lewat `set_unread_badge`.
- Overlay dikirim ulang setelah jendela difokuskan, karena tombol taskbar dibuat ulang setelah disembunyikan.
