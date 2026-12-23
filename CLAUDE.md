# Tele Messenger Desktop

## Sebelum mengubah apa pun: periksa pembaruan dari Telegram

Berlaku sebelum update fitur, perbaikan bug, naik versi, rilis, atau perubahan lain.

1. **API ToS dan halaman terkait.** Baca versi terbarunya dan bandingkan dengan bagian "Telegram API compliance" di `README.md`:
   - https://core.telegram.org/api/terms
   - https://core.telegram.org/api/obtaining_api_id
   - https://core.telegram.org/api/sponsored-messages
   - https://telegram.org/tos/content-licensing
2. **tweb upstream.** Lihat commit baru di https://github.com/morethanwords/tweb sejak commit yang dipatok di `scripts/setup-tweb.mjs`, terutama perbaikan keamanan, layer API, sponsored messages, dan proteksi konten.

Laporkan hasilnya kepada pengguna sebelum mulai mengubah, termasuk bila tidak ada pembaruan atau bila pemeriksaan gagal. Jangan menaikkan commit tweb tanpa persetujuan pengguna.

## Aturan kepatuhan saat menulis kode

- Jalur yang menyalin atau menyimpan isi pesan (ekspor, unduh, cache) harus menghormati `noforwards`, `ttl_period`, dan `ttl_seconds`.
- Jangan memakai logo Telegram atau kata "Telegram" sebagai nama aplikasi.
- Jangan menyembunyikan atau memalsukan tanda baca, status online, atau status mengetik.
