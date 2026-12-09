# 🏁 Leao Brinquedos

SaaS local (LAN/Tailscale) para alugar brinquedos de drift, kart, patinete, quadriciclo e outras
categorias por tempo. O servidor local roda **servidor + SQLite**; operadores e administradores
usam **celular pelo navegador ou PWA**. Não há CDN, serviço pago ou dependência de nuvem.

A versão atual é **multi-tenant**: cada negócio tem sua própria frota, usuários, categorias, planos,
sessões, caixa e configurações. Um administrador **nunca** acessa dados de outro negócio.

## O que há de novo

- **Multi-tenant** com signup público, isolamento por `tenant_id` e superadmin separado.
- **Categorias** por negócio (Drift, Kart, Patinete, Quadriciclo + novas categorias).
- **QR Code** por brinquedo com impressão de etiquetas 5 × 5 cm, PDF A4 e leitura pela câmera.
- **Check-in/check-out visual**: encerrar escolhendo o destino do equipamento em 1 toque.
- **Cliente opcional**: em brinquedos individuais, o código do brinquedo vira o nome padrão; em coletivos, o sistema gera Criança 1, Criança 2 etc.
- **Superadmin completo**: ciclo de vida de tenants, métricas, impersonação auditada, reset/transferência de admin, comunicado global e painel **Sistema**.
- **Telefone** do usuário com máscara brasileira e E.164.
- **Som configurável** por tenant e por usuário (6 sons locais, volume, vibração e repetição).
- **Operador pode alterar status** do brinquedo com motivo e histórico (`CartStatusEvent`).
- **Nome Leao Brinquedos** em toda a interface, PWA e manifest.
- **Menu reorganizado**: Alugar (home), Em uso, Histórico e Mais; Relatórios/Caixa em **Mais → Administração**.
- **Timer livre** (0 minutos) progressivo, sem fim previsto, encerrado manualmente com valor informado.
- **Web Push** opcional para avisar o tempo esgotado com o app fechado.

---

## 0. Identidade e navegação

- Nome do app: **Leao Brinquedos** (título da aba, logo, login, manifest, health e documentação).
- Menu superior: **Alugar · Em uso · Histórico · Mais**. A rota `/` abre direto a tela de aluguel.
- **Mais → Administração** (admin): Relatórios, Caixa, Brinquedos, Categorias, Planos, QR Codes,
  Usuários e Ajustes.
- **Em uso** lista todas as sessões ativas com foto, brinquedo, cliente, timer (regressivo ou livre)
  e os botões **Renovar**, **Transferir**, **Encerrar aluguel** e **Cancelar**.

---

## 1. Início rápido (notebook servidor)

Requisitos: **Node.js >= 22.12** (recomendado Node 24), npm e um notebook na mesma rede dos
celulares (ou na tailnet do Tailscale).

```bash
cd /home/lucas/Documents/DriftApp
npm install
npm start
```

O `npm start`:

1. confere/gera `backend/.env` e segredos;
2. aplica a migração pendente com backup automático;
3. cria o superadmin na primeira execução;
4. builda o frontend quando necessário;
5. sobe o Express + Socket.IO na porta **3000** e, se houver certificado local, HTTPS em **3443**.

Saída esperada:

```text
Local:   http://localhost:3000
Rede:    http://192.168.x.x:3000
Banco:   backend/data/drift.db
```

### Credenciais

| Conta | Quando existe | Senha inicial |
|---|---|---|
| `admin` | banco novo | `admin123` (troca obrigatória) |
| admin existente | banco já em uso | sua senha atual, preservada na migração |
| `superadmin` | criado no primeiro seed | `superadmin123` (troca obrigatória) |

> **Troque a senha do superadmin imediatamente.** Em produção, defina
> `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD`, `SUPERADMIN_NAME` e `SUPERADMIN_EMAIL` no
> `backend/.env` **antes** do primeiro start. Depois de criado, alterar o `.env` não muda a senha;
> use a tela de troca de senha.

### Descobrir o IP do notebook

```bash
hostname -I
# ou
ip -4 addr show | grep inet
```

No celular, abra `http://IP-DO-NOTEBOOK:3000` (para testar) ou o HTTPS do Tailscale (para instalar
o PWA).

---

## 2. PWA no celular via HTTPS do Tailscale

O PWA precisa de contexto seguro. O caminho recomendado é o HTTPS da tailnet:

```bash
# uma única vez, se o comando abaixo der "Access denied":
sudo tailscale set --operator=$USER

# publica a porta 3000 em https://<hostname>.<tailnet>.ts.net
tailscale serve --bg 3000
tailscale serve status
```

Alternativa, executando como root:

```bash
sudo tailscale serve --bg 3000
```

O Tailscale usa certificado confiável; **não é necessário instalar CA local**.

### Instalar

- **Chrome Android:** abra a URL HTTPS → menu **⋮** → **Instalar aplicativo**.
- **Safari iOS:** abra a URL HTTPS → **Compartilhar** → **Adicionar à Tela de Início**.
- No notebook, `localhost` também é contexto seguro.

O app tem manifest **Leao Brinquedos** / **Leao Brinquedos**, modo standalone, orientação retrato,
service worker com precache do shell, `/api/*` em **NetworkOnly** e banner
**“Nova versão disponível — atualizar”**. O timer nunca é recarregado automaticamente.

### HTTPS local alternativo (sem Tailscale)

```bash
npm run cert
npm start
```

O certificado local fica em `backend/certs/` e a CA pode ser baixada em
`http://IP:3000/local-ca.crt`. Instale a CA no celular para liberar o PWA em
`https://IP:3443`.

---

## 3. Multi-tenant

### Cadastro público

Acesse `https://SEU-ENDERECO/cadastro` (ou **Criar meu negócio** na tela de login).

Ao concluir, o sistema:

1. cria o tenant com slug único;
2. cria o primeiro usuário como **admin** daquele tenant;
3. cria as categorias **Drift 🏎️, Kart 🏁, Patinete 🛴 e Quadriciclo 🏍️**;
4. cria os planos globais de **5, 10 e 15 minutos**;
5. cria as configurações iniciais;
6. autentica o admin e abre o painel.

Cada negócio começa vazio de brinquedos. O admin cadastra a frota, operadores e planos.

### Login

- O campo **Usuário ou e-mail** aceita o username ou o e-mail.
- Operador e admin herdam o tenant do próprio usuário; não existe seletor de tenant.
- Admin cria operadores em **Mais → Usuários**; o `tenant_id` é sempre o do admin logado.
- Negócio desativado bloqueia login e invalida tokens/sockets existentes.

### Superadmin

O superadmin não é um admin de negócio. Ele acessa **Negócios** e **Sistema**.

**Negócios**
- métricas globais: tenants ativos, total de brinquedos e sessões do dia;
- cria negócios (tenant + admin inicial + categorias/planos + telefone obrigatório);
- suspende, reativa, faz soft delete, restaura e faz hard delete (com segunda confirmação pelo slug/nome);
- transfere o admin para outro usuário do tenant;
- gera senha temporária para o admin (troca obrigatória no primeiro login);
- entra no tenant em **impersonação auditada** com motivo; o acesso fica em `audit_logs` com início/fim;
- publica **comunicado global** exibido no dashboard de todos os tenants.

**Conta**
- o ícone de chave no topo do superadmin abre **Alterar senha**;
- rota `PUT /api/superadmin/password` valida a senha atual com bcrypt (mínimo 6) e registra em `audit_logs`.

**Sistema**
- hostname, IPs, uptime, versão, URL do Tailscale Serve, HTTPS/secure context;
- conexões WebSocket, tamanho do banco, último backup, espaço livre;
- tail de logs e download de log;
- botões **Rodar backup agora**, **Baixar backup** e **Baixar log**.

Fora da impersonação, o superadmin **não** acessa `/api/dashboard`, sessões, caixa, relatórios ou
qualquer dado operacional (a API responde 403). A impersonação gera um token temporário de admin e
um registro de auditoria; ao sair, o acesso é encerrado e o token deixa de funcionar.

### Isolamento

- O middleware de autenticação injeta `req.tenantId` a partir do usuário.
- Toda consulta operacional inclui `tenant_id`.
- Rotas por ID validam o tenant antes de qualquer operação e retornam **404** quando o recurso é de
  outro negócio (não 403, para não revelar existência).
- Socket.IO usa salas `tenant:<id>`; dashboard e avisos de timer são emitidos só para a sala do
  tenant.
- Configurações, fechamentos de caixa e eventos também são por tenant.
- Backups do banco são exclusivos do superadmin no menu **Sistema**; o admin do tenant não vê
  infraestrutura, logs nem download do banco. O comando `npm run backup` continua disponível no
  notebook.

---

## 4. Categorias e planos

- **Mais → Categorias**: criar, editar, ativar/desativar. Categorias com brinquedos não são apagadas;
  são desativadas para preservar o histórico.
- Todo brinquedo exige uma categoria; o card mostra **cor + ícone + nome**.
- **Mais → Brinquedos**: além de código, foto e status, cada brinquedo aceita uma
  **descrição breve** opcional (ex.: “Carrinho vermelho”). Ela aparece abaixo do código nos cards do
  painel e do cadastro — útil quando a foto não carrega.
- A tela **Alugar** tem busca por código/descrição e filtros por categoria; a lista mostra apenas
  brinquedos prontos para uma nova entrada.
- A aba **Em uso** tem **Renovar** (para timers com fim previsto), **Transferir**, **Encerrar** e
  **Cancelar** (sem cobrança), e atualiza por Socket.IO.
- **Mais → Planos**: um plano pode ser:
  - **global** (`category_id = NULL`): vale para todas as categorias;
  - **específico**: aparece e é aceito somente para brinquedos daquela categoria.
- O seletor de plano no início/renovação mostra globais + específicos da categoria do brinquedo.
- O backend também valida: mandar um plano de outra categoria retorna 400.

Categorias iniciais:

| Categoria | Ícone | Cor |
|---|---|---|
| Drift | 🏎️ | `#f97316` |
| Kart | 🏁 | `#2563eb` |
| Patinete | 🛴 | `#16a34a` |
| Quadriciclo | 🏍️ | `#7c3aed` |

---

## 5. Operação: alugar, encerrar e check-in/out

### Iniciar aluguel

- Ao entrar no app, a rota `/` abre **Alugar**. O dashboard antigo foi retirado do menu; `/dashboard`
  redireciona para a tela de aluguel.
- **Escanear QR Code** abre a câmera em um modal na própria tela, sem trocar de rota. Ao ler o QR,
  o modal fecha, a busca abre e o brinquedo é selecionado automaticamente para iniciar o aluguel.
- **Ver lista de brinquedos** tem o mesmo destaque do botão de QR e abre a busca por
  código/descrição, com filtros por categoria e grade compacta (apenas brinquedos prontos para alugar).
- Pelo QR impresso: abrir a etiqueta leva à tela do brinquedo e a **Iniciar aluguel agora** continua
  disponível como antes.
- O nome do cliente é **opcional**; se vazio, a UI mostra **“Cliente não informado”**.
- Escolha plano (filtrado pela categoria) ou valor avulso.
- Em **Outro valor**, digite **0 minutos** para iniciar um **timer livre**: o tempo conta para cima,
  não tem fim previsto e não gera alertas automáticos. O valor é digitado no encerramento.
- O timer começa no servidor; fechar o app não interrompe.

### Encerrar (check-in)

Ao encerrar, o operador escolhe em **1 toque** o destino:

1. **Voltar para Disponível**
2. **Enviar para Carregamento**
3. **Enviar para Manutenção**

O pagamento pode ser recebido no encerramento ou ficar pendente no histórico. O brinquedo vai para o
status escolhido independentemente do pagamento. Em timer livre, o operador informa o **valor a
cobrar** no encerramento; a duração decorrida aparece no modal.

### Cancelar e transferir (Em uso)

- **Cancelar**: encerra a sessão na hora, grava status `cancelada`, zera o valor e qualquer
  adiantado, e registra motivo + valores anteriores no `SessionEvent`. Nada entra no caixa.
- **Transferir**: escolhe um brinquedo de destino com vaga. O `session_events` registra de onde veio
  e para onde foi; o timer, o início e o término previsto **não são resetados**. A sessão mantém o
  mesmo ID e apenas o `cart_id` muda.
- Operadores podem cancelar/transferir a sessão ativa. Cancelar uma sessão já encerrada (correção de
  histórico) continua exclusivo do admin.

### Outros status e menu ⋮

- **Carregando:** o operador pode fazer check-in pelo scan com **Marcar como Disponível**.
- **Manutenção:** somente admin libera pelo scan, com campo de observação.
- Em todo card há um menu **⋮** com os status válidos (disponível ↔ carregando ↔ manutenção)
  quando não há sessão ativa. Entrar em manutenção exige motivo (bateria, motor, pneu, estrutura ou
  outro + observação) e grava um `CartStatusEvent`.
- Em brinquedo em uso o botão fica desabilitado com o aviso **“Encerre a sessão primeiro”**.
- O histórico do modal de status mostra as últimas mudanças e o autor.
- **Disponível:** oferece **Iniciar aluguel agora**.
- **Em uso:** oferece **Renovar**, **Encerrar**, **Registrar pagamento** e **Editar cliente**.

### QR sem câmera

O modal do scanner sempre mostra o campo **“Sem câmera? Digite o código”**. Digitar `D01`, por
exemplo, seleciona o mesmo brinquedo sem abrir a câmera. A rota antiga `/scan` redireciona para a
tela de Alugar; os links de etiquetas (`/scan/<token>`) continuam funcionando.

---

## 6. QR Codes e etiquetas

A tela **Mais → QR Codes** (admin) mostra todos os brinquedos, agrupados por categoria.
No topo há o **QR Code para os Pais**: gera um pôster A4 com QR grande, o endereço dinâmico
`/acompanhar/<slug>` e o texto “Acompanhe o tempo do seu filho!”.

Cada brinquedo tem um `qr_token` opaco (UUID v4), independente do ID numérico. O QR aponta para:

```text
https://SEU-ENDERECO/scan/<qr_token>
```

Ações:

- **Imprimir QR:** abre a impressão do navegador com uma etiqueta de **5 × 5 cm**
  (QR + código + categoria + nome do negócio).
- **Baixar PNG:** gera um PNG da etiqueta no próprio navegador.
- **Imprimir todos (PDF):** o backend gera um **PDF A4** com uma etiqueta por brinquedo, em grade
  (3 colunas × 4 linhas, 12 por página), usando `pdfkit` + `qrcode`.

O QR gerado usa o **origin atual** do navegador. Se você abrir o admin pelo Tailscale, a etiqueta
já aponta para o Tailscale. Se abrir por `localhost`, a etiqueta apontará para localhost e não
funcionará no celular; gere novamente pelo endereço HTTPS correto.

### Scan

1. Na tela **Alugar**, toque em **Escanear QR Code**. A câmera abre em um modal, sem trocar de rota.
2. Permita a câmera; o app lê a URL e chama `GET /api/scan/:qr_token` autenticado.
3. O modal fecha, a busca de brinquedos abre e o equipamento lido fica selecionado para o aluguel.
4. Se o token for de outro negócio: **“QR não reconhecido neste negócio.”**
5. Se a câmera falhar, use o código manual no próprio modal do scanner.

A câmera exige HTTPS (Tailscale) ou `localhost`. `html5-qrcode` funciona em Chrome Android e Safari
iOS sem app nativo.

---

## 7. Cliente opcional

- Em brinquedos individuais (capacidade 1), o campo é **“Nome do cliente (opcional, padrão: ID do brinquedo)”**.
- Se ficar vazio, o backend salva o **código do brinquedo** como nome (ex.: `D01`, `P01`), permitindo
  consultar pelo Portal do Cliente usando esse código.
- Em equipamentos coletivos, se ficar vazio o backend atribui **Criança 1**, **Criança 2** etc.
- Nomes digitados pelo operador são sempre preservados.
- **Editar nome do cliente** disponível para admin e operador no menu de ações do histórico e na
  tela do scan. A alteração gera um `SessionEvent` do tipo `edicao_cliente`.
- Registros antigos sem nome continuam aparecendo como **Sem identificação** nos relatórios.

---

## 7.1 Telefone, som e vibração

- O cadastro público exige telefone do admin no formato **(DD) 9XXXX-XXXX**; o backend salva em
  E.164 (`+55DD9XXXXXXXX`). Operadores podem ficar sem telefone.
- O telefone aparece no perfil, na lista de usuários e no painel de negócios do superadmin.
- Admin define em **Ajustes** o som padrão, o pré-alerta (60/30/desligado) e a repetição até
  dispensar.
- Cada usuário escolhe em **Mais → Som e vibração** o som, o volume (0–100) e se quer vibrar.
  Os seis sons são arquivos WAV locais (`beep`, `sino`, `alarme`, `bipe-duplo`, `apito`,
  `campainha`) e tocam via Web Audio API. O áudio é desbloqueado no primeiro toque.
- As preferências ficam no banco e valem no próximo alerta, inclusive após fechar/reabrir o PWA.

## 7.2 Menu Sistema (superadmin)

O menu **Sistema** é exclusivo do superadmin e concentra hostname, IPs, uptime, versão, URL do
Tailscale Serve, HTTPS/secure context, conexões WebSocket, tamanho do banco, último backup, espaço
livre, tail de logs, download de log/backup e **Rodar backup agora**. O painel do tenant mostra
apenas o indicador verde/vermelho **Sistema operacional**.

## 7.3 Web Push (notificações em segundo plano)

- Backend usa `web-push` + chaves **VAPID** (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT`). Gere com `npx web-push generate-vapid-keys --json` e coloque no
  `backend/.env` (as chaves já foram geradas neste ambiente).
- `users.push_enabled` nasce **1 (ativado)**. Após o login, se a permissão do navegador
  estiver em `default`, o app mostra o **soft prompt** “Fique atento aos tempos!…” com
  **Agora não** e **Ativar Notificações**. O “Agora não” grava `push_enabled=0` e dispensa
  o prompt naquele dispositivo.
- Se a permissão já estiver `granted`, o app tenta inscrever o dispositivo automaticamente;
  se estiver `denied`, mostra instruções no lugar do prompt.
- `GET /api/push/status?endpoint=...` informa se **aquele dispositivo** tem inscrição ativa;
  `PATCH /api/push/preferences` grava a preferência. O toggle de Ajustes usa esse status real.
- No iOS Safari sem PWA instalado, o soft prompt avisa: “Para receber notificações no iPhone,
  adicione o app à tela de início primeiro.”
- Tabela `push_subscriptions`: uma inscrição por dispositivo, vinculada a usuário e tenant.
- Rotas: `GET /api/push/public-key`, `GET /api/push/status`, `POST /api/push/subscribe`,
  `DELETE /api/push/unsubscribe`, `POST /api/push/test`.
- O loop de expiração roda no Node.js de forma independente do frontend (a cada 1 s; não depende de WebSocket nem de requisição do app).
- Quando um timer **com fim previsto** chega a zero, o backend envia:
  `Tempo Esgotado!` / `O tempo no brinquedo [NOME] acabou.` / URL `/em-uso`.
- O payload é intencionalmente enxuto (somente `title`, `body` e `url`), bem abaixo do limite de 4 KB.
- O service worker gerado importa `push-sw.js` e trata `push` e `notificationclick`, abrindo/focando
  o PWA em `/em-uso`, toca o alarme local conforme a preferência do usuário e não duplica a notificação nativa.
- O frontend **não** cria notificação nativa em paralelo; apenas o backend envia o Web Push. O Service Worker é o único responsável por `showNotification`.
- Com a tela bloqueada, o sistema operacional toca o som padrão da notificação. Web Audio customizado não roda em segundo plano; ao abrir pela notificação, o app toca o alarme configurado.
- Em **Ajustes → Alertas** e também em **Mais → Som e vibração**, o usuário liga/desliga push,
  envia notificação de teste e vê o estado da permissão.
- No iOS, o PWA precisa estar **instalado na Tela de Início** para receber Web Push. O toggle só
  funciona em HTTPS confiável (Tailscale) ou localhost.
- Se o usuário bloquear a permissão, o app mostra instruções para liberar nas configurações do
  navegador/PWA.

### Diagnóstico: “push não chega”

O envio depende de uma inscrição real em `push_subscriptions`. Se não houver nenhuma,
o backend registra:

```text
[push] tenant 1: inscrições encontradas=0
[push] nenhuma inscrição encontrada (tenant=1).
[push] timer 4/D01: enviados=0 falhas=0
```

Verifique:

```sql
SELECT COUNT(*) FROM push_subscriptions;
```

Se o contador estiver em `0`:

1. abra o PWA e vá em **Ajustes → Alertas** ou **Mais → Som e vibração**;
2. ative **Notificações push**;
3. permita no navegador;
4. toque em **Enviar notificação de teste**.

O app também re-sincroniza automaticamente uma inscrição que já exista no
navegador, mesmo que `push_enabled` esteja `0` após uma restauração de banco.

O backend agora registra, para cada envio:

- quantidade de inscrições encontradas;
- usuário, tenant e host do endpoint;
- tamanho do payload;
- status HTTP de sucesso/falha;
- remoção automática de inscrições com status **403, 404 ou 410**.
Se a permissão estiver bloqueada, libere nas configurações do Chrome/Safari;
no iPhone, instale o PWA na Tela de Início.

### Teste de push com atraso de 10 segundos

Com o app fechado/minimizado e uma inscrição ativa:

```bash
curl -X POST http://localhost:3000/api/push/test \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"delay_seconds":10}'
```

A resposta é **202** e a notificação é agendada no backend. Bloqueie a tela do celular durante os
10 segundos; o push deve chegar pelo sistema operacional, sem depender do Socket.IO. O log do
servidor mostra `[push] teste manual ... enviados=... falhas=...`.

### Se aparecer “Notificações push não estão configuradas no servidor”

1. Confira as chaves no `backend/.env`:
   ```bash
   grep '^VAPID_' backend/.env
   ```
2. Se estiverem vazias, gere:
   ```bash
   npm run vapid:generate
   ```
   Para substituir chaves existentes (invalida inscrições antigas):
   ```bash
   npm run vapid:generate -- --force
   ```
3. Reinicie o servidor com `npm start`. No boot deve aparecer:
   ```text
   [push] VAPID configurado; Web Push habilitado.
   ```
4. Teste a rota autenticada:
   ```bash
   curl -H "Authorization: Bearer <token>" \
     http://localhost:3000/api/push/public-key
   ```
   Ela deve retornar `{ "publicKey": "..." }` com HTTP 200.
5. O backend também relê `backend/.env` em runtime se o processo tiver subido antes das
   chaves. Ainda assim, reinicie após trocar as chaves.
6. No Docker, o `docker-compose.yml` carrega `backend/.env` via `env_file`; as chaves
   não precisam ficar no `.env` da raiz.

## 7.4 Equipamentos coletivos

- `carts.capacidade_maxima = 1` mantém o comportamento dos brinquedos de drift.
- Valores maiores (ex.: 10) permitem várias sessões ativas simultâneas no mesmo equipamento.
- Cada sessão tem seu próprio cliente, plano, timer e encerramento.
- O status é derivado:
  - **disponível**: nenhuma sessão ativa;
  - **em uso**: 1..capacidade-1 sessões;
  - **lotado**: capacidade atingida.
- Em equipamentos coletivos, `cliente_nome` é opcional. Se ficar em branco, o backend atribui automaticamente **Criança 1**, **Criança 2** etc., sem repetir números entre sessões ativas do mesmo brinquedo.
- A aba **Em uso** agrupa o resumo de ocupação (`Pula-Pula: 3/10`) e lista uma linha por criança.
- O push é enxuto e abre diretamente em `/em-uso`; o alarme local é tocado conforme a preferência ao abrir o app.

## 7.5 Portal do Cliente (QR Code global)

- Página pública: `/acompanhar/<tenantSlug>`.
- Não exige login e fica fora do layout restrito.
- Fluxo:
  1. o pai digita o nome da criança;
  2. vê equipamento, nome mascarado e segundos restantes;
  3. o cronômetro atualiza sozinho a cada segundo e consulta o servidor a cada 15 s;
  4. abaixo de 5 min fica laranja; abaixo de 1 min fica vermelho e pisca;
  5. ao zerar, mostra “O tempo do(a) [Nome] acabou! Por favor, vá até o operador.”
- O nome é salvo em `localStorage` por tenant para abrir direto na próxima vez.
- Endpoint: `GET /api/public/status/:tenantSlug?name=<nome>`.
  - normaliza maiúsculas e acentos (“joao” encontra “João”);
  - retorna somente `estabelecimento`, `nome` mascarado, `equipamento`, `segundosRestantes` e `tempoLivre`;
  - não retorna valor, operador, ID, telefone ou outras crianças;
  - nomes duplicados retornam um alerta para falar com o operador;
  - limite de **20 requisições/minuto por IP**.
- O QR global usa `window.location.origin`, então funciona tanto no IP local quanto no domínio Tailscale.

## 8. Perfis e permissões

| Ação | Superadmin | Admin do tenant | Operador |
|---|---|---|---|
| Criar/desativar tenant | ✅ | ❌ | ❌ |
| Ver/gerenciar dados operacionais | ❌ (só impersonação) | ✅ (próprio tenant) | ✅ (próprio tenant) |
| Criar/editar brinquedos, planos, categorias | ❌ | ✅ | ❌ |
| Gerenciar usuários | ❌ | ✅ | ❌ |
| Iniciar/renovar/encerrar sessão | ❌ | ✅ | ✅ |
| Registrar pagamento | ❌ | ✅ | ✅ |
| Desmarcar pagamento / editar valor | ❌ | ✅ | ❌ |
| Cancelar sessão ativa (sem cobrança) / transferir | ❌ | ✅ | ✅ |
| Cancelar sessão já encerrada / excluir sessão | ❌ | ✅ | ❌ |
| Caixa, relatórios, configurações | ❌ | ✅ | ❌ |
| QR Codes / imprimir etiquetas | ❌ | ✅ | ❌ |
| Alterar status do brinquedo (sem sessão) | ❌ | ✅ | ✅ |
| Ver infraestrutura/logs/backups | ✅ (Sistema) | ❌ | ❌ |
| Impersonar admin e resetar senha | ✅ | ❌ | ❌ |
| Comunicado global | ✅ | ❌ | ❌ |

---

## 9. Banco, migração e rollback

O schema atual inclui:

- `tenants`, `categories`, `users` (com `superadmin`), `carts`, `pricing_plans`, `sessions`,
  `session_events`, `settings`, `cash_closures`, `schema_migrations`;
- v4: `tenants.excluido_em`, `users.telefone`, `cart_status_events`, `audit_logs`,
  `user_sound_preferences`, `global_announcements`;
- `tenant_id` indexado e com FK em todas as tabelas operacionais;
- `carts.category_id` obrigatório, `carts.qr_token` único, `pricing_plans.category_id` opcional;
- `sessions.cliente_nome` nullable;
- `settings` com PK `(tenant_id, chave)` e caixa único por `(tenant_id, data)`.

A migração é automática, transacional e idempotente. Ela detecta banco legado, cria um backup
`backend/backups/pre-migration-*.db` e associa todos os dados existentes ao tenant **Meu Negócio**
(`default`). O admin atual continua no tenant default; o superadmin é criado pelo seed.

Detalhes e rollback: **[backend/migrations/MIGRACAO.md](backend/migrations/MIGRACAO.md)**.
Schema de referência: **[001_multi_tenant.sql](backend/migrations/001_multi_tenant.sql)** (v3), **[002_superadmin_system_sounds.sql](backend/migrations/002_superadmin_system_sounds.sql)** (v4), **[003_timer_livre_push.sql](backend/migrations/003_timer_livre_push.sql)** (v5), **[004_superadmin_password_audit.sql](backend/migrations/004_superadmin_password_audit.sql)** (v6), **[005_push_enabled.sql](backend/migrations/005_push_enabled.sql)** (v7), **[006_capacidade_coletiva.sql](backend/migrations/006_capacidade_coletiva.sql)** (v8), **[007_descricao_brinquedo.sql](backend/migrations/007_descricao_brinquedo.sql)** (v9) e **[008_transferencia_sessao.sql](backend/migrations/008_transferencia_sessao.sql)** (v10).

### Restauração manual

```bash
# pare o servidor
cp backend/data/drift.db backend/backups/antes-restauracao.db
cp backend/backups/pre-migration-AAAAMMDD-HHMMSS.db backend/data/drift.db
rm -f backend/data/drift.db-wal backend/data/drift.db-shm
npm start
```

Backups automáticos continuam rodando diariamente (horário/retenção em `backend/.env`). O
superadmin pode criar/baixar backups no menu **Sistema**; o admin do tenant não.

---

## 10. Testes

### Automatizados

```bash
npm test
```

**42 testes** cobrem autenticação/refresh, rate limit, adiantado, renovação, encerramento, caixa, isolamento entre
tenants, signup público, suspensão/bloqueio, impersonação auditada, reset/transferência de admin,
soft/hard delete, métricas, comunicado global, categorias, planos por categoria, QR/PDF, check-in,
destino do brinquedo, telefone, preferências de som, mudança de status com `CartStatusEvent`, timer livre, inscrição push, portal público seguro e alteração de senha auditada do superadmin.

### Manual no celular (via Tailscale)

Antes de começar: `npm start`, `tailscale serve --bg 3000`, abra o HTTPS no celular.

**Multi-tenant**
- [ ] Abrir `/cadastro`, criar “Praça Teste” com um admin novo; o painel abre com 4 categorias e
      3 planos e **0 brinquedos**.
- [ ] Sair e entrar com o admin do tenant default; a frota dele não aparece para a Praça Teste.
- [ ] Entrar como `superadmin`; criar um negócio pelo botão **Novo negócio**; ver os negócios; desativar a Praça Teste; tentar usar o token
      antigo (deve cair no login); reativar.
- [ ] Logar como operador de um tenant e confirmar que ele só vê a frota/histórico daquele tenant.

**Categorias**
- [ ] Admin cria “Bicicleta”; ela aparece no cadastro de brinquedo.
- [ ] Cadastrar brinquedo com Bicicleta; o card mostra ícone/cor.
- [ ] Na tela **Alugar**, filtrar por Bicicleta e confirmar que só aparecem brinquedos da categoria.
- [ ] Criar plano específico de Bicicleta e um global; iniciar aluguel de Bicicleta e conferir que
      só aparecem os dois.
- [ ] Tentar iniciar Bicicleta com plano de Drift (API/console) deve falhar.

**QR / check-in**
- [ ] Admin abre **QR Codes**; imprime uma etiqueta (5 × 5 cm) e baixa o PDF A4.
- [ ] Escanear o QR de brinquedo disponível; iniciar aluguel.
- [ ] Escanear brinquedo em manutenção: não deve permitir aluguel; admin libera com observação.
- [ ] Escanear brinquedo em uso; encerrar e escolher **Carregamento**; escanear de novo e tocar em
      **Marcar como Disponível**.
- [ ] Escanear o QR de outro tenant: deve mostrar “QR não reconhecido neste negócio”.
- [ ] Negar a permissão da câmera e usar o código manual; o fluxo deve continuar.

**Cliente opcional**
- [ ] Iniciar sem nome; card/histórico mostram “Cliente não informado”.
- [ ] Editar o nome no histórico; conferir a alteração e o evento de auditoria.
- [ ] Iniciar um brinquedo individual sem nome e confirmar que o nome exibido é o código; consultar esse código no Portal do Cliente.

**Superadmin / Sistema**
- [ ] Suspender um tenant; admin e operador recebem **403** com mensagem de negócio suspenso.
- [ ] Entrar como admin de um tenant com motivo; confirmar o banner **Modo suporte**; sair e voltar ao superadmin.
- [ ] No menu **Sistema**, conferir hostname/IP/uptime/Tailscale/HTTPS/WebSocket/banco/backup/espaço, baixar log e rodar backup.
- [ ] Resetar senha do admin; entrar com a senha temporária e confirmar a troca obrigatória.
- [ ] Transferir admin para outro usuário; confirmar que o novo usuário entra como admin.
- [ ] Publicar comunicado global e conferir o banner no dashboard de outro tenant.
- [ ] Soft delete, restaurar e hard delete (com segunda confirmação) de um tenant de teste.
- [ ] No topo do superadmin, abrir **Alterar senha**, errar a senha atual (erro claro), depois trocar com uma senha de 6+ caracteres e confirmar o toast de sucesso.

**Telefone e som**
- [ ] Cadastro público sem telefone é recusado; com **(DD) 9XXXX-XXXX** é aceito e salvo em E.164.
- [ ] Operador sem telefone é aceito; telefone aparece no perfil e na listagem do superadmin.
- [ ] Em **Mais → Som e vibração**, escolher sino, volume 35, desligar vibração e testar cada som.
- [ ] Recarregar o PWA e confirmar que som/volume/vibração continuam salvos.
- [ ] Admin ajusta som padrão, pré-alerta 60/30/desligado e repetição até dispensar; o próximo alerta usa a preferência.

**Status do brinquedo**
- [ ] Operador abre **⋮** em um brinquedo disponível e envia para manutenção com motivo **pneu** + observação.
- [ ] Card mostra manutenção; tentar iniciar aluguel deve falhar; histórico do modal mostra o evento.
- [ ] Em brinquedo em uso, o botão **⋮** está desabilitado com o aviso “Encerre a sessão primeiro”.
- [ ] Voltar para disponível/carregando e conferir cada transição.

**Equipamentos coletivos**
- [ ] Cadastrar um equipamento com capacidade 10.
- [ ] Iniciar João (15 min) e Maria (10 min) sem encerrar João.
- [ ] Iniciar uma terceira entrada sem nome e confirmar que aparece como **Criança 1** automaticamente.
- [ ] Confirmar 2 cards independentes em **Em uso** e o resumo de ocupação.
- [ ] Encerrar apenas João; Maria continua e o equipamento segue em uso.
- [ ] Tentar adicionar além da capacidade; deve ser recusado.
- [ ] Encerrar Maria; o equipamento volta para disponível.

**Identidade, menu e timer livre**
- [ ] Título/logo/manifest mostram **Leao Brinquedos**.
- [ ] Login cai direto em **Alugar**; o menu mostra **Alugar, Em uso, Histórico, Mais** e não existe mais **Início**.
- [ ] A tela **Em uso** lista todos os aluguéis ativos com foto e timer; **Renovar**, **Transferir**, **Encerrar** e **Cancelar** funcionam.
- [ ] Filtrar por Drift + Disponível, navegar para Histórico e voltar: os filtros continuam ativos.
- [ ] Iniciar com **0 minutos** mostra **Timer livre**, conta para cima, continua sem fim previsto e
      só encerra no botão; digitar o valor no encerramento atualiza o caixa.

**Web Push**
- [ ] Ao entrar pela primeira vez com permissão `default`, o soft prompt aparece automaticamente.
- [ ] Tocar em **Ativar Notificações**, conceder e confirmar a inscrição no banco e o toast.
- [ ] Tocar em **Agora não** e confirmar que o prompt não reaparece naquele dispositivo.
- [ ] Em Ajustes → Alertas (ou Mais → Som e vibração), o toggle reflete o status real do dispositivo; se a permissão estiver bloqueada, aparecem as instruções de Chrome/Safari.
- [ ] Tocar em **Enviar notificação de teste** com o app em segundo plano e ver a notificação.
- [ ] Fechar o PWA, deixar um timer curto zerar e confirmar a notificação nativa.
- [ ] Tocar na notificação e confirmar que abre o app em `/em-uso`, com apenas uma notificação e o alarme local tocando.
- [ ] Desativar push e confirmar que não recebe mais; no iPhone, testar com o PWA instalado na Tela de Início.

**Portal do Cliente**
- [ ] Iniciar “Pedro” em um pula-pula e abrir `/acompanhar/<slug>` sem login.
- [ ] Consultar “Pedro” e ver equipamento, nome mascarado e timer diminuindo.
- [ ] Recarregar a página e confirmar que o nome salvo consulta automaticamente.
- [ ] Testar menos de 5 min (laranja), menos de 1 min (vermelho/piscando) e tempo zerado.
- [ ] Digitar um nome inexistente e confirmar que nenhum dado é revelado.
- [ ] Criar dois “João” ativos e confirmar o alerta de nome duplicado.
- [ ] Em **QR Codes**, gerar o pôster e conferir a URL dinâmica e a impressão em PDF.

**Não regressões**
- [ ] Timer continua no servidor ao fechar/abrir o app.
- [ ] Renovação soma tempo e mantém o adiantado; adicional fica pendente.
- [ ] Caixa/fechamento e relatórios batem com os pagamentos.
- [ ] PWA continua instalável e o banner de atualização aparece após um novo build.

---

## 11. Variáveis de ambiente (`backend/.env`)

```env
PORT=3000
HOST=0.0.0.0
TZ=America/Fortaleza
JWT_SECRET=...
JWT_REFRESH_SECRET=...
DB_PATH=data/drift.db
UPLOAD_DIR=uploads
BACKUP_DIR=backups
LOG_PATH=logs/leaobrinquedos.log
TAILSCALE_URL=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:contato@leaobrinquedos.local

SUPERADMIN_USERNAME=superadmin
SUPERADMIN_PASSWORD=superadmin123
SUPERADMIN_NAME=Superadministrador
SUPERADMIN_EMAIL=

BACKUP_HOUR=3
BACKUP_RETENTION_DAYS=30
ACCESS_TOKEN_TTL=12h
REFRESH_TOKEN_TTL=30d
BCRYPT_ROUNDS=10
MAX_UPLOAD_MB=6
TRUST_PROXY=0
```

Use `TRUST_PROXY=1` apenas atrás de proxy reverso. Para HTTPS local: `HTTPS_PORT=3443`,
`HTTPS_CERT` e `HTTPS_KEY`.

---

## 12. Scripts

```bash
npm start       # servidor com supervisor + build
npm run dev     # servidor em watch + Vite
npm run build   # build do PWA
npm test        # testes backend
npm run seed    # garante dados iniciais/superadmin e migra se preciso
npm run backup  # cria backup manual global
npm run cert    # gera CA/certificado local
```

---

## 13. Segurança e limitações

- JWT de acesso curto + refresh httpOnly; `token_version` invalida sessões em senha/tenant inativo.
- Senhas com bcrypt; troca obrigatória no primeiro acesso de contas semeadas.
- Rate limit global e no login/signup.
- Autorização por tenant no backend, não só na UI.
- Uploads usam nomes aleatórios; o diretório `/uploads` é público para exibir fotos.
- O painel de tenants e o menu Sistema são exclusivos do superadmin; logs/backups ficam no notebook.
- A impersonação é auditada e expira ao sair; o token de suporte deixa de funcionar após o fim.
- Telefones são armazenados em E.164 (+55DD9XXXXXXXX).
- O app foi feito para uma praça/rede local; não há billing, e-mail transacional ou recuperação de
  senha por e-mail.
- O QR lê a câmera via HTTPS; HTTP puro no celular mostra apenas o fallback manual.

---

## 14. Problemas comuns

| Problema | Causa/solução |
|---|---|
| “Access denied” no Tailscale | `sudo tailscale set --operator=$USER` ou `sudo tailscale serve --bg 3000`. |
| PWA não instala | Use HTTPS do Tailscale ou localhost; HTTP no celular não é contexto seguro. |
| Câmera não abre | Permita a câmera no navegador; em iOS/Android use HTTPS. O campo manual continua disponível. |
| QR abre “não reconhecido” | O QR é de outro negócio, foi excluído ou a etiqueta foi gerada em outro endereço. Gere novamente pelo HTTPS correto. |
| QR aponta para localhost | A etiqueta foi impressa pelo admin em `localhost`; abra o admin pelo Tailscale e baixe novamente. |
| Foto não aparece no celular | A API devolve `/uploads/...` relativo ao domínio atual; URLs antigas com `localhost`/IP são normalizadas automaticamente. Se o arquivo não existir, o card mostra o placeholder de brinquedo em vez de imagem quebrada. Confirme se a foto está em `backend/uploads`. |
| Admin não vê backups | Backups/infra ficam no menu **Sistema** exclusivo do superadmin; o admin do tenant vê apenas o indicador de sistema. |
| Login de tenant inativo | O superadmin precisa reativar o negócio. |
| Porta 3000 em uso | Feche o outro processo ou altere `PORT`. |
| Migração falhou | O rollback automático manteve o schema; restaure o `pre-migration-*.db` conforme `MIGRACAO.md`. |
| Tenant suspenso | Superadmin deve reativar; o login retorna 403 com a mensagem de suspensão. |
| Sons não tocam no iPhone | Toque na tela primeiro para desbloquear o AudioContext; verifique volume e preferências. |
| Botão ⋮ do brinquedo desabilitado | Há sessão ativa; encerre a sessão primeiro. |
