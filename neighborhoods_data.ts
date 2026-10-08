import { cleanTextForLocationMatch } from './locations_data';
import { Lang } from './types';

export interface NeighborhoodItem {
  tr: string;
  ar: string;
  en?: string;
  native?: string;
}

/**
 * Returns the correct display name for a neighborhood based on country and language.
 * For Turkey (TR), it always returns the official native Turkish neighborhood name (e.g., "Çamlıbel Mah.")
 * without Arabic transliterations.
 */
export function getNeighborhoodDisplayName(
  neighborhood: NeighborhoodItem | { tr: string; ar: string; en?: string; native?: string },
  countryCode: string = 'TR',
  lang: Lang = 'ar'
): string {
  if (!neighborhood) return '';
  if (countryCode === 'TR' || !countryCode) {
    return neighborhood.tr; // Native Turkish
  }
  const arabCountries = ['SA', 'AE', 'SY', 'IQ', 'EG', 'KW', 'QA', 'JO', 'LB'];
  if (arabCountries.includes(countryCode)) {
    return lang === 'ar' ? (neighborhood.ar || neighborhood.tr) : (neighborhood.tr || neighborhood.ar);
  }
  if (countryCode === 'RU') {
    return neighborhood.native || neighborhood.en || neighborhood.tr || neighborhood.ar;
  }
  return neighborhood.native || neighborhood.en || neighborhood.tr || neighborhood.ar;
}

// 🇹🇷 Real Turkish Neighborhoods Dictionary for major districts (Pure official Turkish administrative names)
export const TURKEY_NEIGHBORHOODS: Record<string, Record<string, NeighborhoodItem[]>> = {
  'Mersin': {
    'Toroslar': [
      { tr: 'Demirtaş Mah.', ar: 'Demirtaş Mah.' },
      { tr: 'Çavuşlu Mah.', ar: 'Çavuşlu Mah.' },
      { tr: 'Alsancak Mah.', ar: 'Alsancak Mah.' },
      { tr: 'Akbelen Mah.', ar: 'Akbelen Mah.' },
      { tr: 'Güneykent Mah.', ar: 'Güneykent Mah.' },
      { tr: 'Korukent Mah.', ar: 'Korukent Mah.' },
      { tr: 'Portakal Mah.', ar: 'Portakal Mah.' },
      { tr: 'Tozkoparan Mah.', ar: 'Tozkoparan Mah.' },
      { tr: 'Yusuf Kılıç Mah.', ar: 'Yusuf Kılıç Mah.' },
      { tr: 'Sağlık Mah.', ar: 'Sağlık Mah.' },
      { tr: 'H. Okan Merzeci Mah.', ar: 'H. Okan Merzeci Mah.' },
      { tr: 'Turunçlu Mah.', ar: 'Turunçlu Mah.' },
      { tr: 'Mithat Toroğlu Mah.', ar: 'Mithat Toroğlu Mah.' },
      { tr: 'Selçuklar Mah.', ar: 'Selçuklar Mah.' },
      { tr: 'Halkkent Mah.', ar: 'Halkkent Mah.' },
      { tr: 'Arpaçsakarlar Mah.', ar: 'Arpaçsakarlar Mah.' },
      { tr: 'Gözne Mah.', ar: 'Gözne Mah.' },
      { tr: 'Ayvagediği Mah.', ar: 'Ayvagediği Mah.' },
      { tr: 'Yalınayak Mah.', ar: 'Yalınayak Mah.' },
      { tr: 'Kurdali Mah.', ar: 'Kurdali Mah.' }
    ],
    'Akdeniz': [
      { tr: 'Çamlıbel Mah.', ar: 'Çamlıbel Mah.' },
      { tr: 'Mesudiye Mah.', ar: 'Mesudiye Mah.' },
      { tr: 'Nusratiye Mah.', ar: 'Nusratiye Mah.' },
      { tr: 'Kiremithane Mah.', ar: 'Kiremithane Mah.' },
      { tr: 'Mahmudiye Mah.', ar: 'Mahmudiye Mah.' },
      { tr: 'Siteler Mah.', ar: 'Siteler Mah.' },
      { tr: 'Üçocak Mah.', ar: 'Üçocak Mah.' },
      { tr: 'Şevket Sümer Mah.', ar: 'Şevket Sümer Mah.' },
      { tr: 'Güneş Mah.', ar: 'Güneş Mah.' },
      { tr: 'Hal Mah.', ar: 'Hal Mah.' },
      { tr: 'Karaduvar Mah.', ar: 'Karaduvar Mah.' },
      { tr: 'Kazanlı Mah.', ar: 'Kazanlı Mah.' },
      { tr: 'Huzurkent Mah.', ar: 'Huzurkent Mah.' },
      { tr: 'Barış Mah.', ar: 'Barış Mah.' },
      { tr: 'Hamidiye Mah.', ar: 'Hamidiye Mah.' },
      { tr: 'İhsaniye Mah.', ar: 'İhsaniye Mah.' }
    ],
    'Yenişehir': [
      { tr: 'Güvenevler Mah.', ar: 'Güvenevler Mah.' },
      { tr: 'Barbaros Mah.', ar: 'Barbaros Mah.' },
      { tr: 'Bahçelievler Mah.', ar: 'Bahçelievler Mah.' },
      { tr: 'Pozcu (Cumhuriyet Mah.)', ar: 'Pozcu (Cumhuriyet Mah.)' },
      { tr: 'Aydınlıkevler Mah.', ar: 'Aydınlıkevler Mah.' },
      { tr: 'Çiftlikköy Mah.', ar: 'Çiftlikköy Mah.' },
      { tr: 'Menteş Mah.', ar: 'Menteş Mah.' },
      { tr: 'Pirireis Mah.', ar: 'Pirireis Mah.' },
      { tr: 'Gazi Mah.', ar: 'Gazi Mah.' },
      { tr: 'Eğriçam Mah.', ar: 'Eğriçam Mah.' },
      { tr: 'Fuatmorel Mah.', ar: 'Fuatmorel Mah.' },
      { tr: 'Limonluk Mah.', ar: 'Limonluk Mah.' },
      { tr: 'Kocavilayet Mah.', ar: 'Kocavilayet Mah.' }
    ],
    'Mezitli': [
      { tr: 'Viranşehir Mah.', ar: 'Viranşehir Mah.' },
      { tr: 'Tece Mah.', ar: 'Tece Mah.' },
      { tr: 'Davultepe Mah.', ar: 'Davultepe Mah.' },
      { tr: 'Fatih Mah.', ar: 'Fatih Mah.' },
      { tr: 'Deniz Mah.', ar: 'Deniz Mah.' },
      { tr: 'Akdeniz Mah.', ar: 'Akdeniz Mah.' },
      { tr: 'Merkez Mah.', ar: 'Merkez Mah.' },
      { tr: 'Menderes Mah.', ar: 'Menderes Mah.' },
      { tr: 'Kuyuluk Mah.', ar: 'Kuyuluk Mah.' },
      { tr: 'Atatürk Mah.', ar: 'Atatürk Mah.' }
    ],
    'Tarsus': [
      { tr: 'Şehitishak Mah.', ar: 'Şehitishak Mah.' },
      { tr: 'Kırklarsırtı Mah.', ar: 'Kırklarsırtı Mah.' },
      { tr: 'Merkez Mah.', ar: 'Merkez Mah.' },
      { tr: 'Bağlar Mah.', ar: 'Bağlar Mah.' },
      { tr: 'Gaziler Mah.', ar: 'Gaziler Mah.' },
      { tr: 'Öğretmenler Mah.', ar: 'Öğretmenler Mah.' },
      { tr: 'Anıt Mah.', ar: 'Anıt Mah.' },
      { tr: 'Fevzi Çakmak Mah.', ar: 'Fevzi Çakmak Mah.' },
      { tr: 'Ergenekon Mah.', ar: 'Ergenekon Mah.' }
    ],
    'Erdemli': [
      { tr: 'Kızkalesi Mah.', ar: 'Kızkalesi Mah.' },
      { tr: 'Merkez Mah.', ar: 'Merkez Mah.' },
      { tr: 'Kargıpınarı Mah.', ar: 'Kargıpınarı Mah.' },
      { tr: 'Çeşmeli Mah.', ar: 'Çeşmeli Mah.' },
      { tr: 'Tömük Mah.', ar: 'Tömük Mah.' },
      { tr: 'Limonlu Mah.', ar: 'Limonlu Mah.' },
      { tr: 'Kocahasanlı Mah.', ar: 'Kocahasanlı Mah.' },
      { tr: 'Arpaçbahşiş Mah.', ar: 'Arpaçbahşiş Mah.' }
    ],
    'Silifke': [
      { tr: 'Taşucu Mah.', ar: 'Taşucu Mah.' },
      { tr: 'Gazi Mah.', ar: 'Gazi Mah.' },
      { tr: 'Göksu Mah.', ar: 'Göksu Mah.' },
      { tr: 'Mukaddem Mah.', ar: 'Mukaddem Mah.' },
      { tr: 'Sarıkaldırım Mah.', ar: 'Sarıkaldırım Mah.' },
      { tr: 'Atakent Mah.', ar: 'Atakent Mah.' }
    ]
  },
  'İstanbul': {
    'Fatih': [
      { tr: 'Akşemsettin Mah.', ar: 'Akşemsettin Mah.' },
      { tr: 'İskenderpaşa Mah.', ar: 'İskenderpaşa Mah.' },
      { tr: 'Balat Mah.', ar: 'Balat Mah.' },
      { tr: 'Kemalpaşa Mah.', ar: 'Kemalpaşa Mah.' },
      { tr: 'Seyyid Ömer Mah.', ar: 'Seyyid Ömer Mah.' },
      { tr: 'Molla Gürani Mah.', ar: 'Molla Gürani Mah.' },
      { tr: 'Haseki Sultan Mah.', ar: 'Haseki Sultan Mah.' },
      { tr: 'Topkapı Mah.', ar: 'Topkapı Mah.' },
      { tr: 'Dervişali Mah.', ar: 'Dervişali Mah.' },
      { tr: 'Silivrikapı Mah.', ar: 'Silivrikapı Mah.' },
      { tr: 'Yedikule Mah.', ar: 'Yedikule Mah.' },
      { tr: 'Kocamustafapaşa Mah.', ar: 'Kocamustafapaşa Mah.' },
      { tr: 'Cerrahpaşa Mah.', ar: 'Cerrahpaşa Mah.' },
      { tr: 'Aksaray Mah.', ar: 'Aksaray Mah.' },
      { tr: 'Eminönü Mah.', ar: 'Eminönü Mah.' },
      { tr: 'Beyazıt Mah.', ar: 'Beyazıt Mah.' },
      { tr: 'Süleymaniye Mah.', ar: 'Süleymaniye Mah.' },
      { tr: 'Zeyrek Mah.', ar: 'Zeyrek Mah.' }
    ],
    'Esenyurt': [
      { tr: 'Yeşilkent Mah.', ar: 'Yeşilkent Mah.' },
      { tr: 'Mehterçeşme Mah.', ar: 'Mehterçeşme Mah.' },
      { tr: 'Pınar Mah.', ar: 'Pınar Mah.' },
      { tr: 'Güzelyurt Mah.', ar: 'Güzelyurt Mah.' },
      { tr: 'Saadetdere Mah.', ar: 'Saadetdere Mah.' },
      { tr: 'Talatpaşa Mah.', ar: 'Talatpaşa Mah.' },
      { tr: 'İncirtepe Mah.', ar: 'İncirtepe Mah.' },
      { tr: 'Atatürk Mah.', ar: 'Atatürk Mah.' },
      { tr: 'Barbaros Hayrettin Paşa Mah.', ar: 'Barbaros Hayrettin Paşa Mah.' },
      { tr: 'Bağlarçeşme Mah.', ar: 'Bağlarçeşme Mah.' },
      { tr: 'Kıraç / İstiklal Mah.', ar: 'Kıraç / İstiklal Mah.' },
      { tr: 'Namık Kemal Mah.', ar: 'Namık Kemal Mah.' },
      { tr: 'Battalgazi Mah.', ar: 'Battalgazi Mah.' }
    ],
    'Başakşehir': [
      { tr: 'Bahçeşehir 1. Kısım Mah.', ar: 'Bahçeşehir 1. Kısım Mah.' },
      { tr: 'Bahçeşehir 2. Kısım Mah.', ar: 'Bahçeşehir 2. Kısım Mah.' },
      { tr: 'Başakşehir Mah. (1. & 2. Etap)', ar: 'Başakşehir Mah. (1. & 2. Etap)' },
      { tr: 'Başak Mah. (4. & 5. Etap)', ar: 'Başak Mah. (4. & 5. Etap)' },
      { tr: 'Kayabaşı Mah. / Kayaşehir', ar: 'Kayabaşı Mah. / Kayaşehir' },
      { tr: 'Ziya Gökalp Mah.', ar: 'Ziya Gökalp Mah.' },
      { tr: 'Güvercintepe Mah.', ar: 'Güvercintepe Mah.' },
      { tr: 'Şahintepe Mah.', ar: 'Şahintepe Mah.' },
      { tr: 'Altınşehir Mah.', ar: 'Altınşehir Mah.' }
    ],
    'Kadıköy': [
      { tr: 'Caferağa Mah. / Moda', ar: 'Caferağa Mah. / Moda' },
      { tr: 'Osmanağa Mah.', ar: 'Osmanağa Mah.' },
      { tr: 'Rasimpaşa Mah.', ar: 'Rasimpaşa Mah.' },
      { tr: 'Fenerbahçe Mah.', ar: 'Fenerbahçe Mah.' },
      { tr: 'Caddebostan Mah.', ar: 'Caddebostan Mah.' },
      { tr: 'Suadiye Mah.', ar: 'Suadiye Mah.' },
      { tr: 'Bostancı Mah.', ar: 'Bostancı Mah.' },
      { tr: 'Göztepe Mah.', ar: 'Göztepe Mah.' },
      { tr: 'Kozyatağı Mah.', ar: 'Kozyatağı Mah.' },
      { tr: 'Acıbadem Mah.', ar: 'Acıbadem Mah.' },
      { tr: 'Hasanpaşa Mah.', ar: 'Hasanpaşa Mah.' }
    ],
    'Şişli': [
      { tr: 'Mecidiyeköy Mah.', ar: 'Mecidiyeköy Mah.' },
      { tr: 'Fulya Mah.', ar: 'Fulya Mah.' },
      { tr: 'Teşvikiye Mah. / Nişantaşı', ar: 'Teşvikiye Mah. / Nişantaşı' },
      { tr: 'Halaskargazi Mah.', ar: 'Halaskargazi Mah.' },
      { tr: '19 Mayıs Mah.', ar: '19 Mayıs Mah.' },
      { tr: 'Gülbahar Mah.', ar: 'Gülbahar Mah.' },
      { tr: 'Esentepe Mah.', ar: 'Esentepe Mah.' },
      { tr: 'Kuştepe Mah.', ar: 'Kuştepe Mah.' },
      { tr: 'Feriköy Mah.', ar: 'Feriköy Mah.' }
    ],
    'Beylikdüzü': [
      { tr: 'Barış Mah.', ar: 'Barış Mah.' },
      { tr: 'Cumhuriyet Mah.', ar: 'Cumhuriyet Mah.' },
      { tr: 'Büyükşehir Mah.', ar: 'Büyükşehir Mah.' },
      { tr: 'Adnan Kahveci Mah.', ar: 'Adnan Kahveci Mah.' },
      { tr: 'Kavaklı Mah.', ar: 'Kavaklı Mah.' },
      { tr: 'Yakuplu Mah.', ar: 'Yakuplu Mah.' },
      { tr: 'Gürpınar Mah.', ar: 'Gürpınar Mah.' },
      { tr: 'Sahil Mah.', ar: 'Sahil Mah.' },
      { tr: 'Dereağzı Mah.', ar: 'Dereağzı Mah.' }
    ],
    'Zeytinburnu': [
      { tr: 'Seyitnizam Mah.', ar: 'Seyitnizam Mah.' },
      { tr: 'Nuripaşa Mah.', ar: 'Nuripaşa Mah.' },
      { tr: 'Telsiz Mah.', ar: 'Telsiz Mah.' },
      { tr: 'Sümer Mah.', ar: 'Sümer Mah.' },
      { tr: 'Beştelsiz Mah.', ar: 'Beştelsiz Mah.' },
      { tr: 'Gökalp Mah.', ar: 'Gökalp Mah.' },
      { tr: 'Kazlıçeşme Mah.', ar: 'Kazlıçeşme Mah.' },
      { tr: 'Veliefendi Mah.', ar: 'Veliefendi Mah.' }
    ],
    'Avcılar': [
      { tr: 'Merkez Mah.', ar: 'Merkez Mah.' },
      { tr: 'Ambarlı Mah.', ar: 'Ambarlı Mah.' },
      { tr: 'Cihangir Mah.', ar: 'Cihangir Mah.' },
      { tr: 'Mustafa Kemal Paşa Mah.', ar: 'Mustafa Kemal Paşa Mah.' },
      { tr: 'Denizköşkler Mah.', ar: 'Denizköşkler Mah.' },
      { tr: 'Gümüşpala Mah.', ar: 'Gümüşpala Mah.' },
      { tr: 'Tahtakale Mah. / Ispartakule', ar: 'Tahtakale Mah. / Ispartakule' },
      { tr: 'Firuzköy Mah.', ar: 'Firuzköy Mah.' }
    ],
    'Bağcılar': [
      { tr: 'Güneşli Mah.', ar: 'Güneşli Mah.' },
      { tr: 'Hürriyet Mah.', ar: 'Hürriyet Mah.' },
      { tr: 'Bağlar Mah.', ar: 'Bağlar Mah.' },
      { tr: 'Fevzi Çakmak Mah.', ar: 'Fevzi Çakmak Mah.' },
      { tr: '15 Temmuz Mah.', ar: '15 Temmuz Mah.' },
      { tr: 'Kirazlı Mah.', ar: 'Kirazlı Mah.' },
      { tr: 'Mahmutbey Mah.', ar: 'Mahmutbey Mah.' }
    ]
  },
  'Hatay': {
    'Antakya': [
      { tr: 'Cebrail Mah.', ar: 'Cebrail Mah.' },
      { tr: 'Odabaşı Mah.', ar: 'Odabaşı Mah.' },
      { tr: 'Saraykent Mah.', ar: 'Saraykent Mah.' },
      { tr: 'Akasya Mah.', ar: 'Akasya Mah.' },
      { tr: 'Akevler Mah.', ar: 'Akevler Mah.' },
      { tr: 'Güzelburç Mah.', ar: 'Güzelburç Mah.' },
      { tr: 'Harbiye Mah.', ar: 'Harbiye Mah.' },
      { tr: 'Kışlasaray Mah.', ar: 'Kışlasaray Mah.' },
      { tr: 'Ürgenpaşa Mah.', ar: 'Ürgenpaşa Mah.' },
      { tr: 'Esentepe Mah.', ar: 'Esentepe Mah.' }
    ],
    'İskenderun': [
      { tr: 'Çay Mah.', ar: 'Çay Mah.' },
      { tr: 'Mustafa Kemal Mah.', ar: 'Mustafa Kemal Mah.' },
      { tr: 'Dumlupınar Mah.', ar: 'Dumlupınar Mah.' },
      { tr: 'Karaağaç Mah.', ar: 'Karaağaç Mah.' },
      { tr: 'Savaş Mah.', ar: 'Savaş Mah.' },
      { tr: 'Pınarbaşı Mah.', ar: 'Pınarbaşı Mah.' },
      { tr: 'Muradiye Mah.', ar: 'Muradiye Mah.' }
    ],
    'Reyhanlı': [
      { tr: 'Yenişehir Mah.', ar: 'Yenişehir Mah.' },
      { tr: 'Bağlar Mah.', ar: 'Bağlar Mah.' },
      { tr: 'Mustafa Kemal Mah.', ar: 'Mustafa Kemal Mah.' },
      { tr: 'Cüdeyde Mah.', ar: 'Cüdeyde Mah.' },
      { tr: 'Bayır Mah.', ar: 'Bayır Mah.' }
    ]
  },
  'Gaziantep': {
    'Şahinbey': [
      { tr: 'Karataş Mah.', ar: 'Karataş Mah.' },
      { tr: 'Yeditepe Mah.', ar: 'Yeditepe Mah.' },
      { tr: 'Binevler Mah.', ar: 'Binevler Mah.' },
      { tr: 'Düztepe Mah.', ar: 'Düztepe Mah.' },
      { tr: 'Güneykent Mah.', ar: 'Güneykent Mah.' },
      { tr: 'Akkent Mah.', ar: 'Akkent Mah.' },
      { tr: 'Mavikent Mah.', ar: 'Mavikent Mah.' },
      { tr: 'Şahintepe Mah.', ar: 'Şahintepe Mah.' }
    ],
    'Şehitkamil': [
      { tr: 'Batıkent Mah.', ar: 'Batıkent Mah.' },
      { tr: 'İbrahimli Mah.', ar: 'İbrahimli Mah.' },
      { tr: 'Gazikent Mah.', ar: 'Gazikent Mah.' },
      { tr: 'Emek Mah.', ar: 'Emek Mah.' },
      { tr: 'Değirmiçem Mah.', ar: 'Değirmiçem Mah.' },
      { tr: 'Seyrantepe Mah.', ar: 'Seyrantepe Mah.' },
      { tr: 'Merveşehir Mah.', ar: 'Merveşehir Mah.' }
    ]
  },
  'Ankara': {
    'Çankaya': [
      { tr: 'Kızılay Mah.', ar: 'Kızılay Mah.' },
      { tr: 'Kavaklıdere Mah.', ar: 'Kavaklıdere Mah.' },
      { tr: 'Bahçelievler Mah.', ar: 'Bahçelievler Mah.' },
      { tr: 'Çayyolu Mah.', ar: 'Çayyolu Mah.' },
      { tr: 'Ümitköy Mah.', ar: 'Ümitköy Mah.' },
      { tr: 'Ayrancı Mah.', ar: 'Ayrancı Mah.' },
      { tr: 'Dikmen Mah.', ar: 'Dikmen Mah.' },
      { tr: 'Gaziosmanpaşa Mah.', ar: 'Gaziosmanpaşa Mah.' }
    ],
    'Keçiören': [
      { tr: 'Etlik Mah.', ar: 'Etlik Mah.' },
      { tr: 'Ayvalı Mah.', ar: 'Ayvalı Mah.' },
      { tr: 'Kalaba Mah.', ar: 'Kalaba Mah.' },
      { tr: 'Esertepe Mah.', ar: 'Esertepe Mah.' },
      { tr: 'Ufuktepe Mah.', ar: 'Ufuktepe Mah.' }
    ],
    'Yenimahalle': [
      { tr: 'Batıkent Mah.', ar: 'Batıkent Mah.' },
      { tr: 'Demetevler Mah.', ar: 'Demetevler Mah.' },
      { tr: 'Ergazi Mah.', ar: 'Ergazi Mah.' },
      { tr: 'Şentepe Mah.', ar: 'Şentepe Mah.' }
    ]
  }
};

/**
 * Universal Neighborhood Resolver:
 * Returns realistic, cascading neighborhoods for Turkey and all supported countries.
 */
export function getNeighborhoodsForDistrict(
  cityName: string,
  districtName: string,
  countryCode: string = 'TR',
  _lang: Lang = 'ar'
): NeighborhoodItem[] {
  if (!districtName) return [];

  const rawCity = (cityName || '').trim();
  const rawDist = (districtName || '').trim();
  const cleanCity = cleanTextForLocationMatch(rawCity);
  const cleanDist = cleanTextForLocationMatch(rawDist);

  // 1. Check exact Turkey dictionary
  if (countryCode === 'TR' || !countryCode) {
    // Try finding matching city key
    for (const [cName, dists] of Object.entries(TURKEY_NEIGHBORHOODS)) {
      const cClean = cleanTextForLocationMatch(cName);
      const isCityMatch = 
        cClean === cleanCity || 
        cClean.includes(cleanCity) || 
        cleanCity.includes(cClean) ||
        (cleanCity === 'icel' && cClean === 'mersin') ||
        (cleanCity === 'mersin' && cClean === 'icel') ||
        (cleanCity.includes('مرسين') && cClean === 'mersin') ||
        (cleanCity.includes('اسطنبول') && cClean === 'istanbul') ||
        (cleanCity.includes('أنقرة') && cClean === 'ankara') ||
        (cleanCity.includes('غازي') && cClean === 'gaziantep');

      if (isCityMatch) {
        for (const [dName, neighs] of Object.entries(dists)) {
          const dClean = cleanTextForLocationMatch(dName);
          const isDistMatch = 
            dClean === cleanDist ||
            dClean.includes(cleanDist) ||
            cleanDist.includes(dClean) ||
            rawDist.toLowerCase().includes(dName.toLowerCase()) ||
            dName.toLowerCase().includes(rawDist.toLowerCase());

          if (isDistMatch) {
            return neighs;
          }
        }
      }
    }

    // Default Turkish district neighborhoods generator for any district in Turkey (clean Turkish)
    return [
      { tr: 'Merkez Mah.', ar: 'Merkez Mah.' },
      { tr: 'Cumhuriyet Mah.', ar: 'Cumhuriyet Mah.' },
      { tr: 'Atatürk Mah.', ar: 'Atatürk Mah.' },
      { tr: 'Fatih Mah.', ar: 'Fatih Mah.' },
      { tr: 'Yeni Mah.', ar: 'Yeni Mah.' },
      { tr: 'Hürriyet Mah.', ar: 'Hürriyet Mah.' },
      { tr: 'İstiklal Mah.', ar: 'İstiklal Mah.' },
      { tr: 'Barış Mah.', ar: 'Barış Mah.' },
      { tr: 'Yeşil Mah.', ar: 'Yeşil Mah.' },
      { tr: 'Gazi Mah.', ar: 'Gazi Mah.' },
      { tr: 'Sanayi Mah.', ar: 'Sanayi Mah.' },
      { tr: 'Bahçelievler Mah.', ar: 'Bahçelievler Mah.' }
    ];
  }

  // 2. Arab Countries (Syria, Saudi, UAE, Egypt, Iraq, etc.)
  const arabCountries = ['SY', 'SA', 'AE', 'EG', 'IQ', 'KW', 'QA', 'JO', 'LB'];
  if (arabCountries.includes(countryCode)) {
    return [
      { tr: `${cleanDist} - Merkez`, ar: `وسط ${cleanDist} (المركز الرئيسي)` },
      { tr: `${cleanDist} - Şimal`, ar: `حي شمال ${cleanDist}` },
      { tr: `${cleanDist} - Cenub`, ar: `حي جنوب ${cleanDist}` },
      { tr: `${cleanDist} - Şark`, ar: `حي شرق ${cleanDist}` },
      { tr: `${cleanDist} - Garb`, ar: `حي غرب ${cleanDist}` },
      { tr: `${cleanDist} - Ticari Bölge`, ar: `المنطقة التجارية / السوق` },
      { tr: `${cleanDist} - Sanayi`, ar: `المنطقة الصناعية / الخدمات` }
    ];
  }

  // 3. European / International Countries (DE, NO, RU, NL, GB, SE, US, FR)
  return [
    { tr: `${cleanDist} Center`, ar: `وسط ${cleanDist} (City Center)`, en: `${cleanDist} Center`, native: `${cleanDist} Center` },
    { tr: `${cleanDist} North`, ar: `شمال ${cleanDist} (North)`, en: `${cleanDist} North`, native: `${cleanDist} North` },
    { tr: `${cleanDist} South`, ar: `جنوب ${cleanDist} (South)`, en: `${cleanDist} South`, native: `${cleanDist} South` },
    { tr: `${cleanDist} East`, ar: `شرق ${cleanDist} (East)`, en: `${cleanDist} East`, native: `${cleanDist} East` },
    { tr: `${cleanDist} West`, ar: `غرب ${cleanDist} (West)`, en: `${cleanDist} West`, native: `${cleanDist} West` },
    { tr: `${cleanDist} Residential Area`, ar: `الحي السكني (${cleanDist})`, en: `${cleanDist} Residential Area`, native: `${cleanDist} Residential Area` }
  ];
}

/**
 * Smart neighborhood matcher based on text similarity and aliases
 */
export function matchNeighborhood(
  rawNeighborhood: string,
  availableNeighborhoods: NeighborhoodItem[]
): NeighborhoodItem | null {
  if (!rawNeighborhood || !availableNeighborhoods || availableNeighborhoods.length === 0) return null;
  const clean = cleanTextForLocationMatch(rawNeighborhood);
  if (!clean) return null;

  return (
    availableNeighborhoods.find((n) => {
      const cleanTr = cleanTextForLocationMatch(n.tr);
      const cleanAr = cleanTextForLocationMatch(n.ar);
      return (
        cleanTr === clean ||
        cleanAr === clean ||
        clean.includes(cleanTr) ||
        (cleanTr.length > 3 && cleanTr.includes(clean)) ||
        (cleanAr.length > 3 && cleanAr.includes(clean))
      );
    }) || null
  );
}
