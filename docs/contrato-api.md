# Contrato da API REST

## Rotas disponíveis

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

O diagnóstico retorna `{"status":"ok","banco":"conectado"}`. Para requisições com corpo, envie `Content-Type: application/json`.

## Cadastro público

Envie um objeto JSON em `POST /api/auth/cadastro` com exatamente três campos obrigatórios do tipo string.

| Campo | Validação |
| --- | --- |
| `nome` | De 2 a 120 caracteres após remover espaços das extremidades |
| `email` | Endereço válido de até 254 caracteres. O servidor remove espaços das extremidades, converte o valor para minúsculas e verifica o limite de 64 bytes em UTF-8 antes do `@` na forma normalizada |
| `senha` | Ao menos 12 caracteres e até 72 bytes em UTF-8. O servidor preserva os caracteres e espaços da senha ao gerar o hash bcrypt de custo 12 |

```json
{"nome":"Maria Oliveira","email":"maria@exemplo.com","senha":"SenhaForte@2026"}
```

A resposta `201` inclui `Location: /api/usuarios/3` e `Cache-Control: no-store`. Use o corpo da resposta para obter os dados públicos da conta. Uma requisição `GET` ao caminho informado em `Location` retorna `404`.

```json
{"id":3,"nome":"Maria Oliveira","email":"maria@exemplo.com","papel":"usuario"}
```

O servidor atribui o papel `usuario`. JSON malformado, corpo que não seja objeto, campos ausentes, valores inválidos e campos extras, como `papel` ou `role`, retornam `400`. E-mail já cadastrado, inclusive em outra caixa, retorna `409` com `{"erro":"E-mail já cadastrado."}`.

O cadastro aceita 10 requisições por IP da conexão direta em 15 minutos, com contador próprio por processo. A contagem inclui JSON inválido. A resposta `429` inclui `Retry-After` em segundos. As respostas de erro do cadastro também incluem `Cache-Control: no-store`.

A conta pode usar `POST /api/auth/login` imediatamente com o e-mail e a senha do cadastro.

## Login e autorização

Envie `{"email":"usuario@reservafacil.test","senha":"<senha da conta>"}` para `POST /api/auth/login`. A senha é uma string não vazia de até 72 bytes em UTF-8. A busca do e-mail usa a comparação ASCII do SQLite e recorre à comparação de caixa Unicode quando necessário.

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

Envie `Authorization: Bearer <token>` em todas as requisições a `/api/salas` e `/api/reservas`. O token carrega o ID da conta em `sub` e os horários de emissão e expiração. O servidor verifica a assinatura com HS256, valida a expiração e consulta o papel atual no banco.

O limite de login é de 10 requisições por IP em uma janela de 15 minutos. A contagem inclui requisições com JSON inválido. Uma resposta `429` inclui `Retry-After` em segundos.

## Salas

- **Listagem e consulta.** A listagem retorna um array de salas ativas e inativas em ordem crescente de ID, com `[]` para um catálogo vazio. A consulta por ID retorna um objeto. Ambos usam os campos `id`, `nome`, `localizacao`, `capacidade`, `ativa` e `criado_em`. O banco gera `criado_em` em UTC no formato `AAAA-MM-DD HH:MM:SS`.
- **Cadastro e atualização.** Envie um objeto como `{"nome":"Sala Leste","localizacao":"Biblioteca","capacidade":12,"ativa":1}`. Nome e localização têm de 2 a 120 caracteres após remover espaços das extremidades. Capacidade é um inteiro de 1 a 300 e `ativa` é o número `0` ou `1`. O cadastro usa `ativa: 1` por padrão e retorna o objeto criado com o cabeçalho `Location: /api/salas/<id>`. O `PUT` exige os quatro campos editáveis e retorna o objeto atualizado. A unicidade do nome distingue maiúsculas de minúsculas, conforme a restrição do SQLite.
- **IDs.** Use a representação decimal de um inteiro positivo seguro, sem sinal, zeros à esquerda ou notação exponencial.
- **Exclusão.** Uma sala sem histórico retorna `204` com corpo vazio. Qualquer reserva vinculada, confirmada ou cancelada, gera `409`.

## Reservas pessoais

- **Listagem.** `GET /api/reservas` retorna `200` com um array de reservas próprias, confirmadas e canceladas, em ordem crescente de data, hora e ID. Uma conta sem reservas recebe `[]`. A listagem usa exclusivamente a identidade autenticada.
- **Consulta.** `GET /api/reservas/:id` retorna `200` com a reserva própria. O ID usa a mesma representação decimal positiva e segura dos IDs de salas. Um registro ausente ou de outro titular retorna o mesmo `404`, inclusive para administradores.
- **Criação.** `POST /api/reservas` exige um objeto JSON com apenas `sala_id` (inteiro positivo seguro), `data_reserva` (data real no formato `AAAA-MM-DD`) e `hora_inicio` (inteiro de 8 a 19). Cada reserva dura uma hora. O início deve estar estritamente no futuro no fuso `APP_TIMEZONE`, cujo padrão é `America/Sao_Paulo`. O servidor define a titularidade pelo JWT e grava o status `confirmada`. A resposta `201` contém a reserva criada e o cabeçalho `Location: /api/reservas/<id>`.
- **Cancelamento.** `PATCH /api/reservas/:id/cancelar` usa o ID da rota e dispensa corpo. A resposta `200` contém a reserva com status `cancelada` e `cancelada_em` preenchido. Uma reserva própria já cancelada retorna `409`. Um registro ausente ou pertencente a outra conta retorna `404`.

Exemplo de corpo para criação, usando uma data futura em relação ao momento da requisição.

```json
{"sala_id":1,"data_reserva":"2027-01-15","hora_inicio":14}
```

Exemplo do recurso que a API retorna na criação, na consulta, no cancelamento e em cada item da listagem.

```json
{
  "id": 5,
  "usuario_id": 2,
  "sala_id": 1,
  "data_reserva": "2027-01-15",
  "hora_inicio": 14,
  "status": "confirmada",
  "criada_em": "2026-12-04 18:00:00",
  "cancelada_em": null,
  "sala_nome": "Sala Leste",
  "sala_localizacao": "Biblioteca"
}
```

`criada_em` e `cancelada_em` são horários do SQLite em UTC, no formato `AAAA-MM-DD HH:MM:SS`. A data e a hora de início são armazenadas no formato local informado no cadastro. O nome e a localização refletem o cadastro atual da sala.

## Consultas administrativas

As duas rotas exigem `Authorization: Bearer <token>` e o papel atual `administrador`. Retornam `401` quando a autenticação está ausente ou inválida e `403` quando a conta autenticada tem outro papel. O sucesso retorna `200` com um array JSON e `Cache-Control: no-store`.

**Histórico geral.** `GET /api/admin/reservas` lista reservas confirmadas e canceladas de todos os titulares em ordem crescente de data, hora e ID. Cada item tem os campos da reserva pessoal e acrescenta `usuario_nome` para identificar o titular junto a `usuario_id`. A consulta retorna `[]` se o histórico estiver vazio.

```json
[
  {
    "id": 5,
    "usuario_id": 2,
    "usuario_nome": "Maria Oliveira",
    "sala_id": 1,
    "sala_nome": "Sala Leste",
    "sala_localizacao": "Biblioteca",
    "data_reserva": "2027-01-15",
    "hora_inicio": 14,
    "status": "cancelada",
    "criada_em": "2027-01-14 18:00:00",
    "cancelada_em": "2027-01-14 19:00:00"
  }
]
```

**Totais por sala.** `GET /api/relatorios/salas` inclui salas ativas e inativas, em ordem crescente de ID. `total_reservas` conta todos os registros da sala. `confirmadas` e `canceladas` são contagens por situação. Salas sem reservas têm zero nas três contagens. A resposta é `[]` quando não há salas.

```json
[
  {"sala_id":1,"sala_nome":"Sala Leste","sala_localizacao":"Biblioteca","total_reservas":1,"confirmadas":0,"canceladas":1},
  {"sala_id":2,"sala_nome":"Sala Oeste","sala_localizacao":"Anexo","total_reservas":0,"confirmadas":0,"canceladas":0}
]
```

## Erros

Erros retornam um objeto como `{"erro":"Sala não encontrada."}`.

| Status | Condição |
| --- | --- |
| 400 | JSON, parâmetro de URL ou dado inválido |
| 401 | Credenciais incorretas, token ausente, inválido ou expirado, ou conta do token ausente |
| 403 | Papel insuficiente para a operação |
| 404 | Sala ou rota inexistente, ou reserva ausente ou fora do escopo do titular |
| 409 | E-mail já cadastrado, nome de sala duplicado, exclusão de sala com histórico, conflito de horário, sala inativa ou reserva própria já cancelada |
| 413 | Corpo acima de 32 KB |
| 415 | Codificação do corpo incompatível |
| 429 | Limite de login ou de cadastro atingido |
| 500 | Falha interna, inclusive configuração JWT inválida para a operação ou fuso inválido no cadastro de reserva |
