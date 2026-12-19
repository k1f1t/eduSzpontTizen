# eduSzpontTizen — E-Dziennik dla Samsung Tizen Smart TV

Aplikacja **Tizen TV Web App** (`tv-samsung`) w minimalistycznej stylistyce **Material Design 3** obsługująca trzy polskie e-dzienniki z deterministyczną nawigacją pilotem (strefy D-pad, Back, klawisze kolorowe oraz `CH▲/CH▼`):

- **Librus** (na podstawie `szkolny-android`):
  - logowanie przez **Konto Librus (e-mail + hasło)**, **Synergia (login + hasło)** oraz **JST (kod + PIN)**,
  - REST API `api.librus.pl/2.0` (`Me`, `Schools`, `Classes`, `Units`, `Users`, `Subjects`, `Classrooms`, `Lessons`, `Timetables` z zastępstwami/odwołaniami/przesunięciami, `Grades`, `BehaviourGrades/Points`, `Attendances` + `Attendances/Types`, `HomeWorks`, `Notes`, `SchoolNotices`, `LuckyNumbers`, `ParentTeacherConferences`),
  - scraping Synergii (`AutoLoginToken` → `moje_zadania`, `informacja`, fallback wiadomości) oraz XML API wiadomości (`wiadomosci.librus.pl/module/...` z kodowaniem Base64).
- **VULCAN** (na podstawie `DzienniczekSzpontniczek`):
  - rejestracja **Token + PIN + Symbol** (z opcją wpisania **własnego adresu serwera API**) oraz dekodowanie zaszyfrowanego kodu **QR (AES-128-ECB)**,
  - generowanie pary kluczy **RSA-2048** + odcisku MD5 PEM + podpisywanie żądań nagłówkami `Signature`, `Digest`, `vCanonicalUrl`, `vDate`,
  - pełne API Hebe (`mobile/grade/*`, `mobile/schedule/withchanges/byPupil`, `mobile/lesson/byPupil`, `mobile/presence/*`, `mobile/exam/byPupil`, `mobile/homework/byPupil`, `mobile/note/byPupil`, `mobile/announcement/byPupil`, `mobile/meetings/byPupil`, `mobile/school/*`, `mobile/messages/*`).
- **eduVULCAN**:
  - pełne logowanie Prometheus (`QueryUserInfo` → `GET /logowanie` → solver **Proof-of-Work CAPTCHA** SHA-256 → `POST /logowanie` → `GET /api/ap` → akceptacja zgód → dekodowanie JWT → rejestracja `mobile/register/jwt` w HebeCE) z opcją podania **własnych adresów serwera** (Prometheus / HebeCE / SSO / Wiadomości / Uczeń),
  - obsługa wiadomości `wiadomosci.eduvulcan.pl` przez SSO WS-Federation (`X-V-AppGuid`, `X-V-RequestVerificationToken`).

## Uruchomienie i budowanie

```bash
# 1. Instalacja zależności
npm install

# 2. Podgląd w przeglądarce z wbudowanym proxy deweloperskim
npm run dev

# 3. Testy jednostkowe
npm test

# 4. Zbudowanie paczki .wgt dla Samsung Tizen TV
npm run package:wgt
```

Wynikowy plik `eduSzpontTizen.wgt` można zainstalować na telewizorze Samsung Smart TV (przez Tizen Studio / `sdb` lub tryb deweloperski TV).

## Companion Proxy dla fizycznego telewizora Tizen TV

W trybie deweloperskim (`npm run dev`) proxy działa automatycznie pod `/api/proxy`.

Na fizycznym telewizorze (`file://` w `.wgt`) zapytania **VULCAN Token+PIN**, **Librus Synergia/JST** oraz **Hebe/HebeCE REST API** działają bezpośrednio dzięki `<access origin="*" subdomains="true"/>` w `config.xml`.
Dla przepływów wymagających własnego Cookie Jar między domenami oraz czytania przekierowań typu `app://librus?code=...` (np. **Konto Librus E-mail**, **`wiadomosci.librus.pl`** oraz pełne **SSO eduVULCAN**) można uruchomić dołączony lekki serwer proxy w sieci lokalnej:

```bash
npm run proxy
# Domyślnie nasłuchuje na porcie 8787 (zmienna PORT)
```

Następnie w aplikacji na TV przejdź do **Konta i Proxy** i wpisz adres np. `http://192.168.1.50:8787`.

## Sterowanie pilotem Samsung TV

- **Strzałki (▲ ▼ ◀ ▶)** — deterministyczna nawigacja strefowa (panel boczny, nagłówki, listy, kolumny planu lekcji)
- **OK / Enter** — wybór elementu / otwarcie pola tekstowego
- **BACK / Return** — powrót z modala / powrót fokusu do panelu bocznego / powrót na Pulpit
- **CH▲ / CH▼** — zmiana tygodnia w Planie lekcji / zmiana okresu w Ocenach
- **Czerwony** — odśwież dane
- **Zielony** — przełącz ucznia
- **Żółty** — Konta i Proxy
- **Niebieski** — Wiadomości
