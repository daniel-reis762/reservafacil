/**
 * Testes do ponto de entrada HTTP executado em subprocesso.
 * Verificam a configuração de escuta com um arquivo SQLite temporário.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

async function obterPorta() {
  const servidor = net.createServer().listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const { port } = servidor.address();
  await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
  return port;
}

test('o servidor usa o loopback padrão e permite um HOST explícito', async () => {
  for (const [host, esperado] of [['', '127.0.0.1'], ['localhost', 'localhost']]) {
    const porta = await obterPorta();
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-escuta-'));
    const banco = path.join(pasta, 'teste.db');
    const processo = spawn(process.execPath, [require.resolve('../app')], {
      env: { ...process.env, HOST: host, PORT: String(porta), DB_PATH: banco },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const acabou = once(processo, 'close');

    try {
      let saida = '';
      await Promise.race([
        new Promise(resolve => {
          processo.stdout.on('data', dados => {
            saida += dados;
            if (saida.includes('\n')) resolve();
          });
        }),
        acabou.then(([codigo]) => assert.fail(`O servidor encerrou com código ${codigo}.`)),
        once(AbortSignal.timeout(5000), 'abort').then(() => assert.fail('O servidor não iniciou a tempo.')),
      ]);
      assert.match(saida, /http:\/\//);
      assert.ok(saida.includes(`http://${esperado}:${porta}`), saida);
      const resposta = await fetch(`http://${esperado}:${porta}/api/health`, {
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(resposta.status, 200);
      assert.deepEqual(await resposta.json(), { status: 'ok', banco: 'conectado' });
    } finally {
      processo.kill();
      await acabou;
      fs.rmSync(banco, { force: true });
      fs.rmdirSync(pasta);
    }
  }
});
