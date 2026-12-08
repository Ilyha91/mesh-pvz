/* Экран селлера: создание товара, единицы, статистика. */
import { createProduct, createItem, listProducts, deleteProduct, stats, resetDemo } from "../backend/delivery.server"
import { btn, section, sub, screenShell, field } from "./ui"
import { whoami, goAuth } from "./state"
import { openPvzChooser } from "./pvz"

export function openSeller(_user: any) {
  const nameInput = UIInput({ placeholder: "например: Кроссовки", autocapitalize: "words" })
  const photoInput = UIInput({ placeholder: "эмодзи, напр. 👟", maxLength: 4 })
  const cityInput = UIInput({ placeholder: "Москва", autocapitalize: "words" })
  const lenInput = UIInput({ placeholder: "30", type: "decimal" })
  const widInput = UIInput({ placeholder: "20", type: "decimal" })
  const heiInput = UIInput({ placeholder: "15", type: "decimal" })

  const products = resource(() => listProducts())

  const lastProductId = signal<number | null>(null)

  function onCreateProduct() {
    createProduct({
      name: nameInput.value || "Товар",
      photo: photoInput.value || "📦",
      city: cityInput.value || "Москва",
      lengthCm: Number(lenInput.value) || 0,
      widthCm: Number(widInput.value) || 0,
      heightCm: Number(heiInput.value) || 0,
    }).then((p) => { lastProductId.value = p.id; toast(`Товар #${p.id} создан`); products.reload() })
      .catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))
  }

  function onCreateItem() {
    const id = lastProductId.value
    if (id == null) { toast("Сначала создайте/выберите товар"); return }
    // По умолчанию — самовывоз; курьеру Борису (id=2) — через «Передать курьеру».
    createItem(id).then((it) => { toast(`Единица #${it.id} создана (отвезу сам)`) })
      .catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))
  }

  // Передать доставку курьеру Борису (id=2 — создаётся при демо-входе «курьер»).
  function onAssignCourier() {
    const id = lastProductId.value
    if (id == null) { toast("Сначала создайте товар"); return }
    createItem(id, 2).then((it) => { toast(`Единица #${it.id} передана курьеру`) })
      .catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))
  }

  function onStats() {
    const id = lastProductId.value
    if (id == null) { toast("Сначала создайте товар"); return }
    stats(id).then((s) => toast(s.recommendation.text))
  }

  function onChoosePvz() {
    const id = lastProductId.value
    if (id == null) { toast("Сначала создайте товар"); return }
    const list = dataOf(products.peek(), [])
    const prod = list.find((p) => p.id === id)
    Router.push(openPvzChooser(id, prod ? prod.name : `#${id}`))
  }

  // Каждый товар в списке получает кнопки «Выбор ПВЗ» и «Удалить».
  const productButtons = () => dataOf(products.value, []).map((p) =>
    UIRow(
      sub(`${p.name} · ${p.lengthCm}×${p.widthCm}×${p.heightCm} см`),
      btn("ПВЗ", "#8b5cf6", () => Router.push(openPvzChooser(p.id, p.name))),
      btn("Удалить", "#dc2626", () =>
        deleteProduct(p.id).then(() => { toast(`Товар «${p.name}» удалён`); products.reload() })
          .catch((e) => toast(e instanceof Error ? e.message : "Ошибка удаления"))),
    ).style({ gap: 8 })
  )

  const screen = screenShell("Селлер", [
    sub(() => `Вы: ${dataOf(whoami.value, null)?.name ?? "?"}`),
    section("Новый товар — габариты упаковки (см)"),
    field("Название", nameInput),
    field("Фото (эмодзи)", photoInput),
    field("Город", cityInput),
    UIRow(
      field("Длина, см", lenInput),
      field("Ширина, см", widInput),
      field("Высота, см", heiInput),
    ).style({ gap: 8 }),
    btn("Создать товар", "#eab308", onCreateProduct),
    btn("Сделать единицу (отвезу сам)", "#8b5cf6", onCreateItem),
    btn("Передать курьеру Борису", "#8b5cf6", onAssignCourier),
    btn("Статистика и рекомендация", "#0ea5e9", onStats),
    btn("Выбор ПВЗ (для последнего товара)", "#8b5cf6", onChoosePvz),
    section("Товары в городе"),
    UIColumn(productButtons).style({ gap: 8 }),
    section("Прочее"),
    btn("Сбросить демо", "#dc2626", () => resetDemo().then(() => products.reload())),
    btn("Выйти / сменить роль", "#334155", goAuth),
  ], goAuth)

  screen.onOpen(() => { whoami.reload(); products.reload() })
  return screen
}