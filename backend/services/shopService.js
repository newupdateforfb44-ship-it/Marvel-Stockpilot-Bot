// services/shopService.js — "shop mode" for an API profile: list products and
// prices from the site's API, check balance, and buy. Works with any site whose
// API returns JSON: the owner maps where the product list, price, stock and
// buy endpoint are. Purchase responses (keys, codes, downloads) are returned
// once to the user and NOT stored anywhere.
const { redis } = require('../db/redis');
const api = require('./apiConsoleService');

const LOCK_SECONDS = 60;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\r\n\0]/g, ' ').trim().slice(0, max) : '');

// Read a value from parsed JSON by a dot path: "data.items.0.price"
function getPath(obj, p) {
  if (!p) return obj;
  return p.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

// Replace "{{id}}" / "{{qty}}" tokens in a JSON template (exact-match strings only)
function fillTemplate(node, vars) {
  if (Array.isArray(node)) return node.map((n) => fillTemplate(n, vars));
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillTemplate(v, vars)]));
  }
  if (node === '{{id}}') return vars.id;
  if (node === '{{qty}}') return vars.qty;
  return node;
}

function cleanShop(input = {}) {
  const shop = {
    listPath: str(input.listPath, 200) || '/products',
    itemsPath: str(input.itemsPath, 200),
    idField: str(input.idField, 100) || 'id',
    nameField: str(input.nameField, 100) || 'name',
    priceField: str(input.priceField, 100) || 'price',
    stockField: str(input.stockField, 100),
    currencyField: str(input.currencyField, 100),
    buyMethod: ['POST', 'PUT', 'PATCH'].includes(String(input.buyMethod || '').toUpperCase())
      ? String(input.buyMethod).toUpperCase()
      : 'POST',
    buyPath: str(input.buyPath, 200) || '/orders',
    buyBody: typeof input.buyBody === 'string' ? input.buyBody.slice(0, 2000) : '{"product_id":"{{id}}","quantity":"{{qty}}"}',
    balancePath: str(input.balancePath, 200),
    balanceField: str(input.balanceField, 100) || 'balance',
  };
  if (shop.buyBody.trim()) {
    try {
      JSON.parse(shop.buyBody.replace(/"\{\{(id|qty)\}\}"/g, '1'));
    } catch {
      throw new Error('Buy body must be valid JSON (use {{id}} and {{qty}} as placeholders)');
    }
  }
  return shop;
}

async function setShop(userId, profileId, input) {
  const list = await api.getProfiles(userId);
  const i = list.findIndex((p) => p.id === profileId);
  if (i < 0) throw new Error('Profile not found');
  list[i] = { ...list[i], shop: cleanShop(input) };
  await api.saveProfiles(userId, list);
  return api.publicProfile(list[i]);
}

async function getShop(profile) {
  if (!profile.shop) throw new Error('Set up the shop for this API first');
  return profile.shop;
}

async function callJson(userId, profileId, { method = 'GET', path, pathParams, body }) {
  const r = await api.send(userId, profileId, { method, path, pathParams, body, headers: body ? { 'Content-Type': 'application/json' } : {} });
  if (r.status >= 400) throw new Error(`${method} ${path} failed (${r.status})`);
  try {
    return JSON.parse(r.body);
  } catch {
    throw new Error(`${path} did not return JSON`);
  }
}

async function listProducts(userId, profileId) {
  const profile = await api.findProfile(userId, profileId);
  const shop = await getShop(profile);
  const json = await callJson(userId, profileId, { method: 'GET', path: shop.listPath });
  const items = getPath(json, shop.itemsPath);
  if (!Array.isArray(items)) throw new Error(`Items path "${shop.itemsPath}" did not point to a list`);

  const products = items
    .slice(0, 200)
    .map((it) => {
      const id = getPath(it, shop.idField);
      const price = Number(getPath(it, shop.priceField));
      const stock = shop.stockField ? Number(getPath(it, shop.stockField)) : null;
      return {
        id: id == null ? '' : String(id),
        name: String(getPath(it, shop.nameField) ?? ''),
        price: Number.isFinite(price) ? price : null,
        currency: shop.currencyField ? String(getPath(it, shop.currencyField) ?? '') : '',
        stock: stock != null && Number.isFinite(stock) ? stock : null,
      };
    })
    .filter((p) => p.id);

  let balance = null;
  if (shop.balancePath) {
    try {
      const bj = await callJson(userId, profileId, { method: 'GET', path: shop.balancePath });
      const b = Number(getPath(bj, shop.balanceField));
      balance = Number.isFinite(b) ? b : null;
    } catch {
      balance = null; // balance is optional: the site still decides on purchase
    }
  }
  return { products, balance, currency: products[0]?.currency || '' };
}

const cents = (n) => Math.round(Number(n) * 100);

async function buy(userId, profileId, { productId, quantity = 1 } = {}) {
  const pid = str(String(productId ?? ''), 200);
  if (!pid) throw new Error('productId required');
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) throw new Error('Quantity must be 1-50');

  const profile = await api.findProfile(userId, profileId);
  const shop = await getShop(profile);

  // one purchase per product at a time: a double tap must not buy twice
  const lockKey = `lock:shop:${userId}:${profileId}:${pid}`;
  const got = await redis.set(lockKey, '1', { nx: true, ex: LOCK_SECONDS });
  if (!got) throw new Error('This purchase is already in progress');

  try {
    const { products, balance } = await listProducts(userId, profileId);
    const product = products.find((p) => p.id === pid);
    if (!product) throw new Error('Product not found in the current list');
    if (product.stock === 0) throw new Error('Out of stock');
    if (product.stock != null && qty > product.stock) throw new Error(`Only ${product.stock} in stock`);
    if (product.price == null) throw new Error('This product has no readable price');

    const total = product.price * qty;
    if (balance != null && cents(total) > cents(balance)) {
      return {
        status: 'insufficient',
        product,
        quantity: qty,
        total,
        balance,
        message: `Not enough balance: need ${total.toFixed(2)}, have ${balance.toFixed(2)}. Nothing was bought.`,
      };
    }

    const body = shop.buyBody && shop.buyBody.trim() ? fillTemplate(JSON.parse(shop.buyBody), { id: pid, qty }) : undefined;
    const r = await api.send(userId, profileId, {
      method: shop.buyMethod,
      path: shop.buyPath,
      pathParams: { id: pid },
      body: body ? JSON.stringify(body) : undefined,
      headers: body ? { 'Content-Type': 'application/json' } : {},
    });
    const ok = r.status >= 200 && r.status < 300;
    return {
      status: ok ? 'purchased' : 'failed',
      product,
      quantity: qty,
      total,
      balanceBefore: balance,
      httpStatus: r.status,
      // shown once in the app; never saved to history or storage
      response: r.body,
      message: ok ? 'Purchased. Copy the response now: it is not saved.' : `The site refused the order (${r.status}). Nothing was saved.`,
    };
  } finally {
    await redis.del(lockKey).catch(() => {});
  }
}

module.exports = { cleanShop, setShop, listProducts, buy, getPath, fillTemplate };
