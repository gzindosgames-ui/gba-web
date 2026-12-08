const romInput = document.querySelector("#rom-file");
const fileStatus = document.querySelector("#file-status");
const screenStatus = document.querySelector("#screen-status");
const emulatorFrame = document.querySelector("#emulator-frame");
const screenContent = document.querySelector(".screen-content");
const screenFrame = document.querySelector("#screen-frame");
const fullscreenButton = document.querySelector("#fullscreen-button");
const libraryList = document.querySelector("#library-list");
const libraryCount = document.querySelector("#library-count");

const libraryFiles = [];
let activeFile = null;
let engineLoadPromise = null;

function showView(viewName) {
  const validViews = ["play", "library", "settings"];
  if (!validViews.includes(viewName)) return;

  document.querySelectorAll(".app-view").forEach((view) => {
    const isActive = view.id === `view-${viewName}`;
    view.classList.toggle("active", isActive);
    view.hidden = !isActive;
  });

  document.querySelectorAll(".nav-button").forEach((button) => {
    const isActive = button.dataset.view === viewName;
    button.classList.toggle("active", isActive);
    if (isActive) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  window.scrollTo({ top: 0, behavior: "instant" });
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});
document.querySelectorAll("[data-open-view]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    showView(button.dataset.openView);
  });
});

function renderLibrary() {
  libraryList.replaceChildren();
  libraryCount.textContent = `${libraryFiles.length} ${libraryFiles.length === 1 ? "jogo" : "jogos"}`;

  if (libraryFiles.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "library-empty";
    emptyMessage.textContent = "Sua biblioteca está vazia. Adicione um arquivo .gba para começar.";
    libraryList.append(emptyMessage);
    return;
  }

  for (const file of libraryFiles) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const name = document.createElement("span");

    button.type = "button";
    button.className = "library-game-button";
    button.setAttribute("aria-current", file === activeFile ? "true" : "false");
    button.addEventListener("click", () => {
      showView("play");
      openRom(file);
    });

    name.className = "library-game-name";
    name.textContent = file.name.replace(/\.gba$/i, "");
    button.append(name);
    item.append(button);
    libraryList.append(item);
  }
}

function addToLibrary(file) {
  const existingFile = libraryFiles.find((item) =>
    item.name === file.name &&
    item.size === file.size &&
    item.lastModified === file.lastModified
  );

  if (existingFile) {
    showView("play");
    openRom(existingFile);
    return;
  }

  libraryFiles.push(file);
  renderLibrary();
  showView("play");
  openRom(file);
}

function focusEmulator() {
  try {
    const engineWindow = emulatorFrame.contentWindow;
    const canvas = engineWindow && engineWindow.document.getElementById("canvas");

    fullscreenButton.blur();

    if (canvas) {
      if (!canvas.hasAttribute("tabindex")) canvas.setAttribute("tabindex", "0");
      canvas.focus({ preventScroll: true });
    } else {
      emulatorFrame.focus({ preventScroll: true });
      if (engineWindow) engineWindow.focus();
    }
  } catch {
    emulatorFrame.focus();
  }
}

function updateFullscreenButton() {
  const isFullscreen = document.fullscreenElement === screenFrame;
  fullscreenButton.textContent = isFullscreen ? "⤢" : "⛶";
  fullscreenButton.setAttribute("aria-label", isFullscreen ? "Sair da tela cheia" : "Ativar tela cheia");
  fullscreenButton.title = isFullscreen ? "Sair da tela cheia" : "Tela cheia";

  if (isFullscreen) window.setTimeout(focusEmulator, 80);
}

fullscreenButton.addEventListener("click", async () => {
  try {
    fullscreenButton.blur();

    if (document.fullscreenElement === screenFrame) {
      await document.exitFullscreen();
    } else if (screenFrame.requestFullscreen) {
      await screenFrame.requestFullscreen();
      window.setTimeout(focusEmulator, 80);
    } else {
      fileStatus.textContent = "Tela cheia não é compatível com este navegador.";
    }
  } catch {
    fileStatus.textContent = "Não foi possível ativar a tela cheia.";
  }
});

document.addEventListener("fullscreenchange", updateFullscreenButton);

screenFrame.addEventListener("pointerdown", (event) => {
  if (event.target !== fullscreenButton && !emulatorFrame.hidden) {
    window.setTimeout(focusEmulator, 0);
  }
});

function loadEnginePage() {
  if (engineLoadPromise) return engineLoadPromise;

  emulatorFrame.hidden = false;
  screenContent.hidden = true;

  engineLoadPromise = new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      engineLoadPromise = null;
      reject(new Error("O motor demorou demais para abrir. Tente novamente."));
    }, 30000);

    emulatorFrame.addEventListener("load", () => {
      window.clearTimeout(timeout);
      resolve();
    }, { once: true });

    emulatorFrame.addEventListener("error", () => {
      window.clearTimeout(timeout);
      engineLoadPromise = null;
      reject(new Error("Não foi possível carregar o motor do emulador."));
    }, { once: true });

    emulatorFrame.src = "engine/index.html";
  });

  return engineLoadPromise;
}

async function waitForEngineModule() {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const engineWindow = emulatorFrame.contentWindow;
    const module = engineWindow && engineWindow.Module;

    if (module && typeof module.sokol_drop === "function" && typeof module.ccall === "function") {
      return module;
    }

    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }

  throw new Error("O motor abriu, mas ainda não ficou pronto. Recarregue a página e tente de novo.");
}

async function openRom(file) {
  activeFile = file;
  renderLibrary();
  fileStatus.textContent = "Iniciando o emulador...";
  screenStatus.textContent = "CARREGANDO EMULADOR";

  try {
    await loadEnginePage();
    const module = await waitForEngineModule();
    const engineWindow = emulatorFrame.contentWindow;

    if (typeof engineWindow.DataTransfer !== "function") {
      throw new Error("Este navegador não oferece suporte ao carregamento de arquivos nesta versão.");
    }

    const transfer = new engineWindow.DataTransfer();
    transfer.items.add(file);

    module.sokol_drop({
      stopPropagation() {},
      preventDefault() {},
      dataTransfer: transfer,
      clientX: Math.round(engineWindow.innerWidth / 2),
      clientY: Math.round(engineWindow.innerHeight / 2)
    });

    focusEmulator();
    fileStatus.textContent = "Jogo aberto: " + file.name;
    screenStatus.textContent = "JOGO CARREGADO";
  } catch (error) {
    emulatorFrame.hidden = true;
    screenContent.hidden = false;
    screenStatus.textContent = "NÃO FOI POSSÍVEL ABRIR";
    fileStatus.textContent = error.message || "Ocorreu um erro ao abrir o jogo.";
  }
}

romInput.addEventListener("change", () => {
  const file = romInput.files && romInput.files[0];
  if (!file) return;

  if (!file.name.toLowerCase().endsWith(".gba")) {
    fileStatus.textContent = "Escolha um arquivo com extensão .gba";
    romInput.value = "";
    return;
  }

  addToLibrary(file);
  romInput.value = "";
});

renderLibrary();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .catch((error) => console.warn("Não foi possível registrar o service worker:", error));
  });
}
