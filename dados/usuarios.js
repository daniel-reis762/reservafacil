/**
 * Camada de dados das contas usadas no login e na autorização.
 * Cada consulta recupera somente os campos necessários à operação.
 */
const { comBanco } = require('./conexao');

/**
 * Recupera a conta e o hash bcrypt para verificar as credenciais.
 * @param {string} email E-mail validado.
 * @returns {object|undefined} Conta com hash, se encontrada.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function buscarPorEmail(email) {
  return comBanco(banco => banco.prepare(`
    SELECT id, nome, email, papel, senha_hash FROM usuarios WHERE email = ?
  `).get(email));
}

/**
 * Recupera a identidade e o papel atual da conta.
 * @param {number} id ID do usuário.
 * @returns {object|undefined} Dados públicos da conta, se encontrada.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function buscarPorId(id) {
  return comBanco(banco => banco.prepare(`
    SELECT id, nome, email, papel FROM usuarios WHERE id = ?
  `).get(id));
}

module.exports = { buscarPorEmail, buscarPorId };
