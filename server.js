const https = require('https');
const http = require('http');

const MP_ACCESS_TOKEN = 'APP_USR-876118828629289-022813-8d688a6ee49dd5bd22b7c902463a1b63-350915616';
const TG_TOKEN = '8492610093:AAF6pe2UR118-bcoO3HGAkowl3M-WJNh13M';
const TG_CHAT = '7060430168';

function httpsRequest(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { resolve(data); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function sendTelegram(msg) {
  const body = JSON.stringify({ chat_id: TG_CHAT, text: msg, parse_mode: 'Markdown' });
  await httpsRequest({
    hostname: 'api.telegram.org',
    path: '/bot' + TG_TOKEN + '/sendMessage',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
  }, body);
}

async function getPayment(paymentId) {
  return await httpsRequest({
    hostname: 'api.mercadopago.com',
    path: '/v1/payments/' + paymentId,
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + MP_ACCESS_TOKEN }
  });
}

http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // Lê body
  let body = '';
  req.on('data', chunk => body += chunk);
  await new Promise(r => req.on('end', r));

  let data = {};
  try { if(body) data = JSON.parse(body); } catch(e) {}

  // ========== WEBHOOK DO MERCADO PAGO ==========
  if (req.url.startsWith('/webhook')) {
    res.writeHead(200); res.end('OK');

    try {
      // MP envia notificação quando pagamento é aprovado
      const paymentId = data.data?.id || new URLSearchParams(req.url.split('?')[1]).get('id');
      if (!paymentId) return;

      const payment = await getPayment(paymentId);

      if (payment.status === 'approved') {
        const total = payment.transaction_amount;
        const name = payment.payer?.first_name + ' ' + (payment.payer?.last_name || '');

        await sendTelegram(
          '✅ *PIX PAGO — Lado Norte Burguer*\n\n' +
          '👤 ' + name.trim() + '\n' +
          '💰 *R$ ' + total.toFixed(2).replace('.', ',') + '*\n' +
          '🏦 PIX confirmado pelo Mercado Pago\n' +
          '🆔 Pagamento #' + paymentId
        );
      }
    } catch(e) { console.error('Webhook error:', e); }
    return;
  }

  // ========== ROTA /pix ==========
  if (req.url === '/pix' && req.method === 'POST') {
    try {
      const { total, name, items, address, phone } = data;

      const mpBody = JSON.stringify({
        transaction_amount: parseFloat(parseFloat(total).toFixed(2)),
        description: 'Lado Norte Burguer',
        payment_method_id: 'pix',
        notification_url: 'https://ladonorte-backend.onrender.com/webhook',
        payer: {
          email: 'cliente@ladonorte.com',
          first_name: (name || 'Cliente').split(' ')[0],
          last_name: (name || 'Cliente').split(' ').slice(1).join(' ') || 'Cliente'
        }
      });

      const mpResp = await httpsRequest({
        hostname: 'api.mercadopago.com',
        path: '/v1/payments',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + MP_ACCESS_TOKEN,
          'X-Idempotency-Key': 'pix_' + Date.now()
        }
      }, mpBody);

      if (mpResp.point_of_interaction?.transaction_data) {
        const pix = mpResp.point_of_interaction.transaction_data;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          qr_code: pix.qr_code,
          qr_code_base64: pix.qr_code_base64,
          payment_id: mpResp.id
        }));
      } else {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'MP error', detail: mpResp }));
      }
    } catch(e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // ========== ROTA /telegram ==========
  if (req.url === '/telegram' && req.method === 'POST') {
    try {
      await sendTelegram(data.msg || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch(e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // ========== ROTA /check/:id — verifica status do pagamento ==========
  if (req.url.startsWith('/check/') && req.method === 'GET') {
    const paymentId = req.url.split('/check/')[1];
    try {
      const payment = await getPayment(paymentId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: payment.status, id: paymentId }));
    } catch(e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // ========== HEALTH CHECK ==========
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'Lado Norte Backend' }));
    return;
  }

  res.writeHead(404); res.end('Not found');

}).listen(process.env.PORT || 3000, () => {
  console.log('🍔 Lado Norte Backend rodando na porta', process.env.PORT || 3000);
});
