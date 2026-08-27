# Lead adapter – konfigurace nasazení

Adapter přijímá relativní `POST ./api/lead` jako JSON a posílá pouze plain-text e-mail přes autentizované SMTP. Relativní cesta zachovává funkčnost při nasazení do kořene i podadresáře. Build prerequisite je PHP 8.4+ a přesně `composer install --no-dev --classmap-authoritative`; potom `pnpm build:apache` vytvoří a ověří samostatný Apache artefakt v `dist/`. Ten obsahuje frontend, `api/lead.php`, `api/src/Lead.php` a produkční `vendor/` včetně `vendor/autoload.php`; `dist/api/src/` a `dist/vendor/` jsou chráněné před přímým HTTP přístupem. Webglobe nemusí poskytovat Composer, proto se `vendor/` připraví mimo hosting. `vendor/` není verzován.

Nastavte v prostředí serveru (nikoli ve frontendu):

* povinné `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` – runtime hodnoty odesílatele; `SMTP_USER` a `SMTP_FROM` musí být platné e-mailové adresy
* volitelné `LEAD_RATE_LIMIT_DIR` – neveřejný zapisovatelný adresář; výchozí je systémový temp. Adapter průběžně odstraňuje rate-limit stavy po vypršení desetiminutového okna.

Příjemce je pevně `l.hefner@mediamaker.cz`; SMTP endpoint je pevně `mail.webglobe.cz:587` se STARTTLS a patnáctisekundovým timeoutem. Chybějící nebo neplatná SMTP konfigurace je odmítnuta bez odeslání. Nikdy nezapisujte hesla, payload ani IP do logů. `REMOTE_ADDR` je použit přímo; `X-Forwarded-For` se nedůvěřuje. Live Webglobe delivery, HTTPS, runtime bezpečnostní hlavičky a rollback zůstávají **OPEN**.
