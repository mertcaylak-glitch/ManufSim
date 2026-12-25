import type { AboutModule } from '../types';

export const casting: AboutModule = {
  sand: [
    "En eski ve en çok kullanılan döküm yöntemi: metal, sıkıştırılmış kumdan bir kalıba dökülür; kalıp her dökümden sonra kırılır.",
    "Model, kalıbın iki yarısında (üst ve alt derece) boşluğu oluşturur; delikleri maçalar verir. Eriyik düşey yolluk, yatay yolluk ve girişten geçip boşluğa akar. Besleyici parçadan daha uzun süre sıvı kalır ve çekmeyi besler.",
    "Motor blokları, makine gövdeleri, pompa gövdeleri ve vanalar: neredeyse her metal, her boyut, tek parçadan büyük serilere kadar.",
    "Yüzey pürüzlü, toleranslar geniştir; bu yüzden işlev yüzeyleri talaşlı işlenir. Her döküm yeni bir kalıp ister.",
  ],
  shell_investment: [
    "Tek parça seramik kalıptan eritilerek çıkarılan mum modelle yapılan hassas döküm; kayıp mum yöntemi de denir.",
    "Mum modeller bir ağaca dizilir, birkaç kez seramik çamuruna ve kuma batırılır. Mum eritilip akıtılır, kabuk pişirilir ve metal sıcak kalıba dökülür. Sonunda kabuk kırılır.",
    "Türbin kanatları, tıbbi implantlar, takılar ve talaşlı işlenmesi zor alaşımlardan küçük, karmaşık parçalar.",
    "Adım sayısı çok olduğu için yavaş ve pahalıdır, parçalar çoğunlukla küçüktür. Buna karşılık ayırma çizgisi yoktur ve talaşlı işlem azdır.",
  ],
  permanent_mold: [
    "Metal, binlerce kez kullanılan metal bir kalıba yerçekimiyle dökülür.",
    "Kalıbın iki yarısı ısıtılır, kaplanır, kapatılır ve doldurulur. Metal kalıp ısıyı hızla alır, böylece parça ince taneli olur. Sonra kalıp açılır ve parça itilir.",
    "Alüminyum, magnezyum ve bakır alaşımlarından pistonlar, silindir kapakları, jantlar ve mutfak eşyaları.",
    "Kalıp pahalıdır, bu yüzden büyük seri gerekir. Parça kalıptan çıkabilecek kadar basit olmalıdır; çelik genellikle kalıp için fazla sıcaktır.",
  ],
  die_casting: [
    "Eriyik, çelik bir kalıba yüksek basınçla basılır; soğuk kamaralı makinede her atış için kovana kepçeyle konur.",
    "Piston eriyiği önce yavaşça girişe, sonra çok hızlı biçimde boşluğa iter. Metal katılaşırken basınç korunur. Kalıp açılır, pimler parçayı iter.",
    "Şanzıman gövdeleri ve dizüstü bilgisayar kasaları gibi ince cidarlı alüminyum, magnezyum ve bakır parçaların büyük serileri.",
    "Makine ve kalıp pahalıdır. Kalıp büyük bir kuvvetle kapalı tutulmalıdır, hapsolan hava gözenek yapar, yüksek sıcaklıkta eriyen metaller kalıbı bozar.",
  ],
  hot_chamber: [
    "Enjeksiyon silindirinin eriyik banyosunun içinde durduğu basınçlı döküm; düşük sıcaklıkta eriyen metaller içindir.",
    "Kaz boynu bir delikten kendiliğinden dolar. Piston deliği kapatır ve eriyiği memeden kalıba basar. Katılaşmadan sonra piston geri döner, kalıp açılır ve parça itilir.",
    "Çok büyük sayılarda küçük çinko, kalay ve kurşun parçalar: bağlantılar, kilitler, oyuncaklar, fermuar parçaları.",
    "Soğuk kamaradan hızlıdır, ama alüminyum banyodaki çelik parçalara saldırır; bu yüzden düşük sıcaklıkta eriyen alaşımlarla sınırlıdır.",
  ],
  squeeze: [
    "Döküm ile dövmenin karışımı: metal, bir presin basıncı altında katılaşır.",
    "Ölçülmüş miktarda eriyik alt kalıba dökülür. Zımba kalıbı kapatır ve metali katılaşana kadar yüksek basınç altında tutar. Basınç gözenekleri kapatır, metali kalıba bastırır; böylece hızlı katılaşır.",
    "Jantlar, pistonlar, braketler ve direksiyon parçaları gibi çok yüklenen alüminyum parçalar; elyaf takviyeli olanlar da.",
    "Metal miktarı tam olmalıdır, kalıplar pahalıdır ve biçimler basınçlı dökümden basittir.",
  ],
  vacuum: [
    "Kalıp eriyiğin üstünde tutulur ve vakumla, yerçekimine karşı alttan doldurulur.",
    "Gözenekli kalıbın girişleri banyoya daldırılır. Kalıbın üstündeki vakum eriyiği yavaşça yukarı emer. Parçalar katılaşınca vakum bırakılır, orta yolluktaki metal banyoya geri akar.",
    "İnce cidarlı, karmaşık dökümler; reaktif alaşımlardan olanlar da.",
    "Çok az metal kaybedilir ve eriyik yüzeyin altından alındığı için temiz kalır. Donanım daha karmaşıktır, parça yüksekliği basınç farkıyla sınırlıdır.",
  ],
  slush: [
    "Maçasız içi boş döküm: yalnızca kalıp duvarında katılaşan kabuk kalır.",
    "Metal kalıp doldurulur ve eriyik duvardan başlayarak katılaşır. Kabuk yeterince kalınlaşınca kalıp ters çevrilir ve sıvı metal boşaltılır. Kalınlık yaklaşık olarak zamanın kareköküyle artar.",
    "Çinko, kalay ve kurşun alaşımlarından heykel, lamba ayağı ve oyuncak gibi süs amaçlı içi boş eşyalar.",
    "Yalnızca dış yüzey hassastır. İç yüzey pürüzlü, cidar kalınlığı zor kontrol edilir; bu yüzden parçalar yük taşımak için kullanılmaz.",
  ],
  centrifugal: [
    "Borular ve halkalar dönen bir kalıpta dökülür; iç yüzeyi merkezkaç kuvveti oluşturur, bu yüzden maça gerekmez.",
    "Eriyik dönen kalıba dökülür ve duvar boyunca yayılır. Kuvvet yoğun metali dışa bastırır, hafif yabancı maddeler ve gaz iç yüzeyde toplanır.",
    "Su ve kanalizasyon boruları, silindir gömlekleri, burçlar ve rulman bilezikleri.",
    "Yalnızca yuvarlak, içi boş parçalar mümkündür. Hız çok düşükse metal tepeden dökülür. İç yüzey yabancı maddeleri içerir ve talaşlı işlenir.",
  ],
  continuous: [
    "Eriyik, kesiti sabit ve sonsuz bir katı kütüğe dönüştürülür.",
    "Eriyik potadan tandişe, oradan su soğutmalı, dipsiz bir bakır kalıba akar. Orada katı bir kabuk oluşur, merdaneler kütüğü çeker, su püskürtmesi çekirdeği katılaştırır ve kütük boyuna kesilir.",
    "Dünyadaki çeliğin çoğu; haddeleme, dövme ve ekstrüzyon için slab, blum ve kütük halinde alüminyum ve bakır.",
    "Yalnızca büyük miktarlarda kârlıdır. Kabuk kalıptan çıkarken çok inceyse yırtılır ve eriyik boşalır; bu yüzden hız sınırlıdır.",
  ],
};

export const castingx: AboutModule = {
  shell_molding: [
    "Kalın ve nemli kum bloğu yerine reçineyle bağlanmış kumdan ince, sert bir kabuk kullanılan kum döküm.",
    "Reçine kaplı kum sıcak metal modelin üzerine düşer. Isı modelin yanındaki reçineyi eritip sertleştirir ve kabuk oluşur; gevşek kum geri düşer. İki kabuk yapıştırılır veya sıkılır ve doldurulur.",
    "Dişliler, biyel kolları, silindir kapakları ve diğer küçük, hassas seri parçalar.",
    "Yüzey ve hassasiyet yaş kumdan iyidir, ama metal model ve reçine pahalıdır, parça boyutu sınırlıdır.",
  ],
  ceramic_mold: [
    "Yüksek sıcaklıkta eriyen metaller için ateşe dayanıklı seramik kalıpla yapılan hassas döküm.",
    "İnce zirkon veya silis tozu ile jelleştiriciden oluşan çamur modelin üzerine dökülür. Jelleşir, modelden sıyrılır ve pişirilir. Yarılar birleştirilir ve metal dökülür.",
    "Çarklar, şekillendirme kalıpları; çelik, paslanmaz çelik ve süper alaşımlardan karmaşık parçalar.",
    "Hassasiyet ve yüzey iyidir, ama kalıp malzemesi pahalıdır ve her kalıp bir kez kullanılır.",
  ],
  plaster_mold: [
    "Çok düzgün yüzey veren alçı kalıba döküm.",
    "Alçı çamuru modelin çevresine dökülür ve donar. Kalıp, bütün nemi gitsin diye saatlerce fırınlanır. Alçı ısıyı kötü ilettiği için metal uzun süre sıvı kalır ve ince cidarları doldurur.",
    "Alüminyum, magnezyum, çinko ve bakır alaşımlarından kilitler, vanalar, dişliler ve süs eşyaları.",
    "Alçı yaklaşık 1200 °C'de bozulduğu için demir ve çelikte kullanılamaz. Düşük geçirgenlik ve uzun kurutma işlemi yavaşlatır.",
  ],
  lost_foam: [
    "Model plastik köpüktendir ve kalıpta kalır; eriyik onu yakıp yerini alır.",
    "Köpük model yolluklarıyla birlikte ateşe dayanıklı bir tabakayla kaplanır ve gevşek kuru kuma gömülür. Eriyik önündeki köpüğü buharlaştırır, gaz kaplamadan kuma kaçar.",
    "Motor blokları, silindir kapakları ve başka türlü çok maça isteyecek karmaşık parçalar.",
    "Ayırma çizgisi ve maça yoktur, ama her döküm yeni bir model ister. Gaz kaçamazsa hata oluşturabilir.",
  ],
  vertical_flaskless: [
    "Derecesiz otomatik yaş kum kalıplama; kalıp dizisini kum blokların kendisi oluşturur.",
    "Kum iki düşey model plakası arasına üflenir ve sıkıştırılır. Blok bir öncekine itilir; ön yüzü ile son bloğun arka yüzü bir boşluk oluşturur. Dizi döküm yerinin önünden ilerler.",
    "Çok büyük sayılarda fren diskleri, gövdeler ve diğer küçük ve orta boy demir dökümler.",
    "Modeller makineye uymalı, maçalar hızlı yerleştirilmelidir; parça boyutu sınırlıdır.",
  ],
  low_pressure: [
    "Kalıp eriyiğin üstünde durur ve küçük bir gaz basıncıyla alttan sakince doldurulur.",
    "Kapalı banyoya uygulanan yaklaşık 0.1 MPa gaz basıncı, temiz eriyiği bir borudan kalıba iter. Metal yukarıdan boruya doğru katılaşır; boru besleyici görevi görür. Sonra basınç bırakılır.",
    "Grafit kalıplarda çelik demiryolu tekerlekleri, metal kalıplarda alüminyum jantlar ve silindir kapakları.",
    "Verim yüksek, gözenek azdır; ama bir çevrim uzun sürer, fırın ile kalıp pahalı bir birim oluşturur.",
  ],
  semicentrifugal: [
    "Kendi ekseni çevresinde dönen bir kalıpta dolu, yuvarlak bir parça dökülür.",
    "Eriyik merkezden girer; göbek ve kollardan geçip çembere, dışa doğru sürülür. Basınç yarıçapla arttığı için en yoğun bölüm çember olur.",
    "Kollu tekerlekler, kasnaklar ve dişli taslakları.",
    "Yalnızca dönel simetrik biçimler için uygundur. Merkez daha az yoğundur ve yabancı madde içerir; bu yüzden göbeğin delindiği parçalara uyar.",
  ],
  centrifuging: [
    "Dönen bir tabladaki orta yolluğun çevresinde birkaç kalıp durur; hepsini dönme besler.",
    "Eriyik ortaya dökülür. Merkezkaç kuvveti onu yolluklardan eksenden uzaktaki boşluklara iter. Parçaların simetrik olması gerekmez.",
    "Takılar, diş kronları ve küçük, ayrıntılı parçalar.",
    "Parçalar küçük, kalıplar dengeli olmalıdır. Her boşluktaki basınç eksene olan uzaklığa bağlıdır.",
  ],
  strip_casting: [
    "Eriyik doğrudan ince bir şerit veya slab olarak dökülür ve hemen haddeye gider.",
    "Metal, su soğutmalı ve hareketli iki bant veya merdane arasına akar. Onlarla birlikte ilerlerken katılaşır ve aynı hızla çıkar.",
    "Alüminyum, bakır ve çinko şerit; ince çelik şerit.",
    "Yeniden ısıtma ve sıcak haddeleme adımlarını azaltır. Hız, soğutma ve eriyik seviyesi tam uymalıdır, yoksa şerit çatlar ya da içi sıvı kalır.",
  ],
  single_crystal: [
    "Katılaşma yönünü denetleyen döküm: türbin kanadı yalnızca uzun tanelerden ya da tek bir kristalden oluşur.",
    "Kalıp soğutulan bir bakır plakada durur ve yavaşça fırından aşağı indirilir; metal alttan yukarı katılaşır. Helisel bir kanal yalnızca bir taneyi geçirir, bu tane bütün kanadı doldurur.",
    "Jet motorlarının ve gaz türbinlerinin en sıcak bölümündeki kanatlar.",
    "Tane sınırı olmadığı için kanat sürünmeye çok daha iyi dayanır. İşlem yavaş ve pahalıdır; yanlış yerde başlayan taneler parçayı hurdaya çıkarır.",
  ],
  czochralski: [
    "Bir eriyikten büyük ve kusursuz tek kristal çekme yöntemi.",
    "Küçük bir tohum kristal, çok saf erimiş silisyumun yüzeyine dokunur. Dönerken yavaşça yukarı çekilir, eriyik üzerinde aynı kristal yönünde katılaşır. Çapı hız ve sıcaklık belirler.",
    "Bilgisayar yongaları ve güneş hücreleri için silisyum kristalleri.",
    "Saatler sürer. Potadaki yabancı maddeler kristale girer; herhangi bir sarsıntı tek kristali bozabilir.",
  ],
  melt_spinning: [
    "Metali, kristal oluşturmaya zaman bulamayacağı kadar hızlı katılaştıran yöntem.",
    "İnce bir eriyik jeti hızla dönen soğuk bakır tekerleğe çarpar. Saniyede yaklaşık bir milyon kelvin hızla soğur ve metal cam şeridi olarak ayrılır.",
    "Verimli transformatörlerin çekirdekleri ve mıknatıslar için başlangıç malzemesi.",
    "Kalın metal fazla yavaş soğuduğu için yalnızca ince şeritler mümkündür. Şerit çok ısınırsa yeniden kristalleşir.",
  ],
  fluidity_spiral: [
    "Bir eriyiğin kalıbı ne kadar iyi doldurduğunu gösteren dökümhane deneyi.",
    "Sıcaklığı bilinen eriyik uzun bir spiral kanala dökülür. Katılaşana kadar ilerler; ulaştığı boy akıcılığın ölçüsüdür.",
    "Alaşımları karşılaştırmak ve ince kesitler için döküm sıcaklığını seçmek.",
    "Sayı kuma, kanala ve döküm biçimine bağlıdır; yalnızca aynı koşullardaki deneyler karşılaştırılabilir. Daha çok aşırı ısıtma akışı iyileştirir, ama gazı artırır ve taneleri irileştirir.",
  ],
};

export const castdefects: AboutModule = {
  sand_blow: [
    "Balon biçimli büyük bir gaz boşluğu; genellikle parçanın üst yüzeyinde veya hemen altındadır.",
    "Sıcak metal gelince kumdaki nem ve bağlayıcı gaza dönüşür. Gaz kumdan kaçamazsa eriyiğe girer ve metal katılaşırken hapsolan bir kabarcık oluşturur.",
    "Geçirgen kum ve hava delikleri kullanılır, kalıp ve maçadaki nem ile bağlayıcı azaltılır.",
    "Boşluk kesiti zayıflatır ve çoğu kez ancak parça talaşlı işlenirken, işin büyük bölümü ödendikten sonra ortaya çıkar.",
  ],
  pin_holes: [
    "Yüzeyde veya hemen altında çok sayıda küçük gaz gözeneği.",
    "Sıvı metal, katı metalden çok daha fazla gaz çözer. Katılaşma sırasında gaz, alüminyumda çoğunlukla hidrojen, çözeltiden çıkar ve büyüyen kristaller arasında küçük kabarcıklar oluşturur.",
    "Eriyiğin gazı alınır ve cürufu temizlenir, eriyik aşırı ısıtılmaz, kuru kalıp ve takımlar kullanılır.",
    "Gözenekler yorulma dayanımını düşürür, parlatılmış yüzeyleri bozar ve basınca dayanması gereken parçaları sızdırır.",
  ],
  shrinkage: [
    "En son katılaşan yerde, yüzeyde bir çöküntü ya da içeride pürüzlü bir boşluk.",
    "Metallerin çoğu katı haldeyken daha az yer kaplar. Dış bölüm katılaşırken açığı doldurmak için sıvı akar. En son katılaşan bölge beslemeden kopar ve boşluk kalır.",
    "Parçadan sonra katılaşan bir besleyici konur, kalın kesitlere soğutucu yerleştirilir ve metal besleyiciye doğru katılaştırılır.",
    "Boşluk, yük taşıyan kesiti tam da parçanın en kalın yerinde küçültür ve ısıl işlemle giderilemez.",
  ],
  cold_shut: [
    "Parçada iki metal akışının buluşup kaynaşmadığı bir dikiş.",
    "Eriyik bir maçanın çevresinden akar ya da iki girişten girer. Cepheler buluştuğunda soğumuş ve kabuk bağlamıştır, bu yüzden yalnızca birbirine dayanır.",
    "Daha sıcak ve hızlı dökülür, akıcılığı daha iyi bir alaşım kullanılır, girişler akış yolları kısa olacak biçimde yerleştirilir.",
    "Dikiş çatlak gibi davranır: parça oradan kırılır ya da sızdırır.",
  ],
  cold_shot: [
    "Parçanın içinde kalmış küçük, yuvarlak metal damlacıkları.",
    "Eriyik dökülürken sıçrar. Damlalar katılaşıp oksitlenir, sonra yükselen metal onları yeniden eritmeden sarar.",
    "Sakin dökülür, dibinde kuyusu olan konik düşey yolluk kullanılır ve girişteki hız düşük tutulur.",
    "Damlacıklar çevrelerindeki metale bağlı değildir. Zayıf nokta oluştururlar ve talaşlı işlemde sert yer olarak karşılaşılırlar.",
  ],
  misrun: [
    "Metal boşluğu doldurmadan katılaştığı için eksik kalmış bir döküm.",
    "Eriyik ince kesitlerde ısısını hızla kaybeder. Cephe katılaşır ve arkadaki metalin yolunu keser; yuvarlak, düzgün kenarlar kalır.",
    "Döküm sıcaklığı yükseltilir, daha hızlı dökülür, akıcılığı daha iyi bir alaşım seçilir ya da kesit kalınlaştırılır.",
    "Parçanın biçimi yanlıştır, hurdadır; yalnızca yeniden eritilebilir.",
  ],
  penetration: [
    "Metal ile kum tanelerinin karıştığı pürüzlü bir yüzey tabakası.",
    "Çok akıcı metal, basınç altında kalıp veya maçanın kum taneleri arasındaki boşluklara girer ve orada katılaşır.",
    "Kum daha sıkı doldurulur, daha ince kum kullanılır, kalıp boyayla kaplanır ve aşırı ısıtma azaltılır.",
    "Tabakayı temizlemek zordur, kesici takımları hızla aşındırır.",
  ],
  mold_shift: [
    "Parçada ayırma çizgisi boyunca bir basamak.",
    "Metal dökülürken üst ve alt derece tam üst üste değildi ya da üst derece kaydı; bu yüzden biçimin iki yarısı birbirine uymaz.",
    "Aşınmamış kılavuz pimler ve üst derecede kelepçe veya ağırlık kullanılır.",
    "Basamak fazladan taşlama ister; işleme payından büyükse parça hurdadır. Kayan bir maça da aynı biçimde cidarları eşitsiz yapar.",
  ],
};
