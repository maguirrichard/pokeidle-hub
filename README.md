# 🎮 Poké Idle Hub

Hub desktop multi-contas e assistente inteligente desenvolvido em **Electron** para o jogo de navegador [Poké Idle](https://pokeidle.io). Permite gerenciar até **4 contas isoladas simultaneamente** com automações silenciosas em segundo plano via interceptação nativa de WebSocket.

---

## ✨ Recursos Principais

### 🖥️ Gerenciamento Multi-Contas

- **Sessões 100% Isoladas:** Cada instância utiliza sua própria partição persistente (`persist:pokeidle_1..4`), mantendo logins, cookies e configurações independentes sem conflitos.
- **Layouts Dinâmicos:** Alterne facilmente entre **Modo Abas**, **1×2**, **3 Telas**, **2×2** ou **Tela Cheia (Foco)** em uma única conta.
- **Economia de Recursos:** Feche instâncias inativas (`about:blank`) para liberar memória RAM e controle zoom e áudio individualmente por aba.

### ⚡ Automações via WebSocket (Sem Cliques Simulados)

Toda a comunicação de leitura e envio ocorre diretamente na camada de rede do jogo, sem abrir modais na tela e sem depender da posição dos elementos HTML:

- **🧭 Radar de Melhor Hunt (Sugestão Inteligente):** Analisa em tempo real o rendimento (`XP/hora` ou `Ouro/hora`) do seu Pokémon ativo em todas as hunts liberadas. Exibe um alerta discreto na barra superior (**`🧭 Ir: [Hunt]`**) com opção de trocar com 1 clique (respeitando ondas e travas de combate) ou ignorar.
- **🔴 Auto-Compra de Pokébolas:** Monitora o estoque na memória e repõe automaticamente (Poke, Great, Super ou Ultra Ball) quando cai abaixo do limite configurado.
- **🧪 Auto-Compra de Poções:** Detecta a poção em uso e reabastece o inventário automaticamente conforme o mínimo definido.
- **📋 Triagem Inteligente & Auto-Limpeza:**
  - Avalia cada nova captura com base nos **IVs**, **potência (P5)**, **Shiny** e **status-base da evolução final**.
  - Envia automaticamente exemplares **🏆 PVP** e **⚔️ PVE** para a **Coleção**, registra os qualificados no **Histórico Salvo** e, opcionalmente, vende exemplares **Lixo (< 3,5 e não-Shiny)** para manter o Depot limpo.

---

## 🚀 Como Usar (Versão Executável)

1. Acesse a aba **[Releases](../../releases)** na lateral direita deste repositório.
2. Baixe o arquivo **`PokeIdle Hub.exe`** mais recente na seção **Assets**.
3. Execute o arquivo (versão portátil, não requer instalação) e faça login nas suas contas.

---

## 🛠️ Rodando e Compilando pelo Código-Fonte

Caso queira modificar o projeto ou gerar seu próprio executável:

```bash
# 1. Clone o repositório
git clone https://github.com/maguirrichard/pokeidle-hub
cd SEU_REPOSITORIO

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
├── main.js          # Processo principal do Electron (janela e configurações)
├── preload.js       # Hook de WebSocket, reconstrução de estado delta e simulador de hunts
├── render.js        # Gerenciador de layouts, abas, zoom, mute e webviews isolados
├── automations.js   # Lógica das automações via Socket, Radar de Hunt e Histórico
├── ritmo.js         # Arquivo cópia da extensão oficial /Hunt que contém "o ritmo das hunts pelo simulador do jogo, mapa por mapa"
├── index.html       # Interface principal e modais de configuração
├── style.css        # Estilização escura (Dark UI) e responsividade da grade
└── package.json     # Dependências e configuração do electron-builder
```

---

## ⚠️ Aviso

Este projeto foi desenvolvido para fins educacionais e de conveniência pessoal, respeitando os intervalos mínimos entre comandos e as travas nativas do servidor do jogo.
