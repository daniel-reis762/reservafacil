# Contrato da API REST

## Rotas disponíveis

| Método | Rota | Status previstos para a operação | Acesso |
| --- | --- | --- | --- |
| GET | `/api/health` | 200, 500 | Público |
| POST | `/api/auth/login` | 200, 400, 401, 429 | Público |
| GET | `/api/salas` | 200, 401 | Autenticado |
| GET | `/api/salas/:id` | 200, 400, 401, 404 | Autenticado |
| POST | `/api/salas` | 201, 400, 401, 403, 409 | Administrador |
| PUT | `/api/salas/:id` | 200, 400, 401, 403, 404, 409 | Administrador |
| DELETE | `/api/salas/:id` | 204, 400, 401, 403, 404, 409 | Administrador |

O diagnóstico retorna `{"status":"ok","banco":"conectado"}`. Para requisições com corpo, envie `Content-Type: application/json`.

## Login e autorização

Envie `{"email":"usuario@reservafacil.test","senha":"<senha da conta>"}` para `POST /api/auth/login`. A senha é uma string de 1 a 72 bytes em UTF-8. O e-mail é comparado sem distinção entre maiúsculas e minúsculas no SQLite para caracteres ASCII.

O login bem-sucedido retorna `200`, com `Cache-Control: no-store` e este formato de resposta.

```json
{
  "token": "<JWT emitido pelo servidor>",
  "usuario": {
    "id": 2,
    "nome": "Usuario de Teste",
    "email": "usuario@reservafacil.test",
    "papel": "usuario"
  }
}
```

Envie `Authorization: Bearer <token>` em todas as requisições a `/api/salas`. O token carrega o ID da conta em `sub` e os horários de emissão e expiração. O servidor verifica a assinatura com HS256, valida a expiração e consulta o papel atual no banco.

O limite de login é de 10 requisições por IP em uma janela de 15 minutos. A contagem inclui requisições com JSON inválido. Uma resposta `429` inclui `Retry-After` em segundos.

## Salas

- **Listagem e consulta.** A listagem retorna um array de salas ativas e inativas em ordem crescente de ID, com `[]` para um catálogo vazio. A consulta por ID retorna um objeto. Ambos usam os campos `id`, `nome`, `localizacao`, `capacidade`, `ativa` e `criado_em`. O banco gera `criado_em` em UTC no formato `AAAA-MM-DD HH:MM:SS`.
- **Cadastro e atualização.** Envie um objeto como `{"nome":"Sala Leste","localizacao":"Biblioteca","capacidade":12,"ativa":1}`. Nome e localização têm de 2 a 120 caracteres após remover espaços das extremidades. Capacidade é um inteiro de 1 a 300 e `ativa` é o número `0` ou `1`. O cadastro usa `ativa: 1` por padrão e retorna o objeto criado com o cabeçalho `Location: /api/salas/<id>`. O `PUT` exige os quatro campos editáveis e retorna o objeto atualizado. A unicidade do nome distingue maiúsculas de minúsculas, conforme a restrição do SQLite.
- **IDs.** Use a representação decimal de um inteiro positivo seguro, sem sinal, zeros à esquerda ou notação exponencial.
- **Exclusão.** Uma sala sem histórico retorna `204` com corpo vazio. Qualquer reserva vinculada, confirmada ou cancelada, gera `409`.

## Erros

Erros retornam um objeto como `{"erro":"Sala não encontrada."}`.

| Status | Condição |
| --- | --- |
| 400 | JSON, parâmetro de URL ou dado inválido |
| 401 | Credenciais incorretas, token ausente, inválido ou expirado, ou conta do token ausente |
| 403 | Papel insuficiente para a operação |
| 404 | Sala ou rota inexistente |
| 409 | Nome duplicado ou exclusão de sala com histórico |
| 413 | Corpo acima de 32 KB |
| 415 | Codificação do corpo incompatível |
| 429 | Limite de login atingido |
| 500 | Falha interna, inclusive configuração JWT ausente ou inválida para a operação |

## Rotas planejadas

| Método | Rota | Status previstos | Acesso |
| --- | --- | --- | --- |
| POST | `/api/auth/cadastro` | 201, 400, 409 | Público |
| GET | `/api/reservas` | 200, 401 | Dono das reservas |
| GET | `/api/reservas/:id` | 200, 401, 404 | Dono da reserva |
| POST | `/api/reservas` | 201, 400, 401, 404, 409 | Usuário autenticado |
| PATCH | `/api/reservas/:id/cancelar` | 200, 401, 404, 409 | Dono da reserva |
| GET | `/api/admin/reservas` | 200, 401, 403 | Administrador |
| GET | `/api/relatorios/salas` | 200, 401, 403 | Administrador |

- O cadastro receberá `{"nome":"...","email":"...","senha":"..."}`. O servidor atribuirá o papel `usuario`.
- A reserva receberá `{"sala_id":1,"data_reserva":"2026-12-03","hora_inicio":14}`. O serviço validará datas e horários futuros no formato `AAAA-MM-DD`, com início em hora inteira de 8 a 19 e duração de uma hora.
- A propriedade das reservas será verificada com a identidade extraída do token.
