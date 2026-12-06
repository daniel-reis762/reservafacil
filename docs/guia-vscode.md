# Executar o ReservaFácil no VS Code

Abra a pasta do projeto no VS Code e use o terminal integrado para instalar as dependências, configurar o ambiente e iniciar o servidor. O projeto requer Node.js 22 ou superior. No Windows, use `npm.cmd` se o PowerShell bloquear o script `npm.ps1`. [Instalação e execução](../README.md#instalação-e-execução)

Com o servidor em execução, abra `http://127.0.0.1:3000` e entre com uma conta de demonstração. Para verificar a conexão com o SQLite, acesse `http://127.0.0.1:3000/api/health`. A resposta esperada é `{"status":"ok","banco":"conectado"}`. [Usuários de demonstração](../README.md#usuários-de-demonstração)

Para consultar o catálogo diretamente pela API, faça login em `POST /api/auth/login` e envie o token em `Authorization: Bearer <token>` na requisição a `GET /api/salas`. [Contrato da API](contrato-api.md#login-e-autorização)
