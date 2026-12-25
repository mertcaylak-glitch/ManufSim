import type { AboutModule } from '../types';

export const extrusion: AboutModule = {
  direct: [
    "Bir takoz, tüpten çıkan diş macunu gibi kalıptan itilir; koç ve ürün aynı yönde hareket eder.",
    "Takoz bir kovanın içindedir. Koç onu kalıba bastırır, metal açıklığın kesitini alarak dışarı akar. Bütün takoz kovan duvarı boyunca kayar, bu yüzden sürtünme nedeniyle kuvvet başlangıçta en büyüktür.",
    "Alüminyum, bakır ve çelikten uzun çubuklar, borular ve karmaşık profiller, örneğin pencere çerçeveleri.",
    "Kovan sürtünmesi kuvvet harcatır ve akışı düzensizleştirir. Takozun son bölümü artık olarak kalır; kesit bütün boy boyunca aynıdır.",
  ],
  indirect: [
    "Takoz kovanda ilerlemez, kalıp takozun içine girer; ters ekstrüzyon da denir.",
    "Kalıbı taşıyan içi boş koç takoza bastırılır. Ürün, koçun içinden onun hareketine ters yönde çıkar. Takoz kovanda hareket etmediği için duvarda neredeyse hiç sürtünme olmaz.",
    "Düşük ve sabit kuvvetin önemli olduğu yerlerde sert alaşımlardan çubuk ve tel hammaddesi.",
    "İçi boş koç daha zayıftır, hem kuvveti hem ürün boyutunu sınırlar. Uzun ürünü koçun içinde desteklemek de zordur.",
  ],
  hydrostatic: [
    "Takoz, koç yerine çok yüksek basınçlı bir sıvıyla kalıptan itilir.",
    "Koç, takozu her yandan saran sıvıyı sıkıştırır. Kovan duvarında sürtünme olmaz, sıvı kalıbı da yağlar. Metalin çevresindeki basınç onu daha sünek yapar.",
    "Gevrek veya zor metaller, kaplamalı teller ve büyük ezmeyle elde edilen ince ürünler.",
    "Yüksek basıncı sızdırmaz tutmak zordur, her takozun ucu hazırlanmalıdır ve bir çevrim uzun sürer. Bu yüzden sanayide az kullanılır.",
  ],
  lateral: [
    "Metal kovandan yandan, koçun hareketine açılı bir yönde çıkar.",
    "Koç takozu aşağı bastırır; metal 90° döner ve yan duvardaki kalıptan akar. Bu dönüş ek şekil değiştirme işi ister.",
    "Elektrik kablolarını kurşun veya alüminyum kılıfla kaplamak ve bazı özel parçalar.",
    "Kuvvet direkt ekstrüzyondan yüksektir. Metal bir yanda daha hızlı aktığı için ürün eğilmeye yatkındır.",
  ],
  impact: [
    "Hızlı bir zımba metal pula çarpar, metal zımbanın çevresinden yukarı fışkırıp ince cidarlı bir kap olur.",
    "Pul sığ bir kalıpta durur. Zımba çarpınca metal yalnızca zımba ile kalıp arasındaki boşluktan kaçabilir. Cidar kalınlığını bu boşluk belirler.",
    "Alüminyum, kurşun ve kalay gibi yumuşak metallerden diş macunu tüpleri, aerosol kutuları, pil kapları ve kovanlar.",
    "Yalnızca sünek metaller ve içi boş yuvarlak parçalar için uygundur. Uzun zımba eğildiği için boy sınırlıdır.",
  ],
  tube: [
    "İçi boş bir takoz mandrel üzerinden itilir ve dikişsiz boru elde edilir.",
    "Mandrel takozun içinden geçip kalıp açıklığına girer. Metal, kalıp ile mandrel arasındaki halkadan akar. Dış çapı kalıp, iç çapı mandrel belirler.",
    "Çelik, bakır ve alüminyumdan dikişsiz borular ve içi boş profiller.",
    "Mandreldeki sürtünme kuvveti artırır. Mandrel ve kalıp tam eş merkezli olmalıdır, yoksa cidar kalınlığı değişir.",
  ],
};

export const drawing: AboutModule = {
  wire_single: [
    "Bir çubuk veya tel konik bir kalıptan çekilir, incelir ve uzar.",
    "Çekme kuvveti, kalıptan çıkmış olan tele uygulanır. Kalıp konisinde metal içe doğru sıkışır ve akar. İşlem soğuk yapılır, bu yüzden tel pekleşir ve düzgün, hassas bir yüzey kazanır.",
    "Elektrik telleri, yaylar, bağlantı elemanları, kaynak teli ve parlak çelik çubuklar.",
    "Çekilen teldeki gerilme telin akma dayanımının altında kalmalıdır, yoksa tel uzar ve kopar. Bu, bir pasonun kesit daralmasını uygulamada yaklaşık %45 ile sınırlar.",
  ],
  wire_tandem: [
    "Arka arkaya duran birkaç kalıp, teli tek geçişte son ölçüsüne çeker.",
    "Tel, kalıplar arasında çekme kuvvetini sağlayan tahrikli tamburlara sarılır. Her kalıpta uzadığı için her tambur bir öncekinden hızlı döner.",
    "Büyük miktarlarda ince bakır, alüminyum ve çelik tel.",
    "Pekleşme kalıptan kalıba birikir. Süneklik tükenince telin tavlanması gerekir. Hızlar uyuşmazsa tel kopar.",
  ],
  tube_sinking: [
    "Bir boru, içinde takım olmadan kalıptan çekilir.",
    "Kalıp dış çapı küçültür. İç taraf serbesttir, bu yüzden cidar kalınlığı çok az değişir ve iç yüzey pürüzlenir.",
    "İç yüzeyin hassas olması gerekmediğinde boru çapını küçültmek; ayrıca ilk veya son paso olarak.",
    "Cidar kalınlığı ve iç yüzey kontrol edilemez, ince cidarlar içe çökebilir.",
  ],
  tube_fixed_plug: [
    "Boru, uzun bir çubuğun kalıpta tuttuğu bir tapanın üzerinden çekilir.",
    "Metal kalıp ile tapa arasında sıkışır; hem çap hem cidar kalınlığı azalır. Tapa yerinde durur ve iç yüzeyi de düzeltir.",
    "Hidrolik silindirler gibi cidarı hassas, iç yüzeyi iyi borular.",
    "Sürtünme hem dışta hem içtedir, bu yüzden kuvvet yüksek, kesit daralması sınırlıdır. Çubuğun boyu borunun boyunu sınırlar.",
  ],
  tube_floating_plug: [
    "Boru, kalıptaki yerini kendisi bulan kısa ve serbest bir tapanın üzerinden çekilir.",
    "Tapanın konik bir bölümü vardır. Sürtünme onu kalıba çeker, konisindeki basınç geri iter; böylece çubuk olmadan dengede kalır.",
    "Bobinden bobine çekilen çok uzun bakır ve alüminyum borular, örneğin buzdolapları için.",
    "Tapa ve kalıp açıları ile yağlama birbirine uymalıdır, yoksa tapa kalıptan geçer ya da dışarı itilir.",
  ],
  tube_moving_mandrel: [
    "Boru, içindeki uzun ve sert bir çubukla birlikte çekilir.",
    "Çubuk ve boru kalıptan neredeyse aynı hızla geçer. Çubuktaki sürtünme metali çekmeye yardım eder, bu yüzden sabit tapaya göre daha büyük kesit daralması mümkündür.",
    "İnce cidarlı ve iç yüzeyi iyi borular.",
    "Çubuk sonra borudan çıkarılmalıdır, bunun için çoğu kez hafif bir haddeleme pasosu gerekir. Çubuğun boyu boruyu sınırlar.",
  ],
};

export const forging: AboutModule = {
  open_cyl: [
    "Bir silindir iki düz kalıp arasında ezilir, kısalır ve genişler. Buna yığma denir.",
    "Metal dışa doğru serbestçe akar. Kalıplardaki sürtünme uç yüzeyleri yavaşlatır, bu yüzden yan yüzey şişer. Temas alanı ve sürtünme strok boyunca büyür, kuvvet de onlarla artar.",
    "Birçok dövme işinin ilk adımı; çok büyük ölçülerde de diskler, halkalar ve mil uçları.",
    "Hassasiyet düşüktür, parça talaşlı işlenmelidir. Yüksekliği çapının yaklaşık üç katını aşan silindir burkulabilir.",
  ],
  open_rect: [
    "Bir blok düz kalıplar arasında ezilir ve düzlem gerinim koşulunda yalnızca bir yönde yayılır.",
    "Genişlik sabit tutulduğu için yükseklikteki azalma tamamen boya gider. Basınç serbest kenarlarda en düşük, ortada en yüksektir; buna sürtünme tepesi denir.",
    "Uzun çubuk ve levhaların adım adım dövülmesi için bir model; haddelemedeki basıncı anlamaya da yarar.",
    "Gerçek bloklar yana da yayılır. Blok inceldikçe sürtünme baskın olur ve kuvvet daha hızlı büyür.",
  ],
  closed: [
    "Sıcak bir taslak, parçanın biçimini taşıyan iki kalıp arasında ezilir.",
    "Metal boşluğu doldurur, fazlası ince bir aralığa çapak olarak akar. Çapak hızla soğur ve akışa direnir; bu da basıncı artırıp metali köşelere zorlar. Çapak sonradan kesilir.",
    "Biyel kolları, krank milleri, dişliler, el aletleri ve uçak parçaları: dayanıklı, tane akışı biçimi izler.",
    "Kalıplar pahalı, kuvvetler yüksektir. Çapakla metal kaybedilir; karmaşık parçalar birkaç kalıp adımı ister.",
  ],
  flashless: [
    "Çapak oluşmaması için tamamen kapalı kalıplarda dövme.",
    "Taslağın hacmi parçanınkiyle tam aynıdır. Zımba kalıbı kapatır, metal bütün boşluğu doldurmak zorunda kalır. Son köşeler dolarken basınç dik biçimde yükselir.",
    "Konik dişliler, rulman bilezikleri ve talaşlı işlem az gereken ya da hiç gerekmeyen, son biçime yakın parçalar.",
    "Hacim tam olmalıdır: azı köşeleri boş bırakır, fazlası kalıbı ve presi aşırı yükleyebilir.",
  ],
  heading: [
    "Bir çubuk veya telin ucu yığılarak baş oluşturulur.",
    "Çubuk, serbest bir bölümü dışarıda kalacak şekilde kalıpta sıkılır. Zımba bu bölümü baş biçimine getirir. Çoğunlukla soğuk ve hızlı otomatik makinelerde yapılır.",
    "Cıvatalar, vidalar, perçinler ve çiviler.",
    "Serbest boy, çapın üç katını çok aşmamalıdır, yoksa burkulur. Daha büyük başlar birkaç vuruşta yapılır.",
  ],
  piercing: [
    "Bir zımba parçanın yüzeyine bastırılarak boşluk açılır.",
    "Zımbanın altındaki metal yana ve yukarı akar. Malzeme çıkarılmaz. Çevredeki metal bölgeyi bir arada tuttuğu için basınç akma gerilmesinin birkaç katıdır.",
    "Dövme ve plastik kalıplarındaki boşluklar (kalıp basma), vidalardaki altıgen yuvalar ve içi boş parçaların hazırlanması.",
    "Yüksek basınç boşluğun derinliğini ve boyutunu sınırlar; zımba parçadan çok daha sert olmalıdır.",
  ],
  orbital: [
    "Eğik bir üst kalıp parçanın üzerinde yuvarlanır ve her an yalnızca bir bölümüne dokunur.",
    "Kalıp ekseni birkaç derece eğiktir ve yalpalar. Küçük temas bölgesi parçanın çevresinde dolaşır, her tur parçayı biraz daha şekillendirir.",
    "Yassı diskler, konik dişliler, tekerlek göbekleri ve rulman bilezikleri.",
    "Kuvvet tam temaslı kalıba göre çok daha küçüktür, işlem sessizdir. Parça başına 10–20 tur gerekir; en çok yuvarlak ve yassı biçimlere uygundur.",
  ],
};

export const rolling: AboutModule = {
  flat_2high: [
    "En basit hadde: şerit, ters yönlerde dönen iki merdane arasından geçer ve incelir.",
    "Sürtünme şeridi aralığa çeker. Şerit girişte merdanelerden yavaş, çıkışta hızlıdır; nötr noktada hızlar eşittir. Genişlik neredeyse değişmez, bu yüzden boy uzar.",
    "Külçe ve slabların ilk ezilmesi, levhalar ve basit sac haddeleme.",
    "Büyük merdaneler uzun temas ve yüksek kuvvet demektir, ayrıca eğilirler. Bir pasodaki ezme sürtünmeyle sınırlıdır: Δh = μ²R.",
  ],
  flat_4high: [
    "Şeridi iki küçük iş merdanesi ezer, arkalarındaki iki büyük merdane onların eğilmesini önler.",
    "Küçük merdanelerin şeritle teması kısadır, bu yüzden kuvvet ve güç düşüktür. Kuvveti büyük destek merdaneleri taşır.",
    "Geniş levha ve sacların düzgün kalınlıkta sıcak ve soğuk haddelenmesi.",
    "İkili haddeden pahalıdır. En büyük ezme merdane yarıçapıyla arttığı için küçük merdaneler tek seferde daha az ezebilir.",
  ],
  cluster: [
    "Çok ince iş merdanelerini bir grup merdanenin desteklediği hadde; Sendzimir haddesi olarak da bilinir.",
    "İnce iş merdaneleri sert metallerde bile az kuvvet ister. Birkaç sıra destek merdanesi onların her yöndeki eğilmesini önler.",
    "Paslanmaz çelik, titanyum ve diğer dayanıklı alaşımlardan dar toleranslı ince şerit ve folyo.",
    "Çok sayıda merdane ve yatak haddeyi pahalı yapar; küçük merdaneleri soğutmak da zordur.",
  ],
  tandem: [
    "Birkaç hadde ayağı bir hatta dizilir, şerit aynı anda hepsinin içinden geçer.",
    "Her ayak kalınlığı azaltır. Saniyede geçen hacim her yerde aynıdır, bu yüzden şerit ve merdaneler ayaktan ayağa hızlanır.",
    "Otomobil, kutu ve ev aletleri için çok büyük miktarlarda çelik sac.",
    "Ayaklar arasındaki hız ve gergiler tam ayarlanmalıdır, yoksa şerit kopar ya da sarkar. Yatırım çok yüksektir.",
  ],
  shape: [
    "Kanallı merdaneler çubuğa kiriş, ray veya başka bir profil biçimi verir.",
    "Sıcak çubuk, her biri son biçime biraz daha yakın bir dizi kanaldan geçer. Kesitin bütün bölümleri aynı oranda uzamalıdır.",
    "I kirişler, U profiller, raylar, köşebentler ve inşaat demirleri.",
    "Paso sırasını tasarlamak zordur: kesitin bir bölümü ötekinden çok uzarsa ürün çarpılır veya çatlar. Her profil kendi merdanelerini ister.",
  ],
  ring: [
    "Kalın bir halka, daha ince cidarlı ve daha büyük çaplı bir halkaya haddelenir.",
    "Halkanın cidarı tahrikli bir merdane ile serbest bir merdane arasında ezilir. Hacim sabit kaldığı için halka dönerken çapı büyür. Yüksekliği eksenel merdaneler ayarlayabilir.",
    "Rulman bilezikleri, flanşlar, dişli halkaları, demiryolu bandajları ve türbin halkaları.",
    "Delinmiş bir taslak gerekir. Çok hızlı büyüyen halka ovalleşir ya da merdanelerin arasından yukarı tırmanır.",
  ],
  thread: [
    "Diş, kesilmek yerine kalıplarla çubuğa bastırılır.",
    "Diş profilli iki düz veya yuvarlak kalıp taslağı aralarında yuvarlar. Metal diş dibinden diş tepesine akar, bu yüzden taslağın çapı yaklaşık bölüm çapı kadardır. Genellikle soğuk yapılır.",
    "Çok büyük sayılarda cıvata, vida ve saplama.",
    "Ovalanmış dişler yorulmaya daha dayanıklıdır, talaş çıkarmaz ve çok hızlı üretilir; ama metal sünek, taslak çapı hassas olmalıdır.",
  ],
  piercing: [
    "Dolu bir sıcak çubuk kalın cidarlı boruya dönüştürülür; Mannesmann yöntemi olarak bilinir.",
    "Eğik iki merdane çubuğu döndürür ve sıkar. Yön değiştiren basma, merkezde çekme oluşturur ve orada bir boşluk açılır. Deliğin ölçüsünü mandrel verir; eğik merdaneler çubuğu ileri de iter.",
    "Petrol, gaz ve kazanlar için dikişsiz çelik boru üretiminin ilk adımı.",
    "Çelik temiz ve hadde sıcaklığında sünek olmalıdır. Kaba boru son ölçüsü için yeniden haddelenir.",
  ],
};

export const bulkx: AboutModule = {
  swaging: [
    "Hızla vuran kalıplar bir çubuk veya borunun çapını küçültür.",
    "İki ila dört kalıp parçanın çevresinde döner ve makaralar tarafından saniyede defalarca içe bastırılır. Çubuk yavaşça aralarına sürülür. İçine mandrel konursa borunun iç biçimi de hassas olur.",
    "Çekme için sivriltilmiş çubuk uçları, kademeli miller, kablo bağlantıları, borular ve hatta yivli namlular.",
    "İşlem gürültülüdür ve küçük çaplarla sınırlıdır. Mandrel yoksa boru cidarı kalınlaşır.",
  ],
  roll_forging: [
    "Isıtılmış bir çubuk, yüzeylerinin yalnızca bir bölümünde kanal olan iki merdane arasında boyuna şekillendirilir.",
    "Çubuk, aralık açıkken merdanelerin arasına konur. Dönüş sırasında kanallar onu ezer ve uzatır. Çubuk sırayla birkaç kanaldan geçer.",
    "Konik akslar, yaprak yaylar, bıçaklar ve kapalı kalıpta dövme için ön biçimler.",
    "Yalnızca uzun biçimler mümkündür ve her biçim kendi merdanelerini ister.",
  ],
  skew_rolling: [
    "Yuvarlak bir çubuktan sürekli olarak bilyeler haddelenir.",
    "Helisel kanallı iki merdane birbirine açılı durur; çubuğu hem döndürür hem ileri çeker. Kanal sırtları giderek derinleşir ve sonunda yuvarlak taslaklar ayrılır.",
    "Çok büyük sayılarda rulman bilyesi ve öğütme bilyesi taslağı.",
    "Taslaklar yine de ısıl işlem, taşlama ve lepleme ister; merdanelerin yapımı pahalıdır.",
  ],
  coining: [
    "Taslak, iki yüzünde en ince ayrıntılar çıksın diye tamamen kapalı kalıplarda basılır.",
    "Metal kaçamaz, bu yüzden basınç akma gerilmesinin beş altı katına çıkar ve metali her çizgiye zorlar. Yağ sıkışıp ayrıntıları bozacağı için yağlama yapılmaz.",
    "Madenî paralar, madalyalar, takılar ve dövme parçaların hassas ölçüye getirilmesi.",
    "Çok yüksek basınç boyutu sınırlar ve kalıpları aşındırır. Taslağın hacmi tam olmalıdır.",
  ],
  cogging: [
    "Uzun ve kalın bir çubuk, küçük vuruşlarla adım adım inceltilir.",
    "İki dar kalıp her seferinde yalnızca kısa bir bölümü ezer. Her vuruştan sonra çubuk ilerletilir, pasolar arasında döndürülür. Küçük temas alanı ölçülü bir kuvvetle yetinir.",
    "Külçelerin döküm yapısını kırmak, uzun miller ve büyük bloklar.",
    "Çok sayıda vuruş ve usta bir operatör ya da manipülatör ister. Yüzey düzgün değildir, talaşlı işlenmelidir.",
  ],
  three_high: [
    "Üst üste duran üç merdane sayesinde şerit, hadde ters döndürülmeden iki yönde haddelenir.",
    "Şerit üst çiftin arasından ileri gider, bir tablayla indirilir ve alt çiftin arasından geri döner. Her merdane hep aynı yönde döner.",
    "Orta ölçekli üretimde kalın levha ve profiller.",
    "Kaldırma tablaları ağır malzemeyi taşımak zorundadır, merdane boyutları ve hızları birbirine bağlıdır. Bu yüzden yerini çoğunlukla tersinir ikili haddeler almıştır.",
  ],
  planetary: [
    "Çok sayıda küçük iş merdanesi büyük bir destek merdanesinin çevresinde dolaşır ve kalın slabı tek pasoda şeride indirir.",
    "Her küçük merdane geçerken çok az ezer. Birlikte kalınlığı %90'dan fazla azaltırlar. Slabı haddeye besleme merdaneleri itmelidir.",
    "Küçük tesislerde özel çeliklerden sıcak şerit.",
    "Mekanizma karmaşıktır ve aşınır. Yüzeyde, sonraki bir ayağın düzeltmesi gereken küçük dalgalar kalır.",
  ],
  tube_rolling: [
    "Merdaneler içi boş bir borunun çapını ve cidarını küçültür; doğrultma merdaneleri de benzer biçimde sacı düzeltir.",
    "Delinmiş boru, kanallı merdaneler arasında mandrel üzerinden haddelenir. Doğrultmada sac küçük merdaneler arasında, her seferinde daha az olmak üzere aşağı yukarı bükülür ve düz çıkar.",
    "Dikişsiz borular; sıcak veya soğuk haddelemeden sonra düz sac ve levha.",
    "Mandrel çıkarılmalıdır ve boyu sınırlar. Doğrultma kalınlık farklarını gideremez.",
  ],
  porthole_extrusion: [
    "Dolu bir takozdan içi boş profil çıkarılır; mandrel kalıbın bir parçasıdır.",
    "Mandreli kalıpta köprüler tutar. Metal köprülerin çevresinde ayrılır, kaynak odasında yeniden birleşir ve orada öyle kuvvetle sıkışır ki kaynar. Kapalı bir boş kesit olarak çıkar.",
    "Pencereler, bisiklet kadroları ve ısı değiştiriciler için içi boş alüminyum profiller.",
    "Yalnızca basınç altında iyi kaynayan metallerde, en çok alüminyumda işe yarar. Kaynak dikişleri bütün boy boyunca uzanır; yağ ve oksit bulunmamalıdır.",
  ],
  bundle_drawing: [
    "Son derece ince lifler elde etmek için yüzlerce tel birlikte çekilir.",
    "Teller, onları birbirinden ayıran başka bir metalin borusunda durur. Bütün demet defalarca çekilir. Sonunda çevredeki metal çözülerek uzaklaştırılır.",
    "Filtreler, iletken plastikler ve ısıya dayanıklı kumaşlar için birkaç mikrometre kalınlığında metal lifler.",
    "Lifler tam yuvarlak değildir; kılıfı asitle uzaklaştırmak zaman ve para ister.",
  ],
};

export const bulkdefects: AboutModule = {
  laps: [
    "Dövme parçada bir katlanma: yüzey kendi içine bastırılmıştır.",
    "Ön biçimin gövdesi çok incedir. Kalıplar kapanırken burkulur, dalgalar ezilip katlanır.",
    "Burkulmaması için ön biçimin gövdesine daha çok malzeme verilir.",
    "Katın iki yüzü oksitlenmiştir ve kaynamaz. Katlanma çatlak gibi davranır ve yorulma kırılmasını başlatabilir.",
  ],
  internal_cracks: [
    "Dışarıdan iyi görünen bir dövme parçanın kaburgalarındaki iç çatlaklar.",
    "Gövde çok kalındır. Kaburgalar erken dolar, gövdedeki fazla metal ise onların yanından geçip çapağa akmak zorundadır. Bu sırada dolmuş kaburgaları keserek geçer.",
    "Ön biçimde daha ince bir gövde ve daha büyük köşe yarıçapları kullanılır.",
    "Çatlaklar dışarıdan görünmez, yalnızca ultrasonik veya benzeri muayenelerle bulunur.",
  ],
  small_fillets: [
    "Kalıptaki köşe yarıçapının metal akışına etkisi.",
    "Yarıçap küçükse metal köşeyi izleyemez. Bir boşluk bırakır, sonra geri gelip kendi üzerine katlanır. Yarıçap büyükse eğriyi izler ve boşluğu doldurur.",
    "Bol köşe yarıçapları ve son biçime yakın ön biçimler kullanılır.",
    "Küçük yarıçap parçada soğuk birleşmeye yol açar; gerilme köşede yığıldığı için kalıp da çatlar.",
  ],
  wavy_edges: [
    "Haddelenmiş sacın ortası düzken kenarları dalgalıdır.",
    "Hadde kuvveti merdaneleri eğer, bu yüzden aralık kenarlarda daha dardır. Kenarlar ortadan daha ince ve uzun olur. Orta bölüm onları tutar, kenarlar burkulur.",
    "Merdaneler bombeli taşlanır, destek merdanesi veya merdane eğme düzeni kullanılır, paso başına kuvvet azaltılır.",
    "Sac düz durmaz, sonraki kesme ve şekillendirmede sorun çıkarır.",
  ],
  zipper_cracks: [
    "Haddelenmiş sacın orta çizgisi boyunca bir sıra çatlak.",
    "Merdaneler eğilmiştir, bu yüzden kenarlar ortadan çok uzar ve ortayı çeker. Metalin sünekliği azsa ortada yırtılır.",
    "Merdane bombesi düzeltilir, yeterli sünekliğin olduğu sıcaklıkta haddelenir ya da pasolar arasında tavlama yapılır.",
    "Sacın en iyi bölümü kaybedilir, bir sonraki pasoda sac tamamen yırtılabilir.",
  ],
  edge_cracks: [
    "Haddelenmiş sacın kenarlarından içeri uzanan kısa çatlaklar.",
    "Kenarlar yana yayılabilir ve temas basıncını kaybeder, bu yüzden hadde yönünde çekilir. Süneklik düşük veya kenar kötüyse yırtılır.",
    "Doğru bombe ve kenar merdaneleri kullanılır, hasarlı kenarlar kesilir, süneklik artırılır.",
    "Kenarların kesilmesi gerekir, bu da malzeme kaybıdır. Derin bir çatlak şeridi haddede koparabilir.",
  ],
  alligatoring: [
    "Haddelenen slabın ucu orta düzlemden ayrılır ve ağız gibi açılır.",
    "Yüzey tabakaları çekirdekten çok şekil değiştirir. Merkezdeki, örneğin dökümden kalan zayıf yerlerle birlikte bu, slabı merdanelerden çıkarken yarar.",
    "Sağlam külçelerle başlanır ve slabı bütün kalınlığınca şekillendiren ezmeler seçilir.",
    "Yarılan uç kesilmelidir; açık bir uç sonraki merdanelere zarar verebilir.",
  ],
  surface_cracking: [
    "Ekstrüzyon ürününün yüzeyinde, çoğu kez eşit aralıklı enine çatlaklar; çam ağacı çatlağı da denir.",
    "Yüksek hız, sürtünme ve sıcaklık yüzeyi, tane sınırları zayıflayana kadar ısıtır. Kalıptaki sürtünme yüzeyi yırtıp açar.",
    "Takoz sıcaklığı ve ekstrüzyon hızı düşürülür.",
    "Ürün hurdadır ya da talaşlı işlenmelidir. Bu yüzden hızı çoğu kez pres değil alaşım belirler.",
  ],
  pipe: [
    "Ekstrüzyon çubuğunun sonunda huni biçimli bir boşluk ya da bir oksit çizgisi.",
    "Takozun merkezi, sürtünmenin tuttuğu dış bölümden hızlı akar. Sona doğru takozun oksitli kabuğu ortaya çekilir.",
    "Sürtünme ve sıcaklık farkları azaltılır, takoz yüzeyi tornalanır, takozun son bölümü kovanda bırakılır.",
    "Etkilenen boy kesilip atılmalıdır. Gözden kaçarsa çubuğun çekirdeği zayıf kalır.",
  ],
  chevron: [
    "Ekstrüzyon veya çekme çubuğunun içinde, dışarıdan görünmeyen ok biçimli çatlaklar.",
    "Kalıp açısı büyük, kesit daralması küçükse yalnızca dış tabaka şekil değiştirir. Bu tabaka katı çekirdeği sürükler, çekirdek çekme altında tekrar tekrar kopar.",
    "Daha küçük kalıp açısı, daha büyük kesit daralması ve temiz malzeme kullanılır.",
    "Çubuk kusursuz görünür ama kullanımda kırılabilir. Bu yüzden güvenlik açısından önemli parçalar ultrasonla muayene edilir.",
  ],
};
