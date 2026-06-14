# Gravador_Thiago — App de Gravação Pro

Um gravador de reuniões (Google Meet, Zoom, Teams) focado em **estabilidade para sessões longas** e **backup automático**.

## 🚀 Principais Tecnologias
- **MediaRecorder API:** Captura de áudio e vídeo de abas ou janelas.
- **IndexedDB (Chunked Storage):** Persistência técnica em tempo real. Salva pedaços do vídeo a cada 5 segundos para evitar perda de dados em caso de travamento.
- **FileSystem Access API:** Permite salvar arquivos gigantes (4h+) diretamente no seu HD/SSD externo em fluxo (streaming).
- **Google Drive API:** Backup automático em pasta dedicada.
- **YouTube API:** Upload automático de gravações ao finalizar.

## 🛠️ Arquitetura Modular (Clean Code)
O projeto foi refatorado para seguir o padrão de módulos ES6:
- `/js/modules/storage.js`: Orquestra o banco de dados local.
- `/js/modules/recorder.js`: Gerencia o fluxo de mídia e captura.
- `/js/modules/google.js`: Gerencia OAuth2 e integrações Cloud.
- `/js/modules/ui.js`: Controla a interface e estados visuais.
- `/js/app.js`: Orquestrador principal.

## 📦 Como Usar (Modo Local)
Devido às restrições de segurança do Google OAuth, o app deve rodar em `http://localhost`.

1. Certifique-se de ter o Python instalado.
2. No terminal, dentro da pasta do projeto, execute:
   ```bash
   python -m http.server 8000
   ```
3. Acesse `http://localhost:8000` no Chrome ou Edge.

## ☁️ Configurando Google Drive / YouTube
1. Vá ao [Google Cloud Console](https://console.cloud.google.com/).
2. Crie um projeto e habilite as APIs: `Google Drive API` e `YouTube Data API v3`.
3. Em "Tela de Consentimento OAuth", adicione seu e-mail como usuário de teste.
4. Em "Credenciais", crie um **ID do cliente OAuth** (aplicativo web).
5. Adicione `http://localhost:8000` em "Origens JavaScript autorizadas".
6. Copie o **Client ID** e cole na aba "Configurações" do gravador.

## 🛡️ Segurança (Persistência Técnica)
Diferente de outros gravadores web que salvam tudo na memória RAM, este app:
1. Grava no **IndexedDB** enquanto você fala.
2. Se o computador desligar, ao abrir o app novamente, a gravação estará na "Biblioteca Local".
3. O download final utiliza **Streaming**, consumindo apenas alguns megabytes de RAM mesmo para vídeos de vários gigabytes.
