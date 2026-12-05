/**
 * Testes HTTP do cadastro público com SQLite temporário e contas de demonstração.
 * Exercitam a validação, a unicidade no banco e o acesso da nova conta após o login.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { abrirBanco } = require('../dados/conexao');
const { aplicarEsquema } = require('../dados/esquema');
const { popularBanco } = require('../dados/seed');

const senha = 'SenhaForte@2026';
const dados = { nome: 'Maria Oliveira', email: 'maria@exemplo.test', senha };
const senhasDemo = { admin: 'AdminTeste@2026', usuario: 'UsuarioTeste@2026' };
const moduloApp = require.resolve('../app');
let banco;
let url;
let contasDemo;
let pasta;
let caminhoBanco;

test.before(() => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-cadastro-'));
  caminhoBanco = path.join(pasta, 'teste.db');
  process.env.DB_PATH = caminhoBanco;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.JWT_EXPIRES_IN = '1h';

  banco = abrirBanco();
  aplicarEsquema(banco);
  popularBanco(banco, senhasDemo);
  contasDemo = banco.prepare('SELECT * FROM usuarios ORDER BY id').all();
});

test.after(() => {
  banco?.close();
  if (pasta) {
    fs.rmSync(caminhoBanco, { force: true });
    fs.rmdirSync(pasta);
  }
});

test.beforeEach(async contexto => {
  // Cada cenário recebe um servidor com contador de cadastro independente.
  delete require.cache[moduloApp];
  const servidor = require(moduloApp).listen(0, '127.0.0.1');
  contexto.after(async () => {
    if (servidor.listening) {
      await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
    }
  });
  await new Promise((resolve, reject) => {
    servidor.once('listening', resolve);
    servidor.once('error', reject);
  });
  url = `http://127.0.0.1:${servidor.address().port}`;
});

function enviar(rota, corpo, headers = {}) {
  return fetch(`${url}${rota}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: corpo,
  });
}

function cadastrar(campos = dados) {
  return enviar('/api/auth/cadastro', JSON.stringify(campos));
}

async function verificarErro(resposta, status) {
  assert.equal(resposta.status, status);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  assert.equal(resposta.headers.get('location'), null);
  const corpo = await resposta.json();
  assert.deepEqual(Object.keys(corpo), ['erro']);
  assert.equal(typeof corpo.erro, 'string');
  assert.doesNotMatch(corpo.erro, /SQLite|UNIQUE constraint|senha_hash|SenhaForte@2026/);
  return corpo.erro;
}

test('cadastra conta comum e devolve somente dados públicos com Location', async () => {
  const resposta = await cadastrar({ ...dados, nome: '  Maria Oliveira  ', email: '  MaRiA@ExEmPlO.TeSt  ' });
  assert.equal(resposta.status, 201);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  assert.equal(resposta.headers.get('x-content-type-options'), 'nosniff');
  const conta = banco.prepare('SELECT * FROM usuarios WHERE email = ?').get(dados.email);
  assert.equal(resposta.headers.get('location'), `/api/usuarios/${conta.id}`);
  assert.deepEqual(await resposta.json(), { id: conta.id, nome: dados.nome, email: dados.email, papel: 'usuario' });
  assert.equal(conta.email, dados.email);
  assert.notEqual(conta.senha_hash, senha);
  assert.equal(bcrypt.getRounds(conta.senha_hash), 12);
  assert.equal(await bcrypt.compare(senha, conta.senha_hash), true);
});

test('faz login imediatamente com o e-mail normalizado e mantém as permissões do usuário', async () => {
  const email = 'Ágata@exemplo.test';
  const senhaNoLimite = '🔒'.repeat(18);
  const cadastro = await cadastrar({ ...dados, email, senha: senhaNoLimite });
  assert.equal(cadastro.status, 201);
  const conta = await cadastro.json();
  assert.equal(conta.email, email.toLowerCase());

  const login = await enviar('/api/auth/login', JSON.stringify({ email: '  ÁGATA@EXEMPLO.TEST  ', senha: senhaNoLimite }));
  assert.equal(login.status, 200);
  const { token, usuario } = await login.json();
  assert.deepEqual(usuario, conta);
  const headers = { Authorization: `Bearer ${token}` };

  const salas = await fetch(`${url}/api/salas`, { headers });
  assert.equal(salas.status, 200);
  const [sala] = await salas.json();
  assert.ok(sala.id);
  const inserirReserva = banco.prepare(`
    INSERT INTO reservas (usuario_id, sala_id, data_reserva, hora_inicio) VALUES (?, ?, ?, ?)
  `);
  const reservaAlheiaId = inserirReserva.run(contasDemo[1].id, sala.id, '2026-12-10', 10).lastInsertRowid;
  const reservaPropriaId = inserirReserva.run(conta.id, sala.id, '2026-12-10', 11).lastInsertRowid;

  const reservas = await fetch(`${url}/api/reservas`, { headers });
  assert.equal(reservas.status, 200);
  assert.deepEqual((await reservas.json()).map(reserva => reserva.id), [reservaPropriaId]);

  const reservaAlheia = await fetch(`${url}/api/reservas/${reservaAlheiaId}`, { headers });
  assert.equal(reservaAlheia.status, 404);
  await reservaAlheia.json();
  const restrita = await enviar('/api/salas', '{}', headers);
  assert.equal(restrita.status, 403);
  await restrita.json();
});

test('rejeita nome ausente, curto, longo ou com tipo inválido', async () => {
  for (const nome of [undefined, ' A ', 'a'.repeat(121), 123, 'A\u0000B', 'A\uD800B']) {
    await verificarErro(await cadastrar({ ...dados, nome }), 400);
  }
});

test('rejeita e-mail ausente, inválido, longo ou com tipo inválido', async () => {
  for (const email of [undefined, 'maria@', 'maria@-exemplo.test', 'm..aria@exemplo.test', `${'a'.repeat(255)}@exemplo.test`, `${'é'.repeat(33)}@exemplo.test`, []]) {
    await verificarErro(await cadastrar({ ...dados, email }), 400);
  }
});

test('rejeita senha ausente, curta, acima de 72 bytes UTF-8 ou com tipo inválido', async () => {
  for (const invalida of [undefined, '12345678901', '🔒'.repeat(11), 'é'.repeat(37), 123456789012, `${senha}\uD800`]) {
    await verificarErro(await cadastrar({ ...dados, senha: invalida }), 400);
  }
});

test('rejeita JSON inválido, corpo ausente e JSON que não seja objeto', async () => {
  for (const corpo of ['{', '', '[]', 'null', '12', '"texto"']) {
    const resposta = await enviar('/api/auth/cadastro', corpo);
    await verificarErro(resposta, 400);
  }
  await verificarErro(await enviar('/api/auth/cadastro', ' '.repeat(32769)), 413);
});

test('rejeita campos extras mesmo quando a conta solicitaria o papel comum', async () => {
  const camposExtras = { papel: 'usuario', role: 'administrador', id: 42, senha_hash: 'valor', criado_em: 'valor', extra: true };
  for (const [campo, valor] of Object.entries(camposExtras)) {
    await verificarErro(await cadastrar({ ...dados, [campo]: valor }), 400);
  }
  await verificarErro(await cadastrar({ ...dados, papel: 'administrador' }), 400);
});

test('rejeita e-mail duplicado com ou sem variação de caixa', async () => {
  const email = 'Estêvão@exemplo.test';
  const resposta = await cadastrar({ ...dados, email });
  assert.equal(resposta.status, 201);
  await resposta.json();
  for (const variante of [email, '  ESTÊVÃO@EXEMPLO.TEST  ']) {
    await verificarErro(await cadastrar({ ...dados, email: variante }), 409);
  }
  assert.equal(banco.prepare('SELECT COUNT(*) AS total FROM usuarios WHERE email = ?').get(email.toLowerCase()).total, 1);
});

test('persiste uma única conta quando dois cadastros concorrentes usam o mesmo e-mail', async () => {
  const email = 'concorrente@exemplo.test';
  const respostas = await Promise.all([
    cadastrar({ ...dados, email }),
    cadastrar({ ...dados, email: email.toUpperCase() }),
  ]);
  assert.deepEqual(respostas.map(resposta => resposta.status).sort(), [201, 409]);
  await verificarErro(respostas.find(resposta => resposta.status === 409), 409);
  await respostas.find(resposta => resposta.status === 201).json();
  assert.equal(banco.prepare('SELECT COUNT(*) AS total FROM usuarios WHERE email = ?').get(email).total, 1);
});

test('compara variantes Unicode de caixa no cadastro e no login', async () => {
  const resposta = await cadastrar({ ...dados, email: 'ΟΣ+conta@exemplo.test' });
  assert.equal(resposta.status, 201);
  const conta = await resposta.json();
  await verificarErro(await cadastrar({ ...dados, email: 'οσ+conta@exemplo.test' }), 409);

  const login = await enviar('/api/auth/login', JSON.stringify({ email: 'οσ+conta@exemplo.test', senha }));
  assert.equal(login.status, 200);
  assert.deepEqual((await login.json()).usuario, conta);
});

test('o cadastro respeita e-mails Unicode já armazenados com outra caixa', async () => {
  const contaDemo = contasDemo[1];
  const email = 'Érica@exemplo.test';
  const { lastInsertRowid } = banco.prepare(
    'INSERT INTO usuarios (nome, email, senha_hash) VALUES (?, ?, ?)'
  ).run(contaDemo.nome, email, contaDemo.senha_hash);

  await verificarErro(await cadastrar({ ...dados, email: 'érica@exemplo.test' }), 409);
  const login = await enviar('/api/auth/login', JSON.stringify({ email, senha: senhasDemo.usuario }));
  assert.equal(login.status, 200);
  assert.equal((await login.json()).usuario.id, lastInsertRowid);
});

test('o índice UNIQUE do SQLite rejeita a duplicidade também fora do serviço', () => {
  const { nome, email, senha_hash } = contasDemo[0];
  const inserir = banco.prepare('INSERT INTO usuarios (nome, email, senha_hash) VALUES (?, ?, ?)');
  assert.throws(() => inserir.run(nome, email.toUpperCase(), senha_hash), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
});

test('preserva as contas de demonstração quando o cadastro tenta usar seus e-mails', async () => {
  for (const conta of contasDemo) {
    await verificarErro(await cadastrar({ ...dados, email: conta.email.toUpperCase() }), 409);
    assert.deepEqual(banco.prepare('SELECT * FROM usuarios WHERE id = ?').get(conta.id), conta);
    const senhaDemo = conta.papel === 'administrador' ? senhasDemo.admin : senhasDemo.usuario;
    const login = await enviar('/api/auth/login', JSON.stringify({ email: conta.email, senha: senhaDemo }));
    assert.equal(login.status, 200);
    assert.equal((await login.json()).usuario.papel, conta.papel);
  }
});

test('limita o cadastro por IP antes de interpretar o JSON e mantém um contador separado do login', async () => {
  for (let tentativa = 0; tentativa < 10; tentativa++) {
    const resposta = await enviar('/api/auth/cadastro', '{');
    assert.equal(await verificarErro(resposta, 400), 'JSON invalido.');
  }
  const bloqueada = await enviar('/api/auth/cadastro', JSON.stringify(dados), { 'X-Forwarded-For': '192.0.2.1' });
  assert.match(bloqueada.headers.get('retry-after'), /^\d+$/);
  await verificarErro(bloqueada, 429);
  const login = await enviar('/api/auth/login', '{');
  assert.equal(login.status, 400);
  assert.deepEqual(await login.json(), { erro: 'JSON invalido.' });
});
