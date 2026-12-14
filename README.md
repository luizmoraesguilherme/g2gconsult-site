# G2G Consult · site e API

Site de marketing da G2G Consult (g2gconsult.com.br) com front e back separados.

- `web/`: front estático (HTML, CSS e JS sem build), servido por nginx. `/api/*` é repassado para a API.
- `api/server.js`: API em Node 22 sem dependências. Guarda os pedidos de diagnóstico em SQLite (`node:sqlite`) no volume `g2g-data`.
- `deploy/docker-compose.yml`: gerado por `scripts/build-compose.mjs`, com o código embutido via `configs`. A VPS não precisa de build nem de acesso ao repositório.

## Rodar localmente

```bash
DATA_DIR=/tmp/g2g ADMIN_TOKEN=teste node api/server.js   # API na porta 3000
```

## Deploy

```bash
node scripts/build-compose.mjs   # gera deploy/docker-compose.yml
git commit -am "..." && git push
```

O projeto Docker `g2gconsult` na VPS (Docker Manager da Hostinger) lê a URL raw de `deploy/docker-compose.yml`. O container `web` entra na rede `edge`, e o Caddy do projeto `proxy` atende `g2gconsult.com.br` com HTTPS.

Variáveis do projeto na VPS:

| Variável | Para quê |
|---|---|
| `ADMIN_TOKEN` | Libera `GET /api/admin/leads` (JSON) e `?format=csv` com `Authorization: Bearer <token>` |
| `WHATSAPP_NUMBER` | Número dos botões de WhatsApp, só dígitos com DDI (ex.: 5512999999999) |
| `LEAD_WEBHOOK_URL` | Opcional: webhook do n8n que recebe cada lead novo (aviso no WhatsApp, CRM) |
| `IP_SALT` | Sal do hash de IP usado no limite de envios |

## Antes de liberar no Google

O site sobe com `noindex` em `web/index.html`, `web/privacidade.html` e `web/robots.txt`. Retirar quando o conteúdo (números de case e preços) estiver aprovado.

## Próximas fases

1. Portal do cliente com login (status do projeto, relatórios, documentos).
2. Checkout online, começando pelo diagnóstico.
