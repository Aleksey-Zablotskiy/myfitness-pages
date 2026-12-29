# MyFitness — [https://aleksey-zablotskiy.github.io/myfitness-pages/](https://aleksey-zablotskiy.github.io/myfitness-pages/)

Первая основа персонального фитнес-кабинета для GitHub Pages.

## Что уже работает локально
- тёмный адаптивный интерфейс;
- навигация по разделам;
- добавление/удаление измерений тела;
- график веса;
- дневник питания с калориями и БЖУ;
- профиль и целевой вес;
- экспорт всех локальных данных в `fitness_data.json`;
- импорт программы в формате `myfitness.program` v1 с резервной копией перед импортом.

## Запуск
Открой `index.html` в браузере или опубликуй содержимое репозитория через GitHub Pages.

## Supabase — следующий этап
1. Создай Supabase project.
2. Открой SQL Editor и выполни `supabase.sql`.
3. В Authentication включи способ входа (рекомендуется Email + Password или Magic Link).
4. После этого добавим полноценный auth и синхронизацию в `app.js`.
5. В клиентское приложение можно помещать только Project URL и publishable/anon key. Никогда не помещай `service_role` или secret key в GitHub Pages.

**Важно:** сейчас приложение сохраняет данные в `localStorage` только в текущем браузере. Поля подключения Supabase пока являются подготовкой интерфейса и не включают облачную синхронизацию. Не вводи реальные личные данные, пока не настроен вход и облачная синхронизация.

## Формат импорта программы

```json
{
  "schema": "myfitness.program",
  "schemaVersion": 1,
  "program": {
    "name": "Программа 3 дня",
    "days": [
      {
        "name": "День A",
        "exercises": [
          {
            "name": "Жим лёжа",
            "sets": 3,
            "repRange": "8-12",
            "restSeconds": 120,
            "notes": ""
          }
        ]
      }
    ]
  }
}
```

## Формат экспорта данных
Экспорт имеет `schema: "myfitness.export"` и `schemaVersion: 1`. Он включает профиль, измерения, тренировки, питание и программу.
