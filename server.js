 const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const COS = require('cos-nodejs-sdk-v5');
const STS = require('qcloud-cos-sts');

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;

// 优先使用 Railway 已挂载的 /app/data 卷，保住原有账号和数据
const DATA_DIR = fs.existsSync('/app/data')
  ? '/app/data'
  : (process.env.DATA_DIR || path.join(__dirname, 'data'));

const DB_PATH = path.join(DATA_DIR, 'db.json');
const DB_BAK_PATH = DB_PATH + '.bak';

try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

const cos = new COS({
  SecretId: process.env.COS_SECRET_ID,
  SecretKey: process.env.COS_SECRET_KEY
});

function uploadToCos(buffer, key, contentType) {
  return new Promise((resolve, reject) => {
    cos.putObject({
      Bucket: process.env.COS_BUCKET,
      Region: process.env.COS_REGION,
      Key: key,
      Body: buffer,
      ContentType: contentType || 'application/octet-stream'
    }, (err, data) => {
      if (err) reject(err); else resolve(data);
    });
  });
}

function downloadCosBuffer(key) {
  return new Promise((resolve, reject) => {
    cos.getObject({
      Bucket: process.env.COS_BUCKET,
      Region: process.env.COS_REGION,
      Key: key
    }, (err, data) => {
      if (err) reject(err); else resolve(data.Body);
    });
  });
}

function getCosSignedUrl(key, expires = 600) {
  return new Promise((resolve, reject) => {
    cos.getObjectUrl({
      Bucket: process.env.COS_BUCKET,
      Region: process.env.COS_REGION,
      Key: key,
      Sign: true,
      Expires: expires
    }, (err, data) => {
      if (err) reject(err);
      else resolve(String(data.Url).replace(/^http:\/\//i, 'https://'));
    });
  });
}

function getPresignedPutUrl(key, expires = 1800) {
  return new Promise((resolve, reject) => {
    cos.getObjectUrl({
      Bucket: process.env.COS_BUCKET,
      Region: process.env.COS_REGION,
      Key: key,
      Sign: true,
      Method: 'PUT',
      Expires: expires
    }, (err, data) => {
      if (err) reject(err);
      else resolve(String(data.Url).replace(/^http:\/\//i, 'https://'));
    });
  });
}

function deleteCosObject(key) {
  if (!key) return;
  cos.deleteObject({
    Bucket: process.env.COS_BUCKET,
    Region: process.env.COS_REGION,
    Key: key
  }, () => {});
}

async function saveDataUrlToCos(dataUrl, prefix) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!m) return '';
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 50 * 1024 * 1024) throw new Error('图片太大，超过 50MB');
  const ext = m[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const key = prefix + '/' + crypto.randomUUID() + '.' + ext;
  await uploadToCos(buf, key, 'image/' + (ext === 'jpg' ? 'jpeg' : ext));
  return key;
}

function getStsCredential(config) {
  return new Promise((resolve, reject) => {
    STS.getCredential(config, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
  });
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const data = f.data;
    const crc = crc32(data);
    const size = data.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(size, 20);
    cd.writeUInt32LE(size, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }

  const centralStart = offset;
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(centralStart, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, centralBuf, eocd]);
}

function genShopId(usedSet) {
  for (let i = 0; i < 200; i++) {
    const id = String(Math.floor(100000 + Math.random() * 900000));
    if (!usedSet.has(id)) return id;
  }
  return String(Date.now()).slice(-6);
}

function normalizeDB(db) {
  if (!Array.isArray(db.admins)) db.admins = [];
  if (!Array.isArray(db.categories)) db.categories = [];
  if (!Array.isArray(db.images)) db.images = [];
  if (!Array.isArray(db.orders)) db.orders = [];
  if (!Array.isArray(db.tokens)) db.tokens = [];
  if (!Array.isArray(db.claims)) db.claims = [];

  const used = new Set();
  db.admins.forEach((a, idx) => {
    if (!a.id) a.id = idx + 1;
    if (a.avatar === undefined) a.avatar = '';
    if (a.payment_qr === undefined) a.payment_qr = '';
    if (!Array.isArray(a.watermarks)) a.watermarks = [];
    if (!Array.isArray(a.watermark_combos)) a.watermark_combos = [];
    if (!a.shop_id || used.has(String(a.shop_id))) a.shop_id = genShopId(used);
    used.add(String(a.shop_id));
  });

  db.categories.forEach(c => {
    if (c.parent_id === undefined) c.parent_id = null;
    if (c.seller_id === undefined) c.seller_id = db.admins[0] ? db.admins[0].id : 1;
    if (c.cover === undefined) c.cover = '';
    if (!c.color) c.color = '#CFE8FF';
  });

  db.images.forEach(i => {
    if (i.seller_id === undefined) i.seller_id = db.admins[0] ? db.admins[0].id : 1;
    if (i.preview_key === undefined) i.preview_key = '';
    if (i.enabled === undefined) i.enabled = 1;
    if (i.draft === undefined) i.draft = 0;
    if (i.claimed === undefined) i.claimed = 0;
    if (i.sold === undefined) i.sold = 0;
    if (i.watermark_combo_id === undefined) i.watermark_combo_id = '';
    if (i.temp_watermark === undefined) i.temp_watermark = null;
    if (i.sort_order === undefined) i.sort_order = i.number || i.id || 0;
    if (i.price === undefined) i.price = '';
  });

  return db;
}

function tryReadDB(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) return null;
    return normalizeDB(JSON.parse(raw));
  } catch (e) {
    return null;
  }
}

let dbCache = null;
let saveTimer = null;
let saving = false;
let pendingSave = false;
let lastBackupTime = 0;

function loadDB() {
  if (dbCache) return dbCache;

  const main = tryReadDB(DB_PATH);
  if (main) {
    dbCache = main;
    return dbCache;
  }

  const bak = tryReadDB(DB_BAK_PATH);
  if (bak) {
    try { fs.copyFileSync(DB_BAK_PATH, DB_PATH); } catch (e) {}
    dbCache = bak;
    return dbCache;
  }

  const initial = normalizeDB({ admins: [], categories: [], images: [], orders: [], tokens: [], claims: [] });
  dbCache = initial;
  try { fs.writeFileSync(DB_PATH, JSON.stringify(initial)); } catch (e) {}
  return dbCache;
}

function flushDBSync() {
  if (!dbCache) return;
  try {
    const json = JSON.stringify(dbCache);
    const tmp = DB_PATH + '.tmp';
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, DB_PATH);
    const now = Date.now();
    if (now - lastBackupTime > 5 * 60 * 1000) {
      lastBackupTime = now;
      try { fs.copyFileSync(DB_PATH, DB_BAK_PATH); } catch (e) {}
    }
  } catch (e) {}
}

async function flushDBAsync() {
  if (!dbCache) return;
  if (saving) { pendingSave = true; return; }
  saving = true;
  try {
    do {
      pendingSave = false;
      const snapshot = dbCache;
      try {
        const json = JSON.stringify(snapshot);
        const tmp = DB_PATH + '.tmp';
        await fs.promises.writeFile(tmp, json);
        await fs.promises.rename(tmp, DB_PATH);
        const now = Date.now();
        if (now - lastBackupTime > 5 * 60 * 1000) {
          lastBackupTime = now;
          fs.promises.copyFile(DB_PATH, DB_BAK_PATH).catch(() => {});
        }
      } catch (e) {
        try { fs.writeFileSync(DB_PATH, JSON.stringify(snapshot)); } catch (e2) {}
      }
    } while (pendingSave);
  } finally {
    saving = false;
  }
}

function saveDB(db) {
  dbCache = db;
  pendingSave = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDBAsync();
  }, 80);
}

process.on('SIGTERM', flushDBSync);
process.on('SIGINT', flushDBSync);

try {
  const db = loadDB();
  if (db.admins.length === 0) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'admin123456';
    const sid = genShopId(new Set());
    db.admins.push({
      id: 1, username, shop_id: sid, avatar: '', payment_qr: '',
      watermarks: [], watermark_combos: [],
      password_hash: bcrypt.hashSync(password, 10),
      created_at: new Date().toISOString()
    });
  }
  saveDB(db);
} catch (e) {}

app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'ai-image-shop-session-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' }
}));

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function parseCookies(str) {
  const out = {};
  (str || '').split(';').forEach(p => {
    const idx = p.indexOf('=');
    if (idx > -1) out[p.slice(0, idx).trim()] = decodeURIComponent(p.slice(idx + 1).trim());
  });
  return out;
}

function issueToken(db, adminId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens.push({ token, admin_id: adminId, created_at: new Date().toISOString() });
  if (db.tokens.length > 200) db.tokens = db.tokens.slice(-200);
  return token;
}

function getAdminFromRequest(req, db) {
  if (req.session && req.session.adminId) {
    const a = db.admins.find(x => x.id === req.session.adminId);
    if (a) return a;
  }
  const cookies = parseCookies(req.headers.cookie || '');
  const token = req.headers['x-admin-token'] || cookies.admin_token;
  if (token) {
    const t = db.tokens.find(x => x.token === token);
    if (t) {
      const a = db.admins.find(x => x.id === t.admin_id);
      if (a) return a;
    }
  }
  return null;
}

function requireAdmin(req, res, next) {
  const db = loadDB();
  const admin = getAdminFromRequest(req, db);
  if (!admin) return res.status(401).json({ error: '请先登录' });
  req.session.adminId = admin.id;
  next();
}

function getChildIds(db, parentId, sellerId) {
  const ids = new Set([parentId]);
  let changed = true;
  while (changed) {
    changed = false;
    db.categories.forEach(c => {
      if (c.seller_id === sellerId && c.parent_id && ids.has(c.parent_id) && !ids.has(c.id)) {
        ids.add(c.id); changed = true;
      }
    });
  }
  return ids;
}

function findAdminByShopId(db, shopId) {
  return db.admins.find(a => String(a.shop_id) === String(shopId));
}

function userPublic(a, token) {
  const u = { id: a.id, username: a.username, avatar: a.avatar || '', shop_id: a.shop_id, payment_qr: a.payment_qr || '' };
  if (token) u.token = token;
  return u;
}

function renumberCategory(db, catId, sellerId) {
  const imgs = db.images
    .filter(i => i.category_id === catId && i.seller_id === sellerId)
    .sort((a, b) => (Number(a.sort_order) || a.number || 0) - (Number(b.sort_order) || b.number || 0));
  imgs.forEach((img, idx) => { img.sort_order = idx + 1; img.number = idx + 1; });
}

function parsePriceNumber(v) {
  if (v === undefined || v === null) return 0;
  const s = String(v).replace(/[^\d.]/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function adjustPriceString(orig, delta) {
  if (!orig || typeof orig !== 'string') return orig || '';
  const s = orig.trim();
  if (!s) return orig;
  let prefix = '', suffix = '', numStr = s;
  if (/^[¥￥]/.test(s)) { prefix = s[0]; numStr = s.slice(1); }
  else if (/元$/.test(s)) { suffix = '元'; numStr = s.slice(0, -1); }
  const cleaned = numStr.replace(/[^\d.]/g, '');
  const n = parseFloat(cleaned);
  if (isNaN(n)) return orig;
  let newN = n + Number(delta);
  if (isNaN(newN)) return orig;
  if (newN < 0) newN = 0;
  newN = Math.round(newN * 100) / 100;
  let str = String(newN);
  if (str.includes('.')) str = str.replace(/\.?0+$/, '');
  return prefix + str + suffix;
}

function getOrderRawItems(o) {
  if (Array.isArray(o.items) && o.items.length) return o.items;
  if (o.image_id) return [{ image_id: o.image_id, image_number: o.image_number, category_id: o.category_id, price: o.price || '' }];
  return [];
}

function buildOrderItemsForAdmin(db, o, sellerId) {
  const rawItems = getOrderRawItems(o);
  return rawItems.map(it => {
    const img = db.images.find(i => i.id === Number(it.image_id) && i.seller_id === sellerId);
    const catId = it.category_id || (img ? img.category_id : null);
    const cat = db.categories.find(c => c.id === Number(catId) && c.seller_id === sellerId);
    const parent = cat && cat.parent_id ? db.categories.find(c => c.id === cat.parent_id && c.seller_id === sellerId) : null;
    return {
      image_id: Number(it.image_id),
      image_number: it.image_number !== undefined ? it.image_number : (img ? img.number : ''),
      category_id: cat ? cat.id : catId,
      parent_name: parent ? parent.name : '',
      sub_name: cat ? cat.name : '',
      price: it.price !== undefined ? it.price : (img ? (img.price || '') : ''),
      preview_url: '/api/preview/' + Number(it.image_id),
      original_name: img ? img.original_name : '',
      password: (o.status === 'confirmed' && img) ? (img.plain_password || '') : ''
    };
  });
}

app.get('/api/health', (req, res) => {
  const db = loadDB();
  res.json({
    ok: true,
    dataDir: DATA_DIR,
    admins: db.admins.length,
    categories: db.categories.length,
    images: db.images.length
  });
});

app.post('/api/admin/register', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (username.length < 2) return res.status(400).json({ error: '用户名至少 2 个字符' });
  if (password.length < 4) return res.status(400).json({ error: '密码至少 4 位' });
  const db = loadDB();
  if (db.admins.some(a => a.username.toLowerCase() === username.toLowerCase())) return res.status(400).json({ error: '用户名已存在' });
  const maxId = db.admins.length ? Math.max(...db.admins.map(a => a.id)) : 0;
  const sid = genShopId(new Set(db.admins.map(a => String(a.shop_id))));
  const admin = {
    id: maxId + 1, username, shop_id: sid, avatar: '', payment_qr: '',
    watermarks: [], watermark_combos: [],
    password_hash: await bcrypt.hash(password, 10),
    created_at: new Date().toISOString()
  };
  db.admins.push(admin);
  const token = issueToken(db, admin.id);
  saveDB(db);
  req.session.adminId = admin.id;
  res.cookie('admin_token', token, { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' });
  res.json({ ok: true, token, user: userPublic(admin, token) });
}));

app.post('/api/admin/login', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const db = loadDB();
  const admin = db.admins.find(a => a.username.toLowerCase() === username.toLowerCase());
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  const token = issueToken(db, admin.id);
  saveDB(db);
  req.session.adminId = admin.id;
  res.cookie('admin_token', token, { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' });
  res.json({ ok: true, token, user: userPublic(admin, token) });
}));

app.post('/api/admin/logout', (req, res) => {
  const db = loadDB();
  const cookies = parseCookies(req.headers.cookie || '');
  const token = req.headers['x-admin-token'] || cookies.admin_token;
  if (token) { db.tokens = db.tokens.filter(t => t.token !== token); saveDB(db); }
  res.clearCookie('admin_token');
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/admin/me', (req, res) => {
  const db = loadDB();
  const admin = getAdminFromRequest(req, db);
  if (!admin) return res.json({ loggedIn: false });
  req.session.adminId = admin.id;
  res.json({ loggedIn: true, user: userPublic(admin) });
});

app.put('/api/admin/profile', requireAdmin, asyncHandler(async (req, res) => {
  const db = loadDB();
  const admin = db.admins.find(a => a.id === req.session.adminId);
  if (!admin) return res.status(404).json({ error: '账号不存在' });
  const { username, avatar, payment_qr, currentPassword, newPassword } = req.body;
  if (username !== undefined) {
    const uname = String(username).trim();
    if (uname.length < 2) return res.status(400).json({ error: '用户名至少 2 个字符' });
    if (db.admins.some(a => a.id !== admin.id && a.username.toLowerCase() === uname.toLowerCase())) return res.status(400).json({ error: '用户名已被占用' });
    admin.username = uname;
  }
  if (avatar !== undefined) {
    if (typeof avatar !== 'string' || avatar.length > 2000000) return res.status(400).json({ error: '头像太大' });
    admin.avatar = avatar;
  }
  if (payment_qr !== undefined) {
    if (typeof payment_qr !== 'string' || payment_qr.length > 2000000) return res.status(400).json({ error: '收款码太大' });
    admin.payment_qr = payment_qr;
  }
  if (newPassword) {
    if (!currentPassword) return res.status(400).json({ error: '请输入原密码' });
    const ok = await bcrypt.compare(String(currentPassword), admin.password_hash);
    if (!ok) return res.status(400).json({ error: '原密码错误' });
    if (String(newPassword).length < 4) return res.status(400).json({ error: '新密码至少 4 位' });
    admin.password_hash = await bcrypt.hash(String(newPassword), 10);
  }
  saveDB(db);
  res.json({ ok: true, user: userPublic(admin) });
}));

app.post('/api/admin/presign-upload', requireAdmin, asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: '缺少上传信息' });
  if (!process.env.COS_BUCKET || !process.env.COS_REGION || !process.env.COS_SECRET_ID || !process.env.COS_SECRET_KEY) {
    return res.status(500).json({ error: 'COS 环境变量未配置' });
  }
  const results = [];
  for (const it of items) {
    const prefix = String(it.prefix || 'uploads').replace(/[^a-z0-9_-]/gi, '') || 'uploads';
    let ext = String(it.ext || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    if (!ext || ext === '.') ext = '.jpg';
    if (!ext.startsWith('.')) ext = '.' + ext;
    const key = prefix + '/' + crypto.randomUUID() + ext;
    const url = await getPresignedPutUrl(key, 1800);
    results.push({ key, url });
  }
  res.json({ ok: true, items: results });
}));

app.post('/api/admin/cos/sts', requireAdmin, asyncHandler(async (req, res) => {
  if (!process.env.COS_BUCKET || !process.env.COS_REGION || !process.env.COS_SECRET_ID || !process.env.COS_SECRET_KEY) {
    return res.status(500).json({ error: 'COS 环境变量未配置' });
  }

  const bucket = process.env.COS_BUCKET;
  const region = process.env.COS_REGION;
  const appIdMatch = String(bucket).match(/-(\d+)$/);
  const appId = appIdMatch ? appIdMatch[1] : '';

  const resource = appId
    ? `qcs::cos:${region}:uid/${appId}:${bucket}/*`
    : `qcs::cos:${region}:uid/*:${bucket}/*`;

  const policy = {
    version: '2.0',
    statement: [{
      action: [
        'name/cos:PutObject',
        'name/cos:PostObject',
        'name/cos:InitiateMultipartUpload',
        'name/cos:ListMultipartUploads',
        'name/cos:ListParts',
        'name/cos:UploadPart',
        'name/cos:CompleteMultipartUpload',
        'name/cos:AbortMultipartUpload'
      ],
      effect: 'allow',
      resource: [resource]
    }]
  };

  const result = await getStsCredential({
    secretId: process.env.COS_SECRET_ID,
    secretKey: process.env.COS_SECRET_KEY,
    durationSeconds: 1800,
    policy
  });

  res.json({
    credentials: result.credentials,
    bucket,
    region,
    expiredTime: result.expiredTime
  });
}));

app.post('/api/admin/images/save-direct', requireAdmin, asyncHandler(async (req, res) => {
  const { categoryId, images } = req.body;
  if (!Array.isArray(images) || !images.length) {
    return res.status(400).json({ error: '没有可保存的图片' });
  }

  const catId = Number(categoryId);
  const sellerId = req.session.adminId;
  const db = loadDB();
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  if (!cat.parent_id) return res.status(400).json({ error: '图片只能上传到小分类下' });

  const existing = db.images.filter(i => i.category_id === catId);
  let maxNum = existing.length ? Math.max(...existing.map(i => i.number)) : 0;
  let maxId = db.images.length ? Math.max(...db.images.map(i => i.id)) : 0;
  let maxSort = existing.length ? Math.max(...existing.map(i => Number(i.sort_order) || 0)) : 0;
  const results = [];

  for (const it of images) {
    const fileKey = String(it.fileKey || '');
    const previewKey = String(it.previewKey || '');

    if (!fileKey.startsWith('uploads/')) {
      return res.status(400).json({ error: '原图 key 无效' });
    }
    if (!previewKey || (!previewKey.startsWith('previews/') && !previewKey.startsWith('uploads/'))) {
      return res.status(400).json({ error: '预览图 key 无效' });
    }

    const pwd = (it.password && String(it.password).trim()) || ('p' + Math.random().toString(36).slice(2, 8));
    const price = it.price === undefined ? '' : String(it.price).trim();

    maxNum++;
    maxId++;
    maxSort++;

    const img = {
      id: maxId,
      seller_id: sellerId,
      category_id: catId,
      number: maxNum,
      sort_order: maxSort,
      file_key: fileKey,
      preview_key: previewKey,
      watermark_combo_id: it.comboId ? String(it.comboId) : '',
      temp_watermark: null,
      price,
      original_name: String(it.originalName || ''),
      mime_type: String(it.mimeType || 'application/octet-stream'),
      password_hash: await bcrypt.hash(pwd, 10),
      plain_password: pwd,
      enabled: 0,
      draft: 1,
      claimed: 0,
      sold: 0,
      created_at: new Date().toISOString()
    };

    db.images.push(img);
    results.push({
      id: img.id,
      number: img.number,
      original_name: img.original_name,
      password: pwd,
      price
    });
  }

  saveDB(db);
  res.json({ ok: true, images: results });
}));

app.post('/api/admin/images/save-separate-direct', requireAdmin, asyncHandler(async (req, res) => {
  const { categoryId, pairs } = req.body;
  if (!Array.isArray(pairs) || !pairs.length) {
    return res.status(400).json({ error: '没有可保存的图片对' });
  }

  const catId = Number(categoryId);
  const sellerId = req.session.adminId;
  const db = loadDB();
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  if (!cat.parent_id) return res.status(400).json({ error: '图片只能上传到小分类下' });

  const existing = db.images.filter(i => i.category_id === catId);
  let maxNum = existing.length ? Math.max(...existing.map(i => i.number)) : 0;
  let maxId = db.images.length ? Math.max(...db.images.map(i => i.id)) : 0;
  let maxSort = existing.length ? Math.max(...existing.map(i => Number(i.sort_order) || 0)) : 0;
  const results = [];

  for (const p of pairs) {
    const claimKey = String(p.claimKey || '');
    const previewKey = String(p.previewKey || '');

    if (!claimKey.startsWith('uploads/')) {
      return res.status(400).json({ error: '领取原图 key 无效' });
    }
    if (!previewKey.startsWith('previews/')) {
      return res.status(400).json({ error: '展示图 key 无效' });
    }

    const pwd = (p.password && String(p.password).trim()) || ('p' + Math.random().toString(36).slice(2, 8));
    const price = p.price === undefined ? '' : String(p.price).trim();

    maxNum++;
    maxId++;
    maxSort++;

    const img = {
      id: maxId,
      seller_id: sellerId,
      category_id: catId,
      number: maxNum,
      sort_order: maxSort,
      file_key: claimKey,
      preview_key: previewKey,
      watermark_combo_id: '',
      temp_watermark: null,
      price,
      original_name: String(p.claimName || ''),
      mime_type: String(p.claimMime || 'application/octet-stream'),
      password_hash: await bcrypt.hash(pwd, 10),
      plain_password: pwd,
      enabled: 0,
      draft: 1,
      claimed: 0,
      sold: 0,
      created_at: new Date().toISOString()
    };

    db.images.push(img);
    results.push({
      id: img.id,
      number: img.number,
      original_name: img.original_name,
      password: pwd,
      price
    });
  }

  saveDB(db);
  res.json({ ok: true, images: results });
}));

app.post('/api/admin/images/upload-commit', requireAdmin, asyncHandler(async (req, res) => {
  const { categoryId, images } = req.body;
  if (!Array.isArray(images) || !images.length) return res.status(400).json({ error: '没有可提交的图片' });
  const catId = Number(categoryId);
  const sellerId = req.session.adminId;
  const db = loadDB();
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  if (!cat.parent_id) return res.status(400).json({ error: '图片只能上传到小分类下' });

  const existing = db.images.filter(i => i.category_id === catId);
  let maxNum = existing.length ? Math.max(...existing.map(i => i.number)) : 0;
  let maxId = db.images.length ? Math.max(...db.images.map(i => i.id)) : 0;
  let maxSort = existing.length ? Math.max(...existing.map(i => Number(i.sort_order) || 0)) : 0;
  const results = [];

  for (const it of images) {
    const fileKey = String(it.file_key || '');
    const previewKey = String(it.preview_key || '');
    if (!fileKey.startsWith('uploads/')) return res.status(400).json({ error: '原图 key 无效' });
    if (previewKey && !previewKey.startsWith('previews/')) return res.status(400).json({ error: '预览图 key 无效' });
    const pwd = (it.password && String(it.password).trim()) || ('p' + Math.random().toString(36).slice(2, 8));
    const price = it.price === undefined ? '' : String(it.price).trim();
    maxNum++; maxId++; maxSort++;
    const img = {
      id: maxId, seller_id: sellerId, category_id: catId, number: maxNum, sort_order: maxSort,
      file_key: fileKey, preview_key: previewKey,
      watermark_combo_id: it.watermark_combo_id ? String(it.watermark_combo_id) : '',
      temp_watermark: null, price,
      original_name: String(it.original_name || ''),
      mime_type: String(it.mime_type || 'application/octet-stream'),
      password_hash: await bcrypt.hash(pwd, 10), plain_password: pwd,
      enabled: 0, draft: 1, claimed: 0, sold: 0, created_at: new Date().toISOString()
    };
    db.images.push(img);
    results.push({ id: img.id, number: img.number, original_name: img.original_name, password: pwd, price });
  }
  saveDB(db);
  res.json({ ok: true, images: results });
}));

app.post('/api/admin/watermarks/upload', requireAdmin, asyncHandler(async (req, res) => {
  const { dataUrl } = req.body;
  const key = await saveDataUrlToCos(dataUrl, 'watermarks');
  if (!key) return res.status(400).json({ error: '水印图片无效' });
  res.json({ ok: true, url: '/api/watermark/' + path.basename(key) + '?v=2' });
}));

// 关键修复：水印图片改为同源直接返回，不再跳转腾讯云，避免画布跨域被污染
app.get('/api/watermark/:file', asyncHandler(async (req, res) => {
  const file = req.params.file;
  if (!file || path.basename(file) !== file) return res.status(400).end();
  const buf = await downloadCosBuffer('watermarks/' + file);
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}));

app.get('/api/admin/watermarks', requireAdmin, (req, res) => {
  const db = loadDB();
  const admin = db.admins.find(a => a.id === req.session.adminId);
  const watermarks = (admin.watermarks || []).map(w => {
    let url = w.url || '';
    if (url.startsWith('/api/watermark/') && !url.includes('?')) {
      url += '?v=2';
    }
    return Object.assign({}, w, { url });
  });
  res.json({ watermarks, combos: admin.watermark_combos || [] });
});

app.put('/api/admin/watermarks', requireAdmin, asyncHandler(async (req, res) => {
  const db = loadDB();
  const admin = db.admins.find(a => a.id === req.session.adminId);
  const { watermarks, combos } = req.body;
  if (!Array.isArray(watermarks) || !Array.isArray(combos)) {
    return res.status(400).json({ error: '数据格式不对' });
  }
  const cleanedWatermarks = [];
  for (const wm of watermarks) {
    const item = { id: wm.id, name: wm.name || '' };
    if (wm.url) {
      item.url = wm.url;
    } else if (wm.dataUrl) {
      const key = await saveDataUrlToCos(wm.dataUrl, 'watermarks');
      if (!key) return res.status(400).json({ error: '水印图片无效' });
      item.url = '/api/watermark/' + path.basename(key) + '?v=2';
    }
    cleanedWatermarks.push(item);
  }
  admin.watermarks = cleanedWatermarks;
  admin.watermark_combos = combos;
  saveDB(db);
  res.json({ ok: true, watermarks: cleanedWatermarks, combos });
}));

app.get('/api/admin/categories', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const myCats = db.categories.filter(c => c.seller_id === sellerId);
  const myImages = db.images.filter(i => i.seller_id === sellerId);
  res.json(myCats.map(c => {
    const childIds = getChildIds(db, c.id, sellerId);
    return { ...c, imageCount: myImages.filter(i => childIds.has(i.category_id)).length, subCount: myCats.filter(x => x.parent_id === c.id).length };
  }));
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const { name, description, color, parentId, cover } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: '分类名不能为空' });
  const db = loadDB();
  const sellerId = req.session.adminId;
  const pid = parentId ? Number(parentId) : null;
  if (pid) {
    const parent = db.categories.find(c => c.id === pid && c.seller_id === sellerId);
    if (!parent) return res.status(404).json({ error: '大分类不存在' });
  }
  const safeCover = (!pid && typeof cover === 'string' && cover.length <= 2000000) ? cover : '';
  const cat = {
    id: db.categories.length ? Math.max(...db.categories.map(c => c.id)) + 1 : 1,
    seller_id: sellerId, parent_id: pid,
    name: String(name).trim(),
    description: description ? String(description).trim() : '',
    color: color || '#CFE8FF', cover: safeCover,
    created_at: new Date().toISOString()
  };
  db.categories.push(cat);
  saveDB(db);
  res.json(cat);
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const cat = db.categories.find(c => c.id === Number(req.params.id) && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const { name, description, color, cover } = req.body;
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ error: '分类名不能为空' });
    cat.name = String(name).trim();
  }
  if (description !== undefined) cat.description = String(description).trim();
  if (color !== undefined && cat.parent_id) cat.color = color;
  if (cover !== undefined && !cat.parent_id && typeof cover === 'string' && cover.length <= 2000000) cat.cover = cover;
  saveDB(db);
  res.json(cat);
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const id = Number(req.params.id);
  const target = db.categories.find(c => c.id === id && c.seller_id === sellerId);
  if (!target) return res.status(404).json({ error: '分类不存在' });
  const ids = getChildIds(db, id, sellerId);
  const deletedImageIds = new Set();
  db.images.filter(i => ids.has(i.category_id) && i.seller_id === sellerId).forEach(img => {
    deletedImageIds.add(img.id);
    deleteCosObject(img.file_key);
    deleteCosObject(img.preview_key);
  });
  db.claims = db.claims.filter(cl => !deletedImageIds.has(cl.image_id));
  db.images = db.images.filter(i => !(ids.has(i.category_id) && i.seller_id === sellerId));
  db.categories = db.categories.filter(c => !ids.has(c.id));
  saveDB(db);
  res.json({ ok: true });
});

app.put('/api/admin/categories/:id/reorder', requireAdmin, (req, res) => {
  const { order } = req.body;
  if (!Array.isArray(order)) return res.status(400).json({ error: '排序数据格式不对' });
  const catId = Number(req.params.id), sellerId = req.session.adminId;
  const db = loadDB();
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const imgs = db.images.filter(i => i.category_id === catId && i.seller_id === sellerId);
  const idSet = new Set(imgs.map(i => i.id));
  const validOrder = order.map(Number).filter(id => idSet.has(id));
  if (validOrder.length !== imgs.length) return res.status(400).json({ error: '排序列表不完整' });
  validOrder.forEach((id, idx) => { const img = db.images.find(i => i.id === id); if (img) { img.sort_order = idx + 1; img.number = idx + 1; } });
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/categories/:id/reverse', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const imgs = db.images
    .filter(i => i.category_id === catId && i.seller_id === sellerId)
    .sort((a, b) => (Number(a.sort_order) || a.number || 0) - (Number(b.sort_order) || b.number || 0));
  imgs.reverse();
  imgs.forEach((img, idx) => { img.sort_order = idx + 1; img.number = idx + 1; });
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/categories/:id/publish-drafts', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  let count = 0;
  db.images.filter(i => i.category_id === catId && i.seller_id === sellerId && i.draft === 1).forEach(i => { i.draft = 0; i.enabled = 1; count++; });
  saveDB(db);
  res.json({ ok: true, count });
});

app.get('/api/admin/categories/:id/images', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  res.json(db.images
    .filter(i => i.category_id === catId && i.seller_id === sellerId)
    .sort((a, b) => (Number(a.sort_order) || a.number) - (Number(b.sort_order) || b.number))
    .map(i => {
      const imgClaims = db.claims.filter(cl => cl.image_id === i.id && cl.seller_id === sellerId).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return {
        id: i.id, number: i.number, original_name: i.original_name,
        enabled: i.enabled, draft: i.draft || 0, claimed: i.claimed, sold: i.sold || 0, has_preview: !!i.preview_key,
        watermark_combo_id: i.watermark_combo_id || '', temp_watermark: i.temp_watermark || null,
        plain_password: i.plain_password || '', sort_order: i.sort_order, price: i.price || '',
        claim_count: imgClaims.length,
        last_claim_wechat: imgClaims.length ? (imgClaims[0].buyer_wechat || '') : '',
        claims: imgClaims.map(cl => ({ wechat: cl.buyer_wechat, created_at: cl.created_at }))
      };
    }));
});

app.put('/api/admin/images/:id/price', requireAdmin, (req, res) => {
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.price = req.body.price === undefined ? '' : String(req.body.price).trim();
  saveDB(db);
  res.json({ ok: true, price: img.price });
});

app.put('/api/admin/categories/:id/batch-price', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const price = req.body.price === undefined ? '' : String(req.body.price).trim();
  db.images.filter(i => i.category_id === catId && i.seller_id === sellerId).forEach(i => { i.price = price; });
  saveDB(db);
  res.json({ ok: true, price });
});

app.put('/api/admin/categories/:id/price-adjust', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const delta = Number(req.body.delta);
  if (!delta || isNaN(delta)) return res.status(400).json({ error: 'delta 无效' });
  let adjusted = 0, skipped = 0;
  db.images.filter(i => i.category_id === catId && i.seller_id === sellerId).forEach(i => {
    const oldPrice = i.price || '';
    const newPrice = adjustPriceString(oldPrice, delta);
    if (!oldPrice || newPrice === oldPrice) skipped++;
    else { i.price = newPrice; adjusted++; }
  });
  saveDB(db);
  res.json({ ok: true, adjusted, skipped });
});

app.get('/api/admin/images/:id/raw', requireAdmin, asyncHandler(async (req, res) => {
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  if (req.query.redirect === '1') {
    const url = await getCosSignedUrl(img.file_key, 600);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.redirect(302, url);
  }
  const buf = await downloadCosBuffer(img.file_key);
  res.setHeader('Content-Type', img.mime_type || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(buf);
}));

app.put('/api/admin/images/:id/preview', requireAdmin, asyncHandler(async (req, res) => {
  const { previewDataUrl, preview_key, watermarkComboId, tempWatermark } = req.body;
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  let key = preview_key;
  if (!key && previewDataUrl) key = await saveDataUrlToCos(previewDataUrl, 'previews');
  if (!key) return res.status(400).json({ error: '预览图无效' });
  img.preview_key = key;
  if (watermarkComboId !== undefined) img.watermark_combo_id = String(watermarkComboId || '');
  if (tempWatermark !== undefined) img.temp_watermark = tempWatermark;
  saveDB(db);
  res.json({ ok: true, watermark_combo_id: img.watermark_combo_id });
}));

app.put('/api/admin/images/:id/password', requireAdmin, asyncHandler(async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: '密码不能为空' });
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.password_hash = await bcrypt.hash(String(password), 10);
  img.plain_password = String(password);
  saveDB(db);
  res.json({ ok: true });
}));

app.delete('/api/admin/images/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const id = Number(req.params.id);
  const idx = db.images.findIndex(i => i.id === id && i.seller_id === sellerId);
  if (idx === -1) return res.status(404).json({ error: '图片不存在' });
  const img = db.images[idx];
  const catId = img.category_id;
  deleteCosObject(img.file_key);
  deleteCosObject(img.preview_key);
  db.claims = db.claims.filter(cl => cl.image_id !== img.id);
  db.images.splice(idx, 1);
  renumberCategory(db, catId, sellerId);
  saveDB(db);
  res.json({ ok: true });
});

app.put('/api/admin/images/:id/toggle', requireAdmin, (req, res) => {
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.enabled = img.enabled ? 0 : 1;
  img.draft = 0;
  saveDB(db);
  res.json({ ok: true, enabled: img.enabled });
});

app.put('/api/admin/images/:id/unpublish', requireAdmin, (req, res) => {
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === req.session.adminId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.enabled = 0;
  img.draft = 0;
  saveDB(db);
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const list = db.orders
    .filter(o => o.seller_id === sellerId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(o => {
      const items = buildOrderItemsForAdmin(db, o, sellerId);
      const total = o.total_price !== undefined ? Number(o.total_price) : items.reduce((sum, it) => sum + parsePriceNumber(it.price), 0);
      return {
        id: o.id, buyer_wechat: o.buyer_wechat, status: o.status,
        created_at: o.created_at, confirmed_at: o.confirmed_at || '',
        items, image_count: items.length, total_price: total,
        screenshot_url: '/api/admin/orders/' + o.id + '/screenshot'
      };
    });
  res.json(list);
});

app.get('/api/admin/orders/:id/screenshot', requireAdmin, asyncHandler(async (req, res) => {
  const db = loadDB();
  const order = db.orders.find(o => o.id === Number(req.params.id) && o.seller_id === req.session.adminId);
  if (!order || !order.screenshot_key) return res.status(404).json({ error: '截图不存在' });
  const url = await getCosSignedUrl(order.screenshot_key, 600);
  res.redirect(302, url);
}));

app.post('/api/admin/orders/:id/confirm', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const admin = db.admins.find(a => a.id === sellerId);
  const order = db.orders.find(o => o.id === Number(req.params.id) && o.seller_id === sellerId);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  const rawItems = getOrderRawItems(order);
  const deliveryItems = [];
  rawItems.forEach(it => {
    const img = db.images.find(i => i.id === Number(it.image_id) && i.seller_id === sellerId);
    if (!img) return;
    img.enabled = 0;
    img.draft = 0;
    img.sold = 1;
    const cat = db.categories.find(c => c.id === img.category_id && c.seller_id === sellerId);
    const parent = cat && cat.parent_id ? db.categories.find(c => c.id === cat.parent_id && c.seller_id === sellerId) : null;
    deliveryItems.push({
      image_id: img.id,
      parentName: parent ? parent.name : '',
      subName: cat ? cat.name : '',
      number: img.number,
      password: img.plain_password || '',
      price: img.price || ''
    });
  });
  order.status = 'confirmed';
  order.confirmed_at = new Date().toISOString();
  saveDB(db);
  res.json({ ok: true, delivery: { shop_id: admin ? admin.shop_id : '', items: deliveryItems } });
});

app.post('/api/admin/orders/:id/reject', requireAdmin, (req, res) => {
  const db = loadDB();
  const order = db.orders.find(o => o.id === Number(req.params.id) && o.seller_id === req.session.adminId);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  order.status = 'rejected';
  saveDB(db);
  res.json({ ok: true });
});

app.get('/api/shop/:shopId/info', (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });
  res.json({ id: admin.id, username: admin.username, avatar: admin.avatar || '', shop_id: admin.shop_id, payment_qr: admin.payment_qr || '' });
});

app.get('/api/shop/:shopId/categories', (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });
  const topCats = db.categories.filter(c => c.seller_id === admin.id && !c.parent_id);
  res.json(topCats.map(c => ({
    id: c.id, name: c.name, description: c.description || '', cover: c.cover || '', color: c.color || '#CFE8FF',
    subCount: db.categories.filter(x => x.parent_id === c.id && x.seller_id === admin.id).length
  })));
});

app.get('/api/shop/:shopId/categories/:id/children', (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });
  const parentId = Number(req.params.id);
  const parent = db.categories.find(c => c.id === parentId && c.seller_id === admin.id);
  if (!parent) return res.status(404).json({ error: '大分类不存在' });
  const children = db.categories.filter(c => c.parent_id === parentId && c.seller_id === admin.id);
  res.json(children.map(c => ({
    id: c.id, name: c.name, description: c.description || '', color: c.color || '#CFE8FF',
    imageCount: db.images.filter(i => i.category_id === c.id && i.seller_id === admin.id && i.enabled && !i.claimed && !i.sold).length
  })));
});

app.get('/api/shop/:shopId/categories/:id/images', (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === admin.id);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  res.json(db.images
    .filter(i => i.category_id === catId && i.seller_id === admin.id && i.enabled && !i.claimed && !i.sold)
    .sort((a, b) => (Number(a.sort_order) || a.number) - (Number(b.sort_order) || b.number))
    .map(i => ({ id: i.id, number: i.number, preview_url: '/api/preview/' + i.id, price: i.price || '' })));
});

app.get('/api/preview/:id', asyncHandler(async (req, res) => {
  const db = loadDB();
  const img = db.images.find(i => i.id === Number(req.params.id));
  if (!img || !img.preview_key) return res.status(404).end();
  if (req.query.blob === '1') {
    const buf = await downloadCosBuffer(img.preview_key);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buf);
  }
  const url = await getCosSignedUrl(img.preview_key, 600);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.redirect(302, url);
}));

app.post('/api/shop/:shopId/orders', asyncHandler(async (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });
  const { imageId, buyerWechat, screenshotDataUrl } = req.body;
  const wechat = String(buyerWechat || '').trim();
  if (!wechat) return res.status(400).json({ error: '请填写付款微信名字' });
  let requestItems = [];
  if (Array.isArray(req.body.items) && req.body.items.length) requestItems = req.body.items;
  else if (imageId) requestItems = [{ imageId }];
  if (!requestItems.length) return res.status(400).json({ error: '请选择要购买的图片' });
  const seen = new Set();
  const orderItems = [];
  for (const reqItem of requestItems) {
    const id = Number(reqItem && (reqItem.imageId || reqItem.id) ? (reqItem.imageId || reqItem.id) : reqItem);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const img = db.images.find(i => i.id === id && i.seller_id === admin.id && i.enabled && !i.claimed && !i.sold);
    if (!img) return res.status(400).json({ error: '图片不存在或已下架' });
    orderItems.push({ image_id: img.id, image_number: img.number, category_id: img.category_id, price: img.price || '' });
  }
  if (!orderItems.length) return res.status(400).json({ error: '没有可购买的图片' });
  let shotKey = '';
  try { shotKey = await saveDataUrlToCos(screenshotDataUrl, 'screenshots'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!shotKey) return res.status(400).json({ error: '请上传付款截图' });
  const maxId = db.orders.length ? Math.max(...db.orders.map(o => o.id)) : 0;
  const totalPrice = orderItems.reduce((sum, it) => sum + parsePriceNumber(it.price), 0);
  const first = orderItems[0];
  db.orders.push({
    id: maxId + 1, seller_id: admin.id, buyer_wechat: wechat, screenshot_key: shotKey,
    status: 'pending', created_at: new Date().toISOString(),
    items: orderItems, total_price: totalPrice,
    parent_id: null, category_id: first.category_id, image_id: first.image_id, image_number: first.image_number, price: first.price || ''
  });
  saveDB(db);
  res.json({ ok: true, orderId: maxId + 1, itemCount: orderItems.length });
}));

app.post('/api/shop/:shopId/download', asyncHandler(async (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });

  const { categoryId, number, password, buyerWechat, confirmReclaim } = req.body;
  const wechat = String(buyerWechat || '').trim();
  if (!wechat) return res.status(400).json({ error: '请填写你的微信名' });

  const cat = db.categories.find(c => c.id === Number(categoryId) && c.seller_id === admin.id);
  if (!cat) return res.status(404).json({ error: '分类不存在' });

  const img = db.images.find(i => i.category_id === cat.id && i.number === Number(number) && i.seller_id === admin.id);
  if (!img) return res.status(404).json({ error: '编号不存在' });

  const ok = await bcrypt.compare(String(password || ''), img.password_hash);
  if (!ok) return res.status(401).json({ error: '密码错误' });

  const claimCount = db.claims.filter(cl => cl.image_id === img.id && cl.seller_id === admin.id).length;
  if (claimCount > 0 && !confirmReclaim) {
    return res.status(409).json({
      needConfirm: true,
      count: claimCount,
      nextCount: claimCount + 1,
      message: `该图片已领取 ${claimCount} 次，确认第 ${claimCount + 1} 次领取？`
    });
  }

  const fileBuffer = await downloadCosBuffer(img.file_key);
  const maxClaimId = db.claims.length ? Math.max(...db.claims.map(c => c.id)) : 0;
  db.claims.push({
    id: maxClaimId + 1, seller_id: admin.id, category_id: cat.id,
    image_id: img.id, image_number: img.number, buyer_wechat: wechat,
    created_at: new Date().toISOString()
  });
  img.claimed = 1;
  img.sold = 1;
  img.enabled = 0;
  img.draft = 0;
  saveDB(db);

  const ext = path.extname(img.original_name) || '';
  const safeName = encodeURIComponent(`图片-${number}${ext}`);
  res.setHeader('X-Claim-Count', String(claimCount + 1));
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${safeName}`);
  res.setHeader('Content-Type', img.mime_type || 'application/octet-stream');
  res.send(fileBuffer);
}));

app.post('/api/shop/:shopId/batch-download', asyncHandler(async (req, res) => {
  const db = loadDB();
  const admin = findAdminByShopId(db, req.params.shopId);
  if (!admin) return res.status(404).json({ error: '店铺 ID 不存在' });

  const { items, buyerWechat, confirmReclaim } = req.body;
  const wechat = String(buyerWechat || '').trim();
  if (!wechat) return res.status(400).json({ error: '请填写你的微信名' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: '没有可领取的编号' });

  const seen = new Set();
  const targets = [];
  const errors = [];
  const needConfirm = [];

  for (const raw of items) {
    const number = Number(raw.number);
    const password = String(raw.password || '');
    if (!number || !password) {
      errors.push('有缺失编号或密码');
      continue;
    }
    const parentName = raw.parentName ? String(raw.parentName).trim() : '';
    const subName = raw.subName ? String(raw.subName).trim() : '';
    const key = parentName + '|' + subName + '|' + number + '|' + password;
    if (seen.has(key)) continue;
    seen.add(key);

    let cat = null;
    if (raw.categoryId) {
      cat = db.categories.find(c => c.id === Number(raw.categoryId) && c.seller_id === admin.id);
    }
    if (!cat && parentName && subName) {
      const parent = db.categories.find(c =>
        c.seller_id === admin.id && !c.parent_id && c.name === parentName
      );
      if (parent) {
        cat = db.categories.find(c =>
          c.seller_id === admin.id && c.parent_id === parent.id && c.name === subName
        );
      }
    }
    if (!cat && subName) {
      const matches = db.categories.filter(c =>
        c.seller_id === admin.id && c.parent_id && c.name === subName
      );
      if (matches.length === 1) cat = matches[0];
    }

    let img = null;
    if (cat) {
      img = db.images.find(i => i.category_id === cat.id && i.number === number && i.seller_id === admin.id);
    }
    if (!img) {
      const candidates = db.images.filter(i => i.seller_id === admin.id && i.number === number);
      for (const cand of candidates) {
        const ok = await bcrypt.compare(password, cand.password_hash);
        if (ok) {
          img = cand;
          cat = db.categories.find(c => c.id === img.category_id);
          break;
        }
      }
    }
    if (!img) {
      errors.push(`编号 ${number} 不存在`);
      continue;
    }

    const ok = await bcrypt.compare(password, img.password_hash);
    if (!ok) {
      errors.push(`编号 ${number} 密码错误`);
      continue;
    }

    const claimCount = db.claims.filter(cl => cl.image_id === img.id && cl.seller_id === admin.id).length;
    if (claimCount > 0 && !confirmReclaim) {
      const subCat = db.categories.find(c => c.id === img.category_id);
      const pCat = subCat && subCat.parent_id ? db.categories.find(c => c.id === subCat.parent_id) : null;
      needConfirm.push({
        number: img.number,
        count: claimCount,
        nextCount: claimCount + 1,
        parentName: pCat ? pCat.name : parentName,
        subName: subCat ? subCat.name : subName
      });
    }
    targets.push({ img, cat, claimCount });
  }

  if (errors.length) return res.status(400).json({ error: errors.join('；') });

  if (needConfirm.length && !confirmReclaim) {
    return res.status(409).json({
      needConfirm: true,
      items: needConfirm,
      message: needConfirm.map(it => `编号 ${it.number} 已领取 ${it.count} 次`).join('；') + '，确认继续领取？'
    });
  }

  const unique = [];
  const seenIds = new Set();
  for (const t of targets) {
    if (!seenIds.has(t.img.id)) {
      seenIds.add(t.img.id);
      unique.push(t);
    }
  }

  const files = [];
  for (const t of unique) {
    const buf = await downloadCosBuffer(t.img.file_key);
    const ext = path.extname(t.img.original_name) || '';
    files.push({ name: `图片-${t.img.number}${ext}`, data: buf });
  }

  const zipBuf = createZip(files);

  let maxClaimId = db.claims.length ? Math.max(...db.claims.map(c => c.id)) : 0;
  for (const t of unique) {
    maxClaimId++;
    db.claims.push({
      id: maxClaimId, seller_id: admin.id, category_id: t.img.category_id,
      image_id: t.img.id, image_number: t.img.number, buyer_wechat: wechat,
      created_at: new Date().toISOString()
    });
    t.img.claimed = 1;
    t.img.sold = 1;
    t.img.enabled = 0;
    t.img.draft = 0;
  }
  saveDB(db);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="images-${Date.now()}.zip"`);
  res.send(zipBuf);
}));

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.use((err, req, res, next) => {
  console.error('[请求错误]', req.method, req.path, err);
  if (res.headersSent) return next(err);
  const msg = (err && err.message) ? err.message : '服务器内部错误';
  res.status(500).json({ error: '服务器内部错误：' + msg });
});

app.listen(PORT, '0.0.0.0', () => console.log(`运行在 http://0.0.0.0:${PORT}`));
