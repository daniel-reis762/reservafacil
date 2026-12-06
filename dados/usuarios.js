/**
 * Camada de dados para cadastrar contas e apoiar login e autorização.
 * A inserção retorna apenas os campos públicos da nova conta.
 */
const { comBanco } = require('./conexao');
const emailAscii = /^[\x20-\x7e]+$/;

/**
 * Registra uma comparação Unicode para variantes que escapam ao NOCASE do SQLite.
 * @param {import('better-sqlite3').Database} banco Conexão exclusiva da operação.
 * @param {string} email E-mail procurado.
 * @returns {void} Registra a função SQL na conexão recebida.
 * @throws {Error} Se falhar a preparação da expressão de comparação ou o registro da função no SQLite.
 */
function registrarComparacaoEmail(banco, email) {
  const literal = email.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const equivalente = new RegExp(`^${literal}(?![\\s\\S])`, 'iu');
  const ascii = emailAscii.test(email);
  banco.function('email_equivalente', { deterministic: true }, cadastrado => {
    // Para dois endereços ASCII, a restrição UNIQUE e a consulta indexada bastam.
    if (ascii && emailAscii.test(cadastrado)) return 0;
    return Number(equivalente.test(cadastrado.toLowerCase()));
  });
}

/**
 * Insere uma conta de papel fixo e consulta seus dados públicos na mesma instrução.
 * @param {{nome: string, email: string, senhaHash: string}} dados Conta validada com hash bcrypt.
 * @returns {{id: number, nome: string, email: string, papel: string}|undefined} Conta criada ou ausência em caso de conflito de e-mail.
 * @throws {Error} Se houver outra falha de conexão ou inserção.
 */
function inserirUsuario({ nome, email, senhaHash }) {
  return comBanco(banco => {
    registrarComparacaoEmail(banco, email);
    return banco.prepare(`
      INSERT INTO usuarios (nome, email, senha_hash, papel)
      SELECT ?, ?, ?, 'usuario'
      WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE email_equivalente(email))
      ON CONFLICT(email) DO NOTHING
      RETURNING id, nome, email, papel
    `).get(nome, email, senhaHash);
  });
}

/**
 * Recupera a conta e o hash bcrypt para verificar as credenciais.
 * @param {string} email E-mail validado.
 * @returns {object|undefined} Conta com hash, se encontrada.
 * @throws {Error} Se houver falha de conexão ou consulta.
 */
function buscarPorEmail(email) {
  return comBanco(banco => {
    const conta = banco.prepare(`
      SELECT id, nome, email, papel, senha_hash FROM usuarios WHERE email = ?
    `).get(email);
    if (conta) return conta;

    registrarComparacaoEmail(banco, email);
    return banco.prepare(`
      SELECT id, nome, email, papel, senha_hash FROM usuarios
      WHERE email_equivalente(email)
      ORDER BY id
      LIMIT 1
    `).get();
  });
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

module.exports = { inserirUsuario, buscarPorEmail, buscarPorId };
