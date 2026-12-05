# Executar o ReservaFácil no VS Code

1. Abra a pasta do repositório no VS Code e confirme a versão do Node.js no terminal integrado com `node --version`. Use a versão 22 ou superior.
2. Execute `npm ci`.
3. Configure o `.env` local com as senhas fictícias de demonstração, a chave JWT aleatória e o prazo de expiração descritos no [README](../README.md).
4. Execute `npm run seed` para preparar o esquema e inserir as contas e salas fictícias.
5. Execute `npm.cmd test` no terminal do Windows.
6. Execute `npm start` e acesse `http://127.0.0.1:3000/api/health`. A resposta esperada é `{"status":"ok","banco":"conectado"}`.
7. Faça login com uma conta de demonstração e use o token retornado para consultar o catálogo. A conta administrativa também pode cadastrar, atualizar e excluir salas conforme o [contrato da API](contrato-api.md).
