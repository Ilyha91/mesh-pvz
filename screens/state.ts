/* Общее состояние (rhizome) и навигация по ролям. */
import { me } from "../backend/delivery.server"
import { openAuth } from "./auth"
import { openSeller } from "./seller"
import { openCourier } from "./courier"
import { openStaff } from "./staff"

export const whoami = resource(() => me())

/** По роли текущего пользователя открывает нужный экран.
 *  Всегда ждём СВЕЖИЙ me() после reload() — не доверяем закэшированному peek(),
 *  иначе на первом клике показывается экран по СТАРОЙ роли. */
export function goHome() {
  const route = (u: any) => {
    if (!u) { Router.replace(openAuth()); return }
    const role = u.role
    if (role === "seller") Router.replace(openSeller(u))
    else if (role === "courier") Router.replace(openCourier(u))
    else if (role === "staff") Router.replace(openStaff(u))
    else Router.replace(openAuth())
  }
  // Явно спрашиваем свежие данные вместо чтения possibly-stale resource.
  me().then(route).catch(() => Router.replace(openAuth()))
  whoami.reload()
}

/** Вернуться к экрану входа/выбора роли (сбрасываем закэшированного пользователя). */
export function goAuth() {
  Router.replace(openAuth())
}