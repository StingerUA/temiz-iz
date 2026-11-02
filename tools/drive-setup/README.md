# Подготовка Google Drive для Temiz İz

Этот мастер должен запускать владелец Google-аккаунта для хранения фотографий. Он запрашивает `drive.file`: доступ к файлам, созданным или открытым приложением, а не ко всему Диску. После подтверждения он сверяет email владельца, создаёт на его Диске новую отдельную папку `Temiz Iz Photos` и проверяет, что папка принадлежит владельцу и не является общей. Настоящее подключение нужно дополнительно проверить после настройки.

## Подготовка в Google Cloud

1. В своём проекте Google Cloud включите Google Drive API.
2. Настройте экран согласия Google Auth Platform. Для внешнего приложения в режиме тестирования добавьте аккаунт владельца Диска в тестовые пользователи. Добавьте разрешение `https://www.googleapis.com/auth/drive.file` и данные для идентификации email.
3. Создайте OAuth client ID типа **Desktop app** и скачайте JSON с его настройками на свой компьютер. Храните файл за пределами репозитория и никому его не отправляйте.

Официальная инструкция: [Google Drive API Python quickstart](https://developers.google.com/workspace/drive/api/quickstart/python).

## Запуск мастера в Windows

Откройте PowerShell в папке `tools/drive-setup` скачанного репозитория и выполните:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\setup.py --client "C:\путь\к\client_secret.json" --account "ВАШ_EMAIL"
```

Замените путь и email на собственные значения. В браузере выберите именно указанный аккаунт и подтвердите запрошенные разрешения. Не отправляйте никому ссылку авторизации, OAuth JSON или временный файл.

Мастер положит четыре значения в `%TEMP%\temiz-iz-drive.env` только на вашем компьютере. Владелец или администратор Supabase может добавить эти четыре секрета в **Edge Functions → Secrets** проекта `uqgeyeqoyoopikhjtgxi`, либо использовать официальную CLI Supabase с `supabase secrets set --env-file <путь> --project-ref uqgeyeqoyoopikhjtgxi`. Затем удалите временный `.env`-файл. Не добавляйте туда `TEMIZ_ENABLE_DRAFT_API` или `TEMIZ_ENABLE_EXPERIMENTAL_REPORTS`: подключение ещё должно пройти проверку.

**Ограничение:** у внешнего OAuth-приложения в статусе Testing токен для Drive обычно истекает через семь дней. Для работы в течение трёх месяцев необходимо отдельно настроить постоянную авторизацию в соответствии с требованиями Google и проверить её. [Документация Google](https://developers.google.com/identity/protocols/oauth2#expiration).

## Проверка

Сам скрипт протестирован только с подставными данными. Он ещё не авторизован в настоящем Google-аккаунте, не прошёл реальную загрузку или удаление фотографий и не включает рабочее приложение.
