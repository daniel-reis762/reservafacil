# Decisões técnicas

## Implementadas

- **Restrições de reservas no SQLite.** O esquema limita a hora inicial à faixa de 8 a 19 e exige `cancelada_em` nas reservas canceladas. O índice único parcial protege a combinação de sala, data e hora inicial para registros confirmados. Uma reserva cancelada fica fora do índice e preserva o histórico. [Esquema](../dados/schema.sql)
- **Exclusão de sala em uma transação de escrita.** A verificação de referências e a exclusão ocorrem na mesma transação. A chave estrangeira com `ON DELETE RESTRICT` também protege o histórico em operações diretas no SQLite. [Serviço de salas](../servicos/salas.js), [dados de salas](../dados/salas.js)
- **Identidade pelo JWT e papel consultado no banco.** O JWT identifica a conta pelo ID. A consulta do papel a cada requisição protegida faz com que mudanças de permissão tenham efeito sem aguardar a expiração do token. A chave vem do ambiente e deve conter pelo menos 32 bytes aleatórios. [Serviço de autenticação](../servicos/auth.js), [middleware](../middlewares/auth.js)
- **Demonstração local e limite de login.** O seed lê as senhas de duas contas fictícias no ambiente e grava os hashes bcrypt. O contador de 10 requisições a cada 15 minutos fica em memória e usa o IP da conexão direta. [Seed](../dados/seed.js), [rota de login](../rotas/auth.js)
- **Escuta local.** O servidor usa `127.0.0.1` por padrão e permite escolher o endereço de escuta por `HOST`. [Aplicação Express](../app.js)

## Previstas para a API de reservas

- **Criação e conflito de horário.** O serviço validará se a sala está ativa e se a reserva de uma hora começa em uma hora inteira no futuro, no fuso de negócio. Se o horário já estiver ocupado por uma reserva confirmada, a API responderá com `409`, inclusive em caso de conflito detectado pelo índice durante a gravação.
- **Titularidade (IDOR).** O serviço usará o ID autenticado para restringir consultas e cancelamentos de usuários comuns às suas próprias reservas.
- **Cancelamento.** A rota alterará o status e preencherá `cancelada_em`, preservando o registro original e liberando o horário.

[Contrato da API](contrato-api.md)
