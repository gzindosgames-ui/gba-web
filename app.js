const romInput = document.querySelector("#rom-file");
const fileStatus = document.querySelector("#file-status");
const screenStatus = document.querySelector("#screen-status");
const emulatorFrame = document.querySelector("#emulator-frame");
const screenContent = document.querySelector(".screen-content");
const screenFrame = document.querySelector("#screen-frame");
const fullscreenButton = document.querySelector("#fullscreen-button");
const libraryList = document.querySelector("#library-list");
const libraryCount = document.querySelector("#library-count");
const librarySearch = document.querySelector("#library-search");
const clearLibraryButton = document.querySelector("#clear-library");
const controlsHint = document.querySelector(".controls-hint");
const showControlsHint = document.querySelector("#show-controls-hint");

const libraryFiles = [];
let activeFile = null;
let engineLoadPromise = null;

function openLibraryDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Este navegador não oferece armazenamento permanente."));
      return;
    }

    const request = indexedDB.open("gba-web-library", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("games")) {
        database.createObjectStore("games", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Não foi possível abrir a biblioteca local."));
    request.onblocked = () => reject(new Error("A biblioteca está ocupada em outra aba."));
  });
}

const databasePromise = openLibraryDatabase();

function databaseAction(mode, action) {
  return databasePromise.then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction("games", mode);
    action(transaction.objectStore("games"));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Falha ao salvar a biblioteca."));
    transaction.onabort = () => reject(transaction.error || new Error("Operação da biblioteca cancelada."));
  }));
}

function readSavedGames() {
  return databasePromise.then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction("games", "readonly");
    const request = transaction.objectStore("games").getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error("Não foi possível ler a biblioteca."));
  }));
}

function saveLibraryEntry(entry) {
  return databaseAction("readwrite", (store) => {
    store.put({
      id: entry.id,
      name: entry.file.name,
      file: entry.file,
      cover: entry.coverBlob || null
    });
  });
}

async function restoreLibrary() {
  try {
    const savedGames = await readSavedGames();
    for (const saved of savedGames) {
      const file = saved.file instanceof File
        ? saved.file
        : new File([saved.file], saved.name, { type: "application/octet-stream" });
      const entry = {
        id: saved.id,
        file,
        coverBlob: saved.cover || null,
        coverUrl: saved.cover ? URL.createObjectURL(saved.cover) : null
      };
      libraryFiles.push(entry);
    }
    renderLibrary();
  } catch (error) {
    console.warn("Não foi possível restaurar a biblioteca local:", error);
    fileStatus.textContent = "Não foi possível carregar a biblioteca salva neste navegador.";
  }
}

const libraryReady = restoreLibrary();

function createEntryId() {
  return window.crypto && typeof window.crypto.randomUUID === "function"
    ? window.crypto.randomUUID()
    : `game-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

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

  const searchTerm = librarySearch.value.trim().toLocaleLowerCase("pt-BR");
  const visibleGames = libraryFiles.filter((entry) =>
    entry.file.name.replace(/\.gba$/i, "").toLocaleLowerCase("pt-BR").includes(searchTerm)
  );

  if (libraryFiles.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "library-empty";
    emptyMessage.textContent = "Sua biblioteca está vazia. Adicione um arquivo .gba para começar.";
    libraryList.append(emptyMessage);
    return;
  }

  if (visibleGames.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "library-empty";
    emptyMessage.textContent = "Nenhum jogo encontrado com esse nome.";
    libraryList.append(emptyMessage);
    return;
  }

  for (const entry of visibleGames) {
    const item = document.createElement("li");
    item.className = "library-card";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "library-open";
    openButton.setAttribute("aria-current", entry.file === activeFile ? "true" : "false");
    openButton.addEventListener("click", () => {
      showView("play");
      openRom(entry.file);
    });

    const cover = document.createElement("span");
    cover.className = "library-cover";
    if (entry.coverUrl) {
      const image = document.createElement("img");
      image.src = entry.coverUrl;
      image.alt = "";
      cover.append(image);
      cover.classList.add("has-cover");
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "cover-placeholder";
      placeholder.textContent = "GBA";
      cover.append(placeholder);
    }

    const details = document.createElement("span");
    details.className = "library-game-details";
    const name = document.createElement("span");
    name.className = "library-game-name";
    name.textContent = entry.file.name.replace(/\.gba$/i, "");
    const state = document.createElement("span");
    state.className = "library-game-state";
    state.textContent = entry.file === activeFile ? "EM EXECUÇÃO" : "JOGO GBA";
    details.append(name, state);
    openButton.append(cover, details);

    const actions = document.createElement("div");
    actions.className = "library-card-actions";

    const coverInput = document.createElement("input");
    coverInput.type = "file";
    coverInput.accept = "image/*";
    coverInput.hidden = true;
    coverInput.setAttribute("aria-label", "Escolher capa para " + name.textContent);
    coverInput.addEventListener("change", async () => {
      const imageFile = coverInput.files && coverInput.files[0];
      if (!imageFile || !imageFile.type.startsWith("image/")) return;
      if (entry.coverUrl) URL.revokeObjectURL(entry.coverUrl);
      entry.coverBlob = imageFile;
      entry.coverUrl = URL.createObjectURL(imageFile);
      renderLibrary();
      try {
        await saveLibraryEntry(entry);
      } catch (error) {
        fileStatus.textContent = "A capa foi aplicada, mas não pôde ser salva neste dispositivo.";
        console.warn("Falha ao salvar capa:", error);
      }
    });

    const coverButton = document.createElement("button");
    coverButton.type = "button";
    coverButton.className = "small-action";
    coverButton.textContent = entry.coverUrl ? "🖼 Trocar capa" : "＋ Adicionar capa";
    coverButton.setAttribute("aria-label", (entry.coverUrl ? "Trocar capa de " : "Adicionar capa para ") + name.textContent);
    coverButton.title = "Escolher uma imagem do dispositivo para a capa deste jogo";
    coverButton.addEventListener("click", () => coverInput.click());

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "small-action remove-action";
    removeButton.textContent = "Remover";
    removeButton.addEventListener("click", () => removeFromLibrary(entry));

    actions.append(coverButton, removeButton, coverInput);
    item.append(openButton, actions);
    libraryList.append(item);
  }
}

async function removeFromLibrary(entry) {
  const index = libraryFiles.indexOf(entry);
  if (index === -1) return;
  try {
    await databaseAction("readwrite", (store) => store.delete(entry.id));
    if (entry.coverUrl) URL.revokeObjectURL(entry.coverUrl);
    libraryFiles.splice(index, 1);
    renderLibrary();
  } catch (error) {
    fileStatus.textContent = "Não foi possível remover este jogo do armazenamento local.";
  }
}

async function clearLibrary() {
  try {
    await databaseAction("readwrite", (store) => store.clear());
    for (const entry of libraryFiles) {
      if (entry.coverUrl) URL.revokeObjectURL(entry.coverUrl);
    }
    libraryFiles.length = 0;
    activeFile = null;
    renderLibrary();
  } catch (error) {
    fileStatus.textContent = "Não foi possível limpar a biblioteca salva.";
  }
}

async function addToLibrary(file) {
  await libraryReady;
  const existingEntry = libraryFiles.find((entry) =>
    entry.file.name === file.name &&
    entry.file.size === file.size &&
    entry.file.lastModified === file.lastModified
  );

  if (existingEntry) {
    showView("play");
    openRom(existingEntry.file);
    return;
  }

  const entry = { id: createEntryId(), file, coverBlob: null, coverUrl: null };
  libraryFiles.push(entry);
  renderLibrary();
  showView("play");

  let saved = true;
  try {
    await saveLibraryEntry(entry);
  } catch (error) {
    saved = false;
    console.warn("Falha ao salvar jogo na biblioteca:", error);
  }

  await openRom(file);
  if (!saved) {
    fileStatus.textContent = "Jogo aberto, mas não foi possível salvá-lo na biblioteca deste dispositivo.";
  }
}

librarySearch.addEventListener("input", renderLibrary);
clearLibraryButton.addEventListener("click", () => {
  if (libraryFiles.length === 0) return;
  if (window.confirm("Remover todos os jogos e capas salvos neste dispositivo?")) clearLibrary();
});

const savedHintsPreference = localStorage.getItem("gba-web-show-controls-hint");
if (savedHintsPreference !== null) showControlsHint.checked = savedHintsPreference === "true";

function updateControlsHint() {
  controlsHint.hidden = !showControlsHint.checked;
  localStorage.setItem("gba-web-show-controls-hint", String(showControlsHint.checked));
}
showControlsHint.addEventListener("change", updateControlsHint);
updateControlsHint();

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
