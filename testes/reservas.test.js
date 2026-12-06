/**
 * Testes da API de reservas com JWT, relógio controlado e SQLite temporário.
 * As verificações no banco cobrem o índice parcial e a preservação do histórico.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-reservas-'));
const caminhoBanco = path.join(pasta, 'teste.db');
process.env.DB_PATH = caminhoBanco;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.APP_TIMEZONE = 'America/Sao_Paulo';

const app = require('../app');
const { abrirBanco } = require('../dados/conexao');
const { aplicarEsquema } = require('../dados/esquema');

let banco;
let servidor;
let titular;
let outroUsuario;
let administrador;
let sala;
let outraSala;
let salaInativa;
const reserva = { data_reserva: '2026-12-04', hora_inicio: 16 };
const agora = new Date('2026-12-04T18:00:00Z'); // 15h em São Paulo.

test.before(async () => {
  banco = abrirBanco();
  aplicarEsquema(banco);
  const inserirUsuario = banco.prepare(
    'INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)'
  );
  function criarIdentidade(nome, papel) {
    const id = inserirUsuario.run(nome, `${nome}@exemplo.test`, 'x'.repeat(60), papel).lastInsertRowid;
    const token = jwt.sign({ iat: Math.floor(agora.getTime() / 1000) }, process.env.JWT_SECRET, {
      subject: String(id), algorithm: 'HS256', expiresIn: '1d',
    });
    return { id, token };
  }
  titular = criarIdentidade('titular', 'usuario');
  outroUsuario = criarIdentidade('outro', 'usuario');
  administrador = criarIdentidade('admin', 'administrador');
  const inserirSala = banco.prepare(
    'INSERT INTO salas (nome, localizacao, capacidade, ativa) VALUES (?, ?, ?, ?)'
  );
  sala = inserirSala.run('Sala Leste', 'Biblioteca', 12, 1).lastInsertRowid;
  outraSala = inserirSala.run('Sala Oeste', 'Biblioteca', 12, 1).lastInsertRowid;
  salaInativa = inserirSala.run('Sala Norte', 'Biblioteca', 12, 0).lastInsertRowid;
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    servidor.once('listening', resolve);
    servidor.once('error', reject);
  });
});

test.beforeEach(contexto => {
  contexto.mock.timers.enable({ apis: ['Date'], now: agora });
  banco.prepare('DELETE FROM reservas').run();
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

function requisitar(rota = '', { metodo = 'GET', token = titular.token, corpo } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`http://127.0.0.1:${servidor.address().port}/api/reservas${rota}`, {
    method: metodo, headers, body: JSON.stringify(corpo),
  });
}

function criar(dados = {}, token = titular.token) {
  return requisitar('', { metodo: 'POST', token, corpo: { sala_id: sala, ...reserva, ...dados } });
}

async function criarConfirmada(dados, token) {
  const resposta = await criar(dados, token);
  assert.equal(resposta.status, 201);
  return resposta.json();
}

function cancelar(id, token) {
  return requisitar(`/${id}/cancelar`, { metodo: 'PATCH', token });
}

async function verificarErro(resposta, status, mensagem) {
  assert.equal(resposta.status, status);
  assert.match(resposta.headers.get('content-type'), /^application\/json/);
  if (mensagem) assert.deepEqual(await resposta.json(), { erro: mensagem });
  else assert.equal(typeof (await resposta.json()).erro, 'string');
}

test('cria uma reserva válida com Location, titular autenticado e dados da sala', async () => {
  const resposta = await criar();
  assert.equal(resposta.status, 201);
  const criada = await resposta.json();
  assert.equal(resposta.headers.get('location'), `/api/reservas/${criada.id}`);
  assert.deepEqual(criada, {
    id: criada.id, usuario_id: titular.id, sala_id: sala, ...reserva,
    status: 'confirmada', criada_em: criada.criada_em, cancelada_em: null,
    sala_nome: 'Sala Leste', sala_localizacao: 'Biblioteca',
  });
  assert.ok(Number.isSafeInteger(criada.id) && criada.id > 0);
  assert.match(criada.criada_em, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
});

test('recusa a mesma sala, data e hora para titulares diferentes', async () => {
  await criarConfirmada();
  await verificarErro(await criar({}, outroUsuario.token), 409, 'Horário já reservado para esta sala.');
});

test('aceita o mesmo horário em salas diferentes', async () => {
  await criarConfirmada();
  assert.equal((await criarConfirmada({ sala_id: outraSala })).sala_id, outraSala);
});

test('aceita horários diferentes na mesma sala e os dois limites da faixa', async () => {
  const data_reserva = '2026-12-05';
  await criarConfirmada({ data_reserva, hora_inicio: 8 });
  await criarConfirmada({ data_reserva, hora_inicio: 19 });
});

test('recusa datas inexistentes, formatos incorretos e tipos inválidos', async () => {
  for (const data_reserva of ['2027-02-29', '2028-02-30', '2026-13-01', '2026-12-4', '0000-01-01', 20261204]) {
    await verificarErro(await criar({ data_reserva }), 400);
  }
  await criarConfirmada({ data_reserva: '2028-02-29' });
});

test('recusa data anterior e início passado ou igual ao relógio local', async () => {
  await verificarErro(await criar({ data_reserva: '2026-12-03', hora_inicio: 19 }), 400);
  for (const hora_inicio of [14, 15]) {
    await verificarErro(await criar({ hora_inicio }), 400);
  }
});

test('considera a data local quando o dia em UTC já mudou', async contexto => {
  contexto.mock.timers.setTime(Date.parse('2026-12-05T00:30:00Z')); // 21h30 do dia 4.
  assert.equal((await criarConfirmada({ data_reserva: '2026-12-05', hora_inicio: 8 })).hora_inicio, 8);
});

test('usa APP_TIMEZONE para comparar o início local', async () => {
  const fuso = process.env.APP_TIMEZONE;
  process.env.APP_TIMEZONE = 'UTC';
  try {
    await verificarErro(await criar(), 400);
    await criarConfirmada({ hora_inicio: 19 });
  } finally {
    process.env.APP_TIMEZONE = fuso;
  }
});

test('recusa horas fora da faixa, strings e frações', async () => {
  for (const hora_inicio of [7, 20, '16', 16.5, null]) {
    await verificarErro(await criar({ hora_inicio }), 400);
  }
});

test('valida o corpo obrigatório, sala_id e os IDs das rotas', async () => {
  for (const corpo of [undefined, [], {}, { ...reserva, sala_id: '1' },
    { ...reserva, sala_id: 0 }, { ...reserva, sala_id: 9007199254740992 }]) {
    await verificarErro(await requisitar('', { metodo: 'POST', corpo }), 400);
  }
  for (const id of ['0', '-1', '01', '1.2', '1e0', '9007199254740992']) {
    await verificarErro(await requisitar(`/${id}`), 400);
    await verificarErro(await cancelar(id), 400);
  }
});

test('retorna 404 para sala inexistente', async () => {
  await verificarErro(await criar({ sala_id: salaInativa + 1 }), 404, 'Sala não encontrada.');
});

test('retorna 409 para sala inativa', async () => {
  await verificarErro(await criar({ sala_id: salaInativa }), 409, 'Sala inativa.');
});

for (const [descricao, token] of [['ausente', null], ['inválido', 'token-invalido']]) {
  test(`as quatro operações exigem JWT e recusam token ${descricao}`, async () => {
    await verificarErro(await requisitar('', { token }), 401);
    await verificarErro(await requisitar('/1', { token }), 401);
    await verificarErro(await requisitar('', { metodo: 'POST', token }), 401);
    await verificarErro(await cancelar(1, token), 401);
  });
}

test('recusa tentativa de informar outro usuario_id ou definir o status', async () => {
  await verificarErro(await criar({ usuario_id: outroUsuario.id }), 400);
  await verificarErro(await criar({ status: 'cancelada' }), 400);
  assert.equal(banco.prepare('SELECT COUNT(*) AS total FROM reservas').get().total, 0);
});

test('lista só as reservas da conta do JWT, inclusive para administrador', async () => {
  const propria = await criarConfirmada();
  const outra = await criarConfirmada({ sala_id: outraSala }, outroUsuario.token);
  const resposta = await requisitar(`?usuario_id=${outroUsuario.id}`);
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), [propria]);
  assert.deepEqual(await (await requisitar('', { token: outroUsuario.token })).json(), [outra]);
  assert.deepEqual(await (await requisitar('', { token: administrador.token })).json(), []);
});

test('consulta uma reserva própria pelo ID', async () => {
  const criada = await criarConfirmada();
  const resposta = await requisitar(`/${criada.id}`);
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), criada);
});

test('consulta de terceiros e consulta de ID ausente retornam o mesmo 404', async () => {
  const criada = await criarConfirmada();
  const rota = `/${criada.id}`;
  const mensagem = 'Reserva não encontrada.';
  await verificarErro(await requisitar(rota, { token: outroUsuario.token }), 404, mensagem);
  await verificarErro(await requisitar(rota, { token: administrador.token }), 404, mensagem);
  await verificarErro(await requisitar(`/${criada.id + 1}`), 404, mensagem);
});

test('cancela uma reserva própria e registra cancelada_em', async () => {
  const criada = await criarConfirmada();
  const resposta = await cancelar(criada.id);
  assert.equal(resposta.status, 200);
  const cancelada = await resposta.json();
  assert.deepEqual(cancelada, { ...criada, status: 'cancelada', cancelada_em: cancelada.cancelada_em });
  assert.match(cancelada.cancelada_em, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.deepEqual(await (await requisitar(`/${criada.id}`)).json(), cancelada);
});

test('cancelamento de terceiros e cancelamento de ID ausente retornam o mesmo 404', async () => {
  const criada = await criarConfirmada();
  const mensagem = 'Reserva não encontrada.';
  await verificarErro(await cancelar(criada.id, outroUsuario.token), 404, mensagem);
  await verificarErro(await cancelar(criada.id, administrador.token), 404, mensagem);
  await verificarErro(await cancelar(criada.id + 1), 404, mensagem);
  assert.deepEqual(await (await requisitar(`/${criada.id}`)).json(), criada);
});

test('retorna 409 em cancelamento repetido e preserva o primeiro registro', async () => {
  const criada = await criarConfirmada();
  const primeira = await cancelar(criada.id);
  assert.equal(primeira.status, 200);
  const cancelada = await primeira.json();
  await verificarErro(await cancelar(criada.id), 409, 'Reserva já cancelada.');
  await verificarErro(await cancelar(criada.id, outroUsuario.token), 404, 'Reserva não encontrada.');
  assert.deepEqual(await (await requisitar(`/${criada.id}`)).json(), cancelada);
});

test('uma nova reserva reutiliza o horário e preserva a reserva cancelada no histórico', async () => {
  const criada = await criarConfirmada();
  const resposta = await cancelar(criada.id);
  assert.equal(resposta.status, 200);
  const cancelada = await resposta.json();
  const nova = await criarConfirmada({}, outroUsuario.token);
  assert.notEqual(nova.id, criada.id);
  assert.deepEqual(await (await requisitar()).json(), [cancelada]);
  assert.deepEqual(banco.prepare('SELECT status FROM reservas ORDER BY id').all(), [
    { status: 'cancelada' }, { status: 'confirmada' },
  ]);
});

test('traduz uma violação real do índice SQLite durante o INSERT em 409', async () => {
  // A fixture introduz a colisão na própria inserção, após a consulta de disponibilidade.
  banco.exec(`
    CREATE TRIGGER conflito_na_insercao BEFORE INSERT ON reservas
    WHEN NEW.usuario_id = ${titular.id}
    BEGIN
      INSERT INTO reservas (usuario_id, sala_id, data_reserva, hora_inicio)
      VALUES (${outroUsuario.id}, NEW.sala_id, NEW.data_reserva, NEW.hora_inicio);
    END
  `);
  try {
    await verificarErro(await criar(), 409, 'Horário já reservado para esta sala.');
    assert.equal(banco.prepare('SELECT COUNT(*) AS total FROM reservas').get().total, 0);
  } finally {
    banco.exec('DROP TRIGGER conflito_na_insercao');
  }
});

test('criações concorrentes para o mesmo horário persistem uma única confirmação', async () => {
  const respostas = await Promise.all([criar(), criar({}, outroUsuario.token)]);
  assert.deepEqual(respostas.map(resposta => resposta.status).sort(), [201, 409]);
  assert.equal(banco.prepare("SELECT COUNT(*) AS total FROM reservas WHERE status = 'confirmada'").get().total, 1);
});

test('cancelamentos concorrentes só permitem uma transição de status', async () => {
  const criada = await criarConfirmada();
  const respostas = await Promise.all([cancelar(criada.id), cancelar(criada.id)]);
  assert.deepEqual(respostas.map(resposta => resposta.status).sort(), [200, 409]);
  const cancelada = await respostas.find(resposta => resposta.status === 200).json();
  assert.deepEqual(await (await requisitar(`/${criada.id}`)).json(), cancelada);
});
