import type { AboutModule } from '../types';

export const abrasive: AboutModule = {
  surface_traverse: [
    "Düz bir yüzey taşın çevresiyle taşlanır; tabla ileri geri hareket eder.",
    "Taş 25–35 m/s veya daha hızlı döner ve paso başına yalnızca milimetrenin yüzde birkaçını alır. Her stroktan sonra tabla yana kayar ve sonunda bütün genişlik taşlanır.",
    "Sertleştirilmiş çelikte düz, pürüzsüz ve hassas yüzeyler: takımlar, mastarlar ve makine kızakları.",
    "Az malzeme kaldırır ve hacim başına çok enerji ister. Isı yüzeyi yakabilir veya çatlatabilir, bu yüzden soğutma sıvısı önemlidir.",
  ],
  surface_plunge: [
    "Taş dik olarak aşağı ilerler ve kendi genişliğinde bir kanal taşlar.",
    "Tabla yana kaymadan ileri geri gider. Taşın profili parçaya kopyalanır.",
    "Sertleştirilmiş parçalarda yarıklar, kama kanalları ve profiller.",
    "Taş bütün genişliğiyle çalışır, bu yüzden kuvvet ve ısı yüksektir. Profilini koruması için taş sık sık bilenmelidir.",
  ],
  blanchard: [
    "Taşın düz alnı, dönen bir tablada duran parçaları taşlar.",
    "Taş düşey eksende döner. Büyük temas alanı malzemeyi hızla kaldırır ve yüzeyde çapraz bir desen kalır.",
    "Plaka, halka ve dökümlerin hızlı taşlanması; çoğu kez manyetik tablada birçok küçük parça birlikte.",
    "Büyük temas çok ısı üretir. Yüzey ve hassasiyet yatay milli taşlamadaki kadar iyi değildir.",
  ],
  cyl_external: [
    "Yuvarlak parça puntalar arasında dönerken dış yüzeyi taşlanır.",
    "Temas yerinde taş ve parça birbirine karşı hareket eder, parça çok daha yavaş döner. Parça taş boyunca ilerler ya da geniş bir taş dik olarak sokulur.",
    "Yatak yüzeyleri, iş milleri, krank milleri ve merdaneler.",
    "İnce parçalar kuvvetle eğilir. Punta delikleri iyi olmalıdır, çünkü her hata yuvarlaklığa kopyalanır.",
  ],
  cyl_internal: [
    "Küçük bir taş bir deliğin içini taşlar.",
    "Parça döner; taş onun içinde çok daha hızlı döner ve ileri geri gider. Taş delikten küçük olmak zorundadır, bu yüzden çok yüksek devir ister.",
    "Rulman bilezikleri, silindirler ve sertleştirilmiş burçlar.",
    "İnce mil eğilir, küçük taş çabuk aşınır, talaş ve ısıyı uzaklaştırmak zordur.",
  ],
  centerless: [
    "Yuvarlak parçalar sıkılmadan, iki taş arasında bir destek bıçağının üzerinde taşlanır.",
    "Büyük taş taşlar. Daha küçük olan ayar taşı yavaş döner, parçayı tutar ve hızını belirler. Hafif eğilirse parçayı ileri de sürer.",
    "Büyük serilerde pimler, makaralar, iğneler, supap sapları ve uzun çubuklar.",
    "Ayar zaman alır. Üzerinde düzlük veya kama kanalı olan parçalar düzgün dönmez; yanlış bıçak yüksekliği parçayı hafif üçgenimsi yapar.",
  ],
  creep_feed: [
    "Bütün derinlik, çok sayıda hızlı paso yerine tek ve yavaş bir pasoda taşlanır.",
    "Tabla çok yavaş ilerlerken taş birkaç milimetre derine keser. Yumuşak, açık yapılı bir taş ve bol soğutma sıvısı kullanılır; taş çoğu kez sürekli bilenir.",
    "Türbin kanadı profilleri, matkap kanalları ve sert malzemelerde yarıklar.",
    "Çok rijit ve güçlü bir tezgâh ister. Soğutma kesilirse uzun temas yüzeyi yakabilir.",
  ],
  wheel_code: [
    "Taşlama taşının üzerindeki işaret, taşın neden yapıldığını söyler.",
    "Kod sırasıyla aşındırıcıyı, tane boyutunu, sertliği (tanelerin ne kadar sıkı tutulduğunu), yapıyı (tanelerin ne kadar sık olduğunu) ve bağı verir.",
    "Taş seçimi: sert işe, körelen taneler dökülsün diye yumuşak taş; hızlı talaş için iri tane, iyi yüzey için ince tane.",
    "Kod izin verilen hızı içermez; hız ayrıca yazılıdır ve asla aşılmamalıdır. Ayrıntılar üreticiden üreticiye değişir.",
  ],
};

export const abrasivex: AboutModule = {
  dressing: [
    "Bir elmas, kullanılmış taşı yeniden keskin ve yuvarlak yapar.",
    "Düzeltme taşa tam biçimini verir. Bileme kör taneleri ve sıkışmış talaşı kırar veya söker, yeni keskin kenarlar ortaya çıkar. Elmas, dönen taşın üzerinde yavaşça enine ilerler.",
    "Hassas işten önce ve taş yaktığında, titrediğinde veya parlayıp kaydığında.",
    "Taşı tüketir ve üretimi durdurur. Ne kadar ince yapıldığı, taşlanan parçanın pürüzlülüğünü de belirler.",
  ],
  thread_grinding: [
    "Diş, diş profilini taşıyan bir taşla taşlanır.",
    "Parça döner ve her turda taş boyunca bir adım ilerler. Birkaç sırtı olan bir taş dik olarak da sokulabilir ve dişi bir turdan biraz fazlasında bitirir.",
    "Hareket vidaları, kılavuzlar, diş mastarları ve sertleştirilmiş diğer hassas dişler.",
    "Yavaş ve pahalıdır. Biçimi kopyalandığı için taş tam olarak bilenmelidir.",
  ],
  coated_abrasive: [
    "Taneler, zımpara kâğıdı ve bantlarında olduğu gibi kâğıda veya beze yapıştırılır.",
    "Taneler zemin üzerinde, sivri uçları dışa bakacak şekilde dik durur ve talaşa bol yer kalır. Bant makaralar üzerinde döner ve parçaya bastırılır.",
    "Çapak alma, kaynak düzeltme; sac, ahşap ve eğri parçalar.",
    "Taneler bilenemez, körelen bant atılır. Hassasiyet taştakinden düşüktür.",
  ],
  honing: [
    "Aşındırıcı taşlar bir deliğin içini bitirir.",
    "Taşlar, aynı anda hem dönen hem aşağı yukarı giden bir takımdadır ve dışa doğru bastırılır. Yağı tutan çapraz çizikler kalır.",
    "Motor silindirleri, hidrolik silindirler ve namlular.",
    "Yuvarlaklığı, ölçüyü ve yüzeyi iyileştirir, deliğin konumunu değiştirmez. Yalnızca milimetrenin yüzde birkaçı alınır.",
  ],
  superfinishing: [
    "İnce taneli bir taş, dönen parçanın üzerinde düşük basınçla titreşir ve onu son derece pürüzsüz yapar.",
    "Kısa ve hızlı hareket yalnızca tepeleri keser. Yüzey yeterince düzelince taşı yağ filmi taşır ve işlem kendiliğinden durur.",
    "Rulman yuvarlanma yolları, krank muyluları ve piston kolları.",
    "Ölçüyü veya biçimi neredeyse değiştirmez, bu yüzden parça önceden hassas olmalıdır.",
  ],
  lapping: [
    "Bir plaka ile parça arasındaki serbest aşındırıcı taneler parçayı çok düz ve pürüzsüz yapar.",
    "Yumuşak lep plakasının üzerinde macun veya bulamaç bulunur. Parçalar üzerinde yön değiştirerek dolaşır; taneler yuvarlanıp kayar ve çok küçük miktarlar kaldırır.",
    "Mastar blokları, supap yuvaları, sızdırmazlık yüzeyleri, mercekler ve yonga plakaları.",
    "Yavaş ve kirlidir, yalnızca mikrometreler kaldırır. Plakanın kendisi düz kalmalı, parçalar dikkatle temizlenmelidir.",
  ],
  cmp: [
    "Kimya ve hafif parlatma birlikte bir yonga plakasını kusursuz düz yapar.",
    "Bulamaç yüzeyin en üst filmini yumuşatır. Dönen bir ped yumuşayan yüksek yerleri siler, alçak yerlere neredeyse dokunmaz.",
    "Litografi adımları arasında bilgisayar yongası katmanlarını düzleştirmek.",
    "Pahalı ve hassastır. Geniş yumuşak alanlar hafifçe oyulur; bütün bulamaç yıkanmalıdır.",
  ],
  magnetic_polishing: [
    "Manyetik alan, ince aşındırıcıyı seramik bilye veya makaralara çok küçük bir kuvvetle bastırır.",
    "Aşındırıcı manyetik bir sıvıda yüzer. Alan onu yukarı, parçalara doğru iter; bu sırada bir tahrik halkası parçaları döndürür.",
    "Hızlı rulmanlar için seramik bilye ve makaralar.",
    "Küçük kuvvet çatlağı önler, ama az malzeme kaldırır. Özel sıvılar ve mıknatıslar gerekir.",
  ],
  electropolishing: [
    "Metal, elektrik akımıyla yüzeyden çözülür; önce tepeler gider.",
    "Parça asit banyosundaki artı kutuptur. Akım uçlarda ve çapaklarda daha yoğundur; bunlar daha hızlı çözülür, yüzey pürüzsüz ve parlak olur.",
    "Paslanmaz çelikten stentler, cerrahi aletler, gıda ve vakum donanımı.",
    "Derin çizikleri veya biçimi düzeltmez. Asit banyoları özen ve bertaraf ister; kenarlar yuvarlanır.",
  ],
};

export const nontrad: AboutModule = {
  edm: [
    "Biçimli bir elektrot ile parça arasındaki kıvılcımlar, elektrotun biçimi metale gömülene kadar minik kraterler eritir.",
    "İkisi de yalıtkan bir sıvının içindedir; aralarında milimetrenin yüzde birkaçı kadar aralık vardır. Her kıvılcım biraz metal eritip buharlaştırır, sıvı onu götürür. Temas ve kesme kuvveti yoktur.",
    "Sertleştirilmiş çelik ve karbürde plastik kalıpları, dövme kalıpları, derin veya keskin köşeli boşluklar.",
    "Parça elektriği iletmelidir. İşlem yavaştır, elektrot da aşınır, ince çatlaklı sert bir tabaka kalabilir.",
  ],
  wire_edm: [
    "İnce, hareketli bir tel metali kıvılcımlarla keser; peynir teline benzer.",
    "Yaklaşık 0.1–0.3 mm kalınlığındaki tel parçanın içinden geçer ve sürekli yenilenir. Kumanda onu kontur boyunca götürür, su aralığı yıkar.",
    "Sertleştirilmiş çelikten zımba ve kalıplar, ekstrüzyon kalıpları, dişliler ve prototipler.",
    "Yalnızca iletken malzemeler ve düz kesme çizgili biçimler içindir. İç kontur bir başlangıç deliği ister; hız düşüktür.",
  ],
  ecm: [
    "Metal, tuzlu su çözeltisinde elektrik akımıyla çözülür; akımı ters biçimli bir takım yönlendirir.",
    "Parça artı kutuptur. Elektrolit dar aralıktan hızla akar ve çözülen metali götürür. Kaldırılan miktar Faraday yasasına uyar, yani akımla orantılıdır.",
    "Türbin kanatları ve çok sert alaşımlardan parçaların çapağının alınması.",
    "Takım aşınmaz, ısı veya gerilme kalmaz. Ama takım tasarımı zordur, makine korozyona dayanmalı, oluşan çamur bertaraf edilmelidir.",
  ],
  ecg: [
    "Metalin çoğunun akımla çözüldüğü, yalnızca az bir bölümünün kesildiği taşlama.",
    "İletken taş eksi kutuptur. Taneleri aralığı açık tutar ve oksit filmini siler, metali elektrolit çözer.",
    "Karbür takımlar, iğneler; ince veya hassas parçalar, çapaksız olarak.",
    "Yalnızca iletken malzemeler içindir. Donanım normal taşlama tezgâhından pahalıdır, elektrolit korozyon yapar.",
  ],
  cm: [
    "Kimyasal bir sıvı, metali örtülmeyen her yerde aşındırıp çözer.",
    "Kalması gereken yüzeyleri bir maske korur. Banyoda bütün açık alanlar aynı hızla çözülür, bu yüzden derinliği süre belirler. Sıvı maskenin altına yana doğru da işler.",
    "Uçak kaplamalarında sığ cepler, ince düz parçalar, devre kartları ve süs plakaları.",
    "Derinlikte yavaştır, genellikle yalnızca birkaç milimetre. Alttan oyma ince ayrıntıları sınırlar; kullanılmış kimyasallar tehlikeli atıktır.",
  ],
  wjm: [
    "Çok ince ve çok hızlı bir su jeti yumuşak malzemeleri keser.",
    "Bir pompa suyu birkaç yüz MPa basınca çıkarır. Yaklaşık 0.1–0.4 mm'lik bir meme bu basıncı hıza çevirir; hız, sesin havadaki hızının yaklaşık üç katına ulaşır.",
    "Gıda, köpük, kâğıt, deri, kumaş, plastik ve yalıtım malzemeleri.",
    "Isı ve toz yoktur, ama sert malzemeler jette aşındırıcı ister. Jet derinlikle genişler; pompa ve meme bakım ister.",
  ],
  usm: [
    "Bir takım ultrasonla titreşir ve aşındırıcı taneleri gevrek malzemeye çarptırır.",
    "Takım yalnızca milimetrenin yüzde birkaçı kadar, saniyede yaklaşık 20 000 kez hareket eder. Takım ile parça arasındaki bulamaçta bulunan taneler minik parçacıklar koparır ve takımın biçimi kopyalanır.",
    "Cam, seramik, karbür ve yarı iletkenlerde delikler ve boşluklar.",
    "Yavaştır, yalnızca sert ve gevrek malzemelere uygundur. Takım aşınır, derin delikleri yıkamak zordur.",
  ],
  lbm: [
    "Odaklanmış bir lazer ışını malzemeyi eritir ve buharlaştırır.",
    "Mercekler ışığı minik bir noktaya toplar. Gaz jeti eriyiği kesikten üfler. Işın aşınmaz ve hiçbir şeye bastırmaz.",
    "Sac kesme, türbin kanatlarında ince delikler, gravür ve stentler.",
    "Kalın levhalar ve bakır gibi parlak metaller zordur. Kenarda ısıdan etkilenen bir bölge oluşur, enerji tüketimi yüksektir.",
  ],
  ebm: [
    "Hızlı elektronlar vakumda parçaya çarpar ve onu eritir veya buharlaştırır.",
    "Yüksek gerilim elektronları hızlandırır, manyetik mercekler odaklar. Elektronlar durunca enerjileri çok küçük bir noktada ısıya dönüşür.",
    "Çok sayıda minik delik, çok ince kesikler ve derin, dar kaynaklar.",
    "Parça vakum odasına sığmalıdır, havayı boşaltmak zaman alır, X ışınları koruma ister.",
  ],
  awjm: [
    "Su jetindeki kum, onun çelik ve taş dahil neredeyse her malzemeyi kesmesini sağlar.",
    "Hızlı su, çoğunlukla garnet olan aşındırıcı taneleri karışım borusuna çeker ve hızlandırır. Taneler malzemeyi aşındırır.",
    "Isı vermeden kalın metal levhalar, titanyum, cam, taş ve kompozitler.",
    "İnce sacda lazerden yavaştır. Kesik hafif konik, altta daha pürüzlüdür; karışım borusu aşınır, aşındırıcı da masraftır.",
  ],
  ajm: [
    "İnce aşındırıcı tozlu kuru bir gaz jeti küçük miktarda malzeme kaldırır.",
    "Basınçlı hava veya başka bir gaz taneleri küçük bir memeden taşır. Gevrek malzemelerde taneler minik parçalar koparır.",
    "Çapak alma, temizleme, cam matlaştırma ve ince gevrek parçaları kesme.",
    "Talaş kaldırma hızı düşüktür, taneler yumuşak malzemelere saplanır, kenarlar eğimli olur, toz emilmelidir.",
  ],
};
