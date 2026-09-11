# Kontakt a analytika – konfigurace nasazení

Veřejný kontakt je statický `mailto:` handoff (JAI-021). Landing page obsahuje jeden přístupný primární CTA s pevným příjemcem `l.hefner@mediamaker.cz`, pevným předmětem a pevnou českou šablonou otázek. Žádný uživatelský text se neinterpoluje do `mailto:` URL, nic se neukládá do browser storage a aplikace netvrdí otevření klienta, odeslání ani doručení e-mailu. Záložní viditelná adresa a odkaz na informace o zpracování osobních údajů zůstávají dostupné.

Veřejný serverový adapter `POST ./api/lead` je retired a není součástí artefaktu: `api/lead.php`, `api/src/Lead.php`, `src/leadApi.ts` a jejich testy byly odstraněny. Sdílený souborový rate limiter žije v `api/src/RateLimit.php` (`Jolandai\Shared\FileRateLimiter`) a slouží pouze analytickému API.

Build prerequisite je PHP 8.4+ a přesně `composer install --no-dev --classmap-authoritative`; potom `pnpm build:apache` vytvoří a ověří samostatný Apache artefakt v `dist/`. Ten obsahuje frontend, `api/analytics.php`, `api/src/Analytics.php`, `api/src/RateLimit.php`, `api/src/RuntimeConfig.php` a produkční `vendor/` včetně `vendor/autoload.php`; `dist/api/src/` a `dist/vendor/` jsou chráněné před přímým HTTP přístupem. Webglobe nemusí poskytovat Composer, proto se `vendor/` připraví mimo hosting. `vendor/` není verzován.

Nastavte v prostředí serveru (nikoli ve frontendu):

* `MAIL_TRANSPORT` – `smtp` nebo `php_mail`; výchozí je `smtp`. Slouží pouze pro owner-only magic linky analytického dashboardu, nikoli pro veřejný kontakt.
* při `smtp` jsou povinné `SMTP_HOST`, `SMTP_PORT`, `SMTP_ENCRYPTION`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`; `SMTP_ENCRYPTION` je `starttls` nebo `ssl` a `SMTP_USER`/`SMTP_FROM` musí být platné e-mailové adresy
* při `php_mail` je povinné pouze `SMTP_FROM`; hosting musí mít povolenou PHP funkci `mail()`

Nikdy nezapisujte hesla, payload ani IP do logů. `REMOTE_ADDR` je použit přímo; `X-Forwarded-For` se nedůvěřuje. Live mail delivery, HTTPS, runtime bezpečnostní hlavičky a rollback zůstávají **OPEN**.

## Analytics MVP

Po nahrání artefaktu lze konfiguraci vytvořit přes `/installer/`. Pokud hosting dovolí vlastní runtime proměnnou, dočasně nastavte `JAI_INSTALLER_KEY` (minimálně 20 znaků). Jinak vytvořte přes správu souborů `installer/.installer-key` se stejným klíčem. Spusťte průvodce, zvolte SMTP nebo PHP `mail()` a doplňte údaje podle volby; po dokončení klíč odstraňte, souborovou variantu průvodce odstraní sám. Instalátor konfiguraci uloží do neveřejného souboru mimo document root, nastaví adresáře `0700` a konfiguraci `0600`, a po první instalaci se uzamkne.

Analytika je anonymní a same-origin. Veřejný endpoint přijímá pouze `page_loaded`, `cta_started` a `contact_mailto_clicked`; odmítá PII, raw URL/body/IP, cookies, fingerprint, visitor ID i volné hodnoty. Server interně přidává pouze omezené RED/USE evidence pro analytics API.

Aktivace je fail-closed a vyžaduje runtime konfiguraci:

* `ANALYTICS_ENABLED=1`
* `ANALYTICS_DB_PATH=/private/path/jolandai-analytics.sqlite` — absolutní zapisovatelná cesta mimo document root
* `ANALYTICS_PUBLIC_URL=https://bucifalek.cz/analytics/`
* volitelně `JAI_BUILD_ID` a `ANALYTICS_RATE_LIMIT_DIR`

Raw anonymní události se mažou po 30 dnech, denní agregace po 12 měsících a auth audit po 90 dnech. Dashboard `/analytics/` je chráněný jednorázovým magic linkem platným 24 hodin; token se ukládá pouze jako hash a session používá Secure/HttpOnly/SameSite cookie. JAI-019/LLM integrace není součástí MVP. Target-host ověření, právní schválení a produkční aktivace zůstávají samostatnou branou JAI-018.
