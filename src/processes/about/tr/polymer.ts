import type { AboutModule } from '../types';

export const plastics: AboutModule = {
  injection: [
    "Erimiş plastik soğutulan bir çelik kalıba basılır ve bitmiş parça olarak katılaşır.",
    "Vida döner, granülleri eritir ve eriyiği önünde toplar. Sonra piston gibi ileri gidip kalıbı doldurur. Çekmeyi karşılamak için basınç korunur, parça soğur ve kalıp açılır.",
    "Gövdeler, şişe kapakları, oyuncaklar, dişliler ve otomobil parçaları: saniyeler içinde ve çok büyük sayılarda karmaşık biçimler.",
    "Makine ve kalıp pahalıdır. Kapama kuvveti izdüşüm alanıyla artar; eşit olmayan cidarlar çöküntü ve çarpılma yapar.",
  ],
  blow_molding: [
    "Sıcak bir plastik hortum, kalıbın içinde havayla şişirilir.",
    "Ekstrüder aşağı doğru parison denen bir hortum basar. Kalıp onun çevresinde kapanır ve altını sıkıştırır. Hava plastiği soğuk duvara bastırır, plastik orada katılaşır.",
    "Şişeler, bidonlar, yakıt depoları ve içi boş oyuncaklar.",
    "Cidar en çok gerildiği yerde incelir. Sıkışan uçlar hurdadır, öğütülüp yeniden kullanılır; boyun, enjeksiyonla şişirmedekinden daha az hassastır.",
  ],
  thermoforming: [
    "Isıtılmış plastik levha vakumla bir kalıba çekilir.",
    "Levha sıkılır ve yumuşayana kadar ısıtılır. Levha ile kalıp arasındaki hava boşaltılır, dış hava levhayı kalıba bastırır. Levha soğur ve kenarları kesilir.",
    "Gıda tepsileri, blister ambalajlar, buzdolabı iç kaplamaları ve küvetler.",
    "Yalnızca açık kabuklar yapılır; içi boş veya kalın parçalar yapılamaz. Köşeler incelir, kesilen kenar atıktır. Basınç düşük olduğu için kalıplar ucuzdur.",
  ],
  extrusion_poly: [
    "Bir vida plastiği eritir ve sürekli olarak bir kalıptan basar.",
    "Dönen vida granülleri ısıtılmış bir kovan boyunca taşır. Sürtünme ve ısıtıcılar onları eritir, vida dişi basınç oluşturur. Sürükleme akışı ileri iter, kalıptan gelen geri basınç debiyi azaltır. Kalıptan sonra eriyik şişer.",
    "Borular, pencere profilleri, levhalar, kablo yalıtımı; film ve şişirme kalıplama için eriyik.",
    "Yalnızca sabit kesitler mümkündür. Kalıp açıklığı şişmeye göre düzeltilmelidir; hızı soğutma sınırlar.",
  ],
  blown_film: [
    "İnce bir plastik hortum büyük bir balona şişirilir ve film olur.",
    "Eriyik halka biçimli bir kalıptan yukarı çıkar. İçindeki hava balonu genişletir, üstteki merdaneler çeker; böylece film iki yönde uzar. Soğutma havası onu katılaştırır ve balon yassılaştırılır.",
    "Torbalar, ambalaj filmi, tarım ve inşaat filmi.",
    "Filmin kalınlığı biraz değişir, dökme filmden daha az saydamdır. Kararsız balon veya yavaş soğutma üretimi sınırlar.",
  ],
  compression_molding: [
    "Ölçülmüş bir plastik parçası, ısıtılmış kalıpta sertleşene kadar preslenir.",
    "Çoğunlukla termoset olan malzeme, açık duran sıcak kalıba konur. Pres kalıbı kapatır, malzeme akar ve kimyasal olarak kürlenir. Fazlası çapak olarak çıkar.",
    "Elektrik parçaları, tencere kulpları, lastikler ve elyaf takviyeli otomobil panelleri.",
    "Kürleme uzun sürer ve termosetler yeniden eritilemez. Karmaşık biçimler ve narin gömme parçalar zordur.",
  ],
  viscosity: [
    "Viskozite, bir polimer eriyiğinin akmaya ne kadar direndiğini anlatır.",
    "Kesme gerilmesi, viskozite ile kesme hızının çarpımıdır. Polimer eriyiklerinde akış hızlanınca uzun moleküller hizalanır ve viskozite düşer: buna kesmeyle incelme denir. Viskozite sıcaklıkla da düşer.",
    "Ekstrüder ve enjeksiyon kalıplarında basınç ve debi hesabı.",
    "Tek bir değer yalnızca bir sıcaklık ve kesme hızı için geçerlidir. Üstel yasa orta aralığı iyi anlatır, çok yavaş akışı anlatmaz.",
  ],
  composite_rom: [
    "Karışım kuralı, elyaflı bir plastiğin özelliklerini iki bileşeninin özelliklerinden tahmin eder.",
    "Elyaf boyunca iki bileşen eşit uzar, bu yüzden rijitlik hacim oranlarıyla ağırlıklı ortalamadır. Yükün neredeyse tamamını elyaf taşır. Elyafa dik yönde ise yumuşak matris belirleyicidir.",
    "Cam ve karbon elyaflı plastik parçaların ilk tasarımı.",
    "Kusursuz bağ, düz ve sürekli elyaf ve gözeneksiz yapı varsayar. Gerçek parçalar daha zayıftır; elyaf boyunca ve elyafa dik özellikleri çok farklıdır.",
  ],
};

export const plasticsx: AboutModule = {
  plunger_injection: [
    "Enjeksiyon kalıplamanın vida yerine piston kullanan eski türü ve başlıca kalıp türleri.",
    "Piston granülleri ısıtılmış bir torpidonun yanından, eriyiği de kalıba iter. İki plakalı kalıp bir yerden açılır; üç plakalı kalıp parçaları yolluktan kendiliğinden ayırır; sıcak yolluklu kalıp yolluğu erimiş tutar.",
    "Küçük makineler ve özel plastikler; sıcak yolluk büyük serilerde.",
    "Piston, vidaya göre daha az düzgün eritir ve karıştırır. Karmaşık kalıplar hurdayı azaltır ama pahalıdır.",
  ],
  insert_molding: [
    "Metal bir parça kalıba konur ve çevresi plastikle sarılır.",
    "Gömme parça açık kalıpta tutulur. Eriyik çevresinden akar, üzerine çeker ve tırtıl veya kanallarına kilitlenir.",
    "Tornavida sapları, elektrik fişleri ve gövdelerdeki dişli burçlar.",
    "Gömme parçaları yerleştirmek zaman alır. Metal ve plastik farklı oranda çektiği için gömme parçanın çevresindeki plastik çatlayabilir.",
  ],
  rim: [
    "İki sıvı karıştırılır, kalıba basılır ve orada tepkimeye girip katı plastik olur.",
    "Akışlar küçük bir karıştırma kafasında yüksek hızla çarpışır. Akıcı sıvı kalıbı düşük basınçla doldurur ve kalıpta sertleşir; bazen köpürür.",
    "Poliüretandan otomobil tamponları ve spoylerler, gövdeler ve buzdolabı yalıtımı.",
    "Sıvıların oranı tam olmalıdır; tepkime soğutmadan uzun sürer. Basınç düşük olduğu için kalıplar ve kapama birimleri ucuzdur.",
  ],
  injection_blow: [
    "Önce enjeksiyonla küçük bir ön biçim basılır, sonra şişe biçimine şişirilir.",
    "Eriyik bir çekirdek pimin çevresine basılır ve boynu bitmiş olarak çıkar. Pim sıcak ön biçimi şişirme kalıbına taşır, hava onu şişirir ve üçüncü istasyonda şişe sıyrılır.",
    "İlaç şişeleri, kozmetik kavanozları ve boynu hassas diğer küçük şişeler.",
    "İki kalıp gerekir ve kulp yapılamaz. Hurda ve sıkışma çizgisi yoktur.",
  ],
  rotomolding: [
    "Plastik toz, yavaşça dönen bir kalıpta erir ve duvarını kaplar.",
    "Kapalı kalıp bir fırında iki eksen çevresinde döner. Toz sıcak duvara yapışır ve kat kat erir. Kalıp soğutulurken dönmeye devam eder, sonra içi boş parça çıkarılır.",
    "Su depoları, kanolar, oyun parkı kaydırakları ve büyük kaplar.",
    "Bir çevrim dakikalarca sürer ve az sayıda plastik uygundur. Parçalar gerilmesizdir, kalıplar basit ve ucuzdur.",
  ],
  tube_coextrusion: [
    "Plastik borular bir mandrel üzerinden ekstrüde edilir; birkaç ekstrüderle farklı plastik katmanları birleştirilir.",
    "Mandreli kalıpta ince ayaklar tutar. Eriyik onların çevresinden akar ve yeniden birleşir. Boru ölçülendirilip soğutulurken içindeki hava onu açık tutar.",
    "Su boruları, tıbbi hortumlar, yakıt hatları ve bariyer katmanlı ambalajlar.",
    "Ayakların arkasındaki birleşme çizgileri görünür veya zayıf kalabilir. Katmanlar birbirine yapışmalı ve benzer biçimde akmalıdır.",
  ],
  transfer_molding: [
    "Bir termoset önce bir haznede yumuşatılır, sonra kapalı ve sıcak kalıba basılır.",
    "Önceden ısıtılmış malzeme haznededir. Piston onu yolluklardan boşluklara iter, malzeme orada kürlenir. Kalıp önceden kapalı olduğu için çapak azdır.",
    "Siyah gövdeli elektronik yongalar, fişler ve narin gömme parçalı ürünler.",
    "Hazne ve yolluktaki malzeme kürlenir ve kaybedilir; kalıp, basınçlı kalıplama kalıbından pahalıdır.",
  ],
  calendering: [
    "Sıcak plastik, birkaç ısıtılmış merdane arasında levha haline getirilir.",
    "Yumuşak kütle, her biri bir öncekinden dar olan aralıklardan sırayla geçer. Kalınlığı son aralık belirler, sonra levha soğutulur ve sarılır.",
    "PVC film, yer döşemeleri, suni deri ve kauçuk levhalar.",
    "Tesis büyük ve pahalıdır, yalnızca büyük miktarlarda kârlıdır. Kalınlığın düzgün kalması için merdane eğilmesi düzeltilmelidir.",
  ],
  potting: [
    "Sıvı reçine bir kalıba veya bir bileşenin çevresine dökülür ve orada basınçsız sertleşir.",
    "Reçine ve sertleştirici karıştırılır, havası alınır ve dökülür. Kimyasal tepkime katı bir blok oluşturur. Kaba gömmede kap üründe kalır; kaplamada bileşen yalnızca örtülür.",
    "Bobinler, sensörler, devre kartları, mercekler ve süs eşyaları.",
    "Hava kabarcıkları, çekme ve tepkime ısısı hata yapabilir; kürleme uzun sürer. Gömülmüş bir aygıt neredeyse onarılamaz.",
  ],
  fiber_spinning: [
    "Erimiş polimer minik deliklerden basılır ve iplik olur.",
    "Bir pompa eriyiği düzeden iter. İnce jetler havada soğur ve boylarının birkaç katına çekilir; bu, molekülleri hizalar ve elyafı dayanıklı yapar.",
    "Giysi, halı, halat ve lastik kordu için polyester ve naylon.",
    "Eriyik çok temiz olmalıdır, çünkü tek bir parçacık ipliği koparır. Erimeden bozunan polimerler çözeltiden çekilmelidir.",
  ],
  prepreg_smc: [
    "Reçinesini önceden içeren elyaf, sonradan kalıplanmak üzere bant veya levha olarak hazırlanır.",
    "Prepregde paralel elyaflara reçine emdirilir ve ayırıcı filmler arasında haddelenir. SMC'de kırpılmış elyaf reçine macunlu bir filmin üzerine düşer, üstü örtülür ve birlikte sıkıştırılır.",
    "Prepreg uçak ve spor donanımı için; SMC otomobil panelleri ve elektrik kutuları için.",
    "Prepreg soğukta saklanmalı ve sınırlı süre içinde kullanılmalıdır. Düzgün elyaf oranının karşılığı yüksek fiyattır.",
  ],
  hand_layup: [
    "Elyaf keçeler ve reçine açık bir kalıba elle yerleştirilir ya da püskürtülür.",
    "Kalıba ayırıcı ve jelkot sürülür. Keçeler serilir ve reçineyle ıslatılır ya da bir tabanca kırpılmış elyafı reçineyle püskürtür. Merdaneler havayı çıkarır, parça oda sıcaklığında kürlenir.",
    "Tekne gövdeleri, havuzlar, rotor kanatları ve prototipler.",
    "Çok el işi vardır, kalite çalışana bağlıdır. Yalnızca bir yüz düzgündür, elyaf oranı düşüktür, buharlar havalandırma ister.",
  ],
  vacuum_bag: [
    "Serilmiş kompozit, sızdırmaz bir filmle örtülür ve kürlenirken sıkıştırılır.",
    "Torbanın altındaki hava boşaltılır; dış hava katmanları birbirine bastırır, kabarcıkları ve fazla reçineyi dışarı çeker. Basınç torbası veya otoklav buna basınç ve ısı ekler.",
    "Karbon elyaftan kanatlar, uçak gövde parçaları, yarış otomobilleri ve bisiklet kadroları.",
    "Yavaştır, çok el işi ve atılan malzeme vardır. Otoklav pahalıdır ve boyutu sınırlar.",
  ],
  filament_winding: [
    "Reçineye batırılmış elyaf dönen bir çekirdeğe sarılır.",
    "Bir araba çekirdek boyunca gider ve elyafı seçilen açıyla yatırır. Açıyı dönme hızı ile araba hızı belirler. Kürlemeden sonra çekirdek çıkarılır ya da içeride kalır.",
    "Gaz tüpleri, borular, tanklar, roket gövdeleri ve tahrik milleri.",
    "Elyaf gergin kalmak zorunda olduğu için yalnızca dışbükey, çoğunlukla yuvarlak biçimler mümkündür. Dış yüzey pürüzlüdür, çekirdeği çıkarmak zor olabilir.",
  ],
  pultrusion: [
    "Elyaf, reçineden ve ısıtılmış bir kalıptan çekilir, sonsuz bir profil olarak çıkar.",
    "Çekiciler elyafı makaralardan reçinenin içinden geçirir. Isıtılmış kalıp profile biçimini verir ve onu kürler. Birlikte ilerleyen bir testere boyuna keser.",
    "Merdiven kolları, alet sapları, kirişler ve izolatör çubukları.",
    "Yalnızca sabit kesitler mümkündür. Dayanım profil boyunca yüksek, enine düşüktür; hızı kürleme sınırlar.",
  ],
};

export const additive: AboutModule = {
  fff: [
    "Plastik bir ip eritilir ve parça kat kat oluşana kadar çizgi çizgi serilir. Yöntem FDM adıyla da bilinir.",
    "Dişliler filamenti sıcak bir memeye iter. Kafa katmanın konturlarını izler ve içini bir desenle doldurur. Sonra tabla veya kafa bir katman ilerler ve yeni katman bir öncekine kaynar.",
    "Prototipler, bağlama aparatları, yedek parçalar ve modeller; en yaygın 3B yazıcı.",
    "Yavaştır ve basamaklar görünür. Parça katmanlar arasında daha zayıftır; yaklaşık 45°'yi aşan çıkıntılar, sonradan sökülen destekler ister.",
  ],
  sla: [
    "Lazer, her katmanı sıvı reçine dolu bir teknenin yüzeyine çizer. Işık reçineyi sertleştirir ve parça kat kat büyür.",
    "Platform parçayı reçineye daldırır ve yüzeyin bir katman altına çıkarır. Bir bıçak sıvıyı düzler. UV lazer konturu izler ve içini doldurur; ışık bir katmandan biraz derine iner, böylece katmanlar kaynar.",
    "İnce ayrıntılı pürüzsüz modeller, döküm modelleri, diş ve tıp modelleri, saydam parçalar.",
    "Yalnızca fotopolimer kullanılabilir; bunların çoğu gevrektir ve güneş ışığında yaşlanır. Çıkıntılar destek ister; parça yıkanmalı ve UV ışık altında yeniden kürlenmelidir.",
  ],
  dlp: [
    "Projektör veya ekran, sıvı reçinenin bütün bir katmanını aynı anda aydınlatır. En yaygın küçük reçine yazıcıları böyle çalışır.",
    "Parça, tabanı saydam film olan sığ bir teknede baş aşağı asılıdır. Katmanın görüntüsü filmden geçer ve ince bir katmanı sertleştirir. Platform parçayı filmden ayırır, taze reçine içeri akar ve platform yeniden iner.",
    "Diş parçaları, takı modelleri, küçük ayrıntılı modeller ve az sayıda plastik parça.",
    "Alanı ne kadar büyük olursa olsun her katman aynı süreyi alır. Ayrıntıyı pikseller sınırlar, filmden ayrılırken ince parçalar kopabilir ve destekler iz bırakır. Parça yıkanmalı ve kürlenmelidir.",
  ],
  mjet: [
    "Mürekkep püskürtmeli yazıcıdakine benzeyen kafalar minik reçine damlaları bırakır, UV lamba bunları hemen sertleştirir.",
    "Kafalar tablanın üzerinden geçer, parça ve destek malzemesini yan yana basar. Bir silindir katmanı düzler, lamba kürler ve tabla bir katman iner.",
    "Renkli modeller, sert ve yumuşak malzemenin tek parçada birleştiği ürünler, tıp modelleri ve döküm modelleri.",
    "Katmanlar çok ince, yüzeyler pürüzsüzdür; ama malzeme ve makine pahalıdır. Destek, çıkıntının altındaki her boşluğu doldurur; yıkanarak veya eritilerek çıkarılır. Parçalar çok dayanıklı değildir ve ışıkta yaşlanır.",
  ],
  sls: [
    "Lazer, çoğunlukla poliamit olan plastik tozu kat kat kaynatır. Çevredeki gevşek toz parçayı tutar, bu yüzden destek gerekmez.",
    "Oda, tozu erime noktasının hemen altında tutar. Bir silindir katmanı serer, lazer kesitte eksik kalan az ısıyı verir. Sonunda bütün toz keki yavaşça soğur.",
    "Dayanıklı çalışan parçalar, gövdeler, menteşeler, hava kanalları ve küçük seriler; tek yapımda birçok parça üst üste dizilir.",
    "Yüzey pütürlüdür. Isınma ve soğuma saatler sürer; kullanılmayan tozun bir kısmı yaşlanır ve yeni tozla karıştırılır. Kapalı içi boş parçalarda toz içeride kalır.",
  ],
  lpbf: [
    "Lazer, ince metal tozu katmanlarını üst üste eritip yoğun bir parça yapar. Yöntem SLM veya DMLS adıyla da bilinir.",
    "Bir bıçak toz katmanı serer. Lazer kesiti tarar ve alttaki katmanla birlikte eritir; platform bir katman iner ve yeni toz gelir. Oda koruyucu gazla doludur.",
    "İmplantlar, türbin ve uçak parçaları, kalıplarda soğutma kanalları ve hafif kafes yapılar.",
    "Makine ve toz pahalıdır, yapım saatler sürer. Metal parçalar çarpılmaya karşı destek, ısıl işlem ve çoğu kez talaşlı işlem ister; içeride kalan toz çıkarılmalıdır.",
  ],
  ebm: [
    "Elektron demeti, vakumda metal tozunu kat kat eritir. Toz yatağı bütün yapım boyunca sıcak tutulur.",
    "Demeti manyetik bobinler yönlendirir, bu yüzden neredeyse ataletsiz hareket eder. Bir tarak tozu serer, geniş demet taneler hafifçe yapışana kadar yatağı ön ısıtır, sonra dar demet kesiti eritir.",
    "Kemiğin tutunması için pürüzlü yüzeyli titanyum implantlar, titanyum alaşımı türbin kanatları ve uçak parçaları.",
    "Sıcak yatak gerilmeleri ve çarpılmayı azaltır, demet hızlıdır. Yüzey lazerdekinden pürüzlüdür, yalnızca iletken metaller işlenir ve parçanın çevresindeki sinterlenmiş toz püskürtmeyle temizlenmelidir.",
  ],
  binder: [
    "Baskı kafası, tozu sıvı bağlayıcı damlalarıyla yapıştırır. Zayıf olan ham parça sonradan fırında sağlamlaşır.",
    "Bir silindir toz katmanı serer, kafa kesite bağlayıcı basar ve bir lamba kurutur. Yapımdan sonra gevşek toz alınır. Fırında bağlayıcı yanar ve taneler sinterlenir.",
    "Döküm için kum kalıplar ve maçalar, seri çelik parçalar, filtreler ve renkli alçı modeller.",
    "Hızlıdır, destek ve ergitme gerektirmez. Metal parçalar fırında çok çeker, bu yüzden ham parça daha büyük basılmalıdır; ince veya dengesiz parçalar sarkabilir ya da çatlayabilir.",
  ],
  ded: [
    "Bir meme, lazerin eriyik havuzuna metal tozu püskürtür ve parçayı robotla kaynak yapar gibi dikiş dikiş büyütür.",
    "Lazer yüzeyde küçük bir havuz eritir. Toz memeden her yandan havuza akar, koruyucu gaz havayı uzak tutar. Meme ilerler, havuz donup dikiş olur ve sonraki dikiş yanına gelir.",
    "Kanat, mil ve kalıp onarımı, aşınma tabakaları, dövme parçalara eklenen çıkıntılar ve büyük taslaklar. Toz yerine tel de kullanılabilir.",
    "Hızlıdır ve bir odayla sınırlı değildir, ama kabadır: yüzeyin talaşlı işlenmesi gerekir. Tozun bir kısmı havuza girmez; yoğun ısı gerilme ve çarpılma yapar.",
  ],
  lom: [
    "Tabakalar üst üste yapıştırılır ve tek tek kesilerek biçimlendirilir. Klasik malzeme kâğıttır; plastik, metal ve kompozit tabakalar da kullanılır.",
    "Yapışkan kaplı tabaka yığının üzerine gelir ve sıcak bir silindir onu bastırır. Lazer veya bıçak konturu keser, atığı da küplere böler. Yığın iner ve sıradaki tabaka gelir.",
    "Büyük modeller, kum döküm modelleri ve renkli kâğıt modeller. Metal tabakalar ultrasonik kaynakla birleştirilir.",
    "Malzeme ucuzdur, destek gerekmez ve çarpılma azdır. Tabakanın büyük kısmı atık olur, küpler elle kırılıp çıkarılır; kâğıt parçalar nemde şişer ve katmanlar arasında zayıftır.",
  ],
};
