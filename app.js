const romInput = document.querySelector("#rom-file");
const fileStatus = document.querySelector("#file-status");
const screenStatus = document.querySelector("#screen-status");

romInput.addEventListener("change", () => {
  const file = romInput.files?.[0];

  if (!file) {
    fileStatus.textContent = "Nenhum arquivo selecionado";
    screenStatus.textContent = "AGUARDANDO JOGO";
    return;
  }

  fileStatus.textContent = `Arquivo selecionado: ${file.name}`;
  screenStatus.textContent = "NÚCLEO DE EMULAÇÃO PENDENTE";
});
