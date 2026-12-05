/**
 * Camada HTTP do login com proteção contra excesso de tentativas por IP.
 * O router encaminha falhas assíncronas ao tratamento centralizado.
 */
const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { entrar } = require('../servicos/auth');
const ErroAplicacao = require('../servicos/erro-aplicacao');

const limitarLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // O Express usa o IP da conexão direta. Cabeçalhos de proxy do cliente são ignorados.
  validate: { xForwardedForHeader: false },
  handler(req, res, next) {
    next(new ErroAplicacao(429, 'Muitas tentativas de login. Tente novamente mais tarde.'));
  },
});

function criarRotaAuth(interpretarJson) {
  const router = Router();
  // Contabiliza cada requisição antes de interpretar seu corpo.
  router.post('/login', limitarLogin, interpretarJson, async (req, res, next) => {
    try {
      const resultado = await entrar(req.body);
      res.set('Cache-Control', 'no-store').status(200).json(resultado);
    } catch (erro) {
      next(erro);
    }
  });
  return router;
}

module.exports = criarRotaAuth;
