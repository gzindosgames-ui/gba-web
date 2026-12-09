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

    const saveActions = document.createElement("div");
    saveActions.className = "library-save-actions";

    const exportSaveButton = document.createElement("button");
    exportSaveButton.type = "button";
    exportSaveButton.className = "small-action";
    exportSaveButton.textContent = "↓ Backup .sav";
    exportSaveButton.title = "Exportar o save interno deste jogo";
    exportSaveButton.addEventListener("click", () => exportGameSave(entry));

    const importSaveInput = document.createElement("input");
    importSaveInput.type = "file";
    importSaveInput.accept = ".sav,application/octet-stream";
    importSaveInput.hidden = true;
    importSaveInput.addEventListener("change", async () => {
      const saveFile = importSaveInput.files && importSaveInput.files[0];
      importSaveInput.value = "";
      if (!saveFile) return;
      if (!saveFile.name.toLowerCase().endsWith(".sav")) {
        fileStatus.textContent = "Escolha um arquivo de save .sav.";
        return;
      }
      await importGameSave(entry, saveFile);
    });

    const importSaveButton = document.createElement("button");
    importSaveButton.type = "button";
    importSaveButton.className = "small-action";
    importSaveButton.textContent = "↑ Restaurar .sav";
    importSaveButton.title = "Importar um backup .sav para este jogo";
    importSaveButton.addEventListener("click", () => importSaveInput.click());

    saveActions.append(exportSaveButton, importSaveButton, importSaveInput);

    const stateActions = document.createElement("div");
    stateActions.className = "library-state-actions";

    const stateSlotLabel = document.createElement("label");
    stateSlotLabel.textContent = "Slot";
    stateSlotLabel.className = "state-slot-label";

    const stateSlotSelect = document.createElement("select");
    stateSlotSelect.className = "state-slot-select";
    stateSlotSelect.setAttribute("aria-label", "Selecionar slot de save state para " + name.textContent);
    for (let slot = 0; slot < 4; slot += 1) {
      const option = document.createElement("option");
      option.value = String(slot);
      option.textContent = String(slot + 1);
      stateSlotSelect.append(option);
    }
    stateSlotLabel.append(stateSlotSelect);

    const captureStateButton = document.createElement("button");
    captureStateButton.type = "button";
    captureStateButton.className = "small-action state-action";
    captureStateButton.textContent = "Salvar estado";
    captureStateButton.title = "Guardar exatamente este momento do jogo no slot selecionado";
    captureStateButton.addEventListener("click", () => captureGameState(entry, Number(stateSlotSelect.value)));

    const restoreStateButton = document.createElement("button");
    restoreStateButton.type = "button";
    restoreStateButton.className = "small-action";
    restoreStateButton.textContent = "Carregar estado";
    restoreStateButton.title = "Voltar ao momento guardado no slot selecionado";
    restoreStateButton.addEventListener("click", () => restoreGameState(entry, Number(stateSlotSelect.value)));

    stateActions.append(stateSlotLabel, captureStateButton, restoreStateButton);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "small-action remove-action";
    removeButton.textContent = "Remover";
    removeButton.addEventListener("click", () => removeFromLibrary(entry));

    actions.append(coverButton, saveActions, stateActions, removeButton, coverInput);
    item.append(openButton, actions);
    libraryList.append(item);
  }
}

function getEngineSavePath(entry) {
  const gameBaseName = entry.file.name.replace(/\\.gba$/i, "");
  return "/offline/" + gameBaseName + ".sav";
}

async function getEngineFileSystem() {
  await loadEnginePage();
  await waitForEngineModule();
  const engineWindow = emulatorFrame.contentWindow;
  if (!engineWindow.FS || typeof engineWindow.FS.readFile !== "function" ||
      typeof engineWindow.FS.writeFile !== "function" ||
      typeof engineWindow.FS.syncfs !== "function") {
    throw new Error("O armazenamento interno do emulador não está disponível nesta versão.");
  }
  return engineWindow.FS;
}

function syncEngineFileSystem(fs) {
  return new Promise((resolve, reject) => {
    fs.syncfs(false, (error) => error ? reject(error) : resolve());
  });
}

async function exportGameSave(entry) {
  fileStatus.textContent = "Preparando backup do save...";
  try {
    const fs = await getEngineFileSystem();
    await syncEngineFileSystem(fs);
    const path = getEngineSavePath(entry);
    if (!fs.analyzePath(path).exists) {
      throw new Error("Ainda não existe um save interno para este jogo. Abra o jogo e salve nele primeiro.");
    }
    const bytes = fs.readFile(path);
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = entry.file.name.replace(/\\.gba$/i, "") + ".sav";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    fileStatus.textContent = "Backup exportado: " + link.download;
  } catch (error) {
    fileStatus.textContent = error.message || "Não foi possível exportar o save.";
  }
}

async function importGameSave(entry, saveFile) {
  const expectedName = entry.file.name.replace(/\\.gba$/i, "") + ".sav";
  if (saveFile.name.toLowerCase() !== expectedName.toLowerCase()) {
    const proceed = window.confirm("O nome do arquivo é diferente do jogo selecionado. Deseja importar mesmo assim?");
    if (!proceed) return;
  }
  if (saveFile.size === 0 || saveFile.size > 2 * 1024 * 1024) {
    fileStatus.textContent = "Esse arquivo .sav está vazio ou tem um tamanho incompatível.";
    return;
  }
  if (!window.confirm("Importar este save vai substituir o save atual deste jogo neste dispositivo. Continuar?")) return;

  fileStatus.textContent = "Importando backup...";
  try {
    const fs = await getEngineFileSystem();
    const bytes = new Uint8Array(await saveFile.arrayBuffer());
    fs.writeFile(getEngineSavePath(entry), bytes);
    await syncEngineFileSystem(fs);
    fileStatus.textContent = "Save restaurado. Recarregando o GBA Web para carregar o progresso...";
    window.setTimeout(() => window.location.reload(), 700);
  } catch (error) {
    fileStatus.textContent = error.message || "Não foi possível restaurar o save.";
  }
}

function getEngineStatePath(entry, slot) {
  const gameBaseName = entry.file.name.replace(/\.gba$/i, "");
  return "/offline/" + gameBaseName + ".slot" + slot + ".state.png";
}

function waitForDelay(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

async function captureGameState(entry, slot) {
  if (activeFile !== entry.file) {
    fileStatus.textContent = "Abra este jogo no emulador antes de salvar um estado.";
    return;
  }

  fileStatus.textContent = "Salvando estado do jogo...";
  try {
    const fs = await getEngineFileSystem();
    const romPath = "/offline/" + entry.file.name;
    let romReady = false;

    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (fs.analyzePath(romPath).exists) {
        romReady = true;
        break;
      }
      await waitForDelay(100);
    }

    if (!romReady) {
      throw new Error("O jogo ainda está carregando. Aguarde a tela do jogo aparecer e tente novamente.");
    }

    await waitForDelay(250);
    const module = await waitForEngineModule();
    module.ccall("se_capture_state_slot", null, ["number"], [slot]);
    await syncEngineFileSystem(fs);

    const statePath = getEngineStatePath(entry, slot);
    if (!fs.analyzePath(statePath).exists) {
      throw new Error("O emulador não confirmou a criação do save state.");
    }

    fileStatus.textContent = "Estado " + (slot + 1) + " salvo para " + entry.file.name + ".";
  } catch (error) {
    fileStatus.textContent = error.message || "Não foi possível salvar o estado do jogo.";
  }
}

async function restoreGameState(entry, slot) {
  if (activeFile !== entry.file) {
    fileStatus.textContent = "Abra este jogo no emulador antes de carregar um estado.";
    return;
  }

  fileStatus.textContent = "Verificando save state...";
  try {
    const fs = await getEngineFileSystem();
    await syncEngineFileSystem(fs);
    const statePath = getEngineStatePath(entry, slot);

    if (!fs.analyzePath(statePath).exists) {
      throw new Error("O slot " + (slot + 1) + " ainda está vazio.");
    }

    const module = await waitForEngineModule();
    module.ccall("se_restore_state_slot", null, ["number"], [slot]);
    fileStatus.textContent = "Estado " + (slot + 1) + " carregado.";
  } catch (error) {
    fileStatus.textContent = error.message || "Não foi possível carregar esse estado.";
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


async function extractGbaFromZip(zipFile) {
  const bytes = await zipFile.arrayBuffer();
  const view = new DataView(bytes);
  const minimumEndRecord = 22;
  const maximumComment = 65535;
  const searchStart = Math.max(0, bytes.byteLength - minimumEndRecord - maximumComment);
  let endRecord = -1;

  for (let offset = bytes.byteLength - minimumEndRecord; offset >= searchStart; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      const commentLength = view.getUint16(offset + 20, true);
      if (offset + minimumEndRecord + commentLength === bytes.byteLength) {
        endRecord = offset;
        break;
      }
    }
  }

  if (endRecord < 0) {
    throw new Error("Este ZIP parece estar danificado ou usa um formato não compatível.");
  }

  const entryCount = view.getUint16(endRecord + 10, true);
  const directorySize = view.getUint32(endRecord + 12, true);
  const directoryOffset = view.getUint32(endRecord + 16, true);
  if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new Error("Arquivos ZIP64 ainda não são compatíveis.");
  }
  if (directoryOffset + directorySize > bytes.byteLength) {
    throw new Error("O índice interno do ZIP está inválido.");
  }

  const decoder = new TextDecoder();
  let cursor = directoryOffset;
  const romEntries = [];

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Não foi possível ler a lista de arquivos deste ZIP.");
    }

    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.byteLength) throw new Error("Nome de arquivo inválido dentro do ZIP.");

    const nameBytes = new Uint8Array(bytes, nameStart, nameLength);
    const name = decoder.decode(nameBytes);
    if (/\.gba$/i.test(name) && !name.endsWith("/")) {
      romEntries.push({ name, flags, method, compressedSize, uncompressedSize, localHeaderOffset });
    }
    cursor = nameEnd + extraLength + commentLength;
  }

  if (romEntries.length === 0) {
    throw new Error("Não encontrei nenhum arquivo .gba dentro desse ZIP.");
  }
  if (romEntries.length > 1) {
    throw new Error("Este ZIP contém mais de um jogo .gba. Por enquanto, deixe apenas um jogo no arquivo ZIP.");
  }

  const entry = romEntries[0];
  if (entry.flags & 1) throw new Error("Este ZIP está protegido por senha. Use um ZIP sem senha.");
  if (entry.uncompressedSize > 512 * 1024 * 1024) {
    throw new Error("O jogo dentro do ZIP é grande demais para extrair com segurança.");
  }
  if (entry.localHeaderOffset + 30 > bytes.byteLength ||
      view.getUint32(entry.localHeaderOffset, true) !== 0x04034b50) {
    throw new Error("O cabeçalho do jogo dentro do ZIP está inválido.");
  }

  const localNameLength = view.getUint16(entry.localHeaderOffset + 26, true);
  const localExtraLength = view.getUint16(entry.localHeaderOffset + 28, true);
  const dataStart = entry.localHeaderOffset + 30 + localNameLength + localExtraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.byteLength) throw new Error("Os dados do jogo estão incompletos.");

  const compressed = bytes.slice(dataStart, dataEnd);
  let romBytes;
  if (entry.method === 0) {
    romBytes = compressed;
  } else if (entry.method === 8) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Este navegador não consegue extrair ZIPs. Atualize o Chrome para uma versão recente.");
    }
    try {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      romBytes = await new Response(stream).arrayBuffer();
    } catch {
      throw new Error("Não foi possível descompactar o jogo. Verifique se o ZIP está íntegro.");
    }
  } else {
    throw new Error("Este ZIP usa um tipo de compressão ainda não compatível.");
  }

  if (romBytes.byteLength !== entry.uncompressedSize) {
    throw new Error("O tamanho do jogo extraído não corresponde ao esperado. O ZIP pode estar danificado.");
  }

  const romName = entry.name.split("/").pop();
  return new File([romBytes], romName, { type: "application/octet-stream", lastModified: zipFile.lastModified });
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

romInput.addEventListener("change", async () => {
  const selectedFile = romInput.files && romInput.files[0];
  if (!selectedFile) return;
  romInput.value = "";

  try {
    let gameFile = selectedFile;
    if (selectedFile.name.toLowerCase().endsWith(".zip")) {
      fileStatus.textContent = "Extraindo jogo do arquivo ZIP...";
      gameFile = await extractGbaFromZip(selectedFile);
    } else if (!selectedFile.name.toLowerCase().endsWith(".gba")) {
      throw new Error("Escolha um arquivo .gba ou um .zip com um único jogo dentro.");
    }

    await addToLibrary(gameFile);
  } catch (error) {
    fileStatus.textContent = error.message || "Não foi possível abrir esse arquivo.";
    screenStatus.textContent = "ARQUIVO NÃO COMPATÍVEL";
  }
});

renderLibrary();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .catch((error) => console.warn("Não foi possível registrar o service worker:", error));
  });
}
