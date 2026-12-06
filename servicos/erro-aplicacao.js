/**
 * Camada de serviços para representar rejeições esperadas da aplicação.
 * A mensagem é adequada para a resposta pública da API.
 */
class ErroAplicacao extends Error {
  /**
   * Registra uma rejeição que pode ser comunicada ao cliente.
   * @param {number} status Código HTTP da rejeição.
   * @param {string} mensagem Mensagem pública.
   */
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

module.exports = ErroAplicacao;
