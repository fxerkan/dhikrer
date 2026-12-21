var T = {
  tr: { list: 'Zikirler', stats: 'İstatistik', settings: 'Ayarlar', today: 'Bugün', week: 'Hafta', total: 'Toplam', target: 'Hedef',
    reset: 'Sıfırla', resetSure: 'Emin misin? Tekrar dokun', undo: 'Geri al', none: 'Hedefsiz', tapHaptic: 'Dokunuşta titreşim',
    milestoneHaptic: 'Durakta titreşim', swipeNav: 'Kaydırarak geçiş', synced: 'Telefona gönderilecek', done: 'Tamam' },
  en: { list: 'Dhikrs', stats: 'Stats', settings: 'Settings', today: 'Today', week: 'Week', total: 'Total', target: 'Target',
    reset: 'Reset', resetSure: 'Sure? Tap again', undo: 'Undo', none: 'No target', tapHaptic: 'Vibrate on tap',
    milestoneHaptic: 'Vibrate at stops', swipeNav: 'Swipe between pages', synced: 'Waiting for phone', done: 'Done' },
  ar: { list: 'الأذكار', stats: 'الإحصاءات', settings: 'الإعدادات', today: 'اليوم', week: 'الأسبوع', total: 'المجموع', target: 'الهدف',
    reset: 'تصفير', resetSure: 'متأكد؟ المس مرة أخرى', undo: 'تراجع', none: 'بلا هدف', tapHaptic: 'اهتزاز عند اللمس',
    milestoneHaptic: 'اهتزاز عند المحطات', swipeNav: 'التنقل بالسحب', synced: 'بانتظار الهاتف', done: 'تم' },
  id: { list: 'Zikir', stats: 'Statistik', settings: 'Pengaturan', today: 'Hari ini', week: 'Minggu', total: 'Total', target: 'Target',
    reset: 'Atur ulang', resetSure: 'Yakin? Ketuk lagi', undo: 'Batalkan', none: 'Tanpa target', tapHaptic: 'Getar saat ketuk',
    milestoneHaptic: 'Getar di titik henti', swipeNav: 'Geser antar halaman', synced: 'Menunggu ponsel', done: 'Selesai' },
  hi: { list: 'ज़िक्र', stats: 'आँकड़े', settings: 'सेटिंग्स', today: 'आज', week: 'सप्ताह', total: 'कुल', target: 'लक्ष्य',
    reset: 'रीसेट', resetSure: 'पक्का? फिर टैप करें', undo: 'पूर्ववत', none: 'कोई लक्ष्य नहीं', tapHaptic: 'टैप पर कंपन',
    milestoneHaptic: 'पड़ाव पर कंपन', swipeNav: 'स्वाइप से पेज बदलें', synced: 'फ़ोन की प्रतीक्षा', done: 'हो गया' },
  zh: { list: '赞念', stats: '统计', settings: '设置', today: '今天', week: '本周', total: '总计', target: '目标',
    reset: '重置', resetSure: '确定？再点一次', undo: '撤销', none: '无目标', tapHaptic: '点按振动',
    milestoneHaptic: '节点振动', swipeNav: '滑动切换页面', synced: '等待手机', done: '完成' }
};
export default function t(lang) { return T[lang] || T.tr; }
