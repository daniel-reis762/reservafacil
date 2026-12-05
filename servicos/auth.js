/**
 * Camada de serviços para cadastrar contas, validar credenciais e identificar titulares de JWT.
 * O papel usado na autorização vem da conta atual no SQLite.
 */
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const usuarios = require('../dados/usuarios');
const ErroAplicacao = require('./erro-aplicacao');

// Hash fictício no mesmo custo do seed para comparar senhas de contas ausentes.
const hashFicticio = '$2b$12$Z4HxyPC4wiHhSS8YbtAvYuj0jIr9bSYC3rZAlMFwa7Q0K560beVcC';
const algoritmo = 'HS256';
const segundosPorUnidade = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
const formatoEmailLogin = /^[^\s@\x00-\x1F\x7F]+@[^\s@\x00-\x1F\x7F.]+(?:\.[^\s@\x00-\x1F\x7F.]+)+$/;
const parteLocalEmail = /^[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+)*$/u;
const rotuloDominio = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?$/u;
const camposCadastro = new Set(['nome', 'email', 'senha']);

/**
 * Valida os dados e cria uma conta pública com senha protegida por bcrypt.
 * @param {unknown} corpo Objeto JSON recebido no cadastro.
 * @returns {Promise<{id: number, nome: string, email: string, papel: string}>} Dados públicos da conta criada.
 * @throws {ErroAplicacao} Se os dados forem inválidos ou o e-mail já existir.
 * @throws {Error} Se houver falha ao gerar o hash ou gravar a conta.
 */
async function cadastrar(corpo) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroAplicacao(400, 'Envie um objeto JSON com nome, e-mail e senha.');
  }
  if (Object.keys(corpo).some(campo => !camposCadastro.has(campo))) {
    throw new ErroAplicacao(400, 'O cadastro aceita apenas os campos nome, email e senha.');
  }

  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
  const tamanhoNome = [...nome].length;
  if (tamanhoNome < 2 || tamanhoNome > 120 || nome.includes('\0') || !nome.isWellFormed()) {
    throw new ErroAplicacao(400, 'Informe um nome válido de 2 a 120 caracteres.');
  }

  const emailInformado = typeof corpo.email === 'string' ? corpo.email.trim() : '';
  const email = emailInformado.toLowerCase();
  const [parteLocal, dominio] = email.split('@');
  if (emailInformado.length > 254 || email.length > 254 || !formatoEmailLogin.test(email)
    || !parteLocalEmail.test(parteLocal) || Buffer.byteLength(parteLocal, 'utf8') > 64
    || !dominio.split('.').every(rotulo => rotuloDominio.test(rotulo))) {
    throw new ErroAplicacao(400, 'Informe um e-mail válido de até 254 caracteres.');
  }

  const { senha } = corpo;
  if (typeof senha !== 'string' || !senha.isWellFormed() || Buffer.byteLength(senha, 'utf8') > 72 || [...senha].length < 12) {
    throw new ErroAplicacao(400, 'Informe uma senha com ao menos 12 caracteres e até 72 bytes em UTF-8.');
  }

  const senhaHash = await bcrypt.hash(senha, 12);
  const usuario = usuarios.inserirUsuario({ nome, email, senhaHash });
  if (!usuario) throw new ErroAplicacao(409, 'E-mail já cadastrado.');
  return usuario;
}

/**
 * Valida a representação e rejeita padrões triviais na chave JWT.
 * @returns {string} Valor original usado para assinar e verificar tokens.
 * @throws {Error} Se a chave estiver ausente, malformada, curta ou previsível.
 */
function obterSegredo() {
  const segredo = process.env.JWT_SECRET ?? '';
  const mensagem = 'JWT_SECRET deve conter pelo menos 32 bytes aleatórios em hexadecimal, Base64 ou Base64URL.';
  let bytes;

  if (/^[0-9a-f]+$/i.test(segredo)) {
    if (segredo.length % 2 !== 0) throw new Error(mensagem);
    bytes = Buffer.from(segredo, 'hex');
  } else {
    bytes = Buffer.from(segredo, 'base64');
    const base64 = bytes.toString('base64');
    if (segredo !== base64 && segredo !== base64.replace(/=+$/, '') && segredo !== bytes.toString('base64url')) {
      throw new Error(mensagem);
    }
  }

  if (bytes.length < 32 || new Set(bytes).size < 16) throw new Error(mensagem);
  // Estes testes descartam padrões evidentes. A aleatoriedade vem do gerador criptográfico.
  const passo = bytes[1] - bytes[0];
  const sequencial = bytes.every((byte, indice) => byte === ((bytes[0] + indice * passo) & 255));
  if (sequencial || bytes.indexOf(bytes.subarray(0, 16), 1) !== -1) throw new Error(mensagem);

  // A decodificação serve à validação. O texto original preserva a assinatura de chaves existentes.
  return segredo;
}

/**
 * Interpreta o prazo configurado em segundos, com unidades opcionais.
 * @returns {number} Validade em segundos.
 * @throws {Error} Se a duração estiver ausente, inválida ou fora do intervalo seguro.
 */
function obterExpiracao() {
  const partes = /^([1-9][0-9]*)([smhdw])?$/.exec(process.env.JWT_EXPIRES_IN?.trim() ?? '');
  if (!partes) throw new Error('JWT_EXPIRES_IN deve ser uma duração positiva.');
  const prazo = Number(partes[1]) * segundosPorUnidade[partes[2] ?? 's'];
  if (!Number.isSafeInteger(prazo + Math.floor(Date.now() / 1000))) {
    throw new Error('JWT_EXPIRES_IN excede o intervalo seguro.');
  }
  return prazo;
}

/**
 * Valida credenciais, compara o hash bcrypt e emite um token para a conta.
 * @param {unknown} corpo Dados recebidos no login.
 * @returns {Promise<{token: string, usuario: object}>} Token e dados públicos da conta.
 * @throws {ErroAplicacao} Se os dados forem inválidos ou a autenticação falhar.
 * @throws {Error} Se a configuração JWT for inválida ou houver falha de consulta, comparação ou assinatura.
 */
async function entrar(corpo) {
  const email = typeof corpo?.email === 'string' ? corpo.email.trim() : '';
  const senha = corpo?.senha;
  if (email.length > 254 || !formatoEmailLogin.test(email)
    || typeof senha !== 'string' || senha.length === 0 || Buffer.byteLength(senha, 'utf8') > 72) {
    throw new ErroAplicacao(400, 'Informe um e-mail e uma senha válidos.');
  }

  const segredo = obterSegredo();
  const prazo = obterExpiracao();
  const conta = usuarios.buscarPorEmail(email);
  const confere = await bcrypt.compare(senha, conta?.senha_hash ?? hashFicticio);
  if (!conta || !confere) throw new ErroAplicacao(401, 'E-mail ou senha inválidos.');

  const { id, nome, papel, email: emailDaConta } = conta;
  const token = jwt.sign({}, segredo, { algorithm: algoritmo, subject: String(id), expiresIn: prazo });
  return { token, usuario: { id, nome, email: emailDaConta, papel } };
}

/**
 * Verifica a assinatura e consulta a conta vinculada ao token.
 * @param {string} token JWT apresentado pelo cliente.
 * @returns {object} Identidade e papel atuais.
 * @throws {ErroAplicacao} Se o token estiver inválido ou expirado, ou a conta estiver ausente.
 * @throws {Error} Se houver falha de configuração ou acesso ao banco.
 */
function identificar(token) {
  const segredo = obterSegredo();
  const mensagem = 'Token inválido ou expirado.';
  let claims;
  try {
    claims = jwt.verify(token, segredo, { algorithms: [algoritmo] });
  } catch (erro) {
    if (erro instanceof jwt.JsonWebTokenError) throw new ErroAplicacao(401, mensagem);
    throw erro;
  }

  if (typeof claims?.sub !== 'string' || !/^[1-9][0-9]*$/.test(claims.sub)
    || !Number.isSafeInteger(Number(claims.sub)) || !Number.isSafeInteger(claims.exp)) {
    throw new ErroAplicacao(401, mensagem);
  }
  const usuario = usuarios.buscarPorId(Number(claims.sub));
  if (!usuario) throw new ErroAplicacao(401, mensagem);
  return usuario;
}

module.exports = { cadastrar, entrar, identificar };
