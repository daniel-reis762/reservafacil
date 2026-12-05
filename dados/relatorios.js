/**
 * Consultas SQL para a listagem e os totais administrativos.
 * As projeções incluem apenas os campos usados para identificar reservas, salas e titulares.
 */
const { comBanco } = require('./conexao');

const situacoes = { confirmada: 'confirmada', cancelada: 'cancelada' };

/**
 * @typedef {import('./reservas').Reserva & {usuario_nome: string}} ReservaAdministrativa
 */

/**
 * @typedef {object} TotaisDaSala
 * @property {number} sala_id Identificador da sala.
 * @property {string} sala_nome Nome atual da sala.
 * @property {string} sala_localizacao Localização atual da sala.
 * @property {number} total_reservas Total de registros, inclusive cancelados.
 * @property {number} confirmadas Quantidade de reservas confirmadas.
 * @property {number} canceladas Quantidade de reservas canceladas.
 */

/**
 * Lista reservas e identifica a sala e o titular de cada registro.
 * @returns {ReservaAdministrativa[]} Histórico ordenado por data, hora e ID.
 * @throws {Error} Se houver falha na abertura ou no fechamento do banco, ou na preparação ou execução da consulta SQL.
 */
function listarReservas() {
  return comBanco(banco => banco.prepare(`
    SELECT r.id, r.usuario_id, u.nome AS usuario_nome, r.sala_id,
           s.nome AS sala_nome, s.localizacao AS sala_localizacao,
           r.data_reserva, r.hora_inicio, r.status, r.criada_em, r.cancelada_em
    FROM reservas AS r
    JOIN salas AS s ON s.id = r.sala_id
    JOIN usuarios AS u ON u.id = r.usuario_id
    WHERE r.status IN (@confirmada, @cancelada)
    ORDER BY r.data_reserva, r.hora_inicio, r.id
  `).all(situacoes));
}

/**
 * Agrupa as reservas por sala, incluindo salas sem histórico.
 * @returns {TotaisDaSala[]} Contagens agrupadas e ordenadas pelo ID da sala.
 * @throws {Error} Se houver falha na abertura ou no fechamento do banco, ou na preparação ou execução da consulta de agregação.
 */
function contarReservasPorSala() {
  // COUNT(r.id) ignora a linha sem reserva produzida pelo LEFT JOIN.
  return comBanco(banco => banco.prepare(`
    SELECT s.id AS sala_id, s.nome AS sala_nome, s.localizacao AS sala_localizacao,
           COUNT(r.id) AS total_reservas,
           COUNT(CASE WHEN r.status = @confirmada THEN 1 END) AS confirmadas,
           COUNT(CASE WHEN r.status = @cancelada THEN 1 END) AS canceladas
    FROM salas AS s
    LEFT JOIN reservas AS r ON r.sala_id = s.id
    GROUP BY s.id, s.nome, s.localizacao
    ORDER BY s.id
  `).all(situacoes));
}

module.exports = { listarReservas, contarReservasPorSala };
