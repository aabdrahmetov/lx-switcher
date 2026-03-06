import "./styles.css";
import { convertLayout, detectDirection, type Direction } from "./converter";

type DirectionMode = "auto" | "forced";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Missing #app root element");
}

app.innerHTML = `
  <main class="layout">
    <header class="topbar">
      <h1>Punto Switcher R1</h1>
      <button id="swap-btn" type="button">Swap</button>
    </header>

    <section class="panes">
      <label class="pane">
        <span>Input</span>
        <textarea id="input-text" placeholder="Ghbdtn, Vbh!" autofocus></textarea>
      </label>

      <label class="pane">
        <span>Corrected</span>
        <textarea id="output-text" readonly></textarea>
      </label>
    </section>
  </main>
`;

const maybeInputEl = document.querySelector<HTMLTextAreaElement>("#input-text");
const maybeOutputEl = document.querySelector<HTMLTextAreaElement>("#output-text");
const maybeSwapBtn = document.querySelector<HTMLButtonElement>("#swap-btn");

if (!maybeInputEl || !maybeOutputEl || !maybeSwapBtn) {
  throw new Error("Missing required UI elements");
}

const inputEl = maybeInputEl;
const outputEl = maybeOutputEl;
const swapBtn = maybeSwapBtn;

let mode: DirectionMode = "auto";
let forcedDirection: Direction = "enToRu";

function getDirection(text: string): Direction {
  if (mode === "forced") {
    return forcedDirection;
  }

  return detectDirection(text);
}

function render(): void {
  const source = inputEl.value;
  const direction = getDirection(source);
  outputEl.value = convertLayout(source, direction);
}

inputEl.addEventListener("input", render);

swapBtn.addEventListener("click", () => {
  if (mode === "auto") {
    forcedDirection = detectDirection(inputEl.value) === "enToRu" ? "ruToEn" : "enToRu";
    mode = "forced";
  } else {
    forcedDirection = forcedDirection === "enToRu" ? "ruToEn" : "enToRu";
  }

  render();
});

render();
