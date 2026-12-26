import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
if (!existsSync('server/.env')) {
  const env = readFileSync('server/.env.example','utf8')
    .replace(/^JWT_SECRET=.*$/m, 'JWT_SECRET=' + randomBytes(48).toString('hex'));
  writeFileSync('server/.env',env,{flag:'wx',mode:0o600});
  console.log('Created server/.env with a random JWT secret.');
} else console.log('Kept existing server/.env.');
console.log('Start local MongoDB. Run npm run seed once for demo data, then npm run dev.');
