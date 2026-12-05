# ReservaFácil — Sistema Web de Reserva de Salas

Projeto individual de **Linguagens e Tecnologias para Desenvolvimento Web** (AP2). O ReservaFácil gerencia salas de estudo e reunião e prevê a reserva de horários. A regra principal impede duas reservas confirmadas para a mesma sala, data e hora.

Esta etapa disponibiliza o diagnóstico público, o login e o CRUD de salas pela API. Cadastro público, operações de reserva, relatórios e interface de gestão ficam para as próximas etapas. [Contrato da API](docs/contrato-api.md)

## Tecnologias

- Node.js 22 ou superior, JavaScript CommonJS, Express e Express Router.
- SQLite com `better-sqlite3`.
- HTML, CSS e JavaScript puro, servidos pelo Express.
- bcrypt, jsonwebtoken, Helmet e express-rate-limit.
- `node:test` e `node:assert/strict` para testes automatizados.

## Atores e casos de uso

- **Usuário:** faz login, lista salas e consulta seus detalhes.
- **Administrador:** também pode cadastrar, atualizar e excluir salas quando não houver histórico de reservas.

## Instalar e executar esta etapa

1. Instale o Node.js 22 ou superior.
2. Na pasta do projeto, execute `npm ci`.
3. Se ainda não houver um `.env` local, copie `.env.example` para `.env`. Gere `JWT_SECRET` conforme a seção abaixo, defina `JWT_EXPIRES_IN=15m` e preencha as senhas de demonstração.
4. Execute `npm run seed` para criar o esquema, as contas e as salas fictícias.
5. Execute `npm test` (`npm.cmd test` no Windows) para verificar o banco e a API.
6. Execute `npm start` e abra `http://127.0.0.1:3000`.
7. Acesse `http://127.0.0.1:3000/api/health` para confirmar a conexão com SQLite. Para usar a API de salas, envie um `POST /api/auth/login` com o e-mail e a senha da conta de demonstração. Envie o token retornado no cabeçalho `Authorization: Bearer <token>` das requisições a `/api/salas`.

`npm run db:init` cria o esquema sem os dados de demonstração. `npm run dev` reinicia o servidor quando os arquivos de código mudam.

## Variáveis de ambiente

| Chave | Uso |
| --- | --- |
| `HOST` | Endereço de escuta. O padrão `127.0.0.1` aceita conexões IPv4 do próprio computador. Defina outro endereço para escutar em uma interface específica |
| `PORT` | Porta HTTP, padrão `3000` |
| `DB_PATH` | Caminho do SQLite, padrão `dados/reservafacil.db` |
| `JWT_SECRET` | Chave obrigatória para assinar e verificar tokens. Use pelo menos 32 bytes gerados aleatoriamente e codificados em hexadecimal, Base64 ou Base64URL |
| `JWT_EXPIRES_IN` | Prazo de validade obrigatório para emitir tokens. Use um inteiro positivo em segundos ou os sufixos `s`, `m`, `h`, `d` ou `w`. Exemplo `15m` |
| `APP_TIMEZONE` | Reservada para a validação de horários de reservas |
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
| POST | `/api/auth/login` | 200, 400, 401, 429 | Público |
| GET | `/api/salas` | 200, 401 | Autenticado |
| GET | `/api/salas/:id` | 200, 400, 401, 404 | Autenticado |
| POST | `/api/salas` | 201, 400, 401, 403, 409 | Administrador |
| PUT | `/api/salas/:id` | 200, 400, 401, 403, 404, 409 | Administrador |
| DELETE | `/api/salas/:id` | 204, 400, 401, 403, 404, 409 | Administrador |

O tratamento centralizado também responde com 413 para corpo acima do limite, 415 para codificação incompatível e 500 para falhas internas. Os formatos de requisição e resposta estão no [contrato da API](docs/contrato-api.md).

## Regras de negócio e segurança

| Regra ou medida | Aplicação | Arquivos |
| --- | --- | --- |
| Validação e unicidade de salas | O serviço valida ID, nome, localização, capacidade e situação. O SQLite garante nome único e o serviço traduz duplicidade para 409. | [Serviço de salas](servicos/salas.js), [esquema](dados/schema.sql) |
| Integridade do histórico | Reservas confirmadas ou canceladas impedem a exclusão da sala. A verificação e a exclusão usam uma transação, com proteção da chave estrangeira. | [Serviço de salas](servicos/salas.js), [dados de salas](dados/salas.js), [conexão](dados/conexao.js), [esquema](dados/schema.sql) |
| Horário de reserva único | O índice parcial protege o banco contra duas reservas confirmadas para a mesma sala, data e hora inicial. O tratamento pela futura API de reservas está planejado. | [Esquema](dados/schema.sql), [decisões técnicas](docs/decisoes.md) |
| Senhas e tentativas de login | O seed grava hashes bcrypt, o serviço uniformiza a resposta de credenciais incorretas e a rota limita o login a 10 requisições por IP em 15 minutos. | [Seed](dados/seed.js), [serviço de autenticação](servicos/auth.js), [rota de login](rotas/auth.js) |
| Autenticação e permissões | A API valida a chave, a assinatura e a expiração do JWT. A autorização usa o papel atual no banco e reserva as operações de escrita a administradores. | [Serviço de autenticação](servicos/auth.js), [middleware](middlewares/auth.js), [rotas de salas](rotas/salas.js), [dados de usuários](dados/usuarios.js) |
| Proteções HTTP e SQL | O Express aplica Helmet e centraliza as mensagens públicas de erro. As consultas vinculam os parâmetros recebidos. | [Aplicação Express](app.js), [dados de salas](dados/salas.js), [dados de usuários](dados/usuarios.js) |

## Documentacao e testes

- [Requisitos e regras](docs/requisitos.md)
- [Contrato da API](docs/contrato-api.md)
- [Decisoes tecnicas](docs/decisoes.md)
- [Checklist da AP2](docs/checklist-ap2.md)
- [Guia VS Code](docs/guia-vscode.md)

Os testes usam bancos isolados para verificar o esquema, o seed, a consulta relacional, o diagnóstico, o login e as permissões do CRUD de salas.

## Limites atuais

A página inicial apresenta o diagnóstico. Cadastro público, interface de gestão, disponibilidade por horário, operações de reserva e relatórios com JOIN e agregação ainda estão planejados. O limite de login fica em memória por processo e reinicia com o servidor.

## Entrega da AP2

O enunciado exige repositório individual e público, branches e Pull Requests, README completo, código comentado e entrega **no formulário do AVA até 07/12/2026 às 23h59**. A versão final deve estar na `main`, marcada com a tag `ap2-entrega`, com o hash informado no formulário.

O repositório tem o commit inicial `4f5d9c4` na `main`. A branch `feature/crud-salas` parte desse commit e está em revisão local, ainda sem commit próprio.
