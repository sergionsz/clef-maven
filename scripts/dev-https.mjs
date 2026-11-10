// Dev server over HTTPS on the LAN, so a phone can use the mic (getUserMedia needs a
// secure context). Creates a self-signed certificate in .cert/ on first run; the phone
// will warn about it once, accept to continue.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';

if (!fs.existsSync('.cert/key.pem')) {
  fs.mkdirSync('.cert', { recursive: true });
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '825',
      '-keyout',
      '.cert/key.pem',
      '-out',
      '.cert/cert.pem',
      '-subj',
      '/CN=bass-trainer-dev',
    ],
    { stdio: 'inherit' },
  );
}

spawn('npx', ['vite', '--host'], { stdio: 'inherit', env: { ...process.env, DEV_HTTPS: '1' } });
