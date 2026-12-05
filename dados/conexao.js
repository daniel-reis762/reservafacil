/**
 * Camada de dados: fornece conexoes SQLite para as operacoes persistentes.
 * A ativacao de chaves estrangeiras preserva os relacionamentos entre tabelas.
 */
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
require('dotenv').config({ quiet: true });

/**
 * Abre o banco local configurado para a aplicacao.
 * @param {string} [caminhoBanco] Caminho opcional para o arquivo SQLite.
 * @returns {import('better-sqlite3').Database} Conexao com chaves estrangeiras ativas.
 * @throws {Error} Se falhar a criação do diretório, a abertura do banco ou a ativação das chaves estrangeiras.
 */
function abrirBanco(caminhoBanco = process.env.DB_PATH || path.join(__dirname, 'reservafacil.db')) {
  const caminhoResolvido = path.resolve(caminhoBanco);
  fs.mkdirSync(path.dirname(caminhoResolvido), { recursive: true });
  const banco = new Database(caminhoResolvido, { timeout: 5000 });
  banco.pragma('foreign_keys = ON');
  return banco;
}

/**
 * Executa uma operação síncrona e fecha a conexão mesmo em caso de falha.
 * @template T
 * @param {(banco: import('better-sqlite3').Database) => T} operacao Operação de dados.
 * @returns {T} Resultado da operação.
 * @throws {Error} Se houver falha na abertura, na operação ou no fechamento da conexão.
 */
function comBanco(operacao) {
  const banco = abrirBanco();
  try {
    return operacao(banco);
  } finally {
    banco.close();
  }
}

module.exports = { abrirBanco, comBanco };
