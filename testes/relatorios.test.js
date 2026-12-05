/**
 * Testes HTTP das consultas administrativas com JWT e SQLite temporário.
 * As amostras exercitam titularidade, histórico cancelado e salas sem reservas.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const app = require('../app');
const { abrirBanco } = require('../dados/conexao');
const { aplicarEsquema } = require('../dados/esquema');

const rotas = ['/api/admin/reservas', '/api/relatorios/salas'];
let pasta;
let banco;
let servidor;
let base;
let administradora;
let usuario;
let salaMista;
let salaCancelada;
let salaVazia;

test.before(async () => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-relatorios-'));
  process.env.DB_PATH = path.join(pasta, 'teste.db');
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  banco = abrirBanco();
  aplicarEsquema(banco);
  const inserirUsuario = banco.prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)');
  administradora = inserirUsuario.run('Ana Gestora', 'ana@exemplo.test', 'a'.repeat(60), 'administrador').lastInsertRowid;
  usuario = inserirUsuario.run('Bruno Silva', 'bruno@exemplo.test', 'b'.repeat(60), 'usuario').lastInsertRowid;
  const inserirSala = banco.prepare('INSERT INTO salas (nome, localizacao, capacidade, ativa) VALUES (?, ?, 8, ?)');
  salaMista = inserirSala.run('Sala Leste', 'Biblioteca', 1).lastInsertRowid;
  salaCancelada = inserirSala.run('Sala Norte', 'Anexo', 0).lastInsertRowid;
  salaVazia = inserirSala.run('Sala Oeste', 'Piso 2', 1).lastInsertRowid;
  banco.prepare(`
    INSERT INTO reservas (usuario_id, sala_id, data_reserva, hora_inicio, status, cancelada_em)
    VALUES (?, ?, '2027-01-15', 14, 'cancelada', '2027-01-14 10:00:00'),
           (?, ?, '2027-01-15', 14, 'confirmada', NULL),
           (?, ?, '2027-01-15', 10, 'cancelada', '2027-01-14 11:00:00')
  `).run(usuario, salaMista, administradora, salaMista, usuario, salaCancelada);
  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  base = `http://127.0.0.1:${servidor.address().port}`;
});

test.after(async () => {
  try {
    if (servidor?.listening) {
      await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
    }
  } finally {
    banco?.close();
    if (pasta) {
      fs.rmSync(path.join(pasta, 'teste.db'), { force: true });
      fs.rmdirSync(pasta);
    }
  }
});

function token(id, claims = {}) {
  return jwt.sign(claims, process.env.JWT_SECRET, { algorithm: 'HS256', subject: String(id), expiresIn: '5m' });
}

function buscar(rota, credencial) {
  return fetch(base + rota, credencial ? { headers: { Authorization: `Bearer ${credencial}` } } : {});
}

test('as consultas administrativas exigem autenticação e papel atual de administrador', async () => {
  const tokenUsuario = token(usuario, { papel: 'administrador' });
  const tokenAdmin = token(administradora);
  for (const rota of rotas) {
    for (const credencial of [undefined, 'token-invalido']) {
      const resposta = await buscar(rota, credencial);
      assert.equal(resposta.status, 401);
      assert.equal(typeof (await resposta.json()).erro, 'string');
    }
    const proibida = await buscar(rota, tokenUsuario);
    assert.equal(proibida.status, 403);
    assert.deepEqual(await proibida.json(), { erro: 'Acesso restrito a administradores.' });
  }
  const alterarPapel = banco.prepare('UPDATE usuarios SET papel = ? WHERE id = ?');
  alterarPapel.run('usuario', administradora);
  try {
    for (const rota of rotas) {
      const resposta = await buscar(rota, tokenAdmin);
      assert.equal(resposta.status, 403);
      await resposta.json();
    }
  } finally {
    alterarPapel.run('administrador', administradora);
  }
});

test('a listagem administrativa junta salas e titulares e preserva os dois status', async () => {
  const resposta = await buscar('/api/admin/reservas', token(administradora));
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  const reservas = await resposta.json();
  assert.deepEqual(reservas.map(({ id, usuario_id, usuario_nome, sala_id, sala_nome, sala_localizacao, status }) =>
    [id, usuario_id, usuario_nome, sala_id, sala_nome, sala_localizacao, status]), [
    [3, usuario, 'Bruno Silva', salaCancelada, 'Sala Norte', 'Anexo', 'cancelada'],
    [1, usuario, 'Bruno Silva', salaMista, 'Sala Leste', 'Biblioteca', 'cancelada'],
    [2, administradora, 'Ana Gestora', salaMista, 'Sala Leste', 'Biblioteca', 'confirmada'],
  ]);
  assert.deepEqual(Object.keys(reservas[0]).sort(), [
    'id', 'usuario_id', 'usuario_nome', 'sala_id', 'sala_nome', 'sala_localizacao',
    'data_reserva', 'hora_inicio', 'status', 'criada_em', 'cancelada_em',
  ].sort());
});

test('o relatório agrega por sala, conta canceladas e mantém salas vazias com zeros', async () => {
  const resposta = await buscar('/api/relatorios/salas', token(administradora));
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await resposta.json(), [
    { sala_id: salaMista, sala_nome: 'Sala Leste', sala_localizacao: 'Biblioteca', total_reservas: 2, confirmadas: 1, canceladas: 1 },
    { sala_id: salaCancelada, sala_nome: 'Sala Norte', sala_localizacao: 'Anexo', total_reservas: 1, confirmadas: 0, canceladas: 1 },
    { sala_id: salaVazia, sala_nome: 'Sala Oeste', sala_localizacao: 'Piso 2', total_reservas: 0, confirmadas: 0, canceladas: 0 },
  ]);
});

test('as reservas pessoais continuam limitadas ao titular, inclusive para administrador', async () => {
  for (const [id, reservasEsperadas] of [[administradora, [2]], [usuario, [3, 1]]]) {
    const resposta = await buscar('/api/reservas', token(id));
    assert.equal(resposta.status, 200);
    const reservas = await resposta.json();
    assert.deepEqual(reservas.map(reserva => reserva.id), reservasEsperadas);
    assert.ok(reservas.every(reserva => reserva.usuario_id === id && !Object.hasOwn(reserva, 'usuario_nome')));
  }
});

test('consultas administrativas vazias retornam arrays JSON', async () => {
  banco.exec('DELETE FROM reservas; DELETE FROM salas;');
  for (const rota of rotas) {
    const resposta = await buscar(rota, token(administradora));
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), []);
  }
});
