/**
 * Rotas administrativas para consultar o histórico de reservas e os totais por sala.
 * Cada endpoint verifica autenticação e papel antes de consultar o serviço.
 */
const { Router } = require('express');
const { exigirAutenticacao, exigirAdministrador } = require('../middlewares/auth');
const relatorios = require('../servicos/relatorios');

const router = Router();

router.get('/admin/reservas', exigirAutenticacao, exigirAdministrador, (req, res) => {
  res.set('Cache-Control', 'no-store').json(relatorios.listarReservas());
});

router.get('/relatorios/salas', exigirAutenticacao, exigirAdministrador, (req, res) => {
  res.set('Cache-Control', 'no-store').json(relatorios.resumirSalas());
});

module.exports = router;
