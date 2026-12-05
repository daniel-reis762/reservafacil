/**
 * Cliente HTTP do ReservaFácil para requisições públicas e autenticadas.
 * Centraliza os erros públicos da API e sinaliza a expiração de sessões.
 */

/**
 * Cria um cliente HTTP com acesso à sessão atual.
 * @param {object} [dependencias] Funções de sessão e transporte.
 * @param {Function} [dependencias.obterSessao] Retorna a sessão atual.
 * @param {Function} [dependencias.aoExpirar] Recebe a sessão recusada pelo servidor.
 * @param {typeof fetch} [dependencias.enviar] Transporte HTTP.
 * @returns {Function} Cliente assíncrono para as rotas da mesma origem.
 */
export function criarCliente({
  obterSessao = () => null, aoExpirar = () => {}, enviar = fetch,
} = {}) {
  /**
   * Envia uma requisição à API e retorna o JSON ou undefined para 204.
   * @param {string} rota Caminho da API.
   * @param {object} [opcoes] Método, corpo e exigência de autenticação.
   * @returns {Promise<unknown>} Dados retornados pela API.
   */
  return async function requisitar(rota, { metodo = 'GET', corpo, autenticada = false } = {}) {
    const headers = { Accept: 'application/json' };
    const sessao = autenticada ? obterSessao() : null;
    if (sessao) headers.Authorization = `Bearer ${sessao.token}`;
    if (corpo !== undefined) headers['Content-Type'] = 'application/json';

    let resposta;
    try {
      resposta = await enviar(rota, {
        method: metodo,
        headers,
        cache: 'no-store',
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch {
      throw new Error('Não foi possível conectar ao servidor. Tente novamente.');
    }
    if (resposta.status === 401 && autenticada) aoExpirar(sessao);
    if (resposta.status === 204) return undefined;

    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      const mensagem = resposta.status >= 500
        ? 'O servidor encontrou um erro. Tente novamente.'
        : dados?.erro || 'Não foi possível concluir a operação.';
      const erro = new Error(mensagem);
      erro.status = resposta.status;
      throw erro;
    }
    if (dados === null) throw new Error('O servidor enviou uma resposta inválida.');
    return dados;
  };
}
