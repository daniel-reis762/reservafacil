/**
 * Construção de elementos dinâmicos do ReservaFácil.
 * Valores da API entram no DOM exclusivamente como texto.
 */

/**
 * Atualiza uma mensagem e descarta o feedback anterior da mesma área.
 * @param {HTMLElement} alvo Região de status próxima ao controle acionado.
 * @param {string} texto Mensagem a exibir.
 * @param {string} estado Estado visual da mensagem.
 */
export function atualizarMensagem(alvo, texto, estado) {
  const grupo = alvo.dataset.feedback;
  if (texto && grupo) {
    for (const outra of alvo.ownerDocument.querySelectorAll(`[data-feedback="${grupo}"]`)) {
      if (outra !== alvo) {
        outra.textContent = '';
        delete outra.dataset.estado;
      }
    }
  }
  alvo.textContent = texto;
  alvo.dataset.estado = estado;
}

/**
 * Cria um elemento com texto literal e uma classe opcional.
 * @param {string} tag Nome do elemento HTML.
 * @param {string|number} [texto] Conteúdo textual.
 * @param {string} [classe] Classes CSS.
 * @returns {HTMLElement} Elemento desconectado do documento.
 */
export function elemento(tag, texto, classe) {
  const item = document.createElement(tag);
  if (texto !== undefined) item.textContent = texto;
  if (classe) item.className = classe;
  return item;
}

/**
 * Cria um botão e associa sua ação sem usar manipuladores inline.
 * @param {string} texto Rótulo visível.
 * @param {Function} acao Ação que recebe o botão.
 * @param {string} [estilo] Variante visual.
 * @param {string} [contexto] Nome do item para a tecnologia assistiva.
 * @returns {HTMLButtonElement} Botão pronto para inserir no DOM.
 */
export function botao(texto, acao, estilo = 'secundario', contexto) {
  const controle = elemento('button', texto, `botao pequeno ${estilo}`);
  controle.type = 'button';
  if (contexto) controle.setAttribute('aria-label', `${texto} · ${contexto}`);
  controle.addEventListener('click', () => acao(controle));
  return controle;
}

/**
 * Monta um indicador de situação com texto além da cor.
 * @param {boolean} principal Indica situação ativa ou confirmada.
 * @param {string} texto Rótulo da situação.
 * @returns {HTMLSpanElement} Indicador da situação.
 */
export function situacao(principal, texto) {
  return elemento('span', texto, principal ? 'situacao' : 'situacao neutra');
}

/**
 * Formata a data civil como recebida da API, preservando o dia no fuso do servidor.
 * @param {{data_reserva: string, hora_inicio: number}} reserva Dados da reserva.
 * @returns {string} Data e intervalo de uma hora para exibição.
 */
export function horario(reserva) {
  const data = reserva.data_reserva.split('-').reverse().join('/');
  const inicio = String(reserva.hora_inicio).padStart(2, '0');
  const fim = String(reserva.hora_inicio + 1).padStart(2, '0');
  return `${data} · ${inicio}:00–${fim}:00`;
}

/**
 * Cria a célula usada para identificar uma sala na tabela.
 * @param {string} nome Nome da sala.
 * @param {string} localizacao Localização da sala.
 * @returns {HTMLTableCellElement} Célula com nome e localização.
 */
export function celulaSala(nome, localizacao) {
  const celula = elemento('td');
  celula.append(elemento('strong', nome), elemento('small', localizacao));
  return celula;
}

/**
 * Monta uma linha do histórico administrativo com o titular identificado.
 * @param {object} reserva Reserva administrativa retornada pela API.
 * @returns {HTMLTableRowElement} Linha com sala, titular, horário e situação.
 */
export function linhaReservaAdmin(reserva) {
  const linha = elemento('tr');
  const titular = elemento('td', reserva.usuario_nome);
  titular.append(elemento('small', `Usuário #${reserva.usuario_id}`));
  const estado = elemento('td');
  const confirmada = reserva.status === 'confirmada';
  estado.append(situacao(confirmada, confirmada ? 'Confirmada' : 'Cancelada'));
  linha.append(celulaSala(reserva.sala_nome, reserva.sala_localizacao), titular, elemento('td', horario(reserva)), estado);
  return linha;
}

/**
 * Monta uma linha do relatório preservando contagens iguais a zero.
 * @param {object} sala Sala e contagens retornadas pela API.
 * @returns {HTMLTableRowElement} Linha com os totais da sala.
 */
export function linhaRelatorioSala(sala) {
  const linha = elemento('tr');
  linha.append(celulaSala(sala.sala_nome, sala.sala_localizacao), elemento('td', sala.total_reservas),
    elemento('td', sala.confirmadas), elemento('td', sala.canceladas));
  return linha;
}
