const BALL_ID_MAP = {
  b1: { id: 1, name: "Poke Ball" },
  b2: { id: 2, name: "Great Ball" },
  b3: { id: 3, name: "Super Ball" },
  b4: { id: 4, name: "Ultra Ball" },
};

const STORAGE_KEY_AUTOS = "pokeidle_hub_auto_configs_v2";

function createDefaultAccountConfig() {
  return {
    busy: false,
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
    huntOrder: "xp",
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

// Estado em memória do Radar de Hunt por conta
const huntRadarState = {
  1: {
    suggestion: null,
    currentHunt: null,
    ignoredSlugs: new Set(),
    statusText: "Analisando hunts...",
  },
  2: {
    suggestion: null,
    currentHunt: null,
    ignoredSlugs: new Set(),
    statusText: "Analisando hunts...",
  },
  3: {
    suggestion: null,
    currentHunt: null,
    ignoredSlugs: new Set(),
    statusText: "Analisando hunts...",
  },
  4: {
    suggestion: null,
    currentHunt: null,
    ignoredSlugs: new Set(),
    statusText: "Analisando hunts...",
  },
};

const evaluatedPokemonIds = {
  1: new Set(),
  2: new Set(),
  3: new Set(),
  4: new Set(),
};

const initializedCaptureSlots = new Set();

let qualifiedHistory = JSON.parse(
  localStorage.getItem("pokeidle_qualified_history") || "[]",
);
let currentHistoryFilter = "ALL";
let currentModalSlot = 1;

// Referências do DOM
const autoModalOverlay = document.getElementById("autoModalOverlay");
const modalAccountTitle = document.getElementById("modalAccountTitle");
const btnCloseAutoModal = document.getElementById("btnCloseAutoModal");

const huntRadarPanel = document.getElementById("huntRadarPanel");
const modalHuntOrder = document.getElementById("modal-hunt-order");
const huntRadarStatus = document.getElementById("huntRadarStatus");
const huntRadarActions = document.getElementById("huntRadarActions");
const btnGoSuggestedHunt = document.getElementById("btnGoSuggestedHunt");
const btnIgnoreSuggestedHunt = document.getElementById(
  "btnIgnoreSuggestedHunt",
);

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

const historyModalOverlay = document.getElementById("historyModalOverlay");
const btnOpenHistory = document.getElementById("btnOpenHistory");
const btnCloseHistoryModal = document.getElementById("btnCloseHistoryModal");
const btnClearHistory = document.getElementById("btnClearHistory");
const historyListContainer = document.getElementById("historyListContainer");

const formatNum = (n) =>
  new Intl.NumberFormat("pt-BR").format(Math.round(Number(n) || 0));

function openAutoModal(slot) {
  currentModalSlot = slot;
  const cfg = accountAutos[slot];

  modalAccountTitle.innerText = `Automações — Poké Idle ${slot}`;
  modalHuntOrder.value = cfg.huntOrder || "xp";
  modalBallType.value = cfg.ballType;
  modalBallMin.value = cfg.ballMin;
  modalBallBuy.value = cfg.ballBuy;
  modalPotMin.value = cfg.potMin;
  modalPotBuy.value = cfg.potBuy;
  if (modalAutoSellTrash) modalAutoSellTrash.checked = !!cfg.autoSellTrash;

  syncModalUI();
  autoModalOverlay.classList.remove("hidden");
  evaluateHuntRadar(slot);
}

btnCloseAutoModal.addEventListener("click", () =>
  autoModalOverlay.classList.add("hidden"),
);
autoModalOverlay.addEventListener("click", (e) => {
  if (e.target === autoModalOverlay) autoModalOverlay.classList.add("hidden");
});
// Eventos dos campos e botões
modalHuntOrder.addEventListener("change", () => {
  accountAutos[currentModalSlot].huntOrder = modalHuntOrder.value;
  huntRadarState[currentModalSlot].ignoredSlugs.clear();
  saveAutoConfigs();
  evaluateHuntRadar(currentModalSlot);
});

btnGoSuggestedHunt.addEventListener("click", async () => {
  const slot = currentModalSlot;
  const radar = huntRadarState[slot];
  if (!radar.suggestion) return;

  const webview = document.getElementById(`wv-${slot}`);
  if (!webview || webview.src === "about:blank") return;

  const targetSlug = radar.suggestion.slug;
  const targetName = radar.suggestion.nome;
  huntRadarStatus.innerHTML = `⏳ Enviando comando para <b>${targetName}</b>...`;

  const res = await webview.executeJavaScript(`
    window.__pokeidleHub ? window.__pokeidleHub.irParaHunt(${JSON.stringify(targetSlug)}) : { ok: false, motivo: 'no_hub' }
  `);

  if (res?.ok) {
    radar.suggestion = null;
    radar.statusText = `✅ Indo para <b>${targetName}</b>!`;
    syncModalUI();
  } else {
    const motivos = {
      em_combate:
        "Aguarde terminar a onda atual (ou 3s fora de combate) e clique novamente.",
      cooldown_entrada:
        "Aguarde 12s após entrar na hunt atual antes de trocar.",
      local_bloqueado: "Saia do Centro Pokémon, Casa ou Safari primeiro.",
      rate_limit: "Aguarde 3 segundos (limite de segurança do servidor).",
    };
    huntRadarStatus.innerHTML = `⚠️ Não foi possível trocar agora: ${motivos[res?.motivo] || res?.motivo}`;
  }
});

btnIgnoreSuggestedHunt.addEventListener("click", () => {
  const slot = currentModalSlot;
  const radar = huntRadarState[slot];
  if (radar.suggestion) {
    radar.ignoredSlugs.add(radar.suggestion.slug);
    radar.suggestion = null;
    syncModalUI();
    evaluateHuntRadar(slot);
  }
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
  if (!cfg.captureActive) initializedCaptureSlots.delete(currentModalSlot);
  cfg.captureStatusText = cfg.captureActive
    ? "Aguardando capturas..."
    : "Status: Desativado";
  saveAutoConfigs();
  syncModalUI();
});

function syncModalUI() {
  const cfg = accountAutos[currentModalSlot];
  const radar = huntRadarState[currentModalSlot];

  if (radar.suggestion) {
    huntRadarPanel.classList.add("has-suggestion");
    huntRadarActions.classList.remove("hidden");
    const metricLabel =
      cfg.huntOrder === "ouro"
        ? `${formatNum(radar.suggestion.ouroH)} ouro/h`
        : `${formatNum(radar.suggestion.xpH)} XP/h`;
    const atualInfo = radar.currentHunt
      ? `<br><span style="color:#94a3b8;font-size:11px;">Atual (${radar.currentHunt.nome}): ${formatNum(cfg.huntOrder === "ouro" ? radar.currentHunt.ouroH : radar.currentHunt.xpH)}/h</span>`
      : "";
    huntRadarStatus.innerHTML = `✨ Nova hunt melhor: <b>${radar.suggestion.nome}</b> (Nv ${radar.suggestion.nivel}) — <b>${metricLabel}</b>${atualInfo}`;
  } else {
    huntRadarPanel.classList.remove("has-suggestion");
    huntRadarActions.classList.add("hidden");
    huntRadarStatus.innerHTML = radar.statusText;
  }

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
    const huntBtn = document.getElementById(`hunt-btn-${i}`);
    const isAnyActive =
      accountAutos[i].ballActive ||
      accountAutos[i].potActive ||
      accountAutos[i].captureActive;
    const suggestion = huntRadarState[i].suggestion;

    if (tabBtn) {
      tabBtn.classList.toggle("auto-active-btn", isAnyActive);
      tabBtn.innerText = isAnyActive ? "🤖 Auto (ON)" : "🤖 Auto";
    }
    if (huntBtn) {
      huntBtn.classList.toggle("hunt-alert-btn", !!suggestion);
      huntBtn.innerText = suggestion ? `🧭 Ir: ${suggestion.nome}` : "🧭 Hunt";
      huntBtn.title = suggestion
        ? `Clique para ir para ${suggestion.nome} (Nv ${suggestion.nivel})`
        : "Radar de Melhor Hunt (Abrir)";
    }
  }
}

async function handleTopHuntButtonClick(slot) {
  const suggestion = huntRadarState[slot]?.suggestion;
  if (!suggestion) {
    openAutoModal(slot);
    return;
  }
  currentModalSlot = slot;
  btnGoSuggestedHunt.click();
}

syncModalUI();

// --- HISTÓRICO DE POKÉMONS QUALIFICADOS ---
btnOpenHistory.addEventListener("click", () => {
  renderHistoryModal();
  historyModalOverlay.classList.remove("hidden");
});

btnCloseHistoryModal.addEventListener("click", () =>
  historyModalOverlay.classList.add("hidden"),
);

btnClearHistory.addEventListener("click", () => {
  qualifiedHistory = [];
  localStorage.setItem("pokeidle_qualified_history", "[]");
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
  if (qualifiedHistory.length > 200) qualifiedHistory.pop();
  localStorage.setItem(
    "pokeidle_qualified_history",
    JSON.stringify(qualifiedHistory),
  );
  if (!historyModalOverlay.classList.contains("hidden")) renderHistoryModal();
}

function renderHistoryModal() {
  const filtered =
    currentHistoryFilter === "ALL"
      ? qualifiedHistory
      : qualifiedHistory.filter((item) => item.tier === currentHistoryFilter);

  if (filtered.length === 0) {
    historyListContainer.innerHTML =
      '<div class="subtitle" style="text-align:center; padding: 20px;">Nenhum Pokémon registrado neste filtro ainda.</div>';
    return;
  }

  historyListContainer.innerHTML = filtered
    .map(
      (item) => `
    <div class="history-item">
      <div class="history-info">
        <div class="history-name">
          ${item.isShiny ? "✨ " : ""}${item.name} (${item.finalName}) — Conta ${item.slot}
        </div>
        <div class="history-meta">
          Nota Final: <b>${item.finalNote.toFixed(3)}</b> | Top Stats: <b>${item.topStatsText}</b> | ${item.time}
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
    if ((!cfg.ballActive && !cfg.potActive && !cfg.captureActive) || cfg.busy)
      continue;

    const webview = document.getElementById(`wv-${slot}`);
    if (!webview || webview.src === "about:blank") continue;

    cfg.busy = true;
    try {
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

// --- LOOP DO RADAR DE MELHOR HUNT (A CADA 15 SEGUNDOS) ---
setInterval(() => {
  for (let slot = 1; slot <= 4; slot++) {
    const webview = document.getElementById(`wv-${slot}`);
    if (webview && webview.src !== "about:blank") {
      evaluateHuntRadar(slot);
    }
  }
}, 15000);

async function evaluateHuntRadar(slot) {
  const webview = document.getElementById(`wv-${slot}`);
  if (!webview || webview.src === "about:blank") return;

  const cfg = accountAutos[slot];
  const radar = huntRadarState[slot];
  const order = cfg.huntOrder || "xp";

  try {
    const data = await webview.executeJavaScript(`
      window.__pokeidleHub ? window.__pokeidleHub.avaliarHunts(${JSON.stringify(order)}) : null
    `);
    if (!data || !data.top5 || data.top5.length === 0) return;

    radar.currentHunt = data.atual;

    const candidate = data.top5.find(
      (h) => h.slug !== data.atualSlug && !radar.ignoredSlugs.has(h.slug),
    );

    const metricKey = order === "ouro" ? "ouroH" : "xpH";
    const currentScore = data.atual ? data.atual[metricKey] : 0;

    if (
      candidate &&
      (!data.atual || candidate[metricKey] > currentScore * 1.03)
    ) {
      radar.suggestion = candidate;
    } else {
      radar.suggestion = null;
      const atualNome = data.atual ? data.atual.nome : "Nenhuma hunt";
      const atualScore = data.atual
        ? `${formatNum(currentScore)} ${order === "ouro" ? "ouro/h" : "XP/h"}`
        : "-";
      radar.statusText = `✅ Você já está na melhor opção: <b>${atualNome}</b> (${atualScore})`;
    }

    syncModalUI();
  } catch {}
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

// --- 2. AUTO-POÇÃO VIA WEBSOCKET ---
async function runPotionAutomationWS(slot, webview, cfg) {
  const res = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Hub.welcome) return { status: "waiting_ws" };

      const jogo = await Hub.carregarJogo();
      const heals = (jogo.itens || [])
        .filter(i => i.category === "heal" && Number(i.npcPrice) > 0)
        .sort((a, b) => Number(a.npcPrice) - Number(b.npcPrice));

      if (!heals.length) return { status: "no_catalog" };

      let targetPot = heals[heals.length - 1];
      for (const h of heals) {
        if ((Number(Hub.eu.items?.[h.id]) || 0) > 0) { targetPot = h; break; }
      }

      const stock = Number(Hub.eu.items?.[targetPot.id]) || 0;
      if (stock >= ${cfg.potMin}) return { status: "ok", stock, name: targetPot.name };

      const gold = Number(Hub.eu.gold) || 0;
      const maxAfford = Math.floor(gold / Number(targetPot.npcPrice));
      const qty = Math.min(${cfg.potBuy}, maxAfford);
      if (qty < 1) return { status: "no_gold", stock, name: targetPot.name };

      const sent = Hub.enviar({ t: "shop.buy", kind: "item", id: targetPot.id, qty });
      return sent ? { status: "bought", qty, name: targetPot.name } : { status: "rate_limit", stock, name: targetPot.name };
    })();
  `);

  if (!res) return;
  if (res.status === "ok")
    cfg.potStatusText = `Estoque OK: ${res.stock} (${res.name})`;
  else if (res.status === "bought")
    cfg.potStatusText = `⚡ +${res.qty} ${res.name} compradas!`;
  else if (res.status === "no_gold")
    cfg.potStatusText = `Ouro insuficiente (${res.name}: ${res.stock})`;
  if (currentModalSlot === slot) syncModalUI();
}

// --- 3. TRIAGEM DE CAPTURAS + AUTO-VENDA DE LIXO (100% WEBSOCKET) ---
async function runCaptureAutomation(slot, webview, cfg) {
  const isFirstScan = !initializedCaptureSlots.has(slot);
  const evaluatedArray = Array.from(evaluatedPokemonIds[slot]);

  const result = await webview.executeJavaScript(`
    (async function() {
      const Hub = window.__pokeidleHub;
      if (!Hub || !Hub.eu || !Array.isArray(Hub.eu.pokemons)) return { status: "waiting_ws" };

      const alreadyChecked = new Set(${JSON.stringify(evaluatedArray)});
      const isInit = ${isFirstScan};

      if (isInit) {
        const allIds = Hub.eu.pokemons.map(p => String(p.id));
        return { status: "initialized", allIds };
      }

      const target = Hub.eu.pokemons.find(p => {
        const idStr = String(p.id);
        return p.slot == null && (p.pasta == null || p.pasta === -1) && !alreadyChecked.has(idStr);
      });

      if (!target) return { status: "idle" };

      const jogo = await Hub.carregarJogo();
      const esp = jogo?.especies?.get(target.speciesId);

      let finalEsp = esp;
      let visited = new Set();
      while (finalEsp && Array.isArray(finalEsp.evolutions) && finalEsp.evolutions.length > 0 && !visited.has(finalEsp.pokeId)) {
        visited.add(finalEsp.pokeId);
        const nextId = finalEsp.evolutions[0]?.toSpeciesId ?? finalEsp.evolutions[0]?.pokeId;
        const nextEsp = jogo?.especies?.get(nextId);
        if (!nextEsp) break;
        finalEsp = nextEsp;
      }

      const refEsp = finalEsp || esp || {};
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
      const finalNote = Number(target.nota) || 0;
      const finalName = refEsp.name || target.nome;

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
        const moved = Hub.enviar({ t: "colecao.pasta.mover", pokemonId: target.id, pasta: 0 });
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
        sold = Hub.enviar({ t: "shop.sellPokemon", pokemonId: target.id });
        if (!sold) return { status: "rate_limit" };
      }

      return {
        status: "evaluated",
        key: String(target.id),
        name: target.nome,
        finalName,
        isShiny,
        finalNote,
        tier,
        tierLabel,
        sold,
        topStatsText: top1.name + " IV " + top1.iv + " / " + top2.name + " IV " + top2.iv
      };
    })();
  `);

  if (!result) return;

  if (result.status === "initialized") {
    initializedCaptureSlots.add(slot);
    for (const id of result.allIds) evaluatedPokemonIds[slot].add(id);
    cfg.captureStatusText = "⚡ Monitorando capturas via Socket...";
  } else if (result.status === "idle") {
    cfg.captureStatusText = "⚡ Aguardando novas capturas...";
  } else if (result.status === "evaluated") {
    evaluatedPokemonIds[slot].add(result.key);
    cfg.captureStatusText = result.sold
      ? `💰 ${result.name} vendido (Lixo)`
      : `${result.name}: ${result.tierLabel}`;
    if (result.tier !== "LIXO") {
      saveQualifiedPokemon({
        slot,
        name: result.name,
        finalName: result.finalName,
        isShiny: result.isShiny,
        finalNote: result.finalNote,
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
