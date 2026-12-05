/**
 * Camada HTTP para configurar o Express, montar as rotas e iniciar o servidor.
 * Centraliza as respostas a erros e a configuração de escuta.
 */
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const rotaHealth = require('./rotas/health');
const criarRotaAuth = require('./rotas/auth');
const rotaSalas = require('./rotas/salas');
const criarRotaReservas = require('./rotas/reservas');
const rotaRelatorios = require('./rotas/relatorios');
const ErroAplicacao = require('./servicos/erro-aplicacao');
const { abrirBanco } = require('./dados/conexao');
const { aplicarEsquema } = require('./dados/esquema');
require('dotenv').config({ quiet: true });

const app = express();
const interpretarJson = express.json({ limit: '32kb' });
app.disable('x-powered-by');
app.use(helmet());
app.use('/api/auth', criarRotaAuth(interpretarJson));
app.use('/api/reservas', criarRotaReservas(interpretarJson));
app.use(interpretarJson);
app.use(express.static(path.join(__dirname, 'publico')));
app.use('/api/health', rotaHealth);
app.use('/api/salas', rotaSalas);
app.use('/api', rotaRelatorios);

// APIs desconhecidas devolvem JSON, sem expor detalhes internos.
app.use('/api', (req, res) => {
  res.status(404).json({ erro: 'Rota nao encontrada.' });
});

// O tratamento centralizado responde com mensagens públicas para erros da API.
app.use((erro, req, res, next) => {
  if (res.headersSent) return next(erro);
  if (erro instanceof ErroAplicacao) {
    return res.status(erro.status).json({ erro: erro.message });
  }
  if (erro.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON invalido.' });
  }
  if (erro instanceof URIError && erro.status === 400) {
    return res.status(400).json({ erro: 'Parâmetro de URL inválido.' });
  }
  if (erro.status === 400) {
    return res.status(400).json({ erro: 'Corpo da requisição inválido.' });
  }
  if (erro.type === 'entity.too.large') {
    return res.status(413).json({ erro: 'O corpo da requisição excede 32 KB.' });
  }
  if (erro.type === 'charset.unsupported' || erro.type === 'encoding.unsupported') {
    return res.status(415).json({ erro: 'Codificação do corpo da requisição não suportada.' });
  }
  console.error('Erro inesperado:', erro.message);
  return res.status(500).json({ erro: 'Erro interno do servidor.' });
});

if (require.main === module) {
  const banco = abrirBanco();
  try {
    aplicarEsquema(banco);
  } finally {
    banco.close();
  }

  const porta = Number.parseInt(process.env.PORT || '3000', 10);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error('PORT deve ser um numero entre 1 e 65535.');
  }
  const host = process.env.HOST?.trim() || '127.0.0.1';
  const hostUrl = host.includes(':') ? `[${host}]` : host;
  app.listen(porta, host, () => {
    process.stdout.write(`ReservaFácil disponível em http://${hostUrl}:${porta}\n`);
  });
}

module.exports = app;
