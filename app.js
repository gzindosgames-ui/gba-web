const romInput = document.querySelector("#rom-file");
const fileStatus = document.querySelector("#file-status");
const screenStatus = document.querySelector("#screen-status");
const emulatorFrame = document.querySelector("#emulator-frame");
const screenContent = document.querySelector(".screen-content");
const screenFrame = document.querySelector("#screen-frame");
const fullscreenButton = document.querySelector("#fullscreen-button");

let engineLoadPromise = null;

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

  if (isFullscreen) {
    window.setTimeout(focusEmulator, 80);
  }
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
    fileStatus.textContent = "Arquivo enviado ao emulador: " + file.name;
  } catch (error) {
    emulatorFrame.hidden = true;
    screenContent.hidden = false;
    screenStatus.textContent = "NÃO FOI POSSÍVEL ABRIR";
    fileStatus.textContent = error.message || "Ocorreu um erro ao abrir o jogo.";
  }
}

romInput.addEventListener("change", () => {
  const file = romInput.files && romInput.files[0];

  if (!file) {
    fileStatus.textContent = "Nenhum jogo aberto";
    return;
  }

  if (!file.name.toLowerCase().endsWith(".gba")) {
    fileStatus.textContent = "Escolha um arquivo com extensão .gba";
    romInput.value = "";
    return;
  }

  openRom(file);
  romInput.value = "";
});
