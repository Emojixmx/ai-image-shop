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

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = { admins: [], categories: [], images: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
    return initial;
  }
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
  catch (e) { return { admins: [], categories: [], images: [] }; }
}
function saveDB(db) { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }

(async () => {
  const db = loadDB();
  if (db.admins.length === 0) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'admin123456';
    db.admins.push({ id: 1, username, password_hash: await bcrypt.hash(password, 10) });
    saveDB(db);
    console.log(`[初始化] 管理员账号: ${username} / ${password}`);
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

// ---- 管理员 ----
app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body;
  const db = loadDB();
  const admin = db.admins.find(a => a.username === username);
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  req.session.adminId = admin.id;
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/admin/me', (req, res) => {
  res.json({ loggedIn: !!req.session.adminId });
});

app.get('/api/admin/categories', requireAdmin, (req, res) => {
  const db = loadDB();
  res.json(db.categories.map(c => ({
    ...c,
    imageCount: db.images.filter(i => i.category_id === c.id).length
  })));
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const { name, description, color } = req.body;
  if (!name) return res.status(400).json({ error: '分类名不能为空' });
  const db = loadDB();
  const cat = {
    id: db.categories.length ? Math.max(...db.categories.map(c => c.id)) + 1 : 1,
    name, description: description || '', color: color || '#6366f1',
    created_at: new Date().toISOString()
  };
  db.categories.push(cat);
  saveDB(db);
  res.json(cat);
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const cat = db.categories.find(c => c.id === Number(req.params.id));
  if (!cat) return res.status(404).json({ error: '分类不存在' });
  const { name, description, color } = req.body;
  if (name !== undefined) cat.name = name;
  if (description !== undefined) cat.description = description;
  if (color !== undefined) cat.color = color;
  saveDB(db);
  res.json(cat);
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const id = Number(req.params.id);
  const idx = db.categories.findIndex(c => c.id === id);
  if (idx === -1) return res.status(404).json({ error: '分类不存在' });
  db.images.filter(i => i.category_id === id).forEach(img => {
    const p = path.join(UPLOAD_DIR, img.file_key);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });
  db.images = db.images.filter(i => i.category_id !== id);
  db.categories.splice(idx, 1);
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/images/upload', requireAdmin, upload.array('files'), async (req, res) => {
  const { categoryId, passwords } = req.body;
  let pwdList = [];
  try { pwdList = JSON.parse(passwords || '[]'); } catch (e) {}
  const catId = Number(categoryId);
  const db = loadDB();
  if (!db.categories.find(c => c.id === catId)) {
    return res.status(404).json({ error: '分类不存在' });
  }
  const existing = db.images.filter(i => i.category_id === catId);
  let maxNum = existing.length ? Math.max(...existing.map(i => i.number)) : 0;
  let maxId = db.images.length ? Math.max(...db.images.map(i => i.id)) : 0;
  const results = [];
  for (let i = 0; i < req.files.length; i++) {
    const file = req.files[i];
    const pwd = (pwdList[i] && String(pwdList[i]).trim()) || ('p' + Math.random().toString(36).slice(2, 8));
    maxNum++; maxId++;
    const img = {
      id: maxId, category_id: catId, number: maxNum,
      file_key: file.filename, original_name: file.originalname,
      mime_type: file.mimetype,
      password_hash: await bcrypt.hash(pwd, 10),
      plain_password: pwd,
      enabled: 1, created_at: new Date().toISOString()
    };
    db.images.push(img);
    results.push({ id: img.id, number: img.number, original_name: img.original_name, password: pwd });
  }
  saveDB(db);
  res.json({ ok: true, images: results });
});

app.get('/api/admin/categories/:id/images', requireAdmin, (req, res) => {
  const db = loadDB();
  const catId = Number(req.params.id);
  res.json(db.images
    .filter(i => i.category_id === catId)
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
  const img = db.images.find(i => i.id === Number(req.params.id));
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.password_hash = await bcrypt.hash(password, 10);
  img.plain_password = password;
  saveDB(db);
  res.json({ ok: true });
});

app.delete('/api/admin/images/:id', requireAdmin, (req, res) => {
  const db = loadDB();
  const id = Number(req.params.id);
  const idx = db.images.findIndex(i => i.id === id);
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
  const img = db.images.find(i => i.id === Number(req.params.id));
  if (!img) return res.status(404).json({ error: '图片不存在' });
  img.enabled = img.enabled ? 0 : 1;
  saveDB(db);
  res.json({ ok: true, enabled: img.enabled });
});

// ---- 买家 ----
app.get('/api/categories', (req, res) => {
  const db = loadDB();
  res.json(db.categories.map(c => ({
    id: c.id, name: c.name, description: c.description, color: c.color,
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
  const ok = await bcrypt.compare(password, img.password_hash);
  if (!ok) return res.status(401).json({ error: '密码错误' });
  const filePath = path.join(UPLOAD_DIR, img.file_key);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: '文件不存在' });
  const ext = path.extname(img.original_name) || '';
  res.download(filePath, `图片-${number}${ext}`);
});

// ---- 页面（不再把根目录整个公开）----
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, () => console.log(`运行在 http://localhost:${PORT}`));
