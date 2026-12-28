# ManufSim

ManufSim was written to make the processes of a manufacturing course easier to understand. You change the inputs of a process and see it move, together with the results, charts and a step-by-step solution.

**What it covers**

- Mechanical testing of materials
- Casting
- Forging, rolling, extrusion and wire drawing
- Sheet metal forming
- Machining, grinding and finishing
- Non-traditional machining (EDM, ECM, laser, water jet and others)
- Plastics and composites
- Additive manufacturing

Every process has an animated 2D drawing. The main ones also have a 3D view, and two galleries show how casting and bulk forming defects occur.

**Products** at the top of the menu shows how whole products are made, step by step, in short films: a cola can, a water bottle, a hexagon bolt, a hydraulic cylinder and a pipe elbow. From a step you can open the matching process in the simulator.

Processes with calculations have a **Practice** tab. It asks a question with new numbers each time, checks your answer and shows the solution.

## How to use it

**In your browser, nothing to install:** https://mertcaylak-glitch.github.io/ManufSim/

Choose a process on the left or type its name in the search box, change its inputs and press **Run simulation**. The **TR** / **EN** button at the top left switches between English and Turkish.

**On your own computer:** you need [Node.js](https://nodejs.org) 22.12 or newer. Download the code with the green **Code** button (Download ZIP) or with git, then open a terminal in the project folder:

```bash
git clone https://github.com/mertcaylak-glitch/ManufSim.git
cd ManufSim
npm install
npm run dev
```

Open the address shown in the terminal (usually http://localhost:5173) in your browser.

**As a Mac app (optional):** install Apple's command line tools once with `xcode-select --install`, then run `npm run build`. It takes a minute or two and puts `ManufSim.app` next to the project folder.

---

## Türkçe

ManufSim, imalat dersindeki işlemlerin daha kolay anlaşılması için yazıldı. Bir işlemin girdilerini değiştirip nasıl gerçekleştiğini animasyonla izleyebilir, sonuçları, grafikleri ve adım adım çözümü birlikte görebilirsiniz. Uygulama İngilizce ve Türkçe çalışır; dili sol üstteki **TR** düğmesiyle değiştirebilirsiniz.

**İçindekiler**

- Malzemelerin mekanik testleri
- Döküm
- Dövme, haddeleme, ekstrüzyon ve tel çekme
- Sac metal şekillendirme
- Talaşlı imalat, taşlama ve yüzey bitirme
- Geleneksel olmayan işleme yöntemleri (EDM, ECM, lazer, su jeti ve diğerleri)
- Plastikler ve kompozitler
- Eklemeli imalat

Her işlemin animasyonlu bir 2B çizimi var. Başlıca işlemlerde 3B görünüm, ayrıca döküm ve kütle şekillendirme hatalarının nasıl oluştuğunu gösteren iki galeri bulunuyor.

Menünün en üstündeki **Ürünler**, bazı ürünlerin baştan sona nasıl üretildiğini kısa filmlerle adım adım gösterir: kola kutusu, su şişesi, altıgen başlı cıvata, hidrolik silindir ve boru dirseği. Bir adımdan simülatördeki ilgili işleme geçebilirsiniz.

Hesap yapılan işlemlerde bir **Alıştırma** sekmesi var. Her seferinde yeni sayılarla bir soru sorar, cevabınızı kontrol eder ve çözümü gösterir.

### Nasıl kullanılır

**Tarayıcıda, hiçbir şey kurmadan:** https://mertcaylak-glitch.github.io/ManufSim/

Soldan bir işlem seçin ya da adını arama kutusuna yazın, girdilerini değiştirin ve **Başlat** düğmesine basın.

**Kendi bilgisayarınızda:** [Node.js](https://nodejs.org) 22.12 veya daha yeni bir sürüm kurulu olmalı. Kodu yeşil **Code** düğmesinden (Download ZIP) ya da git ile indirin, ardından proje klasöründe bir terminal açın:

```bash
git clone https://github.com/mertcaylak-glitch/ManufSim.git
cd ManufSim
npm install
npm run dev
```

Terminalde görünen adresi (genellikle http://localhost:5173) tarayıcınızda açın.

**Mac uygulaması olarak (isteğe bağlı):** Apple'ın komut satırı araçlarını bir kez `xcode-select --install` ile kurun, sonra `npm run build` komutunu çalıştırın. İşlem bir iki dakika sürer ve `ManufSim.app` proje klasörünün yanında oluşur.
