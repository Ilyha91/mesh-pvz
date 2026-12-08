/* Экран выбора ПВЗ: загрузка, подходящие ячейки, рекомендация. */
import { listPvz, listCells, stats, createItem, reserve } from "../backend/delivery.server"
import { btn, section, sub, screenShell, copyBtn } from "./ui"
import { whoami } from "./state"

/**
 * Экран выбора ПВЗ для конкретного товара. Селлер видит загрузку каждого ПВЗ
 * (свободно всего / подходит этому товару), историю продаж и подходящие ячейки,
 * и может разместить товар в выбранной ячейке (самовывоз).
 */
export function openPvzChooser(productId: number, productName: string) {
  const pvzList = signal<{ id: number; name: string; address: string; freeTotal: number; cellsTotal: number; fittingFree: number; sales: number }[]>([])
  const cellList = signal<{ id: number; code: string; state: string; fits: boolean }[]>([])
  const openPvzId = signal<number | null>(null)
  const recommendation = signal<string>("")
  const result = signal<{ acceptCode: string; issueCode: string } | null>(null)
  // Одна единица на этот товар в рамках самовывоза (не создаём новую при каждом клике).
  let myItemId: number | null = null

  function refresh() {
    stats(productId).then((s) => { recommendation.value = s.recommendation.text }).catch(() => {})
    listPvz(productId).then((pl) => { pvzList.value = pl }).catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить ПВЗ"))
  }

  function openCells(pvzId: number) {
    openPvzId.value = pvzId
    listCells(pvzId, productId).then((cl) => { cellList.value = cl }).catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить ячейки"))
  }

  async function placeInto(cellId: number) {
    try {
      if (myItemId == null) {
        const it = await createItem(productId)
        myItemId = it.id
      }
      const pl = await reserve(myItemId, cellId)
      result.value = { acceptCode: pl.acceptCode, issueCode: pl.issueCode }
      toast("Ячейка зарезервирована")
      refresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось зарезервировать")
    }
  }

  const pvzButtons = () => pvzList.value.map((p) =>
    btn(`${p.name} — свободно ${p.freeTotal}/${p.cellsTotal}, подходит ${p.fittingFree}, продано ${p.sales}`,
        p.fittingFree > 0 ? "#334155" : "#3f2f2f",
        () => openCells(p.id))
  )

  // Отдельный реактивный список ячеек выбранного ПВЗ (перерисовывается по cellList).
  const cellsColumn = () => {
    if (openPvzId.value == null) return []
    return cellList.value.map((c) => {
      const ok = c.fits && c.state === "free"
      return btn(`${c.code} · ${c.state}${c.fits ? " · подходит" : ""}`, ok ? "#16a34a" : "#475569",
        () => { if (ok) placeInto(c.id) })
    })
  }

  const resultBox = () => result.value
    ? [
        UIText("✓ Ячейка зарезервирована").style({ color: "#16a34a", fontWeight: "bold" }),
        UIRow(sub(`Код приёмки: ${result.value.acceptCode}`), copyBtn(result.value.acceptCode)).style({ gap: 8 }),
        sub(`Код выдачи: ${result.value.issueCode}`),
      ]
    : []

  const screen = screenShell(`ПВЗ для «${productName}»`, [
    sub(() => `Вы: ${dataOf(whoami.value, null)?.name ?? "?"}`),
    section("Рекомендация"),
    sub(() => recommendation.value),
    UIColumn(resultBox).style({ gap: 6, p: 12, borderRadius: 10, bgColor: "#16302a" }),
    section("Выбор ПВЗ"),
    UIColumn(pvzButtons).style({ gap: 8 }),
    section("Ячейки выбранного ПВЗ"),
    UIColumn(cellsColumn).style({ gap: 8 }),
  ], () => Router.pop())

  screen.onOpen(() => { whoami.reload(); refresh() })
  return screen
}