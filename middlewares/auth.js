/**
 * Camada HTTP para autenticar requisições e restringir operações administrativas.
 * O acesso usa a identidade verificada pelo serviço de autenticação.
 */
const { identificar } = require('../servicos/auth');
const ErroAplicacao = require('../servicos/erro-aplicacao');

function exigirAutenticacao(req, res, next) {
  const cabecalho = req.get('Authorization');
  if (!cabecalho) throw new ErroAplicacao(401, 'Autenticação necessária.');
  const partes = /^Bearer\s+(\S+)$/i.exec(cabecalho);
  if (!partes) throw new ErroAplicacao(401, 'Token inválido ou expirado.');

  req.usuario = identificar(partes[1]);
  next();
}

function exigirAdministrador(req, res, next) {
  if (req.usuario?.papel !== 'administrador') {
    throw new ErroAplicacao(403, 'Acesso restrito a administradores.');
  }
  next();
}

module.exports = { exigirAutenticacao, exigirAdministrador };
