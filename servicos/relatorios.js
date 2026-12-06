/**
 * Serviços de leitura para as consultas administrativas de salas e reservas.
 * A camada HTTP verifica a permissão de administrador antes de invocar estas operações.
 */
const relatorios = require('../dados/relatorios');

/**
 * Obtém o histórico de reservas de todos os titulares.
 * @returns {import('../dados/relatorios').ReservaAdministrativa[]} Reservas com sala e titular.
 * @throws {Error} Propaga falhas da camada de dados ao acessar o banco ou consultar o histórico de reservas.
 */
function listarReservas() {
  return relatorios.listarReservas();
}

/**
 * Obtém o total e as contagens por situação de cada sala.
 * @returns {import('../dados/relatorios').TotaisDaSala[]} Contagens de todas as salas.
 * @throws {Error} Propaga falhas da camada de dados ao acessar o banco ou calcular as contagens por sala.
 */
function resumirSalas() {
  return relatorios.contarReservasPorSala();
}

module.exports = { listarReservas, resumirSalas };
