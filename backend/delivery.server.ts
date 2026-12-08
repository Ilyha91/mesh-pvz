/**
 * Эндпоинты домена «Mesh-доставка с хранением в ПВЗ» (LeCodes backend).
 *
 * Каждая `export async function` здесь компилируется в endpoint `<file>#<name>`.
 * Клиент вызывает их, импортируя из этого файла (компилятор подставляет RPC-стаб):
 *   import { reserve } from "../backend/delivery.server"
 *   const doReserve = action((itemId, cellId) => reserve(itemId, cellId))
 *
 * Атомарность резервации — CAS-обновление (см. reserve()): только свободную
 * ячейку можно перевести в "reserved"; второй конкурентный запрос получает
 * 0 изменённых строк и 409. Роли проверяются через `db.auth.requireUser()`.
 */
import { db } from "./schema.server"

const RESERVE_TTL_MS = 10 * 60 * 1000 // срок жизни брони — 10 минут
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

// Короткий код приёмки/выдачи: 6 символов без неоднозначных букв.
function code(): string {
  let s = ""
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return s
}

type Dims = { lengthCm: number; widthCm: number; heightCm: number }

// Помещается ли упаковка в ячейку. Для прототипа упаковку не поворачивают:
// длина сравнивается с длиной, ширина с шириной, высота с высотой.
function fits(p: Dims, c: Dims): boolean {
  return p.lengthCm <= c.lengthCm && p.widthCm <= c.widthCm && p.heightCm <= c.heightCm
}

// Роли и авторизация

/** Текущий пользователь устройства (id, имя, роль, привязка к ПВЗ) или null. */
export async function me() {
  return db.auth.user().select({ id: true, name: true, role: true, pvz: true })
}

/** Регистрация нового аккаунта; по умолчанию роль — селлер. */
export async function signUp(login: string, password: string, name: string) {
  await db.auth.signUpWithPassword(login, password, { name, role: "seller" })
  return me()
}

/** Вход по логину и паролю. */
export async function signIn(login: string, password: string) {
  await db.auth.signInWithPassword(login, password)
  return me()
}

/** Выход: устройство остаётся гостем. */
export async function signOut() {
  await db.auth.signOut()
  return null
}

/** Демо-хелпер: переключить роль текущего устройства (только для 5-минутного показа). */
export async function becomeRole(role: "seller" | "courier" | "staff", pvzId: number | null = null) {
  const u = await db.auth.requireUser().select({ id: true })
  const patch: any = { role }
  if (pvzId != null) patch.pvz = { $connect: { id: pvzId } }
  await db.user.update(u.id, patch)
  return me()
}

// Товары и единицы товара

/** Создать карточку товара с габаритами упаковки. Только селлер. */
export async function createProduct(input: {
  name: string; photo?: string; city: string;
  lengthCm: number; widthCm: number; heightCm: number;
}) {
  const user = await db.auth.requireUser().select({ id: true, role: true })
  if (user.role !== "seller") throw new ApiError(403, "Товар создаёт селлер")
  if (!input.name) throw new ApiError(422, "Укажите название")
  if (!(input.lengthCm > 0 && input.widthCm > 0 && input.heightCm > 0))
    throw new ApiError(422, "Габариты должны быть положительными числами")
  return db.product.insert({
    seller: { id: user.id }, name: input.name, photo: input.photo ?? "📦", city: input.city,
    lengthCm: input.lengthCm, widthCm: input.widthCm, heightCm: input.heightCm,
  }, { select: { id: true, name: true, city: true, lengthCm: true, widthCm: true, heightCm: true, photo: true } })
}

/** Создать единицу товара к доставке. carrierUserId — кому везти (по умолчанию сам селлер). */
export async function createItem(productId: number, carrierUserId: number | null = null) {
  const user = await db.auth.requireUser().select({ id: true, role: true })
  if (user.role !== "seller") throw new ApiError(403, "Единицу создаёт селлер")
  const carrier = carrierUserId ?? user.id
  return db.item.insert({ product: { id: productId }, carrier: { id: carrier }, status: "created" }, { select: { id: true } })
}

/** Все единицы товара с их статусом, товаром и активным размещением. */
export async function listItems() {
  const items = await db.item.where({}).select({
    id: true, status: true, refusalDecision: true, createdAt: true,
    product: true, carrier: true, redirectTargetPvz: true,
  })
  const placements = await db.placement.where({}).select({
    id: true, state: true, acceptCode: true, issueCode: true, item: true, cell: true,
  })
  const cells = await db.cell.where({}).select({ id: true, code: true, pvz: true })
  return items.map((it) => {
    const pl = placements.find((p) => p.item.id === it.id && p.state !== "closed") ?? null
    let placement = null
    if (pl) {
      const cell = cells.find((c) => c.id === pl.cell.id)
      placement = { id: pl.id, state: pl.state, acceptCode: pl.acceptCode, issueCode: pl.issueCode,
                    cellCode: cell?.code, pvzName: cell?.pvz.name }
    }
    return {
      id: it.id, status: it.status, refusalDecision: it.refusalDecision,
      productId: it.product.id, productName: it.product.name, photo: it.product.photo,
      city: it.product.city, lengthCm: it.product.lengthCm, widthCm: it.product.widthCm,
      heightCm: it.product.heightCm, carrierId: it.carrier.id,
      redirectTargetPvzId: it.redirectTargetPvz?.id ?? null, placement,
    }
  })
}

/** Все карточки товаров. */
export async function listProducts() {
  return db.product.where({}).select({ id: true, name: true, photo: true, city: true,
                                       lengthCm: true, widthCm: true, heightCm: true })
}

/** Все ПВЗ (для выбора пункта выдачи сотрудником). */
export async function listAllPvz() {
  const pvz = await db.pvz.where({}).select({ id: true, name: true, city: true, address: true })
  return pvz
}

/** Удалить карточку товара. Удаляет также его единицы и их размещения
 *  (иначе required-связь Item.product с onDelete: restrict не даст удалить).
 *  Для демо разрешено удалять ЛЮБОЙ товар (без проверки владельца). */
export async function deleteProduct(productId: number) {
  const me = await db.auth.requireUser().select({ id: true, role: true })
  if (me.role !== "seller") throw new ApiError(403, "Удалять товар может селлер")

  const product = await db.product.where({ id: productId })
    .select({ id: true }).first()
  if (!product) throw new ApiError(404, "Товар не найден")

  // Снимаем размещения и единицы этого товара.
  const items = await db.item.where({}).select({ id: true, product: true })
  const myItems = items.filter((it) => it.product.id === productId)
  for (const it of myItems) {
    const pls = await db.placement.where({}).select({ id: true, item: true, cell: true })
    for (const pl of pls) {
      if (pl.item.id === it.id) {
        await db.placement.where({ id: pl.id }).deleteMany()
        await db.cell.where({ id: pl.cell.id }).updateMany({ state: "free" })
      }
    }
    await db.item.where({ id: it.id }).deleteMany()
  }
  await db.product.where({ id: productId }).deleteMany()
  return { ok: true, deleted: productId }
}

// Загрузка ПВЗ и подбор ячеек

async function salesByPvz(productId: number): Promise<Map<number, number>> {
  const ops = await db.operation.where({ type: "issued" }).select({ id: true, product: true, pvz: true })
  const m = new Map<number, number>()
  for (const o of ops) {
    if (o.product?.id === productId && o.pvz) m.set(o.pvz.id, (m.get(o.pvz.id) ?? 0) + 1)
  }
  return m
}

/** Загрузка ПВЗ в городе товара: всего ячеек, свободно и сколько подходит товару. */
export async function listPvz(productId: number) {
  const product = await db.product.where({ id: productId })
    .select({ id: true, city: true, lengthCm: true, widthCm: true, heightCm: true }).first()
  if (!product) throw new ApiError(404, "Товар не найден")
  const pvzRows = await db.pvz.where({ city: product.city })
    .select({ id: true, name: true, city: true, address: true })
  const cells = await db.cell.where({}).select({ id: true, pvz: true, state: true,
                                                 lengthCm: true, widthCm: true, heightCm: true })
  const sales = await salesByPvz(productId)
  return pvzRows.map((p) => {
    const own = cells.filter((c) => c.pvz.id === p.id)
    const free = own.filter((c) => c.state === "free")
    const fitting = free.filter((c) => fits(product, c))
    return { id: p.id, name: p.name, city: p.city, address: p.address,
             cellsTotal: own.length, freeTotal: free.length,
             fittingFree: fitting.length, sales: sales.get(p.id) ?? 0 }
  })
}

/** Ячейки одного ПВЗ с признаком, подходит ли товар по габаритам. */
export async function listCells(pvzId: number, productId: number) {
  const product = await db.product.where({ id: productId })
    .select({ id: true, lengthCm: true, widthCm: true, heightCm: true }).first()
  if (!product) throw new ApiError(404, "Товар не найден")
  const cells = await db.cell.where({ pvz: { id: pvzId } })
    .select({ id: true, code: true, state: true, lengthCm: true, widthCm: true, heightCm: true })
  return cells.map((c) => ({ id: c.id, code: c.code, state: c.state,
                             lengthCm: c.lengthCm, widthCm: c.widthCm, heightCm: c.heightCm,
                             fits: fits(product, c) }))
}

// Атомарная резервация ячейки

async function expireReservations(): Promise<void> {
  const stale = await db.placement.where({ state: "reserved" })
    .select({ id: true, cell: true, item: true, expiresAt: true })
  const now = Date.now()
  for (const pl of stale) {
    if (pl.expiresAt < now) {
      await db.placement.where({ id: pl.id }).updateMany({ state: "closed" })
      await db.cell.where({ id: pl.cell.id }).updateMany({ state: "free" })
      await db.item.where({ id: pl.item.id }).updateMany({ status: "created" })
    }
  }
}

/**
 * Зарезервировать ячейку под единицу товара.
 * Атомарно: переводим ячейку в "reserved" только если она ещё "free"
 * (условное обновление). Если 0 строк изменено — ячейку уже заняли, 409.
 */
export async function reserve(itemId: number, cellId: number) {
  const me = await db.auth.requireUser().select({ id: true, role: true })
  if (me.role !== "courier" && me.role !== "seller")
    throw new ApiError(403, "Размещать может курьер или селлер")

  const item = await db.item.where({ id: itemId })
    .select({ id: true, status: true, product: true }).first()
  if (!item) throw new ApiError(404, "Единица не найдена")
  if (item.status !== "created" && item.status !== "in_transit")
    throw new ApiError(409, "Для единицы уже назначена ячейка или операция закрыта")

  const cell = await db.cell.where({ id: cellId }).select({
    id: true, code: true, state: true, lengthCm: true, widthCm: true, heightCm: true, pvz: true,
  }).first()
  if (!cell) throw new ApiError(404, "Ячейка не найдена")
  if (!fits(item.product, cell))
    throw new ApiError(422, "Упаковка не помещается в эту ячейку по габаритам")
  if (cell.pvz.city !== item.product.city)
    throw new ApiError(422, "Это ПВЗ находится в другом городе")

  await expireReservations()

  // Переводим ячейку в "reserved" только если она ещё "free".
  // updateMany возвращает число изменённых строк: 0 — ячейку забрали первыми.
  const claimed = await db.cell.where({ id: cellId, state: "free" }).updateMany({ state: "reserved" })
  if (claimed === 0) throw new ApiError(409, "Ячейку только что заняли — выберите другую")

  const placement = await db.placement.insert({
    item: { id: item.id }, cell: { id: cell.id }, state: "reserved",
    acceptCode: code(), issueCode: code(), expiresAt: Date.now() + RESERVE_TTL_MS,
  }, { select: { id: true, acceptCode: true, issueCode: true } })
  await db.item.where({ id: itemId }).updateMany({ status: "cell_reserved" })
  await db.operation.insert({ type: "reserved", item: { id: item.id }, pvz: { id: cell.pvz.id } })
  return { placement, acceptCode: placement.acceptCode, issueCode: placement.issueCode }
}

/** Отметить отправку: товар уходит в статус «в пути» (ячейка остаётся за ним). */
export async function ship(itemId: number) {
  const me = await db.auth.requireUser().select({ id: true })
  const item = await db.item.where({ id: itemId })
    .select({ id: true, status: true, carrier: true }).first()
  if (!item) throw new ApiError(404, "Единица не найдена")
  if (item.carrier.id !== me.id) throw new ApiError(403, "Отметить отправку может только назначенный курьер")
  if (item.status !== "created" && item.status !== "cell_reserved") throw new ApiError(409, "Недопустимый статус")
  await db.item.where({ id: itemId }).updateMany({ status: "in_transit" })
  await db.operation.insert({ type: "shipped", item: { id: itemId } })
  return { id: itemId, status: "in_transit" }
}

// Приёмка, выдача и списание

/** Приёмка по коду: товар «на хранении», ячейка занята. Только сотрудник этого ПВЗ. */
export async function accept(acceptCode: string) {
  const me = await db.auth.requireUser().select({ id: true, role: true, pvz: true })
  if (me.role !== "staff") throw new ApiError(403, "Приёмку выполняет сотрудник ПВЗ")
  const pl = await db.placement.where({ acceptCode: (acceptCode ?? "").toUpperCase() })
    .select({ id: true, state: true, item: true, cell: { id: true, pvz: true } }).first()
  if (!pl) throw new ApiError(404, "Код приёмки не найден")
  if (pl.state === "closed") throw new ApiError(409, "Резерв уже закрыт (истёк или обработан)")
  if (pl.state === "stored") throw new ApiError(409, "Товар уже на хранении")
  if (!me.pvz || me.pvz.id !== pl.cell.pvz.id)
    throw new ApiError(403, "Приёмку может выполнить только сотрудник этого ПВЗ")

  await db.placement.where({ id: pl.id }).updateMany({ state: "stored" })
  await db.cell.where({ id: pl.cell.id }).updateMany({ state: "occupied" })
  await db.item.where({ id: pl.item.id }).updateMany({ status: "stored" })
  await db.operation.insert({ type: "accepted", item: { id: pl.item.id }, pvz: { id: pl.cell.pvz.id } })
  return { id: pl.id, state: "stored" }
}

/** Выдача по коду. outcome: "sold" — продажа (ячейка свободна, продажа +1),
 *  "writeoff" — списание без продажи (ячейка свободна). Только сотрудник этого ПВЗ. */
export async function issue(issueCode: string, outcome: "sold" | "writeoff") {
  const me = await db.auth.requireUser().select({ id: true, role: true, pvz: true })
  if (me.role !== "staff") throw new ApiError(403, "Выдачу выполняет сотрудник ПВЗ")
  const pl = await db.placement.where({ issueCode: (issueCode ?? "").toUpperCase() })
    .select({ id: true, state: true, item: true, cell: { id: true, pvz: true } }).first()
  if (!pl) throw new ApiError(404, "Код выдачи не найден")
  if (pl.state !== "stored") throw new ApiError(409, "Товар не находится на хранении")
  if (!me.pvz || me.pvz.id !== pl.cell.pvz.id)
    throw new ApiError(403, "Выдачу может выполнить только сотрудник этого ПВЗ")

  await db.placement.where({ id: pl.id }).updateMany({ state: "closed", outcome })
  await db.cell.where({ id: pl.cell.id }).updateMany({ state: "free" })
  if (outcome === "sold") {
    await db.item.where({ id: pl.item.id }).updateMany({ status: "issued" })
    const item = await db.item.where({ id: pl.item.id }).select({ id: true, product: true }).first()
    await db.operation.insert({ type: "issued", item: { id: pl.item.id }, product: { id: item.product.id },
                                pvz: { id: pl.cell.pvz.id }, outcome: "sold" })
  } else {
    await db.item.where({ id: pl.item.id }).updateMany({ status: "written_off" })
    await db.operation.insert({ type: "written_off", item: { id: pl.item.id }, pvz: { id: pl.cell.pvz.id } })
  }
  return { id: pl.id, state: "closed", outcome, cellFreed: true }
}

/** Отказ по товару на хранении: "keep" — оставить, "redirect" — запросить перенос
 *  в другой ПВЗ. Исходная ячейка остаётся занятой до физической перевозки. */
export async function refuse(itemId: number, decision: "keep" | "redirect", targetPvzId: number | null = null) {
  const me = await db.auth.requireUser().select({ id: true, role: true })
  if (me.role !== "seller") throw new ApiError(403, "Отказ обрабатывает селлер")
  const item = await db.item.where({ id: itemId })
    .select({ id: true, status: true }).first()
  if (!item) throw new ApiError(404, "Единица не найдена")
  if (item.status !== "stored") throw new ApiError(409, "Отказ доступен только для товара на хранении")

  if (decision === "keep") {
    await db.item.where({ id: itemId }).updateMany({ refusalDecision: "keep" })
    await db.operation.insert({ type: "refused_keep", item: { id: itemId } })
  } else {
    if (targetPvzId == null) throw new ApiError(422, "Укажите ПВЗ для перенаправления")
    await db.item.update(itemId, {
      refusalDecision: "redirect",
      redirectTargetPvz: { $connect: { id: targetPvzId } },
      status: "redirect_requested",
    } as any)
    await db.operation.insert({ type: "redirect_requested", item: { id: itemId } })
  }
  // Исходная ячейка остаётся занятой до физической перевозки.
  return { id: itemId, decision }
}

// Статистика продаж и рекомендация ПВЗ

/** Продажи товара по ПВЗ и городу + рекомендация, куда разместить. */
export async function stats(productId: number) {
  const product = await db.product.where({ id: productId })
    .select({ id: true, city: true, lengthCm: true, widthCm: true, heightCm: true }).first()
  if (!product) throw new ApiError(404, "Товар не найден")

  const pvzAll = await db.pvz.where({}).select({ id: true, name: true, city: true })
  const idToPvz = new Map(pvzAll.map((p) => [p.id, p]))
  const ops = await db.operation.where({ type: "issued" })
    .select({ id: true, product: true, pvz: true })

  const perPvz: Record<number, number> = {}
  const perCity: Record<string, number> = {}
  let total = 0
  for (const o of ops) {
    if (o.product?.id !== productId || !o.pvz) continue
    total++
    perPvz[o.pvz.id] = (perPvz[o.pvz.id] ?? 0) + 1
    const p = idToPvz.get(o.pvz.id)
    if (p) perCity[p.city] = (perCity[p.city] ?? 0) + 1
  }
  const salesInCity = perCity[product.city] ?? 0

  const cells = await db.cell.where({ state: "free" })
    .select({ id: true, pvz: true, lengthCm: true, widthCm: true, heightCm: true })
  const withSpace = pvzAll
    .filter((p) => p.city === product.city)
    .filter((p) => cells.some((c) => c.pvz.id === p.id && fits(product, c)))
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => (perPvz[b.id] ?? 0) - (perPvz[a.id] ?? 0))

  let text: string
  if (salesInCity === 0) {
    text = withSpace.length
      ? "Продаж в этом городе ещё не было — подойдёт любой ПВЗ со свободной подходящей ячейкой."
      : "Продаж в городе нет, и подходящих свободных ячеек сейчас нет."
  } else {
    text = withSpace.length
      ? `Рекомендуем ${withSpace[0].name}: здесь этот товар уже покупали.`
      : "Продажи есть, но подходящих свободных ячеек в городе нет."
  }

  return { productId, total, perPvz, perCity, salesInCity, city: product.city,
           recommendation: { hasSales: salesInCity > 0, text, pvzIds: withSpace.map((w) => w.id) } }
}

// Сброс демо-состояния

/** Возвращает ячейки и товары к старту (сид-историю продаж не трогает). */
export async function resetDemo() {
  const placements = await db.placement.where({}).select({ id: true })
  for (const p of placements) await db.placement.where({ id: p.id }).deleteMany()
  const items = await db.item.where({}).select({ id: true })
  for (const i of items) await db.item.where({ id: i.id }).deleteMany()
  const cells = await db.cell.where({}).select({ id: true })
  for (const c of cells) await db.cell.where({ id: c.id }).updateMany({ state: "free" })
  const ops = await db.operation.where({}).select({ id: true, seeded: true })
  for (const o of ops) if (!o.seeded) await db.operation.where({ id: o.id }).deleteMany()
  return { ok: true }
}