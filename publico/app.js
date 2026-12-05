/**
 * Coordenação da interface do ReservaFácil.
 * Interações usam os contratos HTTP existentes e descartam resultados de sessões encerradas.
 */
import { criarCliente } from './api.mjs';
import { criarSessao } from './sessao.mjs';
import { atualizarMensagem, botao, celulaSala, elemento, horario, linhaRelatorioSala, linhaReservaAdmin, situacao } from './telas.mjs';

const porId = id => document.getElementById(id);
const sessao = criarSessao();
const cliente = criarCliente({
  obterSessao: sessao.obter,
  aoExpirar(sessaoRecusada) {
    if (sessaoRecusada && sessaoRecusada === sessao.obter()) {
      sair('Sua sessão expirou. Entre novamente para continuar.', 'erro');
    }
  },
});
const autenticada = (rota, opcoes) => cliente(rota, { ...opcoes, autenticada: true });
const consultas = new Map();
const operacoes = new Map();
const dialogo = porId('detalhes');
const formLogin = porId('form-login');
const formCadastro = porId('form-cadastro');
const formReserva = porId('form-reserva');
const formSala = porId('form-sala');
const selecaoSala = porId('reserva-sala');
const confirmarReserva = porId('confirmar-reserva');
const relatorios = [
  {
    id: 'reservas-admin', rota: '/api/admin/reservas', linha: linhaReservaAdmin,
    rotulo: 'histórico geral', vazio: 'Nenhuma reserva foi registrada.',
  },
  {
    id: 'relatorio-salas', rota: '/api/relatorios/salas', linha: linhaRelatorioSala,
    rotulo: 'totais por sala', vazio: 'Nenhuma sala foi cadastrada.',
  },
];

let salaEmEdicao = null;
let abriuDetalhes = null;

/**
 * Atualiza uma região de feedback acessível.
 * @param {string} id Identificador da região.
 * @param {string} [texto] Mensagem a exibir.
 * @param {string} [estado] Estado visual da interface.
 */
function informar(id, texto = '', estado = '') {
  atualizarMensagem(porId(id), texto, estado);
}

/**
 * Executa a operação uma vez e restaura o botão após sucesso ou erro.
 * @param {string} chave Identificador do fluxo em andamento.
 * @param {HTMLButtonElement} controle Botão que disparou a operação.
 * @param {string} destino Região de feedback.
 * @param {string} carregando Mensagem de processamento.
 * @param {Function} tarefa Operação assíncrona que recebe um teste de sessão atual.
 */
async function executar(chave, controle, destino, carregando, tarefa) {
  if (operacoes.has(chave) || controle.disabled) return;
  const origem = sessao.obter();
  const operacao = { controle };
  const atual = () => operacoes.get(chave) === operacao && sessao.obter() === origem;
  operacoes.set(chave, operacao);
  controle.disabled = true;
  informar(destino, carregando, 'carregando');
  try {
    await tarefa(atual);
  } catch (erro) {
    if (atual()) informar(destino, erro.message, 'erro');
  } finally {
    if (operacoes.get(chave) === operacao) liberarOperacao(chave);
  }
}

/**
 * Libera o botão e descarta a operação para que resultados atrasados sejam ignorados.
 * @param {string} chave Identificador do fluxo.
 */
function liberarOperacao(chave) {
  const operacao = operacoes.get(chave);
  if (!operacao) return;
  const { controle } = operacao;
  controle.disabled = controle === confirmarReserva && selecaoSala.disabled;
  operacoes.delete(chave);
}

/**
 * Troca o formulário de acesso visível e, quando solicitado, posiciona o foco.
 * @param {boolean} cadastro Mostra a criação de conta.
 * @param {boolean} [focar] Move o foco ao primeiro campo.
 */
function mostrarAcesso(cadastro, focar = true) {
  formCadastro.hidden = !cadastro;
  formLogin.hidden = cadastro;
  if (focar) porId(cadastro ? 'cadastro-nome' : 'login-email').focus();
}

/**
 * Exibe o painel conforme o papel do perfil retornado pelo servidor.
 * @param {boolean} [focar] Move o foco para o título após o login.
 */
function abrirPainel(focar = false) {
  const { usuario } = sessao.obter();
  const administrador = usuario.papel === 'administrador';
  porId('perfil').textContent = administrador ? `${usuario.nome} · Administrador` : usuario.nome;
  porId('acesso').hidden = true;
  for (const id of ['conta', 'navegacao', 'painel']) porId(id).hidden = false;
  porId('gestao').hidden = !administrador;
  porId('link-gestao').hidden = !administrador;
  porId('relatorios').hidden = !administrador;
  porId('link-relatorios').hidden = !administrador;
  if (focar) porId('titulo-painel').focus();
  carregarSalas();
  carregarReservas();
  if (administrador) {
    for (const relatorio of relatorios) carregarRelatorio(relatorio);
  }
}

/**
 * Esvazia a interface autenticada e retorna ao login.
 * @param {string} mensagem Informação sobre a sessão encerrada.
 * @param {string} [estado] Estado visual da mensagem.
 */
function sair(mensagem, estado = 'sucesso') {
  sessao.encerrar();
  consultas.clear();
  for (const chave of operacoes.keys()) liberarOperacao(chave);
  abriuDetalhes = null;
  if (dialogo.open) dialogo.close();
  for (const id of ['conta', 'navegacao', 'painel', 'gestao', 'link-gestao', 'relatorios', 'link-relatorios']) porId(id).hidden = true;
  for (const id of ['perfil', 'dados-detalhes', 'estado-detalhes', 'estado-salas', 'estado-reservas',
    'estado-gestao', 'estado-form-reserva', 'estado-acao-reserva', 'estado-form-sala', 'estado-acao-sala']) {
    porId(id).textContent = '';
  }
  renderizarSalas([]);
  renderizarReservas([]);
  for (const { id } of relatorios) {
    porId(`linhas-${id}`).replaceChildren();
    porId(`tabela-${id}`).hidden = true;
    porId(`atualizar-${id}`).disabled = false;
    informar(`estado-${id}`);
  }
  formReserva.reset();
  formLogin.reset();
  formCadastro.reset();
  editarSala(null);
  porId('atualizar-salas').disabled = false;
  porId('atualizar-reservas').disabled = false;
  porId('acesso').hidden = false;
  mostrarAcesso(false);
  informar('estado-acesso', mensagem, estado);
}

/**
 * Consulta e exibe uma lista, ignorando respostas substituídas ou fora da sessão atual.
 * @param {object} lista Configuração de rota, mensagens e renderização.
 */
async function carregarLista({ rota, controle, destinos, renderizar, rotulo, vazio }) {
  const origem = sessao.obter();
  if (!origem) return;
  const pedido = {};
  consultas.set(rota, pedido);
  const atual = () => consultas.get(rota) === pedido && sessao.obter() === origem;
  controle.disabled = true;
  for (const destino of destinos) informar(destino, `Carregando ${rotulo}…`, 'carregando');
  try {
    const dados = await autenticada(rota);
    if (!atual()) return;
    renderizar(dados);
    for (const destino of destinos) informar(destino, dados.length ? '' : vazio, dados.length ? 'sucesso' : 'vazio');
  } catch (erro) {
    if (!atual()) return;
    renderizar([]);
    for (const destino of destinos) informar(destino, erro.message, 'erro');
  } finally {
    if (atual()) {
      consultas.delete(rota);
      controle.disabled = false;
    }
  }
}

/** Atualiza os cartões, a seleção de reservas e a tabela de gestão. */
function carregarSalas() {
  return carregarLista({
    rota: '/api/salas', controle: porId('atualizar-salas'), destinos: ['estado-salas', 'estado-gestao'],
    renderizar: renderizarSalas, rotulo: 'salas', vazio: 'Nenhuma sala foi cadastrada.',
  });
}

/** Atualiza a listagem pessoal de reservas. */
function carregarReservas() {
  return carregarLista({
    rota: '/api/reservas', controle: porId('atualizar-reservas'), destinos: ['estado-reservas'],
    renderizar: renderizarReservas, rotulo: 'reservas', vazio: 'Você ainda não tem reservas.',
  });
}

/**
 * Busca um relatório e renderiza os dados com a mesma gestão de estados das listas.
 * @param {object} relatorio Configuração do endpoint e da tabela administrativa.
 */
function carregarRelatorio({ id, rota, linha, rotulo, vazio }) {
  if (sessao.obter()?.usuario.papel !== 'administrador') return;
  return carregarLista({
    rota, controle: porId(`atualizar-${id}`), destinos: [`estado-${id}`], rotulo, vazio,
    renderizar(registros) {
      const fragmento = document.createDocumentFragment();
      for (const registro of registros) fragmento.append(linha(registro));
      porId(`linhas-${id}`).replaceChildren(fragmento);
      porId(`tabela-${id}`).hidden = registros.length === 0;
    },
  });
}

/**
 * Monta o catálogo e mantém a seleção de sala ativa se ela continuar válida.
 * @param {object[]} salas Salas da API.
 */
function renderizarSalas(salas) {
  const administrador = sessao.obter()?.usuario.papel === 'administrador';
  const ativas = salas.filter(sala => sala.ativa === 1);
  const selecionada = selecaoSala.value;
  selecaoSala.replaceChildren(new Option(ativas.length ? 'Selecione uma sala ativa' : 'Nenhuma sala ativa', ''),
    ...ativas.map(sala => new Option(sala.nome, sala.id)));
  selecaoSala.value = ativas.some(sala => String(sala.id) === selecionada) ? selecionada : '';
  selecaoSala.disabled = ativas.length === 0;
  confirmarReserva.disabled = selecaoSala.disabled || operacoes.get('reservas')?.controle === confirmarReserva;

  porId('lista-salas').replaceChildren(...salas.map(sala => {
    const ativa = sala.ativa === 1;
    const cartao = elemento('li', undefined, 'painel sala');
    const topo = elemento('div', undefined, 'sala-topo');
    topo.append(elemento('h3', sala.nome), situacao(ativa, ativa ? 'Ativa' : 'Inativa'));
    const acoes = elemento('div', undefined, 'acoes');
    acoes.append(botao('Detalhes', controle => consultarSala(sala.id, controle), 'secundario', sala.nome));
    if (ativa) {
      acoes.append(botao('Reservar', () => {
        if (Array.from(selecaoSala.options).some(opcao => opcao.value === String(sala.id))) {
          selecaoSala.value = String(sala.id);
          porId('reserva-data').focus();
        }
      }, 'primario', sala.nome));
    }
    cartao.append(topo, elemento('p', sala.localizacao), elemento('p', `Capacidade: ${sala.capacidade} pessoas`), acoes);
    return cartao;
  }));

  porId('tabela-gestao').hidden = !administrador || salas.length === 0;
  porId('linhas-gestao').replaceChildren(...(administrador ? salas.map(linhaGestao) : []));
}

/**
 * Monta a linha de uma sala para uso administrativo.
 * @param {object} sala Sala retornada pela API.
 * @returns {HTMLTableRowElement} Linha com as ações permitidas.
 */
function linhaGestao(sala) {
  const linha = elemento('tr');
  const estado = elemento('td');
  estado.append(situacao(sala.ativa === 1, sala.ativa === 1 ? 'Ativa' : 'Inativa'));
  const acoes = elemento('td');
  const grupo = elemento('div', undefined, 'acoes');
  grupo.append(botao('Editar', () => editarSala(sala), 'secundario', sala.nome),
    botao('Excluir', controle => excluirSala(sala, controle), 'perigo', sala.nome));
  acoes.append(grupo);
  linha.append(celulaSala(sala.nome, sala.localizacao), elemento('td', sala.capacidade), estado, acoes);
  return linha;
}

/**
 * Monta a tabela de reservas, com cancelamento apenas para registros confirmados.
 * @param {object[]} reservas Reservas do titular.
 */
function renderizarReservas(reservas) {
  porId('tabela-reservas').hidden = reservas.length === 0;
  porId('linhas-reservas').replaceChildren(...reservas.map(reserva => {
    const confirmada = reserva.status === 'confirmada';
    const contexto = `${reserva.sala_nome}, ${horario(reserva)}`;
    const linha = elemento('tr');
    const estado = elemento('td');
    estado.append(situacao(confirmada, confirmada ? 'Confirmada' : 'Cancelada'));
    const acoes = elemento('td');
    const grupo = elemento('div', undefined, 'acoes');
    grupo.append(botao('Detalhes', controle => consultarReserva(reserva.id, controle), 'secundario', contexto));
    if (confirmada) grupo.append(botao('Cancelar', controle => cancelarReserva(reserva, controle), 'perigo', contexto));
    acoes.append(grupo);
    linha.append(celulaSala(reserva.sala_nome, reserva.sala_localizacao), elemento('td', horario(reserva)), estado, acoes);
    return linha;
  }));
}

/**
 * Mostra detalhes reais de um registro em um diálogo nativo e restaura o botão.
 * @param {string} rota Caminho de consulta.
 * @param {string} titulo Título e tipo consultado.
 * @param {HTMLButtonElement} controle Botão que abriu o diálogo.
 * @param {Function} formatar Produz os pares de rótulo e valor.
 */
async function consultarDetalhes(rota, titulo, controle, formatar) {
  if (dialogo.open) return;
  liberarOperacao('detalhar');
  abriuDetalhes = controle;
  porId('titulo-detalhes').textContent = titulo;
  porId('dados-detalhes').replaceChildren();
  dialogo.showModal();
  await executar('detalhar', controle, 'estado-detalhes', 'Carregando detalhes…', async atual => {
    const dados = await autenticada(rota);
    if (!atual()) return;
    const pares = formatar(dados);
    porId('dados-detalhes').replaceChildren(...pares.flatMap(([rotulo, valor]) =>
      [elemento('dt', rotulo), elemento('dd', valor)]));
    informar('estado-detalhes', pares.length ? '' : 'Nenhum detalhe encontrado.', pares.length ? 'sucesso' : 'vazio');
  });
}

/** @param {number} id ID da sala. @param {HTMLButtonElement} controle Botão de detalhes. */
function consultarSala(id, controle) {
  return consultarDetalhes(`/api/salas/${id}`, 'Detalhes da sala', controle, sala => [
    ['Nome', sala.nome], ['Localização', sala.localizacao], ['Capacidade', sala.capacidade],
    ['Situação', sala.ativa === 1 ? 'Ativa' : 'Inativa'],
  ]);
}

/** @param {number} id ID da reserva. @param {HTMLButtonElement} controle Botão de detalhes. */
function consultarReserva(id, controle) {
  return consultarDetalhes(`/api/reservas/${id}`, 'Detalhes da reserva', controle, reserva => [
    ['Sala', reserva.sala_nome], ['Localização', reserva.sala_localizacao],
    ['Data e horário', horario(reserva)], ['Situação', reserva.status === 'confirmada' ? 'Confirmada' : 'Cancelada'],
  ]);
}

/**
 * Preenche o formulário administrativo ou volta ao modo de cadastro.
 * @param {object|null} sala Sala selecionada para edição.
 * @param {boolean} [restaurar] Permite limpar após salvar ou excluir.
 */
function editarSala(sala, restaurar = false) {
  if (!restaurar && operacoes.has('salas')) return;
  salaEmEdicao = sala?.id ?? null;
  formSala.reset();
  if (sala) {
    for (const campo of ['nome', 'localizacao', 'capacidade', 'ativa']) {
      formSala.elements.namedItem(campo).value = sala[campo];
    }
    porId('sala-nome').focus();
  }
  porId('titulo-form-sala').textContent = sala ? 'Editar sala' : 'Cadastrar sala';
  porId('salvar-sala').textContent = sala ? 'Salvar alterações' : 'Cadastrar sala';
  porId('limpar-sala').hidden = !sala;
  informar('estado-form-sala');
}

/**
 * Confirma a exclusão e sincroniza o catálogo com o servidor.
 * @param {object} sala Sala a excluir.
 * @param {HTMLButtonElement} controle Botão da ação.
 */
function excluirSala(sala, controle) {
  if (operacoes.has('salas') || !window.confirm(`Excluir a sala “${sala.nome}”?`)) return;
  return executar('salas', controle, 'estado-acao-sala', 'Excluindo sala…', async atual => {
    await autenticada(`/api/salas/${sala.id}`, { metodo: 'DELETE' });
    if (!atual()) return;
    if (salaEmEdicao === sala.id) editarSala(null, true);
    informar('estado-acao-sala', 'Sala excluída.', 'sucesso');
    await carregarSalas();
    if (atual() && document.activeElement === document.body) porId('estado-acao-sala').focus();
  });
}

/**
 * Confirma o cancelamento e atualiza a tabela pessoal.
 * @param {object} reserva Reserva a cancelar.
 * @param {HTMLButtonElement} controle Botão da ação.
 */
function cancelarReserva(reserva, controle) {
  if (operacoes.has('reservas') || !window.confirm(`Cancelar a reserva de “${reserva.sala_nome}” em ${horario(reserva)}?`)) return;
  return executar('reservas', controle, 'estado-acao-reserva', 'Cancelando reserva…', async atual => {
    await autenticada(`/api/reservas/${reserva.id}/cancelar`, { metodo: 'PATCH' });
    if (!atual()) return;
    informar('estado-acao-reserva', 'Reserva cancelada.', 'sucesso');
    await carregarReservas();
    if (atual() && document.activeElement === document.body) porId('estado-acao-reserva').focus();
  });
}

/**
 * Liga um formulário a uma ação assíncrona com proteção contra envio repetido.
 * @param {HTMLFormElement} form Formulário HTML.
 * @param {string} chave Identificador da operação.
 * @param {string} destino Região onde a mensagem será exibida.
 * @param {string} carregando Mensagem de processamento.
 * @param {Function} tarefa Recebe os campos e a checagem da sessão.
 */
function vincularFormulario(form, chave, destino, carregando, tarefa) {
  const controle = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', evento => {
    evento.preventDefault();
    executar(chave, controle, destino, carregando, atual => tarefa(Object.fromEntries(new FormData(form)), atual));
  });
}

// O navegador bloqueia o submit de campos inválidos antes de disparar o envio.
for (const [form, chave, destino] of [
  [formReserva, 'reservas', 'estado-form-reserva'],
  [formSala, 'salas', 'estado-form-sala'],
]) {
  form.addEventListener('invalid', () => {
    if (!operacoes.has(chave)) informar(destino, 'Revise os campos indicados e tente novamente.', 'erro');
  }, true);
}

vincularFormulario(formLogin, 'acesso', 'estado-acesso', 'Entrando…', async (dados, atual) => {
  const login = await cliente('/api/auth/login', { metodo: 'POST', corpo: dados });
  if (!atual()) return;
  sessao.iniciar(login);
  formLogin.reset();
  informar('estado-acesso');
  abrirPainel(true);
});

vincularFormulario(formCadastro, 'acesso', 'estado-acesso', 'Criando conta…', async (dados, atual) => {
  const usuario = await cliente('/api/auth/cadastro', { metodo: 'POST', corpo: dados });
  if (!atual()) return;
  formCadastro.reset();
  porId('login-email').value = usuario.email;
  mostrarAcesso(false, false);
  porId('login-senha').focus();
  informar('estado-acesso', 'Conta criada. Entre com a senha que você cadastrou.', 'sucesso');
});

vincularFormulario(formReserva, 'reservas', 'estado-form-reserva', 'Confirmando reserva…', async (dados, atual) => {
  const corpo = { sala_id: Number(dados.sala_id), data_reserva: dados.data_reserva, hora_inicio: Number(dados.hora_inicio) };
  await autenticada('/api/reservas', { metodo: 'POST', corpo });
  if (!atual()) return;
  formReserva.reset();
  informar('estado-form-reserva', 'Reserva confirmada.', 'sucesso');
  await carregarReservas();
});

vincularFormulario(formSala, 'salas', 'estado-form-sala', 'Salvando sala…', async (dados, atual) => {
  const id = salaEmEdicao;
  const corpo = { ...dados, capacidade: Number(dados.capacidade), ativa: Number(dados.ativa) };
  await autenticada(id ? `/api/salas/${id}` : '/api/salas', { metodo: id ? 'PUT' : 'POST', corpo });
  if (!atual()) return;
  editarSala(null, true);
  informar('estado-form-sala', id ? 'Sala atualizada.' : 'Sala cadastrada.', 'sucesso');
  await carregarSalas();
});

for (const [id, cadastro] of [['abrir-cadastro', true], ['abrir-login', false]]) {
  porId(id).addEventListener('click', () => {
    if (operacoes.has('acesso')) return;
    formLogin.reset();
    formCadastro.reset();
    informar('estado-acesso');
    mostrarAcesso(cadastro);
  });
}
porId('sair').addEventListener('click', () => sair('Você saiu da sua conta.'));
porId('atualizar-salas').addEventListener('click', carregarSalas);
porId('atualizar-reservas').addEventListener('click', carregarReservas);
for (const relatorio of relatorios) {
  porId(`atualizar-${relatorio.id}`).addEventListener('click', () => carregarRelatorio(relatorio));
}
porId('limpar-sala').addEventListener('click', () => editarSala(null));
dialogo.addEventListener('close', () => {
  if (dialogo.open) return;
  liberarOperacao('detalhar');
  if (abriuDetalhes?.isConnected && sessao.obter()) abriuDetalhes.focus();
  abriuDetalhes = null;
});

for (let hora = 8; hora <= 19; hora++) {
  porId('reserva-hora').add(new Option(`${String(hora).padStart(2, '0')}:00`, hora));
}
if (sessao.obter()) abrirPainel();

// A navegação pode quebrar em várias linhas em telas estreitas.
const cabecalho = document.querySelector('.cabecalho');
new ResizeObserver(([entrada]) => {
  const altura = entrada.target.offsetHeight;
  document.documentElement.style.setProperty('--altura-cabecalho', `${altura}px`);
}).observe(cabecalho);
