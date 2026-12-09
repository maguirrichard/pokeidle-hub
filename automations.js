const BALL_ID_MAP = {
  b1: { id: 1, name: "Poke Ball" },
  b2: { id: 2, name: "Great Ball" },
  b3: { id: 3, name: "Super Ball" },
  b4: { id: 4, name: "Ultra Ball" },
};

const fs = require("fs");
const path = require("path");
let RITMO_JS_CODE = "";
try {
  RITMO_JS_CODE = fs.readFileSync(path.join(__dirname, "ritmo.js"), "utf8");
} catch (e) {
  console.warn("ritmo.js não encontrado:", e.message);
}

const STORAGE_KEY_AUTOS = "pokeidle_hub_auto_configs_v3";

function createDefaultAccountConfig() {
  return {
    busy: false,
    autoHuntActive: false,
    huntOrder: "xp", // 'xp' | 'ouro' | 'abates'
    huntMaxRisk: 50, // 25 | 50 | 85 | 999
    autoHuntStatusText: "Status: Desativado",
    ballActive: false,
    ballType: "b4",
    ballMin: 50,
    ballBuy: 500,
    ballStatusText: "Status: Desativado",
    potActive: false,
    potMin: 30,
    potBuy: 200,
    potStatusText: "Status: Desativado",
    captureActive: false,
    autoSellTrash: false,
    captureStatusText: "Status: Desativado",
  };
}

function loadAutoConfigs() {
  const base = {
    1: createDefaultAccountConfig(),
    2: createDefaultAccountConfig(),
    3: createDefaultAccountConfig(),
    4: createDefaultAccountConfig(),
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_AUTOS));
    if (saved) {
      for (let i = 1; i <= 4; i++) {
        if (saved[i]) {
          base[i] = { ...base[i], ...saved[i], busy: false };
          if (base[i].autoHuntActive)
            base[i].autoHuntStatusText = "Monitorando melhor hunt...";
          if (base[i].ballActive)
            base[i].ballStatusText = "Monitorando via Socket...";
          if (base[i].potActive)
            base[i].potStatusText = "Monitorando via Socket...";
          if (base[i].captureActive)
            base[i].captureStatusText = "Aguardando capturas...";
        }
      }
    }
  } catch (e) {
    console.error("Erro ao carregar configurações salvas:", e);
  }
  return base;
}

function saveAutoConfigs() {
  localStorage.setItem(STORAGE_KEY_AUTOS, JSON.stringify(accountAutos));
}

const accountAutos = loadAutoConfigs();

const evaluatedPokemonIds = {
  1: new Set(),
  2: new Set(),
  3: new Set(),
  4: new Set(),
};

let qualifiedHistory = JSON.parse(
  localStorage.getItem("pokeidle_qualified_history") || "[]",
);
let currentHistoryFilter = "ALL";
let currentModalSlot = 1;
let currentHuntModalSlot = 1;
let currentHuntTableSort = "xp";

// --- REFERÊNCIAS DO MODAL DE RANKING DE HUNTS (🧭 HUNT) ---
const huntModalOverlay = document.getElementById("huntModalOverlay");
const huntModalTitle = document.getElementById("huntModalTitle");
const btnCloseHuntModal = document.getElementById("btnCloseHuntModal");
const huntModalCurrentInfo = document.getElementById("huntModalCurrentInfo");
const huntTableContainer = document.getElementById("huntTableContainer");

// --- REFERÊNCIAS DO MODAL DE AUTOMAÇÕES (🤖 AUTO) ---
const autoModalOverlay = document.getElementById("autoModalOverlay");
const modalAccountTitle = document.getElementById("modalAccountTitle");
const btnCloseAutoModal = document.getElementById("btnCloseAutoModal");

const modalHuntOrder = document.getElementById("modal-hunt-order");
const modalHuntMaxRisk = document.getElementById("modal-hunt-max-risk");
const btnToggleAutoHunt = document.getElementById("btnToggleAutoHunt");
const autoHuntStatus = document.getElementById("autoHuntStatus");

const modalBallType = document.getElementById("modal-ball-type");
const modalBallMin = document.getElementById("modal-ball-min");
const modalBallBuy = document.getElementById("modal-ball-buy");
const btnToggleBallAuto = document.getElementById("btnToggleBallAuto");
const autoBallStatus = document.getElementById("autoBallStatus");

const modalPotMin = document.getElementById("modal-pot-min");
const modalPotBuy = document.getElementById("modal-pot-buy");
const btnTogglePotAuto = document.getElementById("btnTogglePotAuto");
const autoPotStatus = document.getElementById("autoPotStatus");

const modalAutoSellTrash = document.getElementById("modal-auto-sell-trash");
const btnToggleCaptureAuto = document.getElementById("btnToggleCaptureAuto");
const autoCaptureStatus = document.getElementById("autoCaptureStatus");

// --- REFERÊNCIAS DO MODAL DE HISTÓRICO (📋) ---
const historyModalOverlay = document.getElementById("historyModalOverlay");
const btnCloseHistoryModal = document.getElementById("btnCloseHistoryModal");
const btnClearHistory = document.getElementById("btnClearHistory");
const historyListContainer = document.getElementById("historyListContainer");

const formatNum = (n) =>
  new Intl.NumberFormat("pt-BR").format(Math.round(Number(n) || 0));

// --- CACHE GLOBAL DE SPRITES RECORTADOS (looktype -> DataURL) ---
const globalSpriteCache = new Map();

async function fetchSpritesFromWebview(webview, looktypes) {
  const unique = [
    ...new Set((looktypes || []).map(Number).filter((n) => n > 0)),
  ];
  const missing = unique.filter((lt) => !globalSpriteCache.has(lt));
  if (!missing.length || !webview || webview.src === "about:blank") return;

  try {
    const fetched = await webview.executeJavaScript(`
      window.__pokeidleHub ? window.__pokeidleHub.obterSprites(${JSON.stringify(missing)}) : {}
    `);
    if (fetched && typeof fetched === "object") {
      for (const [lt, url] of Object.entries(fetched)) {
        if (url) globalSpriteCache.set(Number(lt), url);
      }
    }
  } catch (e) {
    console.warn("Falha ao buscar sprites:", e);
  }
}

function renderSpriteImg(looktype, size = 32) {
  const lt = Number(looktype);
  const src = lt ? globalSpriteCache.get(lt) : null;
  if (!src) {
    return `<span class="poke-sprite-box" style="width:${size}px;height:${size}px;"></span>`;
  }
  return `<span class="poke-sprite-box" style="width:${size}px;height:${size}px;"><img src="${src}" alt="" /></span>`;
}

// --- FUNÇÕES DO MODAL DE RANKING DE HUNTS (🧭 HUNT) ---
const huntSeasonBanner = document.getElementById("huntSeasonBanner");
const huntDayTypeSelect = document.getElementById("huntDayTypeSelect");
let currentHuntDayOverride = "";

if (huntDayTypeSelect) {
  huntDayTypeSelect.addEventListener("change", () => {
    currentHuntDayOverride = huntDayTypeSelect.value;
    renderHuntModalTable();
  });
}

function handleTopHuntButtonClick(slot) {
  currentHuntModalSlot = slot;
  currentHuntTableSort = accountAutos[slot]?.huntOrder || "xp";
  currentHuntDayOverride = "";
  if (huntDayTypeSelect) huntDayTypeSelect.value = "";
  huntModalTitle.innerText = `🧭 Onde Caçar? — Poké Idle ${slot}`;

  document.querySelectorAll("#huntSortTabs button").forEach((btn) => {
    btn.classList.toggle(
      "active",
      btn.getAttribute("data-sort") === currentHuntTableSort,
    );
  });

  huntModalOverlay.classList.remove("hidden");
  renderHuntModalTable();
}

btnCloseHuntModal.addEventListener("click", () =>
  huntModalOverlay.classList.add("hidden"),
);
huntModalOverlay.addEventListener("click", (e) => {
  if (e.target === huntModalOverlay) huntModalOverlay.classList.add("hidden");
});

document.querySelectorAll("#huntSortTabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document
      .querySelectorAll("#huntSortTabs button")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentHuntTableSort = btn.getAttribute("data-sort");
    renderHuntModalTable();
  });
});

async function renderHuntModalTable() {
  const slot = currentHuntModalSlot;
  const webview = document.getElementById(`wv-${slot}`);
  if (!webview || webview.src === "about:blank") {
    huntTableContainer.innerHTML =
      '<div class="subtitle" style="padding:16px;text-align:center;">Instância fechada.</div>';
    return;
  }

  huntTableContainer.innerHTML =
    '<div class="subtitle" style="padding:16px;text-align:center;">Simulando hunts para o Pokémon ativo...</div>';

  try {
    if (RITMO_JS_CODE) {
      await webview.executeJavaScript(`
        if (window.__pokeidleHub && !window.__pokeidleHub.ritmo) {
          ${RITMO_JS_CODE}
          window.__pokeidleHub.ritmo = window.__pokeidleHunt?.ritmo || null;
        }
      `);
    }

    const overrideArg = currentHuntDayOverride
      ? JSON.stringify(currentHuntDayOverride)
      : "null";
    const data = await webview.executeJavaScript(`
      window.__pokeidleHub ? window.__pokeidleHub.avaliarHunts(${JSON.stringify(currentHuntTableSort)}, ${overrideArg}) : null
    `);

    if (!data || !data.topList || data.topList.length === 0) {
      huntModalCurrentInfo.innerText = "Aguardando dados do jogo...";
      huntTableContainer.innerHTML =
        '<div class="subtitle" style="padding:16px;text-align:center;">Entre no jogo com um Pokémon ativo para calcular.</div>';
      return;
    }

    // Atualiza Banner do Tipo do Dia + Shield do Novato
    if (huntSeasonBanner && data.diaSazonal) {
      const ds = data.diaSazonal;
      const tipoLabel = ds.tipoAplicado || "Nenhum (Dia Comum)";
      const simTag = ds.isSimulado
        ? ' <span class="sim-badge">SIMULADO</span>'
        : "";
      if (ds.tipoAplicado) {
        const escudoTxt = ds.escudo
          ? ' · <span style="color:#60a5fa;">🛡️ Shield do Novato ativo</span> (selvagem normal, seu pokémon 2×)'
          : ' · <span style="color:#fbbf24;">⚔️ Efeito total</span> (2× dano / ¼ dano recebido no Mapa)';
        huntSeasonBanner.innerHTML = `📅 Tipo do Dia: <b style="color:#34d399;">${tipoLabel}</b>${simTag}${escudoTxt}`;
      } else {
        huntSeasonBanner.innerHTML = `📅 Tipo do Dia: <b>Dia Comum</b>${simTag} (sem multiplicador sazonal)`;
      }
    }

    // Busca e recorta os sprites oficiais dos Pokémons das hunts exibidas
    await fetchSpritesFromWebview(
      webview,
      data.topList.map((h) => h.looktype),
    );

    huntModalCurrentInfo.innerHTML = data.atual
      ? `Atual: <b style="color:#34d399;">${data.atual.nome}</b> (Nv ${data.atual.nivel})`
      : "Fora de hunt";

    const renderRiskBadge = (h) => {
      let riskClass = "risk-safe";
      let riskLabel = `${h.riscoPct}%`;
      if (h.umHit || h.riscoPct >= 100) {
        riskClass = "risk-danger";
        riskLabel = `💀 HK (${h.riscoPct}%)`;
      } else if (h.riscoPct > 50) {
        riskClass = "risk-danger";
      } else if (h.riscoPct > 25) {
        riskClass = "risk-warn";
      }
      return `<span class="risk-badge ${riskClass}">${riskLabel}</span>`;
    };

    const columnLayouts = {
      xp: [
        {
          key: "xpH",
          label: "XP/h",
          render: (h) => `<b>${formatNum(h.xpH)}</b>`,
        },
        { key: "kph", label: "Abates", render: (h) => `${formatNum(h.kph)}/h` },
        { key: "ttk", label: "Mata em", render: (h) => `${h.ttk}s` },
        { key: "risco", label: "Risco", render: (h) => renderRiskBadge(h) },
        { key: "ouroH", label: "Ouro/h", render: (h) => formatNum(h.ouroH) },
      ],
      ouro: [
        {
          key: "ouroH",
          label: "Ouro/h",
          render: (h) => `<b>${formatNum(h.ouroH)}</b>`,
        },
        { key: "xpH", label: "XP/h", render: (h) => formatNum(h.xpH) },
        { key: "kph", label: "Abates", render: (h) => `${formatNum(h.kph)}/h` },
        { key: "ttk", label: "Mata em", render: (h) => `${h.ttk}s` },
        { key: "risco", label: "Risco", render: (h) => renderRiskBadge(h) },
      ],
      abates: [
        {
          key: "kph",
          label: "Abates",
          render: (h) => `<b>${formatNum(h.kph)}/h</b>`,
        },
        { key: "ttk", label: "Mata em", render: (h) => `${h.ttk}s` },
        { key: "risco", label: "Risco", render: (h) => renderRiskBadge(h) },
        { key: "xpH", label: "XP/h", render: (h) => formatNum(h.xpH) },
        { key: "ouroH", label: "Ouro/h", render: (h) => formatNum(h.ouroH) },
      ],
    };

    const activeCols = columnLayouts[currentHuntTableSort] || columnLayouts.xp;

    const rowsHtml = data.topList
      .map((h) => {
        const isCurrent = h.slug === data.atualSlug;
        const dynamicCells = activeCols
          .map((col) => `<td>${col.render(h)}</td>`)
          .join("");
        return `
        <tr class="${isCurrent ? "current-hunt-row" : ""}">
          <td>
            <div class="hunt-cell-with-sprite">
              ${renderSpriteImg(h.looktype, 30)}
              <div>
                <b>${h.nome}</b> <span style="color:#94a3b8;font-size:11px;">(Nv ${h.nivel})</span>
              </div>
            </div>
          </td>
          ${dynamicCells}
          <td style="text-align:right;">
            <button class="btn-go-hunt-row ${isCurrent ? "active-here" : ""}" data-slug="${h.slug}" data-nome="${h.nome}" ${isCurrent ? "disabled" : ""}>
              ${isCurrent ? "Aqui" : "Ir"}
            </button>
          </td>
        </tr>
      `;
      })
      .join("");

    const headersHtml = activeCols
      .map((col) => `<th>${col.label}</th>`)
      .join("");

    huntTableContainer.innerHTML = `
      <table class="hunt-table">
        <thead>
          <tr>
            <th>Hunt</th>
            ${headersHtml}
            <th></th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    huntTableContainer
      .querySelectorAll(".btn-go-hunt-row:not([disabled])")
      .forEach((btn) => {
        btn.addEventListener("click", async () => {
          const slug = btn.getAttribute("data-slug");
          const nome = btn.getAttribute("data-nome");
          btn.innerText = "...";
          const res = await webview.executeJavaScript(`
          window.__pokeidleHub ? window.__pokeidleHub.irParaHunt(${JSON.stringify(slug)}) : { ok: false, motivo: 'no_hub' }
        `);
          if (res?.ok) {
            huntModalCurrentInfo.innerHTML = `✅ Indo para <b style="color:#34d399;">${nome}</b>!`;
            setTimeout(renderHuntModalTable, 1200);
          } else {
            const motivos = {
              em_combate: "Aguarde fim da onda ou 3s sem dano!",
              cooldown_entrada: "Aguarde 12s após entrar na hunt!",
              local_bloqueado: "Saia do Centro/Casa/Safari primeiro!",
              rate_limit: "Aguarde 3 segundos!",
            };
            huntModalCurrentInfo.innerHTML = `<span style="color:#fbbf24;">⚠️ ${motivos[res?.motivo] || res?.motivo}</span>`;
            btn.innerText = "Ir";
          }
        });
      });
  } catch (err) {
    huntTableContainer.innerHTML =
      '<div class="subtitle" style="padding:16px;text-align:center;">Erro ao simular hunts.</div>';
  }
}

// --- FUNÇÕES DO MODAL DE AUTOMAÇÕES (🤖 AUTO) ---
function openAutoModal(slot) {
  currentModalSlot = slot;
  const cfg = accountAutos[slot];

  modalAccountTitle.innerText = `Automações — Poké Idle ${slot}`;
  modalHuntOrder.value = cfg.huntOrder || "xp";
  modalHuntMaxRisk.value = String(cfg.huntMaxRisk ?? 50);
  modalBallType.value = cfg.ballType;
  modalBallMin.value = cfg.ballMin;
  modalBallBuy.value = cfg.ballBuy;
  modalPotMin.value = cfg.potMin;
  modalPotBuy.value = cfg.potBuy;
  if (modalAutoSellTrash) modalAutoSellTrash.checked = !!cfg.autoSellTrash;

  syncModalUI();
  autoModalOverlay.classList.remove("hidden");
}

btnCloseAutoModal.addEventListener("click", () =>
  autoModalOverlay.classList.add("hidden"),
);
autoModalOverlay.addEventListener("click", (e) => {
  if (e.target === autoModalOverlay) autoModalOverlay.classList.add("hidden");
});

modalHuntOrder.addEventListener("change", () => {
  accountAutos[currentModalSlot].huntOrder = modalHuntOrder.value;
  saveAutoConfigs();
});
modalHuntMaxRisk.addEventListener("change", () => {
  accountAutos[currentModalSlot].huntMaxRisk =
    Number(modalHuntMaxRisk.value) || 50;
  saveAutoConfigs();
});

btnToggleAutoHunt.addEventListener("click", () => {
  const cfg = accountAutos[currentModalSlot];
  cfg.autoHuntActive = !cfg.autoHuntActive;
  cfg.autoHuntStatusText = cfg.autoHuntActive
    ? "Monitorando melhor hunt..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

modalBallType.addEventListener("change", () => {
  accountAutos[currentModalSlot].ballType = modalBallType.value;
  saveAutoConfigs();
});
modalBallMin.addEventListener("input", () => {
  accountAutos[currentModalSlot].ballMin = Number(modalBallMin.value) || 1;
  saveAutoConfigs();
});
modalBallBuy.addEventListener("input", () => {
  accountAutos[currentModalSlot].ballBuy = Number(modalBallBuy.value) || 1;
  saveAutoConfigs();
});
modalPotMin.addEventListener("input", () => {
  accountAutos[currentModalSlot].potMin = Number(modalPotMin.value) || 1;
  saveAutoConfigs();
});
modalPotBuy.addEventListener("input", () => {
  accountAutos[currentModalSlot].potBuy = Number(modalPotBuy.value) || 1;
  saveAutoConfigs();
});

if (modalAutoSellTrash) {
  modalAutoSellTrash.addEventListener("change", () => {
    accountAutos[currentModalSlot].autoSellTrash = modalAutoSellTrash.checked;
    saveAutoConfigs();
  });
}

btnToggleBallAuto.addEventListener("click", () => {
  const cfg = accountAutos[currentModalSlot];
  cfg.ballActive = !cfg.ballActive;
  cfg.ballStatusText = cfg.ballActive
    ? "Monitorando via Socket..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

btnTogglePotAuto.addEventListener("click", () => {
  const cfg = accountAutos[currentModalSlot];
  cfg.potActive = !cfg.potActive;
  cfg.potStatusText = cfg.potActive
    ? "Monitorando via Socket..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

btnToggleCaptureAuto.addEventListener("click", () => {
  const cfg = accountAutos[currentModalSlot];
  cfg.captureActive = !cfg.captureActive;
  cfg.captureStatusText = cfg.captureActive
    ? "Aguardando capturas..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

function syncModalUI() {
  const cfg = accountAutos[currentModalSlot];

  btnToggleAutoHunt.innerText = cfg.autoHuntActive
    ? "⏹ Parar Auto-Hunt"
    : "▶ Ativar Auto-Hunt";
  btnToggleAutoHunt.classList.toggle("running", cfg.autoHuntActive);
  autoHuntStatus.innerText = cfg.autoHuntStatusText;

  btnToggleBallAuto.innerText = cfg.ballActive
    ? "⏹ Parar Auto-Pokébola"
    : "▶ Ativar Auto-Pokébola";
  btnToggleBallAuto.classList.toggle("running", cfg.ballActive);
  autoBallStatus.innerText = cfg.ballStatusText;

  btnTogglePotAuto.innerText = cfg.potActive
    ? "⏹ Parar Auto-Poção"
    : "▶ Ativar Auto-Poção";
  btnTogglePotAuto.classList.toggle("running", cfg.potActive);
  autoPotStatus.innerText = cfg.potStatusText;

  btnToggleCaptureAuto.innerText = cfg.captureActive
    ? "⏹ Parar Triagem"
    : "▶ Ativar Triagem de Capturas";
  btnToggleCaptureAuto.classList.toggle("running", cfg.captureActive);
  autoCaptureStatus.innerText = cfg.captureStatusText;

  for (let i = 1; i <= 4; i++) {
    const tabBtn = document.getElementById(`auto-btn-${i}`);
    const isAnyActive =
      accountAutos[i].autoHuntActive ||
      accountAutos[i].ballActive ||
      accountAutos[i].potActive ||
      accountAutos[i].captureActive;
    if (tabBtn) {
      tabBtn.classList.toggle("auto-active-btn", isAnyActive);
      tabBtn.innerText = isAnyActive ? "🤖 Auto (ON)" : "🤖 Auto";
    }
  }
}

syncModalUI();

// --- HISTÓRICO DE POKÉMONS QUALIFICADOS POR CONTA (BOTÃO 📋) ---
let currentHistorySlot = 1;
const historyModalTitle = document.getElementById("historyModalTitle");

function openHistoryModal(slot) {
  currentHistorySlot = slot;
  if (historyModalTitle) {
    historyModalTitle.innerText = `📋 Pokémons Qualificados — Poké Idle ${slot}`;
  }
  renderHistoryModal();
  historyModalOverlay.classList.remove("hidden");
}

btnCloseHistoryModal.addEventListener("click", () =>
  historyModalOverlay.classList.add("hidden"),
);
historyModalOverlay.addEventListener("click", (e) => {
  if (e.target === historyModalOverlay)
    historyModalOverlay.classList.add("hidden");
});

btnClearHistory.addEventListener("click", () => {
  // Limpa apenas os registros da conta aberta no modal
  qualifiedHistory = qualifiedHistory.filter(
    (item) => item.slot !== currentHistorySlot,
  );
  localStorage.setItem(
    "pokeidle_qualified_history",
    JSON.stringify(qualifiedHistory),
  );
  renderHistoryModal();
});

document.querySelectorAll(".history-filters button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document
      .querySelectorAll(".history-filters button")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentHistoryFilter = btn.getAttribute("data-filter");
    renderHistoryModal();
  });
});

function saveQualifiedPokemon(record) {
  qualifiedHistory.unshift(record);
  if (qualifiedHistory.length > 400) qualifiedHistory.pop();
  localStorage.setItem(
    "pokeidle_qualified_history",
    JSON.stringify(qualifiedHistory),
  );
  if (
    !historyModalOverlay.classList.contains("hidden") &&
    record.slot === currentHistorySlot
  ) {
    renderHistoryModal();
  }
}

async function renderHistoryModal() {
  const byAccount = qualifiedHistory.filter(
    (item) => item.slot === currentHistorySlot,
  );
  const filtered =
    currentHistoryFilter === "ALL"
      ? byAccount
      : byAccount.filter((item) => item.tier === currentHistoryFilter);

  if (filtered.length === 0) {
    historyListContainer.innerHTML = `<div class="subtitle" style="text-align:center; padding: 20px;">Nenhum Pokémon qualificado registrado na Conta ${currentHistorySlot} neste filtro.</div>`;
    return;
  }

  const webview = document.getElementById(`wv-${currentHistorySlot}`);
  await fetchSpritesFromWebview(
    webview,
    filtered.map((item) => item.looktype),
  );

  historyListContainer.innerHTML = filtered
    .map(
      (item) => `
    <div class="history-item">
      <div style="display:flex;align-items:center;gap:10px;">
        ${renderSpriteImg(item.looktype, 34)}
        <div class="history-info">
          <div class="history-name">
            ${item.isShiny ? "✨ " : ""}${item.name} (${item.finalName})
          </div>
          <div class="history-meta">
            Nota Final Natural: <b>${item.finalNote.toFixed(3)}</b> | Top Stats: <b>${item.topStatsText}</b> | ${item.time}
          </div>
        </div>
      </div>
      <span class="tier-badge tier-${item.tier}">${item.tierLabel}</span>
    </div>
  `,
    )
    .join("");
}

// --- LOOP PRINCIPAL DE AUTOMAÇÕES VIA WEBSOCKET (A CADA 3 SEGUNDOS) ---
setInterval(async () => {
  for (let slot = 1; slot <= 4; slot++) {
    const cfg = accountAutos[slot];
    if (
      (!cfg.autoHuntActive &&
        !cfg.ballActive &&
        !cfg.potActive &&
        !cfg.captureActive) ||
      cfg.busy
    )
      continue;

    const webview = document.getElementById(`wv-${slot}`);
    if (!webview || webview.src === "about:blank") continue;

    cfg.busy = true;
    try {
      if (cfg.autoHuntActive) await runAutoHuntWS(slot, webview, cfg);
      if (cfg.ballActive) await runBallAutomationWS(slot, webview, cfg);
      if (cfg.potActive) await runPotionAutomationWS(slot, webview, cfg);
      if (cfg.captureActive) await runCaptureAutomation(slot, webview, cfg);
    } catch (err) {
      console.error(`Erro na automação da conta ${slot}:`, err);
    } finally {
      cfg.busy = false;
    }
  }
}, 3000);

// --- 0. AUTO-HUNT INTELIGENTE COM FILTRO DE RISCO MÁXIMO ---
async function runAutoHuntWS(slot, webview, cfg) {
  const order = cfg.huntOrder || "xp";
  const maxRisk = Number(cfg.huntMaxRisk) || 50;

  if (RITMO_JS_CODE) {
    await webview.executeJavaScript(`
      if (window.__pokeidleHub && !window.__pokeidleHub.ritmo) {
        ${RITMO_JS_CODE}
        window.__pokeidleHub.ritmo = window.__pokeidleHunt?.ritmo || null;
      }
    `);
  }

  const res = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome) return { status: "waiting_ws" };

      const data = await Hub.avaliarHunts(${JSON.stringify(order)});
      if (!data || !data.topList || data.topList.length === 0) return { status: "no_hunts" };

      const safeHunts = data.topList.filter(h => h.riscoPct <= ${maxRisk});
      const best = safeHunts[0];
      if (!best) return { status: "all_risky" };

      if (best.slug === data.atualSlug) {
        return { status: "ok", nome: best.nome, risco: best.riscoPct };
      }

      const moveRes = Hub.irParaHunt(best.slug);
      return {
        status: moveRes.ok ? "moved" : "waiting_window",
        nome: best.nome,
        risco: best.riscoPct,
        motivo: moveRes.motivo
      };
    })();
  `);

  if (!res) return;
  if (res.status === "ok")
    cfg.autoHuntStatusText = `✅ Em: ${res.nome} (Risco ${res.risco}%)`;
  else if (res.status === "moved")
    cfg.autoHuntStatusText = `🚀 Indo para: ${res.nome} (Risco ${res.risco}%)`;
  else if (res.status === "waiting_window")
    cfg.autoHuntStatusText = `⏳ Melhor: ${res.nome} (aguardando onda...)`;
  else if (res.status === "all_risky")
    cfg.autoHuntStatusText = `⚠️ Nenhuma hunt abaixo de ${maxRisk}% de risco`;
  if (currentModalSlot === slot) syncModalUI();
}

// --- 1. AUTO-POKÉBOLA VIA WEBSOCKET ---
async function runBallAutomationWS(slot, webview, cfg) {
  const ballMeta = BALL_ID_MAP[cfg.ballType];
  if (!ballMeta) return;

  const res = await webview.executeJavaScript(`
    (function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome) return { status: "waiting_ws" };

      const ballId = ${ballMeta.id};
      const stock = Number(Hub.eu.balls?.[ballId]) || 0;
      if (stock >= ${cfg.ballMin}) return { status: "ok", stock };

      const info = (Hub.welcome.catalogoBolas || []).find(b => b.id === ballId);
      const price = Number(info?.priceGold) || 0;
      if (price <= 0) return { status: "no_price" };

      const gold = Number(Hub.eu.gold) || 0;
      const maxAfford = Math.floor(gold / price);
      const qty = Math.min(${cfg.ballBuy}, maxAfford);
      if (qty < 1) return { status: "no_gold", stock };

      const sent = Hub.enviar({ t: "shop.buy", kind: "ball", id: ballId, qty });
      return sent ? { status: "bought", qty, stock } : { status: "rate_limit", stock };
    })();
  `);

  if (!res) return;
  if (res.status === "ok") cfg.ballStatusText = `Estoque OK (${res.stock})`;
  else if (res.status === "bought")
    cfg.ballStatusText = `⚡ +${res.qty} compradas via Socket!`;
  else if (res.status === "no_gold")
    cfg.ballStatusText = `Ouro insuficiente (Estoque: ${res.stock})`;
  if (currentModalSlot === slot) syncModalUI();
}

// --- 2. AUTO-POÇÃO INTELIGENTE POR HP MÁXIMO DO POKÉMON ATIVO ---
async function runPotionAutomationWS(slot, webview, cfg) {
  const res = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome) return { status: "waiting_ws" };

      const jogo = await Hub.carregarJogo();
      const heals = (jogo.itens || [])
        .filter(i => i.category === "heal" && Number(i.npcPrice) > 0)
        .map(i => {
          // Lê quanto a poção cura (seja por propriedade numérica ou pelo nome/preço)
          const healVal = Number(i.healAmount ?? i.heal ?? i.hp ?? i.amount ?? 0);
          return { ...i, healVal };
        })
        .sort((a, b) => Number(a.npcPrice) - Number(b.npcPrice));

      if (!heals.length) return { status: "no_catalog" };

      // Descobre o HP máximo de combate do Pokémon ativo
      const pk = (Hub.eu.pokemons ?? []).find(p => p.id === Hub.eu.activeId);
      const maxHp = pk
        ? (pk.maxHp ?? Math.max(24, Math.round((pk.stats?.hp || 20) * 12)))
        : 500;

      // Escolhe a poção ideal: a menor que cubra pelo menos 65% do HP máximo (sem desperdiçar cura excessiva)
      // Se nenhuma tiver healVal mapeado no JSON, usa faixas de HP padrão do PokeIdle
      let targetPot = heals[0];
      const hasHealData = heals.some(h => h.healVal > 0);

      if (hasHealData) {
        targetPot = heals.find(h => h.healVal >= maxHp * 0.65) || heals[heals.length - 1];
      } else {
        // Fallback por faixa de HP máximo (Potion -> Super -> Hyper -> Max/Full)
        if (maxHp <= 350) targetPot = heals[0];
        else if (maxHp <= 1000) targetPot = heals[Math.min(1, heals.length - 1)];
        else if (maxHp <= 2500) targetPot = heals[Math.min(2, heals.length - 1)];
        else targetPot = heals[heals.length - 1];
      }

      const stock = Number(Hub.eu.items?.[targetPot.id]) || 0;
      if (stock >= ${cfg.potMin}) return { status: "ok", stock, name: targetPot.name, maxHp };

      const gold = Number(Hub.eu.gold) || 0;
      const maxAfford = Math.floor(gold / Number(targetPot.npcPrice));
      const qty = Math.min(${cfg.potBuy}, maxAfford);
      if (qty < 1) return { status: "no_gold", stock, name: targetPot.name, maxHp };

      const sent = Hub.enviar({ t: "shop.buy", kind: "item", id: targetPot.id, qty });
      return sent
        ? { status: "bought", qty, name: targetPot.name, maxHp }
        : { status: "rate_limit", stock, name: targetPot.name, maxHp };
    })();
  `);

  if (!res) return;
  if (res.status === "ok")
    cfg.potStatusText = `OK: ${res.stock}× ${res.name} (HP: ${res.maxHp})`;
  else if (res.status === "bought")
    cfg.potStatusText = `⚡ +${res.qty} ${res.name} (HP: ${res.maxHp})!`;
  else if (res.status === "no_gold")
    cfg.potStatusText = `Ouro insuficiente (${res.name}: ${res.stock})`;
  if (currentModalSlot === slot) syncModalUI();
}

// --- 3. TRIAGEM DE CAPTURAS + AUTO-VENDA DE LIXO (BLINDADA) ---
const accountBaselinePokemonIds = {
  1: null,
  2: null,
  3: null,
  4: null,
};
const sellAttemptCounts = {
  1: new Map(),
  2: new Map(),
  3: new Map(),
  4: new Map(),
};

async function runCaptureAutomation(slot, webview, cfg) {
  const evaluatedArray = Array.from(evaluatedPokemonIds[slot]);
  const isFirstScan = accountBaselinePokemonIds[slot] === null;
  const baselineArray = isFirstScan
    ? []
    : Array.from(accountBaselinePokemonIds[slot]);

  const result = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Array.isArray(Hub.eu.pokemons)) return { status: "waiting_ws" };

      // Na 1ª leitura da sessão, fotografa todos os Pokémons já existentes (Coleção + Depot antigo)
      if (${isFirstScan}) {
        return {
          status: "baseline_captured",
          ids: Hub.eu.pokemons.map(p => String(p.id))
        };
      }

      const baselineSet = new Set(${JSON.stringify(baselineArray)});
      const alreadyChecked = new Set(${JSON.stringify(evaluatedArray)});

      // Coleta todos os IDs protegidos pelo próprio jogo (Equipe + Coleção + Travados)
      const protectedIds = new Set();
      if (Array.isArray(Hub.eu.automation?.pokemonTravado)) {
        Hub.eu.automation.pokemonTravado.forEach(id => protectedIds.add(String(id)));
      }
      if (Array.isArray(Hub.eu.colecao)) Hub.eu.colecao.forEach(id => protectedIds.add(String(id)));
      if (Hub.eu.pastas && typeof Hub.eu.pastas === 'object') {
        Object.values(Hub.eu.pastas).forEach(arr => {
          if (Array.isArray(arr)) arr.forEach(id => protectedIds.add(String(id)));
        });
      }


      // Pega apenas Pokémons NOVOS (capturados após abrir o Hub), fora da equipe e fora da Coleção
      const candidates = [...Hub.eu.pokemons].reverse();
      const target = candidates.find(p => {
        const idStr = String(p.id);
        return (
          !baselineSet.has(idStr) &&
          !protectedIds.has(idStr) &&
          !alreadyChecked.has(idStr) &&
          p.slot == null &&
          (p.pasta == null || p.pasta === -1)
        );
      });

      if (!target) return { status: "idle" };

      // Aguarda 3.5s após a captura para o servidor liberar o Pokémon da animação
      const ageMs = Date.now() - (Number(target.caughtAt) || 0);
      if (target.caughtAt && ageMs < 3500) {
        return { status: "waiting_animation", name: target.nome };
      }

      const evoData = Hub.avaliarEvolucaoNatural
        ? await Hub.avaliarEvolucaoNatural(target)
        : { finalName: target.nome, finalNote: Number(target.nota) || 0, refEsp: {} };

      const refEsp = evoData.refEsp || {};
      const finalName = evoData.finalName;
      const finalNote = evoData.finalNote;

      const statPairs = [
        { name: "HP", base: Number(refEsp.baseHp) || 0, iv: Number(target.ivs?.hp) || 0 },
        { name: "ATK", base: Number(refEsp.baseAtk) || 0, iv: Number(target.ivs?.atk) || 0 },
        { name: "DEF", base: Number(refEsp.baseDef) || 0, iv: Number(target.ivs?.def) || 0 },
        { name: "SP.ATK", base: Number(refEsp.baseSpAtk) || 0, iv: Number(target.ivs?.spAtk) || 0 },
        { name: "SP.DEF", base: Number(refEsp.baseSpDef) || 0, iv: Number(target.ivs?.spDef) || 0 },
        { name: "SPEED", base: Number(refEsp.baseSpeed) || 0, iv: Number(target.ivs?.speed) || 0 },
      ];
      statPairs.sort((a, b) => b.base - a.base);

      const top1 = statPairs[0] || { name: "-", iv: 0 };
      const top2 = statPairs[1] || { name: "-", iv: 0 };

      const isShiny = !!target.shiny;
      const isP5 = Number(target.potencia) >= 5;

      let tier = "LIXO";
      let tierLabel = "Lixo (< 3,5)";

      if ((isShiny || isP5) && top1.iv >= 26 && top2.iv >= 24) {
        tier = "PVP";
        tierLabel = "🏆 PVP (Excelente)";
      } else if (finalNote >= 4.5 && top1.iv >= 24) {
        tier = "PVE";
        tierLabel = "⚔️ PVE (Bom)";
      } else if (finalNote >= 3.5 || isShiny || isP5) {
        tier = "SACRIFICIO";
        tierLabel = "🧪 Sacrifício (3,5+)";
      }

      if (tier === "PVP" || tier === "PVE") {
        const moved = Hub.enviar({ t: "colecao.pasta.mover", pokemonId: Number(target.id), pasta: 0 });
        if (!moved) return { status: "rate_limit" };
      }

      let sold = false;
      if (
        tier === "LIXO" &&
        ${!!cfg.autoSellTrash} &&
        !isShiny &&
        Number(target.potencia) < 5 &&
        finalNote < 3.5 &&
        target.slot == null &&
        !target.starter
      ) {
        sold = Hub.enviar({ t: "shop.sellPokemon", pokemonId: Number(target.id) });
        if (!sold) return { status: "rate_limit" };
      }

            return {
        status: "evaluated",
        key: String(target.id),
        name: target.nome,
        finalName,
        isShiny,
        finalNote,
        looktype: Number(evoData.looktype) || 0,
        tier,
        tierLabel,
        sold,
        topStatsText: top1.name + " IV " + top1.iv + " / " + top2.name + " IV " + top2.iv
      };
    })();
  `);

  if (!result) return;

  if (result.status === "baseline_captured") {
    accountBaselinePokemonIds[slot] = new Set(result.ids);
    cfg.captureStatusText = "⚡ Monitorando novas capturas...";
  } else if (result.status === "waiting_animation") {
    cfg.captureStatusText = `⏳ Avaliando ${result.name}...`;
  } else if (result.status === "rate_limit") {
    cfg.captureStatusText = "⏳ Aguardando intervalo de envio...";
  } else if (result.status === "idle") {
    cfg.captureStatusText = "⚡ Aguardando novas capturas...";
  } else if (result.status === "evaluated") {
    if (result.sold) {
      // Permite até 2 tentativas de venda (caso o 1º envio ocorra durante a animação) e depois encerra
      const attempts = (sellAttemptCounts[slot].get(result.key) || 0) + 1;
      sellAttemptCounts[slot].set(result.key, attempts);
      if (attempts >= 2) {
        evaluatedPokemonIds[slot].add(result.key);
      }
      cfg.captureStatusText = `💰 ${result.name} vendido (Lixo)`;
    } else {
      evaluatedPokemonIds[slot].add(result.key);
      cfg.captureStatusText = `${result.name}: ${result.tierLabel}`;
    }

    if (result.tier !== "LIXO") {
      saveQualifiedPokemon({
        slot,
        name: result.name,
        finalName: result.finalName,
        isShiny: result.isShiny,
        finalNote: result.finalNote,
        looktype: result.looktype,
        tier: result.tier,
        tierLabel: result.tierLabel,
        topStatsText: result.topStatsText,
        time: new Date().toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      });
    }
  }
  if (currentModalSlot === slot) syncModalUI();
}
