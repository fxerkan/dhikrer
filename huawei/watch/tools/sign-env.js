// Prepares an ephemeral DevEco-style signing config so hvigor signs the lite HAP exactly like the IDE,
// without the keystore password ever being stored in the repo. Mirrors the decryption in
// hvigor-ohos-plugin/src/utils/decipher-util.js (material/{fd,ac,ce} + AES-128-GCM).
// Usage: node tools/sign-env.js <tmpdir>   (password from $DHIKRER_WATCH_KEYSTORE_PASSWORD_VALUE) → prints signingConfig JSON
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const COMPONENT = Buffer.from(new Int8Array([49, 243, 9, 115, 214, 175, 91, 184, 211, 190, 177, 88, 101, 131, 192, 119]).buffer);

function encrypt(key, plain) { // [4-byte len(ct+tag)] [iv] [ct] [tag]
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-128-gcm', key, iv);
  const body = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  return Buffer.concat([len, iv, body]);
}
function decrypt(key, data) {
  const e = data.readUInt32BE(0), ivLen = data.length - 4 - e, iv = data.subarray(4, 4 + ivLen);
  const d = crypto.createDecipheriv('aes-128-gcm', key, iv); d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(data.subarray(4 + ivLen, data.length - 16)), d.final()]);
}

const dir = process.argv[2], pwd = process.env.DHIKRER_WATCH_KEYSTORE_PASSWORD_VALUE;
if (!dir || !pwd) { console.error('usage: DHIKRER_WATCH_KEYSTORE_PASSWORD_VALUE=… node sign-env.js <tmpdir>'); process.exit(2); }
const root = path.resolve(__dirname, '..', 'signing');
const mat = path.join(dir, 'material');
const fds = [0, 1, 2].map(() => crypto.randomBytes(16));
fds.forEach((b, i) => { fs.mkdirSync(path.join(mat, 'fd', String(i)), { recursive: true }); fs.writeFileSync(path.join(mat, 'fd', String(i), 'f'), b); });
const salt = crypto.randomBytes(16), work = crypto.randomBytes(16);
fs.mkdirSync(path.join(mat, 'ac'), { recursive: true }); fs.writeFileSync(path.join(mat, 'ac', 'a'), salt);
let x = Buffer.from(COMPONENT); fds.forEach(b => { for (let i = 0; i < 16; i++) x[i] ^= b[i]; });
const rootKey = crypto.pbkdf2Sync(x.toString(), salt, 10000, 16, 'sha256');
fs.mkdirSync(path.join(mat, 'ce'), { recursive: true }); fs.writeFileSync(path.join(mat, 'ce', 'c'), encrypt(rootKey, work));
const enc = encrypt(work, Buffer.from(pwd)).toString('hex');
if (decrypt(work, Buffer.from(enc, 'hex')).toString() !== pwd) throw new Error('self-check failed');
fs.copyFileSync(path.join(root, 'dhikrer-watch.p12'), path.join(dir, 'dhikrer-watch.p12'));
console.log(JSON.stringify({
  material: {
    storeFile: path.join(dir, 'dhikrer-watch.p12'), storePassword: enc, keyAlias: 'dhikrer-watch', keyPassword: enc,
    signAlg: 'SHA256withECDSA', profile: path.join(root, 'dhikrer-watch-debug.p7b'), certpath: path.join(root, 'dhikrer-watch-debug.cer'),
  },
  name: 'default', type: 'HarmonyOS',
}));
