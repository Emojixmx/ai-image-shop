<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI 图片小铺</title>
<style>
:root{
  --cream-bg:#FBF6EE;
  --cream-soft:#F4ECE1;
  --cream-line:#E7DDD0;
  --paper:#FFFDF9;
  --ink:#242424;
  --ink-soft:#6E6E6E;
  --gray-soft:#F2F2F2;
  --gray-line:#E4E4E4;
  --dark:#2C2C2C;
  --accent-light:#EDE3D4;
}
*{box-sizing:border-box;margin:0;padding:0}
html{overflow-y:scroll;scrollbar-width:thin}
::-webkit-scrollbar{width:9px}
::-webkit-scrollbar-track{background:var(--cream-bg)}
::-webkit-scrollbar-thumb{background:#d9cfc1;border-radius:5px}
body{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;background:var(--cream-bg);min-height:100vh;color:var(--ink);padding-bottom:84px}

#entryView{
  min-height:100vh;
  display:flex;
  align-items:center;
  justify-content:center;
  padding:24px 16px;
  background:linear-gradient(180deg,#FFFCF7 0%,#F6EFE5 100%);
}
.entry{max-width:400px;width:100%;background:rgba(255,253,249,.96);border:1px solid var(--cream-line);border-radius:20px;padding:30px 24px;box-shadow:0 18px 50px rgba(80,70,55,.12);text-align:center}
.entry h1{font-size:26px;margin-bottom:8px;color:var(--ink);letter-spacing:1px}
.entry p{font-size:14px;color:var(--ink-soft);margin-bottom:18px}
.entry input{width:100%;padding:13px 15px;border:1.5px solid var(--cream-line);border-radius:12px;font-size:17px;text-align:center;letter-spacing:2px;outline:none;margin-bottom:12px;background:#fff}
.entry input:focus{border-color:#b8aea0}
.entry .btn{width:100%;padding:13px;border:none;border-radius:12px;background:var(--dark);color:#fff;font-size:16px;font-weight:700;cursor:pointer}
.entry .btn:hover{background:#3a3a3a}
.entry .msg{font-size:13px;color:#b44a3c;margin-top:10px;min-height:18px}

#shopView{
  min-height:100vh;
  background:
    linear-gradient(rgba(255,250,242,.55), rgba(255,250,242,.70)),
    url('https://img.imgbed.dev/file/1798117858874_IMG_25233.jpg') center center / cover no-repeat fixed;
}
.shop-inner{max-width:1100px;margin:0 auto;padding:22px 14px 24px}

.shop-header{display:flex;align-items:center;gap:10px;background:rgba(255,253,249,.90);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.7);padding:12px 14px;border-radius:16px;color:var(--ink);margin-bottom:14px;flex-wrap:wrap;box-shadow:0 6px 20px rgba(80,70,55,.08)}
.shop-avatar{width:44px;height:44px;border-radius:50%;background:var(--cream-soft);color:var(--ink);font-weight:800;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;border:1px solid var(--cream-line)}
.shop-avatar img{width:100%;height:100%;object-fit:cover}
.shop-meta{flex:1;min-width:0}
.shop-meta .name{font-weight:700;font-size:16px}
.shop-meta .sid{font-size:12px;color:var(--ink-soft);display:flex;align-items:center;gap:6px;margin-top:2px}
.copy-mini{border:none;background:var(--cream-soft);color:#444;padding:3px 8px;border-radius:6px;font-size:11px;cursor:pointer}
.shop-change{border:1px solid var(--cream-line);background:#fff;color:var(--ink);padding:8px 10px;border-radius:10px;font-size:13px;cursor:pointer;white-space:nowrap}

.folder-wrap{position:relative}
.folder-tabs{display:flex;gap:6px;padding-left:6px}
.folder-tab{position:relative;border:none;padding:11px 20px;border-radius:14px 14px 0 0;font-size:15px;font-weight:700;cursor:pointer;background:rgba(244,236,225,.88);color:#5f5f5f;transition:.25s;border:1px solid var(--cream-line);border-bottom:none}
.folder-tab.active{background:rgba(255,253,249,.96);color:var(--ink);transform:translateY(1px);z-index:2}
.folder-body{background:rgba(255,253,249,.86);backdrop-filter:blur(6px);border:1px solid var(--cream-line);border-top:none;border-radius:0 18px 18px 18px;overflow:hidden;box-shadow:0 16px 40px rgba(80,70,55,.12);min-height:360px}
.folder-track{display:flex;width:200%;transition:transform .38s cubic-bezier(.22,1,.36,1)}
.folder-pane{width:50%;padding:18px 14px 24px;flex-shrink:0}

.search-box{margin-bottom:14px}
.search-box input{width:100%;padding:11px 14px;border:1.5px solid var(--cream-line);border-radius:12px;font-size:14px;outline:none;background:rgba(255,255,255,.92)}
.search-box input:focus{border-color:#b8aea0}

.crumb{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.crumb button{border:none;background:var(--cream-soft);color:#444;padding:8px 12px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer}
.crumb .title{font-size:15px;font-weight:700;color:#333}

.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:11px}
@media (min-width:640px){.grid{grid-template-columns:repeat(3,1fr);gap:14px}}
@media (min-width:920px){.grid{grid-template-columns:repeat(4,1fr);gap:16px}}

.block{border-radius:16px;min-height:120px;padding:12px;cursor:pointer;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center;box-shadow:0 8px 20px rgba(80,70,55,.10);transition:.22s;color:var(--ink);background:var(--c,#CFE8FF)}
.block:hover{transform:translateY(-3px) scale(1.02)}
.block.cover{background-size:cover;background-position:center;color:#fff}
.block.cover::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(30,30,30,.18),rgba(30,30,30,.62))}
.block.color::after{content:'';position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,0) 60%,rgba(0,0,0,.04))}
.block .inner{position:relative;z-index:1;width:100%}
.block .name{font-size:16px;font-weight:800;line-height:1.35;word-break:break-all}
.block.color .name{color:#2c2c2c;text-shadow:none}
.block.cover .name{color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.4)}
.block .sub{margin-top:7px;font-size:12px;font-weight:500}
.block.color .sub{color:#5d5d5d;opacity:.9}
.block.cover .sub{color:#fff;opacity:.92;text-shadow:0 1px 4px rgba(0,0,0,.4)}

.photo-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:11px}
@media (min-width:640px){.photo-grid{grid-template-columns:repeat(3,1fr);gap:14px}}
.photo-card{background:rgba(255,255,255,.94);border:1px solid var(--cream-line);border-radius:14px;overflow:hidden;cursor:pointer;transition:.2s;box-shadow:0 6px 16px rgba(80,70,55,.07);position:relative}
.photo-card:hover{transform:translateY(-3px);box-shadow:0 12px 24px rgba(80,70,55,.12)}
.photo-card img{width:100%;aspect-ratio:1/1;object-fit:contain;display:block;background:#f7f3ec}
.photo-card .bar{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:7px 9px;font-size:12px;font-weight:700;color:#333}
.photo-card .price{color:#b44a3c}
.cart-mini{border:none;background:var(--dark);color:#fff;border-radius:8px;padding:4px 7px;font-size:11px;cursor:pointer;white-space:nowrap}
.cart-mini.in-cart{background:#8d8d8d}
.empty{text-align:center;color:#8a8a8a;padding:40px 10px;font-size:14px}

.modal{position:fixed;inset:0;background:rgba(25,25,25,.58);display:none;align-items:center;justify-content:center;padding:16px;z-index:60}
.modal.show{display:flex}
.modal-box{background:var(--paper);border-radius:18px;padding:20px;width:100%;max-width:480px;max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);border:1px solid var(--cream-line)}
.modal-box h2{font-size:19px;margin-bottom:12px}
.field{margin-bottom:12px}
.field label{display:block;font-size:13px;color:#555;margin-bottom:6px}
.field input{width:100%;padding:11px 13px;border:1.5px solid var(--cream-line);border-radius:10px;font-size:15px;outline:none;background:#fff}
.field input:focus{border-color:#b8aea0}
.btn{width:100%;padding:12px;border:none;border-radius:10px;background:var(--dark);color:#fff;font-size:15px;font-weight:700;cursor:pointer}
.btn:hover{background:#3a3a3a}
.btn.ghost{background:var(--cream-soft);color:#333;margin-top:8px}
.msg{margin-top:10px;font-size:14px;min-height:20px;text-align:center}
.msg.ok{color:#4f7a5a}
.msg.err{color:#b44a3c}
.tip{font-size:12px;color:#777;margin-top:10px;line-height:1.6;background:#f7f2ea;padding:10px;border-radius:10px}
.qr-box{background:#f7f2ea;border:1px dashed #d6cbbb;border-radius:12px;padding:12px;text-align:center;margin-bottom:12px}
.qr-box img{max-width:190px;border-radius:10px;display:block;margin:0 auto 6px}
.shot-preview{width:100%;max-height:160px;object-fit:contain;border-radius:10px;margin-top:8px;display:none;border:1px solid var(--cream-line)}
#photoViewerModal .modal-box{max-width:580px;text-align:center}
#viewerFullImg{max-width:100%;max-height:68vh;object-fit:contain;border-radius:10px;background:#f7f3ec;display:block;margin:0 auto}
.viewer-price{font-size:16px;font-weight:800;color:#b44a3c;margin:6px 0 2px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.cart-item,.buy-item{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--cream-line)}
.cart-item img,.buy-item img{width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid var(--cream-line);flex-shrink:0}
.cart-item .info,.buy-item .info{flex:1;min-width:0;font-size:13px}
.cart-item .info .sub,.buy-item .info .sub{font-size:11px;color:#777;margin-top:2px}
.cart-item .price,.buy-item .price{color:#b44a3c;font-weight:700;font-size:12px;margin-top:2px}
.cart-remove{border:none;background:#f5e6e3;color:#a14a3d;border-radius:8px;padding:5px 8px;font-size:12px;cursor:pointer}
.cart-total{font-weight:700;margin:10px 0;font-size:14px}
.cart-empty{color:#8a8a8a;font-size:13px;text-align:center;padding:20px 0}

.bottom-cart-bar{position:fixed;right:16px;bottom:18px;z-index:50;display:none}
.bottom-cart-btn{display:flex;align-items:center;gap:6px;background:var(--dark);color:#fff;border:none;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:700;box-shadow:0 8px 24px rgba(44,44,44,.30);cursor:pointer;transition:.2s}
.bottom-cart-btn:active{transform:scale(.96)}
.bottom-cart-btn.cart-active{background:#6f6f6f}
.cart-badge{background:#fff;color:var(--dark);border-radius:999px;padding:1px 7px;font-size:12px;font-weight:800;line-height:1.4}
</style>
</head>
<body>

<div id="entryView">
  <div class="entry">
    <h1>AI 图片小铺</h1>
    <p>请输入卖家给你的店铺 ID 进入小铺</p>
    <input id="shopIdInput" type="number" inputmode="numeric" placeholder="例如 482916">
    <button class="btn" id="enterShopBtn">进入店铺</button>
    <div class="msg" id="entryMsg"></div>
  </div>
</div>

<div id="shopView" style="display:none">
  <div class="shop-inner">
    <div class="shop-header">
      <div class="shop-avatar" id="shopAvatar"></div>
      <div class="shop-meta">
        <div class="name" id="shopName"></div>
        <div class="sid">店铺 ID：<span id="shopIdText"></span><button class="copy-mini" id="copyShopIdBtn">复制</button></div>
      </div>
      <button class="shop-change" id="changeShopBtn">换店铺</button>
    </div>
    <div class="folder-wrap">
      <div class="folder-tabs">
        <button class="folder-tab active" id="tabShowcase">展示橱窗</button>
        <button class="folder-tab" id="tabClaim">领取图片</button>
      </div>
      <div class="folder-body">
        <div class="folder-track" id="folderTrack">
          <div class="folder-pane">
            <div class="search-box" id="showSearchWrap" style="display:none"><input id="showSearch" type="text" placeholder="搜索小分类（边输边匹配）..."></div>
            <div id="showCrumb" class="crumb" style="display:none"><button id="showBackBtn">← 返回</button><span class="title" id="showCrumbTitle"></span></div>
            <div id="showGrid" class="grid"></div>
            <div id="showEmpty" class="empty" style="display:none"></div>
          </div>
          <div class="folder-pane">
            <div class="search-box" id="claimSearchWrap" style="display:none"><input id="claimSearch" type="text" placeholder="搜索小分类（边输边匹配）..."></div>
            <div id="claimCrumb" class="crumb" style="display:none"><button id="claimBackBtn">← 返回</button><span class="title" id="claimCrumbTitle"></span></div>
            <div id="claimGrid" class="grid"></div>
            <div id="claimEmpty" class="empty" style="display:none"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

<div id="bottomCartBar" class="bottom-cart-bar">
  <button id="cartBtn" class="bottom-cart-btn">🛒 购物车 <span class="cart-badge" id="cartBadge">0</span></button>
</div>

<div class="modal" id="photoViewerModal">
  <div class="modal-box">
    <h2 id="viewerTitle" style="margin-bottom:8px">图片预览</h2>
    <img id="viewerFullImg" alt="">
    <div class="viewer-price" id="viewerPrice"></div>
    <div class="row" style="margin-top:12px;justify-content:center">
      <button class="btn" id="viewerBuyBtn" style="width:auto;padding:10px 18px">看好了，立即购买</button>
      <button class="btn ghost" id="viewerCartBtn" style="width:auto;padding:10px 18px;margin-top:0">加入购物车</button>
      <button class="btn ghost" id="viewerCloseBtn" style="width:auto;padding:10px 18px;margin-top:0">关闭</button>
    </div>
    <div class="tip">这是展示预览图（带水印）；付款核验后，在“领取图片”输入编号和密码下载无水印原图。</div>
  </div>
</div>

<div class="modal" id="cartModal">
  <div class="modal-box">
    <h2>购物车</h2>
    <div id="cartList"></div>
    <div class="cart-total" id="cartTotal"></div>
    <button class="btn" id="cartCheckoutBtn">去结算</button>
    <button class="btn ghost" id="cartClearBtn">清空购物车</button>
    <button class="btn ghost" id="cartCloseBtn">关闭</button>
  </div>
</div>

<div class="modal" id="buyModal">
  <div class="modal-box">
    <h2 id="buyTitle">购买图片</h2>
    <div id="buyItemsBox"></div>
    <div class="viewer-price" id="buyPrice" style="margin-bottom:10px"></div>
    <div class="qr-box" id="qrBox"></div>
    <div class="field"><label>你的付款微信名字（卖家核对用，必填）</label><input id="buyerWechatInput" type="text" placeholder="例如：小王"></div>
    <div class="field"><label>上传付款截图（必填）</label><input id="shotInput" type="file" accept="image/*"><img id="shotPreview" class="shot-preview" alt=""></div>
    <button class="btn" id="submitOrderBtn">提交，等卖家核验</button>
    <button class="btn ghost" id="buyCloseBtn">取消</button>
    <div class="msg" id="buyMsg"></div>
    <div class="tip">提交后卖家核对收款，确认后会把编号和密码发给你。拿到密码后点上方【领取图片】，进入对应大分类、小分类，输入编号和密码下载无水印原图。</div>
  </div>
</div>

<div class="modal" id="claimModal">
  <div class="modal-box">
    <h2 id="claimTitle">领取图片</h2>
    <div class="field"><label>图片编号</label><input id="claimNumberInput" type="number" min="1" placeholder="例如 15"></div>
    <div class="field"><label>下载密码</label><input id="claimPwdInput" type="text" placeholder="输入卖家给你的密码"></div>
    <div class="field"><label>你的微信名（领取记录用，必填）</label><input id="claimWechatInput" type="text" placeholder="例如：小王"></div>
    <button class="btn" id="claimDownloadBtn">确认下载原图</button>
    <button class="btn ghost" id="claimCloseBtn">取消</button>
    <div class="msg" id="claimMsg"></div>
    <div class="tip">下载后卖家的后台会记录领取次数和你的微信名。下载成功后这张图会自动从展示区下架。下载后如果相册没看到，请到手机“文件管理/下载”里找“图片-编号.jpg”。</div>
  </div>
</div>

<script>
let shopInfo = null, shopId = '';
const SHOP_KEY = 'buyer_shop_id';
let showTop = [], showParentId = null, showParentName = '', showChildren = [], showSubId = null;
let claimTop = [], claimParentId = null, claimParentName = '', claimChildren = [];
let buyingImage = null, shotDataUrl = '', claimingSubId = null, viewingImage = null;
let cart = [];
let pendingBuyItems = [];
let buyMode = 'single';

const CREAM_PALETTE = ['#CFE8FF','#FFD6E8','#E4D6FF','#D6F5E3','#FFF3C4','#FFE0C2'];
function creamColor(id){ return CREAM_PALETTE[Math.abs(Number(id)||0)%CREAM_PALETTE.length]; }

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function formatPrice(p) { if (p === undefined || p === null || String(p).trim() === '') return '未定价'; const s = String(p).trim(); return /[¥￥元]/.test(s) ? s : '¥' + s; }
function parsePriceNumber(v) { if (v === undefined || v === null) return 0; const s = String(v).replace(/[^\d.]/g, ''); const n = parseFloat(s); return isNaN(n) ? 0 : n; }
function sumPrice(items) { return items.reduce((sum, it) => sum + parsePriceNumber(it.price), 0); }
function looseMatch(text, query) {
  const t = String(text || '').toLowerCase().replace(/\s+/g, '');
  const q = String(query || '').toLowerCase().replace(/\s+/g, '');
  if (!q) return true;
  if (t.includes(q)) return true;
  let ti = 0;
  for (let i = 0; i < q.length; i++) { ti = t.indexOf(q[i], ti); if (ti === -1) return false; ti++; }
  return true;
}
function setAvatar(el, avatar, username) { if (avatar) el.innerHTML = `<img src="${avatar}" alt="">`; else el.textContent = (username || '店').slice(0, 1).toUpperCase(); }
function copyPlain(text, btn) {
  const done = () => { const old = btn.textContent; btn.textContent = '已复制'; setTimeout(() => btn.textContent = old, 1200); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  else fallbackCopy(text, done);
}
function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); cb();
}

function cartStorageKey() { return 'cart_' + shopId; }
function loadCart() {
  if (!shopId) { cart = []; return; }
  try { const raw = localStorage.getItem(cartStorageKey()); const arr = raw ? JSON.parse(raw) : []; cart = Array.isArray(arr) ? arr.filter(x => x && x.imageId) : []; }
  catch (e) { cart = []; }
  updateCartUI();
}
function saveCart() { if (!shopId) return; try { localStorage.setItem(cartStorageKey(), JSON.stringify(cart)); } catch (e) {} updateCartUI(); }
function updateCartUI() {
  const badge = document.getElementById('cartBadge');
  const btn = document.getElementById('cartBtn');
  if (badge) badge.textContent = cart.length;
  if (btn) btn.classList.toggle('cart-active', cart.length > 0);
  const checkoutBtn = document.getElementById('cartCheckoutBtn'); if (checkoutBtn) checkoutBtn.disabled = cart.length === 0;
  const clearBtn = document.getElementById('cartClearBtn'); if (clearBtn) clearBtn.disabled = cart.length === 0;
}
function isInCart(imageId) { return cart.some(x => Number(x.imageId) === Number(imageId)); }
function addToCart(item) {
  if (!shopId) return false;
  if (isInCart(item.imageId)) { alert('这张图已经在购物车里了'); return false; }
  cart.push({ imageId: Number(item.imageId), number: item.number, price: item.price || '', previewUrl: item.previewUrl || '', categoryId: item.categoryId, catName: item.catName || '' });
  saveCart(); refreshCartButtons(); return true;
}
function removeFromCart(imageId) { cart = cart.filter(x => Number(x.imageId) !== Number(imageId)); saveCart(); renderCart(); refreshCartButtons(); }
function refreshCartButtons() {
  document.querySelectorAll('[data-cart-id]').forEach(btn => {
    const id = Number(btn.dataset.cartId); const inCart = isInCart(id);
    btn.textContent = inCart ? '已加' : '+车'; btn.classList.toggle('in-cart', inCart);
  });
  const viewerCartBtn = document.getElementById('viewerCartBtn');
  if (viewerCartBtn && viewingImage) viewerCartBtn.textContent = isInCart(viewingImage.id) ? '已加入购物车' : '加入购物车';
}
function renderCart() {
  const list = document.getElementById('cartList'); const totalEl = document.getElementById('cartTotal'); if (!list) return;
  if (!cart.length) { list.innerHTML = '<div class="cart-empty">购物车是空的</div>'; if (totalEl) totalEl.textContent = ''; updateCartUI(); return; }
  list.innerHTML = cart.map(item => `
    <div class="cart-item">
      <img src="${item.previewUrl}" alt="">
      <div class="info"><b>编号 ${item.number}</b><div class="sub">${escapeHtml(item.catName || '')}</div><div class="price">${escapeHtml(formatPrice(item.price))}</div></div>
      <button class="cart-remove" data-remove-cart="${item.imageId}">移除</button>
    </div>`).join('');
  list.querySelectorAll('[data-remove-cart]').forEach(btn => { btn.onclick = () => removeFromCart(Number(btn.dataset.removeCart)); });
  if (totalEl) totalEl.textContent = '合计：¥' + sumPrice(cart).toFixed(2);
  updateCartUI();
}
document.getElementById('cartBtn').onclick = () => { if (!shopId) return; renderCart(); document.getElementById('cartModal').classList.add('show'); };
document.getElementById('cartCloseBtn').onclick = () => document.getElementById('cartModal').classList.remove('show');
document.getElementById('cartClearBtn').onclick = () => { if (!cart.length) return; if (!confirm('确定清空购物车？')) return; cart = []; saveCart(); renderCart(); refreshCartButtons(); };
document.getElementById('cartCheckoutBtn').onclick = () => { if (!cart.length) return; document.getElementById('cartModal').classList.remove('show'); openBuyModalForCart(); };

document.getElementById('enterShopBtn').onclick = () => enterShop();
document.getElementById('shopIdInput').addEventListener('keydown', e => { if (e.key === 'Enter') enterShop(); });
async function enterShop(savedId) {
  const id = savedId || document.getElementById('shopIdInput').value.trim();
  const msg = document.getElementById('entryMsg'); msg.textContent = '';
  if (!id) { msg.textContent = '请输入店铺 ID'; return false; }
  try {
    const r = await fetch('/api/shop/' + encodeURIComponent(id) + '/info');
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || '店铺 ID 不存在');
    shopId = String(data.shop_id); shopInfo = data;
    localStorage.setItem(SHOP_KEY, shopId);
    document.getElementById('shopIdInput').value = shopId;
    document.getElementById('entryView').style.display = 'none';
    document.getElementById('shopView').style.display = 'block';
    document.getElementById('bottomCartBar').style.display = 'block';
    setAvatar(document.getElementById('shopAvatar'), data.avatar, data.username);
    document.getElementById('shopName').textContent = data.username + ' 的小铺';
    document.getElementById('shopIdText').textContent = data.shop_id;
    loadCart(); loadShowTop(); loadClaimTop(); return true;
  } catch (e) { localStorage.removeItem(SHOP_KEY); msg.textContent = e.message; return false; }
}
document.getElementById('copyShopIdBtn').onclick = e => { if (shopInfo) copyPlain(String(shopInfo.shop_id), e.target); };
document.getElementById('changeShopBtn').onclick = () => {
  localStorage.removeItem(SHOP_KEY);
  document.getElementById('shopView').style.display = 'none';
  document.getElementById('entryView').style.display = 'flex';
  document.getElementById('bottomCartBar').style.display = 'none';
  document.getElementById('shopIdInput').value = ''; document.getElementById('entryMsg').textContent = '';
  shopId = ''; cart = []; updateCartUI();
};
function switchTab(tab) {
  document.getElementById('tabShowcase').classList.toggle('active', tab === 'showcase');
  document.getElementById('tabClaim').classList.toggle('active', tab === 'claim');
  document.getElementById('folderTrack').style.transform = tab === 'showcase' ? 'translateX(0)' : 'translateX(-50%)';
}
document.getElementById('tabShowcase').onclick = () => switchTab('showcase');
document.getElementById('tabClaim').onclick = () => switchTab('claim');

async function loadShowTop() {
  showParentId = null; showParentName = ''; showSubId = null; showChildren = [];
  document.getElementById('showSearch').value = '';
  document.getElementById('showSearchWrap').style.display = 'none';
  document.getElementById('showCrumb').style.display = 'none';
  document.getElementById('showGrid').className = 'grid';
  const r = await fetch('/api/shop/' + shopId + '/categories');
  showTop = await r.json(); renderShowTop();
}
function renderShowTop() {
  const grid = document.getElementById('showGrid'), empty = document.getElementById('showEmpty');
  if (!showTop.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '店铺还没有大分类～'; return; }
  empty.style.display = 'none';
  grid.innerHTML = showTop.map(c => {
    const hasCover = !!c.cover;
    const style = hasCover ? `background-image:url('${c.cover}')` : `--c:${c.color || creamColor(c.id)}`;
    return `<div class="block ${hasCover ? 'cover' : 'color'}" style="${style}" data-id="${c.id}" data-name="${escapeHtml(c.name)}"><div class="inner"><div class="name">${escapeHtml(c.name)}</div><div class="sub">${c.subCount ? c.subCount + ' 个小分类' : '点击进入'}</div></div></div>`;
  }).join('');
  grid.querySelectorAll('.block').forEach(el => { el.onclick = () => openShowParent(Number(el.dataset.id), el.dataset.name); });
}
async function openShowParent(id, name) {
  showParentId = id; showParentName = name; showSubId = null;
  document.getElementById('showSearch').value = '';
  document.getElementById('showSearchWrap').style.display = 'block';
  document.getElementById('showCrumb').style.display = 'flex';
  document.getElementById('showCrumbTitle').textContent = name;
  document.getElementById('showGrid').className = 'grid';
  const r = await fetch(`/api/shop/${shopId}/categories/${id}/children`);
  showChildren = await r.json(); renderShowChildren();
}
function renderShowChildren() {
  const kw = document.getElementById('showSearch').value.trim();
  const list = showChildren.filter(c => looseMatch((c.name || '') + ' ' + (c.description || ''), kw));
  const grid = document.getElementById('showGrid'), empty = document.getElementById('showEmpty'); grid.className = 'grid';
  if (!showChildren.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '这个大分类下还没有小分类'; return; }
  if (!list.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '没有找到相关小分类'; return; }
  empty.style.display = 'none';
  grid.innerHTML = list.map(c => `<div class="block color" style="--c:${c.color || creamColor(c.id)}" data-id="${c.id}" data-name="${escapeHtml(c.name)}"><div class="inner"><div class="name">${escapeHtml(c.name)}</div><div class="sub">${c.imageCount} 张在售 · 点击看图</div></div></div>`).join('');
  grid.querySelectorAll('.block').forEach(el => { el.onclick = () => openShowSub(Number(el.dataset.id), el.dataset.name); });
}
async function openShowSub(id, name) {
  showSubId = id; const catName = showParentName + ' / ' + name;
  document.getElementById('showSearchWrap').style.display = 'none';
  document.getElementById('showSearch').value = '';
  document.getElementById('showCrumbTitle').textContent = catName;
  const r = await fetch(`/api/shop/${shopId}/categories/${id}/images`);
  const imgs = await r.json();
  const grid = document.getElementById('showGrid'), empty = document.getElementById('showEmpty'); grid.className = 'photo-grid';
  if (!imgs.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '这个小分类暂时没有在售图片'; return; }
  empty.style.display = 'none';
  grid.innerHTML = imgs.map(i => `
    <div class="photo-card" data-id="${i.id}" data-number="${i.number}" data-url="${i.preview_url}" data-price="${escapeHtml(i.price || '')}" data-catid="${id}" data-catname="${escapeHtml(catName)}">
      <img src="${i.preview_url}" loading="lazy" alt="">
      <div class="bar"><span>#${i.number} <span class="price">${escapeHtml(formatPrice(i.price))}</span></span><button class="cart-mini" data-cart-id="${i.id}">+车</button></div>
    </div>`).join('');
  grid.querySelectorAll('.photo-card').forEach(el => {
    const itemData = { imageId: Number(el.dataset.id), number: Number(el.dataset.number), previewUrl: el.dataset.url, price: el.dataset.price, categoryId: Number(el.dataset.catid), catName: el.dataset.catname };
    el.onclick = e => { if (e.target.closest('[data-cart-id]')) { e.stopPropagation(); addToCart(itemData); refreshCartButtons(); return; } openPhotoViewer(itemData); };
    const btn = el.querySelector('[data-cart-id]'); if (btn) btn.onclick = e => { e.stopPropagation(); addToCart(itemData); refreshCartButtons(); };
  });
  refreshCartButtons();
}
document.getElementById('showBackBtn').onclick = () => {
  if (showSubId) { showSubId = null; document.getElementById('showSearchWrap').style.display = 'block'; document.getElementById('showGrid').className = 'grid'; document.getElementById('showCrumbTitle').textContent = showParentName; renderShowChildren(); }
  else loadShowTop();
};
document.getElementById('showSearch').addEventListener('input', () => { if (showParentId && !showSubId) renderShowChildren(); });

function openPhotoViewer(item) {
  viewingImage = item;
  document.getElementById('viewerTitle').textContent = '图片编号 #' + item.number;
  document.getElementById('viewerFullImg').src = item.previewUrl;
  document.getElementById('viewerPrice').textContent = '价格：' + formatPrice(item.price);
  refreshCartButtons(); document.getElementById('photoViewerModal').classList.add('show');
}
document.getElementById('viewerCloseBtn').onclick = () => document.getElementById('photoViewerModal').classList.remove('show');
document.getElementById('viewerCartBtn').onclick = () => { if (!viewingImage) return; const ok = addToCart(viewingImage); refreshCartButtons(); if (ok) alert('已加入购物车'); };
document.getElementById('viewerBuyBtn').onclick = () => { document.getElementById('photoViewerModal').classList.remove('show'); if (viewingImage) openBuyModalSingle(viewingImage); };

function renderBuyItems(items) {
  const box = document.getElementById('buyItemsBox'); if (!items.length) { box.innerHTML = ''; return; }
  box.innerHTML = items.map(it => `<div class="buy-item"><img src="${it.previewUrl}" alt=""><div class="info"><b>编号 ${it.number}</b><div class="sub">${escapeHtml(it.catName || '')}</div><div class="price">${escapeHtml(formatPrice(it.price))}</div></div></div>`).join('');
}
function openBuyModalCommon() {
  if (!pendingBuyItems.length) return;
  shotDataUrl = '';
  document.getElementById('buyTitle').textContent = buyMode === 'cart' ? `购物车结算 · 共 ${pendingBuyItems.length} 张` : `购买图片 · 编号 ${pendingBuyItems[0].number}`;
  document.getElementById('buyPrice').textContent = '合计：¥' + sumPrice(pendingBuyItems).toFixed(2);
  renderBuyItems(pendingBuyItems);
  document.getElementById('buyerWechatInput').value = '';
  document.getElementById('shotInput').value = '';
  document.getElementById('shotPreview').style.display = 'none';
  document.getElementById('buyMsg').textContent = '';
  const qrBox = document.getElementById('qrBox');
  if (shopInfo && shopInfo.payment_qr) qrBox.innerHTML = `<div style="font-size:13px;color:#6b7280;margin-bottom:6px">卖家收款码</div><img src="${shopInfo.payment_qr}" alt="收款码">`;
  else qrBox.innerHTML = `<div style="font-size:13px;color:#b44a3c">卖家暂未上传收款码，请联系卖家</div>`;
  document.getElementById('buyModal').classList.add('show');
}
function openBuyModalSingle(item) {
  buyMode = 'single';
  pendingBuyItems = [{ imageId: item.id, number: item.number, price: item.price, previewUrl: item.previewUrl, categoryId: item.categoryId, catName: item.catName }];
  openBuyModalCommon();
}
function openBuyModalForCart() { if (!cart.length) return; buyMode = 'cart'; pendingBuyItems = cart.map(it => ({ ...it })); openBuyModalCommon(); }
document.getElementById('buyCloseBtn').onclick = () => document.getElementById('buyModal').classList.remove('show');
function compressShot(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 600, scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}
document.getElementById('shotInput').onchange = async () => {
  const f = document.getElementById('shotInput').files[0]; if (!f) return;
  shotDataUrl = await compressShot(f);
  const pv = document.getElementById('shotPreview'); pv.src = shotDataUrl; pv.style.display = 'block';
};
document.getElementById('submitOrderBtn').onclick = async () => {
  const buyerWechat = document.getElementById('buyerWechatInput').value.trim();
  const msg = document.getElementById('buyMsg'); msg.className = 'msg';
  if (!buyerWechat) { msg.textContent = '请填写付款微信名字'; msg.className = 'msg err'; return; }
  if (!shotDataUrl) { msg.textContent = '请上传付款截图'; msg.className = 'msg err'; return; }
  if (!pendingBuyItems.length) { msg.textContent = '没有可提交的图片'; msg.className = 'msg err'; return; }
  msg.textContent = '正在提交……';
  try {
    const payload = { items: pendingBuyItems.map(it => ({ imageId: it.imageId || it.id })), buyerWechat, screenshotDataUrl: shotDataUrl };
    const r = await fetch(`/api/shop/${shopId}/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || '提交失败');
    msg.textContent = '已提交，等卖家核对收款后把编号和密码发给你'; msg.className = 'msg ok';
    if (buyMode === 'cart') { cart = []; saveCart(); renderCart(); refreshCartButtons(); }
    setTimeout(() => document.getElementById('buyModal').classList.remove('show'), 1400);
  } catch (e) { msg.textContent = e.message; msg.className = 'msg err'; }
};

async function loadClaimTop() {
  claimParentId = null; claimParentName = ''; claimChildren = [];
  document.getElementById('claimSearch').value = '';
  document.getElementById('claimSearchWrap').style.display = 'none';
  document.getElementById('claimCrumb').style.display = 'none';
  const r = await fetch('/api/shop/' + shopId + '/categories');
  claimTop = await r.json(); renderClaimTop();
}
function renderClaimTop() {
  const grid = document.getElementById('claimGrid'), empty = document.getElementById('claimEmpty'); grid.className = 'grid';
  if (!claimTop.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '店铺还没有大分类～'; return; }
  empty.style.display = 'none';
  grid.innerHTML = claimTop.map(c => {
    const hasCover = !!c.cover;
    const style = hasCover ? `background-image:url('${c.cover}')` : `--c:${c.color || creamColor(c.id)}`;
    return `<div class="block ${hasCover ? 'cover' : 'color'}" style="${style}" data-id="${c.id}" data-name="${escapeHtml(c.name)}"><div class="inner"><div class="name">${escapeHtml(c.name)}</div><div class="sub">点击选小分类领取</div></div></div>`;
  }).join('');
  grid.querySelectorAll('.block').forEach(el => { el.onclick = () => openClaimParent(Number(el.dataset.id), el.dataset.name); });
}
async function openClaimParent(id, name) {
  claimParentId = id; claimParentName = name;
  document.getElementById('claimSearch').value = '';
  document.getElementById('claimSearchWrap').style.display = 'block';
  document.getElementById('claimCrumb').style.display = 'flex';
  document.getElementById('claimCrumbTitle').textContent = name;
  const r = await fetch(`/api/shop/${shopId}/categories/${id}/children`);
  claimChildren = await r.json(); renderClaimChildren();
}
function renderClaimChildren() {
  const kw = document.getElementById('claimSearch').value.trim();
  const list = claimChildren.filter(c => looseMatch((c.name || '') + ' ' + (c.description || ''), kw));
  const grid = document.getElementById('claimGrid'), empty = document.getElementById('claimEmpty'); grid.className = 'grid';
  if (!claimChildren.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '这个大分类下还没有小分类'; return; }
  if (!list.length) { grid.innerHTML = ''; empty.style.display = 'block'; empty.textContent = '没有找到相关小分类'; return; }
  empty.style.display = 'none';
  grid.innerHTML = list.map(c => `<div class="block color" style="--c:${c.color || creamColor(c.id)}" data-id="${c.id}" data-name="${escapeHtml(c.name)}"><div class="inner"><div class="name">${escapeHtml(c.name)}</div><div class="sub">点击输入编号密码领取</div></div></div>`).join('');
  grid.querySelectorAll('.block').forEach(el => { el.onclick = () => openClaimModal(Number(el.dataset.id), el.dataset.name); });
}
document.getElementById('claimBackBtn').onclick = () => { if (claimParentId) loadClaimTop(); };
document.getElementById('claimSearch').addEventListener('input', () => { if (claimParentId) renderClaimChildren(); });
function openClaimModal(subId, subName) {
  claimingSubId = subId;
  document.getElementById('claimTitle').textContent = '领取图片 · ' + claimParentName + ' / ' + subName;
  document.getElementById('claimNumberInput').value = ''; document.getElementById('claimPwdInput').value = ''; document.getElementById('claimWechatInput').value = '';
  document.getElementById('claimMsg').textContent = ''; document.getElementById('claimModal').classList.add('show');
}
document.getElementById('claimCloseBtn').onclick = () => document.getElementById('claimModal').classList.remove('show');
document.getElementById('claimDownloadBtn').onclick = async () => {
  const number = document.getElementById('claimNumberInput').value.trim();
  const password = document.getElementById('claimPwdInput').value;
  const buyerWechat = document.getElementById('claimWechatInput').value.trim();
  const msg = document.getElementById('claimMsg'); msg.className = 'msg';
  if (!number || !password) { msg.textContent = '请填写编号和密码'; msg.className = 'msg err'; return; }
  if (!buyerWechat) { msg.textContent = '请填写你的微信名'; msg.className = 'msg err'; return; }
  msg.textContent = '正在验证并下载……';
  try {
    const r = await fetch(`/api/shop/${shopId}/download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categoryId: claimingSubId, number: Number(number), password, buyerWechat }) });
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || '验证失败'); }
    const blob = await r.blob();
    const cd = r.headers.get('Content-Disposition') || '';
    let fname = '图片-' + number;
    const m = cd.match(/filename\*?=(?:UTF-8'')?([^;]+)/i);
    if (m) fname = decodeURIComponent(m[1].replace(/"/g, ''));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    msg.textContent = '下载成功，已记录领取，微信名：' + buyerWechat; msg.className = 'msg ok';
    loadShowTop();
  } catch (e) { msg.textContent = e.message || '编号或密码不对'; msg.className = 'msg err'; }
};

(async function init() {
  const saved = localStorage.getItem(SHOP_KEY);
  if (saved) {
    document.getElementById('shopIdInput').value = saved;
    const ok = await enterShop(saved);
    if (ok) return;
  }
})();
</script>
</body>
</html>
