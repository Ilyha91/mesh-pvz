/**
 * Схема БД проекта (LeCodes backend).
 *
 * Файл `*.server.ts`: глобальные имена `model`, `t`, `defineDb` инжектируются
 * SDK (lecodes-sdk v2.x) — импортов нет, user code пишет глобалы напрямую.
 * `db` регистрируется на globalThis; хосты находят схему по этому файлу.
 *
 * Правила (подтверждено по src/server/db/*.ts):
 *  - имя модели — PascalCase, поле с именем `id` автоматически является ключом;
 *  - `t.one(...)` / `t.many(...)` ссылаются на имена моделей в defineDb({...});
 *  - все поля модели с `.withAuth({ model })` должны быть `.optional()` или иметь
 *    `.default(...)` — платформа создаёт строку пользователя при первой регистрации.
 */

const User = model({
  name: t.string().optional(),
  // Роль для MVP: селлер / курьер / сотрудник ПВЗ (у сотрудника связь с его ПВЗ)
  role: t.enum("seller", "courier", "staff").default("seller"),
  pvz: t.one("Pvz").optional(),
})

const Pvz = model({
  name: t.string(),
  city: t.string().index(),
  address: t.string().default(""),
})

const Cell = model({
  pvz: t.one("Pvz"),
  code: t.string().unique(),
  lengthCm: t.float(),
  widthCm: t.float(),
  heightCm: t.float(),
  // CAS-поле резервации: атомарно перевести можно только из "free" в "reserved".
  state: t.enum("free", "reserved", "occupied").default("free").index(),
})

const Product = model({
  seller: t.one("User").optional(), // у сид-данных может не быть селлера
  name: t.string(),
  photo: t.string().default("📦"),
  city: t.string().index(),
  lengthCm: t.float(),
  widthCm: t.float(),
  heightCm: t.float(),
})

const Item = model({
  product: t.one("Product"),
  carrier: t.one("User"),
  status: t.enum("created", "in_transit", "cell_reserved", "stored", "issued",
                 "written_off", "redirect_requested").default("created"),
  refusalDecision: t.enum("keep", "redirect").optional(),
  redirectTargetPvz: t.one("Pvz").optional(),
  createdAt: t.date().default("now"),
})

const Placement = model({
  item: t.one("Item"),
  cell: t.one("Cell"),
  state: t.enum("reserved", "stored", "closed").default("reserved"),
  acceptCode: t.string(),
  issueCode: t.string(),
  expiresAt: t.int(), // ms с 1970 — TTL брони (10 минут)
  outcome: t.enum("sold", "writeoff").optional(),
})

const Operation = model({
  type: t.enum("reserved", "shipped", "accepted", "issued", "written_off",
               "redirect_requested", "refused_keep"),
  product: t.one("Product").optional(),
  pvz: t.one("Pvz").optional(),
  item: t.one("Item").optional(),
  outcome: t.enum("sold", "writeoff").optional(),
  seeded: t.bool().default(false),
  at: t.date().default("now"),
})

export const db = defineDb({ User, Pvz, Cell, Product, Item, Placement, Operation })
  .withAuth({ model: "User" })
  .seed(async (db) => {
    // Демо-данные (продажи — сгенерированная история, помечены seeded: true).
    // `insert(data, { select })` возвращает строку целиком (иначе — только id).
    const a = await db.pvz.insert({ name: "ПВЗ-А «Центр»", city: "Москва", address: "ул. Тверская, 1" }, { select: { id: true } })
    const b = await db.pvz.insert({ name: "ПВЗ-Б «Север»", city: "Москва", address: "пр-т Мира, 20" }, { select: { id: true } })
    const c = await db.pvz.insert({ name: "ПВЗ-В «Автозавод»", city: "Москва", address: "ул. Ленина, 45" }, { select: { id: true } })

    // ПВЗ-А: только маленькие ячейки (свободно много, но под кроссовки ничего)
    for (let i = 1; i <= 5; i++) await db.cell.insert({ pvz: { id: a.id }, code: `A${i}`, lengthCm: 15, widthCm: 15, heightCm: 15 })
    // ПВЗ-Б: одна подходящая ячейка B1 + мелкие
    await db.cell.insert({ pvz: { id: b.id }, code: "B1", lengthCm: 40, widthCm: 30, heightCm: 20 })
    for (let i = 2; i <= 4; i++) await db.cell.insert({ pvz: { id: b.id }, code: `B${i}`, lengthCm: 15, widthCm: 15, heightCm: 15 })
    // ПВЗ-В: для перенаправления
    await db.cell.insert({ pvz: { id: c.id }, code: "C1", lengthCm: 40, widthCm: 30, heightCm: 20 })
    await db.cell.insert({ pvz: { id: c.id }, code: "C2", lengthCm: 40, widthCm: 30, heightCm: 20 })
    await db.cell.insert({ pvz: { id: c.id }, code: "C3", lengthCm: 15, widthCm: 15, heightCm: 15 })

    // Книга: продажи есть (ветка «рекомендовать ПВЗ-А»). Чайник: крупный («на склад»).
    // Кроссовки в этом городе ещё не продавались — создаёт селлер вживую.
    const book = await db.product.insert({ name: "Книга", photo: "📕", city: "Москва", lengthCm: 22, widthCm: 15, heightCm: 3 }, { select: { id: true } })
    const kettle = await db.product.insert({ name: "Чайник", photo: "🫖", city: "Москва", lengthCm: 45, widthCm: 35, heightCm: 30 }, { select: { id: true } })
    for (let i = 0; i < 4; i++) await db.operation.insert({ type: "issued", product: { id: book.id }, pvz: { id: a.id }, outcome: "sold", seeded: true })
    await db.operation.insert({ type: "issued", product: { id: book.id }, pvz: { id: b.id }, outcome: "sold", seeded: true })
    await db.operation.insert({ type: "issued", product: { id: kettle.id }, pvz: { id: c.id }, outcome: "sold", seeded: true })
  })
