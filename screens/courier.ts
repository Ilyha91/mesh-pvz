/* Экран курьера: взять единицу → ПВЗ → ячейка → атомарная резервация. */
import { listItems, listPvz, listCells, reserve, ship } from "../backend/delivery.server"
import { btn, section, sub, screenShell, copyBtn } from "./ui"
import { whoami, goAuth } from "./state"

export function openCourier(_user: any) {
  const items = resource(() => listItems())

  const courierItemId = signal<number | null>(null)
  const pvzList = signal<{ id: number; name: string; freeTotal: number; fittingFree: number; sales: number }[]>([])
  const cellList = signal<{ id: number; code: string; state: string; fits: boolean }[]>([])
  const result = signal<{ acceptCode: string; issueCode: string } | null>(null)

  const itemButtons = () => {
    const list = dataOf(items.value, [])
    const pending = list.filter((it) => it.status === "created" || it.status === "in_transit")
    if (pending.length === 0) {
      return [ UIText("Нет единиц к доставке — селлер должен создать и «Передать курьеру»").style({ color: "#7b8794", fontSize: 13 }) ]
    }
    return pending.map((it) => btn(`${it.productName} · #${it.id} · ${it.status}`, "#334155",
      () => {
        courierItemId.value = it.id
        listPvz(it.productId).then((pl) => { pvzList.value = pl; cellList.value = [] })
          .catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить ПВЗ"))
      }))
  }

  const pvzButtons = () => pvzList.value.map((p) =>
    btn(`${p.name}: свободно ${p.freeTotal}, подходит ${p.fittingFree}`, "#475569",
      () => {
        const it = dataOf(items.peek(), []).find((i) => i.id === courierItemId.value)
        if (it) listCells(p.id, it.productId).then((cl) => { cellList.value = cl })
          .catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить ячейки"))
      }))

  const cellButtons = () => cellList.value.map((c) => {
    const ok = c.fits && c.state === "free"
    return btn(`${c.code} · ${c.state}${c.fits ? " · подходит" : ""}`, ok ? "#16a34a" : "#475569",
      () => {
        const id = courierItemId.value
        if (id == null) { toast("Выберите единицу"); return }
        reserve(id, c.id).then((pl) => {
          result.value = { acceptCode: pl.acceptCode, issueCode: pl.issueCode }
          toast("Ячейка зарезервирована")
          items.reload()
        }).catch((e) => toast(e instanceof Error ? e.message : "Ячейку только что заняли"))
      })
  })

  const resultBox = () => result.value
    ? [
        UIText("✓ Ячейка зарезервирована").style({ color: "#16a34a", fontWeight: "bold" }),
        UIRow(sub(`Код приёмки: ${result.value.acceptCode}`), copyBtn(result.value.acceptCode)).style({ gap: 8 }),
        sub(`Код выдачи: ${result.value.issueCode}`),
        btn("Отметить отправку", "#eab308", () => {
          const id = courierItemId.value
          if (id != null) ship(id).then(() => { toast("В пути"); items.reload(); result.value = null })
            .catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))
        }),
      ]
    : []

  const screen = screenShell("Курьер — размещение", [
    sub(() => `Вы: ${dataOf(whoami.value, null)?.name ?? "?"}`),
    section("Мои единицы (created / in_transit)"),
    UIColumn(itemButtons).style({ gap: 8 }),
    section("Выбор ПВЗ"),
    UIColumn(pvzButtons).style({ gap: 8 }),
    section("Ячейки"),
    UIColumn(cellButtons).style({ gap: 8 }),
    UIColumn(resultBox).style({ gap: 6, p: 12, borderRadius: 10, bgColor: "#16302a" }),
    btn("Выйти / сменить роль", "#334155", goAuth),
  ], goAuth)

  screen.onOpen(() => { whoami.reload(); items.reload() })
  return screen
}