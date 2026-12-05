/**
 * Camada de dados das salas e de suas referências em reservas.
 * Os parâmetros vinculados mantêm dados da requisição separados do SQL.
 */
const { comBanco } = require('./conexao');

/**
 * Lista as salas em ordem crescente de ID.
 * @returns {object[]} Salas com os campos do recurso.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function listar() {
  return comBanco(banco => banco.prepare(`
    SELECT id, nome, localizacao, capacidade, ativa, criado_em FROM salas ORDER BY id
  `).all());
}

/**
 * Consulta uma sala pelo identificador.
 * @param {number} id ID da sala.
 * @returns {object|undefined} Sala encontrada, se houver.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function buscarPorId(id) {
  return comBanco(banco => banco.prepare(`
    SELECT id, nome, localizacao, capacidade, ativa, criado_em FROM salas WHERE id = ?
  `).get(id));
}

/**
 * Insere uma sala e retorna os valores persistidos, inclusive os gerados pelo banco.
 * @param {{nome: string, localizacao: string, capacidade: number, ativa: number}} sala Dados validados.
 * @returns {object} Sala criada.
 * @throws {Error} Se houver falha de conexão ou gravação, inclusive por nome duplicado.
 */
function inserir(sala) {
  return comBanco(banco => banco.prepare(`
    INSERT INTO salas (nome, localizacao, capacidade, ativa)
    VALUES (@nome, @localizacao, @capacidade, @ativa)
    RETURNING id, nome, localizacao, capacidade, ativa, criado_em
  `).get(sala));
}

/**
 * Substitui os campos editáveis de uma sala.
 * @param {number} id ID da sala.
 * @param {{nome: string, localizacao: string, capacidade: number, ativa: number}} sala Dados validados.
 * @returns {object|undefined} Sala atualizada, se houver.
 * @throws {Error} Se houver falha de conexão ou gravação, inclusive por nome duplicado.
 */
function atualizar(id, sala) {
  return comBanco(banco => banco.prepare(`
    UPDATE salas SET nome = @nome, localizacao = @localizacao, capacidade = @capacidade, ativa = @ativa
    WHERE id = @id
    RETURNING id, nome, localizacao, capacidade, ativa, criado_em
  `).get({ ...sala, id }));
}

/**
 * Verifica referências e exclui a sala na mesma transação de escrita.
 * @param {number} id ID da sala.
 * @returns {'comHistorico'|'excluida'|'ausente'} Resultado da operação.
 * @throws {Error} Se houver falha de conexão ou na transação.
 */
function excluirSeSemReservas(id) {
  return comBanco(banco => {
    const excluir = banco.transaction(() => {
      const reserva = banco.prepare('SELECT 1 FROM reservas WHERE sala_id = ? LIMIT 1').get(id);
      if (reserva) return 'comHistorico';
      const resultado = banco.prepare('DELETE FROM salas WHERE id = ?').run(id);
      return resultado.changes === 1 ? 'excluida' : 'ausente';
    });
    // A transação imediata impede uma nova referência entre a consulta e a exclusão.
    return excluir.immediate();
  });
}

module.exports = { listar, buscarPorId, inserir, atualizar, excluirSeSemReservas };
