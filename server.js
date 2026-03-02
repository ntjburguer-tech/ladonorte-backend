const https = require('https');

const MP_ACCESS_TOKEN = 'APP_USR-876118828629289-022813-8d688a6ee49dd5bd22b7c902463a1b63-350915616';
const TG_TOKEN = '8492610093:AAF6pe2UR118-bcoO3HGAkowl3M-WJNh13M';
const TG_CHAT = '7060430168';

function request(options, body) {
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

require('http').createServer(async (req, res) => {
  // CORS headers - allow any origin
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204); res.end(); return;
  }

  if (req.method !== 'POST') {
    res.writeHead(404); res.end('Not found'); return;
  }

  // Read body
  let body = '';
  req.on('data', chunk => body += chunk);
  await new Promise(r => req.on('end', r));

  let data;
  try { data = JSON.parse(body); }
  catch(e) { res.writeHead(400); res.end('Bad JSON'); return; }

  // ===== ROUTE: /pix =====
  if (req.url === '/pix') {
    try {
      const { total, name, items } = data;

      const mpBody = JSON.stringify({
        transaction_amount: parseFloat(total.toFixed(2)),
        description: 'Lado Norte Burguer',
        payment_method_id: 'pix',
        payer: {
          email: 'cliente@ladonorte.com',
          first_name: (name || 'Cliente').split(' ')[0],
          last_name: (name || 'Cliente').split(' ').slice(1).join(' ') || 'Cliente'
        }
      });

      const mpResp = await request({
        hostname: 'api.mercadopago.com',
        path: '/v1/payments',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + MP_ACCESS_TOKEN,
          'X-Idempotency-Key': Date.now().toString()
        }
      }, mpBody);

      if (mpResp.point_of_interaction) {
        const pix = mpResp.point_of_interaction.transaction_data;
        res.writeHead(200, {'Content-Type':'application/json'});
        res.end(JSON.stringify({
          qr_code: pix.qr_code,
          qr_code_base64: pix.qr_code_base64,
          payment_id: mpResp.id
        }));
      } else {
        res.writeHead(500, {'Content-Type':'application/json'});
        res.end(JSON.stringify({ error: 'MP error', detail: mpResp }));
      }
    } catch(e) {
      res.writeHead(500, {'Content-Type':'application/json'});
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // ===== ROUTE: /telegram =====
  if (req.url === '/telegram') {
    try {
      const { msg } = data;
      const tgBody = JSON.stringify({
        chat_id: TG_CHAT,
        text: msg,
        parse_mode: 'Markdown'
      });

      await request({
        hostname: 'api.telegram.org',
        path: '/bot' + TG_TOKEN + '/sendMessage',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }, tgBody);

      res.writeHead(200, {'Content-Type':'application/json'});
      res.end(JSON.stringify({ ok: true }));
    } catch(e) {
      res.writeHead(500, {'Content-Type':'application/json'});
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  res.writeHead(404); res.end('Route not found');

}).listen(process.env.PORT || 3000, () => {
  console.log('Lado Norte Backend rodando na porta', process.env.PORT || 3000);
});
