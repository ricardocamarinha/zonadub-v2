# ZonaDub — aplicativo (web + Android)

Plataforma da cena reggae/dub e sound system de São Paulo: **Flyers da Semana**,
**Mapa** dos points, **Coletivos** com mensagens, **Mixer** de dub com sirenes e
**Perfil** com login Google. Um código só para web e Android.

> **Estado atual:** projeto organizado e rodando em **modo demo** (dados de exemplo,
> tudo simulado no aparelho). As integrações reais (Firebase, AdMob, push) estão
> prontas para ligar com as suas chaves — o passo a passo está abaixo.

## Stack

| Parte          | Tecnologia                                             |
| -------------- | ------------------------------------------------------ |
| Interface      | React 19 + TypeScript + Vite                           |
| Android/APK    | Capacitor 7 (empacota o mesmo código web)              |
| Login          | Firebase Authentication (somente Google)               |
| Banco de dados | Cloud Firestore (tempo real)                           |
| Arquivos       | Firebase Storage (foto, vídeo, tune, flyer)            |
| Servidor       | Cloud Functions (créditos, flyers, estatísticas, push) |
| Push           | Firebase Cloud Messaging (FCM)                         |
| Mapa           | Leaflet + OpenStreetMap (MapTiler opcional)            |
| Áudio          | WebAudio (decks, eco de dub e sirenes sintetizados)    |
| PWA            | Manifest + service worker (instalável pelo navegador)  |
| Qualidade      | ESLint, Prettier, Vitest, GitHub Actions               |

## Como rodar no seu computador ou celular

Pré-requisito: Node.js 20+ (no celular, use um ambiente como Termux ou rode direto
pelo GitHub Actions/Vercel, como explicado mais abaixo).

```bash
npm install
npm run dev        # abre em http://localhost:5173 (modo demo)
npm run build      # gera a pasta dist/ (web de produção)
npm run preview    # testa o build
npm test           # testes
npm run lint       # ESLint
```

Sem arquivo `.env`, o app roda em **modo demo**: login Google simulado (conta do
Ricardo entra direto; conta da Ana cai no registro), posts/coletivos/mensagens de
exemplo, anúncio premiado simulado e mapa com locais de exemplo. Nada é salvo
de verdade e tudo reseta ao recarregar.

## Ligando o Firebase real

1. Crie um projeto em <https://console.firebase.google.com> (pode ser um projeto
   novo, separado do sistema dos salões).
2. Em **Authentication → Sign-in method**, ative **Google**.
3. Em **Firestore Database**, crie o banco (modo produção).
4. Em **Storage**, ative o armazenamento.
5. Em **Configurações do projeto → Seus apps**, registre um app **Web** e copie as chaves.
6. Copie `.env.example` para `.env` e preencha as variáveis `VITE_FIREBASE_*`.
   **Nunca commite o `.env` no GitHub** (ele já está no `.gitignore`).
7. Publique regras, índices e funções (exige Firebase CLI: `npm i -g firebase-tools`,
   depois `firebase login` e `firebase use --add`):

```bash
npm run firebase:deploy
```

As Cloud Functions exigem o **plano Blaze** (pago conforme o uso, com cota
gratuita mensal). Confira os limites e preços atuais no console do Firebase
antes de ativar — para começar, o uso tende a ficar dentro da cota gratuita,
mas isso depende do número de usuários e de uploads. 8. Em **Authentication → Settings → Authorized domains**, adicione o domínio da
Vercel (e o domínio próprio, quando tiver).

O que já está implementado na camada de serviços (`src/services/firebase/`):

- `auth.ts` — login Google (popup na web). No Android, o popup não funciona dentro
  do WebView: instale um plugin nativo de Google Sign-In para Capacitor e troque o
  `idToken` por credencial do Firebase com `signInWithCredential`. Também é preciso
  cadastrar as impressões digitais **SHA-1/SHA-256** do app no console do Firebase.
- `db.ts` — perfil, reserva de **@ único** em transação, posts, feed em tempo real,
  mensagens e conversas.
- `storage.ts` — upload com progresso e compressão de imagem no aparelho.
- `messaging.ts` — registro de token de push (Android via plugin, web via VAPID).
- `firestore.rules` / `storage.rules` — segurança: saldo de créditos e estatísticas
  **nunca** são escritos pelo cliente; flyer só é criado pela Cloud Function.
- `functions/` — Cloud Functions em TypeScript:
  - `admobSsvCallback` — credita +10 quando o AdMob confirma o anúncio assistido
    (falta validar a assinatura do Google antes de ir para produção — está marcado
    com TODO no código);
  - `publishFlyer` — debita 10 créditos e publica o flyer de forma atômica;
  - `notifyOnComment` — notificação no app + push via FCM;
  - `aggregateStats` — soma as estatísticas todo dia de madrugada.

## Monetização: créditos por anúncio

Modelo definido: **assistir a 1 anúncio = +10 créditos; publicar 1 flyer = 10 créditos**.
Sem assinatura.

- **Android:** Google **AdMob**, formato premiado (rewarded). Crie a conta, o app e o
  bloco de anúncio; coloque o ID do bloco em `VITE_ADMOB_REWARDED_ANDROID` e o App ID
  no `AndroidManifest.xml`. Instale o plugin `@capacitor-community/admob` e ligue a
  chamada em `src/services/ads/ads.ts` (a interface já está pronta). Configure a URL
  da função `admobSsvCallback` como callback SSV no bloco, passando o `uid` do usuário
  em `custom_data`.
- **Web:** anúncio premiado é mais limitado (AdSense H5/Ad Manager, depende da conta).
  Enquanto não houver, a web pode mostrar o anúncio simulado ou direcionar para o app.
- **Regra de ouro:** o crédito só entra com confirmação no servidor. Nunca credite
  pelo cliente, senão qualquer um forja o próprio saldo.

## Publicando a web na Vercel

1. Suba esta pasta para um repositório no GitHub.
2. Na Vercel, **Add New → Project** e importe o repositório. O `vercel.json` já
   configura build (`npm run build`), saída (`dist`) e rotas do SPA.
3. Em **Settings → Environment Variables**, cadastre as mesmas variáveis do `.env`.
4. Deploy. Depois adicione o domínio gerado nos domínios autorizados do Firebase Auth.
5. Domínio próprio (opcional): **Settings → Domains** e aponte o DNS conforme a Vercel indicar.

O site também é **PWA**: no Chrome do celular, “Adicionar à tela inicial” instala o
ZonaDub como app, mesmo sem a Play Store.

## Gerando o Android (APK/AAB) com Capacitor

O mesmo código vira app Android. Duas formas:

### A) Na nuvem, pelo GitHub Actions (sem PC — recomendado para você)

1. No GitHub, vá em **Actions → Build Android → Run workflow**.
2. Escolha **apk-debug** para testar: ao terminar, baixe o artefato
   `zonadub-android` e instale o APK no celular (permita instalar de fontes
   desconhecidas quando o Android pedir).
3. Para a Play Store, escolha **aab-release** — antes cadastre os Secrets abaixo.

Secrets necessários (Settings → Secrets and variables → Actions):

| Secret                        | Para quê                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `VITE_FIREBASE_*`             | chaves do Firebase (as mesmas do `.env`)                                               |
| `GOOGLE_SERVICES_JSON_BASE64` | push FCM no Android (arquivo `google-services.json` do console do Firebase, em base64) |
| `ANDROID_KEYSTORE_BASE64`     | chave de assinatura do app (release), em base64                                        |
| `ANDROID_KEYSTORE_PASSWORD`   | senha da keystore                                                                      |
| `ANDROID_KEY_ALIAS`           | apelido da chave                                                                       |
| `ANDROID_KEY_PASSWORD`        | senha da chave                                                                         |

> ⚠️ **A keystore é a identidade do app na Play Store.** Gere uma vez, guarde em
> lugar seguro (nunca no GitHub) e não perca: sem ela, não dá para atualizar o app
> publicado. Para gerar: `keytool -genkeypair -v -keystore zonadub-release.keystore
-alias zonadub -keyalg RSA -keysize 2048 -validity 10000`.

### B) No computador, com Android Studio

```bash
npm run android:add     # cria a pasta android/ (só na primeira vez)
npm run cap:android     # build web + sync + abre o Android Studio
npm run android:apk     # APK debug pela linha de comando
npm run android:aab     # AAB release (precisa de assinatura configurada)
```

Para publicar na **Google Play**: conta de desenvolvedor (taxa única — confira o
valor atual), enviar o **AAB** assinado, preencher a ficha do app, a política de
privacidade (URL pública obrigatória) e o formulário de segurança de dados
(localização, fotos, áudio etc.).

## Estrutura de pastas

```
zonadub-app/
├── public/                 # logo/ícones otimizados, manifest PWA, service worker
├── src/
│   ├── app/                # App (abas, overlays) e store global (estado)
│   ├── components/         # Header, barra inferior, PostCard, folhas, ícones
│   ├── features/
│   │   ├── home/           # Flyers da Semana + feed
│   │   ├── map/            # Mapa Leaflet (lazy) + busca + card do local
│   │   ├── coletivos/      # Mensagens, coletivos, online, chat
│   │   ├── mixer/          # Decks A/B, crossfader, biblioteca, sirenes (lazy)
│   │   └── profile/        # Login Google, perfil, configurações, estatísticas
│   ├── services/
│   │   ├── firebase/       # config condicional, auth, Firestore, Storage, FCM
│   │   └── ads/            # anúncios premiados / créditos
│   ├── lib/                # áudio WebAudio, formatação (+ testes)
│   ├── data/               # dados de exemplo do modo demo
│   ├── hooks/              # skeleton de carregamento
│   ├── types/              # tipos TypeScript do domínio
│   └── styles/             # CSS com variáveis de tema escuro/claro
├── functions/              # Cloud Functions (TypeScript)
├── .github/workflows/      # CI: build web e build Android na nuvem
├── firestore.rules         # regras de segurança do banco
├── storage.rules           # regras de upload
├── firestore.indexes.json  # índices de consulta
├── capacitor.config.ts     # configuração do app Android
├── vercel.json             # hospedagem web
└── .env.example            # modelo das chaves (copie para .env)
```

## O que é demo e o que é real

| Recurso                            | Modo demo (sem .env)           | Com Firebase/AdMob ligados           |
| ---------------------------------- | ------------------------------ | ------------------------------------ |
| Interface completa (5 abas, temas) | ✅                             | ✅                                   |
| Login Google                       | Simulado (2 contas de exemplo) | Real, com registro no 1º acesso      |
| Posts, coletivos, mensagens        | Dados locais, resetam          | Firestore em tempo real              |
| Upload de foto/vídeo/tune          | URL local temporária           | Firebase Storage                     |
| Mapa e locais                      | Locais de exemplo + pin temporário de flyer | Locais reais + pin temporário com expiração no servidor |
| Créditos e flyer                   | Anúncio simulado de 5s         | AdMob + confirmação no servidor      |
| Notificações                       | Lista de exemplo               | No app + push FCM                    |
| Estatísticas                       | Números de exemplo             | Eventos reais agregados por função   |
| Mixer e sirenes                    | ✅ sintetizado no aparelho     | ✅ (tunes vêm do Storage)            |

## Próximos passos sugeridos

1. Criar o projeto Firebase, preencher o `.env` e testar login Google real na web.
2. Ligar feed/coletivos/mensagens ao Firestore (a camada de serviço já existe;
   falta trocar a fonte de dados do `store` quando `isFirebaseConfigured`).
3. Geocodificação de endereço ao cadastrar local (o flyer com endereço já usa
   Nominatim no cliente; no servidor, fazer na Cloud Function com cache) e
   expiração do pin temporário do flyer no servidor (hoje o cliente esconde o
   pin no horário final do evento; o flyer continua existindo).
4. Plugin nativo de Google Sign-In + AdMob no Android; validar a assinatura SSV.
5. Moderação: denúncias (coleção `reports` já prevista nas regras), filtro de
   texto/imagem e painel de admin.
6. Política de privacidade e termos públicos (LGPD: excluir conta e dados).
7. Publicar web na Vercel, gerar AAB pelo GitHub Actions e enviar para a Play Store.

## Custos (sem números exatos — confira os planos atuais)

- **Firebase:** plano gratuito (Spark) cobre o começo, mas Cloud Functions exigem o
  plano Blaze (pago conforme uso, com cota gratuita mensal). Os maiores custos
  futuros tendem a ser Storage/banda de vídeo e áudio — por isso o app comprime
  imagens e o ideal é limitar tamanho/duração de uploads.
- **Vercel:** plano gratuito costuma bastar para começar.
- **Mapa:** OpenStreetMap público tem limites de uso; MapTiler/Mapbox têm planos
  gratuitos com teto mensal — confira antes de escalar.
- **Google Play:** taxa única de desenvolvedor.
- **AdMob/AdSense:** sem custo; é a receita dos créditos.
