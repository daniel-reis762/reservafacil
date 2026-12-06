/**
 * Camada de dados para o histórico pessoal e as transições de reservas.
 * Consultas pessoais vinculam o titular autenticado como parâmetro do SQL.
 */
const { comBanco } = require('./conexao');

/**
 * @typedef {object} Reserva
 * @property {number} id Identificador da reserva.
 * @property {number} usuario_id Identificador do titular.
 * @property {number} sala_id Identificador da sala.
 * @property {string} data_reserva Data local no formato AAAA-MM-DD.
 * @property {number} hora_inicio Hora local inteira de início.
 * @property {'confirmada'|'cancelada'} status Situação da reserva.
 * @property {string} criada_em Data e hora de criação em UTC.
 * @property {string|null} cancelada_em Data e hora de cancelamento em UTC, quando houver.
 * @property {string} sala_nome Nome atual da sala.
 * @property {string} sala_localizacao Localização atual da sala.
 */

const selecionarReservas = `
  SELECT r.id, r.usuario_id, r.sala_id, r.data_reserva, r.hora_inicio,
         r.status, r.criada_em, r.cancelada_em, s.nome AS sala_nome,
         s.localizacao AS sala_localizacao
  FROM reservas AS r
  JOIN salas AS s ON s.id = r.sala_id
`;

/**
 * Consulta o recurso no escopo do titular, inclusive após gravações na mesma conexão.
 * @param {import('better-sqlite3').Database} banco Conexão SQLite aberta.
 * @param {number} id ID validado da reserva.
 * @param {number} usuarioId Identificador do titular autenticado.
 * @returns {Reserva|undefined} Recurso pertencente ao titular, se houver.
 * @throws {Error} Se houver falha na consulta.
 */
function buscarDoUsuario(banco, id, usuarioId) {
  return banco.prepare(`${selecionarReservas} WHERE r.id = ? AND r.usuario_id = ?`).get(id, usuarioId);
}

/**
 * Lista reservas confirmadas e canceladas do titular.
 * @param {number} usuarioId Identificador do titular autenticado.
 * @returns {Reserva[]} Reservas ordenadas por data, hora e ID.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function listarPorUsuario(usuarioId) {
  return comBanco(banco => banco.prepare(`
    ${selecionarReservas}
    WHERE r.usuario_id = ?
    ORDER BY r.data_reserva, r.hora_inicio, r.id
  `).all(usuarioId));
}

/**
 * Busca uma reserva visível para o titular autenticado.
 * @param {number} id ID validado da reserva.
 * @param {number} usuarioId Identificador do titular autenticado.
 * @returns {Reserva|undefined} Recurso próprio, se houver.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function buscarPorIdEUsuario(id, usuarioId) {
  return comBanco(banco => buscarDoUsuario(banco, id, usuarioId));
}

/**
 * Insere a reserva confirmada depois de verificar sala e disponibilidade na mesma transação.
 * @param {{usuario_id: number, sala_id: number, data_reserva: string, hora_inicio: number}} dados Dados validados.
 * @returns {{reserva: Reserva}|{motivo: 'salaAusente'|'salaInativa'|'horarioOcupado'}} Resultado da criação.
 * @throws {Error} Se houver falha de persistência, inclusive violação de unicidade.
 */
function inserirSeDisponivel(dados) {
  // A transação imediata mantém a sala e a disponibilidade estáveis até a gravação.
  return comBanco(banco => banco.transaction(() => {
    const sala = banco.prepare('SELECT ativa FROM salas WHERE id = ?').get(dados.sala_id);
    if (!sala) return { motivo: 'salaAusente' };
    if (sala.ativa !== 1) return { motivo: 'salaInativa' };

    const ocupada = banco.prepare(`
      SELECT 1 FROM reservas
      WHERE sala_id = @sala_id AND data_reserva = @data_reserva
        AND hora_inicio = @hora_inicio AND status = 'confirmada'
    `).get(dados);
    if (ocupada) return { motivo: 'horarioOcupado' };

    const { lastInsertRowid } = banco.prepare(`
      INSERT INTO reservas (usuario_id, sala_id, data_reserva, hora_inicio)
      VALUES (@usuario_id, @sala_id, @data_reserva, @hora_inicio)
    `).run(dados);
    return { reserva: buscarDoUsuario(banco, lastInsertRowid, dados.usuario_id) };
  }).immediate());
}

/**
 * Cancela uma reserva confirmada e distingue repetição de ausência dentro do escopo do titular.
 * @param {number} id ID validado da reserva.
 * @param {number} usuarioId Identificador do titular autenticado.
 * @returns {{reserva: Reserva}|{motivo: 'ausente'|'jaCancelada'}} Resultado do cancelamento.
 * @throws {Error} Se houver falha de conexão ou gravação.
 */
function cancelarPorIdEUsuario(id, usuarioId) {
  return comBanco(banco => banco.transaction(() => {
    // O predicado só permite a transição uma vez e inclui a titularidade na própria escrita.
    const { changes } = banco.prepare(`
      UPDATE reservas
      SET status = 'cancelada', cancelada_em = datetime('now')
      WHERE id = ? AND usuario_id = ? AND status = 'confirmada'
    `).run(id, usuarioId);
    const reserva = buscarDoUsuario(banco, id, usuarioId);
    if (!reserva) return { motivo: 'ausente' };
    if (changes === 0) return { motivo: 'jaCancelada' };
    return { reserva };
  }).immediate());
}

module.exports = { listarPorUsuario, buscarPorIdEUsuario, inserirSeDisponivel, cancelarPorIdEUsuario };
