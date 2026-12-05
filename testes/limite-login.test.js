/**
 * Teste HTTP do limite de requisições da rota de login.
 * O servidor isolado permite verificar a janela sem consumir o limite em outros testes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');

test('o limite de login também contabiliza JSON inválido e ignora cabeçalhos de IP do cliente', async () => {
  const servidor = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      servidor.once('listening', resolve);
      servidor.once('error', reject);
    });
    const url = `http://127.0.0.1:${servidor.address().port}/api/auth/login`;
    const headers = { 'Content-Type': 'application/json' };

    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const resposta = await fetch(url, { method: 'POST', headers, body: '{' });
      assert.equal(resposta.status, 400);
      assert.deepEqual(await resposta.json(), { erro: 'JSON invalido.' });
    }

    for (const body of ['{}', '{']) {
      const bloqueada = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'X-Forwarded-For': '192.0.2.1' },
        body,
      });
      assert.equal(bloqueada.status, 429);
      assert.match(bloqueada.headers.get('retry-after'), /^\d+$/);
      assert.deepEqual(await bloqueada.json(), { erro: 'Muitas tentativas de login. Tente novamente mais tarde.' });
    }
  } finally {
    if (servidor.listening) {
      await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
    }
  }
});
