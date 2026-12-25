import { Details } from "./components/Details.tsx";
import { Hero } from "./components/Hero.tsx";
import { Mechanisms } from "./components/Mechanisms.tsx";
import { PalettePicker } from "./components/PalettePicker.tsx";
import { Session } from "./components/Session.tsx";
import { Start } from "./components/Start.tsx";
import { Header } from "./components/Header.tsx";

export const REPO = "https://github.com/rohanshrma222/chime";

export function App() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Session />
        <Mechanisms />
        <Details />
        <Start />
      </main>
      {import.meta.env.DEV && <PalettePicker />}
    </>
  );
}
