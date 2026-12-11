// Trial entry (branch try-react-astryx): Astryx base styles, the Chocolate theme, then the CV check page.
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Theme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug } from "../astryx-themes";
import CvCheck from "./CvCheck.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Theme theme={themes[defaultThemeSlug]}>
      <CvCheck />
    </Theme>
  </StrictMode>,
);
