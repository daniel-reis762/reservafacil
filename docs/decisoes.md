# Decisões técnicas

## Reservas e integridade

- **Restrições de reservas no SQLite.** O esquema limita a hora inicial à faixa de 8 a 19 e exige `cancelada_em` nas reservas canceladas. O índice único parcial protege a combinação de sala, data e hora inicial para registros confirmados. Uma reserva cancelada fica fora do índice e preserva o histórico. [Esquema](../dados/schema.sql)
- **Criação e conflito de horário.** A transação de escrita verifica se a sala existe, está ativa e tem o horário livre antes de inserir a reserva. Se a checagem encontrar uma reserva confirmada ou o SQLite detectar uma violação da restrição de unicidade, o serviço retorna `409`. [Dados de reservas](../dados/reservas.js), [serviço de reservas](../servicos/reservas.js)
- **Fuso das reservas.** O serviço usa `Intl.DateTimeFormat` para comparar o horário solicitado com a hora atual em `APP_TIMEZONE`. O padrão é `America/Sao_Paulo`. O SQLite guarda a data e a hora locais da reserva e registra a criação e o cancelamento em UTC. [Serviço de reservas](../servicos/reservas.js), [esquema](../dados/schema.sql)
- **Titularidade (IDOR).** O router recebe a identidade do middleware JWT. Listagem, consulta e cancelamento usam parâmetros de titularidade nas operações do SQLite, inclusive para administradores. Registros de terceiros e IDs inexistentes recebem a mesma resposta `404`. [Rotas de reservas](../rotas/reservas.js), [dados de reservas](../dados/reservas.js)
- **Cancelamento atômico.** O `UPDATE` exige titularidade e status confirmado, preenche a data do cancelamento e libera o horário no índice parcial. A transação distingue o cancelamento repetido da ausência com uma consulta filtrada pelo titular. [Dados de reservas](../dados/reservas.js)
- **Exclusão de sala em uma transação de escrita.** A verificação de referências e a exclusão ocorrem na mesma transação. A chave estrangeira com `ON DELETE RESTRICT` também protege o histórico em operações diretas no SQLite. [Serviço de salas](../servicos/salas.js), [dados de salas](../dados/salas.js)

## Autenticação e cadastro

- **Identidade pelo JWT e papel consultado no banco.** O JWT identifica a conta pelo ID. A consulta do papel a cada requisição protegida faz com que mudanças de permissão tenham efeito sem aguardar a expiração do token. A chave vem do ambiente e deve conter pelo menos 32 bytes aleatórios. [Serviço de autenticação](../servicos/auth.js), [middleware](../middlewares/auth.js)
- **Contas de demonstração.** O seed lê as senhas das duas contas fictícias das variáveis de ambiente e grava os hashes bcrypt. [Seed](../dados/seed.js)
- **Papel e proteção da senha no cadastro.** O serviço rejeita campos extras e gera um hash bcrypt com custo 12. O SQL atribui o papel `usuario` e retorna somente ID, nome, e-mail e papel. O router aplica `Cache-Control: no-store`. [Serviço de autenticação](../servicos/auth.js), [dados de usuários](../dados/usuarios.js), [rotas de autenticação](../rotas/auth.js)
- **Unicidade do e-mail na inserção.** O serviço grava endereços em minúsculas. O `INSERT` parametrizado trata o conflito na restrição UNIQUE existente e, na mesma instrução, compara variantes de caixa Unicode que o `NOCASE` do SQLite não cobre. A ausência de um registro criado resulta em `409`, inclusive sob concorrência. O login usa a consulta indexada primeiro e recorre à mesma comparação Unicode quando necessário. [Esquema](../dados/schema.sql), [dados de usuários](../dados/usuarios.js)
- **Limites de cadastro e login.** Cada rota tem um contador em memória e aceita 10 requisições por IP da conexão direta em 15 minutos. A contagem ocorre antes da leitura do JSON. [Rotas de autenticação](../rotas/auth.js), [testes de cadastro](../testes/cadastro.test.js)

## Interface e servidor

- **Escuta local.** O servidor usa `127.0.0.1` por padrão e permite escolher o endereço de escuta por `HOST`. [Aplicação Express](../app.js)
- **Sessão por aba.** O `sessionStorage` mantém token e perfil após uma recarga da mesma aba. Se o armazenamento estiver indisponível, a sessão fica em memória. Logout e `401` autenticado removem a sessão, e respostas atrasadas de uma sessão anterior são descartadas. [Sessão](../publico/sessao.mjs), [cliente HTTP](../publico/api.mjs)
- **Interface e API na mesma origem.** O módulo da API centraliza as chamadas `fetch` e envia o cabeçalho Bearer nas rotas protegidas. A interface usa `createElement` e `textContent` para exibir dados e decide quais controles mostrar com base no papel da conta. A API verifica a autorização de cada operação. [Cliente HTTP](../publico/api.mjs), [interface](../publico/app.js), [renderização](../publico/telas.mjs)
- **Data civil e estados do navegador.** O formulário envia a data como `AAAA-MM-DD` e horas como números. A exibição rearranja a data recebida sem converter fuso. As consultas informam carregamento, vazio, erro ou mostram os dados. As operações desabilitam o botão durante o envio e atualizam a lista ao concluir. [Interface](../publico/app.js), [testes de interface](../testes/interface.test.js)

## Relatórios

- **Histórico administrativo.** A rota exige o papel de administrador e retorna o ID e o nome do titular junto com os dados da reserva e da sala. As rotas pessoais filtram as reservas pelo ID da conta autenticada. [Rotas administrativas](../rotas/relatorios.js), [dados de relatórios](../dados/relatorios.js)
- **Contagens por sala.** O `LEFT JOIN` inclui cada sala. `COUNT(r.id)` ignora a linha sem reserva, e as duas contagens condicionais separam as confirmadas das canceladas. Assim, uma sala sem histórico retorna zero nos três totais. [Dados de relatórios](../dados/relatorios.js), [testes dos relatórios](../testes/relatorios.test.js)

[Contrato da API](contrato-api.md)
