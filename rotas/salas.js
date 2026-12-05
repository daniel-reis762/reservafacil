/**
 * Camada HTTP para listar, consultar e gerenciar salas via REST.
 * O router delega validação e persistência ao serviço de salas.
 */
const { Router } = require('express');
const salas = require('../servicos/salas');
const { exigirAutenticacao, exigirAdministrador } = require('../middlewares/auth');

const router = Router();
router.use(exigirAutenticacao);

router.get('/', (req, res) => {
  res.json(salas.listar());
});

router.get('/:id', (req, res) => {
  res.json(salas.consultar(req.params.id));
});

// Alterações no catálogo compartilhado são restritas ao perfil administrativo.
router.post('/', exigirAdministrador, (req, res) => {
  const sala = salas.cadastrar(req.body);
  res.location(`/api/salas/${sala.id}`).status(201).json(sala);
});

router.put('/:id', exigirAdministrador, (req, res) => {
  res.json(salas.atualizar(req.params.id, req.body));
});

router.delete('/:id', exigirAdministrador, (req, res) => {
  salas.excluir(req.params.id);
  res.status(204).end();
});

module.exports = router;
