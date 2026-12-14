// Gera deploy/docker-compose.yml com o código embutido (configs.content).
// A VPS não precisa clonar o repositório nem fazer build: o Docker Manager da
// Hostinger lê este arquivo pela URL "raw" do GitHub.
// Uso: node scripts/build-compose.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB_FILES = ['index.html', 'solucoes.html', 'raio-x.html', 'ia.html', 'cases.html', 'contato.html', 'privacidade.html', 'termos.html', 'loja.html', 'checkout.html', 'entrar.html', 'conta.html', 'obrigado.html', 'redefinir.html', 'admin.html', 'styles.css', 'app.js', 'portal.js', 'favicon.svg', 'robots.txt'];
const API_FILES = readdirSync(join(root, 'api')).filter((f) => f.endsWith('.js')).sort();

let commit = 'local';
try { commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch {}

// JSON é um escalar válido em YAML; "$" vira "$$" para o Compose não interpolar.
const yamlStr = (s) => JSON.stringify(s).replace(/\$/g, '$$$$');
const cfgName = (f) => 'web_' + f.replace(/[^a-z0-9]/gi, '_');

// Carimba CSS e JS com o hash do conteúdo: arquivo novo = URL nova (cache longo seguro).
const ver = (f) => createHash('sha256').update(readFileSync(join(root, 'web', f))).digest('hex').slice(0, 8);
const stamp = (html) => html.replace(/(src|href)="(styles\.css|app\.js|portal\.js)"/g, (_, a, f) => `${a}="${f}?v=${ver(f)}"`);

const configs = { nginx_conf: readFileSync(join(root, 'web/nginx.conf'), 'utf8') };
const apiName = (f) => 'api_' + f.replace(/[^a-z0-9]/gi, '_');
for (const f of API_FILES) configs[apiName(f)] = readFileSync(join(root, 'api', f), 'utf8');
const apiMounts = API_FILES.map((f) => `      - source: ${apiName(f)}\n        target: /app/${f}`).join('\n');
for (const f of WEB_FILES) {
  const body = readFileSync(join(root, 'web', f), 'utf8');
  configs[cfgName(f)] = f.endsWith('.html') ? stamp(body) : body;
}
const webMounts = WEB_FILES.map((f) => `      - source: ${cfgName(f)}\n        target: /usr/share/nginx/html/${f}`).join('\n');

const yml = `# Gerado por scripts/build-compose.mjs. Não edite à mão.
name: g2gconsult

services:
  api:
    image: node:22-alpine
    restart: unless-stopped
    command: ["node", "--no-warnings", "/app/server.js"]
    environment:
      PORT: "3000"
      DATA_DIR: /data
      ADMIN_TOKEN: \${ADMIN_TOKEN:-}
      WHATSAPP_NUMBER: \${WHATSAPP_NUMBER:-5512997471994}
      LEAD_WEBHOOK_URL: \${LEAD_WEBHOOK_URL:-}
      ORDER_WEBHOOK_URL: \${ORDER_WEBHOOK_URL:-}
      MP_ACCESS_TOKEN: \${MP_ACCESS_TOKEN:-}
      MP_WEBHOOK_SECRET: \${MP_WEBHOOK_SECRET:-}
      EMPRESA_RAZAO: \${EMPRESA_RAZAO:-Guilherme e Gabriela Moraes Ltda}
      EMPRESA_CNPJ: \${EMPRESA_CNPJ:-}
      EMPRESA_ENDERECO: \${EMPRESA_ENDERECO:-}
      EMPRESA_EMAIL: \${EMPRESA_EMAIL:-}
      SERVICOS_CAPACIDADE: \${SERVICOS_CAPACIDADE:-4}
      SITE_URL: https://g2gconsult.com.br
      IP_SALT: \${IP_SALT:-g2g}
      TZ: America/Sao_Paulo
    labels:
      g2g.commit: "${commit}"
    configs:
${apiMounts}
    volumes:
      - g2g-data:/data
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3
    networks: [g2gnet]
    mem_limit: 128m

  web:
    image: nginx:1.27-alpine
    restart: unless-stopped
    depends_on: [api]
    labels:
      g2g.commit: "${commit}"
    configs:
      - source: nginx_conf
        target: /etc/nginx/conf.d/default.conf
${webMounts}
    networks: [g2gnet, edge]
    mem_limit: 48m

volumes:
  g2g-data:

networks:
  g2gnet:
  edge:
    external: true
    name: edge

configs:
${Object.entries(configs).map(([k, v]) => `  ${k}:\n    content: ${yamlStr(v)}`).join('\n')}
`;

mkdirSync(join(root, 'deploy'), { recursive: true });
writeFileSync(join(root, 'deploy/docker-compose.yml'), yml);
console.log(`deploy/docker-compose.yml gerado (${(yml.length / 1024).toFixed(1)} KB, commit ${commit})`);
