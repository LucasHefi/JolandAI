# JolandAI — nastavení Apache produkce

Tento soubor je návod k artefaktu `dist/`. Ostrá konfigurace se nastavuje v hostingu nebo v Apache/PHP runtime, ne úpravou PHP zdrojového kódu.

## Nejjednodušší cesta: instalátor

1. Preferovaně v hostingu dočasně nastavte `JAI_INSTALLER_KEY` jako náhodný klíč dlouhý alespoň 20 znaků. Pokud Webglobe nepovoluje vlastní proměnné, zkopírujte `installer/.installer-key.example` na `public_html/installer/.installer-key`, přepište jeho obsah vlastním klíčem a uložte.
2. Otevřete `https://vaše-doména.cz/installer/`.
3. Zvolte způsob odesílání. U SMTP zadejte server, port, zabezpečení, mailbox a heslo; u PHP `mail()` stačí pouze odesílatel/From. Zkontrolujte automaticky navrženou URL analytiky.
4. Instalátor ověří PHP, rozšíření a HTTPS, vytvoří soukromé adresáře mimo document root a uloží konfiguraci s právy `0600`.
5. Po dokončení ihned odstraňte `JAI_INSTALLER_KEY` z hostingu. Při souborové variantě instalátor `.installer-key` smaže sám. Instalátor se po vytvoření konfigurace sám uzamkne.

Instalátor nic neposílá testovacím e-mailem a nepřepisuje existující konfiguraci. Pokud hosting nedovolí vytvořit privátní adresář nad document rootem, zobrazí `BLOCKED` a instalaci bezpečně zastaví. Soubor `.installer-key` je přes přiložený `.htaccess` zakázaný pro HTTP čtení.

## 1. Připravit artefakt

Na lokálním počítači v kořeni projektu spusťte:

```bash
composer install --no-dev --classmap-authoritative
npx --yes pnpm@10.12.4 build:apache
```

Na server nahrajte celý obsah adresáře `dist/` do document rootu nebo zvoleného podadresáře. Nenahrávejte celý repozitář.

## 2. Co nastavit v hostingu

V administračním panelu hostingu nastavte PHP 8.4+ a rozšíření `PDO_SQLITE` a `OpenSSL`. Apache musí povolit `mod_rewrite`, HTTPS a `.htaccess`.

Použijte proměnné z `production-config.example.env` jako checklist. Skutečné hodnoty nastavte jako environment variables v hostingu, PHP-FPM poolu, VirtualHostu nebo jiném neveřejném runtime mechanismu:

- `MAIL_TRANSPORT` — `smtp` (výchozí, autentizované SMTP) nebo `php_mail` (vestavěná PHP `mail()` bez SMTP přihlašovacích údajů); slouží pouze pro owner-only magic linky analytiky, veřejný kontakt je statický mailto CTA;
- při `smtp`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_ENCRYPTION`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`;
- při `php_mail`: pouze `SMTP_FROM`; funkce `mail()` musí být povolená a nakonfigurovaná hostingem;
- `ANALYTICS_ENABLED=1` — explicitní zapnutí analytiky;
- `ANALYTICS_DB_PATH` — absolutní zapisovatelná cesta mimo document root, například `/home/USER/private/jolandai-analytics.sqlite`;
- `ANALYTICS_PUBLIC_URL` — veřejná URL dashboardu včetně koncového lomítka, například `https://example.cz/analytics/`;
- `JAI_BUILD_ID` — krátký identifikátor nasazeného buildu;
- `ANALYTICS_RATE_LIMIT_DIR` — neveřejný zapisovatelný adresář pro analytický rate-limit.

Soubor `production-config.example.env` je pouze manuální fallback/checklist. Nevyplňujte do něj produkční heslo a necommitujte žádné tajné hodnoty. Samotná úprava tohoto souboru konfiguraci nespustí; pro běžné nasazení použijte instalátor.

## 3. Ověření po nahrání

1. Otevřete landing page a ověřte načtení CSS/JS bez chyb v konzoli.
2. Otevřete `/analytics/`; bez session se musí zobrazit přístupová stěna.
3. Klikněte na **Vyžádat přístupový odkaz** a ověřte doručení do schválené runtime schránky.
4. Otevřete magic link, ověřte dashboard, grafy, KPI a tlačítko **Odhlásit**.
5. Ověřte, že `ANALYTICS_DB_PATH` není dostupná přes HTTP a že databáze není uvnitř document rootu.
6. Na landing page ověřte primární mailto CTA: odkaz vede na `mailto:l.hefner@mediamaker.cz` s pevným předmětem a šablonou otázek; aplikace nic neodesílá ani nepotvrzuje doručení.

Produkční aktivaci proveďte až po HTTPS, SMTP, filesystem, retention, GDPR/privacy, rollback a owner/Pi review kontrole. Lokální `build:apache` není důkazem správné konfigurace konkrétního hostingu.

U varianty PHP `mail()` není SMTP server ani mailbox aplikace známý ani nastavovaný. O doručení se stará lokální poštovní konfigurace hostingu; instalátor proto neposílá testovací zprávu a doručení je nutné ověřit po instalaci skutečným magic linkem.

## 4. Bezpečnostní minimum

- Do veřejného adresáře neukládejte hesla, tokeny ani skutečný `.env` soubor.
- Nepoužívejte `X-Forwarded-For` jako důvěryhodnou identitu.
- Neměňte `api/analytics.php` kvůli zadání SMTP příjemce.
- Analytics dashboard je interní a není odkazovaný z veřejné navigace.
