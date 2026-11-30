# 🌱 Growza — Pantau Perjalanan Belajarmu

Aplikasi web untuk memantau perkembangan proses belajar: materi pokok, sub materi, progres %, link materi/hasil belajar, kalender target mingguan & bulanan, jurnal, pengingat, dan motivasi.

## Fitur
- **Materi Pokok (Project)** — ikon, warna, deskripsi/tujuan, tenggat, dan link sumber belajar.
- **Sub Materi** — progres 0–100% (slider / centang selesai), target tanggal, link materi & hasil belajar, catatan. Progres materi pokok dihitung otomatis.
- **Jurnal Belajar** — catat tanggal, durasi, materi/sub materi, apa yang dipelajari, link hasil belajar, sekaligus update progres.
- **Kalender & Target** — kalender bulanan (sesi belajar, target sub materi, tenggat materi), checklist target **mingguan** & **bulanan**, target menit per hari/minggu dan jumlah sub materi tuntas per bulan.
- **Pengingat** — banner + notifikasi browser bila belum belajar setelah jam yang ditentukan, notifikasi tenggat, dan ekspor **.ics** ke Google/Apple Calendar agar tetap diingatkan walau aplikasi ditutup.
- **Motivasi** — kutipan harian, pesan sesuai kondisi, streak 🔥, level & XP (Benih → Legenda Hutan), 12 lencana prestasi, confetti saat target tercapai, tips belajar.
- **Mode Fokus (Pomodoro)** — timer 25/5, 50/10, 90/15 atau durasi sendiri; saat selesai ada suara + getar + notifikasi, dan form jurnal terbuka dengan durasi & materi sudah terisi.
- **Statistik bulanan** — menit belajar per hari (dengan garis target), waktu per materi, tren 6 bulan, hari paling produktif, rekor harian.
- **Sinkron HP ↔ laptop** — data menyatu otomatis antar perangkat lewat *secret gist* di akun GitHub (cukup token dengan izin `gist`, atur di Pengaturan → Sinkron).
- **Nyaman di HP/tablet** — form muncul dari bawah layar, tombol *Catat cepat* di Dashboard, tombol ±10% untuk update progres, dan shortcut di ikon aplikasi Android (tekan lama: *Catat belajar* / *Mulai fokus*).
- Tema terang/gelap, tampilan mobile, bisa dipasang sebagai aplikasi (PWA, bisa offline), ekspor/impor cadangan JSON.

## 📱 Install di HP / Tablet Android (APK)
Unduh APK terbaru dari HP/tablet:

**https://github.com/riskamaghfira02/growza/releases/latest/download/Growza.apk**

1. Buka file `Growza.apk`, izinkan *Instal aplikasi tidak dikenal* bila diminta.
2. Buka Growza dan izinkan notifikasi.
3. Pengingat belajar harian & tenggat target muncul sebagai notifikasi HP, **walau aplikasi ditutup**.

APK dibuat otomatis oleh GitHub Actions (`.github/workflows/android.yml`) setiap ada perubahan. Versi baru bisa dipasang di atas versi lama tanpa kehilangan data (data tersimpan di HP).
Kode aplikasi Android ada di folder `android/` (WebView + notifikasi native). Build manual: `cd android && ./gradlew assembleRelease`.

## Cara menjalankan (web)
Tanpa instalasi/build. Jalankan server statis di folder ini:

```bash
python3 -m http.server 8000
```

Lalu buka http://localhost:8000. (Membuka `index.html` langsung juga bisa, tapi notifikasi & mode offline butuh server.)

Untuk online gratis: aktifkan **GitHub Pages** (Settings → Pages → branch ini, folder root).

> Data tersimpan di `localStorage` browser — gunakan **Pengaturan → Ekspor JSON** untuk cadangan/pindah perangkat.
