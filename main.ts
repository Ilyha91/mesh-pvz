/* Точка входа приложения. LeCodes берёт /main.ts как entry. */
import { openAuth } from "./screens/auth"
import { goHome } from "./screens/state"

// Сначала монтируем роутер на экран входа, затем маршрутизируем по роли
// (если устройство уже вошло — сразу попадёт на свой экран).
Router.init(openAuth())
goHome()
