# Decisões técnicas

## Implementadas

- **Restrições de reservas no SQLite.** O esquema limita a hora inicial à faixa de 8 a 19 e exige `cancelada_em` nas reservas canceladas. O índice único parcial protege a combinação de sala, data e hora inicial para registros confirmados. Uma reserva cancelada fica fora do índice e preserva o histórico. [Esquema](../dados/schema.sql)
- **Criação e conflito de horário.** Uma transação imediata mantém estáveis as condições de existência e atividade da sala e de disponibilidade entre a consulta e a inserção. O serviço responde com `409` tanto para um horário ocupado na consulta quanto para uma violação de unicidade na inserção. [Dados de reservas](../dados/reservas.js), [serviço de reservas](../servicos/reservas.js)
- **Fuso de negócio.** A validação compara a data e a hora inteira solicitadas com o relógio expresso em `APP_TIMEZONE` via `Intl.DateTimeFormat`. O padrão é `America/Sao_Paulo`. O SQLite guarda o início como data e hora civil e gera os horários de criação e cancelamento em UTC. [Serviço de reservas](../servicos/reservas.js), [esquema](../dados/schema.sql)
- **Titularidade (IDOR).** O router recebe a identidade do middleware JWT. Listagem, consulta e cancelamento usam parâmetros de titularidade nas operações do SQLite, inclusive para administradores. Registros de terceiros e IDs inexistentes recebem a mesma resposta `404`. [Rotas de reservas](../rotas/reservas.js), [dados de reservas](../dados/reservas.js)
- **Cancelamento atômico.** O `UPDATE` exige titularidade e status confirmado, preenche a data do cancelamento e libera o horário no índice parcial. A transação distingue o cancelamento repetido da ausência com uma consulta filtrada pelo titular. [Dados de reservas](../dados/reservas.js)
- **Exclusão de sala em uma transação de escrita.** A verificação de referências e a exclusão ocorrem na mesma transação. A chave estrangeira com `ON DELETE RESTRICT` também protege o histórico em operações diretas no SQLite. [Serviço de salas](../servicos/salas.js), [dados de salas](../dados/salas.js)
- **Identidade pelo JWT e papel consultado no banco.** O JWT identifica a conta pelo ID. A consulta do papel a cada requisição protegida faz com que mudanças de permissão tenham efeito sem aguardar a expiração do token. A chave vem do ambiente e deve conter pelo menos 32 bytes aleatórios. [Serviço de autenticação](../servicos/auth.js), [middleware](../middlewares/auth.js)
- **Demonstração local e limite de login.** O seed lê as senhas de duas contas fictícias no ambiente e grava os hashes bcrypt. O contador de 10 requisições a cada 15 minutos fica em memória e usa o IP da conexão direta. [Seed](../dados/seed.js), [rota de login](../rotas/auth.js)
- **Escuta local.** O servidor usa `127.0.0.1` por padrão e permite escolher o endereço de escuta por `HOST`. [Aplicação Express](../app.js)

[Contrato da API](contrato-api.md)
