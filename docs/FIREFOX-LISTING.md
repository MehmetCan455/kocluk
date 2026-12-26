# Okulizyon’dan Zirve’ye

## Kısa açıklama

Okulizyon’daki TYT ve AYT denemelerini Zirve Akademi’ye aktar. Uygun video çözümlerinden yanlış soruların görsellerini cihazına kaydet.

## Açıklama

Firefox’ta Okulizyon ve Zirve Akademi hesaplarını aç. Okulizyon öğrenci panelinde Sınav Sonuçları bölümüne git. Bir denemenin detayında “Zirve’ye aktar” düğmesine dokun veya listeden “Zirve’ye toplu aktar” ile birkaç deneme seç.

Aktarım boyunca işlem sekmesini açık ve ön planda tut. Uzantı deneme adını, tarihini ve ders sonuçlarını kontrol eder. Aynı denemeyi yeniden aktarırsan mevcut kaydı korur ve eksik görselleri tekrar dener.

Tam 120 soruluk TYT ve 80 soruluk AYT tabloları desteklenir. Erişebildiğin uyumlu çözüm videolarının ilk saniyelerinde sorunun henüz çözülmediği bir kare aranır. Bazı karelerde işaretler olabilir. Video yoksa sonuçlar görselsiz kaydedilir. Videolar mobil veri kullanabilir.

Bu bağımsız uzantı Zirve Akademi ile çalışır. Okulizyon’un resmî ürünü değildir.

## Gizlilik

Aktarımı kullanıcı başlatır. Uzantı Okulizyon öğrenci sayfasındaki sınav listesini ve seçilen sonuçları okur. Sınav adı, türü, tarihi ve ders bazındaki doğru, yanlış ve boş sayıları açık Zirve Akademi hesabına kaydedilir ve zirveacademy.com ile eşitlenir.

Yanlış sorular için Okulizyon’un sunduğu Orbim video adreslerinden görüntü alınmaya çalışılır. Görseller, soru numarası, konu ve doğru seçenek Zirve’nin aynı tarayıcıdaki yerel veritabanına kaydedilir. Zirve mevcut ve yeni soru görsellerini varsayılan olarak hesabınla eşitler. Ayarlar → Veriler bölümünden bu cihaz için kapatabilirsin. Uzantı Okulizyon parolasını istemez ve reklam ya da analiz hizmeti kullanmaz.

Denemeleri ve fotoğrafları Zirve’de ilgili ekrandan silebilirsin. Eşitleme açıkken silme işlemi eşitlemeye katılan diğer cihazlara da yansır. Hesap verileri ve iletişim bilgileri [Zirve Akademi gizlilik sayfasında](https://zirveacademy.com/#/gizlilik) yer alır.

## Notes for reviewers

The ZIP contains readable JavaScript and no remote executable code. The content scripts add import controls to the Okulizyon student results list and exam detail pages. A user action opens an extension tab to process the selected exams. The extension uses an existing signed-in Zirve Academy tab session in the same profile. Results sync to the user's account. The allowed Orbim video host is used for frame extraction only. Images remain in the local browser database. Both services require accounts. No real student credentials or exam records are included.
