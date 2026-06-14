# ROADMAP — Gravador_Thiago

## 🎯 Visão Geral
Transformar um gravador web simples em uma ferramenta de nível profissional para reuniões longas, com foco em resiliência de dados e automação de backup.

## 🚀 Status Atual: Fase 3 (Finalizada)
O sistema está operacional com persistência técnica avançada. Watchdog ativo e logs de integridade sendo gerados em tempo real.

---

## 🛠️ Etapas Planejadas

### ✅ Fase 1: MVP (Concluído)
- [x] Captura de tela/janela básica.
- [x] Áudio do microfone + sistema.
- [x] Download em WebM.

### ✅ Fase 2: Robustez (Concluído)
- [x] **Modularização ES6:** Separação de responsabilidades (SOLID).
- [x] **Persistência em Chunks:** Escrita em tempo real no IndexedDB a cada 5s.
- [x] **FileSystem Access:** Salvamento direto no HD via Streaming.
- [x] **Performance DB:** Implementação de índices no IndexedDB.
- [x] **Mixagem de Áudio Fail-Safe:** Prevenção de crash se áudio do sistema for negado.

### ✅ Fase 3: Integrações & Automação (Concluído)
- [x] **Google Drive:** Upload resumível em chunks (2MB).
- [x] **YouTube:** Upload privado integrado.
- [x] **Auto-Refresh Token:** Renovação automática de token para reuniões de 4h+.
- [x] **Padronização de Nomes:** Nomes inteligentes baseados no convite.
- [x] **Automação Batch:** Script `.bat` para modo invisível e inicialização de browser.
- [x] **Watchdog de Resiliência:** Sistema de heartbeat com reabertura automática de interface.
- [x] **Persistência Técnica:** Implementação de `watchdog.log` para auditoria de integridade.

### 🧪 Fase 4: Refinamento (Próximo)
- [ ] **Auto-Resume:** Detectar crashes e oferecer restauração imediata ao reabrir.
- [ ] **Visualizador de Áudio:** Melhorar performance com Web Workers.
- [ ] **Compressão Local:** Integrar FFmpeg.wasm para conversão MP4.

---

## 📖 Instruções de Execução
Utilize `INICIAR_GRAVADOR.bat`. O sistema monitora a própria saúde e registra qualquer evento crítico em `watchdog.log`.
