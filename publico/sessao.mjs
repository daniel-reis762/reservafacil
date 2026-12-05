/**
 * Estado de autenticação do navegador.
 * A memória mantém a aba funcional quando o armazenamento está indisponível.
 */
const chave = 'reservafacil.sessao';

/**
 * Valida a estrutura mínima do retorno de login ou da sessão recuperada.
 * @param {unknown} sessao Dados recuperados.
 * @returns {boolean} Indica se os dados permitem iniciar a interface.
 */
function valida(sessao) {
  const usuario = sessao?.usuario;
  return typeof sessao?.token === 'string' && sessao.token.length > 0
    && Number.isSafeInteger(usuario?.id) && typeof usuario.nome === 'string'
    && typeof usuario.email === 'string' && ['usuario', 'administrador'].includes(usuario.papel);
}

/**
 * Cria o estado da sessão, persistido apenas no armazenamento da aba.
 * @param {Function} [obterArmazenamento] Retorna o sessionStorage quando disponível.
 * @returns {{obter: Function, iniciar: Function, encerrar: Function}} Operações da sessão.
 */
export function criarSessao(obterArmazenamento = () => window.sessionStorage) {
  let atual = null;
  try {
    const salvo = obterArmazenamento().getItem(chave);
    if (salvo !== null) {
      const valor = JSON.parse(salvo);
      if (valida(valor)) atual = valor;
      else obterArmazenamento().removeItem(chave);
    }
  } catch {
    limparArmazenamento();
  }

  /** Remove os dados persistidos, mesmo quando o navegador bloqueia o acesso. */
  function limparArmazenamento() {
    try { obterArmazenamento().removeItem(chave); } catch { /* A sessão em memória continua disponível. */ }
  }

  return {
    obter: () => atual,

    /** @param {object} login Resposta pública do login com o token da sessão. */
    iniciar(login) {
      if (!valida(login)) throw new Error('O servidor enviou uma sessão inválida.');
      atual = login;
      try { obterArmazenamento().setItem(chave, JSON.stringify(atual)); } catch { /* Mantém o acesso nesta página. */ }
    },

    /** Encerra a sessão em memória e descarta a cópia da aba. */
    encerrar() {
      atual = null;
      limparArmazenamento();
    },
  };
}
