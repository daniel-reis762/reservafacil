# Requisitos do ReservaFácil — AP2 individual

## Objetivo

Administrar salas de estudo e reunião e permitir reservas de horários sem conflitos. A regra principal impede duas reservas confirmadas para a mesma sala, data e horário.

## Atores

- **Usuário** faz login, consulta o catálogo de salas e pode criar, listar, consultar e cancelar suas próprias reservas.
- **Administrador** também gerencia o catálogo de salas e consulta o histórico geral e as contagens por sala. Nas rotas pessoais, segue a mesma restrição de titularidade.

Qualquer pessoa pode criar uma conta de papel `usuario` pelo cadastro público e fazer login em seguida. As contas de demonstração são preparadas pelo seed.

## Recursos e casos de uso

- `usuarios`: nome, e-mail único, hash da senha e papel.
- `salas`: nome, localização, capacidade e situação ativa ou inativa. O catálogo e o CRUD administrativo estão disponíveis pela interface e pela API.
- `reservas` vincula usuário e sala em uma data e faixa de uma hora. A API permite registrar, listar, consultar e cancelar mantendo o histórico.

## Regras de negócio

- **RN01 — conflito.** A criação verifica a disponibilidade e retorna `409` quando já existe uma reserva confirmada na mesma sala, data e hora. O índice único parcial garante a regra mesmo com gravações concorrentes.
- **RN02 — propriedade.** A identidade autenticada delimita a listagem pessoal, a consulta por ID e o cancelamento no SQLite para qualquer papel. Consulta e cancelamento de reserva de outro titular retornam `404`.
- **RN03 — horário válido.** O serviço valida o formato `AAAA-MM-DD`, o calendário e o início futuro em `APP_TIMEZONE`. A reserva dura uma hora e começa em uma hora inteira de 8 a 19 em sala ativa.
- **RN04 — cancelamento.** A operação altera atomicamente o status de `confirmada` para `cancelada`, registra `cancelada_em` e libera o horário preservando o histórico. Uma nova tentativa do titular retorna `409`.
- **Cadastro de conta.** O servidor aceita apenas um objeto JSON com nome de 2 a 120 caracteres após remover espaços das extremidades, e-mail válido de até 254 caracteres e senha de pelo menos 12 caracteres e até 72 bytes em UTF-8. Na forma normalizada, a parte do e-mail anterior ao `@` tem até 64 bytes em UTF-8. O serviço normaliza o e-mail para minúsculas e aplica a unicidade no SQLite. Dados inválidos retornam `400` e e-mail já cadastrado retorna `409`.
- **Integridade do histórico de salas.** O serviço recusa a exclusão de uma sala com reservas, inclusive canceladas. A chave estrangeira reforça a regra.
- **Validação de salas:** nome único, nome e localização de 2 a 120 caracteres, capacidade inteira de 1 a 300 e atividade representada por `0` ou `1`. O serviço valida esses campos antes da gravação.
- **Consultas administrativas.** O histórico geral inclui reservas confirmadas e canceladas com sala e titular. O relatório informa total, confirmadas e canceladas para cada sala, com zeros nas salas sem histórico. O servidor exige JWT e papel de administrador.

## Banco de dados

O arquivo `dados/schema.sql` define PK, FK, NOT NULL, CHECK, UNIQUE e um índice único parcial. A listagem administrativa combina reservas, salas e usuários com `JOIN`. O relatório por sala usa `LEFT JOIN`, `COUNT` e `GROUP BY`.

## Interface e seguranca

O Express serve a interface responsiva em HTML, CSS e JavaScript nativos. O navegador usa `fetch` para cadastro, login, catálogo, gestão de salas, reservas pessoais e relatórios administrativos. As áreas consultadas mostram carregamento, vazio, erro ou os dados recebidos. Formulários desabilitam o botão enquanto enviam uma operação. Cancelamento e exclusão exigem confirmação.

Os rótulos estão associados aos campos. O foco fica visível na navegação por teclado, e as mensagens são anunciadas por regiões de status. O cliente monta o DOM com `createElement` e `textContent`. A sessão fica na aba com `sessionStorage` e termina ao sair ou receber `401` em uma operação protegida. A API aplica as permissões e valida os dados, incluindo a titularidade, o fuso e a disponibilidade.

O servidor usa bcrypt, JWT, controle de acesso por papel, autorização por titularidade, validação de entradas, Helmet e limites independentes para login e cadastro. O cadastro retorna apenas ID, nome, e-mail e papel, com `Cache-Control: no-store`. O [contrato da API](contrato-api.md) descreve os endpoints e os status de resposta.

## Limites do MVP

Pagamentos, integração com calendários, notificações por e-mail, recorrência semanal e reservas de várias horas ficam fora do escopo da AP2.
