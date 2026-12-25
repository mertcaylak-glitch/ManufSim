import type { AboutModule } from '../types';

export const tensile: AboutModule = {
  tensile: [
    "Bir metalin dayanımını ve sünekliğini ölçen temel deney: standart bir numune kopana kadar çekilir.",
    "Makine numuneyi yavaşça uzatır, yükü ve uzamayı kaydeder. Metal önce elastik şekil değiştirir, sonra akar ve ölçü boyu boyunca eşit biçimde pekleşir. En büyük yükte bir boyun oluşur, numune orada çanak-koni kırılmasıyla kopar.",
    "Malzeme föyleri ve kalite kontrol için akma dayanımı, çekme dayanımı, uzama ve kesit daralması; şekillendirme hesapları için akma eğrisinin K ve n değerleri.",
    "Düzgün gerinim boyun vermeyle biter, bu yüzden akma eğrisi doğrudan yalnızca o noktaya kadar ölçülür. Dövme ve ekstrüzyonda gerinimler çok daha büyüktür.",
  ],
  point: [
    "Çekme deneyindeki tek bir okumanın değerlendirilmesi: bir yük, bir boy ya da ikisi birden.",
    "Yük ve ilk alan mühendislik gerilmesini, yük ve o anki alan gerçek gerilmeyi verir. Boy değişiminden mühendislik gerinimi ve gerçek gerinim bulunur. Gerinimin elastik bölümü, yani gerilme bölü E, yük kalkınca geri döner.",
    "Numunenin belirli bir andaki durumunu ya da yük kalktıktan sonraki boyunu bulmak.",
    "Alan ile boy arasındaki dönüşüm sabit hacim ve düzgün şekil değiştirme varsayar. Boyun oluştuktan sonra geçerli değildir.",
  ],
  fit2: [
    "Yalnızca iki yük–boy okumasından bulunan akma eğrisi Y_f = K·εⁿ.",
    "Her okuma gerçek gerilmeye ve gerçek gerinime çevrilir. Logaritmik eksenlerde akma eğrisi bir doğrudur: eğimi pekleşme üsteli n, ε = 1'deki değeri dayanım katsayısı K'dır.",
    "Tam bir deney kaydı yokken K ve n için hızlı bir tahmin.",
    "İki nokta her zaman kusursuz bir doğru verir, bu yüzden ölçme hatası fark edilmez. İki okuma da boyun vermeden önceki plastik bölgede olmalıdır.",
  ],
  fit_ls: [
    "Gerçek gerilme–gerinim noktalarından bulunan akma eğrisi Y_f = K·εⁿ; ikiden çok nokta varsa en küçük kareler yöntemi kullanılır.",
    "Gerilme ve gerinimin logaritmaları çizilir, noktalara en iyi uyan doğru geçirilir. Doğrunun eğimi n'dir, kesim noktası K'yı verir.",
    "Şekillendirme kuvvetlerinin hesabı için malzeme verisi; farklı metallerin pekleşmesini karşılaştırmak.",
    "Noktalar mühendislik değerleri değil gerçek değerler olmalı ve düzgün plastik şekil değiştirmeden gelmelidir. Üstel yasa birçok metale iyi uyar, ama hepsine değil.",
  ],
  raw: [
    "Kaydedilmiş bir çekme deneyinin, yük ve boy tablosundan malzeme özelliklerine kadar tam değerlendirmesi.",
    "Elastik bölümün eğimi E'yi, %0.2 kaydırma doğrusu akma dayanımını, en büyük yük çekme dayanımını verir. Plastik bölgedeki noktalardan K ve n, kopan numuneden uzama ve kesit daralması bulunur.",
    "Laboratuvar çalışmaları ve gelen malzemenin kontrolü.",
    "Sonuç ancak okumalar kadar iyidir. Akma yakınında az nokta varsa E ve kaydırmalı akma dayanımı belirsiz kalır.",
  ],
  compression: [
    "Kısa bir silindir iki düz plaka arasında ezilir; bu işleme yığma da denir.",
    "Silindir sabit hacimde kısalır ve genişler, bu yüzden yük sürekli artar. Sürtünme uç yüzeyleri tutar, orta bölüm ise serbestçe yayılır: yan yüzey fıçı gibi şişer.",
    "Dövmedeki büyük gerinimler için akma eğrileri; dökme demir, beton ve seramik gibi gevrek malzemelerin deneyleri.",
    "Boyun oluşmaz, ama sürtünme şekil değiştirmeyi düzensizleştirir ve yükü artırır. Yağlama ve ölçülü bir yükseklik hatayı küçük tutar; ince uzun numune burkulur.",
  ],
  torsion: [
    "Malzemenin kesme altındaki davranışını ölçmek için ince cidarlı bir boru burulur.",
    "Tork, cidarda neredeyse eşit dağılan bir kesme gerilmesi oluşturur; burulma açısı kesme gerinimini verir. Elastik bölgede ikisinin oranı kayma modülü G'dir.",
    "Kesme dayanımı ve kayma modülü; ayrıca çok büyük gerinimlerde akma eğrileri, çünkü deneyi ne boyun verme ne de sürtünme bozar.",
    "Gerilmenin eşit dağılması için cidar ince olmalı, ama burkulacak kadar ince olmamalıdır. Dolu çubukta gerilme merkezden yüzeye doğru değişir.",
  ],
  hardness: [
    "Sert bir bilyenin yüzeye bastırıldığı sertlik deneyi.",
    "Çapı genellikle 10 mm olan bilye birkaç saniye yüklenir. İzin çapı ölçülür; yükün izin küresel alanına oranı Brinell sertliği HB'yi verir.",
    "Dökümler, dövme parçalar ve kaba yapılı diğer metaller, çünkü büyük iz çok sayıda tanenin ortalamasını alır. Çeliklerde çekme dayanımı HB'den tahmin edilebilir.",
    "İz, ince veya bitmiş parçalar için fazla büyüktür. Çok sert metaller bilyeyi ezer; deney çelik bilyeyle yaklaşık 500 HB'de, karbür bilyeyle daha yüksekte sona erer.",
  ],
  vickers_rockwell: [
    "Elmas uçlu iki sertlik deneyi: Vickers'te piramit, Rockwell C'de koni kullanılır.",
    "Vickers deneyinde kare izin köşegenleri mikroskopla ölçülür. Rockwell deneyinde makine, küçük bir ön yük ile tam yük arasındaki derinliği ölçer ve sayıyı doğrudan gösterir.",
    "Vickers her sertlik, ince tabakalar ve küçük alanlar için; Rockwell C üretimde sertleştirilmiş çeliğin hızlı kontrolü için.",
    "Vickers parlatılmış yüzey ve dikkatli ölçüm ister. Rockwell C yumuşak metallere uygun değildir; farklı ölçeklerin sayıları yalnızca dönüşüm tablolarıyla karşılaştırılabilir.",
  ],
  fatigue: [
    "Yorulma, her biri çekme dayanımının çok altında kalan bir yükün defalarca tekrarlanmasıyla oluşan hasardır.",
    "Dönen bir çubuk eğilir, böylece yüzeyi her turda çekme ve basma arasında gidip gelir. Yüzeyde küçük bir çatlak başlar, her çevrimde büyür ve kalan kesit aniden kopana kadar duraklama izleri bırakır. Farklı gerilmelerde yapılan çok sayıda deney S–N eğrisini verir.",
    "Miller, yaylar, dişliler, uçaklar ve yükü değişen bütün diğer parçalar.",
    "Sonuçlar saçılır, bu yüzden çok sayıda numune gerekir. Çeliklerin genellikle bir dayanma sınırı vardır, alüminyumun yoktur. Pürüzlü yüzey, çentik ve korozyon ömrü belirgin biçimde kısaltır.",
  ],
  creep: [
    "Sürünme, sıcak bir malzemenin sabit yük altında yavaş yavaş ve sürekli şekil değiştirmesidir.",
    "Numune bir fırında sabit yük altında asılı durur. Gerinim hızı önce düşer (I. evre), uzun süre sabit kalır (II. evre) ve kopmaya kadar artar (III. evre).",
    "Türbin kanatları, kazanlar, buhar boruları ve diğer sıcak parçalar için malzeme seçmek.",
    "Deneyler yüzlerce veya binlerce saat sürer. Metallerde sürünme genellikle mutlak erime sıcaklığının yaklaşık 0.4 katının üstünde önem kazanır; daha yüksek gerilme veya sıcaklık ömrü çok kısaltır.",
  ],
  rate: [
    "Gerinim hızı duyarlılığı m, bir metalin daha hızlı şekillendirildiğinde ne kadar dayanım kazandığını gösterir: σ = C·ε̇ᵐ.",
    "Aynı malzeme iki gerinim hızında denenir, aynı gerinim ve sıcaklıkta karşılaştırılır. Gerilmelerin oranı ile hızların oranı m'yi verir.",
    "Hızın gerinimden daha önemli olduğu sıcak dövme, haddeleme ve ekstrüzyondaki kuvvetler; m değeri yüksek olan süperplastik malzemeleri bulmak.",
    "Oda sıcaklığında m, metallerin çoğunda sıfıra yakındır. Değerler yalnızca denenen sıcaklık ve hız aralığı için geçerlidir.",
  ],
};
