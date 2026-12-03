# Как открыть Riftline Arena в Claude Code на Windows

`CLAUDE.md` в корне проекта содержит контекст для агента. Claude Code читает этот файл при запуске сессии из папки проекта. Команда `/memory` показывает, какие файлы контекста доступны. [Документация Claude Code о контексте проекта](https://code.claude.com/docs/en/memory)

## 1. Запуск Claude Code

В обычном Windows PowerShell уже доступны Git for Windows, WinGet и Docker Desktop. В проверенном Windows `PATH` команды `claude`, `node` и `pnpm` отсутствуют. Codex запускает проект со своими Node.js и pnpm внутри своего окружения.

Если `claude --version` не работает, установи официальный CLI через WinGet.

```powershell
winget install --exact --id Anthropic.ClaudeCode
```

Открой новое окно PowerShell, перейди в существующий проект и запусти Claude Code. При первом запуске войди в аккаунт Anthropic через предложенный браузерный шаг. [Официальное руководство по Claude Code](https://code.claude.com/docs/en/quickstart)

```powershell
Set-Location -LiteralPath 'C:\Users\repes\Documents\ChatGPT\demo-clash-royal'
claude --version
claude
```

Открывай именно эту папку в Codex и Claude Code. Оба будут работать с одними файлами. Если одновременно дать им задачи, разведи изменения по разным файлам.

## 2. Запуск игры и тестов

**Через уже установленный Docker Desktop.** Запусти Docker Desktop и из корня проекта выполни команды ниже. Стадия сборки проверяет боевую логику через `pnpm test` и собирает клиент. Эта сборка поддерживает и игру с ботом, и гостевые дуэли. [Открыть локальную игру](http://127.0.0.1:8080/)

```powershell
docker compose up --detach --build
docker compose ps
```

**Для быстрых правок и тестов прямо из Claude Code.** Установи Node.js 24 LTS через официальный Windows-установщик. После установки открой новый PowerShell и установи pnpm версии из `package.json`. [Загрузка Node.js](https://nodejs.org/en/download)

```powershell
node --version
npm.cmd install --global pnpm@11.25.0
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile
pnpm.cmd test
pnpm.cmd build
pnpm.cmd dev
```

`pnpm dev` показывает адрес для быстрых проверок меню и боёв с ботом. Для **Play a friend** используй Docker или уже размещённую HTTPS-сборку. В PowerShell команды `npm.cmd` и `pnpm.cmd` запускают Windows-обёртки.

## 3. Проверка игры в видимых вкладках

Автоматизация браузера необязательна для запуска Claude Code. Для видимых проверок можно подключить расширение **Claude in Chrome** к Chrome или Edge с поддерживаемым аккаунтом Anthropic и запустить `claude --chrome`. Если подключение недоступно, игра проверяется вручную с теми же шагами. [Руководство по подключению браузера](https://code.claude.com/docs/en/chrome)

1. Открой игру и в **Sound** поставь **Music volume** и **Effects volume** на ноль.
2. Для сетевого боя создай приглашение через **Play a friend → Create invite**. Открой его во второй вкладке, отключи звук и нажми **Join duel**.
3. Разыграй по карте с обеих сторон. После боя нажми **Watch replay** и проверь переход к событию на таймлайне. Повтор хранится локально в браузере.

## 4. Публичный адрес для друга

Локальная разработка и тесты работают с Docker. Публикация нужна, когда друг подключается из другой сети. Cloudflare запускает игру и сервер по HTTPS, поэтому для игры достаточно браузеров обоих участников. Временное размещение открывается примерно на час. Постоянный адрес закрепляет владелец проекта через свой аккаунт Cloudflare. Учётные записи в самой игре не нужны.

Команды публикации и параметры локальной сети есть в [README.md](README.md). Сохраняй приватную ссылку закрепления и токены на ноутбуке, а для игры отправляй другу приглашение из меню. [Документация Cloudflare](https://developers.cloudflare.com/workers/platform/claim-deployments/)

## Первое сообщение Claude

> Работаем над Riftline Arena в этой папке. Проверь, что загрузился CLAUDE.md, и посмотри текущее состояние проекта. Общайся со мной по-русски, а интерфейс игры оставляй на английском. Делай задачи по очереди. После правок запускай тесты, а игру проверяй в видимой вкладке с выключенными музыкой и эффектами. Следующая задача — …
