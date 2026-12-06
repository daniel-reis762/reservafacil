/**
 * Testes de integração das contas de demonstração do ReservaFácil.
 * Verifica o seed, os logins e as permissões usando SQLite temporário.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('o seed permite o login das contas do README e restringe as rotas administrativas', async () => {
  const admin = { email: 'admin@reservafacil.test', senha: 'RfDemo-Admin@Local' };
  const usuario = { email: 'usuario@reservafacil.test', senha: 'RfDemo-Usuario@Local' };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-demonstracao-'));
  const caminhoBanco = path.join(pasta, 'teste.db');
  let servidor;

  try {
    execFileSync(process.execPath, [require.resolve('../dados/seed')], {
      cwd: pasta,
      env: {
        ...process.env,
        DB_PATH: caminhoBanco,
        DEMO_ADMIN_PASSWORD: admin.senha,
        DEMO_USUARIO_PASSWORD: usuario.senha,
      },
    });

    process.env.DB_PATH = caminhoBanco;
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    process.env.JWT_EXPIRES_IN = '15m';
    const app = require('../app');
    servidor = app.listen(0, '127.0.0.1');
    await once(servidor, 'listening');

    const api = `http://127.0.0.1:${servidor.address().port}/api`;
    async function entrar(credenciais, papel) {
      const resposta = await fetch(`${api}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credenciais),
      });
      assert.equal(resposta.status, 200, `Login de ${credenciais.email}`);
      const dados = await resposta.json();
      assert.equal(dados.usuario.email, credenciais.email);
      assert.equal(dados.usuario.papel, papel);
      return { Authorization: `Bearer ${dados.token}` };
    }

    const headersAdmin = await entrar(admin, 'administrador');
    const headersUsuario = await entrar(usuario, 'usuario');
    const lista = await fetch(`${api}/salas`, { headers: headersUsuario });
    assert.equal(lista.status, 200);
    const [sala] = await lista.json();
    assert.ok(sala, 'O seed deve criar uma sala para testar atualização e exclusão.');

    for (const rota of ['/admin/reservas', '/relatorios/salas']) {
      const respostaAdmin = await fetch(`${api}${rota}`, { headers: headersAdmin });
      assert.equal(respostaAdmin.status, 200, `GET ${rota} como administrador`);
      await respostaAdmin.json();
    }

    const rotasAdministrativas = [
      ['GET', '/admin/reservas'],
      ['GET', '/relatorios/salas'],
      ['POST', '/salas', { nome: 'Sala adicional', localizacao: sala.localizacao, capacidade: sala.capacidade }],
      ['PUT', `/salas/${sala.id}`, { nome: sala.nome, localizacao: sala.localizacao, capacidade: sala.capacidade, ativa: 0 }],
      ['DELETE', `/salas/${sala.id}`],
    ];
    for (const [method, rota, corpo] of rotasAdministrativas) {
      const resposta = await fetch(`${api}${rota}`, {
        method,
        headers: { ...headersUsuario, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      assert.equal(resposta.status, 403, `${method} ${rota} como usuário comum`);
      assert.deepEqual(await resposta.json(), { erro: 'Acesso restrito a administradores.' });
    }
  } finally {
    try {
      if (servidor?.listening) {
        await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
      }
    } finally {
      fs.rmSync(caminhoBanco, { force: true });
      fs.rmdirSync(pasta);
    }
  }
});
