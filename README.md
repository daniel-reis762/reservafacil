# ReservaFácil — Sistema Web de Reserva de Salas

Projeto individual de **Linguagens e Tecnologias para Desenvolvimento Web** (AP2). O ReservaFácil gerencia salas de estudo e reunião e permite reservar horários. A regra principal impede duas reservas confirmadas para a mesma sala, data e hora.

Esta etapa disponibiliza o diagnóstico público, o cadastro de usuários, o login, o CRUD de salas e as operações de reservas pessoais pela API. [Contrato da API](docs/contrato-api.md)

## Tecnologias

- Node.js 22 ou superior, JavaScript CommonJS, Express e Express Router.
- SQLite com `better-sqlite3`.
- HTML, CSS e JavaScript puro, servidos pelo Express.
- bcrypt, jsonwebtoken, Helmet e express-rate-limit.
- `node:test` e `node:assert/strict` para testes automatizados.

## Atores e casos de uso

- **Usuário** pode criar uma conta, fazer login, consultar salas e criar, listar, consultar e cancelar suas próprias reservas.
- **Administrador** também pode cadastrar, atualizar e excluir salas quando não houver histórico de reservas.

## Instalar e executar esta etapa

1. Instale o Node.js 22 ou superior.
2. Na pasta do projeto, execute `npm ci`.
3. Se ainda não houver um `.env` local, copie `.env.example` para `.env`. Gere `JWT_SECRET` conforme a seção abaixo, defina `JWT_EXPIRES_IN=15m` e preencha as senhas de demonstração.
4. Execute `npm run seed` para criar o esquema, as contas e as salas fictícias.
5. Execute `npm test` (`npm.cmd test` no Windows) para verificar o banco e a API.
6. Execute `npm start` e abra `http://127.0.0.1:3000`.
7. Acesse `http://127.0.0.1:3000/api/health` para confirmar a conexão com SQLite. Crie uma conta em `POST /api/auth/cadastro` ou use uma conta de demonstração para fazer login em `POST /api/auth/login`. Envie o token retornado no cabeçalho `Authorization: Bearer <token>` das requisições a `/api/salas` e `/api/reservas`.

`npm run db:init` cria o esquema sem os dados de demonstração. `npm run dev` reinicia o servidor quando os arquivos de código mudam.

## Variáveis de ambiente

| Chave | Uso |
| --- | --- |
| `HOST` | Endereço de escuta. O padrão `127.0.0.1` aceita conexões IPv4 do próprio computador. Defina outro endereço para escutar em uma interface específica |
| `PORT` | Porta HTTP, padrão `3000` |
| `DB_PATH` | Caminho do SQLite, padrão `dados/reservafacil.db` |
| `JWT_SECRET` | Chave obrigatória para assinar e verificar tokens. Use pelo menos 32 bytes gerados aleatoriamente e codificados em hexadecimal, Base64 ou Base64URL |
| `JWT_EXPIRES_IN` | Prazo de validade obrigatório para emitir tokens. Use um inteiro positivo em segundos ou os sufixos `s`, `m`, `h`, `d` ou `w`. Exemplo `15m` |
| `APP_TIMEZONE` | Fuso IANA usado para interpretar a data e a hora de início da reserva, como `America/Sao_Paulo` ou `UTC`. Ausência ou valor em branco usa `America/Sao_Paulo`. Um fuso inválido faz a criação da reserva responder com `500` |
| `NODE_ENV` | Identifica o ambiente de execução |
| `DEMO_ADMIN_PASSWORD` | Senha da conta fictícia de administrador usada pelo seed |
| `DEMO_USUARIO_PASSWORD` | Senha da conta fictícia de usuário usada pelo seed |

Gere a chave JWT com o comando abaixo e guarde a saída em `JWT_SECRET` no `.env` local. Mantenha o arquivo fora do Git. O servidor recusa valores curtos, formatos inválidos e padrões triviais. A segurança da chave depende da geração criptográfica.

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

## Usuários de demonstração

Estas contas e senhas são exemplos públicos para demonstração local.

| Papel | E-mail de demonstração | Senha fictícia | Variável |
| --- | --- | --- | --- |
| Administrador | `admin@reservafacil.test` | `RfDemo-Admin@AP2-2026` | `DEMO_ADMIN_PASSWORD` |
| Usuário | `usuario@reservafacil.test` | `RfDemo-Usuario@AP2-2026` | `DEMO_USUARIO_PASSWORD` |

Para reproduzir a demonstração, adicione estas linhas ao `.env` local e execute `npm run seed`.

```dotenv
DEMO_ADMIN_PASSWORD=RfDemo-Admin@AP2-2026
DEMO_USUARIO_PASSWORD=RfDemo-Usuario@AP2-2026
```

O seed exige pelo menos 12 caracteres e até 72 bytes em UTF-8. Ele grava os hashes bcrypt e preserva as senhas das contas já existentes. Para testar os exemplos quando a base atual já tem outras senhas, use um novo arquivo em `DB_PATH` antes de executar o seed.

## Modelo de dados

- `usuarios`: PK `id`, email UNIQUE sem diferenca de caixa, hash da senha e papel validado por CHECK.
- `salas`: PK `id`, nome UNIQUE, capacidade validada por CHECK e indicador de disponibilidade.
- `reservas`: PK `id`, FK `usuario_id` e `sala_id`, data, hora inicial e status. O indice unico parcial em `(sala_id, data_reserva, hora_inicio)` impede reservas confirmadas duplicadas; o cancelamento preserva o historico e libera o horario.

Arquivo de referencia: [`dados/schema.sql`](dados/schema.sql). O seed fica em [`dados/seed.js`](dados/seed.js).

## API disponivel nesta etapa

| Método | Rota | Status previstos para a operação | Acesso |
| --- | --- | --- | --- |
| GET | `/api/health` | 200, 500 | Público |
| POST | `/api/auth/cadastro` | 201, 400, 409, 429 | Público |
| POST | `/api/auth/login` | 200, 400, 401, 429 | Público |
| GET | `/api/salas` | 200, 401 | Autenticado |
| GET | `/api/salas/:id` | 200, 400, 401, 404 | Autenticado |
| POST | `/api/salas` | 201, 400, 401, 403, 409 | Administrador |
| PUT | `/api/salas/:id` | 200, 400, 401, 403, 404, 409 | Administrador |
| DELETE | `/api/salas/:id` | 204, 400, 401, 403, 404, 409 | Administrador |
| GET | `/api/reservas` | 200, 401 | Autenticado, limitada ao titular |
| GET | `/api/reservas/:id` | 200, 400, 401, 404 | Titular |
| POST | `/api/reservas` | 201, 400, 401, 404, 409 | Autenticado |
| PATCH | `/api/reservas/:id/cancelar` | 200, 400, 401, 404, 409 | Titular |

O tratamento centralizado também responde com 413 para corpo acima do limite, 415 para codificação incompatível e 500 para falhas internas. Os formatos de requisição e resposta estão no [contrato da API](docs/contrato-api.md).

### Cadastro público

Envie o seguinte corpo em `POST /api/auth/cadastro` com `Content-Type: application/json`.

```json
{"nome":"Maria Oliveira","email":"maria@exemplo.com","senha":"SenhaForte@2026"}
```

A resposta `201` traz `Location: /api/usuarios/3`, `Cache-Control: no-store` e os dados públicos da conta.

```json
{"id":3,"nome":"Maria Oliveira","email":"maria@exemplo.com","papel":"usuario"}
```

Use o e-mail e a senha em `POST /api/auth/login` para receber o JWT. O [contrato da API](docs/contrato-api.md#cadastro-público) detalha as validações e os erros do cadastro.

## Regras de negócio e segurança

| Regra ou medida | Aplicação | Arquivos |
| --- | --- | --- |
| Validação e unicidade de salas | O serviço valida ID, nome, localização, capacidade e situação. O SQLite garante nome único e o serviço traduz duplicidade para 409. | [Serviço de salas](servicos/salas.js), [esquema](dados/schema.sql) |
| Integridade do histórico | Reservas confirmadas ou canceladas impedem a exclusão da sala. A verificação e a exclusão usam uma transação, com proteção da chave estrangeira. | [Serviço de salas](servicos/salas.js), [dados de salas](dados/salas.js), [conexão](dados/conexao.js), [esquema](dados/schema.sql) |
| Conflito de horário | Uma transação de escrita verifica a sala e a disponibilidade antes de inserir. O índice parcial impede duas confirmações no mesmo horário e o serviço responde com `409`. | [Serviço de reservas](servicos/reservas.js), [dados de reservas](dados/reservas.js), [esquema](dados/schema.sql) |
| Propriedade das reservas | A API filtra listagem, consulta e cancelamento pelo ID da conta autenticada, inclusive para administradores. Consulta ou cancelamento fora desse escopo retorna `404`. | [Rotas de reservas](rotas/reservas.js), [dados de reservas](dados/reservas.js) |
| Validação e cancelamento | A criação exige sala ativa, data real e início futuro em hora inteira de 8 a 19 no fuso configurado. O cancelamento registra `cancelada_em`, libera o horário e preserva o registro. | [Serviço de reservas](servicos/reservas.js), [dados de reservas](dados/reservas.js) |
| Cadastro público | O servidor valida os três campos, normaliza o e-mail, grava um hash bcrypt de custo 12 e atribui o papel `usuario`. O SQLite impede duplicidade e o cadastro tem limite próprio de 10 requisições por IP em 15 minutos. | [Serviço de autenticação](servicos/auth.js), [dados de usuários](dados/usuarios.js), [rotas de autenticação](rotas/auth.js) |
| Senhas e tentativas de login | O seed grava hashes bcrypt, o serviço uniformiza a resposta de credenciais incorretas e a rota limita o login a 10 requisições por IP em 15 minutos. | [Seed](dados/seed.js), [serviço de autenticação](servicos/auth.js), [rota de login](rotas/auth.js) |
| Autenticação e permissões | A API valida a chave, a assinatura e a expiração do JWT. A autorização usa o papel atual no banco e reserva as alterações no catálogo de salas a administradores. | [Serviço de autenticação](servicos/auth.js), [middleware](middlewares/auth.js), [rotas de salas](rotas/salas.js), [dados de usuários](dados/usuarios.js) |
| Proteções HTTP e SQL | O Express aplica Helmet e centraliza as mensagens públicas de erro. As consultas vinculam os parâmetros recebidos. | [Aplicação Express](app.js), [dados de salas](dados/salas.js), [dados de usuários](dados/usuarios.js) |

## Documentacao e testes

- [Requisitos e regras](docs/requisitos.md)
- [Contrato da API](docs/contrato-api.md)
- [Decisoes tecnicas](docs/decisoes.md)
- [Checklist da AP2](docs/checklist-ap2.md)
- [Guia VS Code](docs/guia-vscode.md)

Os testes usam bancos isolados para verificar o esquema, o seed, a consulta relacional, o diagnóstico, o login e as permissões do CRUD de salas. A suíte de reservas usa um relógio controlado para testar datas e inclui concorrência, conflito no SQLite, titularidade e preservação do histórico.

A suíte de cadastro cobre validação, resposta pública, hash bcrypt, login imediato, permissões, limite por IP, concorrência, restrição UNIQUE e preservação das contas de demonstração. [Testes de cadastro](testes/cadastro.test.js)

## Limites atuais

A página inicial apresenta o diagnóstico. A interface de gestão, a consulta de disponibilidade por horário, a listagem administrativa de reservas e os relatórios seguem planejados. Os contadores de login e cadastro ficam em memória por processo e reiniciam com o servidor.

## Entrega da AP2

O enunciado exige repositório individual e público, branches e Pull Requests, README completo, código comentado e entrega **no formulário do AVA até 07/12/2026 às 23h59**. A versão final deve estar na `main`, marcada com a tag `ap2-entrega`, com o hash informado no formulário.

O PR #1 (`feature/crud-salas`) e o PR #2 (`feature/reservas-api`) foram integrados à `develop` nos commits `80a3f60` e `70228b8`, respectivamente. A tarefa de cadastro usa a branch `feature/cadastro-usuarios`.
