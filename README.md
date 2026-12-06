# ReservaFácil

O ReservaFácil é um sistema web para reservar salas de estudo e reunião. Usuários consultam o catálogo, reservam horários e acompanham suas reservas. Administradores gerenciam as salas e consultam o histórico geral e os totais de reservas por sala.

O sistema impede duas reservas confirmadas para a mesma sala, data e hora. O Express serve a interface e a API na mesma origem. [Contrato da API](docs/contrato-api.md)

## Tecnologias

- Node.js 22 ou superior, JavaScript CommonJS, Express e Express Router.
- SQLite com `better-sqlite3`.
- HTML, CSS e JavaScript puro, servidos pelo Express.
- bcrypt, jsonwebtoken, Helmet e express-rate-limit.
- `node:test` e `node:assert/strict` para testes automatizados.

## Perfis de acesso

- **Usuário** pode criar uma conta, fazer login, consultar salas e criar, listar, consultar e cancelar suas próprias reservas.
- **Administrador** pode gerenciar o catálogo, consultar o histórico de todos os titulares e ver os totais de reservas por sala. A exclusão de uma sala exige que ela não tenha histórico.

## Instalação e execução

1. Instale o Node.js 22 ou superior.
2. Na pasta do projeto, execute `npm ci`.
3. Se ainda não houver um `.env` local, copie `.env.example` para `.env`. Gere `JWT_SECRET`, defina `JWT_EXPIRES_IN=15m` e copie os valores de `DEMO_ADMIN_PASSWORD` e `DEMO_USUARIO_PASSWORD` da seção [Usuários de demonstração](#usuários-de-demonstração). [Variáveis de ambiente](#variáveis-de-ambiente)
4. Para criar uma base nova, aponte `DB_PATH` para um arquivo SQLite que ainda não exista, como `dados/reservafacil-demo.db`. Execute `npm run seed` (`npm.cmd run seed` no Windows) para criar o arquivo, o esquema, as contas e as salas fictícias.
5. Execute `npm test` (`npm.cmd test` no Windows) para verificar o banco, a API e a interface.
6. Com o mesmo `DB_PATH` usado no seed, execute `npm start` e abra `http://127.0.0.1:3000`.
7. Na tela de acesso, escolha **Criar conta** ou entre com uma conta de demonstração. Para verificar a conexão com o SQLite, consulte `http://127.0.0.1:3000/api/health`.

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
| Administrador | `admin@reservafacil.test` | `RfDemo-Admin@Local` | `DEMO_ADMIN_PASSWORD` |
| Usuário | `usuario@reservafacil.test` | `RfDemo-Usuario@Local` | `DEMO_USUARIO_PASSWORD` |

Para criar as contas com as senhas da tabela, configure o `.env` local e execute `npm run seed`.

```dotenv
DEMO_ADMIN_PASSWORD=RfDemo-Admin@Local
DEMO_USUARIO_PASSWORD=RfDemo-Usuario@Local
```

O seed exige pelo menos 12 caracteres e até 72 bytes em UTF-8. Ele grava os hashes bcrypt e preserva as senhas das contas já existentes, mesmo que os valores no `.env` tenham mudado. Se a base atual foi criada com outras senhas, mantenha o arquivo antigo e siga os passos de instalação com um novo `DB_PATH` para entrar com as credenciais da tabela.

## Interface web

O painel apresenta cartões e detalhes de salas, um formulário de reserva e a tabela de reservas pessoais. A gestão de salas aparece para administradores e oferece cadastro, edição e exclusão com confirmação. Somente salas ativas aparecem na seleção da reserva. A API confirma se o horário escolhido está livre.

Em **Relatórios**, o administrador consulta as reservas confirmadas e canceladas de todos os titulares, com os dados da sala e do usuário. A tabela **Reservas por sala** mostra o total, as confirmadas e as canceladas de cada sala, inclusive as salas com contagens zeradas. Cada tabela tem um botão próprio para buscar os dados atuais.

O cliente centraliza `fetch` e guarda o JWT e o perfil em `sessionStorage` para manter a sessão ao atualizar a página na mesma aba. Ao sair ou receber `401` de uma rota protegida, a interface limpa a sessão e volta ao login. O Express continua validando o token, o papel e a titularidade de cada operação. Os scripts são externos, e os dados da API são renderizados com `textContent`.

### Verificação no navegador

Para usar uma base isolada no Windows PowerShell, configure o `.env` conforme a instalação e execute os comandos abaixo. Use as senhas de demonstração configuradas nessa sessão de terminal ou no `.env`.

```powershell
$env:DB_PATH = Join-Path $env:TEMP "reservafacil-teste-$([guid]::NewGuid()).db"
npm.cmd run seed
npm.cmd start
```

1. Abra `http://127.0.0.1:3000` e selecione **Criar conta**. Depois do cadastro, o formulário de login já traz o e-mail da conta.
2. Entre e consulte **Detalhes** de uma sala no catálogo. A ficha mostra nome, localização, capacidade e situação. O histórico em **Minhas reservas** começa vazio para uma conta nova.
3. Em **Nova reserva**, escolha uma sala ativa, uma data futura e um horário de 08:00 a 19:00. Ao confirmar, a reserva aparece no histórico com a situação **Confirmada** e pode ser consultada em **Detalhes**.
4. Tente reservar novamente a mesma sala, data e hora. O sistema informa que o horário está ocupado. Cancele a reserva existente para liberar o horário. Ela passa a aparecer como **Cancelada**.
5. Saia e entre com a conta de administrador. Em **Gestão de salas**, cadastre, edite e exclua uma sala sem reservas. Ao tentar excluir a sala usada no teste de reserva, a API informa que ela tem histórico.
6. Em **Relatórios**, consulte a reserva cancelada e seu titular. Confira a contagem de canceladas da sala usada e os zeros nas três colunas de uma sala sem histórico.

## Arquitetura

O Express serve a interface e a API. As rotas aplicam a autenticação e delegam as operações aos serviços. Os serviços validam as regras de negócio, e a camada de dados executa as consultas e transações no SQLite.

| Caminho | Responsabilidade |
| --- | --- |
| [app.js](app.js) | Configuração do Express, registro das rotas e tratamento de erros |
| [publico/](publico/) | Interface em HTML, CSS e JavaScript e cliente HTTP |
| [rotas/](rotas/) e [middlewares/](middlewares/) | Endpoints, autenticação e controle de acesso |
| [servicos/](servicos/) | Validação e regras de negócio |
| [dados/](dados/) | Conexão, esquema, consultas SQL e transações |

## Modelo de dados

- `usuarios` guarda o ID, o nome, o e-mail único, o hash da senha e o papel da conta. O e-mail é comparado sem distinção entre maiúsculas e minúsculas. O esquema valida o papel com `CHECK`.
- `salas` guarda o ID, o nome único, a localização, a capacidade e a situação ativa ou inativa. O esquema valida a capacidade com `CHECK`.
- `reservas` vincula a conta e a sala por `usuario_id` e `sala_id` e registra data, hora de início e situação. O índice único parcial em `(sala_id, data_reserva, hora_inicio)` impede duas confirmações no mesmo horário. O cancelamento libera o horário e preserva o histórico.

[Esquema SQLite](dados/schema.sql) · [Carga de dados de demonstração](dados/seed.js)

## API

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
| GET | `/api/admin/reservas` | 200, 401, 403 | Administrador |
| GET | `/api/relatorios/salas` | 200, 401, 403 | Administrador |

O tratamento centralizado também responde com 413 para corpo acima do limite, 415 para codificação incompatível e 500 para falhas internas. Os formatos de requisição e resposta estão no [contrato da API](docs/contrato-api.md).

### Cadastro público

Envie o seguinte corpo em `POST /api/auth/cadastro` com `Content-Type: application/json`.

```json
{"nome":"Maria Oliveira","email":"maria@exemplo.com","senha":"SenhaForte@2026"}
```

A resposta `201` inclui `Cache-Control: no-store` e os dados públicos da conta no corpo JSON.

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
| Propriedade das reservas pessoais | A API pessoal filtra listagem, consulta e cancelamento pelo ID da conta autenticada, inclusive para administradores. Consulta ou cancelamento fora desse escopo retorna `404`. | [Rotas de reservas](rotas/reservas.js), [dados de reservas](dados/reservas.js) |
| Consultas administrativas | O histórico combina reservas, salas e usuários com `JOIN`. O relatório usa `LEFT JOIN`, `COUNT` e `GROUP BY` para incluir todas as salas, com zero quando falta histórico. | [Rotas de relatórios](rotas/relatorios.js), [dados de relatórios](dados/relatorios.js) |
| Validação e cancelamento | A criação exige sala ativa, data real e início futuro em hora inteira de 8 a 19 no fuso configurado. O cancelamento registra `cancelada_em`, libera o horário e preserva o registro. | [Serviço de reservas](servicos/reservas.js), [dados de reservas](dados/reservas.js) |
| Cadastro público | O servidor valida os três campos, normaliza o e-mail, grava um hash bcrypt de custo 12 e atribui o papel `usuario`. O SQLite impede duplicidade e o cadastro tem limite próprio de 10 requisições por IP em 15 minutos. | [Serviço de autenticação](servicos/auth.js), [dados de usuários](dados/usuarios.js), [rotas de autenticação](rotas/auth.js) |
| Senhas e tentativas de login | O seed grava hashes bcrypt, o serviço uniformiza a resposta de credenciais incorretas e a rota limita o login a 10 requisições por IP em 15 minutos. | [Seed](dados/seed.js), [serviço de autenticação](servicos/auth.js), [rota de login](rotas/auth.js) |
| Autenticação e permissões | A API valida a chave, a assinatura e a expiração do JWT. A autorização usa o papel atual no banco e reserva as alterações no catálogo de salas a administradores. | [Serviço de autenticação](servicos/auth.js), [middleware](middlewares/auth.js), [rotas de salas](rotas/salas.js), [dados de usuários](dados/usuarios.js) |
| Proteções HTTP e SQL | O Express aplica Helmet e centraliza as mensagens públicas de erro. As consultas vinculam os parâmetros recebidos. | [Aplicação Express](app.js), [dados de salas](dados/salas.js), [dados de usuários](dados/usuarios.js) |

## Documentação e testes

- [Requisitos e regras](docs/requisitos.md)
- [Contrato da API](docs/contrato-api.md)
- [Decisões técnicas](docs/decisoes.md)
- [Execução no VS Code](docs/guia-vscode.md)

Na última execução, `npm test` aprovou 84 testes sem falhas. A persistência também foi verificada com SQLite temporário ao reiniciar o servidor e autenticar novamente a conta cadastrada.

Os testes usam bancos isolados para verificar o esquema, o seed, a consulta relacional, o diagnóstico, o login e as permissões do CRUD de salas. A suíte de reservas usa um relógio controlado para testar datas e inclui concorrência, conflito no SQLite, titularidade e preservação do histórico.

A suíte de cadastro cobre validação, resposta pública, hash bcrypt, login imediato, permissões, limite por IP, concorrência, restrição UNIQUE e preservação das contas de demonstração. [Testes de cadastro](testes/cadastro.test.js)

A suíte da interface verifica os arquivos estáticos, as respostas das rotas protegidas, o tratamento de erros no cliente, a sessão e a formatação de datas. Os fluxos também podem ser conferidos manualmente. [Testes da interface](testes/interface.test.js) · [Verificação no navegador](#verificação-no-navegador)

A suíte de relatórios verifica autenticação, papel atual, associação entre reserva, sala e titular, contagem por situação, salas sem reservas e isolamento das consultas pessoais. [Testes dos relatórios](testes/relatorios.test.js)

## Limites atuais

A API verifica a disponibilidade ao receber o pedido de reserva. Os relatórios retornam todos os registros em uma única resposta. Os contadores de login e cadastro ficam em memória por processo e reiniciam com o servidor.
