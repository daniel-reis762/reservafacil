# Checklist AP2 — conferência antes de cada entrega

## Requisitos e processo
- [x] Tema distinto de votacao e hotelaria.
- [x] Projeto individual, atores e regras definidos.
- [ ] Repositorio publico no GitHub e verificacao em janela anonima.
- [x] `develop`, branches de tarefa e PRs #1 (CRUD de salas) e #2 (reservas pessoais) integrados à `develop`.
- [ ] Commits frequentes e descritivos no padrao Conventional Commits.
- [ ] Nenhum arquivo `.env`, banco local ou `node_modules` versionado.

## JavaScript e API
- [ ] Validacao rigorosa de dados de entrada (tipo, formato, limites).
- [ ] Rotas por recurso usando `Router`.
- [ ] Middleware proprio, tratamento centralizado e todos os status exigidos.
- [ ] Dois recursos relacionados e CRUD completo de salas pela interface.
- [x] Regras de conflito, titularidade, horário e cancelamento verificadas no servidor.

## Dados
- [x] `schema.sql` com PK, FK, NOT NULL e CHECK/UNIQUE.
- [x] Indice que impede duas reservas confirmadas no mesmo horario.
- [x] `seed.js` com usuarios e salas de demonstracao.
- [x] JOIN exposto na API de reservas para nome e localização da sala.
- [ ] Agregação exposta em uma funcionalidade da API.
- [x] Consultas das reservas parametrizadas.

## Interface e seguranca
- [ ] Front-end consumindo as funcionalidades reais com `fetch`.
- [ ] Quatro estados de tela em cada consulta.
- [ ] Dados externos exibidos com `textContent`.
- [ ] Prevencao de clique duplo nos formularios.
- [x] Cadastro público com papel `usuario`, hash bcrypt de custo 12, login JWT e dois papéis.
- [x] Rotas de salas com controle por papel e API de reservas com verificação de titularidade (IDOR).
- [x] Helmet configurado no servidor.
- [x] Limites independentes de tentativas para `/api/auth/login` e `/api/auth/cadastro`.
- [x] Testes de cadastro com SQLite temporário, incluindo validação, concorrência, login imediato e preservação das contas de demonstração.

## Documentacao e apresentacao
- [ ] Cabeçalhos e JSDoc revisados em todos os arquivos aplicaveis.
- [ ] README final com instalacao, usuarios, contrato, banco, regras e medidas de seguranca.
- [ ] Projeto inicializa a partir de um clone limpo seguindo o README.
- [ ] Demonstrar as regras recusando operacoes invalidas.
- [ ] Versao final integrada na branch `main`.
- [ ] Tag `ap2-entrega` publicada e hash coletado.
- [ ] Formulario do AVA enviado ate 07/12/2026 as 23h59.

**Nota:** itens marcados representam artefatos ja preparados nesta etapa, nao a conclusao de toda a aplicacao.
