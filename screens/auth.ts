/* Экран входа/регистрации + быстрый выбор демо-роли. */
import { signIn, signUp, signOut, becomeRole } from "../backend/delivery.server"
import { btn, section, screenShell } from "./ui"
import { whoami, goHome } from "./state"

export function openAuth() {
  const loginInput = UIInput({ placeholder: "Логин", autocapitalize: "none" })
  const passInput = UIInput({ placeholder: "Пароль", type: "password" })
  const nameInput = UIInput({ placeholder: "Имя", autocapitalize: "words" })

  const status = UIText(() => {
    const v = whoami.value
    if (v.state !== "ready") return "…"
    return v.data ? `Вошли как ${v.data.name ?? "?"}` : "Не вошли"
  }).style({ color: "#cbd5e1", fontSize: 13 })

  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Ошибка")

  // Надёжный демо-вход: если аккаунта нет — регистрируем, иначе просто входим.
  async function demoLogin(login: string, password: string, name: string,
                            role: "seller" | "courier" | "staff", pvzId: number | null) {
    // Уже вошли под этим пользователем — просто меняем роль.
    let user = null as any
    try { user = await signIn(login, password) } catch { user = null }
    if (!user) {
      try { user = await signUp(login, password, name) }
      catch { /* аккаунт уже есть (пароль мог отличаться) — пробуем ещё раз войти */ }
    }
    try {
      await becomeRole(role, pvzId)
      goHome()
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось войти в демо-роль")
    }
  }

  const screen = screenShell("Вход / регистрация", [
    status,
    section("Войти"),
    loginInput, passInput,
    btn("Войти", "#4f7cff", () => signIn(loginInput.value, passInput.value).then(goHome).catch(fail)),
    section("Регистрация"),
    nameInput,
    btn("Создать аккаунт", "#16a34a", () => signUp(loginInput.value, passInput.value, nameInput.value || loginInput.value).then(goHome).catch(fail)),
    section("Демо: быстрый вход по ролям"),
    btn("Я селлер (Алиса)", "#eab308", () => demoLogin("alisa", "demo-pass-123", "Алиса", "seller", null)),
    btn("Я курьер (Борис)", "#8b5cf6", () => demoLogin("boris", "demo-pass-123", "Борис", "courier", null)),
    btn("Я сотрудник ПВЗ-Б", "#0ea5e9", () => demoLogin("petr", "demo-pass-123", "Пётр", "staff", 2)),
    btn("Выйти", "#dc2626", () => signOut().then(goHome)),
  ])

  screen.onOpen(() => whoami.reload())
  return screen
}