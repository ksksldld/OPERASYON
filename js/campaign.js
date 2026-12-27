/* Askeri operasyonlar: 4. bölümden itibaren. Her bölüm numarasına göre üretilir, 100'den sonra sonsuz devam eder. */
const BIOMES = ['col', 'kar', 'orman', 'liman', 'harabe'];
const PLACES = {
  col: ['Kurak Vadi', 'Sınır Köyü', 'Kum Kapı', 'Akrep Yuvası'], kar: ['Karlı Geçit', 'Ayaz Tepe', 'Buz Vadisi', 'Beyaz Karakol'],
  orman: ['Sisli Orman', 'Çam Sırtı', 'Kör Dere', 'Yeşil Tuzak'], liman: ['Eski Liman', 'Konteyner Sahası', 'Kara Rıhtım', 'Tersane'],
  harabe: ['Yıkık Şehir', 'Sessiz Mahalle', 'Kül Meydanı', 'Harap Çarşı'],
};
const TYPES = ['temizle', 'rehine', 'istihbarat', 'bomba', 'savun', 'hvt'];
const TIMES = ['gunduz', 'aksam', 'gece'];
const NAMES = ['Kasap', 'Çakal', 'Engerek', 'Demirci', 'Gölge', 'Sırtlan', 'Kobra', 'Hayalet'];

const OBJ = {
  temizle: 'Bölgeyi teröristlerden temizle',
  rehine: 'Teröristleri indir, rehineyi kurtar',
  istihbarat: 'Bölgeyi temizle, 3 istihbaratı topla',
  bomba: 'Bölgeyi temizle, bombayı imha et',
  savun: 'Mevzini savun',
  hvt: 'Hedefteki elebaşını etkisiz hale getir',
};
const BRIEF = {
  temizle: p => `${p} bölgesinde silahlı bir grup tespit edildi. Sivil yok. Temizleyin.`,
  rehine: p => `${p} bölgesinde bir sivil rehin tutuluyor. Onu sağ çıkaracağız.`,
  istihbarat: p => `${p} bölgesinde Kara Akrep'in planları var. Üç dosyayı da alın.`,
  bomba: p => `${p} bölgesine bomba kurmuşlar. Koruyanları indirin, düzeneği imha edin.`,
  savun: p => `${p} mevzimize saldırı geliyor. Dalgalar bitene kadar dayanın.`,
  hvt: p => `${p} bölgesinde Kara Akrep'in elebaşlarından biri saklanıyor. Kaçmasın.`,
};
const STORY = {
  4: [['demir', 'Aras, kardeşini tek başına kurtardın. Korkut\'un silahları Kara Akrep terör örgütünden geliyormuş.'], ['aras', 'Emir bir daha korkmasın istiyorum. Orduya yazıldım, komutanım.'], ['demir', 'O zaman üniformanı giy. Kartal Timi\'ne hoş geldin. Bu daha başlangıç.']],
  10: [['demir', 'On bölümdür sahadasın. Artık timin gözü sende, Çavuş Aras.'], ['aras', 'Arkamdakiler sağ döndüğü sürece sorun yok.']],
  25: [['demir', 'Kara Akrep senin adını konuşuyor. Kartal diyorlar sana.'], ['aras', 'Konuşsunlar. Geldiğimi duysunlar.']],
  20: [['demir', 'Aras, artık Teğmensin. Ama timin başında hâlâ Yüzbaşı Yusuf var. Emrinden çıkma.'], ['aras', 'Emredersiniz komutanım.']],
  60: [['demir', 'Aras, bugünden itibaren Yüzbaşısın. Tim artık senin. Emirleri sen vereceksin.'], ['aras', 'Sağ olun komutanım. Kimseyi geride bırakmayacağım.']],
  50: [['zeynep', 'Aras, yarı yoldayız. Örgütün patronunun sesini ilk kez yakaladım.'], ['aras', 'Kaydet Zeynep. O sesi bir gün yüz yüze duyacağım.']],
  75: [['emir', 'Abi, haberlerde sizi gördüm. Dikkatli ol, olur mu?'], ['aras', 'Söz. Eve döneceğim.']],
  100: [['demir', 'Bu son operasyon. Akrep\'in başı orada. Bütün tim seninle.'], ['aras', 'O gece bir sokakta başladı. Burada bitiyor.']],
};

export const CAPTAIN = 60; // bu bölümden itibaren yüzbaşı: emirleri sen verirsin
export const rank = n => n >= CAPTAIN ? 'YÜZBAŞI' : n >= 35 ? 'ÜSTEĞMEN' : n >= 20 ? 'TEĞMEN' : n >= 10 ? 'ÇAVUŞ' : 'ER';

export function mission(n) {
  const raid = n % 2 === 1; // bir dışarıda, bir kapalı binada
  let type = n === 4 ? 'temizle' : n === 100 || n % 10 === 0 ? 'hvt' : TYPES[(n - 4) % 5];
  if (raid && type === 'savun') type = 'temizle';
  const op = (n - 4) >> 1; // dış operasyon sırası: her seferinde farklı arazi
  const biome = BIOMES[op % BIOMES.length], time = TIMES[(op + (op / 5 | 0)) % TIMES.length];
  const place = PLACES[biome][(op / 5 | 0) % 4];
  const theme = raid ? 'ic' : 'dis';
  const plan = ['koridor', 'daire', 'depo', 'ofis'][((n - 5) >> 1) % 4];
  const building = { koridor: 'EV BASKINI', daire: 'APARTMAN BASKINI', depo: 'DEPO BASKINI', ofis: 'OFİS BASKINI' }[plan];
  const boss = type === 'hvt' ? (n >= 100 ? 'AKREP' : NAMES[(n / 10 | 0) % NAMES.length]) : null;
  return {
    mission: true, n, type, theme, biome, time, plan, boss,
    title: n <= 100 ? `BÖLÜM ${n} / 100 — ${raid ? building : place.toLocaleUpperCase('tr')}` : `SONSUZ OPERASYON ${n} — ${place.toLocaleUpperCase('tr')}`,
    obj: OBJ[type],
    intro: STORY[n] || [['demir', raid ? 'Hedef kapalı bir bina. Kapıda dizilin. Nasıl gireceğinize sen karar ver: tekme, patlayıcı ya da sessiz giriş.' : BRIEF[type](place)], ['aras', ['Anlaşıldı komutanım.', 'Tim, peşimden.', 'Gidelim beyler.', 'Giriyoruz.'][n % 4]]],
    count: type === 'savun' ? 0 : 16 + Math.min(32, Math.floor((n - 4) / 3)),
    waves: type === 'savun' ? Math.min(6, 3 + Math.floor(n / 30)) : 0,
    waveSize: 7 + Math.min(8, Math.floor(n / 12)),
    hp: 100 + Math.min(70, (n - 4) * .7),
    aim: 1 + Math.min(.55, (n - 4) / 180),
  };
}
