# 🌱 Growza — Pantau Perjalanan Belajarmu

Aplikasi web untuk memantau perkembangan proses belajar: materi pokok, sub materi, progres %, link materi/hasil belajar, kalender target mingguan & bulanan, jurnal, pengingat, dan motivasi.

## Fitur
- **Materi Pokok (Project)** — ikon, warna, deskripsi/tujuan, tenggat, dan link sumber belajar.
- **Sub Materi** — progres 0–100% (slider / centang selesai), target tanggal, link materi & hasil belajar, catatan. Progres materi pokok dihitung otomatis.
- **Jurnal Belajar** — catat tanggal, durasi, materi/sub materi, apa yang dipelajari, link hasil belajar, sekaligus update progres.
- **Kalender & Target** — kalender bulanan (sesi belajar, target sub materi, tenggat materi), checklist target **mingguan** & **bulanan**, target menit per hari/minggu dan jumlah sub materi tuntas per bulan.
- **Pengingat** — banner + notifikasi browser bila belum belajar setelah jam yang ditentukan, notifikasi tenggat, dan ekspor **.ics** ke Google/Apple Calendar agar tetap diingatkan walau aplikasi ditutup.
- **Motivasi** — kutipan harian, pesan sesuai kondisi, streak 🔥, level & XP (Benih → Legenda Hutan), 12 lencana prestasi, confetti saat target tercapai, tips belajar.
- Tema terang/gelap, tampilan mobile, bisa dipasang sebagai aplikasi (PWA, bisa offline), ekspor/impor cadangan JSON.

## Cara menjalankan
Tanpa instalasi/build. Jalankan server statis di folder ini:

```bash
python3 -m http.server 8000
```

Lalu buka http://localhost:8000. (Membuka `index.html` langsung juga bisa, tapi notifikasi & mode offline butuh server.)

Untuk online gratis: aktifkan **GitHub Pages** (Settings → Pages → branch ini, folder root).

> Data tersimpan di `localStorage` browser — gunakan **Pengaturan → Ekspor JSON** untuk cadangan/pindah perangkat.
