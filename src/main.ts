import { mountApp } from "./app";
import "./styles.css";

const appElement = document.querySelector<HTMLElement>("#app");

if (appElement instanceof HTMLElement) {
  mountApp(appElement);
} else {
  throw new Error("#app container is missing");
}
