/**
 * Testes HTTP do login, das permissões e do CRUD de salas.
 * Uma base SQLite temporária permite verificar a persistência e o histórico.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-api-'));
const caminhoBanco = path.join(pasta, 'teste.db');
process.env.DB_PATH = caminhoBanco;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.JWT_EXPIRES_IN = '15m';

const app = require('../app');
const { abrirBanco } = require('../dados/conexao');
const { aplicarEsquema } = require('../dados/esquema');
const { popularBanco } = require('../dados/seed');
const { entrar, identificar } = require('../servicos/auth');

const senha = 'SenhaFicticia@2026';
const salaValida = { nome: 'Sala Leste', localizacao: 'Biblioteca', capacidade: 12 };
let servidor;
let banco;
let salaId;
let adminId;
let usuarioId;
let tokenAdmin;
let tokenUsuario;

test.before(async () => {
  banco = abrirBanco();
  aplicarEsquema(banco);
  const hash = bcrypt.hashSync(senha, 4);
  const inserirUsuario = banco.prepare(
    'INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)'
  );
  adminId = inserirUsuario.run('Admin Teste', 'admin@exemplo.test', hash, 'administrador').lastInsertRowid;
  usuarioId = inserirUsuario.run('Usuário Teste', 'usuario@exemplo.test', hash, 'usuario').lastInsertRowid;
  const opcoesToken = { expiresIn: 900 };
  tokenAdmin = jwt.sign({}, process.env.JWT_SECRET, { ...opcoesToken, subject: String(adminId) });
  tokenUsuario = jwt.sign({}, process.env.JWT_SECRET, { ...opcoesToken, subject: String(usuarioId) });
  salaId = banco.prepare('INSERT INTO salas (nome, localizacao, capacidade) VALUES (?, ?, ?)')
    .run(salaValida.nome, salaValida.localizacao, salaValida.capacidade).lastInsertRowid;
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    servidor.once('listening', resolve);
    servidor.once('error', reject);
  });
});

test.after(async () => {
  try {
    if (servidor?.listening) {
      await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
    }
  } finally {
    banco?.close();
    fs.rmSync(caminhoBanco, { force: true });
    fs.rmdirSync(pasta);
  }
});

function requisitar(rota, { metodo = 'GET', token, corpo } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`http://127.0.0.1:${servidor.address().port}/api${rota}`, {
    method: metodo,
    headers,
    body: JSON.stringify(corpo),
  });
}

function login(email, senhaInformada = senha) {
  return requisitar('/auth/login', { metodo: 'POST', corpo: { email, senha: senhaInformada } });
}

async function verificarErro(resposta, status, erro) {
  assert.equal(resposta.status, status);
  assert.match(resposta.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await resposta.json(), { erro });
}

test('login verifica bcrypt, aplica a expiração e devolve somente os dados públicos', async () => {
  const resposta = await login(' ADMIN@EXEMPLO.TEST ');
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  const dados = await resposta.json();
  assert.deepEqual(Object.keys(dados).sort(), ['token', 'usuario']);
  assert.deepEqual(dados.usuario, {
    id: adminId, nome: 'Admin Teste', email: 'admin@exemplo.test', papel: 'administrador',
  });
  const claims = jwt.verify(dados.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  assert.equal(claims.sub, String(adminId));
  assert.equal(claims.exp - claims.iat, 900);
  assert.deepEqual(Object.keys(claims).sort(), ['exp', 'iat', 'sub']);
  const respostaUsuario = await login('usuario@exemplo.test');
  assert.equal(respostaUsuario.status, 200);
  const dadosUsuario = await respostaUsuario.json();
  assert.equal(dadosUsuario.usuario.papel, 'usuario');
  const lista = await requisitar('/salas', { token: dadosUsuario.token });
  assert.equal(lista.status, 200);
  assert.ok((await lista.json()).some(sala => sala.id === salaId));
});

test('login devolve o mesmo erro para senha errada e conta inexistente', async () => {
  const mensagem = 'E-mail ou senha inválidos.';
  await verificarErro(await login('admin@exemplo.test', 'SenhaErrada'), 401, mensagem);
  await verificarErro(await login('ausente@exemplo.test'), 401, mensagem);
});

test('login rejeita formatos inválidos e senhas que seriam truncadas pelo bcrypt', async () => {
  const mensagem = 'Informe um e-mail e uma senha válidos.';
  await verificarErro(await login('email-invalido'), 400, mensagem);
  await verificarErro(await login('admin@exemplo.test', 123), 400, mensagem);
  await verificarErro(await login('admin@exemplo.test', 'á'.repeat(37)), 400, mensagem);
});

test('consulta autenticada inclui salas inativas e retorna 404 para sala ausente', async () => {
  const inativaId = banco.prepare('INSERT INTO salas (nome, localizacao, capacidade, ativa) VALUES (?, ?, ?, ?)')
    .run('Sala Inativa', 'Bloco B', 1, 0).lastInsertRowid;
  const lista = await requisitar('/salas', { token: tokenUsuario });
  assert.equal(lista.status, 200);
  const salas = await lista.json();
  assert.deepEqual(salas.map(sala => [sala.id, sala.ativa]), [[salaId, 1], [inativaId, 0]]);

  const detalhe = await requisitar(`/salas/${salaId}`, { token: tokenUsuario });
  assert.equal(detalhe.status, 200);
  assert.deepEqual(await detalhe.json(), salas[0]);
  assert.deepEqual(salas[0], {
    ...salaValida, id: salaId, ativa: 1, criado_em: salas[0].criado_em,
  });
  assert.match(salas[0].criado_em, /^\d{4}-\d{2}-\d{2} /);
  await verificarErro(await requisitar('/salas/9999', { token: tokenUsuario }), 404, 'Sala não encontrada.');
});

test('rotas de salas rejeitam acesso sem token e tokens inválidos ou expirados', async () => {
  await verificarErro(await requisitar('/salas'), 401, 'Autenticação necessária.');
  const mensagem = 'Token inválido ou expirado.';
  await verificarErro(await requisitar('/salas', { token: 'token-invalido' }), 401, mensagem);
  const expirado = jwt.sign({}, process.env.JWT_SECRET, { subject: String(usuarioId), expiresIn: -1 });
  const semExpiracao = jwt.sign({}, process.env.JWT_SECRET, { subject: String(usuarioId) });
  const outroAlgoritmo = jwt.sign({}, process.env.JWT_SECRET, {
    subject: String(usuarioId), expiresIn: 60, algorithm: 'HS384',
  });
  for (const token of [expirado, semExpiracao, outroAlgoritmo]) {
    await verificarErro(await requisitar('/salas', { token }), 401, mensagem);
  }
});

test('usuário comum não pode cadastrar, atualizar nem excluir salas', async () => {
  const corpo = { ...salaValida, ativa: 1, papel: 'administrador' };
  const mensagem = 'Acesso restrito a administradores.';
  await verificarErro(await requisitar('/salas', { metodo: 'POST', token: tokenUsuario, corpo }), 403, mensagem);
  await verificarErro(await requisitar(`/salas/${salaId}`, { metodo: 'PUT', token: tokenUsuario, corpo }), 403, mensagem);
  await verificarErro(await requisitar(`/salas/${salaId}`, { metodo: 'DELETE', token: tokenUsuario }), 403, mensagem);
});

test('a autorização usa o papel atual e rejeita token de usuário removido', async () => {
  const alterarPapel = banco.prepare('UPDATE usuarios SET papel = ? WHERE id = ?');
  alterarPapel.run('usuario', adminId);
  try {
    await verificarErro(await requisitar('/salas', { metodo: 'POST', token: tokenAdmin, corpo: salaValida }),
      403, 'Acesso restrito a administradores.');
  } finally {
    alterarPapel.run('administrador', adminId);
  }
  const tokenSemConta = jwt.sign({}, process.env.JWT_SECRET, { subject: '9999', expiresIn: 60 });
  await verificarErro(await requisitar('/salas', { token: tokenSemConta }), 401, 'Token inválido ou expirado.');
});

test('administrador cadastra, atualiza e exclui sala sem reservas', async () => {
  const corpo = { ...salaValida, nome: '  Sala d\'Oeste  ', capacidade: 300 };
  const criacao = await requisitar('/salas', { metodo: 'POST', token: tokenAdmin, corpo });
  assert.equal(criacao.status, 201);
  const sala = await criacao.json();
  assert.equal(criacao.headers.get('location'), `/api/salas/${sala.id}`);
  assert.equal(sala.nome, "Sala d'Oeste");
  assert.equal(sala.ativa, 1);
  assert.equal(sala.capacidade, 300);

  const rota = `/salas/${sala.id}`;
  const alteracoes = { nome: sala.nome, localizacao: 'Bloco Sul', capacidade: 1, ativa: 0 };
  const atualizacao = await requisitar(rota, { metodo: 'PUT', token: tokenAdmin, corpo: alteracoes });
  assert.equal(atualizacao.status, 200);
  const esperado = { ...sala, ...alteracoes };
  assert.deepEqual(await atualizacao.json(), esperado);
  assert.deepEqual(banco.prepare('SELECT * FROM salas WHERE id = ?').get(sala.id), esperado);

  const exclusao = await requisitar(rota, { metodo: 'DELETE', token: tokenAdmin });
  assert.equal(exclusao.status, 204);
  assert.equal(await exclusao.text(), '');
  assert.equal(banco.prepare('SELECT id FROM salas WHERE id = ?').get(sala.id), undefined);
  await verificarErro(await requisitar(rota, { metodo: 'DELETE', token: tokenAdmin }), 404, 'Sala não encontrada.');
  await verificarErro(await requisitar(rota, { metodo: 'PUT', token: tokenAdmin, corpo: alteracoes }),
    404, 'Sala não encontrada.');
});

test('cadastro e atualização rejeitam campos ausentes, limites inválidos e tipos incorretos', async () => {
  const dados = { ...salaValida, ativa: 1 };
  const invalidos = [
    [[], 'Informe os dados da sala em um objeto JSON.'],
    [{ ...dados, nome: undefined }, 'Nome deve ter entre 2 e 120 caracteres.'],
    [{ ...dados, nome: 'x'.repeat(121) }, 'Nome deve ter entre 2 e 120 caracteres.'],
    [{ ...dados, localizacao: '   ' }, 'Localização deve ter entre 2 e 120 caracteres.'],
    [{ ...dados, localizacao: 42 }, 'Localização deve ter entre 2 e 120 caracteres.'],
    ...[undefined, '12', 1.5, 0, 301].map(capacidade => [
      { ...dados, capacidade }, 'Capacidade deve ser um número inteiro entre 1 e 300.',
    ]),
    ...[2, null, true, '1'].map(ativa => [{ ...dados, ativa }, 'Ativa deve ser 0 ou 1.']),
  ];
  for (const [corpo, mensagem] of invalidos) {
    await verificarErro(await requisitar('/salas', { metodo: 'POST', token: tokenAdmin, corpo }), 400, mensagem);
    await verificarErro(await requisitar(`/salas/${salaId}`, { metodo: 'PUT', token: tokenAdmin, corpo }), 400, mensagem);
  }
  await verificarErro(await requisitar(`/salas/${salaId}`, { metodo: 'PUT', token: tokenAdmin, corpo: salaValida }),
    400, 'Ativa deve ser 0 ou 1.');
});

test('consulta, atualização e exclusão rejeitam identificadores malformados', async () => {
  for (const id of ['0', '-1', '1.5', '1e2', '123abc', '01', '9007199254740992']) {
    for (const metodo of ['GET', 'PUT', 'DELETE']) {
      const corpo = metodo === 'PUT' ? { ...salaValida, ativa: 1 } : undefined;
      await verificarErro(await requisitar(`/salas/${id}`, { metodo, token: tokenAdmin, corpo }),
        400, 'ID de sala inválido.');
    }
  }
});

test('cadastro e atualização devolvem 409 para nome duplicado', async () => {
  const mensagem = 'Já existe uma sala com esse nome.';
  const corpo = { ...salaValida, nome: `  ${salaValida.nome}  `, ativa: 1 };
  await verificarErro(await requisitar('/salas', { metodo: 'POST', token: tokenAdmin, corpo }), 409, mensagem);
  const outraSala = banco.prepare('INSERT INTO salas (nome, localizacao, capacidade) VALUES (?, ?, ?)')
    .run('Sala Norte', 'Bloco Norte', 5).lastInsertRowid;
  await verificarErro(await requisitar(`/salas/${outraSala}`, { metodo: 'PUT', token: tokenAdmin, corpo }), 409, mensagem);
  assert.equal(banco.prepare('SELECT nome FROM salas WHERE id = ?').get(outraSala).nome, 'Sala Norte');
});

test('exclusão protege reservas confirmadas e canceladas também no SQLite', async () => {
  const reservaId = banco.prepare('INSERT INTO reservas (usuario_id, sala_id, data_reserva, hora_inicio) VALUES (?, ?, ?, ?)')
    .run(usuarioId, salaId, '2026-12-03', 14).lastInsertRowid;
  const excluir = banco.prepare('DELETE FROM salas WHERE id = ?');
  const rota = `/salas/${salaId}`;
  const mensagem = 'Sala com histórico de reservas não pode ser excluída.';
  for (const status of ['confirmada', 'cancelada']) {
    await verificarErro(await requisitar(rota, { metodo: 'DELETE', token: tokenAdmin }), 409, mensagem);
    assert.throws(() => excluir.run(salaId), /FOREIGN KEY constraint failed/);
    assert.ok(banco.prepare('SELECT id FROM salas WHERE id = ?').get(salaId));
    const reserva = banco.prepare('SELECT sala_id, status FROM reservas WHERE id = ?').get(reservaId);
    assert.deepEqual(reserva, { sala_id: salaId, status });
    if (status === 'confirmada') {
      banco.prepare("UPDATE reservas SET status = 'cancelada', cancelada_em = datetime('now') WHERE id = ?")
        .run(reservaId);
    }
  }
  assert.deepEqual(banco.pragma('foreign_key_check'), []);
});

test('sem configuração JWT o login falha e a rota de diagnóstico continua pública', async () => {
  const segredo = process.env.JWT_SECRET;
  const expiracao = process.env.JWT_EXPIRES_IN;
  try {
    delete process.env.JWT_SECRET;
    await verificarErro(await login('admin@exemplo.test'), 500, 'Erro interno do servidor.');
    const saude = await requisitar('/health');
    assert.equal(saude.status, 200);
    assert.equal(saude.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    process.env.JWT_SECRET = segredo;
  }
  try {
    process.env.JWT_EXPIRES_IN = '0s';
    await verificarErro(await login('admin@exemplo.test'), 500, 'Erro interno do servidor.');
  } finally {
    process.env.JWT_EXPIRES_IN = expiracao;
  }
});

test('o seed rejeita senhas que excedem o limite do bcrypt antes de gravar contas', () => {
  assert.throws(() => popularBanco(banco, { admin: 'á'.repeat(37), usuario: senha }), /72 bytes/);
  const conta = banco.prepare('SELECT id FROM usuarios WHERE email = ?').get('admin@reservafacil.test');
  assert.equal(conta, undefined);
});

test('JWT rejeita segredos curtos, frases previsíveis e chaves com pouca variação', async () => {
  const original = process.env.JWT_SECRET;
  const credenciais = { email: 'admin@exemplo.test', senha };
  const chavesInseguras = [
    'segredo',
    'minha-chave-jwt-de-desenvolvimento',
    randomBytes(16).toString('hex'),
    '0'.repeat(64),
    '0123456789abcdef'.repeat(4),
    Buffer.from(Array.from({ length: 32 }, (_, indice) => indice)).toString('hex'),
    '306f23819c1572e4f70d254ea1b8653c'.repeat(2),
    Buffer.alloc(32, 3).toString('base64url'),
  ];
  try {
    for (const chave of chavesInseguras) {
      process.env.JWT_SECRET = chave;
      const token = jwt.sign({}, chave, { subject: String(adminId), expiresIn: 60 });
      await assert.rejects(entrar(credenciais), /JWT_SECRET/);
      assert.throws(() => identificar(token), /JWT_SECRET/);
    }
  } finally {
    process.env.JWT_SECRET = original;
  }
});

test('JWT aceita chaves aleatórias em Base64 e Base64URL com a assinatura existente', async () => {
  const original = process.env.JWT_SECRET;
  try {
    for (const formato of ['base64', 'base64url']) {
      process.env.JWT_SECRET = randomBytes(32).toString(formato);
      const { token } = await entrar({ email: 'admin@exemplo.test', senha });
      const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      assert.equal(claims.sub, String(adminId));
      assert.equal(identificar(token).papel, 'administrador');
    }
  } finally {
    process.env.JWT_SECRET = original;
  }
});

test('parser devolve erros públicos para corpos comprimidos inválidos, grandes ou incompatíveis', async () => {
  const url = `http://127.0.0.1:${servidor.address().port}/api/salas`;
  const headers = { Authorization: `Bearer ${tokenAdmin}`, 'Content-Type': 'application/json' };
  const comprimidoInvalido = await fetch(url, {
    method: 'POST', headers: { ...headers, 'Content-Encoding': 'gzip' }, body: 'gzip inválido',
  });
  await verificarErro(comprimidoInvalido, 400, 'Corpo da requisição inválido.');

  const grande = await requisitar('/salas', {
    metodo: 'POST', token: tokenAdmin, corpo: { ...salaValida, nome: 'x'.repeat(32768) },
  });
  await verificarErro(grande, 413, 'O corpo da requisição excede 32 KB.');

  const codificacao = await fetch(url, {
    method: 'POST', headers: { ...headers, 'Content-Encoding': 'desconhecida' }, body: '{}',
  });
  await verificarErro(codificacao, 415, 'Codificação do corpo da requisição não suportada.');
});
