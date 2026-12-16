import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Lang = 'en' | 'id';
const UPDATED = { en: '16 December 2026', id: '16 Desember 2026' };
const CONTACT = 'pesan.arif@gmail.com';

function Shell({ title, lang, setLang, children }: { title: string; lang: Lang; setLang: (l: Lang) => void; children: ReactNode }) {
  return (
    <div className="min-h-full bg-page">
      <header className="bg-primary text-white">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-3 px-6 py-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white text-base font-extrabold text-primary">P</span>
          <span className="flex-1 text-lg font-extrabold">Pegaway</span>
          <div role="group" aria-label="Language" className="flex rounded-xl bg-primary-raised p-1">
            {(['en', 'id'] as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}
                className={`h-8 rounded-lg border-0 px-3 text-[13px] font-bold ${lang === l ? 'bg-white text-primary' : 'bg-transparent text-white'}`}>{l === 'en' ? 'English' : 'Indonesia'}</button>
            ))}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[820px] px-6 py-10">
        <article className="rounded-[20px] border border-line bg-white px-7 py-8 leading-relaxed text-[15px] [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_li]:mb-1.5 [&_p]:my-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6">
          <h1 className="m-0 text-[28px] font-extrabold leading-tight">{title}</h1>
          <p className="!mt-2 text-sm text-subtle">{lang === 'en' ? 'Last updated' : 'Terakhir diperbarui'}: {UPDATED[lang]}</p>
          {children}
        </article>
        <p className="mt-6 text-center text-[13px] text-subtle">
          <Link to={`/privacy?lang=${lang}`}>{lang === 'en' ? 'Privacy policy' : 'Kebijakan privasi'}</Link> · <Link to={`/terms?lang=${lang}`}>{lang === 'en' ? 'Terms of use' : 'Ketentuan penggunaan'}</Link> · © {new Date().getFullYear()} Valeris Studio
        </p>
      </main>
    </div>
  );
}

function useLang(): [Lang, (l: Lang) => void] {
  const initial = (new URLSearchParams(location.search).get('lang') ?? (navigator.language.startsWith('id') ? 'id' : 'en')) as Lang;
  const [lang, setLang] = useState<Lang>(initial === 'id' ? 'id' : 'en');
  return [lang, (l) => { setLang(l); history.replaceState(null, '', `?lang=${l}`); }];
}

export function Privacy() {
  const [lang, setLang] = useLang();
  if (lang === 'id') return (
    <Shell title="Kebijakan Privasi Pegaway" lang={lang} setLang={setLang}>
      <p>Pegaway adalah aplikasi absensi karyawan milik <b>Valeris Studio</b> ("kami"). Kebijakan ini menjelaskan data apa yang dikumpulkan aplikasi Android Pegaway dan panel admin-nya, untuk apa data itu dipakai, dan hak Anda. Pegaway hanya untuk karyawan Valeris Studio; akun dibuat oleh admin, tidak bisa mendaftar sendiri.</p>
      <h2>Data yang kami kumpulkan</h2>
      <ul>
        <li><b>Data akun:</b> nama, email, nomor telepon, ID karyawan, peran (karyawan/admin).</li>
        <li><b>Foto selfie</b> setiap kali Anda Clock In, Break, After Break, Clock Out, lembur, Manual Clock In, absen di luar lokasi, dan kunjungan klien.</li>
        <li><b>Lokasi GPS yang presisi</b> beserta akurasinya, <b>hanya saat Anda melakukan aksi absensi</b> atau kunjungan klien. Aplikasi tidak melacak lokasi di latar belakang.</li>
        <li><b>Catatan kerja:</b> jam absen, jadwal, pengajuan (Manual Clock In, luar lokasi, lembur), cuti beserta lampirannya, reimbursement beserta struknya, data kunjungan klien.</li>
        <li><b>Data perangkat:</b> model perangkat, versi Android dan versi aplikasi, token notifikasi (Firebase Cloud Messaging).</li>
        <li><b>Catatan keamanan:</b> percobaan memakai lokasi palsu (mock location), beserta posisi yang dilaporkan perangkat.</li>
      </ul>
      <h2>Untuk apa data dipakai</h2>
      <ul>
        <li>Mencatat dan menghitung kehadiran serta jam kerja sesuai jadwal shift.</li>
        <li>Memastikan absen dilakukan oleh karyawan yang bersangkutan dan di lokasi kerja yang terdaftar.</li>
        <li>Memproses persetujuan pengajuan, cuti, dan reimbursement oleh admin.</li>
        <li>Mengirim pengingat jadwal dan notifikasi status pengajuan.</li>
        <li>Mencegah kecurangan dan menjaga keamanan sistem.</li>
      </ul>
      <p>Kami <b>tidak menjual</b> data Anda, tidak memakainya untuk iklan, dan tidak membagikannya kepada pihak lain di luar penyedia layanan di bawah ini.</p>
      <h2>Siapa yang dapat melihat data</h2>
      <p>Anda sendiri melalui aplikasi, serta admin/HR Valeris Studio melalui panel admin. Penyedia layanan yang memproses data atas nama kami:</p>
      <ul>
        <li><b>Supabase</b> — database, login, dan penyimpanan file (server di wilayah Asia-Pasifik).</li>
        <li><b>Google Firebase Cloud Messaging</b> — pengiriman notifikasi ke perangkat.</li>
        <li><b>Vercel</b> — hosting panel admin.</li>
      </ul>
      <h2>Keamanan</h2>
      <p>Data dikirim melalui koneksi terenkripsi (HTTPS). Akses dibatasi per akun: karyawan hanya melihat datanya sendiri; foto dan lampiran disimpan privat dan hanya dibuka dengan tautan sementara.</p>
      <h2>Berapa lama disimpan</h2>
      <p>Data disimpan selama Anda bekerja di Valeris Studio dan sesudahnya selama diperlukan untuk kewajiban administrasi kepegawaian dan hukum. Setelah itu data dihapus. File unggahan selfie yang gagal diproses dihapus otomatis dalam hitungan jam.</p>
      <h2>Hak Anda</h2>
      <p>Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, Anda berhak mengakses, memperbaiki, meminta salinan, dan meminta penghapusan data pribadi Anda, serta menarik persetujuan, dengan batasan yang diatur undang-undang. Kirim permintaan ke <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      <h2>Izin perangkat</h2>
      <ul>
        <li><b>Kamera</b> — untuk selfie saat absen.</li>
        <li><b>Lokasi</b> — untuk memeriksa Anda berada di lokasi kerja saat absen.</li>
        <li><b>Notifikasi dan alarm tepat waktu</b> — untuk pengingat jadwal.</li>
      </ul>
      <h2>Perubahan dan kontak</h2>
      <p>Jika kebijakan ini berubah, tanggal di atas diperbarui dan kami memberi tahu melalui aplikasi. Pertanyaan: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
  return (
    <Shell title="Pegaway Privacy Policy" lang={lang} setLang={setLang}>
      <p>Pegaway is the employee attendance app of <b>Valeris Studio</b> ("we"). This policy explains what the Pegaway Android app and its admin panel collect, why, and your rights. Pegaway is only for Valeris Studio staff; accounts are created by an admin, and public sign-up is not possible.</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Account data:</b> name, email, phone number, employee ID, role (employee/admin).</li>
        <li><b>Selfie photos</b> each time you Clock In, Break, After Break, Clock Out, start or end overtime, request a Manual Clock In or an outside-location action, and for client visits.</li>
        <li><b>Precise GPS location</b> and its accuracy, <b>only at the moment you record an attendance action</b> or a client visit. The app does not track your location in the background.</li>
        <li><b>Work records:</b> attendance times, schedules, requests (Manual Clock In, outside location, overtime), leave with attachments, reimbursements with receipts, client visit details.</li>
        <li><b>Device data:</b> device model, Android and app version, notification token (Firebase Cloud Messaging).</li>
        <li><b>Security records:</b> attempts to use a fake (mock) location, with the position reported by the device.</li>
      </ul>
      <h2>Why we use it</h2>
      <ul>
        <li>To record attendance and calculate working hours against the shift schedule.</li>
        <li>To confirm that attendance is recorded by the right person at a registered work location.</li>
        <li>To let admins review requests, leave and reimbursements.</li>
        <li>To send schedule reminders and status notifications.</li>
        <li>To prevent fraud and keep the system secure.</li>
      </ul>
      <p>We <b>do not sell</b> your data, do not use it for advertising, and do not share it with anyone outside the service providers below.</p>
      <h2>Who can see it</h2>
      <p>You, in the app, and Valeris Studio admins/HR, in the admin panel. Service providers that process data on our behalf:</p>
      <ul>
        <li><b>Supabase</b> — database, sign-in and file storage (servers in the Asia-Pacific region).</li>
        <li><b>Google Firebase Cloud Messaging</b> — delivering notifications to your device.</li>
        <li><b>Vercel</b> — hosting the admin panel.</li>
      </ul>
      <h2>Security</h2>
      <p>Data travels over encrypted connections (HTTPS). Access is limited per account: employees only see their own records; photos and attachments are stored privately and opened only through temporary links.</p>
      <h2>How long we keep it</h2>
      <p>We keep your data while you work with Valeris Studio and afterwards for as long as employment administration and legal obligations require; then it is deleted. Selfie uploads that fail processing are deleted automatically within hours.</p>
      <h2>Your rights</h2>
      <p>Under Indonesia's Personal Data Protection Law (Law No. 27 of 2022) you may access, correct, get a copy of and ask us to delete your personal data, and withdraw consent, within the limits of the law. Send requests to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      <h2>Device permissions</h2>
      <ul>
        <li><b>Camera</b> — for the attendance selfie.</li>
        <li><b>Location</b> — to check that you are at a work location when recording attendance.</li>
        <li><b>Notifications and exact alarms</b> — for schedule reminders.</li>
      </ul>
      <h2>Changes and contact</h2>
      <p>If this policy changes we update the date above and let you know in the app. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
}

export function Terms() {
  const [lang, setLang] = useLang();
  if (lang === 'id') return (
    <Shell title="Ketentuan Penggunaan Pegaway" lang={lang} setLang={setLang}>
      <p>Dengan memakai Pegaway, Anda menyetujui ketentuan berikut. Pegaway disediakan oleh <b>Valeris Studio</b> khusus untuk karyawannya.</p>
      <h2>Akun</h2>
      <ul>
        <li>Akun dibuat oleh admin dan hanya untuk Anda pribadi. Jangan membagikan kata sandi atau membiarkan orang lain absen atas nama Anda.</li>
        <li>Segera ganti kata sandi sementara dari admin melalui Account › Change password.</li>
        <li>Akun dinonaktifkan saat hubungan kerja berakhir.</li>
      </ul>
      <h2>Absensi yang jujur</h2>
      <ul>
        <li>Setiap absen harus dilakukan sendiri, dengan selfie asli dan lokasi sebenarnya.</li>
        <li>Dilarang memakai aplikasi lokasi palsu, foto orang lain, atau cara lain untuk mengakali sistem. Percobaan seperti ini dicatat dan dapat ditindaklanjuti sesuai peraturan perusahaan.</li>
        <li>Waktu absen yang berlaku adalah waktu server, bukan jam di perangkat.</li>
      </ul>
      <h2>Pengajuan</h2>
      <p>Manual Clock In, absen di luar lokasi, lembur, cuti, dan reimbursement berlaku setelah disetujui admin. Informasi dan lampiran yang Anda kirim harus benar.</p>
      <h2>Ketersediaan</h2>
      <p>Kami berusaha agar Pegaway selalu tersedia, tetapi gangguan jaringan atau pemeliharaan bisa terjadi. Jika tidak bisa absen karena gangguan, gunakan Manual Clock In atau hubungi admin.</p>
      <h2>Privasi</h2>
      <p>Penggunaan data pribadi diatur dalam <Link to="/privacy?lang=id">Kebijakan Privasi</Link>.</p>
      <h2>Perubahan dan kontak</h2>
      <p>Ketentuan ini dapat diperbarui; versi terbaru selalu ada di halaman ini. Pertanyaan: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </Shell>
  );
  return (
    <Shell title="Pegaway Terms of Use" lang={lang} setLang={setLang}>
      <p>By using Pegaway you agree to these terms. Pegaway is provided by <b>Valeris Studio</b> for its employees only.</p>
      <h2>Your account</h2>
      <ul>
        <li>Accounts are created by an admin and are personal. Do not share your password or let anyone record attendance for you.</li>
        <li>Change the temporary password from your admin right away in Account › Change password.</li>
        <li>Accounts are deactivated when employment ends.</li>
      </ul>
      <h2>Honest attendance</h2>
      <ul>
        <li>Record every action yourself, with a real selfie and your real location.</li>
        <li>Fake-location apps, someone else's photo or any other way of tricking the system are not allowed. Such attempts are logged and may be followed up under company rules.</li>
        <li>The server's time is the official attendance time, not your phone's clock.</li>
      </ul>
      <h2>Requests</h2>
      <p>Manual Clock In, outside-location actions, overtime, leave and reimbursements take effect once an admin approves them. Information and attachments you send must be accurate.</p>
      <h2>Availability</h2>
      <p>We aim to keep Pegaway available, but network problems or maintenance can happen. If you cannot record attendance because of an outage, use Manual Clock In or contact your admin.</p>
      <h2>Privacy</h2>
      <p>How we handle personal data is described in the <Link to="/privacy?lang=en">Privacy policy</Link>.</p>
      <h2>Changes and contact</h2>
      <p>These terms may be updated; the latest version is always on this page. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </Shell>
  );
}
