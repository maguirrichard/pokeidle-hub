const { app, BrowserWindow } = require("electron");

function criarJanela() {
  const janela = new BrowserWindow({
    width: 1400,
    height: 900,
    backgroundColor: "#0b1116",
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true, // Libera o uso de mini-navegadores isolados dentro da tela
    },
  });

  // Remove aquela barra de menu superior padrão (File, Edit, View...)
  janela.setMenuBarVisibility(false);

  // Carrega a nossa tela principal
  janela.loadFile("index.html");
}

app.whenReady().then(criarJanela);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
