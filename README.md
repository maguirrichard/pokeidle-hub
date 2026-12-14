# 🎮 Poké Idle Hub

Hub desktop multi-contas e assistente inteligente desenvolvido em **Electron** para o jogo de navegador [Poké Idle](https://pokeidle.io). Permite gerenciar até **4 contas isoladas simultaneamente** com simulador de hunts em tempo real e automações silenciosas em segundo plano via interceptação nativa de **WebSocket**.

---

## ✨ Recursos Principais

### 🖥️ Gerenciamento Multi-Contas

- **Sessões 100% Isoladas:** Cada instância utiliza sua própria partição persistente (`persist:pokeidle_1..4`), mantendo logins, cookies e configurações independentes sem conflitos.
- **Layouts Dinâmicos:** Alterne entre **Abas** (estilo navegador), **1×2**, **3 Telas**, **2×2** ou **Tela Cheia (Foco)** em uma única conta, com barra lateral retrátil e persistência de estado.
- **Controle Individual e Economia de RAM:** Ajuste zoom (`50%` a `150%`), silencie o áudio, recarregue ou feche instâncias inativas (`about:blank`) para liberar memória RAM a qualquer momento.

---

### 🧭 Simulador e Ranking de Hunts (`🧭 Hunt`)

Analisa o desempenho real do seu **Pokémon ativo** em todas as hunts liberadas para o nível do treinador, cruzando os módulos oficiais do servidor com o ritmo de respawn de cada mapa (`ritmo.js`):

- **Métricas Calculadas:** **XP/hora**, **Ouro/hora**, **Abates/hora**, **tempo médio de abate (`Mata em`)** e **Risco (%) / `💀 HK` (Hit Kill)**.
- **Fatores Considerados:** Golpes aprendidos, cooldown ajustado por Speed/IV, AoE (`tmAoe`), bicicleta equipada, bônus de ginásio, Prey, Bestiário e **Dia Sazonal** (incluindo Escudo do Novato).
- **Simulador de Dia Sazonal:** Teste como ficaria o ranking em qualquer tipo elemental (ou em Dia Comum) diretamente no modal antes de trocar de mapa.
- **Troca com 1 Clique:** Botão **Ir** integrado à tabela com sprites e região identificada, respeitando ondas, cooldown de entrada e travas de combate.

---

### ⚡ Automações via WebSocket (`🤖 Auto`)

Toda a comunicação de leitura e envio ocorre diretamente na camada de rede do jogo, **sem cliques simulados** e com *rate-limit* interno de segurança (máx. 180 comandos/hora e intervalo mínimo de 1,2s):

- **🧭 Auto-Hunt Inteligente:**
  - Escolhe automaticamente a melhor hunt conforme a prioridade configurada (**XP/h**, **Ouro/h** ou **Abates/h**) e o **Risco Máximo** permitido (`Seguro ≤ 25%`, `Moderado ≤ 50%`, `Arriscado ≤ 85%` ou `Sem Limite`).
  - Troca de mapa apenas quando o jogador está fora do Centro/Casa/Safari/Arena, após o cooldown de entrada (12s) e com o campo/onda livre.
- **🔴 Auto-Compra de Pokébolas:**
  - Monitora o estoque em memória e repõe automaticamente (**Poke**, **Great**, **Super** ou **Ultra Ball**) quando cai abaixo do limite definido, com trava anti-compra duplicada de 12s.
- **🧪 Auto-Compra de Poções (HP):**
  - Identifica as poções de HP no catálogo do jogo e oferece seleção **Automática** (proporcional ao HP máximo do Pokémon ativo), **Mais Forte Disponível** ou **Tier Manual** (1ª a 4ª poção).
  - Reabastece automaticamente quando o estoque fica abaixo do mínimo configurado.
- **📋 Triagem Inteligente de Capturas & Auto-Limpeza:**
  - Cria uma linha de base ao iniciar para avaliar **apenas novas capturas** que entrem no Depot (ignorando equipe, pastas, coleção e Pokémons travados).
  - Projeta a **evolução final natural** (ignorando formas Mega) e verifica os **2 maiores status-base** contra os IVs do Pokémon capturado:
    - **🏆 PVP:** `(Shiny ou P5) + Top 1 IV ≥ 26 e Top 2 IV ≥ 24` → move automaticamente para a **Coleção** (`pasta 0`) e salva no histórico.
    - **⚔️ PVE:** `Nota Final ≥ 4,5 e Top 1 IV ≥ 24` → move automaticamente para a **Coleção** (`pasta 0`) e salva no histórico.
    - **🧪 Sacrifício:** `Nota Final ≥ 3,5`, `Shiny` ou `P5` → mantém no Depot e salva no histórico.
    - **Lixo (`< 3,5`):** Não-Shiny, `< P5` e não-starter → opção **Auto-vender Lixo** para vender automaticamente e manter o Depot limpo.

---

### 📋 Histórico de Pokémons Qualificados

- Cada conta possui seu próprio modal **📋** com até **400 registros** persistidos localmente, exibindo sprite recortado do atlas oficial, forma final projetada, nota final natural, top 2 IVs e filtros por categoria (**Todos**, **🏆 PVP**, **⚔️ PVE**, **🧪 Sacrifício**).

---

## 🚀 Como Usar (Versão Executável)

1. Acesse a aba **[Releases](../../releases)** na lateral direita deste repositório.
2. Baixe o arquivo **`PokeIdle Hub.exe`** mais recente na seção **Assets**.
3. Execute o arquivo (versão portátil para Windows, não requer instalação) e faça login nas suas contas.

---

## 🛠️ Rodando e Compilando pelo Código-Fonte

Caso queira modificar o projeto ou gerar seu próprio executável:

```bash
# 1. Clone o repositório
git clone https://github.com/maguirrichard/pokeidle-hub
cd pokeidle-hub

# 2. Instale as dependências
npm install

# 3. Inicie em modo de desenvolvimento
npm start

# 4. Gere o executável portátil (.exe) na pasta dist/
npm run build
```

---

## 📁 Estrutura do Projeto

```text
├── main.js               # Processo principal do Electron (BrowserWindow 1400x900)
├── preload.js            # Hook de WebSocket, estado delta, catálogos, sprites e simulador de hunts
├── render.js             # Gerenciador de layouts (Abas/Grades), zoom, mute e webviews isolados
├── automations.js        # Loop de automações (3s), modal de hunts, configs e histórico de capturas
├── ritmo.js              # Dados de ritmo de hunts/mapas importados do simulador oficial do jogo
├── index.html            # Interface principal e modais (Onde Caçar, Automações e Histórico)
├── style.css             # Estilização escura (Dark UI), tabelas, badges e grade responsiva
├── CONTEXTO_PROJETO.txt  # Referência técnica da arquitetura, protocolo WebSocket e regras de negócio
└── package.json          # Dependências (Electron / electron-builder) e scripts de build
```

---

## ⚠️ Aviso

Este projeto foi desenvolvido para fins educacionais e de conveniência pessoal, respeitando limites de taxa de envio (*rate-limit*) e as travas nativas do servidor do jogo.
