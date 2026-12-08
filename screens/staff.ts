/* Экран сотрудника ПВЗ: приёмка по коду, выдача/списание. */
import { accept, issue, listItems, listAllPvz, becomeRole, resetDemo } from "../backend/delivery.server"
import { btn, section, sub, screenShell } from "./ui"
import { whoami, goAuth, goHome } from "./state"

export function openStaff(user: any) {
  const acceptInput = UIInput({ placeholder: "Код приёмки", autocapitalize: "characters" })

  const stored = signal<{ issueCode: string; productName: string; cellCode: string }[]>([])
  const pvzList = signal<{ id: number; name: string }[]>([])

  const pvzName = user?.pvz?.name ?? "?"

  function refreshStored() {
    listItems().then((list) => {
      stored.value = list
        .filter((it) => it.status === "stored" && it.placement)
        .map((it) => ({ issueCode: it.placement!.issueCode, productName: it.productName, cellCode: it.placement!.cellCode }))
    }).catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить список"))
  }

  function loadPvz() {
    listAllPvz().then((pl) => { pvzList.value = pl })
      .catch((e) => toast(e instanceof Error ? e.message : "Не удалось загрузить ПВЗ"))
  }

  // Выбор пункта выдачи: переподключаем сотрудника к выбранному ПВЗ.
  const pvzSwitchButtons = () => pvzList.value.map((p) =>
    btn(`${p.name}${p.id === user?.pvz?.id ? " (текущий)" : ""}`, p.id === user?.pvz?.id ? "#16a34a" : "#475569",
      () => becomeRole("staff", p.id).then(() => goHome()).catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))))

  const storedButtons = () => stored.value.map((s) =>
    UIColumn(
      sub(`${s.productName} · ячейка ${s.cellCode}`),
      UIRow(
        btn("Выдать (продажа)", "#16a34a", () => issue(s.issueCode, "sold").then(() => { toast("Продажа +1, ячейка свободна"); refreshStored() }).catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))),
        btn("Списать", "#dc2626", () => issue(s.issueCode, "writeoff").then(() => { toast("Списано, ячейка свободна"); refreshStored() }).catch((e) => toast(e instanceof Error ? e.message : "Ошибка"))),
      ).style({ gap: 8 }),
    ).style({ gap: 4, p: 10, borderRadius: 10, bgColor: "#223041" })
  )

  const screen = screenShell(`Сотрудник ПВЗ — ${pvzName}`, [
    sub(() => `Вы: ${dataOf(whoami.value, null)?.name ?? "?"} · ПВЗ: ${pvzName}`),
    section("Сменить пункт выдачи"),
    UIColumn(pvzSwitchButtons).style({ gap: 8 }),
    section("Приёмка"),
    acceptInput,
    btn("Принять на хранение", "#4f7cff", () =>
      accept(acceptInput.value).then(() => { toast("Принято"); acceptInput.value = ""; refreshStored() })
        .catch((e) => toast(e instanceof Error ? e.message : "Код не найден"))),
    section("На хранении"),
    UIColumn(storedButtons).style({ gap: 8 }),
    btn("Сбросить демо", "#dc2626", () => resetDemo().then(refreshStored)),
    btn("Выйти / сменить роль", "#334155", goAuth),
  ], goAuth)

  screen.onOpen(() => { whoami.reload(); refreshStored(); loadPvz() })
  return screen
}