"use client";
import { useState } from "react";
import { CalendarDays, Egg, Power, TreePine } from "lucide-react";
import { JktlMark } from "@/components/app/logo";
import { saveSeasonalAppearanceAction } from "@/lib/actions/seasonal-appearance-actions";
import { resolveSeason, SEASONAL_MODES, type AppearanceSettings as Settings, type SeasonalMode } from "@/lib/seasonal-appearance";
import styles from "./AppearanceSettings.module.css";

const options = {
  auto: { label: "Automatic", Icon: CalendarDays },
  christmas: { label: "Christmas", Icon: TreePine },
  easter: { label: "Easter", Icon: Egg },
  off: { label: "Off", Icon: Power },
};

export function AppearanceSettings({ initial }: { initial: Settings }) {
  const [settings, setSettings] = useState(initial);
  const [mainMode, setMainMode] = useState(initial.mainMode);
  const [businessMode, setBusinessMode] = useState(initial.businessMode);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const changed = mainMode !== settings.mainMode || businessMode !== settings.businessMode;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage(""); setFailed(false);
    try {
      const result = await saveSeasonalAppearanceAction({ mainMode, businessMode, revision: settings.revision });
      if (!result.ok) { setFailed(true); setMessage(result.error); return; }
      setSettings(result.settings);
      setMessage("Saved. Refresh either site to see the change; allow up to a minute for it to appear.");
    } catch {
      setFailed(true); setMessage("The save could not be confirmed. Refresh to check the current settings.");
    } finally { setBusy(false); }
  }

  function control(name: "mainMode" | "businessMode", label: string, mode: SeasonalMode, change: (mode: SeasonalMode) => void) {
    return <fieldset className={styles.surface} disabled={busy} aria-describedby="seasonal-schedule">
      <legend>{label}</legend>
      <div className={styles.preview} aria-label={`${label} logo preview`}>
        <JktlMark className="size-9 shrink-0" season={resolveSeason(mode, new Date(settings.previewAt))} />
        <span>JKTL <strong>Business</strong></span>
      </div>
      <div className={styles.options}>
        {SEASONAL_MODES.map(value => {
          const { label: option, Icon } = options[value];
          return <label key={value} className={styles.option} data-selected={mode === value}>
            <input type="radio" name={name} value={value} checked={mode === value} onChange={() => change(value)} />
            <Icon size={15} aria-hidden="true" /><span>{option}</span>
          </label>;
        })}
      </div>
    </fieldset>;
  }

  return <section className={styles.panel} aria-labelledby="seasonal-heading">
    <h2 id="seasonal-heading">Seasonal appearance</h2>
    <p>A little celebration on the JKTL logo. Choose a Christmas hat, Easter eggs, or turn the decoration off for each site.</p>
    <p id="seasonal-schedule" className={styles.note}>Automatic shows Christmas throughout December and Easter from Palm Sunday through Easter Monday, using Nigeria time. The preview shows today’s decoration. These controls apply to JKTL’s own navigation.</p>
    <form onSubmit={save}>
      <div className={styles.surfaces}>
        {control("mainMode", "Main website", mainMode, setMainMode)}
        {control("businessMode", "Business app", businessMode, setBusinessMode)}
      </div>
      <div className={styles.actions}>
        <button type="submit" disabled={busy || !changed}>{busy ? "Saving…" : "Save appearance"}</button>
        {message && <p role={failed ? "alert" : "status"} className={styles.note}>{message}</p>}
      </div>
    </form>
  </section>;
}
