/**
 * Testes da interface servida pelo Express e do tratamento HTTP no navegador.
 * O cliente usa respostas simuladas para testar os fluxos sem depender de um DOM.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const app = require('../app');

let servidor;
let base;
const carregarCliente = () => import('../publico/api.mjs');

test.before(async () => {
  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  base = `http://127.0.0.1:${servidor.address().port}`;
});

test.after(() => new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve())));

test('a página entrega os formulários, as áreas do painel e os recursos estáticos', async () => {
  const resposta = await fetch(base);
  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get('content-security-policy'), /script-src 'self'/);
  const html = await resposta.text();
  for (const id of ['form-login', 'form-cadastro', 'catalogo', 'form-reserva', 'reservas', 'gestao', 'form-sala',
    'relatorios', 'tabela-reservas-admin', 'tabela-relatorio-salas']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /<section[^>]*id="relatorios"[^>]*hidden/);
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /<link[^>]*href="\/estilos\.css"/);
  assert.match(html, /<script[^>]*type="module"[^>]*src="\/app\.js"/);
  assert.doesNotMatch(html, /\son(?:click|submit)=/i);
  for (const [grupo, ids] of [
    ['reservas', ['estado-form-reserva', 'estado-acao-reserva']],
    ['salas', ['estado-form-sala', 'estado-acao-sala']],
  ]) {
    for (const id of ids) assert.match(html, new RegExp(`id="${id}"[^>]*data-feedback="${grupo}"`));
  }
  for (const [rota, tipo] of [
    ['/estilos.css', /^text\/css/],
    ['/app.js', /javascript/],
    ['/api.mjs', /javascript/],
    ['/sessao.mjs', /javascript/],
    ['/telas.mjs', /javascript/],
  ]) {
    const arquivo = await fetch(base + rota);
    assert.equal(arquivo.status, 200);
    assert.match(arquivo.headers.get('content-type'), tipo);
    assert.ok((await arquivo.text()).length > 100);
  }
});

test('as rotas protegidas continuam retornando JSON e 401 sem token', async () => {
  for (const rota of ['/api/salas', '/api/reservas']) {
    const resposta = await fetch(base + rota);
    assert.equal(resposta.status, 401);
    assert.deepEqual(await resposta.json(), { erro: 'Autenticação necessária.' });
  }
});

test('o cliente envia JSON e Bearer apenas conforme o contexto e aceita resposta vazia', async () => {
  const { criarCliente } = await carregarCliente();
  const chamadas = [];
  const api = criarCliente({
    obterSessao: () => ({ token: 'token-de-teste' }),
    aoExpirar: () => assert.fail('sessão não deveria expirar'),
    enviar: async (rota, opcoes) => {
      chamadas.push([rota, opcoes]);
      return chamadas.length === 1
        ? Response.json({ id: 1 }, { status: 201 })
        : new Response(null, { status: 204 });
    },
  });
  assert.deepEqual(await api('/api/auth/cadastro', { metodo: 'POST', corpo: { nome: 'Teste' } }), { id: 1 });
  assert.equal(await api('/api/salas/1', { metodo: 'DELETE', autenticada: true }), undefined);
  assert.equal(chamadas[0][1].headers.Authorization, undefined);
  assert.equal(chamadas[0][1].headers['Content-Type'], 'application/json');
  assert.equal(chamadas[0][1].body, '{"nome":"Teste"}');
  assert.equal(chamadas[1][1].headers.Authorization, 'Bearer token-de-teste');
});

test('o cliente preserva erros públicos e só sinaliza expiração em chamadas protegidas', async () => {
  const { criarCliente } = await carregarCliente();
  const sessao = { token: 'token-de-teste' };
  const expiradas = [];
  const api = criarCliente({
    obterSessao: () => sessao,
    aoExpirar: valor => expiradas.push(valor),
    enviar: async () => Response.json({ erro: 'Credenciais inválidas.' }, { status: 401 }),
  });
  await assert.rejects(api('/api/auth/login'), { status: 401, message: 'Credenciais inválidas.' });
  assert.deepEqual(expiradas, []);
  await assert.rejects(api('/api/reservas', { autenticada: true }), { status: 401 });
  assert.deepEqual(expiradas, [sessao]);
});

test('o cliente diferencia falha de rede, resposta inválida e conflito', async () => {
  const { criarCliente } = await carregarCliente();
  const resultados = [
    () => { throw new TypeError('mensagem interna'); },
    () => new Response('HTML inesperado'),
    () => Response.json({ erro: 'A sala já está reservada neste horário.' }, { status: 409 }),
  ];
  const api = criarCliente({ enviar: () => resultados.shift()() });
  await assert.rejects(api('/api/health'), /conectar/);
  await assert.rejects(api('/api/health'), /resposta inválida/);
  await assert.rejects(api('/api/reservas'), { status: 409, message: 'A sala já está reservada neste horário.' });
});

test('a sessão usa o armazenamento da aba, limpa dados inválidos e funciona sem armazenamento', async () => {
  const { criarSessao } = await import('../publico/sessao.mjs');
  let valor = '{';
  const armazenamento = {
    getItem: () => valor,
    setItem: (chave, novoValor) => { valor = novoValor; },
    removeItem: () => { valor = undefined; },
  };
  const estado = criarSessao(() => armazenamento);
  assert.equal(estado.obter(), null);
  assert.equal(valor, undefined);
  const login = { token: 'token-de-teste', usuario: { id: 3, nome: 'Maria', email: 'maria@exemplo.com', papel: 'usuario' } };
  estado.iniciar(login);
  assert.deepEqual(criarSessao(() => armazenamento).obter(), login);
  estado.encerrar();
  assert.equal(valor, undefined);

  const memoria = criarSessao(() => { throw new Error('armazenamento indisponível'); });
  memoria.iniciar(login);
  assert.deepEqual(memoria.obter(), login);
});

test('o horário exibido preserva a data civil e o intervalo informado pela API', async () => {
  const { horario } = await import('../publico/telas.mjs');
  assert.equal(horario({ data_reserva: '2027-01-15', hora_inicio: 8 }), '15/01/2027 · 08:00–09:00');
  assert.equal(horario({ data_reserva: '2027-01-15', hora_inicio: 19 }), '15/01/2027 · 19:00–20:00');
});

test('uma nova ação substitui o feedback anterior de reservas ou de gestão', async () => {
  const { atualizarMensagem } = await import('../publico/telas.mjs');
  for (const grupo of ['reservas', 'salas']) {
    const formulario = { textContent: '', dataset: { feedback: grupo } };
    const tabela = { textContent: '', dataset: { feedback: grupo } };
    const consulta = { textContent: 'Nenhum registro', dataset: { estado: 'vazio' } };
    const documento = { querySelectorAll: seletor => {
      assert.equal(seletor, `[data-feedback="${grupo}"]`);
      return [formulario, tabela];
    } };
    formulario.ownerDocument = documento;
    tabela.ownerDocument = documento;

    atualizarMensagem(formulario, 'A operação falhou.', 'erro');
    assert.equal(formulario.textContent, 'A operação falhou.');
    atualizarMensagem(tabela, 'Processando…', 'carregando');
    assert.equal(formulario.textContent, '');
    atualizarMensagem(tabela, 'Operação concluída.', 'sucesso');
    assert.equal(tabela.dataset.estado, 'sucesso');

    atualizarMensagem(formulario, 'Processando…', 'carregando');
    assert.equal(tabela.textContent, '');
    atualizarMensagem(formulario, 'A nova operação falhou.', 'erro');
    assert.equal(formulario.dataset.estado, 'erro');
    atualizarMensagem(formulario, 'Nova operação confirmada.', 'sucesso');
    assert.equal(formulario.textContent, 'Nova operação confirmada.');
    assert.equal(formulario.dataset.estado, 'sucesso');
    assert.equal(tabela.textContent, '');
    assert.equal(consulta.dataset.estado, 'vazio');
  }
});

test('o cabeçalho permanece no topo e as âncoras consideram sua altura', async () => {
  const resposta = await fetch(base + '/estilos.css');
  const css = await resposta.text();
  assert.match(css, /\.cabecalho\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/);
  assert.match(css, /scroll-padding-top:\s*calc\(var\(--altura-cabecalho/);
});

test('o cliente usa a API real para cadastro, reserva pessoal e gestão de salas', async contexto => {
  const { abrirBanco } = require('../dados/conexao');
  const { aplicarEsquema } = require('../dados/esquema');
  const { popularBanco } = require('../dados/seed');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reservafacil-interface-'));
  const caminho = path.join(pasta, 'teste.db');
  const senhaAdmin = 'Admin-Demonstracao-2026';
  process.env.DB_PATH = caminho;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.JWT_EXPIRES_IN = '15m';
  contexto.after(() => {
    fs.rmSync(caminho, { force: true });
    fs.rmdirSync(pasta);
  });
  const banco = abrirBanco();
  try {
    aplicarEsquema(banco);
    popularBanco(banco, { admin: senhaAdmin, usuario: 'Usuario-Demonstracao-2026' });
  } finally {
    banco.close();
  }

  const { criarCliente } = await carregarCliente();
  let sessao;
  const api = criarCliente({
    obterSessao: () => sessao,
    enviar: (rota, opcoes) => fetch(base + rota, opcoes),
  });
  const protegida = (rota, opcoes) => api(rota, { ...opcoes, autenticada: true });
  const credenciais = { email: 'maria-interface@exemplo.test', senha: 'Senha-Demonstracao-2026' };
  const conta = await api('/api/auth/cadastro', { metodo: 'POST', corpo: { nome: 'Maria Teste', ...credenciais } });
  assert.equal(conta.papel, 'usuario');
  sessao = await api('/api/auth/login', { metodo: 'POST', corpo: credenciais });
  const [sala] = await protegida('/api/salas');
  assert.deepEqual(await protegida(`/api/salas/${sala.id}`), sala);
  assert.deepEqual(await protegida('/api/reservas'), []);
  const corpo = {
    sala_id: sala.id,
    data_reserva: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    hora_inicio: 19,
  };
  const reserva = await protegida('/api/reservas', { metodo: 'POST', corpo });
  assert.equal((await protegida(`/api/reservas/${reserva.id}`)).status, 'confirmada');
  await assert.rejects(protegida('/api/reservas', { metodo: 'POST', corpo }), { status: 409 });
  assert.equal((await protegida(`/api/reservas/${reserva.id}/cancelar`, { metodo: 'PATCH' })).status, 'cancelada');
  assert.equal((await protegida('/api/reservas')).length, 1);

  sessao = await api('/api/auth/login', {
    metodo: 'POST', corpo: { email: 'admin@reservafacil.test', senha: senhaAdmin },
  });
  const dadosSala = { nome: 'Sala de interface', localizacao: 'Anexo', capacidade: 8, ativa: 1 };
  const criada = await protegida('/api/salas', { metodo: 'POST', corpo: dadosSala });
  const alterada = await protegida(`/api/salas/${criada.id}`, {
    metodo: 'PUT', corpo: { ...dadosSala, capacidade: 12, ativa: 0 },
  });
  assert.equal(alterada.ativa, 0);
  assert.equal(alterada.capacidade, 12);
  assert.equal(await protegida(`/api/salas/${criada.id}`, { metodo: 'DELETE' }), undefined);
  await assert.rejects(protegida(`/api/salas/${sala.id}`, { metodo: 'DELETE' }), {
    status: 409, message: /histórico/,
  });
});
