/**
 * Camada de serviços para validar horários e aplicar as regras de reservas pessoais.
 * A titularidade vem da autenticação e é propagada às operações de dados.
 */
const reservas = require('../dados/reservas');
const ErroAplicacao = require('./erro-aplicacao');

const camposCadastro = new Set(['sala_id', 'data_reserva', 'hora_inicio']);
const reservaAusente = 'Reserva não encontrada.';
const horarioOcupado = 'Horário já reservado para esta sala.';

/**
 * Converte o ID decimal canônico da rota para um inteiro positivo seguro.
 * @param {string} id ID recebido na rota.
 * @returns {number} Identificador validado.
 * @throws {ErroAplicacao} Se o formato ou o intervalo for inválido.
 */
function validarId(id) {
  const numero = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;
  if (!Number.isSafeInteger(numero)) throw new ErroAplicacao(400, 'ID de reserva inválido.');
  return numero;
}

/**
 * Valida o calendário gregoriano, a faixa de início e a antecedência no fuso de negócio.
 * @param {unknown} data Data recebida no corpo da requisição.
 * @param {unknown} hora Hora de início recebida no corpo da requisição.
 * @returns {void}
 * @throws {ErroAplicacao} Se a data ou a hora for inválida ou se o início não estiver no futuro.
 * @throws {RangeError} Se APP_TIMEZONE tiver um valor inválido.
 */
function validarHorario(data, hora) {
  const mensagemData = 'Data da reserva deve ser válida no formato AAAA-MM-DD.';
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data.startsWith('0000-')) {
    throw new ErroAplicacao(400, mensagemData);
  }

  // UTC é usado somente para validar o calendário sem interferência do fuso do processo.
  const dataCalendario = new Date(`${data}T00:00:00Z`);
  if (!Number.isFinite(dataCalendario.getTime()) || dataCalendario.toISOString().slice(0, 10) !== data) {
    throw new ErroAplicacao(400, mensagemData);
  }
  if (!Number.isInteger(hora) || hora < 8 || hora > 19) {
    throw new ErroAplicacao(400, 'Hora de início deve ser um número inteiro entre 8 e 19.');
  }

  const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE?.trim() || 'America/Sao_Paulo',
    calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  const { year, month, day, hour } = Object.fromEntries(
    formato.formatToParts(new Date()).map(({ type, value }) => [type, value])
  );
  const hoje = `${year.padStart(4, '0')}-${month}-${day}`;
  // Como a reserva começa em hora cheia, a hora local corrente já está no limite ou no passado.
  if (data < hoje || (data === hoje && hora <= Number(hour))) {
    throw new ErroAplicacao(400, 'O início da reserva deve estar no futuro.');
  }
}

/**
 * Lista o histórico pessoal da conta autenticada.
 * @param {number} usuarioId Identificador obtido pelo middleware de autenticação.
 * @returns {import('../dados/reservas').Reserva[]} Reservas da conta.
 * @throws {Error} Se houver falha de acesso ao SQLite.
 */
function listar(usuarioId) {
  return reservas.listarPorUsuario(usuarioId);
}

/**
 * Consulta uma reserva própria e uniformiza a rejeição para registros fora do escopo do titular.
 * @param {string} id ID recebido na rota.
 * @param {number} usuarioId Identificador obtido pelo middleware de autenticação.
 * @returns {import('../dados/reservas').Reserva} Reserva da conta.
 * @throws {ErroAplicacao} Se o ID for inválido ou a reserva estiver ausente no escopo.
 * @throws {Error} Se houver falha de acesso ao SQLite.
 */
function consultar(id, usuarioId) {
  const reserva = reservas.buscarPorIdEUsuario(validarId(id), usuarioId);
  if (!reserva) throw new ErroAplicacao(404, reservaAusente);
  return reserva;
}

/**
 * Cria uma reserva de uma hora para a conta autenticada.
 * @param {unknown} corpo Corpo recebido no cadastro.
 * @param {number} usuarioId Identificador obtido pelo middleware de autenticação.
 * @returns {import('../dados/reservas').Reserva} Reserva confirmada e persistida.
 * @throws {ErroAplicacao} Se a entrada for inválida, a sala estiver ausente ou inativa, ou o horário estiver ocupado.
 * @throws {Error} Se houver falha de configuração do fuso ou de acesso ao SQLite.
 */
function criar(corpo, usuarioId) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroAplicacao(400, 'Informe os dados da reserva em um objeto JSON.');
  }
  if (Object.keys(corpo).some(campo => !camposCadastro.has(campo))) {
    throw new ErroAplicacao(400, 'Informe apenas sala_id, data_reserva e hora_inicio.');
  }
  const { sala_id, data_reserva, hora_inicio } = corpo;
  if (!Number.isSafeInteger(sala_id) || sala_id < 1) {
    throw new ErroAplicacao(400, 'ID de sala inválido.');
  }
  validarHorario(data_reserva, hora_inicio);

  let resultado;
  try {
    resultado = reservas.inserirSeDisponivel({ usuario_id: usuarioId, sala_id, data_reserva, hora_inicio });
  } catch (erro) {
    // O índice parcial é a garantia definitiva da unicidade, inclusive entre conexões.
    if (erro.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new ErroAplicacao(409, horarioOcupado);
    throw erro;
  }
  if (resultado.motivo === 'salaAusente') throw new ErroAplicacao(404, 'Sala não encontrada.');
  if (resultado.motivo === 'salaInativa') throw new ErroAplicacao(409, 'Sala inativa.');
  if (resultado.motivo === 'horarioOcupado') throw new ErroAplicacao(409, horarioOcupado);
  return resultado.reserva;
}

/**
 * Cancela uma reserva própria e preserva seu histórico.
 * @param {string} id ID recebido na rota.
 * @param {number} usuarioId Identificador obtido pelo middleware de autenticação.
 * @returns {import('../dados/reservas').Reserva} Reserva cancelada.
 * @throws {ErroAplicacao} Se o ID for inválido, a reserva estiver ausente no escopo ou já tiver sido cancelada.
 * @throws {Error} Se houver falha de acesso ao SQLite.
 */
function cancelar(id, usuarioId) {
  const resultado = reservas.cancelarPorIdEUsuario(validarId(id), usuarioId);
  if (resultado.motivo === 'ausente') throw new ErroAplicacao(404, reservaAusente);
  if (resultado.motivo === 'jaCancelada') throw new ErroAplicacao(409, 'Reserva já cancelada.');
  return resultado.reserva;
}

module.exports = { listar, consultar, criar, cancelar };
