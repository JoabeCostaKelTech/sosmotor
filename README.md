# Acode

Protótipo do Hackathon Keltech: um pedido só, do mecânico no local ao guincho.
React + TypeScript (Vite), API em Node (Express) e SQLite embutido no Node.

## Rodar

Precisa do Node 22.13 ou mais novo (`nvm use`).

```bash
npm install
npm run dev
```

| Endereço | O que mostra |
| --- | --- |
| http://localhost:3000/oficinas | Landing para a oficina, com a conta de retorno |
| http://localhost:3000 | Página do motorista |
| http://localhost:3000/demo | Motorista, mecânico e guincho lado a lado |
| http://localhost:3000/demo/admin | Equipe interna |

`npm test` percorre o fluxo pela API. O botão Recomeçar, na demo, recria o histórico fictício (o mesmo acontece ao iniciar o servidor).

## Simulado nesta versão

SMS e pagamento. Com `NODE_ENV=production`, os dois são recusados até haver um provedor, e os acessos de demonstração não existem.
Regras de cobrança ficam em `shared/regras.ts`; o centro do bairro, em `server/db.ts`.

## Vercel

`vercel.json` já configura tudo: basta importar o repositório. Lá a API roda como função, sempre em modo demo
(`DEMO=1`): os acessos fictícios ficam abertos, inclusive o da equipe interna, e o banco fica na memória, então
volta ao começo quando a função dorme. Não use com dados de clientes.
