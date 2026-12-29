import type { AboutModule } from '../types';

export const machining: AboutModule = {
  turning: [
    "Parça dönerken takım onun boyunca ilerler ve talaş kaldırır; sonuç bir silindirdir.",
    "İş mili kesme hızını verir, ilerleme takımı her devirde belirli bir yol kadar götürür, talaş derinliği yarıçapın ne kadar küçüleceğini belirler. Metal kesici kenarın önünde kayar ve talaş olarak takımın üzerinden akar.",
    "Torna tezgâhlarında ve tornalama merkezlerinde miller, pimler, burçlar ve hemen hemen bütün yuvarlak parçalar.",
    "Yalnızca dönel yüzeyler yapılır. Uzun ve ince parçalar takımdan kaçarak eğilir; punta veya yatak desteği ister. Isı ve aşınma kesme hızını sınırlar.",
  ],
  passes: [
    "Birkaç pasoda tornalama: önce hızlı ve kaba, sonra ölçü ve yüzey için hafif bir paso.",
    "Kaba işleme malzemenin çoğunu büyük ilerleme ve derinlikle kaldırır. İnce işleme küçük ilerleme, küçük derinlik ve çoğu kez daha yüksek hız kullanır. Çap her pasoda küçülür.",
    "Çubuk, döküm veya dövme parçadan hassas mil yapmanın alışılmış yolu.",
    "Kaba işlemeyi güç ve rijitlik, ince işlemeyi yüzey kalitesi sınırlar. Her pasonun yaklaşması ve dönüşü zaman alır.",
  ],
  taper: [
    "Silindir yerine koni tornalama.",
    "Takım eksen boyunca ve aynı anda enine hareket eder. Sabit devirde kesme hızı çapla birlikte değişir.",
    "Takımların Mors konikleri, konik oturma yüzeyleri, vana parçaları ve mil uçları.",
    "Takım tam merkez yüksekliğinde olmalıdır, yoksa koni eğri çıkar. Küçük açı hataları geçmeyi bozar.",
  ],
  facing: [
    "Takım dönen parçanın ucunda enine ilerler ve onu düzleştirir.",
    "İlerleme radyaldir. Sabit devirde kesme hızı kenardan merkeze doğru sıfıra iner; bu yüzden modern tezgâhlar içeri doğru devri artırır.",
    "Dik uçlar, tam boylar ve düz sızdırmazlık yüzeyleri.",
    "Merkezde takım artık kesmez, ezer. Merkez yüksekliğinde olmayan takım küçük bir çıkıntı bırakır.",
  ],
  grooving: [
    "Dar bir takım, kanal açmak ya da parçayı kesip ayırmak için dönen parçaya dik olarak sokulur.",
    "Kenarın bütün genişliği aynı anda keser ve talaş dar kanaldan çıkmak zorundadır. Kesip ayırmada takım merkeze kadar gider.",
    "Segman ve conta kanalları, diş sonu boşlukları ve parçayı çubuktan ayırmak.",
    "İnce takım kolayca titrer ve kırılır. Derin kanalda talaş sıkışabilir; bu yüzden soğutma sıvısı ve düşük ilerleme gerekir.",
  ],
  threading: [
    "Sivri uçlu bir takım torna tezgâhında vida dişi açar.",
    "Takım her devirde tam bir adım ilerler, bu yüzden izlediği yol bir helistir. Diş tek pasoda açılamayacak kadar derindir; aynı çizgiyi izleyen ve her biri biraz daha derine inen birkaç pasoda yapılır.",
    "Her boyut ve adımda dişler, özel dişler ve bir omuza yakın dişler.",
    "Pafta veya diş ovalamadan yavaştır. İlerleme ile iş mili eşzamanlı kalmalıdır; dişin sonunda takımın çıkacağı bir kanal gerekir.",
  ],
  boring: [
    "Var olan bir delik, tek uçlu bir takımla büyütülür ve daha hassas yapılır.",
    "Parça döner, bir bara takımı deliğe taşır. Takım tezgâhın eksenini izlediği için eğri veya merkezden kaçık bir deliği de düzeltir.",
    "Rulman yatakları, silindirler ve matkaplar için fazla büyük olan hassas delikler.",
    "Bara uzun ve incedir, eğilir ve titrer. Bu yüzden derin ve dar delikler zordur.",
  ],
  drilling: [
    "Helisel matkap dolu malzemede yuvarlak bir delik açar.",
    "Matkap döner ve ekseni boyunca ilerler. İki ağzı keser, helisel kanallar talaşı dışarı, soğutma sıvısını içeri taşır. Merkezdeki enine ağız kesmez, ezer; ilerleme kuvvetinin çoğu buradan gelir.",
    "En yaygın talaşlı işlem: vida, pim ve boru delikleri.",
    "Delik matkaptan biraz büyük ve çok hassas değildir, bu yüzden çoğu kez raybalanır veya delik tornalanır. Derin deliklerde talaşı boşaltmak için ara verilir; matkap başlangıçta kayabilir.",
  ],
  milling: [
    "Çevresinde dişler olan silindirik bir freze düz bir yüzey işler; ekseni yüzeye paraleldir.",
    "Freze döner, tabla parçayı ilerletir. Her diş virgül biçimli bir talaş alır. Zıt yönlü frezelemede talaş ince başlayıp kalınlaşır; eş yönlü frezelemede kalın başlar.",
    "Geniş düz yüzeyler ve biçimli frezelerle profiller.",
    "Dişler sürekli girip çıktığı için kuvvet dalgalanır. Eş yönlü frezeleme daha iyi yüzey verir, ama ilerlemesinde boşluk olmayan bir tezgâh ister.",
  ],
  end_milling: [
    "Yanında ve ucunda dişleri olan bir freze parçanın yan yüzeyini işler.",
    "Freze dik durur ve belirli genişlik ve derinlikteki bir tabakayı çevresiyle kaldırır; bu sırada tabla kenar boyunca ilerler.",
    "Kalıplarda, uçak ve makine parçalarında kenarlar, konturlar, basamaklar ve cepler.",
    "Uzun ve ince freze eğilir, bu yüzden duvar tam düz olmaz. Yüksek hızda küçük pasolar bu hatayı azaltır.",
  ],
  face_milling: [
    "Birkaç kesici uçlu büyük bir freze düz yüzey işler; ekseni yüzeye diktir.",
    "Çevrede aynı anda çok sayıda diş keser, uç kenarları da arkalarındaki yüzeyi düzeltir. Freze çoğu kez parçadan geniştir, bu yüzden tek paso yeter.",
    "Motor blokları, gövdeler ve plakaların düz yüzeyleri, yüksek üretim hızıyla.",
    "Güçlü ve rijit bir tezgâh ister. Bir uç dışarı taşarsa yüzeyde iz bırakır.",
  ],
  broaching: [
    "Çok dişli uzun bir takım parçanın içinden veya üzerinden bir kez çekilir ve biçimi tek strokta bitirir.",
    "Her diş bir öncekinden biraz yüksektir, bu yüzden her biri ince bir tabaka kaldırır. İlk dişler kaba, son dişler ince işler. İlerlemenin yerini diş başına yükselme alır.",
    "Seri üretimde kama kanalları, kamalı delikler, kare delikler ve türbin diski yuvaları.",
    "Broş pahalıdır ve tek bir biçim içindir. Yüzeye düz bir hat boyunca ulaşılabilmelidir; kuvvet yüksektir.",
  ],
  economics: [
    "En iyi kesme hızının aranması; ayrıca ilerleme ve takım burnunun bıraktığı pürüzlülük.",
    "Yüksek hız kesmeyi kısaltır ama takımı hızlı aşındırır, daha çok takım değişimi gerekir. En düşük maliyetin hızı ile en yüksek üretimin hızı farklıdır. İdeal pürüzlülük ilerlemenin karesiyle artar, burun yarıçapıyla azalır.",
    "Seri üretimin planlanması ve teklif hazırlama.",
    "Sonuç Taylor sabitleri C ve n'ye bağlıdır; bunlar tek bir takım, malzeme ve aralık için geçerlidir. Gerçek yüzeyler titreşim ve yığıntı ağız nedeniyle daha pürüzlüdür.",
  ],
};

export const machx: AboutModule = {
  profiling: [
    "Düz bir çizgi yerine eğri bir çizgi boyunca tornalama.",
    "Bilgisayar kontrolü takımı aynı anda boyuna ve enine hareket ettirir; takım ucu parçanın konturunu izler.",
    "Kulplar, memeler, merdaneler ve eğrili ya da köşesi yuvarlatılmış bütün parçalar.",
    "Takım, yan yüzü parçaya değmeden her eğime ulaşmalıdır. Talaş, konturun açısıyla değişir.",
  ],
  form_tool: [
    "Takım parçanın biçimini taşır ve dönen parçaya dik olarak sokulur.",
    "Bütün kenar aynı anda keser ve profili parçaya kopyalanır. Yalnızca kısa bir radyal hareket yeter.",
    "Büyük serilerde kısa profiller: topuzlar, kanallar ve küçük makaralar.",
    "Uzun kesici kenar yüksek kuvvet ve titreşim yaratır, bu yüzden genişlik sınırlıdır. Her biçim kendi takımını ister.",
  ],
  face_grooving: [
    "Dönen parçanın alın yüzeyine halka biçimli bir kanal açılır.",
    "Dar bir takım eksene paralel olarak sokulur. Kanalın dış duvarına sürtmemesi için yan yüzü kavisli olmalıdır.",
    "Flanş ve kapaklarda O-ring ve conta kanalları.",
    "Talaş halkada sıkışır; takım yalnızca belirli bir çap aralığına uyar.",
  ],
  knurling: [
    "Yuvarlak bir yüzeye küçük çıkıntılardan bir desen bastırılır.",
    "Dişli iki sert makara dönen parçaya bastırılır ve üzerinde yuvarlanır. Metal kesilmez, yer değiştirir; bu yüzden çap biraz büyür.",
    "Kulp, topuz ve el vidalarında tutma yüzeyleri; sıkı geçmeler.",
    "Yüksek basınç ince parçaları eğebilir. Çevre uzunluğu desene uymazsa çizgiler çift çıkar.",
  ],
  hole_variants: [
    "Deliğin biçimine göre özel matkaplar: kademeli, konik, çok derin ya da yalnızca başlangıç deliği.",
    "Düz havşa düz bir oturma yüzeyi, konik havşa bir koni, kademeli matkap aynı anda iki çap açar. Punta matkabı başlangıcı verir; namlu matkabı içinden verilen soğutma sıvısıyla derin delik açar.",
    "Vida başı yuvaları, torna için punta delikleri, namlular ve yağ kanalları.",
    "Her takım tek bir biçim veya ölçüye uyar. Derin delme yüksek sıvı basıncı ve iyi kılavuzlama ister.",
  ],
  reaming: [
    "Birkaç düz veya helisel ağızlı bir takım, delinmiş deliğe tam ölçüsünü ve düzgün bir yüzey verir.",
    "Delik milimetrenin onda birkaçı kadar küçük delinir. Rayba yavaş döner, bu ince tabakayı alır ve delikte kendini kılavuzlar.",
    "Merkezleme pimi, yatak ve geçme delikleri.",
    "Var olan deliği izler, konumunu düzeltemez. Pay çok azsa sürtünür, çok fazlaysa yüzeyi bozar.",
  ],
  tapping: [
    "Kılavuz, delinmiş bir deliğe iç diş açar.",
    "Kılavuz, kesme kanalları olan bir vidaya benzer. Döner, her turda bir adım ilerler, sonra ters dönerek çıkar. Önce delik, daha küçük olan kılavuz matkabı çapında delinmelidir.",
    "Somun, gövde ve plakalardaki dişler.",
    "Kılavuz kolay kırılır, özellikle talaşla dolu kör deliklerde. Hız düşük olmalıdır ve iyi yağlama gerekir.",
  ],
  end_milling: [
    "Parmak freze, çevresi ve ucuyla bir kanal veya cep açar.",
    "Freze malzemeye iner, sonra ilerler. Tam genişlikte kanalda çevrenin yarısı keser; bir yan zıt yönlü, öteki yan eş yönlü çalışır.",
    "Kama kanalları, cepler, yuvalar ve kalıplar.",
    "Derin kanallarda talaş yeniden kesilir, takım eğilir veya kırılır. Birkaç sığ paso daha güvenlidir.",
  ],
  form_milling: [
    "Eğri veya açılı profilli bir freze biçimini parçaya kopyalar.",
    "Silindirik frezeleme gibi çalışır, ama dişleri kanalın profilini taşır. Profil tek pasoda çıkar.",
    "Yuvarlak kanallar ve kenarlar, kızak yolları ve dişli dişleri.",
    "Kesme hızı profil boyunca değişir. Freze pahalıdır ve bilenirken profilini korumalıdır.",
  ],
  straddle: [
    "Tek malafadaki iki freze, parçanın iki yanını aynı anda işler.",
    "Frezeler arasındaki ara bilezik uzaklığı tam olarak belirler. Parça aralarından geçer ve iki yüz paralel olur.",
    "Seri üretimde altıgenler, millerdeki düz yüzeyler ve iki paralel yüzlü parçalar.",
    "Genişlik ara bilezikle sabittir; uzun malafa iki kat kuvvetle eğilir.",
  ],
  slitting_saw: [
    "İnce bir disk freze dar bir yarık açar ya da parçayı ikiye böler.",
    "Disk yatay bir malafada döner. Dişleri çevresindedir; yan yüzleri sürtmesin diye hafif içbükey taşlanmıştır.",
    "Vida başı ve kelepçe yarıkları, kesip ayırma.",
    "Disk eğilirse veya ilerleme çok yüksekse kırılır. Talaş dar yarıktan çıkabilmelidir.",
  ],
  sawing: [
    "Dişli, uçsuz bir şerit malzemeyi keser ve yalnızca ince bir yarık kaybettirir.",
    "Şerit iki kasnakta döner ve yavaşça parçaya bastırılır. Dişler sırayla sola ve sağa eğilmiştir; yarık şeritten geniş olur ve şerit sıkışmaz.",
    "Çubuk, boru ve levhaları boyuna kesmek; eğri kesimler de.",
    "Kesim kaba ve çok hassas değildir. Her an en az iki diş temasta olmalıdır, bu yüzden ince malzeme ince diş ister.",
  ],
  gear_shaping: [
    "Dişli dişleri, kendisi de dişli biçiminde olan bir takımla kesilir.",
    "Takım ve taslak, birbirini kavrayan iki dişli gibi birlikte döner. Aynı anda takım aşağı yukarı hareket eder ve her inişte keser. Diş biçimi bu yuvarlanma hareketiyle oluşur.",
    "İç dişliler ve azdırma frezesine yer olmayan, omuza yakın dişliler.",
    "Dönüş stroku kesmediği için azdırmadan yavaştır.",
  ],
  hobbing: [
    "Dişli dişleri, sonsuz vida biçimli bir takımla, azdırma frezesiyle sürekli kesilir.",
    "Azdırma frezesi, kesici ağızları olan bir vidaya benzer. Freze ve taslak sabit oranla döner: tek ağızlı frezenin bir turunda taslak bir diş ilerler. Freze yavaşça diş genişliği boyunca sürülür.",
    "Düz ve helis dişliler, sonsuz vida çarkları ve kamalı miller; dişlilerde en çok kullanılan yöntem.",
    "İç dişli yapılamaz; freze bir omuzun yanında boşluk ister. Çok hassas dişliler sonradan taşlanır.",
  ],
  rack_gear: [
    "Dişler, diş boşluğu biçimindeki bir frezeyle birer birer açılır.",
    "Freze bütün genişlik boyunca bir boşluk açar. Sonra tabla veya divizör parçayı bir diş ilerletir ve sonraki boşluk açılır.",
    "Normal freze tezgâhında kremayerler, tek dişliler ve onarımlar.",
    "Yavaştır. Boşluğun tam biçimi diş sayısına bağlıdır, bu yüzden bir freze bir dizi dişliye ancak yaklaşık uyar.",
  ],
  boring_mill: [
    "Dik duran bir torna: ağır parça dönen bir tablanın üzerindedir.",
    "Tabla düşey eksende döner, takımlar üstten ve yandan gelir. Parçayı kendi ağırlığı tablaya bastırır; düşmemesi için tutulması gerekmez.",
    "Türbin gövdeleri, flanşlar ve tekerlekler gibi büyük, ağır ve kısa parçalar.",
    "Uzun miller için uygun değildir. Tezgâh büyüktür, talaş deliklerde kalır.",
  ],
};
