var T = {
  tr: { list: 'Zikirler', stats: 'İstatistik', settings: 'Ayarlar', today: 'Bugün', week: 'Hafta', total: 'Toplam', target: 'Hedef',
    reset: 'Sıfırla', resetSure: 'Emin misin? Tekrar dokun', undo: 'Geri al', none: 'Hedefsiz', tapHaptic: 'Dokunuşta titreşim',
    milestoneHaptic: 'Durakta titreşim', swipeNav: 'Kaydırarak geçiş', synced: 'Telefona gönderilecek', done: 'Tamam' },
  en: { list: 'Dhikrs', stats: 'Stats', settings: 'Settings', today: 'Today', week: 'Week', total: 'Total', target: 'Target',
    reset: 'Reset', resetSure: 'Sure? Tap again', undo: 'Undo', none: 'No target', tapHaptic: 'Vibrate on tap',
    milestoneHaptic: 'Vibrate at stops', swipeNav: 'Swipe between pages', synced: 'Waiting for phone', done: 'Done' }
};
export default function t(lang) { return T[lang] || T.tr; }
