# Documentação Técnica: Sistema de Persistência e Resiliência

## 🛠️ Arquitetura de Dados (IndexedDB)
O sistema utiliza o **IndexedDB** como camada de persistência técnica para garantir que reuniões longas não saturem a memória RAM e sobrevivam a falhas.

### Estrutura do Banco (`GravadorThiagoDB`)
*   **Store `recordings` (Metadata):** Armazena informações da sessão (ID, nome padronizado, tipo, data de início).
*   **Store `chunks` (Binary Data):** Armazena os blocos de vídeo/áudio de 5 segundos.
    *   **Índice `recordingId`:** Implementado para otimizar a busca e reconstrução do arquivo.

---

## 🚀 Melhorias de Integração Cloud (Google)
As integrações foram blindadas para suportar fluxos de trabalho de alta intensidade.

### 1. Renovação de Token (OAuth2)
*   **Solução:** Método `ensureValidToken()` solicita um novo token silenciosamente antes de expirar.

### 2. Protocolo Resumable Upload
*   Upload via **HTTP PUT** com chunks de **2MB**. Resiliente a oscilações de rede.

---

## 📂 Padronização de Arquivos
*   **Formato:** `[YYYYMMDD_HHhMM] Título (Plataforma) [TIPO]`
*   **Limpeza:** Caracteres inválidos para o sistema de arquivos são removidos automaticamente.

---

## 🚦 Execução em Segundo Plano (Modo Invisível)
Para uma experiência mais limpa, o backend roda sem janelas visíveis:

1.  **`INICIAR_GRAVADOR.bat`:** Utiliza PowerShell para lançar o `node.exe` com `WindowStyle Hidden`.
2.  **`PARA_GRAVADOR.bat`:** Único modo de encerrar o processo oculto de forma limpa, usando `taskkill`.

---

## 📡 Sistema Watchdog (Auto-Reparo)
Para garantir que o gravador esteja sempre disponível, implementamos um sistema de pulsação (*heartbeat*):

1.  **Monitoramento:** O servidor backend verifica a cada **4 horas** se o gravador está ativo.
2.  **Detecção:** A aba do navegador envia um sinal ("pulso") ao servidor a cada **30 segundos**.
3.  **Ação:** Se o servidor ficar mais de 5 minutos sem receber um pulso (indicando que a aba foi fechada ou o navegador crashou), ele executa automaticamente o comando para reabrir a interface do gravador.
