<?php
declare(strict_types=1);

use Jolandai\Runtime\RuntimeConfig;

require dirname(__DIR__) . '/api/src/RuntimeConfig.php';

function installer_h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function installer_https(): bool
{
    return strtolower((string)($_SERVER['HTTPS'] ?? '')) === 'on' || (string)($_SERVER['SERVER_PORT'] ?? '') === '443';
}

function installer_local_request(): bool
{
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    return in_array($ip, ['127.0.0.1', '::1'], true);
}

function installer_private_paths(): array
{
    $configPath = RuntimeConfig::configPath();
    if ($configPath === null) throw new RuntimeException('private runtime path cannot be determined');
    $privateRoot = dirname($configPath);
    return [
        'config' => $configPath,
        'root' => $privateRoot,
        'analytics' => $privateRoot . '/analytics',
        'analytics_rate' => $privateRoot . '/analytics-rate',
        'database' => $privateRoot . '/analytics/analytics.sqlite',
    ];
}

function installer_detect_public_url(): string
{
    $scheme = installer_https() ? 'https' : 'http';
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'example.cz');
    $script = (string)($_SERVER['SCRIPT_NAME'] ?? '/installer/index.php');
    $base = rtrim(str_replace('\\', '/', dirname(dirname($script))), '/');
    return $scheme . '://' . $host . ($base === '' ? '/' : $base . '/') . 'analytics/';
}

function installer_existing_config(): bool
{
    try {
        $paths = installer_private_paths();
        return is_file($paths['config']);
    } catch (Throwable) {
        return false;
    }
}

/** @return array{value:string,source:'env'|'file'}|null */
function installer_expected_key(): ?array
{
    $environmentKey = trim((string)(getenv('JAI_INSTALLER_KEY') ?: ''));
    if ($environmentKey !== '') return strlen($environmentKey) >= 20 ? ['value' => $environmentKey, 'source' => 'env'] : null;
    $keyPath = __DIR__ . DIRECTORY_SEPARATOR . '.installer-key';
    if (!is_file($keyPath)) return null;
    @chmod($keyPath, 0600);
    $fileKey = trim((string)@file_get_contents($keyPath));
    return strlen($fileKey) >= 20 ? ['value' => $fileKey, 'source' => 'file'] : null;
}

function installer_session_directory(): string
{
    $directory = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'jolandai-installer-sessions';
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) throw new RuntimeException('installer session directory cannot be created');
    @chmod($directory, 0700);
    if (!is_writable($directory)) throw new RuntimeException('installer session directory is not writable');
    return $directory;
}

function installer_checks(): array
{
    $checks = [];
    $checks[] = ['label' => 'PHP 8.4+', 'ok' => PHP_VERSION_ID >= 80400, 'value' => PHP_VERSION];
    $checks[] = ['label' => 'PDO SQLite', 'ok' => extension_loaded('pdo_sqlite'), 'value' => extension_loaded('pdo_sqlite') ? 'dostupné' : 'chybí'];
    $checks[] = ['label' => 'OpenSSL', 'ok' => extension_loaded('openssl'), 'value' => extension_loaded('openssl') ? 'dostupné' : 'chybí'];
    $checks[] = ['label' => 'HTTPS', 'ok' => installer_https() || installer_local_request(), 'value' => installer_https() ? 'aktivní' : (installer_local_request() ? 'lokální výjimka' : 'chybí')];
    try {
        $paths = installer_private_paths();
        $parent = dirname($paths['root']);
        $checks[] = ['label' => 'Soukromý adresář mimo document root', 'ok' => is_writable($parent), 'value' => $paths['root']];
    } catch (Throwable $error) {
        $checks[] = ['label' => 'Soukromý adresář mimo document root', 'ok' => false, 'value' => 'nelze určit'];
    }
    return $checks;
}

function installer_render(array $state, array $checks, array $values = []): never
{
    $errors = $state['errors'] ?? [];
    $success = (string)($state['success'] ?? '');
    $locked = (bool)($state['locked'] ?? false);
    $keyConfigured = installer_expected_key() !== null;
    $publicUrl = (string)($values['ANALYTICS_PUBLIC_URL'] ?? installer_detect_public_url());
    $mailTransport = (string)($values['MAIL_TRANSPORT'] ?? 'smtp');
    $smtpHost = (string)($values['SMTP_HOST'] ?? 'smtp.example.com');
    $smtpPort = (string)($values['SMTP_PORT'] ?? '587');
    $smtpEncryption = (string)($values['SMTP_ENCRYPTION'] ?? 'starttls');
    $smtpUser = (string)($values['SMTP_USER'] ?? '');
    $smtpFrom = (string)($values['SMTP_FROM'] ?? '');
    ?><!doctype html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>JolandAI instalátor</title><style>
:root{color-scheme:dark;--bg:#081011;--surface:#142021;--text:#f4f6f4;--muted:#a5b2af;--coral:#ff9278;--blue:#9adcf2;--border:#ffffff26}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 80% 0,#39797d29,transparent 40rem),var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}main{max-width:780px;margin:auto;padding:40px 20px 70px}h1{font-size:clamp(2.2rem,7vw,5rem);line-height:.98;letter-spacing:-.06em;margin:0 0 18px}h2{margin:30px 0 12px;font-size:1.2rem}.eyebrow{color:var(--coral);font-size:.72rem;font-weight:800;letter-spacing:.16em}.intro{color:var(--muted);max-width:650px}.panel{padding:22px;border:1px solid var(--border);border-radius:16px;background:#ffffff0b;margin-top:20px}label{display:block;margin-top:15px;color:var(--muted);font-size:.86rem}input,select{display:block;width:100%;min-height:44px;margin-top:6px;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:#0004;color:var(--text);font:inherit}input:focus,select:focus{outline:2px solid var(--blue);outline-offset:2px}button{min-height:45px;margin-top:22px;padding:0 18px;border:0;border-radius:9px;background:var(--coral);color:#241311;font:inherit;font-weight:800;cursor:pointer}.notice,.error,.success{padding:13px 15px;border-radius:9px;margin:14px 0}.notice{background:#ffffff0b;color:var(--muted)}.error{border:1px solid #ff927866;background:#ff927817}.success{border:1px solid #76cfc677;background:#76cfc614}.checks{display:grid;gap:8px;margin:0;padding:0;list-style:none}.checks li{display:flex;justify-content:space-between;gap:18px;padding:10px 0;border-bottom:1px solid var(--border)}.checks strong{color:#76cfc6}.checks .fail strong{color:var(--coral)}code{color:var(--blue);overflow-wrap:anywhere}small{color:var(--muted)}
</style></head><body><main><p class="eyebrow">JOLANDAI / INSTALLER</p><h1>Bezpečné nastavení.</h1><p class="intro">Průvodce připraví soukromé adresáře a runtime konfiguraci pro anonymní analytiku. Skutečné heslo se uloží pouze mimo document root.</p>
<?php if ($locked): ?><div class="success"><strong>Instalátor je uzamčen.</strong><br>Konfigurace už existuje. Pro další změny použijte hosting/PHP runtime; instalátor ji z bezpečnostních důvodů nepřepisuje.</div><?php else: ?>
<section class="panel"><h2>Kontrola hostingu</h2><ul class="checks"><?php foreach ($checks as $check): ?><li class="<?= $check['ok'] ? '' : 'fail' ?>"><span><?= installer_h((string)$check['label']) ?></span><strong><?= $check['ok'] ? 'PASS' : 'BLOCKED' ?> · <?= installer_h((string)$check['value']) ?></strong></li><?php endforeach; ?></ul></section>
<?php if (!$keyConfigured): ?><p class="error"><strong>Chybí instalační klíč.</strong> Nastavte `JAI_INSTALLER_KEY` v PHP/hosting runtime, nebo vytvořte `installer/.installer-key`, a stránku načtěte znovu. Po instalaci klíč odstraňte.</p><?php endif; ?>
<?php foreach ($errors as $error): ?><p class="error"><?= installer_h((string)$error) ?></p><?php endforeach; ?>
<form class="panel" method="post" autocomplete="off"><h2>Konfigurace</h2><input type="hidden" name="csrf" value="<?= installer_h((string)$state['csrf']) ?>"><label>Dočasný instalační klíč<input type="password" name="installer_key" required minlength="20"></label><label>Způsob odesílání e-mailů<select name="mail_transport" required><option value="smtp"<?= $mailTransport === 'smtp' ? ' selected' : '' ?>>SMTP server (doporučeno)</option><option value="php_mail"<?= $mailTransport === 'php_mail' ? ' selected' : '' ?>>PHP mail() (bez SMTP údajů)</option></select></label><label data-smtp-field>SMTP server<input type="text" name="smtp_host" value="<?= installer_h($smtpHost) ?>" placeholder="smtp.example.com"></label><label data-smtp-field>SMTP port<input type="number" name="smtp_port" value="<?= installer_h($smtpPort) ?>" min="1" max="65535"></label><label data-smtp-field>SMTP zabezpečení<select name="smtp_encryption"><option value="starttls"<?= $smtpEncryption === 'starttls' ? ' selected' : '' ?>>STARTTLS (obvykle port 587)</option><option value="ssl"<?= $smtpEncryption === 'ssl' ? ' selected' : '' ?>>SSL/TLS (obvykle port 465)</option></select></label><label data-smtp-field>SMTP mailbox<input type="email" name="smtp_user" value="<?= installer_h($smtpUser) ?>"></label><label data-smtp-field>SMTP heslo<input type="password" name="smtp_password" autocomplete="new-password"></label><label>Odesílatel / From<input type="email" name="smtp_from" value="<?= installer_h($smtpFrom ?: $smtpUser) ?>" required></label><label>Veřejná URL analytiky<input type="url" name="public_url" value="<?= installer_h($publicUrl) ?>" required></label><p class="notice"><small>U volby PHP mail() vyplňte pouze adresu odesílatele. Funkce musí být povolená a nakonfigurovaná hostingem.</small></p><button type="submit">Vytvořit bezpečné nastavení</button></form>
<p class="notice"><small>Instalátor nic neodesílá testovacím e-mailem. Po dokončení ověřte magic link ručně a dočasný <code>JAI_INSTALLER_KEY</code> odstraňte.</small></p>
<script>const transport=document.querySelector('[name="mail_transport"]');const fields=[...document.querySelectorAll('[data-smtp-field]')];function syncSmtpFields(){const smtp=transport?.value==='smtp';fields.forEach((field)=>{field.hidden=!smtp;const input=field.querySelector('input,select');if(input){input.disabled=!smtp;input.required=smtp;}})}transport?.addEventListener('change',syncSmtpFields);syncSmtpFields();</script>
<?php endif; ?><section class="panel"><h2>Bezpečnostní zásada</h2><p class="intro">Nikdy neukládejte skutečné SMTP heslo do veřejného adresáře, Git repozitáře, screenshotu ani logu. Databáze analytiky a rate-limit adresáře musí zůstat mimo document root.</p></section></main></body></html><?php
    exit;
}

$secure = installer_https();
try {
    session_save_path(installer_session_directory());
} catch (Throwable) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Instalátor nemůže vytvořit bezpečné session úložiště.';
    exit;
}
session_name('jai_installer');
session_set_cookie_params(['path' => '/installer/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
session_start();
if (!isset($_SESSION['csrf']) || !is_string($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
$checks = installer_checks();
$state = ['csrf' => $_SESSION['csrf'], 'errors' => [], 'success' => '', 'locked' => installer_existing_config()];
$values = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST' && !$state['locked']) {
    $values = [
        'MAIL_TRANSPORT' => strtolower(trim((string)($_POST['mail_transport'] ?? ''))),
        'SMTP_HOST' => trim((string)($_POST['smtp_host'] ?? '')),
        'SMTP_PORT' => trim((string)($_POST['smtp_port'] ?? '')),
        'SMTP_ENCRYPTION' => strtolower(trim((string)($_POST['smtp_encryption'] ?? ''))),
        'SMTP_USER' => trim((string)($_POST['smtp_user'] ?? '')),
        'SMTP_FROM' => trim((string)($_POST['smtp_from'] ?? '')),
        'ANALYTICS_PUBLIC_URL' => trim((string)($_POST['public_url'] ?? '')),
    ];
    $key = (string)($_POST['installer_key'] ?? '');
    $expectedKeyData = installer_expected_key();
    $expectedKey = $expectedKeyData['value'] ?? '';
    if (!$secure && !installer_local_request()) $state['errors'][] = 'Instalace je povolena pouze přes HTTPS.';
    if ($expectedKey === '' || strlen($expectedKey) < 20 || !hash_equals($expectedKey, $key)) $state['errors'][] = 'Instalační klíč je neplatný nebo není nastavený.';
    if (!hash_equals((string)$_SESSION['csrf'], (string)($_POST['csrf'] ?? ''))) $state['errors'][] = 'Platnost formuláře vypršela. Načtěte stránku znovu.';
    if (!in_array($values['MAIL_TRANSPORT'], ['smtp', 'php_mail'], true)) $state['errors'][] = 'Způsob odesílání musí být SMTP nebo PHP mail().';
    if (filter_var($values['SMTP_FROM'], FILTER_VALIDATE_EMAIL) === false) $state['errors'][] = 'Odesílatel musí být platná e-mailová adresa.';
    $password = (string)($_POST['smtp_password'] ?? '');
    $smtpPort = filter_var($values['SMTP_PORT'], FILTER_VALIDATE_INT);
    $validHost = filter_var($values['SMTP_HOST'], FILTER_VALIDATE_IP) !== false || preg_match('/^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$/', $values['SMTP_HOST']) === 1;
    if ($values['MAIL_TRANSPORT'] === 'smtp') {
        if (filter_var($values['SMTP_USER'], FILTER_VALIDATE_EMAIL) === false) $state['errors'][] = 'SMTP mailbox musí být platná e-mailová adresa.';
        if ($password === '' || strlen($password) > 512) $state['errors'][] = 'SMTP heslo musí být vyplněné a mít nejvýše 512 znaků.';
        if (!$validHost) $state['errors'][] = 'SMTP server musí být platný hostname nebo IP adresa.';
        if ($smtpPort === false || $smtpPort < 1 || $smtpPort > 65535) $state['errors'][] = 'SMTP port musí být číslo od 1 do 65535.';
        if (!in_array($values['SMTP_ENCRYPTION'], ['starttls', 'ssl'], true)) $state['errors'][] = 'SMTP zabezpečení musí být STARTTLS nebo SSL/TLS.';
    } elseif (!function_exists('mail')) {
        $state['errors'][] = 'PHP mail() není na tomto hostingu dostupná. Zvolte SMTP nebo funkci povolte u poskytovatele.';
    }
    if (!preg_match('~^https?://[^/?#]+(?:/[^?#]*)?/?$~', $values['ANALYTICS_PUBLIC_URL'])) $state['errors'][] = 'Veřejná URL analytiky musí být absolutní HTTPS/HTTP URL bez query stringu.';
    if (filter_var($values['ANALYTICS_PUBLIC_URL'], FILTER_VALIDATE_URL) === false) $state['errors'][] = 'Veřejná URL analytiky není platná.';
    if (count(array_filter($checks, static fn(array $check): bool => !$check['ok'])) > 0) $state['errors'][] = 'Kontrola hostingu obsahuje BLOCKED položku.';

    if ($state['errors'] === []) {
        try {
            $paths = installer_private_paths();
            foreach ([$paths['root'], $paths['analytics'], $paths['analytics_rate']] as $directory) {
                if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) throw new RuntimeException('private directory cannot be created');
                @chmod($directory, 0700);
                if (!is_writable($directory)) throw new RuntimeException('private directory is not writable');
            }
            $config = [
                'MAIL_TRANSPORT' => $values['MAIL_TRANSPORT'],
                'SMTP_FROM' => $values['SMTP_FROM'],
                'ANALYTICS_ENABLED' => '1',
                'ANALYTICS_DB_PATH' => $paths['database'],
                'ANALYTICS_PUBLIC_URL' => rtrim($values['ANALYTICS_PUBLIC_URL'], '/') . '/',
                'JAI_BUILD_ID' => 'installed-' . gmdate('Ymd-His'),
                'ANALYTICS_RATE_LIMIT_DIR' => $paths['analytics_rate'],
                'installed_at' => gmdate('c'),
            ];
            if ($values['MAIL_TRANSPORT'] === 'smtp') {
                $config['SMTP_HOST'] = $values['SMTP_HOST'];
                $config['SMTP_PORT'] = (string)$smtpPort;
                $config['SMTP_ENCRYPTION'] = $values['SMTP_ENCRYPTION'];
                $config['SMTP_USER'] = $values['SMTP_USER'];
                $config['SMTP_PASSWORD'] = $password;
            }
            $temporary = $paths['config'] . '.tmp-' . bin2hex(random_bytes(8));
            $contents = "<?php\ndeclare(strict_types=1);\n\nreturn " . var_export($config, true) . ";\n";
            if (file_put_contents($temporary, $contents, LOCK_EX) === false || !@chmod($temporary, 0600) || !rename($temporary, $paths['config'])) throw new RuntimeException('runtime configuration cannot be written');
            clearstatcache(true, $paths['config']);
            $permissions = fileperms($paths['config']);
            if ($permissions === false || ($permissions & 0077) !== 0) throw new RuntimeException('runtime configuration permissions are unsafe');
            if (($expectedKeyData['source'] ?? '') === 'file') @unlink(__DIR__ . DIRECTORY_SEPARATOR . '.installer-key');
            $state['success'] = 'Nastavení bylo vytvořeno mimo document root. Nyní odstraňte instalační klíč z hostingu nebo souboru a ověřte /analytics/. Instalátor je uzamčen.';
            $state['locked'] = true;
        } catch (Throwable) {
            $state['errors'][] = 'Nastavení se nepodařilo bezpečně uložit. Ověřte práva rodičovského adresáře mimo document root.';
        }
    }
}

installer_render($state, $checks, $values);
