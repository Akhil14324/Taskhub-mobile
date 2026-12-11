#!/usr/bin/env node
// Makes the app's signing key, ONCE, on your own computer: node android-twa/make-signing-key.js
//
// Writes the key and the two values for GitHub's secrets into a folder outside the repository, and writes
// public/.well-known/assetlinks.json (public: the key's fingerprint), which lets the app open the website
// without an address bar. Never commit the key. Losing it means installed apps can no longer be updated.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const PACKAGE = 'com.vgrand.taskhubapp';
const out = process.env.APK_KEY_DIR || path.join(os.homedir(), '.taskhub-apk-key');
const links = process.env.ASSETLINKS_FILE || path.join(__dirname, '..', 'public', '.well-known', 'assetlinks.json');
const keystore = path.join(out, 'release.p12');

if (fs.existsSync(keystore)) {
  console.error(`A key already exists: ${keystore}\nKeep using it. Nothing was changed.`);
  process.exit(1);
}

const openssl = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe']
  .find((cmd) => { try { execFileSync(cmd, ['version'], { stdio: 'ignore' }); return true; } catch { return false; } });
if (!openssl) {
  console.error('OpenSSL was not found. It comes with Git for Windows.');
  process.exit(1);
}

fs.mkdirSync(out, { recursive: true, mode: 0o700 });
const password = crypto.randomBytes(24).toString('base64url');
const keyFile = path.join(out, 'key.pem');
const certFile = path.join(out, 'cert.pem');
const run = (args) => execFileSync(openssl, args, { stdio: 'pipe', env: { ...process.env, KEY_PASSWORD: password, MSYS_NO_PATHCONV: '1' } });

try {
  run(['req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '10000', '-nodes', '-subj', '/CN=TaskHub', '-keyout', keyFile, '-out', certFile]);
  run(['pkcs12', '-export', '-name', 'taskhub', '-inkey', keyFile, '-in', certFile, '-out', keystore, '-passout', 'env:KEY_PASSWORD']);
  const fingerprint = new crypto.X509Certificate(fs.readFileSync(certFile)).fingerprint256;
  fs.writeFileSync(path.join(out, 'ANDROID_KEYSTORE_BASE64.txt'), fs.readFileSync(keystore).toString('base64'), { mode: 0o600 });
  fs.writeFileSync(path.join(out, 'ANDROID_KEYSTORE_PASSWORD.txt'), password, { mode: 0o600 });
  fs.mkdirSync(path.dirname(links), { recursive: true });
  fs.writeFileSync(links, `${JSON.stringify([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [fingerprint] },
  }], null, 2)}\n`);
  console.log(`Key made in ${out}
Fingerprint: ${fingerprint}
Website file: ${links}  (commit this one)

Next, on GitHub: repository > Settings > Secrets and variables > Actions > New repository secret.
  ANDROID_KEYSTORE_BASE64    paste the contents of ANDROID_KEYSTORE_BASE64.txt
  ANDROID_KEYSTORE_PASSWORD  paste the contents of ANDROID_KEYSTORE_PASSWORD.txt
Keep a safe backup of the folder ${out}.`);
} finally {
  // The loose key is inside the password-protected file now.
  fs.rmSync(keyFile, { force: true });
}
