# Requisitos do ReservaFácil — AP2 individual

## Objetivo

Administrar salas de estudo e reunião e permitir reservas de horários sem conflitos. A regra principal impede duas reservas confirmadas para a mesma sala, data e horário.

## Atores

- **Usuário:** faz login e consulta o catálogo de salas, incluindo a situação de cada sala. Cadastro público, consulta da disponibilidade por horário e operações nas próprias reservas ficam para as próximas etapas.
- **Administrador:** faz login e gerencia salas. Relatórios e consultas administrativas de reservas ficam para as próximas etapas.

O cadastro público atribuirá o papel `usuario`. As contas de demonstração são preparadas pelo seed.

## Recursos e casos de uso

- `usuarios`: nome, e-mail único, hash da senha e papel.
- `salas`: nome, localização, capacidade e situação ativa ou inativa. O CRUD está disponível pela API.
- `reservas`: vincula usuário e sala em uma data e faixa de uma hora. A API de reservas permitirá registrar, consultar e cancelar mantendo o histórico.

## Regras de negocio

- **RN01 — conflito.** Duas reservas com status `confirmada` não podem compartilhar sala, data e hora de início. Um índice único parcial já aplica a restrição no SQLite. O serviço de reservas também verificará a regra.
- **RN02 — propriedade.** O serviço de reservas usará o ID extraído do JWT para permitir que usuários comuns consultem detalhes ou cancelem somente suas próprias reservas.
- **RN03 — horário válido.** O serviço de reservas aceitará reservas em salas ativas para datas e horários futuros, em períodos de uma hora com início entre 8 e 19.
- **RN04 — integridade do histórico:** o serviço recusa a exclusão de uma sala com reservas, inclusive canceladas. A chave estrangeira reforça a regra.
- **Validação de salas:** nome único, nome e localização de 2 a 120 caracteres, capacidade inteira de 1 a 300 e atividade representada por `0` ou `1`. O serviço valida esses campos antes da gravação.

## Banco de dados

O arquivo `dados/schema.sql` define PK, FK, NOT NULL, CHECK, UNIQUE e um índice único parcial. A etapa de relatórios disponibilizará ao menos uma consulta com JOIN e uma com agregação pela API.

## Interface e seguranca

O Express serve a página de diagnóstico em HTML, CSS e JavaScript nativos. A interface de gestão deverá usar `fetch`, renderizar dados com `textContent`, mostrar os estados de carregamento, vazio, erro e sucesso e prevenir envios duplicados de formulários.

O servidor usa bcrypt, JWT, controle de acesso por papel, validação de entradas, Helmet e limite de tentativas no login. A autorização por titularidade será aplicada às rotas de reservas.

## Limites do MVP

Pagamentos, integração com calendários, notificações por e-mail, recorrência semanal e reservas de várias horas ficam fora do escopo da AP2.
