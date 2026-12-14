const BALL_ID_MAP = {
  b1: { id: 1, name: "Poke Ball" },
  b2: { id: 2, name: "Great Ball" },
  b3: { id: 3, name: "Super Ball" },
  b4: { id: 4, name: "Ultra Ball" },
};

const STORAGE_KEY_AUTOS = "pokeidle_hub_auto_configs_v4";

function createDefaultAccountConfig() {
  return {
    busy: false,
    autoHuntActive: false,
    huntOrder: "xp",
    huntMaxRisk: 50,
    autoHuntStatusText: "Status: Desativado",
    ballActive: false,
    ballType: "b4",
    ballMin: 50,
    ballBuy: 500,
    ballStatusText: "Status: Desativado",
    potActive: false,
    potTier: "auto", // 'auto' | 'best' | '0' | '1' | '2' | '3'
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

// Travas anti-compra duplicada (evita loop de compra quando o servidor demora a confirmar o pacote delta)
const purchaseLocks = {
  1: { ballUntil: 0, lastBallStock: -1, potUntil: 0, lastPotStock: -1 },
  2: { ballUntil: 0, lastBallStock: -1, potUntil: 0, lastPotStock: -1 },
  3: { ballUntil: 0, lastBallStock: -1, potUntil: 0, lastPotStock: -1 },
  4: { ballUntil: 0, lastBallStock: -1, potUntil: 0, lastPotStock: -1 },
};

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

const modalPotTier = document.getElementById("modal-pot-tier");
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

    await fetchSpritesFromWebview(
      webview,
      data.topList.map((h) => h.looktype),
    );

    huntModalCurrentInfo.innerHTML = data.atual
      ? `Atual: <b style="color:#34d399;">${data.atual.nome}</b> (Nv ${data.atual.nivel} · ${data.atual.regiao})`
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
                <div><b>${h.nome}</b> <span style="color:#94a3b8;font-size:11px;">(Nv ${h.nivel})</span></div>
                <span class="region-badge">📍 ${h.regiao || "Mapa"}</span>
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
            <th>Hunt / Região</th>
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
  modalPotTier.value = cfg.potTier || "auto";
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
  purchaseLocks[currentModalSlot].ballUntil = 0;
  saveAutoConfigs();
});

modalBallMin.addEventListener("input", () => {
  accountAutos[currentModalSlot].ballMin = Math.max(
    1,
    Number(modalBallMin.value) || 1,
  );
  saveAutoConfigs();
});

modalBallBuy.addEventListener("input", () => {
  accountAutos[currentModalSlot].ballBuy = Math.max(
    1,
    Number(modalBallBuy.value) || 1,
  );
  saveAutoConfigs();
});

modalPotTier.addEventListener("change", () => {
  accountAutos[currentModalSlot].potTier = modalPotTier.value;
  purchaseLocks[currentModalSlot].potUntil = 0;
  saveAutoConfigs();
});

modalPotMin.addEventListener("input", () => {
  accountAutos[currentModalSlot].potMin = Math.max(
    1,
    Number(modalPotMin.value) || 1,
  );
  saveAutoConfigs();
});

modalPotBuy.addEventListener("input", () => {
  accountAutos[currentModalSlot].potBuy = Math.max(
    1,
    Number(modalPotBuy.value) || 1,
  );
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
  purchaseLocks[currentModalSlot].ballUntil = 0;
  cfg.ballStatusText = cfg.ballActive
    ? "Monitorando via Socket..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

btnTogglePotAuto.addEventListener("click", () => {
  const cfg = accountAutos[currentModalSlot];
  cfg.potActive = !cfg.potActive;
  purchaseLocks[currentModalSlot].potUntil = 0;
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

// --- 1. AUTO-POKÉBOLA BLINDADO CONTRA LOOP INFINITO ---
async function runBallAutomationWS(slot, webview, cfg) {
  const ballMeta = BALL_ID_MAP[cfg.ballType];
  if (!ballMeta) return;

  const lock = purchaseLocks[slot];
  const now = Date.now();
  const minTarget = Math.max(1, Number(cfg.ballMin) || 1);
  const buyBatch = Math.max(1, Number(cfg.ballBuy) || 1);

  const res = await webview.executeJavaScript(`
    (function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome || !Hub.eu.balls) return { status: "waiting_ws" };

      const ballId = ${ballMeta.id};
      const rawVal = Hub.eu.balls[ballId] ?? Hub.eu.balls[String(ballId)];
      if (rawVal === undefined || rawVal === null) return { status: "waiting_balls" };

      const stock = Number(rawVal) || 0;
      const info = (Hub.welcome.catalogoBolas || []).find(b => Number(b.id) === ballId);
      const price = Number(info?.priceGold) || 0;
      const gold = Number(Hub.eu.gold) || 0;

      return { status: "checked", stock, price, gold };
    })();
  `);

  if (!res || res.status !== "checked") return;

  if (lock.lastBallStock >= 0 && res.stock > lock.lastBallStock) {
    lock.ballUntil = 0;
  }
  lock.lastBallStock = res.stock;

  if (res.stock >= minTarget) {
    lock.ballUntil = 0;
    cfg.ballStatusText = `Estoque OK (${formatNum(res.stock)})`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  if (now < lock.ballUntil) {
    const secs = Math.ceil((lock.ballUntil - now) / 1000);
    cfg.ballStatusText = `⏳ Confirmando compra (${secs}s)... Estoque: ${formatNum(res.stock)}`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  if (res.price <= 0) return;

  const maxAfford = Math.floor(res.gold / res.price);
  const qty = Math.min(buyBatch, maxAfford);
  if (qty < 1) {
    cfg.ballStatusText = `Ouro insuficiente (Estoque: ${formatNum(res.stock)})`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  lock.ballUntil = now + 12000;

  const sent = await webview.executeJavaScript(
    `window.__pokeidleHub ? window.__pokeidleHub.enviar({ t: "shop.buy", kind: "ball", id: ${ballMeta.id}, qty: ${qty} }) : false`,
  );

  if (sent) {
    cfg.ballStatusText = `⚡ +${formatNum(qty)} ${ballMeta.name} enviadas!`;
  } else {
    lock.ballUntil = now + 3000;
  }
  if (currentModalSlot === slot) syncModalUI();
}

// --- 2. AUTO-POÇÃO COMPLETO (TODAS AS POÇÕES DE HP + ESCOLHA AUTOMÁTICA/MANUAL) ---
async function runPotionAutomationWS(slot, webview, cfg) {
  const lock = purchaseLocks[slot];
  const now = Date.now();
  const minTarget = Math.max(1, Number(cfg.potMin) || 1);
  const buyBatch = Math.max(1, Number(cfg.potBuy) || 1);
  const tierMode = String(cfg.potTier || "auto");

  const res = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome || !Hub.eu.items) return { status: "waiting_ws" };

      const jogo = await Hub.carregarJogo();
      const hpPotions = (jogo.itens || [])
        .filter(i => {
          if (Number(i.npcPrice) <= 0) return false;
          const cat = String(i.category || '').toLowerCase();
          const name = String(i.name || '').toLowerCase();
          const idStr = String(i.id || '').toLowerCase();
          const isReviveOrStatus = /revive|antidote|paralyz|burn|ice|awakening|full heal|sacred|ether|elixir|berry|candy/i.test(name + ' ' + idStr);
          if (isReviveOrStatus) return false;
          return cat === 'heal' || /potion|po[cç][aã]o|full restore/i.test(name);
        })
        .map(i => {
          let healVal = Number(i.healAmount ?? i.heal ?? i.hp ?? i.amount ?? i.restore ?? 0);
          if (healVal <= 0) {
            const txt = String(i.description ?? i.desc ?? i.name ?? '');
            const match = txt.match(/(\\d{2,5})\\s*(hp|vida|pv)/i) || txt.match(/(\\d{2,5})/);
            if (match) healVal = Number(match[1]) || 0;
          }
          const isFull = /max|full|completa|total/i.test(String(i.name || ''));
          return { ...i, healVal: isFull && healVal <= 0 ? 999999 : healVal, isFull };
        })
        .sort((a, b) => {
          if (a.healVal !== b.healVal && a.healVal > 0 && b.healVal > 0) return a.healVal - b.healVal;
          return Number(a.npcPrice) - Number(b.npcPrice);
        });

      if (!hpPotions.length) return { status: "no_catalog" };

      const pk = (Hub.eu.pokemons ?? []).find(p => p.id === Hub.eu.activeId);
      const maxHp = pk
        ? (pk.maxHp ?? Math.max(24, Math.round((pk.stats?.hp || 20) * 12)))
        : 500;

      let targetPot = hpPotions[hpPotions.length - 1];
      const mode = ${JSON.stringify(tierMode)};

      if (mode === 'best') {
        targetPot = hpPotions[hpPotions.length - 1];
      } else if (/^\\d+$/.test(mode)) {
        const idx = Math.min(Number(mode), hpPotions.length - 1);
        targetPot = hpPotions[idx];
      } else {
        const hasRealValues = hpPotions.some(p => p.healVal > 0 && !p.isFull);
        if (hasRealValues) {
          targetPot = hpPotions.find(p => p.healVal >= maxHp * 0.6) || hpPotions[hpPotions.length - 1];
        } else {
          const step = Math.min(
            hpPotions.length - 1,
            Math.floor((maxHp / 1800) * hpPotions.length)
          );
          targetPot = hpPotions[step];
        }
      }

      const stock = Number(Hub.eu.items[targetPot.id] ?? Hub.eu.items[String(targetPot.id)]) || 0;
      const price = Number(targetPot.npcPrice) || 0;
      const gold = Number(Hub.eu.gold) || 0;

      return {
        status: "checked",
        potId: targetPot.id,
        name: targetPot.name,
        stock,
        price,
        gold,
        maxHp
      };
    })();
  `);

  if (!res || res.status !== "checked") return;

  if (lock.lastPotStock >= 0 && res.stock > lock.lastPotStock) {
    lock.potUntil = 0;
  }
  lock.lastPotStock = res.stock;

  if (res.stock >= minTarget) {
    lock.potUntil = 0;
    cfg.potStatusText = `OK: ${formatNum(res.stock)}× ${res.name} (HP: ${res.maxHp})`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  if (now < lock.potUntil) {
    const secs = Math.ceil((lock.potUntil - now) / 1000);
    cfg.potStatusText = `⏳ Confirmando ${res.name} (${secs}s)... Estoque: ${formatNum(res.stock)}`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  if (res.price <= 0) return;

  const maxAfford = Math.floor(res.gold / res.price);
  const qty = Math.min(buyBatch, maxAfford);
  if (qty < 1) {
    cfg.potStatusText = `Ouro insuficiente (${res.name}: ${formatNum(res.stock)})`;
    if (currentModalSlot === slot) syncModalUI();
    return;
  }

  lock.potUntil = now + 12000;

  const sent = await webview.executeJavaScript(
    `window.__pokeidleHub ? window.__pokeidleHub.enviar({ t: "shop.buy", kind: "item", id: ${JSON.stringify(res.potId)}, qty: ${qty} }) : false`,
  );

  if (sent) {
    cfg.potStatusText = `⚡ +${formatNum(qty)} ${res.name} (HP: ${res.maxHp})!`;
  } else {
    lock.potUntil = now + 3000;
  }
  if (currentModalSlot === slot) syncModalUI();
}

// --- 3. TRIAGEM DE CAPTURAS + AUTO-VENDA DE LIXO ---
const accountBaselinePokemonIds = { 1: null, 2: null, 3: null, 4: null };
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

      if (${isFirstScan}) {
        return {
          status: "baseline_captured",
          ids: Hub.eu.pokemons.map(p => String(p.id))
        };
      }

      const baselineSet = new Set(${JSON.stringify(baselineArray)});
      const alreadyChecked = new Set(${JSON.stringify(evaluatedArray)});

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
