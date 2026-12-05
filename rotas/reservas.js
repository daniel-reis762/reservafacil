/**
 * Camada HTTP das reservas pessoais.
 * O router encaminha ao serviço a identidade verificada pelo middleware JWT.
 */
const { Router } = require('express');
const { exigirAutenticacao } = require('../middlewares/auth');
const reservas = require('../servicos/reservas');

function criarRotaReservas(interpretarJson) {
  const router = Router();
  router.use(exigirAutenticacao, interpretarJson);

  router.get('/', (req, res) => {
    res.json(reservas.listar(req.usuario.id));
  });

  router.get('/:id', (req, res) => {
    res.json(reservas.consultar(req.params.id, req.usuario.id));
  });

  router.post('/', (req, res) => {
    const reserva = reservas.criar(req.body, req.usuario.id);
    res.location(`/api/reservas/${reserva.id}`).status(201).json(reserva);
  });

  router.patch('/:id/cancelar', (req, res) => {
    res.json(reservas.cancelar(req.params.id, req.usuario.id));
  });

  return router;
}

module.exports = criarRotaReservas;
