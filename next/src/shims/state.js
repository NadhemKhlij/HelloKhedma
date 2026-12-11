// Trial shim for js/state.js inside the React build: only what js/atsscore.js uses (fitColor), same rule as the site.
export const fitColor = (score) => (score >= 70 ? "var(--ok)" : score >= 40 ? "var(--warn)" : "var(--bad)");
