/**
 * ============================================================================
 * 1. CONFIGURAÇÕES GLOBAIS E PERSISTÊNCIA DE LAYOUT
 * ============================================================================
 */
const fs = require("fs");
const path = require("path");

let RITMO_JS_CODE = "";
try {
  RITMO_JS_CODE = fs.readFileSync(path.join(__dirname, "ritmo.js"), "utf8");
} catch (e) {
  console.warn("ritmo.js não encontrado:", e.message);
}

const GAME_URL = "https://pokeidle.io";
const TOTAL_ACCOUNTS = 4;
const STORAGE_KEY_LAYOUT = "pokeidle_hub_layout_state_v1";

// Carrega o estado salvo no disco (ou inicia com o padrão 2x2 na primeira vez)
function loadLayoutState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_LAYOUT));
    if (saved) return saved;
  } catch (e) {
    console.error("Erro ao carregar layout:", e);
  }
  return {
    focusedSlot: null,
    isTabsMode: false,
    activeTabSlot: 1,
    closedSlots: [],
    zoomLevels: { 1: 1.0, 2: 1.0, 3: 1.0, 4: 1.0 },
    sidebarCollapsed: false,
  };
}

// Grava no disco qualquer alteração de grade, zoom, aba fechada ou menu recolhido
function saveLayoutState() {
  const state = {
    focusedSlot,
    isTabsMode,
    activeTabSlot,
    closedSlots: Array.from(closedSlots),
    zoomLevels,
    sidebarCollapsed: sidebar.classList.contains("collapsed"),
  };
  localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(state));
}

const savedLayout = loadLayoutState();

// Variáveis de controle inicializadas com os valores salvos anteriormente
let focusedSlot = savedLayout.focusedSlot;
let isTabsMode = savedLayout.isTabsMode;
let activeTabSlot = savedLayout.activeTabSlot;

const closedSlots = new Set(savedLayout.closedSlots);
const zoomLevels = savedLayout.zoomLevels || { 1: 1.0, 2: 1.0, 3: 1.0, 4: 1.0 };

// Cache de referências dos elementos fixos do DOM (HTML)
const sidebar = document.getElementById("sidebar");
const btnHideSidebar = document.getElementById("btnHideSidebar");
const btnShowSidebar = document.getElementById("btnShowSidebar");
const sidebarList = document.getElementById("sidebarList");
const mainGrid = document.getElementById("mainGrid");
const browserTabsBar = document.getElementById("browserTabsBar");

const btnTabsMode = document.getElementById("btnTabsMode");
const btnLayout2 = document.getElementById("btnLayout2");
const btnLayout3 = document.getElementById("btnLayout3");
const btnLayout4 = document.getElementById("btnLayout4");

/**
 * ============================================================================
 * 2. INICIALIZAÇÃO E CONSTRUÇÃO DOS ELEMENTOS NA TELA
 * ============================================================================
 */
function initHub() {
  // Restaura se a barra lateral estava recolhida antes de fechar o app
  if (savedLayout.sidebarCollapsed) {
    sidebar.classList.add("collapsed");
    btnShowSidebar.classList.remove("hidden");
  }

  // Eventos para recolher e expandir o menu lateral (salvando o estado)
  btnHideSidebar.addEventListener("click", () => {
    sidebar.classList.add("collapsed");
    btnShowSidebar.classList.remove("hidden");
    saveLayoutState();
  });

  btnShowSidebar.addEventListener("click", () => {
    sidebar.classList.remove("collapsed");
    btnShowSidebar.classList.add("hidden");
    saveLayoutState();
  });

  // Eventos dos botões de seleção rápida de layout na barra lateral
  btnTabsMode.addEventListener("click", enableTabsMode);
  btnLayout2.addEventListener("click", () => applyPresetCount(2));
  btnLayout3.addEventListener("click", () => applyPresetCount(3));
  btnLayout4.addEventListener("click", () => applyPresetCount(4));

  // Cria dinamicamente os cards laterais e os containers dos jogos
  for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
    createSidebarCard(i);
    createGameSlot(i);
  }

  // Cria a mensagem de aviso caso todas as 4 instâncias sejam fechadas
  const emptyMsg = document.createElement("div");
  emptyMsg.id = "emptyStateMsg";
  emptyMsg.className = "empty-state";
  emptyMsg.style.display = "none";
  emptyMsg.innerText =
    "Nenhuma instância aberta. Clique em uma conta na barra lateral para abrir.";
  mainGrid.appendChild(emptyMsg);

  // Renderiza o layout restaurado
  renderLayout();
}

/**
 * Cria o card de status/atalho de cada conta na barra lateral esquerda
 */
function createSidebarCard(index) {
  const card = document.createElement("div");
  card.className = "instance-card";
  card.id = `card-${index}`;

  card.innerHTML = `
    <div>
      <div class="card-title">Poké Idle ${index}</div>
      <div class="card-url">Sessão #${index}</div>
    </div>
    <span class="badge" id="badge-${index}">ativo</span>
  `;

  card.addEventListener("click", () => {
    if (closedSlots.has(index)) {
      reopenSlot(index);
    } else if (isTabsMode) {
      activeTabSlot = index;
      renderLayout();
    } else {
      toggleFocus(index);
    }
  });

  sidebarList.appendChild(card);
}

/**
 * Cria o container do jogo (cabeçalho de ações + <webview> com sessão isolada)
 */
function createGameSlot(index) {
  const slot = document.createElement("div");
  slot.className = "slot";
  slot.id = `slot-${index}`;

  // Se a conta estava fechada ao sair, inicia em about:blank para poupar RAM
  const initialSrc = closedSlots.has(index) ? "about:blank" : GAME_URL;

  slot.innerHTML = `
    <div class="slot-header">
      <div class="slot-title">
        <span class="status-dot"></span>
        <span>Poké Idle ${index}</span>
      </div>
      <div class="slot-actions">
        <button id="hist-btn-${index}" title="Pokémons Qualificados desta conta">📋</button>
        <button id="hunt-btn-${index}" title="Radar de Melhor Hunt">🧭 Hunt</button>
        <button id="auto-btn-${index}" title="Automações desta conta">🤖 Auto</button>
        <button id="zoom-out-${index}" title="Diminuir Zoom">➖</button>
        <button id="zoom-in-${index}" title="Aumentar Zoom">➕</button>
        <button id="mute-${index}" title="Silenciar/Ativar Áudio">🔊 Som</button>
        <button id="reload-${index}" title="Recarregar Página">↻</button>
        <button id="focus-${index}" title="Alternar Tela Cheia">⛶ Focar</button>
        <button id="devtools-${index}" title="Inspecionar Jogo">🛠️</button>
        <button id="close-${index}" class="btn-close-slot" title="Fechar Instância">✕</button>
      </div>
    </div>
    <webview id="wv-${index}" src="${initialSrc}" partition="persist:pokeidle_${index}" preload="./preload.js"></webview>
  `;

  mainGrid.appendChild(slot);

  // Reaplica automaticamente o zoom salvo e injeta o ritmo.js uma única vez ao carregar
  const wvEl = document.getElementById(`wv-${index}`);
  wvEl.addEventListener("dom-ready", () => {
    if (zoomLevels[index] && zoomLevels[index] !== 1.0) {
      wvEl.setZoomFactor(zoomLevels[index]);
    }
    if (RITMO_JS_CODE) {
      wvEl
        .executeJavaScript(
          `
        ${RITMO_JS_CODE}
        if (window.__pokeidleHub && window.__pokeidleHunt?.ritmo) {
          window.__pokeidleHub.ritmo = window.__pokeidleHunt.ritmo;
        }
      `,
        )
        .catch(() => {});
    }
  });

  // Vincula os eventos de clique de cada botão da barra superior do slot
  document
    .getElementById(`hist-btn-${index}`)
    .addEventListener("click", () => openHistoryModal(index));
  document
    .getElementById(`auto-btn-${index}`)
    .addEventListener("click", () => openAutoModal(index));
  document
    .getElementById(`hunt-btn-${index}`)
    .addEventListener("click", () => handleTopHuntButtonClick(index));
  document
    .getElementById(`zoom-out-${index}`)
    .addEventListener("click", () => changeZoom(index, -0.1));
  document
    .getElementById(`zoom-in-${index}`)
    .addEventListener("click", () => changeZoom(index, 0.1));
  document
    .getElementById(`mute-${index}`)
    .addEventListener("click", () => toggleMute(index));
  document
    .getElementById(`reload-${index}`)
    .addEventListener("click", () => reloadSlot(index));
  document
    .getElementById(`focus-${index}`)
    .addEventListener("click", () => toggleFocus(index));
  document.getElementById(`devtools-${index}`).addEventListener("click", () => {
    document.getElementById(`wv-${index}`).openDevTools();
  });
  document
    .getElementById(`close-${index}`)
    .addEventListener("click", () => closeSlot(index));
}

/**
 * ============================================================================
 * 3. CONTROLE DE MODOS DE EXIBIÇÃO (ABAS, FOCO, FECHAR E REABRIR)
 * ============================================================================
 */
function enableTabsMode() {
  isTabsMode = true;
  focusedSlot = null;

  if (closedSlots.size === TOTAL_ACCOUNTS) {
    reopenSlot(1);
    activeTabSlot = 1;
    return;
  }

  if (closedSlots.has(activeTabSlot)) {
    for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
      if (!closedSlots.has(i)) {
        activeTabSlot = i;
        break;
      }
    }
  }

  renderLayout();
}

function toggleFocus(index) {
  if (isTabsMode) {
    isTabsMode = false;
    focusedSlot = null;
  } else {
    focusedSlot = focusedSlot === index ? null : index;
  }
  renderLayout();
}

function closeSlot(index) {
  closedSlots.add(index);
  const webview = document.getElementById(`wv-${index}`);
  if (webview) webview.src = "about:blank";

  if (focusedSlot === index) focusedSlot = null;

  if (isTabsMode && activeTabSlot === index) {
    for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
      if (!closedSlots.has(i)) {
        activeTabSlot = i;
        break;
      }
    }
  }

  renderLayout();
}

function reopenSlot(index) {
  closedSlots.delete(index);
  const webview = document.getElementById(`wv-${index}`);
  if (webview && webview.src === "about:blank") webview.src = GAME_URL;
  if (isTabsMode) activeTabSlot = index;
  renderLayout();
}

function applyPresetCount(targetOpenCount) {
  isTabsMode = false;
  focusedSlot = null;

  for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
    if (i <= targetOpenCount) {
      if (closedSlots.has(i)) {
        closedSlots.delete(i);
        const wv = document.getElementById(`wv-${i}`);
        if (wv && wv.src === "about:blank") wv.src = GAME_URL;
      }
    } else {
      if (!closedSlots.has(i)) {
        closedSlots.add(i);
        const wv = document.getElementById(`wv-${i}`);
        if (wv) wv.src = "about:blank";
      }
    }
  }
  renderLayout();
}

/**
 * ============================================================================
 * 4. MOTOR DE RENDERIZAÇÃO DO LAYOUT E BARRA DE ABAS
 * ============================================================================
 */
function renderBrowserTabs(openSlots) {
  if (!isTabsMode) {
    browserTabsBar.classList.add("hidden");
    return;
  }

  browserTabsBar.classList.remove("hidden");
  browserTabsBar.innerHTML = "";

  openSlots.forEach((slotNum) => {
    const tab = document.createElement("div");
    tab.className = `browser-tab ${slotNum === activeTabSlot ? "active" : ""}`;
    tab.innerHTML = `
      <span class="tab-dot"></span>
      <span>Poké Idle ${slotNum}</span>
      <button class="browser-tab-close" title="Fechar aba">✕</button>
    `;

    tab.addEventListener("click", (e) => {
      if (e.target.classList.contains("browser-tab-close")) {
        closeSlot(slotNum);
      } else {
        activeTabSlot = slotNum;
        renderLayout();
      }
    });

    browserTabsBar.appendChild(tab);
  });

  const nextClosed = [1, 2, 3, 4].find((n) => closedSlots.has(n));
  if (nextClosed) {
    const addBtn = document.createElement("button");
    addBtn.className = "browser-tab-add";
    addBtn.innerText = `+ Poké Idle ${nextClosed}`;
    addBtn.title = "Abrir próxima instância";
    addBtn.addEventListener("click", () => reopenSlot(nextClosed));
    browserTabsBar.appendChild(addBtn);
  }
}

function renderLayout() {
  const openSlots = [];
  for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
    if (!closedSlots.has(i)) openSlots.push(i);
  }

  renderBrowserTabs(openSlots);

  for (let i = 1; i <= TOTAL_ACCOUNTS; i++) {
    const slotEl = document.getElementById(`slot-${i}`);
    const cardEl = document.getElementById(`card-${i}`);
    const badgeEl = document.getElementById(`badge-${i}`);
    const focusBtn = document.getElementById(`focus-${i}`);

    if (closedSlots.has(i)) {
      slotEl.classList.add("hidden");
      cardEl.classList.add("closed");
      cardEl.classList.remove("focused");
      badgeEl.innerText = "fechado";
      badgeEl.classList.add("closed-badge");
      continue;
    }

    cardEl.classList.remove("closed");
    badgeEl.innerText = "ativo";
    badgeEl.classList.remove("closed-badge");

    if (isTabsMode) {
      if (i === activeTabSlot) {
        slotEl.classList.remove("hidden");
        cardEl.classList.add("focused");
        focusBtn.innerText = "⊞ Grade";
        focusBtn.classList.add("btn-unfocus");
      } else {
        slotEl.classList.add("hidden");
        cardEl.classList.remove("focused");
      }
    } else if (focusedSlot !== null) {
      if (i === focusedSlot) {
        slotEl.classList.remove("hidden");
        cardEl.classList.add("focused");
        focusBtn.innerText = "⊞ Voltar";
        focusBtn.classList.add("btn-unfocus");
      } else {
        slotEl.classList.add("hidden");
        cardEl.classList.remove("focused");
      }
    } else {
      slotEl.classList.remove("hidden");
      cardEl.classList.remove("focused");
      focusBtn.innerText = "⛶ Focar";
      focusBtn.classList.remove("btn-unfocus");
    }
  }

  const emptyMsg = document.getElementById("emptyStateMsg");
  mainGrid.classList.remove("layout-1", "layout-2", "layout-3", "layout-4");

  document
    .querySelectorAll(".slot")
    .forEach((el) => (el.style.gridColumn = ""));

  if (openSlots.length === 0) {
    emptyMsg.style.display = "flex";
    mainGrid.classList.add("layout-1");
  } else {
    emptyMsg.style.display = "none";
    if (isTabsMode || focusedSlot !== null || openSlots.length === 1) {
      mainGrid.classList.add("layout-1");
    } else if (openSlots.length === 2) {
      mainGrid.classList.add("layout-2");
    } else if (openSlots.length === 3) {
      mainGrid.classList.add("layout-3");
      const thirdOpenEl = document.getElementById(`slot-${openSlots[2]}`);
      if (thirdOpenEl) thirdOpenEl.style.gridColumn = "2 / 4";
    } else {
      mainGrid.classList.add("layout-4");
    }
  }

  btnTabsMode.classList.toggle("active", isTabsMode);
  btnLayout2.classList.toggle(
    "active",
    !isTabsMode && focusedSlot === null && openSlots.length === 2,
  );
  btnLayout3.classList.toggle(
    "active",
    !isTabsMode && focusedSlot === null && openSlots.length === 3,
  );
  btnLayout4.classList.toggle(
    "active",
    !isTabsMode && focusedSlot === null && openSlots.length === 4,
  );

  // Salva o novo estado sempre que o layout é atualizado
  saveLayoutState();
}

/**
 * ============================================================================
 * 5. AÇÕES UTILITÁRIAS DO <WEBVIEW> (RELOAD, ÁUDIO E ZOOM)
 * ============================================================================
 */
function reloadSlot(index) {
  document.getElementById(`wv-${index}`).reload();
}

function toggleMute(index) {
  const webview = document.getElementById(`wv-${index}`);
  const btn = document.getElementById(`mute-${index}`);
  const isMuted = !webview.isAudioMuted();
  webview.setAudioMuted(isMuted);
  btn.innerText = isMuted ? "🔇 Mudo" : "🔊 Som";
}

function changeZoom(index, delta) {
  const webview = document.getElementById(`wv-${index}`);
  zoomLevels[index] = Math.max(0.5, Math.min(1.5, zoomLevels[index] + delta));
  webview.setZoomFactor(zoomLevels[index]);
  saveLayoutState(); // Persiste o novo zoom no disco
}

// Ponto de entrada: inicia o aplicativo
initHub();
