/* Общие UI-хелперы и стили (import-free глобалы SDK). */

export function btn(label: string, bg: string, onClick: () => void) {
  return UIButton(UIText(label).style({ color: "#fff" }))
    .style({ bgColor: bg, borderRadius: 12, p: 12, $pressed: { opacity: 0.8 } })
    .onClick(onClick)
}

export function heading(text: string) {
  return UIText(text).style({ color: "#fff", fontSize: 18, fontWeight: "bold" })
}

export function section(text: string) {
  return UIText(text).style({ color: "#94a3b8", fontSize: 12, fontWeight: "bold", letterSpacing: 0.5, marginTop: 12 })
}

export function sub(text: string | (() => string)) {
  return UIText(text).style({ color: "#cbd5e1", fontSize: 13 })
}

export const SCREEN_BG = "#1e2230"

/** Поле ввода с подписью и видимой подложкой (иначе UIInput без стиля не виден). */
export function field(label: string, input: any) {
  input.style({ bgColor: "#12141d", borderWidth: 1, borderColor: "#3a4152", borderRadius: 10, p: 12, color: "#fff", placeholderColor: "#7b8794", width: "100%" })
  return UIColumn(
    UIText(label).style({ color: "#94a3b8", fontSize: 12, marginBottom: 4 }),
    input,
  ).style({ gap: 0 })
}

/** Кнопка «копировать»: кладёт текст в буфер обмена.
 *  SDK `clipboard.write` — fire-and-forget no-op (?. ) на хостах без `clipboardWrite`,
 *  поэтому его нельзя проверить. Надёжный путь — нативный navigator.clipboard (web),
 *  который реально await-ит запись. Используем его первым, SDK — как дополнение. */
export function copyBtn(text: string) {
  return btn("Скопировать", "#0ea5e9", async () => {
    const value = String(text)
    let ok = false
    const nav = (globalThis as any).navigator
    // 1) Нативный браузерный буфер (web-player): реально проверяем через await.
    if (nav && typeof nav.clipboard?.writeText === "function") {
      try { await nav.clipboard.writeText(value); ok = true }
      catch { ok = false }
    }
    // 2) SDK-буфер (нативные хосты) — best-effort.
    try { clipboard.write(value); ok = true } catch { /* ignore */ }
    toast(ok ? `Скопировано: ${value}` : "Не удалось скопировать (нет доступа к буферу)")
  })
}

/** Экран-обёртка: заголовок + кнопка «назад» + контент в колонке. */
export function screenShell(title: string, children: (() => any[]) | any[], onBack?: () => void) {
  const back = onBack
    ? btn("← Назад", "#334155", onBack)
    : null
  return UIScreen(
    UIColumn(
      back, heading(title),
      UIColumn(children).style({ gap: 12, marginTop: 8 }),
    ).style({ gap: 10, width: "100%", maxWidth: 560 }),
  ).style({ bgColor: SCREEN_BG, alignItems: "center", justifyContent: "flex-start", p: 24, gap: 12 })
}