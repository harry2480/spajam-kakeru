const APP_TITLE = "Minimal Tauri App";
const APP_MESSAGE = "起動できています";

export const createAppMarkup = (): string => {
  return `
    <main>
      <h1>${APP_TITLE}</h1>
      <p>${APP_MESSAGE}</p>
    </main>
  `;
};

export const mountApp = (container: HTMLElement): void => {
  container.innerHTML = createAppMarkup();
};

export const appText = {
  title: APP_TITLE,
  message: APP_MESSAGE,
} as const;
