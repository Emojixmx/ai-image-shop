const express = require('express');
const session = require('express-session');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function normalizeDB(db) {
  if (!db.admins) db.admins = [];
  if (!db.categories) db.categories = [];
  if (!db.images) db.images = [];
  db.admins.forEach((a, idx) => {
    if (!a.id) a.id = idx + 1;
    if (a.avatar === undefined) a.avatar = '';
  });
  db.categories.forEach(c => {
    if (c.parent_id === undefined) c.parent_id = null;
    if (c.seller_id === undefined) c.seller_id = db.admins[0] ? db.admins[0].id : 1;
    if (c.cover === undefined) c.cover = '';
    if (!c.color) c.color = '#6366f1';
  });
  db.images.forEach(i => {
    if (i.seller_id === undefined) i.seller_id = db.admins[0] ? db.admins[0].id : 1;
  });
  return db;
}

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = normalizeDB({ admins: [], categories: [], images: [] });
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    return normalizeDB(JSON.parse(fs.readFileSync(DB_PATH, 'utf8')));
  } catch (e) {
    return normalizeDB({ admins: [], categories: [], images: [] });
  }
}
function saveDB(db) { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }

(async () => {
  const db = loadDB();
  if (db.admins.length === 0) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'admin123456';
    db.admins.push({
      id: 1, username, avatar: '',
      password_hash: await bcrypt.hash(password, 10),
      created_at: new Date().toISOString()
    });
    saveDB(db);
    console.log(`[初始化] 管理员账号: ${username} / ${password}`);
  } else {
    saveDB(db);
  }
})();

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' }
}));

const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 20 * 1024 * 1024 } });

function requireAdmin(req, res, next) {
  if (req.session.adminId) return next();
  res.status(401).json({ error: '请先登录' });
}

function getChildIds(db, parentId, sellerId) {
  const ids = new Set([parentId]);
  let changed = true;
  while (changed) {
    changed = false;
    db.categories.forEach(c => {
      if (c.seller_id === sellerId && c.parent_id && ids.has(c.parent_id) && !ids.has(c.id)) {
        ids.add(c.id);
        changed = true;
      }
    });
  }
  return ids;
}

// ---- 卖家注册/登录 ----
app.post('/api/admin/register', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (username.length < 2) return res.status(400).json({ error: '用户名至少 2 个字符' });
  if (password.length < 4) return res.status(400).json({ error: '密码至少 4 位' });
  const db = loadDB();
  if (db.admins.some(a => a.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ error: '用户名已存在' });
  }
  const maxId = db.admins.length ? Math.max(...db.admins.map(a => a.id)) : 0;
  const admin = {
    id: maxId + 1,
    username,
    avatar: '',
    password_hash: await bcrypt.hash(password, 10),
    created_at: new Date().toISOString()
  };
  db.admins.push(admin);
  saveDB(db);
  req.session.adminId = admin.id;
  res.json({ ok: true, user: { id: admin.id, username: admin.username, avatar: admin.avatar } });
});

app.post('/api/admin/login', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const db = loadDB();
  const admin = db.admins.find(a => a.username === username);
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  req.session.adminId = admin.id;
  res.json({ ok: true, user: { id: admin.id, username: admin.username, avatar: admin.avatar || '' } });
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/admin/me', (req, res) => {
  if (!req.session.adminId) return res.json({ loggedIn: false });
  const db = loadDB();
  const admin = db.admins.find(a => a.id === req.session.adminId);
  if (!admin) return res.json({ loggedIn: false });
  res.json({
    loggedIn: true,
    user: { id: admin.id, username: admin.username, avatar: admin.avatar || '' }
  });
});

app.put('/api/admin/profile', requireAdmin, async (req, res) => {
  const db = loadDB();
  const admin = db.admins.find(a => a.id === req.session.adminId);
  if (!admin) return res.status(404).json({ error: '账号不存在' });

  const { username, avatar, currentPassword, newPassword } = req.body;

  if (username !== undefined) {
    const uname = String(username).trim();
    if (uname.length < 2) return res.status(400).json({ error: '用户名至少 2 个字符' });
    if (db.admins.some(a => a.id !== admin.id && a.username.toLowerCase() === uname.toLowerCase())) {
      return res.status(400).json({ error: '用户名已被占用' });
    }
    admin.username = uname;
  }

  if (avatar !== undefined) {
    if (typeof avatar !== 'string' || avatar.length > 2000000) {
      return res.status(400).json({ error: '头像太大' });
    }
    admin.avatar = avatar;
  }

  if (newPassword) {
    if (!currentPassword) return res.status(400).json({ error: '请输入原密码' });
    const ok = await bcrypt.compare(String(currentPassword), admin.password_hash);
    if (!ok) return res.status(400).json({ error: '原密码错误' });
    if (String(newPassword).length < 4) return res.status(400).json({ error: '新密码至少 4 位' });
    admin.password_hash = await bcrypt.hash(String(newPassword), 10);
  }

  saveDB(db);
  res.json({ ok: true, user: { id: admin.id, username: admin.username, avatar: admin.avatar || '' } });
});

// ---- 卖家分类 ----
app.get('/api/admin/categories', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const myCats = db.categories.filter(c => c.seller_id === sellerId);
  const myImages = db.images.filter(i => i.seller_id === sellerId);
  res.json(myCats.map(c => {
    const childIds = getChildIds(db, c.id, sellerId);
    return {
      ...c,
      imageCount: myImages.filter(i => childIds.has(i.category_id)).length,
      subCount: myCats.filter(x => x.parent_id === c.id).length
    };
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
    seller_id: sellerId,
    parent_id: pid,
    name: String(name).trim(),
    description: description ? String(description).trim() : '',
    color: color || '#6366f1',
    cover: safeCover,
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
  if (name !== undefined) cat.name = String(name).trim();
  if (description !== undefined) cat.description = String(description).trim();
  if (color !== undefined) cat.color = color;
  if (cover !== undefined && typeof cover === 'string' && cover.length <= 2000000) cat.cover = cover;
  saveDB(db);
  res.json(cat);
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const id = Number(req.params.id);
  const target = db.categories.find(c => c.id === id && c.seller_id === sellerId);
  if (!target) return res.status(404).json({ error: '分类不存在' });

  const idsToDelete = getChildIds(db, id, sellerId);
  db.images.filter(i => idsToDelete.has(i.category_id) && i.seller_id === sellerId).forEach(img => {
    const p = path.join(UPLOAD_DIR, img.file_key);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });
  db.images = db.images.filter(i => !(idsToDelete.has(i.category_id) && i.seller_id === sellerId));
  db.categories = db.categories.filter(c => !idsToDelete.has(c.id));
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/images/upload', requireAdmin, upload.array('files'), async (req, res) => {
  const { categoryId, passwords } = req.body;
  let pwdList = [];
  try { pwdList = JSON.parse(passwords || '[]'); } catch (e) {}
  const catId = Number(categoryId);
  const sellerId = req.session.adminId;
  const db = loadDB();
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  if (!cat.parent_id) return res.status(400).json({ error: '图片只能上传到小分类下' });

  const existing = db.images.filter(i => i.category_id === catId);
  let maxNum = existing.length ? Math.max(...existing.map(i => i.number)) : 0;
  let maxId = db.images.length ? Math.max(...db.images.map(i => i.id)) : 0;
  const results = [];
  for (let i = 0; i < req.files.length; i++) {
    const file = req.files[i];
    const pwd = (pwdList[i] && String(pwdList[i]).trim()) || ('p' + Math.random().toString(36).slice(2, 8));
    maxNum++; maxId++;
    const img = {
      id: maxId,
      seller_id: sellerId,
      category_id: catId,
      number: maxNum,
      file_key: file.filename,
      original_name: file.originalname,
      mime_type: file.mimetype,
      password_hash: await bcrypt.hash(pwd, 10),
      plain_password: pwd,
      enabled: 1,
      created_at: new Date().toISOString()
    };
    db.images.push(img);
    results.push({ id: img.id, number: img.number, original_name: img.original_name, password: pwd });
  }
  saveDB(db);
  res.json({ ok: true, images: results });
});

app.get('/api/admin/categories/:id/images', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const catId = Number(req.params.id);
  const cat = db.categories.find(c => c.id === catId && c.seller_id === sellerId);
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  res.json(db.images
    .filter(i => i.category_id === catId && i.seller_id === sellerId)
    .sort((a, b) => a.number - b.number)
    .map(i => ({
      id: i.id,
      number: i.number,
      original_name: i.original_name,
      enabled: i.enabled,
      plain_password: i.plain_password || ''
    })));
});

app.put('/api/admin/images/:id/password', requireAdmin, async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: '密码不能为空' });
  const db = loadDB();
  const sellerId = req.session.adminId;
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === sellerId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.password_hash = await bcrypt.hash(String(password), 10);
  img.plain_password = String(password);
  saveDB(db);
  res.json({ ok: true });
});

app.delete('/api/admin/images/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const id = Number(req.params.id);
  const idx = db.images.findIndex(i => i.id === id && i.seller_id === sellerId);
  if (idx === -1) return res.status(404).json({ error: '图片不存在' });
  const img = db.images[idx];
  const p = path.join(UPLOAD_DIR, img.file_key);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  db.images.splice(idx, 1);
  saveDB(db);
  res.json({ ok: true });
});

app.put('/api/admin/images/:id/toggle', requireAdmin, (req, res) => {
  const db = loadDB();
  const sellerId = req.session.adminId;
  const img = db.images.find(i => i.id === Number(req.params.id) && i.seller_id === sellerId);
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.enabled = img.enabled ? 0 : 1;
  saveDB(db);
  res.json({ ok: true, enabled: img.enabled });
});

// ---- 买家公开接口 ----
app.get('/api/categories', (req, res) => {
  const db = loadDB();
  const topCats = db.categories.filter(c => !c.parent_id);
  res.json(topCats.map(c => {
    const childIds = getChildIds(db, c.id, c.seller_id);
    const subCount = db.categories.filter(x => x.parent_id === c.id).length;
    const imageCount = db.images.filter(i => childIds.has(i.category_id) && i.enabled).length;
    return {
      id: c.id,
      name: c.name,
      description: c.description || '',
      cover: c.cover || '',
      color: c.color || '#6366f1',
      subCount,
      imageCount
    };
  }));
});

app.get('/api/categories/:id/children', (req, res) => {
  const db = loadDB();
  const parentId = Number(req.params.id);
  const children = db.categories.filter(c => c.parent_id === parentId);
  res.json(children.map(c => ({
    id: c.id,
    name: c.name,
    description: c.description || '',
    color: c.color || '#6366f1',
    imageCount: db.images.filter(i => i.category_id === c.id && i.enabled).length
  })));
});

app.post('/api/download', async (req, res) => {
  const { categoryId, number, password } = req.body;
  const db = loadDB();
  const img = db.images.find(i =>
    i.category_id === Number(categoryId) && i.number === Number(number) && i.enabled
  );
  if (!img) return res.status(404).json({ error: '编号不存在或已下架' });
  const ok = await bcrypt.compare(String(password), img.password_hash);
  if (!ok) return res.status(401).json({ error: '密码错误' });
  const filePath = path.join(UPLOAD_DIR, img.file_key);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: '文件不存在' });
  const ext = path.extname(img.original_name) || '';
  res.download(filePath, `图片-${number}${ext}`);
});

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, () => console.log(`运行在 http://localhost:${PORT}`));
