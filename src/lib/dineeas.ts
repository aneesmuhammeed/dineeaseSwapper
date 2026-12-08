import * as cheerio from 'cheerio';
import type { DineEasOrder, MealCategory } from './types';

const DINEEAS_BASE = 'https://dineeas.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function mergeCookies(existing: string, setCookies: string[]): string {
  const jar = new Map<string, string>();
  for (const part of existing.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      jar.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
    }
  }
  for (const raw of setCookies) {
    const first = raw.split(';')[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf('=');
    if (eq > 0) {
      jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function getSetCookies(headers: Headers): string[] {
  const maybeFn = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof maybeFn === 'function') {
    return maybeFn.call(headers);
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

export function categorizeMeal(rawCategory: string, productName: string): MealCategory {
  const text = `${rawCategory} ${productName}`.toLowerCase();
  if (
    text.includes('breakfast') ||
    text.includes('idli') ||
    text.includes('dosa') ||
    text.includes('puttu') ||
    text.includes('appam') ||
    text.includes('poori') ||
    text.includes('upma') ||
    text.includes('pongal')
  ) {
    return 'BREAKFAST';
  }
  if (text.includes('dinner') || text.includes('supper') || text.includes('night')) {
    return 'DINNER';
  }
  return 'LUNCH';
}

export async function loginAndFetchOrders(
  username: string,
  password: string
): Promise<{ cookie: string; orders: DineEasOrder[] }> {
  // 1. Get initial ci_session cookie from login page
  const initRes = await fetch(`${DINEEAS_BASE}/`, {
    method: 'GET',
    headers: { 'User-Agent': USER_AGENT },
    cache: 'no-store',
  });

  let cookieJar = mergeCookies('', getSetCookies(initRes.headers));

  // 2. Submit login credentials
  const form = new URLSearchParams();
  form.set('username', username);
  form.set('password', password);

  const loginRes = await fetch(`${DINEEAS_BASE}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
      Referer: `${DINEEAS_BASE}/`,
      ...(cookieJar ? { Cookie: cookieJar } : {}),
    },
    body: form.toString(),
    redirect: 'manual',
    cache: 'no-store',
  });

  cookieJar = mergeCookies(cookieJar, getSetCookies(loginRes.headers));

  // Follow up to 3 redirects manually so we capture any intermediate cookies
  let location = loginRes.headers.get('location');
  let hops = 0;
  while (location && hops < 3) {
    const nextUrl = location.startsWith('http') ? location : `${DINEEAS_BASE}${location}`;
    if (nextUrl.includes('/login')) {
      throw new Error('INVALID_CREDENTIALS');
    }
    const hopRes = await fetch(nextUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        ...(cookieJar ? { Cookie: cookieJar } : {}),
      },
      redirect: 'manual',
      cache: 'no-store',
    });
    cookieJar = mergeCookies(cookieJar, getSetCookies(hopRes.headers));
    location = hopRes.headers.get('location');
    hops += 1;
  }

  // 3. Fetch /my-orders to verify session and parse orders
  const orders = await fetchOrdersWithCookie(cookieJar);
  return { cookie: cookieJar, orders };
}

export async function fetchOrdersWithCookie(cookieJar: string): Promise<DineEasOrder[]> {
  const res = await fetch(`${DINEEAS_BASE}/my-orders`, {
    method: 'GET',
    headers: {
      'User-Agent': USER_AGENT,
      ...(cookieJar ? { Cookie: cookieJar } : {}),
    },
    redirect: 'manual',
    cache: 'no-store',
  });

  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get('location') ?? '';
    if (loc.includes('login') || loc === '/' || loc === DINEEAS_BASE) {
      throw new Error('INVALID_CREDENTIALS');
    }
  }

  const html = await res.text();
  if (
    html.includes('action="https://dineeas.com/login"') ||
    html.includes('<title>Dinease - Login</title>')
  ) {
    throw new Error('INVALID_CREDENTIALS');
  }

  return parseDineEasOrders(html);
}

export function parseDineEasOrders(html: string): DineEasOrder[] {
  const $ = cheerio.load(html);
  const orders: DineEasOrder[] = [];
  const seenOrderKeys = new Set<string>();

  // Find innermost block containers that include both "Order Placed" and "Order Delivery"
  const candidateBlocks: Array<ReturnType<typeof $>> = [];
  $('div, section, article, tr').each((_, el) => {
    const node = $(el);
    const text = node.text();
    if (!/Order Placed\s*:/i.test(text) || !/Order Delivery\s*:/i.test(text)) {
      return;
    }
    const hasChildWithBoth = node
      .find('div, section, article, tr')
      .toArray()
      .some((child) => {
        const ct = $(child).text();
        return /Order Placed\s*:/i.test(ct) && /Order Delivery\s*:/i.test(ct);
      });
    if (!hasChildWithBoth) {
      candidateBlocks.push(node);
    }
  });

  for (const block of candidateBlocks) {
    const rawText = block.text().replace(/\s+/g, ' ').trim();
    const placedMatch = rawText.match(/Order Placed\s*:\s*(\d{4}-\d{2}-\d{2})/i);
    const deliveryMatch = rawText.match(/Order Delivery\s*:\s*(\d{4}-\d{2}-\d{2})/i);
    if (!placedMatch || !deliveryMatch) continue;

    const orderPlaced = placedMatch[1];
    const orderDelivery = deliveryMatch[1];

    const statusMatch = rawText.match(/Order Status\s*:\s*([A-Za-z ]+?)(?=Payment Status|Product|$)/i);
    const paymentMatch = rawText.match(/Payment Status\s*:\s*([A-Za-z ]+?)(?=Product|$)/i);
    const orderStatus = statusMatch?.[1]?.trim() || 'Confirmed';
    const paymentStatus = paymentMatch?.[1]?.trim() || 'Pay In Store';

    // Extract Order ID: check Print Receipt link/button first, then standalone 6-15 digit token
    let orderId = '';
    block.find('a, button').each((_, btn) => {
      const btnText = $(btn).text().trim();
      if (/Print Receipt/i.test(btnText)) {
        const href = $(btn).attr('href') || $(btn).attr('onclick') || '';
        const idInHref = href.match(/(\d{6,15})/);
        if (idInHref) orderId = idInHref[1];
      }
    });
    if (!orderId) {
      const idMatch = rawText.match(/\b(\d{7,15})\b/);
      if (idMatch) orderId = idMatch[1];
    }
    if (!orderId) continue;

    // Extract product rows from nested table
    const productRows: Array<{ productName: string; rawCategory: string; price: string; qty: number }> = [];
    block.find('table tr').each((_, tr) => {
      const cells = $(tr)
        .find('td, th')
        .toArray()
        .map((c) => $(c).text().replace(/\s+/g, ' ').trim());
      if (cells.length < 2) return;
      if (/^product$/i.test(cells[0])) return; // header row
      const productName = cells[0];
      const rawCategory = cells[1] || 'Meals';
      const price = cells[2] || '₹0 INR';
      const qtyParsed = parseInt(cells[3] || '1', 10);
      if (productName) {
        productRows.push({
          productName,
          rawCategory,
          price,
          qty: Number.isNaN(qtyParsed) ? 1 : qtyParsed,
        });
      }
    });

    if (productRows.length === 0) {
      // Fallback if DineEas renders products without <table>
      const prodMatch = rawText.match(/Product\s+Category\s+Price\s+QTY(?:\s+Subtotal)?\s+(.+)/i);
      if (prodMatch) {
        productRows.push({
          productName: prodMatch[1].slice(0, 80).trim(),
          rawCategory: 'Meals',
          price: '₹0 INR',
          qty: 1,
        });
      }
    }

    for (const row of productRows) {
      const uniqueKey = `${orderId}:${row.productName}`;
      if (seenOrderKeys.has(uniqueKey)) continue;
      seenOrderKeys.add(uniqueKey);

      orders.push({
        orderId,
        orderPlaced,
        orderDelivery,
        productName: row.productName,
        rawCategory: row.rawCategory,
        category: categorizeMeal(row.rawCategory, row.productName),
        price: row.price,
        qty: row.qty,
        orderStatus,
        paymentStatus,
      });
    }
  }

  // Sort newest delivery date first
  orders.sort((a, b) => b.orderDelivery.localeCompare(a.orderDelivery));
  return orders;
}

export function filterLatestDayOrders(orders: DineEasOrder[]): {
  latestDate: string | null;
  latestOrders: DineEasOrder[];
  allOrders: DineEasOrder[];
} {
  if (orders.length === 0) {
    return { latestDate: null, latestOrders: [], allOrders: [] };
  }
  const latestDate = orders[0].orderDelivery || orders[0].orderPlaced;
  const latestOrders = orders.filter(
    (o) => (o.orderDelivery || o.orderPlaced) === latestDate
  );
  return { latestDate, latestOrders, allOrders: orders };
}
