/**
 * Camada de serviços para validar salas e aplicar as regras de cadastro e exclusão.
 * A validação é executada para qualquer cliente da API.
 */
const salas = require('../dados/salas');
const ErroAplicacao = require('./erro-aplicacao');

/**
 * Converte o ID decimal inteiro positivo em número seguro para consulta.
 * @param {string} id ID recebido na rota.
 * @returns {number} Identificador validado.
 * @throws {ErroAplicacao} Se o formato ou o intervalo estiver inválido.
 */
function validarId(id) {
  const numero = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;
  if (!Number.isSafeInteger(numero)) {
    throw new ErroAplicacao(400, 'ID de sala inválido.');
  }
  return numero;
}

/**
 * Normaliza e valida um campo textual de sala.
 * @param {unknown} valor Valor recebido.
 * @param {string} campo Nome do campo na mensagem de validação.
 * @returns {string} Texto sem espaços nas extremidades.
 * @throws {ErroAplicacao} Se o conteúdo for inválido.
 */
function validarTexto(valor, campo) {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  const tamanho = [...texto].length;
  if (tamanho < 2 || tamanho > 120 || texto.includes('\0')) {
    throw new ErroAplicacao(400, `${campo} deve ter entre 2 e 120 caracteres.`);
  }
  return texto;
}

/**
 * Valida os campos editáveis e aplica o padrão de atividade no cadastro.
 * @param {unknown} corpo Dados recebidos.
 * @param {number} [ativaPadrao] Valor para o cadastro sem o campo ativa.
 * @returns {{nome: string, localizacao: string, capacidade: number, ativa: number}} Dados validados.
 * @throws {ErroAplicacao} Se os dados violarem o contrato.
 */
function validarSala(corpo, ativaPadrao) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroAplicacao(400, 'Informe os dados da sala em um objeto JSON.');
  }

  const nome = validarTexto(corpo.nome, 'Nome');
  const localizacao = validarTexto(corpo.localizacao, 'Localização');
  const { capacidade, ativa = ativaPadrao } = corpo;
  if (!Number.isInteger(capacidade) || capacidade < 1 || capacidade > 300) {
    throw new ErroAplicacao(400, 'Capacidade deve ser um número inteiro entre 1 e 300.');
  }
  if (ativa !== 0 && ativa !== 1) {
    throw new ErroAplicacao(400, 'Ativa deve ser 0 ou 1.');
  }
  return { nome, localizacao, capacidade, ativa };
}

/**
 * Converte a restrição de nome único em conflito para o cliente.
 * @param {() => object|undefined} gravar Operação de inserção ou atualização.
 * @returns {object|undefined} Resultado da gravação.
 * @throws {ErroAplicacao} Se o nome estiver duplicado.
 * @throws {Error} Se ocorrer outra falha de persistência.
 */
function gravarSala(gravar) {
  try {
    return gravar();
  } catch (erro) {
    // A restrição no banco também cobre gravações concorrentes.
    if (erro.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new ErroAplicacao(409, 'Já existe uma sala com esse nome.');
    }
    throw erro;
  }
}

/**
 * Lista salas ativas e inativas.
 * @returns {object[]} Salas ordenadas por ID.
 * @throws {Error} Se houver falha de acesso ao SQLite.
 */
function listar() {
  return salas.listar();
}

/**
 * Consulta uma sala existente.
 * @param {string} id ID recebido na rota.
 * @returns {object} Sala encontrada.
 * @throws {ErroAplicacao} Se o ID for inválido ou a sala não existir.
 * @throws {Error} Se houver falha de acesso ao SQLite.
 */
function consultar(id) {
  const sala = salas.buscarPorId(validarId(id));
  if (!sala) throw new ErroAplicacao(404, 'Sala não encontrada.');
  return sala;
}

/**
 * Cadastra uma sala, ativa por padrão.
 * @param {unknown} corpo Dados recebidos.
 * @returns {object} Sala cadastrada.
 * @throws {ErroAplicacao} Se os dados forem inválidos ou o nome estiver duplicado.
 * @throws {Error} Se ocorrer outra falha de persistência.
 */
function cadastrar(corpo) {
  const sala = validarSala(corpo, 1);
  return gravarSala(() => salas.inserir(sala));
}

/**
 * Substitui todos os campos editáveis de uma sala.
 * @param {string} id ID recebido na rota.
 * @param {unknown} corpo Dados recebidos.
 * @returns {object} Sala atualizada.
 * @throws {ErroAplicacao} Se o ID ou os dados forem inválidos, a sala estiver ausente ou o nome estiver duplicado.
 * @throws {Error} Se ocorrer outra falha de persistência.
 */
function atualizar(id, corpo) {
  const numero = validarId(id);
  const dados = validarSala(corpo);
  const sala = gravarSala(() => salas.atualizar(numero, dados));
  if (!sala) throw new ErroAplicacao(404, 'Sala não encontrada.');
  return sala;
}

/**
 * Exclui uma sala somente quando ela não possui reservas registradas.
 * @param {string} id ID recebido na rota.
 * @returns {void}
 * @throws {ErroAplicacao} Se o ID for inválido, a sala estiver ausente ou houver histórico.
 * @throws {Error} Se houver falha de conexão ou na transação.
 */
function excluir(id) {
  const resultado = salas.excluirSeSemReservas(validarId(id));
  // Reservas canceladas também fazem parte do histórico que precisa ser preservado.
  if (resultado === 'comHistorico') {
    throw new ErroAplicacao(409, 'Sala com histórico de reservas não pode ser excluída.');
  }
  if (resultado === 'ausente') throw new ErroAplicacao(404, 'Sala não encontrada.');
}

module.exports = { listar, consultar, cadastrar, atualizar, excluir };
