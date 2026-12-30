# ZonaDub — Guia de deploy (pelo celular)

Este guia coloca o ZonaDub no ar em duas etapas:

- **Etapa 1 (hoje):** GitHub + Vercel, sem nenhuma chave. O site abre público
  em **modo demo** — perfeito para testar a interface no seu celular e mandar o
  link para outras pessoas verem.
- **Etapa 2 (real):** ligar o Firebase. Com as variáveis preenchidas, o app
  inteiro passa a ser real: login Google, @ único, feed, coletivos,
  mensagens, flyers, locais, playlists, notificações e uploads
  compartilhados entre as pessoas em tempo real.

> ⚠️ **Aviso honesto antes de começar**
>
> - **Só Vercel = demo.** Os dados são de exemplo (Marina, Paulo, flyers de
>   teste…), ficam só no aparelho de quem abre, resetam ao recarregar e **não**
>   são compartilhados entre pessoas. O login Google é simulado.
> - **Com Firebase (Etapa 2):** tudo real e compartilhado — login Google,
>   registro com @ único, posts/tunes/flyers, coletivos (1 por conta),
>   conversas, playlists, locais favoritos, notificações, créditos do
>   anúncio (ainda simulado, saldo salvo) e uploads de mídia no Cloudinary
>   (gratuito — o Firebase Storage passou a exigir o plano Blaze).
> - **Obrigatório publicar regras + índices** (passo 2.7): sem isso o app
>   real não lê nem grava. Sem as variáveis do Firebase, continua demo.

---

## Etapa 1 — GitHub + Vercel (modo demo público)

### 1.1 Baixar e descompactar

1. Baixe o arquivo **`zonadub-app.zip`** que eu te mandei.
2. Descompacte no celular (gerenciador de arquivos → tocar no zip →
   Extrair). Vai aparecer a pasta do projeto com arquivos como
   `package.json`, `index.html`, `vercel.json` e as pastas `src`, `public`,
   `functions` e `.github`.

### 1.2 Criar o repositório no GitHub

1. Abra <https://github.com> no navegador do celular e entre na sua conta.
2. Toque em **+** (canto superior) → **New repository**.
3. Nome: `zonadub-app` (ou outro que você preferir). Pode deixar **Public**
   ou **Private** — a Vercel importa os dois.
4. **Não** marque "Add a README file" nem .gitignore/licença: o repositório
   precisa nascer vazio.
5. Toque em **Create repository**.

### 1.3 Subir os arquivos

Na página do repositório vazio, toque em **uploading an existing file**
(ou **Add file → Upload files**).

> 🚨 **O ponto que mais dá erro:** suba o **conteúdo** da pasta, não a pasta
> dentro da pasta. Na raiz do repositório têm que aparecer direto
> `package.json`, `index.html`, `vercel.json`, `src/`, `public/` etc.
> Se aparecer uma pasta `zonadub-app/` com tudo dentro dela, a Vercel não
> acha o projeto e o deploy falha.

1. Selecione **todos os arquivos e pastas de dentro** da pasta descompactada
   e envie. Se o gerenciador esconder arquivos que começam com ponto, ative
   "mostrar arquivos ocultos" para incluir `.github`, `.env.example` e
   `.gitignore`.
2. **Não suba** `node_modules` nem `dist` se existirem na sua cópia — o zip
   que eu mando já vem sem eles.
3. Escreva uma mensagem curta (ex.: `ZonaDub v1`) e toque em
   **Commit changes**.
4. Confira na página do repositório: `package.json` visível na raiz = certo.

### 1.4 Importar na Vercel

1. Abra <https://vercel.com> e entre com a conta do GitHub (**Continue with
   GitHub**) — assim ela já enxerga seus repositórios.
2. Toque em **Add New… → Project**.
3. Ache o repositório `zonadub-app` na lista e toque em **Import**.
   (Se não aparecer, toque em "Adjust GitHub App Permissions" e libere o
   acesso ao repositório.)
4. Confira os campos — o arquivo `vercel.json` do projeto já define tudo:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `./` (a raiz)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
5. **Não cadastre nenhuma variável de ambiente agora.** Sem variáveis, o app
   sobe em modo demo, que é o objetivo desta etapa.
6. Toque em **Deploy** e espere o build terminar (alguns minutos).
7. Toque em **Visit** / no domínio gerado (algo como
   `zonadub-app.vercel.app`). O ZonaDub abre no seu celular. 🎉

A partir daí, **todo commit novo no GitHub gera um deploy novo automático**
na Vercel. É assim que as próximas versões vão ao ar.

### 1.5 Instalar como app (PWA)

Com o site aberto no Chrome do celular:

1. Toque nos **três pontinhos** do Chrome → **Adicionar à tela inicial**
   (ou "Instalar app", se aparecer).
2. Confirme. O ícone do ZonaDub fica na tela inicial e abre em tela cheia,
   como app, sem barra do navegador.

### 1.6 Se o deploy falhar

- **"No framework detected" / build vazio:** quase sempre é a pasta dentro
  da pasta (passo 1.3). Corrija o repositório e faça novo commit.
- **Erro de build no log:** copie a mensagem de erro e me mande aqui que eu
  corrijo no código e te devolvo o zip atualizado.

---

## Etapa 2 — Ligar o Firebase (login, perfil e uploads reais)

Faça quando quiser sair do demo. Leva uns 15–20 minutos pelo celular.
Use um **projeto Firebase novo, só do ZonaDub** (separado do sistema dos
salões).

### 2.1 Criar o projeto

1. Abra <https://console.firebase.google.com> e entre com sua conta Google.
2. **Adicionar projeto** → nome `zonadub` (o ID gerado pode ter números no
   fim, tudo bem) → continuar até criar. O Google Analytics é opcional;
   pode desativar para simplificar.

### 2.2 Ativar o login Google

1. No menu do projeto: **Criação → Authentication** → **Vamos começar**.
2. Aba **Sign-in method** → **Google** → ativar.
3. Escolha o e-mail de suporte do projeto (o seu) → **Salvar**.

### 2.3 Criar o banco (Firestore)

1. **Criação → Firestore Database** → **Criar banco de dados**.
2. Localização: escolha uma região próxima (ex.: `southamerica-east1`,
   São Paulo, se aparecer).
3. Modo: **Produção** (as regras de segurança do projeto entram no passo
   2.7 — não deixe em modo teste).

### 2.4 Criar a conta do Cloudinary (arquivos de mídia)

O Firebase Storage passou a exigir o plano Blaze (com cartão), então foto,
vídeo e tune sobem pro **Cloudinary**, que tem plano gratuito sem cartão.
O resto (login, banco, regras) continua no Firebase.

1. Abra <https://cloudinary.com> → **Sign up** e crie a conta gratuita
   (pode ser com a mesma conta Google).
2. No **Dashboard**, copie o **Cloud name** (aparece no topo).
3. Vá em **Settings (engrenagem) → Upload → Upload presets** →
   **Add upload preset**.
4. Em **Signing mode**, escolha **Unsigned** — é isso que permite o app
   enviar direto do celular, sem chave secreta. Dê um nome ao preset
   (ex.: `zonadub`) e **Save**.
5. Guarde os dois valores: **Cloud name** e **nome do preset**. Eles entram
   na Vercel no passo 2.6 como `VITE_CLOUDINARY_CLOUD_NAME` e
   `VITE_CLOUDINARY_UPLOAD_PRESET`.

> Sem essas duas variáveis, o app tenta o Firebase Storage (fallback) —
> que sem o Blaze recusa o upload. Com elas, a mídia vai pro Cloudinary e
> a URL pública fica salva no Firestore, igual antes.

### 2.5 Registrar o app Web e copiar a config

1. Na página inicial do projeto, toque no ícone **`</>`** (Web) — ou
   **Configurações do projeto (engrenagem) → Seus apps → Adicionar app →
   Web**.
2. Apelido: `zonadub-web`. **Não** marque Firebase Hosting (quem hospeda é
   a Vercel). → **Registrar app**.
3. O console mostra um bloco `firebaseConfig` com estes campos — deixe essa
   tela aberta ou copie os valores:

   | Campo no console     | Variável na Vercel (passo 2.6)        |
   | -------------------- | ------------------------------------- |
   | `apiKey`             | `VITE_FIREBASE_API_KEY`               |
   | `authDomain`         | `VITE_FIREBASE_AUTH_DOMAIN`           |
   | `projectId`          | `VITE_FIREBASE_PROJECT_ID`            |
   | `storageBucket`      | `VITE_FIREBASE_STORAGE_BUCKET`        |
   | `messagingSenderId`  | `VITE_FIREBASE_MESSAGING_SENDER_ID`   |
   | `appId`              | `VITE_FIREBASE_APP_ID`                |

   Esses valores são a **identificação pública** do app web (vão dentro do
   site de qualquer jeito) — não são senha. A segurança vem das regras do
   passo 2.7. Mesmo assim, nunca suba arquivo `.env` preenchido no GitHub.

### 2.6 Cadastrar as variáveis na Vercel e redeployar

1. Na Vercel, abra o projeto → **Settings → Environment Variables**.
2. Cadastre as **6 variáveis** da tabela acima **mais as 2 do Cloudinary**
   do passo 2.4 (`VITE_CLOUDINARY_CLOUD_NAME` e
   `VITE_CLOUDINARY_UPLOAD_PRESET`), uma por uma. Ambiente: marque
   **Production** (e Preview/Development se quiser o mesmo comportamento
   nos testes).
3. Vá em **Deployments**, abra o menu **⋯** do último deploy →
   **Redeploy** (variável nova só entra em deploy novo).
4. Espere terminar. A partir daqui o login deixa de ser simulado.

> As outras variáveis do `.env.example` (`VITE_FIREBASE_VAPID_KEY`,
> `VITE_MAPTILER_KEY`, `VITE_ADMOB_REWARDED_ANDROID`,
> `VITE_ADSENSE_REWARDED_WEB`) são de push, mapa e anúncios — **não**
> precisa cadastrar agora.

### 2.7 Autorizar o domínio e publicar as regras

**Domínio autorizado (senão o login Google é recusado):**

1. Console do Firebase → **Authentication → Settings → Authorized domains**
   → **Add domain**.
2. Digite só o domínio da Vercel, sem `https://` (ex.:
   `zonadub-app.vercel.app`) → **Add**. Repita se um dia usar domínio
   próprio.

**Regras de segurança e índices** — arquivos já estão na raiz do projeto:
`firestore.rules` e `firestore.indexes.json` (o `storage.rules` só entra
se um dia o Firebase Storage for ativado no Blaze). Dois caminhos:

**Caminho A — colando no console (dá para fazer pelo celular):**

1. **Firestore Database → Regras**: apague o conteúdo, cole todo o conteúdo
   de `firestore.rules` (abra o arquivo no GitHub e copie) → **Publicar**.
2. **Índices:** o console não aceita colar o `firestore.indexes.json`
   inteiro. Em **Firestore Database → Índices → Índices compostos → Criar
   índice**, crie os índices compostos do arquivo (coleção → campos na ordem):
   - `conversations`: `participantUids` contém (array-contains),
     `updatedAt` decrescente
   - `posts`: `coletivoId` crescente, `createdAt` decrescente
   - `posts`: `authorUid` crescente, `createdAt` decrescente
   - `flyers`: `zone` crescente, `startsAt` crescente
   - `venues`: `zone` crescente, `name` crescente
   - `statsEvents`: `targetUid` crescente, `createdAt` decrescente

   E em **Índices → Campo único**, ative o escopo **Grupo de coleções** para:
   - `comments` → `createdAt`
   - `followRequests` → `requesterUid`

   Não pule: sem o índice de `conversations`, as mensagens não carregam.
   Se faltar algum, o erro no console do navegador traz um link que cria o
   índice com um toque.

**Caminho B — Firebase CLI (precisa de computador/terminal):**

```bash
npm i -g firebase-tools
firebase login
firebase use --add        # escolha o projeto zonadub
firebase deploy --only firestore:rules,firestore:indexes
```

Isso publica regras + índices de uma vez usando os arquivos do projeto.
(O script `npm run firebase:deploy` do `package.json` também inclui as
Cloud Functions — por enquanto **não** use ele; functions ficam para depois.)

### 2.8 O que fica para depois (não bloqueia o primeiro teste)

- **Cloud Functions** (créditos de anúncio, publicar flyer debitando crédito,
  notificações, estatísticas): exigem o plano **Blaze** do Firebase. Confira
  preços e cotas atuais no console antes de ativar. Sem elas, o anúncio de
  flyer continua simulado.
- **AdMob / anúncios premiados reais** e **push (FCM)**: contas e chaves
  próprias, etapa seguinte.
- **APK/Android**: o projeto já tem Capacitor e workflow no GitHub Actions;
  gera depois que a web estiver validada.

---

## O que me mandar depois da Etapa 2

O backend real já está ligado no código. Para eu conferir a configuração e
ajudar se algo falhar, me mande aqui na conversa:

1. **O domínio da Vercel** (ex.: `zonadub-app.vercel.app`).
2. **A config web do Firebase** — o bloco `firebaseConfig` do passo 2.5
   (`apiKey`, `authDomain`, `projectId`, `storageBucket`,
   `messagingSenderId`, `appId`). Como dito acima, isso **não é senha**:
   é a identificação pública do app. **Não** me mande senha da conta Google,
   chave de conta de serviço (arquivo JSON de admin) nem token nenhum —
   nada disso é necessário.

Com isso eu confiro se está tudo certo e te ajudo no primeiro teste real.

---

## Checklist de teste no celular

**Depois da Etapa 1 (demo):**

- [ ] Site abre no domínio `.vercel.app` sem erro
- [ ] Home: Flyers da Semana, área de criar e feed rolando liso
- [ ] Mapa abre com pinos (precisa de internet para os tiles)
- [ ] Mixer: Deck A/B tocam, sirenes soam, Biblioteca toca com a barrinha
      aparecendo nas outras abas
- [ ] Coletivos: conversas abrem, chat envia
- [ ] Perfil: login simulado entra, foto/banner/música fixada aparecem
- [ ] Atualizar a página volta para a última aba em que você estava
- [ ] "Adicionar à tela inicial" instala o PWA com o ícone do leão
- [ ] Mandar o link para outra pessoa e ela conseguir abrir

**Depois da Etapa 2 (Firebase):**

- [ ] Perfil → Continuar com Google abre o login de verdade da sua conta
- [ ] Primeiro acesso pede para escolher o @ e entra no perfil
- [ ] Sair e entrar de novo com a mesma conta Google entra direto, sem
      pedir @ outra vez
- [ ] Trocar foto/capa do perfil e recarregar: continua lá
- [ ] Postar foto/tune: o arquivo sobe (aparece na Media Library do Cloudinary)
- [ ] Nenhum erro de "domínio não autorizado" no login
- [ ] Outra pessoa cria conta, posta uma tune e ela aparece no seu feed
- [ ] Criar coletivo (só 1 por conta), outra pessoa entra e posta nele
- [ ] Mandar mensagem para outra pessoa e ela responder em tempo real
- [ ] Publicar flyer com endereço: pin temporário aparece no mapa
- [ ] Assistir ao anúncio simulado, ganhar créditos e publicar o flyer

Se qualquer item falhar, me mande um print do erro que eu corrijo.
