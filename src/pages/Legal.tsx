import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Lang = 'en' | 'id';
const UPDATED = { en: '24 December 2026', id: '24 Desember 2026' };
const CONTACT = 'pesan.arif@gmail.com';

function Shell({ title, lang, setLang, children }: { title: string; lang: Lang; setLang: (l: Lang) => void; children: ReactNode }) {
  return (
    <div className="min-h-full bg-page">
      <header className="bg-brand-surface text-white">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-3 px-6 py-5">
          <img src="/brand/pegaway-landscape-white-tight.svg" alt="Pegaway" className="h-8 w-auto" />
          <span className="flex-1" />
          <div role="group" aria-label="Language" className="flex rounded-xl bg-white/15 p-1">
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
      <p>Pegaway adalah layanan absensi karyawan (aplikasi Android dan panel admin di web) yang disediakan oleh <b>Valeris Studio</b> ("kami") untuk perusahaan dan usaha ("Perusahaan"). Kebijakan ini menjelaskan data apa yang diproses, untuk apa, siapa yang dapat melihatnya, dan hak Anda.</p>

      <h2>Peran kami dan peran Perusahaan</h2>
      <ul>
        <li><b>Perusahaan tempat Anda bekerja</b> menentukan untuk apa data absensi karyawannya dipakai (misalnya penggajian dan disiplin kerja). Dalam istilah UU Pelindungan Data Pribadi, Perusahaan adalah <b>pengendali data</b> untuk data karyawannya.</li>
        <li><b>Valeris Studio</b> mengoperasikan Pegaway dan memproses data karyawan <b>atas nama dan sesuai instruksi Perusahaan</b> (<b>prosesor data</b>). Kami tidak memakai data karyawan untuk keperluan kami sendiri.</li>
        <li>Untuk data pemilik dan admin akun Perusahaan (nama, email, kata sandi), Valeris Studio adalah pengendali datanya.</li>
      </ul>

      <h2>Data yang diproses</h2>
      <ul>
        <li><b>Data akun:</b> nama, email, nomor telepon, ID karyawan, peran (karyawan, supervisor, admin, owner), nama Perusahaan.</li>
        <li><b>Foto selfie</b> setiap kali melakukan Clock In, Break, After Break, Clock Out, lembur, Manual Clock In, absen di luar lokasi, dan kunjungan klien.</li>
        <li><b>Lokasi GPS yang presisi</b> beserta akurasinya, <b>hanya saat melakukan aksi absensi</b> atau kunjungan klien. Aplikasi tidak melacak lokasi di latar belakang.</li>
        <li><b>Catatan kerja:</b> jam absen, jadwal, pengajuan (Manual Clock In, luar lokasi, lembur), cuti beserta lampirannya, reimbursement beserta struknya, kunjungan klien.</li>
        <li><b>Data perangkat:</b> model perangkat, versi Android dan versi aplikasi, token notifikasi (Firebase Cloud Messaging).</li>
        <li><b>Catatan keamanan:</b> percobaan memakai lokasi palsu (mock location), beserta posisi yang dilaporkan perangkat.</li>
      </ul>

      <h2>Untuk apa data dipakai</h2>
      <ul>
        <li>Mencatat kehadiran dan menghitung jam kerja sesuai jadwal yang diatur Perusahaan.</li>
        <li>Memastikan absen dilakukan oleh karyawan yang bersangkutan di lokasi kerja yang didaftarkan Perusahaan.</li>
        <li>Memproses persetujuan pengajuan, cuti, dan reimbursement oleh admin Perusahaan, serta menyusun rekap untuk penggajian.</li>
        <li>Mengirim pengingat jadwal dan notifikasi status pengajuan.</li>
        <li>Mencegah kecurangan, menjaga keamanan, dan memperbaiki gangguan layanan.</li>
      </ul>
      <p>Kami <b>tidak menjual</b> data, tidak memakainya untuk iklan, dan tidak membagikannya kepada pihak lain selain penyedia layanan di bawah ini.</p>

      <h2>Siapa yang dapat melihat data</h2>
      <ul>
        <li><b>Karyawan</b> melihat datanya sendiri di aplikasi.</li>
        <li><b>Owner dan admin Perusahaan</b> melihat data karyawan Perusahaannya sendiri di panel admin. Data setiap Perusahaan terpisah; Perusahaan lain tidak dapat melihatnya.</li>
        <li><b>Valeris Studio</b> hanya mengakses data karyawan bila diperlukan untuk menjalankan, mengamankan, atau memperbaiki layanan, atau atas permintaan Perusahaan.</li>
      </ul>
      <p>Penyedia layanan yang memproses data atas nama kami:</p>
      <ul>
        <li><b>Supabase</b> — database, login, dan penyimpanan file (server di wilayah Asia-Pasifik).</li>
        <li><b>Google Firebase Cloud Messaging</b> — pengiriman notifikasi ke perangkat.</li>
        <li><b>Vercel</b> — hosting panel admin.</li>
      </ul>

      <h2>Keamanan</h2>
      <p>Data dikirim melalui koneksi terenkripsi (HTTPS). Akses dibatasi per akun dan per Perusahaan di tingkat database. Foto dan lampiran disimpan privat dan hanya dibuka dengan tautan sementara.</p>

      <h2>Berapa lama disimpan</h2>
      <ul>
        <li>Data karyawan disimpan selama Perusahaan memakai Pegaway dan karyawan masih aktif, lalu selama Perusahaan memerlukannya untuk kewajiban administrasi kepegawaian dan hukum.</li>
        <li>Jika Perusahaan berhenti memakai Pegaway, Perusahaan dapat meminta salinan data (ekspor) dan penghapusan. Data dihapus dalam 90 hari setelah layanan berakhir, kecuali hukum mewajibkan penyimpanan lebih lama.</li>
        <li>File unggahan selfie yang gagal diproses dihapus otomatis dalam hitungan jam.</li>
      </ul>

      <h2>Hak Anda</h2>
      <p>Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, Anda berhak mengakses, memperbaiki, meminta salinan, dan meminta penghapusan data pribadi, serta menarik persetujuan, dengan batasan yang diatur undang-undang.</p>
      <ul>
        <li><b>Karyawan:</b> ajukan permintaan terlebih dahulu ke admin atau HR Perusahaan Anda, karena Perusahaan yang menentukan penggunaan data absensi. Kami akan membantu Perusahaan memenuhinya.</li>
        <li><b>Owner dan admin Perusahaan:</b> hubungi kami di <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</li>
      </ul>

      <h2>Izin perangkat</h2>
      <ul>
        <li><b>Kamera</b> — untuk selfie saat absen.</li>
        <li><b>Lokasi</b> — untuk memeriksa Anda berada di lokasi kerja saat absen.</li>
        <li><b>Notifikasi dan alarm tepat waktu</b> — untuk pengingat jadwal.</li>
      </ul>

      <h2>Perubahan dan kontak</h2>
      <p>Jika kebijakan ini berubah, tanggal di atas diperbarui dan perubahan penting diberitahukan melalui aplikasi atau panel admin. Pertanyaan: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
  return (
    <Shell title="Pegaway Privacy Policy" lang={lang} setLang={setLang}>
      <p>Pegaway is an employee attendance service (an Android app and a web admin panel) provided by <b>Valeris Studio</b> ("we") to companies and businesses ("the Company"). This policy explains what data is processed, why, who can see it, and your rights.</p>

      <h2>Our role and the Company's role</h2>
      <ul>
        <li><b>The company you work for</b> decides what its employees' attendance data is used for (for example payroll and workplace rules). Under Indonesia's Personal Data Protection Law, the Company is the <b>data controller</b> for its employees' data.</li>
        <li><b>Valeris Studio</b> operates Pegaway and processes employee data <b>on behalf of and as instructed by the Company</b> (<b>data processor</b>). We do not use employee data for our own purposes.</li>
        <li>For the data of a Company's owner and admins (name, email, password), Valeris Studio is the controller.</li>
      </ul>

      <h2>Data we process</h2>
      <ul>
        <li><b>Account data:</b> name, email, phone number, employee ID, role (employee, supervisor, admin, owner), company name.</li>
        <li><b>A selfie</b> each time someone records Clock In, Break, After Break, Clock Out, overtime, Manual Clock In, an outside-location action or a client visit.</li>
        <li><b>Precise GPS location</b> and its accuracy, <b>only when an attendance action</b> or client visit is recorded. The app does not track location in the background.</li>
        <li><b>Work records:</b> attendance times, schedules, requests (Manual Clock In, outside location, overtime), leave with attachments, reimbursements with receipts, client visits.</li>
        <li><b>Device data:</b> device model, Android and app version, notification token (Firebase Cloud Messaging).</li>
        <li><b>Security logs:</b> attempts to use a fake (mock) location, with the position the device reported.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To record attendance and calculate working hours against the schedules set by the Company.</li>
        <li>To make sure attendance is recorded by the right employee at a work location registered by the Company.</li>
        <li>So Company admins can review requests, leave and reimbursements, and prepare payroll recaps.</li>
        <li>To send schedule reminders and request status notifications.</li>
        <li>To prevent fraud, keep the service secure and fix problems.</li>
      </ul>
      <p>We <b>do not sell</b> data, do not use it for advertising, and do not share it with anyone other than the service providers below.</p>

      <h2>Who can see the data</h2>
      <ul>
        <li><b>Employees</b> see their own data in the app.</li>
        <li><b>The Company's owner and admins</b> see their own Company's employee data in the admin panel. Each Company's data is kept separate; other companies cannot see it.</li>
        <li><b>Valeris Studio</b> accesses employee data only when needed to run, secure or fix the service, or when the Company asks us to.</li>
      </ul>
      <p>Service providers that process data on our behalf:</p>
      <ul>
        <li><b>Supabase</b> — database, sign-in and file storage (servers in the Asia-Pacific region).</li>
        <li><b>Google Firebase Cloud Messaging</b> — delivering notifications to devices.</li>
        <li><b>Vercel</b> — hosting the admin panel.</li>
      </ul>

      <h2>Security</h2>
      <p>Data travels over encrypted connections (HTTPS). Access is restricted per account and per Company at the database level. Photos and attachments are stored privately and opened only through temporary links.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Employee data is kept while the Company uses Pegaway and the employee is active, and afterwards for as long as the Company needs it for employment administration and legal obligations.</li>
        <li>If the Company stops using Pegaway, it can request an export and deletion. Data is deleted within 90 days after the service ends, unless the law requires keeping it longer.</li>
        <li>Selfie uploads that fail processing are deleted automatically within hours.</li>
      </ul>

      <h2>Your rights</h2>
      <p>Under Indonesian Law No. 27 of 2022 on Personal Data Protection, you may access, correct, obtain a copy of and request deletion of your personal data, and withdraw consent, within the limits set by law.</p>
      <ul>
        <li><b>Employees:</b> first send your request to your Company's admin or HR, because the Company decides how attendance data is used. We help the Company fulfil it.</li>
        <li><b>Company owners and admins:</b> contact us at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</li>
      </ul>

      <h2>Device permissions</h2>
      <ul>
        <li><b>Camera</b> — for attendance selfies.</li>
        <li><b>Location</b> — to check you are at a work location when recording attendance.</li>
        <li><b>Notifications and exact alarms</b> — for schedule reminders.</li>
      </ul>

      <h2>Changes and contact</h2>
      <p>If this policy changes, the date above is updated and important changes are announced in the app or the admin panel. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
}

export function Terms() {
  const [lang, setLang] = useLang();
  if (lang === 'id') return (
    <Shell title="Ketentuan Penggunaan Pegaway" lang={lang} setLang={setLang}>
      <p>Pegaway disediakan oleh <b>Valeris Studio</b> untuk perusahaan dan usaha ("Perusahaan") beserta karyawannya. Dengan mendaftarkan Perusahaan atau memakai aplikasi Pegaway, Anda menyetujui ketentuan berikut.</p>

      <h2>Untuk Perusahaan (owner dan admin)</h2>
      <ul>
        <li><b>Pendaftaran.</b> Akun Perusahaan dibuat dengan kode undangan dari Valeris Studio. Orang yang mendaftar menjadi owner dan bertindak atas nama Perusahaan.</li>
        <li><b>Paket.</b> Paket gratis dibatasi jumlah akun karyawannya (owner tidak dihitung) dan ditujukan untuk mencoba layanan. Batas dan harga paket berbayar disepakati terpisah dengan Valeris Studio.</li>
        <li><b>Tanggung jawab atas data karyawan.</b> Perusahaan memberi tahu karyawannya bahwa absensi memakai selfie dan lokasi, memastikan dasar hukum pemrosesan data sesuai UU Pelindungan Data Pribadi, dan hanya memakai data untuk keperluan kepegawaian yang sah.</li>
        <li><b>Pengaturan.</b> Jadwal kerja, lokasi kerja, jenis cuti, hari libur, dan periode gaji diatur oleh Perusahaan. Hasil rekap mengikuti pengaturan tersebut; Perusahaan memeriksa rekap sebelum dipakai untuk penggajian.</li>
        <li><b>Akun admin.</b> Owner bertanggung jawab atas siapa saja yang diberi akses admin dan menjaga kerahasiaan kata sandi.</li>
        <li><b>Berhenti.</b> Perusahaan dapat berhenti kapan saja dan meminta ekspor serta penghapusan data. Kami dapat menangguhkan akun yang melanggar ketentuan ini atau dipakai untuk tujuan yang melanggar hukum.</li>
      </ul>

      <h2>Untuk karyawan</h2>
      <ul>
        <li>Akun dibuat oleh admin Perusahaan dan hanya untuk Anda pribadi. Jangan membagikan kata sandi atau membiarkan orang lain absen atas nama Anda.</li>
        <li>Segera ganti kata sandi sementara melalui Account › Change password.</li>
        <li>Setiap absen harus dilakukan sendiri, dengan selfie asli dan lokasi sebenarnya. Dilarang memakai aplikasi lokasi palsu, foto orang lain, atau cara lain untuk mengakali sistem. Percobaan seperti ini dicatat dan dapat ditindaklanjuti Perusahaan sesuai peraturannya.</li>
        <li>Waktu absen yang berlaku adalah waktu server, bukan jam di perangkat.</li>
        <li>Manual Clock In, absen di luar lokasi, lembur, cuti, dan reimbursement berlaku setelah disetujui admin Perusahaan. Informasi dan lampiran yang dikirim harus benar.</li>
        <li>Pertanyaan tentang jadwal, gaji, atau keputusan persetujuan diajukan ke Perusahaan Anda, bukan ke Valeris Studio.</li>
      </ul>

      <h2>Ketersediaan dan batas tanggung jawab</h2>
      <p>Kami berusaha agar Pegaway selalu tersedia, tetapi gangguan jaringan, gangguan penyedia layanan, atau pemeliharaan bisa terjadi. Jika tidak bisa absen karena gangguan, gunakan Manual Clock In atau hubungi admin Perusahaan. Pegaway adalah alat bantu pencatatan; keputusan kepegawaian dan penggajian tetap menjadi tanggung jawab Perusahaan. Sejauh diizinkan hukum, Valeris Studio tidak bertanggung jawab atas kerugian tidak langsung yang timbul dari pemakaian layanan.</p>

      <h2>Privasi</h2>
      <p>Pemrosesan data pribadi diatur dalam <Link to="/privacy?lang=id">Kebijakan Privasi</Link>.</p>

      <h2>Perubahan dan kontak</h2>
      <p>Ketentuan ini dapat diperbarui; versi terbaru selalu ada di halaman ini dan perubahan penting diberitahukan kepada owner Perusahaan. Ketentuan ini tunduk pada hukum Republik Indonesia. Pertanyaan: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
  return (
    <Shell title="Pegaway Terms of Use" lang={lang} setLang={setLang}>
      <p>Pegaway is provided by <b>Valeris Studio</b> to companies and businesses ("the Company") and their employees. By registering a Company or using the Pegaway app, you agree to these terms.</p>

      <h2>For Companies (owners and admins)</h2>
      <ul>
        <li><b>Sign-up.</b> A Company account is created with an invitation code from Valeris Studio. The person who signs up becomes the owner and acts on behalf of the Company.</li>
        <li><b>Plans.</b> The free plan is limited in employee accounts (the owner is not counted) and is meant for trying the service. Limits and prices of paid plans are agreed separately with Valeris Studio.</li>
        <li><b>Responsibility for employee data.</b> The Company tells its employees that attendance uses selfies and location, ensures a lawful basis for processing under the Personal Data Protection Law, and uses the data only for legitimate employment purposes.</li>
        <li><b>Settings.</b> Work schedules, work locations, leave types, holidays and the payroll period are set by the Company. Recaps follow these settings; the Company checks recaps before using them for payroll.</li>
        <li><b>Admin accounts.</b> The owner is responsible for who receives admin access and for keeping passwords confidential.</li>
        <li><b>Leaving.</b> The Company can stop at any time and request an export and deletion of its data. We may suspend accounts that breach these terms or are used for unlawful purposes.</li>
      </ul>

      <h2>For employees</h2>
      <ul>
        <li>Your account is created by your Company's admin and is personal. Do not share your password or let anyone record attendance for you.</li>
        <li>Change the temporary password right away in Account › Change password.</li>
        <li>Record every action yourself, with a real selfie and your real location. Fake-location apps, someone else's photo or any other way of tricking the system are not allowed. Such attempts are logged and may be followed up by your Company under its rules.</li>
        <li>The server's time is the official attendance time, not your phone's clock.</li>
        <li>Manual Clock In, outside-location actions, overtime, leave and reimbursements take effect once a Company admin approves them. Information and attachments you send must be accurate.</li>
        <li>Questions about schedules, pay or approval decisions go to your Company, not to Valeris Studio.</li>
      </ul>

      <h2>Availability and liability</h2>
      <p>We aim to keep Pegaway available, but network problems, provider outages or maintenance can happen. If you cannot record attendance because of an outage, use Manual Clock In or contact your Company admin. Pegaway is a record-keeping tool; employment and payroll decisions remain the Company's responsibility. To the extent permitted by law, Valeris Studio is not liable for indirect losses arising from use of the service.</p>

      <h2>Privacy</h2>
      <p>How personal data is processed is described in the <Link to="/privacy?lang=en">Privacy policy</Link>.</p>

      <h2>Changes and contact</h2>
      <p>These terms may be updated; the latest version is always on this page and important changes are announced to Company owners. These terms are governed by the laws of the Republic of Indonesia. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> · Valeris Studio.</p>
    </Shell>
  );
}
